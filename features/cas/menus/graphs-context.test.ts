// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { newPage, type GraphsPage } from "../state/document";
import { clickObj, menuFor, togglePins, type GraphMenuFor } from "../graphs/targets";
import { graphsPointerMenu, menuObjs } from "./graphs-context";
import type { GraphsContextState } from "./graphs-menu";
import type { Menu } from "./types";

const page = (): GraphsPage => ({
  ...(newPage("graphs") as GraphsPage),
  editing: null,
  functions: [{ n: 1, text: "x^2", row: [] }],
  parametrics: [{ n: 1, x: "cos(t)", y: "sin(t)", xRow: [], yRow: [], tmin: 0, tmax: 6.28, tstep: 0.13 }],
  texts: [{ x: 1, y: 1, text: "hello" }],
});
const state: GraphsContextState = { axes: true, entryLine: false, grid: "none", table: false };
const menu = (m: GraphMenuFor, p = page()) => graphsPointerMenu(p, m, state, [], [["Blue", "#0000ff"]]);
/** Each item as the handheld lists it: its label, ~ when greyed, ▸ when it opens a submenu. */
const read = (m: Menu) => m.map((it) => `${it.action || it.items ? "" : "~"}${it.label}${it.items ? " ▸" : ""}`);
const subOf = (m: Menu, label: string) => m.find((it) => it.label === label)?.items ?? [];

// Each menu here was read off a real CX II CAS with the pointer over that kind of thing.
describe("Graphs ctrl menu by what the pointer is over", () => {
  it("over the axes", () => {
    const m = menu({ kind: "axes" });
    expect(read(m)).toEqual(["Recent ▸", "~Attributes", "Hide/Show ▸", "Window / Zoom ▸", "Pin", "Color ▸", "Conditions..."]);
    expect(read(subOf(m, "Hide/Show"))).toEqual(["Hide Axes", "~Hide Grid", "Show Dot Grid", "Show Lined Grid"]);
    expect(read(subOf(m, "Color"))).toEqual(["Line Color ▸", "~Fill Color", "~Text Color"]);
    expect(read(menu({ kind: "axes" }, { ...page(), pinAxes: true }))[4]).toBe("Unpin");
  });
  it("over an axis' end value or tick number", () => {
    const m = menu({ kind: "value", end: true, part: "axis:xmax" });
    expect(read(m)).toEqual(["Recent ▸", "~Attributes", "Hide", "~Delete", "~Store", "Variables ▸", "~Pin", "~Attach", "~Detach", "Conditions..."]);
    expect(read(subOf(m, "Variables"))).toEqual(["~Unlink", "~Link To:"]);
  });
  it("over an axis' name", () => {
    expect(read(menu({ kind: "axisName", part: "axis:y" }))).toEqual(["Recent ▸", "~Hide", "~Delete", "~Calculate", "~Convert to geometric", "~Pin", "~Attach", "~Detach", "Color ▸", "Conditions..."]);
  });
  it("over a function's graph, with Pin live, reading Unpin once it's pinned", () => {
    const m = menu({ kind: "fn", n: 1 });
    expect(read(m)).toEqual(["Recent ▸", "~Label", "Attributes", "Hide", "Delete", "Edit Relation", "Trace ▸", "Analyze Graph ▸", "Table ▸", "Pin", "Color ▸", "Conditions..."]);
    expect(read(menu({ kind: "fn", n: 1 }, togglePins(page(), [{ kind: "fn", n: 1 }])))[9]).toBe("Unpin");
  });
  it("over a parametric curve: no Analyze Graph, Trace All or Pin", () => {
    const m = menu({ kind: "par", n: 1 });
    expect(read(m)).toEqual(["Recent ▸", "~Label", "~Attributes", "Hide", "Delete", "Edit Relation", "Trace ▸", "~Analyze Graph", "Table ▸", "~Pin", "Color ▸", "Conditions..."]);
    expect(read(subOf(m, "Trace"))).toEqual(["Graph Trace", "~Trace All", "Trace Step...", "Path Plot", "Path Setup..."]);
    expect(read(subOf(m, "Table"))).toEqual(["Split-screen Table", "~Remove Table"]);
  });
  it("over a relation: Pin and Analyze Graph stay", () => {
    const m = menu({ kind: "rel", n: 1 });
    expect(read(m).slice(7, 10)).toEqual(["Analyze Graph ▸", "Table ▸", "Pin"]);
  });
  it("over a graph's label", () => {
    const m = menu({ kind: "label", of: { kind: "fn", n: 1 } });
    expect(read(m)).toEqual(["Recent ▸", "Hide", "Delete", "~Calculate", "~Convert to geometric", "Pin", "~Attach", "~Detach", "Color ▸", "Conditions..."]);
  });
  it("over a text: no Color", () => {
    const m = menu({ kind: "text", i: 0 });
    expect(read(m)).toEqual(["Recent ▸", "~Hide", "Delete", "Calculate", "~Convert to geometric", "Pin", "~Attach", "~Detach", "Conditions..."]);
  });
  it("over one of several selected objects", () => {
    const p = clickObj(clickObj(page(), { kind: "text", i: 0 }), { kind: "label", of: { kind: "fn", n: 1 } });
    const m = menu(menuFor(p, { kind: "text", i: 0 }), p);
    expect(read(m)).toEqual(["~Group", "Delete", "Pin", "Color ▸", "Conditions..."]);
    expect(read(subOf(m, "Color"))).toEqual(["Line Color ▸", "~Fill Color", "~Text Color"]);
  });
  it("over empty graph paper, Hide Selection once something is selected", () => {
    expect(read(menu({ kind: "page" }))).toEqual(["Recent ▸", "Hide/Show ▸", "Select ▸", "Window / Zoom ▸", "Text", "Delete all", "~Erase Geometry Trace", "Pin"]);
    const hs = (sel: boolean) => read(subOf(graphsPointerMenu(page(), { kind: "page" }, { ...state, selection: sel }, [], []), "Hide/Show"))[0];
    expect(hs(false)).toBe("~Hide Selection");
    expect(hs(true)).toBe("Hide Selection");
  });
  it("acts on the object under the pointer, or on every one selected", () => {
    expect(menuObjs({ kind: "fn", n: 1 })).toEqual([{ kind: "fn", n: 1 }]);
    expect(menuObjs({ kind: "multi", keys: ["f1", "text:0"] })).toEqual([{ kind: "fn", n: 1 }, { kind: "text", i: 0 }]);
    expect(menuObjs({ kind: "axes" })).toEqual([]);
  });
});
