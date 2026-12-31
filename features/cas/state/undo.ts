// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Undo, per page (cas-app.tsx keeps one set of stacks per page id). Calculator
 * and Graphs pages undo their entry line (and a Calculator page its history, a
 * Graphs page what Analyze Graph marked); a Geometry page undoes its objects, one drag of a point being one step. An
 * evaluated line, or a function entered on a Graphs page, is a wall: what it
 * defined is already in the engine, so undo stops there. A Graphs page's
 * drawings, texts and view are steps too, as on the handheld (checked on a
 * real CX II CAS).
 *
 * A Lists & Spreadsheet page undoes everything its sheet holds, and a Data &
 * Statistics page its plot's setup. There the engine follows: undoStep tells
 * the shell what to put right in it (Settle), as an undone paste leaves the
 * problem's list as it was (checked on a real CX II CAS).
 */
import { linkedNames } from "../lists/sheet";
import type { EditState } from "../math/editor";
import type { GeoObj } from "../geometry/model";
import type { CasDocument, DataStatsPage, GeometryPage, GraphsPage, GraphText, HistoryEntry, ListsColumn, ListsPage, Page, PagePicture } from "./document";

/** One item of a list set to a value: a point dragged in Data & Statistics, which changes the data. */
export type ListItem = { name: string; index: number; value: string | number };

/** What undo puts back on a page: its entry line, and on a Calculator page its history; on a Geometry page, its objects. */
export type UndoSnap = {
  edit?: EditState;
  /** What Analyze Graph had marked on a Graphs page, for a step that changed it. */
  marks?: GraphsPage["marks"];
  /** The picture behind a Graphs or a Geometry page, for a step that added, moved or removed it (null: there was none). */
  image?: PagePicture | null;
  history?: HistoryEntry[];
  objects?: GeoObj[];
  /** What's drawn on a Graphs page, and its view with the entry line as it was there. */
  drawn?: Drawn;
  /** A Geometry page that became a Graphs page (View ▸ Graphing), or that Graphs page. */
  page?: GeometryPage | GraphsPage;
  /** A Lists & Spreadsheet page as it was, and what the names the step brought in meant before it (their definitions, none for a new name). */
  sheet?: ListsPage;
  was?: Record<string, string[]>;
  /** The cell `edit` is in, for an entry part-typed on a spreadsheet. */
  sel?: ListsPage["sel"];
  /** A Data & Statistics page as it was. */
  plot?: DataStatsPage;
  /** A point dragged there: its list items before and after. The page itself stays as it is. */
  drag?: { from: ListItem[]; to: ListItem[] };
};
type Drawn = { objects?: GeoObj[]; texts?: GraphText[]; look: Pick<GraphsPage, (typeof LOOK)[number]> };
/** A Graphs page's view, which undoing a change of it puts back, and the entry line, which opens and closes with it. */
const LOOK = ["view", "hideAnalytic", "axes", "grid", "editing", "entryKind", "parDraft", "edit"] as const;
const drawnOf = (p: GraphsPage): Drawn => ({
  objects: p.geo?.objects,
  texts: p.texts,
  look: { view: p.view, hideAnalytic: p.hideAnalytic, axes: p.axes, grid: p.grid, editing: p.editing, entryKind: p.entryKind, parDraft: p.parDraft, edit: p.edit },
});
const sameView = (a: Drawn["look"], b: Drawn["look"]) => a.view === b.view && a.hideAnalytic === b.hideAnalytic;
/** moving: the point a run of drags or nudges is moving, which undoes as one step. */
export type UndoStacks = {
  past: UndoSnap[];
  future: UndoSnap[];
  typing: boolean;
  moving?: string | null;
  /** A figure being drawn, once a click of its tool has made something: all its clicks undo as one step. open: more are to come; before: the objects before the last. */
  drawing?: { open: boolean; before: GeoObj[] | undefined } | null;
  /** The sheet as it was when Fill, Move Column or a Resize began: the whole of it is one step. */
  before?: ListsPage;
};
/** What the shell knows of a change: the press of the pointer it's part of (0 when none is held), and a name's definitions in the engine. */
export type StepContext = { press?: number; definitions?: (name: string) => string[] };
/**
 * What the engine needs after a step on a page whose lists it holds: the sheet
 * worked out again, the names it no longer has given back what they were
 * (`gone`), or list items set (`expect` is what they hold now, if nothing
 * else has changed them since).
 */
export type Settle = { sheet: ListsPage; gone: Record<string, string[]> } | { items: ListItem[]; expect: ListItem[] };
export const UNDO_LIMIT = 200;

/** One step of undo (back) or redo on the active page, moving the snapshot between the stacks. */
export function undoStep(d: CasDocument, back: boolean, all: Map<number, UndoStacks>, settle: (s: Settle) => void = () => undefined): CasDocument {
  const p = d.pages[d.active];
  if (p?.kind === "lists" || p?.kind === "datastats") {
    const next = p.kind === "lists" ? sheetStep(p, back, stacksOf(all, p.id), settle) : plotStep(p, back, stacksOf(all, p.id), settle);
    return next === p ? d : { ...d, pages: d.pages.map((q) => (q === p ? next : q)) };
  }
  if (!p || (p.kind !== "calculator" && p.kind !== "graphs" && p.kind !== "geometry")) return d;
  const stacks = all.get(p.id);
  const from = back ? stacks?.past : stacks?.future;
  const snap = from?.pop();
  if (!stacks || !snap) return d;
  if (p.kind !== "calculator" && (snap.page || (snap.drawn && p.kind === "graphs"))) {
    (back ? stacks.future : stacks.past).push(snap.page ? { page: p } : { drawn: drawnOf(p as GraphsPage) });
    stacks.typing = false;
    stacks.moving = null;
    stacks.drawing = null;
    const next = snap.page ?? redrawn(p as GraphsPage, snap.drawn!);
    return { ...d, pages: d.pages.map((q) => (q === p ? next : q)) };
  }
  if (snap.image !== undefined && (p.kind === "graphs" || p.kind === "geometry")) {
    (back ? stacks.future : stacks.past).push({ image: p.image ?? null });
    stacks.typing = false;
    stacks.moving = null;
    return { ...d, pages: d.pages.map((q) => (q === p ? { ...p, image: snap.image ?? undefined, imageSel: undefined } : q)) };
  }
  (back ? stacks.future : stacks.past).push(p.kind === "geometry" ? { objects: p.objects } : { edit: p.edit, ...(p.kind === "calculator" ? { history: p.history } : snap.marks ? { marks: p.marks } : {}) });
  stacks.typing = false;
  stacks.moving = null;
  stacks.drawing = null;
  const pages = d.pages.slice();
  pages[d.active] =
    p.kind === "geometry"
      ? { ...p, objects: snap.objects ?? p.objects, tool: p.tool && { ...p.tool, picked: [] }, sel: null }
      : p.kind === "calculator"
        ? { ...p, edit: snap.edit ?? p.edit, history: snap.history ?? p.history, sel: null }
        : { ...p, edit: snap.edit ?? p.edit, ...(snap.marks ? { marks: snap.marks, selected: undefined } : {}) };
  return { ...d, pages };
}

/** A Graphs page with what was drawn on it, and shown of it, as it was. */
function redrawn(p: GraphsPage, was: Drawn): GraphsPage {
  const objects = was.objects ?? [];
  return {
    ...p,
    ...(p.geo || was.objects ? { geo: { ...p.geo, objects, tool: p.geo?.tool ? { ...p.geo.tool, picked: [] } : null, sel: null, mode: null } } : {}),
    texts: was.texts,
    selected: undefined,
    ...(sameView(p, was.look) ? {} : was.look),
  };
}

const stacksOf = (all: Map<number, UndoStacks>, id: number): UndoStacks => {
  const stacks = all.get(id) ?? { past: [], future: [], typing: false };
  all.set(id, stacks);
  return stacks;
};
function push(stacks: UndoStacks, snap: UndoSnap) {
  stacks.past.push(snap);
  if (stacks.past.length > UNDO_LIMIT) stacks.past.shift();
}

// ---- Lists & Spreadsheet

/** What a sheet shows while it's worked on, not what it holds: moving about it isn't a step. */
const SHEET_VIEW = new Set(["cols", "sel", "pick", "block", "edit", "mode", "table", "tableKept"]);
export const sameCells = (a: ListsColumn, b: ListsColumn) =>
  a.formula === b.formula && a.capture === b.capture && (a.cells === b.cells || (a.cells.length === b.cells.length && a.cells.every((x, i) => x === b.cells[i])));
/** Whether two versions of a sheet hold the same things (worked-out values aside: those are the engine's). */
function sameSheet(a: ListsPage, b: ListsPage): boolean {
  if (a === b) return true;
  if (changedKeys(a, b, SHEET_VIEW).length) return false;
  return a.cols === b.cols || (a.cols.length === b.cols.length && a.cols.every((c, i) => c === b.cols[i] || (c.name === b.cols[i]!.name && sameCells(c, b.cols[i]!))));
}
/** The settings two versions of a page differ in, by value: one written again as it was isn't a change. */
function changedKeys(a: object, b: object, but: ReadonlySet<string>): string[] {
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => !but.has(k) && x[k] !== y[k] && JSON.stringify(x[k]) !== JSON.stringify(y[k]));
}
/** The steps of a cell's entry, gone once it's entered or let go: what the entry changed is the step then. */
function dropEntry(stacks: UndoStacks) {
  while (stacks.past.length && stacks.past[stacks.past.length - 1]!.edit !== undefined) stacks.past.pop();
  stacks.typing = false;
}

function recordSheet(stacks: UndoStacks, page: ListsPage, n: ListsPage, typing: boolean, ctx: StepContext) {
  // Fill, Move Column and the Resizes change the sheet as the arrows go: they're one step, from where they began.
  if (!page.mode) stacks.before = n.mode ? page : undefined;
  if (n.mode) return;
  const p = (page.mode && stacks.before) || page;
  if (!sameSheet(p, n)) {
    dropEntry(stacks);
    stacks.future = [];
    // The same change seen twice (React runs updaters twice in development) is one step.
    if (stacks.past[stacks.past.length - 1]?.sheet === p) return;
    const had = new Set(linkedNames(p));
    const fresh = linkedNames(n).filter((x) => !had.has(x));
    push(stacks, { sheet: p, ...(fresh.length && ctx.definitions ? { was: Object.fromEntries(fresh.map((x) => [x, ctx.definitions!(x)])) } : {}) });
    return;
  }
  if (!n.edit) return dropEntry(stacks);
  if (p.edit?.row === n.edit.row) {
    if (p.edit !== n.edit) stacks.typing = false;
    return;
  }
  stacks.future = [];
  // An entry just opened: undoing goes back to the cell, which needs no snapshot.
  if (p.edit && !(typing && stacks.typing) && stacks.past[stacks.past.length - 1]?.edit !== p.edit) push(stacks, { edit: p.edit, sel: p.sel });
  stacks.typing = typing;
}

function sheetStep(p: ListsPage, back: boolean, stacks: UndoStacks, settle: (s: Settle) => void): ListsPage {
  // A function table covers the sheet: nothing behind it changes unseen.
  if (p.table) return p;
  // In the middle of Fill, Move Column or a Resize: it's called off, as Esc does.
  if (p.mode) return { ...(stacks.before ?? p), mode: undefined };
  const [from, to] = back ? [stacks.past, stacks.future] : [stacks.future, stacks.past];
  const top = from[from.length - 1];
  stacks.typing = false;
  if (back && p.edit && top?.edit === undefined) {
    to.push({ edit: p.edit, sel: p.sel });
    return { ...p, edit: null };
  }
  if (!top) return p;
  from.pop();
  if (top.edit !== undefined) {
    if (p.edit) to.push({ edit: p.edit, sel: p.sel });
    return { ...p, edit: top.edit, sel: top.sel ?? p.sel, pick: undefined, block: undefined };
  }
  const was = top.sheet!;
  // The selection goes to where the change was made, on the way back and on the way forward, as on the handheld.
  to.push({ sheet: { ...p, edit: null, sel: was.sel, pick: was.pick, block: was.block }, was: top.was });
  const next: ListsPage = { ...was, id: p.id, problem: p.problem, edit: null, mode: undefined, table: undefined, tableKept: p.tableKept };
  const kept = new Set(linkedNames(next));
  // Only undoing takes a name away: a deletion done again leaves its variable, as deleting does.
  const gone = back ? linkedNames(p).filter((x) => !kept.has(x)) : [];
  settle({ sheet: next, gone: Object.fromEntries(gone.map((x) => [x, top.was?.[x] ?? []])) });
  return next;
}

/**
 * A change to a sheet that isn't the student's own step (a Data Capture column
 * took a value, a linked cell followed its variable, a point was dragged in
 * Data & Statistics) made in what its undo would put back as well: undoing
 * something else never loses a captured value or brings an old one back.
 */
export function carrySheet(all: Map<number, UndoStacks>, before: ListsPage, after: ListsPage): void {
  const stacks = all.get(after.id);
  if (!stacks) return;
  const carried = (s: ListsPage): ListsPage => ({
    ...s,
    cols: s.cols.map((c, i) => {
      // A capture column is found by its formula, wherever Move or Insert Column has put it since.
      const at = c.capture && before.cols[i]?.capture !== c.capture ? before.cols.findIndex((x) => x.capture === c.capture) : i;
      const [b, a] = [before.cols[at], after.cols[at]];
      if (!a || !b || a.cells === b.cells) return c;
      const cells = c.cells.slice();
      const values = c.values?.slice();
      a.cells.forEach((x, j) => {
        if (j >= b.cells.length) {
          if (!a.capture || c.capture !== a.capture) return;
          if (values) values[cells.length] = a.values?.[j] ?? x;
          cells.push(x);
        } else if (x !== b.cells[j] && c.cells[j] === b.cells[j]) {
          cells[j] = x;
          if (values) values[j] = a.values?.[j] ?? "";
        }
      });
      return { ...c, cells, ...(values ? { values } : {}) };
    }),
  });
  for (const snap of [...stacks.past, ...stacks.future]) if (snap.sheet) snap.sheet = carried(snap.sheet);
  if (stacks.before) stacks.before = carried(stacks.before);
}

// ---- Data & Statistics

/** What's picked on a plot, and its sliders' values (the problem's variables), aren't its setup. */
const PLOT_VIEW = new Set(["selected", "trace", "textSel", "imageSel", "sliders", "lastAdded", "xml"]);
const sliderNames = (p: DataStatsPage) => (p.sliders ?? []).map((s) => s.name).join();

function recordPlot(stacks: UndoStacks, p: DataStatsPage, n: DataStatsPage, ctx: StepContext) {
  const changed = changedKeys(p, n, PLOT_VIEW);
  if (sliderNames(p) !== sliderNames(n)) changed.push("sliders");
  if (!changed.length) {
    stacks.moving = null;
    return;
  }
  stacks.future = [];
  if (stacks.past[stacks.past.length - 1]?.plot === p) return;
  // One drag of the movable line or a text is one step, and so is a run of nudges to the image.
  const key = changed.length === 1 ? changed[0]! : "";
  const dragged = ctx.press && (key === "movable" || key === "texts") && p[key] && n[key];
  const run = dragged ? `${key}:${ctx.press}` : key === "image" && p.image && n.image && n.imageSel ? key : null;
  if (run && stacks.moving === run) return;
  push(stacks, { plot: p });
  stacks.moving = run;
}

function plotStep(p: DataStatsPage, back: boolean, stacks: UndoStacks, settle: (s: Settle) => void): DataStatsPage {
  const [from, to] = back ? [stacks.past, stacks.future] : [stacks.future, stacks.past];
  const top = from.pop();
  if (!top) return p;
  stacks.moving = null;
  if (top.drag) {
    to.push(top);
    settle(back ? { items: top.drag.from, expect: top.drag.to } : { items: top.drag.to, expect: top.drag.from });
    return p;
  }
  to.push({ plot: p });
  const was = top.plot!;
  // A slider keeps the value it has now, which is the variable's.
  const sliders = was.sliders?.map((s) => p.sliders?.find((x) => x.name === s.name) ?? s);
  const { xml, ...rest } = was;
  // An imported page's own XML comes back only with everything it held.
  const whole = xml !== undefined && was.selected === p.selected && (sliders ?? []).every((s, i) => s === was.sliders![i]);
  return { ...rest, ...(whole ? { xml } : {}), id: p.id, problem: p.problem, ...(sliders ? { sliders } : {}), selected: p.selected, trace: undefined, textSel: undefined, imageSel: undefined };
}

/** A point dragged in Data & Statistics, its list items as they were and as they are: one step of that page's undo. */
export function recordDrag(all: Map<number, UndoStacks>, id: number, from: ListItem[], to: ListItem[]): void {
  const stacks = stacksOf(all, id);
  stacks.future = [];
  stacks.moving = null;
  push(stacks, { drag: { from, to } });
}

/** A Data & Statistics page's steps since `top` was its last made one: what a tool of the assistant's set up in one call is undone in one. */
export function joinSteps(all: Map<number, UndoStacks>, id: number, top: UndoSnap | undefined): void {
  const past = all.get(id)?.past;
  if (!past) return;
  const first = top ? past.lastIndexOf(top) + 1 : 0;
  if (past.slice(first).every((s) => s.plot)) past.splice(first + 1);
}

/**
 * Whether a change to the objects before is a click of a figure whose first is already a step, so none of its own:
 * undo takes a segment and the points made for it away together, as on the handheld (checked on a real CX II CAS).
 */
function drawingOn(stacks: UndoStacks, before: GeoObj[] | undefined, open: boolean): boolean {
  const on = stacks.drawing;
  // The same click seen twice (React runs updaters twice in development).
  if (on && on.before === before) return true;
  const joins = Boolean(on?.open);
  stacks.drawing = joins || open ? { open, before } : null;
  return joins;
}
const picking = (tool: GeometryPage["tool"]) => Boolean(tool?.picked.length);

/** The free point that moved, if that is the only change between two constructions. */
export function movedPoint(a: GeoObj[], b: GeoObj[]): string | null {
  if (a.length !== b.length) return null;
  let moved: string | null = null;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const [o, n] = [a[i]!, b[i]!];
    if (moved || o.kind !== "point" || n.kind !== "point" || o.id !== n.id) return null;
    moved = o.id;
  }
  return moved;
}

/** Whether all that changed between two constructions is where words are: a measurement's, a result's or a label's. */
const wordsMoved = (a: GeoObj[], b: GeoObj[]): boolean =>
  a.length === b.length && a.every((o, i) => o === b[i] || JSON.stringify({ ...o, hang: 0, at: 0 }) === JSON.stringify({ ...b[i]!, hang: 0, at: 0 }));

/**
 * Records the change from p to n on the stacks: typing: it comes from typing a
 * character, so a run of them undoes as one step.
 */
export function recordStep(all: Map<number, UndoStacks>, p: Page, n: Page, typing: boolean, ctx: StepContext = {}): void {
  if (p.kind === "lists" && n.kind === "lists") return recordSheet(stacksOf(all, p.id), p, n, typing, ctx);
  if (p.kind === "datastats" && n.kind === "datastats") return recordPlot(stacksOf(all, p.id), p, n, ctx);
  if ((p.kind === "geometry" || p.kind === "graphs") && n.kind === p.kind && n.image !== p.image) {
    const stacks = stacksOf(all, p.id);
    stacks.future = [];
    stacks.typing = false;
    // The same change seen twice (React runs updaters twice in development) is one step.
    if (stacks.past[stacks.past.length - 1]?.image === (p.image ?? null)) return;
    // A run of nudges or one drag is one step.
    const run = p.image && n.image && p.imageSel && n.imageSel ? "image" : null;
    if (run && stacks.moving === run) return;
    push(stacks, { image: p.image ?? null });
    stacks.moving = run;
    return;
  }
  if (p.kind === "geometry" && n.kind === "geometry") {
    const stacks = all.get(p.id) ?? { past: [], future: [], typing: false };
    all.set(p.id, stacks);
    // Anything else (a selection, a tool, panning) ends a run of moving one point.
    if (n.objects === p.objects) {
      stacks.moving = null;
      if (!picking(n.tool)) stacks.drawing = null;
      return;
    }
    // One drag of a measurement or a label is one step too.
    const moving = movedPoint(p.objects, n.objects) ?? (ctx.press && wordsMoved(p.objects, n.objects) ? `press:${ctx.press}` : null);
    stacks.future = [];
    // The same change seen twice (React runs updaters twice in development) is one step.
    if (stacks.past[stacks.past.length - 1]?.objects === p.objects) return;
    if (moving && stacks.moving === moving) return;
    if (drawingOn(stacks, p.objects, picking(n.tool))) return;
    stacks.past.push({ objects: p.objects });
    if (stacks.past.length > UNDO_LIMIT) stacks.past.shift();
    stacks.moving = moving;
    return;
  }
  if (p.kind === "geometry" && n.kind === "graphs") {
    const stacks = stacksOf(all, p.id);
    stacks.future = [];
    stacks.moving = null;
    if (stacks.past[stacks.past.length - 1]?.page !== p) push(stacks, { page: p });
    return;
  }
  if (p.kind !== n.kind || (p.kind !== "calculator" && p.kind !== "graphs") || (n.kind !== "calculator" && n.kind !== "graphs")) return;
  const stacks = all.get(p.id) ?? { past: [], future: [], typing: false };
  all.set(p.id, stacks);
  const wall =
    p.kind === "calculator" && n.kind === "calculator"
      ? n.history.length > p.history.length
      : p.kind === "graphs" &&
        n.kind === "graphs" &&
        (n.functions !== p.functions ||
          n.relations !== p.relations ||
          n.parametrics !== p.parametrics ||
          n.des !== p.des);
  if (wall) {
    stacks.past = [];
    stacks.future = [];
    stacks.typing = false;
    return;
  }
  if (p.kind === "graphs" && n.kind === "graphs") {
    // Another line in the entry line: what was typed in the last one isn't a step of it, though a mark made then is still one.
    if (n.editing !== p.editing) {
      const kept = (from: UndoSnap[]) => from.flatMap((s) => (!s.edit ? [s] : s.marks ? [{ marks: s.marks }] : []));
      stacks.past = kept(stacks.past);
      stacks.future = kept(stacks.future);
      stacks.typing = false;
    }
    if (n.geo?.objects !== p.geo?.objects || n.texts !== p.texts || !sameView(p, n)) {
      const top = stacks.past[stacks.past.length - 1]?.drawn;
      stacks.future = [];
      stacks.typing = false;
      if (top && top.objects === p.geo?.objects && top.texts === p.texts && sameView(top.look, p)) return;
      // One drag of a point, a measurement or a text is one step.
      const point = movedPoint(p.geo?.objects ?? [], n.geo?.objects ?? []);
      const moving = !sameView(p, n) ? null : ctx.press ? `press:${ctx.press}` : point;
      if (moving && stacks.moving === moving) return;
      if (n.geo?.objects !== p.geo?.objects && drawingOn(stacks, p.geo?.objects, picking(n.geo?.tool))) return;
      push(stacks, { drawn: drawnOf(p) });
      stacks.moving = moving;
      return;
    }
    if (!ctx.press) stacks.moving = null;
    if (!picking(n.geo?.tool)) stacks.drawing = null;
    if (n.editing !== p.editing) return;
  }
  const removed = p.kind === "calculator" && n.kind === "calculator" && n.history.length < p.history.length;
  // Moving the cursor ends a run of typing.
  if (!typing) stacks.typing = false;
  const marked = p.kind === "graphs" && n.kind === "graphs" && n.marks !== p.marks && !(p.placing && n.marks.length === p.marks.length);
  if (n.edit.row === p.edit.row && !removed && !marked) return;
  const top = stacks.past[stacks.past.length - 1];
  stacks.future = [];
  // The same change seen twice (React runs state updaters twice in development) is one step.
  if (top?.edit === p.edit && (!marked || top.marks === p.marks)) return;
  if (typing && stacks.typing && top) return;
  stacks.past.push({ edit: p.edit, ...(p.kind === "calculator" ? { history: p.history } : marked ? { marks: p.marks } : {}) });
  if (stacks.past.length > UNDO_LIMIT) stacks.past.shift();
  stacks.typing = typing;
}
