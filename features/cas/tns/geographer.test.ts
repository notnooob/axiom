// SPDX-License-Identifier: GPL-3.0-or-later
// Made-up objects in the card's shape (no TI document's content).
import { describe, expect, it } from "vitest";
import { resolve } from "../geometry/model";
import { pageFunctions, readGeoGrapher, readSliders, type RawObj } from "./geographer";
import { textWidth } from "./geographer-write";

const o = (type: string, fields: Record<string, string>): RawObj => ({ type, fields });
/** A window of −10…10 by −5…5 shown on a 10 cm by 5 cm surface whose corner is at (45, 47.5): the origin is page (50, 50). */
const axes = (shown = "1") => [
  o("axes_system", { id: "1", axes: "", umin: "−10", umax: "10", vmin: "−5", vmax: "5", srfx: "45", srfy: "47.5", srfw: "10", srfh: "5", asho: shown }),
  o("axis", { id: "2", par: "1", xaxis: "", asho: shown }),
  o("axis", { id: "3", par: "1", yaxis: "", asho: shown }),
  o("grid", { id: "4", par: "1", grid_as: "", asho: "0" }),
];

describe("readGeoGrapher", () => {
  it("reads a plane geometry construction in cm about the origin", () => {
    const g = readGeoGrapher([
      ...axes("0"),
      o("point", { id: "10", point_: "", x: "50", y: "50", lbl: "A" }),
      o("point", { id: "11", point_: "", x: "53", y: "50", lbl: "B" }),
      o("point", { id: "12", point_: "", x: "50", y: "54", lbl: "" }),
      o("triangle", { id: "13", par: "10 11 12", triangle_ppp: "" }),
      o("segment", { id: "14", par: "10 11", seg_pp: "", asho: "0" }),
      o("number", { id: "15", par: "11 10 12", angle_ppp: "", num: "90", lbl: "ang" }),
      o("label", { id: "16", par: "10", lbl_p: "", x: "49", y: "49" }),
    ]);
    expect(g.app).toBe("geometry");
    expect(g.lost).toBe(0);
    expect(g.objects).toEqual([
      { id: "A", kind: "point", x: 0, y: 0 },
      { id: "B", kind: "point", x: 3, y: 0 },
      { id: "C", kind: "point", x: 0, y: 4 },
      { id: "p1", kind: "polygon", pts: ["A", "B", "C"] },
      { id: "s1", kind: "segment", a: "A", b: "B", hidden: true },
      { id: "m1", kind: "measure", what: "angle", of: ["B", "A", "C"], store: "ang" },
    ]);
    const m = resolve(g.objects).get("m1");
    expect(m?.t === "value" && Math.round(m.value)).toBe(90);
    expect(g.view).toEqual({ x: 1.5, y: 2, w: 8 });
  });

  it("reads a Graphs page: the window, its functions and points in graph coordinates", () => {
    const g = readGeoGrapher([
      ...axes(),
      o("expression", { id: "20", r_expr: "", expr: "2x−1", lbl: "" }),
      o("graph", { id: "21", par: "1 20", graph_e: "", expr: "2x−1" }),
      o("point", { id: "22", point_: "", x: "51", y: "51", lbl: "P" }),
      o("point", { id: "23", par: "1", pton_axes: "", "pton_axes.x": "2", "pton_axes.y": "2", x: "51", y: "51", lbl: "Q" }),
    ]);
    expect(g.app).toBe("graphs");
    expect(g.window).toMatchObject({ xmin: -10, xmax: 10, ymin: -5, ymax: 5 });
    expect(g.functions).toEqual([{ text: "2x-1" }]);
    // A point of no axes is on the page's plane, in cm from the middle of what shows, and one of the axes on the graph.
    expect(g.objects).toEqual([
      { id: "P", kind: "point", x: 0.9874213836477992, y: 1.7924528301886653, plane: true },
      { id: "Q", kind: "point", x: 2, y: 2 },
    ]);
  });

  it("keeps points on objects and picks the right intersection", () => {
    const g = readGeoGrapher([
      ...axes("0"),
      o("point", { id: "10", point_: "", x: "50", y: "50", lbl: "O" }),
      o("number", { id: "11", calc: "", num: "2" }),
      o("circle", { id: "12", par: "10 11", circle_pr: "" }),
      o("point", { id: "13", point_: "", x: "46", y: "50", lbl: "A" }),
      o("point", { id: "14", point_: "", x: "54", y: "50", lbl: "B" }),
      o("segment", { id: "15", par: "13 14", seg_pp: "" }),
      o("sequence", { id: "16", par: "15 12", pts_lc: "" }),
      o("point", { id: "17", par: "16", obj_seq: "", x: "52", y: "50", lbl: "" }),
      o("point", { id: "18", par: "12", pton_c: "", x: "50", y: "52", lbl: "" }),
    ]);
    const shapes = resolve(g.objects);
    const pt = (id: string) => {
      const s = shapes.get(id);
      return s?.t === "pt" ? { x: Math.round(s.p.x * 1e6) / 1e6, y: Math.round(s.p.y * 1e6) / 1e6 } : null;
    };
    const inter = g.objects.find((x) => x.kind === "intersection")!;
    expect(pt(inter.id)).toEqual({ x: 2, y: 0 });
    const on = g.objects.find((x) => x.kind === "pointon")!;
    expect(pt(on.id)).toEqual({ x: 0, y: 2 });
    expect(g.lost).toBe(0);
  });

  it("counts objects it can't follow", () => {
    const g = readGeoGrapher([...axes("0"), o("point", { id: "10", point_: "", x: "50", y: "50" }), o("line", { id: "11", par: "10", line_p: "" })]);
    expect(g.lost).toBe(1);
  });
});

describe("readGeoGrapher names", () => {
  it("keeps the file's point names when an unnamed point comes first", () => {
    const g = readGeoGrapher([
      ...axes("0"),
      o("point", { id: "10", point_: "", x: "50", y: "50", lbl: "" }),
      o("point", { id: "11", point_: "", x: "51", y: "50", lbl: "A" }),
      o("point", { id: "12", point_: "", x: "52", y: "50", lbl: "B" }),
    ]);
    expect(g.objects.map((x) => x.id)).toEqual(["C", "A", "B"]);
  });
});

describe("readGeoGrapher on a Geometry page", () => {
  /** A plane Geometry page (fsmo 1) whose analytic window's origin is page (50, 50), and the card's settings. */
  const plane = (fig: Record<string, string> = { mode: "2" }) => [
    o("axes_system", { id: "1", axes: "", umin: "−10", umax: "10", vmin: "−5", vmax: "5", srfx: "45", srfy: "47.5", srfw: "10", srfh: "5", fsmo: "1", asho: "1" }),
    o("axis", { id: "2", par: "1", xaxis: "", asho: "1" }),
    o("axis", { id: "3", par: "1", yaxis: "", asho: "1" }),
    o("fig", fig),
  ];
  const pt = (id: string, x: number, y: number, extra: Record<string, string> = {}) => o("point", { id, point_: "", x: String(x), y: String(y), ...extra });
  const at = (objs: ReturnType<typeof readGeoGrapher>["objects"], id: string | undefined) => {
    const s = resolve(objs).get(id ?? "");
    return s?.t === "pt" ? { x: Math.round(s.p.x * 1000) / 1000, y: Math.round(s.p.y * 1000) / 1000 } : null;
  };
  const byTi = (g: ReturnType<typeof readGeoGrapher>, n: number) => g.objects[n]?.id;
  /** A value's text box as the handheld writes it: its width for its text, its left edge so that its middle is at mid. */
  const box = (text: string, mid: number) => ({ x: String(mid - textWidth(text) / 2), w: String(textWidth(text)) });
  const near = (p: { x: number; y: number }) => ({ x: Math.round(p.x * 1e9) / 1e9 || 0, y: Math.round(p.y * 1e9) / 1e9 || 0 });

  it("measures in the page's own units: geos 0.5 doubles every length, and the view with it", () => {
    const g = readGeoGrapher([
      ...plane({ mode: "2", vpx: "34", vpy: "60", scle: "1", geos: "0.5" }),
      pt("10", 50, 50, { lbl: "A" }),
      pt("11", 58, 50, { lbl: "B" }),
      o("segment", { id: "12", par: "10 11", seg_pp: "" }),
      o("number", { id: "13", par: "12", len_seg: "" }),
    ]);
    expect(at(g.objects, "A")).toEqual({ x: 0, y: 0 });
    expect(at(g.objects, "B")).toEqual({ x: 16, y: 0 });
    expect(g.view.w).toBe(64);
    expect(g.view.y).toBeCloseTo((60 - 32 / 3 - 50) * 2);
  });

  it("keeps a label dragged away from its point where the card put it, and a label never moved in the usual place", () => {
    const g = readGeoGrapher([
      ...plane(),
      pt("10", 50, 50),
      pt("11", 53, 50),
      o("label", { id: "20", par: "10", lbl_p: "", chrs: "1 1 3 0 0 0 A\n", x: "50", y: "50" }),
      o("label", { id: "21", par: "11", lbl_p: "", chrs: "1 1 3 0 0 0 C\n", x: "53.25", y: "50.75", w: "1", h: "2" }),
    ]);
    expect(g.objects[0]).toMatchObject({ label: "A" });
    expect(g.objects[0]!.labelAt).toBeUndefined();
    expect(g.objects[1]).toMatchObject({ label: "C", labelAt: { x: 0.75, y: -0.25 } });
  });

  it("shows the analytic window only when the card's mode says so, and opens on the card's view", () => {
    const hidden = readGeoGrapher(plane({ mode: "2", vpx: "34", vpy: "60", scle: "1" }));
    const shown = readGeoGrapher(plane({ mode: "0", vpx: "34", vpy: "60", scle: "1" }));
    expect(hidden.app).toBe("geometry");
    expect(hidden.axes).toBe(false);
    expect(shown.axes).toBe(true);
    expect(hidden.view.x).toBeCloseTo(0);
    expect(hidden.view.y).toBeCloseTo(60 - 32 / 3 - 50);
    expect(hidden.view.w).toBe(32);
    // Zoomed in twice as far, the screen shows half as much from the same corner.
    const zoomed = readGeoGrapher(plane({ mode: "2", vpx: "34", vpy: "60", scle: "2" }));
    expect(zoomed.view.w).toBe(16);
    expect(zoomed.view.x).toBeCloseTo(34 + 8 - 50);
    expect(zoomed.view.y).toBeCloseTo(60 - 16 / 3 - 50);
  });

  it("opens on the card's zoom, rscl, whatever it is; a scle other than 1 shows zoom 2 whatever rscl says", () => {
    const view = (fig: Record<string, string>) => readGeoGrapher(plane({ mode: "2", vpx: "34", vpy: "60", ...fig })).view;
    expect(view({ scle: "1", rscl: "1.5" }).w).toBeCloseTo(32 / 1.5);
    expect(view({ scle: "1", rscl: "1.5" }).x).toBeCloseTo(34 + 16 / 1.5 - 50);
    expect(view({ scle: "1", rscl: "0.25" }).w).toBeCloseTo(128);
    expect(view({ scle: "1", rscl: "10" }).w).toBeCloseTo(3.2);
    expect(view({ rscl: "0.5" }).w).toBeCloseTo(64);
    // What the handheld did with these files: 1.5 counts as 1, and 2, 3 or 0.5 shows zoom 2.
    expect(view({ scle: "1.5", rscl: "0.5" }).w).toBeCloseTo(64);
    expect(view({ scle: "2", rscl: "1.5" }).w).toBe(16);
    expect(view({ scle: "3" }).w).toBe(16);
    expect(view({ scle: "0.5" }).w).toBe(16);
  });

  it("keeps midpoints, bisectors and crossings built on segments and points", () => {
    const g = readGeoGrapher([
      ...plane(),
      pt("10", 46, 50),
      pt("11", 54, 50),
      o("segment", { id: "12", par: "10 11", seg_pp: "" }),
      o("point", { id: "13", par: "12", midpt_s: "", x: "50", y: "50" }),
      o("line", { id: "14", par: "12", perpbis_s: "" }),
      pt("15", 50, 53),
      o("segment", { id: "16", par: "15 13", seg_pp: "" }),
      o("point", { id: "17", par: "14 16", point_ll: "", x: "50", y: "51" }),
      o("point", { id: "18", par: "15 11", midpt_pp: "", x: "52", y: "51.5" }),
      o("line", { id: "19", par: "15 11", perpbis_pp: "" }),
    ]);
    expect(g.lost).toBe(0);
    expect(g.objects.map((x) => x.kind)).toEqual(["point", "point", "segment", "midpoint", "bisector", "point", "segment", "intersection", "midpoint", "bisector"]);
    expect(at(g.objects, byTi(g, 3))).toEqual({ x: 0, y: 0 });
    expect(at(g.objects, byTi(g, 8))).toEqual({ x: 2, y: 1.5 });
  });

  it("keeps a crossing that didn't exist when the file was saved, rather than a point at the page's corner", () => {
    const g = readGeoGrapher([
      ...plane(),
      pt("10", 50, 50),
      o("circle", { id: "11", par: "10", circle_p: "2", "circle_p.r": "2" }),
      pt("12", 40, 60),
      pt("13", 41, 60),
      o("line", { id: "14", par: "12 13", line_pp: "" }),
      o("sequence", { id: "15", par: "14 11", pts_lc: "" }),
      o("point", { id: "16", par: "15", obj_seq: "1", "obj_seq.i": "1", x: "0", y: "0" }),
      pt("17", 53, 50),
      o("circle", { id: "18", par: "17", circle_p: "2", "circle_p.r": "2" }),
      o("sequence", { id: "19", par: "11 18", pts_cc: "" }),
      o("point", { id: "20", par: "19", obj_seq: "0", "obj_seq.i": "0", x: "51.5", y: "51.3229" }),
    ]);
    expect(g.lost).toBe(0);
    const none = g.objects[5]!;
    expect(none).toMatchObject({ kind: "intersection", n: 1 });
    expect(resolve(g.objects).get(none.id)).toBeUndefined();
    expect(at(g.objects, g.objects[8]?.id)).toEqual({ x: 1.5, y: 1.323 });
    // Nothing at (−50, −50) widens the view.
    expect(g.view.w).toBeLessThan(40);
  });

  it("reads rays and circles with a direction or a size, arcs, compasses, angle bisectors, tangents and loci", () => {
    const g = readGeoGrapher([
      ...plane(),
      pt("10", 50, 50),
      o("ray", { id: "11", par: "10", ray_p: "0.60.8", "ray_p.ux": "0.6", "ray_p.uy": "0.8" }),
      o("circle", { id: "12", par: "10", circle_p: "3", "circle_p.r": "3" }),
      pt("13", 47, 50),
      pt("14", 50, 53),
      pt("15", 53, 50),
      o("circle_arc", { id: "16", par: "13 14 15", carc_ppp: "" }),
      o("segment", { id: "17", par: "13 14", seg_pp: "" }),
      o("circle", { id: "18", par: "15 17", compass_ps: "" }),
      o("line", { id: "19", par: "13 10 14", anglebis_ppp: "" }),
      o("point", { id: "20", par: "12", pton_c: "1.5708", "pton_c.t": "1.5708", x: "50", y: "53" }),
      o("line", { id: "21", par: "20", tgline_p: "" }),
      o("point", { id: "22", par: "10 20", midpt_pp: "", x: "50", y: "51.5" }),
      o("polyline", { id: "23", par: "20 22", locus_pt: "040", "locus_pt.step": "0", "locus_pt.nmpt": "40" }),
      o("circle_arc", { id: "24", par: "25", arcofa: "" }),
    ]);
    expect(g.lost).toBe(0);
    const kinds = g.objects.filter((x) => !x.hidden).map((x) => x.kind);
    expect(kinds).toEqual(["point", "ray", "circle", "point", "point", "point", "arc", "segment", "compass", "anglebisector", "pointon", "tangent", "midpoint", "locus"]);
    const shapes = resolve(g.objects);
    const ray = shapes.get(g.objects.find((x) => x.kind === "ray")!.id);
    expect(ray?.t === "line" && [ray.q.x - ray.p.x, ray.q.y - ray.p.y]).toEqual([0.6, 0.8]);
    expect(g.objects.find((x) => x.kind === "circle")).toMatchObject({ r: 3 });
    const compass = shapes.get(g.objects.find((x) => x.kind === "compass")!.id);
    expect(compass?.t === "circle" && Math.round(compass.r * 1000) / 1000).toBe(4.243);
    expect(shapes.get(g.objects.find((x) => x.kind === "tangent")!.id)).toBeDefined();
    expect(shapes.get(g.objects.find((x) => x.kind === "locus")!.id)?.t).toBe("curve");
  });

  it("builds rectangles and regular polygons whole, with the vertices TI made on them", () => {
    const g = readGeoGrapher([
      ...plane(),
      pt("10", 50, 50),
      pt("11", 54, 50),
      o("polygon", { id: "12", par: "10 11", rect_pp: "−301", "rect_pp.d": "−3", "rect_pp.ux": "0", "rect_pp.uy": "1" }),
      o("point", { id: "13", par: "12", vx_pol: "2", "vx_pol.i": "2", x: "54", y: "47" }),
      o("point", { id: "14", par: "12", vx_pol: "3", "vx_pol.i": "3", x: "50", y: "47" }),
      pt("15", 60, 50),
      pt("16", 62, 50),
      o("polygon", { id: "17", par: "15 16", pol_reg: "41", "pol_reg.s": "4", "pol_reg.r": "1" }),
      // TI goes round clockwise here: the next vertex is below the centre.
      o("point", { id: "18", par: "17", vx_pol: "1", "vx_pol.i": "1", x: "60", y: "48" }),
      o("point", { id: "19", par: "17", vx_pol: "2", "vx_pol.i": "2", x: "58", y: "50" }),
    ]);
    expect(g.lost).toBe(0);
    const rect = resolve(g.objects).get(g.objects.find((x) => x.kind === "rectangle")!.id);
    expect(rect?.t === "poly" && rect.pts.map((q) => [Math.round(q.x), Math.round(q.y)])).toEqual([[0, 0], [4, 0], [4, -3], [0, -3]]);
    const shown = g.objects.filter((x) => !x.hidden && (x.kind === "point" || x.kind === "transform"));
    expect(shown.map((x) => at(g.objects, x.id))).toEqual([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: -3 },
      { x: 0, y: -3 },
      { x: 10, y: 0 },
      { x: 12, y: 0 },
      { x: 10, y: -2 },
      { x: 8, y: 0 },
    ]);
  });

  it("reads transformations, and the vertices of their images move with them", () => {
    const g = readGeoGrapher([
      ...plane(),
      pt("10", 50, 50),
      pt("11", 52, 50),
      pt("12", 50, 51),
      o("triangle", { id: "13", par: "10 11 12", triangle_ppp: "" }),
      pt("14", 48, 50),
      o("triangle", { id: "15", par: "13 14", symm_po: "" }),
      o("point", { id: "16", par: "15", vx_pol: "1", "vx_pol.i": "1", x: "44", y: "50" }),
      o("segment", { id: "17", par: "10 11", seg_pp: "" }),
      o("number", { id: "18", num_: "", num: "90" }),
      o("segment", { id: "19", par: "17 18 10", rot_ao: "" }),
      o("point", { id: "20", par: "19", vx_subl: "1", "vx_subl.i": "1", x: "50", y: "52" }),
      o("number", { id: "21", num_: "", num: "2" }),
      o("segment", { id: "22", par: "17 21 12", rot_pno: "" }),
      o("vector", { id: "23", par: "10 12", vector_pp: "" }),
      o("circle", { id: "24", par: "11", circle_p: "1", "circle_p.r": "1" }),
      o("circle", { id: "25", par: "24 23", transl_vo: "" }),
      o("point", { id: "26", par: "25", center_c: "", x: "52", y: "51" }),
      o("line", { id: "27", par: "17 23", refl_lo: "" }),
    ]);
    expect(g.lost).toBe(0);
    const images = g.objects.filter((x) => x.kind === "transform");
    expect(images.map((x) => (x.kind === "transform" ? [x.op, x.amount] : []))).toEqual([
      ["symmetry", undefined],
      ["symmetry", undefined],
      ["rotation", 90],
      ["rotation", 90],
      ["dilation", 2],
      ["translation", undefined],
      ["translation", undefined],
      ["reflection", undefined],
    ]);
    expect([1, 3, 6].map((i) => at(g.objects, images[i]!.id))).toEqual([
      { x: -6, y: 0 },
      { x: 0, y: 2 },
      { x: 2, y: 1 },
    ]);
  });

  it("reads measurements, a stored one, Calculate, and a value left where the student put it (acol 0 is no colour)", () => {
    const g = readGeoGrapher([
      ...plane(),
      pt("10", 50, 50),
      pt("11", 53, 50),
      pt("12", 50, 54),
      o("segment", { id: "13", par: "10 11", seg_pp: "" }),
      o("number", { id: "14", par: "13", length_s: "10", "length_s.untx": "1", num: "3", lbl: "len", acol: "0" }),
      o("text", { id: "15", par: "14", text_: "", chrs: "1 1 1 0 0 1 len=3 cm", atta: "1", ...box("len=3 cm", 53), y: "52", h: "2" }),
      o("triangle", { id: "16", par: "10 11 12", triangle_ppp: "" }),
      o("number", { id: "17", par: "16", area_pol: "", num: "6", acol: "0" }),
      o("number", { id: "18", par: "16", perim_pol: "", num: "12" }),
      o("text", { id: "19", par: "18", text_: "", chrs: "1 1 1 0 0 1 12 cm", atta: "0", ...box("12 cm", 58), y: "50", h: "2" }),
      o("expression", { id: "20", r_expr: "", expr: "2*len" }),
      o("number", { id: "21", par: "20 14", calc: "len10", "calc.vars": "len", "calc.varl": "", num: "6", acol: "0" }),
      o("text", { id: "22", par: "21", text_: "", chrs: "1 1 1 0 0 1 6", atta: "1", ...box("6", 45), y: "46", h: "2" }),
    ]);
    expect(g.lost).toBe(0);
    const ms = g.objects.filter((x) => x.kind === "measure" || x.kind === "calc").map((x) => ("at" in x && x.at ? { ...x, at: near(x.at) } : x));
    expect(ms).toEqual([
      { id: "m1", kind: "measure", what: "length", of: ["s1"], store: "len", hang: expect.objectContaining({ dy: 2 }) },
      { id: "m2", kind: "measure", what: "area", of: ["p1"] },
      { id: "m3", kind: "measure", what: "perimeter", of: ["p1"], at: { x: 8, y: -2 } },
      { id: "n1", kind: "calc", expr: "2*len", vars: { len: "m1" }, at: { x: -5, y: -6 } },
    ]);
    const calc = resolve(g.objects).get("n1");
    expect(calc?.t === "value" && calc.value).toBe(6);
  });

  it("writes a circle's area and circumference where TI had them, not both at its centre, and places free text by its baseline", () => {
    const g = readGeoGrapher([
      ...plane(),
      pt("10", 50, 50),
      o("circle", { id: "11", par: "10", circle_p: "2", "circle_p.r": "2" }),
      o("number", { id: "12", par: "11", area_c: "", num: "12.57" }),
      o("text", { id: "13", par: "12", text_: "", chrs: "1 1 1 0 0 1 12.57 cm²", atta: "1", ...box("12.57 cm²", 50), y: "49", h: "2" }),
      o("number", { id: "14", par: "11", perim_c: "", num: "12.57" }),
      o("text", { id: "15", par: "14", text_: "", chrs: "1 1 1 0 0 1 12.57 cm", atta: "1", ...box("12.57 cm", 50), y: "53", h: "2" }),
      pt("16", 60, 50),
      o("segment", { id: "17", par: "10 16", seg_pp: "" }),
      o("number", { id: "18", par: "17", length_s: "", num: "10" }),
      o("text", { id: "19", par: "18", text_: "", chrs: "1 1 1 0 0 1 10 cm", atta: "1", ...box("10 cm", 55), y: "53", h: "2" }),
      o("text", { id: "20", text_: "", chrs: "1 1 2 0 0 0 hello", x: "40", y: "45", w: "3", h: "2" }),
    ]);
    // Each hangs from the nearest place of what it measures by its box's top-left corner.
    const corners = [...resolve(g.objects).values()].flatMap((s) => (s.t === "value" && s.hang ? [{ x: s.at.x + s.hang.x, y: s.at.y + s.hang.y }] : []));
    const boxes = [["12.57 cm²", 50, 49], ["12.57 cm", 50, 53], ["10 cm", 55, 53]] as const;
    expect(corners).toEqual(boxes.map(([words, x, y]) => ({ x: expect.closeTo(Number(box(words, x).x) - 50), y: expect.closeTo(y - 50) })));
    expect(g.texts).toEqual([{ x: -10, y: -5 - 0.74 * 2, text: "hello" }]);
  });

  it("keeps colours, fills, line styles, hidden objects and the labels shown beside points", () => {
    const g = readGeoGrapher([
      ...plane(),
      pt("10", 50, 50, { lbl: "p" }),
      o("label", { id: "11", par: "10", lbl_p: "", chrs: "1 1 3 0 0 0 p", asho: "1" }),
      pt("12", 53, 50, { asho: "0" }),
      o("segment", { id: "13", par: "10 12", seg_pp: "", alco: String(0xff0000 ^ 0x010000), apth: "0", apst: "0" }),
      pt("14", 50, 53),
      o("triangle", { id: "15", par: "10 12 14", triangle_ppp: "", alco: "65536", afco: String(0x0000ff ^ 0x000100) }),
      o("circle", { id: "16", par: "14", circle_p: "1", "circle_p.r": "1", alco: "65536", afco: "268435199", apst: "2", apth: "2" }),
    ]);
    const [p, hidden, seg, , tri, circ] = g.objects;
    expect(p).toMatchObject({ kind: "point", label: "p" });
    expect(hidden).toMatchObject({ hidden: true });
    expect(seg?.attrs).toEqual({ colour: "Red" });
    expect(tri?.attrs).toEqual({ fill: "#0000ff" });
    expect(circ?.attrs).toEqual({ weight: "Thick", style: "Dashed" });
  });
});

describe("readGeoGrapher on an analytic window of its own units", () => {
  // −10…10 by −5…10 on a frame 5 cm by 5 cm: 4 units a cm across and 3 up, the origin at page (50, 50).
  const frame = (mode: string) => [
    o("axes_system", { id: "1", axes: "", umin: "−10", umax: "10", vmin: "−5", vmax: "10", srfx: "47.5", srfy: "48.333333333333", srfw: "5", srfh: "5", fsmo: "1", asho: "1" }),
    o("axis", { id: "2", par: "1", xaxis: "", asho: "1" }),
    o("axis", { id: "3", par: "1", yaxis: "", asho: "1" }),
    o("number", { id: "4", par: "1", "axistic.ty": "0", num: "2" }),
    o("number", { id: "5", par: "1", "axistic.ty": "1", num: "5" }),
    o("fig", { mode }),
  ];
  const figure = [
    o("point", { id: "10", par: "1", pton_axes: "", "pton_axes.x": "2", "pton_axes.y": "3", x: "50.5", y: "51", lbl: "P" }),
    o("number", { id: "11", calc: "", num: "2" }),
    o("circle", { id: "12", par: "10 11", circle_pr: "" }),
    o("number", { id: "13", par: "12", area_c: "", num: "12.566370614359" }),
    o("number", { id: "15", par: "10 1", coord_p: "", "coord_p.ty": "0", num: "2" }),
    o("number", { id: "16", par: "10 1", coord_p: "", "coord_p.ty": "1", num: "3" }),
    o("text", { id: "14", par: "15 16 1", an_text_: "" }),
    // On the page, in cm.
    o("point", { id: "20", point_: "", x: "60", y: "50", lbl: "Q" }),
    o("point", { id: "21", point_: "", x: "63", y: "54", lbl: "R" }),
    o("segment", { id: "22", par: "20 21", seg_pp: "" }),
    o("number", { id: "23", par: "22", length_s: "", num: "5" }),
  ];
  const texts = (g: ReturnType<typeof readGeoGrapher>) => [...resolve(g.objects, { graphAngle: "rad" }).values()].flatMap((s) => (s.t === "value" ? [s.text] : []));

  it("measures and labels what's in the window in its units, a typed radius too, and the page's own in cm", () => {
    const g = readGeoGrapher([...frame("0"), ...figure]);
    expect(g).toMatchObject({ app: "geometry", axes: true, lost: 0, unit: { x: 4, y: 3 }, window: { xmin: -10, xmax: 10, ymin: -5, ymax: 10, xscl: 2, yscl: 5 } });
    expect(texts(g).sort()).toEqual(["(2, 3)", "12.57 u²", "5 cm"]);
    const shapes = resolve(g.objects);
    // Drawn where the file has it, in cm: 2 units is 0.5 cm across and 0.667 up.
    expect(shapes.get("P")).toEqual({ t: "pt", p: { x: 0.5, y: 1 } });
    expect(shapes.get("c1")).toEqual({ t: "circle", c: { x: 0.5, y: 1 }, r: 0.5, ry: 2 / 3 });
  });

  it("keeps a hidden window's figure as it was, for when it's shown", () => {
    const g = readGeoGrapher([...frame("2"), ...figure]);
    expect(g.axes).toBe(false);
    expect(g.unit).toEqual({ x: 4, y: 3 });
    expect(texts(g)).toContain("12.57 u²");
  });
});

describe("readGeoGrapher on a Graphs page", () => {
  /** An axes system with the given window fields over the shared surface. */
  const win = (extra: Record<string, string>) => [
    o("axes_system", { id: "1", axes: "", umin: "−10", umax: "10", vmin: "−5", vmax: "5", srfx: "45", srfy: "47.5", srfw: "10", srfh: "5", fsmo: "0", ...extra }),
    o("axis", { id: "2", par: "1", xaxis: "" }),
  ];
  /** A function graph f<n> of `expr`, with whatever look fields are given. */
  const fn = (n: number, id: number, expr: string, look: Record<string, string> = {}) => [
    o("expression", { id: String(id), r_expr: "", expr, prms: "x", lbl: `f${n}` }),
    o("graph", { id: String(id + 1), par: `1 ${id}`, graph_e: "", expr, ...look }),
  ];

  it("reads ends the handheld writes with its own E (−1E+6), and Hide Axes End Values", () => {
    const g = readGeoGrapher(win({ umin: "−1\uF000+6", umax: "1\uF000+6", vmin: "−5\uF000+5", vmax: "5\uF000+5", aalh: "1" }));
    expect(g.window).toMatchObject({ xmin: -1e6, xmax: 1e6, ymin: -5e5, ymax: 5e5 });
    expect(g.hideEndValues).toBe(true);
    expect(readGeoGrapher(win({})).hideEndValues).toBeUndefined();
  });

  it("reads a function giving a list as one function, not one per graph the family draws", () => {
    const g = readGeoGrapher([
      ...win({}),
      ...fn(1, 20, "x^(2)"),
      o("expression", { id: "22", r_expr: "", expr: "a*x+{1,2,3}", prms: "x", xtpe: "0", lbl: "f2" }),
      o("funcfamily", { id: "23", par: "22 1", foc: "" }),
      ...[0, 1, 2].map((i) => o("graph", { id: String(24 + i), par: "23", obj_seq: "", "obj_seq.i": String(i), expr: `x+${i + 1}`, pref: `f2_${i + 1}`, apth: "2" })),
      o("graph", { id: "27", par: "23", obj_seq: "", "obj_seq.i": "3", expr: "", pref: "" }),
      ...fn(3, 28, "−x"),
    ]);
    expect(g.functions.map((f) => [f.n, f.text, f.attrs?.weight])).toEqual([
      [1, "x^(2)", undefined],
      [2, "a*x+{1,2,3}", "Thick"],
      [3, "-x", undefined],
    ]);
  });

  it("keeps a relation's and a curve's own colour, and drops one Axiom would give it anyway", () => {
    const g = readGeoGrapher([
      ...win({}),
      ...fn(1, 20, "x"),
      // rel1's is blue by its number, and rel2's would be red.
      o("graph_r", { id: "22", par: "1", graph_rg: "", rllb: "rel1", rlst: "y>x", alco: String(0x0000ff ^ 0x010000) }),
      o("graph_r", { id: "23", par: "1", graph_rg: "", rllb: "rel2", rlst: "x=2", alco: "65536" }),
      o("graphp", { id: "24", par: "1", graphp_e: "", "graphp_e.tmin": "0", "graphp_e.tmax": "6", "graphp_e.step": "0.1", expu: "cos(t)", expv: "sin(t)", preu: "x1", alco: String(0x993300 ^ 0x010000) }),
    ]);
    expect(g.relations.map((r) => r.colour)).toEqual([undefined, "Black"]);
    expect(g.parametrics.map((c) => c.colour)).toEqual(["Brown"]);
  });

  it("keeps a typed scale and works an Auto one out", () => {
    const typed = readGeoGrapher(win({ timu: "1", timv: "1", tivu: "2", tivv: "0.5" }));
    expect(typed.window).toMatchObject({ xscl: 2, yscl: 0.5, fixed: { x: true, y: true } });
    const auto = readGeoGrapher(win({ timu: "0", timv: "0", tivu: "−1", tivv: "−1" }));
    expect(auto.window).toMatchObject({ xscl: 1, yscl: 0.5 });
    expect(auto.window.fixed).toBeUndefined();
  });

  it("keeps a window end the handheld labels symbolically (Zoom – Trig's 2*π)", () => {
    const g = readGeoGrapher([
      ...win({ umin: "−6.2831853071796", umax: "6.2831853071796" }),
      o("number", { id: "7", par: "1", axisval: "", "axisval.ty": "0", num: "6.28" }),
      o("text", { id: "8", par: "7", text_: "", chrs: "1 1 1 0 0 1 2*π" }),
      o("number", { id: "9", par: "1", axisval: "", "axisval.ty": "1", num: "−6.28" }),
      o("text", { id: "10", par: "9", text_: "", chrs: "1 1 1 0 0 1 −2*π" }),
      o("number", { id: "11", par: "1", axisval: "", "axisval.ty": "2", num: "5" }),
      o("text", { id: "12", par: "11", text_: "", chrs: "1 1 1 0 0 1 5" }),
    ]);
    // The ends are 2π itself, not the file's 14 digits of it.
    expect(g.window.text).toEqual({ xmax: { s: "2*π", v: 2 * Math.PI }, xmin: { s: "-2*π", v: -2 * Math.PI } });
    expect([g.window.xmin, g.window.xmax]).toEqual([-2 * Math.PI, 2 * Math.PI]);
  });

  it("reads a function's weight, style and a colour Axiom wouldn't give it", () => {
    const g = readGeoGrapher([
      ...win({}),
      // f1 in the handheld's blue (Axiom's own first colour), thick and dotted.
      ...fn(1, 20, "x^(2)", { alco: "65791", apth: "2", apst: "1" }),
      // f2 medium (Axiom's own unset weight) and dashed, in black, which isn't its number's.
      ...fn(2, 22, "sin(x)", { alco: "65536", apth: "1", apst: "2" }),
      // f3 in the handheld's default thin, continuous line (thin is not Axiom's default), in brown.
      ...fn(3, 24, "2*x", { alco: String(0x993300 ^ 0x010000), apth: "0", apst: "0" }),
    ]);
    expect(g.functions.map((f) => f.attrs)).toEqual([{ weight: "Thick", style: "Dotted" }, { style: "Dashed", colour: "Black" }, { weight: "Thin", colour: "Brown" }]);
  });

  it("reads relations, parametric and polar curves and scatter plots", () => {
    const g = readGeoGrapher([
      ...win({}),
      o("expression", { id: "30", r_expr: "", expr: "y>x−3", prms: "x,y", lbl: "rel1" }),
      o("graph_r", { id: "31", par: "1 30", graph_rg: "", rllb: "rel1", rlst: "y>x−3", asho: "0" }),
      o("graphp", { id: "33", par: "1 32", graphp_e: "", "graphp_e.step": "0.1", "graphp_e.tmin": "0", "graphp_e.tmax": "6.3", expu: "3*cos(t)", expv: "2*sin(t)", preu: "x1", prev: "y1" }),
      o("graphpol", { id: "35", par: "1 34", graphpol_e: "", "graphpol_e.step": "0.2", "graphpol_e.tmin": "0", "graphpol_e.tmax": "3", exp: "1+cos(θ)", pre: "r2" }),
      o("expression", { id: "40", r_expr: "", expr: "xs", lbl: "xs" }),
      o("expression", { id: "41", r_expr: "", expr: "ys", lbl: "ys" }),
      o("systexpression", { id: "42", par: "40 41", r_systexpr: "", lbl: "s1" }),
      o("scatter_plot", { id: "43", par: "42 1", scat_s: "" }),
    ]);
    expect(g.app).toBe("graphs");
    expect(g.relations).toEqual([{ n: 1, text: "y>x-3", op: ">", hidden: true }]);
    expect(g.parametrics).toEqual([
      { n: 1, x: "3*cos(t)", y: "2*sin(t)", tmin: 0, tmax: 6.3, tstep: 0.1 },
      { n: 2, x: "1+cos(θ)", y: "", tmin: 0, tmax: 3, tstep: 0.2, polar: true },
    ]);
    expect(g.scatters).toEqual([{ n: 1, x: "xs", y: "ys" }]);
    expect(g.lost).toBe(0);
  });

  it("tells a lined grid from a dotted one, and counts graphs it can't read", () => {
    const lined = readGeoGrapher([...win({}), o("grid", { id: "4", par: "1", grid_as: "", agst: "2", asho: "1" }), o("graph_seq", { id: "50", par: "1" })]);
    expect([lined.grid, lined.gridLines, lined.lost]).toEqual([true, true, 1]);
    const dotted = readGeoGrapher([...win({}), o("grid", { id: "4", par: "1", grid_as: "", agst: "1", asho: "1" })]);
    expect([dotted.grid, dotted.gridLines]).toEqual([true, false]);
  });
});

describe("pageFunctions", () => {
  it("takes only the card's graphs, each with the problem's own text", () => {
    const sym: Record<string, string> = { f1: "x^2/4", f2: "k*sin(x)", f3: "defined elsewhere" };
    const fns = pageFunctions([{ n: 2, text: "k*sin(x)" }, { n: 1, text: "((x^(2))/(4))", hidden: true }, { text: "x+1" }], (name) => sym[name]);
    expect(fns).toEqual([
      { n: 1, text: "x^2/4", hidden: true },
      { n: 2, text: "k*sin(x)" },
      // An unnamed graph takes the first number free, and f3's text only because that's its name now.
      { n: 3, text: "defined elsewhere" },
    ]);
  });
});

describe("readSliders", () => {
  it("reads a slider's settings as the Slider Settings dialog sets them", () => {
    const base = { SliderValue: "1.", SliderMin: "0", SliderMax: "10", SliderDisplayDigits: "1", SliderNumberDigits: "3", SliderShowVar: "1", SliderShowScale: "1" };
    const [k, a] = readSliders([
      { ...base, SliderName: "k", SliderStep: "0.5", SliderOrientation: "1", SliderNumberDigits: "1", SliderShowScale: "0", SliderRatioX: "0.666667", SliderRatioY: "0.325472" },
      { ...base, SliderName: "a", SliderStep: "0", SliderOrientation: "0", SliderMinimized: "1", SliderShowVar: "0" },
    ]);
    expect(k).toEqual({ name: "k", value: 1, min: 0, max: 10, step: 0.5, vertical: true, digits: "Float 1", hideScale: true, at: { x: 0.666667, y: 0.325472 } });
    expect(a).toEqual({ name: "a", value: 1, min: 0, max: 10, step: "auto", minimized: true, hideName: true });
  });
});
