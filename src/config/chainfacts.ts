/*
 * Fixed Robinhood Chain (4663) facts. Every address was read from the chain on 14 Dec 2026 (eth_getCode, symbol/decimals,
 * Chainlink description(), factory and Morpho events); see referensi/REVIEW.txt.
 */

/** Morpho Blue (lending markets; CreateMarket events, market(id), idToMarketParams(id)). */
export const MORPHO = "0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010" as const;
/** Morpho's adaptive curve rate model (borrowRateView). Every stock-collateral market used it on 14 Dec 2026. */
export const ADAPTIVE_IRM = "0x2bd3d5965b26b51814ac95127b2b80dd6ccc0fa1" as const;
/** Morpho's MorphoChainlinkOracleV2 factory: isMorphoChainlinkOracleV2(oracle) is true only for oracles it created. */
export const ORACLE_FACTORY = "0xb7c16f6f8cf531447bf27ca7220f981e79c9cdf2" as const;
/** Robinhood's stock-token factory: tokenAddress(uid) names the token it deployed for that uid. */
export const STOCK_FACTORY = "0x4783c67b63de2b358ac5951a7d41f47a38f3c046" as const;
/** Runtime code hash shared by every official stock token (a 283-byte beacon proxy). */
export const STOCK_CODEHASH = "0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630" as const;
/** NVDA, the reference stock token CollatraRecorder takes its code hash from at deploy. */
export const NVDA = "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec" as const;
/** Multicall3, canonical address (server reads only). */
export const MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11" as const;
/** Chainlink ETH / USD and USDG / USD standard proxies on Robinhood Chain, 8 decimals. */
export const ETH_USD_FEED = "0x78f3556b67e17df817d51ef5a990cdaf09e8d3a9" as const;
export const USDG_USD_FEED = "0x61b7e5650328764b076a108eff5fa7282a1b9ad2" as const;
/** Loan tokens matched by address, never by symbol. */
export const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168" as const;
export const WETH = "0x0bd7d308f8e1639fab988df18a8011f41eacad73" as const;
/** USD reference feed per loan token (the loan token's own published Chainlink feed). */
export const LOAN_USD_FEED: Record<string, string> = { [USDG]: USDG_USD_FEED, [WETH]: ETH_USD_FEED };

/** CreateMarket(bytes32 indexed id, MarketParams marketParams). */
export const CREATE_MARKET_TOPIC = "0xac4b2400f169220b0c0afdde7a0b32e775ba727ea1cb30b35f935cdaab8683ac" as const;
/** Deployed(bytes32 indexed uid, address token, string name, string symbol) of the stock-token factory. */
export const STOCK_DEPLOYED_TOPIC = "0xd9b0c6a1c0de228715ad0fa09f3259686ee84f8cc675e03ef7e47a9cdafa76d6" as const;

/** Largest block span the official RPC accepts for one getLogs with an address filter. */
export const LOG_SPAN = 10_000_000;

/** Blockscout instance for Robinhood Chain. */
export const BLOCKSCOUT = "https://robinhoodchain.blockscout.com" as const;
/** Seconds per year used to turn a per-second rate into a yearly figure. */
export const SECONDS_PER_YEAR = 31_536_000;
