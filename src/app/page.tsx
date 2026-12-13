import Link from "next/link";
import { Suspense } from "react";
import { BRAND, CHAIN } from "@/config/brand";
import { EXAMPLE_TICKER } from "@/config/contracts";
import { FlowField } from "@/components/flow/FlowField";
import { Counter } from "@/components/site/Counter";
import { BrandMark } from "@/components/site/Mark";
import { ProofRun } from "@/components/matrix/ProofRun";
import { getMatrix } from "@/lib/server/matrix";
import { proofProps } from "@/lib/server/proofProps";
import { pageMeta, HOME_DESCRIPTION, HOME_TITLE } from "@/lib/seo";
import { age } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

async function HeroNumber() {
  const { view, ageSec } = await getMatrix();
  if (!view)
    return (
      <div className="grid justify-items-center gap-3">
        <span className="num text-white/60">—</span>
        <p className="text-[14px] text-white/70">The chain could not be read just now. The matrix retries on the next visit.</p>
      </div>
    );
  return (
    <div className="grid justify-items-center gap-4">
      <span className="cx-tip" tabIndex={0}>
        <Counter value={Math.round(view.totals.availableUsd)} format={{ style: "currency", currency: "USD", maximumFractionDigits: 0 }} className="num cx-dotted inline-block pb-3" testid="hero-number" />
        <span className="cx-tip-body below" role="tooltip">
          Supplied minus borrowed, summed over the {view.totals.markets} Morpho markets whose collateral is an official stock token. USDG valued with
          Chainlink&apos;s USDG / USD feed, WETH with ETH / USD. Morpho&apos;s stored totals, before interest since each market&apos;s last update.
        </span>
      </span>
      <p className="text-[15px] leading-6 text-white/70" data-testid="hero-caption">
        borrowable now against {view.totals.stocks} stock tokens, in {view.totals.live} funded markets · read from the chain {age(ageSec ?? 0)} ago
      </p>
    </div>
  );
}

async function HomeProof() {
  const { view } = await getMatrix();
  const props = await proofProps(EXAMPLE_TICKER, view);
  return <ProofRun {...props} />;
}

export default function Home() {
  return (
    <>
      <section className="cx-home-hero" data-testid="hero">
        <FlowField />
        <div className="flex max-w-[760px] flex-col items-center gap-6 text-center">
          <div className="flex items-center gap-3">
            <BrandMark size={64} />
            <span className="cx-wordmark text-[44px] leading-none sm:text-[60px]">collatra</span>
          </div>
          <h1 className="text-[18px] leading-7 text-white/70 sm:text-[20px]">{BRAND.heroLine}</h1>
          <Suspense
            fallback={
              <div className="grid justify-items-center gap-4">
                <span className="num cx-pulse text-white/50">$ ···</span>
                <p className="text-[15px] text-white/70">Reading every stock-collateral market on {CHAIN.name}…</p>
              </div>
            }
          >
            <HeroNumber />
          </Suspense>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            <Link href="/matrix" className="cx-btn primary lg">
              Matrix
            </Link>
            <a href="#read" className="cx-btn veil lg" data-testid="hero-proof">
              Read {EXAMPLE_TICKER} markets now
            </a>
            <Link href="/oracles" className="cx-btn veil lg">
              Oracles
            </Link>
          </div>
        </div>
      </section>

      <div className="cx-wrap grid gap-6 pb-16 pt-12">
        <section className="grid gap-4 md:grid-cols-3" data-reveal>
          <div className="cx-card p-6">
            <h2 className="cx-h3">What it answers</h2>
            <p className="mt-2 text-[15px] leading-6 text-[var(--color-muted)]">
              For each official stock token: which Morpho markets take it, the liquidation loan-to-value, the oracle and the feed behind it, what
              can be borrowed now, the current rate and what is already borrowed.
            </p>
          </div>
          <div className="cx-card p-6">
            <h2 className="cx-h3">What it does not do</h2>
            <p className="mt-2 text-[15px] leading-6 text-[var(--color-muted)]">
              It recommends no market. Data, not advice: a market with a published feed can still be a bad place for your collateral, and a custom
              oracle is shown as unknown, not as wrong.
            </p>
          </div>
          <div className="cx-card p-6">
            <h2 className="cx-h3">Where the numbers come from</h2>
            <p className="mt-2 text-[15px] leading-6 text-[var(--color-muted)]">
              Morpho Blue, the oracles and Chainlink feeds on {CHAIN.name}, read with eth_call. Rates are computed from each market&apos;s rate
              model. Check any row yourself with the button below.
            </p>
          </div>
        </section>
        <Suspense fallback={<div className="cx-card h-40 cx-pulse" />}>
          <HomeProof />
        </Suspense>
      </div>
    </>
  );
}
