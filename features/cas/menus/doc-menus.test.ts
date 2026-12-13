// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { ADD_PAGE, colorFrom, docMenu } from "./doc-menus";
import { app, looksOff, na, sub, type Menu, type MenuItem } from "./types";

/** The item at a path of labels. */
const at = (m: Menu, ...path: string[]): MenuItem | undefined => {
  let item: MenuItem | undefined;
  let list: Menu | undefined = m;
  for (const label of path) {
    item = list?.find((it) => it.label === label);
    list = item?.items;
  }
  return item;
};
const greyed = (m: Menu, ...path: string[]) => looksOff(at(m, ...path)!);

describe("the doc menu's Edit", () => {
  it("greys Cut, Copy and Paste as the page says, and leaves them on when it says nothing", () => {
    const none = docMenu({ redo: false, layout: 1, cut: false, copy: false, paste: false });
    expect([greyed(none, "Edit", "Cut"), greyed(none, "Edit", "Copy"), greyed(none, "Edit", "Paste")]).toEqual([true, true, true]);
    // A history item: Copy only.
    const history = docMenu({ redo: false, layout: 1, cut: false, copy: true, paste: false });
    expect([greyed(history, "Edit", "Cut"), greyed(history, "Edit", "Copy"), greyed(history, "Edit", "Paste")]).toEqual([true, false, true]);
    const plain = docMenu({ redo: false, layout: 1 });
    expect([greyed(plain, "Edit", "Cut"), greyed(plain, "Edit", "Copy"), greyed(plain, "Edit", "Paste")]).toEqual([false, false, false]);
  });

  it("uses a page's own Cut, Copy and Paste items, with the doc menu's shortcuts", () => {
    const m = docMenu({ redo: false, layout: 1, cut: app("Cut", "listsCut"), copy: app("Copy", "listsCopy"), paste: na("Paste", "cut or copy something first") });
    expect(at(m, "Edit", "Cut")?.action).toEqual({ kind: "app", id: "listsCut" });
    expect(at(m, "Edit", "Cut")?.hint).toBe("Ctrl+X");
    expect(greyed(m, "Edit", "Paste")).toBe(true);
    // Delete keeps its place, sixth.
    expect(at(m, "Edit")!.items!.map((it) => it.label).slice(0, 7)).toEqual(["Undo", "Redo", "Cut", "Copy", "Paste", "Delete", "Color"]);
  });

  it("greys Color with nothing to colour, and takes the page's Color, named as the doc menu names it", () => {
    expect(greyed(docMenu({ redo: false, layout: 1 }), "Edit", "Color")).toBe(true);
    const page: Menu = [app("Insert Cell", "x"), sub("Color", [na("Line color", "no lines"), sub("Fill color", [app("Red", "fill:red")]), sub("Text color", [app("Red", "text:red")])])];
    const color = colorFrom(page)!;
    expect(color.items!.map((it) => it.label)).toEqual(["Line Color", "Fill Color", "Text Color"]);
    const m = docMenu({ redo: false, layout: 1, color });
    expect(greyed(m, "Edit", "Color")).toBe(false);
    expect(greyed(m, "Edit", "Color", "Line Color")).toBe(true);
    expect(at(m, "Edit", "Color", "Fill Color", "Red")?.action).toEqual({ kind: "app", id: "fill:red" });
    expect(colorFrom([app("Delete", "y")])).toBeUndefined();
  });
});

describe("the doc menu's other lists", () => {
  it("greys View copyright information: a document made here carries none", () => {
    expect(greyed(docMenu(), "File", "View copyright information")).toBe(true);
  });

  it("greys the page's layout, and any with too few regions for its apps", () => {
    const two = docMenu({ redo: false, layout: 2, apps: 2 });
    const layouts = at(two, "Page Layout", "Select Layout")!.items!.map(looksOff);
    expect(layouts).toEqual([true, true, false, false, false, false, false, false]);
    const three = at(docMenu({ redo: false, layout: 4, apps: 3 }), "Page Layout", "Select Layout")!.items!.map(looksOff);
    expect(three).toEqual([true, true, true, true, false, false, false, false]);
  });

  it("greys Group on a problem's last page, where Forward still goes on to the next problem", () => {
    const m = docMenu({ redo: false, layout: 1, next: true, group: false });
    expect([greyed(m, "View", "Forward"), greyed(m, "Page Layout", "Group")]).toEqual([false, true]);
    expect(greyed(docMenu({ redo: false, layout: 1, next: true }), "Page Layout", "Group")).toBe(false);
  });

  it("lists Add Python's New, a greyed Open and Shell, as the handheld does", () => {
    const py = ADD_PAGE.find((it) => it.label === "Add Python")!;
    expect(py.items!.map((it) => [it.label, looksOff(it)])).toEqual([
      ["New...", false],
      ["Open...", true],
      ["Shell", false],
    ]);
  });
});
