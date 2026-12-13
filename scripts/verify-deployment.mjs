#!/usr/bin/env node
// Checks a CollatraRecorder deployment against this repository, using only the chain:
//   node scripts/verify-deployment.mjs --recorder 0x… --tx 0x…
// 1. chain id is 4663; 2. the creation transaction carries exactly this repository's compiled CollatraRecorder creation code
// followed by the four mainnet constructor arguments, and created that address; 3. the immutables read back equal those
// arguments and the fixed rules (WINDOW 3600, ORACLE_GAS 300000, READ_GAS 60000, MAX_BATCH 64) and the stock code hash equals
// the reference token's code hash; 4. isStockToken agrees on the reference token and on a non-stock (USDG); 5. the contract
// holds no ETH; 6. when src/config/contracts.ts DEPLOYED is filled, it names the same address, block and transaction.
// RPC: VERIFY_RPC_URL if set (any URL), otherwise the official Robinhood Chain RPC resolved over DNS-over-HTTPS.
// Exit code 0 only when every check passes.
import { readFileSync } from "node:fs";
import { decodeFunctionResult, encodeFunctionData, getAddress, keccak256 } from "viem";
import { rpc as rhRpc } from "./rhrpc.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => (v.startsWith("--") ? [...acc, [v.slice(2), all[i + 1]]] : acc), []));
const URL_ = process.env.VERIFY_RPC_URL;
const rpc = URL_
  ? async (method, params = []) => {
      const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
      if (r.error) throw new Error(r.error.message);
      return r.result;
    }
  : rhRpc;
const art = JSON.parse(readFileSync(new URL("../src/lib/contracts/bytecode.json", import.meta.url)));
const abi = JSON.parse(readFileSync(new URL("../src/lib/contracts/recorder-abi.json", import.meta.url)));
const cfg = readFileSync(new URL("../src/config/contracts.ts", import.meta.url), "utf8");
const cfgDeployed = {
  recorder: (/recorder: "(0x[0-9a-fA-F]{40})"/.exec(cfg)?.[1] ?? "").toLowerCase(),
  block: Number(/deployBlock: (\d+)/.exec(cfg)?.[1] ?? 0),
  tx: (/deployTx: "(0x[0-9a-fA-F]{64})"/.exec(cfg)?.[1] ?? "").toLowerCase(),
};

let failed = 0;
const check = (label, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};
const recorder = args.recorder && getAddress(args.recorder);
if (!recorder || !args.tx) {
  console.log("usage: verify-deployment.mjs --recorder 0x… --tx 0x…");
  process.exit(2);
}
const read = async (fn, a = []) => decodeFunctionResult({ abi, functionName: fn, data: await rpc("eth_call", [{ to: recorder, data: encodeFunctionData({ abi, functionName: fn, args: a }) }, "latest"]) });
const [MORPHO, FACTORY, ORACLES, NVDA] = art.constructorArgs.map((a) => a.toLowerCase());
const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";

const chainId = Number(BigInt(await rpc("eth_chainId")));
check("chain id 4663 (Robinhood Chain)", chainId === 4663, `got ${chainId}`);
check("CollatraRecorder has code", ((await rpc("eth_getCode", [recorder, "latest"])) ?? "0x").length > 2);
const tx = await rpc("eth_getTransactionByHash", [args.tx]);
const rc = await rpc("eth_getTransactionReceipt", [args.tx]);
check("creation tx created this address", !!rc && rc.status === "0x1" && rc.contractAddress && getAddress(rc.contractAddress) === recorder, rc?.contractAddress ?? "no receipt");
const want = art.deployData.toLowerCase();
check("creation input equals this repository's CollatraRecorder + mainnet constructor arguments", (tx?.input ?? "").toLowerCase() === want, `${(want.length - 2) / 2} bytes expected`);
const imm = { MORPHO: String(await read("MORPHO")).toLowerCase(), STOCK_FACTORY: String(await read("STOCK_FACTORY")).toLowerCase(), ORACLE_FACTORY: String(await read("ORACLE_FACTORY")).toLowerCase() };
check("immutables: Morpho, stock factory, oracle factory", imm.MORPHO === MORPHO && imm.STOCK_FACTORY === FACTORY && imm.ORACLE_FACTORY === ORACLES, JSON.stringify(imm));
const refHash = keccak256(await rpc("eth_getCode", [NVDA, "latest"]));
check("STOCK_CODEHASH equals the reference token's code hash", String(await read("STOCK_CODEHASH")).toLowerCase() === refHash.toLowerCase(), refHash);
check(
  "WINDOW 3600, ORACLE_GAS 300000, READ_GAS 60000, MAX_BATCH 64",
  Number(await read("WINDOW")) === 3600 && Number(await read("ORACLE_GAS")) === 300000 && Number(await read("READ_GAS")) === 60000 && Number(await read("MAX_BATCH")) === 64,
);
check("isStockToken: NVDA yes, USDG no", (await read("isStockToken", [NVDA])) === true && (await read("isStockToken", [USDG])) === false);
check("contract holds no ETH", BigInt(await rpc("eth_getBalance", [recorder, "latest"])) === 0n);
if (cfgDeployed.recorder) {
  check("src/config/contracts.ts DEPLOYED matches", cfgDeployed.recorder === recorder.toLowerCase() && cfgDeployed.tx === args.tx.toLowerCase() && cfgDeployed.block === Number(BigInt(rc?.blockNumber ?? "0x0")), `${cfgDeployed.recorder} block ${cfgDeployed.block}`);
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
