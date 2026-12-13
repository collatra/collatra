#!/usr/bin/env node
// Copies the CollatraRecorder ABI and creation bytecode from the forge build (contracts/out) into src/lib/contracts/ for the site,
// the local deploy tool, the anvil deploy script and verify-deployment, and prints the sha256 of the creation code and of the
// full deploy data (creation code + the mainnet constructor arguments).
// Run after `forge build` in contracts/. With --check it writes nothing and exits 1 if the committed files differ from the build.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Constructor arguments on Robinhood Chain (read on chain 14 Dec 2026, referensi/REVIEW.txt): Morpho Blue, Robinhood's
// stock-token factory, Morpho's Chainlink oracle factory, NVDA as the reference stock token.
export const MAINNET_ARGS = [
  "0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010",
  "0x4783c67b63de2b358ac5951a7d41f47a38f3c046",
  "0xb7c16f6f8cf531447bf27ca7220f981e79c9cdf2",
  "0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec",
];
export const encodeArgs = (args) => args.map((a) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0")).join("");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const j = JSON.parse(readFileSync(join(root, "contracts", "out", "CollatraRecorder.sol", "CollatraRecorder.json"), "utf8"));
const bytecode = j.bytecode.object;
const deployData = bytecode + encodeArgs(MAINNET_ARGS);
const dir = join(root, "src", "lib", "contracts");
const files = {
  "recorder-abi.json": JSON.stringify(j.abi) + "\n",
  "bytecode.json": JSON.stringify({ CollatraRecorder: bytecode, constructorArgs: MAINNET_ARGS, deployData }) + "\n",
};
if (process.argv.includes("--check")) {
  const stale = Object.entries(files).filter(([f, body]) => {
    try {
      return readFileSync(join(dir, f), "utf8") !== body;
    } catch {
      return true;
    }
  });
  for (const [f] of stale) console.log(`FAIL src/lib/contracts/${f} differs from contracts/out (run npm run contracts:artifacts)`);
  if (stale.length) process.exit(1);
  console.log("PASS src/lib/contracts matches the forge build");
} else {
  mkdirSync(dir, { recursive: true });
  for (const [f, body] of Object.entries(files)) writeFileSync(join(dir, f), body);
}
const sha = (hex) => createHash("sha256").update(Buffer.from(hex.slice(2), "hex")).digest("hex");
console.log(`CollatraRecorder creation code ${bytecode.length / 2 - 1} bytes, sha256 ${sha(bytecode)}`);
console.log(`deploy data with mainnet constructor arguments ${deployData.length / 2 - 1} bytes, sha256 ${sha(deployData)}`);
