// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { newPage, type GraphsPage } from "../state/document";
import { graphKey, movePointer } from "./graph-keys";
import { canPin, clickObj, colourObjs, deleteObjs, hideObj, isPinned, labelHidden, menuFor, nearCurve, objKey, objOf, onAxes, pickedObjs, pinsAll, showLabel, targetTip, togglePins, traceOn, type GraphObj } from "./targets";

const page = (): GraphsPage => ({
  ...(newPage("graphs") as GraphsPage),
  editing: null,
  functions: [
    { n: 1, text: "x^2", row: [] },
    { n: 2, text: "x+1", row: [] },
  ],
  relations: [{ n: 1, text: "x+y=12", row: [], op: "=" }],
  parametrics: [
    { n: 1, x: "cos(t)", y: "sin(t)", xRow: [], yRow: [], tmin: 0, tmax: 6.28, tstep: 0.13 },
    { n: 1, x: "2", y: "", xRow: [], yRow: [], tmin: 0, tmax: 6.28, tstep: 0.13, polar: true },
  ],
  texts: [
    { x: 1, y: 1, text: "a" },
    { x: 2, y: 2, text: "b" },
    { x: 3, y: 3, text: "c" },
  ],
});
const f1: GraphObj = { kind: "fn", n: 1 };
const x1: GraphObj = { kind: "par", n: 1 };
const label: GraphObj = { kind: "label", of: { kind: "par", n: 1, polar: true } };

describe("Graphs objects' keys", () => {
  it("name each kind of object and read back", () => {
    const all: GraphObj[] = [f1, { kind: "rel", n: 2 }, x1, { kind: "par", n: 3, polar: true }, label, { kind: "text", i: 4 }];
    expect(all.map(objKey)).toEqual(["f1", "rel2", "x1", "r3", "label:r1", "text:4"]);
    expect(all.map(objKey).map(objOf)).toEqual(all);
    expect(objOf("label:text:1")).toBeNull();
    expect(objOf("zz")).toBeNull();
  });
});

describe("Pin", () => {
  it("pins a graph, a label or a text, and unpins it again", () => {
    const p = togglePins(page(), [f1]);
    expect(isPinned(p, f1)).toBe(true);
    expect(p.pinned).toEqual(["f1"]);
    expect(togglePins(p, [f1]).pinned).toBeUndefined();
  });
  it("can't pin a parametric or polar curve, as the handheld greys it", () => {
    expect(canPin(x1)).toBe(false);
    const p = page();
    expect(togglePins(p, [x1])).toBe(p);
  });
  it("pins every selected object, or unpins them once they all are", () => {
    const objs: GraphObj[] = [f1, { kind: "text", i: 0 }, x1];
    const p = togglePins(togglePins(page(), [f1]), objs);
    expect(p.pinned).toEqual(["f1", "text:0"]);
    expect(pinsAll(p, objs)).toBe(true);
    expect(togglePins(p, objs).pinned).toBeUndefined();
  });
  it("a pinned text that moves up when an earlier one is deleted stays pinned", () => {
    const p = deleteObjs(togglePins(page(), [{ kind: "text", i: 2 }]), [{ kind: "text", i: 0 }]);
    expect(p.texts!.map((t) => t.text)).toEqual(["b", "c"]);
    expect(p.pinned).toEqual(["text:1"]);
  });
});

describe("Clicking objects", () => {
  it("adds each object clicked to the selection; empty graph paper lets them go", () => {
    let p = clickObj(page(), f1);
    expect(p.pick).toBe(1);
    p = clickObj(p, label);
    expect(pickedObjs(p)).toEqual([f1, label]);
    p = clickObj(p, null);
    expect(p.picked).toBeUndefined();
    expect(p.pick).toBeUndefined();
  });
});

describe("What the ctrl menu is for", () => {
  it("is the selection's over one of several selected objects", () => {
    const p = clickObj(clickObj(page(), f1), label);
    expect(menuFor(p, label)).toEqual({ kind: "multi", keys: ["f1", "label:r1"] });
    // Over an object not selected, it's that object's own.
    expect(menuFor(p, x1)).toEqual(x1);
  });
  it("is the page's over the axes once the page is pinned", () => {
    expect(menuFor(page(), { kind: "axes" })).toEqual({ kind: "axes" });
    expect(menuFor({ ...page(), pinAll: true }, { kind: "axes" })).toEqual({ kind: "page" });
  });
});

describe("Hide, Delete and Color", () => {
  it("hides a graph, or just a graph's label", () => {
    expect(hideObj(page(), x1).parametrics![0]!.hidden).toBe(true);
    expect(hideObj(page(), x1).parametrics![1]!.hidden).toBeUndefined();
    const p = hideObj(page(), label);
    expect(labelHidden(p, { kind: "par", n: 1, polar: true })).toBe(true);
    expect(p.parametrics).toEqual(page().parametrics);
    expect(labelHidden(showLabel(p, { kind: "par", n: 1, polar: true }), { kind: "par", n: 1, polar: true })).toBe(false);
  });
  it("hides and colours a sequence's or a Custom plot's label, the plot staying", () => {
    const look = { row: [], init: "", initValues: [], depth: 0, nmin: 1, nmax: 9, nstep: 1 };
    const q: GraphsPage = { ...page(), sequences: [{ n: 1, rhs: "n", ...look }, { n: 2, rhs: "u1(n)+1", ...look }], customPlots: [{ n: 1, x: 1, y: 2 }] };
    const [u2, p1]: GraphObj[] = [{ kind: "label", of: { kind: "seq", n: 2 } }, { kind: "label", of: { kind: "custom", n: 1 } }];
    expect([u2, p1].map((o) => objOf(objKey(o)))).toEqual([u2, p1]);
    const hid = hideObj(q, p1);
    expect([labelHidden(hid, { kind: "custom", n: 1 }), labelHidden(hid, { kind: "seq", n: 2 }), hid.customPlots]).toEqual([true, false, q.customPlots]);
    const red = colourObjs(q, [u2, p1], "#ff0000");
    expect([red.sequences!.map((s) => s.colour), red.customPlots![0]!.colour]).toEqual([[undefined, "#ff0000"], "#ff0000"]);
    // Only their labels are objects here: the plots themselves can't be clicked yet.
    expect(objOf("u2")).toBeNull();
  });
  it("deletes graphs of every kind with their pins and the selection", () => {
    const p = deleteObjs(clickObj(togglePins(page(), [f1]), f1), [f1, { kind: "rel", n: 1 }, x1]);
    expect(p.functions.map((f) => f.n)).toEqual([2]);
    expect(p.relations).toEqual([]);
    expect(p.parametrics!.map((c) => c.polar)).toEqual([true]);
    expect(p.pinned).toBeUndefined();
    expect(p.picked).toBeUndefined();
  });
  it("colours a graph, and a label's graph", () => {
    const p = colourObjs(page(), [f1, label, { kind: "text", i: 0 }], "#ff0000");
    expect(p.functions[0]!.attrs?.colour).toBe("#ff0000");
    expect(p.parametrics![1]!.colour).toBe("#ff0000");
    expect(colourObjs(p, [f1], "").functions[0]!.attrs?.colour).toBeUndefined();
  });
});

describe("Pointer", () => {
  it("is on the axes within a few pixels of either", () => {
    const p = page();
    // 320 × 216 on the standard window: the axes cross at (160, 108).
    expect(onAxes(p, 320, 216, 250, 109)).toBe(true);
    expect(onAxes(p, 320, 216, 161, 30)).toBe(true);
    expect(onAxes(p, 320, 216, 250, 150)).toBe(false);
    expect(onAxes({ ...p, axes: false }, 320, 216, 250, 108)).toBe(false);
  });
  it("names what it's over as the handheld does", () => {
    expect(targetTip(f1)).toBe("graph f1");
    expect(targetTip(x1)).toBe("parametric graph x1,y1");
    expect(targetTip({ kind: "axes" })).toBe("axes");
  });
  it("Graph Trace from a curve's menu starts on that curve", () => {
    expect(traceOn(page(), { kind: "par", n: 1, polar: true }).tool).toMatchObject({ kind: "trace", curve: { kind: "par", n: 1, polar: true } });
    expect(traceOn(page(), { kind: "fn", n: 2 }).tool).toMatchObject({ kind: "trace", fn: 2 });
  });
});

describe("Near a curve", () => {
  it("is within reach of a segment between its points, not across a gap", () => {
    const id = (v: number) => v;
    expect(nearCurve([[0, 0], [10, 0]], id, id, 5, 2, 3)).toBe(true);
    expect(nearCurve([[0, 0], [10, 0]], id, id, 5, 4, 3)).toBe(false);
    expect(nearCurve([[0, 0], [NaN, NaN], [10, 0]], id, id, 5, 0, 3)).toBe(false);
  });
});

describe("The keypad's pointer", () => {
  it("moves with the arrows once the entry line is hidden, from the middle, kept on the screen", () => {
    const p = page();
    expect(graphKey(p, { k: "right" }).page.ptr).toEqual({ x: 0.525, y: 0.5 });
    expect(graphKey(p, { k: "up" }).page.ptr).toEqual({ x: 0.5, y: 0.475 });
    expect(movePointer({ x: 0, y: 0.995 }, "left")).toEqual({ x: 0, y: 0.995 });
    expect(movePointer({ x: 0, y: 0.995 }, "down")).toEqual({ x: 0, y: 0.995 });
    // With the entry line open the arrows are the line's.
    expect(graphKey({ ...p, editing: 3 }, { k: "right" }).page.ptr).toBeUndefined();
  });
});
