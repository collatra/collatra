// Browser end-to-end run against an anvil fork of Robinhood Chain (chain id 4663) with an injected EIP-6963 wallet.
// Usage (local end-to-end run): node scripts/e2e-setup.mjs http://127.0.0.1:7221 > e2e.json, build and
// start the site against that node, then: node scripts/e2e-browser.mjs e2e.json  (needs playwright and a local Chrome; set
// PLAYWRIGHT_DIR to a folder whose node_modules has playwright when it is not installed here).
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(process.env.PLAYWRIGHT_DIR ? `${process.env.PLAYWRIGHT_DIR.replace(/\/$/, "")}/` : import.meta.url);
const { chromium } = require("playwright");
const E = JSON.parse(readFileSync(process.argv[2] ?? "e2e.json", "utf8"));
const BASE = process.env.BASE ?? "http://127.0.0.1:7220";
const ANVIL = process.env.ANVIL ?? "http://127.0.0.1:7221";
let fails = 0;
const ok = (name, cond, detail = "") => {
  if (!cond) fails++;
  console.log(cond ? "PASS" : "FAIL", name, detail);
};

const wallet = (acct) => `(() => {
  const ANVIL = ${JSON.stringify(ANVIL)}; const acct = ${JSON.stringify(acct)};
  const fwd = async (method, params) => { const r = await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json()); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, data: r.error.data }); return r.result; };
  // A real wallet remembers its network across page loads; so does this one.
  let chain = sessionStorage.getItem("__e2eChain") || "0x1";
  const setChain = (c) => { chain = c; sessionStorage.setItem("__e2eChain", c); };
  const mm = { isMetaMask: true, on() {}, removeListener() {}, async request({ method, params }) {
    window.__log = window.__log || []; window.__log.push(method);
    if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct];
    if (method === "eth_chainId") return chain;
    if (method === "wallet_switchEthereumChain") { if (!window.__added && !sessionStorage.getItem("__e2eChain")) throw Object.assign(new Error("Unrecognized chain"), { code: 4902 }); setChain("0x1237"); return null; }
    if (method === "wallet_addEthereumChain") { window.__added = params[0]; setChain("0x1237"); return null; }
    if (method === "wallet_revokePermissions") return null;
    if (method === "wallet_getCapabilities") throw Object.assign(new Error("not supported"), { code: 4200 });
    if (method === "eth_sendTransaction") { window.__sent = (window.__sent || 0) + 1; return fwd(method, [{ ...params[0], from: acct }]); }
    return fwd(method, params || []);
  } };
  const ph = { isPhantom: true, on() {}, removeListener() {}, async request() { throw new Error("no"); } };
  const announce = () => {
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "1", name: "MetaMask", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "io.metamask" }, provider: mm }) }));
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "2", name: "Phantom", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "app.phantom" }, provider: ph }) }));
  };
  window.addEventListener("eip6963:requestProvider", announce); announce();
})();`;

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true });
await ctx.addInitScript(wallet(E.wallet));
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const fits = async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && [...document.querySelectorAll("header")].every((h) => h.scrollWidth <= h.clientWidth + 1));
const WIDTHS = [360, 390, 768, 1024, 1440];
const PAGES = ["/", "/matrix", "/stock/NVDA", `/market/${E.unrecorded}`, "/oracles", "/evidence", "/method", "/token", "/roadmap"];
// Full width sweep on the main pages, the narrowest and widest on the rest (a fork goes stale within minutes).
const widthsFor = (p) => (["/", "/matrix", "/stock/NVDA"].includes(p) ? WIDTHS : [360, 1440]);

for (const p of PAGES) for (const w of widthsFor(p)) {
  await page.setViewportSize({ width: w, height: 800 });
  await page.goto(BASE + p, { waitUntil: "load", timeout: 180000 });
  await page.waitForTimeout(800);
  ok(`no overflow before connect ${p} @${w}`, await fits());
}

// Wallet dialog: detected wallets, Phantom disabled, WalletConnect state, connect adds the chain.
await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(BASE + "/matrix", { waitUntil: "load", timeout: 180000 });
await page.click("[data-testid=nav-connect]");
await page.waitForSelector(".cx-modal-box");
ok("one dialog in body", (await page.locator("body > .cx-modal").count()) === 1);
ok("Phantom shown disabled", await page.locator(".cx-wrow", { hasText: "Phantom" }).first().evaluate((el) => el.disabled || el.getAttribute("aria-disabled") === "true"));
ok("WalletConnect row present", (await page.locator(".cx-modal-box", { hasText: "WalletConnect" }).count()) === 1);
ok("footer names the chain", (await page.locator(".cx-modal-foot").textContent()).includes("4663"));
await page.locator(".cx-wrow", { hasText: "MetaMask" }).first().click();
await page.waitForSelector("[data-testid=account-chip]", { timeout: 20000 });
ok("chain added on connect (4902 path)", await page.evaluate(() => window.__added?.chainId === "0x1237"));
ok("address chip shows", (await page.locator("[data-testid=account-chip]").textContent()).toLowerCase().includes(E.wallet.slice(2, 5)));
await page.click("[data-testid=account-chip]");
await page.waitForSelector("[data-testid=account-menu]");
await page.waitForFunction(() => /ETH/.test(document.querySelector("[data-testid=account-balance]")?.textContent ?? ""), null, { timeout: 30000 }).catch(() => null);
ok("menu shows balance in ETH", (await page.locator("[data-testid=account-balance]").textContent()).includes("ETH"));
await page.keyboard.press("Escape");

for (const p of ["/", `/market/${E.unrecorded}`]) for (const w of [360, 390, 1440]) {
  await page.setViewportSize({ width: w, height: 800 });
  await page.goto(BASE + p, { waitUntil: "load", timeout: 180000 });
  await page.waitForSelector("[data-testid=account-chip]");
  ok(`no overflow after connect ${p} @${w}`, await fits());
}
await page.setViewportSize({ width: 1280, height: 900 });

// One-click browser read on the stock page.
await page.goto(BASE + "/stock/NVDA", { waitUntil: "load", timeout: 180000 });
await page.click("[data-testid=proof-button]");
await page.waitForSelector("[data-testid=proof-result]", { timeout: 90000 });
const proofText = await page.locator("[data-testid=proof-result]").textContent();
ok("browser read compares every NVDA market", /(\d+) of (\d+) markets/.test(proofText), proofText.slice(0, 160));

// Recorder: dry run on an already recorded market says so; record an unrecorded one, then the second try is refused.
await page.goto(`${BASE}/market/${E.recorded[0]}`, { waitUntil: "load", timeout: 180000 });
await page.click("[data-testid=record-dry]");
await page.waitForSelector("[data-testid=record-preview]", { timeout: 30000 });
ok("dry run: already recorded this hour", (await page.locator("[data-testid=record-preview]").textContent()).includes("Already recorded"));
ok("snapshot list shows the fork's snapshot", (await page.locator("[data-testid=snapshots] tbody tr").count()) >= 1);
await page.goto(`${BASE}/market/${E.unrecorded}`, { waitUntil: "load", timeout: 180000 });
await page.click("[data-testid=record-dry]");
await page.waitForSelector("[data-testid=record-preview]", { timeout: 30000 });
ok("dry run: can be recorded", (await page.locator("[data-testid=record-preview]").textContent()).includes("Can be recorded now"));
await page.click("[data-testid=record-send]");
await page.waitForFunction(() => /Recorded\.|reverted|refused|declined/i.test(document.querySelector("[data-testid=record-panel]")?.textContent ?? ""), null, { timeout: 90000 });
const after = await page.locator("[data-testid=record-panel]").textContent();
ok("record sends a transaction and confirms", after.includes("Recorded."), after.slice(-160));
await page.click("[data-testid=record-send]");
await page.waitForSelector("[data-testid=record-panel] .cx-alert", { timeout: 30000 });
ok("second record in the same hour is refused before the wallet", (await page.locator("[data-testid=record-panel] .cx-alert").textContent()).includes("already recorded"), String(await page.evaluate(() => window.__sent)));
await page.goto(`${BASE}/evidence`, { waitUntil: "load", timeout: 180000 });
ok("evidence counts snapshots from events", /Snapshots\s*[1-9]/.test(await page.locator("[data-testid=snapshot-stats]").textContent()));

// Disconnect.
await page.click("[data-testid=account-chip]");
await page.click("[data-testid=account-disconnect]");
ok("disconnect returns the Connect button", await page.locator("[data-testid=nav-connect]").isVisible());
ok("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
