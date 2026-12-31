import { describe, expect, it } from "vitest";
import { squared, withWindow } from "./geometry-app";
import { addSpec, analyticFrame, click, describe as read, geoAngleOf, graphAngleOf, inFrame, letterNewPoints, placeOn, redefinePoint, remove, resolve, settled, transformWith, type GeoObj, type GeoSpec, type Shape } from "./model";

const build = (specs: GeoSpec[]) =>
  specs.reduce<GeoObj[]>((objs, s) => {
    const r = addSpec(objs, s);
    if ("error" in r) throw new Error(r.error);
    return r.objs;
  }, []);
const value = (objs: GeoObj[], id: string) => {
  const s = resolve(objs).get(id);
  return s?.t === "value" ? s.value : NaN;
};

describe("geometry", () => {
  const tri = build([
    { type: "point", name: "A", x: 0, y: 0 },
    { type: "point", name: "B", x: 4, y: 0 },
    { type: "point", name: "C", x: 0, y: 3 },
    { type: "triangle", name: "p1", points: ["A", "B", "C"] },
    { type: "segment", name: "s1", points: ["B", "C"] },
    { type: "length", name: "m1", of: ["s1"] },
    { type: "area", name: "m2", of: ["p1"] },
    { type: "angle", name: "m3", points: ["B", "A", "C"] },
    { type: "perimeter", name: "m4", of: ["p1"] },
  ]);

  it("measures a 3-4-5 triangle", () => {
    expect(value(tri, "m1")).toBeCloseTo(5);
    expect(value(tri, "m2")).toBeCloseTo(6);
    expect(value(tri, "m3")).toBeCloseTo(90);
    expect(value(tri, "m4")).toBeCloseTo(12);
  });

  it("moves what's built on a point when it's dragged", () => {
    const moved = addSpec(tri, { type: "point", name: "B", x: 8, y: 0 });
    if ("error" in moved) throw new Error(moved.error);
    expect(value(moved.objs, "m2")).toBeCloseTo(12);
    expect(value(moved.objs, "m1")).toBeCloseTo(Math.hypot(8, 3));
  });

  it("constructs midpoints, perpendiculars and intersections", () => {
    const objs = build([
      { type: "point", name: "A", x: 0, y: 0 },
      { type: "point", name: "B", x: 4, y: 0 },
      { type: "point", name: "C", x: 1, y: 3 },
      { type: "midpoint", name: "M", points: ["A", "B"] },
      { type: "perpendicular", name: "l9", through: "C", to: "AB" },
      { type: "intersection", name: "F", of: ["l9", "AB"] },
      { type: "circle", name: "c1", points: ["A"], radius: 5 },
      { type: "intersection", of: ["c1", "AB"] },
    ]);
    const s = resolve(objs);
    expect(s.get("M")).toEqual({ t: "pt", p: { x: 2, y: 0 } });
    expect(s.get("F")).toMatchObject({ t: "pt", p: { x: 1, y: 0 } });
    // The circle of radius 5 about A meets line AB at (±5, 0).
    const xs = read(objs).filter((o) => o.kind === "intersection" && o.id !== "F").map((o) => o.x as number).sort((a, b) => a - b);
    expect(xs).toEqual([-5, 5]);
  });

  it("removes what was built on a removed point", () => {
    expect(remove(tri, ["C"]).map((o) => o.id)).toEqual(["A", "B"]);
  });

  it("says what's missing", () => {
    expect(addSpec(tri, { type: "segment", points: ["A", "Z"] })).toEqual({ error: "there's no point Z" });
    expect(addSpec([], { type: "point", name: "a", x: 0, y: 0 })).toMatchObject({ error: expect.stringContaining("capital") });
  });

  it("builds a segment from two clicks, making the points where there are none", () => {
    const one = click([], "segment", [], null, { x: 1, y: 1 })!;
    expect(one.picked).toEqual(["A"]);
    const two = click(one.objs, "segment", one.picked, null, { x: 2, y: 5 })!;
    expect(two.built).toBe("s1");
    expect(two.objs.map((o) => o.id)).toEqual(["A", "B", "s1"]);
  });

  it("closes a polygon on its first point", () => {
    let st = { objs: [] as GeoObj[], picked: [] as string[] };
    for (const at of [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }]) st = click(st.objs, "polygon", st.picked, null, at)!;
    const done = click(st.objs, "polygon", st.picked, "A", { x: 0, y: 0 })!;
    expect(done.built).toBe("p1");
    expect(value(build([]).concat(done.objs, [{ id: "m1", kind: "measure", what: "area", of: ["p1"] }]), "m1")).toBeCloseTo(4);
  });

  const at = (objs: GeoObj[], id: string) => {
    const s = resolve(objs).get(id);
    return s?.t === "pt" ? [Number(s.p.x.toFixed(6)) + 0, Number(s.p.y.toFixed(6)) + 0] : null;
  };

  it("transforms: symmetry, reflection, translation, rotation, dilation", () => {
    const t = build([
      { type: "point", name: "O", x: 0, y: 0 },
      { type: "point", name: "P", x: 2, y: 1 },
      { type: "point", name: "Q", x: 1, y: 3 },
      { type: "symmetry", of: ["P"], through: "O" },
      { type: "reflection", of: ["Q"], to: "OP" },
      { type: "translation", of: ["Q"], points: ["O", "P"], name: "T" },
      { type: "rotation", of: ["P"], through: "O", angle: 90, name: "R" },
      { type: "circle", name: "c1", points: ["P"], radius: 1 },
      { type: "dilation", of: ["c1"], through: "O", factor: -2 },
    ]);
    expect(at(t, "P'")).toEqual([-2, -1]);
    expect(at(t, "Q'")).toEqual([3, -1]); // Q reflected in the line y = x/2
    expect(at(t, "T")).toEqual([3, 4]);
    expect(at(t, "R")).toEqual([-1, 2]);
    expect(resolve(t).get("c2")).toMatchObject({ t: "circle", c: { x: -4, y: -2 }, r: 2 });
    // Images follow what they were made from, and go when it goes.
    const moved = addSpec(t, { type: "point", name: "P", x: 4, y: 0 });
    if ("error" in moved) throw new Error(moved.error);
    expect(at(moved.objs, "P'")).toEqual([-4, 0]);
    expect(remove(t, ["O"]).map((o) => o.id)).toEqual(["P", "Q", "c1"]);
  });

  it("keeps a triangle's area under a reflection, and refuses what it can't do", () => {
    const r = addSpec(tri, { type: "reflection", of: ["p1"], to: "BC" });
    if ("error" in r) throw new Error(r.error);
    expect(r.id).toBe("p2");
    const m = addSpec(r.objs, { type: "area", name: "m9", of: ["p2"] });
    if ("error" in m) throw new Error(m.error);
    expect(value(m.objs, "m9")).toBeCloseTo(6);
    expect(addSpec(tri, { type: "rotation", of: ["p1"], through: "A" })).toMatchObject({ error: expect.stringContaining("angle") });
    expect(addSpec(tri, { type: "dilation", of: ["m1"], through: "A", factor: 2 })).toMatchObject({ error: expect.stringContaining("measurement") });
  });

  it("rotates by a measured angle", () => {
    const r = addSpec(tri, { type: "rotation", of: ["B"], through: "A", to: "m3", name: "R" });
    if ("error" in r) throw new Error(r.error);
    expect(at(r.objs, "R")).toEqual([0, 4]);
  });

  // Checked on a real CX II CAS: of clicks that could be either, the object is the last.
  it("takes a transformation's centre, mirror or vector first, and the object last", () => {
    const pts: GeoObj[] = [
      { id: "P", kind: "point", x: 0, y: 1 },
      { id: "Q", kind: "point", x: -2, y: -3 },
      { id: "R", kind: "point", x: 3, y: -2 },
      { id: "s1", kind: "segment", a: "P", b: "Q" },
      { id: "s2", kind: "segment", a: "Q", b: "R" },
    ];
    const made = (tool: "symmetry" | "reflection" | "translation", ...hits: string[]) => {
      let [objs, picked] = [pts, [] as string[]];
      for (const hit of hits) ({ objs, picked } = click(objs, tool, picked, hit, { x: 0, y: 0 })!);
      const t = objs[pts.length]!;
      return t.kind === "transform" ? [t.of, ...t.by] : null;
    };
    expect(made("symmetry", "P", "Q")).toEqual(["Q", "P"]);
    expect(made("symmetry", "s1", "R")).toEqual(["s1", "R"]);
    expect(made("symmetry", "R", "s1")).toEqual(["s1", "R"]);
    expect(made("reflection", "s1", "s2")).toEqual(["s2", "s1"]);
    expect(made("reflection", "P", "s2")).toEqual(["P", "s2"]);
    expect(made("translation", "P", "Q", "R")).toEqual(["R", "P", "Q"]);
    expect(made("translation", "s1", "Q", "R")).toEqual(["s1", "Q", "R"]);
    expect(made("translation", "Q", "s1", "R")).toEqual(["s1", "Q", "R"]);
  });

  // Checked on a real CX II CAS: they're drawn, and named after the ones that have names, whatever Automatically label points says.
  it("gives an image its vertices, ends or centre, which go with it", () => {
    const label = (o: GeoObj): GeoObj => (o.id === "B" || o.id === "O" ? { ...o, label: o.id } : o);
    const objs = build([
      { type: "point", name: "O", x: 0, y: 0 },
      { type: "point", name: "A", x: 1, y: 1 },
      { type: "point", name: "B", x: 4, y: 1 },
      { type: "point", name: "C", x: 2, y: 3 },
      { type: "triangle", name: "p1", points: ["A", "B", "C"] },
      { type: "circle", name: "c1", points: ["B"], radius: 1 },
    ]).map((o) => label({ ...o, label: undefined } as GeoObj));
    const image = (hit: string) => {
      const r = click(objs, "symmetry", ["O"], hit, { x: 2, y: 1 })!;
      return letterNewPoints(objs, r.objs, false);
    };
    const tri = image("p1");
    expect(tri.slice(objs.length).map((o) => [o.id, o.label])).toEqual([["p2", undefined], ["A'", undefined], ["B'", "B'"], ["C'", undefined]]);
    expect(at(tri, "B'")).toEqual([-4, -1]);
    expect(remove(tri, ["p2"])).toEqual(objs);
    expect(image("c1").slice(objs.length).map((o) => [o.id, o.label])).toEqual([["c2", undefined], ["B'", "B'"]]);
    // An image's image has them too, and one asked for by name is the one that's there.
    const twice = addSpec(tri, { type: "translation", of: ["p2", "B'"], points: ["O", "A"] });
    if ("error" in twice) throw new Error(twice.error);
    expect(twice.objs.slice(tri.length).map((o) => o.id)).toEqual(["p3", "A''", "B''", "C''"]);
  });

  it("asks for the angle once a rotation has its object and centre", () => {
    const one = click(tri, "rotation", [], "A", { x: 0, y: 0 })!;
    const two = click(one.objs, "rotation", one.picked, "B", { x: 4, y: 0 })!;
    expect(two).toMatchObject({ picked: [], ask: ["B", "A"] });
    const done = transformWith(two.objs, "rotation", two.ask!, 180);
    if ("error" in done) throw new Error(done.error);
    expect(at(done.objs, done.built)).toEqual([-4, 0]);
  });

  it("draws an angle's arc the short way round", () => {
    const s = resolve(tri).get("m3");
    expect(s?.t === "value" && s.arc).toMatchObject({ c: { x: 0, y: 0 }, from: 0 });
    expect(s?.t === "value" && s.arc?.sweep).toBeCloseTo(Math.PI / 2);
  });

  it("stores a measurement in one variable at a time", () => {
    const a = addSpec(tri, { type: "length", name: "m7", of: ["s1"], store: "len" });
    if ("error" in a) throw new Error(a.error);
    const b = addSpec(a.objs, { type: "area", name: "m8", of: ["p1"], store: "len" });
    if ("error" in b) throw new Error(b.error);
    expect(b.objs.filter((o) => o.kind === "measure" && o.store === "len").map((o) => o.id)).toEqual(["m8"]);
    expect(addSpec(tri, { type: "area", of: ["p1"], store: "2x" })).toMatchObject({ error: expect.stringContaining("variable") });
  });
});

describe("hide/show, attributes, coordinates and equations", () => {
  const base: GeoObj[] = [
    { id: "A", kind: "point", x: 1, y: 2 },
    { id: "B", kind: "point", x: 3, y: 6 },
    { id: "C", kind: "point", x: 0, y: -1 },
    { id: "l1", kind: "line", a: "A", b: "B" },
    { id: "c1", kind: "circle", centre: "A", r: 2 },
    { id: "l2", kind: "line", a: "C", b: "A" },
  ];
  const text = (objs: GeoObj[], id: string) => {
    const s = resolve(objs).get(id);
    return s?.t === "value" ? s.text : undefined;
  };

  it("labels a point, a line and a circle, and follows them", () => {
    const objs: GeoObj[] = [...base, { id: "e1", kind: "coords", of: "A" }, { id: "e2", kind: "coords", of: "l1" }, { id: "e3", kind: "coords", of: "c1" }];
    expect(text(objs, "e1")).toBe("(1, 2)");
    expect(text(objs, "e2")).toBe("y=2x");
    expect(text(objs, "e3")).toBe("(x−1)²+(y−2)²=2²");
    const moved = objs.map((o) => (o.id === "A" ? { ...o, x: -1, y: 0 } : o));
    expect(text(moved, "e1")).toBe("(−1, 0)");
    expect(text(moved, "e2")).toBe("y=1.5x+1.5");
    expect(text(moved, "e3")).toBe("(x+1)²+y²=2²");
    expect(text([...base, { id: "e4", kind: "coords", of: "l2" }], "e4")).toBe("y=3x−1");
  });

  it("goes with its object, and isn't a measurement", () => {
    const objs: GeoObj[] = [...base, { id: "e1", kind: "coords", of: "l1" }];
    expect(remove(objs, ["B"]).some((o) => o.id === "e1")).toBe(false);
    // Measurement Transfer takes a measurement first: the label isn't one.
    expect(click(objs, "transfer", [], "e1", { x: 0, y: 0 })).toBeNull();
  });

  it("still works out hidden objects, and tells the agent", () => {
    const objs = base.map((o) => (o.id === "A" ? { ...o, hidden: true } : o.id === "l1" ? { ...o, attrs: { colour: "Red", style: "Dashed" as const } } : o));
    expect(resolve(objs).get("l1")).toBeDefined();
    const seen = read(objs);
    expect(seen.find((o) => o.id === "A")).toMatchObject({ hidden: true });
    expect(seen.find((o) => o.id === "l1")).toMatchObject({ attrs: { colour: "Red", style: "Dashed" } });
  });
});

describe("loci", () => {
  /** M runs along the locus's path as D goes round the circle, each figure its own; every read of a midpoint's `of` is counted (and past the limit, stopped). */
  const figure = (k: number, count: { n: number }, on?: string): GeoObj[] => {
    const mid = { id: `M${k}`, kind: "midpoint", of: [`D${k}`, `B${k}`] } as GeoObj;
    Object.defineProperty(mid, "of", {
      enumerable: true,
      get: () => {
        if (++count.n > 50_000) throw new Error("the loci are worked out inside one another");
        return [`D${k}`, `B${k}`];
      },
    });
    return [
      { id: `A${k}`, kind: "point", x: k, y: 0 },
      { id: `B${k}`, kind: "point", x: k + 4, y: 2 },
      { id: `c${k}`, kind: "circle", centre: `A${k}`, r: 2 },
      { id: `D${k}`, kind: "pointon", on: on ?? `c${k}`, t: 0.5 },
      mid,
      { id: `lo${k}`, kind: "locus", of: `M${k}`, driver: `D${k}` },
    ];
  };

  it("works each of eight out once, not inside the ones after it", () => {
    const count = { n: 0 };
    const objs = Array.from({ length: 8 }, (_, k) => figure(k, count)).flat();
    const shapes = resolve(objs);
    // 97 places of each driver, and a few looks at how each midpoint is built.
    expect(count.n).toBeLessThan(8 * 97 * 2);
    for (let k = 0; k < 8; k++) {
      const s = shapes.get(`lo${k}`);
      const path = s?.t === "curve" ? s.pieces[0]! : [];
      expect(path).toHaveLength(97);
      // Half the circle's size, about halfway between its centre and B.
      for (const q of path) expect(Math.hypot(q.x - (k + 2), q.y - 1)).toBeCloseTo(1);
    }
  });

  it("follows a point on another locus, whether or not its driver moves that one", () => {
    // The second driver runs along the first path, which stays still.
    const along = resolve([...figure(0, { n: 0 }), ...figure(1, { n: 0 }, "lo0")]).get("lo1");
    const path = along?.t === "curve" ? along.pieces[0]! : [];
    expect(path).toHaveLength(97);
    for (const q of path) expect(Math.hypot(q.x - 3.5, q.y - 1.5)).toBeCloseTo(0.5, 2);
    // The second driver carries the first path along, with P at the start of it: P's path is the segment, halved.
    const carried = resolve([
      { id: "E1", kind: "point", x: 0, y: 6 },
      { id: "E2", kind: "point", x: 4, y: 6 },
      { id: "s", kind: "segment", a: "E1", b: "E2" },
      { id: "B0", kind: "pointon", on: "s", t: 0.25 },
      { id: "A0", kind: "point", x: 0, y: 0 },
      { id: "c0", kind: "circle", centre: "A0", r: 2 },
      { id: "D0", kind: "pointon", on: "c0", t: 0.5 },
      { id: "M0", kind: "midpoint", of: ["D0", "B0"] },
      { id: "lo0", kind: "locus", of: "M0", driver: "D0" },
      { id: "P", kind: "pointon", on: "lo0", t: 0 },
      { id: "lo1", kind: "locus", of: "P", driver: "B0" },
    ]).get("lo1");
    const moved = carried?.t === "curve" ? carried.pieces[0]! : [];
    expect(moved).toHaveLength(97);
    expect(moved[0]).toMatchObject({ x: expect.closeTo(1), y: expect.closeTo(3) });
    expect(moved[96]).toMatchObject({ x: expect.closeTo(3), y: expect.closeTo(3) });
  });

  /** k loci on one another, each driver (Bi, along its own segment) moving every path before its own; every read of the first midpoint is counted. */
  const nested = (k: number, count: { n: number }, t = 0.4): GeoObj[] => {
    const objs: GeoObj[] = [{ id: "A", kind: "point", x: -5, y: 0 }, { id: "c", kind: "circle", centre: "A", r: 3 }];
    for (let i = 1; i < k; i++) {
      objs.push({ id: `E${i}`, kind: "point", x: 2 * i, y: -7 }, { id: `F${i}`, kind: "point", x: 2 * i + 3, y: 7 - 2 * i }, { id: `s${i}`, kind: "segment", a: `E${i}`, b: `F${i}` });
      objs.push({ id: `B${i}`, kind: "pointon", on: `s${i}`, t: 0.3 });
      if (i > 1) objs.push({ id: `Z${i}`, kind: "midpoint", of: [i > 2 ? `Z${i - 1}` : "B1", `B${i}`] });
    }
    const end = k > 2 ? `Z${k - 1}` : "B1";
    const mid = { id: "M", kind: "midpoint", of: ["D", end] } as GeoObj;
    Object.defineProperty(mid, "of", {
      enumerable: true,
      get: () => {
        if (++count.n > 50_000) throw new Error("the loci are worked out inside one another");
        return ["D", end];
      },
    });
    objs.push({ id: "D", kind: "pointon", on: "c", t: 0.5 }, mid, { id: "lo0", kind: "locus", of: "M", driver: "D" });
    for (let i = 1; i < k; i++) objs.push({ id: `P${i}`, kind: "pointon", on: `lo${i - 1}`, t, driven: true }, { id: `lo${i}`, kind: "locus", of: `P${i}`, driver: `B${i}` });
    return objs;
  };

  it("on loci on loci, six deep, still takes one look at the figure for each point drawn", () => {
    const count = { n: 0 };
    const shapes = resolve(nested(6, count));
    // 97 places of each driver, one for each point on a path, and a few looks at how it's built: 97⁶ if each path were drawn inside the next.
    expect(count.n).toBeLessThan(6 * 97 + 5 + 50);
    for (let i = 0; i < 6; i++) {
      const s = shapes.get(`lo${i}`);
      expect(s?.t === "curve" && s.pieces[0]).toHaveLength(97);
    }
    // P5 keeps D's place, so B5 carries it half as far as it goes itself, and half again for M.
    const s = shapes.get("lo5");
    const [from, to] = s?.t === "curve" ? [s.pieces[0]![0]!, s.pieces[0]![96]!] : [];
    expect(to!.x - from!.x).toBeCloseTo(3 / 4);
    expect(to!.y - from!.y).toBeCloseTo((7 - 10 + 7) / 4);
  });

  /** D runs along a segment and M is its shadow from K on the line through B: M's steps aren't even, and B tilts them. */
  const shadow = (b: number, p: { t: number; driven?: true }): GeoObj[] => [
    ...([["K", 0, 6], ["E", -4, 3], ["F", 4, 3], ["U", -10, -1], ["V", -10, -6], ["W", 8, -3]] as const).map(([id, x, y]): GeoObj => ({ id, kind: "point", x, y })),
    { id: "s", kind: "segment", a: "E", b: "F" },
    { id: "sb", kind: "segment", a: "U", b: "V" },
    { id: "B", kind: "pointon", on: "sb", t: b },
    { id: "l", kind: "line", a: "B", b: "W" },
    { id: "D", kind: "pointon", on: "s", t: 0.5 },
    { id: "k", kind: "line", a: "K", b: "D" },
    { id: "M", kind: "intersection", of: ["k", "l"], n: 0 },
    { id: "lo", kind: "locus", of: "M", driver: "D" },
    { id: "P", kind: "pointon", on: "lo", ...p },
    { id: "lo2", kind: "locus", of: "P", driver: "B" },
  ];
  const at = (s: Shape | undefined) => (s?.t === "pt" ? s.p : { x: NaN, y: NaN });

  it("keeps a point on one where its driver is, not how far along it is (checked on a real CX II CAS)", () => {
    // The handheld's own: D's place 0.2381, M at (0, −3.988) with B carried down its segment.
    const p = at(resolve(shadow(0.8446, { t: 0.2380924479167, driven: true })).get("P"));
    expect([p.x, p.y]).toEqual([expect.closeTo(-7.635, 2), expect.closeTo(-4.932, 2)]);
    // The path it takes with B passes through there: at B's end, to (−8.17, −5.70).
    const s = resolve(shadow(0.1, { t: 0.2380924479167, driven: true })).get("lo2");
    expect(s?.t === "curve" && s.pieces[0]![96]).toEqual({ x: expect.closeTo(-8.171, 2), y: expect.closeTo(-5.695, 2) });
  });

  it("opens an older document's point on one where it was, and keeps it by the driver from then on", () => {
    const old = shadow(0.1, { t: 0.2 });
    const p = at(resolve(old).get("P"));
    expect([p.x, p.y]).toEqual([expect.closeTo(-5.5, 2), expect.closeTo(-1.875, 2)]);
    const now = settled(old);
    expect(now.find((o) => o.id === "P")).toMatchObject({ driven: true, t: expect.closeTo(0.238, 3) });
    expect(at(resolve(now).get("P"))).toEqual(p);
    expect(settled(now)).toBe(now);
  });

  it("puts a Point On exactly where the path is nearest, an image's path too", () => {
    const objs = shadow(0.1, { t: 0.5, driven: true });
    const want = at(resolve(objs).get("P"));
    expect(placeOn(objs, "lo", want)).toEqual({ t: expect.closeTo(0.5, 9), driven: true });
    const turned: GeoObj[] = [...objs, { id: "i", kind: "transform", op: "symmetry", of: "lo", by: ["K"] }];
    const put = placeOn(turned, "i", { x: -want.x, y: 12 - want.y });
    expect(put).toEqual({ t: expect.closeTo(0.5, 9), driven: true });
    const q = at(resolve([...turned, { id: "Q", kind: "pointon", on: "i", ...put! }]).get("Q"));
    expect([q.x, q.y]).toEqual([expect.closeTo(-want.x), expect.closeTo(12 - want.y)]);
  });

  it("on a path that comes back over itself, takes the way round it's told", () => {
    // The foot of D's perpendicular on a diameter: each place is passed twice.
    const objs: GeoObj[] = [
      { id: "O", kind: "point", x: 0, y: 0 },
      { id: "R", kind: "point", x: 3, y: 0 },
      { id: "c", kind: "circle", centre: "O", through: "R" },
      { id: "d", kind: "line", a: "O", b: "R" },
      { id: "D", kind: "pointon", on: "c", t: 1 },
      { id: "p", kind: "perpendicular", through: "D", to: "d" },
      { id: "H", kind: "intersection", of: ["p", "d"], n: 0 },
      { id: "lo", kind: "locus", of: "H", driver: "D" },
    ];
    for (const t of [1, 5]) expect(placeOn(objs, "lo", { x: 3 * Math.cos(t), y: 0 }, {}, (u) => Math.abs(u - t))).toEqual({ t: expect.closeTo(t, 6), driven: true });
  });

  it("goes through its point where a slider or the page's radians decide where that is", () => {
    const objs: GeoObj[] = [
      { id: "A", kind: "point", x: 0, y: 0 },
      { id: "c", kind: "circle", centre: "A", r: 2 },
      { id: "D", kind: "pointon", on: "c", t: 0 },
      { id: "n", kind: "calc", expr: "k", vars: {}, at: { x: 0, y: 0 } },
      { id: "K", kind: "point", x: 5, y: 0 },
      { id: "Q", kind: "transform", op: "rotation", of: "D", by: ["K", "n"] },
      { id: "lo", kind: "locus", of: "Q", driver: "D" },
    ];
    const shapes = resolve(objs, { vars: { k: Math.PI / 2 }, angle: "rad" });
    const [q, lo] = [shapes.get("Q"), shapes.get("lo")];
    // D is where the path starts, at t 0, and Q is D a quarter turn about K.
    expect(q).toMatchObject({ t: "pt", p: { x: expect.closeTo(5), y: expect.closeTo(-3) } });
    expect(lo?.t === "curve" && lo.pieces[0]![0]).toEqual({ x: expect.closeTo(5), y: expect.closeTo(-3) });
  });
});

// An opened file's analytic window whose units aren't centimetres: 4 to a cm across, 3 up (checked on a real CX II CAS).
describe("figures in an analytic window", () => {
  const unit = { x: 4, y: 3 };
  const window = { xmin: -10, xmax: 10, ymin: -5, ymax: 10, xscl: 2, yscl: 5 };
  const inside: GeoObj[] = [
    { id: "P", kind: "point", x: 0, y: 0, unit },
    { id: "Q", kind: "point", x: 1, y: 1, unit },
    { id: "s", kind: "segment", a: "P", b: "Q" },
    { id: "m", kind: "measure", what: "length", of: ["s"] },
    { id: "e", kind: "coords", of: "Q" },
    { id: "R", kind: "transform", op: "rotation", of: "Q", by: ["P"], amount: 90 },
  ];
  const outside: GeoObj[] = [
    { id: "A", kind: "point", x: 5, y: 0 },
    { id: "B", kind: "point", x: 8, y: 4 },
    { id: "t", kind: "segment", a: "A", b: "B" },
    { id: "n", kind: "measure", what: "length", of: ["t"] },
  ];
  const objs = [...inside, ...outside];
  const text = (list: GeoObj[], id: string) => {
    const s = resolve(list).get(id);
    return s?.t === "value" ? s.text : undefined;
  };
  const frame = analyticFrame({ analytic: true, unit, window })!;

  it("are measured and turned in its units, the page's own in cm", () => {
    expect([text(objs, "m"), text(objs, "e"), text(objs, "n")]).toEqual(["5 u", "(4, 3)", "5 cm"]);
    // (4, 3) turned to (−3, 4), which is 0.75 cm to the left and 1.33 up.
    expect(resolve(objs).get("R")).toEqual({ t: "pt", p: { x: expect.closeTo(-0.75), y: expect.closeTo(4 / 3) } });
    expect(read(objs).find((o) => o.id === "Q")).toMatchObject({ x: 4, y: 3, inAnalyticWindow: true });
  });

  it("take new points drawn in the frame, and join nothing on the page", () => {
    const inFrameAt = { x: -1, y: 1 };
    expect(click(objs, "segment", ["P"], null, inFrameAt, frame)?.objs.at(-2)).toMatchObject({ kind: "point", ...inFrameAt, unit });
    expect(click(objs, "segment", ["P"], null, { x: 6, y: 1 }, frame)).toBeNull();
    expect(click(objs, "segment", ["P"], "A", { x: 5, y: 0 }, frame)).toBeNull();
    expect(click(objs, "segment", ["A"], null, inFrameAt, frame)).toBeNull();
    expect(redefinePoint(objs, "Q", "t", { x: 6.5, y: 2 }).find((o) => o.id === "Q")).toMatchObject({ kind: "point", unit });
    expect(inFrame(frame, { x: 9, y: 1 })).toEqual({ x: 2.5, y: 1 });
  });

  it("keep their coordinates when Window Settings changes the range, the frame staying where it is", () => {
    const p = withWindow({ kind: "geometry", id: 1, analytic: true, unit, window, objects: objs }, { ...window, xmin: 0, xmax: 5, ymin: 0, ymax: 30 });
    expect(p.unit).toEqual({ x: 1, y: 6 });
    expect([text(p.objects, "e"), text(p.objects, "n")]).toEqual(["(4, 3)", "5 cm"]);
    const [f, a] = [analyticFrame(p)!, p.objects.find((o) => o.id === "A") as { x: number }];
    expect([f.xmax - f.xmin, f.ymax - f.ymin]).toEqual([5, 5]);
    expect(a.x - f.xmin).toBeCloseTo(5 - frame.xmin);
  });

  it("are drawn true after Zoom – Square, which takes y's range to x's units about 0 (checked on a real CX II CAS)", () => {
    const page = (unit: { x: number; y: number }, w: [number, number, number, number]) => squared({ kind: "geometry", id: 1, analytic: true, unit, window: { xmin: w[0], xmax: w[1], ymin: w[2], ymax: w[3], xscl: 1, yscl: 1 }, objects: objs });
    const [up, down] = [page({ x: 1.5, y: 1 }, [-6, 12, -3, 8]), page({ x: 1, y: 2.5 }, [-10, 6, -20, 10])];
    expect([up.unit, up.window]).toEqual([{ x: 1.5, y: 1.5 }, expect.objectContaining({ xmin: -6, xmax: 12, ymin: -4.5, ymax: 12 })]);
    expect([down.unit, down.window]).toEqual([{ x: 1, y: 1 }, expect.objectContaining({ xmin: -10, xmax: 6, ymin: -8, ymax: 4 })]);
    const p = squared({ kind: "geometry", id: 1, analytic: true, unit, window, objects: objs });
    expect([text(p.objects, "e"), text(p.objects, "n")]).toEqual(["(4, 3)", "5 cm"]);
    // A page with no such window is square as it is.
    const plain = { kind: "geometry" as const, id: 1, objects: objs };
    expect(squared(plain)).toBe(plain);
  });
});

describe("angles in gradians", () => {
  const at = (x: number, y: number, id: string, unit?: { x: number; y: number }): GeoObj => ({ id, kind: "point", x, y, ...(unit ? { unit } : {}) });
  const angle = (id: string, p: string): GeoObj => ({ id, kind: "measure", what: "angle", of: [`B${p}`, `A${p}`, `C${p}`] });
  const unit = { x: 2, y: 2 };

  it("writes the analytic window's in the Graphing Angle and the page's in its own", () => {
    const objs: GeoObj[] = [at(0, 0, "A"), at(1, 0, "B"), at(0, 1, "C"), angle("m", ""), at(5, 0, "Aw", unit), at(6, 0, "Bw", unit), at(5, 1, "Cw", unit), angle("w", "w")];
    const shapes = resolve(objs, { angle: "deg", graphAngle: "grad" });
    expect(shapes.get("m")).toMatchObject({ value: expect.closeTo(90), text: "90°" });
    expect(shapes.get("w")).toMatchObject({ value: expect.closeTo(100), text: "100 grad" });
  });

  it("turns by a measured one, and takes sin of it, but turns by a typed amount in degrees", () => {
    const objs: GeoObj[] = [
      at(0, 0, "A"), at(1, 0, "B"), at(0, 1, "C"), angle("m", ""),
      { id: "R", kind: "transform", op: "rotation", of: "B", by: ["A", "m"] },
      { id: "T", kind: "transform", op: "rotation", of: "B", by: ["A"], amount: 90 },
      { id: "s", kind: "calc", expr: "sin(a)", vars: { a: "m" }, at: { x: 0, y: 0 } },
    ];
    const shapes = resolve(objs, { angle: "grad" });
    for (const id of ["R", "T"]) expect(shapes.get(id)).toMatchObject({ p: { x: expect.closeTo(0), y: expect.closeTo(1) } });
    expect(shapes.get("s")).toMatchObject({ value: expect.closeTo(1) });
  });

  it("Auto is the document's, and a new Geometry page's angle is degrees whatever that is", () => {
    expect(graphAngleOf({}, "grad")).toBe("grad");
    expect(graphAngleOf({ gsettings: { graphAngle: "Radian" } }, "grad")).toBe("rad");
    expect(geoAngleOf({}, "grad")).toBe("deg");
    expect(geoAngleOf({ gsettings: { geoAngle: "Auto" } }, "grad")).toBe("grad");
  });
});
