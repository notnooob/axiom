// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The function table, as a pure model: Graphs' Split-screen Table (Ctrl+T)
 * and a Lists & Spreadsheet page switched to Table share it. An x column, a
 * column for each function picked, and an empty column at the end whose
 * header drops down the problem's functions to pick from, as the handheld
 * lays it out (checked on a real CX II CAS).
 *
 * The cursor is on a column (x is -1, the function columns 0 …, and the
 * empty column after them) and either on a header row (the name with its ▾,
 * or the formula under it) or on a row of values. With Table Settings' Auto
 * the x values run on for ever both ways from `start` in steps of `step`,
 * and scrolling moves `start`, so Edit Table Settings shows where the table
 * has got to, as the handheld's does. With Independent: Ask the student types
 * the x values; with Dependent: Ask a value shows only once it's asked for
 * with enter.
 */
import type { Key } from "../keys";

/** A function the table can show: its engine name, the name the student sees (f1, g), its definition as typed, and its colour. */
export type TableFn = { name: string; label: string; text: string; colour?: string; n?: number };

/** Text being typed into the formula row or an Ask x cell: `all` while the whole of it is selected (typing replaces it). */
export type TableEdit = { text: string; caret: number; all?: boolean };

export type FnTableState = {
  /** The top row's x (Auto), and the step between rows. */
  start: number;
  step: number;
  /** The step has been set in Edit Table Settings: the handheld writes an unset one as 1.0, a set one as 1. */
  stepSet?: boolean;
  /** Each function column's function, by the name the student sees; the empty column follows them. */
  cols?: string[];
  /** Older pages: the columns by Graphs function number (all of the problem's when neither is set). */
  fns?: number[];
  /** The cursor's column: -1 the x column, 0 … the function columns, cols.length the empty column. */
  col?: number;
  /** The cursor's row among those showing (0 the top one), when it isn't on a header row. */
  row?: number;
  /** The cursor on the column's name (with its ▾) or its formula. */
  head?: "name" | "formula";
  /** Ask: the first typed row showing. */
  top?: number;
  /** The function picker is open, with this one (an index into the problem's functions) highlighted. */
  pick?: number;
  /** Edit Expression or an Ask x cell being typed. */
  edit?: TableEdit;
  /** Edit Table Settings' Independent and Dependent, Auto unless set to Ask. */
  indep?: "ask";
  dep?: "ask";
  /** Independent: Ask, the x values typed, in order. */
  xs?: string[];
  /** Dependent: Ask, the x values (as the x column writes them) whose value each column has been asked for. */
  shown?: Record<number, string[]>;
  /** Columns' widths set with Actions ▸ Resize, in cqw, by column (-1 the x column). */
  widths?: Record<number, number>;
  /** Resize Column Width under way on the cursor's column: ◄ ► change it, Enter keeps it, Esc puts back `from`. */
  resize?: { from?: number };
};

/** Rows of values that show at once, as on the handheld's screen. */
export const TABLE_ROWS = 5;
/** A column's standard width in cqw: x and each function about a fifth of the screen, as on the handheld. */
export const COLUMN_WIDTH = 22;
const MIN_WIDTH = 8;
const MAX_WIDTH = 88;

const tidy = (v: number) => Number(v.toPrecision(12));

/**
 * A new table. Graphs opens one with a column for each function it shows;
 * a Lists page opens with only the empty column and the picker already
 * dropped down (when there's anything to pick), as the handheld does.
 */
export function openTable(cols: string[], fns: TableFn[]): FnTableState {
  const t: FnTableState = { start: 0, step: 1, cols, col: 0, row: 0 };
  return !cols.length && fns.length ? { ...t, pick: 0 } : t;
}

/** The functions the columns show, by label: Choose… and Delete Column's choice, else (older pages) all of the problem's. */
export function columnIds(t: FnTableState, fns: TableFn[]): string[] {
  if (t.cols) return t.cols;
  if (t.fns) return t.fns.map((n) => `f${n}`);
  return fns.map((f) => f.label);
}

/** The functions the columns show, in order; a column whose function has gone shows nothing (undefined). */
export function columnFns(t: FnTableState, fns: TableFn[]): (TableFn | undefined)[] {
  return columnIds(t, fns).map((id) => fns.find((f) => f.label === id));
}

/** The picker's list: the problem's functions by name, f1 before f2 before f10, then the others A–Z. */
export function sortFns(fns: TableFn[]): TableFn[] {
  const seen = new Set<string>();
  return fns
    .filter((f) => (seen.has(f.label) ? false : (seen.add(f.label), true)))
    .sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
}

/** An x as the x column writes it in Auto: a decimal point always, as the handheld's 0. and -4. */
export function autoX(x: number): string {
  const s = String(tidy(x));
  return /[.e]/.test(s) ? s : `${s}.`;
}

/** The x on a row showing (row 0 the top), as the x column writes it, or "" for an empty Ask row. */
export function xText(t: FnTableState, row: number): string {
  if (t.indep === "ask") return t.xs?.[(t.top ?? 0) + row] ?? "";
  return autoX(t.start + row * t.step);
}

/** The x values for the rows showing (one more than fit, as the handheld lets the next peek in); Ask's run out with what's typed. */
export function visibleXs(t: FnTableState, count = TABLE_ROWS + 1): string[] {
  return Array.from({ length: count }, (_, r) => xText(t, r));
}

/** Dependent: Ask: whether a column's value at this x has been asked for. */
export const isShown = (t: FnTableState, col: number, x: string): boolean => t.dep !== "ask" || Boolean(t.shown?.[col]?.includes(x));

const clampCol = (t: FnTableState, ids: string[], col: number) => Math.max(-1, Math.min(ids.length, col));

/** What a key does to the table: the new state; for Edit Expression's enter, the function to define; `menu` when enter on a column's name opens its menu. */
export type TableResult = { t: FnTableState; define?: { label: string; text: string }; menu?: true };

/**
 * A key while the table has the keys. `fns` is the problem's functions, as
 * sortFns lists them. The picker takes ▲ ▼ enter and esc (nothing else gets
 * through while it's open, as on the handheld); typing goes to the formula
 * or Ask's x cell; the arrows move the cursor, scrolling the rows at the
 * top and bottom.
 */
export function tableKey(t: FnTableState, key: Key, fns: TableFn[]): TableResult {
  const ids = columnIds(t, fns);
  if (t.resize) return { t: resizeKey(t, key) ?? t };
  if (t.pick !== undefined) return { t: pickerKey(t, key, fns) };
  if (t.edit) return editKey(t, key, fns);
  const col = t.col ?? 0;
  const row = t.row ?? 0;
  const onFn = col >= 0 && col < ids.length;
  const ask = t.indep === "ask";
  const last = ask ? (t.xs?.length ?? 0) : Infinity;
  switch (key.k) {
    case "left":
    case "right": {
      const d = key.k === "left" ? -1 : 1;
      // The header rows belong to the function columns: the x column has no name to move onto.
      const lo = t.head ? 0 : -1;
      const hi = t.head ? Math.max(0, ids.length - 1) : ids.length;
      const next = Math.max(lo, Math.min(hi, clampCol(t, ids, col + d)));
      if (next === col) return { t };
      const moved = { ...t, col: next };
      // Into the empty column: its picker drops down by itself, as on the handheld.
      return { t: next === ids.length && fns.length && !t.head ? { ...moved, pick: 0 } : moved };
    }
    case "up":
      if (t.head === "formula") return { t: { ...t, head: "name" } };
      if (t.head === "name") return { t };
      if (row > 0) return { t: { ...t, row: row - 1 } };
      // Auto runs on above the start; Ask stops at the first typed value.
      if (ask) return { t: (t.top ?? 0) > 0 ? { ...t, top: (t.top ?? 0) - 1 } : t };
      return { t: { ...t, start: tidy(t.start - t.step) } };
    case "down":
      if (t.head === "name") return { t: { ...t, head: onFn ? "formula" : undefined } };
      if (t.head === "formula") return { t: { ...t, head: undefined, row: 0 } };
      if (ask && (t.top ?? 0) + row >= last) return { t };
      if (row < TABLE_ROWS - 1) return { t: { ...t, row: row + 1 } };
      if (ask) return { t: { ...t, top: (t.top ?? 0) + 1 } };
      return { t: { ...t, start: tidy(t.start + t.step) } };
    case "enter":
    case "click": {
      if (t.head === "formula" && onFn) return { t: editExpression(t, fns) };
      // enter on a column's name opens the column's menu, as on the handheld.
      if (t.head === "name" && onFn) return { t, menu: true };
      if (!t.head && col === ids.length) return { t: choose(t, fns) };
      if (!t.head && col === -1 && ask) return { t: { ...t, edit: { text: xText(t, row), caret: xText(t, row).length } } };
      // Dependent: Ask: enter works out the value under the cursor.
      if (!t.head && onFn && t.dep === "ask") {
        const x = xText(t, row);
        if (!x) return { t };
        const had = t.shown?.[col] ?? [];
        return { t: had.includes(x) ? t : { ...t, shown: { ...t.shown, [col]: [...had, x] } } };
      }
      return { t };
    }
    case "char":
    case "text": {
      const s = typed(key.k === "char" ? key.c : key.text);
      // Typing on the formula row starts Edit Expression afresh; on an Ask x cell it starts the value.
      if (t.head === "formula" && onFn) return { t: { ...t, edit: { text: s, caret: s.length } } };
      if (!t.head && col === -1 && ask) return { t: { ...t, edit: { text: s, caret: s.length } } };
      return { t };
    }
    case "template": {
      const s = key.id === "frac" ? "/" : key.id === "pow" ? "^" : "";
      if (s && !t.head && col === -1 && ask) return { t: { ...t, edit: { text: s, caret: 1 } } };
      return { t };
    }
    case "backspace":
    case "delete":
      // del on a typed x opens it for editing, as the handheld does; a second del starts deleting.
      if (!t.head && col === -1 && ask && xText(t, row)) return { t: { ...t, edit: { text: xText(t, row), caret: xText(t, row).length } } };
      return { t };
    default:
      return { t };
  }
}

/** A keypad character as the table's text keeps it: ×, ÷ and the minus signs as the engine reads them. */
const typed = (s: string) => s.replace(/[×·]/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-");

function pickerKey(t: FnTableState, key: Key, fns: TableFn[]): FnTableState {
  const at = t.pick ?? 0;
  if (key.k === "up") return { ...t, pick: Math.max(0, at - 1) };
  if (key.k === "down") return { ...t, pick: Math.min(fns.length - 1, at + 1) };
  if (key.k === "esc") return { ...t, pick: undefined };
  if (key.k === "enter" || key.k === "click") {
    const f = fns[at];
    return f ? pickFn(t, f.label, fns) : { ...t, pick: undefined };
  }
  return t;
}

/** A function picked for the cursor's column: the empty column becomes its column (a new empty one follows), another column changes to it. */
export function pickFn(t: FnTableState, label: string, fns: TableFn[]): FnTableState {
  const ids = columnIds(t, fns);
  const col = Math.max(0, t.col ?? 0);
  const cols = col >= ids.length ? [...ids, label] : ids.map((id, i) => (i === col ? label : id));
  // A column that changes function forgets which values were asked for.
  const shown = t.shown && col in t.shown ? Object.fromEntries(Object.entries(t.shown).filter(([k]) => Number(k) !== col)) : t.shown;
  return { ...t, cols, fns: undefined, col: Math.min(col, ids.length), pick: undefined, shown };
}

/** Choose…: the picker drops down on the cursor's column, on its own function; nothing on the x column, or with no functions. */
export function choose(t: FnTableState, fns: TableFn[]): FnTableState {
  const col = t.col ?? 0;
  if (col < 0 || !fns.length) return t;
  const id = columnIds(t, fns)[col];
  const at = id ? fns.findIndex((f) => f.label === id) : -1;
  return { ...t, pick: Math.max(0, at), edit: undefined };
}

/** Edit Expression: the column's formula opens for typing with all of it selected; nothing on the x or empty column. */
export function editExpression(t: FnTableState, fns: TableFn[]): FnTableState {
  const col = t.col ?? 0;
  const f = columnFns(t, fns)[col];
  if (col < 0 || !f) return t;
  return { ...t, head: "formula", pick: undefined, edit: { text: f.text, caret: f.text.length, all: true } };
}

/** Delete Column: the cursor's function column goes (the function itself stays); "invalid" on the x column, as the handheld refuses it. */
export function deleteColumn(t: FnTableState, fns: TableFn[]): FnTableState | "invalid" {
  const ids = columnIds(t, fns);
  const col = t.col ?? 0;
  if (col < 0) return "invalid";
  if (col >= ids.length) return t;
  const shown: Record<number, string[]> = {};
  for (const [k, v] of Object.entries(t.shown ?? {})) if (Number(k) !== col) shown[Number(k) > col ? Number(k) - 1 : Number(k)] = v;
  const widths: Record<number, number> = {};
  for (const [k, v] of Object.entries(t.widths ?? {})) if (Number(k) !== col) widths[Number(k) > col ? Number(k) - 1 : Number(k)] = v;
  return { ...t, cols: ids.filter((_, i) => i !== col), fns: undefined, shown, widths, head: undefined };
}

function editKey(t: FnTableState, key: Key, fns: TableFn[]): TableResult {
  const e = t.edit!;
  const put = (s: string): FnTableState => {
    const [a, b] = e.all ? [0, e.text.length] : [e.caret, e.caret];
    return { ...t, edit: { text: e.text.slice(0, a) + s + e.text.slice(b), caret: a + s.length } };
  };
  switch (key.k) {
    case "char":
      return { t: put(typed(key.c)) };
    case "text":
      return { t: put(typed(key.text)) };
    case "template":
      return { t: key.id === "frac" ? put("/") : key.id === "pow" ? put("^") : t };
    case "backspace":
      if (e.all) return { t: { ...t, edit: { text: "", caret: 0 } } };
      return { t: e.caret > 0 ? { ...t, edit: { text: e.text.slice(0, e.caret - 1) + e.text.slice(e.caret), caret: e.caret - 1 } } : t };
    case "delete":
      if (e.all) return { t: { ...t, edit: { text: "", caret: 0 } } };
      return { t: { ...t, edit: { ...e, text: e.text.slice(0, e.caret) + e.text.slice(e.caret + 1) } } };
    case "left":
      return { t: { ...t, edit: { text: e.text, caret: e.all ? 0 : Math.max(0, e.caret - 1) } } };
    case "right":
      return { t: { ...t, edit: { text: e.text, caret: e.all ? e.text.length : Math.min(e.text.length, e.caret + 1) } } };
    case "home":
      return { t: { ...t, edit: { text: e.text, caret: 0 } } };
    case "end":
      return { t: { ...t, edit: { text: e.text, caret: e.text.length } } };
    case "esc":
      return { t: { ...t, edit: undefined } };
    case "enter":
    case "click":
    case "up":
    case "down":
      return commit(t, fns, key.k === "up" ? -1 : 1);
    default:
      return { t };
  }
}

/** The text typed goes in: the formula defines the column's function; an x value goes in its row (an emptied one takes its row away) and the cursor moves on. */
function commit(t: FnTableState, fns: TableFn[], dir: 1 | -1): TableResult {
  const text = t.edit!.text.trim();
  const done = { ...t, edit: undefined };
  if (t.head === "formula") {
    const f = columnFns(t, fns)[t.col ?? 0];
    // The cursor stays on the formula, as on the handheld.
    return f && text ? { t: done, define: { label: f.label, text } } : { t: done };
  }
  const at = (t.top ?? 0) + (t.row ?? 0);
  const xs = (t.xs ?? []).slice();
  if (!text) {
    if (at < xs.length) xs.splice(at, 1);
    return { t: { ...done, xs } };
  }
  xs[Math.min(at, xs.length)] = text;
  const moved = { ...done, xs };
  return { t: dir === 1 ? tableKey(moved, { k: "down" }, fns).t : tableKey(moved, { k: "up" }, fns).t };
}

/** Edit Table Settings: the values as the dialog shows them (Table Start 0., Table Step 1.0 until it's set). */
export function settingsFields(t: FnTableState): { start: string; step: string; indep: "Auto" | "Ask"; dep: "Auto" | "Ask" } {
  return {
    start: autoX(t.start),
    step: t.stepSet ? autoX(t.step) : "1.0",
    indep: t.indep === "ask" ? "Ask" : "Auto",
    dep: t.dep === "ask" ? "Ask" : "Auto",
  };
}

/**
 * Edit Table Settings' OK. Turning Independent to Ask empties the x column
 * for typing and puts the cursor on the first function's top row, as the
 * handheld does; null when the start or step isn't a number (the step must
 * be more than 0).
 */
export function applySettings(t: FnTableState, start: number, step: number, indep: string, dep: string, fns: TableFn[]): FnTableState | null {
  if (!Number.isFinite(start) || !Number.isFinite(step) || !(step > 0)) return null;
  const ask = indep === "Ask";
  const ids = columnIds(t, fns);
  const next: FnTableState = { ...t, start, step, stepSet: true, indep: ask ? "ask" : undefined, dep: dep === "Ask" ? "ask" : undefined, head: undefined, edit: undefined, pick: undefined };
  if (dep !== "Ask") next.shown = undefined;
  if (ask && t.indep !== "ask") return { ...next, xs: t.xs ?? [], top: 0, row: 0, col: ids.length ? 0 : (t.col ?? 0) };
  if (!ask) return { ...next, top: undefined };
  return next;
}

// ---- Columns' widths (Actions ▸ Resize)

/** A column's width in cqw: as Resize left it, or the standard. */
export const columnWidth = (t: FnTableState, col: number): number => t.widths?.[col] ?? COLUMN_WIDTH;

function withWidth(t: FnTableState, col: number, w: number | undefined): FnTableState {
  const widths = { ...t.widths };
  if (w === undefined) delete widths[col];
  else widths[col] = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, w));
  return { ...t, widths };
}
/** Resize Column Width on the cursor's column. */
export const startResize = (t: FnTableState): FnTableState => ({ ...t, resize: { from: t.widths?.[t.col ?? 0] } });
/** ◄ ► narrow and widen the column, Enter keeps it and Esc puts it back; null for a key the mode doesn't take. */
export function resizeKey(t: FnTableState, key: Key): FnTableState | null {
  if (!t.resize) return null;
  const col = t.col ?? 0;
  if (key.k === "left" || key.k === "right") return withWidth(t, col, columnWidth(t, col) + (key.k === "left" ? -2 : 2));
  const { resize, ...rest } = t;
  if (key.k === "enter" || key.k === "click") return rest;
  if (key.k === "esc") return withWidth(rest, col, resize.from);
  return t;
}
/** Maximize Column Width: as wide as the screen allows. */
export const maximizeColumn = (t: FnTableState): FnTableState => withWidth(t, t.col ?? 0, MAX_WIDTH);
/** Minimize Column Width: just wide enough for `chars` characters (its definition or its numbers, whichever is longer). */
export const fitColumn = (t: FnTableState, col: number, chars: number): FnTableState => withWidth(t, col, Math.max(5, chars) * 2.1 + 2);

/** What the line under the table shows for the cursor's cell: its formula as name(x):=…, an x, or (from the view) a value. */
export function cellLine(t: FnTableState, fns: TableFn[]): string {
  if (t.edit) return t.edit.text;
  const col = t.col ?? 0;
  const f = columnFns(t, fns)[col];
  if (t.head) return f ? `${f.label}(x):=${f.text}` : "";
  if (col === -1) return xText(t, t.row ?? 0);
  return "";
}
