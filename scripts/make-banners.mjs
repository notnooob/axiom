// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The add-on store's banners, drawn as HTML and photographed: writes
 * features/cas/addons/<id>/banner.png (1800 × 540) for each add-on below.
 * Run it again after changing one: `node scripts/make-banners.mjs [id …]`, or
 * `--sheet` to also write every banner stacked into /tmp/axiom-banners.png
 * for checking them as a set. The PNGs are committed, so builds don't need a
 * browser.
 *
 * The art direction is "the add-on's own key on graph paper":
 * - The background is the add-on's hue (marks.ts), deepened to the same
 *   lightness for every add-on (`ground`), so the row reads as one family,
 *   with the Graphs page's grid over it: minor lines every 18 px, major every
 *   90 px, and one brighter pair of axes placed to suit the picture.
 * - The left third holds the add-on's icon (markSvg), large, resting on the
 *   paper like a physical key, with a long soft shadow.
 * - The right two thirds hold one scene of what the add-on does, built from
 *   the calculator's real world: its white screen, menus in the handheld's
 *   blue, keycaps, paper. Flat and crisp; at most one element tilts a little.
 *   Maths is set in STIX Two Text (italic variables), the rest in Outfit, and
 *   every answer shown is right. Each scene is composed differently, so the
 *   row doesn't look stamped out.
 *
 * There's no headline: the store prints the name, tagline and button in a
 * strip under the banner, and the add-on's page shows the banner whole at
 * 10:3. Keep everything that matters 40 CSS px inside every edge (the safe
 * margin), and check the art still reads at 600 px wide.
 *
 * Uses Playwright (a dev dependency) with its own Chromium
 * (`npx playwright install chromium`). Each PNG is recompressed with sharp
 * (in node_modules through Cloudflare's Vite plugin) to stay under 250 KB,
 * since every one is in git for good; without sharp they stay as Chromium
 * writes them.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { markSvg, hueOf } from "../features/cas/addons/marks.ts";

const W = 900, H = 270; // CSS pixels, photographed at 2x: 1800 × 540
const BUDGET = 250_000;
const font = (pkg, file) => `data:font/woff2;base64,${readFileSync(new URL(`../node_modules/@fontsource-variable/${pkg}/files/${file}`, import.meta.url)).toString("base64")}`;

// ---------------------------------------------------------------------------
// The ground: each hue mixed towards near-black until its OKLab lightness is
// the same as every other's, so a bright orange and a slate grey sit at one
// depth. (A fixed 42% mix leaves orange glaring and slate nearly black.)

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function oklab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const INK = oklab("#0c0d10");
const DEPTH = 0.315; // the ground's lightness, the same for every add-on
// Darkening takes colour out with it, and neighbouring hues (the two oranges,
// the two greens) would collapse into one brown or one green: give some back.
const CHROMA = 1.3;
function ground(hue) {
  const h = oklab(hue);
  const p = Math.min(0.9, Math.max(0.25, (DEPTH - INK[0]) / (h[0] - INK[0])));
  const [L, a, b] = h.map((v, i) => v * p + INK[i] * (1 - p));
  return `oklab(${L.toFixed(4)} ${(a * CHROMA).toFixed(4)} ${(b * CHROMA).toFixed(4)})`;
}

// ---------------------------------------------------------------------------

const CSS = `
@font-face { font-family: Stix; src: url(${font("stix-two-text", "stix-two-text-latin-wght-normal.woff2")}); font-weight: 400 700; }
@font-face { font-family: Stix; font-style: italic; src: url(${font("stix-two-text", "stix-two-text-latin-wght-italic.woff2")}); font-weight: 400 700; }
@font-face { font-family: Stix; src: url(${font("stix-two-text", "stix-two-text-latin-ext-wght-normal.woff2")}); font-weight: 400 700; unicode-range: U+0100-02AF, U+1E00-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; }
@font-face { font-family: Stix; src: url(${font("stix-two-text", "stix-two-text-greek-wght-normal.woff2")}); font-weight: 400 700; unicode-range: U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF; }
@font-face { font-family: Stix; font-style: italic; src: url(${font("stix-two-text", "stix-two-text-greek-wght-italic.woff2")}); font-weight: 400 700; unicode-range: U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF; }
@font-face { font-family: Outfit; src: url(${font("outfit", "outfit-latin-wght-normal.woff2")}); font-weight: 100 900; }
* { box-sizing: border-box; margin: 0; }
body { width: ${W}px; height: ${H}px; overflow: hidden; font-family: Outfit; color: #f7f8f8; position: relative; background: var(--ground);
  -webkit-font-smoothing: antialiased; font-variant-numeric: tabular-nums; }
.abs { position: absolute; }

/* Graph paper: the Graphs page's grid, in white over the ground. */
.grid { position: absolute; inset: 0; background-position: var(--ox) var(--oy);
  background-image:
    linear-gradient(90deg, rgb(255 255 255 / .09) 1px, transparent 1px),
    linear-gradient(0deg, rgb(255 255 255 / .09) 1px, transparent 1px),
    linear-gradient(90deg, rgb(255 255 255 / .05) 1px, transparent 1px),
    linear-gradient(0deg, rgb(255 255 255 / .05) 1px, transparent 1px);
  background-size: 90px 90px, 90px 90px, 18px 18px, 18px 18px; }
.axis { position: absolute; background: rgb(255 255 255 / .2); }
.light { position: absolute; inset: 0; background: radial-gradient(ellipse 34% 62% at var(--lx) var(--ly), rgb(255 255 255 / .075), transparent 100%); }

/* The add-on's key, resting on the paper. */
.key-icon { position: absolute; left: 86px; top: ${(H - 136) / 2 - 4}px; width: 136px; height: 136px; border-radius: 36px;
  box-shadow:
    0 3px 0 color-mix(in oklab, var(--hue) 55%, #000),
    0 5px 6px rgb(0 0 0 / .26),
    10px 14px 10px -4px rgb(0 0 0 / .3),
    24px 34px 22px -10px rgb(0 0 0 / .3),
    42px 60px 36px -18px rgb(0 0 0 / .26),
    64px 92px 52px -28px rgb(0 0 0 / .2); }
.key-icon svg { display: block; }

.m { font-family: Stix; color: #0a0a0a; white-space: nowrap; }
.m i, i.m { font-style: italic; }
.frac { display: inline-flex; flex-direction: column; align-items: center; vertical-align: middle; font-size: .88em; line-height: 1.04; margin: 0 2px; }
.frac > :first-child { border-bottom: 1px solid currentColor; padding: 0 2px 1px; }
.frac > :last-child { padding: 1px 2px 0; }
.rt { border-top: 1px solid currentColor; padding: 1px 1px 0; margin-left: -1px; }
sup { font-size: .66em; line-height: 0; }
sub { font-size: .62em; line-height: 0; }

/* Things on the paper: a soft, short shadow, like a sheet lying flat. */
.lift { box-shadow: 0 1px 0 rgb(0 0 0 / .12), 0 10px 26px -8px rgb(0 0 0 / .5), 0 2px 6px rgb(0 0 0 / .18); }

/* The handheld's screen: tab bar, history rows, entry line. */
.screen { background: #fff; border-radius: 6px; overflow: hidden; color: #0a0a0a; }
.bar { height: 20px; background: #3d3d3d; display: flex; align-items: end; gap: 3px; padding: 0 8px; }
.tab { background: #c4c4c4; color: #0a0a0a; font-size: 10.5px; line-height: 15px; padding: 0 8px; border-radius: 3px 3px 0 0; }
.tab.on { background: #f4f4f4; }
.row { display: flex; justify-content: space-between; align-items: center; gap: 20px; padding: 0 12px; height: 38px; font-size: 17px; }
.row:nth-child(odd) { background: #f2f2f2; }
.entry { border-top: 1px solid #cfcfcf; padding: 0 12px; height: 36px; display: flex; align-items: center; font-size: 17px; }
.caret { display: inline-block; width: 1.5px; height: 18px; background: #2c64c8; vertical-align: middle; margin-left: 1px; }

/* A menu on the handheld: numbered rows, the picked one in its blue. */
.menu { background: #fff; border-radius: 5px; overflow: hidden; font-size: 13.5px; color: #0a0a0a; padding: 3px 0; }
.menu div { display: flex; gap: 10px; align-items: center; height: 25px; padding: 0 12px; }
.menu .n { width: 10px; }
.menu .t { flex: 1; }
.menu .sel { background: #2c64c8; color: #fff; }
.menu .par { background: #9dbfea; }

/* A keycap. */
.cap { display: inline-grid; place-items: center; min-width: 46px; height: 36px; padding: 0 12px; border-radius: 9px; font-size: 15px; font-weight: 500; color: #f4f4f4;
  background: linear-gradient(#3c3f45, #2a2c31); box-shadow: inset 0 1px 0 rgb(255 255 255 / .14), 0 3px 0 #15161a, 0 8px 16px -6px rgb(0 0 0 / .6); }
.cap.lit { background: #fff; color: #0a0a0a; box-shadow: inset 0 -2px 0 #d4d4d4, 0 3px 0 #9a9a9a, 0 8px 16px -6px rgb(0 0 0 / .6); }

.paper { background: #fbfaf7; border-radius: 3px; color: #1c1c1c; }
.rule { height: 1px; background: #d6d3cc; }
.panel { background: #17181b; border-radius: 12px; box-shadow: 0 0 0 1px rgb(255 255 255 / .09), 0 16px 40px -10px rgb(0 0 0 / .55); }
.muted { color: #9297a1; }
`;

// ---------------------------------------------------------------------------
// Pieces

const frac = (a, b) => `<span class="frac"><span>${a}</span><span>${b}</span></span>`;
/** A definite integral's sign with its limits beside it, as the template draws it. */
const integral = (lo, hi) => `<span style="font-size:1.6em; line-height:1; transform:translateY(-.04em)">∫</span><span style="display:inline-flex; flex-direction:column; justify-content:space-between; height:2.3em; font-size:.6em; line-height:1; margin:0 .35em 0 .05em"><span style="margin-left:.25em">${hi}</span><span style="margin-left:-.25em">${lo}</span></span>`;
const root = (x) => `√<span class="rt">${x}</span>`;
const x = "<i>x</i>";
const tick = (color, size = 20, w = 3) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5 9.5 18 20 6"/></svg>`;
const cross = (color, size = 20, w = 3) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>`;
const icon = (path, size = 16, color = "currentColor", fill = "none") => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;

/** The handheld's screen: rows of [entry, answer], then the entry line. */
const screen = (rows, { tabs = ["1.1"], entry = "", caret = true } = {}) => `
  <div class="bar">${tabs.map((t, i) => `<span class="tab${i === tabs.length - 1 ? " on" : ""}">${t}</span>`).join("")}</div>
  ${rows.map(([q, a]) => `<div class="row"><span class="m">${q}</span><span class="m">${a}</span></div>`).join("")}
  ${entry !== null ? `<div class="entry"><span class="m">${entry}</span>${caret ? `<span class="caret"></span>` : ""}</div>` : ""}`;

const menu = (items, sel, par = -1) =>
  items.map((t, i) => `<div class="${i === sel ? "sel" : i === par ? "par" : ""}"><span class="n">${i + 1}</span><span class="t">${t}</span></div>`).join("");

// ---------------------------------------------------------------------------
// The banners. `axes` is where the x- and y-axis cross (the grid is laid from
// there), `light` the centre of the soft light behind the scene.

const RED = "#c8263a"; // a teacher's pen
const GREEN = "#13804f";

const BANNERS = {
  // The assistant beside the screen: the student asks, the reply explains and
  // cites the entry it came from, ringed on the screen.
  ai: {
    axes: [288, 216], light: ["64%", "50%"],
    scene: `
      <div class="abs screen lift" style="left:322px; top:54px; width:280px">
        ${screen([
          [`solve(${x}<sup>2</sup>−5${x}+6=0,${x})`, `${x}=2 or ${x}=3`],
          [`factor(${x}<sup>2</sup>−5${x}+6)`, `(${x}−3)·(${x}−2)`],
        ], { entry: "" }).replaceAll('class="row"', 'class="row" style="font-size:16px; gap:12px; padding:0 10px"')}
      </div>
      <div class="abs" style="left:318px; top:72px; width:288px; height:42px; border:2.5px solid #9a5b00; border-radius:7px"></div>
      <div class="abs" style="left:308px; top:62px; width:20px; height:20px; border-radius:50%; background:#9a5b00; color:#fff; font-size:12px; font-weight:600; display:grid; place-items:center">1</div>
      <div class="abs panel" style="left:622px; top:40px; width:238px; height:190px; padding:14px; display:flex; flex-direction:column; gap:10px; font-size:13px; line-height:1.45">
        <div style="align-self:flex-end; max-width:180px; padding:7px 11px; border-radius:12px 12px 4px 12px; background:color-mix(in oklab, var(--hue) 70%, #000); color:#fff">Why does it give two answers?</div>
        <div style="color:#d9dbe0">It factors to (<span style="font-family:Stix; font-style:italic">x</span>−3)(<span style="font-family:Stix; font-style:italic">x</span>−2), and either bracket can be zero, so there are two roots.
          <span style="display:inline-grid; place-items:center; width:16px; height:16px; border-radius:50%; background:#9a5b00; color:#fff; font-size:10px; font-weight:600; vertical-align:1px">1</span></div>
        <div style="margin-top:auto; display:flex; align-items:center; gap:8px; height:32px; padding:0 6px 0 12px; border-radius:8px; background:#1f2125; box-shadow:0 0 0 1px rgb(255 255 255 / .08)">
          <span class="muted" style="flex:1">Ask about your maths</span>
          <span style="display:grid; place-items:center; width:22px; height:22px; border-radius:6px; background:#f7f8f8; color:#17181b">${icon(`<path d="M12 19V5M5 12l7-7 7 7"/>`, 14)}</span>
        </div>
      </div>`,
  },

  // One question card, marked: an answer in another form still counts. The
  // streak sits beside it.
  practice: {
    axes: [306, 198], light: ["60%", "50%"],
    scene: `
      <div class="abs paper lift" style="left:330px; top:44px; width:340px; height:182px; border-radius:10px; padding:16px 20px">
        <div style="display:flex; justify-content:space-between; font-size:12px; color:#6b6b6b"><span>Derivatives</span><span>Question 13</span></div>
        <div style="display:flex; align-items:center; gap:12px; margin-top:12px; font-size:14px; color:#3a3a3a">Differentiate
          <span class="m" style="font-size:25px">${frac("d", `d${x}`)}(${x}<sup>2</sup>+2${x})</span></div>
        <div style="display:flex; align-items:center; gap:10px; margin-top:14px; height:40px; padding:0 8px 0 12px; border:1.5px solid ${GREEN}; border-radius:8px; background:#edf8f2">
          <span class="m" style="flex:1; font-size:20px">2(${x}+1)</span>
          <span style="display:grid; place-items:center; width:26px; height:26px; border-radius:50%; background:${GREEN}">${tick("#fff", 16, 3.2)}</span>
        </div>
        <div style="margin-top:9px; font-size:12.5px; color:${GREEN}">Right: the same as <span class="m" style="color:inherit; font-size:14px">2${x}+2</span></div>
      </div>
      <div class="abs" style="left:704px; top:56px; width:150px">
        <div style="font-size:13px; color:rgb(255 255 255 / .72)">Streak</div>
        <div style="font-size:60px; font-weight:600; line-height:1; letter-spacing:-.03em; margin-top:2px">12</div>
        <div style="display:grid; grid-template-columns:repeat(6, 18px); gap:5px; margin-top:16px">
          ${Array.from({ length: 12 }, (_, i) => `<span style="height:18px; border-radius:5px; background:${i === 11 ? "#fff" : "rgb(255 255 255 / .3)"}"></span>`).join("")}
        </div>
      </div>`,
  },

  // A formula card above the entry line: the picked formula, inserted, waits
  // for its numbers.
  formulas: {
    axes: [306, 144], light: ["62%", "50%"],
    scene: `
      <div class="abs paper lift" style="left:336px; top:40px; width:300px; border-radius:10px; padding:0 0 8px; transform:rotate(-1.5deg)">
        <div style="display:flex; gap:16px; padding:10px 16px 0; font-size:12.5px; color:#6b6b6b; border-bottom:1px solid #e4e1da">
          <span style="color:#1c1c1c; font-weight:500; padding-bottom:7px; box-shadow:inset 0 -2px 0 var(--hue)">Algebra</span><span>Trigonometry</span><span>Calculus</span>
        </div>
        <div style="padding:10px 16px 2px; font-size:11.5px; color:#6b6b6b">Quadratic formula</div>
        <div style="display:flex; align-items:center; margin:0 8px; padding:4px 8px; border-radius:7px; background:color-mix(in oklab, var(--hue) 12%, #fff)">
          <span class="m" style="flex:1; font-size:20px">${x}=${frac(`−<i>b</i>±${root(`<i>b</i><sup>2</sup>−4<i>ac</i>`)}`, "2<i>a</i>")}</span>
          <span style="font-size:12px; font-weight:500; color:#fff; background:var(--hue); padding:4px 10px; border-radius:6px">Insert</span>
        </div>
        <div style="padding:10px 16px 2px; font-size:11.5px; color:#6b6b6b">Difference of squares</div>
        <div class="m" style="padding:0 16px; font-size:18px"><i>a</i><sup>2</sup>−<i>b</i><sup>2</sup>=(<i>a</i>+<i>b</i>)(<i>a</i>−<i>b</i>)</div>
      </div>
      <div class="abs screen lift" style="left:560px; top:150px; width:300px">
        ${screen([], { tabs: ["1.1"], entry: `${x}=${frac(`−<i>b</i>+${root(`<i>b</i><sup>2</sup>−4·<i>a</i>·<i>c</i>`)}`, "2·<i>a</i>")}` }).replace('class="entry"', 'class="entry" style="height:58px; border-top:0"')}
      </div>`,
  },

  // The Calculator menu, walked by keys: menu, 3 (Algebra), 1 (Solve).
  keycoach: {
    axes: [306, 234], light: ["62%", "46%"],
    scene: `
      <div class="abs menu lift" style="left:330px; top:40px; width:190px">
        ${menu(["Actions", "Number", "Algebra", "Calculus", "Probability", "Statistics", "Matrix &amp; Vector"], -1, 2)}
      </div>
      <div class="abs menu lift" style="left:500px; top:98px; width:200px">
        ${menu(["Solve", "Factor", "Expand", "Zeros", "Complete the Square"], 0)}
      </div>
      <div class="abs" style="left:730px; top:44px; display:flex; flex-direction:column; align-items:center; gap:10px">
        <span class="cap">menu</span>
        ${icon(`<path d="M6 9l6 6 6-6"/>`, 14, "rgb(255 255 255 / .55)")}
        <span class="cap">3</span>
        ${icon(`<path d="M6 9l6 6 6-6"/>`, 14, "rgb(255 255 255 / .55)")}
        <span class="cap lit">1</span>
      </div>`,
  },

  // The document becomes a handout: the screen's entries, numbered, with the
  // answers left off and lines to write them on.
  worksheet: {
    axes: [306, 216], light: ["64%", "50%"],
    scene: `
      <div class="abs screen lift" style="left:318px; top:64px; width:262px">
        ${screen([
          [`solve(${x}<sup>2</sup>−5${x}+6=0,${x})`, `${x}=2 or ${x}=3`],
          [`factor(2${x}<sup>2</sup>+7${x}+3)`, `(${x}+3)·(2·${x}+1)`],
          [`expand((${x}+4)<sup>2</sup>)`, `${x}<sup>2</sup>+8·${x}+16`],
        ], { entry: null }).replaceAll('class="row"', 'class="row" style="height:34px; font-size:13.5px; gap:10px; padding:0 9px"')}
      </div>
      <div class="abs" style="left:588px; top:122px">${icon(`<path d="M5 12h14M13 6l6 6-6 6"/>`, 22, "rgb(255 255 255 / .7)")}</div>
      <div class="abs paper lift" style="left:626px; top:38px; width:230px; height:194px; padding:16px 18px; transform:rotate(1.5deg)">
        <div style="display:flex; align-items:baseline; justify-content:space-between">
          <span style="font-size:15px; font-weight:600">Quadratics</span>
          <span style="display:flex; gap:6px; align-items:baseline; font-size:10.5px; color:#7a7a7a">Name <span class="rule" style="width:62px"></span></span>
        </div>
        ${[`Solve ${x}<sup>2</sup>−5${x}+6=0`, `Factor 2${x}<sup>2</sup>+7${x}+3`, `Expand (${x}+4)<sup>2</sup>`].map((q, i) => `
          <div style="display:flex; gap:8px; align-items:baseline; margin-top:${i ? 11 : 14}px"><span style="font-size:12px; color:#6b6b6b">${i + 1}.</span><span class="m" style="font-size:15px; color:#1c1c1c">${q}</span></div>
          <div class="rule" style="margin:19px 0 0 18px"></div>`).join("")}
      </div>`,
  },

  // A marked quiz in red pen: two right, one put right, and the score
  // circled at the top.
  teacher: {
    axes: [306, 162], light: ["62%", "50%"],
    scene: `
      <div class="abs paper" style="left:368px; top:50px; width:436px; height:180px; background:#e6e2da; box-shadow:0 8px 20px -8px rgb(0 0 0 / .45)"></div>
      <div class="abs paper lift" style="left:352px; top:40px; width:440px; height:184px; padding:16px 24px; transform:rotate(-1.2deg)">
        <div style="display:flex; justify-content:space-between; align-items:flex-start">
          <div><div style="font-size:15px; font-weight:600">Quiz 4: Quadratics</div><div style="font-size:11.5px; color:#7a7a7a; margin-top:2px">Answers from the calculator</div></div>
          <div style="position:relative; margin:-4px 2px 0 0; font-family:Stix; font-style:italic; font-size:30px; line-height:1; color:${RED}; padding:6px 10px; transform:rotate(-6deg)">2/3
            <svg class="abs" style="left:-6px; top:-6px" width="76" height="52" viewBox="0 0 76 52" fill="none" stroke="${RED}" stroke-width="2.2" stroke-linecap="round"><path d="M40 4C18 3 4 12 5 27c1 14 18 21 37 20 19-1 31-9 30-22C71 12 56 4 34 6"/></svg>
          </div>
        </div>
        ${[
          [`Solve ${x}<sup>2</sup>−5${x}+6=0`, `${x}=2 or ${x}=3`, true],
          [`Factor 2${x}<sup>2</sup>+7${x}+3`, `(2${x}+1)(${x}+3)`, true],
          [`Expand (${x}+4)<sup>2</sup>`, `${x}<sup>2</sup>+8${x}+<span style="text-decoration:line-through; text-decoration-color:${RED}; text-decoration-thickness:2px">8</span>`, false],
        ].map(([q, a, ok], i) => `
          <div style="display:flex; align-items:center; gap:12px; height:36px; margin-top:${i ? 0 : 6}px; border-bottom:1px solid #e4e1da">
            <span style="font-size:12px; color:#7a7a7a; width:12px">${i + 1}.</span>
            <span class="m" style="width:156px; font-size:14.5px; color:#4a4a4a">${q}</span>
            <span class="m" style="flex:1; font-size:17px">${a}${ok ? "" : `<span style="font-style:italic; color:${RED}; font-size:21px; margin-left:8px">16</span>`}</span>
            ${ok ? tick(RED, 24, 2.6) : cross(RED, 18, 2.6)}
          </div>`).join("")}
      </div>`,
  },

  // The calculator on the classroom wall: big, with the keys just pressed
  // along the bottom and the laser pointer on the answer.
  presenter: {
    axes: [306, 234], light: ["64%", "46%"],
    scene: `
      <div class="abs" style="left:316px; top:36px; width:544px; height:10px; border-radius:5px; background:#202226; box-shadow:0 4px 10px -2px rgb(0 0 0 / .5)"></div>
      <div class="abs lift" style="left:328px; top:44px; width:520px; height:170px; background:#fff; border-radius:0 0 4px 4px; overflow:hidden">
        <div class="screen" style="border-radius:0">
          <div class="bar" style="height:24px"><span class="tab" style="font-size:12px; line-height:18px">1.1</span><span class="tab on" style="font-size:12px; line-height:18px">1.2</span></div>
          <div class="row" style="height:64px; font-size:28px; padding:0 22px; background:#f2f2f2">
            <span class="m">${frac(`d`, `d${x}`)}(${x}<sup>2</sup>·sin(${x}))</span>
            <span class="m">${x}<sup>2</sup>·cos(${x})+2·${x}·sin(${x})</span>
          </div>
          <div class="row" style="height:64px; font-size:28px; padding:0 22px; background:#fff">
            <span class="m" style="display:inline-flex; align-items:center">${integral(0, 1)}<span>${x}<sup>2</sup>&thinsp;d${x}</span></span>
            <span class="m" style="position:relative">${frac(1, 3)}
              <span class="abs" style="left:-34px; top:2px; width:12px; height:12px; border-radius:50%; background:#ff2d2d; box-shadow:0 0 0 4px rgb(255 45 45 / .25)"></span></span>
          </div>
        </div>
      </div>
      <div class="abs" style="left:452px; top:190px; display:flex; gap:10px; align-items:center">
        <span class="cap">tab</span><span class="cap"><span class="m" style="color:inherit; font-size:17px">${x}<sup>2</sup></span></span><span class="cap">tab</span><span class="cap"><i class="m" style="color:inherit; font-size:18px">x</i></span><span class="cap lit">enter</span>
      </div>`,
  },

  // A lesson playing: the keys it's pressing, the calculator taking them, and
  // the player bar saying which step this is.
  lessons: {
    axes: [306, 108], light: ["62%", "50%"],
    scene: `
      <div class="abs" style="left:330px; top:52px; display:flex; flex-direction:column; gap:10px; align-items:flex-end">
        <span class="cap"><i class="m" style="color:inherit; font-size:18px">f</i></span><span class="cap">(</span><span class="cap lit">4</span>
      </div>
      <div class="abs screen lift" style="left:404px; top:40px; width:456px">
        ${screen([
          [`<i>f</i>(${x}):=${x}<sup>2</sup>−5${x}+6`, "Done"],
          [`zeros(<i>f</i>(${x}),${x})`, "{2,3}"],
        ], { entry: `<i>f</i>(4` })}
      </div>
      <div class="abs" style="left:404px; top:180px; width:456px; height:50px; border-radius:14px; background:#17181b; box-shadow:0 0 0 1px rgb(255 255 255 / .1), 0 14px 32px -10px rgb(0 0 0 / .65); display:flex; align-items:center; gap:4px; padding:0 16px 0 8px">
        <span style="display:grid; place-items:center; width:30px; height:30px; color:#d9dbe0">${icon(`<path d="M19 20 9 12l10-8v16z"/><path d="M5 19V5"/>`, 16)}</span>
        <span style="display:grid; place-items:center; width:34px; height:34px; border-radius:50%; background:var(--hue)">${icon(`<path d="M8 5v14M16 5v14"/>`, 15, "#fff")}</span>
        <span style="display:grid; place-items:center; width:30px; height:30px; color:#d9dbe0">${icon(`<path d="m5 4 10 8-10 8V4z"/><path d="M19 5v14"/>`, 16)}</span>
        <div style="flex:1; margin-left:10px">
          <div style="display:flex; justify-content:space-between; font-size:13px; color:#f7f8f8"><span>Check a value of <span style="font-family:Stix; font-style:italic">f</span></span><span style="color:#9297a1">Step 4 of 6</span></div>
          <div style="display:flex; gap:4px; margin-top:6px">${[1, 1, 1, 0.5, 0, 0].map((f) => `<span style="flex:1; height:4px; border-radius:2px; background:${f === 1 ? "#fff" : f ? "linear-gradient(90deg, #fff 50%, rgb(255 255 255 / .22) 50%)" : "rgb(255 255 255 / .22)"}"></span>`).join("")}</div>
        </div>
      </div>`,
  },

  // The screen laid on a padded card inside the camera's crop marks, and the
  // three looks to choose from beside it.
  snapshot: {
    axes: [306, 54], light: ["56%", "52%"],
    scene: `
      <div class="abs lift" style="left:356px; top:64px; width:296px; height:142px; padding:14px 14px 0; border-radius:12px; background:#f6f1e6">
        <div class="screen" style="box-shadow:0 0 0 1px rgb(0 0 0 / .1), 0 6px 14px -6px rgb(0 0 0 / .25)">
          ${screen([
            [`<i>f</i>(${x}):=${x}<sup>3</sup>−3${x}`, "Done"],
            [`zeros(<i>f</i>(${x}),${x})`, `{−${root(3)},0,${root(3)}}`],
          ], { entry: null })}
        </div>
        <div style="display:flex; justify-content:space-between; margin-top:11px; font-size:12.5px; color:#6e6658"><span>Cubics</span><span>1.1</span></div>
      </div>
      ${(() => {
        const [l, t, r, b, a] = [342, 50, 666, 220, 24];
        const mark = (left, top, bw, br) => `<div class="abs" style="left:${left}px; top:${top}px; width:${a}px; height:${a}px; border:0 solid #fff; border-width:${bw}; border-radius:${br}"></div>`;
        return mark(l, t, "3px 0 0 3px", "8px 0 0 0") + mark(r - a, t, "3px 3px 0 0", "0 8px 0 0") + mark(l, b - a, "0 0 3px 3px", "0 0 0 8px") + mark(r - a, b - a, "0 3px 3px 0", "0 0 8px 0");
      })()}
      <div class="abs" style="left:712px; top:48px; display:flex; flex-direction:column; gap:12px">
        ${[["#1d1f24", "#3d3d3d"], ["#ffffff", "#3d3d3d"], ["#f6f1e6", "#3d3d3d"]].map(([card], i) => `
          <div style="width:136px; height:50px; padding:7px 9px; border-radius:9px; background:${card}; box-shadow:${i === 2 ? "0 0 0 2px var(--ground), 0 0 0 4px #fff" : "0 0 0 1px rgb(255 255 255 / .1)"}, 0 8px 18px -8px rgb(0 0 0 / .6)">
            <div style="height:100%; border-radius:3px; background:#fff; overflow:hidden; box-shadow:0 0 0 1px rgb(0 0 0 / .08)">
              <div style="height:6px; background:#3d3d3d"></div>
              <div style="height:9px; margin-top:4px; background:#f2f2f2"></div>
              <div style="display:flex; gap:4px; padding:3px 5px"><span style="width:36px; height:3px; border-radius:2px; background:#b8b8b8"></span><span style="margin-left:auto; width:18px; height:3px; border-radius:2px; background:#b8b8b8"></span></div>
            </div>
          </div>`).join("")}
      </div>`,
  },

  // What it hears: the maths, the words a voice says for it with the one it's
  // on marked, and the sound.
  "read-aloud": {
    axes: [306, 180], light: ["62%", "50%"],
    scene: `
      <div class="abs paper lift" style="left:340px; top:44px; width:190px; height:84px; border-radius:10px; display:grid; place-items:center">
        <span class="m" style="font-size:34px">${x}<sup>2</sup>=4</span>
      </div>
      <div class="abs" style="left:548px; top:73px">${icon(`<path d="M5 12h14M13 6l6 6-6 6"/>`, 24, "rgb(255 255 255 / .7)")}</div>
      <div class="abs" style="left:588px; top:68px; font-size:26px; line-height:1.3; letter-spacing:-.01em; width:270px">
        <span>“${x.replace("<i>", '<i style="font-family:Stix; font-size:1.1em">')}</span> <span style="background:#fff; color:#17181b; border-radius:6px; padding:0 6px; margin:0 -2px">squared</span> <span style="color:rgb(255 255 255 / .55)">equals 4”</span>
      </div>
      <div class="abs" style="left:340px; top:150px; width:520px; height:72px; display:flex; align-items:center; gap:3px">
        ${[8, 14, 22, 34, 26, 16, 30, 46, 52, 38, 24, 40, 56, 44, 30, 18, 12, 24, 36, 48, 60, 50, 36, 22, 14, 20, 32, 42, 30, 18, 26, 40, 54, 46, 32, 20, 12, 18, 28, 36, 26, 16, 10, 16, 24, 18, 12, 8, 12, 18, 14, 10, 8, 12, 10, 8, 6, 8, 10, 6, 6, 8, 6, 4, 6, 4]
          .map((h, i) => `<span style="flex:1; height:${h}px; border-radius:2px; background:${i < 26 ? "#fff" : "rgb(255 255 255 / .28)"}"></span>`).join("")}
      </div>
      <div class="abs" style="left:436px; top:144px; width:2px; height:84px; border-radius:1px; background:#fff"></div>`,
  },

  // The handheld on its cable, its documents listed on this side, one going
  // across.
  "handheld-extended": {
    axes: [306, 126], light: ["64%", "50%"],
    scene: `
      <svg class="abs" style="left:0; top:0" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
        <path d="M772 42 C 772 26, 744 24, 716 30 S 678 44, 668 60" stroke="#141518" stroke-width="7" stroke-linecap="round"/>
        <path d="M772 42 C 772 26, 744 24, 716 30 S 678 44, 668 60" stroke="rgb(255 255 255 / .18)" stroke-width="1.5" stroke-linecap="round" transform="translate(-1.5 -1.5)"/>
      </svg>
      <div class="abs panel" style="left:340px; top:50px; width:340px; padding:8px; font-size:13.5px">
        <div style="display:flex; align-items:center; gap:6px; padding:4px 8px 8px; font-size:12px; color:#9297a1; border-bottom:1px solid rgb(255 255 255 / .08); margin-bottom:6px">
          ${icon(`<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>`, 14)} My Documents <span style="opacity:.6">›</span> <span style="color:#d9dbe0">Maths</span>
        </div>
        ${[["Quadratics.tns", "12 KB", 0.62], ["Calculus revision.tns", "48 KB"], ["Statistics.tns", "31 KB"], ["Vectors.tns", "9 KB"]].map(([n, s, p]) => `
          <div style="position:relative; display:flex; align-items:center; gap:10px; height:32px; padding:0 10px; border-radius:7px; ${p ? "background:rgb(255 255 255 / .08); color:#fff" : "color:#c9ccd2"}">
            ${icon(`<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>`, 15, p ? "#fff" : "#9297a1")}
            <span style="flex:1">${n}</span><span style="color:${p ? "#d9dbe0" : "#7d828c"}; font-size:12.5px">${p ? `${Math.round(p * 100)}%` : s}</span>
            ${p ? `<span class="abs" style="left:10px; right:10px; bottom:3px; height:3px; border-radius:2px; background:rgb(255 255 255 / .14)"><span style="display:block; width:${p * 100}%; height:100%; border-radius:2px; background:#fff"></span></span>` : ""}
          </div>`).join("")}
      </div>
      <div class="abs" style="left:718px; top:46px; width:108px; height:186px; border-radius:16px 16px 24px 24px; background:linear-gradient(#34373d, #24262b); box-shadow:inset 0 1px 0 rgb(255 255 255 / .12), 0 14px 30px -10px rgb(0 0 0 / .65); padding:9px 9px 0">
        <div class="screen" style="height:68px; border-radius:3px">
          <div class="bar" style="height:9px; padding:0 4px"><span class="tab on" style="font-size:6px; line-height:7px; padding:0 3px">1.1</span></div>
          <div class="m" style="font-size:9px; padding:5px 5px 2px; background:#f2f2f2">solve(${x}<sup>2</sup>=4,${x})</div>
          <div class="m" style="text-align:right; font-size:9px; padding:2px 5px 4px; background:#f2f2f2">${x}=−2 or ${x}=2</div>
        </div>
        <div style="margin:9px auto 0; width:44px; height:28px; border-radius:14px; background:#1b1c20; box-shadow:inset 0 0 0 1px rgb(255 255 255 / .1)"></div>
        <div style="display:grid; grid-template-columns:repeat(5, 1fr); gap:4px; margin-top:8px">
          ${Array.from({ length: 20 }, (_, i) => `<span style="height:8px; border-radius:3px; background:${i === 19 ? "#5aaee6" : "#45484f"}"></span>`).join("")}
        </div>
      </div>
      <div class="abs" style="left:766px; top:40px; width:12px; height:8px; border-radius:2px; background:#5a5d64"></div>`,
  },
};

// ---------------------------------------------------------------------------

const page = (id, b) => {
  const hue = hueOf(id);
  const [ox, oy] = b.axes;
  return `<!doctype html><style>${CSS}</style>
<body style="--hue:${hue}; --ground:${ground(hue)}; --ox:${ox}px; --oy:${oy}px; --lx:${b.light[0]}; --ly:${b.light[1]}">
  <div class="light"></div>
  <div class="grid"></div>
  <div class="axis" style="left:0; right:0; top:${oy}px; height:1px"></div>
  <div class="axis" style="top:0; bottom:0; left:${ox}px; width:1px"></div>
  <div class="key-icon">${markSvg(id, 136, `b-${id}`)}</div>
  ${b.scene}
</body>`;
};

const args = process.argv.slice(2);
const sheet = args.includes("--sheet");
const only = args.filter((a) => !a.startsWith("--"));
for (const id of only) if (!BANNERS[id]) throw new Error(`No banner called ${id}: ${Object.keys(BANNERS).join(", ")}`);

let sharp = null;
try { sharp = (await import("sharp")).default; } catch { /* optional: PNGs stay as Chromium writes them */ }

const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
for (const [id, b] of Object.entries(BANNERS)) {
  if (only.length && !only.includes(id)) continue;
  await tab.setContent(page(id, b));
  await tab.evaluate(() => document.fonts.ready);
  let png = await tab.screenshot();
  // Lossless first; a palette only for one still over budget (it bands the
  // icon's gradient a little, so it's the last resort).
  if (sharp) {
    const tight = await sharp(png).png({ compressionLevel: 9, adaptiveFiltering: true, effort: 10 }).toBuffer();
    if (tight.length < png.length) png = tight;
    if (png.length > BUDGET) png = await sharp(png).png({ palette: true, quality: 100, effort: 10, compressionLevel: 9 }).toBuffer();
  }
  if (png.length > BUDGET) console.warn(`  over ${BUDGET / 1000} KB: simplify it${sharp ? "" : ", or install sharp to quantise it"}`);
  const out = new URL(`../features/cas/addons/${id}/banner.png`, import.meta.url);
  writeFileSync(out, png);
  console.log(`features/cas/addons/${id}/banner.png  ${Math.round(png.length / 1024)} KB`);
}

if (sheet) {
  // Every banner stacked at the store's smallest width (600 px, at 1x), to
  // check them as a set and as small as they're shown.
  const src = (id) => `data:image/png;base64,${readFileSync(new URL(`../features/cas/addons/${id}/banner.png`, import.meta.url)).toString("base64")}`;
  const small = await browser.newPage({ viewport: { width: 640, height: 100 }, deviceScaleFactor: 1 });
  await small.setContent(`<body style="margin:0; padding:20px; background:#0b0b0c; display:grid; gap:12px">${Object.keys(BANNERS).map((id) => `<img src="${src(id)}" style="width:600px; display:block; border-radius:10px">`).join("")}</body>`);
  await small.screenshot({ path: "/tmp/axiom-banners.png", fullPage: true });
  console.log("/tmp/axiom-banners.png");
}
await browser.close();
