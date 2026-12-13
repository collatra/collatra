import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { MORPHO, ORACLE_FACTORY, STOCK_FACTORY } from "@/config/chainfacts";
import { CONTRACTS, EVIDENCE_TXS, RECORDER_RULES, recorderLive } from "@/config/contracts";
import { allowPublic, tooMany } from "@/lib/guard";
import { rpcBatch } from "@/lib/feeds/rpc";
import { getMatrix } from "@/lib/server/matrix";
import { recorderBook } from "@/lib/server/recorder";
import { getStore } from "@/lib/server/store";
import { ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* GET /api/proof: what this site reads and what it has seen, so anyone can check it against the chain. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "proof", 20, 600))) return tooMany();
  let chainId: number | null = null;
  let block: number | null = null;
  let recorderCode: number | null = null;
  try {
    const calls = [
      { method: "eth_chainId", params: [] },
      { method: "eth_blockNumber", params: [] },
      ...(recorderLive() ? [{ method: "eth_getCode", params: [CONTRACTS.recorder, "latest"] }] : []),
    ];
    const r = await rpcBatch<string>(calls);
    chainId = typeof r[0] === "string" ? Number(BigInt(r[0])) : null;
    block = typeof r[1] === "string" ? Number(BigInt(r[1])) : null;
    if (typeof r[2] === "string") recorderCode = (r[2].length - 2) / 2;
  } catch {
    // reported as nulls
  }
  const { view, ageSec } = await getMatrix();
  const { book } = await recorderBook();
  const recorders = book ? new Set(book.snapshots.map((s) => s.recorder)) : new Set<string>();
  return ok(
    {
      project: BRAND.name,
      chain: { id: chainId, expected: CHAIN.id, latestBlock: block },
      reads: { morpho: MORPHO, stockTokenFactory: STOCK_FACTORY, morphoOracleFactory: ORACLE_FACTORY },
      matrix: view ? { readAt: view.readAt, ageSec, stockMarkets: view.totals.markets, allMorphoMarkets: view.allMarkets, stocks: view.totals.stocks, categories: view.totals.categories } : null,
      recorder: recorderLive()
        ? {
            address: CONTRACTS.recorder,
            deployBlock: CONTRACTS.deployBlock,
            deployTx: CONTRACTS.deployTx || null,
            runtimeBytes: recorderCode,
            snapshots: book?.snapshots.length ?? null,
            markets: book ? new Set(book.snapshots.map((s) => s.id)).size : null,
            distinctRecorders: book ? recorders.size : null,
            window: `${RECORDER_RULES.windowSec} s`,
          }
        : { address: null, note: "Not deployed yet." },
      evidence: EVIDENCE_TXS,
      token: { symbol: BRAND.symbol, address: TOKEN.isLive ? BRAND.ca : null },
      source: hasGithub ? BRAND.github : null,
      commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.SOURCE_COMMIT || process.env.NEXT_PUBLIC_COMMIT || null,
    },
    15,
  );
}
