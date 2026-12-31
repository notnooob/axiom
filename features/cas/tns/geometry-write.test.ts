// SPDX-License-Identifier: GPL-3.0-or-later
// The Geometry card writer, read back with the card reader: Axiom-made pages only (no TI document's content).
import { describe, expect, it } from "vitest";
import { refsOf, resolve, type GeoObj, type Shape } from "../geometry/model";
import { DEGREE } from "../geometry/numeric";
import type { GeometryPage } from "../state/document";
import type { PageGroup } from "../state/layout";
import { readGeoGrapher, regionView, type RawObj } from "./geographer";
import { GgObjects, TEXT_H, textWidth } from "./geographer-write";
import { geometryCard, geometryRegion, graphConstruction, geometrySym, geometryUnwritten, ORIGIN } from "./geometry-write";

type Node = { name: string; kids: Node[]; text: string };

/** The card's XML as a tree (its tags have no attributes inside the widget, so a small reader does). */
function parse(xml: string): Node {
  const root: Node = { name: "", kids: [], text: "" };
  const stack = [root];
  const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  for (const m of xml.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>|([^<]+)/g)) {
    const top = stack[stack.length - 1]!;
    if (m[4] !== undefined) top.text += unesc(m[4]);
    else if (m[1]) stack.pop();
    else {
      const n: Node = { name: m[2]!.replace(/^gg:/, ""), kids: [], text: "" };
      top.kids.push(n);
      if (!m[3]) stack.push(n);
    }
  }
  return root;
}
const textOf = (n: Node): string => n.text + n.kids.map(textOf).join("");
const find = (n: Node, name: string): Node | undefined => (n.name === name ? n : n.kids.map((k) => find(k, name)).find(Boolean));

/**
 * The card's objects as import.ts hands them to the reader (a child with children of its own also
 * gives them as parent.child), then the figure's own settings as a "fig" object.
 */
function rawObjects(card: string): RawObj[] {
  const fig = find(parse(card), "fig")!;
  const objs = find(fig, "objs");
  const fields = (o: Node) => Object.fromEntries(o.kids.flatMap((k) => [[k.name, textOf(k).trim()], ...k.kids.map((kk) => [`${k.name}.${kk.name}`, textOf(kk).trim()])]));
  const own = Object.fromEntries(fig.kids.filter((k) => !k.kids.length).map((k) => [k.name, textOf(k).trim()]));
  return [...(objs?.kids ?? []).map((o) => ({ type: o.name, fields: fields(o) })), { type: "fig", fields: own }];
}

const geo = (objects: GeoObj[], over: Partial<GeometryPage> = {}): GeometryPage => ({ kind: "geometry", id: 1, objects, ...over });
const read = (p: GeometryPage) => readGeoGrapher(rawObjects(geometryCard(p)));
/** Where each object stands, to compare a page with what came back (names may differ, places mustn't). */
function places(objects: GeoObj[]): string[] {
  const r = (v: number) => (Math.round(v * 1000) / 1000 + 0).toString();
  const show = (s: Shape): string => {
    if (s.t === "pt") return `pt ${r(s.p.x)},${r(s.p.y)}`;
    if (s.t === "line") return `${s.bound} ${r(s.p.x)},${r(s.p.y)}→${r(s.q.x - s.p.x)}:${r(s.q.y - s.p.y)}`;
    if (s.t === "circle") return `circle ${r(s.c.x)},${r(s.c.y)} r${r(s.r)}`;
    if (s.t === "poly") return `poly ${s.pts.map((q) => `${r(q.x)},${r(q.y)}`).sort().join(" ")}`;
    if (s.t === "curve") return `curve ${s.pieces.length}`;
    return `value ${r(s.value)}`;
  };
  const shapes = resolve(objects);
  return objects.filter((o) => !o.hidden && shapes.get(o.id)).map((o) => `${o.kind} ${show(shapes.get(o.id)!)}`);
}
/** The same shapes shown, whatever the kind, for objects the reader brings back another way. */
const drawn = (objects: GeoObj[]) => places(objects).map((s) => s.replace(/^\S+ /, "")).sort();

const A: GeoObj = { id: "A", kind: "point", x: -3, y: 1, label: "A" };
const B: GeoObj = { id: "B", kind: "point", x: 4, y: 2 };
const C: GeoObj = { id: "C", kind: "point", x: 1, y: -3 };

describe("geometryCard", () => {
  it("writes a plane Geometry page that reads back as one, free points where they were and named", () => {
    const g = read(geo([A, B, { ...C, hidden: true }]));
    expect(g.app).toBe("geometry");
    expect(g.lost).toBe(0);
    expect(g.objects).toEqual([
      { id: "A", kind: "point", x: -3, y: 1, label: "A" },
      { id: "B", kind: "point", x: 4, y: 2 },
      { id: "C", kind: "point", x: 1, y: -3, hidden: true },
    ]);
  });

  it("keeps segments, lines, rays and vectors on their points", () => {
    const objects: GeoObj[] = [A, B, C, { id: "s1", kind: "segment", a: "A", b: "B" }, { id: "l1", kind: "line", a: "B", b: "C" }, { id: "r1", kind: "ray", a: "C", b: "A" }, { id: "v1", kind: "vector", a: "A", b: "C" }];
    const g = read(geo(objects));
    expect(g.lost).toBe(0);
    expect(g.objects.slice(3)).toEqual(objects.slice(3));
  });

  it("keeps what's built on other objects: midpoints, crossings, perpendiculars, bisectors and tangents", () => {
    const objects: GeoObj[] = [
      A,
      B,
      C,
      { id: "s1", kind: "segment", a: "A", b: "B" },
      { id: "D", kind: "midpoint", of: ["A", "B"] },
      { id: "l1", kind: "perpendicular", through: "C", to: "s1" },
      { id: "l2", kind: "parallel", through: "C", to: "s1" },
      { id: "E", kind: "intersection", of: ["s1", "l1"], n: 0 },
      { id: "l3", kind: "bisector", a: "B", b: "C" },
      { id: "r1", kind: "anglebisector", a: "A", b: "B", c: "C" },
      { id: "c1", kind: "circle", centre: "C", through: "D" },
      { id: "F", kind: "intersection", of: ["l2", "c1"], n: 1 },
      { id: "G", kind: "intersection", of: ["c1", "l2"], n: 0 },
      { id: "H", kind: "pointon", on: "c1", t: 2 },
      { id: "l4", kind: "tangent", to: "c1", at: "H" },
    ];
    const g = read(geo(objects));
    expect(g.lost).toBe(0);
    expect(g.objects.map((o) => o.kind)).toEqual(objects.map((o) => o.kind));
    expect(places(g.objects)).toEqual(places(objects));
  });

  it("writes a tangent at a point off the circle as the perpendicular to the radius there, following the point", () => {
    const objects: GeoObj[] = [A, B, C, { id: "c1", kind: "circle", centre: "A", through: "B" }, { id: "l1", kind: "tangent", to: "c1", at: "C" }];
    const card = geometryCard(geo(objects));
    // The handheld's tangent only takes a point on the circle: hidden helpers find where, then a perpendicular there.
    expect(card).not.toContain("<gg:tgline_p>");
    expect(card).toMatch(/<gg:line><gg:id>\d+<\/gg:id><gg:par>\d+ \d+ <\/gg:par><gg:line_pp><\/gg:line_pp>.*?<gg:asho>0<\/gg:asho>/);
    const tangent = resolve(objects).get("l1") as Extract<Shape, { t: "line" }>;
    const g = readGeoGrapher(rawObjects(card));
    expect(g.lost).toBe(0);
    const back = resolve(g.objects).get(g.objects.at(-1)!.id);
    // The same line: through the same touching point, the same way.
    expect(back?.t).toBe("line");
    if (back?.t !== "line") return;
    const cross = (back.q.x - back.p.x) * (tangent.q.y - tangent.p.y) - (back.q.y - back.p.y) * (tangent.q.x - tangent.p.x);
    expect(cross).toBeCloseTo(0);
    expect(back.p.x).toBeCloseTo(tangent.p.x);
    expect(back.p.y).toBeCloseTo(tangent.p.y);
  });

  it("keeps circles, polygons and the shapes the handheld builds whole", () => {
    const objects: GeoObj[] = [
      A,
      B,
      C,
      { id: "c1", kind: "circle", centre: "A", through: "B" },
      { id: "c2", kind: "circle", centre: "B", r: 2.5 },
      { id: "s1", kind: "segment", a: "A", b: "C" },
      { id: "c3", kind: "compass", centre: "B", r: ["s1"] },
      { id: "p1", kind: "polygon", pts: ["A", "B", "C"] },
      { id: "D", kind: "point", x: -4, y: -4 },
      { id: "p2", kind: "polygon", pts: ["A", "B", "C", "D"] },
      { id: "a1", kind: "arc", a: "A", b: "C", c: "B" },
      { id: "p3", kind: "regpoly", centre: "D", vertex: "C", n: 6 },
      { id: "p4", kind: "rectangle", a: "A", b: "B", c: "D" },
    ];
    const g = read(geo(objects));
    expect(g.lost).toBe(0);
    // The rectangle's and the hexagon's corners come back as points of their own, moving with them.
    expect(drawn(g.objects).filter((s) => !s.startsWith("pt"))).toEqual(drawn(objects).filter((s) => !s.startsWith("pt")));
    expect(g.objects.filter((o) => o.kind === "circle" || o.kind === "compass" || o.kind === "arc" || o.kind === "regpoly" || o.kind === "rectangle").map((o) => o.kind)).toEqual(["circle", "circle", "compass", "arc", "regpoly", "rectangle"]);
  });

  it("keeps coordinates and equations where they were, beside what they're of", () => {
    const coords = (labelAt?: { x: number; y: number }): GeoObj[] => [
      A, B, { id: "l", kind: "line", a: "A", b: "B" }, { id: "c", kind: "circle", centre: "A", r: 2 },
      ...["A", "l", "c"].map((of): GeoObj => ({ id: `e${of}`, kind: "coords", of, ...(labelAt ? { labelAt } : {}) })),
    ];
    // The middle of the words' baseline, which one that hangs has below its box's corner.
    const places = (objects: GeoObj[]) =>
      [...resolve(objects)].flatMap(([id, s]) => (objects.find((o) => o.id === id)?.kind === "coords" && s.t === "value" ? [s.hang ? { x: s.at.x + s.hang.x + textWidth(s.text) / 2, y: s.at.y + s.hang.y - 0.74 * TEXT_H } : s.at] : []));
    for (const objects of [coords(), coords({ x: 3, y: -2.5 })]) expect(places(read(geo(objects, { axes: true })).objects)).toEqual(places(objects).map((p) => ({ x: expect.closeTo(p.x), y: expect.closeTo(p.y) })));
    // Moved with the point it's of.
    const at = (x: number) => resolve(coords({ x: 3, y: -2.5 }).map((o) => (o.id === "A" ? { ...o, x } : o)) as GeoObj[]).get("eA") as Extract<Shape, { t: "value" }>;
    expect(at(5).at.x - at(1).at.x).toBeCloseTo(4);
  });

  it("keeps a tangent to an image of a circle on the point it's from, not where that was", () => {
    const objects: GeoObj[] = [A, B, C, { id: "c1", kind: "circle", centre: "A", through: "B" }, { id: "i", kind: "transform", op: "dilation", of: "c1", by: ["C"], amount: 0.5 }, { id: "P", kind: "point", x: 9, y: 7 }, { id: "l1", kind: "tangent", to: "i", at: "P" }];
    const card = geometryCard(geo(objects));
    // The image's centre, which the handheld finds for itself, and no fixed point on the circle (pton_c).
    expect(card).toContain("<gg:center_c>");
    expect(card).not.toContain("<gg:pton_c>");
    const g = read(geo(objects));
    expect(drawn(g.objects)).toEqual(drawn(objects));
    const tangent = g.objects.find((o) => o.kind === "tangent");
    expect(tangent && refsOf(tangent)).toEqual([g.objects.find((o) => o.kind === "transform")!.id, g.objects.find((o) => o.label === "P" || (o.kind === "point" && o.x === 9))!.id]);
    expect(g.objects).toHaveLength(objects.length);
  });

  it("writes a compass from two points with a hidden segment between them", () => {
    const objects: GeoObj[] = [A, B, C, { id: "c1", kind: "compass", centre: "C", r: ["A", "B"] }];
    const page = geo(objects);
    const g = read(page);
    expect(drawn(g.objects)).toEqual(drawn(objects));
    expect(geometryCard(page, { w: 20, h: 13 }).match(/<gg:segment>.*?<\/gg:segment>/s)?.[0]).toContain("<gg:asho>0</gg:asho>");
    // Read back it's the two points again, with no segment left over.
    expect(g.objects.map((o) => o.kind)).toEqual(["point", "point", "point", "compass"]);
  });

  it("keeps points on objects where they are", () => {
    const objects: GeoObj[] = [
      A,
      B,
      C,
      { id: "s1", kind: "segment", a: "A", b: "B" },
      { id: "D", kind: "pointon", on: "s1", t: 0.25 },
      { id: "c1", kind: "circle", centre: "C", r: 2 },
      { id: "E", kind: "pointon", on: "c1", t: 1 },
      { id: "p1", kind: "polygon", pts: ["A", "B", "C"] },
      { id: "F", kind: "pointon", on: "p1", t: 0.6 },
    ];
    const g = read(geo(objects));
    expect(g.lost).toBe(0);
    expect(g.objects.map((o) => o.kind)).toEqual(objects.map((o) => o.kind));
    expect(places(g.objects)).toEqual(places(objects));
  });

  it("writes a point on a polygon as the handheld counts it: the side, then the way along it", () => {
    // A 4 by 4 square: halfway round is the far corner, side 2's start.
    const sq: GeoObj[] = [
      { id: "A", kind: "point", x: 0, y: 0 },
      { id: "B", kind: "point", x: 4, y: 0 },
      { id: "C", kind: "point", x: 4, y: 4 },
      { id: "D", kind: "point", x: 0, y: 4 },
      { id: "p1", kind: "polygon", pts: ["A", "B", "C", "D"] },
      { id: "E", kind: "pointon", on: "p1", t: 0.375 },
    ];
    expect(geometryCard(geo(sq))).toContain("<gg:pton_pol><gg:t>1.5</gg:t>");
  });

  it("keeps transformations and what they're taken by", () => {
    const objects: GeoObj[] = [
      A,
      B,
      C,
      { id: "s1", kind: "segment", a: "A", b: "B" },
      { id: "l1", kind: "line", a: "B", b: "C" },
      { id: "s2", kind: "transform", op: "symmetry", of: "s1", by: ["C"] },
      { id: "s3", kind: "transform", op: "reflection", of: "s1", by: ["l1"] },
      { id: "s4", kind: "transform", op: "translation", of: "s1", by: ["C", "A"] },
      { id: "s5", kind: "transform", op: "rotation", of: "s1", by: ["C"], amount: 30 },
      { id: "s6", kind: "transform", op: "dilation", of: "s1", by: ["C"], amount: 0.5 },
      { id: "D", kind: "transform", op: "rotation", of: "A", by: ["C"], amount: -90 },
    ];
    const card = geometryCard(geo(objects));
    for (const how of ["symm_po", "refl_lo", "transl_ppo", "rot_ao", "rot_pno"]) expect(card).toContain(`<gg:${how}>`);
    const g = readGeoGrapher(rawObjects(card));
    const back = g.objects.filter((o) => o.kind === "transform" && o.of === "s1");
    expect(back.map((o) => (o.kind === "transform" ? [o.op, o.by, o.amount] : []))).toEqual([
      ["symmetry", ["C"], undefined],
      ["reflection", ["l1"], undefined],
      ["translation", ["C", "A"], undefined],
      ["rotation", ["C"], 30],
      ["dilation", ["C"], 0.5],
    ]);
    const last = g.objects.at(-1);
    expect(last?.kind === "transform" && [last.op, last.of, last.by, last.amount]).toEqual(["rotation", "A", ["C"], -90]);
    // The typed angle and factor are hidden on the page, as Axiom shows none.
    expect(g.texts).toEqual([]);
  });

  it("keeps an image's vertices, ends and centre as its own", () => {
    const by = { kind: "transform" as const, op: "symmetry" as const, by: ["C"] };
    const objects: GeoObj[] = [
      { ...A, label: "A" },
      B,
      C,
      { id: "p1", kind: "polygon", pts: ["A", "B", "C"] },
      { id: "v1", kind: "vector", a: "A", b: "B" },
      { id: "c1", kind: "circle", centre: "A", r: 1 },
      { id: "p2", of: "p1", ...by },
      { id: "A'", of: "A", ...by, corner: "p2", label: "A'" },
      { id: "B'", of: "B", ...by, corner: "p2" },
      { id: "C'", of: "C", ...by, corner: "p2" },
      { id: "v2", of: "v1", ...by },
      { id: "D", of: "A", ...by, corner: "v2" },
      { id: "E", of: "B", ...by, corner: "v2" },
      { id: "c2", of: "c1", ...by },
      { id: "F", of: "A", ...by, corner: "c2" },
    ];
    const card = geometryCard(geo(objects));
    expect([card.split("<gg:vx_pol>").length, card.split("<gg:vx_subl>").length, card.split("<gg:center_c").length]).toEqual([4, 3, 2]);
    const g = readGeoGrapher(rawObjects(card));
    expect(places(g.objects)).toEqual(places(objects));
    const corners = (all: GeoObj[]) => all.flatMap((o) => (o.kind === "transform" && o.corner ? [[o.of, all.findIndex((x) => x.id === o.corner), o.label]] : []));
    expect(corners(g.objects)).toEqual(corners(objects));
  });

  // Checked on a real CX II CAS: they hang from the nearest place of the line, circle or side, as a measurement's words do.
  it("keeps where the labels of lines, circles and polygons are", () => {
    const objects: GeoObj[] = [
      A,
      B,
      C,
      { id: "s1", kind: "segment", a: "A", b: "B", label: "s", hang: { t: 0.25, dx: 0.1, dy: -0.2 } },
      { id: "c1", kind: "circle", centre: "C", through: "A", label: "c", hang: { t: 2, dx: 0, dy: 0 } },
      { id: "p1", kind: "polygon", pts: ["A", "B", "C"], label: "t", hang: { t: 1.5, dx: 0, dy: 0 } },
    ];
    const card = geometryCard(geo(objects));
    expect(card).toContain("<gg:lbl_l><gg:t>0.25</gg:t><gg:dx>0.1</gg:dx>");
    const hang = (all: GeoObj[]) => all.flatMap((o) => (o.hang ? [[o.label, ...[o.hang.t, o.hang.dx, o.hang.dy].map((n) => Number(n.toFixed(6)) + 0)]] : []));
    expect(hang(readGeoGrapher(rawObjects(card)).objects)).toEqual(hang(objects));
    // One nobody has moved is written where Axiom draws it, and comes back there: under the segment's middle.
    const [back] = hang(read(geo([A, B, { id: "s1", kind: "segment", a: "A", b: "B", label: "s" }])).objects);
    expect(back![1]).toBeCloseTo(0.5, 0);
  });

  it("writes an angle's words with no place of their own outside its arc", () => {
    const right: GeoObj[] = [
      { id: "O", kind: "point", x: 0, y: 0 },
      { id: "X", kind: "point", x: 5, y: 0 },
      { id: "Y", kind: "point", x: 0, y: 5 },
      { id: "m1", kind: "measure", what: "angle", of: ["X", "O", "Y"] },
    ];
    const text = rawObjects(geometryCard(geo(right))).find((o) => o.type === "text" && o.fields.par && (o.fields.chrs ?? "").includes("90"))!;
    const [x, y, w] = ["x", "y", "w"].map((f) => Number(text.fields[f]));
    // 2.77 cm from the vertex, half way round, by their middle.
    expect(x! + w! / 2 - ORIGIN.x).toBeCloseTo(1.955, 2);
    expect(y! - ORIGIN.y).toBeCloseTo(1.955 + 1.69, 2);
  });

  it("keeps measurements, stored ones and where a detached one was left", () => {
    const objects: GeoObj[] = [
      A,
      B,
      C,
      { id: "s1", kind: "segment", a: "A", b: "B" },
      { id: "c1", kind: "circle", centre: "C", r: 2 },
      { id: "p1", kind: "polygon", pts: ["A", "B", "C"] },
      { id: "m1", kind: "measure", what: "length", of: ["s1"], store: "len" },
      { id: "m2", kind: "measure", what: "area", of: ["c1"] },
      { id: "m3", kind: "measure", what: "perimeter", of: ["p1"], at: { x: 5, y: -5 } },
      { id: "m4", kind: "measure", what: "angle", of: ["A", "C", "B"] },
      { id: "m5", kind: "measure", what: "slope", of: ["s1"] },
      { id: "m6", kind: "measure", what: "area", of: ["p1"] },
      { id: "m7", kind: "measure", what: "length", of: ["c1"] },
    ];
    const g = read(geo(objects));
    expect(g.lost).toBe(0);
    const ms = g.objects.filter((o) => o.kind === "measure");
    expect(ms.map((o) => (o.kind === "measure" ? [o.what, o.store] : []))).toEqual([
      ["length", "len"],
      ["area", undefined],
      ["perimeter", undefined],
      ["angle", undefined],
      ["slope", undefined],
      ["area", undefined],
      // A circle's length is its circumference, which the handheld measures as a perimeter.
      ["perimeter", undefined],
    ]);
    const m3 = ms[2];
    const at = m3?.kind === "measure" ? m3.at : undefined;
    expect(at?.x).toBeCloseTo(5);
    expect(at?.y).toBeCloseTo(-5);
    const values = (os: GeoObj[]) => [...resolve(os).values()].filter((s) => s.t === "value").map((s) => (s.t === "value" ? s.value.toFixed(6) : ""));
    expect(values(g.objects)).toEqual(values(objects));
  });

  it("keeps Calculate: its expression, its values from the page and from the problem", () => {
    const objects: GeoObj[] = [A, B, { id: "s1", kind: "segment", a: "A", b: "B" }, { id: "m1", kind: "measure", what: "length", of: ["s1"] }, { id: "n1", kind: "calc", expr: "2*a+k", vars: { a: "m1", k: "=k" }, at: { x: 3, y: 4 }, store: "res" }];
    const g = read(geo(objects));
    expect(g.lost).toBe(0);
    const n1 = g.objects.at(-1);
    expect(n1?.kind === "calc" && [n1.expr, n1.vars, n1.store]).toEqual(["2*a+k", { a: "m1", k: "=k" }, "res"]);
    expect(n1?.kind === "calc" && n1.at.x).toBeCloseTo(3);
    expect(n1?.kind === "calc" && n1.at.y).toBeCloseTo(4);
  });

  it("keeps a value where it was when the handheld measures its text again on saving", () => {
    // The handheld keeps a text box's top-left corner and writes its own width for it on
    // saving: the value must come back to the same place whatever width it wrote.
    const A: GeoObj = { id: "A", kind: "point", x: -3, y: 1 };
    const B: GeoObj = { id: "B", kind: "point", x: 2, y: 2 };
    const objects: GeoObj[] = [A, B, { id: "s1", kind: "segment", a: "A", b: "B" }, { id: "m1", kind: "measure", what: "length", of: ["s1"], store: "len" }, { id: "n1", kind: "calc", expr: "2*len+1", vars: { len: "m1" }, at: { x: -4, y: -3 } }];
    const raw = rawObjects(geometryCard(geo(objects)));
    const resaved = raw.map((o) => (o.type === "text" && o.fields.w ? { ...o, fields: { ...o.fields, w: String(Number(o.fields.w) * 0.9) } } : o));
    for (const r of [raw, resaved]) {
      const n1 = readGeoGrapher(r).objects.find((o) => o.kind === "calc");
      expect(n1?.kind === "calc" && [n1.at.x, n1.at.y].map((v) => Math.round(v * 1e9) / 1e9)).toEqual([-4, -3]);
    }
  });

  it("keeps conics and a locus", () => {
    const objects: GeoObj[] = [
      A,
      B,
      C,
      { id: "D", kind: "point", x: 0, y: 5 },
      { id: "E", kind: "point", x: -2, y: -2 },
      { id: "k1", kind: "conic", type: "ellipse", of: ["A", "B", "D"] },
      { id: "k2", kind: "conic", type: "hyperbola", of: ["A", "B", "C"] },
      { id: "l1", kind: "line", a: "C", b: "E" },
      { id: "k3", kind: "conic", type: "parabola", of: ["D", "l1"] },
      { id: "k4", kind: "conic", type: "five", of: ["A", "B", "C", "D", "E"] },
      { id: "c1", kind: "circle", centre: "A", r: 1 },
      { id: "F", kind: "pointon", on: "c1", t: 0 },
      { id: "G", kind: "midpoint", of: ["F", "B"] },
      { id: "lo1", kind: "locus", of: "G", driver: "F" },
    ];
    const card = geometryCard(geo(objects));
    for (const how of ["el_ffp", "hyperb_ffp", "pab_fd", "conic_5p", "locus_pt"]) expect(card).toContain(`<gg:${how}>`);
    const g = readGeoGrapher(rawObjects(card));
    expect(g.lost).toBe(0);
    expect(g.objects.filter((o) => o.kind === "conic")).toEqual(objects.filter((o) => o.kind === "conic"));
    expect(g.objects.find((o) => o.kind === "locus")).toEqual({ id: "lo1", kind: "locus", of: "G", driver: "F" });
  });

  it("keeps Attributes", () => {
    const objects: GeoObj[] = [
      { ...A, attrs: { colour: "Red" } },
      B,
      { id: "s1", kind: "segment", a: "A", b: "B", attrs: { colour: "Blue", weight: "Thick", style: "Dashed" } },
      { id: "c1", kind: "circle", centre: "A", through: "B", attrs: { fill: "#00ff00" } },
    ];
    const g = read(geo(objects));
    expect(g.objects.map((o) => o.attrs)).toEqual([{ colour: "Red" }, undefined, { colour: "Blue", weight: "Thick", style: "Dashed" }, { fill: "#00ff00" }]);
  });

  it("keeps free texts, the analytic window and the view", () => {
    const view = { x: 2, y: -1, w: 32 };
    const g = read(geo([A], { texts: [{ x: 1, y: 2, text: "hello" }], analytic: true, view }));
    // Axiom keeps a text's baseline, the card its top-left corner: it comes back where it was.
    expect(g.texts.map((t) => t.text)).toEqual(["hello"]);
    expect(g.texts[0]?.x).toBeCloseTo(1);
    expect(g.texts[0]?.y).toBeCloseTo(2);
    expect(g.axes).toBe(true);
    expect(read(geo([A])).axes).toBe(false);
    expect(g.view.x).toBeCloseTo(view.x);
    expect(g.view.y).toBeCloseTo(view.y);
    expect(g.view.w).toBe(32);
  });

  it("writes the view's zoom exactly as the handheld's rscl, the screen's top-left corner where it shows", () => {
    const card = geometryCard(geo([], { view: { x: 0, y: 0, w: 16 } }));
    expect(card).toContain("<gg:scle>1</gg:scle><gg:rscl>2</gg:rscl>");
    expect(card).toContain(`<gg:vpx>${ORIGIN.x - 8}</gg:vpx>`);
    // Any zoom, in or out, comes back as it was, about the same centre.
    for (const view of [{ x: 3, y: 1, w: 20 }, { x: -2.5, y: 4, w: 4 }, { x: 10, y: -6, w: 100 }, { x: 0, y: 0, w: 1 }, { x: 0, y: 0, w: 500 }]) {
      const back = readGeoGrapher(rawObjects(geometryCard(geo([], { view })))).view;
      expect(back.w).toBeCloseTo(view.w, 9);
      expect(back.x).toBeCloseTo(view.x, 9);
      expect(back.y).toBeCloseTo(view.y, 9);
    }
    expect(geometryCard(geo([], { view: { x: 0, y: 0, w: 20 } }))).toContain("<gg:scle>1</gg:scle><gg:rscl>1.6</gg:rscl>");
  });

  it("writes an image of a locus as the locus of its point's image, which the handheld draws, and a point on it too", () => {
    const objects: GeoObj[] = [
      A,
      B,
      C,
      { id: "l1", kind: "line", a: "B", b: "C" },
      { id: "c1", kind: "circle", centre: "A", r: 2 },
      { id: "D", kind: "pointon", on: "c1", t: 1 },
      { id: "M", kind: "midpoint", of: ["D", "B"] },
      { id: "lo1", kind: "locus", of: "M", driver: "D" },
      { id: "r1", kind: "transform", op: "reflection", of: "lo1", by: ["l1"], attrs: { weight: "Thick" } },
      { id: "r2", kind: "transform", op: "rotation", of: "r1", by: ["C"], amount: 60 },
      { id: "E", kind: "pointon", on: "r1", t: 0.3 },
    ];
    expect(geometryUnwritten(geo(objects))).toEqual([]);
    const raw = rawObjects(geometryCard(geo(objects)));
    expect(raw.filter((o) => o.fields.locus_pt !== undefined)).toHaveLength(3);
    const g = readGeoGrapher(raw);
    expect(g.lost).toBe(0);
    const curves = (objs: GeoObj[]) => [...resolve(objs).values()].flatMap((s) => (s.t === "curve" ? [s.pieces[0]!.map((q) => [q.x.toFixed(3), q.y.toFixed(3)])] : []));
    expect(curves(g.objects)).toEqual(curves(objects));
    expect(drawn(g.objects)).toEqual(drawn(objects));
    // On a graph as on a Geometry page.
    const on = new GgObjects();
    graphConstruction(on, 1, { xmin: -10, xmax: 10, ymin: -6, ymax: 6, xscl: 1, yscl: 1 }, geo(objects), 1, 1, { x: 1.6, y: 1.6 }, 1);
    expect(on.xml().match(/<gg:locus_pt>/g)).toHaveLength(3);
  });

  it("reads its own hidden helpers back as what they were for, and leaves a hidden object of the student's", () => {
    const objects: GeoObj[] = [
      A,
      B,
      C,
      { id: "s1", kind: "segment", a: "A", b: "B" },
      { id: "m1", kind: "measure", what: "length", of: ["s1"] },
      { id: "l1", kind: "line", a: "B", b: "C" },
      { id: "l2", kind: "perpendicular", through: "A", to: "l1" },
      { id: "D", kind: "point", x: 8, y: 8 },
      { id: "c1", kind: "circle", centre: "D", r: 2 },
      { id: "E", kind: "pointon", on: "c1", t: 1 },
      { id: "M", kind: "midpoint", of: ["E", "B"] },
      { id: "lo1", kind: "locus", of: "M", driver: "E" },
      // Along a line from its own point, from another, along one with no two points, and round a circle from a point off it.
      { id: "F", kind: "transfer", measure: "m1", onto: "l1", from: "B" },
      { id: "G", kind: "transfer", measure: "m1", onto: "l1", from: "C" },
      { id: "H", kind: "transfer", measure: "m1", onto: "l2", from: "A" },
      { id: "I", kind: "transfer", measure: "m1", onto: "c1", from: "C" },
      { id: "t1", kind: "tangent", to: "c1", at: "B" },
      { id: "k1", kind: "compass", centre: "C", r: ["A", "D"] },
      { id: "r1", kind: "transform", op: "reflection", of: "lo1", by: ["l1"] },
      { id: "r2", kind: "transform", op: "rotation", of: "r1", by: ["C"], amount: 40 },
      // The student's own hidden ray and point.
      { id: "h1", kind: "ray", a: "C", b: "A", hidden: true },
      { id: "J", kind: "midpoint", of: ["A", "D"], hidden: true },
    ];
    const g = read(geo(objects));
    expect(g.lost).toBe(0);
    // The same objects of the same parents, in the same order (a length of a segment is one either way).
    const shape = (objs: GeoObj[]) => {
      const n = new Map(objs.map((o, i) => [o.id, i]));
      return objs.map((o) => [o.kind, o.hidden ?? false, refsOf(o).map((r) => n.get(r))]);
    };
    expect(shape(g.objects)).toEqual(shape(objects));
    expect(drawn(g.objects)).toEqual(drawn(objects));
    // Shown on the handheld, a helper is the student's too, and what was laid along it stays there.
    const raw = rawObjects(geometryCard(geo(objects.slice(0, 13))));
    const ray = raw.find((o) => o.fields.ray_pp !== undefined)!;
    ray.fields.asho = "1";
    expect(readGeoGrapher(raw).objects.filter((o) => o.kind === "ray")).toMatchObject([{ kind: "ray" }]);
  });

  it("turns by the same angle whatever the Geometry Angle", () => {
    const objects: GeoObj[] = [A, B, { id: "R", kind: "transform", op: "rotation", of: "B", by: ["A"], amount: 90 }];
    const radian = Math.PI / 180;
    const raw = rawObjects(geometryCard(geo(objects), undefined, radian, radian));
    expect(readGeoGrapher(raw, undefined, radian, radian).objects.find((o) => o.kind === "transform")).toMatchObject({ op: "rotation", amount: 90 });
  });

  it("shows a page's axes with no coordinates on it, and reads them back", () => {
    const raw = rawObjects(geometryCard(geo([A, B], { axes: true })));
    expect(raw.at(-1)!.fields.mode).toBe("0");
    expect(readGeoGrapher(raw).pageAxes).toBe(true);
  });

  it("counts what it can't write as it is: an image of a locus in what moves with it, a point on one, a hidden object's condition", () => {
    const objects: GeoObj[] = [
      A,
      B,
      C,
      { id: "c1", kind: "circle", centre: "A", r: 2 },
      { id: "D", kind: "pointon", on: "c1", t: 1 },
      { id: "M", kind: "midpoint", of: ["D", "B"] },
      { id: "lo1", kind: "locus", of: "M", driver: "D" },
      { id: "a1", kind: "transform", op: "symmetry", of: "lo1", by: ["D"] },
      { id: "E", kind: "pointon", on: "a1", t: 0.5 },
      { id: "F", kind: "point", x: 2, y: 5, hidden: true, cond: { show: "k>1", line: "7" } },
    ];
    expect(geometryUnwritten(geo(objects))).toEqual(["locusImage", "pointon", "cond"]);
    const raw = rawObjects(geometryCard(geo(objects)));
    // Written where it stands, so the picture is the same; and still hidden.
    const e = resolve(objects).get("E");
    expect(raw.some((o) => o.fields.point_ !== undefined && e?.t === "pt" && Math.abs(Number(o.fields.x) - ORIGIN.x - e.p.x) < 1e-9)).toBe(true);
    expect(raw.filter((o) => o.fields.dlc === "7").map((o) => [o.fields.asho, o.fields.lhf])).toEqual([["0", ""]]);
  });

  it("writes what doesn't exist right now (circles apart, parallel lines) and everything built on it, at the page's corner", () => {
    const objects: GeoObj[] = [
      A,
      { id: "B", kind: "point", x: -1, y: 1 },
      { id: "C", kind: "point", x: 5, y: 1 },
      { id: "D", kind: "point", x: 6, y: 1 },
      { id: "c1", kind: "circle", centre: "A", through: "B" },
      { id: "c2", kind: "circle", centre: "C", through: "D" },
      { id: "P", kind: "intersection", of: ["c1", "c2"], n: 0, label: "P" },
      { id: "Q", kind: "intersection", of: ["c1", "c2"], n: 1 },
      { id: "R", kind: "midpoint", of: ["P", "C"] },
      { id: "s1", kind: "segment", a: "P", b: "Q" },
      { id: "s2", kind: "transform", op: "symmetry", of: "s1", by: ["C"] },
      { id: "r1", kind: "rectangle", a: "P", b: "Q", c: "C" },
      { id: "g1", kind: "regpoly", centre: "P", vertex: "C", n: 5 },
      { id: "m1", kind: "measure", what: "length", of: ["s1"] },
      { id: "l1", kind: "line", a: "A", b: "B" },
      { id: "l2", kind: "line", a: "C", b: "D" },
      { id: "X", kind: "intersection", of: ["l1", "l2"], n: 0 },
      { id: "cx", kind: "circle", centre: "X", r: 1 },
    ];
    const shapes = resolve(objects);
    expect(["P", "Q", "R", "s1", "X", "cx"].filter((id) => shapes.has(id))).toEqual([]);
    const card = geometryCard(geo(objects));
    // Nothing points at nothing: every parent is an object the card has.
    const raw = rawObjects(card);
    const ids = new Set(raw.map((o) => o.fields.id));
    for (const o of raw) for (const par of (o.fields.par ?? "").split(/\s+/).filter(Boolean)) expect(ids.has(par)).toBe(true);
    // The crossings sit at the page's corner, as the handheld writes them, and P keeps its name.
    const seq = raw.filter((o) => o.fields.obj_seq !== undefined || o.fields.point_ll !== undefined);
    expect(seq.map((o) => [o.fields.x, o.fields.y])).toEqual([["0", "0"], ["0", "0"], ["0", "0"]]);
    expect(raw.some((o) => o.type === "label" && o.fields.chrs?.endsWith(" P"))).toBe(true);
    // Read back, all of it is there again.
    const g = readGeoGrapher(raw);
    expect(g.lost).toBe(0);
    for (const kind of ["intersection", "midpoint", "rectangle", "regpoly", "measure", "transform"] as const) expect(g.objects.some((o) => o.kind === kind)).toBe(true);
    expect(g.objects.filter((o) => o.kind === "intersection")).toHaveLength(3);
    expect(g.objects.some((o) => o.kind === "circle" && o.r === 1)).toBe(true);
  });

  it("writes a Calculate's problem variables as the handheld does: type 1, with no parent", () => {
    const objects: GeoObj[] = [
      A,
      B,
      { id: "s1", kind: "segment", a: "A", b: "B" },
      { id: "m1", kind: "measure", what: "length", of: ["s1"] },
      { id: "n1", kind: "calc", expr: "q+k", vars: { q: "m1", k: "=k" }, at: { x: 0, y: 3 } },
      { id: "n2", kind: "calc", expr: "-k*2", vars: { k: "=k" }, at: { x: 0, y: -3 } },
    ];
    const raw = rawObjects(geometryCard(geo(objects)));
    const calcs = raw.filter((o) => o.fields.calc !== undefined);
    const lists = (o: RawObj) => ["vars", "type", "iobj", "varl"].map((k) => o.fields[`calc.${k}`]);
    // Each name in order with its type; iobj only for the page's values; the problem's flagged 8192.
    expect(calcs.map(lists)).toEqual([
      ["k q", "1 0", "1", ""],
      ["k", "1", "", ""],
    ]);
    expect(calcs.map((o) => o.fields.stat)).toEqual(["8208", "8208"]);
    expect(calcs[0]!.fields.par!.split(" ")).toHaveLength(2);
    // A negation in the handheld's own minus sign.
    expect(raw.find((o) => o.fields.expr?.endsWith("k*2"))?.fields.expr).toBe("−k*2");
    const g = readGeoGrapher(raw);
    expect(g.objects.filter((o) => o.kind === "calc").map((o) => o.kind === "calc" && [o.expr, o.vars])).toEqual([
      ["q+k", { k: "=k", q: "m1" }],
      ["-k*2", { k: "=k" }],
    ]);
  });

  it("writes a shown grid as stat 0 and a hidden one as stat 16", () => {
    const grid = (p: GeometryPage) => rawObjects(geometryCard(p)).find((o) => o.type === "grid")!.fields;
    expect([grid(geo([], { analytic: true, grid: true })).asho, grid(geo([], { analytic: true, grid: true })).stat]).toEqual(["1", "0"]);
    expect([grid(geo([], { analytic: true })).asho, grid(geo([], { analytic: true })).stat]).toEqual(["0", "16"]);
  });

  it("writes names in the handheld's characters: a prime as ', ℓ as l", () => {
    const raw = rawObjects(geometryCard(geo([{ ...A, label: "A′" }, B, { id: "l1", kind: "line", a: "A", b: "B", label: "ℓ" }])));
    expect(raw.filter((o) => o.type === "label" && o.fields.lbl_a === undefined).map((o) => o.fields.chrs?.split(" ").at(-1))).toEqual(["A'", "l"]);
    expect(raw.find((o) => o.type === "point")?.fields.lbl).toBe("A'");
  });

  it("centres a Geometry page in its region of a Page Layout, and reads it back the same", () => {
    const side: PageGroup = { slots: [1, 2], layout: 2 };
    expect(geometryRegion([side], 1)).toEqual({ w: 0.5, h: 1 });
    expect(geometryRegion([{ slots: [3, 1], layout: 3, split: 0.4 }], 1)).toEqual({ w: 1, h: 0.6 });
    expect(geometryRegion([{ slots: [1, null, 2], layout: 4 }], 2)).toEqual({ w: 1, h: 0.5 });
    expect(geometryRegion(undefined, 1)).toEqual({ w: 1, h: 1 });
    const view = { x: 2, y: -1, w: 32 };
    const card = geometryCard(geo([A], { view }), geometryRegion([side], 1));
    // The region shows the 32 cm Axiom does across half the screen: zoom 0.5, its top-left corner 16 cm left of the centre.
    expect(card).toContain(`<gg:vpx>${ORIGIN.x + view.x - 16}</gg:vpx>`);
    expect(card).toContain("<gg:rscl>0.5</gg:rscl>");
    const back = regionView(readGeoGrapher(rawObjects(card)).view, geometryRegion([side], 1));
    expect(back.x).toBeCloseTo(view.x);
    expect(back.y).toBeCloseTo(view.y);
    expect(back.w).toBeCloseTo(32);
  });

  describe("an opened file's analytic window", () => {
    const unit = { x: 4, y: 3 };
    const window = { xmin: -10, xmax: 10, ymin: -5, ymax: 10, xscl: 2, yscl: 5 };
    const inside: GeoObj[] = [
      { id: "P", kind: "point", x: 0.5, y: 1, unit },
      { id: "Q", kind: "point", x: 1, y: -0.5, unit },
      { id: "s1", kind: "segment", a: "P", b: "Q" },
      { id: "c1", kind: "circle", centre: "P", r: 2 },
      { id: "e1", kind: "coords", of: "P" },
      { id: "R", kind: "transform", op: "rotation", of: "Q", by: ["P"], amount: 90 },
      { id: "m1", kind: "measure", what: "length", of: ["s1"], store: "len" },
    ];
    const page = geo([...inside, A, B, { id: "s2", kind: "segment", a: "A", b: "B" }], { analytic: true, unit, window });

    it("goes back in its own units, in its own place, whatever else on the page changed", () => {
      expect(geometryUnwritten(page)).toEqual([]);
      const raw = rawObjects(geometryCard(page));
      const sys = raw.find((o) => o.type === "axes_system")!.fields;
      expect([sys.umin, sys.umax, sys.vmin, sys.vmax, sys.srfw, sys.srfh]).toEqual(["−10", "10", "−5", "10", "5", "5"]);
      expect(raw.filter((o) => o.fields.pton_axes !== undefined).map((o) => [o.fields["pton_axes.x"], o.fields["pton_axes.y"]])).toEqual([["2", "3"], ["4", "−1.5"]]);
      // Turned in the Graphing Angle (Radian here), as the handheld turns what's in the window.
      const g = readGeoGrapher(raw, undefined, Math.PI / 180);
      expect(g).toMatchObject({ axes: true, unit, window, lost: 0 });
      expect(drawn(g.objects)).toEqual(drawn(page.objects));
      expect(geometrySym(page)).toEqual([{ name: "len", value: String(Math.hypot(2, 4.5).toPrecision(14)).replace("-", "−") }]);
    });

    it("stays hidden with what's in it, and a page object's coordinates there are named as left out", () => {
      const g = read({ ...page, analytic: false });
      expect(g.axes).toBe(false);
      expect(g.unit).toEqual(unit);
      expect(geometryUnwritten({ ...page, objects: [...page.objects, { id: "e2", kind: "coords", of: "A" }] })).toEqual(["coords"]);
    });

    it("names the arcs and turned parabolas the handheld draws wrong in it, unless its scales are the same, and none on the page", () => {
      const shapes = (n: string, u?: { x: number; y: number }): GeoObj[] => [
        ...([["A", -7, -3], ["B", -5, 1], ["C", -1, -2], ["D", 1, -4], ["E", 8, -2]] as const).map(([id, x, y]): GeoObj => ({ id: n + id, kind: "point", x, y, ...(u ? { unit: u } : {}) })),
        { id: `${n}a`, kind: "arc", a: `${n}A`, b: `${n}B`, c: `${n}C` },
        { id: `${n}l`, kind: "line", a: `${n}D`, b: `${n}E` },
        { id: `${n}k`, kind: "conic", type: "parabola", of: [`${n}B`, `${n}l`] },
      ];
      const lost = (u: { x: number; y: number }, analytic = true) => geometryUnwritten(geo([...shapes("w", u), ...shapes("p")], { analytic, unit: u, window }));
      expect(lost({ x: 1.25, y: 2.5 })).toEqual(["parabola", "arc"]);
      expect(lost({ x: 1.25, y: 1.25 })).toEqual([]);
      expect(lost({ x: 1.25, y: 2.5 }, false)).toEqual([]);
    });
  });

  describe("Coordinates and Equations", () => {
    const labelled: GeoObj[] = [
      A,
      B,
      { id: "l1", kind: "line", a: "A", b: "B" },
      { id: "M", kind: "midpoint", of: ["A", "B"] },
      { id: "D", kind: "point", x: 12, y: 5 },
      { id: "c1", kind: "circle", centre: "D", r: 2 },
      { id: "e1", kind: "coords", of: "A" },
      { id: "e2", kind: "coords", of: "M" },
      { id: "e3", kind: "coords", of: "l1" },
      { id: "e4", kind: "coords", of: "c1" },
    ];
    const window = (raw: RawObj[]) => {
      const f = raw.find((o) => o.type === "axes_system")!.fields;
      return [f.umin, f.umax, f.vmin, f.vmax].map((v) => Number(v!.replace("−", "-")));
    };

    it("writes a point's as two numbers and their text, a line's and a circle's as an equation, on points of the axes", () => {
      const p = geo(labelled, { analytic: true });
      expect(geometryUnwritten(p)).toEqual([]);
      const raw = rawObjects(geometryCard(p));
      const at = raw.find((o) => o.fields.pton_axes !== undefined)!;
      expect([at.fields["pton_axes.x"], at.fields["pton_axes.y"], at.fields.par]).toEqual(["−3", "1", "1"]);
      expect(raw.filter((o) => o.fields.coord_p !== undefined).map((o) => [o.fields["coord_p.ty"], o.fields.num])).toEqual([["0", "−3"], ["1", "1"], ["0", "0.5"], ["1", "1.5"]]);
      expect(raw.filter((o) => o.fields.an_text_ !== undefined)).toHaveLength(2);
      expect(raw.find((o) => o.fields.equa_l !== undefined)?.fields.chrs).toMatch(/ y=0\.14x\+1\.43$/);
      expect(raw.find((o) => o.fields.equa_c !== undefined)?.fields.chrs).toMatch(/ \(x-12\)\^2\+\(y-5\)\^2=2\^2$/);
      // The window grows to hold the circle: outside it, the handheld shows no equation.
      expect(window(raw)).toEqual([-6, 14, -4, 7]);
      const g = readGeoGrapher(raw);
      expect(g.lost).toBe(0);
      expect(g.pageAxes).toBeUndefined();
      expect(g.objects.filter((o) => o.kind === "coords").map((o) => o.kind === "coords" && g.objects.find((x) => x.id === o.of)?.kind)).toEqual(["point", "midpoint", "line", "circle"]);
      expect(places(g.objects)).toEqual(places(labelled));
    });

    it("on a page with axes right across it, fills the screen with the window and reads back as those axes", () => {
      const raw = rawObjects(geometryCard(geo(labelled, { axes: true })));
      const [l, r, b, t] = window(raw) as [number, number, number, number];
      expect(l < -16 && r > 16 && b < -32 / 3 && t > 32 / 3).toBe(true);
      expect(raw.at(-1)!.fields.mode).toBe("0");
      expect(readGeoGrapher(raw).pageAxes).toBe(true);
    });

    it("leaves coordinates out of a part with an angle in it unless its angles there are the page's own", () => {
      const angled: GeoObj[] = [A, B, C, { id: "m1", kind: "measure", what: "angle", of: ["A", "B", "C"] }, { id: "e1", kind: "coords", of: "A" }, { id: "D", kind: "point", x: 9, y: 9 }, { id: "e2", kind: "coords", of: "D" }];
      expect(geometryUnwritten(geo(angled))).toEqual(["coords"]);
      expect(geometryUnwritten(geo(angled), 1)).toEqual([]);
      const count = (graph?: number) => readGeoGrapher(rawObjects(geometryCard(geo(angled), undefined, graph))).objects.filter((o) => o.kind === "coords").length;
      expect([count(), count(1)]).toEqual([1, 2]);
    });

    it("puts a part wholly in the analytic window in it, but not one with a measurement (the window has its own units)", () => {
      const objects: GeoObj[] = [A, B, { id: "s1", kind: "segment", a: "A", b: "B" }, C, { id: "D", kind: "point", x: 0, y: -1 }, { id: "s2", kind: "segment", a: "C", b: "D" }, { id: "m1", kind: "measure", what: "length", of: ["s2"] }];
      const how = (p: GeometryPage) => rawObjects(geometryCard(p)).filter((o) => o.type === "point").map((o) => (o.fields.pton_axes !== undefined ? "axes" : "page"));
      expect(how(geo(objects, { analytic: true }))).toEqual(["axes", "axes", "page", "page"]);
      expect(how(geo(objects))).toEqual(["page", "page", "page", "page"]);
    });
  });

  /** A point's place in a page, by its name. */
  const placeOf = (objects: GeoObj[], label: string, vars?: Record<string, number>) => {
    const s = resolve(objects, { vars }).get(objects.find((o) => o.label === label)?.id ?? "");
    return s?.t === "pt" ? s.p : undefined;
  };
  /** Each named point where it was, to within the joined-up curves' own rounding. */
  const samePlaces = (page: GeometryPage, back: GeoObj[], names: string[]) => {
    for (const n of names) {
      const [a, b] = [placeOf(page.objects, n), placeOf(back, n)];
      expect(b, n).toBeDefined();
      expect(Math.hypot(a!.x - b!.x, a!.y - b!.y), n).toBeLessThan(2e-3);
    }
  };

  describe("Measurement transfer", () => {
    const transfer = (id: string, onto: string, from: string): GeoObj => ({ id, kind: "transfer", measure: "m1", onto, from, label: id });
    const D: GeoObj = { id: "D", kind: "point", x: 0, y: 5 };
    const base: GeoObj[] = [A, B, C, D, { id: "s1", kind: "segment", a: "A", b: "B" }, { id: "m1", kind: "measure", what: "length", of: ["s1"] }];
    const how = (objects: GeoObj[]) => {
      const raw = rawObjects(geometryCard(geo(objects)));
      return raw.filter((o) => ["meastr_r", "meastr_v", "meastr_c"].some((k) => o.fields[k] !== undefined)).map((o) => {
        const par = o.fields.par!.split(" ").map((i) => raw.find((x) => x.fields.id === i)!);
        return [Object.keys(o.fields).find((k) => k.startsWith("meastr")), ...par.map((x) => x.type)].join(" ");
      });
    };

    it("goes along a ray or a vector from its start, or round a circle from a point on it, as the handheld's tool does", () => {
      const objects: GeoObj[] = [
        ...base,
        { id: "r1", kind: "ray", a: "C", b: "D" },
        { id: "v1", kind: "vector", a: "C", b: "D" },
        { id: "c1", kind: "circle", centre: "C", through: "D" },
        transfer("P", "r1", "C"),
        transfer("Q", "v1", "C"),
        transfer("R", "c1", "D"),
      ];
      expect(how(objects)).toEqual(["meastr_r ray number", "meastr_v vector number", "meastr_c circle point number"]);
      expect(geometryUnwritten(geo(objects))).toEqual([]);
      const back = read(geo(objects));
      expect(back.lost).toBe(0);
      expect(back.objects.filter((o) => o.kind === "transfer").map((o) => o.kind === "transfer" && [back.objects.find((x) => x.id === o.onto)?.kind, o.from])).toEqual([["ray", "C"], ["vector", "C"], ["circle", "D"]]);
      samePlaces(geo(objects), back.objects, ["P", "Q", "R"]);
    });

    it("onto anything else, or from a point elsewhere, goes along a hidden ray or from a hidden point on the circle", () => {
      const objects: GeoObj[] = [
        ...base,
        { id: "l1", kind: "perpendicular", through: "C", to: "s1" },
        { id: "c1", kind: "circle", centre: "C", r: 1.5 },
        { id: "c2", kind: "transform", op: "reflection", of: "c1", by: ["s1"] },
        transfer("P", "s1", "A"),
        transfer("Q", "s1", "D"),
        transfer("R", "l1", "D"),
        transfer("S", "c1", "D"),
        transfer("T", "c2", "D"),
      ];
      const page = geo(objects);
      expect(how(objects)).toEqual([...Array(3).fill("meastr_r ray number"), ...Array(2).fill("meastr_c circle point number")]);
      expect(geometryUnwritten(page)).toEqual([]);
      const back = read(page);
      expect(back.lost).toBe(0);
      samePlaces(page, back.objects, ["P", "Q", "R", "S", "T"]);
      // They follow: with the segment longer and the point moved, each is where the page has it.
      const moved = (list: GeoObj[]) => list.map((o) => (o.kind === "point" && o.id === "B" ? { ...o, x: o.x + 2 } : o.kind === "point" && o.id === "D" ? { ...o, y: 2 } : o));
      samePlaces(geo(moved(objects)), moved(back.objects), ["P", "Q", "R", "S", "T"]);
      // A second trip adds nothing: what the first one had to add is already what the handheld keeps.
      expect(read(geo(back.objects)).objects.map((o) => o.kind).sort()).toEqual(back.objects.map((o) => o.kind).sort());
    });
  });

  describe("a point on a curve", () => {
    const pt = (id: string, x: number, y: number): GeoObj => ({ id, kind: "point", x, y });
    const on = (id: string, curve: string, t: number): GeoObj => ({ id, kind: "pointon", on: curve, t, label: id });
    const t = (p: GeometryPage, how: string) => rawObjects(geometryCard(p)).filter((o) => o.fields[how] !== undefined).map((o) => Number(o.fields[`${how}.t`]!.replace(/−/g, "-").replace("\uF000", "e")));

    it("on a conic keeps the handheld's own t, about the conic's centre and axes", () => {
      // An ellipse 5 by 3 and a hyperbola 3 by 4 on the same foci; a parabola 1 cm from vertex to focus.
      const page = geo([
        pt("F", -4, 0), pt("G", 4, 0), pt("H", 0, 3), { id: "k1", kind: "conic", type: "ellipse", of: ["F", "G", "H"] }, on("P", "k1", 0.25),
        pt("I", -5, 0), pt("J", 5, 0), pt("K", 3, 0), { id: "k2", kind: "conic", type: "hyperbola", of: ["I", "J", "K"] }, on("Q", "k2", 0.5), on("R", "k2", 1.5),
        pt("L", 0, 1), pt("M", -3, -1), pt("N", 3, -1), { id: "l1", kind: "line", a: "M", b: "N" }, { id: "k3", kind: "conic", type: "parabola", of: ["L", "l1"] }, on("S", "k3", 0.5),
      ]);
      expect(geometryUnwritten(page)).toEqual([]);
      const [top, right, left, vertex] = t(page, "pton_gco");
      // The ellipse's top is a quarter turn (−1); a hyperbola's near vertices are 0 and no end (a million); the parabola's vertex 0.
      expect(top).toBeCloseTo(-1, 6);
      expect(right).toBeCloseTo(0, 6);
      expect(Math.abs(left!)).toBeGreaterThan(1e5);
      expect(vertex).toBeCloseTo(0, 6);
      const back = read(page);
      expect(back.lost).toBe(0);
      // The second branch's point stays on it.
      expect(placeOf(page.objects, "R")!.x).toBeCloseTo(-3);
      samePlaces(page, back.objects, ["P", "Q", "R", "S"]);
    });

    it("on a conic through five points counts from the first of them, and an image has its own t", () => {
      const at = (deg: number): [number, number] => [3 * Math.cos((deg * Math.PI) / 180), 2 * Math.sin((deg * Math.PI) / 180)];
      const five = [30, 80, 150, 200, 300].map((d, i) => pt(`V${i}`, ...at(d)));
      const page = geo([
        ...five,
        { id: "k1", kind: "conic", type: "five", of: ["V0", "V1", "V2", "V3", "V4"] },
        on("P", "k1", 0),
        { id: "k2", kind: "transform", op: "reflection", of: "k1", by: ["l1"] },
        on("Q", "k2", 0),
      ]);
      page.objects.splice(0, 0, pt("X", 5, -5), pt("Y", 5, 5), { id: "l1", kind: "line", a: "X", b: "Y" });
      // t 0 is the end of the long axis, 30° back from the first point (tan 15°); seen in the line, the other way round.
      const [p, q] = t(page, "pton_gco");
      expect(Math.abs(p!)).toBeCloseTo(Math.tan(Math.PI / 12), 6);
      expect(q).toBeCloseTo(-p!, 6);
      samePlaces(page, read(page).objects, ["P", "Q"]);
    });

    it("on an arc turned by a number on the page stays there, whatever the page's angles are in", () => {
      const turned = (of: string, id: string): GeoObj => ({ id, kind: "transform", op: "rotation", of, by: ["C", "n1"] });
      const page = geo([A, B, C, { id: "a1", kind: "arc", a: "A", b: "B", c: "C" }, { id: "n1", kind: "calc", expr: "4/5", vars: {}, at: { x: 0, y: 8 } }, turned("a1", "i1"), on("P", "i1", 0.25), turned("i1", "i2"), on("Q", "i2", 0.6)]);
      for (const angle of ["rad", "deg", "grad"] as const) {
        const back = readGeoGrapher(rawObjects(geometryCard(page, undefined, DEGREE[angle], DEGREE[angle])), undefined, DEGREE[angle], DEGREE[angle]).objects;
        const at = (objects: GeoObj[]) => ["P", "Q"].map((n) => resolve(objects, { angle }).get(objects.find((o) => o.label === n)!.id)).map((s) => s?.t === "pt" && [expect.closeTo(s.p.x, 3), expect.closeTo(s.p.y, 3)]);
        expect(["P", "Q"].map((n) => resolve(back, { angle }).get(back.find((o) => o.label === n)!.id)).map((s) => s?.t === "pt" && [s.p.x, s.p.y]), angle).toEqual(at(page.objects));
      }
    });

    it("on a regular polygon counts its sides clockwise, and so do its measurements' words", () => {
      const page = geo([A, B, { id: "p1", kind: "regpoly", centre: "A", vertex: "B", n: 5 }, on("P", "p1", 0.35), { id: "m1", kind: "measure", what: "area", of: ["p1"], hang: { t: 1.75, dx: 0, dy: 0 } }]);
      expect(t(page, "pton_pol")[0]).toBeCloseTo(3.25, 9);
      expect(rawObjects(geometryCard(page)).map((o) => o.fields["text_.t"])).toContain("3.25");
      samePlaces(page, read(page).objects, ["P"]);
    });

    it("on an arc is a fraction along it; on a locus, where its driver is, with the locus's two points as parents", () => {
      const page = geo([A, B, C, { id: "a1", kind: "arc", a: "A", b: "B", c: "C" }, on("P", "a1", 0.3), { id: "c1", kind: "circle", centre: "A", r: 2 }, on("D", "c1", 1), { id: "M", kind: "midpoint", of: ["D", "C"], label: "M" }, { id: "lo1", kind: "locus", of: "M", driver: "D" }, on("Q", "lo1", 0.25)]);
      expect(geometryUnwritten(page)).toEqual([]);
      expect(t(page, "pton_arc")[0]).toBeCloseTo(0.3, 9);
      expect(t(page, "pton_locp")[0]).toBeCloseTo(Math.PI / 2, 6);
      const raw = rawObjects(geometryCard(page));
      const q = raw.find((o) => o.fields.pton_locp !== undefined)!;
      const locus = raw.find((o) => o.fields.locus_pt !== undefined)!;
      expect(q.fields.par).toBe(`${locus.fields.par} ${locus.fields.id}`);
      const back = read(page);
      expect(back.lost).toBe(0);
      samePlaces(page, back.objects, ["P", "D", "M", "Q"]);
    });

    it("on a locus comes back at its driver's place, on a path that goes over itself too", () => {
      // The foot of D's perpendicular on the line: each place on the path is D's twice.
      const page = (t: number) =>
        geo([A, B, { id: "s1", kind: "line", a: "A", b: "B" }, { id: "c1", kind: "circle", centre: "A", r: 2 }, on("D", "c1", 1), { id: "p1", kind: "perpendicular", through: "D", to: "s1" }, { id: "H", kind: "intersection", of: ["p1", "s1"], n: 0, label: "H" }, { id: "lo1", kind: "locus", of: "H", driver: "D" }, { id: "P", kind: "pointon", on: "lo1", t, driven: true, label: "P" }]);
      for (const place of [1, 2.5, 4, 5.5]) expect(read(page(place)).objects.find((o) => o.id === "P")).toMatchObject({ kind: "pointon", on: "lo1", t: expect.closeTo(place, 6), driven: true });
    });

    it("on a perpendicular, whose step on the handheld is 1 cm, is written that many cm along", () => {
      const page = geo([A, B, C, { id: "s1", kind: "segment", a: "A", b: "B" }, { id: "l1", kind: "perpendicular", through: "C", to: "s1" }, on("P", "l1", 0.5), on("Q", "s1", 0.5)]);
      expect(t(page, "pton_l")[0]).toBeCloseTo(0.5 * Math.hypot(7, 1), 9);
      expect(t(page, "pton_l")[1]).toBe(0.5);
      samePlaces(page, read(page).objects, ["P", "Q"]);
    });
  });

  it("writes a directed angle as the handheld's own, anticlockwise or clockwise, and reads it back", () => {
    const angle = (id: string, over: object = {}): GeoObj => ({ id, kind: "measure", what: "dangle", of: ["B", "A", "C"], ...over });
    const page = geo([A, B, C, angle("m1", { store: "turn" }), angle("m2", { cw: true })]);
    expect(geometryUnwritten(page)).toEqual([]);
    const raw = rawObjects(geometryCard(page));
    const own = resolve(page.objects);
    const [ccw, cw] = ["m1", "m2"].map((id) => (own.get(id) as Extract<Shape, { t: "value" }>).value) as [number, number];
    expect([ccw > 180, cw < 0, Math.round(ccw - cw)]).toEqual([true, true, 360]);
    expect(raw.filter((o) => o.fields.dirangle_ppp !== undefined).map((o) => o.fields["dirangle_ppp.dira"])).toEqual(["0", "1"]);
    expect(raw.filter((o) => o.fields.dirangle_ca !== undefined)).toHaveLength(2);
    const back = readGeoGrapher(raw);
    expect(back.lost).toBe(0);
    expect(back.objects.filter((o) => o.kind === "measure").map(({ hang: _hang, ...o }) => o)).toEqual([
      { id: "m1", kind: "measure", what: "dangle", of: ["B", "A", "C"], store: "turn" },
      { id: "m2", kind: "measure", what: "dangle", of: ["B", "A", "C"], cw: true },
    ]);
  });

  it("writes Set Conditions on each object, a value's on its text, with the variables they read, and reads them back", () => {
    const page = geo(
      [
        { ...A, cond: { show: "k>3" } } as GeoObj,
        B,
        { id: "s1", kind: "segment", a: "A", b: "B", cond: { show: "len≥5", line: "k+5" } },
        { id: "m1", kind: "measure", what: "length", of: ["s1"], store: "len", cond: { line: "7" } },
        { id: "c1", kind: "circle", centre: "B", r: 1, attrs: { colour: "Green" }, cond: { fill: "2k" } },
      ],
      { sliders: [{ name: "k", value: 2, min: -5, max: 5, step: "auto" }] },
    );
    expect(geometryUnwritten(page)).toEqual([]);
    // Read by a condition, the stored length has to be the problem's variable too.
    expect(geometrySym(page).map((v) => v.name)).toEqual(["k", "len"]);
    const raw = rawObjects(geometryCard(page));
    expect(raw.filter((o) => o.fields.lhf !== undefined).map((o) => [o.type, o.fields.lhf, o.fields.dlc, o.fields.dfc])).toEqual([
      ["point", "k>3", "", ""],
      ["segment", "len≥5", "k+5", ""],
      ["text", "", "7", ""],
      ["circle", "", "", "2k"],
    ]);
    expect(raw.find((o) => o.fields.r_dexpr !== undefined)?.fields.expr).toBe("k+len");
    // Saved on the handheld while its condition fails, an object is written hidden: the condition did that, not Hide/Show.
    const saved = raw.map((o) => (o.fields.lhf === "k>3" ? { ...o, fields: { ...o.fields, asho: "0" } } : o));
    for (const back of [raw, saved].map((r) => readGeoGrapher(r).objects)) {
      expect(back.map((o) => o.cond)).toEqual(page.objects.map((o) => o.cond));
      expect(back.some((o) => o.hidden)).toBe(false);
    }
  });

  describe("sliders", () => {
    const sliders = [
      { name: "k", value: 2, min: -5, max: 5, step: "auto" as const },
      { name: "w", value: 0.5, min: 0, max: 1, step: 0.25, vertical: true, at: { x: 0.7, y: 0.8 } },
    ];
    const page = geo([A, B, { id: "s1", kind: "segment", a: "A", b: "B" }, C, { id: "n1", kind: "calc", expr: "30*k", vars: {}, at: { x: 5, y: 5 } }, { id: "r1", kind: "transform", op: "rotation", of: "s1", by: ["C", "n1"] }], { sliders });

    it("writes each as a Slider widget after the figure, and its variable a decimal", () => {
      const card = geometryCard(page);
      expect(geometryUnwritten(page)).toEqual([]);
      expect([...card.matchAll(/<gg:wdgt type="Slider"[^>]*>.*?<gg:SliderName>(\w+)<\/gg:SliderName>/g)].map((m) => m[1])).toEqual(["k", "w"]);
      expect(card.indexOf('type="Slider"')).toBeGreaterThan(card.indexOf("</gg:fig>"));
      expect(geometrySym(page)).toEqual([{ name: "k", value: "2." }, { name: "w", value: "0.5" }]);
    });

    it("makes a Calculate read a slider as the problem's variable, worked out at its value with what's turned by it", () => {
      const raw = rawObjects(geometryCard(page));
      const calc = raw.find((o) => o.fields.calc !== undefined)!;
      expect(["vars", "type", "iobj"].map((k) => calc.fields[`calc.${k}`])).toEqual(["k", "1", ""]);
      expect([calc.fields.num, calc.fields.stat]).toEqual(["60", "8208"]);
      const back = readGeoGrapher(raw);
      const at = (objects: GeoObj[], id: string) => resolve(objects, { vars: { k: 2 } }).get(id);
      const turned = back.objects.find((o) => o.kind === "transform" && o.of === "s1")!;
      expect(at(back.objects, turned.id)).toMatchObject({ t: "line", bound: "segment" });
      const [p, q] = [at(back.objects, turned.id), at(page.objects, "r1")] as Extract<Shape, { t: "line" }>[];
      expect(p!.p.x).toBeCloseTo(q!.p.x);
      expect(p!.p.y).toBeCloseTo(q!.p.y);
    });
  });
});
