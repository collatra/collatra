#!/usr/bin/env node
// Local chain only: deploys CollatraRecorder (this repository's creation code + the mainnet constructor arguments) to an anvil
// node that forks Robinhood Chain with --chain-id 4663, then records three NVDA markets with recordMany from dev account 0 and
// one more market with record from dev account 1, so the pages have snapshots to show. Prints addresses, tx hashes and the gas
// of each transaction as JSON. Uses anvil's well-known public dev keys; refuses any RPC that is not on localhost.
//   anvil --fork-url <Robinhood Chain RPC> --chain-id 4663 --port 7221
//   node scripts/deploy-anvil.mjs http://127.0.0.1:7221
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, encodeFunctionData, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const url = process.argv[2] ?? "http://127.0.0.1:7221";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error("local RPC only");
// anvil default accounts 0 and 1 (public test keys printed by anvil itself)
const KEYS = ["0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80", "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"];
const chain = { id: 4663, name: "anvil-4663", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [url] } } };
const accounts = KEYS.map((k) => privateKeyToAccount(k));
const pub = createPublicClient({ chain, transport: http(url) });
const wallets = accounts.map((account) => createWalletClient({ chain, transport: http(url), account }));
const art = JSON.parse(readFileSync(new URL("../src/lib/contracts/bytecode.json", import.meta.url)));
const abi = JSON.parse(readFileSync(new URL("../src/lib/contracts/recorder-abi.json", import.meta.url)));
const index = JSON.parse(readFileSync(new URL("../src/data/markets.json", import.meta.url)));

if ((await pub.getChainId()) !== 4663) throw new Error("anvil must run with --chain-id 4663");
const gas = {};
const wait = async (hash, label) => {
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${label} failed`);
  gas[label] = Number(r.gasUsed);
  return r;
};
const deployTx = await wallets[0].sendTransaction({ data: art.deployData });
const d = await wait(deployTx, "deploy CollatraRecorder");
const recorder = d.contractAddress.toLowerCase();
const nvda = index.stocks.find((s) => s.symbol === "NVDA").address;
const ids = index.markets.filter((m) => m.collateralToken === nvda).map((m) => m.id);
const many = await wait(await wallets[0].writeContract({ address: recorder, abi, functionName: "recordMany", args: [ids.slice(0, 3)] }), "recordMany(3)");
const one = await wait(await wallets[1].writeContract({ address: recorder, abi, functionName: "record", args: [ids[3]] }), "record(1)");
// Touch the state the browser run will need while the fork is fresh (an anvil fork fetches state lazily, and the upstream node
// keeps only recent state): preview of every NVDA market caches their oracles and feeds.
for (const id of ids) await pub.call({ to: recorder, data: encodeFunctionData({ abi, functionName: "preview", args: [id] }) }).catch(() => null);
console.log(
  JSON.stringify({ recorder, deployTx, deployBlock: Number(d.blockNumber), recorded: ids.slice(0, 4), unrecorded: ids[4], txs: { many: many.transactionHash, one: one.transactionHash }, accounts: accounts.map((a) => a.address.toLowerCase()), gas }),
);
