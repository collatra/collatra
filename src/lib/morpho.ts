/*
 * Reads and classifies Morpho Blue markets that take an official Robinhood stock token as collateral. Runs the same way on the
 * server (through Multicall3) and in the browser (JSON-RPC batches of eth_call through the site relay): the caller passes an
 * `exec` that turns a list of {to, data} calls into raw answers (null when a call reverted or did not answer).
 *
 * Nothing here estimates, ranks or recommends a market. Every number is what the chain returned, or plain arithmetic on it.
 */
import { LOAN_USD_FEED, MORPHO, ORACLE_FACTORY, SECONDS_PER_YEAR } from "@/config/chainfacts";

export type IndexedMarket = {
  id: string;
  loanToken: string;
  collateralToken: string;
  oracle: string;
  irm: string;
  lltv: string;
  block: number;
  tx: string;
};
export type StockToken = { address: string; symbol: string; name: string; uid: string; block: number };
export type LoanToken = { address: string; symbol: string; decimals: number; name: string };
export type PublishedFeed = {
  address: string;
  kind: string;
  name: string;
  base: string;
  feedType: string;
  heartbeat: number;
  deviation: number;
  description: string;
  decimals: number;
};

export type Call = { to: string; data: string };
export type Exec = (calls: Call[]) => Promise<(string | null)[]>;

export const SEL = {
  market: "0x5c60e39a",
  price: "0xa035b1fe",
  isFactoryOracle: "0x4cf4a264",
  baseFeed1: "0xf50a4718",
  baseFeed2: "0xdc53858c",
  quoteFeed1: "0x56095e11",
  quoteFeed2: "0xacfbd39e",
  baseVault: "0xeaa2d7b4",
  quoteVault: "0x2e6f20a6",
  scaleFactor: "0xce4b5bbe",
  owner: "0x8da5cb5b",
  decimals: "0x313ce567",
  description: "0x7284e416",
  latestRoundData: "0xfeaf968c",
  borrowRateView: "0x8c00bf6b",
  uiMultiplier: "0xa60bf13d",
} as const;

const word = (n: bigint | number | string) => BigInt(n).toString(16).padStart(64, "0");
const addrWord = (a: string) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
const ZERO = "0x0000000000000000000000000000000000000000";

/** n-th 32-byte word of a hex answer as bigint, or null when the answer is shorter. */
export function wordAt(hex: string | null, n: number): bigint | null {
  if (!hex || !/^0x[0-9a-fA-F]*$/.test(hex) || hex.length < 2 + 64 * (n + 1)) return null;
  return BigInt(`0x${hex.slice(2 + 64 * n, 2 + 64 * (n + 1))}`);
}
/** Signed n-th word. */
export function intAt(hex: string | null, n: number): bigint | null {
  const w = wordAt(hex, n);
  if (w === null) return null;
  return w >= 1n << 255n ? w - (1n << 256n) : w;
}
/** An address in a word, only when the upper 12 bytes are clean. */
export function addressAt(hex: string | null, n = 0): string | null {
  const w = wordAt(hex, n);
  if (w === null || w >> 160n !== 0n) return null;
  return `0x${w.toString(16).padStart(40, "0")}`;
}
/** ABI string answer, or null. */
export function stringAt(hex: string | null): string | null {
  if (!hex || hex.length < 2 + 128) return null;
  try {
    const off = Number(wordAt(hex, 0));
    const len = Number(BigInt(`0x${hex.slice(2 + off * 2, 2 + off * 2 + 64)}`));
    if (len > 200) return null;
    const bytes = hex.slice(2 + off * 2 + 64, 2 + off * 2 + 64 + len * 2);
    const arr = new Uint8Array(bytes.match(/../g)?.map((b) => parseInt(b, 16)) ?? []);
    return new TextDecoder().decode(arr);
  } catch {
    return null;
  }
}

export const marketCall = (id: string): Call => ({ to: MORPHO, data: SEL.market + id.replace(/^0x/, "") });

/** borrowRateView(MarketParams, Market) on the market's rate model. */
export function borrowRateCall(m: IndexedMarket, s: MarketState): Call {
  const params = [addrWord(m.loanToken), addrWord(m.collateralToken), addrWord(m.oracle), addrWord(m.irm), word(m.lltv)];
  const state = [s.totalSupplyAssets, s.totalSupplyShares, s.totalBorrowAssets, s.totalBorrowShares, s.lastUpdate, s.fee].map(word);
  return { to: m.irm, data: SEL.borrowRateView + params.join("") + state.join("") };
}

export type MarketState = {
  totalSupplyAssets: string;
  totalSupplyShares: string;
  totalBorrowAssets: string;
  totalBorrowShares: string;
  lastUpdate: string;
  fee: string;
};

export function decodeMarket(hex: string | null): MarketState | null {
  const w = [0, 1, 2, 3, 4, 5].map((n) => wordAt(hex, n));
  if (w.some((x) => x === null)) return null;
  const [a, b, c, d, e, f] = w as bigint[];
  if (e === 0n) return null; // never created
  return { totalSupplyAssets: a.toString(), totalSupplyShares: b.toString(), totalBorrowAssets: c.toString(), totalBorrowShares: d.toString(), lastUpdate: e.toString(), fee: f.toString() };
}

/** What the oracle contract answers. null fields did not answer. */
export type OracleProbe = {
  address: string;
  price: string | null;
  fromFactory: boolean | null;
  baseFeed1: string | null;
  baseFeed2: string | null;
  quoteFeed1: string | null;
  quoteFeed2: string | null;
  baseVault: string | null;
  quoteVault: string | null;
  scaleFactor: string | null;
  owner: string | null;
};

export type FeedLive = { address: string; answer: string | null; updatedAt: number | null; decimals: number | null; description: string | null };

export type MarketLive = IndexedMarket & {
  state: MarketState | null;
  borrowRate: string | null; // per second, 1e18 scale
};

export type LiveData = {
  markets: MarketLive[];
  oracles: Record<string, OracleProbe>;
  feeds: Record<string, FeedLive>;
  collateralDecimals: Record<string, number | null>;
  readAt: number;
};

const ORACLE_GETTERS = ["price", "baseFeed1", "baseFeed2", "quoteFeed1", "quoteFeed2", "baseVault", "quoteVault", "scaleFactor", "owner"] as const;

/**
 * Reads market state, every oracle, the feeds those oracles read plus the given reference feeds, and the borrow rate from each
 * market's rate model. Three rounds of calls.
 */
export async function readLive(markets: IndexedMarket[], referenceFeeds: string[], exec: Exec, now = () => Math.floor(Date.now() / 1000)): Promise<LiveData> {
  const oracles = [...new Set(markets.map((m) => m.oracle.toLowerCase()))];
  const collaterals = [...new Set(markets.map((m) => m.collateralToken.toLowerCase()))];

  // Round 1: market state, oracle getters, factory flag, collateral decimals.
  const r1: Call[] = [
    ...markets.map((m) => marketCall(m.id)),
    ...oracles.flatMap((o) => [...ORACLE_GETTERS.map((g) => ({ to: o, data: SEL[g] })), { to: ORACLE_FACTORY, data: SEL.isFactoryOracle + addrWord(o) }]),
    ...collaterals.map((c) => ({ to: c, data: SEL.decimals })),
  ];
  const a1 = await exec(r1);
  let k = 0;
  const states = markets.map(() => decodeMarket(a1[k++]));
  const probes: Record<string, OracleProbe> = {};
  for (const o of oracles) {
    const got: Record<string, string | null> = {};
    for (const g of ORACLE_GETTERS) got[g] = a1[k++];
    const fac = wordAt(a1[k++], 0);
    probes[o] = {
      address: o,
      price: wordAt(got.price, 0)?.toString() ?? null,
      fromFactory: fac === null ? null : fac === 1n,
      baseFeed1: addressAt(got.baseFeed1),
      baseFeed2: addressAt(got.baseFeed2),
      quoteFeed1: addressAt(got.quoteFeed1),
      quoteFeed2: addressAt(got.quoteFeed2),
      baseVault: addressAt(got.baseVault),
      quoteVault: addressAt(got.quoteVault),
      scaleFactor: wordAt(got.scaleFactor, 0)?.toString() ?? null,
      owner: addressAt(got.owner),
    };
  }
  const collateralDecimals: Record<string, number | null> = {};
  for (const c of collaterals) {
    const d = wordAt(a1[k++], 0);
    collateralDecimals[c] = d === null || d > 255n ? null : Number(d);
  }

  // Round 2: feeds (every non-zero feed an oracle names, plus the reference feeds), and borrow rates.
  const feedSet = new Set(referenceFeeds.map((f) => f.toLowerCase()));
  for (const p of Object.values(probes)) for (const f of [p.baseFeed1, p.baseFeed2, p.quoteFeed1, p.quoteFeed2]) if (f && f !== ZERO) feedSet.add(f);
  const feeds = [...feedSet];
  const rated = markets.map((m, i) => (states[i] && BigInt(states[i]!.totalSupplyAssets) > 0n && m.irm !== ZERO ? i : -1)).filter((i) => i >= 0);
  const r2: Call[] = [
    ...feeds.flatMap((f) => [{ to: f, data: SEL.latestRoundData }, { to: f, data: SEL.decimals }, { to: f, data: SEL.description }]),
    ...rated.map((i) => borrowRateCall(markets[i], states[i]!)),
  ];
  const a2 = await exec(r2);
  k = 0;
  const feedOut: Record<string, FeedLive> = {};
  for (const f of feeds) {
    const round = a2[k++];
    const dec = wordAt(a2[k++], 0);
    const desc = stringAt(a2[k++]);
    const answer = intAt(round, 1);
    const updatedAt = wordAt(round, 3);
    feedOut[f] = { address: f, answer: answer === null ? null : answer.toString(), updatedAt: updatedAt === null ? null : Number(updatedAt), decimals: dec === null || dec > 255n ? null : Number(dec), description: desc };
  }
  const rates: (string | null)[] = markets.map(() => null);
  for (const i of rated) rates[i] = wordAt(a2[k++], 0)?.toString() ?? null;

  return {
    markets: markets.map((m, i) => ({ ...m, state: states[i], borrowRate: rates[i] })),
    oracles: probes,
    feeds: feedOut,
    collateralDecimals,
    readAt: now(),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Arithmetic on what was read
// ---------------------------------------------------------------------------------------------------------------------

/** Liquidity that can be borrowed now: supplied minus borrowed (Morpho's stored totals, before interest since lastUpdate). */
export function available(s: MarketState | null): bigint {
  if (!s) return 0n;
  const a = BigInt(s.totalSupplyAssets) - BigInt(s.totalBorrowAssets);
  return a > 0n ? a : 0n;
}

/** Borrowed / supplied, 0..1. */
export function utilization(s: MarketState | null): number {
  if (!s) return 0;
  const sup = BigInt(s.totalSupplyAssets);
  if (sup === 0n) return 0;
  return Number((BigInt(s.totalBorrowAssets) * 1_000_000n) / sup) / 1_000_000;
}

/** Per-second rate (1e18) to a yearly compounded figure, the way Morpho's interface shows it. */
export function rateToApy(ratePerSec: string | null): number | null {
  if (ratePerSec === null) return null;
  const r = Number(BigInt(ratePerSec)) / 1e18;
  return Math.expm1(r * SECONDS_PER_YEAR);
}

/** Supply side: borrow rate × utilization × (1 − fee). */
export function supplyApy(ratePerSec: string | null, s: MarketState | null): number | null {
  if (ratePerSec === null || !s) return null;
  const fee = Number(BigInt(s.fee)) / 1e18;
  const r = (Number(BigInt(ratePerSec)) / 1e18) * utilization(s) * (1 - fee);
  return Math.expm1(r * SECONDS_PER_YEAR);
}

/** LLTV as a fraction. */
export const lltvOf = (lltv: string) => Number(BigInt(lltv)) / 1e18;

/** Token amount (integer units) to a decimal number (display only). */
export function units(amount: bigint | string, decimals: number): number {
  const a = BigInt(amount);
  const base = 10n ** BigInt(decimals);
  return Number(a / base) + Number(a % base) / Number(base);
}

/** USD value of a loan-token amount through the loan token's published feed; null when the feed did not answer. */
export function loanUsd(amount: bigint | string, loan: LoanToken | undefined, feeds: Record<string, FeedLive>): number | null {
  if (!loan) return null;
  const feed = feeds[LOAN_USD_FEED[loan.address.toLowerCase()] ?? ""];
  if (!feed || feed.answer === null || feed.decimals === null) return null;
  return units(amount, loan.decimals) * (Number(feed.answer) / 10 ** feed.decimals);
}

/**
 * Price of one whole collateral token in loan-token units, from a Morpho oracle answer (scaled by 1e36, in loan-token units per
 * collateral unit): price × 10^collateralDecimals / 1e36 / 10^loanDecimals.
 */
export function oracleUnitPrice(price: string | null, collateralDecimals: number, loanDecimals: number): number | null {
  if (price === null) return null;
  const p = BigInt(price);
  // Keep 12 significant decimals through the integer division.
  const scaled = (p * 10n ** BigInt(collateralDecimals) * 10n ** 12n) / (10n ** 36n * 10n ** BigInt(loanDecimals));
  return Number(scaled) / 1e12;
}

/** SCALE_FACTOR a MorphoChainlinkOracleV2 needs: 10^(36 + loanDec + quoteFeedDecs − collateralDec − baseFeedDecs), no vaults. */
export function expectedScale(loanDecimals: number, collateralDecimals: number, baseFeedDecimals: number[], quoteFeedDecimals: number[]): bigint {
  const e = 36 + loanDecimals + quoteFeedDecimals.reduce((a, b) => a + b, 0) - collateralDecimals - baseFeedDecimals.reduce((a, b) => a + b, 0);
  return e >= 0 ? 10n ** BigInt(e) : 0n;
}

// ---------------------------------------------------------------------------------------------------------------------
// Oracle classification
// ---------------------------------------------------------------------------------------------------------------------

export type OracleCategory = "published-feed" | "scale-mismatch" | "other-feed" | "custom" | "no-price";

export const CATEGORY_WORDS: Record<OracleCategory, { label: string; short: string; tone: "ok" | "warn" | "flag" | "unknown" }> = {
  "published-feed": { label: "Chainlink feed, published for this stock", short: "Published feed", tone: "ok" },
  "scale-mismatch": { label: "Published feed, but the scale factor does not match the decimals", short: "Scale off", tone: "flag" },
  "other-feed": { label: "Morpho oracle reading a feed that is not this stock's published feed", short: "Other feed", tone: "warn" },
  custom: { label: "Custom oracle, not created by Morpho's oracle factory", short: "Unknown oracle", tone: "unknown" },
  "no-price": { label: "The oracle does not answer price()", short: "No price", tone: "flag" },
};

export type Classified = {
  category: OracleCategory;
  reasons: string[];
  /** One whole collateral token in loan-token units, from the oracle. */
  unitPrice: number | null;
  /** One whole collateral token in USD, from the stock's published feed (standard proxy preferred). */
  feedUsd: number | null;
  feedAddress: string | null;
  feedUpdatedAt: number | null;
  /** Oracle price in USD (through the loan token's feed) vs the published feed, as a fraction (0.01 = 1%). */
  deviation: number | null;
  expectedScale: string | null;
};

/** Published feeds whose base asset is this stock symbol (standard and SVR proxies, 24/7 and market-hours). */
export function feedsForSymbol(symbol: string, published: PublishedFeed[]): PublishedFeed[] {
  const s = symbol.toUpperCase();
  const re = new RegExp(`^(Robinhood |RH)${s.replace(/[^A-Z0-9]/g, "")}(\\b|[ /(-])`, "i");
  return published.filter((f) => f.base.toUpperCase() === s || f.base.toUpperCase() === `RH${s}` || re.test(f.name) || re.test(f.description));
}

/** The feed the matrix compares against: market-hours standard proxy first, then 24/7, then SVR. */
export function referenceFeed(symbol: string, published: PublishedFeed[]): PublishedFeed | null {
  const list = feedsForSymbol(symbol, published);
  const rank = (f: PublishedFeed) => (f.kind === "standard" ? 0 : 2) + (/24\/7|247/i.test(f.name + f.feedType) ? 1 : 0);
  return [...list].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

export function classify(
  m: IndexedMarket,
  probe: OracleProbe | undefined,
  ctx: { symbol: string; loan: LoanToken | undefined; collateralDecimals: number | null; published: PublishedFeed[]; feeds: Record<string, FeedLive> },
): Classified {
  const reasons: string[] = [];
  const colDec = ctx.collateralDecimals ?? 18;
  const loanDec = ctx.loan?.decimals ?? 18;
  const unitPrice = oracleUnitPrice(probe?.price ?? null, colDec, loanDec);
  const ref = referenceFeed(ctx.symbol, ctx.published);
  const refLive = ref ? ctx.feeds[ref.address] : undefined;
  const feedUsd = refLive && refLive.answer !== null && refLive.decimals !== null ? Number(refLive.answer) / 10 ** refLive.decimals : null;
  const loanFeed = ctx.feeds[LOAN_USD_FEED[(ctx.loan?.address ?? "").toLowerCase()] ?? ""];
  const loanUsdPrice = loanFeed && loanFeed.answer !== null && loanFeed.decimals !== null ? Number(loanFeed.answer) / 10 ** loanFeed.decimals : null;
  const oracleUsd = unitPrice !== null && loanUsdPrice !== null ? unitPrice * loanUsdPrice : null;
  const deviation = oracleUsd !== null && feedUsd ? (oracleUsd - feedUsd) / feedUsd : null;
  const base = { unitPrice, feedUsd, feedAddress: ref?.address ?? null, feedUpdatedAt: refLive?.updatedAt ?? null, deviation, expectedScale: null as string | null };

  if (!probe || probe.price === null) {
    reasons.push("price() reverted or returned nothing when read.");
    return { ...base, category: "no-price", reasons };
  }
  if (probe.fromFactory !== true) {
    reasons.push(probe.fromFactory === null ? "Morpho's oracle factory did not answer for this oracle." : "Morpho's Chainlink oracle factory did not create this oracle, so its code has to be read on the explorer.");
    if (probe.owner) reasons.push(`It answers owner() = ${probe.owner}: someone may be able to change how it prices.`);
    return { ...base, category: "custom", reasons };
  }

  const publishedSet = new Set(feedsForSymbol(ctx.symbol, ctx.published).map((f) => f.address));
  const loanFeedAddrs = new Set(
    ctx.published.filter((f) => ctx.loan && (f.base.toUpperCase() === ctx.loan.symbol.toUpperCase() || (ctx.loan.symbol === "WETH" && f.base === "ETH"))).map((f) => f.address),
  );
  const z = (a: string | null) => !a || a === ZERO;
  let ok = true;
  if (!probe.baseFeed1 || !publishedSet.has(probe.baseFeed1)) {
    ok = false;
    reasons.push(probe.baseFeed1 && !z(probe.baseFeed1) ? `BASE_FEED_1 ${probe.baseFeed1} is not a feed Chainlink publishes for ${ctx.symbol}.` : "BASE_FEED_1 is empty.");
  }
  if (!z(probe.baseFeed2)) {
    ok = false;
    reasons.push(`A second base feed ${probe.baseFeed2} is multiplied in.`);
  }
  if (!z(probe.baseVault) || !z(probe.quoteVault)) {
    ok = false;
    reasons.push("A vault conversion is part of the price.");
  }
  if (!z(probe.quoteFeed1) && !loanFeedAddrs.has(probe.quoteFeed1!)) {
    ok = false;
    reasons.push(`QUOTE_FEED_1 ${probe.quoteFeed1} is not the published feed of ${ctx.loan?.symbol ?? "the loan token"}.`);
  }
  if (!z(probe.quoteFeed2)) {
    ok = false;
    reasons.push(`A second quote feed ${probe.quoteFeed2} is part of the price.`);
  }
  if (!ok) return { ...base, category: "other-feed", reasons };

  const fdec = (a: string | null) => (z(a) ? null : (ctx.feeds[a!]?.decimals ?? null));
  const bd = fdec(probe.baseFeed1);
  const qd = fdec(probe.quoteFeed1);
  if (bd === null || (!z(probe.quoteFeed1) && qd === null) || ctx.collateralDecimals === null || !ctx.loan) {
    reasons.push("Feed or token decimals could not be read, so the scale factor was not checked.");
    return { ...base, category: "published-feed", reasons };
  }
  const exp = expectedScale(loanDec, colDec, [bd], qd === null ? [] : [qd]);
  base.expectedScale = exp.toString();
  if (probe.scaleFactor === null || BigInt(probe.scaleFactor) !== exp) {
    reasons.push(`SCALE_FACTOR is ${probe.scaleFactor ?? "unreadable"}; the decimals call for ${exp}.`);
    return { ...base, category: "scale-mismatch", reasons };
  }
  reasons.push(`Reads Chainlink's published ${ctx.symbol} feed ${probe.baseFeed1}${z(probe.quoteFeed1) ? " with no quote feed (the loan token is taken as 1 USD inside the oracle)" : ` over ${probe.quoteFeed1}`}; the scale factor matches the decimals.`);
  return { ...base, category: "published-feed", reasons };
}

/** Flag threshold for the oracle-vs-feed comparison. */
export const DEVIATION_FLAG = 0.02;
