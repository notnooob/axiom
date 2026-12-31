// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the pointer is over on a Graphs page, and what a click, Pin or
 * Delete does to it. On the handheld the ctrl menu follows the pointer: over
 * empty graph paper it's the page's, over the axes the axes', over a graph,
 * its label, a text or an axis' number each has its own, and over one of
 * several selected objects it's the selection's (checked on a real CX II
 * CAS). The view (graphs-app.tsx) works out the target; this file is the
 * rest, pure.
 */
import { graphsOf, ownerFn } from "./family";
import { functionMarks, relationMarks } from "./model";
import type { GraphsPage } from "../state/document";
import { parStart } from "./graph-keys";

/** A graph on the page: a function, a relation, or a parametric (or polar) curve. */
export type GraphRef = { kind: "fn"; n: number } | { kind: "rel"; n: number } | { kind: "par"; n: number; polar?: boolean };

/** What a label can belong to: a graph, or a sequence (u1) or Custom plot (p1), which only their labels stand for here. */
export type Labelled = GraphRef | { kind: "seq"; n: number } | { kind: "custom"; n: number };

/** Something on the page that can be clicked, selected and pinned. */
export type GraphObj = GraphRef | { kind: "label"; of: Labelled } | { kind: "text"; i: number };

/** What Set Conditions takes on the axes: both of them, either's name, a window end's number or a first tick's, each with its own (checked on a real CX II CAS). */
export type AxisPart = "axes" | "axis:x" | "axis:y" | "axis:xmin" | "axis:xmax" | "axis:ymin" | "axis:ymax" | "axis:xscl" | "axis:yscl";
/** Those by the names Actions ▸ Set Conditions lists them under. end: only while the window's end values show. */
export const AXIS_PARTS: { name: string; key: AxisPart; end?: boolean }[] = [
  { name: "axes", key: "axes" },
  { name: "x-axis name", key: "axis:x" },
  { name: "y-axis name", key: "axis:y" },
  { name: "XMin number", key: "axis:xmin", end: true },
  { name: "XMax number", key: "axis:xmax", end: true },
  { name: "YMin number", key: "axis:ymin", end: true },
  { name: "YMax number", key: "axis:ymax", end: true },
  { name: "x tick number", key: "axis:xscl" },
  { name: "y tick number", key: "axis:yscl" },
];
export const isAxisPart = (key: string): key is AxisPart => key === "axes" || key.startsWith("axis:");

/**
 * What's under the pointer: the page itself, the axes, one's name, one of the axes'
 * numbers (`end`: a window end value, else the first tick's number), or an object.
 */
export type GraphTarget = { kind: "page" } | { kind: "axes" } | { kind: "axisName"; part: "axis:x" | "axis:y" } | { kind: "value"; end: boolean; part: AxisPart } | GraphObj;

/** What the ctrl menu is for: the target, or several selected objects at once. */
export type GraphMenuFor = GraphTarget | { kind: "multi"; keys: string[] };

export const PAGE: GraphTarget = { kind: "page" };

const graphKey = (g: Labelled) =>
  g.kind === "fn" ? `f${g.n}` : g.kind === "rel" ? `rel${g.n}` : g.kind === "seq" ? `u${g.n}` : g.kind === "custom" ? `p${g.n}` : `${g.polar ? "r" : "x"}${g.n}`;

/** An object's key, as kept in `pinned` and `picked`: f1, rel2, x1 (parametric), r1 (polar), label:f1 (a sequence's and a Custom plot's too: label:u1, label:p1), text:0. */
export function objKey(o: GraphObj): string {
  if (o.kind === "label") return `label:${graphKey(o.of)}`;
  if (o.kind === "text") return `text:${o.i}`;
  return graphKey(o);
}

/** The object a key names (objKey's reverse), or null. */
export function objOf(key: string): GraphObj | null {
  const label = key.startsWith("label:");
  const k = label ? key.slice(6) : key;
  let m = /^text:(\d+)$/.exec(k);
  if (m) return label ? null : { kind: "text", i: Number(m[1]) };
  m = /^(f|rel|x|r|u|p)(\d+)$/.exec(k);
  if (!m) return null;
  const n = Number(m[2]);
  if (m[1] === "u" || m[1] === "p") return label ? { kind: "label", of: { kind: m[1] === "u" ? "seq" : "custom", n } } : null;
  const g: GraphRef = m[1] === "f" ? { kind: "fn", n } : m[1] === "rel" ? { kind: "rel", n } : { kind: "par", n, ...(m[1] === "r" ? { polar: true } : {}) };
  return label ? { kind: "label", of: g } : g;
}

export const isObj = (t: GraphTarget | GraphMenuFor): t is GraphObj => t.kind === "fn" || t.kind === "rel" || t.kind === "par" || t.kind === "label" || t.kind === "text";

/** Whether an object is pinned in place. */
export const isPinned = (p: GraphsPage, o: GraphObj) => (p.pinned ?? []).includes(objKey(o));

/**
 * Whether an object can be pinned: a parametric or polar curve can't (it
 * can't be dragged either), so the handheld greys Pin on it (checked on a
 * real CX II CAS).
 */
export const canPin = (o: GraphObj) => o.kind !== "par";

/**
 * Pin, or Unpin, as the menu for these objects reads: Unpin once every one
 * that can be pinned is, Pin otherwise.
 */
export function pinsAll(p: GraphsPage, objs: GraphObj[]): boolean {
  const can = objs.filter(canPin);
  return can.length > 0 && can.every((o) => isPinned(p, o));
}

/** Pin these objects in place, or unpin them when they all are (one undo-free change, saved with the page). */
export function togglePins(p: GraphsPage, objs: GraphObj[]): GraphsPage {
  const keys = objs.filter(canPin).map(objKey);
  if (!keys.length) return p;
  const had = p.pinned ?? [];
  const next = pinsAll(p, objs) ? had.filter((k) => !keys.includes(k)) : [...had, ...keys.filter((k) => !had.includes(k))];
  return { ...p, pinned: next.length ? next : undefined };
}

/**
 * A click with the pointer: on an object it joins the selection (the
 * handheld selects one object per click, keeping the others, and says
 * "multi-select" once there are two); on empty graph paper the selection
 * goes. A function clicked is also the one its context menu acts on (pick).
 */
export function clickObj(p: GraphsPage, o: GraphObj | null): GraphsPage {
  if (!o) return p.picked || p.pick !== undefined ? { ...p, picked: undefined, pick: undefined } : p;
  const key = objKey(o);
  const had = p.picked ?? [];
  const picked = had.includes(key) ? had : [...had, key];
  const pick = o.kind === "fn" ? o.n : p.pick;
  return picked === had && pick === p.pick ? p : { ...p, picked, pick };
}

/** The objects selected, as objects. */
export const pickedObjs = (p: GraphsPage): GraphObj[] => (p.picked ?? []).map(objOf).filter((o): o is GraphObj => o !== null);

/**
 * What the ctrl menu is for, with the pointer over `t`: one of several
 * selected objects gives the selection's menu; the axes, once the page is
 * pinned, are part of the pinned background and give the page's (checked on
 * a real CX II CAS).
 */
export function menuFor(p: GraphsPage, t: GraphTarget): GraphMenuFor {
  if (t.kind === "axes" && (p.pinAll || !p.axes)) return PAGE;
  if (isObj(t)) {
    const keys = p.picked ?? [];
    if (keys.length > 1 && keys.includes(objKey(t))) return { kind: "multi", keys };
  }
  return t;
}

/** A graph's own colour key on the page: what Color ▸ Line Color sets. */
function recolour(p: GraphsPage, g: Labelled, hex: string | undefined): GraphsPage {
  if (g.kind === "seq") return { ...p, sequences: (p.sequences ?? []).map((s) => (s.n === g.n ? { ...s, colour: hex } : s)) };
  if (g.kind === "custom") return { ...p, customPlots: (p.customPlots ?? []).map((c) => (c.n === g.n ? { ...c, colour: hex } : c)) };
  if (g.kind === "fn") return { ...p, functions: p.functions.map((f) => (f.n === g.n ? { ...f, attrs: { ...f.attrs, colour: hex } } : f)) };
  if (g.kind === "rel") return { ...p, relations: (p.relations ?? []).map((r) => (r.n === g.n ? { ...r, colour: hex } : r)) };
  return { ...p, parametrics: (p.parametrics ?? []).map((c) => (c.n === g.n && !c.polar === !g.polar ? { ...c, colour: hex } : c)) };
}

/** Color ▸ Line Color on objects: a graph, or a graph's label (it's drawn in its graph's colour), takes the colour; a text has no line. */
export function colourObjs(p: GraphsPage, objs: GraphObj[], hex: string | undefined): GraphsPage {
  let q = p;
  for (const o of objs) if (o.kind !== "text") q = recolour(q, o.kind === "label" ? o.of : o, hex || undefined);
  return q;
}

/** Hide a graph (it stays on the page, as Hide/Show shows), or a graph's label on its own. */
export function hideObj(p: GraphsPage, o: GraphObj): GraphsPage {
  if (o.kind === "label") {
    const key = objKey(o);
    return (p.hiddenLabels ?? []).includes(key) ? p : { ...p, hiddenLabels: [...(p.hiddenLabels ?? []), key] };
  }
  if (o.kind === "fn") return { ...p, functions: p.functions.map((f) => (f.n === o.n ? { ...f, hidden: true } : f)), pick: p.pick === o.n ? undefined : p.pick };
  if (o.kind === "rel") return { ...p, relations: (p.relations ?? []).map((r) => (r.n === o.n ? { ...r, hidden: true } : r)) };
  if (o.kind === "par") return { ...p, parametrics: (p.parametrics ?? []).map((c) => (c.n === o.n && !c.polar === !o.polar ? { ...c, hidden: true } : c)) };
  return p;
}

/**
 * Delete objects: a graph goes with its marks; a graph's label goes on its
 * own (the handheld deletes just the label, as it hides just the label); a
 * text goes and the texts after it move up, their pins with them.
 */
export function deleteObjs(p: GraphsPage, objs: GraphObj[]): GraphsPage {
  let q: GraphsPage = p;
  const keys = new Set(objs.map(objKey));
  const gone = (g: GraphRef) => keys.has(objKey(g));
  if (objs.some((o) => o.kind === "fn")) {
    const fns = new Set(objs.flatMap((o) => (o.kind === "fn" ? [o.n] : [])));
    q = { ...q, functions: q.functions.filter((f) => !fns.has(f.n)), marks: functionMarks(q.marks, (n) => fns.has(n)) };
    if (q.pick !== undefined && fns.has(q.pick)) q = { ...q, pick: undefined };
  }
  if (objs.some((o) => o.kind === "rel")) q = { ...q, relations: (q.relations ?? []).filter((r) => !gone({ kind: "rel", n: r.n })), marks: objs.reduce((marks, o) => (o.kind === "rel" ? relationMarks(marks, o.n) : marks), q.marks) };
  if (objs.some((o) => o.kind === "par")) q = { ...q, parametrics: (q.parametrics ?? []).filter((c) => !gone({ kind: "par", n: c.n, polar: c.polar })) };
  for (const o of objs) if (o.kind === "label") q = hideObj(q, o);
  const texts = objs.flatMap((o) => (o.kind === "text" ? [o.i] : []));
  // A graph takes its label's conditions with it.
  const kept = Object.entries(q.labelConds ?? {}).filter(([k]) => !keys.has(k.slice(6)));
  if (kept.length !== Object.keys(q.labelConds ?? {}).length) q = { ...q, labelConds: kept.length ? Object.fromEntries(kept) : undefined };
  // What's left pinned: none of what was deleted, and each later text's pin follows it up.
  const shift = (i: number) => i - texts.filter((t) => t < i).length;
  let pinned = (q.pinned ?? []).filter((k) => !keys.has(k));
  if (texts.length) {
    q = { ...q, texts: (q.texts ?? []).filter((_, i) => !texts.includes(i)) };
    pinned = pinned.map((k) => {
      const o = objOf(k);
      return o?.kind === "text" ? objKey({ kind: "text", i: shift(o.i) }) : k;
    });
  }
  return { ...q, pinned: pinned.length ? pinned : undefined, picked: undefined };
}

/** Trace ▸ Graph Trace from a graph's own menu: the trace starts on that graph. */
export function traceOn(p: GraphsPage, g: GraphRef): GraphsPage {
  const w = p.window;
  const x = w.xmin < 0 && w.xmax > 0 ? 0 : (w.xmin + w.xmax) / 2;
  // A family's trace starts on its first graph.
  if (g.kind === "fn") return { ...p, editing: null, tool: { kind: "trace", fn: graphsOf(p).find((n) => ownerFn(n) === g.n) ?? g.n, x } };
  const fn = p.functions[0]?.n ?? 1;
  if (g.kind === "rel") return { ...p, editing: null, tool: { kind: "trace", fn, x, curve: { kind: "rel", n: g.n, at: NaN } } };
  const c = (p.parametrics ?? []).find((q) => q.n === g.n && !q.polar === !g.polar);
  if (!c) return p;
  return { ...p, editing: null, tool: { kind: "trace", fn, x, curve: { kind: "par", n: g.n, at: parStart(c), ...(g.polar ? { polar: true } : {}) } } };
}

/** The graphs' labels hidden on their own (Hide or Delete on a label); a function's comes back when it's entered again. */
export const labelHidden = (p: GraphsPage, g: Labelled) => (p.hiddenLabels ?? []).includes(objKey({ kind: "label", of: g }));

/** A graph entered again shows its label again. */
export function showLabel(p: GraphsPage, g: Labelled): GraphsPage {
  const key = objKey({ kind: "label", of: g });
  if (!(p.hiddenLabels ?? []).includes(key)) return p;
  const rest = (p.hiddenLabels ?? []).filter((k) => k !== key);
  return { ...p, hiddenLabels: rest.length ? rest : undefined };
}

/**
 * The pointer's words beside an object, as the handheld writes them: "graph
 * f1", "parametric graph x1,y1", "polar graph r1", "relation plot rel1", "axes", "text" (checked on a real CX II
 * CAS).
 */
export function targetTip(t: GraphTarget): string {
  switch (t.kind) {
    case "fn":
      return `graph f${t.n}`;
    case "rel":
      return `relation plot rel${t.n}`;
    case "par":
      return t.polar ? `polar graph r${t.n}` : `parametric graph x${t.n},y${t.n}`;
    case "axes":
      return "axes";
    case "axisName":
      return "label";
    case "label":
    case "text":
      return "text";
    case "value":
      return "text";
    default:
      return "";
  }
}

/**
 * Whether a point (in pixels, from the graph area's top left) is on an axis:
 * within `reach` pixels of the x axis or the y axis, where they're drawn.
 */
export function onAxes(p: Pick<GraphsPage, "axes" | "window" | "hideAnalytic">, W: number, H: number, x: number, y: number, reach = 4): boolean {
  if (!p.axes || p.hideAnalytic || !W || !H) return false;
  const w = p.window;
  const ax = Math.min(Math.max(((w.ymax - 0) / (w.ymax - w.ymin)) * H, 0), H);
  const ay = Math.min(Math.max(((0 - w.xmin) / (w.xmax - w.xmin)) * W, 0), W);
  return Math.abs(y - ax) <= reach || Math.abs(x - ay) <= reach;
}

/**
 * Whether a point (pixels) is within `reach` pixels of a curve drawn through
 * pts (graph units, through px and py); a gap (a non-finite point) breaks it.
 */
export function nearCurve(pts: [number, number][], px: (x: number) => number, py: (y: number) => number, X: number, Y: number, reach: number): boolean {
  let prev: [number, number] | null = null;
  for (const [gx, gy] of pts) {
    if (!Number.isFinite(gx) || !Number.isFinite(gy)) {
      prev = null;
      continue;
    }
    const q: [number, number] = [px(gx), py(gy)];
    const [ax, ay] = prev ?? q;
    const [dx, dy] = [q[0] - ax, q[1] - ay];
    const len = dx * dx + dy * dy;
    const k = len ? Math.max(0, Math.min(1, ((X - ax) * dx + (Y - ay) * dy) / len)) : 0;
    if (Math.hypot(ax + k * dx - X, ay + k * dy - Y) <= reach) return true;
    prev = q;
  }
  return false;
}
