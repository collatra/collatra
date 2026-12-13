import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CONTRACTS, recorderLive } from "@/config/contracts";
import { DeployPanel } from "@/components/deploy/DeployPanel";
import { artifactFacts } from "@/lib/server/evidence";
import bytecode from "@/lib/contracts/bytecode.json";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Deploy (owner, local only)", robots: { index: false, follow: false } };

// Owner tool, local only: on any public host this route is a 404.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export default async function DeployPage() {
  const host = (await headers()).get("host") ?? "";
  if (!LOCAL_HOST.test(host)) notFound();
  const a = artifactFacts();
  return (
    <div className="cx-wrap cx-page grid max-w-[880px] gap-6">
      <h1 className="text-[32px] font-bold leading-10">Deploy CollatraRecorder</h1>
      <p className="cx-note">
        Owner tool on localhost only. Creation code {a.codeBytes} bytes, sha256{" "}
        <span className="cx-mono [overflow-wrap:anywhere]" data-testid="deploy-sha">
          {a.codeSha}
        </span>
        . Deploy data with constructor arguments {a.dataBytes} bytes, sha256{" "}
        <span className="cx-mono [overflow-wrap:anywhere]" data-testid="deploy-data-sha">
          {a.dataSha}
        </span>{" "}
        (scripts/verify-deployment.mjs compares the same bytes).
      </p>
      <ul className="cx-note grid gap-1 cx-mono text-[12.5px]">
        {a.args.map((x, i) => (
          <li key={x}>
            arg {i}: {x}
          </li>
        ))}
      </ul>
      {recorderLive() ? <p className="cx-alert">Already configured: {CONTRACTS.recorder}. Deploying again makes a second, separate contract.</p> : null}
      <DeployPanel deployData={(bytecode as { deployData: string }).deployData} />
    </div>
  );
}
