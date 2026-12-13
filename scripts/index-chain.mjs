#!/usr/bin/env node
// Builds src/data/markets.json and src/data/feeds.json from Robinhood Chain itself:
//   - every Morpho Blue CreateMarket event (address-filtered getLogs, 10,000,000-block windows), kept when the collateral is a
//     token Robinhood's stock-token factory deployed (its own Deployed events) and the token passes the code-hash + factory rule;
//   - the Chainlink feeds Chainlink publishes for Robinhood Chain (standard and SVR proxies), each confirmed on chain
//     (description(), decimals(), latestRoundData());
//   - symbol / decimals of every loan token.
// The site extends the market list past `head` at runtime, so this file only has to be refreshed now and then.
//   node scripts/index-chain.mjs
import { writeFileSync } from "node:fs";
import { decodeAbiParameters, keccak256, toHex, encodeFunctionData, decodeFunctionResult, parseAbi } from "viem";
import { rpc } from "./rhrpc.mjs";

const MORPHO = "0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010";
const STOCK_FACTORY = "0x4783c67b63de2b358ac5951a7d41f47a38f3c046";
const DEPLOYED_TOPIC = "0xd9b0c6a1c0de228715ad0fa09f3259686ee84f8cc675e03ef7e47a9cdafa76d6";
const CREATE_TOPIC = keccak256(toHex("CreateMarket(bytes32,(address,address,address,address,uint256))"));
const STOCK_CODEHASH = "0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630";
const FEEDS_URL = "https://reference-data-directory.vercel.app/feeds-robinhood-mainnet.json";
const MULTICALL = "0xca11bde05977b3631167028862be2a173976ca11";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function paced(method, params) {
  for (let k = 0; ; k++) {
    try {
      return await rpc(method, params);
    } catch (e) {
      if (k > 7) throw e;
      await sleep(2500 * (k + 1));
    }
  }
}
async function logs(address, topic, head) {
  const out = [];
  for (let f = 0; f <= head; f += 10_000_000) {
    const t = Math.min(head, f + 9_999_999);
    out.push(...(await paced("eth_getLogs", [{ address, topics: [topic], fromBlock: toHex(f), toBlock: toHex(t) }])));
    await sleep(300);
  }
  return out;
}
const mcAbi = parseAbi(["function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])"]);
async function multicall(calls) {
  const out = [];
  for (let i = 0; i < calls.length; i += 60) {
    const part = calls.slice(i, i + 60);
    const data = encodeFunctionData({ abi: mcAbi, functionName: "aggregate3", args: [part.map(([target, callData]) => ({ target, allowFailure: true, callData }))] });
    const raw = await paced("eth_call", [{ to: MULTICALL, data, gas: "0x5f5e100" }, "latest"]);
    out.push(...decodeFunctionResult({ abi: mcAbi, functionName: "aggregate3", data: raw }).map((r) => (r.success ? r.returnData : null)));
    await sleep(200);
  }
  return out;
}
const str = (hex) => (hex ? decodeAbiParameters([{ type: "string" }], hex)[0] : null);
const u = (hex) => (hex && hex.length >= 66 ? BigInt(hex.slice(0, 66)) : null);

const head = parseInt(await paced("eth_blockNumber", []), 16);
console.log("head", head);

// 1. Stock tokens deployed by Robinhood's factory.
const deployed = (await logs(STOCK_FACTORY, DEPLOYED_TOPIC, head)).map((l) => {
  const [token, name, symbol] = decodeAbiParameters([{ type: "address" }, { type: "string" }, { type: "string" }], l.data);
  return { address: token.toLowerCase(), uid: l.topics[1], name, symbol, block: parseInt(l.blockNumber, 16) };
});
console.log("factory tokens", deployed.length);

// 2. Morpho markets.
const created = (await logs(MORPHO, CREATE_TOPIC, head)).map((l) => {
  const [p] = decodeAbiParameters([{ type: "tuple", components: [{ name: "loanToken", type: "address" }, { name: "collateralToken", type: "address" }, { name: "oracle", type: "address" }, { name: "irm", type: "address" }, { name: "lltv", type: "uint256" }] }], l.data);
  return { id: l.topics[1], loanToken: p.loanToken.toLowerCase(), collateralToken: p.collateralToken.toLowerCase(), oracle: p.oracle.toLowerCase(), irm: p.irm.toLowerCase(), lltv: p.lltv.toString(), block: parseInt(l.blockNumber, 16), tx: l.transactionHash };
});
console.log("morpho markets", created.length);
const byAddr = new Map(deployed.map((d) => [d.address, d]));
const candidates = created.filter((m) => byAddr.has(m.collateralToken));

// 3. Confirm each collateral token on chain: code hash + factory tokenAddress(uid()).
const tokens = [...new Set(candidates.map((m) => m.collateralToken))];
const stocks = [];
for (const t of tokens) {
  const code = await paced("eth_getCode", [t, "latest"]);
  const d = byAddr.get(t);
  const named = await paced("eth_call", [{ to: STOCK_FACTORY, data: "0x97bb3ce9" + d.uid.slice(2) }, "latest"]);
  const ok = keccak256(code) === STOCK_CODEHASH && ("0x" + named.slice(26)).toLowerCase() === t;
  if (ok) stocks.push(d);
  else console.log("REJECTED", t, d.symbol);
  await sleep(120);
}
const stockSet = new Set(stocks.map((s) => s.address));
const markets = candidates.filter((m) => stockSet.has(m.collateralToken));
console.log("stock tokens used as collateral", stocks.length, "stock markets", markets.length);

// 4. Loan tokens.
const loanAddrs = [...new Set(markets.map((m) => m.loanToken))];
const lt = await multicall(loanAddrs.flatMap((a) => [[a, "0x95d89b41"], [a, "0x313ce567"], [a, "0x06fdde03"]]));
const loanTokens = loanAddrs.map((a, i) => ({ address: a, symbol: str(lt[i * 3]), decimals: Number(u(lt[i * 3 + 1])), name: str(lt[i * 3 + 2]) }));

// 5. Chainlink feeds, confirmed on chain.
const dir = await (await fetch(FEEDS_URL)).json();
const feeds = [];
for (const f of dir) {
  for (const [addr, kind] of [[f.proxyAddress, "standard"], [f.secondaryProxyAddress, "svr"]]) {
    if (!addr) continue;
    feeds.push({ address: addr.toLowerCase(), kind, name: f.name, base: f.docs?.baseAsset ?? "", assetClass: f.docs?.assetClass ?? "", feedType: f.feedType ?? "", heartbeat: f.heartbeat, deviation: f.threshold, dirDecimals: f.decimals });
  }
}
const fr = await multicall(feeds.flatMap((f) => [[f.address, "0x7284e416"], [f.address, "0x313ce567"], [f.address, "0xfeaf968c"]]));
const confirmed = [];
feeds.forEach((f, i) => {
  const description = str(fr[i * 3]);
  const decimals = fr[i * 3 + 1] ? Number(u(fr[i * 3 + 1])) : null;
  const round = fr[i * 3 + 2];
  if (!description || decimals === null || !round) {
    console.log("feed not answering", f.address, f.name);
    return;
  }
  confirmed.push({ ...f, description, decimals });
});
console.log("feeds confirmed", confirmed.length, "of", feeds.length);

const out = {
  head,
  generatedAt: new Date().toISOString(),
  source: { morpho: MORPHO, stockFactory: STOCK_FACTORY, createMarketTopic: CREATE_TOPIC, deployedTopic: DEPLOYED_TOPIC, stockCodehash: STOCK_CODEHASH, feedsDirectory: FEEDS_URL },
  allMarkets: created.length,
  markets,
  stocks: stocks.map(({ address, symbol, name, uid, block }) => ({ address, symbol, name, uid, block })).sort((a, b) => a.symbol.localeCompare(b.symbol)),
  loanTokens,
};
writeFileSync(new URL("../src/data/markets.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
writeFileSync(
  new URL("../src/data/feeds.json", import.meta.url),
  JSON.stringify({ generatedAt: out.generatedAt, source: FEEDS_URL, feeds: confirmed.map(({ address, kind, name, base, feedType, heartbeat, deviation, description, decimals }) => ({ address, kind, name, base, feedType, heartbeat, deviation, description, decimals })) }, null, 1) + "\n",
);
console.log("written");
