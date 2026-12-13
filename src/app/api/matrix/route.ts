import { allowPublic, tooMany } from "@/lib/guard";
import { getMatrix } from "@/lib/server/matrix";
import { getStore } from "@/lib/server/store";
import { fail, ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/*
 * GET /api/matrix[?stock=NVDA]: every Morpho Blue market on Robinhood Chain whose collateral is an official stock token, read
 * from the chain (at most 90 s old), with the oracle category and the reasons. Data, not advice.
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "matrix", 30, 1200))) return tooMany();
  const stock = new URL(request.url).searchParams.get("stock")?.toUpperCase().slice(0, 16) ?? null;
  const { view, error, ageSec } = await getMatrix();
  if (!view) return fail(new Error(error ?? "no data"));
  const markets = stock ? view.markets.filter((m) => m.symbol === stock) : view.markets;
  return ok(
    {
      readAt: view.readAt,
      ageSec,
      note: "Data, not advice. Totals are Morpho's stored values (interest since the market's last update is not added). USD uses Chainlink's USDG / USD and ETH / USD feeds.",
      totals: view.totals,
      usdg: view.usdg,
      eth: view.eth,
      index: view.index,
      stocks: stock ? view.stocks.filter((s) => s.symbol === stock) : view.stocks,
      markets,
    },
    30,
  );
}
