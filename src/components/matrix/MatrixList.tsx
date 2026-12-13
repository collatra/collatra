"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { MarketRow, StockRow } from "@/lib/view";
import { pct, short, usdc } from "@/lib/format";
import { StockLogo } from "@/components/matrix/StockLogo";

type Filter = "all" | "funded" | "published" | "flagged";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "funded", label: "With liquidity" },
  { id: "published", label: "Published feed" },
  { id: "flagged", label: "Flagged" },
];
const flagged = (m: MarketRow) => m.tone === "flag" || m.deviationFlag;
/** Rate of the market with the most borrowable liquidity (the list is sorted that way); "no liquidity" when none has any. */
const deepest = (list: MarketRow[]) => {
  const top = list.find((m) => BigInt(m.available.raw) > 0n);
  return !top || top.borrowApy === null ? "no liquidity" : pct(top.borrowApy, 2);
};

/*
 * The stock list in the reference's vault-row form: one rounded row per stock token with label-over-value columns and a chevron
 * that opens the stock's markets. Filters and search narrow the rows; every number comes from the server's chain read.
 */
export function MatrixList({ stocks, markets }: { stocks: StockRow[]; markets: MarketRow[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const bySym = useMemo(() => {
    const m = new Map<string, MarketRow[]>();
    for (const r of markets) m.set(r.symbol, [...(m.get(r.symbol) ?? []), r]);
    for (const list of m.values()) list.sort((a, b) => (b.available.usd ?? 0) - (a.available.usd ?? 0) || b.lltv - a.lltv);
    return m;
  }, [markets]);
  const pass = (r: MarketRow) =>
    filter === "all" ? true : filter === "funded" ? BigInt(r.available.raw) > 0n : filter === "published" ? r.category === "published-feed" : flagged(r);
  const needle = q.trim().toUpperCase();
  const rows = stocks.filter((s) => (!needle || s.symbol.includes(needle) || s.name.toUpperCase().includes(needle)) && (bySym.get(s.symbol) ?? []).some(pass));
  const count = (f: Filter) => stocks.filter((s) => (bySym.get(s.symbol) ?? []).some((r) => (f === "all" ? true : f === "funded" ? BigInt(r.available.raw) > 0n : f === "published" ? r.category === "published-feed" : flagged(r)))).length;

  return (
    <div className="grid gap-4" data-testid="matrix-list">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="max-w-full overflow-x-auto">
          <div className="cx-seg" role="tablist" aria-label="Filter stocks">
            {FILTERS.map((f) => (
              <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={`cx-pill sm ${filter === f.id ? "on" : ""}`} onClick={() => setFilter(f.id)} data-testid={`filter-${f.id}`}>
                {f.label} <span className="text-[12px] text-[var(--color-dim)]">{count(f.id)}</span>
              </button>
            ))}
          </div>
        </div>
        <label className="w-full md:w-72">
          <span className="sr-only">Search a stock</span>
          <input className="cx-field" placeholder="Search a stock (TSLA, NVDA…)" value={q} onChange={(e) => setQ(e.target.value)} data-testid="matrix-search" />
        </label>
      </div>

      {rows.length === 0 ? <p className="cx-note">No stock matches this filter.</p> : null}
      <ul className="grid gap-3">
        {rows.map((s) => {
          const list = (bySym.get(s.symbol) ?? []).filter(pass);
          const isOpen = open === s.symbol;
          return (
            <li key={s.symbol} className="cx-row" data-testid="stock-row">
              <button type="button" className="cx-row-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.symbol)}>
                <span className="flex min-w-0 items-center gap-3">
                  <StockLogo symbol={s.symbol} />
                  <span className="min-w-0">
                    <span className="block truncate text-[18px] font-bold leading-7">{s.symbol}</span>
                    <span className="block truncate text-[12px] leading-4 text-[var(--color-muted)]">
                      {s.markets} market{s.markets === 1 ? "" : "s"} · borrow {s.loanSymbols.join(", ")}
                    </span>
                  </span>
                </span>
                <span className="cx-cell hidden md:block">
                  <span className="k">Max LTV (published feed)</span>
                  <span className="v">
                    {pct(s.maxLltv)} <span className="font-medium text-[var(--color-muted)]">({s.maxLltvPublished === null ? "none" : pct(s.maxLltvPublished)})</span>
                  </span>
                </span>
                <span className="cx-cell hidden md:block">
                  <span className="k">Borrowable</span>
                  <span className="v">{usdc(s.availableUsd)}</span>
                </span>
                <span className="cx-cell hidden md:block">
                  <span className="k">Borrowed</span>
                  <span className="v">{usdc(s.borrowedUsd)}</span>
                </span>
                <span className="cx-cell hidden md:block">
                  <span className="k">Borrow APY, deepest market</span>
                  <span className="v">{deepest(bySym.get(s.symbol) ?? [])}</span>
                </span>
                <svg className="cx-chev" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M4 6l4 4 4-4" />
                </svg>
                <span className="col-span-2 grid grid-cols-2 gap-3 md:hidden">
                  <span className="cx-cell">
                    <span className="k">Max LTV</span>
                    <span className="v">{pct(s.maxLltv)}</span>
                  </span>
                  <span className="cx-cell">
                    <span className="k">Borrowable</span>
                    <span className="v">{usdc(s.availableUsd)}</span>
                  </span>
                </span>
              </button>
              <div className={`cx-collapse ${isOpen ? "open" : ""}`}>
                <div>
                  {isOpen ? (
                    <div className="grid gap-2 px-3 pb-4 sm:px-5">
                      {list.map((m) => (
                        <Link key={m.id} href={`/market/${m.id}`} className="grid grid-cols-2 items-center gap-3 rounded-2xl bg-white/[0.03] px-4 py-3 transition-colors hover:bg-white/[0.07] md:grid-cols-[1.3fr_0.7fr_1.2fr_0.8fr_0.8fr_0.8fr]" data-testid="market-link">
                          <span className="cx-cell">
                            <span className="k">Market · borrow {m.loan.symbol}</span>
                            <span className="v cx-mono">{short(m.id, 8, 4)}</span>
                          </span>
                          <span className="cx-cell">
                            <span className="k">LLTV</span>
                            <span className="v">{pct(m.lltv)}</span>
                          </span>
                          <span className="cx-cell">
                            <span className="k">Oracle</span>
                            <span className="v">
                              <span className={`cx-chip ${m.tone}`}>{m.categoryShort}</span>
                              {m.deviationFlag ? <span className="ml-2 text-[12px] cx-bad">price off feed</span> : null}
                            </span>
                          </span>
                          <span className="cx-cell">
                            <span className="k">Borrowable</span>
                            <span className="v">{usdc(m.available.usd)}</span>
                          </span>
                          <span className="cx-cell">
                            <span className="k">Borrowed</span>
                            <span className="v">{usdc(m.borrowed.usd)}</span>
                          </span>
                          <span className="cx-cell">
                            <span className="k">Borrow APY</span>
                            <span className="v">{m.borrowApy === null ? "—" : pct(m.borrowApy, 2)}</span>
                          </span>
                        </Link>
                      ))}
                      <Link href={`/stock/${s.symbol}`} className="cx-btn mt-1 w-fit">
                        All {s.symbol} markets and the oracle check
                      </Link>
                    </div>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
