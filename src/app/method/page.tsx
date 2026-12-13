import Link from "next/link";
import { CHAIN } from "@/config/brand";
import { ADAPTIVE_IRM, MORPHO, ORACLE_FACTORY, STOCK_CODEHASH, STOCK_FACTORY } from "@/config/chainfacts";
import { Block, TextPage } from "@/components/site/Prose";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  path: "/method",
  title: "Method: how the collateral matrix is read",
  description: `How COLLATRA finds Morpho markets with official stock-token collateral on ${CHAIN.name}, classifies their oracles against Chainlink's published feeds, and computes liquidity and rates. Data, not advice.`,
});

export default function MethodPage() {
  return (
    <TextPage title="Method" lead={<>Every number in the matrix is read from {CHAIN.name} with plain eth_call and event logs. This page says which calls, and where the reading stops.</>}>
      <Block title="1. Which markets">
        <p>
          Morpho Blue (<span className="cx-mono">{MORPHO}</span>) emits CreateMarket for every market. The index reads all of them and keeps a
          market when its collateral is an <strong>official Robinhood stock token</strong>. A token counts as official only when its runtime code
          hash is the stock-token beacon proxy (<span className="cx-mono">{STOCK_CODEHASH.slice(0, 18)}…</span>) and Robinhood&apos;s factory (
          <span className="cx-mono">{STOCK_FACTORY}</span>) names that very address for the token&apos;s uid(). The ticker is never used to decide:
          a token that copies a name or even the proxy code is refused.
        </p>
        <p>The site re-reads CreateMarket events past its index every ten minutes, so new markets appear without a release.</p>
      </Block>
      <Block title="2. Liquidity, borrowed, utilization">
        <p>
          From market(id): borrowable = total supply assets − total borrow assets; utilization = borrow / supply. These are Morpho&apos;s stored
          totals; interest since the market&apos;s last update is not added, so a quiet market shows slightly less borrowed than it owes. USD values
          use Chainlink&apos;s USDG / USD feed for USDG loans and ETH / USD for WETH loans, read in the same pass.
        </p>
      </Block>
      <Block title="3. Rates">
        <p>
          The borrow rate is the rate model&apos;s own borrowRateView(params, market) for the current state (every stock market used Morpho&apos;s
          adaptive curve model <span className="cx-mono">{ADAPTIVE_IRM.slice(0, 10)}…</span> when this was written), compounded per second over a
          year: APY = e^(rate × 31,536,000) − 1. Supply APY = borrow rate × utilization × (1 − fee), compounded the same way. The adaptive model
          moves its rate over time even with no activity, so the number is a reading, not a quote.
        </p>
      </Block>
      <Block title="4. The oracle check">
        <p>
          Each oracle is asked price() and, when it has them, BASE_FEED_1/2, QUOTE_FEED_1/2, BASE_VAULT, QUOTE_VAULT, SCALE_FACTOR and owner().
          Morpho&apos;s factory (<span className="cx-mono">{ORACLE_FACTORY}</span>) is asked isMorphoChainlinkOracleV2(oracle). The published feed
          list is Chainlink&apos;s own directory for {CHAIN.name}, each address confirmed on chain (standard and SVR proxies).
        </p>
        <ul className="mt-3 grid gap-2 text-[15px] leading-6 text-[var(--color-muted)]">
          <li>
            <span className="cx-chip ok">Published feed</span> factory oracle; base feed is a feed Chainlink publishes for this stock; quote
            feed empty or the loan token&apos;s own feed; no vaults; SCALE_FACTOR equals 10^(36 + loan decimals + quote feed decimals − collateral
            decimals − base feed decimals).
          </li>
          <li>
            <span className="cx-chip flag">Scale off</span> as above but SCALE_FACTOR does not fit the decimals: the price is off by powers of ten.
          </li>
          <li>
            <span className="cx-chip warn">Other feed</span> factory oracle that reads something else: another feed, a second feed, or a vault.
          </li>
          <li>
            <span className="cx-chip unknown">Unknown oracle</span> not created by the factory. Its code decides the price; the market page links
            the explorer and says whether the source is verified there. Unknown is not wrong; it means read it yourself.
          </li>
          <li>
            <span className="cx-chip flag">No price</span> price() reverted or returned nothing: Morpho cannot borrow or liquidate in that market.
          </li>
        </ul>
        <p className="mt-3">
          Separately, the oracle&apos;s price (turned into USD through the loan token&apos;s feed) is compared with the stock&apos;s published Chainlink
          feed. More than 2% apart is flagged. Market-hours and 24/7 feeds can differ outside trading hours.
        </p>
      </Block>
      <Block title="5. The recorder">
        <p>
          CollatraRecorder.record(id) does the same reading inside one transaction and emits a Snapshot event, so the state of a market at a
          block stays on chain. One snapshot per market per hour; anyone can call it; it has no owner. See <Link className="cx-link" href="/evidence">evidence</Link>.
        </p>
      </Block>
      <Block title="Limits">
        <p>
          <strong>Data, not advice.</strong> The matrix does not rank or recommend markets. A published feed, a matching price and a
          high LLTV are facts about a market, not a sign it is a good place for collateral: liquidation, oracle delays, low liquidity on the way
          out and contract risk all remain. A good result here is not a safety guarantee. Only Morpho Blue is read today; other lending
          protocols on {CHAIN.name} are on the <Link className="cx-link" href="/roadmap">roadmap</Link>.
        </p>
      </Block>
    </TextPage>
  );
}
