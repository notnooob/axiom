// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { looksOff, type Menu, type MenuItem } from "../menus/types";
import { newPage, type GeometryPage, type GraphsPage } from "../state/document";
import { VIEW, withAnalyticWindow } from "./geometry-app";
import { geometryContextMenu, geometryMenu } from "./geometry-menu";

const page = (more: Partial<GeometryPage> = {}): GeometryPage => ({ kind: "geometry", id: 1, objects: [], ...more });

/** The item at a path of labels ("Trace", "Geometry Trace"). */
function at(menu: Menu, ...path: string[]): MenuItem {
  let items = menu;
  let found: MenuItem | undefined;
  for (const label of path) {
    found = items.find((i) => i.label.replace(/^✓ /, "") === label);
    if (!found) throw new Error(`no ${label} in ${items.map((i) => i.label).join(", ")}`);
    items = found.items ?? [];
  }
  return found!;
}
const greyed = (it: MenuItem) => looksOff(it);

describe("Geometry's menu, as the handheld greys it", () => {
  it("keeps Trace's items where they are: Path Plot's graphs greyed (not built), Path Setup greyed, Geometry Trace on", () => {
    const m = geometryMenu(page());
    expect(at(m, "Trace").items!.map((i) => i.label)).toEqual(["Path Plot", "Geometry Trace", "Erase Geometry Trace"]);
    expect(at(m, "Trace", "Path Plot").items!.map((i) => i.label)).toEqual(["Function", "Parametric", "Polar", "Path Setup..."]);
    expect(greyed(at(m, "Trace", "Path Plot", "Path Setup..."))).toBe(true);
    expect(greyed(at(m, "Trace", "Geometry Trace"))).toBe(false);
    expect(greyed(at(m, "Trace", "Erase Geometry Trace"))).toBe(true);
  });

  it("makes Geometry Trace a tool with nothing selected, and ticks it while it's on", () => {
    expect(at(geometryMenu(page()), "Trace", "Geometry Trace").action).toEqual({ kind: "app", id: "geoMode:trace" });
    expect(at(geometryMenu(page({ mode: { kind: "trace" } })), "Trace", "Geometry Trace").label).toBe("✓ Geometry Trace");
  });

  it("offers Erase Geometry Trace once something is traced", () => {
    expect(greyed(at(geometryMenu(page({ traced: ["A"] })), "Trace", "Erase Geometry Trace"))).toBe(false);
  });

  it("shows or hides the analytic window, the scale and the guides by what's showing", () => {
    const shown = geometryMenu(page({ analytic: true, hideScale: true, hideGuides: true }));
    expect(at(geometryMenu(page()), "View").items!.map((i) => i.label)).toEqual(["Graphing", "Plane Geometry", "3D Graphing", "Show Analytic Window", "Hide Scale", "Hide Object Selection Guides"]);
    expect(at(shown, "View").items!.map((i) => i.label)).toEqual(["Graphing", "Plane Geometry", "3D Graphing", "Hide Analytic Window", "Show Scale", "Show Object Selection Guides"]);
  });
});

describe("Geometry's ctrl menu on blank paper", () => {
  it("is the handheld's eight items, Erase Geometry Trace greyed until something's traced", () => {
    const m = geometryContextMenu(page());
    expect(m.map((i) => i.label)).toEqual(["Recent", "Hide/Show", "Select", "Window / Zoom", "Text", "Delete all", "Erase Geometry Trace", "Pin"]);
    expect(greyed(at(m, "Erase Geometry Trace"))).toBe(true);
  });
});

// The ctrl menu is for what the pointer is over (each checked on a real CX II CAS).
describe("Geometry's ctrl menu by pointer", () => {
  const objects: GeometryPage["objects"] = [
    { id: "A", kind: "point", x: 0, y: 0, label: "A" },
    { id: "B", kind: "point", x: 4, y: 0 },
    { id: "C", kind: "point", x: 1, y: 3 },
    { id: "s1", kind: "segment", a: "A", b: "B" },
    { id: "l1", kind: "line", a: "B", b: "C" },
    { id: "c1", kind: "circle", centre: "A", through: "B" },
    { id: "poly1", kind: "polygon", pts: ["A", "B", "C"] },
    { id: "M", kind: "midpoint", of: ["A", "B"] },
    { id: "img", kind: "transform", op: "symmetry", of: "C", by: ["A"] },
    { id: "m1", kind: "measure", what: "length", of: ["s1"] },
  ];
  const geo = (more: Partial<GeometryPage> = {}) => page({ objects, texts: [{ x: 1, y: 1, text: "hi" }], ...more });
  const labels = (m: Menu) => m.map((i) => i.label.replace(/^✓ /, ""));
  const OBJECT = ["Recent", "Label", "Attributes", "Hide", "Delete", "Redefine", "Coordinates and Equations", "Measurement", "Geometry Trace", "Pin", "Color", "Conditions..."];

  it("over an object, is that object's menu whatever is selected; over blank paper, the page's", () => {
    expect(labels(geometryContextMenu(geo({ sel: "A" }), [], [], { obj: "s1" }))).toEqual(OBJECT);
    expect(greyed(at(geometryContextMenu(geo(), [], [], { obj: "s1" }), "Measurement", "Length"))).toBe(false);
    expect(greyed(at(geometryContextMenu(geo(), [], [], { obj: "l1" }), "Measurement", "Length"))).toBe(true);
    expect(greyed(at(geometryContextMenu(geo(), [], [], { obj: "c1" }), "Color", "Fill Color"))).toBe(false);
    expect(labels(geometryContextMenu(geo({ sel: "A" }), [], [], { none: true }))).toEqual(["Recent", "Hide/Show", "Select", "Window / Zoom", "Text", "Delete all", "Erase Geometry Trace", "Pin"]);
  });

  it("greys Pin on what's built from other objects, and Redefine on all but a free point", () => {
    expect(greyed(at(geometryContextMenu(geo(), [], [], { obj: "A" }), "Pin"))).toBe(false);
    expect(greyed(at(geometryContextMenu(geo(), [], [], { obj: "M" }), "Pin"))).toBe(true);
    expect(greyed(at(geometryContextMenu(geo(), [], [], { obj: "img" }), "Pin"))).toBe(true);
    expect(greyed(at(geometryContextMenu(geo(), [], [], { obj: "s1" }), "Redefine"))).toBe(true);
  });

  it("over a measurement, has Attach greyed until it's moved and Detach greyed", () => {
    const m = geometryContextMenu(geo(), [], [], { obj: "m1" });
    expect(labels(m)).toEqual(["Recent", "Attributes", "Hide", "Delete", "Store", "Variables", "Pin", "Attach", "Detach", "Conditions..."]);
    expect([greyed(at(m, "Attach")), greyed(at(m, "Detach"))]).toEqual([true, true]);
    const moved = geo({ objects: objects.map((o) => (o.id === "m1" ? { ...o, at: { x: 2, y: 2 } } : o)) });
    expect(greyed(at(geometryContextMenu(moved, [], [], { obj: "m1" }), "Attach"))).toBe(false);
  });

  it("over a text or a label, has their own menus", () => {
    const text = geometryContextMenu(geo(), [], [], { text: 0 });
    expect(labels(text)).toEqual(["Recent", "Hide", "Delete", "Calculate", "Convert to analytic", "Pin", "Attach", "Detach", "Conditions..."]);
    expect(at(text, "Delete").action).toEqual({ kind: "app", id: "geoTextDelete:0" });
    expect(at(text, "Calculate").action).toEqual({ kind: "app", id: "geoTextCalc:0" });
    const label = geometryContextMenu(geo({ sel: "A" }), [], [], { label: "A" });
    expect(labels(label)).toEqual(["Recent", "Hide", "Delete", "Calculate", "Convert to geometric", "Pin", "Attach", "Detach", "Conditions..."]);
    expect([greyed(at(label, "Delete")), greyed(at(label, "Calculate")), greyed(at(label, "Convert to geometric"))]).toEqual([false, true, true]);
  });

  it("with several selected and the pointer on one of them, is the menu for all of them", () => {
    const m = geometryContextMenu(geo({ multi: ["poly1", "s1"] }), [], [], { obj: "s1" });
    expect(labels(m)).toEqual(["Group", "Delete", "Pin", "Color", "Conditions..."]);
    expect(greyed(at(m, "Group"))).toBe(true);
    expect(greyed(at(m, "Color", "Fill Color"))).toBe(false);
    expect(greyed(at(m, "Color", "Text Color"))).toBe(true);
    // On something not selected, that thing's own menu; on blank paper, the page's with Hide Selection.
    expect(labels(geometryContextMenu(geo({ multi: ["poly1", "s1"] }), [], [], { obj: "c1" }))).toEqual(OBJECT);
    expect(greyed(at(geometryContextMenu(geo({ multi: ["poly1", "s1"] }), [], [], { none: true }), "Hide/Show", "Hide Selection"))).toBe(false);
  });
});

describe("View ▸ Show Analytic Window", () => {
  it("makes the page Graphs in Plane Geometry, entry line open, with Window Settings' range and the construction kept", () => {
    const geo = page({ objects: [{ id: "A", kind: "point", x: 1, y: 2 }], window: { xmin: -10, xmax: 30, ymin: -5, ymax: 5, xscl: 1, yscl: 1 }, gsettings: { grid: "line" }, texts: [{ x: 0, y: 0, text: "hi" }] });
    const g = withAnalyticWindow(geo, newPage("graphs") as GraphsPage);
    expect(g).toMatchObject({ kind: "graphs", id: 1, view: "plane", hideAnalytic: false, editing: 1, grid: "line", window: { xmin: -10, xmax: 30 }, texts: [{ text: "hi" }] });
    // What was drawn is on the plane, which the graph is laid over; its text is held by its top there, not its baseline.
    expect(g.geo?.objects).toEqual(geo.objects.map((o) => ({ ...o, plane: true })));
    expect(g.plane).toEqual({ x: 0, y: 0, w: 32 });
    expect(g.texts).toEqual([{ x: 0, y: 1.64, text: "hi", plane: true }]);
  });
});

describe("a new page's plane", () => {
  it("is 32 cm across, 10 of the handheld's pixels to the centimetre", () => {
    expect(VIEW).toEqual({ x: 0, y: 0, w: 32 });
  });
});
