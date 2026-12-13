import "server-only";
import { feedsForSymbol, referenceFeed } from "@/lib/morpho";
import { getIndex, PUBLISHED } from "@/lib/server/matrix";
import { referenceFeeds, type MatrixView } from "@/lib/view";
import { ETH_USD_FEED, USDG_USD_FEED } from "@/config/chainfacts";

/** Everything the browser needs to read one stock's markets itself, and the page's numbers to compare with. */
export async function proofProps(ticker: string, view: MatrixView | null) {
  const idx = await getIndex();
  const stock = idx.stocks.find((s) => s.symbol.toUpperCase() === ticker.toUpperCase());
  const markets = stock ? idx.markets.filter((m) => m.collateralToken === stock.address) : [];
  const published = PUBLISHED.filter((f) => feedsForSymbol(ticker, [f]).length > 0 || f.address === USDG_USD_FEED || f.address === ETH_USD_FEED);
  const page = (view?.markets ?? [])
    .filter((m) => m.symbol === ticker)
    .map((m) => ({ id: m.id, lltv: m.lltv, category: m.category, unitPrice: m.unitPrice, availableUsd: m.available.usd }));
  return {
    ticker,
    markets,
    stocks: stock ? [stock] : [],
    loanTokens: idx.loanTokens,
    published,
    referenceFeeds: referenceFeeds([ticker], PUBLISHED, referenceFeed),
    page,
    pageReadAt: view?.readAt ?? null,
  };
}
