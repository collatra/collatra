"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { readInBrowser, type ReadPath } from "@/lib/browserRead";
import { buildView, type MarketRow } from "@/lib/view";
import type { IndexedMarket, LoanToken, PublishedFeed, StockToken } from "@/lib/morpho";
import { pct, short, spct, usdc, usdp } from "@/lib/format";
import { CheckIcon, PlayIcon } from "@/components/site/Icons";

export type PageRow = { id: string; lltv: number; category: string; unitPrice: number | null; availableUsd: number | null };

type Props = {
  ticker: string;
  markets: IndexedMarket[];
  stocks: StockToken[];
  loanTokens: LoanToken[];
  published: PublishedFeed[];
  referenceFeeds: string[];
  page: PageRow[];
  pageReadAt: number | null;
  /** Start on mount when the URL hash asks for it (#read). */
  autoHash?: string;
};

type Done = { rows: MarketRow[]; path: ReadPath; block: number | null; ms: number; readAt: number };

/*
 * "Read <TICKER> markets now": this browser reads every market of one stock and its oracles itself (market(), price(), the
 * feeds the oracle names, the rate model) and puts its own numbers next to the ones on this page. No wallet, no transaction.
 */
export function ProofRun({ ticker, markets, stocks, loanTokens, published, referenceFeeds, page, pageReadAt, autoHash = "read" }: Props) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const run = useCallback(async () => {
    setState("busy");
    setError(null);
    try {
      const r = await readInBrowser(markets, referenceFeeds);
      const view = buildView(r.live, { stocks, loanTokens, allMarkets: 0, head: 0, generatedAt: "" }, published);
      setDone({ rows: view.markets, path: r.path, block: r.block, ms: r.ms, readAt: r.live.readAt });
      setState("done");
    } catch (e) {
      setError(e instanceof Error && /timeout|abort/i.test(e.message) ? "The chain's RPC did not answer in time. Try again in a minute." : "The chain could not be reached from this browser, and the site's relay did not answer either. Try again in a minute.");
      setState("error");
    }
  }, [markets, referenceFeeds, stocks, loanTokens, published]);

  useEffect(() => {
    const go = () => {
      if (!started.current && window.location.hash === `#${autoHash}`) {
        started.current = true;
        document.getElementById(autoHash)?.scrollIntoView({ block: "start" });
        void run();
      }
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, [autoHash, run]);

  const byId = new Map(page.map((p) => [p.id, p]));
  const compare = done?.rows.map((r) => {
    const p = byId.get(r.id);
    const sameLltv = p ? p.lltv === r.lltv : false;
    const sameCat = p ? p.category === r.category : false;
    const priceDiff = p && p.unitPrice !== null && r.unitPrice !== null && p.unitPrice !== 0 ? r.unitPrice / p.unitPrice - 1 : null;
    return { r, p, same: sameLltv && sameCat, priceDiff };
  });
  const matched = compare?.filter((c) => c.same).length ?? 0;

  return (
    <section id={autoHash} className="cx-card scroll-mt-24 p-5 sm:p-8" data-testid="proof-run">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-[620px]">
          <h2 className="cx-h2">Read {ticker} markets yourself</h2>
          <p className="mt-2 text-[15px] leading-6 text-[var(--color-muted)]">
            One click, no wallet. This browser asks the chain for every {ticker} market on Morpho ({markets.length}), calls each oracle&apos;s price(),
            reads the feeds it names and the rate model, then compares its own numbers with the table on this page.
          </p>
        </div>
        <button type="button" className="cx-btn primary lg" onClick={run} disabled={state === "busy"} data-testid="proof-button">
          {state === "busy" ? <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white cx-spin" aria-hidden="true" /> : <PlayIcon size={16} />}
          {state === "busy" ? "Reading the chain…" : state === "done" ? "Read again" : `Read ${ticker} markets now`}
        </button>
      </div>

      <div aria-live="polite">
        {state === "error" && error ? <p className="cx-alert mt-5">{error}</p> : null}
        {done && compare ? (
          <div className="mt-6 grid gap-4" data-testid="proof-result">
            <p className="cx-note">
              <strong>
                {matched} of {compare.length} markets
              </strong>{" "}
              have the same loan-to-value and the same oracle category as this page. Read through {done.path.label}
              {done.block !== null ? `, at block ${done.block.toLocaleString("en-US")}` : ""}, in {(done.ms / 1000).toFixed(1)} s. Prices and liquidity move
              between reads{pageReadAt ? ` (the page was read ${Math.max(0, done.readAt - pageReadAt)} s before this)` : ""}, so small differences there are
              expected. A matching result says the page shows what the chain says; it is not a safety guarantee for any market.
            </p>
            <div className="cx-table-card overflow-x-auto">
              <table className="cx-table min-w-[720px]">
                <thead>
                  <tr>
                    <th>Market</th>
                    <th>LLTV</th>
                    <th>Oracle</th>
                    <th>price() per {ticker}</th>
                    <th>vs page</th>
                    <th>Borrowable</th>
                    <th>Same as page</th>
                  </tr>
                </thead>
                <tbody>
                  {compare.map(({ r, p, same, priceDiff }) => (
                    <tr key={r.id}>
                      <td>
                        <Link className="cx-link cx-mono" href={`/market/${r.id}`}>
                          {short(r.id, 8, 4)}
                        </Link>
                        <span className="sub">borrow {r.loan.symbol}</span>
                      </td>
                      <td>{pct(r.lltv)}</td>
                      <td>
                        <span className={`cx-chip ${r.tone}`}>{r.categoryShort}</span>
                      </td>
                      <td>{r.unitPrice === null ? "no answer" : r.loan.symbol === "WETH" ? `${r.unitPrice.toPrecision(5)} WETH` : usdp(r.unitPrice)}</td>
                      <td>{priceDiff === null ? "—" : spct(priceDiff)}</td>
                      <td>{usdc(r.available.usd)}</td>
                      <td>
                        {p ? (
                          same ? (
                            <span className="inline-flex items-center gap-1 cx-ok">
                              <CheckIcon size={14} /> yes
                            </span>
                          ) : (
                            <span className="cx-warn">differs</span>
                          )
                        ) : (
                          <span className="cx-dim">not on page</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
