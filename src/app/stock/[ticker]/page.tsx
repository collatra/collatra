import Link from "next/link";
import { notFound } from "next/navigation";
import { CHAIN, explorerAddress } from "@/config/brand";
import { DataError } from "@/components/site/DataError";
import { ProofRun } from "@/components/matrix/ProofRun";
import { StockLogo } from "@/components/matrix/StockLogo";
import { feedsForSymbol } from "@/lib/morpho";
import { getIndex, getMatrix, PUBLISHED } from "@/lib/server/matrix";
import { proofProps } from "@/lib/server/proofProps";
import { pageMeta } from "@/lib/seo";
import { age, pct, short, spct, usdc, usdp } from "@/lib/format";

export const dynamic = "force-dynamic";

type P = { params: Promise<{ ticker: string }> };

export async function generateMetadata({ params }: P) {
  const t = (await params).ticker.toUpperCase().slice(0, 16);
  return pageMeta({
    path: `/stock/${t}`,
    title: `Borrow against ${t} on ${CHAIN.name}: markets, LTV, oracles`,
    description: `Every Morpho market on ${CHAIN.name} that takes the official ${t} stock token as collateral: liquidation loan-to-value, oracle and feed, borrowable liquidity, borrow rate. Data, not advice.`,
  });
}

export default async function StockPage({ params }: P) {
  const ticker = (await params).ticker.toUpperCase().slice(0, 16);
  const idx = await getIndex();
  const stock = idx.stocks.find((s) => s.symbol.toUpperCase() === ticker);
  if (!stock) notFound();
  const { view, ageSec } = await getMatrix();
  const row = view?.stocks.find((s) => s.symbol === stock.symbol) ?? null;
  const markets = (view?.markets ?? []).filter((m) => m.symbol === stock.symbol).sort((a, b) => (b.available.usd ?? 0) - (a.available.usd ?? 0) || b.lltv - a.lltv);
  const feeds = feedsForSymbol(stock.symbol, PUBLISHED);
  const proof = await proofProps(stock.symbol, view);

  return (
    <div className="cx-wrap cx-page grid gap-8">
      <nav aria-label="Breadcrumb" className="text-[13px] text-[var(--color-muted)]">
        <Link href="/matrix" className="cx-link">
          Matrix
        </Link>{" "}
        / {stock.symbol}
      </nav>
      <header className="flex flex-wrap items-center gap-4">
        <StockLogo symbol={stock.symbol} size={56} />
        <div className="min-w-0">
          <h1 className="text-[32px] font-bold leading-10 sm:text-[40px] sm:leading-[48px]">Borrow against {stock.symbol}</h1>
          <p className="text-[14px] text-[var(--color-muted)]">
            {stock.name} · official stock token{" "}
            <a className="cx-link cx-mono" href={explorerAddress(stock.address)} target="_blank" rel="noreferrer">
              {short(stock.address)}
            </a>{" "}
            (code and factory record checked)
          </p>
        </div>
      </header>

      {!view || !row ? (
        <DataError what={stock.symbol} />
      ) : (
        <>
          <div className="cx-kpis" data-testid="stock-kpis">
            <div>
              <div className="k">Highest LLTV</div>
              <div className="v">{pct(row.maxLltv)}</div>
            </div>
            <div>
              <div className="k">Highest LLTV, published feed</div>
              <div className="v">{row.maxLltvPublished === null ? "none" : pct(row.maxLltvPublished)}</div>
            </div>
            <div>
              <div className="k">Borrowable now</div>
              <div className="v">{usdc(row.availableUsd)}</div>
            </div>
            <div>
              <div className="k">Borrow APY, deepest market</div>
              <div className="v">{markets[0] && BigInt(markets[0].available.raw) > 0n && markets[0].borrowApy !== null ? pct(markets[0].borrowApy, 2) : "no liquidity"}</div>
            </div>
          </div>

          <section className="grid gap-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="cx-h2">
                {markets.length} {stock.symbol} market{markets.length === 1 ? "" : "s"}
              </h2>
              <p className="text-[13px] text-[var(--color-muted)]">Read {age(ageSec ?? 0)} ago · sorted by borrowable</p>
            </div>
            <div className="cx-table-card overflow-x-auto">
              <table className="cx-table min-w-[860px]" data-testid="stock-table">
                <thead>
                  <tr>
                    <th>Market</th>
                    <th>LLTV</th>
                    <th>Oracle</th>
                    <th>Oracle vs feed</th>
                    <th>Borrowable</th>
                    <th>Borrowed</th>
                    <th>Utilization</th>
                    <th>Borrow APY</th>
                  </tr>
                </thead>
                <tbody>
                  {markets.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <Link href={`/market/${m.id}`} className="cx-link cx-mono">
                          {short(m.id, 8, 4)}
                        </Link>
                        <span className="sub">borrow {m.loan.symbol}</span>
                      </td>
                      <td>{pct(m.lltv)}</td>
                      <td>
                        <span className={`cx-chip ${m.tone}`}>{m.categoryShort}</span>
                      </td>
                      <td className={m.deviationFlag ? "cx-bad" : ""}>{spct(m.deviation)}</td>
                      <td>{usdc(m.available.usd)}</td>
                      <td>{usdc(m.borrowed.usd)}</td>
                      <td>{BigInt(m.supplied.raw) > 0n ? pct(m.utilization) : "—"}</td>
                      <td>{m.borrowApy === null ? "—" : pct(m.borrowApy, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[13px] leading-5 text-[var(--color-dim)]">
              &quot;Oracle vs feed&quot; compares the oracle&apos;s price, turned into USD through the loan token&apos;s Chainlink feed, with {stock.symbol}&apos;s
              published Chainlink feed{row.feedUsd !== null ? ` (${usdp(row.feedUsd)}, updated ${age(view.readAt - (row.feedUpdatedAt ?? view.readAt))} before the read)` : ""}. More than 2%
              apart is flagged. Data, not advice; a matching price is not a safety guarantee.
            </p>
          </section>

          <section className="grid gap-3">
            <h2 className="cx-h2">Published Chainlink feeds for {stock.symbol}</h2>
            {feeds.length === 0 ? (
              <p className="cx-note">Chainlink&apos;s directory lists no feed for {stock.symbol} on {CHAIN.name}, so every oracle here is compared with nothing.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {feeds.map((f) => (
                  <li key={f.address} className="cx-card px-5 py-4">
                    <span className="block text-[14px] font-bold">{f.name}</span>
                    <span className="block text-[12px] text-[var(--color-muted)]">
                      {f.kind === "svr" ? "SVR proxy" : "Standard proxy"} · heartbeat {Math.round(f.heartbeat / 3600)} h · deviation {f.deviation}%
                    </span>
                    <a className="cx-link cx-mono text-[12px]" href={explorerAddress(f.address)} target="_blank" rel="noreferrer">
                      {f.address}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      <ProofRun {...proof} />
    </div>
  );
}
