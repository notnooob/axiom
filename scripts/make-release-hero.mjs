// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A release's hero for What's new: a grid of tiles round a big wordmark, each tile one
 * thing the release brings, drawn from real pieces of the app. Writes
 * assets/changelog/v<version>/hero.png (2400 × 1500), in the folder that holds the release's
 * other pictures; the release's first line in CHANGELOG.md names it. Each release rewrites the captures and the layout below for its own features
 * (earlier ones are in git history).
 *
 * 0.6.0 is answers like the handheld's, and work that's kept: a plot's regression results as
 * variables, every solution of a trig equation, families of graphs, exact conics, the folder
 * backup and Practice's ten topics.
 * Run `npm run dev`, then `node scripts/make-release-hero.mjs 0.6.0 "December 2026"`. The
 * document is built through the assistant's tools, caught with a stand-in for WebMCP as
 * readme-shots.mjs does (no model or key), and each piece is captured at 2×. The layout is
 * HTML on the dev server, which lends it the page's own fonts.
 */
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";

const VERSION = process.argv[2] ?? "0.4.0";
const MONTH = process.argv[3] ?? new Date().toLocaleDateString("en-AU", { month: "long", year: "numeric" });
const URL = process.env.AXIOM_DEV_URL ?? "http://localhost:5173";
const TMP = "/tmp/axiom-hero";
const DIR = `assets/changelog/v${VERSION}`;
const OUT = `${DIR}/hero.png`;
mkdirSync(TMP, { recursive: true });
mkdirSync(DIR, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, serviceWorkers: "block", colorScheme: "dark" });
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

const boot = async (query = "") => {
  await page.goto(`${URL}/${query}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !document.getElementById("boot"), null, { timeout: 60_000 });
  await page.getByText("Engine ready").first().waitFor({ timeout: 60_000 });
};
const tool = async (name, args = {}) => {
  const r = await page.evaluate(([n, a]) => window.__tools[n].execute(a), [name, args]);
  if (r.isError) throw new Error(`${name}: ${r.content[0].text}`);
  return r.content[0].text;
};
const settle = async (ms = 900) => {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(ms);
};
const shot = async (locator, name) => {
  await settle();
  await locator.screenshot({ path: `${TMP}/${name}.png` });
  console.log(`captured ${name}`);
};
const screen = () => page.locator(".aspect-4\\/3.bg-casScreen").first();

// HERO_LAYOUT_ONLY=1 lays out the pieces already captured, to work on the layout alone.
if (!process.env.HERO_LAYOUT_ONLY) {
await page.goto(URL, { waitUntil: "domcontentloaded" });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("axiom.addons", JSON.stringify(["ai"]));
});
await boot();
await page.waitForFunction(() => window.__tools?.calculate, null, { timeout: 30_000 });

// A plot with its regression, then the results it leaves under var on a Calculator page.
await tool("new_document", { first_page: "lists", name: "Release" });
await tool("set_list", { name: "birth", values: ["30", "38", "38", "43", "34", "42", "31", "32", "26", "34"] });
await tool("set_list", { name: "life", values: ["66", "54", "43", "42", "49", "45", "64", "61", "61", "66"] });
await tool("add_page", { app: "datastats" });
await tool("configure_data_stats", { x: "birth", y: "life", plot: "scatter", regression: "LinRegBx" });
await shot(screen(), "plot");
await tool("add_page", { app: "calculator" });
await tool("calculate", { entries: ["stat.r", "stat.r²"] });
await tool("type_keys", { keys: "{vars}" });
await shot(screen(), "vars");
await page.keyboard.press("Escape");

// Every solution of a trig equation, and what a domain keeps of them.
await tool("new_document", { first_page: "calculator", name: "Release", unsaved: "discard" });
await tool("calculate", { entries: ["solve(sin(x)=1/2,x)", "solve(y=(x-1)^2+3,x)", "tan(x)*cos(x)"] });
await shot(screen(), "solve");

// A function that gives a list is a family.
await tool("add_page", { app: "graphs" });
await tool("plot_function", { expression: "{1,2,3,4}*sin(x)" });
await tool("set_window", { xmin: -5, xmax: 5, ymin: -5, ymax: 5 });
await shot(screen(), "family");

// Analyze Conics: an ellipse with its foci and axes.
await tool("add_page", { app: "graphs" });
await tool("run_menu", { menu: "page", path: ["Graph Entry/Edit", "Relation"] });
await tool("type_keys", { keys: "x^2/16+y^2/9=1{enter}" });
await tool("set_window", { xmin: -6, xmax: 6, ymin: -4, ymax: 4 });
for (const what of ["Foci", "Vertices"]) await tool("run_menu", { menu: "page", path: ["Analyze Graph", "Analyze Conics", what] });
await shot(screen(), "conic");

// Settings ▸ Backup with a folder chosen. The browser's folder picker can't be driven, so it
// hands back a folder in the page's own private file system, as tests/backup.e2e.ts does.
const own = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, serviceWorkers: "block", colorScheme: "dark" });
await own.addInitScript(() => {
  Object.assign(window, { showDirectoryPicker: async () => (await navigator.storage.getDirectory()).getDirectoryHandle("School backup", { create: true }) });
  if ("FileSystemHandle" in window) Object.assign(FileSystemHandle.prototype, { queryPermission: async () => "granted", requestPermission: async () => "granted" });
});
const settings = await own.newPage();
await settings.goto(URL, { waitUntil: "domcontentloaded" });
await settings.getByText("Engine ready").first().waitFor({ timeout: 60_000 });
await settings.getByRole("button", { name: "Settings" }).first().click();
await settings.getByRole("button", { name: "Choose a folder" }).click();
const kept = settings.getByText(/^Backed up today/).first();
await kept.waitFor({ timeout: 30_000 });
await kept.scrollIntoViewIfNeeded();
await settings.mouse.move(0, 0);
await settings.waitForTimeout(900);
await kept.locator("xpath=ancestor::div[contains(@class,'grid')][2]").screenshot({ path: `${TMP}/backup.png` });
console.log("captured backup");

// Practice, its panel tall enough for a marked question and the topics' button.
const learn = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2, serviceWorkers: "block", colorScheme: "dark" });
await learn.addInitScript(() => {
  const real = Math.random;
  Math.random = () => (window.__rand != null ? window.__rand : real());
});
const practice = await learn.newPage();
await practice.goto(URL, { waitUntil: "domcontentloaded" });
await practice.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("axiom.addons", JSON.stringify(["practice"]));
  localStorage.setItem("axiom.practice", JSON.stringify({ correct: 46, best: 11 }));
});
await practice.reload({ waitUntil: "domcontentloaded" });
await practice.getByText("Engine ready").first().waitFor({ timeout: 60_000 });
await practice.locator('[data-addon-icon="practice"]').first().click();
const panel = practice.locator('aside[aria-label="Practice"]').first();
await panel.waitFor();
await panel.getByRole("button", { name: /^(Topic|Pick a topic)/ }).click();
await practice.waitForTimeout(900);
await panel.screenshot({ path: `${TMP}/practice.png` });
await practice.keyboard.press("Escape");
// A question picked by its seed (questions.ts), answered in a form of the student's own.
await practice.evaluate((v) => (window.__rand = v), 1000003 / 2 ** 31);
await panel.getByRole("button", { name: /Skip/ }).click();
await practice.evaluate(() => (window.__rand = null));
await panel.getByLabel("Your answer").fill("24(4x+5)^5");
await panel.getByRole("button", { name: "Check" }).click();
const marked = panel.locator('p[role="status"]').filter({ hasText: "Correct" });
await marked.waitFor({ timeout: 20_000 });
await practice.mouse.move(0, 0);
await practice.waitForTimeout(1500);
const [box, card, said] = [await panel.boundingBox(), await panel.locator('[data-slot="card"]').first().boundingBox(), await marked.boundingBox()];
await practice.screenshot({ path: `${TMP}/marked.png`, clip: { x: box.x, y: card.y - 12, width: box.width, height: said.y + said.height + 12 - (card.y - 12) } });
console.log("captured practice");
}

// ── The layout ────────────────────────────────────────────────────────────────
const img = (name) => `data:image/png;base64,${readFileSync(`${TMP}/${name}.png`).toString("base64")}`;
const icon = `data:image/svg+xml;base64,${readFileSync("public/icon.svg").toString("base64")}`;
const [major, minor, patch] = VERSION.split(".");
// A patch release keeps its last number in the wordmark: "Axiom 0.4.1", not "Axiom 0.4".
const mark = patch && patch !== "0" ? VERSION : `${major}.${minor}`;

const html = `<!doctype html><html><head><style>
  @import url("/node_modules/@fontsource-variable/outfit/index.css");
  * { box-sizing: border-box; margin: 0 }
  html, body { width: 1600px; height: 1000px; background: transparent; overflow: hidden }
  body { font-family: "Outfit Variable", system-ui, sans-serif; color: #f2f2f2; -webkit-font-smoothing: antialiased }
  /* Three columns: 456 · 304 + 304 · 456 wide, 16 apart. */
  .grid { position: absolute; inset: 16px }
  .t { position: absolute; overflow: hidden; border-radius: 30px; background: #18181a; border: 1px solid #ffffff10;
    display: flex; flex-direction: column; align-items: center }
  .cap { font-size: 29px; font-weight: 500; letter-spacing: -0.01em; text-align: center; line-height: 1.15; padding: 0 20px }
  .top .cap { margin-top: 24px } .bottom { justify-content: flex-end } .bottom .cap { margin-bottom: 24px }
  .blue { background: linear-gradient(160deg, #1d4fb8 0%, #2c64c8 45%, #3f8fd6 100%); border-color: #ffffff22 }
  .white { background: #f6f6f4; color: #111; border-color: #ffffff }
  .crop { overflow: hidden; border-radius: 12px; box-shadow: 0 18px 50px #00000080, 0 0 0 1px #ffffff14; background: #fff }
  .white .crop { box-shadow: 0 0 0 1px #00000014, 0 14px 40px #00000026 }
  .crop img { display: block; width: 100% }
</style></head><body><div class="grid">

  <!-- Left: every solution, then a plot's regression results under var. -->
  <div class="t white top" style="left:0; top:0; width:456px; height:348px">
    <div class="cap">Every solution, not just one</div>
    <div class="crop" style="position:absolute; width: 396px; left: 30px; top: 82px; height: 236px"><img src="${img("solve")}"></div>
  </div>
  <div class="t top" style="left:0; top:364px; width:456px; height:604px">
    <div class="cap">Your plot's results, everywhere</div>
    <div class="crop" style="position:absolute; width: 340px; left: 24px; top: 84px"><img src="${img("plot")}"></div>
    <div class="crop" style="position:absolute; width: 340px; left: 92px; top: 318px"><img src="${img("vars")}"></div>
  </div>

  <!-- Centre: families and conics over the wordmark, the version and the backup under it. -->
  <div class="t top" style="left:472px; top:0; width:304px; height:290px">
    <div class="cap">Families of graphs</div>
    <div class="crop" style="position:absolute; width: 264px; left: 20px; top: 82px; height: 184px"><img style="margin-top: -24px" src="${img("family")}"></div>
  </div>
  <div class="t top" style="left:792px; top:0; width:304px; height:290px">
    <div class="cap">Exact conics</div>
    <div class="crop" style="position:absolute; width: 264px; left: 20px; top: 82px; height: 184px"><img style="margin-top: -24px" src="${img("conic")}"></div>
  </div>

  <div class="t" style="left:472px; top:306px; width:624px; height:396px; justify-content:center; background:
      radial-gradient(120% 90% at 85% 10%, #6fb6ef55, transparent 55%),
      linear-gradient(150deg, #0f2f7a 0%, #1f55bd 48%, #2f7fd0 100%); border-color:#ffffff26">
    <svg width="100%" height="100%" viewBox="0 0 744 396" preserveAspectRatio="none" style="position:absolute; inset:0">
      <defs>
        <pattern id="g" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#ffffff" stroke-opacity="0.07"/></pattern>
        <linearGradient id="streak" x1="0" x2="1"><stop offset="0" stop-color="#bfe3ff" stop-opacity="0"/><stop offset="0.5" stop-color="#e6f4ff" stop-opacity="0.9"/><stop offset="1" stop-color="#bfe3ff" stop-opacity="0"/></linearGradient>
        <filter id="glow"><feGaussianBlur stdDeviation="7"/></filter>
      </defs>
      <rect width="744" height="396" fill="url(#g)"/>
      <path d="M-20 366 C 180 366, 260 46, 420 126 S 640 -14, 780 26" fill="none" stroke="url(#streak)" stroke-width="22" filter="url(#glow)" opacity="0.55"/>
      <path d="M-20 366 C 180 366, 260 46, 420 126 S 640 -14, 780 26" fill="none" stroke="url(#streak)" stroke-width="2.5"/>
    </svg>
    <div style="position:relative; white-space: nowrap; font-size: ${mark.length > 3 ? 104 : 124}px; font-weight: 700; letter-spacing: -0.045em; line-height: 1;
      background: linear-gradient(180deg, #f4fbff 0%, #b9defc 100%); -webkit-background-clip: text; color: transparent;
      filter: drop-shadow(0 6px 24px #0a2a6a88)">Axiom ${mark}</div>
    <div style="position:relative; margin-top: 18px; font-size: 28px; font-weight: 500; color: #d9ecff; letter-spacing: -0.01em">Answers you can count on</div>
  </div>

  <div class="t" style="left:472px; top:718px; width:304px; height:250px; justify-content:center; gap: 14px">
    <img src="${icon}" style="width: 76px; height: 76px; border-radius: 18px; box-shadow: 0 12px 30px #00000080">
    <div style="text-align:center">
      <div style="font-size: 34px; font-weight: 600; color: #5aaee6; letter-spacing: -0.02em">Axiom ${VERSION}</div>
      <div style="font-size: 22px; color: #a3a3a3; margin-top: 2px">${MONTH}</div>
    </div>
  </div>
  <div class="t top" style="left:792px; top:718px; width:304px; height:250px; background: #111">
    <div class="cap">Backs itself up</div>
    <!-- Zoomed to the folder and its buttons, so they read at the tile's size. -->
    <div style="position:absolute; width: 272px; left: 20px; top: 96px; height: 84px; overflow: hidden"><img style="display:block; width: 142%; max-width: none" src="${img("backup")}"></div>
  </div>

  <!-- Right: Practice. Its caption sits at the foot: What's new puts its close button over this tile's top corner. -->
  <div class="t blue bottom" style="left:1112px; top:0; width:456px; height:968px">
    <div class="crop" style="position:absolute; width: 392px; left: 32px; top: 32px; height: 540px; border-radius: 22px; background: #111"><img src="${img("practice")}"></div>
    <div class="crop" style="position:absolute; width: 392px; left: 32px; top: 590px; height: 264px; border-radius: 22px; background: #111"><img src="${img("marked")}"></div>
    <div class="cap" style="position:relative">Practice, now ten topics</div>
  </div>
</div></body></html>`;

const out = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1.5 });
await out.goto(`${URL}/privacy`, { waitUntil: "domcontentloaded" });
await out.setContent(html, { waitUntil: "load" });
await out.evaluate(() => document.fonts.ready);
await out.waitForTimeout(500);
await out.screenshot({ path: OUT, omitBackground: true });
console.log(`wrote ${OUT}`);
await browser.close();
