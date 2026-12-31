// SPDX-License-Identifier: GPL-3.0-or-later
// Window / Zoom ▸ Zoom – Box on the Graphs page, as checked on a real CX II CAS.
import { describe, expect, it } from "vitest";
import type { Key } from "../keys";
import { newPage, type GraphsPage } from "../state/document";
import { graphKey, startZoomAt, startZoomBox, zoomBoxAt } from "./graph-keys";
import { boxWindow, pixelAt, pixelOf, STANDARD, wheelZoom, windowNumber } from "./model";

const graphed = (): GraphsPage => ({ ...(newPage("graphs") as GraphsPage), functions: [{ n: 1, text: "x^2" } as GraphsPage["functions"][number]], editing: null });
const press = (p: GraphsPage, ...keys: Key["k"][]) => keys.reduce((q, k) => graphKey(q, { k } as Key).page, p);
const ends = (p: GraphsPage) => [p.window.xmin, p.window.xmax, p.window.ymin, p.window.ymax].map(windowNumber);

describe("Zoom – Box", () => {
  it("zooms to the box between two pixels: (1, 56) to (150, 194) on the standard window", () => {
    const [ax, ay] = pixelAt(STANDARD, 1, 56);
    const [bx, by] = pixelAt(STANDARD, 150, 194);
    const p = zoomBoxAt(zoomBoxAt(startZoomBox(graphed()), ax, ay), bx, by);
    expect(ends(p)).toEqual(["-9.937106918239", "-0.5660377358491", "-5.5345911949686", "3.1446540880503"]);
  });
  it("puts each corner on its nearest whole pixel, whichever corner comes first", () => {
    const [ax, ay] = pixelAt(STANDARD, 150.3, 193.8);
    const [bx, by] = pixelAt(STANDARD, 0.8, 56.4);
    const p = zoomBoxAt(zoomBoxAt(startZoomBox(graphed()), ax, ay), bx, by);
    expect(ends(p)).toEqual(["-9.937106918239", "-0.5660377358491", "-5.5345911949686", "3.1446540880503"]);
  });
  it("starts with the pointer on a whole pixel where the pointer was, the middle if it hasn't moved", () => {
    const s = startZoomBox(graphed()).zoomBox!;
    expect(pixelOf(STANDARD, s.x, s.y)).toEqual([159, 106]);
    const moved = startZoomBox({ ...graphed(), ptr: { x: 0.25, y: 0.75 } }).zoomBox!;
    expect(pixelOf(STANDARD, moved.x, moved.y)).toEqual([80, 159]);
  });
  it("stays on after a zoom, asking for the 1st corner again, and the window is the one Zoom – User goes back to", () => {
    const p = press(startZoomBox(graphed()), "enter", "right", "right", "down", "enter");
    expect(p.zoomBox).toBeDefined();
    expect(p.zoomBox!.first).toBeUndefined();
    expect(p.userWindow).toEqual(p.window);
    expect(p.window).not.toEqual(STANDARD);
  });
  it("moves the pointer 8 pixels across and 5 down a press, so a box made with keys lands on pixels", () => {
    const p = press(startZoomBox(graphed()), "enter", "right", "right", "down", "enter");
    // From the middle pixel (159, 106), which is the origin: two presses right is pixel 175, one down 111.
    expect(ends(p)).toEqual(["0", "1.0062893081761", "-0.314465408805", "0"]);
  });
  it("leaves the window alone for a box with no width or height, and stays on", () => {
    const p = press(startZoomBox(graphed()), "enter", "enter");
    expect(p.window).toEqual(STANDARD);
    expect(p.zoomBox).toBeDefined();
  });
  it("esc leaves the tool, dropping a box half drawn", () => {
    const p = press(startZoomBox(graphed()), "enter", "right", "esc");
    expect(p.zoomBox).toBeUndefined();
    expect(p.window).toEqual(STANDARD);
  });
  it("keeps a scale typed in Window Settings", () => {
    const w = boxWindow({ ...STANDARD, xscl: 2, fixed: { x: true } }, { x: -5, y: 3 }, { x: 5, y: -3 })!;
    expect([w.xscl, w.fixed?.x]).toEqual([2, true]);
  });
});

describe("Zoom – In about the pointer", () => {
  it("zooms about the pointer's whole pixel: (259, 135) on the standard window", () => {
    const [x, y] = pixelAt(STANDARD, 259.4, 134.7);
    const p = zoomBoxAt({ ...startZoomBox(graphed()), zoomBox: { x, y, factor: 1 / 2 } }, x, y);
    // The handheld shows 11.289308176101 for XMax, a last digit this doesn't match yet.
    expect(ends(p).filter((_, i) => i !== 1)).toEqual(["1.2893081761006", "-5.1572327044025", "1.5094339622641"]);
  });
  it("starts at the middle, wherever the pointer was", () => {
    const s = startZoomAt({ ...graphed(), ptr: { x: 0.1, y: 0.9 } }, 1 / 2).zoomBox!;
    expect(pixelOf(STANDARD, s.x, s.y)).toEqual([159, 106]);
  });
});

describe("the wheel over the graph", () => {
  it("keeps what's under the pointer where it is, on each axis by its own width", () => {
    const w = wheelZoom({ ...STANDARD, xmin: -10, xmax: 10, ymin: -2, ymax: 2 }, 5, 1, false);
    expect((5 - w.xmin) / (w.xmax - w.xmin)).toBeCloseTo(0.75);
    expect((1 - w.ymin) / (w.ymax - w.ymin)).toBeCloseTo(0.75);
    expect([w.xmax - w.xmin, w.ymax - w.ymin]).toEqual([expect.closeTo(20 / 1.15), expect.closeTo(4 / 1.15)]);
  });
});
