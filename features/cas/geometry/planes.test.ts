// SPDX-License-Identifier: GPL-3.0-or-later
/** A Graphs page's two surfaces: its graph, and the plane Plane Geometry shows (all as checked on a real CX II CAS unless a test says). */
import { describe, expect, it } from "vitest";
import { newPage, shownWindow, showsPlane, withPlanes, type CasDocument, type GraphsPage } from "../state/document";
import { recordStep, undoStep, type UndoStacks } from "../state/undo";
import { framedWindow } from "../graphs/model";
import { addSpec, click, describe as described, letterNewPoints, offPlane, planeFigures, redefinePoint, resolve, type GeoObj } from "./model";
import { writtenOn } from "./geometry-app";

/** A segment on the graph, G to H, and one on the plane, P to Q, each with its length. */
const both: GeoObj[] = [
  { id: "G", kind: "point", x: 0, y: 0 },
  { id: "H", kind: "point", x: 3, y: 4 },
  { id: "g", kind: "segment", a: "G", b: "H" },
  { id: "gl", kind: "measure", what: "length", of: ["g"] },
  { id: "P", kind: "point", x: 0, y: 0, plane: true },
  { id: "Q", kind: "point", x: 6, y: 8, plane: true },
  { id: "p", kind: "segment", a: "P", b: "Q" },
  { id: "pl", kind: "measure", what: "length", of: ["p"], plane: true },
];
const graph = (more: Partial<GraphsPage> = {}): GraphsPage => ({ ...(newPage("graphs") as GraphsPage), ...more });
const hidden = { view: "plane", hideAnalytic: true } as const;

describe("a graph's plane", () => {
  it("measures in cm and the Geometry Angle, the graph in u and the Graphing Angle", () => {
    const corner: GeoObj[] = [
      ...both,
      { id: "R", kind: "point", x: -8, y: 6, plane: true },
      { id: "a", kind: "measure", what: "angle", of: ["Q", "P", "R"], plane: true },
      { id: "I", kind: "point", x: -4, y: 3 },
      { id: "b", kind: "measure", what: "angle", of: ["H", "G", "I"] },
      // Calculate reads both.
      { id: "k", kind: "calc", expr: "a+b", vars: { a: "gl", b: "pl" }, at: { x: 0, y: 0 }, plane: true },
    ];
    // A unit up drawn twice as tall as one across changes nothing on either.
    const s = resolve(corner, { angle: "rad", geoAngle: "deg", unit: "u", aspect: 2 });
    const said = (id: string) => (s.get(id) as { text: string }).text;
    expect(["gl", "pl", "a", "b", "k"].map(said)).toEqual(["5 u", "10 cm", "90°", "1.571 rad", "15"]);
    expect([...planeFigures(corner)]).toEqual(["P", "Q", "p", "pl", "R", "a", "k"]);
  });

  it("is all Plane Geometry shows: not the graph's figures, nor words made in Graphing", () => {
    const words: GeoObj[] = [
      { id: "made", kind: "measure", what: "slope", of: ["p"] },
      { id: "reads", kind: "calc", expr: "2a", vars: { a: "made" }, at: { x: 0, y: 0 }, plane: true },
    ];
    expect([...offPlane([...both, ...words])]).toEqual(["G", "H", "g", "gl", "made", "reads"]);
    // One made in Plane Geometry is the plane's.
    expect(writtenOn(both, [...both, words[0]!], true).at(-1)).toMatchObject({ id: "made", plane: true });
    expect(writtenOn(both, [...both, words[0]!], false).at(-1)).toEqual(words[0]);
  });

  it("isn't joined to the graph by a tool, by Redefine or by the assistant", () => {
    const on = { on: true, at: { x: 5, y: 5 } };
    const off = { on: false, at: { x: 5, y: 5 } };
    expect(click(both, "segment", ["G"], "P", { x: 0, y: 0 }, null, on)).toBeNull();
    expect(click(both, "segment", ["P"], null, { x: 2, y: 2 }, null, off)).toBeNull();
    // A new point goes on what's there, in its own units.
    expect(click(both, "point", [], null, { x: 2, y: 2 }, null, on)?.objs.at(-1)).toMatchObject({ x: 5, y: 5, plane: true });
    expect(click(both, "point", [], null, { x: 2, y: 2 }, null, off)?.objs.at(-1)).toEqual({ id: expect.any(String), kind: "point", x: 2, y: 2 });
    // A line's second click on empty paper goes on the first one's surface, whatever is there.
    expect(click(both, "line", ["P"], null, { x: 2, y: 2 }, null, off)?.objs.find((o) => !both.includes(o) && o.kind === "point")).toMatchObject({ x: 5, y: 5, plane: true });
    // Dropped on the plane's segment, a point of the graph stays free.
    expect(redefinePoint(both, "H", "p", { x: 1, y: 1 }).find((o) => o.id === "H")).toEqual({ id: "H", kind: "point", x: 1, y: 1 });
    expect(addSpec(both, { type: "segment", points: ["G", "Q"] })).toEqual({ error: "Q is on the plane and G on the graph, and nothing joins the two" });
    const made = addSpec(both, { type: "point", name: "T", x: 1, y: 2 }, true);
    expect("objs" in made && made.objs.at(-1)).toMatchObject({ id: "T", x: 1, y: 2, plane: true });
    const measured = addSpec(both, { type: "length", of: ["p"] }, true);
    expect("objs" in measured && described(measured.objs).at(-1)).toMatchObject({ shown: "10 cm", onPlane: true });
  });

  it("has a view of its own, and the analytic window's ticks fit its frame", () => {
    const page = graph({ ...hidden, plane: { x: 3, y: 0, w: 30 } });
    expect(showsPlane(page)).toBe(true);
    expect(shownWindow(page)).toMatchObject({ xmin: -12, xmax: 18, ymin: -10, ymax: 10 });
    expect(shownWindow({ ...page, view: undefined })).toBe(page.window);
    expect(shownWindow({ ...page, hideAnalytic: false })).toBe(page.window);
    const w = framedWindow({ xmin: -10, xmax: 10, ymin: -6.67, ymax: 6.67, xscl: 1, yscl: 1 }, { w: 9.6, h: 7.1 });
    expect([w.xscl, w.yscl]).toEqual([2, 2]);
  });
});

describe("a document from before the plane was apart", () => {
  const doc = (p: GraphsPage): CasDocument => ({ title: "t", active: 0, pages: [p] });
  const drawn = both.slice(0, 4);
  const window = { ...graph().window, xmin: -4, xmax: 12, ymin: -5, ymax: 6 };

  it("saved in Plane Geometry, its drawings are the plane's, where they were", () => {
    const page = withPlanes(doc(graph({ ...hidden, window, geo: { objects: drawn, tool: null, sel: null }, texts: [{ x: 1, y: 1, text: "hi" }] }))).pages[0] as GraphsPage;
    expect(page.plane).toEqual({ x: 4, y: 0.5, w: 16 });
    expect(offPlane(page.geo!.objects).size).toBe(0);
    expect(page.geo!.objects[1]).toEqual({ ...drawn[1], plane: true });
    expect(page.texts).toEqual([{ x: 1, y: 1, text: "hi", plane: true }]);
    // Once is enough.
    const again = doc(page);
    expect(withPlanes(again)).toBe(again);
  });

  it("saved in Graphing, it's as it was", () => {
    const d = doc(graph({ window, geo: { objects: drawn, tool: null, sel: null } }));
    expect(withPlanes(d)).toBe(d);
  });
});

describe("undo on a Graphs page", () => {
  const doc = (p: GraphsPage): CasDocument => ({ title: "t", active: 0, pages: [p] });
  const at = (x: number) => [{ id: "A", kind: "point" as const, x, y: 0 }];
  const geo = (objects: GeoObj[]) => ({ objects, tool: null, sel: null });

  it("takes back a drawing, a drag and a change of view, each a step, and redo puts them back", () => {
    const all = new Map<number, UndoStacks>();
    const start = graph();
    const last = geo(at(2));
    const pages = [start, { ...start, geo: geo(at(0)) }, { ...start, geo: geo(at(1)) }, { ...start, geo: last }, { ...start, ...hidden, editing: null, geo: last }];
    for (let i = 1; i < pages.length; i++) {
      // Twice, as React's StrictMode runs an updater.
      recordStep(all, pages[i - 1]!, pages[i]!, false);
      recordStep(all, pages[i - 1]!, pages[i]!, false);
    }
    const page = (d: CasDocument) => d.pages[0] as GraphsPage;
    const graphing = undoStep(doc(pages[4]!), true, all);
    expect([page(graphing).view, page(graphing).editing, page(graphing).geo?.objects]).toEqual([undefined, 1, at(2)]);
    const undragged = undoStep(graphing, true, all);
    expect(page(undragged).geo?.objects).toEqual(at(0));
    const empty = undoStep(undragged, true, all);
    expect(page(empty).geo?.objects ?? []).toEqual([]);
    const redone = [1, 2, 3].reduce((d) => undoStep(d, false, all), empty);
    expect(page(redone)).toMatchObject({ view: "plane", hideAnalytic: true, geo: { objects: at(2) } });
  });

  it("takes a segment away with the points made for it, on a graph and on a Geometry page", () => {
    const seg: GeoObj[] = [...at(0), { id: "B", kind: "point", x: 5, y: 5 }, { id: "s", kind: "segment", a: "A", b: "B" }];
    const more: GeoObj[] = [...seg, { id: "C", kind: "point", x: 1, y: 1 }];
    const shown = (objects: GeoObj[], picked: string[]) => ({ objects, tool: { kind: "segment" as const, picked }, sel: null });
    const steps = [shown([], []), shown(at(0), ["A"]), shown(seg, []), shown(more, ["C"])];
    const start = graph();
    const graphs = steps.map((geo) => ({ ...start, geo }));
    const pages = steps.map((s) => ({ kind: "geometry" as const, id: 9, ...s }));
    for (const run of [graphs, pages]) {
      const all = new Map<number, UndoStacks>();
      for (let i = 1; i < run.length; i++) for (const _ of [1, 2]) recordStep(all, run[i - 1]!, run[i]!, false);
      const objects = (d: CasDocument) => ((p) => (p.kind === "graphs" ? p.geo?.objects : p.kind === "geometry" ? p.objects : undefined))(d.pages[0]!);
      const one = undoStep({ title: "t", active: 0, pages: [run[3]!] }, true, all);
      expect(objects(one)).toEqual(seg);
      expect(objects(undoStep(one, true, all))).toEqual([]);
    }
  });

  it("takes back a mark after another line of the entry line is opened", () => {
    const all = new Map<number, UndoStacks>();
    const start = graph();
    const marked: GraphsPage = { ...start, marks: [{ kind: "slope", fn: 1, x: 1, y: 1, value: 2 }] };
    const opened: GraphsPage = { ...marked, editing: 2, edit: { ...marked.edit } };
    recordStep(all, start, marked, false);
    recordStep(all, marked, opened, false);
    expect(undoStep(doc(opened), true, all).pages[0]).toEqual({ ...opened, marks: [], selected: undefined });
  });

  it("stops at a function entered, which is in the engine", () => {
    const all = new Map<number, UndoStacks>();
    const drawn = graph({ geo: geo(at(0)) });
    recordStep(all, graph(), drawn, false);
    const entered = { ...drawn, functions: [{ n: 1, text: "x", row: [] }] };
    recordStep(all, drawn, entered, false);
    expect(undoStep(doc(entered), true, all)).toEqual(doc(entered));
  });

  it("gives back the Geometry page that View ▸ Graphing made a graph of", () => {
    const all = new Map<number, UndoStacks>();
    const before = { ...newPage("geometry"), id: 5 };
    const after = graph({ id: 5 });
    recordStep(all, before, after, false);
    const back = undoStep(doc(after), true, all);
    expect(back.pages[0]).toBe(before);
    expect(undoStep(back, false, all).pages[0]).toBe(after);
  });
});

describe("Automatically label points", () => {
  it("gives each new point the first letter no label has, on either surface, and an image its original's", () => {
    const point = (id: string, label?: string, plane?: true): GeoObj => ({ id, kind: "point", x: 0, y: 0, ...(label ? { label } : {}), ...(plane ? { plane } : {}) });
    const labels = (before: GeoObj[], more: GeoObj[], auto = true) => letterNewPoints(before, [...before, ...more], auto).slice(before.length).map((o) => o.label);
    // Unnamed points don't take a letter, and one freed by a deletion is used again.
    expect(labels([point("A"), point("B"), point("C", "B", true)], [point("D"), point("E"), point("F")])).toEqual(["A", "C", "D"]);
    const alphabet = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((c) => point(`p${c}`, c));
    expect(labels(alphabet, [point("x"), point("y")])).toEqual(["A₁", "B₁"]);
    const image: GeoObj = { id: "I", kind: "transform", op: "symmetry", of: "P", by: ["O"] };
    const plain: GeoObj = { id: "J", kind: "transform", op: "symmetry", of: "O", by: ["P"] };
    for (const auto of [true, false]) expect(labels([point("O"), point("P", "Q")], [image, plain], auto)).toEqual(["Q'", undefined]);
    expect(labels([], [point("A")], false)).toEqual([undefined]);
  });
});
