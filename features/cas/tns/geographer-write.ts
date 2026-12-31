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
import { planeFigures, resolve, type GeoObj } from "../geometry/model";
import { evalNumber, freeNames } from "../geometry/numeric";
import { autoColour } from "../graphs/colours";
import { conditionNames } from "../graphs/conditions";
import { memberFn, FAMILY_SIZE, membersOf } from "../graphs/family";
import { framedWindow, windowNumber, type GraphWindow } from "../graphs/model";
import type { AxisPart } from "../graphs/targets";
import { bin, mapAst, num, parse, type Ast } from "../math/ast";
import { print } from "../math/print";
import { DE_DEFAULTS, PLANE_FRAME, PLANE_VIEW, showsPlane, type CustomPlot, type DESettings, type GeometryPage, type GraphDE, type GraphSequence, type GraphsPage, type Slider } from "../state/document";
import type { SymVar } from "./sym";
import { SOLUTION_LOOK } from "./geographer";
import { geometrySym, geometryUnwritten, graphConstruction } from "./geometry-write";
import { objects3d, shaded, sym3d, unwritten3d } from "./graph3d";
import { markObjects, marksUnwritten } from "./marks";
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
  Brown: "#993300",
};
/** A graph's colour, its own or the one the page draws it in, in the handheld's own shade: a curve in any other turns black there once a slider redraws it (checked on a real CX II CAS). */
const colourOf = (p: GraphsPage, kind: Parameters<typeof autoColour>[1], n: number, chosen?: string) =>
  ggColour(shaded((chosen && (TI_COLOURS[chosen] ?? (chosen.startsWith("#") ? chosen : undefined))) || TI_COLOURS[autoColour(p, kind, n)]!));

/** The same colour as a variable's c: 0xRRGGBB, one less red than on the card (255 is its 254), as the handheld has its own brown and dark grey. */
const rgb = (card: number) => (card >>> 16 === 0xfe ? card + 0x010000 : card - 0x010000);

/** Where the window's surface sits on a full page (cm): x, y its bottom-left corner. */
export const pageSurface = { x: 34.0125786163522, y: 38.6415094339623, w: 32, h: 21.3333333333333 };
/** The top-left corner of what the screen shows of the page (cm), as the handheld writes it for a new page. */
export const pageView = { x: 34.0125786163522, y: 59.874213836478 };

/** Where a Graphs page's plane is measured from: the middle of what a new page shows. */
export const planeOrigin = { x: pageView.x + 16, y: pageView.y - 32 / 3 };
/** Where a page's window is on the page (cm): all of what's in view, or in Plane Geometry the analytic window's frame. */
function surfaceOf(p: GraphsPage): typeof pageSurface {
  if (p.view === "plane") {
    const { xmin, xmax, ymin, ymax } = p.plane?.frame ?? PLANE_FRAME;
    return { x: planeOrigin.x + xmin, y: planeOrigin.y + ymin, w: xmax - xmin, h: ymax - ymin };
  }
  const v = p.plane ?? PLANE_VIEW;
  const [k, h] = [v.w / pageSurface.w, (v.w * 2) / 3];
  return { x: planeOrigin.x + v.x - v.w / 2, y: planeOrigin.y + v.y + h / 2 - (pageView.y - pageSurface.y) * k, w: v.w, h };
}
/** The range the whole of pageSurface would show with the window's own on surface s, for placing what's on the graph (toPage). */
function rangeAround(w: GraphWindow, s: typeof pageSurface): GraphWindow {
  const [kx, ky] = [(w.xmax - w.xmin) / s.w, (w.ymax - w.ymin) / s.h];
  const [xmin, ymin] = [w.xmin + (pageSurface.x - s.x) * kx, w.ymin + (pageSurface.y - s.y) * ky];
  return { ...w, xmin, xmax: xmin + pageSurface.w * kx, ymin, ymax: ymin + pageSurface.h * ky };
}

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

/** A text's height on the page (cm), as the handheld sizes its 11-point text. */
export const TEXT_H = 2.2138364779874;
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
 * An equation with a plain y or x in it, solved for that one: x+2y=4 is
 * y=−(x−4)/2. The handheld draws such a relation from this and nothing else
 * (given only the right side, x+2y=4 came out as the line y=4 and y²=6x as
 * y=6x; checked on a real CX II CAS); one with no solution like that, a circle
 * say, it works out for itself. null too where it can't be told here.
 */
export function solvedRelation(relation: string): { for: "y" | "x"; text: string } | null {
  let eq: Ast;
  try {
    eq = parse(relation);
  } catch {
    return null;
  }
  if (eq.k !== "bin" || eq.op !== "=") return null;
  const left = eq.a;
  if (left.k === "sym" && !freeNames(print(eq.b)).includes(left.name) && (left.name === "y" || left.name === "x")) return { for: left.name, text: print(eq.b) };
  const diff = bin("-", eq.a, eq.b);
  const put = (vars: Record<string, number>) => mapAst(diff, (a) => (a.k === "sym" && vars[a.name] !== undefined ? num(vars[a.name]!) : a));
  // Any other name (a slider, a variable) stands for some number or other.
  const others = Object.fromEntries(freeNames(relation).map((name, i) => [name, 1.37 + 0.61 * i]));
  const at = (x: number, y: number) => evalNumber(print(diff), { ...others, x, y }, "rad");
  for (const v of ["y", "x"] as const) {
    const value = (t: number, other: number) => (v === "y" ? at(other, t) : at(t, other));
    const slope = value(1, 1) - value(0, 1);
    const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
    // A straight line in v, and the same one wherever the other is, at the places it can be worked out.
    const steps = [0.3, 1, 1.9, 3.7].map((o) => [value(1, o) - value(0, o), (value(-2.6, o) - value(0, o)) / -2.6] as const).filter((s) => s.every(Number.isFinite));
    if (!Number.isFinite(slope) || near(slope, 0) || steps.length < 2 || !steps.every((s) => s.every((k) => near(k, slope)))) continue;
    const other = v === "y" ? "x" : "y";
    const k = bin("-", put({ [v]: 1, [other]: 1 }), put({ [v]: 0, [other]: 1 }));
    return { for: v, text: print({ k: "neg", a: bin("/", put({ [v]: 0 }), k) }) };
  }
  return null;
}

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
 * (x^2|x≤2) becomes piecewise(expr,cond), which is how the handheld stores a restricted graph: a | condition in the
 * card is ignored when it draws (both checked on a real CX II CAS). A | that
 * only substitutes (|k=2) is left as it is.
 */
export function tiExpression(text: string): string {
  const bar = topBar(text);
  return toTiChars(bar >= 0 && /[<>≤≥≠]/.test(text.slice(bar + 1)) ? `piecewise(${text.slice(0, bar)},${unchain(text.slice(bar + 1))})` : text);
}

export type AxesOptions = {
  /** 1 on a plane Geometry page, 0 on Graphs. */
  fsmo?: 0 | 1;
  axes?: boolean;
  grid?: "none" | "dot" | "line";
  endValues?: boolean;
  /** Where the window is on the page, when it isn't all of it. */
  surface?: typeof pageSurface;
  /** Set Conditions on the axes, their names and their numbers. */
  conds?: GraphsPage["axisConds"];
};

/**
 * The window and what's drawn with it: the axes system (id 1, every graph's
 * first parent), its x and y axes with their names, the grid, the four end
 * values and the two tick numbers. The handheld writes each number's text and
 * places it; here they're left empty.
 */
export function axesObjects(objs: GgObjects, w: GraphWindow, o: AxesOptions = {}): number {
  const shown = o.axes !== false ? 1 : 0;
  const surface = o.surface ?? pageSurface;
  // A name's Line Color colours the axes and both names, so it goes on the axes: the handheld freezes opening a file
  // with one on the name itself, even one it saved (checked on a real CX II CAS).
  const nameColour = o.conds?.["axis:x"]?.line ?? o.conds?.["axis:y"]?.line;
  const sys = objs.add("axes_system", "axes", [], [
    ["umin", ggNum(w.xmin)],
    ["umax", ggNum(w.xmax)],
    ["vmin", ggNum(w.ymin)],
    ["vmax", ggNum(w.ymax)],
    ["srfx", ggNum(surface.x)],
    ["srfy", ggNum(surface.y)],
    ["srfw", ggNum(surface.w)],
    ["srfh", ggNum(surface.h)],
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
    ...conditionFields({ ...o.conds?.axes, line: nameColour ?? o.conds?.axes?.line }, !shown),
  ]);
  const label = (axis: number, t: number, name: "x" | "y") =>
    objs.add("label", ["lbl_a", `<gg:t>${t}</gg:t><gg:dx>0</gg:dx><gg:dy>0</gg:dy>`], [axis], [
      ["chrs", chrs("1 1 3 0 0 0", name)],
      ["deta", 0],
      ["atta", 1],
      ["atco", 1],
      ["afon", 1],
      ["asho", shown],
      ...conditionFields({ show: o.conds?.[`axis:${name}`]?.show }, !shown),
    ]);
  // Where the handheld puts the axes' names: near the right end of x, the top of y.
  // stat 16 leaves an axis to the axes system to draw: without it the lines stay while a Show When hides the axes (checked on a real CX II CAS).
  const axis = (how: string, name: string) => objs.add("axis", how, [sys], [["asho", shown], ...(o.conds?.axes?.show ? ([["lbl", name], ["stat", 16]] as [string, string | number][]) : [])]);
  label(axis("xaxis", "x"), 0.85, "x");
  label(axis("yaxis", "y"), 0.105, "y");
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
  const numberText = (num: number, visible: number, label: string, part: AxisPart) =>
    objs.add("text", ["text_", "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0</gg:t>"], [num], [
      ["chrs", chrs("1 1 1 0 0 1", label)],
      ["deta", 1],
      ["atta", 1],
      ["atco", 1],
      ["afon", 1],
      ["asho", visible],
      ...conditionFields(o.conds?.[part], !visible),
    ]);
  /**
   * typed: an end kept as typed (2*π), in tge, and as its label's text, as the
   * handheld writes Zoom – Trig's (checked on a real CX II CAS). Any other
   * label is left empty: the handheld writes the number itself as it draws.
   */
  const number = (how: string, ty: number, v: number, visible: number, part: AxisPart, extra = "", typed = "") =>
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
      part,
    );
  const typedEnd = (k: "xmin" | "xmax" | "ymin" | "ymax") => {
    const t = w.text?.[k];
    return t && t.v === w[k] ? toTiChars(t.s.trim()).replace(/-/g, "−") : "";
  };
  // The end values: ty 0 the right, 1 the left, 2 the top, 3 the bottom.
  number("axisval", 0, w.xmax, shown, "axis:xmax", "", typedEnd("xmax"));
  number("axisval", 1, w.xmin, shown, "axis:xmin", "", typedEnd("xmin"));
  number("axisval", 2, w.ymax, shown, "axis:ymax", "", typedEnd("ymax"));
  number("axisval", 3, w.ymin, shown, "axis:ymin", "", typedEnd("ymin"));
  // The first tick's number on each axis.
  number("axistic", 0, w.xscl, shown, "axis:xscl", `<gg:eh>${w.fixed?.x ? ggNum(w.xscl) : ""}</gg:eh>`);
  number("axistic", 1, w.yscl, shown, "axis:yscl", `<gg:eh>${w.fixed?.y ? ggNum(w.yscl) : ""}</gg:eh>`);
  return sys;
}

/**
 * What the page shows (mode) and the figure's other settings, as the handheld
 * writes them for a new page: with the mode alone, it draws the 2D page's
 * texts and labels over the 3D view (checked on a real CX II CAS).
 */
const figureSettings = (mode: number, zoom = 1) => {
  const n = ggNum(-1);
  const f: [string, string | number][] = [
    ["geos", 1], ["geou", "cm"], ["mode", mode], ["trst", n], ["trmd", 0], ["trpi", 0], ["trcm", 0], ["bkgp", 0], ["gcid", n], ["scle", 1],
    ["rscl", ggNum(zoom)], ["dpik", 0], ["qmax", 0], ["prek", 1], ["aspa", n], ["aspp", n], ["aspo", n], ["afsh", 1], ["acod", 1],
  ];
  return f.map(([k, v]) => `<gg:${k}>${v}</gg:${k}>`).join("");
};

/** The figure's tools as a new page has them; scale: the 1 cm bar at the plane's top right shows. */
export const figureTools = (scale: boolean) =>
  "<gg:tool><gg:ToolDiffEqGrapher><gg:vis>0</gg:vis></gg:ToolDiffEqGrapher><gg:Tool3DGrapher><gg:vis>0</gg:vis><gg:dhs></gg:dhs><gg:phs></gg:phs><gg:shs></gg:shs></gg:Tool3DGrapher>" +
  "<gg:ToolConic><gg:vis>0</gg:vis><gg:chs></gg:chs></gg:ToolConic><gg:ToolScatterPlotGrapher><gg:vis>0</gg:vis><gg:shs></gg:shs></gg:ToolScatterPlotGrapher>" +
  "<gg:ToolCustomGrapher><gg:vis>0</gg:vis><gg:phhs></gg:phhs></gg:ToolCustomGrapher><gg:ToolSequenceGrapher><gg:vis>0</gg:vis><gg:sqhs></gg:sqhs></gg:ToolSequenceGrapher>" +
  "<gg:ToolGrapher><gg:vis>0</gg:vis><gg:dhs></gg:dhs><gg:phs></gg:phs><gg:pohs></gg:pohs><gg:shs></gg:shs></gg:ToolGrapher>" +
  `<gg:ToolScale><gg:len>20</gg:len><gg:vis>${scale ? 1 : 0}</gg:vis></gg:ToolScale><gg:ToolGraphTrace></gg:ToolGraphTrace><gg:ToolGraphTraceAll></gg:ToolGraphTraceAll></gg:tool>`;

/** The card around a figure: one TI.GeoGrapher widget; `widgets` follow the figure (sliders). mode: what the page shows, 3 for 3D Graphing, 1 the graph, 0 and 2 its plane, with the analytic window and without it. plane: what's in view of that, and whether its scale shows. */
export function geoGrapherCard(objs: GgObjects, widgets = "", mode?: number, plane: { x: number; y: number; w: number; scale?: boolean } = PLANE_VIEW): string {
  // The page is 100 cm square; the screen shows the part whose top-left corner is (vpx, vpy).
  // Without it the handheld shows another part, and free points and texts land away from the axes.
  const corner = { x: planeOrigin.x + plane.x - plane.w / 2, y: planeOrigin.y + plane.y + plane.w / 3 };
  const view = `<gg:w>100</gg:w><gg:h>100</gg:h><gg:vpx>${ggNum(corner.x)}</gg:vpx><gg:vpy>${ggNum(corner.y)}</gg:vpy>${mode === undefined ? "" : figureSettings(mode, 32 / plane.w)}`;
  return (
    '<card clay="0" h1="10000" h2="10000" w1="10000" w2="10000"><isDummyCard>0</isDummyCard><flag>0</flag>' +
    '<wdgt xmlns:gg="urn:TI.GeoGrapher" type="TI.GeoGrapher" ver="1.0"><gg:mFlags>0</gg:mFlags><gg:value>1</gg:value>' +
    `<gg:fig><gg:ver>10</gg:ver>${objs.xml()}${plane.scale === undefined ? "" : figureTools(plane.scale)}${view}</gg:fig>${widgets}</wdgt></card>`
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
export function sliderXml(s: Slider, index: number): string {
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
 * An expression's stat when it's one of the problem's functions (f1, u1, y1p …): without it the handheld
 * draws the curve once and never again when a slider or a stored measurement it reads changes (checked
 * on a real CX II CAS).
 */
const NAMED = 8208;

/**
 * What a page holds that the card can't carry as it is, one entry per object,
 * for the student's message (export.ts's droppedMessage): left out of the file
 * (a sequence starting before n=0, a 3D graph …), or written as it
 * stands without what makes it follow its parents (a point on a locus's image).
 * settings: a page whose Graphs & Geometry Settings aren't the ones the file has for all its pages.
 */
export type UnwrittenKind = "de" | "deMany" | "deAxes" | "system" | "sequence" | "surface" | "customPlot" | "coords" | "locusImage" | "pointon" | "parabola" | "arc" | "cond" | "mark" | "picture" | "settings";

/** What's drawn on a Graphs page as the Geometry page it's written like, with the page's sliders, which its values and conditions read. */
const drawn = (p: GraphsPage): GeometryPage => ({ kind: "geometry", id: p.id, problem: p.problem, objects: p.geo?.objects ?? [], sliders: p.sliders });

/** Whether a window's two scales are the same, near enough: a circle looks round. */
const isSquare = (w: GraphWindow) => Math.abs((pageSurface.w * (w.ymax - w.ymin)) / (pageSurface.h * (w.xmax - w.xmin)) - 1) < 0.01;

/**
 * The circle arcs the handheld draws past their ends or short of them: any, where the window's two scales
 * differ (uneven: a graph's window, or on a Geometry page an opened file's analytic one). It takes where they start and stop from their angles as if the circle were still round (checked on a real CX II CAS).
 */
export function brokenArcs(p: GeometryPage, uneven: (id: string) => boolean): GeoObj[] {
  const arcs = new Set<string>();
  // An image of an arc is one too, after what it's an image of.
  return p.objects.filter((o) => uneven(o.id) && (o.kind === "arc" || (o.kind === "transform" && arcs.has(o.of))) && arcs.add(o.id));
}

/**
 * The parabolas the handheld draws turned: from a focus and a directrix that slants, in a window whose
 * two scales differ (uneven). It takes the axis square to the directrix as the screen shows it, not as the graph
 * measures it (the curve's points then aren't as far from one as from the other). An upright or level
 * directrix is right in any window, and so is every other conic. Checked on a real CX II CAS.
 */
export function turnedParabolas(p: GeometryPage, uneven: (id: string) => boolean): GeoObj[] {
  const shapes = resolve(p.objects, { vars: Object.fromEntries((p.sliders ?? []).map((s) => [s.name, s.value])) });
  return p.objects.filter((o) => {
    const s = uneven(o.id) && o.kind === "conic" && o.type === "parabola" ? shapes.get(o.of[1]!) : undefined;
    return s?.t === "line" && Math.abs(s.q.x - s.p.x) > 1e-9 && Math.abs(s.q.y - s.p.y) > 1e-9;
  });
}

/** What a Graphs page holds that the card can't carry yet, one entry per object. functions: the problem's own (engine/client.ts's definedFunctions), which a 3D graph may call. */
export function graphsUnwritten(p: GraphsPage, functions?: ReadonlyMap<string, { body: string }>): UnwrittenKind[] {
  const n = (k: UnwrittenKind, count: number): UnwrittenKind[] => Array<UnwrittenKind>(count).fill(k);
  const plane = planeFigures(p.geo?.objects ?? []);
  const uneven = (id: string) => !isSquare(p.window) && !plane.has(id);
  return [
    ...n("de", (p.des?.length ?? 0) - sameStart(p).length),
    ...n("deMany", sameStart(p).length - systemEquations(p).length),
    ...n("deAxes", p.deSettings?.axes && p.des?.length && !systemAxes(p) ? 1 : 0),
    ...n("sequence", (p.sequences ?? []).filter((s) => !fitsSequence(s)).length),
    ...n("customPlot", (p.customPlots ?? []).filter((c) => !plotted(p, c)).length),
    // What's drawn on it is written as a Geometry page's is, so it leaves out the same.
    ...geometryUnwritten(drawn(p), 1),
    // Plane Geometry has no Coordinates and Equations in its menu (checked on a real CX II CAS), so nothing on the plane has them there.
    ...n("coords", (p.geo?.objects ?? []).filter((o) => o.kind === "coords" && plane.has(o.id)).length),
    ...n("parabola", turnedParabolas(drawn(p), uneven).length),
    ...n("arc", brokenArcs(drawn(p), uneven).length),
    ...unwritten3d(p, functions),
    // What Analyze Graph found and left marked, where the card has no such thing (marks.ts).
    ...n("mark", marksUnwritten(p)),
    ...n("cond", p.functions.filter((f) => f.hidden && f.condition).length + [...(p.relations ?? []), ...(p.parametrics ?? []), ...(p.sequences ?? []), ...(p.customPlots ?? [])].filter((o) => o.hidden && o.cond?.show).length + [...(p.surfaces ?? []), ...(p.psurfaces ?? [])].filter((s) => s.hidden && s.look?.when).length),
  ];
}

/** A graph's label's asho: hidden with the graph, or on its own (Hide on the label), its graph shown (checked on a real CX II CAS). */
const labelShown = (p: GraphsPage, name: string, hidden: boolean | undefined) => (hidden || p.hiddenLabels?.includes(`label:${name}`) ? 0 : 1);

/**
 * Set Conditions, after an object's other fields: Show When, the line's and the fill's colour numbers, as typed (all
 * checked on a real CX II CAS). One that's hidden loses its Show When, which would show it whenever it held; the
 * handheld never has both.
 */
const conditionFields = (cond: { show?: string; line?: string; fill?: string } | undefined, hidden?: boolean): [string, string][] => {
  const t = (src: string | undefined) => tiExpression(unchain(src ?? ""));
  return cond && (cond.show || cond.line || cond.fill) ? [["lhf", hidden ? "" : t(cond.show)], ["dlc", t(cond.line)], ["dfc", t(cond.fill)], ["dbc", ""]] : [];
};
/** The same for a graph's label, by its graph's name. */
const labelFields = (p: GraphsPage, name: string, hidden: boolean | undefined) => conditionFields(p.labelConds?.[`label:${name}`], labelShown(p, name, hidden) === 0);

/** The variables the page's own conditions read, a function's x not being one. */
const conditionReads = (p: GraphsPage) =>
  [
    ...conditionNames(p),
    ...[...p.functions.flatMap((f) => [f.condition, f.line, f.fill]), ...[...(p.surfaces ?? []), ...(p.psurfaces ?? [])].flatMap((s) => [s.look?.when, s.look?.by?.line, s.look?.by?.fill, s.look?.by?.bottom])].flatMap((c) => (c ? freeNames(c.text) : [])),
  ].filter((n) => n !== "x");

const seqColour = (p: GraphsPage, s: GraphSequence) => colourOf(p, "seq", s.n, s.colour);

/**
 * Whether the handheld can draw a sequence: its n starts at 0 or later, so one
 * worked out from earlier terms before that starts again at n=0 there, with
 * the wrong terms (checked on a real CX II CAS). One in n alone draws right.
 */
const fitsSequence = (s: GraphSequence) => s.nmin >= 0 || !s.initValues.length;

/** A sequence's initial terms as typed, each in the handheld's characters. */
const initialTerms = (s: GraphSequence) => s.init.split(",").map((t) => tiExpression(t.trim())).filter(Boolean);

/** A number as the card's iniv: the mantissa, its E, then the exponent with its sign (−5E−1, 3E+0). */
function initialValue(v: number): string {
  const [m, e] = Number(v.toPrecision(14)).toExponential().split("e");
  return `${m}${TI_E}${e}`.replace(/-/g, "−");
}

/**
 * The page's sequences (u1 …): the expression, the plot, its label and, for
 * each initial term, the point the handheld draws there to be dragged. Its
 * parents are the axes and the expression; inis holds the initial terms as
 * typed, a backslash between, iniv their values, and nmpt how many points the
 * handheld makes room for (all as it writes them itself, checked on a real
 * CX II CAS). The points are objects of their own, so a hidden sequence's are hidden with it.
 */
function sequenceObjects(objs: GgObjects, sys: number, p: GraphsPage): void {
  for (const s of (p.sequences ?? []).filter(fitsSequence).sort((a, b) => a.n - b.n)) {
    const colour = seqColour(p, s);
    const name = `u${s.n}`;
    const text = tiExpression(s.rhs);
    const init = initialTerms(s);
    const shown = s.hidden ? 0 : 1;
    const e = objs.add("expression", "r_expr", [], [
      ["expr", text],
      ["prms", "n"],
      ["xtpe", 1],
      ["acol", colour],
      ["relv", text],
      ["lbl", name],
      ["stat", NAMED],
    ]);
    const range: [string, string | number][] = [
      ["step", s.nstep],
      ["nmpt", Math.floor((s.nmax - s.nmin + 1) / s.nstep) + 1],
      ["nmin", ggNum(s.nmin)],
      ["nmax", ggNum(s.nmax)],
      ["nini", init.length],
      ["inis", esc(init.join("\\"))],
      ["iniv", s.initValues.map(initialValue).join(",")],
    ];
    const plot = objs.add("graphseq", ["graphseq_e", range.map(([k, v]) => `<gg:${k}>${v}</gg:${k}>`).join("")], [sys, e], [
      ["exp1", text],
      ["pre1", name],
      ["pvar", "n"],
      ["alco", colour],
      ["apst", 0],
      ["apth", 0],
      ["asho", shown],
      ["adst", s.dots ?? 0],
      ["ansy", s.dots ?? 0],
      ["adct", s.joined ? 1 : 0],
      ["adcw", 1],
      ["asqm", 1],
      ["orgs", text],
      ["lbl", `${name}.initialterms`],
      ...conditionFields(s.cond, s.hidden),
    ]);
    objs.add("label", ["lbl_gseq", "<gg:n>1</gg:n><gg:dx>0</gg:dx><gg:dy>0</gg:dy>"], [plot], [
      ["chrs", chrs("1 1 3 0 0 0", `${name}(n)=${text}`)],
      ["deta", 1],
      ["atta", 1],
      ["atco", colour],
      ["afon", 0],
      ["asho", labelShown(p, name, s.hidden)],
      ...labelFields(p, name, s.hidden),
    ]);
    if (s.hidden) continue;
    s.initValues.forEach((y, i) => {
      const x = s.nmin + i;
      const at = toPage(p.window, { x, y });
      const term = `<gg:n>${ggNum(x)}</gg:n><gg:xit>${ggNum(x)}</gg:xit><gg:yit>${ggNum(y)}</gg:yit><gg:dof>2</gg:dof><gg:iniv>*</gg:iniv>`;
      objs.add("point", ["pton_gseq_it", term], [plot], [
        ["x", ggNum(at.x)],
        ["y", ggNum(at.y)],
        ["acol", ggColour("#008000")],
        ["adst", 7],
        ["ansy", 7],
        ["asho", shown],
      ]);
    });
  }
}

/** The sequences a custom plot pairs, when the card has both. */
function plotted(p: GraphsPage, c: CustomPlot): [GraphSequence, GraphSequence] | null {
  const [x, y] = [c.x, c.y].map((n) => (p.sequences ?? []).find((s) => s.n === n && fitsSequence(s)));
  return x && y ? [x, y] : null;
}

/**
 * The page's custom plots (p1 …), one sequence's terms against another's: an
 * expression for each sequence, the pair that carries the plot's name, the
 * plot (its parents the axes and the pair) and its label (all as the handheld
 * writes them itself, checked on a real CX II CAS). n runs from 1 to 99: what
 * the handheld sets each time it opens a file, whatever the file says. A plot
 * isn't a variable of the problem, so sequenceSym has nothing for it.
 */
function customPlotObjects(objs: GgObjects, sys: number, p: GraphsPage): void {
  for (const c of [...(p.customPlots ?? [])].sort((a, b) => a.n - b.n)) {
    const pair = plotted(p, c);
    if (!pair) continue;
    const names = pair.map((s) => `u${s.n}`);
    // The colour the page draws it in.
    const colour = colourOf(p, "custom", c.n, c.colour);
    const shown = c.hidden ? 0 : 1;
    const terms = names.map((u) =>
      objs.add("expression", "r_expr", [], [
        ["expr", `${u}(n)`],
        ["prms", "n"],
        ["xtpe", 1],
        ["acol", ggColour("#000000")],
        ["relv", `${u}(n)`],
        ["lbl", u],
        ["stat", 73744],
      ]),
    );
    const both = objs.add("systexpression", "r_systexpr", terms, [["lbl", `p${c.n}`]]);
    const plot = objs.add("graphphs", ["graphphs_e", "<gg:step>1</gg:step><gg:nmpt>100</gg:nmpt><gg:nmin>1</gg:nmin><gg:nmax>99</gg:nmax>"], [sys, both], [
      ["pre1", names[0]!],
      ["pre2", names[1]!],
      ["pvar", "n"],
      ["pnam", `p${c.n}`],
      ["alco", colour],
      ["apst", 0],
      ["apth", 0],
      ["asho", shown],
      ["adst", 0],
      ["ansy", 0],
      ["adcn", c.joined ? 1 : 0],
      ["asqm", 3],
      ...conditionFields(c.cond, c.hidden),
    ]);
    objs.add("label", ["lbl_gphs", "<gg:n>1</gg:n><gg:dx>0</gg:dx><gg:dy>0</gg:dy>"], [plot], [
      ["chrs", chrs("1 1 3 0 0 0", `p${c.n}:(${names.map((u) => `${u}(n)`).join(",")})`)],
      ["deta", 1],
      ["atta", 1],
      ["atco", colour],
      ["afon", 0],
      ["asho", labelShown(p, `p${c.n}`, c.hidden)],
      ...labelFields(p, `p${c.n}`, c.hidden),
    ]);
  }
}

/**
 * The page's sequences as the problem's variables: u1(n), a function marked as
 * a sequence (0x80000) with x, how it's worked out (the first n, minus how
 * many initial terms it has, then the expression), and u1.initialterms, the list of its initial
 * terms: so u1(5) on a Calculator page there gives the term (checked on a real
 * CX II CAS).
 */
export function sequenceSym(p: GraphsPage): (SymVar & { name: string })[] {
  return (p.sequences ?? []).filter(fitsSequence).flatMap((s) => {
    const value = tiExpression(s.rhs);
    const init = initialTerms(s);
    const c = rgb(seqColour(p, s));
    return [
      { t: 6, f: 0x80000, name: `u${s.n}`, params: "n", value, c, x: `${ggNum(s.nmin)},${init.length ? `−${init.length}` : 0},0,${value}` },
      { t: 1, f: 256, name: `u${s.n}.initialterms`, value: `{${init.join(",")}}` },
    ];
  });
}

const deColour = (p: GraphsPage, d: GraphDE) => colourOf(p, "de", d.n, d.colour);

/**
 * The page's Diff Eqs that go in the handheld's system, in order. It solves a
 * problem's equations together, so they all start at one x₀ or none has a
 * start, and there are at most eight; with one start missing it says "Wrong
 * number of initial conditions" (checked on a real CX II CAS). The first one
 * shown sets the start.
 */
const systemEquations = (p: GraphsPage): GraphDE[] => sameStart(p).slice(0, 8);
/** The page's Diff Eqs that start where the first one shown does, in order. */
function sameStart(p: GraphsPage): GraphDE[] {
  const des = [...(p.des ?? [])].sort((a, b) => a.n - b.n);
  const x0 = (des.find((d) => !d.hidden) ?? des[0])?.x0;
  return des.filter((d) => d.x0 === x0);
}

/** y′ as the handheld keeps it. Axiom also takes a plain y for the equation's own y1; the handheld doesn't. */
const deText = (d: GraphDE) => tiExpression(d.rhs.replace(/(?<![\p{L}\p{N}_.])y(?![\p{L}\p{N}_(.])/gu, `y${d.y}`));

/** What two Graphs pages' Diff Eqs must share to be the one system the handheld keeps for a problem. */
const systemKey = (p: GraphsPage) => JSON.stringify([systemEquations(p).map((d) => [d.y, deText(d)]), systemStarts(systemEquations(p)), p.deSettings ?? DE_DEFAULTS]);

/**
 * The system's initial conditions, each its x₀ and every equation's y₀: the
 * page's own, then the further ones a .tns gave its equations. An equation
 * added since starts at 0 in those, as the handheld has it (checked on a real CX II CAS).
 */
function systemStarts(des: GraphDE[]): { x: number; ys: number[] }[] {
  const further = Array.from({ length: Math.max(0, ...des.map((d) => d.starts?.length ?? 0)) }, (_, i) => ({
    x: des.find((d) => d.starts?.[i])!.starts![i]!.x0,
    ys: des.map((d) => d.starts?.[i]?.y0 ?? 0),
  }));
  return des[0]?.x0 === undefined ? further : [{ x: des[0].x0, ys: des.map((d) => d.y0!) }, ...further];
}

/** The axes a .tns gave the system, while the equations they name are in it. */
function systemAxes(p: GraphsPage): DESettings["axes"] {
  const axes = p.deSettings?.axes;
  const names = systemEquations(p).map((d) => `y${d.y}`);
  return axes?.every((a) => a === "x" || names.includes(a.replace("'", ""))) ? axes : undefined;
}

/**
 * The Graphs pages whose Diff Eqs can't go in the file: the handheld has one
 * system a problem, shown by every Graphs page with a Diff Eq (checked on a
 * real CX II CAS), so it's the first page's, or that of a page kept as the
 * file had it, and a page with other equations or settings goes without.
 */
export function otherSystems(pages: GraphsPage[]): Set<number> {
  const withDEs = pages.filter((p) => p.des?.length);
  const first = withDEs.find((p) => p.xml) ?? withDEs[0];
  return new Set(withDEs.filter((p) => !p.xml && systemKey(p) !== systemKey(first!)).map((p) => p.id));
}

/**
 * The page's Diff Eqs: the system (its eight expressions, empty where unused)
 * and, for each equation, a family of four solution graphs, one for each
 * initial condition the handheld has room for, each with its label and the
 * point it starts at. Axiom has one initial condition, and a .tns may have
 * given more (GraphDE's starts); the graphs left over are empty, as the
 * handheld writes them. With axes of its own the system is one family, y1
 * against y2 or the like. stat 73744 on the family has
 * the handheld work the solution out as it opens the page: without it only the
 * part before x₀ is drawn, and no slope field (all checked on a real CX II CAS).
 */
function deObjects(objs: GgObjects, sys: number, p: GraphsPage): void {
  const des = systemEquations(p);
  if (!des.length) return;
  const prms = ["x", ...des.map((d) => `y${d.y}`)].join(",");
  const eqs = Array.from({ length: 8 }, (_, i) => {
    const d = des[i];
    const text = d ? deText(d) : "";
    return objs.add("expression", "r_expr", [], [
      ["expr", text],
      ["prms", d ? prms : ""],
      ["xtpe", d ? 1 : 0],
      ["acol", ggColour("#000000")],
      ["relv", text],
      ["lbl", d ? `y${d.y}p` : ""],
      ["stat", d ? NAMED : 16],
    ]);
  });
  const system = objs.add("systexpression", "r_systexpr", eqs, [["lbl", "DE1"]]);
  const axes = systemAxes(p);
  const starts = systemStarts(des);
  (axes ? des.slice(0, 1) : des).forEach((d, i) => {
    const family = objs.add("diffeqfoc", "rdfqfoc", [sys, system], [
      ["asho", d.hidden ? 0 : 1],
      ["lbl", `de1_${i + 1}`],
      ["stat", 73744],
    ]);
    // The handheld's own colours for the three spare solutions.
    const spare = ["#0000ff", "#ff0000", "#000000"].map(ggColour);
    const looks = [...(d.x0 === undefined && starts.length ? [] : [{ alco: deColour(p, d), ...d.look }]), ...(d.starts ?? []).map((s) => s.look)];
    Array.from({ length: Math.max(4, starts.length) }, (_, j) => {
      const look: Record<string, string | number> = { alco: spare[j - 1] ?? spare[0]!, ...looks[j] };
      const colour = look.alco!;
      const start = starts[j] ? { x: starts[j].x, y: starts[j].ys[i]! } : null;
      const text = axes ? `(${axes.map((a) => (a === "x" ? a : `${a}_${j + 1}`)).join(",")})` : `y${d.y}_${j + 1}`;
      const graph = objs.add("graphdfq", ["obj_seq", `<gg:i>${j}</gg:i>`], [family], [
        ["dfqn", "DE1"],
        ["dsln", j + 1],
        ["deq1", i + 1],
        ["deq2", i + 2],
        ["alco", colour],
        ...Object.entries(SOLUTION_LOOK).map(([k, v]): [string, string | number] => [k, look[k] ?? v]),
      ]);
      objs.add("label", ["lbl_gdfq", "<gg:t>0</gg:t><gg:dx>0</gg:dx><gg:dy>0</gg:dy>"], [graph], [
        ["chrs", chrs("1 1 3 0 0 0", j && !start ? "" : text)],
        ["deta", 1],
        ["atta", 1],
        ["atco", colour],
        ["afon", 0],
        ["asho", 1],
      ]);
      const at = start ? toPage(p.window, start) : { x: 0, y: 0 };
      const from = `<gg:n>0</gg:n><gg:xic>${ggNum(start?.x ?? 0)}</gg:xic><gg:yic>${ggNum(start?.y ?? 0)}</gg:yic><gg:iniv>*</gg:iniv>`;
      objs.add("point", ["pton_gdfq_it", from], [graph], [
        ["x", ggNum(at.x)],
        ["y", ggNum(at.y)],
        ["acol", colour],
        ["adst", 7],
        ["ansy", 7],
        ["asho", start ? 1 : 0],
      ]);
    });
  });
}

/**
 * The page's Diff Eqs as the problem's variables: de1, the system, and y1p(x,y1),
 * y1′'s own function. de1's x is how it's solved, by commas: the method (0
 * Euler, 1 Runge-Kutta), the field (0 none, 1 slope), the axes (0 x and y),
 * the plot's start, end and step, the field's resolution, Euler's iterations,
 * Runge-Kutta's error tolerance, the x a direction field (field 2) is drawn
 * at; how many equations and their y's; how many initial conditions, their
 * x₀s, then each equation's y₀s; 1 (0 with a y1′ on an axis), which equations are plotted
 * (−1 with a bit cleared for each that isn't), and what's on the axes (axes 1
 * when they're the student's own): each one's kind (4 x, 1 y1, 2 y1′), then
 * their y's (all checked on a real CX II CAS). The solutions' own lists (de1.x_01 …) are left
 * out: the handheld works them out again.
 */
export function deSym(p: GraphsPage): (SymVar & { name: string })[] {
  const des = systemEquations(p);
  if (!des.length) return [];
  const s = p.deSettings ?? DE_DEFAULTS;
  const names = des.map((d) => `y${d.y}`);
  const starts = systemStarts(des);
  const axes = systemAxes(p);
  const field = s.field === "Slope" ? 1 : s.direction !== undefined && (axes || !s.axes) ? 2 : 0;
  // The handheld leaves the tolerance 0 while the method is Euler, which Runge-Kutta can't use.
  const tolerance = s.tolerance === undefined || (s.method === "Runge-Kutta" && !(s.tolerance > 0)) ? 0.001 : s.tolerance;
  const first = Math.max(0, des.findIndex((d) => !d.hidden));
  const plotted = -1 - des.reduce((bits, d, i) => bits + (d.hidden ? 2 ** i : 0), 0);
  const x = [
    ...[s.method === "Euler" ? 0 : 1, field, axes ? 1 : 0],
    ...[ggNum(s.start), ggNum(s.end), ggNum(s.step), s.resolution, s.iterations, ggNum(tolerance), field === 2 ? ggNum(s.direction!) : 0],
    ...[des.length, `"${names.join(",")}"`, starts.length, ...[starts.map((q) => q.x), ...des.map((_, i) => starts.map((q) => q.ys[i]!))].flat().map(ggNum)],
    ...[axes?.some((a) => a.endsWith("'")) ? 0 : 1, ggNum(plotted)],
    ...(axes
      ? [...axes.map((a) => (a === "x" ? 4 : a.endsWith("'") ? 2 : 1)), ...axes.map((a) => `"${a === "x" ? "" : a.replace("'", "")}"`)].map((v, i) => (i === 3 ? `${v}1` : v)).concat([2, ""])
      : [4, 1, '""', `"${names[first]}"${first + 1}`, first + 2, ""]),
  ].join(",");
  return [
    { t: 5, f: 0x100000, name: "de1", value: '"DIFEQ"', x },
    ...des.map((d) => ({ t: 6, name: `y${d.y}p`, params: ["x", ...names].join(","), value: deText(d) })),
  ];
}

/**
 * A Graphs page as a TI.GeoGrapher card: the window, axes and grid; the
 * functions (f1 …), relations (rel1 …), parametric (x1, y1 …) and polar (r1 …)
 * curves and scatter plots (s1 …), shown or hidden, each in its colour; what's
 * drawn on the graph (geometry-write.ts's graphConstruction) and what Analyze
 * Graph marked (marks.ts); texts; Diff Eqs
 * (deObjects); sequences (sequenceObjects) and custom plots of them
 * (customPlotObjects); 3D Graphing's surfaces and view (graph3d.ts); and sliders.
 * degree and geo: a degree in the file's Graphing Angle, and in its Geometry Angle, which its plane is in.
 */
export function graphsCard(page: GraphsPage, degree = Math.PI / 180, geo = 1): string {
  const objs = new GgObjects();
  const surface = surfaceOf(page);
  const sys = axesObjects(objs, page.view === "plane" ? framedWindow(page.window, surface) : page.window, {
    // Its own axes stay with an analytic window that's hidden (checked on a real CX II CAS).
    axes: page.axes || (page.view === "plane" && page.hideAnalytic !== false),
    grid: page.grid,
    endValues: !page.hideEndValues,
    ...(page.view === "plane" ? { fsmo: 1 as const } : {}),
    surface,
    conds: page.axisConds,
  });
  // From here on, places on the graph are worked out from the range all of the page would show.
  const w = rangeAround(page.window, surface);
  const p = { ...page, window: w };
  /** How many cm a unit of the graph is where its words show: over all of the page when its analytic window is hidden. */
  const range = showsPlane(page) ? rangeAround(page.window, surfaceOf({ ...page, view: undefined })) : w;
  const scale = { x: pageSurface.w / (range.xmax - range.xmin), y: pageSurface.h / (range.ymax - range.ymin) };
  /** Each function's graph, for what Analyze Graph marked on it. */
  const graphs = new Map<number, number>();
  /** Each relation's, for what Analyze Conics did. */
  const relations = new Map<number, { graph: number; colour: number }>();
  objects3d(objs, p);

  // An expression the curves are drawn from: its text, its variables and its name (f1, rel1, x1 …).
  const expression = (text: string, prms: string, lbl: string, colour: number, rhs = text, xtpe = prms ? 1 : 0) =>
    objs.add("expression", "r_expr", [], [
      ["expr", text],
      ["prms", prms],
      ["xtpe", xtpe],
      ["acol", colour],
      ["relv", rhs],
      ["lbl", lbl],
      ["stat", NAMED],
    ]);
  const look = (attrs: { weight?: string; style?: string } | undefined): [string, number][] => [
    ["apst", STYLE[attrs?.style ?? ""] ?? 0],
    ["apth", WEIGHT[attrs?.weight ?? ""] ?? 1],
  ];

  /**
   * A curve's label, an object of its own with the graph its parent: without it the handheld draws the curve with no
   * label (checked on a real CX II CAS). how: its element and where along the curve it sits; key: its name on the page.
   */
  const label = (how: [string, string], graph: number, words: string, colour: number, key: string, hidden: boolean | undefined, small = 0) =>
    objs.add("label", how, [graph], [
      ["chrs", chrs("1 1 3 0 0 0", words)],
      ["deta", 1],
      ["atta", 1],
      ["atco", colour],
      ["afon", small],
      ["asho", labelShown(p, key, hidden)],
      ...labelFields(p, key, hidden),
    ]);
  const onFunction: [string, string] = ["lbl_g", "<gg:t>2</gg:t><gg:dx>0</gg:dx><gg:dy>−0.5</gg:dy><gg:pset>0</gg:pset><gg:eqnm>0</gg:eqnm>"];

  for (const f of [...p.functions].sort((a, b) => a.n - b.n)) {
    const colour = colourOf(p, "fn", f.n, f.attrs?.colour);
    const text = tiExpression(f.text);
    const conditions = conditionFields({ show: f.condition?.text, line: f.line?.text, fill: f.fill?.text }, f.hidden);
    const members = membersOf(p, { n: f.n, text });
    if (members) {
      // A function giving a list (a*x+{1,2,3}) is a family of graphs, one per element: the
      // expression, the family (its parents the expression, then the axes) and each member,
      // f4_1, f4_2 …, then empty places up to the most it can have: without them a list that gets longer there
      // draws no more graphs than it had (checked on a real CX II CAS).
      const e = expression(text, "x", `f${f.n}`, colour, text, 0);
      const family = objs.add("funcfamily", "foc", [e, sys]);
      Array.from({ length: FAMILY_SIZE }, (_, i) => members[i] ?? "").forEach((m, i) => {
        const name = m && `f${f.n}_${i + 1}`;
        const graph = objs.add("graph", ["obj_seq", `<gg:i>${i}</gg:i>`], [family], [
          ["expr", m],
          ["pref", name],
          ["type", 0],
          ["alco", colour],
          ...look(f.attrs),
          ["asho", f.hidden ? 0 : 1],
          ...conditions,
        ]);
        if (m) graphs.set(memberFn(f.n, i), graph);
        label(onFunction, graph, name, colour, `f${f.n}`, f.hidden, 1);
      });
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
      ...conditions,
    ]);
    graphs.set(f.n, graph);
    // "f1(x)=x^2": without alas 2 on the graph it's only "f1" (checked on a real CX II CAS).
    label(onFunction, graph, functionLabel(f.n, text), colour, `f${f.n}`, f.hidden);
  }

  for (const r of [...(p.relations ?? [])].sort((a, b) => a.n - b.n)) {
    const colour = colourOf(p, "rel", r.n, r.colour);
    // The side after the relation sign, where the handheld works the curve out for itself.
    const text = tiExpression(r.text);
    const rhs = text.split(/[=<>≤≥≠]/).slice(1).join("") || text;
    const solved = r.op === "=" ? solvedRelation(r.text) : null;
    const e = expression(text, "x,y", `rel${r.n}`, colour, solved ? tiExpression(solved.text) : rhs, solved?.for === "x" ? 2 : 1);
    const graph = objs.add("graph_r", "graph_rg", [sys, e], [
      ["rllb", `rel${r.n}`],
      ["rlst", text],
      ["expr", rhs],
      ["type", 2],
      ["alco", colour],
      ["afco", colour],
      ["asho", r.hidden ? 0 : 1],
      ["alas", 2],
      ...conditionFields(r.cond, r.hidden),
    ]);
    relations.set(r.n, { graph, colour });
    label(["lbl_gr", "<gg:t>0</gg:t><gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:pset>0</gg:pset><gg:eqnm>1</gg:eqnm>"], graph, text, colour, `rel${r.n}`, r.hidden);
  }

  // Polar curves are numbered apart from parametric ones (x1 and r1 both).
  for (const c of [...(p.parametrics ?? [])].sort((a, b) => a.n - b.n)) {
    const colour = colourOf(p, c.polar ? "polar" : "par", c.n, c.colour);
    const range = `<gg:step>${ggNum(c.tstep)}</gg:step><gg:tmin>${ggNum(c.tmin)}</gg:tmin><gg:tmax>${ggNum(c.tmax)}</gg:tmax>`;
    if (c.polar) {
      const r = tiExpression(c.x);
      const e = expression(r, "θ", `r${c.n}`, colour);
      const graph = objs.add("graphpol", ["graphpol_e", range], [sys, e], [
        ["exp", r],
        ["pre", `r${c.n}`],
        ["pvar", "θ"],
        ["alco", colour],
        ["asho", c.hidden ? 0 : 1],
        ...conditionFields(c.cond, c.hidden),
      ]);
      // Halfway along, as the handheld puts it.
      label(["lbl_gpol", `<gg:thta>${ggNum((c.tmin + c.tmax) / 2)}</gg:thta><gg:dx>0</gg:dx><gg:dy>0</gg:dy>`], graph, `r${c.n}(θ)=${r}`, colour, `r${c.n}`, c.hidden);
      continue;
    }
    const [x, y] = [tiExpression(c.x), tiExpression(c.y)];
    const ex = expression(x, "t", `x${c.n}`, colour);
    const ey = expression(y, "t", `y${c.n}`, colour);
    const pair = objs.add("systexpression", "r_systexpr", [ex, ey]);
    const graph = objs.add("graphp", ["graphp_e", range], [sys, pair], [
      ["expu", x],
      ["expv", y],
      ["preu", `x${c.n}`],
      ["prev", `y${c.n}`],
      ["pvar", "t"],
      ["alco", colour],
      ["asho", c.hidden ? 0 : 1],
      ...conditionFields(c.cond, c.hidden),
    ]);
    label(["lbl_gp", `<gg:t>${ggNum(c.tmin)}</gg:t><gg:dx>0</gg:dx><gg:dy>0</gg:dy>`], graph, `system(x${c.n}(t)=${x},y${c.n}(t)=${y})`, colour, `x${c.n}`, c.hidden);
  }

  for (const s of [...(p.scatters ?? [])].sort((a, b) => a.n - b.n)) {
    const colour = colourOf(p, "scatter", s.n);
    const ex = expression(s.x, "", s.x, ggColour("#000000"));
    const ey = expression(s.y, "", s.y, ggColour("#000000"));
    const pair = objs.add("systexpression", "r_systexpr", [ex, ey], [["lbl", `s${s.n}`]]);
    // A scatter plot's parents are the pair of lists, then the axes.
    objs.add("scatter_plot", ["scat_s", "<gg:z>0</gg:z>"], [pair, sys], [
      ["acol", colour],
      ["asho", s.hidden ? 0 : 1],
    ]);
  }

  deObjects(objs, sys, p);
  sequenceObjects(objs, sys, p);
  customPlotObjects(objs, sys, p);

  graphConstruction(objs, sys, w, drawn(p), degree, geo, scale, 32 / (page.plane ?? PLANE_VIEW).w, conditionReads(p));
  // The x axis is the first object after the axes system (axesObjects).
  markObjects(objs, { system: sys, x: sys + 1 }, graphs, relations, p, degree);

  for (const t of p.texts ?? []) {
    // One on the graph hangs on its axes, and moves with them; one on the plane on nothing (checked on a real CX II CAS).
    const at = t.plane ? { x: planeOrigin.x + t.x, y: planeOrigin.y + t.y } : toPage(w, t);
    const off = "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0</gg:t>";
    objs.add("text", t.plane ? ["text_", off] : ["an_text_", `${off}<gg:px>${ggNum(t.x)}</gg:px><gg:py>${ggNum(t.y)}</gg:py>`], t.plane ? [] : [sys], [
      ["chrs", chrs("1 1 2 0 0 0", toTiChars(t.text))],
      ["deta", 1],
      ["atta", 0],
      ["x", ggNum(at.x)],
      ["y", ggNum(at.y)],
      ["atco", 1],
      ["afon", 0],
      ["asho", 1],
      ...conditionFields(t.cond),
    ]);
  }

  const mode = p.view === "3d" ? 3 : p.view === "plane" ? (p.hideAnalytic === false ? 0 : 2) : p.plane ? 1 : undefined;
  return geoGrapherCard(objs, (p.sliders ?? []).map(sliderXml).join(""), mode, { ...(p.plane ?? PLANE_VIEW), ...(p.view === "plane" ? { scale: !p.hideScale } : {}) });
}

/**
 * The page's curves and sliders as the problem's variables (TI's <sym> entries), as
 * the handheld keeps them: functions (t 6) f1(x), rel1(x,y), x1(t) and y1(t), r1(θ),
 * each slider's variable (t 3) at its value, Diff Eqs (deSym), sequences (sequenceSym) and surfaces (graph3d.ts).
 */
export function graphsSym(p: GraphsPage, degree = Math.PI / 180, geo = 1): (SymVar & { name: string })[] {
  const out: (SymVar & { name: string })[] = [];
  // Each curve's colour goes with it as plain 0xRRGGBB (the entry's c): the handheld draws a
  // function from its entry's colour, black for 0 (checked on a real CX II CAS: f1 is c 255, blue).
  for (const f of p.functions) out.push({ t: 6, name: `f${f.n}`, params: "x", value: tiExpression(f.text), c: rgb(colourOf(p, "fn", f.n, f.attrs?.colour)) });
  for (const r of p.relations ?? []) out.push({ t: 6, name: `rel${r.n}`, params: "x,y", value: tiExpression(r.text), c: rgb(colourOf(p, "rel", r.n, r.colour)) });
  for (const c of p.parametrics ?? []) {
    const k = rgb(colourOf(p, c.polar ? "polar" : "par", c.n, c.colour));
    if (c.polar) out.push({ t: 6, name: `r${c.n}`, params: "θ", value: tiExpression(c.x), c: k });
    else out.push({ t: 6, name: `x${c.n}`, params: "t", value: tiExpression(c.x), c: k }, { t: 6, name: `y${c.n}`, params: "t", value: tiExpression(c.y), c: k });
  }
  for (const s of p.sliders ?? []) out.push({ t: 3, name: s.name, value: ggNum(s.value) });
  // What's measured on the graph and stored in a variable, which its conditions and functions read.
  for (const v of geometrySym(drawn(p), degree, degree, geo)) if (!p.sliders?.some((s) => s.name === v.name)) out.push({ t: 3, ...v });
  out.push(...deSym(p), ...sequenceSym(p), ...sym3d(p));
  return out;
}
