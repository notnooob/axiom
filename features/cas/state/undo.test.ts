// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { typeChar } from "../math/editor";
import { listsKey, pasteCells, setCellColour, startFill, startResize } from "../lists/sheet";
import type { Key } from "../keys";
import { newPage, type CalculatorPage, type CasDocument, type DataStatsPage, type GeometryPage, type GraphsPage, type ListsPage, type Page } from "./document";
import { carrySheet, joinSteps, recordDrag, recordStep, undoStep, type Settle, type StepContext, type UndoStacks } from "./undo";

const doc = (p: Page): CasDocument => ({ title: "t", active: 0, pages: [p] });
const calc = () => newPage("calculator") as CalculatorPage;
const geo = (x: number): GeometryPage => ({ kind: "geometry", id: 7, objects: [{ id: "A", kind: "point", x, y: 0 }] });

describe("undo", () => {
  it("a run of typing undoes as one step", () => {
    const all = new Map<number, UndoStacks>();
    const a = calc();
    const b = { ...a, edit: typeChar(a.edit, "1") };
    const c = { ...b, edit: typeChar(b.edit, "2") };
    recordStep(all, a, b, true);
    recordStep(all, b, c, true);
    expect(all.get(a.id)!.past).toHaveLength(1);
    expect(undoStep(doc(c), true, all).pages[0]).toMatchObject({ edit: a.edit });
  });
  it("an evaluated line is a wall: undo doesn't go past it", () => {
    const all = new Map<number, UndoStacks>();
    const a = calc();
    const b = { ...a, edit: typeChar(a.edit, "1") };
    recordStep(all, a, b, true);
    const done = { ...b, history: [{ id: 1, input: [], inputText: "1", output: [], outputText: "1" }] };
    recordStep(all, b, done, false);
    expect(all.get(a.id)!.past).toEqual([]);
    expect(undoStep(doc(done), true, all)).toEqual(doc(done));
  });
  it("a mark Analyze Graph left is undone on its own, and redo puts it back", () => {
    const all = new Map<number, UndoStacks>();
    const a = newPage("graphs") as GraphsPage;
    const b: GraphsPage = { ...a, marks: [{ kind: "slope", fn: 1, x: 1, y: 1, value: 2 }] };
    recordStep(all, a, b, false);
    const back = undoStep(doc(b), true, all);
    expect((back.pages[0] as GraphsPage).marks).toEqual([]);
    expect((undoStep(back, false, all).pages[0] as GraphsPage).marks).toEqual(b.marks);
  });
  it("undoes a picture's nudges as one step and its insertion as another, on Graphs and Geometry pages", () => {
    for (const kind of ["graphs", "geometry"] as const) {
      const all = new Map<number, UndoStacks>();
      const a = newPage(kind) as GraphsPage | GeometryPage;
      const image = { src: "data:,", x: 0.2, y: 0.2, w: 0.5, h: 0.4 };
      const step = (p: GraphsPage | GeometryPage, more: Partial<GraphsPage>) => {
        const n = { ...p, ...more } as typeof p;
        recordStep(all, p, n, false);
        return n;
      };
      const put = step(a, { image, imageSel: true });
      const moved = step(step(put, { image: { ...image, x: 0.3 } }), { image: { ...image, x: 0.4 } });
      const once = undoStep(doc(moved), true, all);
      expect((once.pages[0] as GraphsPage).image).toEqual(image);
      const twice = undoStep(once, true, all);
      expect((twice.pages[0] as GraphsPage).image).toBeUndefined();
      expect((undoStep(undoStep(twice, false, all), false, all).pages[0] as GraphsPage).image).toMatchObject({ x: 0.4 });
    }
  });

  it("undoing typing on a Graphs page leaves its marks as they are now", () => {
    const all = new Map<number, UndoStacks>();
    const a: GraphsPage = { ...(newPage("graphs") as GraphsPage), marks: [{ kind: "slope", fn: 1, x: 1, y: 1, value: 2 }] };
    const b = { ...a, edit: typeChar(a.edit, "1") };
    recordStep(all, a, b, true);
    // A slider moved it since.
    const followed: GraphsPage = { ...b, marks: [{ kind: "slope", fn: 1, x: 1, y: 2, value: 4 }] };
    expect((undoStep(doc(followed), true, all).pages[0] as GraphsPage).marks).toEqual(followed.marks);
  });
  it("one drag of a point is one step, and redo puts it back", () => {
    const all = new Map<number, UndoStacks>();
    const steps = [geo(0), geo(1), geo(2), geo(3)];
    for (let i = 1; i < steps.length; i++) recordStep(all, steps[i - 1]!, steps[i]!, false);
    expect(all.get(7)!.past).toHaveLength(1);
    const back = undoStep(doc(steps[3]!), true, all);
    expect((back.pages[0] as GeometryPage).objects).toBe(steps[0]!.objects);
    expect((undoStep(back, false, all).pages[0] as GeometryPage).objects).toBe(steps[3]!.objects);
  });

  it("one drag of a label is one step, and the next drag another", () => {
    const all = new Map<number, UndoStacks>();
    const labelled = (dx: number): GeometryPage => ({ ...geo(0), objects: [...geo(0).objects, { id: "c1", kind: "circle", centre: "A", through: "A", label: "k", hang: { t: 0, dx, dy: 0 } }] });
    const steps = [labelled(0), labelled(1), labelled(2), labelled(3)];
    for (let i = 1; i < steps.length; i++) recordStep(all, steps[i - 1]!, steps[i]!, false, { press: i < 3 ? 1 : 2 });
    expect(all.get(7)!.past.map((s) => s.objects)).toEqual([steps[0]!.objects, steps[2]!.objects]);
  });
});

/** A page worked on as the shell does: each change recorded (twice, as React's StrictMode runs an updater), undo and redo with what they ask of the engine. */
function worked<P extends ListsPage | DataStatsPage>(start: P) {
  const all = new Map<number, UndoStacks>();
  const settled: Settle[] = [];
  const w = {
    page: start,
    all,
    settled,
    ctx: {} as StepContext,
    set(next: P, typing = false) {
      recordStep(all, w.page, next, typing, w.ctx);
      recordStep(all, w.page, next, typing, w.ctx);
      w.page = next;
    },
    step(back: boolean) {
      w.page = undoStep(doc(w.page), back, all, (s) => settled.push(s)).pages[0] as P;
      return w.page;
    },
    undo: () => w.step(true),
    redo: () => w.step(false),
    past: () => all.get(start.id)?.past.length ?? 0,
  };
  return w;
}
const sheetOf = (...cols: ListsPage["cols"]) => ({ ...(newPage("lists") as ListsPage), cols });
const press = (w: ReturnType<typeof worked<ListsPage>>, ...keys: Key[]) => {
  for (const k of keys) w.set(listsKey(w.page, k).page, k.k === "char");
};
const type = (text: string): Key[] => [...text].map((c) => ({ k: "char", c }));
const cells = (p: ListsPage) => p.cols.map((c) => c.cells);

describe("undo on a spreadsheet", () => {
  it("a cell entered is one step, and undo picks the cell again", () => {
    const w = worked(sheetOf({ name: "xs", cells: ["4", "6"] }));
    press(w, ...type("99"), { k: "enter" }, { k: "down" }, { k: "right" });
    expect(cells(w.page)).toEqual([["99", "6"]]);
    expect(w.past()).toBe(1);
    expect(w.undo()).toMatchObject({ sel: { row: 2, col: 0 }, edit: null });
    expect(cells(w.page)).toEqual([["4", "6"]]);
    expect(w.settled.at(-1)).toMatchObject({ sheet: { cols: [{ cells: ["4", "6"] }] }, gone: {} });
    w.redo();
    expect(cells(w.page)).toEqual([["99", "6"]]);
    expect(w.redo()).toBe(w.page);
  });
  it("undo in a cell being typed in takes the typing away, never the entry before it", () => {
    const w = worked(sheetOf());
    press(w, ...type("5"), { k: "enter" }, ...type("12"));
    expect(w.undo().edit).toBeNull();
    expect(cells(w.page)).toEqual([["5"]]);
    expect(w.redo().edit?.row).toHaveLength(2);
    // Moving the cursor ends a run of typing; letting the entry go leaves none of it to undo.
    press(w, { k: "left" }, ...type("7"));
    expect(w.undo().edit?.row).toHaveLength(2);
    press(w, { k: "esc" });
    expect(cells(w.undo())).toEqual([]);
  });
  it("a paste over a block undoes whole, and moving about isn't a step", () => {
    const w = worked({ ...sheetOf({ name: "xs", cells: ["1", "2", "3"] }), block: { row: 3, col: 0 } });
    w.set(pasteCells(w.page, [["7"], ["8"], ["9"], ["10"]]));
    w.set({ ...w.page, sel: { row: 5, col: 3 } });
    expect(w.past()).toBe(1);
    expect(cells(w.undo())).toEqual([["1", "2", "3"]]);
    expect(w.page.block).toEqual({ row: 3, col: 0 });
  });
  it("Fill and a Resize are one step each, however many arrows they took, and undo part-way calls them off", () => {
    const w = worked(sheetOf({ cells: ["3"] }));
    w.set(startFill(w.page));
    press(w, { k: "down" }, { k: "down" }, { k: "enter" });
    w.set(startResize(w.page));
    press(w, { k: "right" }, { k: "right" }, { k: "enter" });
    expect(w.past()).toBe(2);
    w.set(startResize(w.page));
    press(w, { k: "right" });
    expect(w.undo()).toMatchObject({ mode: undefined, widths: { 0: 25 } });
    expect(w.undo().widths).toBeUndefined();
    expect(cells(w.undo())).toEqual([["3"]]);
  });
  it("a colour undoes, and a change that changes nothing isn't a step", () => {
    const w = worked(sheetOf({ cells: ["1"] }));
    w.set(setCellColour(w.page, "fill", "#ff9933"));
    w.set(setCellColour(w.page, "fill", "#ff9933"));
    press(w, ...type("1"), { k: "enter" });
    expect(w.past()).toBe(1);
    expect(w.undo().styles).toBeUndefined();
  });
  it("a name undone gives back what it meant before; a deletion done again takes no variable away", () => {
    const w = worked(sheetOf({ cells: ["1"] }, { cells: [] }));
    w.ctx = { definitions: (n) => (n === "ys" ? ["ys:=[1,2]"] : []) };
    w.page = { ...w.page, sel: { row: 0, col: 0 } };
    press(w, ...type("xs"), { k: "enter" }, { k: "up" }, { k: "right" }, ...type("ys"), { k: "enter" });
    w.undo();
    expect(w.settled.at(-1)).toMatchObject({ gone: { ys: ["ys:=[1,2]"] } });
    w.undo();
    expect(w.settled.at(-1)).toMatchObject({ gone: { xs: [] } });
    w.redo();
    press(w, { k: "delete" });
    w.undo();
    w.redo();
    expect(w.page.cols[0]!.name).toBeUndefined();
    expect(w.settled.at(-1)).toMatchObject({ gone: {} });
  });
  it("worked-out values aren't a step, and a captured value survives undoing something else", () => {
    const w = worked(sheetOf({ capture: "=capture(a,1)", cells: ["4"], values: ["4"] }, { cells: ["h:=5"], values: ["5"] }));
    w.page = { ...w.page, sel: { row: 2, col: 2 } };
    press(w, ...type("3"), { k: "enter" });
    // recalc's write-back, then a capture and a linked cell's new value: none goes through recordStep.
    const before = { ...w.page, cols: w.page.cols.map((c) => ({ ...c, values: c.values ?? c.cells })) };
    const after = { ...before, cols: before.cols.map((c, i) => (i === 0 ? { ...c, cells: ["4", "5"], values: ["4", "5"] } : i === 1 ? { ...c, cells: ["h:=7"], values: ["7"] } : c)) };
    carrySheet(w.all, before, after);
    w.page = after;
    expect(w.past()).toBe(1);
    expect(cells(w.undo())).toEqual([["4", "5"], ["h:=7"]]);
    expect(cells(w.redo())).toEqual([["4", "5"], ["h:=7"], ["3"]]);
  });
  it("does nothing behind a function table", () => {
    const w = worked(sheetOf());
    press(w, ...type("3"), { k: "enter" });
    w.page = { ...w.page, table: {} as ListsPage["table"] };
    expect(w.undo()).toBe(w.page);
    expect(w.past()).toBe(1);
  });
});

describe("undo on a plot", () => {
  const plot = (more: Partial<DataStatsPage> = {}): DataStatsPage => ({ ...(newPage("datastats") as DataStatsPage), ...more });
  it("each change to the setup is a step; picking and tracing aren't", () => {
    const w = worked(plot());
    w.set({ ...w.page, x: "xs" });
    w.set({ ...w.page, plot: "histogram", window: undefined });
    w.set({ ...w.page, selected: [1] });
    w.set({ ...w.page, trace: { target: 0, i: 0 } });
    expect(w.past()).toBe(2);
    expect(w.undo()).toMatchObject({ x: "xs", plot: "dot", selected: [1], trace: undefined });
    expect(w.undo().x).toBeUndefined();
    w.redo();
    expect(w.redo()).toMatchObject({ x: "xs", plot: "histogram" });
  });
  it("changes joined as one step are undone together, and the one before them isn't", () => {
    const w = worked(plot());
    w.set({ ...w.page, x: "xs" });
    const top = w.all.get(w.page.id)!.past.at(-1);
    w.set({ ...w.page, y: "ys", plot: "scatter" });
    w.set({ ...w.page, plot: "xyline" });
    w.set({ ...w.page, diagnostics: true });
    joinSteps(w.all, w.page.id, top);
    expect(w.past()).toBe(2);
    expect(w.undo()).toMatchObject({ x: "xs", plot: "dot" });
    expect(w.page.y).toBeUndefined();
    expect(w.redo()).toMatchObject({ y: "ys", plot: "xyline", diagnostics: true });
    w.undo();
    expect(w.undo().x).toBeUndefined();
  });
  it("one drag of the movable line is one step, and the next drag another", () => {
    const w = worked(plot({ x: "xs", movable: { m: 0, b: 0, vx: 1 } }));
    const slide = (press: number, ...xs: number[]) => {
      w.ctx = { press };
      for (const vx of xs) w.set({ ...w.page, movable: { m: 0, b: 0, vx } });
    };
    slide(1, 2, 3, 4);
    slide(2, 5, 6);
    expect(w.past()).toBe(2);
    expect(w.undo().movable!.vx).toBe(4);
    expect(w.undo().movable!.vx).toBe(1);
  });
  it("a dragged point is one step that asks for its list items back", () => {
    const w = worked(plot({ x: "xs" }));
    const [from, to] = [[{ name: "xs", index: 1, value: "1/2" }], [{ name: "xs", index: 1, value: 5.2 }]];
    recordDrag(w.all, w.page.id, from, to);
    expect(w.undo()).toBe(w.page);
    expect(w.settled.at(-1)).toEqual({ items: from, expect: to });
    w.redo();
    expect(w.settled.at(-1)).toEqual({ items: to, expect: from });
  });
  it("an imported page's XML comes back only with everything it held", () => {
    const w = worked(plot({ x: "xs", xml: "<wdgt/>", sliders: [{ name: "a", value: 1 }] as DataStatsPage["sliders"] }));
    w.set({ ...w.page, plot: "histogram", xml: undefined });
    expect(w.undo().xml).toBe("<wdgt/>");
    w.redo();
    expect(w.page.xml).toBeUndefined();
    // The slider moved since: it keeps its value, and the old XML would have the other one.
    w.set({ ...w.page, sliders: [{ name: "a", value: 2 }] as DataStatsPage["sliders"] });
    expect(w.undo()).toMatchObject({ plot: "dot", sliders: [{ value: 2 }] });
    expect(w.page.xml).toBeUndefined();
  });
});
