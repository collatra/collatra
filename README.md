# COLLATRA

Robinhood stock tokens (TSLA, NVDA, SPY and dozens more) already back hundreds of Morpho Blue lending markets on Robinhood Chain. Each market has its own liquidation loan-to-value, its own oracle and its own liquidity, and comparing them meant opening markets one by one and reading contracts to find out what an oracle actually prices from. COLLATRA reads every Morpho market that takes an official stock token as collateral, checks each oracle against the Chainlink feeds published for that stock, and lays the result out per stock in one table.

Where can you borrow against TSLA on Robinhood Chain, at what loan-to-value, priced by which oracle? COLLATRA reads every Morpho market that takes an official stock token as collateral and puts the answer in one table.

## Read this before anything else

This repository (https://github.com/collatra/collatra) is the working code behind https://collatra.xyz. Project updates are posted on X at https://x.com/collatra.

- **What runs today:** the collateral matrix (per stock: markets, liquidation LTV, oracle category, borrowable liquidity, amount borrowed, borrow and supply APY), a page per stock and per market with the oracle detail, an oracle list, and a one-click "Read markets now" button that makes your own browser read every market of a stock from the chain and compare it with the page. No wallet is needed for any of it.
- **Live data:** everything is read from Robinhood Chain with `eth_call` and event logs: Morpho Blue `market()` and `idToMarketParams()`, each oracle's `price()` and feed getters, Morpho's oracle factory, Chainlink feeds (published list from Chainlink's own directory, every address confirmed on chain), and each market's rate model. USD values use Chainlink's USDG / USD and ETH / USD feeds.
- **The contract:** `CollatraRecorder` lets anyone write a market's state (LTV, totals, oracle price, first base feed answer) on chain as a `Snapshot` event, one per market per hour. It is deployed on Robinhood Chain at `0x22e5f163c6e4b09eb7c9833e5bff5679113eecc0` (block 139619325) and its source is verified on Blockscout. Anyone can record a market from its page with their own wallet; the site counts snapshots from the contract's events and shows none until the first one is sent.
- **Planned, not built:** daily snapshots of every stock market by a keeper (the script is in `keeper/`; it starts once the owner funds a keeper key with ETH for gas), other lending protocols, history charts, and the token features (Concept).
- **Not claimed:** data, not advice. No market is recommended. A published feed, a matching price or a high LTV is a fact about a market, not a safety guarantee. $COLLATRA has no promised value.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages (`/`, `/matrix`, `/stock/[ticker]`, `/market/[id]`, `/oracles`, `/evidence`, `/method`, `/roadmap`, `/token`) and API routes (`/api/matrix`, `/api/snapshots`, `/api/source`, `/api/proof`, `/api/health`, `/api/rpc`). |
| `src/components/` | Interface components: the flowing WebGL background, matrix list, browser proof read, record panel, wallet dialog. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `contracts.ts` (deployed recorder address), `chainfacts.ts` (every chain address the site reads). |
| `src/lib/` | Chain reads (`morpho.ts`), the oracle classification, the view model, the read relay rules, and the logic the tests cover. |
| `src/data/` | The market index (`markets.json`) and the published Chainlink feed list (`feeds.json`), rebuilt with `npm run index`. |
| `contracts/` | `CollatraRecorder.sol` and its Foundry tests (unit, fuzz, invariant, mainnet fork). |
| `scripts/` | `verify-deployment`, the artifact builder, the explorer verification kit, the index builder, local chain helpers. |
| `keeper/` | `record.mjs`: daily `recordMany` of every stock market, dry run by default. |
| `public/` | Icons, brand art and wallet logos. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test
```

The mainnet fork suite runs only when `COLLATRA_FORK_URL` points at a Robinhood Chain RPC (`forge test --evm-version cancun`).

### What was checked for this snapshot

13 Dec 2026 (UTC), Node.js 25.8.2, forge 1.5.1: `npm run typecheck` exit 0; `npm test` 48 pass / 0 fail; `npm run build` 24 routes; `forge test` 26 passed (23 unit including 2 fuzz tests at 512 runs, 3 invariants), 7 fork tests passed against Robinhood Chain through a local RPC relay. `verify-deployment` passed all 9 checks against a deployment on a local fork of Robinhood Chain (anvil, chain id 4663). The browser end-to-end run (`scripts/e2e-browser.mjs`: injected test wallet on the same local fork, Chrome through Playwright) passed 49 of 49 checks: page width 360 to 1440 before and after connecting, the wallet dialog, adding the chain, the account menu, the in-browser read of every NVDA market, the dry run, a real `record` confirmed on the fork, the second record in the same hour refused before the wallet opens, and disconnect. 16 Dec 2026: after the mainnet deploy, `verify-deployment` passed all 10 checks against `0x22e5f163c6e4b09eb7c9833e5bff5679113eecc0` (the 10th compares `src/config/contracts.ts`), and the runtime code read from the chain equals this build's runtime code with the 9 immutable slots masked. Not run: a mainnet `record` (none sent yet), and the keeper against a full fork (the public RPC keeps only recent state, so a long fork run loses state partway).

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:7220. Everything works with no configuration: the site reads the public Robinhood Chain RPC. Without `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (32 hex characters) the wallet dialog shows WalletConnect as "Not configured on this site yet"; browser wallets still work. The first read of all markets takes up to a minute on the public RPC; later visits use a 90-second cache.

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| CollatraRecorder | `0x22e5f163c6e4b09eb7c9833e5bff5679113eecc0` | [Blockscout (source verified)](https://robinhoodchain.blockscout.com/address/0x22e5f163c6e4b09eb7c9833e5bff5679113eecc0?tab=contract) |

Deployed in block 139619325, transaction [`0xdfde95ad8b3f1b89e7b0d78166cd979149724941584b4f217a694c27d319ab43`](https://robinhoodchain.blockscout.com/tx/0xdfde95ad8b3f1b89e7b0d78166cd979149724941584b4f217a694c27d319ab43).

`record(id)` reads one Morpho market (it must exist and its collateral must be an official stock token: the stock-token proxy code hash plus Robinhood's factory naming that address for the token's uid), calls the oracle's `price()` with a 300,000 gas cap and the first base feed's `latestRoundData()` with a 60,000 gas cap, and emits `Snapshot` (and `FeedRead`). `recordMany(ids)` does up to 64 at once and skips what it cannot record. One snapshot per market per hour of block time. A failing oracle is recorded as "no price", never as a number. The contract has no owner, no admin, no fee, no pause, no upgrade and holds no funds. Constructor arguments: Morpho Blue `0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010`, stock-token factory `0x4783c67b63de2b358ac5951a7d41f47a38f3c046`, Morpho Chainlink oracle factory `0xb7c16f6f8cf531447bf27ca7220f981e79c9cdf2`, reference stock token NVDA `0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec`.

## Verify a deployment

```
npm run verify-deployment -- --recorder 0x22e5f163c6e4b09eb7c9833e5bff5679113eecc0 --tx 0xdfde95ad8b3f1b89e7b0d78166cd979149724941584b4f217a694c27d319ab43
```

The script checks the chain id, that the creation transaction carries exactly this repository's creation code plus the four constructor arguments, the immutables and fixed rules read back from the contract, `isStockToken` on a stock and a non-stock token, that the contract holds no ETH, and that `src/config/contracts.ts` names the same address, block and transaction. It prints PASS or FAIL per check and exits 0 only when all pass. `VERIFY_RPC_URL` may point it at any RPC.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- **Robinhood Chain RPC** (official endpoint first, public fallbacks): all market, oracle, feed and rate reads. The matrix is cached for 90 seconds per server; the market index is extended from `CreateMarket` events every 10 minutes.
- **Chainlink's feed directory** for Robinhood Chain: the list of published feeds, stored in `src/data/feeds.json`; each address was confirmed on chain.
- **Blockscout API**: only whether an oracle's source code is verified. When it does not answer, the page says so and links the explorer; it never says "not verified" without an answer.
- Totals are Morpho's stored values: interest since a market's last update is not added. Rates change with every borrow and repay.
- When the chain cannot be read, pages show that instead of old or invented numbers.

## Token

$COLLATRA is the COLLATRA token on Robinhood Chain. Contract address on Robinhood Chain: `0xc935511e6f2a82befa3aa2003db19dac7a32b35f`, the only one (also on https://collatra.xyz/token). It has no promised value. Token features (alerts on new markets and liquidity changes, a history API) are a Concept, not built; the matrix stays free.

## Deploy your own

1. Import the repository into a Next.js host (preset Next.js, root `./`), or build the `Dockerfile` (port 3000, healthcheck `/api/health`).
2. Optional environment variables (names and formats only):

| Variable | What it is for | Format |
|---|---|---|
| `ROBINHOOD_RPC_URL` | Private RPC for server reads | https URL |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | RPC for browser reads | https URL |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hex characters |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared cache and rate limits | https URL, token string |
| `STORE_KEY_PREFIX` | Key prefix in the shared store | text, default `collatra:` |
| `TRUST_PROXY_HEADERS`, `CLIENT_IP_HEADER` | Client IP behind a proxy | `1`, header name |

3. Check `/` returns 200 and `/api/health` shows chain id 4663.
4. Contracts: deploy `CollatraRecorder` with the four constructor arguments above, put the address, block and transaction into `src/config/contracts.ts`, then run `npm run verify-deployment`.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test` in `contracts/` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository (https://github.com/collatra/collatra/security) and choose **Report a vulnerability** (fallback: security@collatra.xyz). The contract, the API routes, the read relay and transaction building are in scope; wallets, RPC providers, explorers, Morpho, oracles and launchpads are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). Self-hosted font: Manrope, SIL Open Font License 1.1 (`src/fonts/OFL-manrope.txt`). Wallet logos in `public/wallets/` belong to their projects and are used only to identify each wallet. npm dependencies keep their own licenses. The COLLATRA name, logo and artwork belong to the project and are not licensed for reuse as a brand.
