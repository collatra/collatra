import { CONTRACTS, recorderLive } from "@/config/contracts";
import { allowPublic, tooMany } from "@/lib/guard";
import { recorderBook } from "@/lib/server/recorder";
import { getStore } from "@/lib/server/store";
import { bad, fail, ok } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* GET /api/snapshots[?id=0x<market id>]: Snapshot and FeedRead events of CollatraRecorder, newest first (at most 500). */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "snapshots", 30, 1200))) return tooMany();
  const id = new URL(request.url).searchParams.get("id");
  if (id !== null && !/^0x[0-9a-fA-F]{64}$/.test(id)) return bad("id must be a 32-byte hex market id.");
  if (!recorderLive()) return ok({ deployed: false, recorder: null, snapshots: [], feeds: [] }, 60);
  const { book, error } = await recorderBook();
  if (!book) return fail(new Error(error ?? "no data"));
  const want = id?.toLowerCase();
  const snaps = (want ? book.snapshots.filter((s) => s.id.toLowerCase() === want) : book.snapshots).slice(-500).reverse();
  const feeds = (want ? book.feeds.filter((s) => s.id.toLowerCase() === want) : book.feeds).slice(-500).reverse();
  return ok({ deployed: true, recorder: CONTRACTS.recorder, deployBlock: CONTRACTS.deployBlock, toBlock: book.toBlock, total: book.snapshots.length, snapshots: snaps, feeds, error }, 15);
}
