// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * 3D Graphing's view as numbers, and what its menus and keys do to it: where
 * the eye sits (eye θ, eye φ and the eye distance, as Range Settings shows
 * them), the x, y and z ranges and the box they're drawn in, the View
 * toggles (box, axes, legend, end values, perspective), the tools that run
 * on the view (Rotate, Auto Rotation, z Trace) and each surface's look
 * (Attributes and Color). Pure, so graph3d.tsx only draws what this says.
 *
 * The numbers follow the handheld (checked on a real CX II CAS): the view
 * opens at eye θ 35°, eye φ 160°, eye distance 1.9 over −5 to 5 on every
 * axis in a cube (Aspect Ratio 1 : 1 : 1). An arrow turns it 0.05 radians
 * (◄ ► change θ, ▲ ▼ change φ); Shrink Box and Magnify Box move the eye 1.2
 * times as far or as near, and the box is drawn that much smaller or bigger;
 * the x-y, y-z and x-z views are θ, φ = 0, 90 / 90, 180 / 0, 180. φ is 90
 * looking straight down and 180 looking level, so the eye is 180 − φ
 * degrees above the x-y plane.
 */
import type { Key } from "../keys";
import type { MenuAction, WizardField } from "../menus/types";
import type { GraphsPage } from "../state/document";
import { COLOURS_ASIDE, conditionColour } from "./colours";

/** A surface's look: Attributes (style, resolution, transparency, shading) and Color. */
export type Look3D = {
  /** Surface + Wire (unset), Surface only, Wire only. */
  style?: "surface" | "wire";
  /** Grid lines across x (or t) and y (or u): 21 by default. */
  xres?: number;
  yres?: number;
  /** 0 (solid) to 100; 30 by default. */
  transparency?: number;
  /** How much the light whitens a patch facing it (lit): 0 to 100, 50 by default. */
  shading?: number;
  /** Line Color (the wire, black by default) and Fill Color (the surface; both sides). */
  line?: string;
  fill?: string;
  /** Custom Plot Colors: the underside's own colour, or the colour following height or steepness. */
  bottom?: string;
  vary?: "height" | "steepness";
  /** The context menu's Hide Label: the surface stays but its definition isn't listed. */
  noLabel?: boolean;
  /** Conditional Attributes' Show When: the surface is drawn unless the problem's variables make this false (as typed, and for the engine). */
  when?: { text: string; giac: string };
  /** Its Mesh, Top and Bottom Color: each a colour number's expression, over the colour above while it has a value. */
  by?: { line?: { text: string; giac: string }; fill?: { text: string; giac: string }; bottom?: { text: string; giac: string } };
};

/** A surface's look with the colours its conditions pick now (`now`: the value of each expression), worked out as it's drawn. name: the surface's. */
export function tinted(name: string, l: Look3D, now: { line?: number; fill?: number; bottom?: number }): Look3D {
  const [line, fill, bottom] = [now.line, now.fill, now.bottom].map((v) => conditionColour(v ?? NaN));
  // A picked Top Color is a plain one, whatever the surface's own varied by, and leaves the underside its own (checked on a real CX II CAS).
  return { ...l, ...(line ? { line } : {}), ...(fill ? { fill, vary: undefined, bottom: l.bottom ?? l.fill ?? defaultFill(name) } : {}), ...(bottom ? { bottom } : {}) };
}

/** 3D Graphing's view and tools, as a Graphs page keeps them. */
export type View3D = {
  /** Eye θ and eye φ in degrees, and the eye distance (Range Settings). */
  theta?: number;
  phi?: number;
  dist?: number;
  /** XMin, XMax, YMin, YMax, ZMin, ZMax. */
  range?: number[];
  /** XScale, YScale, ZScale: "Auto" or a number, as typed. */
  scale?: string[];
  /** Aspect Ratio x : y : z. */
  aspect?: number[];
  /** Documents saved before Shrink Box and Magnify Box moved the eye: how many times nearer it is than dist. */
  zoom?: number;
  /** View ▸ Hide Box, Hide Axes, Hide Legend and Hide Box End Values; Perspective View. */
  hideBox?: boolean;
  hideAxes?: boolean;
  hideLegend?: boolean;
  hideEnds?: boolean;
  perspective?: boolean;
  /** The tool running on the view: Rotate, Auto Rotation or z Trace. Esc ends it. */
  mode?: "rotate" | "auto" | "ztrace";
  /** z Trace: the trace plane's height. */
  traceZ?: number;
  /** Trace Setup: the plane's colour, steps over the z range, grid lines and transparency. */
  trace?: { colour?: string; steps?: number; res?: number; transparency?: number };
  /** The surface the context menu acts on ("z1", "xp2"): the one last clicked or entered. */
  pick?: string;
  /** Documents saved before eye θ and φ turned the view instead. */
  yaw?: number;
  pitch?: number;
};

/** The handheld's view at the start, and what Range Settings and Trace Setup show then. */
export const EYE = { theta: 35, phi: 160, dist: 1.9 };
export const RANGE3D = [-5, 5, -5, 5, -5, 5];
export const TRACE = { colour: "#3399ff", steps: 20, res: 21, transparency: 20 };
export const LOOK = { xres: 21, yres: 21, transparency: 30, shading: 50, line: "#000000" };
/** One arrow press: 0.05 radians. */
export const STEP_DEG = (0.05 * 180) / Math.PI;
/** Shrink Box and Magnify Box. */
export const BOX_FACTOR = 1.2;
/** Range/Zoom's views, by their keys: x-y-z (o), x-y (z), y-z (x), x-z (y). */
export const ORIENTATIONS: Record<string, [number, number]> = { o: [35, 160], z: [0, 90], x: [90, 180], y: [0, 180] };

export type Resolved3D = {
  theta: number;
  phi: number;
  dist: number;
  range: [number, number, number, number, number, number];
  scale: string[];
  aspect: [number, number, number];
  zoom: number;
  box: boolean;
  axes: boolean;
  legend: boolean;
  ends: boolean;
  perspective: boolean;
  mode: View3D["mode"];
  traceZ: number;
  trace: typeof TRACE;
};

/** Everything the view needs, defaults filled in. */
export function resolve3d(v: View3D | undefined): Resolved3D {
  const r = v?.range?.length === 6 && v.range.every(Number.isFinite) ? v.range : RANGE3D;
  const a = v?.aspect?.length === 3 && v.aspect.every((n) => n > 0) ? v.aspect : [1, 1, 1];
  const dist = (v?.dist ?? EYE.dist) / (v?.zoom ?? 1);
  return {
    theta: v?.theta ?? EYE.theta,
    phi: v?.phi ?? EYE.phi,
    dist,
    range: r as Resolved3D["range"],
    scale: v?.scale ?? ["Auto", "Auto", "Auto"],
    aspect: a as Resolved3D["aspect"],
    // How big the box is drawn, 1 from the distance the view opens at.
    zoom: EYE.dist / dist,
    box: !v?.hideBox,
    axes: !v?.hideAxes,
    legend: !v?.hideLegend,
    ends: !v?.hideEnds,
    perspective: Boolean(v?.perspective),
    mode: v?.mode,
    traceZ: v?.traceZ ?? 0,
    trace: { ...TRACE, ...v?.trace },
  };
}

type Vec = [number, number, number];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rad = (d: number) => (d * Math.PI) / 180;

/**
 * The eye's direction (towards the viewer), and the screen's right and up,
 * in the box's own coordinates.
 */
export function basis(theta: number, phi: number): { eye: Vec; right: Vec; up: Vec } {
  const t = rad(theta);
  const el = rad(180 - phi);
  const h: Vec = [Math.sin(t), -Math.cos(t), 0];
  return {
    eye: [Math.cos(el) * h[0], Math.cos(el) * h[1], Math.sin(el)],
    right: [Math.cos(t), Math.sin(t), 0],
    up: [-Math.sin(el) * h[0], -Math.sin(el) * h[1], Math.cos(el)],
  };
}

/**
 * A point of the graph in the box's coordinates: each axis's range across
 * −1 to 1, stretched by its share of Aspect Ratio.
 */
export function toBox(v: Resolved3D): (x: number, y: number, z: number) => Vec {
  const [x0, x1, y0, y1, z0, z1] = v.range;
  const m = Math.max(...v.aspect);
  const [ax, ay, az] = v.aspect.map((a) => a / m) as Vec;
  return (x, y, z) => [((2 * (x - x0)) / (x1 - x0) - 1) * ax, ((2 * (y - y0)) / (y1 - y0) - 1) * ay, ((2 * (z - z0)) / (z1 - z0) - 1) * az];
}

/**
 * How far the eye is from the box's middle, in its own units: the eye distance
 * counts the box's sides, which are 2 long (checked on a real CX II CAS, from
 * eye distance 0.9 to 5).
 */
export const eyeAway = (v: Resolved3D) => 2 * v.dist;
/** The nearest to the eye anything is drawn in Perspective View, in the same units. */
export const NEAR = 0.05;

/**
 * Where a point of the graph lands: screen x and y in box units from the
 * middle (y upward), and its depth (larger is nearer the eye).
 */
export function projector(v: Resolved3D): (x: number, y: number, z: number) => Vec {
  const box = toBox(v);
  const { eye, right, up } = basis(v.theta, v.phi);
  const far = eyeAway(v);
  return (x, y, z) => {
    const p = box(x, y, z);
    const d = dot(p, eye);
    const f = v.perspective ? far / Math.max(NEAR, far - d) : 1;
    return [dot(p, right) * f, dot(p, up) * f, d];
  };
}

/** The part of a flat polygon where `inside` (linear in x, y and z) isn't negative, cut where it leaves. */
export function clipWhere(poly: Vec[], inside: (q: Vec) => number): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const [va, vb] = [inside(a), inside(b)];
    if (va >= 0) out.push(a);
    if (va >= 0 !== vb >= 0) {
      const t = va / (va - vb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return out;
}

/** The part of a flat polygon (points [x, y, z]) inside the ranges, as the handheld clips a surface to its box. */
export function clipToRange(poly: Vec[], range: readonly number[]): Vec[] {
  let out = poly;
  for (let axis = 0; axis < 3 && out.length; axis++) {
    out = clipWhere(out, (q) => q[axis]! - range[axis * 2]!);
    out = clipWhere(out, (q) => range[axis * 2 + 1]! - q[axis]!);
  }
  return out;
}

/** A tick spacing: the scale typed, or Auto's, the nice step nearest a tenth of the range (1 on −5 to 5). */
export function tickStep(scale: string | undefined, lo: number, hi: number): number {
  const typed = Number(scale);
  if (scale && scale !== "Auto" && typed > 0) return typed;
  const raw = (hi - lo) / 10;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((k) => k * p).reduce((best, s) => (Math.abs(s - raw) < Math.abs(best - raw) ? s : best));
}

/** A number as an end value or a dialog shows it: no trailing zeros, a true minus. */
export const num3 = (v: number) => String(Number(v.toPrecision(10))).replace("-", "−");

// ─── The surfaces ──────────────────────────────────────────────────────────

/** A condition as typed, or as the engine writes one: a |, a comparison, when or piecewise. */
const CONDITION = /[<>≤≥≠|]|(?<!:)=|\b(?:when|piecewise)\(/;
/** The only built-in functions the handheld takes in 3D (each, and the ones left out, tried on a real CX II CAS). */
const TAKEN = new Set(
  ["abs", "sign", "int", "floor", "ceiling", "exp", "ln", "log", "root", "√", "real", "imag", "conj", "arcsin", "arccos", "arctan"].concat(
    ["sin", "cos", "tan", "csc", "sec", "cot"].flatMap((f) => [f, `${f}⁻¹`, `${f}h`, `${f}h⁻¹`]),
  ),
);
/** The engine's names for those in a function's stored body, and what it wraps an answer in. evalf is only ever approx, or a derivative's value, which aren't taken. */
const TAKEN_STORED = new Set(
  ["abs", "sign", "floor", "ceil", "exp", "ln", "log10", "logb", "surd", "sqrt", "re", "im", "conj", "regroup", "normal", "simplify"].concat(
    ["sin", "cos", "tan", "csc", "sec", "cot"].flatMap((f) => [f, `a${f}`, `${f}h`, `a${f}h`]),
  ),
);
/** true or false in a graph: taken, and nothing is drawn. */
const LOGIC = /(?<![\p{L}\p{N}_])(?:true|false)(?![\p{L}\p{N}_(])/iu;
/** What has no name and isn't taken either: x!, a list, a matrix, text, an integral, 5%, 30° and x and y. */
const SIGNS = /[!{["∫%°⇒⇔]|(?<![\p{L}\p{N}_])(?:and|or|not|xor|nand|nor)(?![\p{L}\p{N}_(])/u;
/** 5% and (x+1)° as the engine keeps them in a function: ((5)/100), brackets only a % writes, and (x+1)*acos(-1)/180. */
const STORED_SIGNS = /\(\([\w.]+\)\/100\)|\)\*acos\(-1\)\/180/;
/** round, which the engine keeps worked out (translate.ts). */
const ROUND = "(1+10^(-13))";

/**
 * What the handheld refuses in a 3D graph's expression, or null when it takes
 * it: "condition" for one it has in it, or in a function it calls (h(x) after
 * h(x):=x|x>0; not even k=2 after a | will do), else the name or sign, as
 * written. 3D Graphing works its graphs out with a few functions of its own:
 * max(x,y), Σ and a derivative are "Syntax" when typed, and so are a function
 * using one, a Func block, and k(x+1), which calls k. In a file it draws
 * nothing for them. true and false it takes when typed, a function's own too,
 * and draws nothing (undrawn3d; each checked on a real CX II CAS). `functions` are the problem's
 * own, as engine/client.ts's definedFunctions gives them: what was typed is
 * read where it's kept, and else the engine's working (given: a | was typed,
 * and its value has gone into the body).
 */
export function refused3d(text: string, functions: ReadonlyMap<string, { body: string; source?: string; given?: true }> = new Map()): string | null {
  const seen = new Map<string, string | null>();
  const refused = (t: string, taken: ReadonlySet<string>): string | null => {
    if (CONDITION.test(t)) return "condition";
    let logic = LOGIC.exec(t)?.[0].toLowerCase() ?? null;
    for (const [, name] of t.matchAll(/([\p{L}_√][\p{L}\p{N}_.]*(?:⁻¹)?)\(/gu)) {
      const f = functions.get(name!);
      if (!f) {
        if (!taken.has(name!.toLowerCase())) return `${name}(`;
        continue;
      }
      if (!seen.has(name!)) {
        seen.set(name!, null);
        // A block ({return(…)}) and mod's and det's own working hold signs that aren't the student's condition.
        const working = /^\s*\{|->|ifte\(/.test(f.body) || f.body.includes(ROUND);
        const inside = f.source !== undefined ? refused(f.source, TAKEN) : f.given ? "condition" : working ? "" : refused(f.body, TAKEN_STORED);
        seen.set(name!, inside === null || inside === "condition" || undrawn3d(inside) ? inside : `${name}(`);
      }
      const why = seen.get(name!);
      if (why && !undrawn3d(why)) return why;
      logic ??= why ?? null;
    }
    if (taken === TAKEN_STORED && STORED_SIGNS.test(t)) return "°%";
    return SIGNS.exec(t)?.[0] ?? logic;
  };
  return refused(text, TAKEN);
}
/** Whether what refused3d found is only left undrawn: the handheld takes it when it's typed. */
export const undrawn3d = (what: string) => what === "true" || what === "false";

/** A page's graphs in 3D by name: z1 …, then xp1 … for the parametric ones. */
export function surfaceList(p: GraphsPage): { name: string; hidden?: boolean; look?: Look3D }[] {
  return [...(p.surfaces ?? []).map((s) => ({ name: `z${s.n}`, hidden: s.hidden, look: s.look })), ...(p.psurfaces ?? []).map((s) => ({ name: `xp${s.n}`, hidden: s.hidden, look: s.look }))];
}

/** The surface the context menu acts on: the one picked if it's still there, else the last one shown. */
export function picked3d(p: GraphsPage): string | undefined {
  const all = surfaceList(p);
  const pick = p.view3d?.pick;
  if (pick && all.some((s) => s.name === pick)) return pick;
  return [...all].reverse().find((s) => !s.hidden)?.name;
}

/** The page with one surface changed (by name). */
export function mapSurface(p: GraphsPage, name: string, fn: <T extends { hidden?: boolean; look?: Look3D }>(s: T) => T | null): GraphsPage {
  const m = /^(z|xp)(\d+)$/.exec(name);
  if (!m) return p;
  const n = Number(m[2]);
  const each = <T extends { n: number; hidden?: boolean; look?: Look3D }>(list: T[] | undefined) => (list ?? []).flatMap((s) => (s.n === n ? (fn(s) ?? []) : [s]));
  return m[1] === "z" ? { ...p, surfaces: each(p.surfaces) } : { ...p, psurfaces: each(p.psurfaces) };
}

const withLook = (p: GraphsPage, name: string, patch: Partial<Look3D>) =>
  mapSurface(p, name, (s) => {
    const look = { ...s.look, ...patch };
    for (const k of Object.keys(look) as (keyof Look3D)[]) if (look[k] === undefined) delete look[k];
    return { ...s, look };
  });

const setView = (p: GraphsPage, patch: Partial<View3D>): GraphsPage => {
  const v: View3D = { ...p.view3d, ...patch };
  for (const k of Object.keys(v) as (keyof View3D)[]) if (v[k] === undefined) delete v[k];
  delete v.yaw;
  delete v.pitch;
  return { ...p, view3d: v };
};

/** Turn the view by these many arrow steps across (θ) and up (φ). */
export function turn3d(p: GraphsPage, across: number, up: number): GraphsPage {
  const v = resolve3d(p.view3d);
  const r = (d: number) => Number(d.toFixed(6));
  return setView(p, { theta: r(v.theta - across * STEP_DEG), phi: r(v.phi + up * STEP_DEG) });
}

/** z Trace's plane moved one step up (1) or down (−1), inside the z range. */
export function traceStep3d(p: GraphsPage, dir: number): GraphsPage {
  const v = resolve3d(p.view3d);
  const [, , , , z0, z1] = v.range;
  const step = (z1 - z0) / Math.max(1, v.trace.steps);
  const z = Math.min(z1, Math.max(z0, v.traceZ + dir * step));
  return setView(p, { traceZ: Number(z.toPrecision(12)) });
}

/** z Trace's plane starts at z = 0, or the middle of the range when 0 isn't in it. */
const traceStart = (v: Resolved3D) => (v.range[4] <= 0 && v.range[5] >= 0 ? 0 : (v.range[4] + v.range[5]) / 2);

// ─── Keys ──────────────────────────────────────────────────────────────────

/**
 * A key on the 3D view with the entry line closed, or null when it isn't
 * one of the view's own (it then opens the entry line). The arrows turn the
 * view; with z Trace on, shift ▲ ▼ move the trace plane; r, a, o, z, x and
 * y are the menus' shortcuts, and ÷ or <, × or > shrink and magnify the box.
 */
export function graph3dKey(p: GraphsPage, key: Key): GraphsPage | null {
  const v = resolve3d(p.view3d);
  switch (key.k) {
    case "left":
    case "right":
      return turn3d(p, key.k === "right" ? 1 : -1, 0);
    case "up":
    case "down":
      return turn3d(p, 0, key.k === "up" ? 1 : -1);
    case "selectUp":
    case "selectDown":
      return v.mode === "ztrace" ? traceStep3d(p, key.k === "selectUp" ? 1 : -1) : p;
    case "esc":
      return v.mode ? setView(p, { mode: undefined }) : p;
    case "char": {
      const c = key.c;
      if (c === "a") return graph3dView(p, "auto");
      if (c === "r") return graph3dView(p, "rotate");
      if (c in ORIENTATIONS) return graph3dView(p, `orient:${c}`);
      if (c === "÷" || c === "/" || c === "<") return graph3dView(p, "shrink");
      if (c === "×" || c === "*" || c === ">") return graph3dView(p, "magnify");
      return null;
    }
    default:
      return null;
  }
}

// ─── Menu actions ──────────────────────────────────────────────────────────

/**
 * The 3D menus' actions that change only the page (`g3d:` ids, the part
 * after the colon): the View toggles, Range/Zoom's box and views, the tools
 * and the context menu's Hide, Delete, Hide Label and colours.
 */
export function graph3dView(p: GraphsPage, id: string): GraphsPage {
  const v = resolve3d(p.view3d);
  const pick = picked3d(p);
  switch (id) {
    case "box":
      return setView(p, { hideBox: v.box || undefined });
    case "axes":
      return setView(p, { hideAxes: v.axes || undefined });
    case "legend":
      return setView(p, { hideLegend: v.legend || undefined });
    case "ends":
      return setView(p, { hideEnds: v.ends || undefined });
    case "ortho":
      return setView(p, { perspective: undefined });
    case "persp":
      return setView(p, { perspective: true });
    case "shrink":
      return setView(p, { dist: Number((v.dist * BOX_FACTOR).toPrecision(12)), zoom: undefined });
    case "magnify":
      return setView(p, { dist: Number((v.dist / BOX_FACTOR).toPrecision(12)), zoom: undefined });
    case "rotate":
      return setView(p, { mode: "rotate" });
    // Auto Rotation: a turns it on and off; Esc stops it too.
    case "auto":
      return setView(p, { mode: v.mode === "auto" ? undefined : "auto" });
    case "ztrace":
      return { ...setView(p, { mode: "ztrace", traceZ: traceStart(v) }), editing: null };
    case "pointer":
      return setView(p, { mode: undefined });
    case "hide":
      return pick ? setView(mapSurface(p, pick, (s) => ({ ...s, hidden: true })), { pick: undefined }) : p;
    case "delete":
      return pick ? setView(mapSurface(p, pick, () => null), { pick: undefined }) : p;
    case "label":
      return pick ? withLook(p, pick, { noLabel: surfaceList(p).find((s) => s.name === pick)?.look?.noLabel ? undefined : true }) : p;
  }
  if (id.startsWith("orient:")) {
    const o = ORIENTATIONS[id.slice(7)];
    return o ? setView(p, { theta: o[0], phi: o[1] }) : p;
  }
  if (id.startsWith("pick:")) return setView(p, { pick: id.slice(5) || undefined });
  // Line Color and Fill Color: a swatch's hex.
  const colour = /^(line|fill):(#[0-9a-f]{6})?$/i.exec(id);
  if (colour && pick) return withLook(p, pick, colour[1] === "line" ? { line: colour[2] } : { fill: colour[2], bottom: undefined, vary: undefined });
  return p;
}

type Wizard = Extract<MenuAction, { kind: "wizard" }>;

/** The colour names the dialogs list, in the handheld's swatch order. */
const nameOf = (palette: [string, string][], hex: string | undefined, fallback: string) => palette.find(([, h]) => h.toLowerCase() === hex?.toLowerCase())?.[0] ?? fallback;
const hexOf = (palette: [string, string][], name: string) => palette.find(([n]) => n === name)?.[1];

const STYLES = ["Surface + Wire", "Surface only", "Wire only"];

/**
 * The 3D menus' dialogs, by action id: Range Settings, Aspect Ratio, Trace
 * Setup, Attributes, Custom Plot Colors and Hide/Show. Each builds a
 * `g3d…:` string that graph3dDone takes back. The surface dialogs need one
 * to act on: an error says so when there's none.
 */
export function graph3dWizard(p: GraphsPage, id: string, palette: [string, string][], name?: string): Wizard | { error: string } {
  const v = resolve3d(p.view3d);
  const all = surfaceList(p);
  const pick = name ?? picked3d(p) ?? all[0]?.name;
  const colours = palette.map(([n]) => n);
  switch (id) {
    case "range": {
      const f = (label: string, value: number): WizardField => ({ label, value: num3(value).replace("−", "-") });
      const sc = (label: string, value: string): WizardField => ({ label, value, options: ["Auto"], free: true });
      const [x0, x1, y0, y1, z0, z1] = v.range;
      return {
        kind: "wizard",
        title: "3D Range Settings",
        arrows: false,
        fields: [f("XMin:", x0), f("XMax:", x1), sc("XScale:", v.scale[0] ?? "Auto"), f("YMin:", y0), f("YMax:", y1), sc("YScale:", v.scale[1] ?? "Auto"), f("ZMin:", z0), f("ZMax:", z1), sc("ZScale:", v.scale[2] ?? "Auto"), f("eye θ°:", v.theta), f("eye φ°:", v.phi), f("eye distance:", v.dist)],
        build: "g3drange:" + Array.from({ length: 12 }, (_, i) => `{${i}}`).join(":"),
      };
    }
    case "aspect":
      return { kind: "wizard", title: "Aspect Ratio", note: "x : y : z", arrows: false, fields: v.aspect.map((a, i) => ({ label: `${"xyz"[i]}:`, value: num3(a) })), build: "g3daspect:{0}:{1}:{2}" };
    case "traceSetup":
      return {
        kind: "wizard",
        title: "3D Trace Setup",
        arrows: false,
        fields: [
          { label: "z Trace color:", value: nameOf(palette, v.trace.colour, "Light Blue"), options: colours },
          { label: "Number of z Trace steps:", value: String(v.trace.steps) },
          { label: "z Trace resolution:", value: String(v.trace.res) },
          { label: "z Trace transparency:", value: String(v.trace.transparency) },
        ],
        build: "g3dtrace:{0}:{1}:{2}:{3}",
      };
  }
  if (!pick) return { error: "Error: No graphs on this page" };
  const look = (name: string) => all.find((s) => s.name === name)?.look ?? {};
  const l = look(pick);
  switch (id) {
    case "attributes":
      return {
        kind: "wizard",
        title: "Attributes",
        arrows: false,
        fields: [
          { label: "Graph:", value: pick, options: all.map((s) => s.name) },
          { label: "Style:", value: STYLES[l.style === "surface" ? 1 : l.style === "wire" ? 2 : 0], options: STYLES },
          { label: "x Resolution:", value: String(l.xres ?? LOOK.xres) },
          { label: "y Resolution:", value: String(l.yres ?? LOOK.yres) },
          { label: "Transparency:", value: String(l.transparency ?? LOOK.transparency) },
          { label: "Shading:", value: String(l.shading ?? LOOK.shading) },
        ],
        build: "g3dattrs:{0}:{1}:{2}:{3}:{4}:{5}",
      };
    case "colors": {
      const modes = ["Top/bottom color", "Vary color by height", "Vary color by steepness"];
      const fill = l.fill ?? defaultFill(pick);
      return {
        kind: "wizard",
        title: "Custom Plot Colors",
        arrows: false,
        fields: [
          { label: "Surface color:", value: modes[l.vary === "height" ? 1 : l.vary === "steepness" ? 2 : 0], options: modes },
          { label: "Top:", value: nameOf(palette, fill, "Blue"), options: colours },
          { label: "Bottom:", value: nameOf(palette, l.bottom ?? fill, "Blue"), options: colours },
          { label: "Wire color:", value: nameOf(palette, l.line ?? LOOK.line, "Black"), options: colours },
        ],
        build: `g3dcolors:${pick}:{0}:{1}:{2}:{3}`,
      };
    }
    // Conditional Attributes (the context menu's Conditions…, Actions ▸ Set Conditions with the graph to pick): Show When, and the
    // mesh, top and bottom colours as the handheld's colour numbers.
    case "conditions":
    case "setConditions": {
      const expr = (label: string, value = "", hint = "<Enter expression>"): WizardField => ({ label, value, hint });
      const fields = [expr("Show When:", l.when?.text, "<Enter condition>"), expr("Mesh Color:", l.by?.line?.text), expr("Top Color:", l.by?.fill?.text), expr("Bottom Color:", l.by?.bottom?.text)];
      if (id === "conditions" || all.length === 1) return { kind: "wizard", title: "Conditional Attributes", arrows: false, fields, aside: COLOURS_ASIDE, build: `g3dwhen:${pick}:{0}:{1}:{2}:{3}` };
      // The handheld's tool takes a click on the graph; here it's picked from a list.
      return {
        kind: "wizard",
        title: "Set Conditions",
        arrows: false,
        fields: [{ label: "Graph:", value: pick, options: all.map((s) => s.name) }],
        build: "",
        then: ([name]) => graph3dWizard(p, "conditions", palette, name) as Extract<MenuAction, { kind: "wizard" }>,
      };
    }
    case "hideShow": {
      const list = all.slice(0, 12);
      return {
        kind: "wizard",
        title: "Hide/Show",
        arrows: false,
        fields: list.map((s) => ({ label: `Show ${s.name}`, value: s.hidden ? "No" : "Yes", check: true })),
        build: `g3dhideshow:${list.map((s) => s.name).join(",")}:${list.map((_, i) => `{${i}}`).join(":")}`,
      };
    }
  }
  return { error: "Error: Not available in 3D Graphing" };
}

/** A whole number typed into a dialog, inside lo..hi, or NaN. */
const whole = (s: string | undefined, lo: number, hi: number) => {
  const n = Number(s?.trim());
  return Number.isInteger(n) && n >= lo && n <= hi ? n : NaN;
};

/**
 * A 3D dialog's OK: the page with its values, or the error the handheld
 * shows for a value it can't take. `built` is the wizard's build string;
 * numbers in Range Settings may be arithmetic, worked out by `evaluate`.
 */
export function graph3dDone(p: GraphsPage, built: string, palette: [string, string][], evaluate: (s: string) => number = Number, toGiac: (s: string) => string = (s) => s): GraphsPage | { error: string } {
  const [kind, ...parts] = built.split(":");
  const bad = { error: "Error: Invalid value(s)" };
  switch (kind) {
    case "g3drange": {
      const n = parts.map((s) => evaluate(s.trim().replace("−", "-")));
      const [x0, x1, , y0, y1, , z0, z1, , theta, phi, dist] = n;
      const scale = [parts[2], parts[5], parts[8]].map((s) => (!s?.trim() || s.trim() === "Auto" ? "Auto" : s.trim()));
      const scalesOk = scale.every((s) => s === "Auto" || evaluate(s) > 0);
      const nums = [x0, x1, y0, y1, z0, z1, theta, phi, dist];
      if (!nums.every((x) => Number.isFinite(x)) || !scalesOk || !(dist! > 0)) return bad;
      // The handheld's words for it (checked on a real CX II CAS).
      if (x0! >= x1! || y0! >= y1! || z0! >= z1!) return { error: "Error: Invalid value(s). Minimums must be smaller than maximums" };
      return setView(p, { range: [x0!, x1!, y0!, y1!, z0!, z1!], scale: scale.every((s) => s === "Auto") ? undefined : scale, theta, phi, dist, zoom: undefined });
    }
    case "g3daspect": {
      const a = parts.map((s) => evaluate(s.trim()));
      if (a.length !== 3 || !a.every((x) => Number.isFinite(x) && x > 0)) return bad;
      return setView(p, { aspect: a.every((x) => x === a[0]) ? undefined : a });
    }
    case "g3dtrace": {
      const [colour, steps, res, tr] = parts;
      const t = { colour: hexOf(palette, colour ?? "") ?? TRACE.colour, steps: whole(steps, 1, 1000), res: whole(res, 2, 100), transparency: whole(tr, 0, 100) };
      if (![t.steps, t.res, t.transparency].every(Number.isFinite)) return bad;
      return setView(p, { trace: t });
    }
    case "g3dattrs": {
      const [name, style, xr, yr, tr, sh] = parts;
      const look = { xres: whole(xr, 2, 200), yres: whole(yr, 2, 200), transparency: whole(tr, 0, 100), shading: whole(sh, 0, 100) };
      if (!Object.values(look).every(Number.isFinite)) return bad;
      const s = STYLES.indexOf(style ?? "");
      return setView(withLook(p, name ?? "", { ...look, style: s === 1 ? "surface" : s === 2 ? "wire" : undefined }), { pick: name });
    }
    case "g3dcolors": {
      const [name, mode, top, bottom, wire] = parts;
      const vary = mode === "Vary color by height" ? "height" : mode === "Vary color by steepness" ? "steepness" : undefined;
      return withLook(p, name ?? "", { vary, fill: hexOf(palette, top ?? ""), bottom: hexOf(palette, bottom ?? ""), line: hexOf(palette, wire ?? "") });
    }
    case "g3dwhen": {
      const [name, ...typed] = parts.map((s) => s.trim());
      try {
        const [when, line, fill, bottom] = [0, 1, 2, 3].map((i) => (typed[i] ? { text: typed[i], giac: toGiac(typed[i]) } : undefined));
        const by = line || fill || bottom ? { ...(line ? { line } : {}), ...(fill ? { fill } : {}), ...(bottom ? { bottom } : {}) } : undefined;
        const q = withLook(p, name ?? "", { when, by });
        // One with a Show When isn't hidden any other way (checked on a real CX II CAS).
        return when ? mapSurface(q, name ?? "", (s) => ({ ...s, hidden: undefined })) : q;
      } catch {
        return { error: "Error: Syntax" };
      }
    }
    case "g3dhideshow": {
      const names = (parts[0] ?? "").split(",");
      return names.reduce((q, name, i) => mapSurface(q, name, (s) => ({ ...s, hidden: parts[i + 1] === "No" || undefined })), p);
    }
  }
  return p;
}

// ─── Colours ───────────────────────────────────────────────────────────────

/** The handheld fills z1 blue, z2 red, z3 black, z4 magenta, z5 green, z6 orange and z7 brown, then round again, and xp1, xp2 … the same (checked on a real CX II CAS). */
const FILLS = ["#0000ff", "#ff0000", "#000000", "#ff00ff", "#008000", "#ff9933", "#993300"];
export function defaultFill(name: string): string {
  const n = Number(/^(?:z|xp)(\d+)$/.exec(name)?.[1] ?? 1) - 1;
  return FILLS[n % FILLS.length]!;
}

/**
 * A surface's colour where its normal is `n`, under the light: white, from
 * over the eye's right shoulder (1 right, 1 up and 2 back towards the eye),
 * added by the cube of how squarely the surface faces it, times Shading. So
 * a surface turned away keeps its own colour, and one facing the light at
 * Shading 100 is white. The side seen is the side lit (all measured on a
 * real CX II CAS, over 40 planes and two views).
 */
export function lit(colour: [number, number, number], n: Vec, theta: number, phi: number, shading: number): [number, number, number] {
  const { eye, right, up } = basis(theta, phi);
  const side = Math.sign(dot(n, eye)) / (Math.hypot(...n) || 1);
  const facing = ((dot(n, right) + dot(n, up) + 2 * dot(n, eye)) * side) / Math.sqrt(6);
  const white = (shading / 100) * Math.max(0, facing) ** 3;
  return colour.map((c) => Math.round(c + (255 - c) * white)) as [number, number, number];
}

/** A colour along blue → green → red for t from 0 to 1 (Vary color by height or steepness). */
export function rampColour(t: number): [number, number, number] {
  const u = Math.min(1, Math.max(0, t));
  const h = (1 - u) * 240;
  const f = (k: number) => {
    const a = (k + h / 30) % 12;
    return Math.round(255 * (0.5 - 0.45 * Math.max(-1, Math.min(a - 3, 9 - a, 1))));
  };
  return [f(0), f(8), f(4)];
}
