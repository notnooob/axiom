// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { GeometryPage } from "../state/document";
import { labelled, selectionAction, unlabelled } from "./geometry-app";
import { nameSpot } from "./labels";
import { dragHang, type Shape } from "./model";

describe("a point's name", () => {
  const room = { w: 640, h: 426 };
  const p = { x: 100, y: 100 };
  const side = (lines: { x: number; y: number }[][] = [], at = p, boxes: { x: number; y: number; w: number; h: number }[] = []) => {
    const s = nameSpot(at, 11, 20, room, lines, boxes);
    return [Math.sign(s.x - at.x), Math.sign(s.y - at.y)];
  };

  it("goes under it to its right, as on the handheld", () => {
    expect(side()).toEqual([1, 1]);
    expect(side([[{ x: 0, y: 100 }, p, { x: 60, y: 20 }]])).toEqual([1, 1]);
  });

  it("goes elsewhere round it when a line, words or the screen's edge are there", () => {
    // The top of a triangle: its sides go down from it.
    expect(side([[{ x: 60, y: 180 }, p, { x: 130, y: 180 }]])).toEqual([1, -1]);
    expect(side([], p, [{ x: 100, y: 120, w: 80, h: 14 }])).toEqual([1, -1]);
    expect(side([], { x: 635, y: 420 })).toEqual([-1, -1]);
    // With no clear place, where the handheld has it.
    expect(side([], p, [{ x: 100, y: 100, w: 200, h: 200 }])).toEqual([1, 1]);
  });
});

describe("a circle's or a line's label", () => {
  const cm = { x: 1, y: 1 };
  const shapes = new Map<string, Shape>([
    ["s", { t: "line", p: { x: 0, y: 0 }, q: { x: 10, y: 0 }, bound: "segment" }],
    ["c", { t: "circle", c: { x: 0, y: 0 }, r: 3 }],
  ]);

  it("goes where the menu was opened, and typed again stays there", () => {
    const p: GeometryPage = { kind: "geometry", id: 1, sel: "s1", objects: [{ id: "s1", kind: "segment", a: "A", b: "B" }] };
    const typed = (q: GeometryPage, text: string, hang: { t: number; dx: number; dy: number }) => {
      const m = selectionAction(q, "geoLabelEdit", hang);
      return labelled({ ...m, mode: { ...m.mode!, text } as GeometryPage["mode"] });
    };
    const first = typed(p, "k", { t: 0.2, dx: 0, dy: 0 });
    expect(first.objects[0]).toMatchObject({ label: "k", hang: { t: 0.2, dx: 0, dy: 0 } });
    const again = typed({ ...first, sel: "s1" }, "m", { t: 0.7, dx: 0, dy: 0 });
    expect(again.objects[0]).toMatchObject({ label: "m", hang: { t: 0.2 } });
    // Taken away, its place goes with it.
    expect([typed({ ...first, sel: "s1" }, "", { t: 0.7, dx: 0, dy: 0 }), unlabelled(first, "s1")].map((q) => q.objects[0]!.hang)).toEqual([undefined, undefined]);
  });

  it("is dragged by the middle of its box, and no farther than 2 cm from its figure (checked on a real CX II CAS)", () => {
    const box = { w: 1.8, h: 2.2 };
    const near = dragHang("s", shapes, { x: 4, y: 0 }, box, cm)!;
    expect(near.t).toBeCloseTo(0.49);
    expect([near.dx, near.dy].map((v) => Number(v.toFixed(6)))).toEqual([-0.9, 0]);
    const far = dragHang("s", shapes, { x: 4, y: -9 }, box, cm)!;
    expect(far.dy - 1.1).toBeCloseTo(-2.03);
    const round = dragHang("c", shapes, { x: 8.1, y: 1.1 }, box, cm)!;
    expect([round.t, round.dx + 0.9, round.dy - 1.1].map((v) => Number(v.toFixed(6)))).toEqual([0, 2.03, 0]);
  });
});
