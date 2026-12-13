// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { Key } from "../keys";
import {
  applySettings,
  autoX,
  cellLine,
  choose,
  columnIds,
  deleteColumn,
  editExpression,
  fitColumn,
  isShown,
  maximizeColumn,
  openTable,
  resizeKey,
  settingsFields,
  sortFns,
  startResize,
  tableKey,
  visibleXs,
  COLUMN_WIDTH,
  TABLE_ROWS,
  type FnTableState,
  type TableFn,
} from "./fn-table";
import { columnMenu, tableContextMenu, tableMenu } from "./table-menu";
import type { Menu } from "../menus/types";

const FNS: TableFn[] = sortFns([
  { name: "g1f2_", label: "f2", text: "2*x+1" },
  { name: "g", label: "g", text: "x+5" },
  { name: "g1f1_", label: "f1", text: "x^2" },
  { name: "g1f10_", label: "f10", text: "x" },
]);
const press = (t: FnTableState, ...keys: Key[]) => keys.reduce((s, k) => tableKey(s, k, FNS).t, t);
const k = (name: "left" | "right" | "up" | "down" | "enter" | "esc" | "delete" | "backspace"): Key => ({ k: name });
const type = (t: FnTableState, text: string) => press(t, ...[...text].map((c): Key => ({ k: "char", c })));

describe("opening a function table", () => {
  it("lists the functions f1, f2 … f10 in order, then the others", () => {
    expect(FNS.map((f) => f.label)).toEqual(["f1", "f2", "f10", "g"]);
  });

  it("opens Graphs' table with a column per function and the cursor on the first", () => {
    const t = openTable(["f1", "f2"], FNS);
    expect([columnIds(t, FNS), t.col, t.row, t.pick]).toEqual([["f1", "f2"], 0, 0, undefined]);
  });

  it("opens a Lists page's table empty, with the picker dropped down on the first function", () => {
    expect(openTable([], FNS)).toMatchObject({ cols: [], col: 0, pick: 0 });
    expect(openTable([], []).pick).toBeUndefined();
  });

  it("reads an older page's columns by function number, or all the functions", () => {
    expect(columnIds({ start: 0, step: 1, fns: [2] }, FNS)).toEqual(["f2"]);
    expect(columnIds({ start: 0, step: 1 }, FNS)).toEqual(["f1", "f2", "f10", "g"]);
  });
});

describe("the picker", () => {
  it("drops down by itself when the cursor moves into the empty column", () => {
    const t = press(openTable(["f1"], FNS), k("right"));
    expect([t.col, t.pick]).toEqual([1, 0]);
  });

  it("takes ▲ ▼ and nothing else while open, and esc closes it", () => {
    let t = press(openTable([], FNS), k("down"), k("down"), k("left"));
    expect([t.pick, t.col]).toEqual([2, 0]);
    t = press(t, k("esc"));
    expect(t.pick).toBeUndefined();
  });

  it("makes the empty column the picked function's, leaving a new empty one after it", () => {
    const t = press(openTable([], FNS), k("down"), k("enter"));
    expect([columnIds(t, FNS), t.col, t.pick]).toEqual([["f2"], 0, undefined]);
  });

  it("can show the same function twice", () => {
    const t = press(openTable(["f1"], FNS), k("right"), k("enter"));
    expect(columnIds(t, FNS)).toEqual(["f1", "f1"]);
  });

  it("Choose... changes a column's function, starting on the one it shows", () => {
    const t = choose(openTable(["f2", "f1"], FNS), FNS);
    expect(t.pick).toBe(1);
    expect(columnIds(press(t, k("down"), k("enter")), FNS)).toEqual(["f10", "f1"]);
  });

  it("Choose... does nothing on the x column or with no functions", () => {
    const x = { ...openTable(["f1"], FNS), col: -1 };
    expect(choose(x, FNS)).toBe(x);
    const none = openTable([], []);
    expect(choose(none, [])).toBe(none);
  });
});

describe("moving about", () => {
  it("scrolls Auto's rows past the top and bottom, moving the start", () => {
    let t = openTable(["f1"], FNS);
    t = press(t, k("up"));
    expect([t.start, t.row]).toEqual([-1, 0]);
    t = press(t, ...Array.from({ length: TABLE_ROWS }, () => k("down")));
    expect([t.start, t.row]).toEqual([0, TABLE_ROWS - 1]);
  });

  it("writes Auto's x values with a decimal point", () => {
    expect(visibleXs({ start: -1, step: 0.5 }, 4)).toEqual(["-1.", "-0.5", "0.", "0.5"]);
    expect(autoX(3)).toBe("3.");
  });

  it("goes from the formula up to the name, and down into the values, but never up from the values into the header", () => {
    let t = editExpression(openTable(["f1"], FNS), FNS);
    t = press(t, k("esc"), k("up"));
    expect(t.head).toBe("name");
    t = press(t, k("down"), k("down"));
    expect([t.head, t.row]).toEqual([undefined, 0]);
  });

  it("opens a column's menu with enter on its name", () => {
    const t = { ...openTable(["f1"], FNS), head: "name" as const };
    expect(tableKey(t, k("enter"), FNS).menu).toBe(true);
  });
});

describe("Edit Expression", () => {
  it("opens the formula with all of it selected, and typing replaces it", () => {
    const t = editExpression(openTable(["f1"], FNS), FNS);
    expect(t).toMatchObject({ head: "formula", edit: { text: "x^2", all: true } });
    expect(type(t, "x-4").edit?.text).toBe("x-4");
  });

  it("defines the function on enter and stays on the formula", () => {
    const t = type(editExpression(openTable(["f1"], FNS), FNS), "x−4");
    const r = tableKey(t, k("enter"), FNS);
    expect(r.define).toEqual({ label: "f1", text: "x-4" });
    expect([r.t.head, r.t.edit]).toEqual(["formula", undefined]);
  });

  it("does nothing on the x or the empty column", () => {
    const x = { ...openTable(["f1"], FNS), col: -1 };
    expect(editExpression(x, FNS)).toBe(x);
    const empty = { ...openTable(["f1"], FNS), col: 1 };
    expect(editExpression(empty, FNS)).toBe(empty);
  });

  it("shows the formula as name(x):= in the line under the table", () => {
    expect(cellLine({ ...openTable(["f1"], FNS), head: "formula" }, FNS)).toBe("f1(x):=x^2");
  });
});

describe("Delete Column", () => {
  it("takes the cursor's column away, the next sliding into its place", () => {
    const t = deleteColumn({ ...openTable(["f1", "f2", "g"], FNS), shown: { 0: ["1."], 2: ["2."] }, widths: { 2: 30 } }, FNS);
    expect(t).not.toBe("invalid");
    const d = t as FnTableState;
    expect([columnIds(d, FNS), d.col, d.shown, d.widths]).toEqual([["f2", "g"], 0, { 1: ["2."] }, { 1: 30 }]);
  });

  it("is refused on the x column and does nothing on the empty one", () => {
    expect(deleteColumn({ ...openTable(["f1"], FNS), col: -1 }, FNS)).toBe("invalid");
    const empty = { ...openTable(["f1"], FNS), col: 1 };
    expect(deleteColumn(empty, FNS)).toBe(empty);
  });
});

describe("Edit Table Settings", () => {
  it("shows the dialog's values as the handheld writes them", () => {
    expect(settingsFields(openTable(["f1"], FNS))).toEqual({ start: "0.", step: "1.0", indep: "Auto", dep: "Auto" });
    expect(settingsFields({ start: -8, step: 1, stepSet: true, indep: "ask" })).toEqual({ start: "-8.", step: "1.", indep: "Ask", dep: "Auto" });
  });

  it("refuses a step that isn't more than 0", () => {
    expect(applySettings(openTable([], FNS), 0, 0, "Auto", "Auto", FNS)).toBeNull();
    expect(applySettings(openTable([], FNS), NaN, 1, "Auto", "Auto", FNS)).toBeNull();
  });

  it("empties the x column for typing with Independent: Ask, the cursor on the first function", () => {
    const t = applySettings({ ...openTable(["f1"], FNS), col: -1, row: 3 }, 0, 1, "Ask", "Auto", FNS)!;
    expect([t.indep, t.xs, t.col, t.row]).toEqual(["ask", [], 0, 0]);
    expect(visibleXs(t, 2)).toEqual(["", ""]);
  });
});

describe("Independent: Ask", () => {
  const ask = (): FnTableState => ({ ...applySettings(openTable(["f1"], FNS), 0, 1, "Ask", "Auto", FNS)!, col: -1 });

  it("takes typed x values, as typed, moving down after each", () => {
    let t = press(type(ask(), "3"), k("enter"));
    t = press(type(t, "1÷2"), k("enter"));
    expect([t.xs, t.row]).toEqual([["3", "1/2"], 2]);
  });

  it("doesn't go further down than the row after the last value", () => {
    const t = press(ask(), k("down"), k("down"));
    expect(t.row).toBe(0);
    expect(press(ask(), k("up")).row).toBe(0);
  });

  it("opens a value with del, and an emptied value takes its row away", () => {
    let t = press(type(ask(), "3"), k("enter"));
    t = press(type(t, "4"), k("enter"), k("up"), k("up"));
    t = press(t, k("delete"));
    expect(t.edit?.text).toBe("3");
    t = press(t, k("delete"), k("backspace"), k("enter"));
    expect(t.xs).toEqual(["4"]);
  });

  it("types nothing into a function's column", () => {
    const t = { ...ask(), col: 0 };
    expect(type(t, "5").edit).toBeUndefined();
  });
});

describe("Dependent: Ask", () => {
  it("shows a value only once enter asks for it, column by column", () => {
    let t = applySettings(openTable(["f1", "f2"], FNS), 0, 1, "Auto", "Ask", FNS)!;
    expect(isShown(t, 0, "0.")).toBe(false);
    t = press(t, k("enter"));
    expect([isShown(t, 0, "0."), isShown(t, 1, "0."), isShown(t, 0, "1.")]).toEqual([true, false, false]);
  });

  it("forgets what was asked for once Dependent is Auto again", () => {
    let t = press(applySettings(openTable(["f1"], FNS), 0, 1, "Auto", "Ask", FNS)!, k("enter"));
    t = applySettings(t, 0, 1, "Auto", "Auto", FNS)!;
    expect(t.shown).toBeUndefined();
    expect(isShown(t, 0, "5.")).toBe(true);
  });
});

describe("Resize", () => {
  it("widens with ►, keeps it with enter, and puts it back with esc", () => {
    let t = startResize(openTable(["f1"], FNS));
    t = resizeKey(t, k("right"))!;
    expect(t.widths?.[0]).toBe(COLUMN_WIDTH + 2);
    expect(resizeKey(t, k("enter"))!.resize).toBeUndefined();
    expect(resizeKey(t, k("esc"))!.widths?.[0]).toBeUndefined();
    expect(resizeKey(openTable([], FNS), k("right"))).toBeNull();
  });

  it("maximizes and fits a column", () => {
    expect(maximizeColumn(openTable(["f1"], FNS)).widths?.[0]).toBe(88);
    expect(fitColumn(openTable(["f1"], FNS), -1, 6).widths?.[-1]).toBeCloseTo(14.6);
  });
});

const labels = (m: Menu | null) => (m ?? []).map((i) => i.label);
const grey = (m: Menu | null, ...path: string[]) => {
  let items = m ?? [];
  let it;
  for (const p of path) {
    it = items.find((i) => i.label === p);
    items = it?.items ?? [];
  }
  return Boolean(it && (it.unavailable || (!it.action && !it.items)));
};

describe("the table's menus", () => {
  it("has Actions ▸ Resize and the five Table items, none greyed", () => {
    const m = tableMenu(openTable(["f1"], FNS), "graphs");
    expect(labels(m)).toEqual(["Actions", "Table"]);
    expect(labels(m[1]!.items!)).toEqual(["Remove Table", "Delete Column", "Choose...", "Edit Expression", "Edit Table Settings..."]);
    expect(m[1]!.items!.some((i) => i.unavailable)).toBe(false);
    expect(labels(tableMenu(openTable([], FNS), "lists")[1]!.items!)[0]).toBe("Switch to Lists & Spreadsheet");
  });

  it("greys Maximize on the x column and Auto-size everywhere", () => {
    const x = tableMenu({ ...openTable(["f1"], FNS), col: -1 }, "graphs");
    expect([grey(x, "Actions", "Resize", "Maximize Column Width"), grey(x, "Actions", "Resize", "Auto-size")]).toEqual([true, true]);
    const f = tableMenu(openTable(["f1"], FNS), "graphs");
    expect([grey(f, "Actions", "Resize", "Maximize Column Width"), grey(f, "Actions", "Resize", "Auto-size")]).toEqual([false, true]);
  });

  it("gives the ctrl menu by the cell under the cursor", () => {
    const t = openTable(["f1"], FNS);
    expect(labels(tableContextMenu({ ...t, col: -1 }, FNS))).toEqual(["Copy", "Resize"]);
    expect(labels(tableContextMenu(t, FNS))).toEqual(["Copy", "Delete Column", "Choose...", "Edit Expression", "Resize"]);
    const empty = tableContextMenu({ ...t, col: 1 }, FNS);
    expect([grey(empty, "Copy"), grey(empty, "Delete Column"), grey(empty, "Choose..."), grey(empty, "Edit Expression"), grey(empty, "Resize", "Resize Column Width")]).toEqual([false, true, false, true, true]);
    expect(tableContextMenu({ ...t, head: "formula" }, FNS)).toBeNull();
    expect(labels(tableContextMenu({ ...t, head: "name" }, FNS))).toEqual(["Delete Column", "Choose...", "Edit Expression", "Resize", "Color"]);
  });

  it("greys the whole ctrl menu with no functions to show", () => {
    const m = tableContextMenu(openTable([], []), []);
    expect(labels(m).every((l) => grey(m, l) || l === "Resize")).toBe(true);
  });

  it("greys a column's Line and Fill Color", () => {
    const m = columnMenu(openTable(["f1"], FNS));
    expect([grey(m, "Color", "Line Color"), grey(m, "Color", "Fill Color")]).toEqual([true, true]);
  });
});
