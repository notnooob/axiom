// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { looksOff, type Menu, type MenuItem } from "../menus/types";
import { newPage, type ListsPage } from "../state/document";
import { emptyEdit } from "../math/editor";
import { listsContextMenu, listsMenu, type ListsMenuInfo } from "./lists-menu";
import { deleteBlock, sortBlock } from "./sheet";

const page = (more: Partial<ListsPage> = {}): ListsPage => ({ ...(newPage("lists") as ListsPage), ...more });
const data = () => [{ cells: ["1", "2", "3"] }];
/** The item at a path of labels ("Data", "Clear Data"). */
const find = (m: Menu, ...path: string[]): MenuItem => {
  let items = m;
  let it: MenuItem | undefined;
  for (const l of path) {
    it = items.find((i) => i.label === l);
    if (!it) throw new Error(`no ${l} in ${items.map((i) => i.label).join(", ")}`);
    items = it.items ?? [];
  }
  return it!;
};
const grey = (m: Menu, ...path: string[]) => looksOff(find(m, ...path));
const main = (info: ListsMenuInfo) => listsMenu("a[]", "", undefined, "=", "b[]", info);

describe("the formula row's context menu", () => {
  it("is the handheld's list, cut and copy greyed while the row is empty", () => {
    const m = listsContextMenu(page({ sel: { row: 1, col: 0 } }), { row: 1 });
    expect(m.map((i) => i.label)).toEqual(["Cut", "Copy", "Paste", "Variables", "Symbols...", "Math Templates...", "Generate Sequence", "Data Capture", "Clear Data", "Resize", "Summary Plot", "Quick Graph", "Color"]);
    expect([grey(m, "Cut"), grey(m, "Copy"), grey(m, "Paste"), grey(m, "Clear Data"), grey(m, "Symbols..."), grey(m, "Math Templates...")]).toEqual([true, true, false, false, false, false]);
    expect(m.filter((i) => i.rule).map((i) => i.label)).toEqual(["Variables", "Resize"]);
  });

  it("cuts and copies a formula once the row has one", () => {
    const m = listsContextMenu(page({ cols: [{ formula: "=seq(k,k,1,4)", cells: [] }], sel: { row: 1, col: 0 } }), { row: 1 });
    expect([grey(m, "Cut"), grey(m, "Copy")]).toEqual([false, false]);
  });
});

describe("a cell's context menu", () => {
  it("greys Cut and Copy on an empty cell", () => {
    const m = listsContextMenu(page(), { row: 2 });
    expect([grey(m, "Cut"), grey(m, "Copy"), grey(m, "Paste")]).toEqual([true, true, false]);
    const full = listsContextMenu(page({ cols: data() }), { row: 2 });
    expect([grey(full, "Cut"), grey(full, "Copy")]).toEqual([false, false]);
  });

  it("offers Variables ▸ Link To: the problem's variables, and greys all of it in a named column", () => {
    const m = listsContextMenu(page({ cols: data() }), { row: 2, vars: ["n"] });
    expect(find(m, "Variables").items!.map((i) => i.label)).toEqual(["Store Var", "Unlink", "Link To:"]);
    expect(find(m, "Variables", "Link To:", "n").action).toEqual({ kind: "app", id: "listsCellLink:n" });
    const named = listsContextMenu(page({ cols: [{ name: "xs", cells: ["1"] }] }), { row: 2, vars: ["n"] });
    expect(grey(named, "Variables")).toBe(true);
  });
});

describe("a column's name", () => {
  it("can be cut and unlinked once the column is named", () => {
    const empty = listsContextMenu(page({ sel: { row: 0, col: 0 } }), { row: 0 });
    expect([grey(empty, "Cut"), grey(empty, "Variables", "Unlink"), grey(empty, "Variables", "Link To:")]).toEqual([true, true, true]);
    const named = listsContextMenu(page({ cols: [{ name: "xs", cells: ["1"] }], sel: { row: 0, col: 0 } }), { row: 0, lists: ["xs"] });
    expect([grey(named, "Cut"), grey(named, "Variables", "Unlink"), grey(named, "Variables", "Link To:")]).toEqual([false, false, false]);
  });
});

describe("the menu's greying", () => {
  it("greys Clear Data on a name and a cell, and offers it on the formula row and a picked column, empty or not", () => {
    expect(grey(main({ row: 0 }), "Data", "Clear Data")).toBe(true);
    expect(grey(main({ row: 3 }), "Data", "Clear Data")).toBe(true);
    expect(grey(main({ row: 1 }), "Data", "Clear Data")).toBe(false);
    expect(grey(main({ row: 0, picked: "col" }), "Data", "Clear Data")).toBe(false);
  });

  it("leaves a picked row only its row items", () => {
    const m = main({ row: 4, picked: "row" });
    expect([grey(m, "Actions", "Move Column"), grey(m, "Actions", "Resize", "Resize Column Width"), grey(m, "Actions", "Resize", "Resize Row Height")]).toEqual([true, true, false]);
    expect([grey(m, "Actions", "Select"), grey(m, "Data"), grey(m, "Statistics"), grey(m, "Actions", "Sort")]).toEqual([true, true, true, true]);
    expect([grey(m, "Insert", "Insert Cell"), grey(m, "Insert", "Insert Row"), grey(m, "Insert", "Insert Column")]).toEqual([true, false, true]);
  });

  it("offers Sort and Fill on a block of cells and greys the single-cell items", () => {
    const m = main({ row: 3, block: { top: 3, bottom: 4, left: 0, right: 1 } });
    expect([grey(m, "Actions", "Sort"), grey(m, "Data", "Fill"), grey(m, "Actions", "Go To")]).toEqual([false, false, false]);
    expect([grey(m, "Actions", "Move Column"), grey(m, "Actions", "Resize"), grey(m, "Insert"), grey(m, "Statistics")]).toEqual([true, true, true, true]);
    expect([grey(m, "Data", "Generate Sequence"), grey(m, "Data", "Random"), grey(m, "Data", "List Math"), grey(m, "Data", "List Operations")]).toEqual([true, true, true, true]);
  });

  it("greys what can't go into a cell being edited", () => {
    const m = main({ row: 2, editing: true });
    expect([grey(m, "Actions", "Go To"), grey(m, "Data", "Generate Sequence"), grey(m, "Data", "Random", "Sample"), grey(m, "Data", "List Operations", "Augment")]).toEqual([true, true, true, true]);
    expect([grey(m, "Statistics", "Stat Calculations"), grey(m, "Statistics", "Stat Tests"), grey(m, "Statistics", "Distributions"), grey(m, "Data", "Random", "Number")]).toEqual([true, true, false, false]);
  });
});

describe("the dialogs", () => {
  it("asks Sort for the range, the column to sort by and the order", () => {
    const a = find(main({ row: 0, picked: "col", col: 0 }), "Actions", "Sort").action;
    expect(a?.kind === "wizard" && a.fields.map((f) => [f.label, f.value])).toEqual([["Range:", "a[]"], ["Sort By:", "a"], ["Sort:", "Ascending"]]);
    const b = find(main({ row: 3, block: { top: 3, bottom: 4, left: 0, right: 1 } }), "Actions", "Sort").action;
    expect(b?.kind === "wizard" && b.fields.map((f) => f.options ?? f.value)).toEqual(["a2:b3", ["a", "b"], ["Ascending", "Descending"]]);
  });

  it("starts Summary Plot's two lists on the selected column's", () => {
    const a = find(main({ row: 2, named: "xs", lists: ["xs", "ys"] }), "Data", "Summary Plot").action;
    expect(a?.kind === "wizard" && a.fields.map((f) => f.value)).toEqual(["xs", "xs", "Split Page"]);
  });
});

describe("sorting a block", () => {
  it("reorders the block's rows by the Sort By column and leaves the rest", () => {
    const p = page({ cols: [{ cells: ["3", "1", "2", "9"] }, { cells: ["c", "a", "b", "z"] }], sel: { row: 2, col: 0 }, block: { row: 4, col: 1 } });
    const q = sortBlock(p, 0, false);
    expect(q.cols.map((c) => c.cells)).toEqual([["1", "2", "3", "9"], ["a", "b", "c", "z"]]);
    expect(sortBlock(p, 1, true).cols[1]!.cells).toEqual(["c", "b", "a", "z"]);
  });
});

describe("the other context menus", () => {
  it("gives an edit its own clipboard, palettes and Range Selection for a formula", () => {
    const m = listsContextMenu(page({ edit: emptyEdit() }), { row: 2, editing: true });
    expect(m.map((i) => i.label)).toEqual(["Cut", "Copy", "Paste", "Delete", "Select Variable", "Symbols...", "Math Templates...", "Range Selection"]);
    expect([grey(m, "Cut"), grey(m, "Paste"), grey(m, "Range Selection")]).toEqual([true, false, true]);
    expect(grey(listsContextMenu(page({ edit: emptyEdit() }), { row: 2, editing: true, formulaEdit: true }), "Range Selection")).toBe(false);
  });

  it("gives a block Fill, Delete Cells and Sort", () => {
    const m = listsContextMenu(page({ cols: data(), sel: { row: 3, col: 0 }, block: { row: 4, col: 1 } }), { row: 3, block: { top: 3, bottom: 4, left: 0, right: 1 } });
    expect(m.map((i) => i.label)).toEqual(["Cut", "Copy", "Paste", "Fill", "Delete Cells", "Sort", "Color"]);
  });

  it("never greys Paste: what's on the computer's clipboard isn't known until it's read", () => {
    const at = (p: Partial<ListsPage>) => grey(listsContextMenu(page(p), { row: p.sel?.row ?? 2 }), "Paste");
    expect([at({}), at({ sel: { row: 0, col: 0 } }), at({ sel: { row: 1, col: 0 } }), at({ pick: "row" }), at({ pick: "col" })]).toEqual(Array(5).fill(false));
  });

  it("greys Cut and Copy on an empty picked column", () => {
    const m = listsContextMenu(page({ pick: "col", sel: { row: 0, col: 0 } }), { row: 0, picked: "col" });
    expect([grey(m, "Cut"), grey(m, "Copy"), grey(m, "Delete Column")]).toEqual([true, true, false]);
  });

  it("greys Insert Cell in a column its formula fills", () => {
    const p = page({ cols: [{ formula: "=seq(k,k,1,4)", cells: [], values: ["1", "2"] }] });
    expect(grey(listsContextMenu(p, { row: 2 }), "Insert Cell")).toBe(true);
    expect(grey(main({ row: 2, colFormula: true }), "Insert", "Insert Cell")).toBe(true);
  });
});

describe("deleting a block", () => {
  it("takes the block's rows out of each of its columns, the cells below moving up", () => {
    const p = page({ cols: [{ cells: ["1", "2", "3"] }, { cells: ["a", "b", "c"] }, { cells: ["x", "y", "z"] }], sel: { row: 2, col: 0 }, block: { row: 3, col: 1 } });
    const q = deleteBlock(p);
    expect(q.cols.map((c) => c.cells)).toEqual([["3"], ["c"], ["x", "y", "z"]]);
    expect(q.block).toBeUndefined();
  });
});

describe("Color in the context menus", () => {
  it("greys Fill Color and Text Color on the name and formula cells, as the handheld does", () => {
    for (const row of [0, 1]) {
      const m = listsContextMenu(page({ sel: { row, col: 0 } }), { row });
      expect([grey(m, "Color", "Line Color"), grey(m, "Color", "Fill Color"), grey(m, "Color", "Text Color")]).toEqual([true, true, true]);
    }
    const cell = listsContextMenu(page(), { row: 2 });
    expect([grey(cell, "Color", "Fill Color"), grey(cell, "Color", "Text Color")]).toEqual([false, false]);
  });

  it("offers None for a fill but not for text, which is Black unless coloured", () => {
    const m = listsContextMenu(page(), { row: 2 });
    expect(find(m, "Color", "Fill Color").items!.map((i) => i.label).at(-1)).toBe("None");
    expect(find(m, "Color", "Text Color").items!.map((i) => i.label)).not.toContain("None");
    expect(find(m, "Color", "Text Color").items!).toHaveLength(15);
  });
});
