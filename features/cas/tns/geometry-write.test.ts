// SPDX-License-Identifier: GPL-3.0-or-later
// The Geometry card writer, read back with the card reader: Axiom-made pages only (no TI document's content).
import { describe, expect, it } from "vitest";
import { resolve, type GeoObj, type Shape } from "../geometry/model";
import type { GeometryPage } from "../state/document";
import type { PageGroup } from "../state/layout";
import { readGeoGrapher, regionView, type RawObj } from "./geographer";
import { geometryCard, geometryRegion, geometryUnwritten, ORIGIN } from "./geometry-write";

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

  it("writes a compass from two points with a hidden segment between them", () => {
    const objects: GeoObj[] = [A, B, C, { id: "c1", kind: "compass", centre: "C", r: ["A", "B"] }];
    const g = read(geo(objects));
    expect(drawn(g.objects)).toEqual(drawn(objects));
    expect(g.objects.find((o) => o.kind === "segment")?.hidden).toBe(true);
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

  it("counts what it can't link: a transferred point, coordinates, a point on a curve", () => {
    const objects: GeoObj[] = [
      A,
      B,
      C,
      { id: "s1", kind: "segment", a: "A", b: "B" },
      { id: "m1", kind: "measure", what: "length", of: ["s1"] },
      { id: "l1", kind: "line", a: "B", b: "C" },
      { id: "D", kind: "transfer", measure: "m1", onto: "l1", from: "C" },
      { id: "e1", kind: "coords", of: "A" },
      { id: "a1", kind: "arc", a: "A", b: "C", c: "B" },
      { id: "E", kind: "pointon", on: "a1", t: 0.5 },
    ];
    expect(geometryUnwritten(geo(objects))).toEqual(["transfer", "coords", "pointon"]);
    // Written where they stand, so the picture is the same.
    const d = resolve(objects).get("D");
    const g = read(geo(objects));
    const near = g.objects.find((o) => o.kind === "point" && d?.t === "pt" && Math.hypot(o.x - d.p.x, o.y - d.p.y) < 1e-9);
    expect(near).toBeDefined();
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
});
