// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The add-on store's screenshots, from the app itself: `npm run dev`, then
 * `node scripts/make-addon-shots.mjs [id …]` (every add-on when none is named).
 * Writes features/cas/addons/<id>/screenshots/1.webp, 2.webp …, in the order the
 * store shows them, and deletes the add-on's older pictures there.
 *
 * Each picture is a real state of the running app, never a mock-up: the script
 * installs the add-on (the `addons` pref), opens it from its header button and
 * works it the way a student or teacher would, with the real engine answering.
 * Documents are built through the assistant's own tools (addons/ai/tools.ts),
 * caught on a stand-in for WebMCP's document.modelContext, as readme-shots.mjs
 * does. Three things stand in for what a script can't have: the Assistant's chat
 * is a thread put in its store (threads.ts) around those tools' real results,
 * with a reply written for it rather than a model's; Read Aloud speaks through
 * a silent speechSynthesis; and Handheld Extended talks to the simulated CX II
 * (features/cas/link/sim.ts, `?simcalc`), dressed with Axiom's own screen and
 * documents.
 *
 * Captures are taken at 3× (DPR) and laid at up to 1.5× into an 800 × 500
 * frame photographed at 2×, so they're never enlarged. The frame is the
 * add-on's colour (marks.ts) on graph paper with a caption, drawn as HTML the
 * way make-banners.mjs draws, then encoded as WebP by the browser. Nothing goes
 * to the network: every request off the dev server is refused. An add-on whose
 * run fails keeps its old pictures; the others are still written.
 *
 * A dev server reloads the page when a file changes, which spoils a picture
 * half taken: while others are editing, point AXIOM_DEV_URL at a server started
 * with `server.hmr: false, server.watch: null`.
 *
 * Uses Playwright (a dev dependency) with its own Chromium
 * (`npx playwright install chromium`). AXIOM_DEV_URL points it at another
 * server (default http://localhost:5173).
 */
import { chromium } from "playwright";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { hueOf, markSvg } from "../features/cas/addons/marks.ts";

const APP = process.env.AXIOM_DEV_URL ?? "http://localhost:5173";
// Into /tmp first: a new file under screenshots/ makes Vite reload the page (the store globs them).
const TMP = "/tmp/axiom-addon-shots";
const W = 800, H = 500; // the frame, in CSS pixels, photographed at 2x
const DPR = 3; // captures; laid at DPR / 2 so one capture pixel is one output pixel
const Z = DPR / 2;
mkdirSync(TMP, { recursive: true });

const font = (pkg, file) => `data:font/woff2;base64,${readFileSync(new URL(`../node_modules/@fontsource-variable/${pkg}/files/${file}`, import.meta.url)).toString("base64")}`;
const OUTFIT = font("outfit", "outfit-latin-wght-normal.woff2");

const browser = await chromium.launch();

/** A fresh page on the app: its own storage, no service worker, nothing off the dev server. */
async function open({ prefs = {}, addons = [], path = "/", init } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: DPR, serviceWorkers: "block", colorScheme: "dark", reducedMotion: "no-preference" });
  const origin = new URL(APP).origin;
  await context.route(/.*/, (route) => (route.request().url().startsWith(origin) || route.request().url().startsWith("data:") ? route.continue() : route.abort()));
  await context.addInitScript(
    ([store]) => {
      // The assistant's tools, caught as WebMCP would register them.
      window.__tools = {};
      document.modelContext = {
        registerTool(t) {
          window.__tools[t.name] = t;
        },
        unregisterTool(n) {
          delete window.__tools[n];
        },
      };
      // A fixed Math.random while __rand is set: a Practice question chosen by its seed.
      const real = Math.random;
      Math.random = () => (window.__rand != null ? window.__rand : real());
      // The first visit of this context: its storage, before the app reads any.
      if (!sessionStorage.getItem("shots.seeded")) {
        localStorage.clear();
        for (const [k, v] of Object.entries(store)) localStorage.setItem(`axiom.${k}`, JSON.stringify(v));
        sessionStorage.setItem("shots.seeded", "1");
      }
    },
    [{ addons, hintsDismissed: HINTS, ...prefs }],
  );
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.on("pageerror", (e) => console.warn("  page error:", String(e).slice(0, 200)));
  await page.goto(APP + path, { waitUntil: "domcontentloaded" });
  await ready(page);
  return page;
}

/** Every tip a panel can put away, put away: the pictures are of the add-ons at work. */
const HINTS = ["lessons-what", "formulas.open-doc", "read-aloud.voice", "worksheet.open-doc"];

async function ready(page) {
  await page.waitForFunction(() => !document.getElementById("boot"), null, { timeout: 60_000 });
  // The engine pill's words (screen/dialogs.tsx), read even where only its dot shows.
  await page.waitForFunction(() => document.body.textContent.includes("Engine ready"), null, { timeout: 60_000 });
  await page.waitForTimeout(800);
}

async function reload(page) {
  await page.reload({ waitUntil: "domcontentloaded" });
  await ready(page);
}

/** One of the assistant's tools, run as a browser agent would run it. */
async function tool(page, name, args = {}) {
  await page.waitForFunction((n) => window.__tools?.[n], name, { timeout: 30_000 });
  const r = await page.evaluate(([n, a]) => window.__tools[n].execute(a), [name, args]);
  if (r.isError) throw new Error(`${name}: ${r.content[0].text}`);
  return r.content.find((c) => c.type === "text")?.text ?? "";
}

/** The add-on's button in the page's header, pressed. */
async function openAddon(page, id) {
  await page.locator(`[data-addon-icon="${id}"]`).first().click();
  await page.waitForTimeout(900);
}

const panelOf = (page, name) => page.locator(`aside[aria-label="${name}"]`).first();

/** Where the pointer can't leave a hover or a tooltip. */
async function still(page, ms = 600) {
  await page.mouse.move(1439, 899);
  await page.waitForTimeout(ms);
}

/** A part of the page as a PNG (at DPR), saved under name; returns its file and CSS size. */
async function grab(page, name, clip) {
  const box = typeof clip.boundingBox === "function" ? await clip.boundingBox() : clip;
  const c = { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
  const file = `${TMP}/${name}.png`;
  await page.screenshot({ path: file, clip: c, animations: "disabled", caret: "hide" });
  return { file, w: c.width, h: c.height };
}

/** The union of some boxes, padded and kept inside the window. */
async function around(page, parts, pad = 0) {
  const boxes = [];
  for (const p of parts) boxes.push(typeof p.boundingBox === "function" ? await p.boundingBox() : p);
  const vp = page.viewportSize();
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  const r = Math.min(vp.width, Math.max(...boxes.map((b) => b.x + b.width)) + pad);
  const b = Math.min(vp.height, Math.max(...boxes.map((b) => b.y + b.height)) + pad);
  return { x, y, width: r - x, height: b - y };
}

/** Part of a box: rows from y0 to y1 (CSS px from its top; negative from its foot), columns likewise. */
async function part(page, of, { y0 = 0, y1, x0 = 0, x1 } = {}) {
  const b = typeof of.boundingBox === "function" ? await of.boundingBox() : of;
  const at = (v, len) => (v == null ? len : v < 0 ? len + v : v);
  return { x: b.x + at(x0, b.width), y: b.y + at(y0, b.height), width: at(x1, b.width) - at(x0, b.width), height: at(y1, b.height) - at(y0, b.height) };
}

/** A panel made wider by dragging its left edge, as a student would. */
async function widen(page, panel, width) {
  const b = await panel.boundingBox();
  await page.mouse.move(b.x + 1, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width - width, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(500);
}

// ————— The frame —————

const img = (g) => `data:image/png;base64,${readFileSync(g.file).toString("base64")}`;

/**
 * A window in the frame: a capture at Z times its CSS size, placed at left/top
 * (negative or past the edge to bleed), with the hairline and the shadow.
 */
const win = (g, { left, top, right, bottom, scale = 1, fit, radius = 12, z = 1, tilt = 0 }) => {
  // fit: the largest size (up to Z) that fits [x, y, w, h], placed at its top right unless left/top say otherwise.
  if (fit) {
    const [x, y, w, h] = fit;
    scale = Math.min(Z, w / g.w, h / g.h);
    if (left == null && right == null) right = W - (x + w);
    if (top == null && bottom == null) top = y;
  }
  if (scale > Z) throw new Error(`${g.file} at ${scale}x would be upscaled`);
  const pos = [left != null && `left:${left}px`, top != null && `top:${top}px`, right != null && `right:${right}px`, bottom != null && `bottom:${bottom}px`].filter(Boolean).join(";");
  return `<div class="win" style="${pos}; width:${g.w * scale}px; height:${g.h * scale}px; border-radius:${radius}px; z-index:${z}${tilt ? `; transform:rotate(${tilt}deg)` : ""}"><img src="${img(g)}" alt=""></div>`;
};

/** Photograph one frame and write it as WebP into TMP/out/<id>/<n>.webp. */
async function frame(id, n, { caption, sub, body, capW = 520 }) {
  const hue = hueOf(id);
  const p = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
  await p.setContent(`<!doctype html><html><head><style>
    @font-face { font-family: Outfit; src: url(${OUTFIT}); font-weight: 100 900; }
    * { box-sizing: border-box; margin: 0; }
    body { width: ${W}px; height: ${H}px; overflow: hidden; position: relative; font-family: Outfit; color: #fff;
      background-color: color-mix(in oklab, ${hue} 42%, #0c0d10); }
    .grid { position: absolute; inset: 0;
      background-image:
        linear-gradient(rgb(255 255 255 / .09) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / .09) 1px, transparent 1px),
        linear-gradient(rgb(255 255 255 / .05) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / .05) 1px, transparent 1px);
      background-size: 90px 90px, 90px 90px, 18px 18px, 18px 18px; background-position: -1px -1px; }
    .shade { position: absolute; inset: 0; background: radial-gradient(ellipse 90% 80% at 100% 100%, rgb(0 0 0 / .28), transparent 70%); }
    .head { position: absolute; left: 40px; top: 36px; display: flex; gap: 14px; align-items: flex-start; z-index: 5; }
    .head svg { flex: none; margin-top: 3px; filter: drop-shadow(0 4px 10px rgb(0 0 0 / .3)); }
    h1 { font-size: 31px; font-weight: 600; line-height: 1.08; letter-spacing: -.022em; max-width: ${capW}px; text-wrap: balance; }
    p.sub { margin-top: 8px; font-size: 15px; line-height: 1.35; color: rgb(255 255 255 / .72); max-width: ${Math.min(capW, 470)}px; text-wrap: pretty; }
    .win { position: absolute; overflow: hidden; background: #111;
      box-shadow: 0 0 0 1px rgb(255 255 255 / .12), 0 1px 2px rgb(0 0 0 / .3), 0 10px 24px -6px rgb(0 0 0 / .45), 0 36px 80px -16px rgb(0 0 0 / .6); }
    .win img { display: block; width: 100%; height: 100%; }
  </style></head><body>
    <div class="grid"></div><div class="shade"></div>
    <div class="head">${markSvg(id, 36, `f-${id}`)}<div><h1>${caption}</h1>${sub ? `<p class="sub">${sub}</p>` : ""}</div></div>
    ${body}
  </body></html>`);
  await p.waitForLoadState("load");
  await p.evaluate(() => document.fonts.ready);
  const png = await p.screenshot({ type: "png" });
  // WebP from the browser itself: no image library needed.
  const webp = await p.evaluate(async (b64) => {
    const im = new Image();
    im.src = `data:image/png;base64,${b64}`;
    await im.decode();
    const c = document.createElement("canvas");
    c.width = im.naturalWidth;
    c.height = im.naturalHeight;
    c.getContext("2d").drawImage(im, 0, 0);
    return c.toDataURL("image/webp", 0.82).split(",")[1];
  }, png.toString("base64"));
  await p.close();
  const dir = `${TMP}/out/${id}`;
  mkdirSync(dir, { recursive: true });
  const buf = Buffer.from(webp, "base64");
  writeFileSync(`${dir}/${n}.webp`, buf);
  console.log(`  ${id}/${n}.webp  ${(buf.length / 1024).toFixed(0)} KB  ${caption.replace(/<[^>]+>/g, "")}`);
}

// ————— The add-ons —————

const SHOTS = {};

// ————— ai —————

/** A key-shaped placeholder, so the panel is the chat rather than its setup; nothing is ever sent with it. */
const AI_CONFIG = { provider: "anthropic", keys: { anthropic: "sk-ant-shots-placeholder" }, models: { anthropic: "claude-sonnet-5-5" }, baseUrl: "", effort: "low", mode: "solve" };

SHOTS.ai = async () => {
  const page = await open({ addons: ["ai"], prefs: { ai: AI_CONFIG } });
  const calls = [];
  /** A tool run for real, kept as the chat's tool part with its real result. */
  const call = async (name, input) => {
    const output = await tool(page, name, input);
    calls.push({ name, input, output });
    return output;
  };
  await call("new_document", { first_page: "graphs", name: "Turning points of x³ − 6x² + 9x" });
  await call("plot_function", { expression: "x^3-6x^2+9x" });
  // Ranges of 10, so Window Settings' automatic ticks are a unit apart.
  await call("set_window", { xmin: -2, xmax: 8, ymin: -3, ymax: 7 });
  await call("analyze_graph", { type: "maximum", fn: 1, lower: 0, upper: 2 });
  await call("analyze_graph", { type: "minimum", fn: 1, lower: 2, upper: 4 });
  await call("add_page", { app: "calculator" });
  await call("calculate", { entries: ["solve(d(x^3-6x^2+9x,x)=0,x)", "x^3-6x^2+9x|x=1", "x^3-6x^2+9x|x=3"] });
  // Saved showing its graph, as the chat left it.
  await tool(page, "select_page", { index: 0 });
  const saved = await tool(page, "save_document", { name: "Turning points of x³ − 6x² + 9x" });
  const path = saved.replace(/^Saved as /, "");

  // The chat those calls belong to, as the assistant keeps it (threads.ts): the student's message, the calls with
  // their real results, and the reply in the assistant's own format, citing what's on the calculator.
  const now = Date.now();
  const reply = [
    "Working on 1.1 Graphs and 1.2 Calculator.",
    "Local maximum $(1, 4)$ [cite: 1.1 point (1, 4)] and local minimum $(3, 0)$ [cite: 1.1 point (3, 0)], marked on 1.1.",
    "`solve(d(x^3-6x^2+9x,x)=0,x)` → $x = 1$ or $x = 3$ [cite: 1.2 entry 1], so the turning points are exactly $(1, 4)$ [cite: 1.2 entry 2] and $(3, 0)$ [cite: 1.2 entry 3].",
  ].join("\n\n");
  const thread = {
    id: "shots-turning-points",
    title: "Turning points of a cubic",
    titled: true,
    created: now - 120_000,
    updated: now - 60_000,
    docPath: path,
    messages: [
      { id: "u1", role: "user", metadata: { mode: "solve" }, parts: [{ type: "text", text: "Sketch y = x³ − 6x² + 9x and find its turning points exactly" }] },
      {
        id: "a1",
        role: "assistant",
        parts: [
          { type: "step-start" },
          ...calls.map((c, n) => ({ type: `tool-${c.name}`, toolCallId: `call_${n + 1}`, state: "output-available", input: c.input, output: c.output })),
          { type: "step-start" },
          { type: "text", text: reply, state: "done" },
        ],
      },
    ],
  };
  await page.evaluate(async (t) => {
    const { putThread } = await import("/features/cas/addons/ai/threads.ts");
    await putThread(t);
    // Another chat open, so this one is picked from the list and brings its document back, as a student would.
    localStorage.setItem("axiom.chat.active", "shots-new-chat");
  }, thread);
  await reload(page);
  await openAddon(page, "ai");
  const panel = page.locator('aside[aria-label="Assistant"]').first();
  await widen(page, panel, 470);
  await panel.getByRole("button", { name: "Chat history" }).click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /Turning points of a cubic/ }).first().click();
  await page.waitForTimeout(4000);
  // Its graph drawn again by going to 1.2 and back, as a student would: a restored chat's Graphs page shows its marks
  // but not its curve until it's revisited.
  await tool(page, "select_page", { index: 1 });
  await tool(page, "select_page", { index: 0 });
  await tool(page, "save_document", {});
  await page.waitForTimeout(1500);
  await still(page, 800);
  const screen = page.locator(".aspect-4\\/3.bg-casScreen").first();
  const sources = panel.getByRole("button", { name: /On the calculator/ }).first();
  const box = async (l) => l.boundingBox();
  const pb = await panel.boundingBox();
  const span = async (top, bottom, padTop = 12, padBottom = 12) => {
    const t = typeof top === "number" ? top : (await box(top)).y - padTop;
    const b = typeof bottom === "number" ? bottom : (await box(bottom)).y + (await box(bottom)).height + padBottom;
    return { x: pb.x, y: t, width: pb.width, height: b - t };
  };
  const graph = await grab(page, "ai-graph", screen);
  const chat = await grab(page, "ai-chat", await span(pb.y, sources, 0, 14));

  // 2. A citation clicked: its page opens with the entry ringed, and its source is listed under the reply.
  await panel.locator('a[aria-label^="Source 3:"]').first().click();
  await page.waitForTimeout(1500);
  await still(page, 800);
  const ringed = await grab(page, "ai-ringed", screen);
  const cites = await grab(page, "ai-cites", await span(panel.getByRole("link", { name: "1.1 Graphs" }).first(), panel.getByText("1.2 Calculator · entry 3").last(), 16, 14));

  // 3. The modes, from the message box (the sources folded away again first).
  await sources.click();
  await page.waitForTimeout(500);
  await panel.getByRole("button", { name: /^Mode:/ }).first().click();
  await page.waitForTimeout(800);
  await page.mouse.move(1439, 400);
  await page.waitForTimeout(500);
  const modes = await grab(page, "ai-modes", await span(panel.getByText("Local maximum", { exact: false }).first(), pb.y + pb.height, 14));
  await page.context().close();

  await frame("ai", 1, {
    caption: "It works the calculator with you",
    sub: "Ask about your maths, then follow along as it uses the same menus you do.",
    body: win(graph, { left: 40, top: 158, scale: 0.6 }) + win(chat, { right: 36, top: 128, scale: 0.64, z: 2 }),
  });
  await frame("ai", 2, {
    caption: "Every result shows where it came from",
    sub: "Click a source and its entry is ringed on your page.",
    body: win(ringed, { left: 40, top: 150, scale: 0.6 }) + win(cites, { right: 36, top: 132, scale: 0.68, z: 2 }),
  });
  await frame("ai", 3, {
    caption: "Solve it, or just get a nudge",
    sub: "Four modes: Solve, Exam, Guide and Check.",
    capW: 260,
    body: win(modes, { fit: [340, 34, 424, 440] }),
  });
};

// ————— practice —————

/** Three questions missed before, as Practice keeps them (practice/review.ts). */
const REVIEW = [
  { topic: "trig", check: "values", form: "exact", prompt: "Solve for x, where 0 ≤ x ≤ 2π. Give every solution in radians, separated by commas.", math: "2*sin(x)=√(3)", answer: "{π/3,2*π/3}", values: ["π/3", "2*π/3"], hint: "Get sin on its own and find the first angle, then use the quadrants for the other one." },
  { topic: "log", check: "expr", form: "exact", prompt: "Evaluate.", math: "log(125,5)", answer: "3", hint: "Ask what power of 5 gives that number." },
  { topic: "matrix", check: "expr", form: "number", prompt: "Find the determinant.", math: "[[2,9][1,8]]", answer: "7", hint: "For [a, b; c, d] it's ad − bc." },
];

SHOTS.practice = async () => {
  const page = await open({ addons: ["practice"], prefs: { practice: { correct: 46, best: 11 }, practiceReview: REVIEW } });
  // Each question by its seed (questions.ts): Math.random is fixed just while it's chosen.
  const seed = async (s, act) => {
    await page.evaluate((v) => (window.__rand = v), s / 2 ** 31);
    await act();
    await page.evaluate(() => (window.__rand = null));
  };
  const panel = panelOf(page, "Practice");
  const answer = panel.getByLabel("Your answer");
  const status = panel.locator('p[role="status"]');
  const check = async (text, right = true) => {
    await answer.fill(text);
    await panel.getByRole("button", { name: "Check" }).click();
    await page.waitForFunction(() => /Correct\.|Not quite\./.test(document.querySelector('aside p[role="status"]')?.textContent ?? ""), null, { timeout: 20_000 });
    const said = await status.textContent();
    if (said.startsWith("Correct") !== right) throw new Error(`Practice marked ${text}: ${said}`);
  };
  const nextQ = (s) => seed(s, () => panel.getByRole("button", { name: /Next question/ }).click());
  // The question's card comes first, and the last of the three totals ends the panel.
  const card = (n) => panel.locator('[data-slot="card"]').nth(n);
  const topic = async (s, name) => {
    await panel.getByRole("button", { name: /^(Topic|Pick a topic)/ }).click();
    await seed(s, () => panel.getByRole("option", { name, exact: true }).click());
  };
  /** The panel from the top of one thing to the foot of another, with the panel's own margin round them. */
  const span = async (from, to, pad = 12) => {
    const p = await panel.boundingBox();
    const a = await from.boundingBox();
    const b = await to.boundingBox();
    return { x: p.x, y: a.y - pad, width: p.width, height: b.y + b.height + pad - (a.y - pad) };
  };

  await openAddon(page, "practice");
  await seed(1000003, () => panel.getByRole("button", { name: /Skip/ }).click());
  // A streak first: four derivatives in a row, each in a form of the student's own.
  await check("24(4x+5)^5");
  await nextQ(3000009);
  await check("8-5x^4");
  await nextQ(16000048);
  await check("15(5x+3)^2");
  await nextQ(5000015);
  await check("-3-12x^2");
  // 1. The product rule, answered factored: the engine still says it's right.
  await nextQ(21000063);
  await check("x^2*ℯ^(-2x)*(3-2x)");
  await still(page, 1400);
  let g = await grab(page, "practice-1", await span(card(0), status, 10));
  await frame("practice", 1, {
    caption: "Any equivalent answer counts",
    sub: "Type it your way. The calculator's own engine does the marking.",
    capW: 270,
    body: win(g, { right: 36, top: 34, scale: 1 }),
  });

  // 2. The hint for an antiderivative, under the question.
  await widen(page, panel, 540);
  await topic(13000039, "Antiderivatives");
  await panel.getByRole("button", { name: /Hint/ }).click();
  await still(page, 900);
  const hint = panel.locator('[data-slot="card"]').filter({ hasText: "Hint" }).last();
  g = await grab(page, "practice-2", await span(card(0), hint, 10));
  await frame("practice", 2, {
    caption: "A nudge when you're stuck",
    sub: "A hint for every question, and the answer if you really need it.",
    capW: 250,
    body: win(g, { fit: [340, 34, 424, 432] }),
  });

  // 3. The topics, over an inverse to find.
  await widen(page, panel, 420);
  await topic(126704, "Matrices");
  await panel.getByRole("button", { name: /^Topic/ }).click();
  await still(page, 900);
  g = await grab(page, "practice-3", panel);
  await frame("practice", 3, {
    caption: "Ten topics, endless questions",
    sub: "From derivatives to probability and matrices, new every time.",
    capW: 270,
    body: win(g, { fit: [380, 30, 384, 440] }),
  });
  await page.keyboard.press("Escape");

  // 4. Review: a trig question missed before, answered right this time.
  await panel.getByRole("button", { name: /^Review/ }).click();
  await check("pi/3, 2pi/3");
  await still(page, 1400);
  g = await grab(page, "practice-4", await span(panel.getByRole("button", { name: /^Pick a topic/ }), status, 10));
  await frame("practice", 4, {
    caption: "Your mistakes come back",
    sub: "What you miss waits in Review until you get it right.",
    capW: 270,
    body: win(g, { fit: [370, 34, 394, 432] }),
  });
  await page.context().close();
};

// ————— formulas —————

SHOTS["formulas"] = async () => {
  const page = await open({ addons: ["ai", "formulas"] });
  // A quadratic's coefficients, stored the way a student would before reaching for the formula.
  await tool(page, "new_document", { first_page: "calculator", name: "Quadratic formula" });
  await tool(page, "calculate", { entries: ["solve(2x^2-3x-5=0,x)", "a:=2", "b:=-3", "c:=-5"] });
  await tool(page, "save_document", { name: "Quadratic formula" });
  await page.evaluate(() => localStorage.setItem("axiom.addons", JSON.stringify(["formulas"])));
  await reload(page);
  await page.keyboard.press("3");
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);

  await openAddon(page, "formulas");
  const panel = panelOf(page, "Formula Sheets");
  const screen = page.locator(".aspect-4\\/3.bg-casScreen").first();

  // 1. A sheet, drawn as the calculator draws maths: Calculus, for its d/dx templates.
  await panel.getByRole("tab", { name: "Calculus" }).click();
  await still(page, 900);
  let g = await grab(page, "formulas-1", await part(page, panel, { y1: 600 }));
  await frame("formulas", 1, {
    caption: "The formulas you reach for",
    sub: "Six sheets, each drawn the way the calculator draws maths.",
    capW: 270,
    body: win(g, { left: 338, top: 62, scale: 1.08 }),
  });
  await panel.getByRole("tab", { name: "Algebra" }).click();
  await page.waitForTimeout(500);

  // 2. Insert: the quadratic formula on the entry line, then worked out with the stored a, b and c.
  await panel.getByRole("button", { name: "Insert Quadratic formula into the entry line" }).click();
  await page.waitForTimeout(2600); // the toast that says so, gone
  await screen.click();
  await page.keyboard.press("Enter");
  await still(page, 1200);
  const calc = await grab(page, "formulas-2-screen", screen);
  const card = panel.locator('[data-slot="card"]').first();
  const cardBox = await card.boundingBox();
  const cardG = await grab(page, "formulas-2-card", { x: cardBox.x - 12, y: cardBox.y - 12, width: cardBox.width + 24, height: cardBox.height + 24 });
  await frame("formulas", 2, {
    caption: "Insert it, then work it out",
    sub: "A card goes straight onto the entry line, ready for your numbers.",
    body: win(calc, { left: 40, top: 136, fit: [40, 136, 420, 330] }) + win(cardG, { right: 36, top: 214, fit: [440, 214, 324, 260], z: 2 }),
  });

  // 3. Search across every sheet.
  await panel.getByRole("searchbox", { name: "Search formulas" }).fill("sequence");
  await still(page, 900);
  const last = await panel.locator('[data-slot="card"]').last().boundingBox();
  const top = await panel.boundingBox();
  g = await grab(page, "formulas-3", await part(page, panel, { y1: last.y + last.height + 12 - top.y }));
  await frame("formulas", 3, {
    caption: "Find one by name",
    sub: "Search every sheet at once.",
    body: win(g, { left: 250, top: 124, fit: [250, 124, 510, 420] }),
  });
  await page.context().close();
};

// ————— keycoach —————

SHOTS.keycoach = async () => {
  // Progress from a few days of drilling Algebra: some cards mastered, two due again, the polynomial tools still new.
  const day = 86_400_000;
  const t = Date.now();
  const deck = {
    solve: { box: 4, due: t + 20 * day },
    expand: { box: 3, due: t + 6 * day },
    zeros: { box: 2, due: t + 2 * day },
    completeSquare: { box: 1, due: t + day },
    nSolve: { box: 2, due: t + 2 * day },
    d: { box: 4, due: t + 19 * day },
    "∫": { box: 3, due: t + 5 * day },
    limit: { box: 2, due: t + 2 * day },
  };
  const page = await open({ addons: ["ai", "keycoach"], prefs: { keycoach: { deck, topic: "Algebra" } } });
  // A Calculator page with some work on it, so the menu opens over a real page.
  await tool(page, "new_document", { first_page: "calculator", name: "Algebra revision" });
  await tool(page, "calculate", { entries: ["expand((x-2)^3)", "solve(x^2-5x+6=0,x)", "zeros(x^3-6x^2+11x-6,x)"] });
  await openAddon(page, "keycoach");
  const panel = panelOf(page, "Key Coach");
  const screen = page.locator(".aspect-4\\/3.bg-casScreen").first();
  const calc = async () => {
    await page.locator('[aria-roledescription="calculator"]').first().focus();
    await page.waitForTimeout(150);
  };
  const keys = async (...ks) => {
    for (const k of ks) {
      await page.keyboard.press(k);
      await page.waitForTimeout(350);
    }
  };

  // 1. Real Roots of Polynomial asked; menu ▸ Algebra ▸ Polynomial Tools open, its keys following along.
  await calc();
  await keys("Control+m", "3", "8", "ArrowDown");
  await still(page, 900);
  // With the menu open the card shows the keys so far; a Key Coach that doesn't know the menu still asks for it.
  if (await panel.getByText("Open the menu on a Calculator page").isVisible())
    throw new Error(
      "Key Coach isn't following the Calculator menu, so these pictures would show it broken. The shell hands menu watchers withIcons' copy of the menu, and keycoach/addon.tsx compares it to calculatorMenu by identity; fix that, then run this again.",
    );
  let sb = await screen.boundingBox();
  let pb = await panel.boundingBox();
  let shotS = await grab(page, "keycoach-1s", sb);
  let shotP = await grab(page, "keycoach-1p", pb);
  await frame("keycoach", 1, {
    caption: "Learn the menu by heart",
    sub: "Key Coach names a command; you find it in the real menu.",
    body: win(shotS, { left: 32, top: 150, scale: 0.58 }) + win(shotP, { right: 36, top: 118, scale: 0.8, z: 2 }),
  });

  // 2. Strayed: into Trigonometry instead, picked there, and shown the way.
  await keys("Escape", "Escape", "Escape");
  await page.waitForTimeout(400);
  await calc();
  await keys("Control+m", "3", "b", "1");
  await still(page, 1200);
  const card = panel.locator('[data-slot="card"]').nth(3);
  let g = await grab(page, "keycoach-2", await around(page, [card, panel.locator('p[role="status"]')], 12));
  await frame("keycoach", 2, {
    caption: "Wrong turns show the way",
    sub: "Missed ones come back soon; ones you know wait days, then weeks.",
    capW: 270,
    body: win(g, { fit: [372, 34, 392, 432] }),
  });

  // 3. Any menu, or every one: the choice, over the progress.
  await panel.getByRole("button", { name: /Next/ }).evaluate((b) => b.click());
  await page.waitForTimeout(400);
  await panel.locator('[aria-haspopup="listbox"]').first().click();
  await still(page, 900);
  const list = page.getByRole("listbox").first();
  g = await grab(page, "keycoach-3", await around(page, [panel, list], 0));
  await frame("keycoach", 3, {
    caption: "One menu at a time, or all of them",
    sub: "Drill every menu, or just the one you're learning this week.",
    body: win(g, { fit: [80, 128, 640, 400], left: 200 }),
  });
  await page.context().close();
};

// ————— worksheet —————

/** The handout's HTML, caught as the add-on hands it to a hidden frame to print (kit/files.ts printHtml). */
const wsCatchPrint = () => {
  window.__printed = [];
  const append = Node.prototype.appendChild;
  Node.prototype.appendChild = function (n) {
    if (n?.tagName === "IFRAME" && n.srcdoc) window.__printed.push(n.srcdoc);
    return append.call(this, n);
  };
};

/** A printed page as the browser lays it out for paper: A4's width at 96 dpi, print styles on. */
async function wsPaper(html, name, height) {
  const p = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: DPR });
  await p.setContent(html);
  await p.emulateMedia({ media: "print" });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  const g = await grab(p, name, { x: 0, y: 0, width: 794, height });
  await p.close();
  return g;
}

SHOTS["worksheet"] = async () => {
  const page = await open({ addons: ["ai", "worksheet"], init: wsCatchPrint });
  // A revision sheet, worked by the real engine.
  await tool(page, "new_document", { first_page: "calculator", name: "Quadratics revision" });
  await tool(page, "calculate", { entries: ["factor(x^2-5x+6)", "solve(2x^2+3x-2=0,x)", "expand((2x-3)^2)", "zeros(x^2-2x-8,x)", "solve(x^2+4x+1=0,x)"] });
  await tool(page, "add_page", { app: "notes" });
  await tool(page, "write_notes", { paragraphs: ["The turning point of y = x² − 6x + 5 is where its derivative is zero:", "[[solve(d(x^2-6x+5,x)=0,x)]]"] });
  await tool(page, "add_page", { app: "graphs" });
  await tool(page, "plot_function", { expression: "x^2-6x+5" });
  await tool(page, "select_page", { index: 0 });
  await tool(page, "save_document", { name: "Quadratics revision" });
  // The page as a student has it: only this add-on, the document reopened from Home ▸ Recent.
  await page.evaluate(() => localStorage.setItem("axiom.addons", JSON.stringify(["worksheet"])));
  await reload(page);
  await page.keyboard.press("3");
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);

  await openAddon(page, "worksheet");
  const panel = panelOf(page, "Worksheet Export");
  await still(page, 900);
  const screen = page.locator(".aspect-4\\/3.bg-casScreen").first();

  // The worksheet (answers left blank) and the key, printed from the same pages.
  const print = panel.getByRole("button", { name: /Print or save as PDF/ });
  await print.click();
  await page.waitForFunction(() => window.__printed.length === 1);
  await panel.getByRole("switch", { name: "Include answers" }).click();
  await page.waitForTimeout(400);
  await print.click();
  await page.waitForFunction(() => window.__printed.length === 2);
  const [sheetHtml, keyHtml] = await page.evaluate(() => window.__printed);
  // The toast the print button raises, gone before the panel is pictured.
  await page.waitForTimeout(3600);

  // 1. The handout beside the document it came from.
  const sheet = await wsPaper(sheetHtml, "worksheet-1-paper", 560);
  const calc = await grab(page, "worksheet-1-screen", screen);
  await frame("worksheet", 1, {
    caption: "Your document, as a handout",
    sub: "Calculator entries become numbered questions with room to answer.",
    body: win(calc, { left: 40, top: 150, fit: [40, 150, 330, 320], z: 1 }) + win(sheet, { left: 392, top: 124, scale: 0.6, radius: 6, z: 2 }),
  });

  // 2. The same pages twice: the worksheet, and the key with every answer.
  const key = await wsPaper(keyHtml, "worksheet-2-key", 560);
  await frame("worksheet", 2, {
    caption: "A worksheet and its answer key",
    sub: "One switch shows every result, worked out by the calculator.",
    body: win(sheet, { left: 40, top: 150, scale: 0.62, radius: 6, z: 1, tilt: -2 }) + win(key, { left: 330, top: 128, scale: 0.72, radius: 6, z: 2, tilt: 1.5 }),
  });

  // 3. The panel: the pages to include, and where it goes.
  await still(page, 600);
  const g = await grab(page, "worksheet-3", panel);
  await frame("worksheet", 3, {
    caption: "Print it, or take it to LaTeX and Jupyter",
    sub: "Pick the pages, then print, save a PDF or download the file.",
    capW: 270,
    body: win(g, { fit: [350, 34, 414, 432] }),
  });
  await page.context().close();
};

// ————— teacher —————

/** The quiz a teacher has written (the panel keeps it in the teacher pref as it's typed). */
const TEACHER_QUIZ = {
  title: "Quadratics check",
  live: true,
  limit: 20,
  items: [
    { id: 1, kind: "answer", q: "Factorise x² − x − 12.", a: "(x-4)(x+3)", working: true },
    { id: 2, kind: "answer", q: "Expand (x + 2)(x − 6).", a: "x^2-4x-12" },
    { id: 3, kind: "choice", q: "How many real solutions does x² + 4x + 5 = 0 have?", options: ["None", "One", "Two"], correct: 0 },
    { id: 4, kind: "bool", q: "The turning point of y = (x − 3)² + 1 is (3, 1).", correct: 0 },
  ],
};

/**
 * A student answering the quiz link on their own calculator; returns the code they send.
 * Their lines go in through the Assistant's calculate tool (installed only for that), as typed entries.
 * q1: "calc" takes the calculator's result, or a typed answer; shot: called on question 1 with the page.
 */
async function teacherStudent(fragment, name, { q1 = "calc", q2 = "calc", q3, q4, shot } = {}) {
  const student = await open({ addons: ["teacher", "ai"], path: `/${fragment}` });
  const bar = student.locator('[aria-label="Quiz"]').first();
  await bar.getByLabel("Your name").fill(name);
  await bar.getByRole("button", { name: "Start quiz" }).click();
  await student.waitForTimeout(1500);
  const enter = async (line) => {
    await tool(student, "calculate", { entries: [line] });
    await student.waitForTimeout(400);
  };
  await enter("solve(x^2-x-12=0,x)");
  await enter("factor(x^2-x-12)");
  if (q1 === "calc") await bar.getByRole("button", { name: /Use the calculator's result/ }).click();
  else {
    await bar.getByLabel("Your answer to question 1").fill(q1);
    await bar.getByRole("button", { name: /This page/ }).click();
  }
  if (shot) await shot(student, bar);
  await bar.getByRole("button", { name: /Next/ }).click();
  await enter("expand((x+2)*(x-6))");
  if (q2 === "calc") await bar.getByRole("button", { name: /Use the calculator's result/ }).click();
  else await bar.getByLabel("Your answer to question 2").fill(q2);
  await bar.getByRole("button", { name: /Next/ }).click();
  await bar.getByRole("button", { name: q3, exact: false }).click();
  await bar.getByRole("button", { name: /Next/ }).click();
  await bar.getByRole("button", { name: q4 }).click();
  await bar.getByRole("button", { name: /Finish/ }).click();
  await student.waitForTimeout(500);
  const code = (await bar.locator("code").textContent()).trim();
  await student.context().close();
  return code;
}

SHOTS.teacher = async () => {
  // 3 (pictured first). The quiz, written: its first question, and printing or sending it.
  let page = await open({ addons: ["teacher"], prefs: { teacher: TEACHER_QUIZ } });
  await openAddon(page, "teacher");
  let panel = panelOf(page, "Teacher Kit");
  await widen(page, panel, 480);
  await still(page, 800);
  const link = (await panel.locator("code").first().textContent()).trim();
  const fragment = link.slice(link.indexOf("#Q="));
  const pb = await panel.boundingBox();
  /** The panel's width, from the top of one thing to the foot of another. */
  const rows = async (from, to, pad = 12) => {
    const t = await from.boundingBox();
    const f = await to.boundingBox();
    return { x: pb.x, y: t.y - pad, width: pb.width, height: f.y + f.height + pad - (t.y - pad) };
  };
  const cards = panel.locator('[data-slot="card"]');
  const editor = await grab(page, "teacher-editor", await rows(panel.getByLabel("Quiz title"), cards.nth(0), 34));
  await panel.getByRole("button", { name: /Print quiz/ }).scrollIntoViewIfNeeded();
  await panel.getByText("Press-to-Test until they finish", { exact: false }).scrollIntoViewIfNeeded();
  await still(page, 600);
  const sendBox = await grab(page, "teacher-online", await rows(panel.getByRole("button", { name: /Print quiz/ }), panel.getByText("Press-to-Test until they finish", { exact: false }), 12));
  await page.context().close();

  // 2. A student on the link: the bar over their calculator, an answer taken from it with the working.
  let studentShot;
  const codes = [];
  codes.push(
    await teacherStudent(fragment, "Maya Chen", {
      q3: /One/,
      q4: /True/,
      shot: async (student, bar) => {
        await still(student, 800);
        const screen = student.locator(".aspect-4\\/3.bg-casScreen").first();
        studentShot = {
          screen: await grab(student, "teacher-screen", await part(student, screen, { y1: 330 })),
          bar: await grab(student, "teacher-bar", bar),
        };
      },
    }),
  );
  codes.push(await teacherStudent(fragment, "Liam Walker", { q3: /None/, q4: /True/ }));
  codes.push(await teacherStudent(fragment, "Priya Nair", { q1: "(x+4)(x-3)", q2: "x^2-4x+12", q3: /None/, q4: /False/ }));

  // 1. Back at the teacher's: the codes pasted under Collect and marked.
  page = await open({ addons: ["teacher"], prefs: { teacher: TEACHER_QUIZ } });
  await openAddon(page, "teacher");
  panel = panelOf(page, "Teacher Kit");
  await widen(page, panel, 480);
  await panel.getByRole("tab", { name: "Collect" }).click();
  const names = ["Maya Chen", "Liam Walker", "Priya Nair"];
  for (const [n, code] of codes.entries()) {
    await panel.getByLabel("Student's code").fill(code);
    await page.waitForFunction(() => document.body.textContent.includes("Engine ready"), null, { timeout: 30_000 });
    await panel.getByRole("button", { name: /Add student/ }).click();
    await panel.getByText(names[n], { exact: true }).first().waitFor({ timeout: 20_000 });
    await page.waitForTimeout(1400);
  }
  await still(page, 1200);
  const list = panel.locator('[data-slot="card"]');
  const pc = await panel.boundingBox();
  const l0 = await list.nth(0).boundingBox();
  const l3 = await list.nth(3).boundingBox();
  const roster = await grab(page, "teacher-roster", { x: pc.x, y: l0.y - 12, width: pc.width, height: l3.y + l3.height + 12 - (l0.y - 12) });
  await panel.getByRole("button", { name: /^Maya Chen/ }).click();
  await still(page, 1200);
  const m = await list.nth(0).boundingBox();
  const marks = await grab(page, "teacher-collect", { x: pc.x, y: m.y - 6, width: pc.width, height: m.height + 12 });
  await page.context().close();

  await frame("teacher", 1, {
    caption: "Marked the moment it comes back",
    sub: "Choices and equivalent answers mark themselves. Working waits for you.",
    capW: 300,
    body: win(roster, { left: 40, top: 236, scale: 0.72 }) + win(marks, { right: 36, top: 34, scale: 0.6, z: 2 }),
  });
  await frame("teacher", 2, {
    caption: "They answer on their own calculator",
    sub: "A quiz link opens a bar over the calculator, with the working sent along.",
    body: win(studentShot.screen, { left: 40, top: 150, scale: 0.5 }) + win(studentShot.bar, { right: 40, top: 168, scale: 0.72, z: 2 }),
  });
  await frame("teacher", 3, {
    caption: "Write it once, then print it or send a link",
    body: win(editor, { left: 40, top: 112, scale: 0.74 }) + win(sendBox, { right: 36, top: 200, scale: 0.74, z: 2 }),
  });
};

// ————— presenter —————

SHOTS.presenter = async () => {
  // The assistant only to build the document through its tools; Presenter covers the page, header and all.
  const page = await open({ addons: ["ai", "presenter"] });
  await tool(page, "new_document", { first_page: "calculator", name: "Quadratics" });
  await tool(page, "calculate", { entries: ["f(x):=x^2-5x+6", "factor(f(x))"] });
  await tool(page, "add_page", { app: "graphs" });
  await tool(page, "plot_function", { expression: "x^2-5x+6" });
  await tool(page, "set_window", { xmin: -2, xmax: 7, ymin: -3, ymax: 7 }).catch(() => undefined);
  await tool(page, "select_page", { index: 0 });
  // A projector's 16:10, as small as it goes with the keypad still clear of the header.
  await page.setViewportSize({ width: 1280, height: 800 });
  await openAddon(page, "presenter");
  const stage = page.getByRole("region", { name: "Presenter" });
  await stage.waitFor();
  await page.mouse.move(1279, 799);
  await page.waitForTimeout(800);
  const whole = { x: 0, y: 0, width: 1280, height: 800 };

  // 1. The menu open on the big screen, and the keys that opened it along the bottom.
  await page.keyboard.press("Control+m");
  await page.waitForTimeout(250);
  await page.keyboard.press("3");
  await page.waitForTimeout(700);
  let g = await grab(page, "presenter-1", whole);
  await frame("presenter", 1, {
    caption: "Every key on show for the class",
    sub: "The calculator full screen, with each key you press along the bottom.",
    body: win(g, { fit: [40, 120, 720, 380], left: 96 }),
  });

  // 2. Solve picked, the equation typed, and the laser pointer on the answer.
  await page.keyboard.press("1");
  await page.keyboard.type("f(x)=0,x", { delay: 40 });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(3200); // the keycaps fade
  await stage.getByRole("switch", { name: "Laser" }).click();
  const screen = page.locator(".aspect-4\\/3.bg-casScreen").first();
  const sb = await screen.boundingBox();
  // The dot on the answer: the third row's right-hand side.
  await page.mouse.move(sb.x + sb.width * 0.5, sb.y + sb.height * 0.5);
  await page.mouse.move(sb.x + sb.width * 0.715, sb.y + sb.height * 0.475, { steps: 6 });
  await page.waitForTimeout(500);
  g = await grab(page, "presenter-2", { ...sb, height: sb.height * 0.64 });
  await frame("presenter", 2, {
    caption: "Point without a cursor",
    sub: "A laser dot follows the mouse, so the room knows where to look.",
    body: win(g, { fit: [40, 128, 720, 340], left: 40 }),
  });

  // 3. On to the next page, from the keyboard: ctrl ▶ shows as it goes.
  await stage.getByRole("switch", { name: "Laser" }).click();
  await page.mouse.move(1279, 799);
  await page.waitForTimeout(400);
  await page.keyboard.press("Control+ArrowRight");
  await page.waitForTimeout(1200);
  // The page and the keycap under it: the keypad and the header are in the first picture.
  const pb = await screen.boundingBox();
  g = await grab(page, "presenter-3", { x: pb.x - 20, y: pb.y - 20, width: pb.width + 40, height: 800 - (pb.y - 20) });
  await frame("presenter", 3, {
    caption: "Page by page, in step with you",
    sub: "Move through a document as the class watches, one key at a time.",
    capW: 250,
    body: win(g, { fit: [346, 34, 418, 432] }),
  });
  await page.context().close();
};

// ————— lessons —————

SHOTS.lessons = async () => {
  // The teacher: a new Calculator document (through the assistant's tools), then Lessons records the keys.
  const page = await open({ addons: ["ai", "lessons"] });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(APP).origin });
  await tool(page, "new_document", { first_page: "calculator", name: "Quadratics" });
  await openAddon(page, "lessons");
  const panel = panelOf(page, "Lessons");
  const screen = page.locator(".aspect-4\\/3.bg-casScreen").first();
  const calc = async () => {
    await page.locator('[aria-roledescription="calculator"]').first().focus();
    await page.waitForTimeout(150);
  };
  const press = async (...ks) => {
    for (const k of ks) {
      await page.keyboard.press(k);
      await page.waitForTimeout(220);
    }
  };
  const type = (t) => page.keyboard.type(t, { delay: 60 });

  await panel.getByRole("button", { name: /Record a lesson/ }).click();
  await panel.getByLabel("Lesson title").fill("Solving a quadratic");
  await calc();
  // Step 1: Solve from the menu, the equation typed, worked out.
  await press("Control+m", "3", "1");
  await type("x^2");
  await press("ArrowRight");
  await type("-5x+6=0,x");
  await press("Enter");
  await page.waitForTimeout(1200);
  // Step 2: the same quadratic factorised, to see where the roots come from.
  await press("Control+m", "3", "2");
  await type("x^2");
  await press("ArrowRight");
  await type("-5x+6");
  await press("Enter");
  await page.waitForTimeout(1200);
  // Step 3: one root checked, with "such that".
  await type("x^2");
  await press("ArrowRight");
  await type("-5x+6|x=3");
  await press("Enter");
  await still(page, 1400);

  // 1. Recording: the steps as they came in, beside the calculator that made them.
  let sb = await screen.boundingBox();
  let shotS = await grab(page, "lessons-1s", sb);
  let shotP = await grab(page, "lessons-1p", panel);
  await frame("lessons", 1, {
    caption: "Record the keys once",
    sub: "Work a problem as usual. Typos you fix are left out, and each answer starts a step.",
    body: win(shotS, { left: 36, top: 168, scale: 0.6 }) + win(shotP, { right: 36, top: 120, scale: 0.78, z: 2 }),
  });

  // Stop, then the teacher's own words on each step.
  await panel.getByRole("button", { name: /Stop/ }).click();
  await page.waitForTimeout(600);
  const captions = ["Solve it from the Algebra menu", "Factorise to see where the roots come from", "Check x = 3 with the such-that bar"];
  for (const [i, c] of captions.entries()) await panel.getByLabel(`Step ${i + 1} caption`).fill(c);
  await still(page, 700);

  // 3 (taken now, in the editor): the steps to tidy before saving.
  let g = await grab(page, "lessons-3", panel);
  const editor = g;

  // Save, and copy its link as a teacher would.
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForTimeout(500);
  await panel.getByRole("button", { name: /Copy link/ }).click();
  await page.waitForTimeout(400);
  const link = await page.evaluate(() => navigator.clipboard.readText());
  if (!link.includes("#L=")) throw new Error(`No lesson link on the clipboard: ${link}`);
  await page.context().close();

  // 2. The student: the link opened in a fresh browser, the lesson playing on their own calculator.
  const student = await open({ addons: ["lessons"], path: `/${link.slice(link.indexOf("#"))}` });
  const bar = student.getByRole("region", { name: "Lesson player" }).or(student.locator('[aria-label="Lesson player"]')).first();
  await bar.waitFor({ timeout: 20_000 });
  await student.waitForTimeout(800);
  await bar.getByRole("button", { name: "Play" }).click();
  // Caught mid-step 2, as the quadratic is being typed into factor( on the student's screen.
  await student.waitForFunction(
    () => [...document.querySelectorAll('[aria-label="Lesson player"] kbd')].some((k) => k.className.includes("border-sky-300/60") && k.textContent === "-5x+6"),
    null,
    { timeout: 60_000, polling: 30 },
  );
  await student.waitForTimeout(260);
  const s2 = student.locator(".aspect-4\\/3.bg-casScreen").first();
  const [shotScreen, shotBar] = await Promise.all([grab(student, "lessons-2s", s2), grab(student, "lessons-2b", bar)]);
  await frame("lessons", 2, {
    caption: "Played on your own calculator",
    sub: "A lesson link opens in a player bar. Pause, step back or skip ahead.",
    body: win(shotScreen, { left: 40, top: 150, scale: 0.62 }) + win(shotBar, { right: 32, bottom: 40, scale: 0.98, z: 2, radius: 18 }),
  });
  await student.context().close();

  await frame("lessons", 3, {
    caption: "Tidy the steps, then send a link",
    sub: "Reorder, join or rewrite them. The whole lesson travels inside the link.",
    capW: 270,
    body: win(editor, { fit: [372, 34, 392, 432] }),
  });
};

// ————— snapshot —————

/** The card the panel made, as the PNG it would download (its blob), saved under name; sized so it's never laid larger than it is. */
async function snapCard(page, name) {
  const b64 = await page.evaluate(async () => {
    const img = document.querySelector('aside[aria-label="Snapshot"] img[alt^="The calculator screen"]');
    const buf = new Uint8Array(await (await fetch(img.src)).arrayBuffer());
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  const file = `${TMP}/${name}.png`;
  writeFileSync(file, Buffer.from(b64, "base64"));
  const bytes = readFileSync(file);
  const [w, h] = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  // CSS size such that its largest allowed scale (Z) lays one card pixel on one output pixel.
  return { file, w: w / (2 * Z), h: h / (2 * Z) };
}

/** Wait for the card in a look to be made (a new picture, not the one before). */
async function snapLook(page, panel, look, before) {
  if (look) await panel.getByRole("tab", { name: look }).click();
  await page.waitForFunction(
    ([was, l]) => {
      const img = document.querySelector('aside[aria-label="Snapshot"] img[alt^="The calculator screen"]');
      return img && img.src !== was && (!l || img.alt.includes(`on a ${l.toLowerCase()} card`)) && img.complete;
    },
    [before, look],
    { timeout: 20_000 },
  );
  await page.waitForTimeout(700);
  return page.evaluate(() => document.querySelector('aside[aria-label="Snapshot"] img[alt^="The calculator screen"]')?.src);
}

SHOTS.snapshot = async () => {
  const page = await open({ addons: ["ai", "snapshot"] });
  // A real document: answers and a graph worked out by the engine, saved so its title is clean.
  await tool(page, "new_document", { first_page: "calculator", name: "Quadratics" });
  await tool(page, "calculate", { entries: ["f(x):=x^2-5x+6", "solve(f(x)=0,x)", "d(f(x),x)", "∫(f(x),x,0,2)"] });
  await tool(page, "add_page", { app: "graphs" });
  await tool(page, "plot_function", { expression: "x^2-5x+6" });
  await tool(page, "plot_function", { expression: "2x-5" });
  await tool(page, "set_window", { xmin: -2, xmax: 7, ymin: -4, ymax: 8 }).catch(() => undefined);
  await tool(page, "save_document", { name: "Quadratics" });
  await still(page, 800);

  // The page as the student sees it, before the panel's shadow falls on it.
  const screen = page.locator(".aspect-4\\/3.bg-casScreen").first();
  const g1 = await grab(page, "snapshot-1a", await around(page, [screen, page.getByRole("group", { name: "Keypad" }).first()], 14));
  await openAddon(page, "snapshot");
  const panel = panelOf(page, "Snapshot");
  let src = await snapLook(page, panel, null, null);
  await still(page, 1200);

  // 1. The panel beside the page it took.
  const g2 = await grab(page, "snapshot-1b", panel);
  await frame("snapshot", 1, {
    caption: "Your screen, ready for a slide",
    sub: "The page on a card with its title, for a slide, a chat or a handout.",
    body: win(g1, { fit: [40, 150, 440, 320], left: 40 }) + win(g2, { right: 40, top: 112, scale: 0.92, z: 2 }),
  });

  // 2. The three looks, of the Calculator page.
  await tool(page, "select_page", { index: 0 });
  await tool(page, "save_document", {});
  await still(page, 800);
  await panel.getByRole("button", { name: "Take the screen again" }).click();
  src = await snapLook(page, panel, null, src);
  const dark = await snapCard(page, "snapshot-dark");
  src = await snapLook(page, panel, "Light", src);
  const light = await snapCard(page, "snapshot-light");
  src = await snapLook(page, panel, "Paper", src);
  const paper = await snapCard(page, "snapshot-paper");
  await frame("snapshot", 2, {
    caption: "Dark, light or paper",
    sub: "Three looks, each with a soft shadow round the screen.",
    body:
      win(dark, { left: 40, top: 170, scale: 0.64, radius: 0 }) +
      win(light, { left: 286, top: 200, scale: 0.64, radius: 0 }) +
      win(paper, { left: 532, top: 230, scale: 0.64, radius: 0 }),
  });

  // 3. One card at its own sharpness: the graph on paper.
  await tool(page, "select_page", { index: 1 });
  await tool(page, "save_document", {});
  await still(page, 800);
  await panel.getByRole("button", { name: "Take the screen again" }).click();
  src = await snapLook(page, panel, null, src);
  const big = await snapCard(page, "snapshot-big");
  await frame("snapshot", 3, {
    caption: "Sharp enough to print",
    sub: "Taken at the screen's own size, never scaled up.",
    body: win(big, { right: 40, top: 106, scale: 1.24, radius: 0 }),
  });
  await page.context().close();
};

// ————— read-aloud —————

/**
 * A stand-in for the browser's speech (Web Speech), for the picture only: two
 * voices, and an utterance that "finishes" after a moment until
 * window.__raHold sentences have gone, then stays speaking, silently, so the
 * panel shows the sentence it's on. Nothing is said aloud.
 */
const raSpeech = () => {
  const voices = [
    { voiceURI: "English (United Kingdom)", name: "English (United Kingdom)", lang: "en-GB", localService: true, default: true },
    { voiceURI: "English (Australia)", name: "English (Australia)", lang: "en-AU", localService: true, default: false },
  ];
  let timer;
  window.__raHold = 2;
  window.__raSpoken = 0;
  window.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
      this.rate = 1;
      this.volume = 1;
      this.voice = null;
    }
  };
  const synth = Object.assign(new EventTarget(), {
    speaking: false,
    paused: false,
    getVoices: () => voices,
    speak(u) {
      synth.speaking = true;
      const n = window.__raSpoken++;
      if (n < window.__raHold) timer = setTimeout(() => u.onend?.(), 120);
    },
    cancel() {
      clearTimeout(timer);
      synth.speaking = false;
    },
    pause() {
      synth.paused = true;
    },
    resume() {
      synth.paused = false;
    },
  });
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
};

SHOTS["read-aloud"] = async () => {
  const page = await open({ addons: ["ai", "read-aloud"], init: raSpeech, prefs: { readAloud: { rate: 1.1, voice: "English (United Kingdom)" } } });
  // Some working to hear, worked by the real engine, and a Notes page.
  await tool(page, "new_document", { first_page: "calculator", name: "Circles" });
  await tool(page, "calculate", { entries: ["π*5^2", "2*π*5", "√(3^2+4^2)", "factor(x^2-9)", "sin(π/6)"] });
  await tool(page, "add_page", { app: "notes" });
  await tool(page, "write_notes", {
    paragraphs: [
      "A circle's area is pi times its radius squared.",
      "With a radius of 5 cm, the area is [[π*5^2]] square centimetres.",
      "Doubling the radius makes the area four times as big.",
    ],
  });
  await tool(page, "select_page", { index: 0 });
  await tool(page, "save_document", { name: "Circles" });
  await page.evaluate(() => localStorage.setItem("axiom.addons", JSON.stringify(["read-aloud"])));
  await reload(page);
  await page.keyboard.press("3");
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);

  await openAddon(page, "read-aloud");
  const panel = panelOf(page, "Read Aloud");
  const screen = page.locator(".aspect-4\\/3.bg-casScreen").first();
  const play = () => panel.getByRole("button", { name: "Read it aloud" }).click();
  const readingAt = (n) => page.waitForFunction((n) => new RegExp(`Reading ${n} of`).test(document.querySelector('aside span[role="status"]')?.textContent ?? ""), n);
  /** The panel from the top of one thing to the foot of another, with its own margin round them. */
  const span = async (from, to, pad = 12) => {
    const p = await panel.boundingBox();
    const a = await from.boundingBox();
    const b = await to.boundingBox();
    return { x: p.x, y: a.y - pad, width: p.width, height: b.y + b.height + pad - (a.y - pad) };
  };
  const listBox = panel.locator("div.rounded-2xl").first();
  const status = panel.locator('span[role="status"]');

  // 1. The history, being read: the third sentence marked.
  await page.evaluate(() => ((window.__raHold = 2), (window.__raSpoken = 0)));
  await play();
  await readingAt(3);
  await still(page, 900);
  const calc = await grab(page, "read-aloud-1-screen", screen);
  let g = await grab(page, "read-aloud-1", await span(listBox, status));
  await frame("read-aloud", 1, {
    caption: "Hear your working, a line at a time",
    sub: "The sentence being read is marked, so you can follow along.",
    body: win(calc, { left: 40, top: 150, fit: [40, 150, 330, 300], z: 1 }) + win(g, { fit: [400, 124, 364, 350], z: 2 }),
  });
  await panel.getByRole("button", { name: "Stop" }).click();

  // 3. A Notes page, read at the student's own pace and voice.
  await screen.click();
  await page.keyboard.press("Control+ArrowRight");
  await page.waitForTimeout(800);
  await panel.getByRole("tab", { name: "Page" }).click();
  await page.evaluate(() => ((window.__raHold = 1), (window.__raSpoken = 0)));
  await play();
  await readingAt(2);
  await still(page, 900);
  g = await grab(page, "read-aloud-3", await span(panel.getByRole("tablist"), panel.locator('button[aria-haspopup="listbox"]')));
  const notes = await grab(page, "read-aloud-3-screen", screen);
  await frame("read-aloud", 3, {
    caption: "Your notes, at your pace",
    sub: "Pick the speed and any voice your device already has.",
    body: win(notes, { left: 40, top: 150, fit: [40, 150, 300, 300], z: 1 }) + win(g, { fit: [360, 124, 404, 360], z: 2 }),
  });
  await panel.getByRole("button", { name: "Stop" }).click();

  // 2. Back on 1.1, the entry line: the maths as typed (a fraction template), and the words a voice is given.
  await screen.click();
  await page.keyboard.press("Control+ArrowLeft");
  await page.waitForTimeout(800);
  await page.keyboard.type("solve(");
  await page.keyboard.press("Control+/");
  await page.keyboard.type("x");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.type("3");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("+1=5,x)");
  await panel.getByRole("tab", { name: "Entry" }).click();
  await still(page, 900);
  g = await grab(page, "read-aloud-2", await span(panel.getByRole("tablist"), listBox));
  await frame("read-aloud", 2, {
    caption: "Maths said in words",
    sub: "Fractions, powers and roots, spoken the way you'd say them.",
    body: win(g, { fit: [90, 136, 674, 330], left: 90 }),
  });
  await page.context().close();
};

// ————— handheld-extended —————

/**
 * The simulated CX II (features/cas/link/sim.ts, loaded by `?simcalc`) made to
 * look like a student's: its screen is a picture of Axiom's own (a real page,
 * worked by the real engine, taken at the handheld's 320 × 240 and sent as the
 * handheld sends its screen: RGB565, run-length coded as screenshot.ts reads
 * it), and its folders hold real .tns documents written by Axiom's own export,
 * their answers from the engine.
 */
async function hxDress(page) {
  await page.waitForFunction(() => window.__fakeCalc, null, { timeout: 30_000 });

  // Its screen: a Graphs page, at the handheld's own size.
  await tool(page, "new_document", { first_page: "graphs", name: "Cubic" });
  await tool(page, "plot_function", { expression: "x^3-4x" });
  await tool(page, "plot_function", { expression: "3x^2-4" });
  await tool(page, "set_window", { xmin: -4, xmax: 4, ymin: -6, ymax: 6 }).catch(() => undefined);
  await tool(page, "save_document", { name: "Cubic" });
  await still(page, 900);
  const shot = await page.locator(".aspect-4\\/3.bg-casScreen").first().screenshot({ animations: "disabled", caret: "hide" });
  await page.evaluate(async (b64) => {
    const im = new Image();
    im.src = `data:image/png;base64,${b64}`;
    await im.decode();
    const [w, h] = [320, 240];
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
    const x = c.getContext("2d");
    x.imageSmoothingQuality = "high";
    x.drawImage(im, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data;
    const px = new Uint16Array(w * h);
    for (let i = 0; i < px.length; i++) px[i] = ((d[i * 4] >> 3) << 11) | ((d[i * 4 + 1] >> 2) << 5) | (d[i * 4 + 2] >> 3);
    // Units of two pixels: a repeat is n ≥ 0 (n + 1 times, up to 128); a literal is n < 0 (−n + 1 units, up to 129).
    const units = px.length / 2;
    const same = (a, b) => px[2 * a] === px[2 * b] && px[2 * a + 1] === px[2 * b + 1];
    const unit = (u) => [px[2 * u] & 0xff, px[2 * u] >> 8, px[2 * u + 1] & 0xff, px[2 * u + 1] >> 8];
    const out = [];
    for (let i = 0; i < units; ) {
      let j = i + 1;
      while (j < units && j - i < 128 && same(i, j)) j++;
      if (j - i >= 2) {
        out.push(j - i - 1, ...unit(i));
        i = j;
        continue;
      }
      let k = i + 1;
      while (k < units && k - i < 129 && !(k + 1 < units && same(k, k + 1))) k++;
      if (k - i === 1) out.push(0, ...unit(i));
      else {
        out.push(-(k - i - 1) & 0xff);
        for (let u = i; u < k; u++) out.push(...unit(u));
      }
      i = k;
    }
    window.__fakeCalc.screen = { width: w, height: h, bpp: 16, encoded: Uint8Array.from(out) };
  }, shot.toString("base64"));

  // Its documents: each page's entries worked out by the engine, then written as a .tns.
  const docs = {
    "/Maths Methods/Calculus revision.tns": [["d(x^3*sin(x),x)", "∫(x*ℯ^(2x),x)", "limit((1-cos(x))/x^2,x,0)", "solve(3x^2-4=0,x)"], ["graphs"]],
    "/Maths Methods/Probability.tns": [["nCr(10,3)*0.4^3*0.6^7", "binomCdf(10,0.4,0,3)", "normCdf(-1,1,0,1)"]],
    "/Maths Methods/SAC 2 prep.tns": [["solve(2*sin(x)=1,x)|0≤x≤2π", "factor(x^3-7x+6)", "expand((2x-1)^4)"], ["notes"], ["graphs"]],
    "/Physics/Projectile motion.tns": [["solve(20t-4.9t^2=0,t)", "20*cos(35°)"], ["lists"], ["datastats"]],
    "/Homework 4.tns": [["solve(x^2-5x+6=0,x)", "factor(x^2-9)", "2/3+5/7"]],
  };
  const worked = {};
  await tool(page, "add_page", { app: "calculator" });
  for (const [path, [lines]] of Object.entries(docs)) {
    const out = JSON.parse(await tool(page, "calculate", { entries: lines }));
    worked[path] = out.map((e) => [e.input, e.output ?? e.error ?? ""]);
  }
  await page.evaluate(
    async ({ docs, worked }) => {
      const { newDocument, newPage } = await import("/features/cas/state/document.ts");
      const { exportTns } = await import("/features/cas/tns/export.ts");
      const { parse } = await import("/features/cas/math/ast.ts");
      const { astToRow, chars } = await import("/features/cas/math/tree.ts");
      const { DEFAULT_SETTINGS } = await import("/features/cas/engine/evaluate.ts");
      const row = (t) => {
        try {
          return astToRow(parse(t));
        } catch {
          return chars(t);
        }
      };
      const calc = window.__fakeCalc;
      calc.files.clear();
      calc.dirs.delete("/Examples");
      for (const [path, [, ...more]] of Object.entries(docs)) {
        const title = path.slice(path.lastIndexOf("/") + 1).replace(/\.tns$/, "");
        const doc = newDocument("calculator", title);
        const page = doc.pages[0];
        worked[path].forEach(([i, o], n) => page.history.push({ id: n + 1, input: row(i), inputText: i, output: row(o), outputText: o }));
        for (const [kind] of more) doc.pages.push(newPage(kind, 1));
        const dir = path.slice(0, path.lastIndexOf("/")) || "/";
        calc.dirs.add(dir);
        calc.files.set(path, exportTns(doc, DEFAULT_SETTINGS).bytes);
      }
    },
    { docs, worked },
  );

  // My Documents' copies of three of them, as opening them from the handheld leaves them: one the same
  // (same size, the handheld's date), one changed here since (newer, marked edited), the rest only on the handheld.
  await page.evaluate(async () => {
    const files = await import("/features/cas/files/store.ts");
    const calc = window.__fakeCalc;
    const at = (p) => `My Documents/Handheld${p}`;
    for (const same of ["/Maths Methods/Probability.tns", "/Homework 4.tns"]) {
      const b = calc.files.get(same);
      await files.put({ path: at(same), type: "file", bytes: b, size: b.length, modified: 1_700_000_000_000, calc: same });
    }
    const mine = "/Maths Methods/Calculus revision.tns";
    const m = calc.files.get(mine);
    await files.put({ path: at(mine), type: "file", bytes: m, edited: true, size: m.length, modified: Date.now() - 3_600_000, calc: mine });
  });
}

SHOTS["handheld-extended"] = async () => {
  const page = await open({ addons: ["ai", "handheld-extended"], path: "/?simcalc" });
  await hxDress(page);

  await openAddon(page, "handheld-extended");
  const panel = panelOf(page, "Handheld Extended");
  await panel.getByRole("button", { name: /Connect handheld/ }).click();
  await panel.getByRole("tab", { name: "Files" }).waitFor({ timeout: 30_000 });
  await panel.getByText("Maths Methods").first().waitFor({ timeout: 20_000 });
  await still(page, 1500);

  // 1. Its screen, live.
  await panel.getByRole("tab", { name: "Screen" }).click();
  await panel.getByRole("img", { name: "The handheld's screen" }).waitFor();
  await still(page, 2500);
  let g = await grab(page, "handheld-extended-1", panel);
  await frame("handheld-extended", 1, {
    caption: "Your handheld's screen, live",
    sub: "Save a frame, record a clip, or project it for the class.",
    capW: 280,
    body: win(g, { fit: [336, 34, 428, 470] }),
  });

  // 2. The files, folder by folder, with a look inside one before opening it.
  await panel.getByRole("tab", { name: "Files" }).click();
  await page.waitForTimeout(1000);
  await panel.getByText("Maths Methods").first().dblclick();
  await panel.getByText("SAC 2 prep.tns").first().waitFor();
  await page.waitForTimeout(600);
  const list = panel.getByRole("listbox");
  const row = panel.getByRole("option").filter({ hasText: "SAC 2 prep" }).first();
  await row.click();
  await still(page, 600);
  g = await grab(page, "handheld-extended-2a", await part(page, panel, { y1: (await list.boundingBox()).y + (await list.boundingBox()).height + 12 - (await panel.boundingBox()).y }));
  await row.hover();
  await row.getByRole("button", { name: /Look inside/ }).click();
  const look = page.getByRole("dialog", { name: "Look inside" });
  await look.getByText(/entries/).waitFor({ timeout: 20_000 });
  await still(page, 1000);
  // Its middle can fall between two pixels: a pixel in from its top and foot, no page shows at its edge.
  const g2 = await grab(page, "handheld-extended-2b", await part(page, look, { y0: 1, y1: -1 }));
  void list;
  await frame("handheld-extended", 2, {
    caption: "See inside a document before you open it",
    sub: "Its pages and first entries, read straight off the cable.",
    body: win(g, { left: 40, top: 142, scale: 0.86 }) + win(g2, { right: 40, bottom: 20, scale: 0.94, z: 2, radius: 24 }),
  });
  await look.getByRole("button", { name: "Close", exact: true }).click();
  await page.waitForTimeout(500);

  // 3. The copies on both sides, and what would make them agree.
  await panel.getByRole("tab", { name: "Sync" }).click();
  await panel.getByText(/Newer here|Newer on the handheld|The same on both/).first().waitFor({ timeout: 20_000 });
  await still(page, 1200);
  g = await grab(page, "handheld-extended-3", await part(page, panel, { y0: (await panel.getByRole("tablist").boundingBox()).y - 10 - (await panel.boundingBox()).y }));
  await frame("handheld-extended", 3, {
    caption: "Both sides kept in step",
    sub: "A dry run first, then one button moves only what changed.",
    capW: 270,
    body: win(g, { fit: [346, 34, 418, 466] }),
  });
  await page.context().close();
};

// ————— Run —————

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SHOTS);
const done = [];
let failed = 0;
for (const id of ids) {
  if (!SHOTS[id]) {
    console.error(`No shots for ${id}. Known: ${Object.keys(SHOTS).join(", ")}`);
    failed++;
    continue;
  }
  console.log(id);
  rmSync(`${TMP}/out/${id}`, { recursive: true, force: true });
  // One add-on going wrong leaves the others' pictures, and its own old ones, as they are.
  try {
    await SHOTS[id]();
    done.push(id);
  } catch (e) {
    console.error(`  ${id} not written: ${e.message.split("\n")[0]}`);
    failed++;
  }
}
await browser.close();

// Only now into the repo, all at once, replacing what was there (SHOTS_DRY=1 leaves them in TMP to look at).
for (const id of process.env.SHOTS_DRY ? [] : done) {
  const from = `${TMP}/out/${id}`;
  const to = `features/cas/addons/${id}/screenshots`;
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(to)) if (/^\d+\.(png|webp)$/.test(f)) rmSync(`${to}/${f}`);
  for (const f of readdirSync(from)) writeFileSync(`${to}/${f}`, readFileSync(`${from}/${f}`));
  console.log(`wrote ${to}/`);
}
process.exit(failed ? 1 : 0);
