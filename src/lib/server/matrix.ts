import "server-only";
import { decodeAbiParameters, keccak256 } from "viem";
import { CREATE_MARKET_TOPIC, LOG_SPAN, MORPHO, STOCK_CODEHASH, STOCK_FACTORY } from "@/config/chainfacts";
import feedsJson from "@/data/feeds.json";
import indexJson from "@/data/markets.json";
import { readLive, referenceFeed, stringAt, wordAt, type IndexedMarket, type LiveData, type PublishedFeed, type StockToken } from "@/lib/morpho";
import { multicallExec } from "@/lib/multicall";
import { rpc } from "@/lib/feeds/rpc";
import { buildView, referenceFeeds, type MatrixView } from "@/lib/view";

/*
 * Server side of the matrix: the market index (the file written by scripts/index-chain.mjs, extended at runtime with markets
 * created after it), one live read of every stock-collateral market (cached, refreshed in the background while the previous
 * read is served), and the view the pages render.
 */

export const PUBLISHED: PublishedFeed[] = feedsJson.feeds;
const LIVE_TTL_MS = 90_000;
const INDEX_TTL_MS = 10 * 60_000;

type Index = { head: number; generatedAt: string; allMarkets: number; markets: IndexedMarket[]; stocks: StockToken[]; loanTokens: typeof indexJson.loanTokens; extraMarkets: number };

const ethCall = (to: string, data: string) => rpc<string>("eth_call", [{ to, data, gas: "0x5f5e100" }, "latest"]);

const g = globalThis as typeof globalThis & {
  __collatraIndex?: { at: number; value: Index; pending?: Promise<Index> };
  __collatraLive?: { at: number; value: MatrixView | null; pending?: Promise<MatrixView>; error?: string };
};

function baseIndex(): Index {
  return { head: indexJson.head, generatedAt: indexJson.generatedAt, allMarkets: indexJson.allMarkets, markets: indexJson.markets, stocks: indexJson.stocks, loanTokens: indexJson.loanTokens, extraMarkets: 0 };
}

/** Is `token` an official stock token: beacon-proxy code hash and Robinhood's factory naming it for its uid. */
async function isStock(token: string): Promise<boolean> {
  const code = await rpc<string>("eth_getCode", [token, "latest"]);
  if (keccak256(code as `0x${string}`) !== STOCK_CODEHASH) return false;
  const uid = await ethCall(token, "0xf514ce36");
  const named = await ethCall(STOCK_FACTORY, `0x97bb3ce9${uid.slice(2, 66)}`);
  return `0x${named.slice(26, 66)}`.toLowerCase() === token.toLowerCase();
}

/** Markets created after the index file, read from Morpho's CreateMarket events. */
async function extend(base: Index): Promise<Index> {
  const latest = Number(BigInt(await rpc<string>("eth_blockNumber", [])));
  const known = new Map(base.stocks.map((s) => [s.address, s]));
  const add: IndexedMarket[] = [];
  const newStocks: StockToken[] = [];
  let all = base.allMarkets;
  for (let from = base.head + 1; from <= latest; from += LOG_SPAN) {
    const to = Math.min(latest, from + LOG_SPAN - 1);
    const logs = await rpc<{ topics: string[]; data: string; blockNumber: string; transactionHash: string }[]>("eth_getLogs", [
      { address: MORPHO, topics: [CREATE_MARKET_TOPIC], fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` },
    ]);
    for (const l of logs) {
      all++;
      const [p] = decodeAbiParameters(
        [{ type: "tuple", components: [{ name: "loanToken", type: "address" }, { name: "collateralToken", type: "address" }, { name: "oracle", type: "address" }, { name: "irm", type: "address" }, { name: "lltv", type: "uint256" }] }],
        l.data as `0x${string}`,
      );
      const coll = p.collateralToken.toLowerCase();
      if (!known.has(coll)) {
        if (coll === "0x0000000000000000000000000000000000000000" || !(await isStock(coll).catch(() => false))) continue;
        const [sym, name, uid] = await Promise.all([ethCall(coll, "0x95d89b41"), ethCall(coll, "0x06fdde03"), ethCall(coll, "0xf514ce36")]);
        const s = { address: coll, symbol: stringAt(sym) ?? coll.slice(0, 8), name: stringAt(name) ?? "", uid: `0x${wordAt(uid, 0)?.toString(16).padStart(64, "0")}`, block: Number(BigInt(l.blockNumber)) };
        known.set(coll, s);
        newStocks.push(s);
      }
      add.push({ id: l.topics[1], loanToken: p.loanToken.toLowerCase(), collateralToken: coll, oracle: p.oracle.toLowerCase(), irm: p.irm.toLowerCase(), lltv: p.lltv.toString(), block: Number(BigInt(l.blockNumber)), tx: l.transactionHash });
    }
  }
  // A loan token the index never saw (neither USDG nor WETH): read its symbol and decimals.
  const loans = [...base.loanTokens];
  for (const m of add) {
    if (loans.some((l) => l.address === m.loanToken)) continue;
    const [sym, dec, name] = await Promise.all([ethCall(m.loanToken, "0x95d89b41"), ethCall(m.loanToken, "0x313ce567"), ethCall(m.loanToken, "0x06fdde03")]);
    loans.push({ address: m.loanToken, symbol: stringAt(sym) ?? "?", decimals: Number(wordAt(dec, 0) ?? 18n), name: stringAt(name) ?? "" });
  }
  return { ...base, head: latest, allMarkets: all, markets: [...base.markets, ...add], stocks: [...base.stocks, ...newStocks], loanTokens: loans, extraMarkets: add.length };
}

export async function getIndex(): Promise<Index> {
  const c = g.__collatraIndex;
  if (c && Date.now() - c.at < INDEX_TTL_MS) return c.value;
  if (c?.pending) return c.value;
  const prev = c?.value ?? baseIndex();
  const pending = extend(baseIndex())
    .then((v) => {
      g.__collatraIndex = { at: Date.now(), value: v };
      return v;
    })
    .catch(() => {
      g.__collatraIndex = { at: Date.now() - INDEX_TTL_MS + 60_000, value: prev };
      return prev;
    });
  g.__collatraIndex = { at: c?.at ?? 0, value: prev, pending };
  // First call: wait for the extension (bounded); later calls get the previous index while it refreshes.
  return c ? prev : Promise.race([pending, new Promise<Index>((r) => setTimeout(() => r(prev), 8_000))]);
}

async function readNow(): Promise<MatrixView> {
  const idx = await getIndex();
  const symbols = [...new Set(idx.markets.map((m) => idx.stocks.find((s) => s.address === m.collateralToken)?.symbol ?? ""))].filter(Boolean);
  const live: LiveData = await readLive(idx.markets, referenceFeeds(symbols, PUBLISHED, referenceFeed), multicallExec(ethCall));
  return buildView(live, idx, PUBLISHED);
}

/**
 * The current matrix. Served from memory for 90 s; after that the previous read is served while a new one runs. The very first
 * request waits for the read. Null with an error only when no read has ever succeeded on this instance.
 */
export async function getMatrix(): Promise<{ view: MatrixView | null; error: string | null; ageSec: number | null }> {
  const c = g.__collatraLive;
  const fresh = c?.value && Date.now() - c.at < LIVE_TTL_MS;
  if (!fresh && !c?.pending) {
    const pending = readNow()
      .then((v) => {
        g.__collatraLive = { at: Date.now(), value: v };
        return v;
      })
      .catch((e: unknown) => {
        g.__collatraLive = { at: c?.at ?? 0, value: c?.value ?? null, error: e instanceof Error ? e.message.slice(0, 200) : "read failed" };
        throw e;
      });
    pending.catch(() => {});
    g.__collatraLive = { at: c?.at ?? 0, value: c?.value ?? null, pending };
  }
  const now = g.__collatraLive!;
  if (now.value) return { view: now.value, error: null, ageSec: Math.round((Date.now() - now.at) / 1000) };
  try {
    const v = await now.pending!;
    return { view: v, error: null, ageSec: 0 };
  } catch (e) {
    return { view: null, error: e instanceof Error ? e.message.slice(0, 200) : "The chain could not be read.", ageSec: null };
  }
}

/** Market ids and params the browser needs to read one stock's markets itself. */
export async function marketsOf(symbol: string): Promise<IndexedMarket[]> {
  const idx = await getIndex();
  const st = idx.stocks.find((s) => s.symbol.toUpperCase() === symbol.toUpperCase());
  return st ? idx.markets.filter((m) => m.collateralToken === st.address) : [];
}

/** One market read fresh (state, oracle getters, every feed it names, rate), with its row. Null when the id is not indexed. */
export async function readOne(id: string): Promise<{ market: IndexedMarket; live: LiveData; view: MatrixView; idx: Index } | null> {
  const idx = await getIndex();
  const m = idx.markets.find((x) => x.id.toLowerCase() === id.toLowerCase());
  if (!m) return null;
  const sym = idx.stocks.find((s) => s.address === m.collateralToken)?.symbol ?? "";
  const live = await readLive([m], referenceFeeds(sym ? [sym] : [], PUBLISHED, referenceFeed), multicallExec(ethCall));
  return { market: m, live, view: buildView(live, idx, PUBLISHED), idx };
}

/** Is `id` a market the index knows (cheap, no chain read)? */
export async function knownMarket(id: string): Promise<IndexedMarket | null> {
  const idx = await getIndex();
  return idx.markets.find((x) => x.id.toLowerCase() === id.toLowerCase()) ?? null;
}
