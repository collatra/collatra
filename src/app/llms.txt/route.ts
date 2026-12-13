import { BRAND, CHAIN, TOKEN, hasGithub } from "@/config/brand";
import { MORPHO, ORACLE_FACTORY, STOCK_FACTORY } from "@/config/chainfacts";
import { CONTRACTS, RECORDER_RULES, TEAM_WALLETS, recorderLive } from "@/config/contracts";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    `# ${BRAND.name}`,
    "",
    `> ${BRAND.slogan}`,
    "",
    "## What works",
    `- Collateral matrix: every Morpho Blue market (${MORPHO}) on ${CHAIN.name} (chain id ${CHAIN.id}) whose collateral is an official Robinhood stock token, per stock: liquidation LTV, oracle and its category, borrowable liquidity, borrowed amount, utilization, borrow and supply APY from the market's rate model.`,
    `- Official stock tokens are recognised by runtime code hash plus Robinhood's factory (${STOCK_FACTORY}) naming the token for its uid; never by ticker.`,
    `- Oracle categories: published feed (Morpho factory ${ORACLE_FACTORY} oracle over Chainlink's published feed for the stock, scale factor checked), scale off, other feed, unknown oracle (custom contract), no price. The oracle's USD price is compared with the stock's published feed; more than 2% apart is flagged.`,
    "- One-click browser read on each stock page: the visitor's browser reads all markets of that stock and compares with the page. No wallet.",
    `- CollatraRecorder: ${recorderLive() ? CONTRACTS.recorder : "written and tested, not deployed yet"}. record(id) / recordMany(ids, max ${RECORDER_RULES.maxBatch}) emit a Snapshot of a stock-collateral market; one per market per hour; no owner, admin, fee, pause or upgrade.`,
    "",
    "## Not claimed",
    "- Data, not advice. No market is recommended. A published feed or a matching price is not a safety guarantee.",
    "- Totals are Morpho's stored values (interest since the last update not added). Rates change with every borrow and repay; they are not a promised return.",
    "- Only Morpho Blue is read today.",
    `- Team wallets: ${TEAM_WALLETS.length ? TEAM_WALLETS.map((w) => w.address).join(", ") : "none used yet"}.`,
    "",
    "## Links",
    `- Matrix: ${BRAND.url}/matrix`,
    `- Oracles: ${BRAND.url}/oracles`,
    `- Method: ${BRAND.url}/method`,
    `- Evidence: ${BRAND.url}/evidence`,
    `- JSON: ${BRAND.url}/api/matrix, ${BRAND.url}/api/snapshots, ${BRAND.url}/api/proof`,
    `- Token: ${BRAND.symbol} ${TOKEN.isLive ? BRAND.ca : "not launched"}; the matrix never needs it`,
    ...(hasGithub ? [`- Source: ${BRAND.github}`] : []),
    ...(BRAND.hasX ? [`- X: ${BRAND.x}`] : []),
  ];
  return new Response(lines.join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
