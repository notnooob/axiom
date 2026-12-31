// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import type { Key } from "../keys";
import { parse } from "../math/ast";
import * as E from "../math/editor";
import { astToRow, chars, rowToLinear } from "../math/tree";
import { shownWindow, showsPlane, type GraphsPage } from "../state/document";
import { graphsOf } from "./family";
import { boxWindow, fnName, isPar, pixelAt, pixelOf, PLOT_PX, snapToPixel, zoomAbout, type AnalyzeKind, type TraceStop } from "./model";
import { openTable, sortFns, tableKey, type TableFn, type TableResult } from "../table/fn-table";
import { graph3dKey, picked3d } from "./view3d";

/**
 * The Graphs page's response to a key. Defining a function and finishing an
 * analysis need the engine, so those come back as effects.
 */
export type GraphEffect =
  | { define: { n: number; text: string } }
  | { relation: { n: number; text: string } }
  | { parametric: { n: number; texts: string[]; polar?: boolean } }
  | { de: { n: number; texts: string[] } }
  | { sequence: { n: number; texts: string[] } }
  /** A scatter plot's x and y lists, as typed. */
  | { scatter: { n: number; texts: string[] } }
  | { surface: { n: number; text: string } }
  /** xp(n), yp(n), zp(n) as typed, and the 3D Plot Parameters' tmin, tmax, umin, umax. */
  | { psurface: { n: number; texts: string[]; range: string[] } }
  /** The parametric entry's … button: open 3D Plot Parameters. */
  | { plotParams: true }
  /** other: the second function for an intersection (the assistant names it); otherwise the first other one shown. */
  | { analyze: { type: AnalyzeKind; fn: number; other?: number; a: number; b: number } }
  /** dy/dx at x of function fn, left on the graph. */
  | { slope: { fn: number; x: number } }
  | null;

/**
 * The next function number: the lowest not used on this page or anywhere
 * else in the problem (`taken`: other Graphs pages and f1, f2 … defined in
 * the Calculator), as on the handheld, where f1, f2, f3 … run across a
 * problem's pages.
 */
export function nextFree(p: GraphsPage, taken: ReadonlySet<number> = new Set()): number {
  const used = new Set([...taken, ...p.functions.map((f) => f.n)]);
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

/** Open the entry line on f(n), loaded with its current definition. */
export function openEntry(p: GraphsPage, n = nextFree(p)): GraphsPage {
  const f = p.functions.find((x) => x.n === n);
  let row = f?.row ?? [];
  if (f && !row.length) {
    try {
      row = astToRow(parse(f.text));
    } catch {
      row = chars(f.text);
    }
  }
  return { ...p, editing: n, entryKind: undefined, edit: E.setRow(row), tool: null };
}

const nextRel = (p: GraphsPage) => Math.max(0, ...(p.relations ?? []).map((r) => r.n)) + 1;

/** The next parametric (or polar) curve's number: the two kinds are numbered apart, x1 and r1, as on the handheld. */
const nextPar = (p: GraphsPage, polar = false) => Math.max(0, ...(p.parametrics ?? []).filter((r) => !r.polar === !polar).map((r) => r.n)) + 1;

/**
 * Open the parametric entry line on x(n)/y(n): five fields, x(t), y(t),
 * tmin, tmax and tstep, defaulting to 0 ≤ t ≤ 6.28 in steps of 0.13 (0 to
 * 360 in steps of 7.5 in degrees), as on the handheld.
 */
export function openParametric(p: GraphsPage, degrees = false, n = nextPar(p)): GraphsPage {
  const c = (p.parametrics ?? []).find((x) => isPar(x, n));
  const num = (v: number) => chars(String(Number(v.toPrecision(6))));
  const rows = c
    ? [c.xRow, c.yRow, num(c.tmin), num(c.tmax), num(c.tstep)]
    : [[], [], chars("0"), chars(degrees ? "360" : "6.28"), chars(degrees ? "7.5" : "0.13")];
  return { ...p, editing: n, entryKind: "par", parDraft: { field: 0, rows }, edit: E.setRow(rows[0]!), tool: null };
}

/**
 * Open the polar entry line on r(n): r(θ), then θmin, θmax and θstep,
 * defaulting to 0 ≤ θ ≤ 6.28 in steps of 0.13 (0 to 360 in steps of 7.5 in
 * degrees), as on the handheld. Polar curves are numbered apart from the
 * parametric ones (r1 beside x1), as on the handheld.
 */
export function openPolar(p: GraphsPage, degrees = false, n = nextPar(p, true)): GraphsPage {
  const c = (p.parametrics ?? []).find((x) => isPar(x, n, true));
  const num = (v: number) => chars(String(Number(v.toPrecision(6))));
  const rows = c ? [c.xRow, num(c.tmin), num(c.tmax), num(c.tstep)] : [[], chars("0"), chars(degrees ? "360" : "6.28"), chars(degrees ? "7.5" : "0.13")];
  return { ...p, editing: n, entryKind: "par", parDraft: { field: 0, rows, polar: true }, edit: E.setRow(rows[0]!), tool: null };
}

/** Open the z entry line on z(n): the next new surface, or one to edit. */
export function openSurface(p: GraphsPage, n = Math.max(0, ...(p.surfaces ?? []).map((s) => s.n)) + 1): GraphsPage {
  const s = (p.surfaces ?? []).find((x) => x.n === n);
  return { ...p, editing: n, entryKind: "z", parDraft: undefined, edit: E.setRow(s?.row ?? []), tool: null };
}

/** A typed definition as an entry row, as typed if it doesn't parse. */
export function rowOf(text: string) {
  try {
    return astToRow(parse(text));
  } catch {
    return chars(text);
  }
}

/** 3D Plot Parameters' defaults: 0 ≤ t ≤ 2π, 0 ≤ u ≤ π, as on the handheld. */
export const PLOT_PARAMS = ["0", "2*π", "0", "π"];

/**
 * Open the 3D parametric entry on xp(n), yp(n), zp(n): the next new surface,
 * one to edit, or (typed) what was entered before an error. Field 3 is the
 * … button, which opens 3D Plot Parameters; its row is always empty.
 */
export function openPSurface(p: GraphsPage, n = Math.max(0, ...(p.psurfaces ?? []).map((s) => s.n)) + 1, typed?: { texts: string[]; range: string[] }): GraphsPage {
  const s = (p.psurfaces ?? []).find((x) => x.n === n);
  const rows = typed ? typed.texts.map(rowOf) : (s?.rows ?? [[], [], []]);
  const range = typed?.range ?? s?.range.map((v) => String(Number(v.toPrecision(6)))) ?? PLOT_PARAMS;
  return { ...p, editing: n, entryKind: "zp", parDraft: { field: 0, rows: [...rows, []], range }, edit: E.setRow(rows[0]!), tool: null };
}

/** The 3D context menu's Edit Relation: the picked surface (view3d.ts) back in its entry line. */
export function editPicked3d(p: GraphsPage): GraphsPage {
  const m = /^(z|xp)(\d+)$/.exec(picked3d(p) ?? "");
  if (!m) return p;
  const q = { ...p, view3d: { ...p.view3d, mode: undefined } };
  return m[1] === "z" ? openSurface(q, Number(m[2])) : openPSurface(q, Number(m[2]));
}

const nextSeq = (p: GraphsPage) => Math.max(0, ...(p.sequences ?? []).map((s) => s.n)) + 1;

/** Open the sequence entry line on u(n): the term, the initial terms, then nmin ≤ n ≤ nmax and nstep (1 to 99 in steps of 1, as on the handheld). */
export function openSequence(p: GraphsPage, n = nextSeq(p)): GraphsPage {
  const s = (p.sequences ?? []).find((x) => x.n === n);
  const num = (v: number) => chars(String(v));
  const rows = s ? [s.row, chars(s.init), num(s.nmin), num(s.nmax), num(s.nstep)] : [[], [], chars("1"), chars("99"), chars("1")];
  return { ...p, editing: n, entryKind: "seq", parDraft: { field: 0, rows }, edit: E.setRow(rows[0]!), tool: null };
}

const nextScatter = (p: GraphsPage) => {
  const used = new Set((p.scatters ?? []).map((sc) => sc.n));
  let n = 1;
  while (used.has(n)) n++;
  return n;
};

/** Open the scatter plot entry line on s(n): its x list, then its y list, as the handheld's two-line entry (checked on a real CX II CAS). */
export function openScatter(p: GraphsPage, n = nextScatter(p)): GraphsPage {
  const sc = (p.scatters ?? []).find((x) => x.n === n);
  const rows = [chars(sc?.x ?? ""), chars(sc?.y ?? "")];
  return { ...p, editing: n, entryKind: "scatter", parDraft: { field: 0, rows }, edit: E.setRow(rows[0]!), tool: null };
}

const nextDE = (p: GraphsPage) => Math.max(0, ...(p.des ?? []).map((d) => d.n)) + 1;

/** A Diff Eq's y: its own, or the lowest the page's parametric curves and other Diff Eqs leave free (y-names are shared). */
export function deY(p: GraphsPage, n: number): number {
  const own = (p.des ?? []).find((d) => d.n === n);
  if (own) return own.y;
  const used = new Set([...(p.parametrics ?? []).filter((c) => !c.polar).map((c) => c.n), ...(p.des ?? []).map((d) => d.y)]);
  let y = 1;
  while (used.has(y)) y++;
  return y;
}

/** Open the Diff Eq entry line on d(n): y′ = f, then the initial condition (x0, y0), both optional. */
export function openDE(p: GraphsPage, n = nextDE(p)): GraphsPage {
  const d = (p.des ?? []).find((x) => x.n === n);
  const num = (v: number | undefined) => (v === undefined ? [] : chars(String(Number(v.toPrecision(6)))));
  const rows = [d?.row ?? [], num(d?.x0), num(d?.y0)];
  return { ...p, editing: n, entryKind: "de", parDraft: { field: 0, rows }, edit: E.setRow(rows[0]!), tool: null };
}

/** Move the parametric entry to another field, keeping what was typed. */
function parField(p: GraphsPage, field: number): GraphsPage {
  const d = p.parDraft!;
  const rows = d.rows.map((r, i) => (i === d.field ? p.edit.row : r));
  const f = (field + rows.length) % rows.length;
  // The field's contents are selected on arrival, so typing replaces them.
  return { ...p, parDraft: { ...d, field: f, rows, fresh: true }, edit: E.setRow(rows[f]!) };
}

/** Open the entry line on rel(n), loaded with its current relation. */
export function openRelation(p: GraphsPage, n = nextRel(p)): GraphsPage {
  const r = (p.relations ?? []).find((x) => x.n === n);
  return { ...p, editing: n, entryKind: "rel", edit: E.setRow(r?.row ?? []), tool: null };
}

export function graphKey(
  p: GraphsPage,
  key: Key,
  taken: ReadonlySet<number> = new Set(),
): { page: GraphsPage; effect: GraphEffect } {
  // A key that changes nothing keeps the same page, so it isn't an edit (or an undo step).
  const done = (q: Partial<GraphsPage>, effect: GraphEffect = null) => ({
    page: (Object.keys(q) as (keyof GraphsPage)[]).every((k) => p[k] === q[k]) ? p : { ...p, ...q },
    effect,
  });
  const visible = graphsOf(p);
  const step = p.traceStep ?? (p.window.xmax - p.window.xmin) / 100;

  // Ctrl+T: the table opens with the keys and a column for each function shown; closing it gives them back
  // to the graph and forgets the table. With nothing graphed it doesn't open (checked on a real CX II CAS).
  if (key.k === "table") {
    if (p.table) return done({ table: false, tableFocus: false, tableState: undefined });
    if (!p.functions.some((f) => f.text.trim() !== "")) return done({});
    return done({ table: true, tableFocus: true, tableState: openTable(pageTableFns(p).map((f) => f.label), []) });
  }
  if (p.table && p.tableFocus) return { page: graphTableKey(p, key).page, effect: null };

  // An eccentricity or a radius being put on the graph: the arrows move it, Enter (or any other key) leaves it there.
  if (placingValue(p)) {
    const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] }[key.k as string] ?? [0, 0];
    const at = p.marks[p.marks.length - 1];
    if ((dx || dy) && at?.kind === "value" && at.at) {
      const w = p.window;
      return { page: placeValue(p, at.at[0] + (dx! * (w.xmax - w.xmin)) / 40, at.at[1] + (dy! * (w.ymax - w.ymin)) / 30), effect: null };
    }
    p = { ...p, placing: undefined };
    if (key.k === "enter" || key.k === "click" || key.k === "esc") return { page: p, effect: null };
  }
  if (p.zoomBox) return { page: zoomBoxKey(p, key), effect: null };
  if (p.mathDraw && key.k === "esc") return done({ mathDraw: undefined });
  if (p.pathPlot && key.k === "esc") return done({ pathPlot: undefined });
  // What Select ▸ Region picked: del deletes it, esc lets it go.
  if (p.selected && (key.k === "delete" || key.k === "backspace")) {
    const s = p.selected;
    return done({ marks: p.marks.filter((_, i) => !s.marks.includes(i)), texts: (p.texts ?? []).filter((_, i) => !s.texts.includes(i)), selected: undefined });
  }
  if (p.selected && key.k === "esc") return done({ selected: undefined });

  if (p.tool) {
    const tool = p.tool;
    switch (key.k) {
      case "left":
      case "right": {
        const sign = key.k === "left" ? -1 : 1;
        if (tool.kind === "trace" && tool.curve) {
          const c = tool.curve;
          if (!Number.isFinite(c.at)) return done({});
          if (c.kind === "rel") return done({ tool: { ...tool, curve: { ...c, at: c.at + sign * relStep(p) } } });
          const par = (p.parametrics ?? []).find((q) => isPar(q, c.n, c.polar));
          if (!par) return done({});
          // The trace moves in steps of its own, not tstep (0.092 on 0 ≤ t ≤ 6.28).
          const at = Math.max(par.tmin, Math.min(par.tmax, c.at + (sign * (par.tmax - par.tmin)) / 68));
          return done({ tool: { ...tool, curve: { ...c, at } } });
        }
        if (tool.kind === "trace" && !tool.all) return done({ tool: { ...tool, ...traceMove(tool, sign, step) } });
        const x = tool.x + sign * step;
        // Moving the bound while choosing a graph takes the highlighted one.
        if (tool.kind === "bounds" && tool.stage === "graph") return done({ tool: { ...tool, stage: "lower", x } });
        return done({ tool: { ...tool, x } });
      }
      case "up":
      case "down": {
        // Graph Trace moves through every graph: functions, then relations, then parametric curves.
        if (tool.kind === "trace") {
          const all = traceTargets(p);
          if (!all.length) return done({});
          const i = all.findIndex((t) => (tool.curve ? t.kind === tool.curve.kind && t.n === tool.curve.n && !t.polar === !tool.curve.polar : t.kind === "fn" && t.n === tool.fn));
          const t = all[(i + (key.k === "up" ? all.length - 1 : 1)) % all.length]!;
          if (t.kind === "fn") return done({ tool: { kind: "trace", fn: t.n, x: tool.x } });
          const par = (p.parametrics ?? []).find((c) => isPar(c, t.n, t.polar));
          const at = t.kind === "par" && par ? parStart(par) : NaN;
          return done({ tool: { ...tool, curve: { kind: t.kind, n: t.n, at, ...(t.polar ? { polar: true } : {}) } } });
        }
        if (!visible.length) return done({});
        const i = visible.indexOf(tool.fn);
        const fn = visible[(i + (key.k === "up" ? visible.length - 1 : 1)) % visible.length]!;
        return done({ tool: { ...tool, fn } });
      }
      case "enter":
        if (tool.kind === "bounds") {
          if (tool.stage === "graph") return done({ tool: { ...tool, stage: "lower" } });
          if (tool.stage === "lower") return done({ tool: { ...tool, stage: "upper", lower: tool.x } });
          const a = Math.min(tool.lower ?? tool.x, tool.x);
          const b = Math.max(tool.lower ?? tool.x, tool.x);
          return done({ tool: null }, { analyze: { type: tool.type, fn: tool.fn, a, b } });
        }
        if (tool.kind === "dydx") return done({ tool: null }, { slope: { fn: tool.fn, x: tool.x } });
        return done({});
      case "esc":
        return done({ tool: null });
      default:
        return done({});
    }
  }

  if (p.editing !== null && (p.entryKind === "par" || p.entryKind === "de" || p.entryKind === "seq" || p.entryKind === "zp" || p.entryKind === "scatter") && p.parDraft) {
    const field = p.parDraft.field;
    // The 3D parametric entry's … button: Enter opens 3D Plot Parameters; it takes no typing.
    if (p.entryKind === "zp" && field === 3 && key.k !== "tab" && key.k !== "up" && key.k !== "down" && key.k !== "esc")
      return done({}, key.k === "enter" ? { plotParams: true } : null);
    // ↑ from a Diff Eq's first field and ↓ from its last go to the one before or after, as ↑ and ↓ step through functions.
    if (p.entryKind === "de" && ((key.k === "up" && field === 0) || (key.k === "down" && field === p.parDraft.rows.length - 1))) {
      const ns = (p.des ?? []).map((d) => d.n).sort((a, b) => a - b);
      const all = ns.includes(p.editing) ? [...ns, nextDE(p)] : [...ns, p.editing];
      const i = all.indexOf(p.editing);
      const j = Math.max(0, Math.min(all.length - 1, i + (key.k === "up" ? -1 : 1)));
      return { page: j === i ? p : openDE(p, all[j]!), effect: null };
    }
    switch (key.k) {
      case "tab":
      case "down":
        return { page: parField(p, field + 1), effect: null };
      case "up":
        return { page: parField(p, field - 1), effect: null };
      case "enter": {
        const rows = p.parDraft.rows.map((r, i) => (i === field ? p.edit.row : r));
        const texts = rows.map(rowToLinear);
        if (p.entryKind === "de") {
          if (!texts[0]) return done({ editing: null, parDraft: undefined });
          return done({ editing: null, parDraft: undefined }, { de: { n: p.editing, texts } });
        }
        if (p.entryKind === "zp") {
          if (texts.slice(0, 3).some((t) => !t)) return done({ editing: null, parDraft: undefined });
          return done({ editing: null, parDraft: undefined }, { psurface: { n: p.editing, texts: texts.slice(0, 3), range: p.parDraft.range ?? PLOT_PARAMS } });
        }
        if (p.entryKind === "scatter") {
          if (!texts[0] || !texts[1]) return done({ editing: null, parDraft: undefined });
          return done({ editing: null, parDraft: undefined }, { scatter: { n: p.editing, texts } });
        }
        if (p.entryKind === "seq") {
          if (!texts[0]) return done({ editing: null, parDraft: undefined });
          return done({ editing: null, parDraft: undefined }, { sequence: { n: p.editing, texts } });
        }
        if (!texts[0] || !texts[1]) return done({ editing: null, parDraft: undefined });
        return done({ editing: null, parDraft: undefined }, { parametric: { n: p.editing, texts, polar: p.parDraft.polar } });
      }
      case "esc":
        return done({ editing: null, parDraft: undefined });
      case "char":
      case "text":
      case "paste":
      case "template":
        // Typing into a field just arrived at replaces what was there.
        if (p.parDraft.fresh)
          return graphKey({ ...p, parDraft: { ...p.parDraft, fresh: false }, edit: E.emptyEdit() }, key, taken);
        break;
      default:
        if (p.parDraft.fresh) return graphKey({ ...p, parDraft: { ...p.parDraft, fresh: false } }, key, taken);
    }
  }

  if (p.editing !== null) {
    if (E.selection(p.edit)) {
      const r = E.keyOnSelection(p.edit, key);
      return r.done ? done({ edit: r.edit }) : graphKey({ ...p, edit: r.edit }, key, taken);
    }
    const edit = (fn: (s: E.EditState) => E.EditState) => done({ edit: fn(p.edit) });
    switch (key.k) {
      case "selectAll":
        return edit(E.selectAll);
      case "selectLeft":
        return edit((s) => E.extendSelection(s, "left"));
      case "selectRight":
        return edit((s) => E.extendSelection(s, "right"));
      case "enter": {
        const text = p.edit.row.length ? E.rowText(p.edit) : "";
        if (!text) return done({ editing: null });
        if (p.entryKind === "z") return done({ editing: null }, { surface: { n: p.editing, text } });
        if (p.entryKind === "rel") return done({ editing: null }, { relation: { n: p.editing, text } });
        return done({ editing: null }, { define: { n: p.editing, text } });
      }
      case "esc":
        return done({ editing: null });
      case "up":
      case "down": {
        if (p.entryKind === "z") return done({});
        // Up and down step through the defined functions (or relations) in the entry line.
        const rel = p.entryKind === "rel";
        const ns = (rel ? (p.relations ?? []) : p.functions).map((f) => f.n).sort((a, b) => a - b);
        const all = [...ns, rel ? nextRel(p) : nextFree(p, taken)];
        const i = all.indexOf(p.editing);
        const j = Math.max(0, Math.min(all.length - 1, i + (key.k === "up" ? -1 : 1)));
        return { page: rel ? openRelation(p, all[j]!) : openEntry(p, all[j]!), effect: null };
      }
      case "char":
        return edit((s) => E.typeChar(s, key.c));
      case "text":
      case "paste":
        return edit((s) => E.insertText(s, key.text));
      case "template":
        return edit((s) => E.insertTemplate(s, key.id));
      case "backspace":
        return edit(E.backspace);
      case "delete":
        return edit(E.deleteForward);
      case "left":
        return edit(E.moveLeft);
      case "right":
        return edit(E.moveRight);
      case "home":
        return edit(E.moveHome);
      case "end":
        return edit(E.moveEnd);
      case "tab":
        return edit(E.nextSlot);
      default:
        return done({});
    }
  }

  // 3D Graphing: the arrows turn the view and the menus' letter keys work (view3d.ts); Enter, Tab or typing opens the z entry line.
  if (p.view === "3d") {
    const own = graph3dKey(p, key);
    if (own) return { page: own, effect: null };
    // Opening the entry line ends a running tool (z Trace, Auto Rotation), as on the handheld.
    const q = p.view3d?.mode ? { ...p, view3d: { ...p.view3d, mode: undefined } } : p;
    switch (key.k) {
      case "tab":
      case "enter":
        return { page: openSurface(q), effect: null };
      case "char":
        return graphKey(openSurface(q), key, taken);
      default:
        return done({});
    }
  }

  switch (key.k) {
    case "tab":
    case "enter":
      return { page: openEntry(p, nextFree(p, taken)), effect: null };
    case "esc":
      return done({ tool: null });
    case "char":
      // Typing with the entry line hidden opens it, as on the handheld.
      return graphKey(openEntry(p, nextFree(p, taken)), key, taken);
    case "left":
    case "right":
    case "up":
    case "down":
      return done({ ptr: movePointer(p.ptr, key.k) });
    default:
      return done({});
  }
}

/**
 * With the entry line hidden, the arrows move the pointer over the graph, as
 * the handheld's touchpad does: from the middle, a fortieth of the screen a
 * press, kept on the screen. Its place is in fractions of the graph's width
 * and height, from the top left.
 */
export function movePointer(at: { x: number; y: number } | undefined, k: "left" | "right" | "up" | "down"): { x: number; y: number } {
  const { x, y } = at ?? { x: 0.5, y: 0.5 };
  const step = 1 / 40;
  const clamp = (v: number) => Math.min(0.995, Math.max(0, Math.round(v * 1000) / 1000));
  if (k === "left" || k === "right") return { x: clamp(x + (k === "left" ? -step : step)), y };
  return { x, y: clamp(y + (k === "up" ? -step : step)) };
}

/**
 * Zoom – Box: the pointer starts where it was (the middle, if it hasn't been
 * moved), on a whole pixel, and asks for the 1st corner (checked on a real CX
 * II CAS).
 */
export function startZoomBox(p: GraphsPage): GraphsPage {
  const w = shownWindow(p);
  const at = p.ptr ?? { x: 0.5, y: 0.5 };
  const [x, y] = pixelAt(w, Math.round(at.x * PLOT_PX.w), Math.round(at.y * PLOT_PX.h));
  return { ...p, tool: null, editing: null, zoomBox: { x, y } };
}

/**
 * Zoom – In and Zoom – Out: the pointer starts in the middle and asks for the
 * centre; each click zooms about it by half or by two, and the tool stays until
 * esc, as the handheld's does (checked on a real CX II CAS).
 */
export function startZoomAt(p: GraphsPage, factor: number): GraphsPage {
  const s = startZoomBox({ ...p, ptr: undefined });
  return { ...s, zoomBox: { ...s.zoomBox!, factor } };
}

/** A corner of the box set at (x, y): the first, or the second, which zooms to the box. Zoom – In/Out zoom about (x, y). */
export function zoomBoxAt(p: GraphsPage, x: number, y: number): GraphsPage {
  const b = p.zoomBox;
  if (!b) return p;
  if (b.factor) {
    // About the pointer, which is always on a whole pixel.
    const window = zoomAbout(p.window, ...snapToPixel(p.window, x, y), b.factor);
    // The window Zoom – In or Out leaves is the one Zoom – User goes back to (checked on a real CX II CAS).
    return { ...p, window, userWindow: window, zoomBox: { ...b, x: (window.xmin + window.xmax) / 2, y: (window.ymin + window.ymax) / 2 } };
  }
  if (!b.first && !b.select) {
    // The handheld's pointer is always on a whole pixel, and so is the corner it sets.
    const [sx, sy] = snapToPixel(p.window, x, y);
    return { ...p, zoomBox: { ...b, x: sx, y: sy, first: { x: sx, y: sy } } };
  }
  if (!b.first) return { ...p, zoomBox: { ...b, x, y, first: { x, y } } };
  const [xmin, xmax] = [Math.min(b.first.x, x), Math.max(b.first.x, x)];
  const [ymin, ymax] = [Math.min(b.first.y, y), Math.max(b.first.y, y)];
  if (b.select) {
    // Select ▸ Region: the marked points and texts inside the box.
    const inside = (px: number, py: number) => px >= xmin && px <= xmax && py >= ymin && py <= ymax;
    const plane = showsPlane(p);
    const marks = p.marks.flatMap((m, i) => (!plane && (m.kind === "point" || m.kind === "slope") && !m.gone && inside(m.x, m.y) ? [i] : []));
    const texts = (p.texts ?? []).flatMap((t, i) => (Boolean(t.plane) === plane && inside(t.x, t.y) ? [i] : []));
    return { ...p, zoomBox: undefined, selected: marks.length || texts.length ? { marks, texts } : undefined };
  }
  // The tool stays after a zoom, asking for the 1st corner again with the pointer where it was on the
  // screen; a box with no width or height leaves the window as it was (checked on a real CX II CAS).
  const window = boxWindow(p.window, b.first, { x, y });
  if (!window) return { ...p, zoomBox: { x, y } };
  const [px, py] = pixelOf(p.window, x, y);
  const [nx, ny] = pixelAt(window, px, py);
  return { ...p, zoomBox: { x: nx, y: ny }, window, userWindow: window };
}

/** Whether the page's last mark is an eccentricity or a radius still to be put somewhere: anything else begun leaves it where it is. */
export const placingValue = (p: GraphsPage) => Boolean(p.placing && !p.tool && p.editing === null && !p.zoomBox && !p.mathDraw && p.marks[p.marks.length - 1]?.kind === "value");

/** That value moved to (x, y); kept in the window. */
export function placeValue(p: GraphsPage, x: number, y: number): GraphsPage {
  const w = p.window;
  const last = p.marks.length - 1;
  const at: [number, number] = [Math.max(w.xmin, Math.min(x, w.xmax)), Math.max(w.ymin, Math.min(y, w.ymax))];
  return { ...p, marks: p.marks.map((m, i) => (i === last && m.kind === "value" ? { ...m, at } : m)) };
}

/**
 * Zoom – Box's keys: the arrows move the pointer a fortieth of the screen in
 * whole pixels (8 across, 5 down), as the free pointer moves; Enter sets a
 * corner; esc leaves the tool, dropping a box half drawn (checked on a real CX
 * II CAS). Zoom – In and Out and Select ▸ Region use the same pointer.
 */
function zoomBoxKey(p: GraphsPage, key: Key): GraphsPage {
  const b = p.zoomBox!;
  const w = shownWindow(p);
  const dx = (Math.round(PLOT_PX.w / 40) * (w.xmax - w.xmin)) / PLOT_PX.w;
  const dy = (Math.round(PLOT_PX.h / 40) * (w.ymax - w.ymin)) / PLOT_PX.h;
  switch (key.k) {
    case "left":
      return { ...p, zoomBox: { ...b, x: b.x - dx } };
    case "right":
      return { ...p, zoomBox: { ...b, x: b.x + dx } };
    case "up":
      return { ...p, zoomBox: { ...b, y: b.y + dy } };
    case "down":
      return { ...p, zoomBox: { ...b, y: b.y - dy } };
    case "enter":
      return zoomBoxAt(p, b.x, b.y);
    case "esc":
      return { ...p, zoomBox: undefined };
    default:
      return p;
  }
}

/**
 * One arrow press of Graph Trace on a function. It moves a step, but stops at
 * a zero, minimum, maximum or the y-intercept it would pass, as the handheld
 * does; the next press goes back to the steps it was on (x²−4 from 0 by 0.3:
 * …, 1.8, then 2 (zero), then 2.1).
 */
export function traceMove(tool: { x: number; stops?: TraceStop[]; off?: number }, sign: 1 | -1, step: number): { x: number; off?: number } {
  const eps = 1e-9 * Math.max(1, Math.abs(step));
  const base = tool.off ?? tool.x;
  let next = sign * (base - tool.x) > eps ? base : base + sign * step;
  while (sign * (next - tool.x) <= eps) next += sign * step;
  const passed = (tool.stops ?? []).filter((s) => sign * (s.x - tool.x) > eps && sign * (next - s.x) > eps);
  if (!passed.length) return { x: next, off: undefined };
  const stop = passed.reduce((p, q) => (Math.abs(q.x - tool.x) < Math.abs(p.x - tool.x) ? q : p));
  return { x: stop.x, off: next - sign * step };
}

/** How far one arrow press moves the trace along a relation's curve (0.076 on the standard window). */
const relStep = (p: GraphsPage) => (p.window.xmax - p.window.xmin) / 264;

/** Every graph Graph Trace can be on, in the order ↑ and ↓ move through them. */
function traceTargets(p: GraphsPage): { kind: "fn" | "rel" | "par"; n: number; polar?: boolean }[] {
  return [
    ...graphsOf(p).map((n) => ({ kind: "fn" as const, n })),
    ...(p.relations ?? []).filter((r) => !r.hidden).map((r) => ({ kind: "rel" as const, n: r.n })),
    ...(p.parametrics ?? []).filter((c) => !c.hidden).map((c) => ({ kind: "par" as const, n: c.n, ...(c.polar ? { polar: true } : {}) })),
  ];
}

/** Where Graph Trace starts on a parametric curve (t = 0.608 on 0 ≤ t ≤ 6.28, as on the handheld). */
export const parStart = (c: { tmin: number; tmax: number }) => c.tmin + (c.tmax - c.tmin) * 0.0968;

/**
 * Start an Analyze Graph tool, or Graph Trace, on the first visible function
 * (Graph Trace: or curve). An Analyze Graph tool with two or more graphs
 * starts by asking which one.
 */
export function startTool(p: GraphsPage, id: string): GraphsPage {
  const fn = graphsOf(p)[0];
  const mid = (p.window.xmin + p.window.xmax) / 2;
  const x = p.window.xmin < 0 && p.window.xmax > 0 ? 0 : mid;
  if (id === "graphTrace" && fn === undefined) {
    const t = traceTargets(p)[0];
    if (!t || t.kind === "fn") return p;
    const par = (p.parametrics ?? []).find((c) => isPar(c, t.n, t.polar));
    const at = t.kind === "par" && par ? parStart(par) : NaN;
    return { ...p, editing: null, tool: { kind: "trace", fn: 1, x, curve: { kind: t.kind, n: t.n, at, ...(t.polar ? { polar: true } : {}) } } };
  }
  if (fn === undefined) return p;
  const kinds: Record<string, AnalyzeKind> = {
    analyzeZero: "zero",
    analyzeMinimum: "min",
    analyzeMaximum: "max",
    analyzeInflection: "inflection",
    analyzeIntegral: "integral",
    analyzeIntersection: "intersection",
    analyzeBounded: "bounded",
  };
  if (id === "graphTrace") return { ...p, editing: null, tool: { kind: "trace", fn, x } };
  // Trace All: every function at the same x, each with its point.
  if (id === "traceAll") return { ...p, editing: null, tool: { kind: "trace", fn, x, all: true } };
  if (id === "analyzeDydx") return { ...p, editing: null, tool: { kind: "dydx", fn, x } };
  const type = kinds[id];
  if (!type) return p;
  const left = p.window.xmin + (p.window.xmax - p.window.xmin) * 0.25;
  // With more than one graph, ask which one first.
  const stage = graphsOf(p).length > 1 ? "graph" : "lower";
  return { ...p, editing: null, tool: { kind: "bounds", type, fn, stage, x: left } };
}

/** The page's own functions for its table (the shell passes the whole problem's, Calculator's too). */
export const pageTableFns = (p: GraphsPage): TableFn[] =>
  p.functions.filter((f) => !f.hidden && f.text.trim() !== "").map((f) => ({ name: fnName(p.id, f.n), label: `f${f.n}`, n: f.n, text: f.text }));

/**
 * A key while the split-screen table has the keys (table/fn-table.ts):
 * the graph beside it takes nothing until the focus goes back to it. Esc
 * hands the keys back to the graph, the table staying open (Ctrl+Tab does
 * the same), unless the table has something of its own to close first.
 */
export function graphTableKey(p: GraphsPage, key: Key, fns: TableFn[] = sortFns(pageTableFns(p))): { page: GraphsPage } & Omit<TableResult, "t"> {
  const t = p.tableState ?? openTable(pageTableFns(p).map((f) => f.label), []);
  if (key.k === "esc" && t.pick === undefined && !t.edit && !t.resize) return { page: { ...p, tableFocus: false } };
  const { t: next, ...rest } = tableKey(t, key, fns);
  return { page: next === p.tableState ? p : { ...p, tableState: next }, ...rest };
}
