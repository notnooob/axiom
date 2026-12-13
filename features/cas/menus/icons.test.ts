// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { calculatorMenu } from "./calculator-menu";
import { browseMenu, docMenu } from "./doc-menus";
import { graphsMenu } from "./graphs-menu";
import { ICON_PLANS, withIcons } from "./icons";
import { menuKeyPress, openMenuOn } from "./menu";
import { app, looksOff, off, sub, type Menu } from "./types";

const graphs = withIcons(graphsMenu({ axes: true, entryLine: false, grid: "none", table: false, view: "graphing" } as never), ICON_PLANS.graphs);
const at = (m: Menu, ...labels: string[]) => labels.reduce<Menu[number] | undefined>((it, l) => (it ? it.items : m)?.find((x) => x.label === l), undefined);

describe("menu icons", () => {
  it("draws them on the Calculator's top level only, as the handheld does", () => {
    const calc = withIcons(calculatorMenu, ICON_PLANS.calculator);
    expect(calc.every((it) => it.glyph)).toBe(true);
    expect(calc[2]!.items!.some((it) => it.glyph)).toBe(false);
  });
  it("draws them through the Graphs tools, but not in Table or Sequence", () => {
    expect(at(graphs, "Geometry", "Points & Lines", "Point")?.glyph).toBe("point");
    expect(at(graphs, "Analyze Graph", "Zero")?.glyph).toBe("zero");
    expect(at(graphs, "Table")?.items?.some((it) => it.glyph)).toBe(false);
    expect(at(graphs, "Graph Entry/Edit", "Sequence")?.items?.some((it) => it.glyph)).toBe(false);
  });
  it("gives the doc menu's View and Edit their own pictures", () => {
    const doc = withIcons(docMenu(), ICON_PLANS.doc);
    expect(at(doc, "View")?.glyph).toBe("docView");
    expect(at(doc, "Edit")?.glyph).toBe("pencil");
  });
});

describe("greyed items", () => {
  const menu: Menu = [off("A"), sub("B", [off("B1")]), app("C", "c"), off("D"), app("E", "e")];
  it("greys a submenu whose items are all greyed", () => {
    expect(looksOff(menu[1]!)).toBe(true);
    expect(looksOff(menu[2]!)).toBe(false);
  });
  it("opens on the first item that isn't greyed, and the arrows pass over greyed ones", () => {
    const s = openMenuOn(menu);
    expect(s.path).toEqual([2]);
    expect(menuKeyPress(menu, s, { k: "down" }).state?.path).toEqual([4]);
    expect(menuKeyPress(menu, { path: [4] }, { k: "down" }).state?.path).toEqual([2]);
  });
});

describe("doc and My Documents menus", () => {
  it("lists the handheld's doc menu in its order", () => {
    expect(docMenu().map((it) => it.label).slice(0, 9)).toEqual(["File", "Edit", "View", "Insert", "Page Layout", "Refresh Libraries", "Settings & Status", "Login...", "Press-to-Test"]);
  });
  it("greys Redo with nothing to redo, the page's layout, and Swap and Ungroup on a page with one app", () => {
    const m = docMenu({ redo: false, layout: 1 });
    expect(looksOff(at(m, "Edit", "Redo")!)).toBe(true);
    expect(looksOff(at(m, "Page Layout", "Select Layout", "Layout 1")!)).toBe(true);
    expect(looksOff(at(m, "Page Layout", "Swap Applications")!)).toBe(true);
    expect(looksOff(at(docMenu({ redo: true, layout: 2 }), "Page Layout", "Ungroup")!)).toBe(false);
  });
  it("names Open for the row: Open on a file, Expand or Collapse on a folder", () => {
    expect(browseMenu({ row: "file" })[3]!.label).toBe("Open");
    expect(browseMenu({ row: "folder", open: false })[3]!.label).toBe("Expand");
    expect(browseMenu({ row: "folder", open: true })[3]!.label).toBe("Collapse");
    expect(looksOff(browseMenu({ row: "root" })[1]!)).toBe(true);
  });
});
