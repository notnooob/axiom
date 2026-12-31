// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { Key } from "../keys";
import { newPage, type GraphsPage } from "../state/document";
import { familySizes, graphName, graphText } from "./family";
import { deY, graphKey, graphTableKey, openParametric, openPolar, openPSurface, openScatter, PLOT_PARAMS, startTool, traceMove } from "./graph-keys";
import { parNames, STANDARD } from "./model";

const graphs = () => newPage("graphs") as GraphsPage;
const graphed = (): GraphsPage => ({ ...graphs(), functions: [{ n: 1, text: "x^2" } as GraphsPage["functions"][number]], editing: null });

describe("Graphs keys", () => {
  it("a new page opens f1's entry line on the standard window", () => {
    expect(graphs().editing).toBe(1);
    expect(graphs().window).toEqual(STANDARD);
  });
  it("enter defines what was typed as f1 and closes the entry line", () => {
    const keys: Key[] = [{ k: "char", c: "x" }, { k: "char", c: "^" }, { k: "char", c: "2" }, { k: "enter" }];
    let r: ReturnType<typeof graphKey> = { page: graphs(), effect: null };
    for (const k of keys) r = graphKey(r.page, k);
    expect(r.effect).toEqual({ define: { n: 1, text: "x^(2)" } });
    expect(r.page.editing).toBeNull();
  });
  it("ctrl+T toggles the table once something is graphed, and does nothing before", () => {
    const g = graphed();
    expect(graphKey(g, { k: "table" }).page.table).toBe(!g.table);
    expect(graphKey(graphs(), { k: "table" }).page.table).toBe(false);
  });
});

describe("3D parametric entry", () => {
  const typed = (keys: Key[]) => {
    let r: ReturnType<typeof graphKey> = { page: openPSurface({ ...graphs(), view: "3d" }), effect: null };
    for (const k of keys) r = graphKey(r.page, k);
    return r;
  };
  it("tab moves from xp to yp to zp, and enter plots all three over the default t and u ranges", () => {
    const r = typed([{ k: "char", c: "t" }, { k: "tab" }, { k: "char", c: "u" }, { k: "tab" }, { k: "char", c: "1" }, { k: "enter" }]);
    expect(r.effect).toEqual({ psurface: { n: 1, texts: ["t", "u", "1"], range: PLOT_PARAMS } });
    expect(r.page.editing).toBeNull();
  });
  it("the … button after zp takes no typing, and enter on it asks for 3D Plot Parameters", () => {
    const r = typed([{ k: "tab" }, { k: "tab" }, { k: "tab" }, { k: "char", c: "t" }, { k: "enter" }]);
    expect(r.effect).toEqual({ plotParams: true });
    expect(r.page.parDraft?.rows).toEqual([[], [], [], []]);
  });
});

describe("Graph Trace stops", () => {
  const stops = [{ x: 2, label: "zero" as const }];
  it("stops at a zero it would step over, then goes back to its own steps", () => {
    const at = traceMove({ x: 1.8, stops }, 1, 0.3);
    expect(at.x).toBe(2);
    expect(traceMove({ ...at, stops }, 1, 0.3).x).toBeCloseTo(2.1);
    expect(traceMove({ ...at, stops }, -1, 0.3).x).toBeCloseTo(1.8);
  });
  it("lands on a stop that sits on a step without stopping twice", () => {
    const at = traceMove({ x: -0.3, stops: [{ x: 0, label: "y-intercept" }] }, 1, 0.3);
    expect(at).toEqual({ x: 0, off: undefined });
  });
});

describe("Split-screen table", () => {
  it("takes the keys when Ctrl+T opens it, with a column for each function, and forgets it when it closes", () => {
    const open = graphKey(graphed(), { k: "table" }).page;
    expect(open.tableFocus).toBe(true);
    expect(open.tableState?.cols).toEqual(["f1"]);
    expect(graphKey(open, { k: "table" }).page).toMatchObject({ table: false, tableFocus: false, tableState: undefined });
  });
  it("moves the cursor with the arrows while it has the keys, scrolling at the top, and leaves the graph alone", () => {
    const open = graphKey(graphed(), { k: "table" }).page;
    const up = graphKey(open, { k: "up" }).page;
    expect(up.tableState?.start).toBe(-1);
    expect(graphKey(open, { k: "down" }).page.tableState?.row).toBe(1);
    expect(graphKey(open, { k: "char", c: "x" }).page).toBe(open);
    expect(graphKey(open, { k: "esc" }).page.tableFocus).toBe(false);
  });
  it("closes the picker with esc before handing the keys back", () => {
    const open = graphKey(graphed(), { k: "table" }).page;
    const picking = graphTableKey(open, { k: "right" }).page;
    expect(picking.tableState?.pick).toBe(0);
    const closed = graphTableKey(picking, { k: "esc" }).page;
    expect([closed.tableState?.pick, closed.tableFocus]).toEqual([undefined, true]);
  });
});

describe("Scatter plot entry", () => {
  it("takes the x list, then the y list, and plots s1 on enter", () => {
    let p = openScatter(graphs());
    expect(p).toMatchObject({ editing: 1, entryKind: "scatter" });
    for (const k of [{ k: "char", c: "a" }, { k: "tab" }, { k: "char", c: "b" }] as Key[]) p = graphKey(p, k).page;
    const r = graphKey(p, { k: "enter" });
    expect(r.effect).toEqual({ scatter: { n: 1, texts: ["a", "b"] } });
    expect(r.page.editing).toBeNull();
  });
  it("plots nothing until both lists are named", () => {
    const p = graphKey(openScatter(graphs()), { k: "char", c: "a" }).page;
    expect(graphKey(p, { k: "enter" }).effect).toBeNull();
  });
});

describe("parametric and polar curves", () => {
  // As the handheld numbers them: r1 beside x1 (checked on a real CX II CAS).
  const curve = (n: number, polar?: boolean) => ({ n, x: "t", y: polar ? "" : "t", xRow: [], yRow: [], tmin: 0, tmax: 1, tstep: 0.1, ...(polar ? { polar } : {}) });
  it("numbers polar curves apart from parametric ones", () => {
    const p = { ...graphs(), parametrics: [curve(1), curve(2)] };
    expect(openPolar(p).editing).toBe(1);
    expect(openParametric(p).editing).toBe(3);
    const both = { ...p, parametrics: [curve(1), curve(1, true)] };
    expect(openPolar(both).editing).toBe(2);
    // Editing r1 opens r1, not x1.
    expect(openPolar(both, false, 1).parDraft?.polar).toBe(true);
    expect(openParametric(both, false, 1).parDraft?.polar).toBeUndefined();
    // A polar curve has no y, so it leaves y1 to a Diff Eq.
    expect(deY({ ...graphs(), parametrics: [curve(1, true)] }, 1)).toBe(1);
  });
  it("gives x1 and r1 engine names of their own", () => {
    expect(parNames(3, 1)).not.toEqual(parNames(3, 1, true));
  });
});

describe("an eccentricity being put on the graph", () => {
  const value = { kind: "value" as const, rel: 1, value: 0.5, title: "eccentricity", at: [-7, 5] as [number, number] };
  const page = { ...graphs(), editing: null, marks: [value], placing: true };
  it("moves with the arrows, and Enter leaves it there", () => {
    let p: GraphsPage = page;
    for (const k of ["right", "right", "down"] as const) p = graphKey(p, { k }).page;
    expect(p.marks).toEqual([{ ...value, at: [-6, expect.closeTo(5 - 40 / 90)] }]);
    p = graphKey(p, { k: "enter" }).page;
    expect(p.placing).toBeUndefined();
    expect(graphKey(p, { k: "right" }).page.marks).toBe(p.marks);
  });
  it("stays where it is once anything else is begun", () => {
    expect(graphKey({ ...page, zoomBox: { x: 0, y: 0 } }, { k: "right" }).page.marks).toBe(page.marks);
    expect(graphKey({ ...page, editing: 1 }, { k: "right" }).page.marks).toBe(page.marks);
  });
});

describe("a family of graphs", () => {
  it("is asked about, traced and analysed one graph at a time", () => {
    const page = { ...graphs(), functions: [{ n: 1, text: "{1,2,3}*x", row: [] }] };
    const tool = startTool(page, "analyzeZero");
    expect(tool.tool).toMatchObject({ kind: "bounds", stage: "graph", fn: 1.001 });
    expect(graphKey(tool, { k: "down" }).page.tool).toMatchObject({ fn: 1.002 });
    expect(graphKey(tool, { k: "up" }).page.tool).toMatchObject({ fn: 1.003 });
    expect([1, 1.002, 12.013].map(graphName)).toEqual(["f1", "f1_2", "f12_13"]);
  });
  it("is known by what was drawn where the list is only named", () => {
    const page = { ...graphs(), functions: [{ n: 1, text: "a*x", row: [] }, { n: 2, text: "{1,2}*x", row: [] }, { n: 3, text: "x", row: [] }] };
    expect(startTool(page, "analyzeZero").tool).toMatchObject({ fn: 1 });
    const families = familySizes(page, [{ n: 1.001 }, { n: 1.002 }, { n: 2.001 }, { n: 2.002 }, { n: 3 }]);
    expect(families).toEqual({ 1: 2 });
    const drawn = { ...page, families };
    const tool = startTool(drawn, "analyzeZero");
    expect(tool.tool).toMatchObject({ fn: 1.001 });
    expect(graphKey(tool, { k: "down" }).page.tool).toMatchObject({ fn: 1.002 });
    expect(graphText(drawn, 1.002)).toBe("(a*x)[2]");
    // One hidden, so not drawn, keeps its count; one drawn as a single graph has none.
    expect(familySizes(drawn, [{ n: 3 }])).toEqual({ 1: 2 });
    expect(familySizes(drawn, [{ n: 1 }])).toBeUndefined();
  });
});

describe("dy/dx", () => {
  it("leaves the slope where the point is on enter, and ends", () => {
    const page = { ...graphs(), functions: [{ n: 1, text: "x^2", row: [] }] };
    const tool = startTool(page, "analyzeDydx");
    expect(tool.tool).toEqual({ kind: "dydx", fn: 1, x: 0 });
    const moved = graphKey({ ...tool, tool: { kind: "dydx", fn: 1, x: 2 } }, { k: "enter" });
    expect(moved.effect).toEqual({ slope: { fn: 1, x: 2 } });
    expect(moved.page.tool).toBeNull();
  });
});
