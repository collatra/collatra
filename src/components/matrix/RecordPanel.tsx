"use client";

import { useState } from "react";
import { decodeFunctionResult } from "viem";
import { CHAIN, explorerTx } from "@/config/brand";
import { CONTRACTS, RECORDER_RULES, recorderLive } from "@/config/contracts";
import { explain, rpcCall, waitForReceipt } from "@/lib/client";
import { previewData, RECORDER_ABI, recordData, SKIP_WORDS } from "@/lib/recorder";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";

type Preview = { recordable: boolean; reason: number; price: string; flags: number; supply: string; borrow: string };

/*
 * Record this market's state on chain with CollatraRecorder.record(id). Dry run first (preview(id), an eth_call: nothing sent),
 * then the visitor's own wallet sends the transaction and pays the gas. Before the contract is deployed both are disabled.
 */
export function RecordPanel({ id }: { id: string }) {
  const { address, onChain, sendTransaction } = useWallet();
  const { open } = useWalletModal();
  const [pv, setPv] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<"" | "preview" | "send" | "wait">("");
  const [msg, setMsg] = useState<string | null>(null);
  const [tx, setTx] = useState<{ hash: string; ok: boolean | null } | null>(null);
  const live = recorderLive();

  const dry = async () => {
    setBusy("preview");
    setMsg(null);
    try {
      const raw = await rpcCall<`0x${string}`>("eth_call", [{ to: CONTRACTS.recorder, data: previewData(id) }, "latest"]);
      const [recordable, reason, r] = decodeFunctionResult({ abi: RECORDER_ABI, functionName: "preview", data: raw }) as unknown as [boolean, number, { oraclePrice: bigint; flags: number; totalSupplyAssets: bigint; totalBorrowAssets: bigint }];
      setPv({ recordable, reason: Number(reason), price: r.oraclePrice.toString(), flags: Number(r.flags), supply: r.totalSupplyAssets.toString(), borrow: r.totalBorrowAssets.toString() });
    } catch (e) {
      setMsg(explain(e));
    } finally {
      setBusy("");
    }
  };

  const send = async () => {
    if (!address) return open();
    setBusy("send");
    setMsg(null);
    setTx(null);
    try {
      const hash = await sendTransaction({ to: CONTRACTS.recorder, data: recordData(id) });
      setTx({ hash, ok: null });
      setBusy("wait");
      const timer = setTimeout(() => setMsg("Broadcast, but no receipt after 60 s. It may still land; the explorer link shows its state."), 60_000);
      const r = await waitForReceipt(hash).finally(() => clearTimeout(timer));
      setTx({ hash, ok: r.ok });
      setMsg(r.ok ? "Recorded. The snapshot appears in the list below within a minute." : "The transaction was mined but reverted; nothing was recorded.");
    } catch (e) {
      setMsg(explain(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="cx-card grid gap-4 p-5 sm:p-6" data-testid="record-panel">
      <div>
        <h3 className="cx-h3">Record this market on chain</h3>
        <p className="mt-1 text-[14px] leading-6 text-[var(--color-muted)]">
          CollatraRecorder.record(id) reads Morpho, the oracle and its first base feed in one transaction and emits a Snapshot event. Anyone can
          call it; one snapshot per market per hour of block time ({RECORDER_RULES.windowSec / 60} minutes). Your wallet pays the gas in ETH on{" "}
          {CHAIN.name}; the contract takes no fee and holds nothing.
        </p>
      </div>
      {!live ? (
        <p className="cx-note" data-testid="record-off">
          <strong>Not deployed yet.</strong> CollatraRecorder is written and tested but the owner has not deployed it, so the dry run and the record
          button stay off until its address is published on the evidence page.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="cx-btn" disabled={!live || busy !== ""} onClick={dry} data-testid="record-dry">
          {busy === "preview" ? "Reading…" : "Dry run (no transaction)"}
        </button>
        <button type="button" className="cx-btn primary" disabled={!live || busy !== "" || (address !== null && !onChain)} onClick={send} data-testid="record-send">
          {busy === "send" ? "Confirm in wallet…" : busy === "wait" ? "Waiting for the receipt…" : address ? "Record snapshot" : "Connect to record"}
        </button>
      </div>
      {pv ? (
        <p className="cx-note" data-testid="record-preview">
          <strong>{pv.recordable ? "Can be recorded now." : SKIP_WORDS[pv.reason] ?? "Cannot be recorded."}</strong> The contract would store price(){" "}
          {pv.flags & 1 ? pv.price : "did not answer"}, supply {pv.supply}, borrow {pv.borrow} (raw units).
        </p>
      ) : null}
      {tx ? (
        <p className="text-[13px]">
          Transaction{" "}
          <a className="cx-link cx-mono" href={explorerTx(tx.hash)} target="_blank" rel="noreferrer">
            {tx.hash.slice(0, 12)}…
          </a>{" "}
          {tx.ok === null ? "sent" : tx.ok ? "confirmed" : "reverted"}
        </p>
      ) : null}
      {msg ? (
        <p className="cx-alert" role="status">
          {msg}
        </p>
      ) : null}
    </div>
  );
}
