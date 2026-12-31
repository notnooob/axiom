// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { graphMeasures, newPage, type GraphsPage } from "../state/document";
import { ARC, click, newHang, resolve, transformWith, type GeoObj } from "./model";

const pts = (...xy: [string, number, number][]): GeoObj[] => xy.map(([id, x, y]) => ({ id, kind: "point", x, y }));

describe("more constructions", () => {
  it("a rectangle on a side, as wide as the third point is from it", () => {
    const objs: GeoObj[] = [...pts(["A", 0, 0], ["B", 4, 0], ["C", 1, 2]), { id: "p1", kind: "rectangle", a: "A", b: "B", c: "C" }];
    const s = resolve(objs).get("p1");
    expect(s?.t === "poly" && s.pts.map((p) => [p.x, p.y])).toEqual([[0, 0], [4, 0], [4, 2], [0, 2]]);
  });
  it("a regular hexagon from its centre and a vertex", () => {
    const r = transformWith(pts(["O", 0, 0], ["V", 2, 0]), "regpoly", ["O", "V"], 6);
    const s = "objs" in r ? resolve(r.objs!).get(r.built!) : undefined;
    expect(s?.t === "poly" && s.pts.length).toBe(6);
  });
  it("the tangent to a circle is perpendicular to the radius", () => {
    const objs: GeoObj[] = [...pts(["O", 0, 0], ["R", 2, 0], ["P", 0, 5]), { id: "c1", kind: "circle", centre: "O", through: "R" }, { id: "l1", kind: "tangent", to: "c1", at: "P" }];
    const s = resolve(objs).get("l1");
    expect(s?.t === "line" && [s.p.x, s.p.y]).toEqual([expect.closeTo(0, 9), expect.closeTo(2, 9)]);
  });
  it("an ellipse from its foci passes through its point", () => {
    const objs: GeoObj[] = [...pts(["F", -3, 0], ["G", 3, 0], ["P", 0, 4]), { id: "k1", kind: "conic", type: "ellipse", of: ["F", "G", "P"] }];
    const s = resolve(objs).get("k1");
    const xs = s?.t === "curve" ? s.pieces[0]!.map((p) => p.x) : [];
    expect(Math.max(...xs)).toBeCloseTo(5, 6);
  });
  it("a Point On a segment, and the locus of its midpoint with a fixed point", () => {
    let objs: GeoObj[] = [...pts(["A", 0, 0], ["B", 4, 0], ["C", 0, 2]), { id: "s1", kind: "segment", a: "A", b: "B" }];
    const r = click(objs, "pointon", [], "s1", { x: 1, y: 0.1 })!;
    objs = [...r.objs, { id: "M", kind: "midpoint", of: [r.built!, "C"] }, { id: "lo1", kind: "locus", of: "M", driver: r.built! }];
    const s = resolve(objs).get("lo1");
    const ys = s?.t === "curve" ? s.pieces[0]!.map((p) => p.y) : [];
    expect(ys.every((y) => Math.abs(y - 1) < 1e-9)).toBe(true);
  });
  it("the conic through five points of a circle is that circle", () => {
    const five = [0, 1, 2, 3, 4].map((i) => [String.fromCharCode(65 + i), 2 * Math.cos(i), 2 * Math.sin(i)] as [string, number, number]);
    const objs: GeoObj[] = [...pts(...five), { id: "k1", kind: "conic", type: "five", of: five.map((f) => f[0]) }];
    const s = resolve(objs).get("k1");
    expect(s?.t === "curve" && Math.hypot(s.pieces[0]![10]!.x, s.pieces[0]![10]!.y)).toBeCloseTo(2, 6);
  });
  it("a directed angle turns anticlockwise from its first side, 0° to 360°, or clockwise as a negative angle", () => {
    const turn = (of: [string, string, string], cw?: true) => {
      const objs: GeoObj[] = [...pts(["A", 4, 0], ["O", 0, 0], ["B", 3, -3], ["C", -4, 0]), { id: "m1", kind: "measure", what: "dangle", of, ...(cw ? { cw } : {}) }];
      const s = resolve(objs).get("m1");
      return s?.t === "value" ? [Number(s.value.toFixed(6)), Number((((s.arc?.sweep ?? 0) * 180) / Math.PI).toFixed(6))] : [];
    };
    expect(turn(["A", "O", "B"])).toEqual([315, 315]);
    expect(turn(["B", "O", "A"])).toEqual([45, 45]);
    expect(turn(["A", "O", "C"])).toEqual([180, 180]);
    expect(turn(["A", "O", "B"], true)).toEqual([-45, -45]);
    expect(turn(["B", "O", "A"], true)).toEqual([-315, -315]);
    expect(turn(["A", "O", "A"])).toEqual([0, 0]);
  });
  it("on a graph, measures in the axes' units whatever its scales, and marks the angle as the screen shows it", () => {
    // Drawn with a unit up a third as tall as one across.
    const objs: GeoObj[] = [
      ...pts(["A", 0, 0], ["B", 3, 6], ["C", -3, 1.5]),
      { id: "s1", kind: "segment", a: "A", b: "B" },
      { id: "c1", kind: "circle", centre: "A", through: "B" },
      { id: "l1", kind: "perpendicular", through: "A", to: "s1" },
      ...(["length", "area"] as const).map((what): GeoObj => ({ id: what, kind: "measure", what, of: [what === "length" ? "s1" : "c1"] })),
      { id: "m1", kind: "measure", what: "angle", of: ["B", "A", "C"] },
    ];
    const s = resolve(objs, { unit: "u", aspect: 1 / 3 });
    const text = (id: string) => (s.get(id) as { text: string }).text;
    expect([text("length"), text("area"), text("m1")]).toEqual(["6.708 u", "141.4 u²", "90°"]);
    const l = s.get("l1");
    expect(l?.t === "line" && (l.q.y - l.p.y) / (l.q.x - l.p.x)).toBe(-0.5);
    // The sides as drawn are 33.69° and 170.5° round: the arc goes from one to the other.
    const m = s.get("m1");
    const deg = (v: number) => (v * 180) / Math.PI;
    expect(m?.t === "value" && m.arc && [deg(m.arc.from), deg(m.arc.sweep)]).toEqual([expect.closeTo(33.69, 2), expect.closeTo(136.847, 2)]);
    expect((resolve(objs).get("length") as { text: string }).text).toBe("6.708 cm");
  });
  it("a locus turned by a measured angle follows it in radians too", () => {
    const objs: GeoObj[] = [
      ...pts(["O", 0, 0], ["P", 1, 0], ["Q", 0, 1], ["A", 1, 0], ["B", 3, 0]),
      { id: "m1", kind: "measure", what: "angle", of: ["P", "O", "Q"] },
      { id: "s1", kind: "segment", a: "A", b: "B" },
      { id: "T", kind: "pointon", on: "s1", t: 0 },
      { id: "U", kind: "transform", op: "rotation", of: "T", by: ["O", "m1"] },
      { id: "lo", kind: "locus", of: "U", driver: "T" },
    ];
    const s = resolve(objs, { angle: "rad" }).get("lo");
    const end = s?.t === "curve" ? s.pieces[0]!.at(-1)! : { x: NaN, y: NaN };
    expect([end.x, end.y]).toEqual([expect.closeTo(0, 9), expect.closeTo(3, 9)]);
  });
  it("a Point On a hyperbola stays on the branch it was put on", () => {
    const objs: GeoObj[] = [...pts(["F", -5, 0], ["G", 5, 0], ["P", 3, 0]), { id: "k1", kind: "conic", type: "hyperbola", of: ["F", "G", "P"] }];
    const placed = [-3.2, 3.2].map((x) => {
      const r = click(objs, "pointon", [], "k1", { x, y: 0.1 })!;
      const s = resolve(r.objs).get(r.built!);
      return s?.t === "pt" ? Math.round(s.p.x) : undefined;
    });
    expect(placed).toEqual([-3, 3]);
  });
});

describe("a graph's own angle", () => {
  const corner: GeoObj[] = [...pts(["O", 0, 0], ["P", 1, 0], ["Q", 0, 1]), { id: "m", kind: "measure", what: "angle", of: ["P", "O", "Q"] }];
  it("in gradians a right angle is 100 grad, what turns by it turns a quarter, and trig takes it", () => {
    const objs: GeoObj[] = [...corner, { id: "R", kind: "transform", op: "rotation", of: "P", by: ["O", "m"] }, { id: "n", kind: "calc", expr: "sin(a)", vars: { a: "m" }, at: { x: 0, y: 0 } }];
    const s = resolve(objs, { angle: "grad" });
    expect(s.get("m")).toMatchObject({ value: 100, text: "100 grad" });
    expect(s.get("R")).toEqual({ t: "pt", p: { x: expect.closeTo(0), y: expect.closeTo(1) } });
    expect(s.get("n")).toMatchObject({ value: expect.closeTo(1) });
  });
  it("is the Graphing Angle, and on its plane the Geometry Angle, Auto being the document's", () => {
    const graph = (gsettings = {}) => ({ ...(newPage("graphs") as GraphsPage), gsettings });
    expect(graphMeasures(graph(), "grad")).toEqual({ angle: "grad", geoAngle: "deg", unit: "u" });
    expect(graphMeasures(graph({ graphAngle: "Gradian", geoAngle: "Radian" }), "rad")).toEqual({ angle: "grad", geoAngle: "rad", unit: "u" });
    expect(graphMeasures(graph({ geoAngle: "Auto" }), "rad")).toEqual({ angle: "rad", geoAngle: "rad", unit: "u" });
  });
});

it("a parabola is smooth at its vertex, however sharp or wide", () => {
  for (const gap of [0.5, 2, 20]) {
    const s = resolve([...pts(["F", 0, gap], ["A", -1, -gap], ["B", 1, -gap]), { id: "l", kind: "line", a: "A", b: "B" }, { id: "k", kind: "conic", type: "parabola", of: ["F", "l"] }]).get("k");
    const p = s?.t === "curve" ? s.pieces[0]! : [];
    // Halfway along each joining line, how far it is from the curve y = x²/4gap, where it bends most.
    const off = p.slice(1).map((q, i) => ({ x: (q.x + p[i]!.x) / 2, y: (q.y + p[i]!.y) / 2 })).filter((m) => Math.abs(m.x) < 4 * gap).map((m) => Math.abs(m.y - (m.x * m.x) / (4 * gap)));
    expect(off.length).toBeGreaterThan(40);
    expect(Math.max(...off)).toBeLessThan(gap / 200);
    // As far out as before.
    expect(Math.max(...p.map((q) => q.x))).toBeCloseTo(Math.max(40, 40 * gap));
  }
});

describe("where a new measurement's words hang", () => {
  const [A, B, C, D, E] = [[36.93082, 56.55346], [42.96855, 58.56604], [46.99371, 57.55975], [55.04403, 57.55975], [49.00629, 52.5283]] as [number, number][];
  const figure = (label?: string): GeoObj[] => [
    ...pts(["A", ...A!], ["B", ...B!], ["C", ...C!], ["D", ...D!], ["E", ...E!]).map((o) => (label ? { ...o, label: o.id } : o)),
    { id: "s", kind: "segment", a: "A", b: "B" },
    { id: "p", kind: "polygon", pts: ["C", "D", "E"] },
  ];
  const measured = (what: "length" | "area" | "angle", of: string[], at: [number, number], label?: string) => {
    const o: Extract<GeoObj, { kind: "measure" }> = { id: "m", kind: "measure", what, of };
    const objs = [...figure(label), o];
    const hang = newHang(objs, o, resolve(objs), { x: at[0], y: at[1] }, { x: 1, y: 1 })!;
    return { hang: [hang.t, hang.dx, hang.dy].map((v) => Number(v.toFixed(3)) + 0), shape: resolve(objs.map((x) => (x.id === "m" ? { ...x, hang } : x))).get("m") };
  };

  // The numbers a real CX II CAS wrote for the same clicks.
  it("is from the nearest place of it to the right of the click, as the handheld has it", () => {
    expect(measured("length", ["s"], [38.9434, 57.25786]).hang).toEqual([0.41, 0.04, -0.12]);
    expect(measured("area", ["p"], [52.02516, 55.04403]).hang).toEqual([1.451, 0.205, -0.246]);
    const words = measured("area", ["p"], [52.02516, 55.04403]).shape;
    expect(words?.t === "value" && [words.at.x + words.hang!.x, words.at.y + words.hang!.y]).toEqual([expect.closeTo(52.52516), expect.closeTo(55.04403)]);
  });
  it("is an angle's own: the middle of its arc, or beside a vertex with a name", () => {
    expect(measured("angle", ["D", "C", "E"], [0, 0]).hang).toEqual([0.5, 0, 0]);
    expect(measured("angle", ["D", "C", "E"], [0, 0], "named").hang).toEqual([0, 0.5 - ARC, 0]);
    expect(measured("angle", ["C", "E", "D"], [0, 0], "named").hang).toEqual([1, -0.191, -0.576]);
  });
});

describe("Calculate's result (checked on a real CX II CAS)", () => {
  const text = (expr: string, len: number, env = {}) => {
    const objs: GeoObj[] = [...pts(["A", 0, 0], ["B", len, 0]), { id: "m", kind: "measure", what: "length", of: ["A", "B"] }, { id: "n", kind: "calc", expr, vars: { q: "m" }, at: { x: 0, y: 0 } }];
    const s = resolve(objs, env).get("n");
    return s?.t === "value" ? s.text : undefined;
  };
  it("is in full when it's whole and worked out from whole numbers", () => {
    expect([text("q*12345", 3), text("0-q*1000000", 3), text("q*2", 3, { digits: "Fix 1" })]).toEqual(["37035", "−3000000", "6"]);
    expect([text("q*12345.", 3), text("q*2", 3.5, { digits: "Fix 1" }), text("q*k", 3, { vars: { k: 12345 } })]).toEqual(["3.704E+4", "7.0", "3.704E+4"]);
  });
});
