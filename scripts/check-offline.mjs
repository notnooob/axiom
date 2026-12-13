#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Checks Axiom works offline: loads the built app once (the service worker
 * fills its cache, without Pyodide), turns Python on (which keeps Pyodide
 * too), goes offline, reloads, then works out 2^10 with Giac and runs a line
 * of Python, both from the cache.
 *
 * Setup:  npx playwright install chromium; npm run build && npm run preview (in another terminal)
 * Run:    node scripts/check-offline.mjs [url]      (default http://localhost:4173)
 */
import { chromium } from "playwright";

const url = process.argv[2] || "http://localhost:4173";
const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
const fail = (msg) => {
  console.error(`✗ ${msg}`);
  process.exitCode = 1;
};

try {
  await page.goto(url);
  // First visit: the worker takes over, the page reloads once for isolation, then the cache fills.
  await page.waitForFunction(() => navigator.serviceWorker.controller && crossOriginIsolated, null, { timeout: 60000 });
  // Polled from here: waitForFunction takes an async function's Promise as a
  // truthy answer, so it passed at once and the check went offline mid-fill.
  const filled = () =>
    page.evaluate(async () => {
      const list = await (await fetch("precache.json")).json();
      for (const k of await caches.keys()) if ((await (await caches.open(k)).keys()).length >= list.files.length) return true;
      return false;
    });
  for (const start = Date.now(); !(await filled()); await page.waitForTimeout(1000))
    if (Date.now() - start > 180000) throw new Error("the cache didn't fill within 3 minutes");
  console.log("✓ cache filled");
  // Let the first load finish (Giac arrives over the network then): cutting it off mid-download fails the reload.
  await page.waitForFunction(() => document.body.innerText.includes("Engine ready"), null, { timeout: 120000 });

  const pyodideKept = () => page.evaluate(async () => !!(await caches.match(new URL("pyodide/pyodide.asm.wasm", location.href).href, { ignoreVary: true })));
  if (await pyodideKept()) fail("Pyodide was downloaded before Python was turned on");
  else console.log("✓ Pyodide not downloaded by default");
  // Home's Python icon asks to turn Python on; the download fills the cache, then a Python document opens.
  await page.getByRole("button", { name: "New Python document" }).click();
  await page.getByRole("button", { name: "Turn on Python" }).click();
  await page.getByRole("dialog", { name: "Turn on Python" }).waitFor({ state: "hidden", timeout: 120000 });
  if (!(await pyodideKept())) fail("turning Python on didn't keep Pyodide");
  else console.log("✓ Python turned on and kept");
  await page.keyboard.press("Escape");

  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => document.body.innerText.includes("Engine ready"), null, { timeout: 120000 });
  if (!(await page.evaluate(() => crossOriginIsolated))) fail("not cross-origin isolated offline");
  else console.log("✓ offline, isolated, engine ready");

  // A fresh browser opens on Home: A is the Scratchpad's Calculator.
  await page.keyboard.press("a");
  // 2^10 through Giac (brackets are templates in the 2D editor, awkward to type from a script).
  await page.keyboard.type("2^10");
  await page.keyboard.press("Enter");
  const solved = await page.waitForFunction(() => document.body.innerText.includes("1024"), null, { timeout: 30000 }).then(() => true, () => false);
  if (solved) console.log("✓ 2^10 = 1024 offline");
  else fail("2^10 gave no answer offline");

  const py = await page.evaluate(async () => {
    const { loadPyodide } = await import(new URL("pyodide/pyodide.mjs", location.href).href);
    const p = await loadPyodide({ indexURL: new URL("pyodide/", location.href).href });
    return p.runPython("print(1) or 6*7");
  });
  if (py === 42) console.log("✓ Python offline");
  else fail(`Python gave ${py}`);
} catch (e) {
  fail(e.message);
} finally {
  await browser.close();
}
