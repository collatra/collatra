import Link from "next/link";
import { Suspense } from "react";
import { CHAIN } from "@/config/brand";
import { EXAMPLE_TICKER } from "@/config/contracts";
import { FlowField } from "@/components/flow/FlowField";
import { Counter } from "@/components/site/Counter";
import { DataError } from "@/components/site/DataError";
import { MatrixList } from "@/components/matrix/MatrixList";
import { getMatrix } from "@/lib/server/matrix";
import { pageMeta } from "@/lib/seo";
import { age } from "@/lib/format";
import { PlayIcon } from "@/components/site/Icons";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/matrix",
  title: "Collateral matrix: stock tokens on Morpho, Robinhood Chain",
  description: `Every Morpho market on ${CHAIN.name} that takes an official stock token as collateral, per stock: max loan-to-value, oracle, borrowable liquidity, rate and amount borrowed. Data, not advice.`,
});

const usd0 = { style: "currency", currency: "USD", maximumFractionDigits: 0 } as const;

async function Stats() {
  const { view, ageSec } = await getMatrix();
  if (!view) return <DataError />;
  const t = view.totals;
  return (
    <>
      <div className="grid w-full max-w-[860px] grid-cols-1 gap-6 text-center sm:grid-cols-3">
        <div className="grid justify-items-center gap-1">
          <span className="cx-stat-label">Borrowable now</span>
          <Counter value={Math.round(t.availableUsd)} format={usd0} className="cx-stat-value cx-dotted" testid="stat-available" />
        </div>
        <div className="grid justify-items-center gap-1">
          <span className="cx-stat-label">Already borrowed</span>
          <Counter value={Math.round(t.borrowedUsd)} format={usd0} className="cx-stat-value cx-dotted" testid="stat-borrowed" />
        </div>
        <div className="grid justify-items-center gap-1">
          <span className="cx-stat-label">Markets with supply</span>
          <span className="cx-stat-value cx-dotted" data-testid="stat-live">
            {t.live} <span className="text-[16px] text-white/60">of {t.markets}</span>
          </span>
        </div>
      </div>
      <p className="text-center text-[13px] leading-5 text-white/60">
        {t.markets} of the {view.allMarkets} Morpho markets on {CHAIN.name} take an official stock token as collateral ({t.stocks} stocks). Read
        from the chain {age(ageSec ?? 0)} ago; totals are Morpho&apos;s stored values before interest since each market&apos;s last update.
      </p>
    </>
  );
}

async function List() {
  const { view } = await getMatrix();
  if (!view) return null;
  return <MatrixList stocks={view.stocks} markets={view.markets.map((m) => ({ ...m, reasons: [] }))} />;
}

export default function MatrixPage() {
  return (
    <div className="cx-wrap cx-page grid gap-10">
      <section className="cx-hero-card" data-testid="matrix-hero">
        <FlowField />
        <h1>Collateral matrix</h1>
        <Suspense fallback={<p className="cx-pulse text-white/70">Reading every stock-collateral market…</p>}>
          <Stats />
        </Suspense>
        <Link href={`/stock/${EXAMPLE_TICKER}#read`} className="cx-btn primary xl w-full max-w-[300px]" data-testid="matrix-proof">
          <PlayIcon size={18} /> Read {EXAMPLE_TICKER} markets now
        </Link>
      </section>
      <section className="grid gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="cx-h2">Stock tokens you can borrow against</h2>
          <p className="text-[13px] text-[var(--color-muted)]">
            Data, not advice. <Link href="/method" className="cx-link">How each column is read</Link>
          </p>
        </div>
        <Suspense fallback={<div className="grid gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="cx-row h-[84px] cx-pulse" />)}</div>}>
          <List />
        </Suspense>
      </section>
    </div>
  );
}
