/*
 * CollatraRecorder ABI and event decoding, shared by the server (log scan) and the browser (dry run, record button).
 */
import { decodeEventLog, encodeFunctionData, type Abi } from "viem";
import abiJson from "@/lib/contracts/recorder-abi.json";

export const RECORDER_ABI = abiJson as Abi;

/** Plain words for each refusal of CollatraRecorder. */
export const ERROR_WORDS: Record<string, string> = {
  UnknownMarket: "Morpho has no market with this id.",
  NotStockCollateral: "This market's collateral is not an official Robinhood stock token, so the recorder does not take it.",
  AlreadyRecorded: "Someone already recorded this market in the current hour. The next snapshot opens at the top of the next hour (block time).",
  NotEnoughGas: "The transaction was sent with too little gas for the oracle read; send it again with the estimated gas.",
  BatchTooLarge: "At most 64 markets per call.",
  BadSetup: "Constructor check failed.",
};

export const SKIP_WORDS: Record<number, string> = {
  0: "Can be recorded now.",
  1: "Morpho has no market with this id.",
  2: "The collateral is not an official stock token.",
  3: "Already recorded this hour.",
};

export type RawLog = { address: string; topics: string[]; data: string; blockNumber: string; transactionHash: string; logIndex: string };

export type SnapshotEv = {
  kind: "snapshot";
  id: string;
  collateral: string;
  loan: string;
  oracle: string;
  lltv: string;
  supply: string;
  borrow: string;
  price: string;
  flags: number;
  lastUpdate: number;
  timestamp: number;
  recorder: string;
  block: number;
  tx: string;
  index: number;
};
export type FeedEv = { kind: "feed"; id: string; feed: string; answer: string; updatedAt: number; block: number; tx: string; index: number };

export function decodeRecorderLog(l: RawLog): SnapshotEv | FeedEv | null {
  try {
    const d = decodeEventLog({ abi: RECORDER_ABI, topics: l.topics as [`0x${string}`, ...`0x${string}`[]], data: l.data as `0x${string}` });
    const at = { block: Number(BigInt(l.blockNumber)), tx: l.transactionHash, index: Number(BigInt(l.logIndex)) };
    const a = d.args as unknown as Record<string, unknown>;
    if (d.eventName === "Snapshot")
      return {
        kind: "snapshot",
        id: String(a.id),
        collateral: String(a.collateralToken).toLowerCase(),
        loan: String(a.loanToken).toLowerCase(),
        oracle: String(a.oracle).toLowerCase(),
        lltv: String(a.lltv),
        supply: String(a.totalSupplyAssets),
        borrow: String(a.totalBorrowAssets),
        price: String(a.oraclePrice),
        flags: Number(a.flags),
        lastUpdate: Number(a.lastUpdate),
        timestamp: Number(a.timestamp),
        recorder: String(a.recorder).toLowerCase(),
        ...at,
      };
    if (d.eventName === "FeedRead") return { kind: "feed", id: String(a.id), feed: String(a.feed).toLowerCase(), answer: String(a.answer), updatedAt: Number(a.updatedAt), ...at };
  } catch {
    // not one of ours
  }
  return null;
}

export const recordData = (id: string) => encodeFunctionData({ abi: RECORDER_ABI, functionName: "record", args: [id as `0x${string}`] });
export const recordManyData = (ids: string[]) => encodeFunctionData({ abi: RECORDER_ABI, functionName: "recordMany", args: [ids as `0x${string}`[]] });
export const previewData = (id: string) => encodeFunctionData({ abi: RECORDER_ABI, functionName: "preview", args: [id as `0x${string}`] });

/** Flag bits of a snapshot, in words. */
export function flagWords(flags: number): string[] {
  const out: string[] = [];
  out.push(flags & 1 ? "price answered" : "price did not answer");
  if (flags & 2) out.push("Morpho factory oracle");
  if (flags & 4) out.push("base feed read");
  return out;
}
