// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { newPage, type ListsPage } from "../state/document";
import { rowText } from "../math/editor";
import { rowToLinear } from "../math/tree";
import { listsContextMenu } from "./lists-menu";
import { blockCells, cellLine, cellsToPaste, clipboardGrid, gridText, columnRefs, setCellColour, styleAt, columnsUsed, deleteCell, setStatColumns, nextStatGroup, statFormula, statFormulaParts, shiftRefs, startFill, startMove, startResize, widthOf, copyCells, pasteCells, displayRow, editingFormula, formulaConflicts, insertCell, listsKey, resolveConflicts, recalc, splitList, withRefs, fillRange, heightOf, typedNumberShown, startRange, startRowResize, type Evaluate } from "./sheet";

const page = () => newPage("lists") as ListsPage;
const type = (p: ListsPage, s: string) => [...s].reduce((q, c) => listsKey(q, { k: "char", c }).page, p);

/** A stand-in engine: sums, seq() and list assignments, enough to see the wiring. */
const fake: Evaluate = async (text) => {
  const def = /^(\w+):=(\{.*\})$/.exec(text);
  if (def) return { ok: true, text: def[2]!, definitions: [`${def[1]}:=${def[2]}`] };
  const seq = /^seq\(n\^2,n,1,(\d+)\)$/.exec(text);
  if (seq) return { ok: true, text: `{${Array.from({ length: Number(seq[1]) }, (_, i) => (i + 1) ** 2).join(",")}}`, definitions: [] };
  // eslint-disable-next-line no-new-func
  const v = Function(`return (${text.replace(/[^\d+*().-]/g, "")})`)() as number;
  return { ok: Number.isFinite(v), text: String(v), definitions: [] };
};

describe("lists keys", () => {
  it("types into a cell and moves down on enter", () => {
    let p = type(page(), "12");
    p = listsKey(p, { k: "enter" }).page;
    expect(p.cols[0]!.cells).toEqual(["12"]);
    expect(p.sel).toEqual({ row: 3, col: 0 });
  });
  it("asks Data Loss before a value goes into a column its formula fills", () => {
    const p = { ...page(), cols: [{ formula: "=OneVar(a[],1)", cells: [], values: ["One-Variable Statistics", "2."] }], sel: { row: 3, col: 0 } };
    const r = listsKey(type(p, "5"), { k: "enter" });
    expect(r.page.edit).not.toBeNull();
    if (!r.effect || !("dataLoss" in r.effect)) throw new Error("no Data Loss");
    const { ok, cancel } = r.effect.dataLoss;
    expect(ok.cols[0]).toEqual({ cells: ["", "5"] });
    expect(ok.sel).toEqual({ row: 4, col: 0 });
    expect(cancel.cols).toEqual(p.cols);
    expect(cancel.edit).toBeNull();
    expect(cancel.sel).toEqual({ row: 4, col: 0 });
  });
  it("asks Data Loss before a column formula replaces typed values", () => {
    const p = { ...page(), cols: [{ cells: ["8"] }], sel: { row: 1, col: 0 } };
    const r = listsKey(type(p, "{1,2,3}"), { k: "enter" });
    if (!r.effect || !("dataLoss" in r.effect)) throw new Error("no Data Loss");
    expect(r.effect.dataLoss.ok.cols[0]).toEqual({ formula: "={1,2,3}", cells: [] });
    // An empty column takes its formula without a question.
    const empty = listsKey(type({ ...page(), sel: { row: 1, col: 0 } }, "{1,2}"), { k: "enter" });
    expect(empty.effect).toEqual({ recalc: true });
  });
  it("names a column from the name row", () => {
    let p = { ...page(), sel: { row: 0, col: 1 } };
    p = listsKey(type(p, "xs"), { k: "enter" }).page;
    expect(p.cols[1]!.name).toBe("xs");
  });
  it("inserts a cell, moving the column's cells below it down", () => {
    const p = { ...page(), cols: [{ cells: ["1", "2", "3"] }, { cells: ["9"] }], sel: { row: 3, col: 0 } };
    expect(insertCell(p).cols.map((c) => c.cells)).toEqual([["1", "", "2", "3"], ["9"]]);
    const names = { ...p, sel: { row: 0, col: 0 } };
    expect(insertCell(names)).toBe(names);
  });
  it("refuses a command's name for a column, in any case", () => {
    for (const name of ["count", "Mean"]) {
      const r = listsKey(type({ ...page(), sel: { row: 0, col: 0 } }, name), { k: "enter" });
      expect(r.effect).toEqual({ error: "Error: Reserved name" });
      expect(r.page.cols[0]?.name).toBeUndefined();
    }
  });
});

describe("recalc", () => {
  it("works out cell formulas from references and defines named columns", async () => {
    const p: ListsPage = { ...page(), cols: [{ name: "a", cells: ["2", "3"] }, { cells: ["=a1+a2", "=b1*2"] }] };
    const r = await recalc(p, fake);
    expect(r.page.cols[1]!.values).toEqual(["5", "10"]);
    expect(r.definitions).toContain("a:={2,3}");
  });
  it("fills a column from its formula", async () => {
    const p: ListsPage = { ...page(), cols: [{ name: "sq", formula: "=seq(n^2,n,1,4)", cells: [] }] };
    const r = await recalc(p, fake);
    expect(r.page.cols[0]!.values).toEqual(["1", "4", "9", "16"]);
    expect(r.definitions).toContain("sq:={1,4,9,16}");
  });
  it("works out a formula that reads a column worked out after it", async () => {
    const p: ListsPage = { ...page(), cols: [{ cells: ["=b1+1"] }, { cells: ["=c1*2"] }, { cells: ["5"] }] };
    const r = await recalc(p, fake);
    expect(r.page.cols[0]!.values).toEqual(["11"]);
    expect(r.page.cols[1]!.values).toEqual(["10"]);
  });
  it("shows Error for cells that go round in a circle", async () => {
    const p: ListsPage = { ...page(), cols: [{ cells: ["=b1+1"] }, { cells: ["=a1+1"] }] };
    const r = await recalc(p, fake);
    expect(r.page.cols[0]!.values).toEqual(["Error"]);
    expect(r.page.cols[1]!.values).toEqual(["Error"]);
  });
  it("reads a whole unnamed column as a[]", () => {
    const cols = [{ cells: ["1", "2", "x", "3"] }, { cells: [] }];
    expect(columnRefs("mean(a[])+sum(B[])", cols)).toBe("mean({1,2,3})+sum({})");
    expect(columnRefs("data[]", cols)).toBe("data[]");
  });
  it("splits lists at top-level commas only", () => {
    expect(splitList("{1,{2,3},f(4,5)}")).toEqual(["1", "{2,3}", "f(4,5)"]);
    expect(withRefs("a1+b2", (r, c) => `${c}:${r}`)).toBe("(0:2)+(1:3)");
  });
});

describe("formulas and the cell line", () => {
  it("keeps a formula cell's = when it's edited again", () => {
    let p = { ...page(), cols: [{ cells: ["=a2*2", "5"] }], sel: { row: 2, col: 0 } };
    p = listsKey(p, { k: "enter" }).page;
    expect(rowText(p.edit!)).toBe("=a2*2");
    p = listsKey(p, { k: "enter" }).page;
    expect(p.cols[0]!.cells[0]).toBe("=a2*2");
  });
  it("writes a named column's formula row as name:=, and stores it as =formula", () => {
    let p = { ...page(), cols: [{ name: "b", cells: [] }], sel: { row: 1, col: 0 } };
    p = type(p, "log(x)");
    expect(rowText(p.edit!)).toBe("b:=log(x)");
    expect(editingFormula(p)).toBe("log(x)");
    p = listsKey(p, { k: "enter" }).page;
    expect(p.cols[0]!.formula).toBe("=log(x)");
    expect(cellLine({ ...p, sel: { row: 1, col: 0 } }).ref).toBe("A");
    expect(cellLine({ ...p, sel: { row: 4, col: 1 } }).ref).toBe("B3");
  });
  it("takes an = typed first on the formula row as the one already there, never ==", () => {
    const typed = type({ ...page(), sel: { row: 1, col: 0 } }, "=xs*2");
    expect(rowText(typed.edit!)).toBe("=xs*2");
    expect(listsKey(typed, { k: "enter" }).page.cols[0]!.formula).toBe("=xs*2");
    // Pasted into a named column's formula row.
    const pasted = listsKey({ ...page(), cols: [{ name: "ys", cells: [] }], sel: { row: 1, col: 0 } }, { k: "paste", text: "=xs*2" }).page;
    expect(rowText(pasted.edit!)).toBe("ys:=xs*2");
    // Typed after the = already in the edit: still one.
    let p = type({ ...page(), sel: { row: 1, col: 0 } }, "2");
    p = type(listsKey(p, { k: "left" }).page, "=");
    expect(rowText(p.edit!)).toBe("==2");
    expect(listsKey(p, { k: "enter" }).page.cols[0]!.formula).toBe("=2");
  });
  it("shows log typed with one argument as log base 10 once entered", () => {
    const p = { ...page(), cols: [{ name: "b", formula: "=log(x)", cells: [] }] };
    expect(JSON.stringify(displayRow(p, 1, 0))).toContain('"t":"logbase","base":[{"t":"ch","c":"1"},{"t":"ch","c":"0"}]');
  });
  it("asks about single letters that are both a column and a variable, but not bound ones", () => {
    const vars = new Set(["x", "n", "k"]);
    expect(formulaConflicts("log(x)", (n) => vars.has(n))).toEqual(["x"]);
    expect(formulaConflicts("seq(n^2,n,1,5)+k", (n) => vars.has(n))).toEqual(["k"]);
    expect(formulaConflicts("x[]*2+a1", (n) => vars.has(n))).toEqual([]);
    expect(formulaConflicts("y*2", (n) => vars.has(n))).toEqual([]);
  });
  it("settles a letter as a column reference (x[]) or leaves it a variable", () => {
    expect(resolveConflicts("log(x)+max(x,k)", { x: "column", k: "variable" })).toBe("log(x[])+max(x[],k)");
  });
});

describe("picking a row or column", () => {
  it("picks the column with ▲ from its name, and lets go at the next key", () => {
    const p = { ...page(), sel: { row: 0, col: 1 } };
    const picked = listsKey(p, { k: "up" }).page;
    expect(picked.pick).toBe("col");
    // ▼ comes back to the name; any other key acts as usual, without the pick.
    expect(listsKey(picked, { k: "down" }).page).toMatchObject({ sel: { row: 0, col: 1 } });
    expect(listsKey(picked, { k: "down" }).page.pick).toBeUndefined();
    expect(listsKey(picked, { k: "right" }).page).toMatchObject({ sel: { row: 0, col: 2 } });
  });

  it("offers Delete Column for a picked column, Delete Row for a picked row, and Delete Cell for a cell", () => {
    const labels = (p: ListsPage) => listsContextMenu(p).map((i) => i.label);
    expect(labels({ ...page(), pick: "col" })).toContain("Delete Column");
    expect(labels({ ...page(), sel: { row: 3, col: 0 }, pick: "row" })).toContain("Delete Row");
    expect(labels({ ...page(), sel: { row: 3, col: 0 } })[4]).toBe("Delete Cell");
  });

  it("deletes a cell, moving the ones below it up", () => {
    const p = { ...page(), cols: [{ cells: ["1", "2", "3"] }], sel: { row: 3, col: 0 } };
    expect(deleteCell(p).cols[0]!.cells).toEqual(["1", "3"]);
  });
});

describe("statistics results in columns", () => {
  it("writes the names in one column and a procedure formula in the next, as the handheld does", () => {
    const p = setStatColumns({ ...page(), cols: [{ cells: ["1", "2", "3"] }] }, 1, ["Title", "x̄"], ["=OneVar(a[],1)"]);
    expect(p.cols[1]!.cells).toEqual(['="Title"', '="x̄"']);
    expect(p.cols[2]!.formula).toBe("=OneVar(a[],1)");
    expect(columnsUsed(p, 1, 2)).toBe(true);
    expect(columnsUsed(p, 3, 2)).toBe(false);
  });

  it("fills a procedure's column with its results, not the list it returns", async () => {
    const p = setStatColumns(page(), 0, ["Title", "n"], ["=OneVar({1,2,3},1)"]);
    const run: Evaluate = async () => ({ ok: true, text: "[[...]]", definitions: [] });
    const r = await recalc(p, run, async () => ['"One-Variable Statistics"', "3."]);
    expect(r.page.cols[1]!.values).toEqual(['"One-Variable Statistics"', "3."]);
    // Text shows without its quotes.
    expect(displayRow(r.page, 2, 1).map((n) => ("c" in n ? n.c : "")).join("")).toBe("One-Variable Statistics");
  });
});

// The formula's form and when a procedure runs again are as a real CX II CAS has them.
describe("a procedure's own group of results", () => {
  it("is written after the procedure, with its function's name kept from being a cell's", () => {
    const f = statFormula("LinRegMx(xs,ys,1)", 2, "f1");
    expect(f).toBe("=LinRegMx(xs,ys,1): CopyVar Stat.RegEqn,'f1: CopyVar Stat., Stat2.");
    expect(statFormulaParts(f)).toEqual({ run: "=LinRegMx(xs,ys,1)", copies: ["CopyVar stat.RegEqn,f1", "CopyVar stat.,stat2."] });
    expect(statFormulaParts("=OneVar(xs,1)")).toEqual({ run: "=OneVar(xs,1)", copies: [] });
  });

  it("takes the number after every group there is, defined or in a sheet", () => {
    const sheet = { ...page(), cols: [{ cells: [], formula: statFormula("OneVar(xs,1)", 3) }] };
    expect(nextStatGroup(["xs", "stat.r"], [])).toBe(1);
    expect(nextStatGroup(["stat2.r", "stat1_results_:=\"a\""], [])).toBe(3);
    expect(nextStatGroup(["stat2.r"], [sheet])).toBe(4);
  });

  it("is stored each time the procedure runs, and says whether its results changed", async () => {
    const p = setStatColumns({ ...page(), cols: [{ cells: ["1", "2"] }] }, 1, ["n"], [statFormula("OneVar(a[],1)", 1, "f1")]);
    const ran: string[] = [];
    let n = "2.";
    const run: Evaluate = async (text) => (ran.push(text), { ok: true, text: "Done", definitions: text.includes("OneVar") || text.startsWith("CopyVar") ? [`d:${text}`] : [] });
    const first = await recalc(p, run, async () => [n]);
    expect(first.stats).toEqual({ definitions: ["d:OneVar({1,2},1)", "d:CopyVar stat.RegEqn,f1", "d:CopyVar stat.,stat1."], changed: true });
    expect((await recalc(first.page, run, async () => [n])).stats.changed).toBe(false);
    n = "3.";
    expect((await recalc(first.page, run, async () => [n])).stats.changed).toBe(true);
    // One that can't be worked out leaves what it stored before.
    const failed = await recalc(first.page, async () => ({ ok: false, text: "Error", definitions: [] }), async () => [n]);
    expect(failed.stats).toEqual({ definitions: [], changed: false });
    expect(ran.filter((t) => t.startsWith("CopyVar stat.,"))).not.toHaveLength(0);
  });
});

describe("Move Column, Resize and Fill", () => {
  const key = (p: ListsPage, k: "left" | "right" | "up" | "down" | "enter" | "esc") => listsKey(p, { k }).page;
  it("moves a column into the gap the arrows choose", () => {
    const p = { ...page(), cols: [{ cells: ["1"] }, { cells: ["2"] }, { cells: ["3"] }], sel: { row: 2, col: 0 } };
    const moved = key(key(key(startMove(p), "right"), "right"), "enter");
    expect(moved.cols.map((c) => c.cells[0])).toEqual(["2", "3", "1"]);
    expect(moved.sel.col).toBe(2);
    expect(key(startMove(p), "esc").cols).toBe(p.cols);
  });

  it("widens a column with the arrows, and Esc puts it back", () => {
    const p = page();
    const wide = key(key(startResize(p), "right"), "right");
    expect(widthOf(wide, 0)).toBe(25);
    expect(widthOf(key(wide, "esc"), 0)).toBe(21);
  });

  it("fills down, moving a formula's references a row each time", () => {
    const p = { ...page(), cols: [{ cells: ["1", "2", "3"] }, { cells: ["=a1*2"] }], sel: { row: 2, col: 1 } };
    const filled = key(key(key(startFill(p), "down"), "down"), "enter");
    expect(filled.cols[1]!.cells).toEqual(["=a1*2", "=a2*2", "=a3*2"]);
    expect(shiftRefs("a1+$b$1+c$2", 1, 1)).toBe("b2+$b$1+d$2");
  });

  it("pastes what was copied at the selection", () => {
    const p = { ...page(), cols: [{ cells: ["7"] }], sel: { row: 2, col: 0 } };
    const pasted = pasteCells({ ...p, sel: { row: 3, col: 1 } }, copyCells(p));
    expect(pasted.cols[1]!.cells).toEqual(["", "7"]);
  });

  it("a menu's Paste takes the clipboard's cells, and falls back to the ones copied here", () => {
    const cells = [["=a1*2", ""], ['"red"', "1/2"]];
    const copied = { cells, text: gridText(cells) };
    const read = (t: string) => `<${t}>`;
    expect(cellsToPaste("1\r\n2\r\n", copied, read)).toEqual([["<1>"], ["<2>"]]);
    expect(cellsToPaste("7\n", copied, read)).toEqual([["<7\n>"]]);
    // Still what was copied here (Windows gives its line breaks back as \r\n), nothing there, or no reading it.
    for (const raw of [copied.text.replace("\n", "\r\n"), "", " \n", null]) expect(cellsToPaste(raw, copied, read)).toBe(cells);
    expect([cellsToPaste(null, null, read), cellsToPaste("", null, read)]).toEqual([null, null]);
  });
  it("cuts clipboard text into rows and cells, and leaves a single value alone", () => {
    expect([
      clipboardGrid("1\r\n2\r\n3\r\n"),
      clipboardGrid("1\t4\n2\t5"),
      clipboardGrid("1\n\n2\n\n3"),
      clipboardGrid("1\n\n2\n3"),
      clipboardGrid("x^2+1"),
      clipboardGrid("7\n"),
    ]).toEqual([[["1"], ["2"], ["3"]], [["1", "4"], ["2", "5"]], [["1"], ["2"], ["3"]], [["1"], [""], ["2"], ["3"]], null, null]);
  });

  it("pastes lines from outside down the column, one value a cell", () => {
    const grid = clipboardGrid("1\n2\n3")!;
    const { page: p, effect } = listsKey({ ...page(), sel: { row: 3, col: 1 } }, { k: "paste", text: "1 2 3", grid });
    expect([p.cols[1]!.cells, p.edit, effect]).toEqual([["", "1", "2", "3"], null, { recalc: true }]);
  });

  it("keeps lines pasted into an open edit as one piece of text", () => {
    const editing = listsKey({ ...page(), sel: { row: 2, col: 0 } }, { k: "char", c: "5" }).page;
    const { page: p } = listsKey(editing, { k: "paste", text: "1 2", grid: [["1"], ["2"]] });
    expect(rowText(p.edit!)).toBe("51 2");
  });
});

describe("select formula range, row height and column modes", () => {
  const editing = (text: string) => type({ ...page(), sel: { row: 2, col: 1 } }, text);
  it("only picks a range while a formula is being edited", () => {
    expect(startRange(page()).error).toMatch(/edited/);
    expect(startRange(editing("12")).error).toMatch(/starts with =/);
    expect(startRange(editing("=1+")).error).toBeUndefined();
  });
  it("writes the range at the cursor as the arrows stretch it, and Esc takes it out", () => {
    let p = startRange(editing("=1+")).page;
    expect(rowText(p.edit!)).toBe("=1+b1");
    for (const k of ["down", "down", "left"] as const) p = listsKey(p, { k }).page;
    expect(rowText(p.edit!)).toBe("=1+a1:b3");
    expect(fillRange(p)).toHaveLength(6);
    const kept = listsKey(p, { k: "enter" }).page;
    expect(kept.mode).toBeUndefined();
    expect(rowText(kept.edit!)).toBe("=1+a1:b3");
    expect(rowText(listsKey(p, { k: "esc" }).page.edit!)).toBe("=1+");
  });
  it("resizes the selected row with the arrows, and Esc puts it back", () => {
    let p = startRowResize({ ...page(), sel: { row: 3, col: 0 } });
    p = listsKey(p, { k: "down" }).page;
    expect(heightOf(p, 3)).toBeCloseTo(7.2);
    expect(heightOf(p, 4)).toBe(6.4);
    expect(heightOf(listsKey(p, { k: "esc" }).page, 3)).toBe(6.4);
  });
  it("turns a range into a list, or a matrix across columns", () => {
    const v = (r: number, c: number) => `${c}${r}`;
    expect(withRefs("sum(a1:a3)", v)).toBe("sum({02,03,04})");
    expect(withRefs("b2:a1", v)).toBe("[[02,12],[03,13]]");
  });
  it("shows a typed number as the engine gives it in the document's mode, and keeps what was typed", async () => {
    const seen: string[] = [];
    // The engine in Approximate mode.
    const run: Evaluate = async (text) => (seen.push(text), text === "{1,1/2,−3}" ? { ok: true, text: "{1.,0.5,−3.}", definitions: [] } : fake(text));
    const p: ListsPage = { ...page(), cols: [{ cells: ["1", "1/2", "2+3", "π", "−3"] }] };
    const r = await recalc(p, run);
    expect(seen).toContain("{1,1/2,−3}");
    expect(r.page.cols[0]!.values).toEqual(["1.", "0.5", "2+3", "π", "−3."]);
    expect(r.page.cols[0]!.cells).toEqual(["1", "1/2", "2+3", "π", "−3"]);
  });
  it("works out what a typed number shows in each mode without the engine, as the handheld shows it", () => {
    const s = { mode: "approx" as const, digits: 6 };
    expect(["1", "1/2", "2/4", "−3", "1.5", "1/3", "2+3", "π"].map((t) => typedNumberShown(t, s))).toEqual(["1.", "0.5", "0.5", "-3.", "1.5", "0.333333", null, null]);
    expect(["1", "1/2", "2/4", "−3", "1.5"].map((t) => typedNumberShown(t, { ...s, mode: "exact" }))).toEqual(["1", "1/2", "1/2", "-3", "3/2"]);
    expect(["1", "1/2", "2/4", "−3", "1.5", "1.50"].map((t) => typedNumberShown(t, { ...s, mode: "auto" }))).toEqual(["1", "1/2", "1/2", "-3", "1.5", "1.5"]);
    expect(typedNumberShown("1/0", s)).toBeNull();
  });
  it("defines a named column's list from what was typed, not what Approximate shows", async () => {
    const p: ListsPage = { ...page(), cols: [{ name: "aa", cells: ["1", "1/2"] }] };
    const run: Evaluate = async (text) => (text === "{1,1/2}" ? { ok: true, text: "{1.,0.5}", definitions: [] } : fake(text));
    const r = await recalc(p, run);
    expect(r.page.cols[0]!.values).toEqual(["1.", "0.5"]);
    expect(r.definitions).toContain("aa:={1,1/2}");
  });
  it("never works a Data Capture column out again, and shows its formula on the formula row, the variable quoted", async () => {
    const seen: string[] = [];
    const run: Evaluate = async (text) => (seen.push(text), fake(text));
    const p: ListsPage = { ...page(), cols: [{ capture: "=capture(w,0)", cells: ["=4"] }] };
    const r = await recalc(p, run);
    expect(seen.some((t) => t.includes("capture"))).toBe(false);
    expect(rowToLinear(displayRow(p, 1, 0))).toBe("=capture('w,0)");
    expect(r.page.cols[0]!.values).toEqual([""]);
  });
  it("works a column's formulas out exactly or approximately when Data ▸ says so", async () => {
    const seen: string[] = [];
    const run: Evaluate = async (text) => (seen.push(text), { ok: true, text: "1", definitions: [] });
    const p: ListsPage = { ...page(), cols: [{ cells: ["=1/3"] }, { cells: ["=1/3"] }], colModes: { 0: "approx", 1: "exact" } };
    await recalc(p, run);
    expect(seen).toContain("approx(1/3)");
    expect(seen).toContain("exact(1/3)");
  });
});

describe("a block of cells", () => {
  const grid = (): ListsPage => ({ ...page(), cols: [{ cells: ["1", "2", "3"] }, { cells: ["4", "5", "6"] }], sel: { row: 2, col: 0 } });
  it("grows with shift and the arrows, and copies and empties as one", () => {
    let p = listsKey(grid(), { k: "selectDown" }).page;
    p = listsKey(p, { k: "selectRight" }).page;
    expect(p.block).toEqual({ row: 3, col: 1 });
    expect(blockCells(p)).toHaveLength(4);
    expect(copyCells(p)).toEqual([
      ["1", "4"],
      ["2", "5"],
    ]);
    const { page: cleared, effect } = listsKey(p, { k: "delete" });
    expect(effect).toEqual({ recalc: true });
    expect(cleared.block).toBeUndefined();
    expect(cleared.cols.map((c) => c.cells)).toEqual([
      ["", "", "3"],
      ["", "", "6"],
    ]);
  });
  it("lets go at any other key, which then does what it does", () => {
    const p = listsKey({ ...grid(), block: { row: 4, col: 1 } }, { k: "down" }).page;
    expect(p.block).toBeUndefined();
    expect(p.sel).toEqual({ row: 3, col: 0 });
  });
  it("stays among the values, and pastes from its top left corner", () => {
    expect(listsKey({ ...grid(), sel: { row: 2, col: 0 } }, { k: "selectUp" }).page.block).toEqual({ row: 2, col: 0 });
    const p = pasteCells({ ...grid(), sel: { row: 4, col: 1 }, block: { row: 3, col: 0 } }, [["9"]]);
    expect(p.cols[0]!.cells[1]).toBe("9");
    expect(p.block).toBeUndefined();
  });
});

describe("Color ▸ Fill Color and Text Color", () => {
  const RED = "#ff0000";
  const BLUE = "#0000ff";
  const YELLOW = "#ffff00";
  const at = (p: ListsPage, row: number, col: number) => styleAt(p, row, col);
  const colour = (p: ListsPage, sel: { row: number; col: number }, pick: ListsPage["pick"], kind: "fill" | "text", c: string) =>
    setCellColour({ ...p, sel, pick, block: undefined }, kind, c);

  it("colours a picked column all the way down, but not its name or formula cell", () => {
    const p = colour(page(), { row: 0, col: 2 }, "col", "fill", YELLOW);
    expect([at(p, 2, 2)?.fill, at(p, 500, 2)?.fill, at(p, 0, 2), at(p, 1, 2), at(p, 2, 1)]).toEqual([YELLOW, YELLOW, undefined, undefined, undefined]);
  });

  it("puts a cell's own colour over its row's, and its row's over its column's", () => {
    let p = colour(page(), { row: 0, col: 2 }, "col", "fill", YELLOW);
    p = colour(p, { row: 4, col: 0 }, "row", "fill", RED);
    p = colour(p, { row: 4, col: 1 }, undefined, "fill", BLUE);
    expect([at(p, 4, 0)?.fill, at(p, 4, 1)?.fill, at(p, 4, 2)?.fill, at(p, 5, 2)?.fill]).toEqual([RED, BLUE, RED, YELLOW]);
  });

  it("takes a column coloured after a row out of the row, and its colour off the column's cells", () => {
    let p = colour(page(), { row: 4, col: 0 }, "row", "fill", RED);
    p = colour(p, { row: 6, col: 2 }, undefined, "fill", BLUE);
    p = colour(p, { row: 6, col: 2 }, undefined, "text", RED);
    p = colour(p, { row: 0, col: 2 }, "col", "fill", YELLOW);
    expect([at(p, 4, 2)?.fill, at(p, 4, 3)?.fill, at(p, 6, 2)]).toEqual([YELLOW, RED, { fill: YELLOW, text: RED }]);
    expect(p.rowStyles?.[4]?.fillOff).toEqual([2]);
    // Taking the column's colour off leaves that cell of the row plain too, as on the handheld.
    p = colour(p, { row: 0, col: 2 }, "col", "fill", "");
    expect([at(p, 4, 2), at(p, 4, 0)?.fill]).toEqual([undefined, RED]);
  });

  it("takes a row's colour off the cells of that row", () => {
    let p = colour(page(), { row: 5, col: 1 }, undefined, "fill", BLUE);
    p = colour(p, { row: 5, col: 0 }, "row", "fill", RED);
    expect(at(p, 5, 1)?.fill).toBe(RED);
    expect(p.styles?.["1:5"]).toBeUndefined();
  });

  it("makes None White on a cell its row or column would still fill, and plain elsewhere", () => {
    let p = colour(page(), { row: 0, col: 2 }, "col", "fill", YELLOW);
    p = colour(p, { row: 3, col: 2 }, undefined, "fill", "");
    p = colour(p, { row: 2, col: 0 }, undefined, "fill", RED);
    p = colour(p, { row: 2, col: 0 }, undefined, "fill", "");
    expect([at(p, 3, 2)?.fill, at(p, 2, 0), p.styles?.["0:2"]]).toEqual(["#ffffff", undefined, undefined]);
  });

  it("colours every cell of a block, and nothing from the name or formula row", () => {
    const block = setCellColour({ ...page(), sel: { row: 2, col: 0 }, block: { row: 3, col: 1 } }, "text", BLUE);
    expect(["0:2", "1:2", "0:3", "1:3"].map((k) => block.styles?.[k]?.text)).toEqual([BLUE, BLUE, BLUE, BLUE]);
    const header = colour(page(), { row: 0, col: 0 }, undefined, "fill", RED);
    expect(header.styles ?? {}).toEqual({});
  });
});
