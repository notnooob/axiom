// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The README's pictures, from the app itself: `npm run dev`, then
 * `node scripts/readme-shots.mjs`. Writes assets/readme/calculator.png (the whole
 * window, with the same document on a phone beside it), apps.png (nine pages' screens),
 * themes.png (four themes) and addons.png (the store).
 *
 * The document is built through the assistant's own tools (addons/ai/tools.ts), caught with
 * a stand-in for WebMCP's document.modelContext, so every page is typed and evaluated
 * by the real engine, as a student would; no model and no key are involved.
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const OUT = "assets/readme";
const TMP = "/tmp/axiom-readme-shots";
const URL = process.env.AXIOM_DEV_URL ?? "http://localhost:5173";
const W = 1200;
const H = 760;
mkdirSync(TMP, { recursive: true });

const browser = await chromium.launch();
// No service worker: one that updates reloads the page mid-shot.
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1.5, serviceWorkers: "block", colorScheme: "dark" });
await context.addInitScript(() => {
  window.__tools = {};
  document.modelContext = {
    registerTool(t) {
      window.__tools[t.name] = t;
    },
    unregisterTool(n) {
      delete window.__tools[n];
    },
  };
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

const boot = async () => {
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !document.getElementById("boot"), null, { timeout: 60_000 });
  await page.getByText("Engine ready").first().waitFor({ timeout: 60_000 });
};
/** The saved document, opened the way a student would: Home ▸ 3 Recent ▸ enter. */
const reopen = async () => {
  await page.keyboard.press("3");
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  await page.getByText("Worked examples").first().waitFor();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(1200);
};
const tool = async (name, args = {}) => {
  const r = await page.evaluate(([n, a]) => window.__tools[n].execute(a), [name, args]);
  if (r.isError) throw new Error(`${name}: ${r.content[0].text}`);
  return r.content[0].text;
};
const screen = () => page.locator(".aspect-4\\/3.bg-casScreen").first();
const shotScreen = async (name) => {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(700);
  await screen().screenshot({ path: `${TMP}/${name}.png` });
};

await page.goto(URL, { waitUntil: "domcontentloaded" });
// The assistant's add-on registers the tools; the Studio theme is the page as it ships.
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("axiom.addons", JSON.stringify(["ai"]));
  // Python is off until a student turns it on; the Python page needs it.
  localStorage.setItem("axiom.python", "true");
});
await boot();
await page.waitForFunction(() => window.__tools?.calculate, null, { timeout: 30_000 });

// 1.1 Calculator: four exact answers.
await tool("new_document", { first_page: "calculator", name: "Worked examples" });
await tool("calculate", { entries: ["solve(x^2-5x+6=0,x)", "d(x^3*sin(x),x)", "limit(sin(x)/x,x,0)", "factor(x^3-6x^2+11x-6)"] });

// 1.2 Graphs, with Graph Trace stopped at the parabola's minimum.
await tool("add_page", { app: "graphs" });
await tool("plot_function", { expression: "x^2-5x+6" });
await tool("plot_function", { expression: "2*sin(x)+1" });
await tool("set_window", { xmin: -2, xmax: 7, ymin: -3, ymax: 7 }).catch(() => undefined);
await tool("run_menu", { menu: "page", path: ["Trace", "Graph Trace"] });
for (let i = 0; i < 40 && !(await screen().innerText()).includes("minimum"); i++) {
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(120);
}
await shotScreen("graphs");
await page.keyboard.press("Escape");

// 1.3 3D Graphing: a saddle.
await tool("add_page", { app: "graphs" });
await tool("run_menu", { menu: "page", path: ["View", "3D Graphing"] });
await tool("type_keys", { keys: "{enter}" });
await tool("type_keys", { keys: "(x^2-y^2)/4{enter}" });
await shotScreen("graphs3d");

// 1.3 Geometry: a triangle, its circumcircle and live measurements.
await tool("add_page", { app: "geometry" });
await tool("construct_geometry", {
  objects: [
    { type: "point", name: "A", x: -7, y: -3.5 },
    { type: "point", name: "B", x: 7, y: -4.5 },
    { type: "point", name: "C", x: 2, y: 5 },
    { type: "triangle", points: ["A", "B", "C"], name: "t" },
    { type: "perpendicular_bisector", points: ["A", "B"], name: "p1" },
    { type: "perpendicular_bisector", points: ["B", "C"], name: "p2" },
    { type: "intersection", of: ["p1", "p2"], name: "O" },
    { type: "circle", points: ["O"], through: "A" },
    { type: "angle", points: ["B", "A", "C"] },
    { type: "area", of: ["t"] },
  ],
});
await shotScreen("geometry");

// 1.4 Lists & Spreadsheet and 1.5 Data & Statistics: one data set.
await tool("add_page", { app: "lists" });
await tool("set_list", { column: "A", name: "hours", values: ["1", "2", "3", "4", "5", "6", "7", "8", "10"] });
await tool("set_list", { column: "B", name: "score", values: ["52", "55", "61", "60", "68", "71", "70", "78", "84"] });
await shotScreen("lists");
await tool("add_page", { app: "datastats" });
await tool("configure_data_stats", { x: "hours", y: "score", plot: "scatter", regression: "LinRegMx", diagnostics: true });
await shotScreen("datastats");

// Notes: maths boxes worked out in the problem, drawn in 2D.
await tool("add_page", { app: "notes" });
await tool("write_notes", {
  paragraphs: [
    "A ball's height is h(t) = 20t − 5t² metres.",
    "[[h(t):=20t-5t^2]]",
    "It lands when [[solve(h(t)=0,t)]] seconds,",
    "and its average speed on the way down is [[(h(2)-h(4))/(4-2)]] m/s.",
  ],
});
await shotScreen("notes");

// 1.7 Python, run into its Shell.
await tool("add_page", { app: "python" });
await tool("python", {
  source: "from math import comb\n\nfor n in range(7):\n    print(' '.join(str(comb(n, k)) for k in range(n + 1)).center(30))\n",
  run: true,
});
await shotScreen("python");

// A Calculator page with units of measure.
await tool("add_page", { app: "calculator" });
await tool("calculate", { entries: ["60_mph▶_kph", "100_°C▶_°F", "70_kg*9.8_m/_s^2", "4_ft*3_ft"] });
await shotScreen("units");

// Math Actions on a history entry: the ctrl menu's first item, opened onto what fits a polynomial.
await tool("add_page", { app: "calculator" });
await tool("calculate", { entries: ["solve(x^2-6x+5=0,x)", "factor(x^2-6x+5)", "expand((x-1)*(x-5))"] });
await tool("type_keys", { keys: "{up}{ctxmenu}" });
await page.keyboard.press("Enter");
await shotScreen("actions");
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

// The same document's first page on a phone, with the compact keypad (picked here, so the first visit's question doesn't ask).
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", colorScheme: "dark" });
await phone.addInitScript(() => {
  window.__tools = {};
  document.modelContext = { registerTool: (t) => (window.__tools[t.name] = t), unregisterTool: (n) => delete window.__tools[n] };
});
const mobile = await phone.newPage();
await mobile.goto(URL, { waitUntil: "domcontentloaded" });
await mobile.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("axiom.addons", JSON.stringify(["ai"]));
  localStorage.setItem("axiom.setup", JSON.stringify({ keypad: "QWERTY", keypadStyle: "Compact" }));
});
await mobile.reload({ waitUntil: "domcontentloaded" });
await mobile.waitForFunction(() => window.__tools?.calculate, null, { timeout: 60_000 });
const phoneTool = async (name, args = {}) => {
  const r = await mobile.evaluate(([n, a]) => window.__tools[n].execute(a), [name, args]);
  if (r.isError) throw new Error(`${name}: ${r.content[0].text}`);
};
await phoneTool("new_document", { first_page: "graphs", name: "Worked examples" });
await phoneTool("plot_function", { expression: "x^2-5x+6" });
await phoneTool("plot_function", { expression: "2*sin(x)+1" });
await phoneTool("set_window", { xmin: -2, xmax: 7, ymin: -3, ymax: 7 }).catch(() => undefined);
await phoneTool("save_document", { name: "Worked examples" });
// The assistant out of the way, as on a student's phone.
await mobile.evaluate(() => localStorage.setItem("axiom.addons", "[]"));
await mobile.reload({ waitUntil: "domcontentloaded" });
await mobile.waitForFunction(() => !document.getElementById("boot"), null, { timeout: 60_000 });
await mobile.waitForTimeout(800);
// Home ▸ 3 Recent ▸ the document, tapped as a student would.
await mobile.getByText("Recent...").first().tap();
await mobile.waitForTimeout(600);
await mobile.getByRole("group", { name: "Keypad" }).getByRole("button", { name: /^enter/ }).tap();
await mobile.waitForTimeout(1500);
await mobile.screenshot({ path: `${TMP}/phone.png` });
await phone.close();

// The rest is the app as it ships: the assistant uninstalled, the document reopened on its Calculator page.
await tool("select_page", { index: 0 });
await tool("save_document", { name: "Worked examples" });
await page.evaluate(() => localStorage.setItem("axiom.addons", "[]"));
for (const theme of ["studio", "paper", "island", "deck", "graphite"]) {
  await page.evaluate((t) => localStorage.setItem("axiom.theme", JSON.stringify(t)), theme);
  await boot();
  await reopen();
  await page.screenshot({ path: `${TMP}/${theme === "studio" ? "window" : `theme-${theme}`}.png` });
}

// The add-on store, over the Studio page.
await page.evaluate(() => localStorage.setItem("axiom.theme", JSON.stringify("studio")));
await boot();
await page.getByRole("button", { name: "Browse add-ons" }).first().click();
const store = page.getByRole("dialog").first();
await store.waitFor();
await page.waitForTimeout(1500);
await store.screenshot({ path: `${TMP}/store.png` });

/** Lay pictures out as HTML and screenshot the result: the same way make-banners.mjs draws. */
const src = (name) => `data:image/png;base64,${readFileSync(`${TMP}/${name}.png`).toString("base64")}`;
const compose = async (file, width, html) => {
  const p = await context.newPage();
  await p.setViewportSize({ width, height: 400 });
  await p.setContent(`<!doctype html><html><head><style>
    * { box-sizing: border-box; margin: 0 }
    body { background: transparent; font: 500 15px/1.3 -apple-system, "Segoe UI", system-ui, sans-serif; color: #a3a3a3 }
    .frame { background: #121212; border: 1px solid #ffffff12; border-radius: 22px; padding: 28px }
    .grid { display: grid; gap: 22px 18px }
    figure img { display: block; width: 100%; border-radius: 6px; border: 1px solid #ffffff14 }
    figcaption { margin-top: 9px; padding-left: 2px }
  </style></head><body><div class="frame">${html}</div></body></html>`);
  await p.waitForLoadState("load");
  await p.locator(".frame").screenshot({ path: `${OUT}/${file}`, omitBackground: true });
  await p.close();
  console.log(`wrote ${OUT}/${file}`);
};
const fig = (name, caption) => `<figure><img src="${src(name)}" alt=""><figcaption>${caption}</figcaption></figure>`;

mkdirSync(OUT, { recursive: true });
// The window, with the phone standing in front of its right-hand corner.
await compose(
  "calculator.png",
  1200,
  `<div style="position: relative; height: 640px">
    <img src="${src("window")}" alt="" style="position: absolute; left: 0; top: 0; width: 960px; border-radius: 10px; border: 1px solid #ffffff14">
    <img src="${src("phone")}" alt="" style="position: absolute; right: 8px; bottom: 0; width: 266px; border-radius: 30px; border: 6px solid #2a2a2d; box-shadow: 0 20px 50px #000000a0">
  </div>`,
);
await compose(
  "apps.png",
  1200,
  `<div class="grid" style="grid-template-columns: repeat(3, 1fr)">
    ${fig("graphs", "Graphs")}${fig("graphs3d", "3D Graphing")}${fig("geometry", "Geometry")}
    ${fig("lists", "Lists &amp; Spreadsheet")}${fig("datastats", "Data &amp; Statistics")}${fig("notes", "Notes")}
    ${fig("python", "Python")}${fig("units", "Calculator: units")}${fig("actions", "Calculator: Math Actions")}
  </div>`,
);
await compose(
  "themes.png",
  1200,
  `<div class="grid" style="grid-template-columns: repeat(2, 1fr)">
    ${fig("theme-paper", "Paper")}${fig("theme-island", "Island")}${fig("theme-deck", "Deck")}${fig("theme-graphite", "Graphite")}
  </div>`,
);
writeFileSync(`${OUT}/addons.png`, readFileSync(`${TMP}/store.png`));
console.log(`wrote ${OUT}/addons.png`);

if (errors.length) console.error("page errors:", errors.slice(0, 5));
await browser.close();
