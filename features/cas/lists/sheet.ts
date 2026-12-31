// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Lists & Spreadsheet: keys (pure) and recalculation (through the engine).
 *
 * Rows of the selection: 0 is the name row (a name makes the column a list
 * variable for the whole problem), 1 the ◆ column-formula row, 2… the cells.
 * A cell or column formula starts with "="; cell references are a column
 * letter and a row number (a1, b12), and a whole unnamed column is its
 * letter with empty brackets (a[]), as on the handheld. The statistics
 * dialogs take a[] too.
 */
import type { Key } from "../keys";
import { isReservedName, parse } from "../math/ast";
import { editorKey, emptyEdit, rowText, setRow, type EditState } from "../math/editor";
import { astToRow, chars, type Node, type Row } from "../math/tree";
import type { ListsCellStyle, ListsColumn, ListsPage, ListsSel } from "../state/document";
import type { Settings } from "../engine/evaluate";
import { formatFloat } from "../engine/format";
import { setNumberStyle } from "../engine/number-style";

export const COLS = 26;
export const letter = (i: number) => String.fromCharCode(65 + i);

// ---- Linked cells and Data Capture columns

/**
 * A linked cell (Variables ▸ Store Var or Link To:, or name:= typed in front
 * of what it holds): a variable for the whole problem that the cell holds,
 * kept as typed, h:=5 or q:=a1*2. The cell shows the value in bold, the cell
 * line its name:= and what follows (checked on a real CX II CAS). A cell
 * reference (b3) is never a name; a member of a group (stat.r) is.
 */
export function linkOf(text: string): { name: string; body: string } | null {
  const m = /^([A-Za-z\u0370-\u03ff][\w\u0370-\u03ff]*(?:\.[^\s.:=()[\],+*/^]+)?)\s*:=([\s\S]*)$/.exec(text.trim());
  if (!m || /^[a-z]\d+$/i.test(m[1]!)) return null;
  return { name: m[1]!.toLowerCase(), body: m[2]!.trim().replace(/^=+\s*/, "") };
}

/**
 * A Data Capture column's formula, =capture(var,1) (Automatic: a value each
 * time the variable changes) or =capture(var,0) (Manual: one each time the
 * capture key, ctrl ., is pressed). The handheld writes the variable quoted
 * ('a), so a quote is taken too.
 */
export function captureOf(text: string): { name: string; auto: boolean } | null {
  const m = /^=?\s*capture\(\s*'?\s*([A-Za-z\u0370-\u03ff][\w\u0370-\u03ff.]*)\s*,\s*([01])\s*\)\s*$/.exec(text.trim());
  return m ? { name: m[1]!.toLowerCase(), auto: m[2] === "1" } : null;
}

/** The variable a cell links to, for row ≥ 2. */
export const cellLink = (p: ListsPage, row: number, col: number) => (row >= 2 ? linkOf(p.cols[col]?.cells[row - 2] ?? "") : null);

/** What a cell holds as typed (the source of truth), for row ≥ 2. */
export function rawAt(p: ListsPage, row: number, col: number): string {
  const c = p.cols[col];
  if (!c) return "";
  if (row === 0) return c.name ?? "";
  if (row === 1) return c.formula ?? c.capture ?? "";
  return c.cells[row - 2] ?? "";
}

/** What a cell shows: its computed value, else what was typed (a linked cell's value as typed after its name:=). */
export function shownAt(p: ListsPage, row: number, col: number): string {
  const c = p.cols[col];
  if (!c) return "";
  if (row < 2) return rawAt(p, row, col);
  return c.values?.[row - 2] || (cellLink(p, row, col)?.body ?? c.cells[row - 2]) || "";
}

export const rowsUsed = (p: ListsPage) => Math.max(0, ...p.cols.map((c) => Math.max(c.cells.length, c.values?.length ?? 0)));

function setRaw(p: ListsPage, row: number, col: number, text: string): ListsPage {
  const cols = p.cols.slice();
  while (cols.length <= col) cols.push({ cells: [] });
  const c: ListsColumn = { ...cols[col]!, cells: cols[col]!.cells.slice() };
  if (row === 0) {
    if (text) c.name = text.toLowerCase();
    else delete c.name;
  } else if (row === 1) {
    // =capture(…) makes a Data Capture column: its cells are what it captures, never worked out.
    const capture = captureOf(text);
    delete c.formula;
    delete c.capture;
    if (capture) c.capture = `=capture(${capture.name},${capture.auto ? 1 : 0})`;
    else if (text) c.formula = text.startsWith("=") ? text : `=${text}`;
  } else {
    while (c.cells.length < row - 2) c.cells.push("");
    c.cells[row - 2] = text;
    while (c.cells.length && !c.cells.at(-1)) c.cells.pop();
  }
  cols[col] = c;
  return { ...p, cols };
}

/** A cell set to text as typed, as entering it would (a value dragged in Data & Statistics). */
export const setCellText = (p: ListsPage, row: number, col: number, text: string): ListsPage => setRaw(p, row, col, text);

const toRow = (t: string): Row => {
  try {
    return astToRow(parse(t.replace(/^=/, "")));
  } catch {
    return chars(t);
  }
};

/**
 * What the formula row starts with, as the handheld writes it: the column's
 * name and := for a named column (b:=log(x)), else =.
 */
export const formulaPrefix = (p: ListsPage, col: number) => {
  const name = p.cols[col]?.name;
  return name ? `${name}:=` : "=";
};

/** A cell's text as maths: a formula keeps its = (or name:=) in front, so editing it doesn't lose it. */
function formulaRow(prefix: string, body: string): Row {
  return [...chars(prefix), ...toRow(body)];
}

/** The row an edit starts from: what the cell holds, with a formula's = or name:= in front. */
export function editRow(p: ListsPage, row: number, col: number): Row {
  const raw = rawAt(p, row, col);
  if (row === 0) return chars(raw);
  if (row === 1) return raw ? formulaRow(formulaPrefix(p, col), raw.replace(/^=/, "")) : chars(formulaPrefix(p, col));
  const link = linkOf(raw);
  if (link) return formulaRow(`${link.name}:=`, link.body);
  return raw.startsWith("=") ? formulaRow("=", raw.slice(1)) : toRow(raw);
}

/** A cell whose value is text ("red", a result's name): the text, shown as words rather than maths. */
export function textAt(p: ListsPage, row: number, col: number): string | null {
  if (row < 2) return null;
  return /^"([^"]*)"$/.exec(shownAt(p, row, col))?.[1] ?? null;
}

/** What a cell shows when it isn't being edited: the formula row's formula, else the worked-out value. */
export function displayRow(p: ListsPage, row: number, col: number): Row {
  if (row === 0) return chars(rawAt(p, 0, col));
  if (row === 1) {
    // A Data Capture column shows its =capture('var,1) with the variable quoted, as the handheld writes it; its cells hold what it captured.
    const c = p.cols[col];
    const capture = !c?.formula && c?.capture ? captureOf(c.capture) : null;
    if (capture) return chars(`${formulaPrefix(p, col)}capture('${capture.name},${capture.auto ? 1 : 0})`);
    if (c?.capture && !c.formula) return formulaRow(formulaPrefix(p, col), c.capture.replace(/^=/, ""));
    return rawAt(p, 1, col) ? editRow(p, 1, col) : [];
  }
  // Text shows without its quotes, as the handheld shows a result's name ("Title" as Title).
  const text = textAt(p, row, col);
  if (text !== null) return chars(text);
  const shown = shownAt(p, row, col);
  return shown.startsWith("=") ? formulaRow("=", shown.slice(1)) : shown ? toRow(shown) : [];
}

/**
 * The line under the spreadsheet: the selected cell's reference (B for the
 * formula row, B3 for a cell) and what it holds in full, a formula as
 * typed rather than its value, as the handheld shows it.
 */
export function cellLine(p: ListsPage): { ref: string; row: Row; bold?: string } {
  const { row, col } = p.sel;
  const ref = row < 2 ? letter(col) : `${letter(col)}${row - 1}`;
  // A linked cell: its name:= in bold, then what it holds as typed (checked on a real CX II CAS).
  const link = cellLink(p, row, col);
  if (link) return { ref, row: link.body ? toRow(link.body) : [], bold: `${link.name}:=` };
  // A captured value shows as =9, as a formula's value does (checked on a real CX II CAS).
  const raw = rawAt(p, row, col);
  if (row >= 2 && raw && p.cols[col]?.capture && !p.cols[col]?.formula) return { ref, row: formulaRow("=", raw.replace(/^=/, "")) };
  // A cell filled by its column's formula has nothing typed in it: the line shows its value.
  return { ref, row: row < 2 || !raw ? displayRow(p, row, col) : editRow(p, row, col) };
}

/** Names a formula binds for itself (seq's n, Σ's k): they refer to nothing outside it. */
const BINDERS = new Set(["seq", "Σ", "Π", "∫", "d", "limit", "sum", "product", "seqGen"]);

/**
 * The single letters a formula uses that are both a column's letter and a
 * defined variable (a column named x makes the variable x, and x is also
 * column X): the handheld asks which is meant (Conflict Detected).
 */
export function formulaConflicts(formula: string, isVariable: (name: string) => boolean): string[] {
  let ast: unknown;
  try {
    // Column references written out (x[]) are settled already.
    ast = parse(formula.replace(/^=/, "").replace(/\b[a-z]\[\]/gi, "0"));
  } catch {
    return [];
  }
  const found = new Set<string>();
  const bound = new Set<string>();
  const walk = (n: unknown): void => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(walk);
    const node = n as { k?: string; name?: string; f?: string; args?: { k?: string; name?: string }[] };
    if (node.k === "call" && node.f && BINDERS.has(node.f) && node.args?.[1]?.k === "sym" && node.args[1].name) bound.add(node.args[1].name);
    if (node.k === "sym" && node.name && /^[a-z]$/.test(node.name)) found.add(node.name);
    Object.values(node).forEach(walk);
  };
  walk(ast);
  return [...found].filter((name) => !bound.has(name) && isVariable(name)).sort();
}

/** The formula with each conflicting letter settled: a column reference becomes x[], a variable stays x. */
export function resolveConflicts(formula: string, choices: Record<string, "column" | "variable">): string {
  return formula.replace(/(?<![\w.])([a-z])(?![\w[(])/g, (m, name: string) => (choices[name] === "column" ? `${name}[]` : m));
}

/** The formula an edit is about to commit, without its = or name:=, or null when it isn't a formula. */
export function editingFormula(p: ListsPage): string | null {
  if (!p.edit || p.sel.row === 0) return null;
  const text = rowText(p.edit);
  if (p.sel.row === 1) return text.startsWith(formulaPrefix(p, p.sel.col)) ? text.slice(formulaPrefix(p, p.sel.col).length) : text.replace(/^=/, "");
  return text.startsWith("=") ? text.slice(1) : null;
}

/** The edit with its formula replaced (after Conflict Detected), its = or name:= kept. */
export function withFormula(p: ListsPage, formula: string): ListsPage {
  const prefix = p.sel.row === 1 ? formulaPrefix(p, p.sel.col) : "=";
  return { ...p, edit: setRow(chars(`${prefix}${formula}`)) };
}

/**
 * dataLoss: the entry would wipe out what's in its column (a value typed into a
 * column a formula fills, or a column formula over typed values), so the shell
 * asks first, as the handheld's Data Loss does: OK is `ok`, Cancel is `cancel`.
 */
export type ListsEffect = { recalc: true } | { error: string } | { dataLoss: { ok: ListsPage; cancel: ListsPage } } | null;

export function listsKey(p: ListsPage, key: Key): { page: ListsPage; effect: ListsEffect } {
  const done = (page: ListsPage, effect: ListsEffect = null) => ({ page, effect });
  if (p.mode) return modeKey(p, key);
  // Several lines (or tab-separated cells) pasted from outside fill one cell each, down and across from
  // the selection, as TI's software does with a column copied from a spreadsheet; into an open edit
  // they stay one piece of text.
  if (key.k === "paste" && key.grid && !p.edit) return done(pasteCells(p, key.grid), { recalc: true });
  // A picked row or column lets go at the next key; ▼ from a picked column comes back to its name, as on the handheld.
  if (p.pick) {
    const { pick: _, ...rest } = p;
    return key.k === "down" && p.pick === "col" ? done(rest) : listsKey(rest, key);
  }
  // Shift and an arrow grow a block of cells from the selected one (among the values, as on the handheld).
  const grow = ({ selectUp: [-1, 0], selectDown: [1, 0], selectLeft: [0, -1], selectRight: [0, 1] } as Record<string, [number, number]>)[key.k];
  if (grow && !p.edit && p.sel.row >= 2) {
    const from = p.block ?? p.sel;
    return done({ ...p, block: { row: Math.max(2, from.row + grow[0]), col: Math.max(0, Math.min(COLS - 1, from.col + grow[1])) } });
  }
  // A block lets go at any other key; del empties every cell of it first.
  if (p.block) {
    const { block: _, ...rest } = p;
    if (key.k === "backspace" || key.k === "delete" || key.k === "clear") return done(clearCells(p), { recalc: true });
    return listsKey(rest, key);
  }
  const { row, col } = p.sel;
  const move = (dr: number, dc: number) => ({ ...p, sel: { row: Math.max(0, row + dr), col: Math.max(0, Math.min(COLS - 1, col + dc)) } });

  if (p.edit) {
    const commit = (then: ListsPage["sel"]) => {
      let text = rowText(p.edit!);
      // A new name typed in front of the formula row (Store Var there): the column takes that name.
      let rename: string | undefined;
      // The formula row is stored as =formula, without the column's name:= in front of it.
      if (row === 1) {
        const prefix = formulaPrefix(p, col);
        const named = text.startsWith(prefix) ? null : linkOf(text);
        rename = named?.name;
        // An = typed after the one already there is the same =: a formula never starts ==.
        const body = (named ? named.body : text.startsWith(prefix) ? text.slice(prefix.length) : text).replace(/^\s*=+/, "");
        text = body.trim() ? `=${body}` : "";
      }
      if (row >= 2 && text) {
        // A linked cell keeps its name:= in front of whatever is typed after it, as the handheld's does.
        const was = linkOf(p.cols[col]?.cells[row - 2] ?? "");
        if (was && !linkOf(text)) text = `${was.name}:=${text.replace(/^\s*:?=+/, "")}`;
        const link = linkOf(text);
        if (link) {
          if (!link.body) return done({ ...p, edit: null }, { error: "Syntax Error: Type a value or formula after :=" });
          if (isReservedName(link.name)) return done({ ...p, edit: null }, { error: "Error: Reserved name" });
          // One variable, one cell or column (checked on a real CX II CAS).
          if (linkedNames(p, { row, col }).includes(link.name)) return done({ ...p, edit: null }, { error: LINK_TWICE });
          text = `${link.name}:=${link.body}`;
        }
      }
      if (rename !== undefined && (!/^[a-zA-Z]\w*$/.test(rename) || isReservedName(rename))) return done({ ...p, edit: null }, { error: isReservedName(rename) ? "Error: Reserved name" : "Error: Invalid name" });
      if (row === 0 && text && !/^[a-zA-Z]\w*$/.test(text)) return done({ ...p, edit: null }, { error: "Error: Invalid name" });
      // A command's name (count, mean …) can't hold a list: the engine would refuse it without a word.
      if (row === 0 && text && isReservedName(text)) return done({ ...p, edit: null }, { error: "Error: Reserved name" });
      const base = rename !== undefined ? setRaw(p, 0, col, rename) : p;
      const entered: ListsPage = { ...setRaw(base, row, col, text), edit: null, sel: then };
      const c = p.cols[col];
      const cancel: ListsPage = { ...p, edit: null, sel: then };
      // A value typed into a column its formula fills: OK takes the formula (and all it filled) away and keeps just the value.
      if (row >= 2 && c?.formula && text && text !== (c.cells[row - 2] ?? "")) {
        const cols = entered.cols.slice();
        const { formula: _f, values: _v, ...rest } = cols[col]!;
        cols[col] = rest;
        return done(p, { dataLoss: { ok: { ...entered, cols }, cancel } });
      }
      // A column formula over typed values: OK replaces them with what the formula gives.
      if (row === 1 && text && !c?.formula && c?.cells.some((x) => x !== "")) {
        const cols = entered.cols.slice();
        cols[col] = { ...cols[col]!, cells: [] };
        return done(p, { dataLoss: { ok: { ...entered, cols }, cancel } });
      }
      return done(entered, { recalc: true });
    };
    switch (key.k) {
      case "enter":
      case "down":
        return commit({ row: row + 1, col });
      case "up":
        return commit({ row: Math.max(0, row - 1), col });
      case "esc":
        return done({ ...p, edit: null });
      default: {
        const next = editorKey(p.edit, key);
        return done(next ? { ...p, edit: next } : p);
      }
    }
  }

  switch (key.k) {
    case "up":
      // Above a column's name is the column itself: ▲ there picks the whole column.
      return done(row === 0 ? { ...p, pick: "col" } : move(-1, 0));
    case "down":
      return done(move(1, 0));
    case "left":
      return done(move(0, -1));
    case "right":
    case "tab":
      return done(move(0, 1));
    case "home":
      return done({ ...p, sel: { row: 2, col } });
    case "end":
      return done({ ...p, sel: { row: rowsUsed(p) + 2, col } });
    case "enter": {
      // A linked cell opens with what follows its name:= selected, ready to be typed over (checked on a real CX II CAS).
      const link = cellLink(p, row, col);
      const r = editRow(p, row, col);
      return done({ ...p, edit: link ? { row: r, cursor: { path: [], index: r.length }, anchor: link.name.length + 2 } : setRow(r) });
    }
    case "backspace":
    case "delete":
    case "clear":
      return done(setRaw(p, row, col, ""), { recalc: true });
    case "char":
    case "text":
    case "paste":
    case "template": {
      // Typing on a cell starts editing it afresh; on the formula row, after the column's name:= (or =),
      // and on a linked cell after its name:=.
      const link = cellLink(p, row, col);
      const start = row === 1 ? setRow(chars(formulaPrefix(p, col))) : link ? setRow(chars(`${link.name}:=`)) : emptyEdit();
      // There, an = typed (or pasted) first is the one already shown, as on the handheld (checked on a
      // real CX II CAS): = then 2 is =2, never ==2.
      const own: Key | null =
        row !== 1 ? key : key.k === "char" ? (key.c === "=" ? null : key) : key.k === "text" || key.k === "paste" ? { ...key, text: key.text.replace(/^=+/, "") } : key;
      const next = own && editorKey(start, own);
      return done({ ...p, edit: next ?? start });
    }
    default:
      return done(p);
  }
}

// ---- Modes the arrows drive: Move Column, Resize, Fill

/** A column's width in cqw: as Resize left it, or the standard width. */
export const DEFAULT_WIDTH = 21;
export const MIN_WIDTH = 6;
/** Maximize: the screen's width less the row numbers and the scrollbar. */
export const MAX_WIDTH = 88;
export const widthOf = (p: ListsPage, col: number) => p.widths?.[col] ?? DEFAULT_WIDTH;
const withWidth = (p: ListsPage, col: number, w: number): ListsPage => ({ ...p, widths: { ...p.widths, [col]: Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, w)) } });

/** Actions ▸ Move Column: the column is picked and a line shows the gap it will go into, starting just right of it. */
export const startMove = (p: ListsPage): ListsPage => ({ ...p, edit: null, pick: "col", mode: { kind: "move", to: p.sel.col + 1 } });
/** Resize ▸ Resize Column Width: ◄ ► narrow and widen it. */
export const startResize = (p: ListsPage): ListsPage => ({ ...p, edit: null, mode: { kind: "resize", from: widthOf(p, p.sel.col) } });
export const maximizeColumn = (p: ListsPage): ListsPage => withWidth(p, p.sel.col, MAX_WIDTH);
/** Minimize: just wide enough for the column's longest entry. */
export function minimizeColumn(p: ListsPage): ListsPage {
  const c = p.cols[p.sel.col];
  const longest = Math.max(1, (c?.name ?? "").length + 2, ...Array.from({ length: rowsUsed(p) }, (_, i) => shownAt(p, i + 2, p.sel.col).length));
  return withWidth(p, p.sel.col, longest * 2.1 + 2);
}
/** Data ▸ Fill: from a cell, the arrows stretch a range down or right, and Enter copies the cell into it. */
export const startFill = (p: ListsPage): ListsPage => (p.sel.row < 2 ? p : { ...p, edit: null, mode: { kind: "fill", rows: 0, cols: 0 } });

/** The cells a Fill range (or Select Formula Range's) covers, row by row. */
export function fillRange(p: ListsPage): { row: number; col: number }[] {
  const m = p.mode;
  const far = m?.kind === "range" ? m.to : m?.kind === "fill" ? { row: p.sel.row + m.rows, col: p.sel.col + m.cols } : null;
  if (!far) return [];
  const out: { row: number; col: number }[] = [];
  for (let r = Math.min(p.sel.row, far.row); r <= Math.max(p.sel.row, far.row); r++)
    for (let c = Math.min(p.sel.col, far.col); c <= Math.max(p.sel.col, far.col); c++) out.push({ row: r, col: c });
  return out;
}

/** A formula's cell references moved by rows and columns, as Fill copies it; $ fixes a reference's row or column. */
export function shiftRefs(formula: string, rows: number, cols: number): string {
  return formula.replace(/(\$?)\b([a-z])(\$?)(\d+)\b/gi, (m, fixCol: string, l: string, fixRow: string, n: string) => {
    const col = fixCol ? l : String.fromCharCode(l.toLowerCase().charCodeAt(0) + cols);
    const row = fixRow ? Number(n) : Number(n) + rows;
    if (!/[a-z]/i.test(col) || col.toLowerCase() > "z" || row < 1) return m;
    return `${fixCol}${col}${fixRow}${row}`;
  });
}

/** Move the selected column into the gap before column `to` (0 to COLS). */
export function moveColumn(p: ListsPage, to: number): ListsPage {
  const from = p.sel.col;
  if (to === from || to === from + 1) return p;
  const cols = p.cols.slice();
  while (cols.length < Math.max(from + 1, to)) cols.push({ cells: [] });
  const [moved] = cols.splice(from, 1);
  const at = to > from ? to - 1 : to;
  cols.splice(at, 0, moved!);
  return { ...p, cols: cols.slice(0, COLS), sel: { ...p.sel, col: at } };
}

/** A row's height in cqw: as Resize Row Height left it, or the standard one. */
export const DEFAULT_HEIGHT = 6.4;
export const heightOf = (p: ListsPage, row: number) => p.heights?.[row] ?? DEFAULT_HEIGHT;
/** Resize ▸ Resize Row Height: ▲ ▼ lower and raise the selected row. */
export const startRowResize = (p: ListsPage): ListsPage => ({ ...p, edit: null, mode: { kind: "rowsize", from: heightOf(p, p.sel.row) } });
const withHeight = (p: ListsPage, row: number, h: number): ListsPage => ({ ...p, heights: { ...p.heights, [row]: Math.max(4, Math.min(40, h)) } });

/** A cell's reference as a formula writes it (b3), or a range (a1:b3). */
const ref = (row: number, col: number) => `${letter(col).toLowerCase()}${row - 1}`;
export function rangeText(from: { row: number; col: number }, to: { row: number; col: number }): string {
  const [r0, r1] = [Math.min(from.row, to.row), Math.max(from.row, to.row)];
  const [c0, c1] = [Math.min(from.col, to.col), Math.max(from.col, to.col)];
  return r0 === r1 && c0 === c1 ? ref(r0, c0) : `${ref(r0, c0)}:${ref(r1, c1)}`;
}

/**
 * Actions ▸ Select ▸ Select Formula Range, while a formula is being edited:
 * the range starts at the cell, and what it covers is written at the
 * cursor. Only a formula (starting =) takes one, as on the handheld.
 */
export function startRange(p: ListsPage): { page: ListsPage; error?: string } {
  if (!p.edit || p.sel.row < 2) return { page: p, error: "Error: A range is picked while a cell's formula is being edited" };
  if (!rowText(p.edit).trimStart().startsWith("=")) return { page: p, error: "Syntax Error: A range can only go in a formula that starts with =" };
  const base = p.edit;
  const to = { ...p.sel };
  return { page: { ...p, edit: editorKey(base, { k: "text", text: rangeText(p.sel, to) }) ?? base, mode: { kind: "range", base, to } } };
}

function modeKey(p: ListsPage, key: Key): { page: ListsPage; effect: ListsEffect } {
  const m = p.mode!;
  const { mode: _, ...rest } = p;
  const done = (page: ListsPage, effect: ListsEffect = null) => ({ page, effect });
  if (m.kind === "range") {
    const step = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[key.k as string];
    if (step) {
      const to = { row: Math.max(2, m.to.row + step[0]!), col: Math.max(0, Math.min(COLS - 1, m.to.col + step[1]!)) };
      return done({ ...p, edit: editorKey(m.base, { k: "text", text: rangeText(p.sel, to) }) ?? m.base, mode: { ...m, to } });
    }
    // Enter keeps the range in the formula and goes on editing it; Esc takes it out again.
    if (key.k === "enter") return done(rest);
    if (key.k === "esc") return done({ ...rest, edit: m.base });
    return done(p);
  }
  if (m.kind === "rowsize") {
    if (key.k === "up" || key.k === "down") return done(withHeight(p, p.sel.row, heightOf(p, p.sel.row) + (key.k === "up" ? -0.8 : 0.8)));
    if (key.k === "enter") return done(rest);
    if (key.k === "esc") return done(withHeight(rest, p.sel.row, m.from));
    return done(p);
  }
  if (m.kind === "move") {
    if (key.k === "left" || key.k === "right") return done({ ...p, mode: { kind: "move", to: Math.max(0, Math.min(COLS, m.to + (key.k === "left" ? -1 : 1))) } });
    if (key.k === "enter") return done({ ...moveColumn(rest, m.to), pick: "col" }, { recalc: true });
    if (key.k === "esc") return done(rest);
    return done(p);
  }
  if (m.kind === "resize") {
    if (key.k === "left" || key.k === "right") return done(withWidth(p, p.sel.col, widthOf(p, p.sel.col) + (key.k === "left" ? -2 : 2)));
    if (key.k === "enter") return done(rest);
    if (key.k === "esc") return done(withWidth(rest, p.sel.col, m.from));
    return done(p);
  }
  // Fill: the arrows stretch the range from the selected cell; Enter copies the cell into every cell of it.
  const grow = (rows: number, cols: number) => done({ ...p, mode: { kind: "fill", rows: Math.max(0, rows), cols: Math.max(0, Math.min(COLS - 1 - p.sel.col, cols)) } });
  if (key.k === "down") return grow(m.rows + 1, m.cols);
  if (key.k === "up") return grow(m.rows - 1, m.cols);
  if (key.k === "right") return grow(m.rows, m.cols + 1);
  if (key.k === "left") return grow(m.rows, m.cols - 1);
  if (key.k === "esc") return done(rest);
  if (key.k !== "enter") return done(p);
  const source = rawAt(p, p.sel.row, p.sel.col);
  let out: ListsPage = rest;
  for (const { row, col } of fillRange(p)) {
    if (row === p.sel.row && col === p.sel.col) continue;
    const dr = row - p.sel.row;
    const dc = col - p.sel.col;
    out = setRaw(out, row, col, source.startsWith("=") ? `=${shiftRefs(source.slice(1), dr, dc)}` : source);
  }
  return done(out, { recalc: true });
}

// ---- Cut, Copy and Paste (the context menu)

/** The block's cells, row by row (none without a block): from the selected cell to its far corner. */
export function blockCells(p: ListsPage): { row: number; col: number }[] {
  const far = p.block;
  if (!far) return [];
  const out: { row: number; col: number }[] = [];
  for (let r = Math.min(p.sel.row, far.row); r <= Math.max(p.sel.row, far.row); r++)
    for (let c = Math.min(p.sel.col, far.col); c <= Math.max(p.sel.col, far.col); c++) out.push({ row: r, col: c });
  return out;
}

/** What Copy takes: the block, else the picked column or row, else the selected cell, as rows of cells as typed. */
export function copyCells(p: ListsPage): string[][] {
  if (p.block) {
    const rows = new Map<number, string[]>();
    for (const { row, col } of blockCells(p)) rows.set(row, [...(rows.get(row) ?? []), rawAt(p, row, col)]);
    return [...rows.values()];
  }
  if (p.pick === "col") return Array.from({ length: Math.max(1, p.cols[p.sel.col]?.cells.length ?? 0) }, (_, i) => [rawAt(p, i + 2, p.sel.col)]);
  if (p.pick === "row") return [Array.from({ length: Math.max(1, p.cols.length) }, (_, c) => rawAt(p, p.sel.row, c))];
  return [[rawAt(p, p.sel.row, p.sel.col)]];
}
/** Cut: Copy, then the cells emptied. */
export function clearCells(p: ListsPage): ListsPage {
  if (p.block) {
    const { block: _, ...rest } = p;
    return blockCells(p).reduce((q, c) => setRaw(q, c.row, c.col, ""), rest as ListsPage);
  }
  if (p.pick === "col") return clearColumn(p);
  if (p.pick === "row") return p.cols.reduce((q, _, c) => setRaw(q, p.sel.row, c, ""), p);
  return setRaw(p, p.sel.row, p.sel.col, "");
}
/** Paste: the copied cells with their top left at the selection (a column's first value for a picked column). */
export function pasteCells(p: ListsPage, grid: string[][]): ListsPage {
  // Into a block: from its top left corner.
  const corner = p.block ? { row: Math.min(p.sel.row, p.block.row), col: Math.min(p.sel.col, p.block.col) } : p.sel;
  const top = p.pick === "col" || corner.row < 2 ? 2 : corner.row;
  const left = p.pick === "row" ? 0 : corner.col;
  let out: ListsPage = { ...p, pick: undefined, block: undefined };
  grid.forEach((cells, r) => cells.forEach((text, c) => left + c < COLS && (out = setRaw(out, top + r, left + c, text))));
  return out;
}

/**
 * Clipboard text as rows of cells, or null when it's a single value: a line is a row and a tab starts the
 * next cell, as spreadsheets copy them. One trailing line break is dropped (Excel ends with one); text
 * whose every line break is doubled (paragraphs, as a web page or a document copies a list) is a row a
 * paragraph, so its blank lines don't become empty cells.
 */
export function clipboardGrid(raw: string): string[][] | null {
  let text = raw.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  const breaks = text.match(/\n+/g) ?? [];
  if (!text.includes("\t") && breaks.length && breaks.every((b) => b.length >= 2)) text = text.replace(/\n+/g, "\n");
  const grid = text.split("\n").map((line) => line.split("\t").map((cell) => cell.trim()));
  return grid.length > 1 || (grid[0]?.length ?? 0) > 1 ? grid : null;
}

/** Cells as the system clipboard takes them: a line a row, tabs between its cells. */
export const gridText = (cells: string[][]) => cells.map((r) => r.join("\t")).join("\n");

/**
 * What a menu's Paste puts in the cells: the system clipboard's text (`raw`),
 * each cell read by `read` as Ctrl+V reads it, a single value being one cell.
 * The cells last copied here are used as they were taken when the clipboard
 * still holds them, is empty, or can't be read (null). Null with neither.
 */
export function cellsToPaste(raw: string | null, copied: { cells: string[][]; text: string } | null, read: (text: string) => string): string[][] | null {
  const text = raw?.replace(/\r\n?/g, "\n") ?? "";
  if (!text.trim() || text === copied?.text) return copied?.cells ?? null;
  return clipboardGrid(text)?.map((row) => row.map(read)) ?? [[read(text)]];
}

// ---- Color ▸ Fill Color, Text Color

const cellKey = (row: number, col: number) => `${col}:${row}`;
type Kind = "fill" | "text";
const OFF = { fill: "fillOff", text: "textOff" } as const;
const WHITE = "#ffffff";
/** A style with one of its two colours set (or taken off); undefined once it has neither. */
function withColour<T extends ListsCellStyle>(s: T | undefined, kind: Kind, colour: string | undefined): T | undefined {
  const next = { ...s, [kind]: colour } as T;
  if (!colour) delete next[kind];
  return next.fill || next.text ? next : undefined;
}
const put = <K extends string | number, T>(m: Record<K, T>, k: K, v: T | undefined) => {
  if (v) m[k] = v;
  else delete m[k];
};

/**
 * What a cell shows: its own colour, else its row's (unless a column coloured
 * since took the cell's column out of the row), else its column's, as the
 * handheld draws them. The name and formula rows show only their own (the
 * handheld colours neither; a page made before kept them).
 */
export function styleAt(p: ListsPage, row: number, col: number): ListsCellStyle | undefined {
  const own = p.styles?.[cellKey(row, col)];
  if (row < 2) return own;
  const r = p.rowStyles?.[row];
  const c = p.colStyles?.[col];
  const pick = (kind: Kind) => own?.[kind] ?? (r?.[kind] && !r[OFF[kind]]?.includes(col) ? r[kind] : undefined) ?? c?.[kind];
  const fill = pick("fill");
  const text = pick("text");
  return fill || text ? { ...(fill ? { fill } : {}), ...(text ? { text } : {}) } : undefined;
}

/**
 * Fill Color or Text Color for the selected cell (or block of cells), the
 * picked column or the picked row; "" is None. As on the handheld (checked on
 * a real CX II CAS): a column's colour reaches every row and takes that colour
 * off its cells and out of the coloured rows; a row's reaches every column and
 * takes it off its cells; a cell's sits over both, and None on a cell that
 * would still show a row's or column's fill makes it White. The name and
 * formula cells can't be coloured.
 */
export function setCellColour(p: ListsPage, kind: Kind, colour: string): ListsPage {
  const v = colour || undefined;
  const styles: Record<string, ListsCellStyle> = { ...p.styles };
  if (p.pick === "col") {
    const col = p.sel.col;
    const colStyles = { ...p.colStyles };
    put(colStyles, col, withColour(colStyles[col], kind, v));
    for (const k of Object.keys(styles)) {
      const [c, r] = k.split(":").map(Number);
      if (c === col && r! >= 2) put(styles, k, withColour(styles[k], kind, undefined));
    }
    const rowStyles = { ...p.rowStyles };
    for (const [r, s] of Object.entries(rowStyles))
      if (s[kind] && !s[OFF[kind]]?.includes(col)) rowStyles[Number(r)] = { ...s, [OFF[kind]]: [...(s[OFF[kind]] ?? []), col].sort((a, b) => a - b) };
    return { ...p, styles, colStyles, rowStyles };
  }
  if (p.pick === "row") {
    const row = p.sel.row;
    if (row < 2) return p;
    const rowStyles = { ...p.rowStyles };
    const was = rowStyles[row];
    const next = withColour(was && { ...was, [OFF[kind]]: undefined }, kind, v);
    if (next) delete next[OFF[kind]];
    put(rowStyles, row, next);
    for (const k of Object.keys(styles)) if (Number(k.split(":")[1]) === row) put(styles, k, withColour(styles[k], kind, undefined));
    return { ...p, styles, rowStyles };
  }
  const cells = (p.block ? blockCells(p) : [p.sel]).filter((c) => c.row >= 2);
  if (!cells.length) return p;
  for (const { row, col } of cells) {
    const k = cellKey(row, col);
    let next = withColour(styles[k], kind, v);
    // None where the row or column would still fill the cell: the handheld writes it White.
    if (!v && kind === "fill" && styleAt({ ...p, styles: { ...styles, [k]: next ?? {} } }, row, col)?.fill) next = withColour(next, "fill", WHITE);
    put(styles, k, next);
  }
  return { ...p, styles };
}

// ---- Menu actions on the selected column and row

export function insertRow(p: ListsPage): ListsPage {
  const at = p.sel.row - 2;
  if (at < 0) return p;
  return { ...p, cols: p.cols.map((c) => (c.formula ? c : { ...c, cells: [...c.cells.slice(0, at), "", ...c.cells.slice(at)] })) };
}
/** Insert ▸ Cell: an empty cell at the selection, the column's cells below it moving down one. */
export function insertCell(p: ListsPage): ListsPage {
  const at = p.sel.row - 2;
  const c = p.cols[p.sel.col];
  if (at < 0 || !c || c.formula || at >= c.cells.length) return p;
  return { ...p, cols: p.cols.map((col, i) => (i === p.sel.col ? { ...col, cells: [...col.cells.slice(0, at), "", ...col.cells.slice(at)] } : col)) };
}
/** Delete Cell: the selected cell taken out, the column's cells below it moving up one. */
export function deleteCell(p: ListsPage): ListsPage {
  const at = p.sel.row - 2;
  const c = p.cols[p.sel.col];
  if (at < 0 || !c || c.formula) return p;
  return { ...p, cols: p.cols.map((col, i) => (i === p.sel.col ? { ...col, cells: col.cells.filter((_, j) => j !== at), values: undefined } : col)) };
}
/** Delete Cells on a block: each of its columns loses the block's rows, the cells below moving up, as on the handheld. */
export function deleteBlock(p: ListsPage): ListsPage {
  if (!p.block) return deleteCell(p);
  const r0 = Math.min(p.sel.row, p.block.row) - 2, r1 = Math.max(p.sel.row, p.block.row) - 2;
  const c0 = Math.min(p.sel.col, p.block.col), c1 = Math.max(p.sel.col, p.block.col);
  const { block: _, ...rest } = p;
  return { ...rest, sel: { row: r0 + 2, col: c0 }, cols: p.cols.map((col, i) => (i < c0 || i > c1 || col.formula ? col : { ...col, cells: col.cells.filter((_, j) => j < r0 || j > r1), values: undefined })) };
}
export function deleteRow(p: ListsPage): ListsPage {
  const at = p.sel.row - 2;
  if (at < 0) return p;
  return { ...p, cols: p.cols.map((c) => (c.formula ? c : { ...c, cells: c.cells.filter((_, i) => i !== at) })) };
}
export function insertColumn(p: ListsPage): ListsPage {
  const cols = p.cols.slice();
  while (cols.length < p.sel.col) cols.push({ cells: [] });
  cols.splice(p.sel.col, 0, { cells: [] });
  return { ...p, cols: cols.slice(0, COLS) };
}
export function deleteColumn(p: ListsPage): ListsPage {
  return { ...p, cols: p.cols.filter((_, i) => i !== p.sel.col) };
}
export function clearColumn(p: ListsPage): ListsPage {
  return { ...p, cols: p.cols.map((c, i) => (i === p.sel.col ? { ...(c.name ? { name: c.name } : {}), cells: [] } : c)) };
}
export function sortColumn(p: ListsPage, desc: boolean): ListsPage {
  return {
    ...p,
    cols: p.cols.map((c, i) => {
      if (i !== p.sel.col || c.formula) return c;
      const nums = c.cells.filter((x) => x !== "");
      const key = (s: string) => Number(s.replace("−", "-"));
      nums.sort((a, b) => (Number.isFinite(key(a)) && Number.isFinite(key(b)) ? key(a) - key(b) : a.localeCompare(b)) * (desc ? -1 : 1));
      return { ...c, cells: nums, values: undefined };
    }),
  };
}
/**
 * Actions ▸ Sort on a block of cells: its rows reordered by the values in the
 * `by` column (an index into the sheet), the other columns of the block moving
 * with them, as the handheld's Sort By does. Cells outside the block stay put.
 */
export function sortBlock(p: ListsPage, by: number, desc: boolean): ListsPage {
  if (!p.block) return sortColumn(p, desc);
  const r0 = Math.min(p.sel.row, p.block.row), r1 = Math.max(p.sel.row, p.block.row);
  const c0 = Math.min(p.sel.col, p.block.col), c1 = Math.max(p.sel.col, p.block.col);
  const key = (s: string) => Number(s.replace("−", "-"));
  const rows = Array.from({ length: r1 - r0 + 1 }, (_, i) => Array.from({ length: c1 - c0 + 1 }, (_, j) => rawAt(p, r0 + i, c0 + j)));
  const k = Math.max(0, Math.min(c1 - c0, by - c0));
  rows.sort((a, b) => {
    const x = a[k]!, y = b[k]!;
    // Empty cells go last whichever way it sorts.
    if (x === "" || y === "") return x === y ? 0 : x === "" ? 1 : -1;
    return (Number.isFinite(key(x)) && Number.isFinite(key(y)) ? key(x) - key(y) : x.localeCompare(y)) * (desc ? -1 : 1);
  });
  return rows.reduce((q, cells, i) => cells.reduce((qq, text, j) => setRaw(qq, r0 + i, c0 + j, text), q), p);
}
export function setColumnFormula(p: ListsPage, formula: string): ListsPage {
  return setRaw(p, 1, p.sel.col, formula);
}

/** The selected column with `patch` applied (made, with any before it, if the page doesn't reach it yet): Link To, a name from Store Var. */
export function patchColumn(p: ListsPage, patch: Partial<ListsColumn>): ListsPage {
  const col = p.sel.col;
  return { ...p, cols: Array.from({ length: Math.max(p.cols.length, col + 1) }, (_, i) => (i === col ? { ...(p.cols[i] ?? { cells: [] }), ...patch } : (p.cols[i] ?? { cells: [] }))) };
}

// ---- Variables ▸ Store Var, Unlink, Link To: and Data ▸ Data Capture

/** The handheld's refusal when a variable would be linked a second time (checked on a real CX II CAS). */
export const LINK_TWICE = "Link Error: Cannot link to same list/variable twice";

/** The variables the page's cells and columns are linked to, all but the cell `except`. */
export function linkedNames(p: ListsPage, except?: ListsSel): string[] {
  const out: string[] = [];
  p.cols.forEach((c, ci) => {
    if (c.name) out.push(c.name);
    c.cells.forEach((x, i) => {
      const link = linkOf(x);
      if (link && !(except && except.col === ci && except.row === i + 2)) out.push(link.name);
    });
  });
  return out;
}

/** An edit holding `row`, with its first `to` characters selected (the name Store Var asks for). */
const selected = (row: Row, to: number): EditState => ({ row, cursor: { path: [], index: to }, anchor: 0 });

/**
 * Variables ▸ Store Var (the var key's first item), as the handheld does it:
 * the selection is edited with a name in front, var:= (or the name it
 * already has), that name selected to be typed over. On a column's name it
 * is just the name; on its formula row name:=formula names the column; on a
 * cell, name:=what it holds links the cell (checked on a real CX II CAS).
 */
export function startStoreVar(p: ListsPage): ListsPage {
  const { row, col } = p.sel;
  const c = p.cols[col];
  const { pick: _, block: _b, ...rest } = p;
  if (row === 0) {
    const name = c?.name ?? "var";
    return { ...rest, edit: selected(chars(name), name.length) };
  }
  const link = row === 1 ? null : linkOf(c?.cells[row - 2] ?? "");
  const name = row === 1 ? (c?.name ?? "var") : (link?.name ?? "var");
  const body = row === 1 ? (c?.formula ?? c?.capture ?? "").replace(/^=/, "") : link ? link.body : (c?.cells[row - 2] ?? "").replace(/^=/, "");
  return { ...rest, edit: selected([...chars(`${name}:=`), ...(body ? toRow(body) : [])], name.length) };
}

/** Variables ▸ Unlink on a cell: the cell keeps its value as plain data; the variable stays as it is. */
export function unlinkCell(p: ListsPage): ListsPage {
  const link = cellLink(p, p.sel.row, p.sel.col);
  return link ? setRaw(p, p.sel.row, p.sel.col, shownAt(p, p.sel.row, p.sel.col)) : p;
}

/** Variables ▸ Link To: on a cell: it holds the variable, name:=its value now; refused if something on the page is linked to it already. */
export function linkCell(p: ListsPage, name: string, value: string): { page: ListsPage; error?: string } {
  const n = name.toLowerCase();
  if (linkedNames(p, p.sel).includes(n)) return { page: p, error: LINK_TWICE };
  return { page: setRaw(p, p.sel.row, p.sel.col, `${n}:=${value}`) };
}

/**
 * Data ▸ Data Capture ▸ Automatic or Manual: the selected column's formula
 * row is edited with =capture(var,1) (or ,0), var selected for the
 * variable's name, as the handheld does. Enter makes it a capture column.
 */
export function startCapture(p: ListsPage, auto: boolean): ListsPage {
  const col = p.sel.col;
  const head = chars(`${formulaPrefix(p, col)}capture`);
  const call: Node = { t: "group", open: "(", arg: chars(`var,${auto ? 1 : 0}`) };
  const { pick: _, block: _b, mode: _m, ...rest } = p;
  return { ...rest, sel: { row: 1, col }, edit: { row: [...head, call], cursor: { path: [{ node: head.length, slot: "arg" }], index: 3 }, anchor: 0 } };
}

/** The variables the page follows: its linked cells', and its capture columns' (Automatic ones, or with `manual` the Manual ones). */
export function watchedNames(p: ListsPage, manual = false): string[] {
  const out = new Set<string>();
  for (const c of p.cols) {
    if (!manual) for (const x of c.cells) {
      const link = linkOf(x);
      if (link) out.add(link.name);
    }
    const cap = !c.formula && c.capture ? captureOf(c.capture) : null;
    if (cap && cap.auto !== manual) out.add(cap.name);
  }
  return [...out];
}

/**
 * The page after the problem's variables changed elsewhere (a Calculator
 * store, a slider, a measurement dragged), as the handheld keeps it:
 * - a linked cell holding a value takes the variable's new value (h:=7);
 *   one worked out by a formula can't, and its name is in `refused` (the
 *   handheld says Cannot accept change); a variable deleted leaves the cell
 *   unlinked with its last value (checked on a real CX II CAS);
 * - an Automatic capture column adds the value each time it's different
 *   from the last one taken; with `manual` (the capture key, ctrl .) each
 *   Manual column adds the value, whatever it is.
 * `value` is a variable's value as a cell shows it: null once it isn't
 * defined, undefined when it couldn't be read (left alone).
 */
export function followVariables(p: ListsPage, value: (name: string) => string | null | undefined, manual = false): { page: ListsPage; changed: boolean; refused: string[] } {
  const refused: string[] = [];
  let changed = false;
  const cols = p.cols.map((c) => {
    let cells = c.cells;
    let values = c.values;
    if (!manual)
      c.cells.forEach((x, i) => {
        const link = linkOf(x);
        const shown = c.values?.[i];
        if (!link || !shown) return;
        const v = value(link.name);
        if (v === undefined || v === shown) return;
        // A value typed after name:= follows the variable; a formula (or a sum such as 2+3) can't be changed from outside.
        const fixed = TYPED_NUMBER.test(link.body) || link.body === shown;
        if (v !== null && !fixed) return void refused.push(link.name);
        cells = cells === c.cells ? cells.slice() : cells;
        values = values === c.values ? (values ?? []).slice() : values;
        cells[i] = v === null ? shown : `${link.name}:=${v}`;
        values![i] = v ?? shown;
        changed = true;
      });
    const cap = !c.formula && c.capture ? captureOf(c.capture) : null;
    if (cap && cap.auto !== manual) {
      const v = value(cap.name);
      const last = cells.filter((x) => x !== "").at(-1);
      if (v !== null && v !== undefined && (manual || v !== last)) {
        cells = [...cells, v];
        values = values ? [...values.slice(0, cells.length - 1), ...Array(Math.max(0, cells.length - 1 - values.length)).fill(""), v] : undefined;
        changed = true;
      }
    }
    return cells === c.cells && values === c.values ? c : { ...c, cells, values };
  });
  return { page: changed ? { ...p, cols } : p, changed, refused };
}

/** Whether any of `width` columns from `col` holds something: the handheld asks before a result overwrites it (Data Loss). */
export function columnsUsed(p: ListsPage, col: number, width: number): boolean {
  return p.cols.slice(col, col + width).some((c) => Boolean(c.formula) || c.cells.some((x) => x !== ""));
}

/**
 * A statistics procedure's results, as the handheld writes them from the
 * spreadsheet: the results' names in column `col` (="Title", ="x̄" …) and,
 * in each column after it, a column formula that runs the procedure
 * (=OneVar(a[],1)), so the values follow the data. Names are kept.
 */
export function setStatColumns(p: ListsPage, col: number, labels: string[], formulas: string[]): ListsPage {
  const cols = p.cols.slice();
  while (cols.length < col + 1 + formulas.length) cols.push({ cells: [] });
  const keepName = (c: ListsColumn | undefined) => (c?.name ? { name: c.name } : {});
  cols[col] = { ...keepName(cols[col]), cells: labels.map((l) => `="${l.replace(/"/g, "'")}"`) };
  formulas.forEach((f, i) => (cols[col + 1 + i] = { ...keepName(cols[col + 1 + i]), formula: f, cells: [] }));
  return { ...p, cols: cols.slice(0, COLS) };
}

/** A procedure run from the spreadsheet (=OneVar(…)): its column holds the procedure's results, not a list it returns. */
export const STAT_FORMULA =
  /^=\s*(OneVar|TwoVar|LinRegMx|LinRegBx|MedMed|QuadReg|CubicReg|QuartReg|PowerReg|ExpReg|LnReg|SinReg|Logistic|LogisticD|MultReg|zInterval|tInterval|zInterval_2Samp|tInterval_2Samp|zInterval_1Prop|zInterval_2Prop|LinRegtIntervals|MultRegIntervals|zTest|tTest|zTest_2Samp|tTest_2Samp|zTest_1Prop|zTest_2Prop|χ²GOF|χ²2way|FTest_2Samp|LinRegtTest|MultRegTests|ANOVA|ANOVA2way)\s*\(/;

/**
 * A procedure's column formula as the handheld writes it (checked on a real
 * CX II CAS): =LinRegMx(xs,ys,1): CopyVar Stat.RegEqn,'f1: CopyVar Stat., Stat2.
 * The procedure, then the copies made each time it's worked out: its equation
 * as a function (the ' keeps f1 from being cell F1), and all its results as a
 * group of their own, stat2.
 */
export function statFormula(run: string, group: number, saveAs?: string): string {
  return `=${run}${saveAs ? `: CopyVar Stat.RegEqn,'${saveAs}` : ""}: CopyVar Stat., Stat${group}.`;
}

/** That formula's parts: the procedure (with its =) and the CopyVar commands after it, as the engine takes them. */
export function statFormulaParts(formula: string): { run: string; copies: string[] } {
  const [run = "", ...copies] = formula.split(/\s*:\s*(?=CopyVar\b)/i);
  return { run, copies: copies.map((c) => c.trim().replace(/^CopyVar\s+Stat\./i, "CopyVar stat.").replace(/'/g, "").replace(/,\s*Stat(\d+)\.$/i, ",stat$1.")) };
}

/** The number the next result's group takes: one past every group there is, by the names defined and the sheets' own formulas, as the handheld counts them. */
export function nextStatGroup(names: Iterable<string>, sheets: ListsPage[]): number {
  let last = 0;
  const seen = (m: RegExpMatchArray | null) => m && (last = Math.max(last, Number(m[1])));
  for (const n of names) seen(/^stat(\d+)(?:\.|_results_)/.exec(n));
  for (const p of sheets) for (const c of p.cols) seen(/,\s*Stat(\d+)\.\s*$/i.exec(c.formula ?? ""));
  return last + 1;
}

/** Numbers in a column, for the statistics dialogs (cells that aren't numbers are skipped). */
export function columnNumbers(c: ListsColumn | undefined): number[] {
  if (!c) return [];
  const n = Math.max(c.cells.length, c.values?.length ?? 0);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = Number((c.values?.[i] || c.cells[i] || "").replace(/−/g, "-").replace(/\.$/, ""));
    if (Number.isFinite(v) && (c.values?.[i] || c.cells[i])) out.push(v);
  }
  return out;
}

// ---- Recalculation

/** A list result "{1,2,{3,4}}" split at its top-level commas. */
export function splitList(text: string): string[] {
  const t = text.trim();
  if (!t.startsWith("{") || !t.endsWith("}")) return [t];
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of t.slice(1, -1)) {
    if ("{[(".includes(ch)) depth++;
    if ("}])".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur || out.length) out.push(cur);
  return out;
}

/** Replace cell references (b2) in a formula with the cells' current values. */
export function withRefs(formula: string, value: (row: number, col: number) => string): string {
  // A range (a1:a3) is the list of its cells, or a matrix of them across several columns, as on the handheld.
  const ranged = formula.replace(/\b([a-z])(\d+):([a-z])(\d+)\b/gi, (m, l1: string, n1: string, l2: string, n2: string) => {
    const [c0, c1] = [l1, l2].map((l) => l.toLowerCase().charCodeAt(0) - 97).sort((a, b) => a - b) as [number, number];
    const [r0, r1] = [Number(n1), Number(n2)].sort((a, b) => a - b) as [number, number];
    const cell = (r: number, c: number) => value(r + 1, c) || "undef";
    const rows = Array.from({ length: r1 - r0 + 1 }, (_, i) => Array.from({ length: c1 - c0 + 1 }, (_, j) => cell(r0 + i, c0 + j)));
    return c0 === c1 ? `{${rows.map((r) => r[0]).join(",")}}` : `[${rows.map((r) => `[${r.join(",")}]`).join(",")}]`;
  });
  return ranged.replace(/\b([a-z])(\d+)\b/gi, (m, l: string, n: string) => {
    const col = l.toLowerCase().charCodeAt(0) - 97;
    const v = value(Number(n) + 1, col);
    return v ? `(${v})` : m;
  });
}

export type Evaluate = (text: string) => Promise<{ ok: boolean; text: string; definitions: string[] }>;

/**
 * What the sheet's procedures stored (stat., stat1. …), in the order they
 * ran, and whether any came out differently from what its column showed:
 * the handheld runs one again only when its data change, so an edit that
 * changes none leaves stat. with whatever has it.
 */
export type SheetStats = { definitions: string[]; changed: boolean };

/**
 * Whole-column references (a[], b[]) as list literals of the columns'
 * numbers, as the handheld lets formulas and the statistics dialogs name an
 * unnamed column.
 */
export function columnRefs(text: string, cols: ListsColumn[]): string {
  return text.replace(/\b([a-z])\[\]/gi, (_, l: string) => `{${columnNumbers(cols[l.toLowerCase().charCodeAt(0) - 97]).join(",")}}`);
}

/**
 * Work every formula out again, then define each named column as a list.
 * A formula can read a column worked out after it (to its right, or through
 * a name), so the formulas are worked out again until nothing changes; cells
 * still changing after one pass more than there are columns go round in a
 * circle, and show Error. Returns the new values and the engine definitions made.
 */
/** A number as typed in a cell: a whole number, a decimal or a fraction, with its sign and exponent. */
const TYPED_NUMBER = /^[-−]?(?:\d+\.?\d*|\.\d+)(?:[eEᴇ][-−]?\d+)?(?:\/[-−]?\d+)?$/;

/**
 * What a typed number shows in a calculation mode, worked out without the
 * engine (an opened file's sheet, before anything is recalculated): a decimal
 * in the display digits in Approximate (1 is 1., 1/2 is 0.5) and in Auto when it
 * has a point or an exponent; else the fraction in lowest terms (2/4 is 1/2,
 * and 1.5 is 3/2 in Exact). Null for anything else, which shows as typed.
 */
export function typedNumberShown(text: string, settings: Pick<Settings, "mode" | "digits" | "fix" | "exp">, mode = settings.mode): string | null {
  const m = /^([-−])?(\d*)(?:\.(\d*))?(?:[eEᴇ]([-−]?\d+))?(?:\/([-−]?\d+))?$/.exec(text.trim());
  if (!m || !TYPED_NUMBER.test(text.trim())) return null;
  const [, sign, whole = "", frac = "", exp, over] = m;
  const e = Number((exp ?? "0").replace("−", "-")) - frac.length;
  let num = BigInt(`${whole}${frac}` || "0") * 10n ** BigInt(Math.max(e, 0));
  let den = 10n ** BigInt(Math.max(-e, 0)) * BigInt((over ?? "1").replace("−", "-"));
  if (den === 0n) return null;
  if (sign) num = -num;
  if (den < 0n) [num, den] = [-num, -den];
  const decimal = text.includes(".") || exp !== undefined;
  if (mode === "approx" || (mode === "auto" && decimal)) {
    const was = setNumberStyle({ fix: settings.fix, exp: settings.exp });
    try {
      return formatFloat(Number(num) / Number(den), settings.digits);
    } finally {
      setNumberStyle(was);
    }
  }
  const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
  const g = gcd(num, den) || 1n;
  num /= g;
  den /= g;
  return den === 1n ? `${num}` : `${num}/${den}`;
}

export async function recalc(p: ListsPage, run: Evaluate, statValues?: () => Promise<string[] | null>): Promise<{ page: ListsPage; definitions: string[]; stats: SheetStats }> {
  // A cell worked out: a formula (=…), or a linked cell (name:=…), whose variable is defined from it.
  const worked = (x: string) => x.startsWith("=") || linkOf(x) !== null;
  // A Data Capture column's cells are what it captured, never worked out again.
  const isFormula = (c: ListsColumn) => Boolean(c.formula) || (!c.capture && c.cells.some(worked));
  // Formula cells start blank, so a reference to one not worked out yet isn't its formula text.
  const cols = p.cols.map((c) => ({ ...c, values: c.cells.map((x) => (worked(x) ? "" : x)) }));
  // Each linked cell's definition, by variable, as last worked out.
  const linked = new Map<string, string[]>();
  const plain: string[] = [];
  const latest = new Map<string, string[]>();
  const stats = new Map<number, string[]>();
  const valueAt = (row: number, col: number) => cols[col]?.values[row - 2] ?? "";
  const define = async (c: (typeof cols)[number]) => {
    if (!c.name) return [];
    // A typed cell goes into the list as typed (1/2, not the 0.5 Approximate shows), as on the handheld.
    let vals = c.values.map((v, i) => (c.cells[i] && !worked(c.cells[i]!) && !c.capture ? c.cells[i]! : v));
    while (vals.length && !vals.at(-1)) vals.pop();
    vals = vals.map((v) => v || "undef");
    const r = await run(`${c.name}:={${vals.join(",")}}`);
    return r.ok ? r.definitions : [];
  };
  // Data ▸ Exact or Approximate on a column works its formulas out that way, whatever the document's setting.
  const formulaText = (text: string, ci?: number) => {
    const body = columnRefs(withRefs(text.slice(1), valueAt), cols);
    const m = ci === undefined ? undefined : p.colModes?.[ci];
    return m === "approx" ? `approx(${body})` : m === "exact" ? `exact(${body})` : body;
  };
  const formula = (text: string, ci?: number) => run(formulaText(text, ci));
  // A typed number shows in the document's mode (or its column's), as the handheld shows it: 1 as 1.
  // and 1/2 as 0.5 in Approximate, 1.5 as 3/2 in Exact, 2/4 as 1/2 in either other mode; what was typed
  // stays as it was (checked on a real CX II CAS). Anything else typed (2+3, π) shows as typed.
  // One engine call a column.
  for (const [ci, c] of cols.entries()) {
    if (c.formula) continue;
    const at = c.cells.flatMap((x, i) => (TYPED_NUMBER.test(x.trim()) ? [i] : []));
    if (!at.length) continue;
    const r = await formula(`={${at.map((i) => c.cells[i]!.trim()).join(",")}}`, ci);
    const got = r.ok ? splitList(r.text) : [];
    if (got.length === at.length) at.forEach((i, k) => (c.values[i] = got[k]!));
  }
  // Plain columns first, so formulas elsewhere can use their names.
  for (const c of cols) if (!isFormula(c)) plain.push(...(await define(c)));
  const passes = cols.length + 1;
  let moving = new Set<string>();
  for (let pass = 0; pass <= passes; pass++) {
    moving = new Set();
    for (const [ci, c] of cols.entries()) {
      if (!isFormula(c)) continue;
      const before = c.values.slice();
      if (c.formula) {
        const procedure = STAT_FORMULA.test(c.formula);
        const parts = procedure ? statFormulaParts(c.formula) : null;
        const r = await formula(parts?.run ?? c.formula, ci);
        // A procedure's column shows each of its results, read back as the procedure left them.
        const stat = statValues && procedure ? (r.ok ? await statValues() : null) : undefined;
        // One that can't be worked out leaves what it stored before, as the handheld does.
        if (parts && r.ok) {
          const made = [...r.definitions];
          for (const copy of parts.copies) {
            const kept = await run(copy);
            if (kept.ok) made.push(...kept.definitions);
          }
          stats.set(ci, made);
        }
        c.values = stat !== undefined ? (stat ?? ["Error"]) : r.ok ? splitList(r.text) : ["Error"];
      }
      for (let i = 0; i < c.cells.length; i++) {
        const cell = c.cells[i]!;
        // A linked cell: name:=what it holds, worked out (with its cell references) and defined at once, so the
        // variable holds the cell's value (q:=a1*2 makes q 40, not a formula), as on the handheld.
        const link = linkOf(cell);
        if (link) {
          // A variable the cell shows already keeps the digits it has beyond them (stat.r is 0.98787…, not the 0.987878 linked).
          const held = TYPED_NUMBER.test(link.body) && !linked.has(link.name) ? await run(link.name) : null;
          if (held?.ok && held.text === link.body) {
            c.values[i] = held.text;
            continue;
          }
          const r = await run(`${link.name}:=${formulaText(`=${link.body}`, ci)}`);
          c.values[i] = r.ok ? r.text : "Error";
          if (r.ok) linked.set(link.name, r.definitions);
          continue;
        }
        if (!cell.startsWith("=")) continue;
        // ="Title": text is its own value; the engine would rewrite some of its characters (²).
        if (/^="[^"]*"$/.test(cell)) {
          c.values[i] = cell.slice(1);
          continue;
        }
        const r = await formula(cell, ci);
        c.values[i] = r.ok ? r.text : "Error";
      }
      const n = Math.max(before.length, c.values.length);
      for (let i = 0; i < n; i++) if ((before[i] ?? "") !== (c.values[i] ?? "")) moving.add(`${ci}:${i}`);
      if (c.name) latest.set(c.name, await define(c));
    }
    if (!moving.size) break;
  }
  // Still changing after every pass: a circular reference.
  for (const key of moving) {
    const [ci, i] = key.split(":").map(Number) as [number, number];
    cols[ci]!.values[i] = "Error";
  }
  for (const c of cols) if (moving.size && c.name && isFormula(c)) latest.set(c.name, await define(c));
  return {
    page: { ...p, cols: cols.map((c) => ({ ...c })) },
    definitions: [...plain, ...[...latest.values()].flat(), ...[...linked.values()].flat()],
    stats: { definitions: [...stats.values()].flat(), changed: [...stats.keys()].some((ci) => JSON.stringify(cols[ci]!.values) !== JSON.stringify(p.cols[ci]!.values)) },
  };
}
