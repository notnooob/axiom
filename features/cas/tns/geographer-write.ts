// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A Graphs page written as TI.GeoGrapher, the handheld's Graphs & Geometry
 * card: the reverse of geographer.ts. Only what the handheld needs to open
 * the page and what carries the student's work is written; the handheld
 * fills in the rest (where each label sits, its own tick spacing) as it
 * draws the page.
 *
 * What the card holds (checked on a real CX II CAS, which opens these files):
 *   - <gg:objs>: objects, each <gg:type><gg:id>n</gg:id><gg:par>a b </gg:par><gg:how/>fields</gg:type>.
 *     Every parent id in <gg:par> is followed by a space, the last one too:
 *     without it the handheld doesn't find the parent and the graph isn't drawn.
 *   - the axes system (the window), its two axes, the grid, the four end
 *     values and the two tick numbers (a number whose text the handheld writes
 *     itself), then the curves, each an expression and the graph drawn from it
 *     (with the axes system as its first parent).
 *   - sliders as widgets after the figure.
 *   - a scale typed in Window Settings (timu/tivu), View ▸ Hide Axes (the axes
 *     system's asho) and Hide Axes End Values (its aalh) on the axes system.
 *   - expressions in the handheld's own characters, a domain as piecewise (tiExpression).
 *   Page positions are centimetres, y up; the window's surface is 32 by 21⅓ cm.
 *
 * For the other writers of this card (Geometry): `GgObjects` (the object
 * list), `axesObjects` (the window and its decoration), `geoGrapherCard` (the
 * card and widget around them), `ggNum`, `ggColour`, `pageSurface` and
 * `toPage`.
 */
import { windowNumber, type GraphWindow } from "../graphs/model";
import type { GraphsPage, Slider } from "../state/document";
import { TI_E, toTiChars } from "./ti-text";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * A number as the card writes it: up to 13 decimal places, − (U+2212) for a
 * minus sign, and the handheld's own E for a power of ten (1E−13): with a
 * plain E it reads 1E-13 as 0 and a window that small falls back to the
 * standard one (checked on a real CX II CAS).
 */
export const ggNum = (v: number) => windowNumber(v).replace(/-/g, "−").replace(/E/g, TI_E);

/**
 * A colour as the card's alco/acol: 0xRRGGBB with the lowest bit of red
 * flipped (blue is 65791, red 16646144, black 65536 on a real CX II CAS).
 */
export function ggColour(hex: string): number {
  const v = parseInt(hex.replace(/^#/, ""), 16);
  return Number.isFinite(v) ? (v ^ 0x010000) >>> 0 : 0x010000;
}

/** The handheld's own colours for Axiom's named ones (its Colour list has no purple or teal: the nearest). */
const TI_COLOURS: Record<string, string> = {
  Blue: "#0000ff",
  Red: "#ff0000",
  Green: "#008000",
  Orange: "#ff9933",
  Purple: "#ff00ff",
  Teal: "#3399ff",
  Black: "#000000",
};
/** The curve colours a page takes in turn when none is chosen (graphs-app.tsx's CURVE, by name). */
const AUTO = ["Blue", "Red", "Green", "Orange", "Purple", "Teal"];
const autoColour = (n: number) => TI_COLOURS[AUTO[(((n - 1) % AUTO.length) + AUTO.length) % AUTO.length]!]!;
const colourOf = (chosen: string | undefined, n: number) =>
  ggColour(chosen && chosen !== "Auto" ? (TI_COLOURS[chosen] ?? (chosen.startsWith("#") ? chosen : autoColour(n))) : autoColour(n));

/** Where the window's surface sits on a full page (cm): x, y its bottom-left corner. */
export const pageSurface = { x: 34.0125786163522, y: 38.6415094339623, w: 32, h: 21.3333333333333 };
/** The top-left corner of what the screen shows of the page (cm), as the handheld writes it for a new page. */
export const pageView = { x: 34.0125786163522, y: 59.874213836478 };

/** A point of the graph (window units) on the page (cm). */
export function toPage(w: GraphWindow, p: { x: number; y: number }): { x: number; y: number } {
  return {
    x: pageSurface.x + ((p.x - w.xmin) / (w.xmax - w.xmin)) * pageSurface.w,
    y: pageSurface.y + ((p.y - w.ymin) / (w.ymax - w.ymin)) * pageSurface.h,
  };
}

/** The card's object list: ids from 1 in the order objects are added, as the handheld numbers them. */
export class GgObjects {
  private parts: string[] = [];
  private id = 0;
  /**
   * One object: its element (point, graph …), the empty element naming how it's
   * built (point_, graph_e …, or with content such as <gg:step>…), its parents
   * and its fields in order. Returns its id.
   */
  add(type: string, how: string | [string, string], par: number[], fields: [string, string | number][] = []): number {
    const id = ++this.id;
    const [name, inner] = typeof how === "string" ? [how, ""] : how;
    const parXml = par.length ? `<gg:par>${par.map((p) => `${p} `).join("")}</gg:par>` : "";
    const f = fields.map(([k, v]) => `<gg:${k}>${typeof v === "number" ? v : esc(v)}</gg:${k}>`).join("");
    this.parts.push(`<gg:${type}><gg:id>${id}</gg:id>${parXml}<gg:${name}>${inner}</gg:${name}>${f}</gg:${type}>`);
    return id;
  }
  xml(): string {
    return `<gg:objs>${this.parts.join("")}</gg:objs>`;
  }
}

/** A text the handheld lays out itself: six numbers of formatting, then the words. */
const chrs = (format: string, text: string) => `${format} ${text}\n`;

/**
 * A rough width (cm) for a text of the handheld's 11-point font. The handheld
 * keeps a text box's top-left corner and measures its width again as it
 * saves (checked on a real CX II CAS), so the writer and the reader both
 * place a box by this same width, and a page that goes to the handheld and
 * back keeps its texts where they were.
 */
export function textWidth(s: string): number {
  let px = 2;
  for (const c of s) px += TEXT_PX[c] ?? (/[A-Z]/.test(c) ? 10 : 8);
  return (px * 16) / 159;
}
/** Widths in the font's pixels (159 to 16 cm) of the characters whose width isn't 8, read off boxes a real CX II CAS measured. */
const TEXT_PX: Record<string, number> = {
  ".": 4, ",": 4, " ": 4, "(": 5, ")": 5, "²": 5, "°": 6, "=": 9, "+": 9,
  f: 5, i: 4, j: 4, l: 4, t: 4, r: 6, s: 6, c: 7, e: 7, k: 7, v: 7, x: 7, y: 7, m: 11,
  A: 9, B: 9, E: 9, F: 9, P: 9, R: 9, X: 9, S: 8, Y: 8, D: 11, Q: 11, M: 13,
};

/**
 * A function's label as the handheld writes it, "f1(x)=x^2": its name and the
 * expression it keeps, so a domain is in it as piecewise, as it is when one is
 * typed on the handheld (checked on a real CX II CAS).
 */
const functionLabel = (n: number, expr: string) => `f${n}(x)=${expr}`;

/** Where a top-level | (with) is in an expression, outside every bracket, or -1. */
function topBar(s: string): number {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    else if (c === "|" && depth === 0) return i;
  }
  return -1;
}

/**
 * A chained comparison (a≤x≤b, 4>x>−1) as a≤x and x≤b: the handheld's
 * conditions take one comparison at a time. Each part between and, or and
 * xor is looked at alone (and binds tighter than or, so x<−1 or 1<x<3 keeps
 * its meaning), and only a real chain, both signs pointing the same way, is
 * split.
 */
export const unchain = (cond: string) =>
  cond
    .trim()
    .split(/(\s+(?:and|or|xor)\s+)/)
    .map((part, i) => {
      if (i % 2) return part;
      const m = /^([^<≤>≥=≠]+)([<≤>≥])([^<≤>≥=≠]+)([<≤>≥])([^<≤>≥=≠]+)$/.exec(part.trim());
      const up = (op: string) => op === "<" || op === "≤";
      return m && up(m[2]!) === up(m[4]!) ? `${m[1]!.trim()}${m[2]}${m[3]!.trim()} and ${m[3]!.trim()}${m[4]}${m[5]!.trim()}` : part.trim();
    })
    .join("");

/**
 * A curve's expression as the handheld keeps it, in the card and in the
 * problem's variables. Its own characters (ti-text.ts): ℯ and 𝑖 are private-use
 * ones there (a box, and no graph, otherwise), as are x̄, ₙ and the derivative. A domain written after |
 * (x^2|x≤2), and a Set Conditions condition, become piecewise(expr,cond),
 * which is how the handheld stores a restricted graph: a | condition in the
 * card is ignored when it draws (both checked on a real CX II CAS). A | that
 * only substitutes (|k=2) is left as it is.
 */
export function tiExpression(text: string, condition?: string): string {
  let expr = text;
  const conds: string[] = [];
  const bar = topBar(expr);
  if (bar >= 0 && /[<>≤≥≠]/.test(expr.slice(bar + 1))) {
    conds.push(expr.slice(bar + 1));
    expr = expr.slice(0, bar);
  }
  if (condition?.trim()) conds.push(condition.trim());
  // Two conditions (a | domain and Set Conditions) both hold; one with an or in it keeps its own brackets.
  const both = conds.map(unchain).map((c) => (conds.length > 1 && /\s(?:or|xor)\s/.test(c) ? `(${c})` : c));
  const out = conds.length ? `piecewise(${expr},${both.join(" and ")})` : expr;
  return toTiChars(out);
}

/**
 * The lists written out in an expression ({1,2,3}), outside strings and not
 * inside another list: where each starts and ends, and its elements.
 */
function listLiterals(s: string): { start: number; end: number; items: string[] }[] {
  const out: { start: number; end: number; items: string[] }[] = [];
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '"') quoted = !quoted;
    if (quoted || s[i] !== "{") continue;
    const items: string[] = [];
    let depth = 0;
    let from = i + 1;
    let j = i;
    for (; j < s.length; j++) {
      const c = s[j]!;
      if ("([{".includes(c)) depth++;
      else if (")]}".includes(c)) depth--;
      if (depth === 1 && c === ",") {
        items.push(s.slice(from, j).trim());
        from = j + 1;
      }
      if (depth === 0) break;
    }
    if (j >= s.length) break;
    items.push(s.slice(from, j).trim());
    out.push({ start: i, end: j + 1, items });
    i = j;
  }
  return out;
}

/**
 * A function giving a list, one expression per element (a*x+{1,2,3} is
 * a*x+1, a*x+2, a*x+3; two lists go element by element), or null when it
 * holds no list written out. A list kept in a variable isn't seen here.
 */
export function familyMembers(text: string): string[] | null {
  const lists = listLiterals(text).filter((l) => l.items.length && l.items.every(Boolean));
  if (!lists.length) return null;
  const n = Math.min(...lists.map((l) => l.items.length));
  return Array.from({ length: n }, (_, k) => {
    let out = "";
    let at = 0;
    for (const l of lists) {
      const item = l.items[k]!;
      out += text.slice(at, l.start) + (/^[\w.]+$/u.test(item) ? item : `(${item})`);
      at = l.end;
    }
    return out + text.slice(at);
  });
}

export type AxesOptions = {
  /** 1 on a plane Geometry page, 0 on Graphs. */
  fsmo?: 0 | 1;
  axes?: boolean;
  grid?: "none" | "dot" | "line";
  endValues?: boolean;
};

/**
 * The window and what's drawn with it: the axes system (id 1, every graph's
 * first parent), its x and y axes with their names, the grid, the four end
 * values and the two tick numbers. The handheld writes each number's text and
 * places it; here they're left empty.
 */
export function axesObjects(objs: GgObjects, w: GraphWindow, o: AxesOptions = {}): number {
  const shown = o.axes !== false ? 1 : 0;
  const sys = objs.add("axes_system", "axes", [], [
    ["umin", ggNum(w.xmin)],
    ["umax", ggNum(w.xmax)],
    ["vmin", ggNum(w.ymin)],
    ["vmax", ggNum(w.ymax)],
    ["srfx", ggNum(pageSurface.x)],
    ["srfy", ggNum(pageSurface.y)],
    ["srfw", ggNum(pageSurface.w)],
    ["srfh", ggNum(pageSurface.h)],
    ["fsmo", o.fsmo ?? 0],
    // A scale typed in Window Settings: timu 1 and its value; Auto is timu 0 and −1, and the handheld picks it.
    ["timu", w.fixed?.x ? 1 : 0],
    ["timv", w.fixed?.y ? 1 : 0],
    ["tivu", ggNum(w.fixed?.x ? w.xscl : -1)],
    ["tivv", ggNum(w.fixed?.y ? w.yscl : -1)],
    // View ▸ Hide Axes hides the axes system itself; its curves still draw (checked on a real CX II CAS).
    ["asho", shown],
    // View ▸ Hide Axes End Values: the axes system's aalh, not the numbers' own asho (checked on a real CX II CAS).
    ["aalh", o.endValues === false ? 1 : 0],
  ]);
  const label = (axis: number, t: number, name: string) =>
    objs.add("label", ["lbl_a", `<gg:t>${t}</gg:t><gg:dx>0</gg:dx><gg:dy>0</gg:dy>`], [axis], [
      ["chrs", chrs("1 1 3 0 0 0", name)],
      ["deta", 0],
      ["atta", 1],
      ["atco", 1],
      ["afon", 1],
      ["asho", shown],
    ]);
  // Where the handheld puts the axes' names: near the right end of x, the top of y.
  label(objs.add("axis", "xaxis", [sys], [["asho", shown]]), 0.85, "x");
  label(objs.add("axis", "yaxis", [sys], [["asho", shown]]), 0.105, "y");
  // agst: 1 a dot grid, 2 a lined grid; without its colour and pen the handheld doesn't draw it.
  const grid = o.grid && o.grid !== "none" ? 1 : 0;
  objs.add("grid", "grid_as", [sys], [
    ["acol", 0xe8e8e8],
    ["agst", o.grid === "line" ? 2 : 1],
    ["apth", 0],
    ["aptx", 4],
    ["apst", 0],
    ["asho", grid],
    ["stat", grid ? 0 : 16],
  ]);
  const numberText = (num: number, visible: number, label: string) =>
    objs.add("text", ["text_", "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0</gg:t>"], [num], [
      ["chrs", chrs("1 1 1 0 0 1", label)],
      ["deta", 1],
      ["atta", 1],
      ["atco", 1],
      ["afon", 1],
      ["asho", visible],
    ]);
  /**
   * typed: an end kept as typed (2*π), in tge, and as its label's text, as the
   * handheld writes Zoom – Trig's (checked on a real CX II CAS). Any other
   * label is left empty: the handheld writes the number itself as it draws.
   */
  const number = (how: string, ty: number, v: number, visible: number, extra = "", typed = "") =>
    numberText(
      objs.add("number", [how, `<gg:ty>${ty}</gg:ty>${extra}`], [sys], [
        ["num", ggNum(v)],
        ["cpr", 1],
        ["apre", 2],
        ["asho", visible],
        ...(typed ? ([["tge", typed]] as [string, string][]) : []),
        ["anfc", 1],
      ]),
      visible,
      typed,
    );
  const typedEnd = (k: "xmin" | "xmax" | "ymin" | "ymax") => {
    const t = w.text?.[k];
    return t && t.v === w[k] ? toTiChars(t.s.trim()).replace(/-/g, "−") : "";
  };
  // The end values: ty 0 the right, 1 the left, 2 the top, 3 the bottom.
  number("axisval", 0, w.xmax, shown, "", typedEnd("xmax"));
  number("axisval", 1, w.xmin, shown, "", typedEnd("xmin"));
  number("axisval", 2, w.ymax, shown, "", typedEnd("ymax"));
  number("axisval", 3, w.ymin, shown, "", typedEnd("ymin"));
  // The first tick's number on each axis.
  number("axistic", 0, w.xscl, shown, `<gg:eh>${w.fixed?.x ? ggNum(w.xscl) : ""}</gg:eh>`);
  number("axistic", 1, w.yscl, shown, `<gg:eh>${w.fixed?.y ? ggNum(w.yscl) : ""}</gg:eh>`);
  return sys;
}

/** The card around a figure: one TI.GeoGrapher widget; `widgets` follow the figure (sliders). */
export function geoGrapherCard(objs: GgObjects, widgets = ""): string {
  // The page is 100 cm square; the screen shows the part whose top-left corner is (vpx, vpy).
  // Without it the handheld shows another part, and free points and texts land away from the axes.
  const view = `<gg:w>100</gg:w><gg:h>100</gg:h><gg:vpx>${ggNum(pageView.x)}</gg:vpx><gg:vpy>${ggNum(pageView.y)}</gg:vpy>`;
  return (
    '<card clay="0" h1="10000" h2="10000" w1="10000" w2="10000"><isDummyCard>0</isDummyCard><flag>0</flag>' +
    '<wdgt xmlns:gg="urn:TI.GeoGrapher" type="TI.GeoGrapher" ver="1.0"><gg:mFlags>0</gg:mFlags><gg:value>1</gg:value>' +
    `<gg:fig><gg:ver>10</gg:ver>${objs.xml()}${view}</gg:fig>${widgets}</wdgt></card>`
  );
}

/**
 * Line Weight and Line Style as the card's apth and apst. The handheld's own
 * default weight is thin (0), but Axiom draws a function with no weight set
 * at medium, so that's what it's written as: the handheld shows it as Axiom did.
 */
const WEIGHT: Record<string, number> = { Thin: 0, Medium: 1, Thick: 2 };
const STYLE: Record<string, number> = { Continuous: 0, Dotted: 1, Dashed: 2 };

/** A slider as the handheld's Slider widget; at is a fraction of the graph's width and height (318 by 212 of its pixels). */
function sliderXml(s: Slider, index: number): string {
  // Without a place of its own it takes the next one down the left, as sliders.tsx places it.
  const at = s.at ?? { x: 0.09 + Math.floor(index / 3) * 0.3, y: 0.25 + (index % 3) * 0.27 };
  const digits = Number(/(\d+)/.exec(s.digits ?? "")?.[1] ?? 3);
  const f: [string, string | number][] = [
    ["SliderVersion", "3.0"],
    ["SliderName", s.name],
    ["SliderX", Math.round(at.x * 318)],
    ["SliderY", Math.round(at.y * 212)],
    ["SliderOrientation", s.vertical ? 1 : 0],
    ["SliderAnimate", s.animating ? 1 : 0],
    ["SliderShowVar", s.hideName ? 0 : 1],
    ["SliderShowScale", s.hideScale ? 0 : 1],
    ["SliderDisplayDigits", 1],
    ["SliderNumberDigits", digits],
    ["SliderValue", windowNumber(s.value)],
    ["SliderMin", windowNumber(s.min)],
    ["SliderMax", windowNumber(s.max)],
    // 0 is Auto (a tenth of the range).
    ["SliderStep", s.step === "auto" ? 0 : windowNumber(s.step)],
    ["SliderRatioX", at.x.toFixed(6)],
    ["SliderRatioY", at.y.toFixed(6)],
    ["SliderMinimized", s.minimized ? 1 : 0],
  ];
  return `<gg:wdgt type="Slider" ver="2.0">${f.map(([k, v]) => `<gg:${k}>${typeof v === "number" ? v : esc(v)}</gg:${k}>`).join("")}</gg:wdgt>`;
}

/**
 * What a page holds that the card can't carry as it is, one entry per object,
 * for the student's message (export.ts's droppedMessage): left out of the file
 * (a differential equation, a slider on a Geometry page …), or written as it
 * stands without what makes it follow its parents (a measurement transfer).
 */
export type UnwrittenKind = "de" | "sequence" | "surface" | "customPlot" | "drawing" | "coords" | "slider" | "transfer" | "pointon" | "dangle" | "cond" | "picture";

/** What a Graphs page holds that the card can't carry yet, one entry per object. */
export function graphsUnwritten(p: GraphsPage): UnwrittenKind[] {
  const n = (k: UnwrittenKind, count: number): UnwrittenKind[] => Array<UnwrittenKind>(count).fill(k);
  return [
    ...n("de", p.des?.length ?? 0),
    ...n("sequence", p.sequences?.length ?? 0),
    ...n("customPlot", p.customPlots?.length ?? 0),
    ...n("surface", (p.surfaces?.length ?? 0) + (p.psurfaces?.length ?? 0)),
    ...n("drawing", (p.geo?.objects ?? []).filter((o) => o.kind !== "point").length),
    // A picture that came in with the file: an unedited page writes its card back with it.
    ...n("picture", p.image ? 1 : 0),
  ];
}

/**
 * A Graphs page as a TI.GeoGrapher card: the window, axes and grid; the
 * functions (f1 …), relations (rel1 …), parametric (x1, y1 …) and polar (r1 …)
 * curves and scatter plots (s1 …), shown or hidden, each in its colour; free
 * points; texts; and sliders. Differential equations, sequences, 3D graphs
 * and constructions other than free points aren't written yet (graphsUnwritten).
 */
export function graphsCard(p: GraphsPage): string {
  const w = p.window;
  const objs = new GgObjects();
  const sys = axesObjects(objs, w, { axes: p.axes, grid: p.grid, endValues: !p.hideEndValues });
  const nF = p.functions.length;
  const nR = p.relations?.length ?? 0;

  // An expression the curves are drawn from: its text, its variables and its name (f1, rel1, x1 …).
  const expression = (text: string, prms: string, lbl: string, colour: number, rhs = text, xtpe = prms ? 1 : 0) =>
    objs.add("expression", "r_expr", [], [
      ["expr", text],
      ["prms", prms],
      ["xtpe", xtpe],
      ["acol", colour],
      ["relv", rhs],
      ["lbl", lbl],
    ]);
  const look = (attrs: { weight?: string; style?: string } | undefined): [string, number][] => [
    ["apst", STYLE[attrs?.style ?? ""] ?? 0],
    ["apth", WEIGHT[attrs?.weight ?? ""] ?? 1],
  ];

  for (const f of [...p.functions].sort((a, b) => a.n - b.n)) {
    const colour = colourOf(f.attrs?.colour, f.n);
    const text = tiExpression(f.text, f.condition?.text);
    const members = familyMembers(text);
    if (members) {
      // A function giving a list (a*x+{1,2,3}) is a family of graphs, one per element: the
      // expression, the family (its parents the expression, then the axes) and each member,
      // f4_1, f4_2 …, as the handheld writes it (checked on a real CX II CAS).
      const e = expression(text, "x", `f${f.n}`, colour, text, 0);
      const family = objs.add("funcfamily", "foc", [e, sys]);
      members.forEach((m, i) =>
        objs.add("graph", ["obj_seq", `<gg:i>${i}</gg:i>`], [family], [
          ["expr", m],
          ["pref", `f${f.n}_${i + 1}`],
          ["type", 0],
          ["alco", colour],
          ...look(f.attrs),
          ["asho", f.hidden ? 0 : 1],
        ]),
      );
      continue;
    }
    const e = expression(text, "x", `f${f.n}`, colour);
    const graph = objs.add("graph", "graph_e", [sys, e], [
      ["expr", text],
      ["pref", `f${f.n}(x)`],
      ["type", 0],
      ["alco", colour],
      ...look(f.attrs),
      ["asho", f.hidden ? 0 : 1],
      // alas 2: the label shows the whole function, f1(x)=x², not only f1.
      ["alas", 2],
    ]);
    // The "f1(x)=x^2" beside the curve is an object of its own, its parent the graph:
    // without it the handheld draws the curve with no label, and without alas 2 the
    // label is only "f1" (both checked on a real CX II CAS).
    objs.add("label", ["lbl_g", "<gg:t>2</gg:t><gg:dx>0</gg:dx><gg:dy>−0.5</gg:dy><gg:pset>0</gg:pset><gg:eqnm>0</gg:eqnm>"], [graph], [
      ["chrs", chrs("1 1 3 0 0 0", functionLabel(f.n, text))],
      ["deta", 1],
      ["atta", 1],
      ["atco", colour],
      ["afon", 0],
      ["asho", f.hidden ? 0 : 1],
    ]);
  }

  for (const r of [...(p.relations ?? [])].sort((a, b) => a.n - b.n)) {
    const colour = colourOf(r.colour, nF + r.n);
    // The side after the relation sign: how the handheld keeps a relation it has solved for y.
    const text = tiExpression(r.text);
    const rhs = text.split(/[=<>≤≥≠]/).slice(1).join("") || text;
    const e = expression(text, "x,y", `rel${r.n}`, colour, rhs);
    objs.add("graph_r", "graph_rg", [sys, e], [
      ["rllb", `rel${r.n}`],
      ["rlst", text],
      ["expr", rhs],
      ["type", 2],
      ["alco", colour],
      ["afco", colour],
      ["asho", r.hidden ? 0 : 1],
    ]);
  }

  // Polar curves are numbered apart from parametric ones (x1 and r1 both), and take the colours after theirs, as the page draws them.
  const nP = (p.parametrics ?? []).filter((c) => !c.polar).length;
  for (const c of [...(p.parametrics ?? [])].sort((a, b) => a.n - b.n)) {
    const colour = colourOf(c.colour, nF + nR + (c.polar ? nP : 0) + c.n);
    const range = `<gg:step>${ggNum(c.tstep)}</gg:step><gg:tmin>${ggNum(c.tmin)}</gg:tmin><gg:tmax>${ggNum(c.tmax)}</gg:tmax>`;
    if (c.polar) {
      const r = tiExpression(c.x);
      const e = expression(r, "θ", `r${c.n}`, colour);
      objs.add("graphpol", ["graphpol_e", range], [sys, e], [
        ["exp", r],
        ["pre", `r${c.n}`],
        ["pvar", "θ"],
        ["alco", colour],
        ["asho", c.hidden ? 0 : 1],
      ]);
      continue;
    }
    const [x, y] = [tiExpression(c.x), tiExpression(c.y)];
    const ex = expression(x, "t", `x${c.n}`, colour);
    const ey = expression(y, "t", `y${c.n}`, colour);
    const pair = objs.add("systexpression", "r_systexpr", [ex, ey]);
    objs.add("graphp", ["graphp_e", range], [sys, pair], [
      ["expu", x],
      ["expv", y],
      ["preu", `x${c.n}`],
      ["prev", `y${c.n}`],
      ["pvar", "t"],
      ["alco", colour],
      ["asho", c.hidden ? 0 : 1],
    ]);
  }

  for (const s of [...(p.scatters ?? [])].sort((a, b) => a.n - b.n)) {
    const colour = colourOf(undefined, s.n);
    const ex = expression(s.x, "", s.x, ggColour("#000000"));
    const ey = expression(s.y, "", s.y, ggColour("#000000"));
    const pair = objs.add("systexpression", "r_systexpr", [ex, ey], [["lbl", `s${s.n}`]]);
    // A scatter plot's parents are the pair of lists, then the axes.
    objs.add("scatter_plot", ["scat_s", "<gg:z>0</gg:z>"], [pair, sys], [
      ["acol", colour],
      ["asho", s.hidden ? 0 : 1],
    ]);
  }

  for (const o of p.geo?.objects ?? []) {
    if (o.kind !== "point") continue;
    const at = toPage(w, o);
    objs.add("point", "point_", [], [
      ["x", ggNum(at.x)],
      ["y", ggNum(at.y)],
      ["acol", ggColour("#000000")],
      ["asho", o.hidden ? 0 : 1],
      ["lbl", o.label ?? ""],
    ]);
  }

  for (const t of p.texts ?? []) {
    const at = toPage(w, t);
    objs.add("text", ["text_", "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0</gg:t>"], [], [
      ["chrs", chrs("1 1 1 0 0 0", t.text)],
      ["deta", 0],
      ["atta", 0],
      ["x", ggNum(at.x)],
      ["y", ggNum(at.y)],
      ["atco", 1],
      ["afon", 1],
      ["asho", 1],
    ]);
  }

  return geoGrapherCard(objs, (p.sliders ?? []).map(sliderXml).join(""));
}

/**
 * The page's curves and sliders as the problem's variables (TI's <sym> entries), as
 * the handheld keeps them: functions (t 6) f1(x), rel1(x,y), x1(t) and y1(t), r1(θ),
 * and each slider's variable (t 3) at its value.
 */
export function graphsSym(p: GraphsPage): { t: 3 | 6; name: string; params?: string; value: string; c?: number }[] {
  const out: { t: 3 | 6; name: string; params?: string; value: string; c?: number }[] = [];
  // Each curve's colour goes with it as plain 0xRRGGBB (the entry's c): the handheld draws a
  // function from its entry's colour, black for 0 (checked on a real CX II CAS: f1 is c 255, blue).
  const rgb = (cardColour: number) => (cardColour ^ 0x010000) >>> 0;
  const nF = p.functions.length;
  const nR = p.relations?.length ?? 0;
  const nP = (p.parametrics ?? []).filter((c) => !c.polar).length;
  for (const f of p.functions) out.push({ t: 6, name: `f${f.n}`, params: "x", value: tiExpression(f.text, f.condition?.text), c: rgb(colourOf(f.attrs?.colour, f.n)) });
  for (const r of p.relations ?? []) out.push({ t: 6, name: `rel${r.n}`, params: "x,y", value: tiExpression(r.text), c: rgb(colourOf(r.colour, nF + r.n)) });
  for (const c of p.parametrics ?? []) {
    const k = rgb(colourOf(c.colour, nF + nR + (c.polar ? nP : 0) + c.n));
    if (c.polar) out.push({ t: 6, name: `r${c.n}`, params: "θ", value: tiExpression(c.x), c: k });
    else out.push({ t: 6, name: `x${c.n}`, params: "t", value: tiExpression(c.x), c: k }, { t: 6, name: `y${c.n}`, params: "t", value: tiExpression(c.y), c: k });
  }
  for (const s of p.sliders ?? []) out.push({ t: 3, name: s.name, value: ggNum(s.value) });
  return out;
}
