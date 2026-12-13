/*
 * Turns one live read (lib/morpho.ts readLive) into the rows the pages show. Pure: the server and the browser build the same
 * view from the same read, so the "read it yourself" button can compare its own numbers with the page.
 */
import { ETH_USD_FEED, USDG_USD_FEED } from "@/config/chainfacts";
import {
  available,
  CATEGORY_WORDS,
  classify,
  DEVIATION_FLAG,
  lltvOf,
  loanUsd,
  rateToApy,
  supplyApy,
  units,
  utilization,
  type LiveData,
  type LoanToken,
  type OracleCategory,
  type PublishedFeed,
  type StockToken,
} from "@/lib/morpho";

export type Amount = { raw: string; units: number; usd: number | null };

export type MarketRow = {
  id: string;
  symbol: string;
  stockName: string;
  collateral: string;
  collateralDecimals: number | null;
  loan: { address: string; symbol: string; decimals: number };
  irm: string;
  lltv: number;
  oracle: string;
  category: OracleCategory;
  categoryLabel: string;
  categoryShort: string;
  tone: "ok" | "warn" | "flag" | "unknown";
  reasons: string[];
  /** Oracle price vs the stock's published feed, fraction; null when either side is missing. */
  deviation: number | null;
  deviationFlag: boolean;
  unitPrice: number | null;
  feedUsd: number | null;
  feedAddress: string | null;
  feedUpdatedAt: number | null;
  supplied: Amount;
  borrowed: Amount;
  available: Amount;
  utilization: number;
  borrowApy: number | null;
  supplyApy: number | null;
  lastUpdate: number | null;
  created: { block: number; tx: string };
  exists: boolean;
};

export type StockRow = {
  symbol: string;
  name: string;
  address: string;
  markets: number;
  live: number;
  maxLltv: number;
  maxLltvPublished: number | null;
  availableUsd: number;
  borrowedUsd: number;
  suppliedUsd: number;
  categories: Partial<Record<OracleCategory, number>>;
  loanSymbols: string[];
  lowestBorrowApy: number | null;
  feedUsd: number | null;
  feedUpdatedAt: number | null;
};

export type FeedPrice = { answer: number | null; updatedAt: number | null };

export type MatrixView = {
  readAt: number;
  allMarkets: number;
  totals: { markets: number; stocks: number; live: number; availableUsd: number; borrowedUsd: number; suppliedUsd: number; categories: Partial<Record<OracleCategory, number>> };
  stocks: StockRow[];
  markets: MarketRow[];
  usdg: FeedPrice;
  eth: FeedPrice;
  index: { head: number; generatedAt: string; extraMarkets: number };
};

const amt = (raw: bigint, loan: LoanToken | undefined, live: LiveData): Amount => ({
  raw: raw.toString(),
  units: loan ? units(raw, loan.decimals) : 0,
  usd: loanUsd(raw, loan, live.feeds),
});

const price = (live: LiveData, feed: string): FeedPrice => {
  const f = live.feeds[feed];
  return { answer: f && f.answer !== null && f.decimals !== null ? Number(f.answer) / 10 ** f.decimals : null, updatedAt: f?.updatedAt ?? null };
};

export function buildView(
  live: LiveData,
  idx: { stocks: StockToken[]; loanTokens: LoanToken[]; allMarkets: number; head: number; generatedAt: string; extraMarkets?: number },
  published: PublishedFeed[],
): MatrixView {
  const stockBy = new Map(idx.stocks.map((s) => [s.address.toLowerCase(), s]));
  const loanBy = new Map(idx.loanTokens.map((l) => [l.address.toLowerCase(), l]));
  const markets: MarketRow[] = live.markets.map((m) => {
    const stock = stockBy.get(m.collateralToken.toLowerCase());
    const loan = loanBy.get(m.loanToken.toLowerCase());
    const symbol = stock?.symbol ?? "?";
    const colDec = live.collateralDecimals[m.collateralToken.toLowerCase()] ?? null;
    const c = classify(m, live.oracles[m.oracle.toLowerCase()], { symbol, loan, collateralDecimals: colDec, published, feeds: live.feeds });
    const w = CATEGORY_WORDS[c.category];
    const s = m.state;
    return {
      id: m.id,
      symbol,
      stockName: stock?.name ?? "",
      collateral: m.collateralToken.toLowerCase(),
      collateralDecimals: colDec,
      loan: { address: m.loanToken.toLowerCase(), symbol: loan?.symbol ?? "?", decimals: loan?.decimals ?? 18 },
      irm: m.irm,
      lltv: lltvOf(m.lltv),
      oracle: m.oracle.toLowerCase(),
      category: c.category,
      categoryLabel: w.label,
      categoryShort: w.short,
      tone: w.tone,
      reasons: c.reasons,
      deviation: c.deviation,
      deviationFlag: c.deviation !== null && Math.abs(c.deviation) > DEVIATION_FLAG,
      unitPrice: c.unitPrice,
      feedUsd: c.feedUsd,
      feedAddress: c.feedAddress,
      feedUpdatedAt: c.feedUpdatedAt,
      supplied: amt(s ? BigInt(s.totalSupplyAssets) : 0n, loan, live),
      borrowed: amt(s ? BigInt(s.totalBorrowAssets) : 0n, loan, live),
      available: amt(available(s), loan, live),
      utilization: utilization(s),
      borrowApy: rateToApy(m.borrowRate),
      supplyApy: supplyApy(m.borrowRate, s),
      lastUpdate: s ? Number(s.lastUpdate) : null,
      created: { block: m.block, tx: m.tx },
      exists: s !== null,
    };
  });

  const bySym = new Map<string, MarketRow[]>();
  for (const r of markets) bySym.set(r.symbol, [...(bySym.get(r.symbol) ?? []), r]);
  const stocks: StockRow[] = [...bySym.entries()].map(([symbol, rows]) => {
    const st = idx.stocks.find((s) => s.symbol === symbol);
    const liveRows = rows.filter((r) => BigInt(r.supplied.raw) > 0n);
    const cats: Partial<Record<OracleCategory, number>> = {};
    for (const r of rows) cats[r.category] = (cats[r.category] ?? 0) + 1;
    const pub = rows.filter((r) => r.category === "published-feed");
    const apys = liveRows.map((r) => r.borrowApy).filter((x): x is number => x !== null);
    const withFeed = rows.find((r) => r.feedUsd !== null);
    return {
      symbol,
      name: st?.name ?? "",
      address: st?.address ?? rows[0].collateral,
      markets: rows.length,
      live: liveRows.length,
      maxLltv: Math.max(...rows.map((r) => r.lltv)),
      maxLltvPublished: pub.length ? Math.max(...pub.map((r) => r.lltv)) : null,
      availableUsd: rows.reduce((a, r) => a + (r.available.usd ?? 0), 0),
      borrowedUsd: rows.reduce((a, r) => a + (r.borrowed.usd ?? 0), 0),
      suppliedUsd: rows.reduce((a, r) => a + (r.supplied.usd ?? 0), 0),
      categories: cats,
      loanSymbols: [...new Set(rows.map((r) => r.loan.symbol))],
      lowestBorrowApy: apys.length ? Math.min(...apys) : null,
      feedUsd: withFeed?.feedUsd ?? null,
      feedUpdatedAt: withFeed?.feedUpdatedAt ?? null,
    };
  });
  stocks.sort((a, b) => b.availableUsd - a.availableUsd || b.live - a.live || a.symbol.localeCompare(b.symbol));

  const cats: Partial<Record<OracleCategory, number>> = {};
  for (const r of markets) cats[r.category] = (cats[r.category] ?? 0) + 1;
  return {
    readAt: live.readAt,
    allMarkets: idx.allMarkets,
    totals: {
      markets: markets.length,
      stocks: stocks.length,
      live: markets.filter((r) => BigInt(r.supplied.raw) > 0n).length,
      availableUsd: markets.reduce((a, r) => a + (r.available.usd ?? 0), 0),
      borrowedUsd: markets.reduce((a, r) => a + (r.borrowed.usd ?? 0), 0),
      suppliedUsd: markets.reduce((a, r) => a + (r.supplied.usd ?? 0), 0),
      categories: cats,
    },
    stocks,
    markets,
    usdg: price(live, USDG_USD_FEED),
    eth: price(live, ETH_USD_FEED),
    index: { head: idx.head, generatedAt: idx.generatedAt, extraMarkets: idx.extraMarkets ?? 0 },
  };
}

/** Reference feeds every read includes: the loan tokens' USD feeds and the comparison feed of each stock. */
export function referenceFeeds(symbols: string[], published: PublishedFeed[], pick: (s: string, p: PublishedFeed[]) => PublishedFeed | null): string[] {
  const out = new Set<string>([USDG_USD_FEED, ETH_USD_FEED]);
  for (const s of symbols) {
    const f = pick(s, published);
    if (f) out.add(f.address);
  }
  return [...out];
}
