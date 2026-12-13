import { CHAIN, isAddress } from "@/config/brand";
import { allowPublic, tooMany } from "@/lib/guard";
import { cacheGet, cacheSet } from "@/lib/server/cache";
import { getStore } from "@/lib/server/store";
import { bad, ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/*
 * GET /api/source?address=0x…: is the contract's source verified on the chain's Blockscout? Only that one host, https, 6 s
 * timeout, at most 64 KB read, cached 1 h (12 min when the explorer did not answer). The explorer sometimes serves a bot
 * challenge instead of JSON; that is reported as "not reachable", never as "not verified".
 */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "source", 20, 600))) return tooMany();
  const a = new URL(request.url).searchParams.get("address") ?? "";
  if (!isAddress(a)) return bad("address must be 0x + 40 hex.");
  const key = `source:v1:${a.toLowerCase()}`;
  const hit = await cacheGet(key);
  if (hit) return ok(JSON.parse(hit), 300);
  const out: { address: string; reachable: boolean; verified: boolean | null; name: string | null; url: string } = {
    address: a.toLowerCase(),
    reachable: false,
    verified: null,
    name: null,
    url: `${CHAIN.explorer}/address/${a}?tab=contract`,
  };
  try {
    const r = await fetch(`${CHAIN.explorer}/api/v2/smart-contracts/${a}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(6000), cache: "no-store", redirect: "error" });
    const text = (await r.text()).slice(0, 65_536);
    if (r.status === 404) {
      out.reachable = true;
      out.verified = false;
    } else if (r.ok && (r.headers.get("content-type") ?? "").includes("json")) {
      const j = JSON.parse(text) as { is_verified?: boolean; name?: string };
      out.reachable = true;
      out.verified = j.is_verified === true;
      out.name = typeof j.name === "string" ? j.name.slice(0, 80) : null;
    }
  } catch {
    // not reachable
  }
  await cacheSet(key, JSON.stringify(out), out.reachable ? 3600 : 720);
  return ok(out, 300);
}
