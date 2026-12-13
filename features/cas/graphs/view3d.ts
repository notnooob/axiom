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
 * (◄ ► change θ, ▲ ▼ change φ); Shrink Box and Magnify Box scale it by 1.2;
 * the x-y, y-z and x-z views are θ, φ = 0, 90 / 90, 180 / 0, 180. φ is 90
 * looking straight down and 180 looking level, so the eye is 180 − φ
 * degrees above the x-y plane.
 */
import type { Key } from "../keys";
import type { MenuAction, WizardField } from "../menus/types";
import type { GraphsPage } from "../state/document";
import { conditionColour } from "./colours";

/** A surface's look: Attributes (style, resolution, transparency, shading) and Color. */
export type Look3D = {
  /** Surface + Wire (unset), Surface only, Wire only. */
  style?: "surface" | "wire";
  /** Grid lines across x (or t) and y (or u): 21 by default. */
  xres?: number;
  yres?: number;
  /** 0 (solid) to 100; 30 by default. */
  transparency?: number;
  /** How much the light darkens a patch turned away from it: 0 to 100, 50 by default. */
  shading?: number;
  /** Line Color (the wire, black by default) and Fill Color (the surface; both sides). */
  line?: string;
  fill?: string;
  /** Custom Plot Colors: the underside's own colour, or the colour following height or steepness. */
  bottom?: string;
  vary?: "height" | "steepness";
  /** The context menu's Hide Label: the surface stays but its definition isn't listed. */
  noLabel?: boolean;
  /** Conditional Attributes' Show When: the surface is drawn only where this holds (as typed, and for the engine). */
  when?: { text: string; giac: string };
};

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
  /** Shrink Box and Magnify Box: how big the box is drawn, 1 at the start. */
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
  return {
    theta: v?.theta ?? EYE.theta,
    phi: v?.phi ?? EYE.phi,
    dist: v?.dist ?? EYE.dist,
    range: r as Resolved3D["range"],
    scale: v?.scale ?? ["Auto", "Auto", "Auto"],
    aspect: a as Resolved3D["aspect"],
    zoom: v?.zoom ?? 1,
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

/** How far the eye is, in box units, for Perspective View: the handheld's eye distance 1.9 looks about 4.4 half-boxes away. */
const EYE_UNITS = 2.3;

/**
 * Where a point of the graph lands: screen x and y in box units from the
 * middle (y upward), and its depth (larger is nearer the eye).
 */
export function projector(v: Resolved3D): (x: number, y: number, z: number) => Vec {
  const box = toBox(v);
  const { eye, right, up } = basis(v.theta, v.phi);
  const far = Math.max(1.8, v.dist * EYE_UNITS);
  return (x, y, z) => {
    const p = box(x, y, z);
    const d = dot(p, eye);
    const f = v.perspective ? far / (far - d) : 1;
    return [dot(p, right) * f, dot(p, up) * f, d];
  };
}

/** The part of a flat polygon (points [x, y, z]) inside the ranges, cut where it leaves, as the handheld clips a surface to its box. */
export function clipToRange(poly: Vec[], range: readonly number[]): Vec[] {
  let out = poly;
  for (let axis = 0; axis < 3 && out.length; axis++) {
    for (const [bound, keep] of [
      [range[axis * 2]!, (q: number, b: number) => q >= b],
      [range[axis * 2 + 1]!, (q: number, b: number) => q <= b],
    ] as const) {
      const src = out;
      out = [];
      for (let i = 0; i < src.length; i++) {
        const a = src[i]!;
        const b = src[(i + 1) % src.length]!;
        const ina = keep(a[axis]!, bound);
        const inb = keep(b[axis]!, bound);
        if (ina) out.push(a);
        if (ina !== inb) {
          const t = (bound - a[axis]!) / (b[axis]! - a[axis]!);
          out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
        }
      }
    }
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
      return setView(p, { zoom: Number((v.zoom / BOX_FACTOR).toPrecision(12)) });
    case "magnify":
      return setView(p, { zoom: Number((v.zoom * BOX_FACTOR).toPrecision(12)) });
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
export function graph3dWizard(p: GraphsPage, id: string, palette: [string, string][]): Wizard | { error: string } {
  const v = resolve3d(p.view3d);
  const all = surfaceList(p);
  const pick = picked3d(p) ?? all[0]?.name;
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
    // mesh, top and bottom colours as the handheld's colour numbers 1 to 15.
    case "conditions":
    case "setConditions": {
      const expr = (label: string, value = ""): WizardField => ({ label, value, hint: "<Enter expression>" });
      const fields = [expr("Show When:", l.when?.text), expr("Mesh Color:"), expr("Top Color:"), expr("Bottom Color:")];
      return id === "conditions"
        ? { kind: "wizard", title: "Conditional Attributes", arrows: false, fields, build: `g3dwhen:${pick}:{0}:{1}:{2}:{3}` }
        : { kind: "wizard", title: "Conditional Attributes", arrows: false, fields: [{ label: "Graph:", value: pick, options: all.map((s) => s.name) }, ...fields], build: "g3dwhen:{0}:{1}:{2}:{3}:{4}" };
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
      return setView(p, { range: [x0!, x1!, y0!, y1!, z0!, z1!], scale: scale.every((s) => s === "Auto") ? undefined : scale, theta, phi, dist });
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
      const [name, when, ...cols] = parts.map((s) => s.trim());
      const colours = cols.map((c) => (c ? conditionColour(evaluate(c)) : undefined));
      if (cols.some((c, i) => c && !colours[i])) return bad;
      let giac: string;
      try {
        giac = when ? toGiac(when) : "";
      } catch {
        return { error: "Error: Syntax" };
      }
      const [mesh, top, bottom] = colours;
      return withLook(p, name ?? "", { when: when ? { text: when, giac } : undefined, ...(mesh ? { line: mesh } : {}), ...(top ? { fill: top, vary: undefined } : {}), ...(bottom ? { bottom } : {}) });
    }
    case "g3dhideshow": {
      const names = (parts[0] ?? "").split(",");
      return names.reduce((q, name, i) => mapSurface(q, name, (s) => ({ ...s, hidden: parts[i + 1] === "No" || undefined })), p);
    }
  }
  return p;
}

// ─── Colours ───────────────────────────────────────────────────────────────

/** The handheld fills z1 blue, z2 dark grey, z3 red, z4 magenta, z5 green and z6 gold, then round again (checked on a real CX II CAS). */
const FILLS = ["#5555ff", "#484848", "#ff4a4a", "#e83ee8", "#45a845", "#c8b450"];
export function defaultFill(name: string): string {
  const m = /^(z|xp)(\d+)$/.exec(name);
  const n = m ? Number(m[2]) - 1 + (m[1] === "xp" ? 3 : 0) : 0;
  return FILLS[n % FILLS.length]!;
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
