import Link from "next/link";
import { notFound } from "next/navigation";
import { CHAIN, explorerAddress, explorerTx } from "@/config/brand";
import { ADAPTIVE_IRM } from "@/config/chainfacts";
import { recorderLive } from "@/config/contracts";
import { DataError } from "@/components/site/DataError";
import { RecordPanel } from "@/components/matrix/RecordPanel";
import { SourceStatus } from "@/components/matrix/SourceStatus";
import { StockLogo } from "@/components/matrix/StockLogo";
import { expectedScale, feedsForSymbol } from "@/lib/morpho";
import { flagWords } from "@/lib/recorder";
import { knownMarket, PUBLISHED, readOne } from "@/lib/server/matrix";
import { recorderBook } from "@/lib/server/recorder";
import { pageMeta } from "@/lib/seo";
import { age, amount, pct, short, spct, usdc, usdp, utc } from "@/lib/format";

export const dynamic = "force-dynamic";
type P = { params: Promise<{ id: string }> };
const ZERO = "0x0000000000000000000000000000000000000000";

export async function generateMetadata({ params }: P) {
  const id = (await params).id.toLowerCase();
  return pageMeta({
    path: `/market/${id}`,
    title: `Morpho market ${id.slice(0, 10)}…: oracle and liquidity`,
    description: `One Morpho market on ${CHAIN.name} with a stock token as collateral: loan-to-value, the oracle and the feeds it reads, borrowable liquidity, rate and on-chain snapshots. Data, not advice.`,
    noindex: true,
  });
}

export default async function MarketPage({ params }: P) {
  const id = (await params).id.toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(id) || !(await knownMarket(id))) notFound();
  const one = await readOne(id).catch(() => null);
  if (!one) return <div className="cx-wrap cx-page"><DataError what="this market" /></div>;
  const { market, live, view } = one;
  const row = view.markets[0];
  const probe = live.oracles[market.oracle.toLowerCase()];
  const stock = one.idx.stocks.find((s) => s.address === market.collateralToken);
  const published = new Map(PUBLISHED.map((f) => [f.address, f]));
  const own = new Set(feedsForSymbol(row.symbol, PUBLISHED).map((f) => f.address));
  const named = probe
    ? ([
        ["BASE_FEED_1", probe.baseFeed1],
        ["BASE_FEED_2", probe.baseFeed2],
        ["QUOTE_FEED_1", probe.quoteFeed1],
        ["QUOTE_FEED_2", probe.quoteFeed2],
      ] as const).filter(([, a]) => a && a !== ZERO)
    : [];
  const decs = (list: (string | null)[]) => list.filter((a): a is string => !!a && a !== ZERO).map((a) => live.feeds[a]?.decimals ?? 0);
  const expected = probe && row.collateralDecimals !== null ? expectedScale(row.loan.decimals, row.collateralDecimals, decs([probe.baseFeed1, probe.baseFeed2]), decs([probe.quoteFeed1, probe.quoteFeed2])) : null;
  const { book } = await recorderBook();
  const snaps = (book?.snapshots ?? []).filter((s) => s.id.toLowerCase() === id).slice(-30).reverse();

  return (
    <div className="cx-wrap cx-page grid gap-8">
      <nav aria-label="Breadcrumb" className="text-[13px] text-[var(--color-muted)]">
        <Link href="/matrix" className="cx-link">Matrix</Link> /{" "}
        <Link href={`/stock/${row.symbol}`} className="cx-link">{row.symbol}</Link> / market
      </nav>
      <header className="flex flex-wrap items-center gap-4">
        <StockLogo symbol={row.symbol} size={56} />
        <div className="min-w-0">
          <h1 className="text-[28px] font-bold leading-9 sm:text-[36px] sm:leading-[44px]">
            {row.symbol} collateral, borrow {row.loan.symbol}
          </h1>
          <p className="cx-mono text-[12px] text-[var(--color-muted)] [overflow-wrap:anywhere]">{id}</p>
        </div>
      </header>

      <div className="cx-kpis" data-testid="market-kpis">
        <div>
          <div className="k">LLTV (liquidation loan-to-value)</div>
          <div className="v">{pct(row.lltv)}</div>
        </div>
        <div>
          <div className="k">Borrowable now</div>
          <div className="v">{usdc(row.available.usd)}</div>
          <div className="text-[12px] text-[var(--color-muted)]">{amount(row.available.units, row.loan.symbol)}</div>
        </div>
        <div>
          <div className="k">Borrowed · utilization</div>
          <div className="v">{usdc(row.borrowed.usd)} · {row.supplied.units > 0 ? pct(row.utilization) : "—"}</div>
        </div>
        <div>
          <div className="k">Borrow APY · supply APY</div>
          <div className="v">{row.borrowApy === null ? "—" : pct(row.borrowApy, 2)} · {row.supplyApy === null ? "—" : pct(row.supplyApy, 2)}</div>
        </div>
      </div>
      <p className="-mt-4 text-[13px] leading-5 text-[var(--color-dim)]">
        Read at {utc(live.readAt)}. Rates come from the rate model&apos;s borrowRateView for the current state{market.irm.toLowerCase() === ADAPTIVE_IRM ? " (Morpho's adaptive curve model)" : ""} and change
        with every borrow or repay; they are not a promise of any return. Totals are Morpho&apos;s stored values; the market last accrued{" "}
        {row.lastUpdate ? `${age(live.readAt - row.lastUpdate)} before the read` : "never"}.
      </p>

      <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="cx-card grid content-start gap-4 p-5 sm:p-6" data-testid="oracle-detail">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="cx-h3">Oracle</h2>
            <span className={`cx-chip ${row.tone}`}>{row.categoryShort}</span>
          </div>
          <p className="text-[15px] font-semibold">{row.categoryLabel}</p>
          <ul className="grid gap-1.5 text-[14px] leading-6 text-[var(--color-muted)]">
            {row.reasons.map((r) => (
              <li key={r}>· {r}</li>
            ))}
          </ul>
          <dl className="grid gap-3 text-[14px] sm:grid-cols-2">
            <div>
              <dt className="cx-label">Address</dt>
              <dd>
                <a className="cx-link cx-mono" href={explorerAddress(market.oracle)} target="_blank" rel="noreferrer">{short(market.oracle, 10, 6)}</a>
              </dd>
            </div>
            <div>
              <dt className="cx-label">Source code</dt>
              <dd><SourceStatus address={market.oracle} /></dd>
            </div>
            <div>
              <dt className="cx-label">Created by Morpho&apos;s oracle factory</dt>
              <dd>{probe?.fromFactory === null || !probe ? "could not be read" : probe.fromFactory ? "yes" : "no"}</dd>
            </div>
            <div>
              <dt className="cx-label">Can it be changed?</dt>
              <dd>
                {probe?.fromFactory
                  ? "The oracle itself is fixed at creation (no owner, feeds and scale are immutable). The Chainlink proxies it reads are run by Chainlink."
                  : probe?.owner
                    ? `owner() answers ${short(probe.owner)}: an owner may be able to change it. Read the source.`
                    : "Unknown: not a factory oracle and no owner() answer. Read the source."}
              </dd>
            </div>
            <div>
              <dt className="cx-label">price() (1e36 scale)</dt>
              <dd className="cx-mono [overflow-wrap:anywhere]">{probe?.price ?? "no answer"}</dd>
            </div>
            <div>
              <dt className="cx-label">One {row.symbol} in {row.loan.symbol}</dt>
              <dd>
                {row.unitPrice === null ? "—" : row.loan.symbol === "WETH" ? `${row.unitPrice.toPrecision(6)} WETH` : usdp(row.unitPrice)} · vs published feed{" "}
                <span className={row.deviationFlag ? "cx-bad" : ""}>{spct(row.deviation)}</span>
              </dd>
            </div>
            {probe?.scaleFactor ? (
              <div className="sm:col-span-2">
                <dt className="cx-label">SCALE_FACTOR, read vs expected from the decimals</dt>
                <dd className="cx-mono text-[12.5px] [overflow-wrap:anywhere]">
                  {probe.scaleFactor} vs {expected === null ? "—" : expected.toString()} {expected !== null && expected.toString() === probe.scaleFactor ? "(equal)" : ""}
                </dd>
              </div>
            ) : null}
          </dl>
          {named.length ? (
            <div className="grid gap-2">
              <h3 className="cx-label">Feeds the oracle names</h3>
              {named.map(([k, a]) => {
                const f = live.feeds[a!];
                const pub = published.get(a!);
                return (
                  <div key={k} className="rounded-2xl bg-white/[0.03] px-4 py-3 text-[13.5px]">
                    <span className="font-semibold">{k}</span>{" "}
                    <a className="cx-link cx-mono" href={explorerAddress(a!)} target="_blank" rel="noreferrer">{short(a!, 8, 6)}</a>
                    <span className="block text-[var(--color-muted)]">
                      {pub ? `Published by Chainlink: ${pub.name} (${pub.kind === "svr" ? "SVR proxy" : "standard proxy"})${own.has(a!) ? ", this stock's feed" : ""}` : "Not in Chainlink's published list for this chain"}
                      {f?.answer !== null && f?.answer !== undefined && f.decimals !== null ? ` · answer ${(Number(f.answer) / 10 ** f.decimals).toLocaleString("en-US", { maximumFractionDigits: 6 })}` : " · no answer"}
                      {f?.updatedAt ? ` · updated ${age(live.readAt - f.updatedAt)} before the read` : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
        <div className="grid content-start gap-4">
          <div className="cx-card grid gap-3 p-5 sm:p-6">
            <h2 className="cx-h3">Market parameters</h2>
            <dl className="grid gap-2 text-[13.5px]">
              {[
                ["Collateral", stock ? `${stock.symbol} (official stock token)` : market.collateralToken, market.collateralToken],
                ["Loan token", row.loan.symbol, market.loanToken],
                ["Rate model", market.irm.toLowerCase() === ADAPTIVE_IRM ? "Adaptive curve" : "Other", market.irm],
              ].map(([k, v, a]) => (
                <div key={k} className="flex flex-wrap justify-between gap-2">
                  <dt className="text-[var(--color-muted)]">{k}</dt>
                  <dd>
                    {v} <a className="cx-link cx-mono" href={explorerAddress(a)} target="_blank" rel="noreferrer">{short(a)}</a>
                  </dd>
                </div>
              ))}
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-[var(--color-muted)]">LLTV raw</dt>
                <dd className="cx-mono">{market.lltv}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-[var(--color-muted)]">Created</dt>
                <dd>
                  block {market.block.toLocaleString("en-US")} ·{" "}
                  <a className="cx-link cx-mono" href={explorerTx(market.tx)} target="_blank" rel="noreferrer">{short(market.tx)}</a>
                </dd>
              </div>
            </dl>
          </div>
          <RecordPanel id={id} />
        </div>
      </section>

      <section className="grid gap-3" data-testid="snapshots">
        <h2 className="cx-h2">On-chain snapshots</h2>
        {!recorderLive() ? (
          <p className="cx-note">None yet: CollatraRecorder is not deployed yet.</p>
        ) : snaps.length === 0 ? (
          <p className="cx-note">No snapshot of this market yet. The record button above makes the first one.</p>
        ) : (
          <div className="cx-table-card overflow-x-auto">
            <table className="cx-table min-w-[720px]">
              <thead>
                <tr>
                  <th>Time (block)</th>
                  <th>price()</th>
                  <th>Supply</th>
                  <th>Borrow</th>
                  <th>Flags</th>
                  <th>Recorder</th>
                </tr>
              </thead>
              <tbody>
                {snaps.map((s) => (
                  <tr key={`${s.tx}-${s.index}`}>
                    <td>
                      <a className="cx-link" href={explorerTx(s.tx)} target="_blank" rel="noreferrer">{utc(s.timestamp)}</a>
                    </td>
                    <td className="cx-mono">{s.flags & 1 ? short(s.price, 10, 4) : "no answer"}</td>
                    <td className="cx-mono">{s.supply}</td>
                    <td className="cx-mono">{s.borrow}</td>
                    <td>{flagWords(s.flags).join(", ")}</td>
                    <td className="cx-mono">{short(s.recorder)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
