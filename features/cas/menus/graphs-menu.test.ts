// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { graphsMenu, type GraphsMenuState } from "./graphs-menu";
import { looksOff, type Menu, type MenuItem } from "./types";

const base: GraphsMenuState = { axes: true, entryLine: true, grid: "none", table: false };
const labels = (m: Menu) => m.map((it) => it.label);
const at = (m: Menu, ...path: string[]): MenuItem | undefined => {
  let item: MenuItem | undefined;
  let list: Menu | undefined = m;
  for (const p of path) {
    item = list?.find((it) => it.label === p);
    list = item?.items;
  }
  return item;
};

describe("Graphs menu", () => {
  it("greys Hide Axes End Values once the axes are hidden, as the handheld does", () => {
    expect(looksOff(at(graphsMenu(base), "View", "Hide Axes End Values")!)).toBe(false);
    expect(looksOff(at(graphsMenu({ ...base, axes: false }), "View", "Hide Axes End Values")!)).toBe(true);
  });

  it("greys Table until a function is graphed", () => {
    expect(looksOff(at(graphsMenu({ ...base, functions: false }), "Table")!)).toBe(true);
    expect(looksOff(at(graphsMenu({ ...base, functions: true }), "Table")!)).toBe(false);
  });

  it("shows Point by Coordinates under Geometry ▸ Points & Lines in the Graphing view", () => {
    expect(labels(at(graphsMenu(base), "Geometry", "Points & Lines")!.items!)).toContain("Point by Coordinates");
  });

  it("is the Geometry app's menu in the Plane Geometry view", () => {
    const m = graphsMenu({ ...base, view: "plane", axes: false });
    expect(labels(m)).toEqual(["Actions", "View", "Trace", "Points & Lines", "Shapes", "Measurement", "Construction", "Transformation", "Settings..."]);
    // Actions has no Coordinates and Equations there; Calculate is 8.
    expect(at(m, "Actions")!.items![7]!.label).toBe("Calculate");
    expect(labels(at(m, "Points & Lines")!.items!)).not.toContain("Point by Coordinates");
    expect(looksOff(at(m, "View", "Plane Geometry")!)).toBe(true);
    expect(looksOff(at(m, "View", "Graphing")!)).toBe(false);
    expect(looksOff(at(m, "Trace", "Path Plot", "Path Setup...")!)).toBe(true);
  });

  it("is Graphs' menu again in Plane Geometry once the analytic window is shown", () => {
    const m = graphsMenu({ ...base, view: "plane", hideAnalytic: false });
    expect(labels(m)).toContain("Graph Entry/Edit");
    expect(looksOff(at(m, "View", "Plane Geometry")!)).toBe(true);
    expect(looksOff(at(m, "View", "Hide Analytic Window")!)).toBe(false);
    expect(looksOff(at(m, "View", "Graphing")!)).toBe(false);
  });

  it("has 3D Graphing's own six submenus in that view", () => {
    const m = graphsMenu({ ...base, view: "3d" });
    expect(labels(m)).toEqual(["Actions", "View", "3D Graph Entry/Edit", "Range/Zoom", "Trace", "Settings..."]);
    expect(labels(at(m, "3D Graph Entry/Edit")!.items!)).toEqual(["Function", "Parametric"]);
    expect(looksOff(at(m, "View", "3D Graphing")!)).toBe(true);
    expect(looksOff(at(m, "View", "Graphing")!)).toBe(false);
  });
});

describe("Graphs menu with the split-screen table", () => {
  it("is the table's own menu while the table has the keys, as the handheld's", () => {
    const m = graphsMenu({ ...base, table: true, tableFocus: true });
    expect(labels(m)).toEqual(["Actions", "Table"]);
    expect(labels(at(m, "Actions", "Resize")!.items!)).toEqual(["Resize Column Width", "Maximize Column Width", "Minimize Column Width", "Auto-size"]);
    expect(labels(at(m, "Table")!.items!)).toEqual(["Remove Table", "Delete Column", "Choose...", "Edit Expression", "Edit Table Settings..."]);
    expect(looksOff(at(m, "Table", "Remove Table")!)).toBe(false);
  });

  it("is the graph's menu again once the graph has the keys", () => {
    expect(labels(graphsMenu({ ...base, table: true, tableFocus: false }))[0]).toBe("Actions");
    expect(labels(graphsMenu({ ...base, table: true, tableFocus: false }))).toHaveLength(9);
  });
});
