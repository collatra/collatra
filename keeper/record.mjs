#!/usr/bin/env node
// COLLATRA keeper: once a day, record every stock-collateral Morpho market with CollatraRecorder.recordMany (at most 64 ids per
// transaction). Dry run by default: it lists what would be recorded, the gas each batch needs and the cost at the current base
// fee, and sends nothing. With --send it signs with the key read from the file named in COLLATRA_KEEPER_KEY_FILE.
//   COLLATRA_RECORDER=0x… node keeper/record.mjs                (dry run against the official RPC)
//   COLLATRA_RECORDER=0x… COLLATRA_KEEPER_RPC=http://127.0.0.1:7221 node keeper/record.mjs   (dry run against a local fork)
//   COLLATRA_RECORDER=0x… COLLATRA_KEEPER_KEY_FILE=/path/to/keyfile node keeper/record.mjs --send
// Env (names only; the owner sets them): COLLATRA_RECORDER (0x + 40 hex), COLLATRA_KEEPER_KEY_FILE (path to a file containing
// 0x + 64 hex; only the path is in env), COLLATRA_KEEPER_RPC (optional URL; default the official RPC over DNS-over-HTTPS).
// Schedule: one run a day (cron / systemd timer). A market already recorded this hour is skipped by preview() first.
import { readFileSync } from "node:fs";
import { createWalletClient, custom, decodeFunctionResult, encodeFunctionData } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { rpc as rhRpc } from "../scripts/rhrpc.mjs";

const SEND = process.argv.includes("--send");
const recorder = process.env.COLLATRA_RECORDER ?? "";
if (!/^0x[0-9a-fA-F]{40}$/.test(recorder)) {
  console.log("COLLATRA_RECORDER is not set (0x + 40 hex). The recorder is not deployed yet, or the address is missing.");
  process.exit(2);
}
const URL_ = process.env.COLLATRA_KEEPER_RPC;
const rpc = URL_
  ? async (method, params = []) => {
      const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
      if (r.error) throw Object.assign(new Error("RPC refused the request"), { code: r.error.code, data: r.error.data });
      return r.result;
    }
  : rhRpc;
const abi = JSON.parse(readFileSync(new URL("../src/lib/contracts/recorder-abi.json", import.meta.url)));
const index = JSON.parse(readFileSync(new URL("../src/data/markets.json", import.meta.url)));
const chainId = Number(BigInt(await rpc("eth_chainId")));
if (chainId !== 4663) throw new Error(`chain id ${chainId}, expected 4663`);

// Which markets can be recorded now (preview is a view: nothing is sent).
const recordable = [];
const skipped = { unknown: 0, notStock: 0, already: 0, failed: 0 };
for (const m of index.markets) {
  try {
    const raw = await rpc("eth_call", [{ to: recorder, data: encodeFunctionData({ abi, functionName: "preview", args: [m.id] }) }, "latest"]);
    const [ok, reason] = decodeFunctionResult({ abi, functionName: "preview", data: raw });
    if (ok) recordable.push(m.id);
    else skipped[["", "unknown", "notStock", "already"][Number(reason)] ?? "failed"]++;
  } catch {
    skipped.failed++;
  }
}
const batches = [];
for (let i = 0; i < recordable.length; i += 64) batches.push(recordable.slice(i, i + 64));
const block = await rpc("eth_getBlockByNumber", ["latest", false]);
const baseFee = BigInt(block.baseFeePerGas ?? (await rpc("eth_gasPrice")));
let account = null;
if (SEND) {
  const file = process.env.COLLATRA_KEEPER_KEY_FILE;
  if (!file) throw new Error("COLLATRA_KEEPER_KEY_FILE is not set");
  const key = readFileSync(file, "utf8").trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error("the key file must hold 0x + 64 hex");
  account = privateKeyToAccount(key);
}
const from = account?.address ?? "0x000000000000000000000000000000000000c011";
console.log(`markets in index ${index.markets.length}; recordable now ${recordable.length}; skipped ${JSON.stringify(skipped)}; batches ${batches.length}`);
let total = 0n;
for (const [i, ids] of batches.entries()) {
  const data = encodeFunctionData({ abi, functionName: "recordMany", args: [ids] });
  let gas;
  try {
    gas = BigInt(await rpc("eth_estimateGas", [{ from, to: recorder, data }]));
  } catch (e) {
    console.log(`batch ${i + 1}: ${ids.length} markets, gas estimate refused (${e.message}); not sent`);
    continue;
  }
  total += gas;
  console.log(`batch ${i + 1}: ${ids.length} markets, gas ${gas}, cost at base fee ${Number(gas * baseFee) / 1e18} ETH`);
  if (SEND) {
    const wallet = createWalletClient({ account, chain: { id: 4663, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [] } } }, transport: custom({ request: ({ method, params }) => rpc(method, params) }) });
    const hash = await wallet.sendTransaction({ to: recorder, data, gas: (gas * 13n) / 10n });
    console.log(`  sent ${hash}`);
  }
}
console.log(`${SEND ? "sent" : "dry run, nothing sent"}: total gas ${total}, about ${Number(total * baseFee) / 1e18} ETH at the current base fee (L1 data fee not included)`);
