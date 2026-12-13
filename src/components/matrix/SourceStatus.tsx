"use client";

import { useEffect, useState } from "react";

type S = { reachable: boolean; verified: boolean | null; name: string | null; url: string };

/* Whether the oracle's source code is verified on the chain's explorer, asked through /api/source (cached on the server). */
export function SourceStatus({ address }: { address: string }) {
  const [s, setS] = useState<S | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/api/source?address=${address}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: S) => live && setS(j))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [address]);
  if (failed || (s && !s.reachable))
    return (
      <span className="cx-dim" data-testid="source-status">
        The explorer did not answer just now; <a className="cx-link" href={s?.url ?? "#"} target="_blank" rel="noreferrer">open it yourself</a>.
      </span>
    );
  if (!s) return <span className="cx-dim cx-pulse">asking the explorer…</span>;
  return (
    <span data-testid="source-status">
      {s.verified ? <span className="cx-ok">Verified on the explorer{s.name ? ` as ${s.name}` : ""}</span> : <span className="cx-warn">Source not verified on the explorer</span>} ·{" "}
      <a className="cx-link" href={s.url} target="_blank" rel="noreferrer">
        read it
      </a>
    </span>
  );
}
