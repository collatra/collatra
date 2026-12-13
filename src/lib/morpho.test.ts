import { test } from "node:test";
import assert from "node:assert/strict";
import { ETH_USD_FEED, USDG, USDG_USD_FEED, WETH } from "@/config/chainfacts";
import {
  addressAt,
  available,
  borrowRateCall,
  classify,
  decodeMarket,
  expectedScale,
  feedsForSymbol,
  oracleUnitPrice,
  rateToApy,
  readLive,
  referenceFeed,
  stringAt,
  supplyApy,
  utilization,
  type Call,
  type FeedLive,
  type IndexedMarket,
  type OracleProbe,
  type PublishedFeed,
} from "./morpho";

const NVDA = "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec";
const NVDA_FEED = "0x379ec4f7c378f34a1b47e4f3cbebcbac3e8e9f15";
const NVDA_SVR = "0xcf169363636d73dbbf77733629cb38919d14232d";
const W = (n: bigint | number) => BigInt(n).toString(16).padStart(64, "0");
const usdgLoan = { address: USDG, symbol: "USDG", decimals: 6, name: "Global Dollar" };
const wethLoan = { address: WETH, symbol: "WETH", decimals: 18, name: "WETH" };
const published: PublishedFeed[] = [
  { address: NVDA_FEED, kind: "standard", name: "Robinhood NVDA / USD", base: "NVDA", feedType: "Crypto", heartbeat: 86400, deviation: 0.5, description: "RHNVDA / USD", decimals: 8 },
  { address: NVDA_SVR, kind: "svr", name: "Robinhood NVDA / USD", base: "NVDA", feedType: "Crypto", heartbeat: 86400, deviation: 0.5, description: "RHNVDA / USD", decimals: 8 },
  { address: "0x321a36e441dfbada01aa6f9884f14a344e133d1f", kind: "standard", name: "Robinhood NVDA (24/7)", base: "NVDA", feedType: "247Price", heartbeat: 86400, deviation: 0.5, description: "Robinhood NVDA (24/7)", decimals: 8 },
  { address: USDG_USD_FEED, kind: "standard", name: "USDG / USD", base: "USDG", feedType: "Crypto", heartbeat: 86400, deviation: 0.5, description: "USDG / USD", decimals: 8 },
  { address: ETH_USD_FEED, kind: "standard", name: "ETH / USD", base: "ETH", feedType: "Crypto", heartbeat: 86400, deviation: 0.5, description: "ETH / USD", decimals: 8 },
  { address: "0x1c6c8cadbe02e19129c39ddb92281ce4c0bf206b", kind: "standard", name: "Robinhood DELL-USD", base: "RHDELL", feedType: "Crypto", heartbeat: 86400, deviation: 0.5, description: "RHDELL / USD", decimals: 8 },
];
const feeds: Record<string, FeedLive> = {
  [NVDA_FEED]: { address: NVDA_FEED, answer: "12814570839", updatedAt: 1797000000, decimals: 8, description: "RHNVDA / USD" },
  [NVDA_SVR]: { address: NVDA_SVR, answer: "12814570839", updatedAt: 1797000000, decimals: 8, description: "RHNVDA / USD" },
  [USDG_USD_FEED]: { address: USDG_USD_FEED, answer: "100000000", updatedAt: 1797000000, decimals: 8, description: "USDG / USD" },
  [ETH_USD_FEED]: { address: ETH_USD_FEED, answer: "300000000000", updatedAt: 1797000000, decimals: 8, description: "ETH / USD" },
};
const market = (over: Partial<IndexedMarket> = {}): IndexedMarket => ({ id: "0x" + "11".repeat(32), loanToken: USDG, collateralToken: NVDA, oracle: "0x" + "0a".repeat(20), irm: "0x2bd3d5965b26b51814ac95127b2b80dd6ccc0fa1", lltv: "625000000000000000", block: 1, tx: "0x" + "00".repeat(32), ...over });
const ZERO = "0x0000000000000000000000000000000000000000";
const probe = (over: Partial<OracleProbe> = {}): OracleProbe => ({
  address: "0x" + "0a".repeat(20),
  // $128.14570839 per NVDA in 6-decimal USDG units, scaled by 1e36, per 1e18 collateral units: 128.14570839e6 * 1e36 / 1e18
  price: (12814570839n * 10n ** 16n).toString(),
  fromFactory: true,
  baseFeed1: NVDA_FEED,
  baseFeed2: ZERO,
  quoteFeed1: ZERO,
  quoteFeed2: ZERO,
  baseVault: ZERO,
  quoteVault: ZERO,
  scaleFactor: (10n ** 16n).toString(),
  owner: null,
  ...over,
});
const ctx = (over: Record<string, unknown> = {}) => ({ symbol: "NVDA", loan: usdgLoan, collateralDecimals: 18, published, feeds, ...over });

test("word helpers decode addresses, strings and refuse dirty words", () => {
  assert.equal(addressAt("0x" + W(BigInt(NVDA))), NVDA);
  assert.equal(addressAt("0x" + "ff" + "00".repeat(11) + NVDA.slice(2)), null);
  const s = "0x" + W(32) + W(3) + Buffer.from("abc").toString("hex").padEnd(64, "0");
  assert.equal(stringAt(s), "abc");
  assert.equal(stringAt("0x1234"), null);
});

test("market() decoding: totals, and an id Morpho never saw is null", () => {
  const hex = "0x" + [1000, 1000, 400, 400, 1797000000, 0].map(W).join("");
  const s = decodeMarket(hex)!;
  assert.equal(s.totalSupplyAssets, "1000");
  assert.equal(available(s), 600n);
  assert.equal(utilization(s), 0.4);
  assert.equal(decodeMarket("0x" + W(0).repeat(6)), null);
  assert.equal(decodeMarket(null), null);
});

test("oracle scale 1e36: unit price for 18-decimal stock in 6-decimal USDG and in 18-decimal WETH", () => {
  assert.equal(oracleUnitPrice((12814570839n * 10n ** 16n).toString(), 18, 6), 128.14570839);
  // 0.05 WETH per token: 0.05e18 * 1e36 / 1e18
  assert.equal(oracleUnitPrice((5n * 10n ** 34n).toString(), 18, 18), 0.05);
  assert.equal(oracleUnitPrice(null, 18, 6), null);
  assert.equal(expectedScale(6, 18, [8], []), 10n ** 16n);
  assert.equal(expectedScale(6, 18, [8], [8]), 10n ** 24n);
  assert.equal(expectedScale(18, 18, [8], [8]), 10n ** 36n);
});

test("published feed lookup covers standard, SVR, 24/7 and RH-prefixed names; the standard proxy is the reference", () => {
  assert.equal(feedsForSymbol("NVDA", published).length, 3);
  assert.equal(referenceFeed("NVDA", published)!.address, NVDA_FEED);
  assert.equal(feedsForSymbol("DELL", published).length, 1);
  assert.equal(feedsForSymbol("NVD", published).length, 0);
});

test("factory oracle over the published feed with the right scale: published-feed, no deviation", () => {
  const c = classify(market(), probe(), ctx());
  assert.equal(c.category, "published-feed");
  assert.equal(c.deviation, 0);
  assert.equal(c.expectedScale, (10n ** 16n).toString());
});

test("the SVR proxy of the same feed counts as published", () => {
  assert.equal(classify(market(), probe({ baseFeed1: NVDA_SVR }), ctx()).category, "published-feed");
});

test("quote feed: USDG / USD is accepted for a USDG loan and changes the expected scale", () => {
  const c = classify(market(), probe({ quoteFeed1: USDG_USD_FEED, scaleFactor: (10n ** 24n).toString() }), ctx());
  assert.equal(c.category, "published-feed");
  const wrong = classify(market(), probe({ quoteFeed1: USDG_USD_FEED }), ctx());
  assert.equal(wrong.category, "scale-mismatch");
});

test("unknown feed address, second base feed, vaults: other-feed with reasons", () => {
  const stranger = "0x" + "77".repeat(20);
  assert.equal(classify(market(), probe({ baseFeed1: stranger }), ctx()).category, "other-feed");
  assert.equal(classify(market(), probe({ baseFeed2: NVDA_FEED }), ctx()).category, "other-feed");
  assert.equal(classify(market(), probe({ baseVault: stranger }), ctx()).category, "other-feed");
  // Another stock's feed is not this stock's feed.
  assert.equal(classify(market(), probe(), ctx({ symbol: "DELL" })).category, "other-feed");
});

test("not from the factory: custom (unknown oracle), owner() called out", () => {
  const c = classify(market(), probe({ fromFactory: false, owner: "0x" + "99".repeat(20) }), ctx());
  assert.equal(c.category, "custom");
  assert.ok(c.reasons.some((r) => r.includes("owner()")));
  // Its price is still compared with the published feed.
  assert.equal(c.deviation, 0);
});

test("oracle that reverts: no-price", () => {
  assert.equal(classify(market(), probe({ price: null }), ctx()).category, "no-price");
  assert.equal(classify(market(), undefined, ctx()).category, "no-price");
});

test("loan token other than USDG (WETH): USD through ETH / USD, deviation computed", () => {
  // 0.04271523613 WETH per NVDA at $3,000/ETH = $128.1457
  const price = (4271523613n * 10n ** 25n).toString();
  const c = classify(market({ loanToken: WETH }), probe({ fromFactory: false, price }), ctx({ loan: wethLoan }));
  assert.ok(Math.abs(c.deviation!) < 1e-6);
});

test("rates: per-second rate to yearly, supply side uses utilization and fee", () => {
  const r = ((0.05 / 31_536_000) * 1e18).toFixed(0);
  assert.ok(Math.abs(rateToApy(r)! - Math.expm1(0.05)) < 1e-9);
  const s = { totalSupplyAssets: "100", totalSupplyShares: "100", totalBorrowAssets: "50", totalBorrowShares: "50", lastUpdate: "1", fee: "0" };
  assert.ok(Math.abs(supplyApy(r, s)! - Math.expm1(0.025)) < 1e-9);
  assert.equal(rateToApy(null), null);
});

test("borrowRateView call data: selector, 5 param words, 6 state words", () => {
  const s = decodeMarket("0x" + [1000, 1000, 400, 400, 1797000000, 0].map(W).join(""))!;
  const c = borrowRateCall(market(), s);
  assert.equal(c.data.slice(0, 10), "0x8c00bf6b");
  assert.equal((c.data.length - 10) / 64, 11);
});

test("readLive: three rounds of calls, an oracle that fails is a no-price probe", async () => {
  const m = market();
  const rounds: Call[][] = [];
  const exec = async (calls: Call[]) => {
    rounds.push(calls);
    return calls.map((c) => {
      if (c.data === "0x5c60e39a" + m.id.slice(2)) return "0x" + [1000, 1000, 400, 400, 1797000000, 0].map(W).join("");
      if (c.to === m.oracle) return null; // every oracle getter fails
      if (c.data.startsWith("0x4cf4a264")) return "0x" + W(0);
      if (c.data === "0x313ce567") return "0x" + W(c.to === NVDA ? 18 : 8);
      if (c.data === "0xfeaf968c") return "0x" + [1, 100000000, 1, 1797000000, 1].map(W).join("");
      if (c.data.startsWith("0x8c00bf6b")) return "0x" + W(1585489599);
      return null;
    });
  };
  const live = await readLive([m], [USDG_USD_FEED], exec, () => 5);
  assert.equal(rounds.length, 2);
  assert.equal(live.oracles[m.oracle].price, null);
  assert.equal(live.collateralDecimals[NVDA], 18);
  assert.equal(live.markets[0].borrowRate, "1585489599");
  assert.equal(live.feeds[USDG_USD_FEED].answer, "100000000");
  assert.equal(live.readAt, 5);
});
