import Link from "next/link";
import { Suspense } from "react";
import { CHAIN, explorerAddress } from "@/config/brand";
import { DataError } from "@/components/site/DataError";
import { CATEGORY_WORDS, type OracleCategory } from "@/lib/morpho";
import { getMatrix } from "@/lib/server/matrix";
import { pageMeta } from "@/lib/seo";
import { age, short, spct, usdc } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/oracles",
  title: "Oracles behind stock-token markets on Robinhood Chain",
  description: `Every oracle used by a Morpho market with stock-token collateral on ${CHAIN.name}: is it Morpho's factory oracle over a published Chainlink feed, another feed, or a custom contract. Data, not advice.`,
});

const ORDER: OracleCategory[] = ["published-feed", "other-feed", "custom", "scale-mismatch", "no-price"];

async function Body() {
  const { view, ageSec } = await getMatrix();
  if (!view) return <DataError what="the oracles" />;
  const by = new Map<string, { oracle: string; category: OracleCategory; tone: string; short: string; markets: number; stocks: Set<string>; borrowedUsd: number; deviation: number | null; flag: boolean; firstId: string }>();
  for (const m of view.markets) {
    const o = by.get(m.oracle) ?? { oracle: m.oracle, category: m.category, tone: m.tone, short: m.categoryShort, markets: 0, stocks: new Set<string>(), borrowedUsd: 0, deviation: m.deviation, flag: false, firstId: m.id };
    o.markets++;
    o.stocks.add(m.symbol);
    o.borrowedUsd += m.borrowed.usd ?? 0;
    o.flag ||= m.deviationFlag;
    by.set(m.oracle, o);
  }
  const list = [...by.values()].sort((a, b) => b.borrowedUsd - a.borrowedUsd || b.markets - a.markets);
  const counts = ORDER.map((c) => ({ c, n: list.filter((o) => o.category === c).length, m: view.totals.categories[c] ?? 0 }));
  return (
    <>
      <div className="cx-kpis">
        {counts.slice(0, 4).map(({ c, n, m }) => (
          <div key={c}>
            <div className="k">{CATEGORY_WORDS[c].short}</div>
            <div className="v">
              {n} oracle{n === 1 ? "" : "s"} <span className="text-[13px] font-medium text-[var(--color-muted)]">· {m} markets</span>
            </div>
          </div>
        ))}
      </div>
      <p className="-mt-2 text-[13px] text-[var(--color-dim)]">
        {list.length} distinct oracles across {view.totals.markets} markets · no price: {counts[4].n} oracles ({counts[4].m} markets) · read {age(ageSec ?? 0)} ago
      </p>
      <div className="cx-table-card overflow-x-auto">
        <table className="cx-table min-w-[820px]" data-testid="oracle-table">
          <thead>
            <tr>
              <th>Oracle</th>
              <th>Category</th>
              <th>Stocks</th>
              <th>Markets</th>
              <th>Borrowed through it</th>
              <th>vs published feed</th>
            </tr>
          </thead>
          <tbody>
            {list.map((o) => (
              <tr key={o.oracle}>
                <td>
                  <a className="cx-link cx-mono" href={explorerAddress(o.oracle)} target="_blank" rel="noreferrer">
                    {short(o.oracle, 8, 6)}
                  </a>
                  <Link className="sub hover:text-white" href={`/market/${o.firstId}`}>
                    detail
                  </Link>
                </td>
                <td>
                  <span className={`cx-chip ${o.tone}`}>{o.short}</span>
                </td>
                <td>{[...o.stocks].join(", ")}</td>
                <td>{o.markets}</td>
                <td>{usdc(o.borrowedUsd)}</td>
                <td className={o.flag ? "cx-bad" : ""}>{spct(o.deviation)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function OraclesPage() {
  return (
    <div className="cx-wrap cx-page grid gap-6">
      <header className="grid gap-2">
        <h1 className="text-[32px] font-bold leading-10 sm:text-[40px] sm:leading-[48px]">Oracles</h1>
        <p className="max-w-[720px] text-[15px] leading-6 text-[var(--color-muted)]">
          A Morpho market is only as good as the price its oracle gives. Each oracle is put in one of five groups: Morpho&apos;s factory oracle
          over this stock&apos;s published Chainlink feed, the same with a scale that does not fit the decimals, a factory oracle over some other
          feed, a custom contract (unknown oracle: read its source), or one that does not answer price(). The groups describe, they do not
          judge: see the <Link href="/method" className="cx-link">method</Link>.
        </p>
      </header>
      <Suspense fallback={<div className="cx-kpis h-24 cx-pulse" />}>
        <Body />
      </Suspense>
    </div>
  );
}
