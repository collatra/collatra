#!/usr/bin/env node
// Local end-to-end only. Prepares an anvil fork of Robinhood Chain (--chain-id 4663) for the browser run: runs deploy-anvil.mjs
// and adds the browser wallet (dev account 4) and an outsider (dev account 5). Prints JSON. Refuses any RPC not on localhost.
//   node scripts/e2e-setup.mjs http://127.0.0.1:7221
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const url = process.argv[2] ?? "http://127.0.0.1:7221";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error("local RPC only");
const deployed = JSON.parse(execFileSync("node", [fileURLToPath(new URL("./deploy-anvil.mjs", import.meta.url)), url], { encoding: "utf8" }).trim().split("\n").pop());
console.log(JSON.stringify({ ...deployed, wallet: "0x15d34aaf54267db7d7c367839aaf71a00a2c6a65", outsider: "0x9965507d1a55bcc2695c58ba16fb37d819b0a4dc" }));
