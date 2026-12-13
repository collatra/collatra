/*
 * The browser's own read of a set of markets: straight to the chain's RPC from this tab (official endpoint, then the public
 * fallback) with Multicall3, and only when both fail, through this site's relay in batches of plain eth_calls. The answer says
 * which path was used, so a visitor can tell whether the site's server was involved.
 */
import { CHAIN } from "@/config/brand";
import { readLive, type Call, type Exec, type IndexedMarket, type LiveData } from "@/lib/morpho";
import { multicallExec } from "@/lib/multicall";

export type ReadPath = { label: string; url: string; viaSite: boolean };

async function post(url: string, body: unknown, timeoutMs = 15_000): Promise<unknown> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function directCall(url: string) {
  return async (to: string, data: string) => {
    const j = (await post(url, { jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to, data }, "latest"] })) as { result?: string; error?: { message?: string } };
    if (typeof j.result !== "string") throw new Error(j.error?.message ?? "no result");
    return j.result;
  };
}

/** Through /api/rpc: plain eth_calls, 20 per request (the relay's cap); a failed call is null. */
const relayExec: Exec = async (calls: Call[]) => {
  const out: (string | null)[] = [];
  for (let i = 0; i < calls.length; i += 20) {
    const part = calls.slice(i, i + 20);
    const j = (await post("/api/rpc", part.map((c, id) => ({ jsonrpc: "2.0", id, method: "eth_call", params: [{ to: c.to, data: c.data }, "latest"] })))) as { id: number; result?: string }[] | { error?: string };
    if (!Array.isArray(j)) throw new Error((j as { error?: string }).error ?? "relay refused");
    const by = new Map(j.map((r) => [r.id, r.result]));
    for (let k = 0; k < part.length; k++) {
      const r = by.get(k);
      out.push(typeof r === "string" && r.length > 2 ? r : null);
    }
  }
  return out;
};

async function blockAt(url: string): Promise<number | null> {
  try {
    const j = (await post(url, { jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }, 8000)) as { result?: string };
    return typeof j.result === "string" ? Number(BigInt(j.result)) : null;
  } catch {
    return null;
  }
}

export async function readInBrowser(markets: IndexedMarket[], referenceFeeds: string[]): Promise<{ live: LiveData; path: ReadPath; block: number | null; ms: number }> {
  const t0 = performance.now();
  const paths: ReadPath[] = [
    { label: "the chain's RPC, straight from this browser", url: CHAIN.rpc, viaSite: false },
    ...(CHAIN.rpc !== CHAIN.fallbackRpc ? [{ label: "a public RPC, straight from this browser", url: CHAIN.fallbackRpc, viaSite: false }] : []),
  ];
  let last: unknown = null;
  for (const p of paths) {
    try {
      const live = await readLive(markets, referenceFeeds, multicallExec(directCall(p.url), 40));
      return { live, path: p, block: await blockAt(p.url), ms: Math.round(performance.now() - t0) };
    } catch (e) {
      last = e;
    }
  }
  try {
    const live = await readLive(markets, referenceFeeds, relayExec);
    return { live, path: { label: "this site's read relay (the direct RPC did not answer this browser)", url: "/api/rpc", viaSite: true }, block: null, ms: Math.round(performance.now() - t0) };
  } catch (e) {
    throw last ?? e;
  }
}
