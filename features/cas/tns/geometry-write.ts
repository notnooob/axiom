// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A Geometry page written as TI.GeoGrapher, the handheld's Graphs & Geometry
 * card: the reverse of geographer.ts for a plane Geometry page. Each Axiom
 * object becomes the object the handheld's own tool makes, with the objects it
 * was built from as its parents, so the construction keeps working on the
 * handheld: dragging a free point there moves everything built on it.
 *
 * How the card keeps a plane Geometry page (checked on a real CX II CAS, which
 * opens these files):
 *   - Every position is page centimetres, y up, on a page 100 cm square. Axiom's
 *     origin goes at ORIGIN, so a point (x, y) cm sits at ORIGIN + (x, y).
 *   - The axes system is the analytic window (fsmo 1): here a 12 by 8 cm frame
 *     about the origin, one unit a centimetre, as Axiom draws it. The card's
 *     mode says whether it shows: 0 shown, 2 hidden.
 *   - What the screen shows: vpx, vpy the page point at its top-left corner,
 *     rscl the zoom (1 shows 32 cm across, 2 shows 16, any other in between
 *     or beyond), with scle 1.
 *   - A named point is its lbl plus a label object (lbl_p) beside it.
 *   - A measurement is a number (length_s, area_pol, angle_ppp …) and the text
 *     showing it; one stored in a variable has the name as its lbl.
 *   - A number typed on the page (a rotation's angle, a dilation's factor) is a
 *     text, the number read from it (num_), and a text_ref joining them.
 *   - An image under a transformation is filed under the kind of object it is,
 *     made by symm_po, refl_lo, transl_ppo, rot_ao or rot_pno, the original
 *     its first parent; an image of a segment gets its two ends (vx_subl).
 *
 * A few objects have no handheld object that follows them the same way (a
 * measurement transfer, coordinates, a point on a curve); they're written as
 * they stand, without the link, and counted by `geometryUnwritten`.
 */
import { resolve, type GeoAttrs, type GeoObj, type Pt, type Shape } from "../geometry/model";
import type { GeometryPage } from "../state/document";
import { LAYOUTS, type PageGroup } from "../state/layout";
import { ggColour, ggNum, GgObjects, textWidth, type UnwrittenKind } from "./geographer-write";
import { toTiChars, toTiText } from "./ti-text";

/** Where Axiom's origin sits on the handheld's page (cm): its middle, near where a new page looks. */
export const ORIGIN = { x: 50, y: 50 };
/** The analytic window, as Axiom draws it: −6 to 6 across and −4 to 4 up, in cm. */
const FRAME = { umin: -6, umax: 6, vmin: -4, vmax: 4 };
/** What a new page shows (geometry-app.tsx's VIEW): centred on the origin, 32 cm across. */
const VIEW = { x: 0, y: 0, w: 32 };
/** The screen's height for its width: 32 cm across shows 21⅓ cm up. */
const ASPECT = 2 / 3;

/** The handheld's colours for the Attributes dialog's names (as the Graphs writer gives them). */
const TI_COLOURS: Record<string, string> = {
  Blue: "#0000ff",
  Red: "#ff0000",
  Green: "#008000",
  Orange: "#ff9933",
  Purple: "#ff00ff",
  Teal: "#3399ff",
  Black: "#000000",
};
/** An object's line or point colour: black unless Attributes chose one. */
const lineColour = (a?: GeoAttrs) => ggColour(a?.colour ? (TI_COLOURS[a.colour] ?? (a.colour.startsWith("#") ? a.colour : "#000000")) : "#000000");
/** A shape's fill: the lowest bit of green flipped; past 0xffffff means none, as the handheld writes an unfilled shape. */
const NO_FILL = 268435199;
function fillColour(a?: GeoAttrs): number {
  const hex = a?.fill ? (TI_COLOURS[a.fill] ?? a.fill) : "";
  const v = parseInt(hex.replace(/^#/, ""), 16);
  return /^#[0-9a-f]{6}$/i.test(hex) && Number.isFinite(v) ? (v ^ 0x000100) >>> 0 : NO_FILL;
}
/** Line Weight and Line Style as apth and apst (0 the default). */
const WEIGHT: Record<string, number> = { Thin: 0, Medium: 1, Thick: 2 };
const STYLE: Record<string, number> = { Continuous: 0, Dotted: 1, Dashed: 2 };
const pen = (a?: GeoAttrs): [string, number][] => [
  ["apst", STYLE[a?.style ?? ""] ?? 0],
  ["apth", WEIGHT[a?.weight ?? ""] ?? 0],
];

/** A page position for a point of the plane. */
const page = (p: Pt) => ({ x: ORIGIN.x + p.x, y: ORIGIN.y + p.y });
/**
 * Where a point that doesn't exist right now is written: the page's corner
 * (0, 0), as the handheld writes a crossing of two circles that don't meet.
 * The point keeps its place in the construction and appears once its parents
 * meet again (checked on a real CX II CAS).
 */
const NOWHERE: Pt = { x: -ORIGIN.x, y: -ORIGIN.y };
/** A name or a text in the handheld's characters (ti-text.ts): A′ as A', ℓ as l, its own ℯ and 𝑖. */
const tiLabel = (s: string) => toTiChars(s);
/** A text the handheld lays out itself: six numbers of formatting, then the words. */
const chrs = (format: string, text: string) => `${format} ${text}\n`;
/** A text's height on the page (cm), and a rough width for its characters, as the handheld sizes its 11-point text. */
const TEXT_H = 2.2138364779874;
const textW = textWidth;

/**
 * A page's objects the card can't carry as they are, one entry per object:
 * coordinates and sliders are left out; a measurement transfer and a point on
 * an arc, conic or locus are written where they stand, a directed angle as an
 * angle, and an object with a condition as always shown.
 */
export function geometryUnwritten(p: GeometryPage): UnwrittenKind[] {
  const shapes = resolve(p.objects);
  const out: UnwrittenKind[] = [];
  for (const o of p.objects) {
    if (o.kind === "transfer" || o.kind === "coords") out.push(o.kind);
    else if (o.kind === "pointon" && !(shapes.has(o.on) ? ["line", "circle", "poly"].includes(shapes.get(o.on)!.t) : ["line", "circle"].includes(sortOfKind(p.objects, o.on))))
      out.push("pointon");
    else if (o.kind === "measure" && o.what === "dangle") out.push("dangle");
    else if (o.cond) out.push("cond");
  }
  return [...out, ...Array<UnwrittenKind>(p.sliders?.length ?? 0).fill("slider")];
}

/**
 * What sort of thing an object is from how it's built (a point, a line, a
 * circle, a polygon), for one that doesn't exist right now: an image is the
 * sort its original is.
 */
function sortOfKind(objs: GeoObj[], id: string, depth = 0): string {
  const o = objs.find((x) => x.id === id);
  if (!o || depth > 50) return "other";
  if (o.kind === "transform") return sortOfKind(objs, o.of, depth + 1);
  if (["point", "midpoint", "intersection", "pointon", "transfer"].includes(o.kind)) return "pt";
  if (["segment", "line", "ray", "vector", "perpendicular", "parallel", "bisector", "anglebisector", "tangent"].includes(o.kind)) return "line";
  if (o.kind === "circle" || o.kind === "compass") return "circle";
  if (o.kind === "polygon" || o.kind === "rectangle" || o.kind === "regpoly") return "poly";
  return "other";
}

/** An app's share of the screen, across and down: the whole screen, or a region of a Page Layout. */
export type Region = { w: number; h: number };
const FULL: Region = { w: 1, h: 1 };

/**
 * The region a page has in its Page Layout (export.ts's layoutCard lays the
 * card out the same way): the layout's regions in the handheld's order, the
 * first divider at the group's split. A layout with regions left empty is
 * written as the plain layout for the apps there are, as layoutCard does.
 */
export function geometryRegion(groups: PageGroup[] | undefined, pageId: number): Region {
  const g = groups?.find((x) => x.slots.includes(pageId));
  if (!g) return FULL;
  const filled = g.slots.filter((x): x is number => x !== null);
  if (filled.length < 2) return FULL;
  let layout = g.layout;
  if ((LAYOUTS[layout]?.regions ?? 0) !== filled.length) layout = filled.length === 2 ? (LAYOUTS[layout]?.dir === "rows" ? 3 : 2) : filled.length === 3 ? 4 : 8;
  const s = Math.min(0.95, Math.max(0.05, g.split ?? 0.5));
  const t = 1 - s;
  // [across, down] for regions a, b, c, d (clockwise from the top left).
  const regions: Record<number, [number, number][]> = {
    2: [[s, 1], [t, 1]],
    3: [[1, s], [1, t]],
    4: [[1, s], [0.5, t], [0.5, t]],
    5: [[0.5, s], [0.5, s], [1, t]],
    6: [[s, 0.5], [t, 1], [s, 0.5]],
    7: [[s, 1], [t, 0.5], [t, 0.5]],
    8: [[s, 0.5], [t, 0.5], [t, 0.5], [s, 0.5]],
  };
  const r = regions[layout]?.[filled.indexOf(pageId)];
  return r ? { w: r[0], h: r[1] } : FULL;
}

/**
 * A plane Geometry page as a TI.GeoGrapher card: its construction (each object
 * built from its parents, as the handheld's tools build it), named points,
 * Attributes and hidden objects, measurements (stored ones too), Calculate,
 * free texts, what's in view and whether the analytic window shows.
 */
export function geometryCard(p: GeometryPage, region: Region = FULL): string {
  const objs = new GgObjects();
  writeAxes(objs, p);
  const shapes = resolve(p.objects);
  /** Axiom id → the card's id, and what kind of element each became (an image is filed the same way). */
  const ids = new Map<string, number>();
  const elements = new Map<string, string>();
  const ti = (id: string) => ids.get(id) ?? 0;
  const ptAt = (id: string): Pt | undefined => {
    const s = shapes.get(id);
    return s?.t === "pt" ? s.p : undefined;
  };
  /** One sequence per pair of curves that meet: the handheld keeps both meeting points in it. */
  const sequences = new Map<string, number>();
  const nameOf = (o: GeoObj) => tiLabel(o.label ?? (p.gsettings?.labelPoints && o.kind === "point" ? o.id : ""));
  /**
   * What sort of thing an object is, from the element it was written as: known
   * even when it doesn't exist right now (two circles apart), when its shape
   * can't say.
   */
  const sortOf = (id: string): "pt" | "line" | "circle" | "poly" | "other" => {
    const e = elements.get(id) ?? "";
    if (e === "point") return "pt";
    if (["segment", "line", "ray", "vector"].includes(e)) return "line";
    if (e === "circle") return "circle";
    if (e === "polygon" || e === "triangle") return "poly";
    const t = shapes.get(id)?.t;
    return t === "pt" || t === "line" || t === "circle" || t === "poly" ? t : "other";
  };

  const common = (o: GeoObj): [string, string | number][] => [
    ["lbl", nameOf(o)],
    ["stat", 0],
  ];
  const pointFields = (o: GeoObj | null, at: Pt, shown = true): [string, string | number][] => {
    const q = page(at);
    return [
      ["x", ggNum(q.x)],
      ["y", ggNum(q.y)],
      ["acol", lineColour(o?.attrs)],
      ["adst", 0],
      ["ansy", 0],
      ["asho", shown && !o?.hidden ? 1 : 0],
      ["aloc", 0],
      ["lbl", o ? nameOf(o) : ""],
      ["stat", 0],
    ];
  };
  const lineFields = (o: GeoObj | null, smart: number, shown = true): [string, string | number][] => [
    ["smrt", smart],
    ["sm1", ggNum(-6)],
    ["sm2", 6],
    ["alco", lineColour(o?.attrs)],
    ["acst", 0],
    ...pen(o?.attrs),
    ["asho", shown && !o?.hidden ? 1 : 0],
    ["ales", 0],
    ["lbl", o ? nameOf(o) : ""],
    ["stat", 0],
  ];
  const circleFields = (o: GeoObj): [string, string | number][] => [
    ["alco", lineColour(o.attrs)],
    ["afco", fillColour(o.attrs)],
    ...pen(o.attrs),
    ["asho", o.hidden ? 0 : 1],
    ["aces", 0],
    ...common(o),
  ];
  const polygonFields = (o: GeoObj): [string, string | number][] => [
    ["alco", lineColour(o.attrs)],
    ["afco", fillColour(o.attrs)],
    ...pen(o.attrs),
    ["avst", 0],
    ["asho", o.hidden ? 0 : 1],
    ...common(o),
  ];
  const curveFields = (o: GeoObj): [string, string | number][] => [["alco", lineColour(o.attrs)], ["afco", fillColour(o.attrs)], ...pen(o.attrs), ["asho", o.hidden ? 0 : 1], ...common(o)];
  /** A name beside the object, as the handheld shows a label: lbl_p by a point, lbl_l by a line, lbl_c by a circle. */
  const labelFor = (o: GeoObj, id: number, at: Pt, how: "lbl_p" | "lbl_l" | "lbl_c") => {
    const name = nameOf(o);
    if (!name) return;
    const q = page(at);
    objs.add("label", [how, "<gg:t>0</gg:t><gg:dx>0</gg:dx><gg:dy>0</gg:dy>"], [id], [
      ["chrs", chrs("1 1 3 0 0 0", name)],
      ["deta", 0],
      ["atta", 1],
      ["x", ggNum(q.x)],
      ["y", ggNum(q.y)],
      ["w", ggNum(textW(name))],
      ["h", ggNum(TEXT_H)],
      ["atco", 65536],
      ["afon", 0],
      ["asho", o.hidden ? 0 : 1],
      ["ldis", 0],
      ["stat", 0],
    ]);
  };
  const record = (o: GeoObj, id: number, element: string) => {
    ids.set(o.id, id);
    elements.set(o.id, element);
    const s = shapes.get(o.id);
    if (s?.t === "pt") labelFor(o, id, s.p, "lbl_p");
    else if (s?.t === "line") labelFor(o, id, { x: (s.p.x + s.q.x) / 2, y: (s.p.y + s.q.y) / 2 }, "lbl_l");
    else if (s?.t === "circle") labelFor(o, id, { x: s.c.x + s.r, y: s.c.y }, "lbl_c");
    else if (!s) {
      // Not there right now: its name still goes with it, for when it is (the handheld places it beside it then).
      const sort = sortOf(o.id);
      if (sort === "pt" || sort === "line" || sort === "circle") labelFor(o, id, NOWHERE, sort === "pt" ? "lbl_p" : sort === "line" ? "lbl_l" : "lbl_c");
    }
    return id;
  };
  /** A point written where it stands, with no link to what it was built on. */
  const loose = (o: GeoObj) => {
    const at = ptAt(o.id);
    if (at) record(o, objs.add("point", "point_", [], pointFields(o, at)), "point");
  };
  /** A hidden helper the handheld needs where Axiom keeps something else (a segment for a compass's two points). */
  const hiddenSegment = (a: string, b: string) => objs.add("segment", "seg_pp", [ti(a), ti(b)], lineFields(null, 0, false));
  /** A number typed on the page, read by a transformation: its text (hidden, as Axiom shows none), the number and the link between them. */
  const typedNumber = (v: number) => {
    const text = objs.add("text", ["text_", "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0</gg:t>"], [], [
      ["chrs", chrs("1 1 2 0 0 0", ggNum(v))],
      ["deta", 1],
      ["atta", 0],
      ["x", ggNum(ORIGIN.x)],
      ["y", ggNum(ORIGIN.y)],
      ["w", ggNum(textW(ggNum(v)))],
      ["h", ggNum(TEXT_H)],
      ["atco", 1],
      ["afon", 0],
      ["asho", 0],
      ["ldis", 0],
      ["stat", 0],
    ]);
    const n = objs.add("number", ["num_", "<gg:rstv>0</gg:rstv><gg:aani>0</gg:aani><gg:aanb>0</gg:aanb><gg:sg>0</gg:sg>"], [], [
      ["num", ggNum(v)],
      ["cpr", 1],
      ["anst", 0],
      ["apre", 9],
      ["aloc", 0],
      ["asho", 0],
      ["acol", 0],
      ["tge", ""],
      ["anfc", 1],
      ["lbl", ""],
      ["stat", 16],
    ]);
    objs.add("text_ref", ["r_textref", ""], [text, n], [["tid", 1], ["stat", 0]]);
    return n;
  };
  /** A value's number (a measurement, a Calculate result) and the text showing it, beside it or where it was left. */
  const value = (o: Extract<GeoObj, { kind: "measure" | "calc" }>, how: string | [string, string], par: number[], stat = o.store ? 8208 : 16) => {
    const s = shapes.get(o.id);
    const v = s?.t === "value" && Number.isFinite(s.value) ? s.value : 0;
    const id = objs.add("number", how, par, [
      ["num", ggNum(v)],
      ["cpr", 0],
      ["anst", 0],
      ["apre", 4],
      ["aloc", 0],
      ["asho", o.hidden ? 0 : 1],
      ["acol", 0],
      ["tge", ""],
      ["anfc", 1],
      ["lbl", o.store ?? ""],
      // 8192 marks a measurement stored in a variable (16 is every value's).
      ["stat", stat],
    ]);
    record(o, id, "number");
    const text = s?.t === "value" ? (o.store ? `${o.store}=${s.text}` : s.text) : "";
    // The box's top-left corner: the reader takes its middle, near its foot, as where the value is.
    const where = o.at ?? (s?.t === "value" ? s.at : undefined) ?? { x: 0, y: 0 };
    const w = textW(text);
    const q = page({ x: where.x - w / 2, y: where.y + TEXT_H });
    objs.add("text", ["text_", "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0.5</gg:t>"], [id], [
      ["chrs", chrs("1 1 1 0 0 1", text.replace(/−/g, "-"))],
      ["deta", 1],
      // Attached (it follows what it measures) unless Detach left it somewhere.
      ["atta", o.kind === "calc" || !o.at ? 1 : 0],
      ["x", ggNum(q.x)],
      ["y", ggNum(q.y)],
      ["w", ggNum(w)],
      ["h", ggNum(TEXT_H)],
      ["atco", 1],
      ["afon", 0],
      ["asho", o.hidden ? 0 : 1],
      ["ldis", 0],
      ["stat", 0],
    ]);
    return id;
  };

  for (const o of p.objects) {
    const s = shapes.get(o.id);
    // An object Axiom can't work out right now (lines that don't meet) still goes, where its parts allow.
    switch (o.kind) {
      case "point":
        record(o, objs.add("point", "point_", [], pointFields(o, { x: o.x, y: o.y })), "point");
        break;
      case "midpoint":
        // Written even when it doesn't exist right now (a midpoint of a crossing that isn't
        // there): the handheld shows it again once it does.
        record(o, objs.add("point", "midpt_pp", [ti(o.of[0]), ti(o.of[1])], pointFields(o, s?.t === "pt" ? s.p : NOWHERE)), "point");
        break;
      case "intersection": {
        // Where they meet now; two circles apart (or parallel lines) are written at the page's
        // corner, as the handheld writes them, and the point appears when they meet.
        const at = s?.t === "pt" ? s.p : NOWHERE;
        const [a, b] = o.of.map(sortOf);
        if (a === "line" && b === "line") {
          record(o, objs.add("point", "point_ll", [ti(o.of[0]), ti(o.of[1])], pointFields(o, at)), "point");
          break;
        }
        // A line and a circle (the line first, as the handheld keeps them), or two circles: the
        // pair's sequence, then the point, numbered along the line from its first point.
        const [l, c] = a === "circle" && b === "line" ? [o.of[1], o.of[0]] : [o.of[0], o.of[1]];
        const both = a === "circle" && b === "circle";
        const key = `${l}|${c}`;
        let seq = sequences.get(key);
        if (seq === undefined) {
          seq = objs.add("sequence", both ? "pts_cc" : "pts_lc", [ti(l), ti(c)], [["lbl", ""], ["stat", 16]]);
          sequences.set(key, seq);
        }
        const line = shapes.get(l);
        const i = !both && line?.t === "line" && s?.t === "pt" ? rootIndex(line, shapes.get(c), s.p) : o.n;
        record(o, objs.add("point", ["obj_seq", `<gg:i>${i}</gg:i>`], [seq], pointFields(o, at)), "point");
        break;
      }
      case "segment":
      case "line":
      case "ray": {
        const how = { segment: "seg_pp", line: "line_pp", ray: "ray_pp" }[o.kind];
        record(o, objs.add(o.kind, how, [ti(o.a), ti(o.b)], lineFields(o, o.kind === "segment" ? 0 : 1)), o.kind);
        break;
      }
      case "vector":
        record(o, objs.add("vector", "vector_pp", [ti(o.a), ti(o.b)], lineFields(o, 0)), "vector");
        break;
      case "perpendicular":
      case "parallel":
        // The line it's taken to first, then the point it goes through.
        record(o, objs.add("line", o.kind === "perpendicular" ? "perpline_lp" : "paraline_lp", [ti(o.to), ti(o.through)], lineFields(o, 1)), "line");
        break;
      case "bisector":
        record(o, objs.add("line", "perpbis_pp", [ti(o.a), ti(o.b)], lineFields(o, 1)), "line");
        break;
      case "anglebisector":
        // The handheld's is a whole line through the vertex (the middle point); Axiom draws a ray.
        record(o, objs.add("line", "anglebis_ppp", [ti(o.a), ti(o.b), ti(o.c)], lineFields(o, 1)), "line");
        break;
      case "tangent": {
        const at = p.objects.find((x) => x.id === o.at);
        let touch: number | undefined = at?.kind === "pointon" && at.on === o.to ? ti(o.at) : undefined;
        const circle = p.objects.find((x) => x.id === o.to);
        const centre = circle?.kind === "circle" || circle?.kind === "compass" ? circle.centre : undefined;
        if (touch === undefined && centre) {
          // At a point not on the circle: the tangent where the line from the centre through it
          // meets the circle (on its side, the second meeting point along it), drawn as the
          // perpendicular to that line there, so it follows the point. The handheld's own
          // tangent only takes a point on the circle (checked on a real CX II CAS). Hidden helpers.
          const l = objs.add("line", "line_pp", [ti(centre), ti(o.at)], lineFields(null, 1, false));
          const seq = objs.add("sequence", "pts_lc", [l, ti(o.to)], [["lbl", ""], ["stat", 16]]);
          const sh = shapes.get(o.id);
          const foot = objs.add("point", ["obj_seq", "<gg:i>1</gg:i>"], [seq], pointFields(null, sh?.t === "line" ? sh.p : { x: 0, y: 0 }, false));
          record(o, objs.add("line", "perpline_lp", [l, foot], lineFields(o, 1)), "line");
          break;
        }
        if (touch === undefined) {
          // A circle with no centre point of its own (an image): a hidden point on it where the tangent touches.
          const c = shapes.get(o.to);
          const sh = shapes.get(o.id);
          if (c?.t !== "circle" || sh?.t !== "line") break;
          const th = Math.atan2(sh.p.y - c.c.y, sh.p.x - c.c.x);
          touch = objs.add("point", ["pton_c", `<gg:t>${ggNum(th)}</gg:t><gg:rstv>0</gg:rstv><gg:aani>0</gg:aani><gg:aanb>0</gg:aanb><gg:sg>0</gg:sg>`], [ti(o.to)], pointFields(null, sh.p, false));
        }
        record(o, objs.add("line", "tgline_p", [touch], lineFields(o, 1)), "line");
        break;
      }
      case "circle":
        if (o.through) record(o, objs.add("circle", "circle_pp", [ti(o.centre), ti(o.through)], circleFields(o)), "circle");
        else if (o.r !== undefined) record(o, objs.add("circle", ["circle_p", `<gg:r>${ggNum(o.r)}</gg:r>`], [ti(o.centre)], circleFields(o)), "circle");
        break;
      case "compass": {
        // About a point, as wide as a segment (two points: a hidden segment between them).
        const seg = o.r.length === 1 ? ti(o.r[0]!) : hiddenSegment(o.r[0]!, o.r[1]!);
        record(o, objs.add("circle", "compass_ps", [ti(o.centre), seg], circleFields(o)), "circle");
        break;
      }
      case "polygon":
        if (o.pts.length === 3) record(o, objs.add("triangle", "triangle_ppp", o.pts.map(ti), polygonFields(o)), "triangle");
        else record(o, objs.add("polygon", "pol_pts", o.pts.map(ti), polygonFields(o)), "polygon");
        break;
      case "rectangle": {
        // Side ab, then the other side's length (signed) along ab's left-hand normal; the
        // handheld makes the other two corners itself.
        // A rectangle on corners that don't exist right now keeps a width of 1 cm to the left.
        const [a, b, c] = [ptAt(o.a), ptAt(o.b), ptAt(o.c)];
        const len = a && b ? Math.hypot(b.x - a.x, b.y - a.y) || 1 : 1;
        const n = a && b ? { x: -(b.y - a.y) / len, y: (b.x - a.x) / len } : { x: 0, y: 1 };
        const d = a && c ? (c.x - a.x) * n.x + (c.y - a.y) * n.y : 1;
        const id = record(o, objs.add("polygon", ["rect_pp", `<gg:d>${ggNum(d)}</gg:d><gg:ux>${ggNum(n.x)}</gg:ux><gg:uy>${ggNum(n.y)}</gg:uy>`], [ti(o.a), ti(o.b)], polygonFields(o)), "polygon");
        for (const i of [2, 3]) objs.add("point", ["vx_pol", `<gg:i>${i}</gg:i>`], [id], [...pointFields(null, s?.t === "poly" ? s.pts[i]! : NOWHERE, !o.hidden).slice(0, -1), ["stat", 64]]);
        break;
      }
      case "regpoly": {
        const id = record(o, objs.add("polygon", ["pol_reg", `<gg:s>${o.n}</gg:s><gg:r>1</gg:r>`], [ti(o.centre), ti(o.vertex)], polygonFields(o)), "polygon");
        // The handheld numbers the vertices clockwise from the first; a regular polygon's are the same either way round.
        for (let i = 1; i < o.n; i++) objs.add("point", ["vx_pol", `<gg:i>${i}</gg:i>`], [id], [...pointFields(null, s?.t === "poly" ? s.pts[o.n - i]! : NOWHERE, !o.hidden).slice(0, -1), ["stat", 64]]);
        break;
      }
      case "arc":
        record(o, objs.add("circle_arc", "carc_ppp", [ti(o.a), ti(o.b), ti(o.c)], [["alco", lineColour(o.attrs)], ...pen(o.attrs), ["asho", o.hidden ? 0 : 1], ...common(o)]), "circle_arc");
        break;
      case "conic": {
        const conics: Record<typeof o.type, [string, string]> = { ellipse: ["geoellipse", "el_ffp"], hyperbola: ["geohyperbola", "hyperb_ffp"], parabola: ["geoparabola", "pab_fd"], five: ["geogenericconic", "conic_5p"] };
        const [type, how] = conics[o.type];
        record(o, objs.add(type, how, o.of.map(ti), curveFields(o)), type);
        break;
      }
      case "locus":
        // The point that moves along its object first, then the point whose path it is.
        record(
          o,
          objs.add("polyline", ["locus_pt", "<gg:step>0</gg:step><gg:nmpt>40</gg:nmpt>"], [ti(o.driver), ti(o.of)], [
            ["alco", lineColour(o.attrs)],
            ...pen(o.attrs),
            ["asho", o.hidden ? 0 : 1],
            ["adsc", 0],
            ["adst", 2],
            ["ansy", 2],
            ["lbl", nameOf(o)],
            ["stat", 1024],
          ]),
          "polyline",
        );
        break;
      case "pointon": {
        const on = shapes.get(o.on);
        if (s?.t !== "pt" || !on) {
          // On a line or circle that doesn't exist right now: where along it, as Axiom keeps it.
          const sort = sortOf(o.on);
          if (sort === "line" || sort === "circle")
            record(o, objs.add("point", [sort === "line" ? "pton_l" : "pton_c", `<gg:t>${ggNum(o.t)}</gg:t><gg:rstv>0</gg:rstv><gg:aani>0</gg:aani><gg:aanb>0</gg:aanb><gg:sg>0</gg:sg>`], [ti(o.on)], pointFields(o, NOWHERE)), "point");
          break;
        }
        const t = pointOnParam(p.objects, o, on, shapes);
        if (t === undefined) {
          loose(o);
          break;
        }
        const how = on.t === "circle" ? "pton_c" : on.t === "poly" ? "pton_pol" : "pton_l";
        record(o, objs.add("point", [how, `<gg:t>${ggNum(t)}</gg:t><gg:rstv>0</gg:rstv><gg:aani>0</gg:aani><gg:aanb>0</gg:aanb><gg:sg>0</gg:sg>`], [ti(o.on)], pointFields(o, s.p)), "point");
        break;
      }
      case "transform": {
        // An image of something that doesn't exist right now is still written, as what its
        // original was written as, so it appears with it.
        const element = elements.get(o.of);
        if (!element) break;
        const sort = sortOf(o.of);
        let par: number[];
        if (o.op === "symmetry" || o.op === "reflection") par = [ti(o.of), ti(o.by[0]!)];
        else if (o.op === "translation") par = [ti(o.of), ti(o.by[0]!), ti(o.by[1]!)];
        else {
          // The angle (degrees) or factor: a measurement on the page, or a number typed there.
          const amount = o.by[1] ? ti(o.by[1]) : o.amount !== undefined ? typedNumber(o.amount) : 0;
          par = [ti(o.of), amount, ti(o.by[0]!)];
        }
        const how = { symmetry: "symm_po", reflection: "refl_lo", translation: "transl_ppo", rotation: "rot_ao", dilation: "rot_pno" }[o.op];
        const fields =
          sort === "pt"
            ? pointFields(o, s?.t === "pt" ? s.p : NOWHERE)
            : sort === "line"
              ? lineFields(o, element === "segment" || element === "vector" ? 0 : 1)
              : sort === "circle"
                ? circleFields(o)
                : sort === "poly"
                  ? polygonFields(o)
                  : curveFields(o);
        const id = record(o, objs.add(element, how, par, fields), element);
        // An image of a segment comes with its two ends, which move with it.
        if (element === "segment") (s?.t === "line" ? [s.p, s.q] : [NOWHERE, NOWHERE]).forEach((q, i) => objs.add("point", ["vx_subl", `<gg:i>${i}</gg:i>`], [id], [...pointFields(null, q, !o.hidden).slice(0, -1), ["stat", 64]]));
        break;
      }
      case "measure": {
        // What it measures, by what that was written as: a measurement of a shape that doesn't exist right now is kept too.
        const one = o.of[0] ? { t: sortOf(o.of[0]) } : undefined;
        const par = o.of.map(ti);
        if (o.what === "angle" || o.what === "dangle") {
          // A directed angle is written as the angle: the handheld's own isn't checked yet.
          const id = value(o, "angle_ppp", par);
          // The arc marking the angle at its vertex.
          objs.add("circle_arc", "arcofa", [id], [["alco", 65536], ["apst", 1], ["apth", 0], ["asho", o.hidden ? 0 : 1], ["lbl", ""], ["stat", 0]]);
        } else if (o.what === "slope") value(o, "slope_l", par);
        else if (o.what === "length" && o.of.length === 2) value(o, ["length_pp", "<gg:untx>0</gg:untx><gg:unty>0</gg:unty>"], par);
        else if (o.what === "length" && one?.t === "line") value(o, ["length_s", "<gg:untx>0</gg:untx><gg:unty>0</gg:unty>"], par);
        // Length of a circle or polygon is its perimeter, as the handheld measures it.
        else if (one?.t === "circle") value(o, o.what === "area" ? "area_c" : "perim_c", par);
        else if (one?.t === "poly") value(o, o.what === "area" ? "area_pol" : "perim_pol", par);
        break;
      }
      case "calc": {
        // The expression as a text (hidden: Axiom shows only the result), the expression read
        // from it, then the result: its parents the expression and each variable's value on
        // the page. Its variables are listed by name, each with its type: 0 a value on the page
        // (iobj says which parent), 1 one of the problem's variables, which has no parent
        // (checked on a real CX II CAS: listed anywhere else, it stays undef there).
        const typed = toTiText(o.expr);
        const names = Object.keys(o.vars).sort();
        const onPage = names.filter((n) => !o.vars[n]!.startsWith("="));
        const fromProblem = names.some((n) => o.vars[n]!.startsWith("="));
        const text = objs.add("text", ["text_", "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0</gg:t>"], [], [
          ["chrs", chrs("1 1 2 0 0 0", typed)],
          ["deta", 1],
          ["atta", 0],
          ["x", ggNum(page(o.at).x)],
          ["y", ggNum(page(o.at).y + 2 * TEXT_H)],
          ["w", ggNum(textW(o.expr))],
          ["h", ggNum(TEXT_H)],
          ["atco", 1],
          ["afon", 0],
          ["asho", 0],
          ["ldis", 0],
          ["stat", 0],
        ]);
        const expr = objs.add("expression", "r_expr", [], [
          ["expr", typed],
          ["prms", ""],
          ["xtpe", 6],
          ["acol", 65536],
          ["relv", typed],
          ["lbl", ""],
          ["stat", 73744],
        ]);
        objs.add("text_ref", ["r_textref", ""], [text, expr], [["tid", 1], ["stat", 0]]);
        // Each list is its items with a space after each, the last too, as the card's parent lists are:
        // the names, their types, and where each page value is among the parents (1 the first after
        // the expression). Written without those spaces, the handheld hangs opening the page.
        const list = (items: (string | number)[]) => items.map((x) => `${x} `).join("");
        const sub =
          `<gg:vars>${esc(list(names))}</gg:vars><gg:type>${list(names.map((n) => (o.vars[n]!.startsWith("=") ? 1 : 0)))}</gg:type>` +
          `<gg:iobj>${list(onPage.map((_, k) => k + 1))}</gg:iobj><gg:varl></gg:varl><gg:isgm>1</gg:isgm>`;
        // The handheld marks a Calculate that reads the problem's variables with 8192 (not one stored in a variable).
        value(o, ["calc", sub], [expr, ...onPage.map((n) => ti(o.vars[n]!))], fromProblem ? 8208 : 16);
        break;
      }
      case "transfer":
      case "coords":
        // No handheld object follows these the same way yet: a transferred point stays where it is.
        if (o.kind === "transfer") loose(o);
        break;
    }
  }

  // Free texts (Actions ▸ Text). Axiom keeps a text's baseline; the card keeps its box's top-left
  // corner, the baseline being about three quarters of the box's height down (as geographer.ts reads it).
  for (const t of p.texts ?? []) {
    const q = page({ x: t.x, y: t.y + 0.74 * TEXT_H });
    objs.add("text", ["text_", "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0</gg:t>"], [], [
      ["chrs", chrs("1 1 2 0 0 0", tiLabel(t.text))],
      ["deta", 1],
      ["atta", 0],
      ["x", ggNum(q.x)],
      ["y", ggNum(q.y)],
      ["w", ggNum(textW(t.text))],
      ["h", ggNum(TEXT_H)],
      ["atco", 1],
      ["afon", 0],
      ["asho", 1],
      ["ldis", 0],
      ["stat", 0],
    ]);
  }
  return card(objs, p, region);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The analytic window and what's drawn with it, as a new plane Geometry page
 * has them: the axes system (fsmo 1), the two axes and their names, the grid,
 * the four end values and the two tick numbers (the handheld writes their
 * text itself). One unit is a centimetre, so coordinates read as on Axiom.
 */
function writeAxes(objs: GgObjects, p: GeometryPage) {
  const w = FRAME.umax - FRAME.umin;
  const h = FRAME.vmax - FRAME.vmin;
  const sys = objs.add("axes_system", "axes", [], [
    ["umin", ggNum(FRAME.umin)],
    ["umax", ggNum(FRAME.umax)],
    ["vmin", ggNum(FRAME.vmin)],
    ["vmax", ggNum(FRAME.vmax)],
    ["srfx", ggNum(ORIGIN.x + FRAME.umin)],
    ["srfy", ggNum(ORIGIN.y + FRAME.vmin)],
    ["srfw", ggNum(w)],
    ["srfh", ggNum(h)],
    ["fsmo", 1],
    ["timu", 0],
    ["timv", 0],
    ["tivu", ggNum(-1)],
    ["tivv", ggNum(-1)],
    ["acol", 0],
    ["apth", 1],
    ["asho", 1],
    ["aalh", 0],
    ["lbl", ""],
    ["stat", 0],
  ]);
  const axis = (how: string, half: number, name: string, t: number) => {
    const a = objs.add("axis", how, [sys], [
      ["smrt", 2],
      ["sm1", ggNum(-half)],
      ["sm2", ggNum(half)],
      ["alco", 65536],
      ["acst", 0],
      ["apst", 0],
      ["apth", 0],
      ["asho", 1],
      ["ales", 0],
      ["lbl", name],
      ["stat", 16],
    ]);
    objs.add("label", ["lbl_a", `<gg:t>${t}</gg:t><gg:dx>0</gg:dx><gg:dy>0</gg:dy>`], [a], [
      ["chrs", chrs("1 1 3 0 0 0", name)],
      ["deta", 0],
      ["atta", 1],
      ["atco", 1],
      ["afon", 1],
      ["asho", 1],
    ]);
  };
  axis("xaxis", w / 2, "x", 0.85);
  axis("yaxis", h / 2, "y", 0.105);
  // Settings ▸ Grid shows in the analytic window: agst 1 dots, 2 lines.
  const grid = p.analytic && (p.grid || p.gsettings?.grid) ? 1 : 0;
  objs.add("grid", "grid_as", [sys], [
    ["acol", 15263976],
    ["agst", grid ? (p.gsettings?.grid === "line" ? 2 : 1) : 0],
    ["apth", 0],
    ["aptx", 4],
    ["apst", 0],
    ["asho", grid],
    // A shown grid is stat 0: with the 16 a hidden one has, the handheld never draws it (checked on a real CX II CAS).
    ["stat", grid ? 0 : 16],
  ]);
  const number = (how: string, ty: number, v: number, extra = "") => {
    const n = objs.add("number", [how, `<gg:ty>${ty}</gg:ty>${extra}`], [sys], [
      ["num", ggNum(v)],
      ["cpr", 1],
      ["anst", 0],
      ["apre", 2],
      ["aloc", 0],
      ["asho", 1],
      ["acol", 0],
      ["tge", ""],
      ["anfc", 1],
      ["stat", 16],
    ]);
    objs.add("text", ["text_", "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0</gg:t>"], [n], [
      ["chrs", chrs("1 1 1 0 0 1", "")],
      ["deta", 1],
      ["atta", 1],
      ["atco", 1],
      ["afon", 1],
      ["asho", 1],
    ]);
  };
  // The end values (ty 0 right, 1 left, 2 top, 3 bottom), then each axis's first tick.
  number("axisval", 0, FRAME.umax);
  number("axisval", 1, FRAME.umin);
  number("axisval", 2, FRAME.vmax);
  number("axisval", 3, FRAME.vmin);
  number("axistic", 0, 1, "<gg:eh></gg:eh>");
  number("axistic", 1, 1, "<gg:eh></gg:eh>");
}

/**
 * The card around the figure. The top-left corner of the app's region is the
 * page point (vpx, vpy) and rscl its zoom, any number: 1 shows 32 cm across
 * the whole screen, 2 shows 16, 0.5 shows 64, and a region of a Page Layout
 * shows its share of that at the same scale (checked on a real CX II CAS).
 * scle stays 1: anything else makes the handheld show the page at 2 whatever
 * rscl says. mode 0 shows the analytic window, 2 hides it. View ▸ Hide Scale
 * is the scale tool's vis.
 */
function card(objs: GgObjects, p: GeometryPage, region: Region): string {
  const v = p.view ?? VIEW;
  // Axiom shows v.w across the region; the handheld shows 32 / rscl across the screen, so this zoom
  // shows exactly what Axiom does, from the same corner.
  const zoom = (32 * region.w) / (v.w > 0 ? v.w : 32 * region.w);
  const w = (32 / zoom) * region.w;
  const h = ((32 * ASPECT) / zoom) * region.h;
  const vpx = ORIGIN.x + v.x - w / 2;
  const vpy = ORIGIN.y + v.y + h / 2;
  const tool =
    "<gg:tool><gg:ToolDiffEqGrapher><gg:vis>0</gg:vis></gg:ToolDiffEqGrapher><gg:Tool3DGrapher><gg:vis>0</gg:vis><gg:dhs></gg:dhs><gg:phs></gg:phs><gg:shs></gg:shs></gg:Tool3DGrapher>" +
    "<gg:ToolConic><gg:vis>0</gg:vis><gg:chs></gg:chs></gg:ToolConic><gg:ToolScatterPlotGrapher><gg:vis>0</gg:vis><gg:shs></gg:shs></gg:ToolScatterPlotGrapher>" +
    "<gg:ToolCustomGrapher><gg:vis>0</gg:vis><gg:phhs></gg:phhs></gg:ToolCustomGrapher><gg:ToolSequenceGrapher><gg:vis>0</gg:vis><gg:sqhs></gg:sqhs></gg:ToolSequenceGrapher>" +
    "<gg:ToolGrapher><gg:vis>0</gg:vis><gg:dhs></gg:dhs><gg:phs></gg:phs><gg:pohs></gg:pohs><gg:shs></gg:shs></gg:ToolGrapher>" +
    `<gg:ToolScale><gg:len>20</gg:len><gg:vis>${p.hideScale ? 0 : 1}</gg:vis></gg:ToolScale><gg:ToolGraphTrace></gg:ToolGraphTrace><gg:ToolGraphTraceAll></gg:ToolGraphTraceAll></gg:tool>`;
  const fig =
    `<gg:fig><gg:ver>10</gg:ver>${objs.xml()}${tool}<gg:anim>0</gg:anim><gg:w>100</gg:w><gg:h>100</gg:h>` +
    `<gg:vpx>${ggNum(vpx)}</gg:vpx><gg:vpy>${ggNum(vpy)}</gg:vpy><gg:geos>1</gg:geos><gg:geou>cm</gg:geou><gg:mode>${p.analytic ? 0 : 2}</gg:mode>` +
    `<gg:trst>${ggNum(-1)}</gg:trst><gg:trmd>0</gg:trmd><gg:trpi>0</gg:trpi><gg:trcm>0</gg:trcm><gg:bkgp>0</gg:bkgp><gg:gcid>-1</gg:gcid>` +
    `<gg:scle>1</gg:scle><gg:rscl>${ggNum(zoom)}</gg:rscl><gg:dpik>0</gg:dpik><gg:qmax>0</gg:qmax><gg:prek>1</gg:prek>` +
    `<gg:aspa>${ggNum(-1)}</gg:aspa><gg:aspp>${ggNum(-1)}</gg:aspp><gg:aspo>${ggNum(-1)}</gg:aspo><gg:afsh>1</gg:afsh><gg:acod>1</gg:acod></gg:fig>`;
  const editors = ["Container", "NewEditingLine", "NewEditingLine", "NewEditingLine", "NewEditingLine", "EditingLine", "EditingLine", "EditingLine", "EditingLine", "TextEdit", "Ambiguity"]
    .map((t) => `<gg:wdgt type="${t}"></gg:wdgt>`)
    .join("");
  return (
    '<card clay="0" h1="10000" h2="10000" w1="10000" w2="10000"><isDummyCard>0</isDummyCard><flag>0</flag>' +
    '<wdgt xmlns:gg="urn:TI.GeoGrapher" type="TI.GeoGrapher" ver="1.0"><gg:mFlags>3072</gg:mFlags><gg:value>1</gg:value>' +
    `<gg:cry>0</gg:cry><gg:legal>none</gg:legal><gg:schk>false</gg:schk><gg:guid>${"0".repeat(32)}</gg:guid><gg:anim_x>10</gg:anim_x><gg:anim_y>35</gg:anim_y>` +
    `${fig}${editors}</wdgt></card>`
  );
}

/**
 * Which of a line's two meeting points with a circle `at` is, counting along
 * the whole line from its first point (as the handheld numbers them): a
 * segment may reach only the second.
 */
function rootIndex(l: Extract<Shape, { t: "line" }>, c: Shape | undefined, at: Pt): number {
  if (c?.t !== "circle") return 0;
  const d = { x: l.q.x - l.p.x, y: l.q.y - l.p.y };
  const k = ((at.x - l.p.x) * d.x + (at.y - l.p.y) * d.y) / (d.x * d.x + d.y * d.y);
  const mid = ((c.c.x - l.p.x) * d.x + (c.c.y - l.p.y) * d.y) / (d.x * d.x + d.y * d.y);
  return k > mid ? 1 : 0;
}

/**
 * Where a Point On sits, as the handheld keeps it: along a line, a fraction
 * from its first point to its second; on a circle, an angle (radians)
 * anticlockwise, from the through point for a circle drawn through one and
 * from the right otherwise; on a polygon, the side's number plus the fraction
 * along it. Undefined on what the handheld has no such point for here (a
 * curve).
 */
function pointOnParam(all: GeoObj[], o: Extract<GeoObj, { kind: "pointon" }>, on: Shape, shapes: Map<string, Shape>): number | undefined {
  if (on.t === "line") return o.t;
  if (on.t === "circle") {
    const c = all.find((x) => x.id === o.on);
    const through = c?.kind === "circle" && c.through ? shapes.get(c.through) : undefined;
    const from = through?.t === "pt" ? Math.atan2(through.p.y - on.c.y, through.p.x - on.c.x) : 0;
    const t = o.t - from;
    return ((t % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  }
  if (on.t === "poly") {
    const pts = on.pts;
    const sides = pts.map((a, i) => Math.hypot(pts[(i + 1) % pts.length]!.x - a.x, pts[(i + 1) % pts.length]!.y - a.y));
    const total = sides.reduce((a, b) => a + b, 0);
    let left = total * Math.max(0, Math.min(1, o.t));
    for (let i = 0; i < sides.length; i++) {
      if (left <= sides[i]! || i === sides.length - 1) return i + (sides[i]! > 0 ? Math.min(1, left / sides[i]!) : 0);
      left -= sides[i]!;
    }
  }
  return undefined;
}
