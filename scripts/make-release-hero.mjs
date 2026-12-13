// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A release's hero for What's new: a grid of tiles round a big wordmark, each tile one
 * thing the release brings, drawn from real pieces of the app. Writes
 * assets/changelog/v<version>/hero.png (2400 × 1500), in the folder that holds the release's
 * other pictures; the release's first line in CHANGELOG.md names it. Each release rewrites the captures and the layout below for its own features
 * (0.4.0's and 0.4.1's are in git history).
 *
 * 0.5.0 is the calculator closer to the handheld: units, Math Actions, 3D Graphing, Notes'
 * maths in 2D, Graphs and Geometry pages saved to .tns, and the phone's compact keypad.
 * Run `npm run dev`, then `node scripts/make-release-hero.mjs 0.5.0 "December 2026"`. The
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

// Geometry, the kind of page that now saves to .tns: a triangle, its circumcircle and live measurements.
await tool("new_document", { first_page: "geometry", name: "Release" });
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
await shot(screen(), "geometry");

// Graphs, the other page that now saves to .tns, with Graph Trace stopped at a maximum.
await tool("add_page", { app: "graphs" });
await tool("plot_function", { expression: "x^3/4-x^2-x/2+3" });
await tool("set_window", { xmin: -3.5, xmax: 5.5, ymin: -4, ymax: 5 });
await tool("run_menu", { menu: "page", path: ["Trace", "Graph Trace"] });
for (let i = 0; i < 40 && !(await screen().innerText()).includes("maximum"); i++) {
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(120);
}
await shot(screen(), "graphs");
await page.keyboard.press("Escape");

// Units of measure, converted with ▶.
await tool("add_page", { app: "calculator" });
await tool("calculate", { entries: ["60_mph▶_kph", "100_°C▶_°F", "70_kg*9.8_m/_s^2", "1_m▶_ft", "4_ft*3_ft"] });
await shot(screen(), "units");

// Math Actions, from the entry line's ctrl menu.
await tool("add_page", { app: "calculator" });
await tool("type_keys", { keys: "x^2-6x+5" });
await tool("type_keys", { keys: "{ctxmenu}" });
await page.keyboard.press("Enter");
await shot(screen(), "actions");
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

// Notes, its maths boxes in 2D.
await tool("add_page", { app: "notes" });
await tool("write_notes", {
  paragraphs: ["Area under y = x² from 0 to 3:", "[[∫(x^2,x,0,3)]]", "Where the gradient is ½:", "[[solve(d(x^3/6,x)=1/2,x)]]"],
});
await shot(screen(), "notes");

// 3D Graphing: a saddle.
await tool("add_page", { app: "graphs" });
await tool("run_menu", { menu: "page", path: ["View", "3D Graphing"] });
await tool("type_keys", { keys: "{enter}" });
await tool("type_keys", { keys: "(x^2-y^2)/4{enter}" });
await shot(screen(), "3d");

// A phone: the compact keypad under the screen, with QWERTY letters.
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", colorScheme: "dark" });
const mobile = await phone.newPage();
await mobile.goto(URL, { waitUntil: "domcontentloaded" });
await mobile.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("axiom.setup", JSON.stringify({ keypad: "QWERTY", keypadStyle: "Compact" }));
});
await mobile.reload({ waitUntil: "domcontentloaded" });
await mobile.waitForFunction(() => !document.getElementById("boot"), null, { timeout: 60_000 });
await mobile.getByText("Engine ready").first().waitFor({ timeout: 60_000 }).catch(() => undefined);
await mobile.waitForTimeout(1500);
await mobile.screenshot({ path: `${TMP}/phone.png` });
console.log("captured phone");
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

  <!-- Left: units, then Graphs and Geometry to .tns. -->
  <div class="t white top" style="left:0; top:0; width:456px; height:404px">
    <div class="cap">Units, as on the handheld</div>
    <div class="crop" style="position:absolute; width: 396px; left: 30px; top: 82px"><img src="${img("units")}"></div>
  </div>
  <div class="t top" style="left:0; top:420px; width:456px; height:548px">
    <div class="cap">Graphs and Geometry to .tns</div>
    <div class="crop" style="position:absolute; width: 330px; left: 28px; top: 84px"><img src="${img("graphs")}"></div>
    <div class="crop" style="position:absolute; width: 330px; left: 98px; top: 264px"><img src="${img("geometry")}"></div>
  </div>

  <!-- Centre: Math Actions and 3D over the wordmark, the version and Notes under it. -->
  <div class="t top" style="left:472px; top:0; width:304px; height:290px">
    <div class="cap">Math Actions</div>
    <!-- Zoomed to the menu, so its items read at the tile's size. -->
    <div class="crop" style="position:absolute; width: 264px; left: 20px; top: 82px; height: 180px"><img style="width: 118%; max-width: none" src="${img("actions")}"></div>
  </div>
  <div class="t top" style="left:792px; top:0; width:304px; height:290px">
    <div class="cap">3D Graphing</div>
    <div class="crop" style="position:absolute; width: 264px; left: 20px; top: 82px; height: 186px"><img style="width: 120%; max-width: none; margin: -30px 0 0 -12%" src="${img("3d")}"></div>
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
    <div style="position:relative; margin-top: 18px; font-size: 28px; font-weight: 500; color: #d9ecff; letter-spacing: -0.01em">Closer to the handheld</div>
  </div>

  <div class="t" style="left:472px; top:718px; width:304px; height:250px; justify-content:center; gap: 14px">
    <img src="${icon}" style="width: 76px; height: 76px; border-radius: 18px; box-shadow: 0 12px 30px #00000080">
    <div style="text-align:center">
      <div style="font-size: 34px; font-weight: 600; color: #5aaee6; letter-spacing: -0.02em">Axiom ${VERSION}</div>
      <div style="font-size: 22px; color: #a3a3a3; margin-top: 2px">${MONTH}</div>
    </div>
  </div>
  <div class="t top" style="left:792px; top:718px; width:304px; height:250px">
    <div class="cap">Notes maths in 2D</div>
    <!-- The page's body only, zoomed to its text: its tab bar is the other tiles' too. -->
    <div class="crop" style="position:absolute; width: 264px; left: 20px; top: 82px; height: 146px"><img style="width: 160%; max-width: none; margin: -36px 0 0 -4px" src="${img("notes")}"></div>
  </div>

  <!-- Right: the phone. Its caption sits at the foot: What's new puts its close button over this tile's top corner. -->
  <div class="t blue bottom" style="left:1112px; top:0; width:456px; height:968px">
    <div class="crop" style="position:absolute; width: 380px; left: 38px; top: 34px; border-radius: 34px; background: #111"><img src="${img("phone")}"></div>
    <div class="cap" style="position:relative">Made for your phone</div>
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
