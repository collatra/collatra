import { Block, TextPage } from "@/components/site/Prose";
import { pageMeta } from "@/lib/seo";
import { recorderLive } from "@/config/contracts";

export const metadata = pageMeta({
  path: "/roadmap",
  title: "Roadmap",
  description: "What COLLATRA does today and what is planned. Planned items are not built.",
});

const Planned = () => <span className="cx-chip unknown">Planned</span>;
const Live = () => <span className="cx-chip ok">Working today</span>;

export default function RoadmapPage() {
  return (
    <TextPage title="Roadmap" lead="Stage 1 is what this site does now. Stage 2 is planned: none of it is built, and it may change.">
      <Block title="Stage 1: the matrix" tag={<Live />}>
        <p>
          Every Morpho Blue market with official stock-token collateral, per stock; market and oracle detail; the oracle check against
          Chainlink&apos;s published feeds; the one-click browser read; the CollatraRecorder contract ({recorderLive() ? "deployed on Robinhood Chain; anyone can record a market from its page" : "written and tested, deploy pending"}).
        </p>
      </Block>
      <Block title="Daily snapshots of every stock market" tag={<Planned />}>
        <p>A keeper calls recordMany once a day for all stock-collateral markets, so each market has a public history. {recorderLive() ? "The script exists in the source and the contract is live; the keeper starts once the owner funds its key with ETH for gas." : "The script exists in the source; it runs only after the contract is deployed and the owner funds a key with ETH for gas."}</p>
      </Block>
      <Block title="Other lending protocols" tag={<Planned />}>
        <p>Further lending markets on Robinhood Chain that accept stock tokens, read the same way, in the same table.</p>
      </Block>
      <Block title="History charts" tag={<Planned />}>
        <p>LLTV, liquidity, rate and oracle price over time, drawn from Snapshot events only.</p>
      </Block>
      <Block title="Alerts on new markets and liquidity changes" tag={<Planned />}>
        <p>See the token page: this is one of the token features, labelled Concept.</p>
      </Block>
    </TextPage>
  );
}
