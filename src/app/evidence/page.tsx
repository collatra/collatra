import Link from "next/link";
import { BRAND, CHAIN, explorerAddress, explorerTx } from "@/config/brand";
import { MORPHO, NVDA, ORACLE_FACTORY, STOCK_FACTORY } from "@/config/chainfacts";
import { CONTRACTS, RECORDER_RULES, TEAM_SET, TEAM_WALLETS, recorderLive } from "@/config/contracts";
import { recorderBook } from "@/lib/server/recorder";
import { artifactFacts, ethUsd, evidenceRows, recorderCode } from "@/lib/server/evidence";
import { ethFromWei, short, utc } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({
  path: "/evidence",
  title: "Evidence: the CollatraRecorder contract and its snapshots",
  description: `The CollatraRecorder contract on ${CHAIN.name}: deploy state, sha256 of its creation code, constructor arguments, snapshots recorded so far and who recorded them, and the team's own transactions with gas read from each receipt.`,
});

export default async function EvidencePage() {
  const art = artifactFacts();
  const live = recorderLive();
  const [rows, price, size, { book }] = await Promise.all([evidenceRows().catch(() => []), ethUsd(), recorderCode(), recorderBook()]);
  const snaps = book?.snapshots ?? [];
  const recorders = new Set(snaps.map((s) => s.recorder));
  const outside = [...recorders].filter((r) => !TEAM_SET.has(r));
  const days = new Set(snaps.map((s) => Math.floor(s.timestamp / 86400))).size;
  const args = [
    ["Morpho Blue", MORPHO],
    ["Robinhood stock-token factory", STOCK_FACTORY],
    ["Morpho Chainlink oracle factory", ORACLE_FACTORY],
    ["Reference stock token (NVDA)", NVDA],
  ];

  return (
    <div className="cx-wrap cx-page grid gap-8">
      <header className="grid gap-2">
        <h1 className="text-[32px] font-bold leading-10 sm:text-[40px] sm:leading-[48px]">Evidence</h1>
        <p className="max-w-[720px] text-[15px] leading-6 text-[var(--color-muted)]">
          What can be checked about {BRAND.name} today, each item with the place to check it. Nothing here is typed in by hand: counts come
          from the contract&apos;s events, gas from transaction receipts.
        </p>
      </header>

      <section className="cx-card grid gap-4 p-5 sm:p-7" data-testid="contract-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="cx-h2">CollatraRecorder</h2>
          <span className={`cx-chip ${live ? "ok" : "unknown"}`}>{live ? "Deployed" : "Not deployed yet"}</span>
        </div>
        {live ? (
          <p className="text-[15px]">
            <a className="cx-link cx-mono" href={explorerAddress(CONTRACTS.recorder)} target="_blank" rel="noreferrer">
              {CONTRACTS.recorder}
            </a>{" "}
            · from block {CONTRACTS.deployBlock.toLocaleString("en-US")}
            {CONTRACTS.deployTx ? (
              <>
                {" "}·{" "}
                <a className="cx-link" href={explorerTx(CONTRACTS.deployTx)} target="_blank" rel="noreferrer">
                  deploy transaction
                </a>
              </>
            ) : null}{" "}
            · runtime code {size === null ? "could not be read" : `${size} bytes`}
          </p>
        ) : (
          <p className="cx-note">
            <strong>Not deployed yet.</strong> The contract is written and tested (unit, fuzz, invariant and mainnet-fork tests in the source),
            but no transaction has been sent, so there is no address, no snapshot and no measured gas on {CHAIN.name} yet. This page fills itself
            once the address is set.
          </p>
        )}
        <dl className="grid gap-3 text-[14px] sm:grid-cols-2">
          <div>
            <dt className="cx-label">Creation code</dt>
            <dd className="cx-mono [overflow-wrap:anywhere]">
              {art.codeBytes} bytes · sha256 {art.codeSha}
            </dd>
          </div>
          <div>
            <dt className="cx-label">Deploy data (code + constructor arguments)</dt>
            <dd className="cx-mono [overflow-wrap:anywhere]">
              {art.dataBytes} bytes · sha256 {art.dataSha}
            </dd>
          </div>
        </dl>
        <div>
          <h3 className="cx-label mb-2">Constructor arguments (fixed at deploy, no way to change them later)</h3>
          <ul className="grid gap-1.5 text-[14px]">
            {args.map(([k, a]) => (
              <li key={a} className="flex flex-wrap justify-between gap-2">
                <span className="text-[var(--color-muted)]">{k}</span>
                <a className="cx-link cx-mono" href={explorerAddress(a)} target="_blank" rel="noreferrer">
                  {a}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-[14px] leading-6 text-[var(--color-muted)]">
          Roles: there are none. No owner, admin, fee, pause or upgrade. Anyone may call record(id) or recordMany(ids) (at most {RECORDER_RULES.maxBatch}).
          It refuses markets Morpho does not know, collateral that is not an official stock token (checked by code hash and the factory&apos;s own
          record), and a second snapshot of the same market in the same hour. Oracle calls are capped at {RECORDER_RULES.oracleGas.toLocaleString("en-US")} gas
          and feed reads at {RECORDER_RULES.readGas.toLocaleString("en-US")}; a failing oracle is recorded as &quot;no price&quot;, never as a number.
        </p>
      </section>

      <section className="grid gap-3" data-testid="snapshot-stats">
        <h2 className="cx-h2">Snapshots recorded</h2>
        <div className="cx-kpis">
          <div>
            <div className="k">Snapshots</div>
            <div className="v">{live ? (book ? snaps.length : "unreadable") : 0}</div>
          </div>
          <div>
            <div className="k">Markets covered</div>
            <div className="v">{new Set(snaps.map((s) => s.id)).size}</div>
          </div>
          <div>
            <div className="k">Days with a snapshot</div>
            <div className="v">{days}</div>
          </div>
          <div>
            <div className="k">Recorders (team / outside)</div>
            <div className="v">
              {recorders.size} ({recorders.size - outside.length} / {outside.length})
            </div>
          </div>
        </div>
        <p className="text-[13px] text-[var(--color-dim)]">
          Team wallets ({TEAM_WALLETS.length}) are listed in the source so their snapshots are counted as team, not as outside use.
          {live ? ` Events read up to block ${book?.toBlock.toLocaleString("en-US") ?? "—"}.` : ""}
        </p>
      </section>

      <section className="grid gap-3" data-testid="team-txs">
        <h2 className="cx-h2">Team transactions</h2>
        {rows.length === 0 ? (
          <p className="cx-note">None yet. The prepared team transactions are sent only after the deploy; each one appears here with the gas read from its receipt.</p>
        ) : (
          <div className="cx-table-card overflow-x-auto">
            <table className="cx-table min-w-[720px]">
              <thead>
                <tr>
                  <th>What</th>
                  <th>Transaction</th>
                  <th>Status</th>
                  <th>Gas used</th>
                  <th>Fee</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.hash}>
                    <td>{r.what}</td>
                    <td>
                      <a className="cx-link cx-mono" href={explorerTx(r.hash)} target="_blank" rel="noreferrer">
                        {short(r.hash, 10, 6)}
                      </a>
                    </td>
                    <td>{r.ok === null ? "no receipt" : r.ok ? "success" : "reverted"}</td>
                    <td>{r.gasUsed?.toLocaleString("en-US") ?? "—"}</td>
                    <td>
                      {r.feeWei ? `${ethFromWei(r.feeWei, 8)} ETH` : "—"}
                      {r.feeWei && price ? <span className="sub">≈ ${((Number(r.feeWei) / 1e18) * price.usd).toFixed(4)} at {utc(price.updatedAt)}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid gap-3">
        <h2 className="cx-h2">Check it yourself</h2>
        <ul className="grid gap-2 text-[14.5px] leading-6 text-[var(--color-muted)]">
          <li>
            · <a className="cx-link" href="/api/proof">/api/proof</a>: chain id, latest block, the addresses read, snapshot counts.
          </li>
          <li>
            · <a className="cx-link" href="/api/matrix">/api/matrix</a>: every row of the matrix with the oracle reasons, as JSON.
          </li>
          <li>
            · The &quot;Read markets now&quot; button on each <Link className="cx-link" href="/stock/NVDA">stock page</Link> reads the chain from your browser and
            compares.
          </li>
          <li>· The source includes scripts/verify-deployment.mjs: it compares the deployed runtime code with the build and checks the constructor arguments.</li>
        </ul>
      </section>
    </div>
  );
}
