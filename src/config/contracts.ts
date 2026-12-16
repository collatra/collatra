import { isAddress } from "@/config/brand";

/*
 * CollatraRecorder on Robinhood Chain. Address, deploy block and deploy transaction live here (one place); every page,
 * /api/proof and llms.txt read them. Deployed 16 Dec 2026.
 *
 * Constructor (fixed at deploy): Morpho Blue, Robinhood's stock-token factory, Morpho's Chainlink oracle factory and NVDA as
 * the reference stock token. No owner, no admin, no fee, no pause, no upgrade. One snapshot per market per hour of block time.
 */
export const DEPLOYED = {
  recorder: "0x22e5f163c6e4b09eb7c9833e5bff5679113eecc0" as string,
  deployBlock: 139619325,
  deployTx: "0xdfde95ad8b3f1b89e7b0d78166cd979149724941584b4f217a694c27d319ab43" as string,
};

/** Local end-to-end runs (anvil, RPC on 127.0.0.1) may point the site at their own deployment. Ignored on any other RPC. */
const LOCAL_RPC = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL ?? "");
const localRecorder = LOCAL_RPC ? (process.env.NEXT_PUBLIC_COLLATRA_LOCAL_RECORDER ?? "") : "";

export const CONTRACTS = {
  recorder: (isAddress(localRecorder) ? localRecorder : DEPLOYED.recorder).toLowerCase() as `0x${string}` | "",
  deployBlock: isAddress(localRecorder) ? Number(process.env.NEXT_PUBLIC_COLLATRA_LOCAL_BLOCK ?? 0) : DEPLOYED.deployBlock,
  deployTx: isAddress(localRecorder) ? "" : DEPLOYED.deployTx,
};

export const recorderLive = () => isAddress(CONTRACTS.recorder);

/** One sentence about the recorder state for meta descriptions and llms.txt; it follows the deploy state. */
export function recorderSentence(): string {
  return recorderLive()
    ? "Snapshots are read from the CollatraRecorder contract's events on Robinhood Chain."
    : "The CollatraRecorder contract is written and tested but not deployed yet, so no snapshot exists on chain yet. The matrix itself reads Morpho and the oracles live.";
}

/** Recording window and caps, equal to the contract constants. */
export const RECORDER_RULES = { windowSec: 3600, maxBatch: 64, oracleGas: 300_000, readGas: 60_000 } as const;

/**
 * Team transactions shown on /evidence once they exist: hash + what it proves. Gas is read from each receipt at request time,
 * never typed here.
 */
export const EVIDENCE_TXS: { hash: string; what: string }[] = [];

/**
 * The team's own wallets (keeper included). Every snapshot they send is marked "team", so a team record is never counted as
 * an outside one. Filled before a team wallet sends anything; never removed.
 */
export const TEAM_WALLETS: { address: string; note: string }[] = [];
export const TEAM_SET: ReadonlySet<string> = new Set(TEAM_WALLETS.map((w) => w.address.toLowerCase()));

/** The stock the one-click read opens with. */
export const EXAMPLE_TICKER = "NVDA";
