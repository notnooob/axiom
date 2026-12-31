// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { rowText, selectionText } from "../math/editor";
import { rowToLinear } from "../math/tree";
import { newPage, type ListsPage } from "../state/document";
import { listsContextMenu, listsMenu, listsVarMenu } from "./lists-menu";
import {
  captureOf,
  cellLine,
  displayRow,
  followVariables,
  linkCell,
  linkOf,
  LINK_TWICE,
  listsKey,
  recalc,
  startCapture,
  startStoreVar,
  unlinkCell,
  watchedNames,
  type Evaluate,
} from "./sheet";

const page = (cols: ListsPage["cols"] = [], sel = { row: 2, col: 0 }): ListsPage => ({ ...(newPage("lists") as ListsPage), cols, sel });
const keys = (p: ListsPage, s: string) => [...s].reduce((q, c) => listsKey(q, { k: "char", c }).page, p);
const enter = (p: ListsPage) => listsKey(p, { k: "enter" });

/** A stand-in engine: name:=expr defines name as expr's value; plain sums are worked out. */
const fake: Evaluate = async (text) => {
  const def = /^(\w+):=(.*)$/.exec(text);
  const body = def ? def[2]! : text;
  // eslint-disable-next-line no-new-func
  const v = Function(`return (${body.replace(/[^\d+*/().-]/g, "")})`)() as number;
  if (!Number.isFinite(v)) return { ok: false, text: "Error", definitions: [] };
  return { ok: true, text: String(v), definitions: def ? [`${def[1]}:=${v}`] : [] };
};

describe("linked cells", () => {
  it("reads name:= in front of a cell as a link, never a cell reference", () => {
    expect(linkOf("h:=5")).toEqual({ name: "h", body: "5" });
    expect(linkOf("Q:==a1*2")).toEqual({ name: "q", body: "a1*2" });
    expect(linkOf("b3:=4")).toBeNull();
    expect(linkOf("=a1")).toBeNull();
  });

  it("Store Var on a cell edits var:=what it holds, var selected to be typed over", () => {
    const p = startStoreVar(page([{ cells: ["5"] }]));
    expect(rowText(p.edit!)).toBe("var:=5");
    expect(selectionText(p.edit!)).toBe("var");
    // Typing the name replaces var; enter links the cell.
    const done = enter(keys(p, "h"));
    expect(done.page.cols[0]!.cells[0]).toBe("h:=5");
    expect(done.effect).toEqual({ recalc: true });
  });

  it("Store Var on a linked cell selects its name, so retyping it renames the link", () => {
    const p = startStoreVar(page([{ cells: ["r:=5"] }]));
    expect(rowText(p.edit!)).toBe("r:=5");
    expect(selectionText(p.edit!)).toBe("r");
    expect(enter(keys(p, "s")).page.cols[0]!.cells[0]).toBe("s:=5");
  });

  it("Store Var on a column's name edits the name, and on its formula row name:=formula names the column", () => {
    const named = startStoreVar(page([{ cells: [] }], { row: 0, col: 0 }));
    expect(selectionText(named.edit!)).toBe("var");
    expect(enter(keys(named, "x")).page.cols[0]!.name).toBe("x");
    const formula = startStoreVar(page([{ cells: [] }], { row: 1, col: 0 }));
    expect(rowText(formula.edit!)).toBe("var:=");
    const done = enter(keys(formula, "sq")).page;
    expect(done.cols[0]!.name).toBe("sq");
  });

  it("opens a linked cell with its value selected, and keeps its name:= whatever is typed after it", () => {
    const p = page([{ cells: ["h:=7"] }]);
    const open = enter(p).page;
    expect(rowText(open.edit!)).toBe("h:=7");
    expect(selectionText(open.edit!)).toBe("7");
    // Typing on the cell starts after h:=, as the handheld keeps the name.
    const typed = keys(p, "12");
    expect(rowText(typed.edit!)).toBe("h:=12");
    expect(enter(typed).page.cols[0]!.cells[0]).toBe("h:=12");
  });

  it("refuses a second link to the same variable, or to a column's list", () => {
    const p = page([{ cells: ["h:=5"] }, { name: "w", cells: [] }, { cells: [] }], { row: 2, col: 2 });
    expect(enter(keys(p, "h:=2")).effect).toEqual({ error: LINK_TWICE });
    expect(enter(keys(p, "w:=2")).effect).toEqual({ error: LINK_TWICE });
    expect(linkCell(p, "h", "5").error).toBe(LINK_TWICE);
    expect(linkCell(p, "a", "3").page.cols[2]!.cells[0]).toBe("a:=3");
  });

  it("Unlink keeps the value as plain data; del empties the cell", () => {
    const p = page([{ cells: ["h:=12"], values: ["12"] }]);
    expect(unlinkCell(p).cols[0]!.cells[0]).toBe("12");
    expect(listsKey(p, { k: "backspace" }).page.cols[0]!.cells).toEqual([]);
  });

  it("shows the value in the cell and name:= (bold) then what's typed on the cell line", async () => {
    const p = page([{ cells: ["20", "q:=a1*2"] }], { row: 3, col: 0 });
    const r = await recalc(p, fake);
    expect(r.page.cols[0]!.values).toEqual(["20", "40"]);
    // The variable holds the cell's value, not its formula.
    expect(r.definitions).toContain("q:=40");
    expect(rowToLinear(displayRow(r.page, 3, 0))).toBe("40");
    const line = cellLine(r.page);
    expect(line.bold).toBe("q:=");
    expect(rowToLinear(line.row)).toBe("a1*2");
  });

  it("follows its variable when it's changed elsewhere, unless a formula works it out", () => {
    const p = page([{ cells: ["h:=5", "q:=a1*2"], values: ["5", "10"] }]);
    const moved = followVariables(p, (n) => (n === "h" ? "7" : "10"));
    expect(moved.page.cols[0]!.cells).toEqual(["h:=7", "q:=a1*2"]);
    expect(moved.refused).toEqual([]);
    const refused = followVariables(p, (n) => (n === "h" ? "5" : "9"));
    expect(refused.changed).toBe(false);
    expect(refused.refused).toEqual(["q"]);
  });

  it("links to a statistic, and leaves the digits it has beyond those shown", async () => {
    expect(linkOf("stat.x̄:=5")).toEqual({ name: "stat.x̄", body: "5" });
    expect(linkOf("stat.r²:=0.5")).toEqual({ name: "stat.r²", body: "0.5" });
    const ran: string[] = [];
    const engine: Evaluate = async (text) => (ran.push(text), { ok: true, text: "0.987878", definitions: [] });
    const r = await recalc(page([{ cells: ["stat.r:=0.987878"] }]), engine);
    expect(r.page.cols[0]!.values).toEqual(["0.987878"]);
    expect(ran.filter((t) => t.includes(":="))).toEqual([]);
  });

  it("lets go of a variable that's deleted, keeping its last value", () => {
    const p = page([{ cells: ["s:=5"], values: ["5"] }]);
    expect(followVariables(p, () => null).page.cols[0]!.cells).toEqual(["5"]);
    expect(followVariables(p, () => undefined).changed).toBe(false);
  });

  it("offers Store Var, Unlink and Link To: on the var key, live as the handheld has them", () => {
    const linked = page([{ cells: ["h:=5"] }]);
    const items = listsVarMenu(linked, { vars: ["a", "h"] });
    expect(items.map((i) => [i.label, Boolean(i.unavailable)])).toEqual([
      ["Store Var", false],
      ["Unlink", false],
      ["Link To:", false],
    ]);
    expect(listsVarMenu(page([{ cells: ["5"] }]), {})[1]!.unavailable).toBeTruthy();
    // The context menu's Variables is the same submenu.
    const ctx = listsContextMenu(linked, { vars: ["a"] });
    expect(ctx.find((i) => i.label === "Variables")!.items!.map((i) => i.label)).toEqual(["Store Var", "Unlink", "Link To:"]);
  });
});

describe("Data Capture", () => {
  it("reads =capture(var,1) and the handheld's quoted 'var", () => {
    expect(captureOf("=capture('a,1)")).toEqual({ name: "a", auto: true });
    expect(captureOf("capture(h,0)")).toEqual({ name: "h", auto: false });
    expect(captureOf("=capture(a)")).toBeNull();
  });

  it("Automatic edits the formula row as =capture(var,1), var selected, and enter makes a capture column", () => {
    const p = startCapture(page([{ cells: [] }, { cells: [] }], { row: 4, col: 1 }), true);
    expect(p.sel).toEqual({ row: 1, col: 1 });
    expect(rowText(p.edit!)).toBe("=capture(var,1)");
    expect(selectionText(p.edit!)).toBe("var");
    const done = enter(keys(p, "a")).page;
    expect(done.cols[1]).toEqual({ capture: "=capture(a,1)", cells: [] });
    expect(rowToLinear(displayRow(done, 1, 1))).toBe("=capture('a,1)");
  });

  it("asks Data Loss before a capture replaces a column's values", () => {
    const p = startCapture(page([{ cells: ["1", "2"] }]), false);
    expect(enter(keys(p, "h")).effect).toHaveProperty("dataLoss");
  });

  it("Automatic adds a value each time it's different from the last; Manual only on the capture key", () => {
    let p = page([{ capture: "=capture(a,1)", cells: [] }, { capture: "=capture(h,0)", cells: [] }]);
    expect(watchedNames(p)).toEqual(["a"]);
    expect(watchedNames(p, true)).toEqual(["h"]);
    for (const v of ["9", "4", "5", "5", "6"]) p = followVariables(p, (n) => (n === "a" ? v : "12")).page;
    expect(p.cols[0]!.cells).toEqual(["9", "4", "5", "6"]);
    expect(p.cols[1]!.cells).toEqual([]);
    p = followVariables(p, () => "12", true).page;
    p = followVariables(p, () => "12", true).page;
    expect(p.cols[1]!.cells).toEqual(["12", "12"]);
    expect(p.cols[0]!.cells).toEqual(["9", "4", "5", "6"]);
    // A captured value shows on the cell line as =12, as the handheld writes it.
    expect(rowToLinear(cellLine({ ...p, sel: { row: 2, col: 1 } }).row)).toBe("=12");
  });

  it("is in Data ▸ Data Capture, live on a cell and greyed while one's edited", () => {
    const data = (m: ReturnType<typeof listsMenu>) => m.find((i) => i.label === "Data")!.items!.find((i) => i.label === "Data Capture")!;
    expect(data(listsMenu("a[]", "b[]")).items!.map((i) => [i.label, Boolean(i.unavailable)])).toEqual([
      ["Automatic", false],
      ["Manual", false],
    ]);
    expect(data(listsMenu("a[]", "b[]", undefined, "", "", { editing: true })).items!.every((i) => i.unavailable)).toBe(true);
  });
});
