"use client";

import { useState } from "react";
import { CHAIN, explorerAddress, explorerTx } from "@/config/brand";
import { explain, waitForReceipt } from "@/lib/client";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";

/** Sends the creation transaction of CollatraRecorder (code + the four mainnet constructor arguments) from the owner's wallet. */
export function DeployPanel({ deployData }: { deployData: string }) {
  const w = useWallet();
  const { open } = useWalletModal();
  const [state, setState] = useState<{ msg: string; hash?: string; address?: string; block?: number } | null>(null);
  async function deploy() {
    if (!w.address) return open();
    if (!w.onChain) return setState({ msg: `Switch the wallet to ${CHAIN.name} first.` });
    try {
      setState({ msg: "Estimating gas, then confirm in your wallet…" });
      const hash = await w.sendTransaction({ data: deployData });
      setState({ msg: "Sent, waiting for the block…", hash });
      const r = await waitForReceipt(hash, 300_000);
      setState({ msg: r.ok ? "Deployed. Put the address, block and tx into src/config/contracts.ts (DEPLOYED)." : "The deploy reverted.", hash, address: r.contractAddress ?? undefined, block: r.blockNumber });
    } catch (e) {
      setState({ msg: explain(e) });
    }
  }
  return (
    <div className="cx-card grid gap-3 p-6">
      <h2 className="cx-h3">Deploy from the connected wallet</h2>
      <p className="text-[14.5px] text-[var(--color-muted)]">
        The constructor checks each address (code present, the factory names the reference token) and reverts otherwise. No owner: after this
        transaction nobody, the deployer included, has any special power in the contract.
      </p>
      <button type="button" className="cx-btn primary justify-self-start" onClick={() => void deploy()} data-testid="deploy-go">
        {w.address ? "Deploy CollatraRecorder" : "Connect wallet"}
      </button>
      {state ? (
        <div className="cx-note grid gap-1" data-testid="deploy-state">
          <span>{state.msg}</span>
          {state.hash ? (
            <a className="cx-link cx-mono [overflow-wrap:anywhere]" href={explorerTx(state.hash)} target="_blank" rel="noreferrer">
              {state.hash}
            </a>
          ) : null}
          {state.address ? (
            <a className="cx-link cx-mono" href={explorerAddress(state.address)} target="_blank" rel="noreferrer">
              {state.address} (block {state.block})
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
