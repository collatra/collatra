import "server-only";
import { LOG_SPAN } from "@/config/chainfacts";
import { CONTRACTS, recorderLive } from "@/config/contracts";
import { rpc, withEndpoint } from "@/lib/feeds/rpc";
import { decodeRecorderLog, type FeedEv, type RawLog, type SnapshotEv } from "@/lib/recorder";

/*
 * Every CollatraRecorder event since the deploy block, read with address-filtered getLogs in 10,000,000-block windows and kept in
 * memory: finished windows never change, so each refresh only reads from the last block seen. Refreshed at most every 30 s.
 */
type Book = { toBlock: number; snapshots: SnapshotEv[]; feeds: FeedEv[]; readAt: number };
const g = globalThis as typeof globalThis & { __collatraBook?: { value: Book; pending?: Promise<Book> } };

async function refresh(prev: Book | null): Promise<Book> {
  const latest = Number(BigInt(await rpc<string>("eth_blockNumber", [])));
  const snapshots = [...(prev?.snapshots ?? [])];
  const feeds = [...(prev?.feeds ?? [])];
  for (let from = prev ? prev.toBlock + 1 : CONTRACTS.deployBlock; from <= latest; from += LOG_SPAN) {
    const to = Math.min(latest, from + LOG_SPAN - 1);
    const logs = await rpc<RawLog[]>("eth_getLogs", [{ address: CONTRACTS.recorder, fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` }]);
    for (const l of logs) {
      const e = decodeRecorderLog(l);
      if (e?.kind === "snapshot") snapshots.push(e);
      else if (e?.kind === "feed") feeds.push(e);
    }
  }
  return { toBlock: latest, snapshots, feeds, readAt: Math.floor(Date.now() / 1000) };
}

/** Null when the recorder is not deployed (no address configured). */
export async function recorderBook(): Promise<{ book: Book | null; error: string | null }> {
  if (!recorderLive()) return { book: null, error: null };
  const c = g.__collatraBook;
  if (c && Date.now() / 1000 - c.value.readAt < 30) return { book: c.value, error: null };
  if (c?.pending) return { book: c.value, error: null };
  // A local end-to-end deployment lives on the local chain the browser uses, while the matrix may read mainnet: read its logs there.
  const local = process.env.NEXT_PUBLIC_COLLATRA_LOCAL_RECORDER && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL ?? "") ? process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL! : null;
  const pending = local ? withEndpoint({ url: local, batchMax: 50 }, () => refresh(c?.value ?? null)) : refresh(c?.value ?? null);
  if (c) g.__collatraBook = { value: c.value, pending };
  try {
    const v = await pending;
    g.__collatraBook = { value: v };
    return { book: v, error: null };
  } catch (e) {
    if (c) g.__collatraBook = { value: c.value };
    return { book: c?.value ?? null, error: e instanceof Error ? e.message.slice(0, 160) : "read failed" };
  }
}
