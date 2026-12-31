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
 *   - Coordinates and Equations are only for what's in the analytic window: its
 *     points are pton_axes (x, y in the window's units), a point's coordinates two
 *     numbers (coord_p) and a text (an_text_), an equation a text (equa_l, equa_c).
 *
 *   - An object under Set Conditions has its expressions in lhf (Show When), dlc and
 *     dfc (its line's and fill's colour numbers), a value on its text; one expression
 *     (r_dexpr) names every variable they read.
 *
 * What the handheld has no object for (a point on a locus's image that isn't a locus there) is written as
 * it stands, without the link, and counted by `geometryUnwritten`.
 */
import { conicOfFive, cornersOf, coordsFrom, dependents, driverRange, hangAt, hangBase, inOwnUnits, mapping, planeFigures, pointAt, refsOf, resolve, SAMPLES, settled, type GeoAttrs, type GeoObj, type Pt, type Shape } from "../geometry/model";
import { LABEL_DROP, labelSpot } from "../geometry/labels";
import { freeNames, type AngleUnit } from "../geometry/numeric";
import type { GraphWindow } from "../graphs/model";
import type { GeometryPage } from "../state/document";
import { LAYOUTS, type PageGroup } from "../state/layout";
import { brokenArcs, figureTools, ggColour, ggNum, GgObjects, pageSurface, planeOrigin, sliderXml, TEXT_H, textWidth, toPage, turnedParabolas, type UnwrittenKind } from "./geographer-write";
import { toTiChars, toTiText } from "./ti-text";

/** Where Axiom's origin sits on the handheld's page (cm): its middle, near where a new page looks. */
export const ORIGIN = { x: 50, y: 50 };
/** The analytic window, as Axiom draws it: −6 to 6 across and −4 to 4 up, in cm. */
const FRAME = { umin: -6, umax: 6, vmin: -4, vmax: 4 };
type Frame = typeof FRAME;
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
  Brown: "#993300",
};
/** An object's line or point colour: black unless Attributes chose one. */
const lineColour = (a?: GeoAttrs) => ggColour(a?.colour ? (TI_COLOURS[a.colour] ?? (a.colour.startsWith("#") ? a.colour : "#000000")) : "#000000");
/**
 * The colour of what the handheld needs and Axiom doesn't have (a ray to lay a measurement along), always hidden:
 * one off black, which no menu here or there gives, so the reader knows its own and leaves a file's other hidden
 * objects alone (geographer.ts's withoutHelpers). The handheld keeps it (checked on a real CX II CAS).
 */
export const HELPER_COLOUR = "#000001";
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
/** How far from its vertex Axiom draws the middle of an angle's words when they have no place of their own, in cm. */
const OUTSIDE_ARC = 2.765;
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
const textW = textWidth;

/**
 * A page's objects the card can't carry as they are, one entry per object:
 * coordinates of a part with angles in it (coordsLeftOut) are left out; a point on a locus's
 * image is written where it stands, and an image the handheld can't draw as it is (lociOfImages); and a hidden object loses its Show When, as the handheld
 * would show it whenever that held. In an analytic window whose two scales differ it draws arcs and parabolas wrong, as on a graph.
 */
export function geometryUnwritten(page: GeometryPage, graph = Math.PI / 180, geo = 1): UnwrittenKind[] {
  const { p, shapes, window } = asWritten(page, graph, geo);
  const uneven = (id: string) => {
    const k = window.get(id);
    return Boolean(page.analytic) && k !== undefined && Math.abs(k.y / k.x - 1) >= 0.01;
  };
  const noCoords = coordsLeftOut(page, graph === geo);
  const out: UnwrittenKind[] = [...turnedParabolas(page, uneven).map(() => "parabola" as const), ...brokenArcs(page, uneven).map(() => "arc" as const)];
  for (const o of p.objects) {
    if (noCoords.has(o.id)) out.push("coords");
    else if (o.kind === "pointon" && !(shapes.has(o.on) ? pointOnParam(p.objects, o, shapes, angleOf(geo)) !== undefined : ["line", "circle", "curve"].includes(sortOfKind(p.objects, o.on)))) out.push("pointon");
    else if (o.kind === "transform" && !o.hidden && original(p.objects, o.id, shapes)?.of.kind === "locus") out.push("locusImage");
    else if (o.hidden && o.cond?.show) out.push("cond");
  }
  return out;
}

/**
 * What the page lends its figure (its sliders' values), with angles as the file has them: a degree is
 * 1 (π/180 with a Geometry Angle of radians) on a Geometry page, and on a Graphs page whatever the
 * Graphing Angle makes it.
 */
const envOf = (p: GeometryPage, degree = 1) => ({ vars: sliderVars(p), angle: angleOf(degree) });
/** The angle unit a degree is that much of: 1 degree, π/180 radians, 10/9 gradians. */
export const angleOf = (degree: number): AngleUnit => (degree > 1 ? "grad" : degree < 1 ? "rad" : "deg");
/** The page and its shapes as the file has them: what's in an opened file's analytic window in the window's own units (graph: a degree in the Graphing Angle, for the angles there; geo: in the Geometry Angle). */
function asWritten(p: GeometryPage, graph: number, geo: number): { p: GeometryPage; shapes: Map<string, Shape>; window: Map<string, Pt> } {
  const { objs, window } = inOwnUnits(lociOfImages(settled(p.objects, { ...envOf(p, geo), graphAngle: angleOf(graph) })));
  return { p: { ...p, objects: objs }, shapes: resolve(objs, { ...envOf(p, geo), window, graphAngle: angleOf(graph) }), window };
}
/**
 * An image of a locus as the handheld can draw it. It draws none of the locus itself, but does the locus of the
 * traced point's image (checked on a real CX II CAS), which is the same curve: so that image, hidden, and its
 * locus take its place, and a point on it can go too. Not where what it's an image by moves with the locus's
 * own point, which would be another curve: that one stays an image (geometryUnwritten names it).
 */
function lociOfImages(objs: GeoObj[]): GeoObj[] {
  if (!objs.some((o) => o.kind === "locus")) return objs;
  const loci = new Map<string, Extract<GeoObj, { kind: "locus" }>>();
  return objs.flatMap((o): GeoObj[] => {
    if (o.kind === "locus") loci.set(o.id, o);
    const from = o.kind === "transform" ? loci.get(o.of) : undefined;
    if (!from || o.kind !== "transform") return [o];
    const moving = dependents(objs, from.driver);
    if (o.by.some((id) => id === from.driver || moving.has(id))) return [o];
    const { id, hidden, attrs, label, labelAt, cond } = o;
    const point: GeoObj = { id: `${id}'s point`, kind: "transform", op: o.op, of: from.of, by: o.by, ...(o.amount !== undefined ? { amount: o.amount } : {}), hidden: true, attrs: { colour: HELPER_COLOUR } };
    const locus = { id, hidden, attrs, label, labelAt, cond, kind: "locus" as const, of: point.id, driver: from.driver };
    loci.set(id, locus);
    return [point, locus];
  });
}
/** The page's sliders as the variables its Calculate results and conditions read. */
const sliderVars = (p: GeometryPage): Record<string, number> => Object.fromEntries((p.sliders ?? []).map((s) => [s.name, s.value]));

/**
 * The page's sliders and stored values as the problem's variables (TI's <sym> entries, t 3), as the
 * handheld keeps them: a slider at its value, a decimal (4.) even when it's whole, so what's worked out
 * from it is one too (1.3, not 13/10); a measurement or Calculate stored in a variable at its value,
 * without which the name is only written beside it and nothing that reads it moves. Checked on a real CX II CAS.
 * degree: as for envOf; plane: in the Geometry Angle, for what's on a Graphs page's plane.
 */
export function geometrySym(p: GeometryPage, degree = 1, graphDegree = 1, plane = degree): { name: string; value: string }[] {
  const shapes = p.objects.some((o) => (o.kind === "measure" || o.kind === "calc") && o.store) ? resolve(p.objects, { ...envOf(p, degree), graphAngle: angleOf(graphDegree), geoAngle: angleOf(plane) }) : undefined;
  return [
    ...(p.sliders ?? []).map((s) => ({ name: s.name, value: Number.isInteger(s.value) ? `${ggNum(s.value)}.` : ggNum(s.value) })),
    ...p.objects.flatMap((o) => {
      const s = (o.kind === "measure" || o.kind === "calc") && o.store ? shapes?.get(o.id) : undefined;
      return s?.t === "value" && Number.isFinite(s.value) ? [{ name: (o as { store: string }).store, value: ggNum(s.value) }] : [];
    }),
  ];
}

/**
 * What sort of thing an object is from how it's built (a point, a line, a
 * circle, a polygon, an arc or a conic), for one that doesn't exist right now: an image is the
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
  if (o.kind === "arc" || o.kind === "conic") return "curve";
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
 * free texts, sliders, what's in view and whether the analytic window shows. graph and
 * geo: a degree in the document's Graphing Angle and its Geometry Angle.
 */
export function geometryCard(p: GeometryPage, region: Region = FULL, graph = Math.PI / 180, geo = 1): string {
  const objs = new GgObjects();
  const noCoords = coordsLeftOut(p, graph === geo);
  const written = asWritten(p, graph, geo);
  const { frame, shown, inWindow } = analyticWindow(p, resolve(p.objects, { vars: sliderVars(p) }), region, noCoords);
  const axes = writeAxes(objs, p, frame, shown);
  // What's in an opened file's window is placed by its units, and turned by its Graphing Angle, as on a graph.
  const units = p.unit ?? { x: 1, y: 1 };
  const window = {
    ids: written.window,
    page: (q: Pt) => page(q === NOWHERE ? q : { x: q.x / units.x, y: q.y / units.y }),
    unit: { x: 1 / units.x, y: 1 / units.y },
    graph: true,
    degree: graph,
  };
  construction(objs, written.p, { shapes: written.shapes, noCoords, inWindow, axes, zoom: zoomOf(p, region), page, unit: { x: 1, y: 1 }, degree: geo, window });
  return card(objs, p, region, shown);
}

/**
 * Where a construction goes: its shapes; the Coordinates and Equations left
 * out; the free points that are points of the axes system, and its id; where a
 * point of the plane is on the page (cm); how many cm one unit of it is; what
 * a degree is in the angle there (1, or π/180 in radians); and whether it's a graph.
 * zoom: how much larger than usual the page shows (zoomOf). window: the same for what's in an opened file's analytic window (ids), or on a Graphs page's graph rather
 * than its plane. onAxes: where a place on a Graphs page's card is on its axes, which its words hang on, and
 * how many cm one of their units is where the words are drawn.
 */
type Where = { page: (p: Pt) => Pt; unit: Pt; degree: number; graph?: boolean };
type Place = Where & { shapes: Map<string, Shape>; noCoords: Set<string>; inWindow: Set<string>; axes: number; zoom: number; reads?: string[]; window?: Where & { ids: { has(id: string): boolean } }; onAxes?: { from: (page: Pt) => Pt; unit: Pt } };

/**
 * What's drawn on a Graphs page with its Geometry tools, onto its axes system
 * (its id): the same objects as on a Geometry page, but in the graph's own
 * units, so every free point is a point of the axes and moves with them, and
 * a length is in u (checked on a real CX II CAS). degree: a degree in the
 * file's Graphing Angle, which is what the handheld turns by here. What's on the
 * page's plane stands on free points of the page instead, as on a Geometry page
 * (geo: a degree in the Geometry Angle, which it's measured in). graphing: how many cm a unit is where the
 * graph's words are drawn: the Graphing view, for a page whose analytic window is hidden. zoom: the plane's. reads: variables the page's own conditions read.
 */
export function graphConstruction(objs: GgObjects, axes: number, w: GraphWindow, p: GeometryPage, degree: number, geo: number, graphing: Pt, zoom: number, reads: string[] = []): void {
  p = { ...p, objects: lociOfImages(settled(p.objects, { ...envOf(p, degree), geoAngle: angleOf(geo) })) };
  const unit = { x: pageSurface.w / (w.xmax - w.xmin), y: pageSurface.h / (w.ymax - w.ymin) };
  const plane = planeFigures(p.objects);
  const ids = new Set(p.objects.flatMap((o) => (plane.has(o.id) ? [] : [o.id])));
  const zero = toPage(w, { x: 0, y: 0 });
  construction(objs, p, {
    // As the page draws it, its values' words where it puts them.
    shapes: resolve(p.objects, { ...envOf(p, degree), geoAngle: angleOf(geo), unit: "u", aspect: graphing.y / graphing.x }),
    noCoords: new Set(p.objects.flatMap((o) => (o.kind === "coords" && plane.has(o.id) ? [o.id] : []))),
    inWindow: ids,
    axes,
    zoom,
    reads,
    // A point that isn't there right now is at the page's corner here too (NOWHERE).
    page: (q) => (q === NOWHERE ? { x: 0, y: 0 } : { x: planeOrigin.x + q.x, y: planeOrigin.y + q.y }),
    unit: { x: 1, y: 1 },
    degree: geo,
    window: { ids, page: (q) => (q === NOWHERE ? { x: 0, y: 0 } : toPage(w, q)), unit, graph: true, degree },
    onAxes: { from: (q) => ({ x: (q.x - zero.x) / unit.x, y: (q.y - zero.y) / unit.y }), unit: graphing },
  });
}

/** A page's objects and texts, each built from its parents. */
function construction(objs: GgObjects, p: GeometryPage, { shapes, noCoords, inWindow, axes, window, onAxes, zoom, reads = [], ...plane }: Place): void {
  // A text keeps its size on the screen, so on a page zoomed in it's that much smaller in cm (checked on a real CX II CAS).
  const wide = (s: string) => textW(s) / zoom;
  const high = TEXT_H / zoom;
  // Where the object being written goes: the page, or the analytic window.
  let { page, unit, graph, degree } = plane as Where;
  let angle = angleOf(degree);
  const place = (w: Where) => {
    ({ page, unit, graph, degree } = w);
    angle = angleOf(degree);
  };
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
  const nameOf = (o: GeoObj) => tiLabel(o.label ?? "");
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

  /**
   * Set Conditions, after everything else an object has. asho and the colours are written as Attributes
   * and Hide/Show leave them: the handheld works the conditions out as it opens the page (checked on a
   * real CX II CAS).
   */
  const conditions = (o: Pick<GeoObj, "cond" | "hidden"> | null): [string, string | number][] =>
    o?.cond
      ? [
          ["lhf", o.hidden ? "" : toTiText(o.cond.show ?? "")],
          ["dlc", toTiText(o.cond.line ?? "")],
          ["dfc", toTiText(o.cond.fill ?? "")],
          ["dbc", ""],
        ]
      : [];
  const common = (o: GeoObj): [string, string | number][] => [
    ["lbl", nameOf(o)],
    ["stat", 0],
    ...conditions(o),
  ];
  const pointFields = (o: GeoObj | null, at: Pt, shown = true): [string, string | number][] => {
    const q = page(at);
    return [
      ["x", ggNum(q.x)],
      ["y", ggNum(q.y)],
      ["acol", lineColour(o || shown ? o?.attrs : { colour: HELPER_COLOUR })],
      ["adst", 0],
      ["ansy", 0],
      ["asho", shown && !o?.hidden ? 1 : 0],
      ["aloc", 0],
      ["lbl", o ? nameOf(o) : ""],
      ["stat", 0],
      ...conditions(o),
    ];
  };
  const lineFields = (o: GeoObj | null, smart: number, shown = true): [string, string | number][] => [
    ["smrt", smart],
    ["sm1", ggNum(-6)],
    ["sm2", 6],
    ["alco", lineColour(o || shown ? o?.attrs : { colour: HELPER_COLOUR })],
    ["acst", 0],
    ...pen(o?.attrs),
    ["asho", shown && !o?.hidden ? 1 : 0],
    ["ales", 0],
    ["lbl", o ? nameOf(o) : ""],
    ["stat", 0],
    ...conditions(o),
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
  /** A name beside the object, as the handheld shows a label: lbl_p by a point, lbl_l by a line, lbl_c by a circle, lbl_pol by a polygon. */
  const labelFor = (o: GeoObj, id: number, at: Pt, how: "lbl_p" | "lbl_l" | "lbl_c" | "lbl_pol") => {
    const name = nameOf(o);
    if (!name) return;
    // It hangs by its box's corner, in cm: from its point (one nobody has moved is right at it), or from the nearest place of
    // its line, circle or polygon, as a measurement's words do.
    let [t, by] = [0, how === "lbl_p" && o.labelAt && at !== NOWHERE ? { x: o.labelAt.x - wide(name) / 2, y: o.labelAt.y + high / 2 } : { x: 0, y: 0 }];
    const s = shapes.get(o.id);
    if (how !== "lbl_p" && s && at !== NOWHERE) {
      const words = { id: "", kind: "coords" as const, of: o.id };
      const spot = labelSpot(s, unit.y / unit.x);
      const hang = o.hang ?? hangAt(words, shapes, { x: spot.x, y: spot.y + LABEL_DROP / zoom / unit.y }, { x: 1 / unit.x, y: 1 / unit.y });
      const from = hang && hangBase(words, hang.t, shapes);
      if (hang && from) [at, t, by] = [from.at, tiT([o.id], hang.t), { x: hang.dx, y: hang.dy }];
    }
    const q = page(at);
    objs.add("label", [how, `<gg:t>${ggNum(t)}</gg:t><gg:dx>${ggNum(by.x)}</gg:dx><gg:dy>${ggNum(by.y)}</gg:dy>`], [id], [
      ["chrs", chrs("1 1 3 0 0 0", name)],
      ["deta", 0],
      ["atta", 1],
      ["x", ggNum(q.x + by.x)],
      ["y", ggNum(q.y + by.y)],
      ["w", ggNum(wide(name))],
      ["h", ggNum(high)],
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
    else if (s?.t === "line") labelFor(o, id, s.p, "lbl_l");
    else if (s?.t === "circle") labelFor(o, id, s.c, "lbl_c");
    else if (s?.t === "poly") labelFor(o, id, s.pts[0]!, "lbl_pol");
    else if (!s) {
      // Not there right now: its name still goes with it, for when it is (the handheld places it beside it then).
      const sort = sortOf(o.id);
      if (sort === "pt" || sort === "line" || sort === "circle" || sort === "poly") labelFor(o, id, NOWHERE, ({ pt: "lbl_p", line: "lbl_l", circle: "lbl_c", poly: "lbl_pol" } as const)[sort]);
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
  /**
   * A number typed on the page, read by a transformation: its text (hidden, as Axiom shows none), the number and the link between them.
   * An angle on a graph, or in a Geometry Angle of radians, is typed with its °, and the number is its value in that angle: 90 alone would turn 90 radians (checked on a real CX II CAS).
   */
  const typedNumber = (v: number, angle = false) => {
    const typed = ggNum(v) + (angle ? "°" : "");
    const text = objs.add("text", ["text_", "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0</gg:t>"], [], [
      ["chrs", chrs("1 1 2 0 0 0", typed)],
      ["deta", 1],
      ["atta", 0],
      ["x", ggNum(ORIGIN.x)],
      ["y", ggNum(ORIGIN.y)],
      ["w", ggNum(wide(typed))],
      ["h", ggNum(high)],
      ["atco", 1],
      ["afon", 0],
      ["asho", 0],
      ["ldis", 0],
      ["stat", 0],
    ]);
    const n = objs.add("number", ["num_", "<gg:rstv>0</gg:rstv><gg:aani>0</gg:aani><gg:aanb>0</gg:aanb><gg:sg>0</gg:sg>"], [], [
      ["num", ggNum(angle ? v * degree : v)],
      ["cpr", 1],
      ["anst", 0],
      ["apre", 9],
      ["aloc", 0],
      ["asho", 0],
      ["acol", 0],
      ["tge", angle ? typed : ""],
      ["anfc", 1],
      ["lbl", ""],
      ["stat", 16],
    ]);
    objs.add("text_ref", ["r_textref", ""], [text, n], [["tid", 1], ["stat", 0]]);
    return n;
  };
  /** t of what words hang from (Hang) as the handheld counts it: as a Point On's on a line or a circle. */
  const tiT = (of: string[], t: number): number => {
    const s = of.length === 1 ? shapes.get(of[0]!) : undefined;
    if (s?.t === "poly") return sideOf(p.objects, of[0]!, t, shapes, angle);
    return (s?.t === "line" || s?.t === "circle" ? pointOnParam(p.objects, { id: "", kind: "pointon", on: of[0]!, t }, shapes, angle) : undefined) ?? t;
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
    const words = s?.t === "value" ? s.text : "";
    const text = words && o.store ? `${o.store}=${words}` : words;
    const where = o.at ?? (s?.t === "value" ? s.at : undefined) ?? { x: 0, y: 0 };
    const w = wide(text);
    // Written from the Graphing view, even of a figure on the plane, they hang on the axes too, and Plane Geometry leaves them out (checked on a real CX II CAS).
    const mid = onAxes && !o.plane ? (o.at ?? onAxes.from(page(where))) : undefined;
    let on = mid && onAxes && { x: mid.x - w / 2 / onAxes.unit.x, y: mid.y + high / onAxes.unit.y };
    // The box's top-left corner: the reader takes its middle, near its foot, as where a value left somewhere is.
    let q = on && window ? window.page(on) : page({ x: where.x - w / 2 / unit.x, y: where.y + high / unit.y });
    let off = "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0.5</gg:t>";
    if (o.kind === "measure" && !o.at && s?.t === "value") {
      // Beside what it measures, it hangs from it (cm: how many of its units a centimetre is, where its words are drawn).
      const size = graph && onAxes ? onAxes.unit : unit;
      const cm = { x: 1 / size.x, y: 1 / size.y };
      // An angle's words with no place of their own are outside its arc, where Axiom draws them.
      const mid = s.arc && s.arc.from + s.arc.sweep / 2;
      const at = mid !== undefined ? { x: s.arc!.c.x + (OUTSIDE_ARC / zoom) * Math.cos(mid) * cm.x, y: s.arc!.c.y + ((OUTSIDE_ARC * Math.sin(mid) + 0.05 + LABEL_DROP) / zoom - high) * cm.y } : s.at;
      const hang = o.hang ?? hangAt(o, shapes, { x: at.x - (w / 2) * cm.x, y: at.y + high * cm.y }, cm);
      const from = hang && hangBase(o, hang.t, shapes);
      if (hang && from) {
        const base = page(from.at);
        q = { x: base.x + from.by.x + hang.dx, y: base.y + from.by.y + hang.dy };
        if (on && onAxes) {
          const at = onAxes.from(base);
          on = { x: at.x + (q.x - base.x) / onAxes.unit.x, y: at.y + (q.y - base.y) / onAxes.unit.y };
        }
        off = `<gg:dx>${ggNum(hang.dx)}</gg:dx><gg:dy>${ggNum(hang.dy)}</gg:dy><gg:t>${ggNum(tiT(o.of, hang.t))}</gg:t>`;
      }
    }
    objs.add("text", on ? ["an_text_", `${off}<gg:px>${ggNum(on.x)}</gg:px><gg:py>${ggNum(on.y)}</gg:py>`] : ["text_", off], on ? [id, axes] : [id], [
      ["chrs", chrs("1 1 1 0 0 1", text.replace(/−/g, "-"))],
      ["deta", 1],
      // Attached (it follows what it measures) unless Detach left it somewhere.
      // (A Calculate result attached on a graph would jump beside its variable: checked on a real CX II CAS.)
      ["atta", (o.kind === "calc" && !graph && !onAxes) || !o.at ? 1 : 0],
      ["x", ggNum(q.x)],
      ["y", ggNum(q.y)],
      ["w", ggNum(w)],
      ["h", ggNum(high)],
      ["atco", 1],
      ["afon", 0],
      ["asho", o.hidden ? 0 : 1],
      ["ldis", 0],
      ["stat", 0],
      ...conditions(o),
    ]);
    return id;
  };

  /**
   * Coordinates and Equations: a point's two numbers and the text showing them, or a line's or
   * circle's equation as one text. Each hangs from the object by its box's top-left corner: a point's
   * from the point, a line's from t of the way from its first point to its second, a circle's from the
   * angle t round it, then dx, dy (checked on a real CX II CAS, which works the words out again and
   * keeps them beside it as it moves).
   */
  const coordinates = (o: Extract<GeoObj, { kind: "coords" }>) => {
    const [s, of, sort] = [shapes.get(o.id), shapes.get(o.of), sortOf(o.of)];
    const words = s?.t === "value" ? s.text.replace(/−/g, "-") : "";
    const size = graph && onAxes ? onAxes.unit : unit;
    const fixed = coordsFrom(p.objects, o.of, shapes) ?? { p: NOWHERE, t: 0 };
    const base = o.hang && hangBase(o, o.hang.t, shapes);
    const { p: from, t } = o.hang && base ? { p: base.at, t: tiT([o.of], o.hang.t) } : fixed;
    // One that doesn't hang has the middle of its words' baseline kept.
    const by = o.hang && base ? { x: o.hang.dx, y: o.hang.dy } : s?.t === "value" ? { x: (s.at.x - from.x) * size.x - wide(words) / 2, y: (s.at.y - from.y) * size.y + 0.74 * high } : { x: 0, y: 0 };
    const corner = { x: from.x + by.x / size.x, y: from.y + by.y / size.y };
    const off = `<gg:dx>${ggNum(by.x)}</gg:dx><gg:dy>${ggNum(by.y)}</gg:dy>`;
    const text = (how: [string, string], par: number[], runs: string) => {
      const foot = page(from);
      const at = { x: foot.x + by.x, y: foot.y + by.y };
      ids.set(
        o.id,
        objs.add("text", how, par, [
          ["chrs", runs],
          ["deta", 1],
          ["atta", 1],
          ["x", ggNum(at.x)],
          ["y", ggNum(at.y)],
          ["w", ggNum(wide(words))],
          ["h", ggNum(high)],
          ["atco", 1],
          ["afon", 0],
          ["asho", o.hidden ? 0 : 1],
          ["ldis", 0],
          ["stat", 0],
          ...conditions(o),
        ]),
      );
    };
    if (sort === "pt") {
      const p0 = of?.t === "pt" ? of.p : { x: 0, y: 0 };
      const xy = [p0.x, p0.y].map((v, i) =>
        objs.add("number", ["coord_p", `<gg:ty>${i}</gg:ty>`], [ti(o.of), axes], [
          ["num", ggNum(v)],
          ["cpr", 0],
          ["anst", 0],
          ["apre", 4],
          ["aloc", 0],
          ["asho", o.hidden ? 0 : 1],
          ["acol", 65536],
          ["tge", ""],
          ["anfc", 1],
          ["lbl", ""],
          ["stat", 16],
        ]),
      );
      // Five runs, each its number, its place and its format (the last: which parent's value it is), then its words.
      const [x = "", y = ""] = words.replace(/[() ]/g, "").split(",");
      const runs = `4 1 2 1 0 0 (\n1 2 1 0 0 1 ${x}\n5 3 2 1 0 0 ,\n2 4 1 0 0 2 ${y}\n3 5 2 1 0 0 )\n`;
      text(["an_text_", `${off}<gg:t>0</gg:t><gg:px>${ggNum(corner.x)}</gg:px><gg:py>${ggNum(corner.y)}</gg:py>`], [...xy, axes], runs);
    } else if (sort === "line" || sort === "circle") {
      const equation = words.replace(/²/g, "^2");
      text([sort === "line" ? "equa_l" : "equa_c", `<gg:t>${ggNum(t)}</gg:t>${off}`], [ti(o.of), axes], chrs("1 1 2 1 0 0", equation));
    }
  };

  /** A circle's centre: its own point, or for one without (an image) a hidden one the handheld keeps there. */
  const centreOf = (circle: GeoObj): number => {
    if (circle.kind === "circle" || circle.kind === "compass") return ti(circle.centre);
    const s = shapes.get(circle.id);
    return objs.add("point", "center_c", [ti(circle.id)], [...pointFields(null, s?.t === "circle" ? s.c : NOWHERE, false).slice(0, -1), ["stat", 64]]);
  };

  /**
   * Measurement transfer. The handheld lays the number off along a ray or a vector from where it starts
   * (meastr_r, meastr_v), or round a circle anticlockwise from a point on it (meastr_c), and nothing
   * else (its tool takes no line or segment; checked on a real CX II CAS). Axiom's starts at any point
   * and runs along any line, so for those it's along a hidden ray from that point the same way.
   */
  const transfer = (o: Extract<GeoObj, { kind: "transfer" }>) => {
    const onto = p.objects.find((x) => x.id === o.onto);
    const from = p.objects.find((x) => x.id === o.from);
    const [s, at] = [shapes.get(o.onto), ptAt(o.id) ?? NOWHERE];
    if (!onto || !from || !ids.has(o.onto) || !ids.has(o.measure)) return loose(o);
    const lay = (how: string, par: number[]) => record(o, objs.add("point", how, [...par, ti(o.measure)], pointFields(o, at)), "point");
    const sort = sortOf(o.onto);
    if (sort === "circle") {
      const on = (from.kind === "pointon" && from.on === onto.id) || (from.kind === "intersection" && from.of.includes(onto.id)) || (onto.kind === "circle" && onto.through === from.id);
      if (on) return lay("meastr_c", [ti(o.onto), ti(o.from)]);
      // From a point off the circle: from where the line from the centre through it meets the circle, as a tangent's is found.
      const c = s?.t === "circle" ? s : undefined;
      const l = objs.add("line", "line_pp", [centreOf(onto), ti(o.from)], lineFields(null, 1, false));
      const seq = objs.add("sequence", "pts_lc", [l, ti(o.onto)], [["lbl", ""], ["stat", 16]]);
      const f = ptAt(o.from);
      const d = c && f ? Math.hypot(f.x - c.c.x, f.y - c.c.y) : 0;
      const foot = c && f && d ? { x: c.c.x + ((f.x - c.c.x) * c.r) / d, y: c.c.y + ((f.y - c.c.y) * c.r) / d } : NOWHERE;
      return lay("meastr_c", [ti(o.onto), objs.add("point", ["obj_seq", "<gg:i>1</gg:i>"], [seq], pointFields(null, foot, false))]);
    }
    if (sort !== "line") return loose(o);
    const ends = onto.kind === "segment" || onto.kind === "line" || onto.kind === "ray" || onto.kind === "vector" ? onto : undefined;
    if (ends?.a === o.from && (ends.kind === "ray" || ends.kind === "vector")) return lay(ends.kind === "ray" ? "meastr_r" : "meastr_v", [ti(o.onto)]);
    let par = ends && [ti(ends.a), ti(ends.b)];
    if (ends?.a !== o.from) {
      // A step along the line from the point: a line built another way has two hidden points on it to take the step from.
      const step = s?.t === "line" ? [0, 1].map((t) => pointAt(s, t / lineUnit(p.objects, o.onto, shapes, angle))!) : undefined;
      par ??= [0, 1].map((t) => objs.add("point", ["pton_l", `<gg:t>${t}</gg:t><gg:rstv>0</gg:rstv><gg:aani>0</gg:aani><gg:aanb>0</gg:aanb><gg:sg>0</gg:sg>`], [ti(o.onto)], pointFields(null, step?.[t] ?? NOWHERE, false)));
      const f = ptAt(o.from);
      par = [ti(o.from), objs.add("point", "transl_ppo", [ti(o.from), ...par], pointFields(null, f && step ? { x: f.x + step[1]!.x - step[0]!.x, y: f.y + step[1]!.y - step[0]!.y } : NOWHERE, false))];
    }
    return lay("meastr_r", [objs.add("ray", "ray_pp", par!, lineFields(null, 1, false))]);
  };

  for (const o of p.objects) {
    if (window) place(window.ids.has(o.id) ? window : plane);
    const s = shapes.get(o.id);
    // An object Axiom can't work out right now (lines that don't meet) still goes, where its parts allow.
    switch (o.kind) {
      case "point":
        // One in the analytic window is a point of its axes, at its coordinates; any other is on the page.
        if (inWindow.has(o.id))
          record(o, objs.add("point", ["pton_axes", `<gg:x>${ggNum(o.x)}</gg:x><gg:y>${ggNum(o.y)}</gg:y>`], [axes], pointFields(o, { x: o.x, y: o.y })), "point");
        else record(o, objs.add("point", "point_", [], pointFields(o, { x: o.x, y: o.y })), "point");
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
        const circle = p.objects.find((x) => x.id === o.to);
        if (at?.kind === "pointon" && at.on === o.to) record(o, objs.add("line", "tgline_p", [ti(o.at)], lineFields(o, 1)), "line");
        else if (circle) {
          // At a point not on the circle: the tangent where the line from the centre through it
          // meets the circle (on its side, the second meeting point along it), drawn as the
          // perpendicular to that line there, so it follows the point. The handheld's own
          // tangent only takes a point on the circle (checked on a real CX II CAS). Hidden helpers.
          const l = objs.add("line", "line_pp", [centreOf(circle), ti(o.at)], lineFields(null, 1, false));
          const seq = objs.add("sequence", "pts_lc", [l, ti(o.to)], [["lbl", ""], ["stat", 16]]);
          const sh = shapes.get(o.id);
          const foot = objs.add("point", ["obj_seq", "<gg:i>1</gg:i>"], [seq], pointFields(null, sh?.t === "line" ? sh.p : { x: 0, y: 0 }, false));
          record(o, objs.add("line", "perpline_lp", [l, foot], lineFields(o, 1)), "line");
        }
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
            ...conditions(o),
          ]),
          "polyline",
        );
        break;
      case "pointon": {
        const on = shapes.get(o.on);
        if (s?.t !== "pt" || !on) {
          // On a line, circle or curve that doesn't exist right now: where along it, as Axiom keeps it (a conic's own t can't be known, so its start).
          const sort = sortOf(o.on);
          const element = elements.get(o.on) ?? "";
          const how = sort === "line" ? "pton_l" : sort === "circle" ? "pton_c" : element === "circle_arc" ? "pton_arc" : element.startsWith("geo") ? "pton_gco" : undefined;
          if (how)
            record(o, objs.add("point", [how, `<gg:t>${ggNum(how === "pton_gco" ? 0 : o.t)}</gg:t><gg:rstv>0</gg:rstv><gg:aani>0</gg:aani><gg:aanb>0</gg:aanb><gg:sg>0</gg:sg>`], [ti(o.on)], pointFields(o, NOWHERE)), "point");
          break;
        }
        const t = pointOnParam(p.objects, o, shapes, angle);
        if (t === undefined || !ids.has(o.on)) {
          loose(o);
          break;
        }
        const locus = p.objects.find((x) => x.id === o.on);
        if (locus?.kind === "locus") {
          // On a locus: where its driver is for that point, with the locus's own two points as parents too.
          record(o, objs.add("point", ["pton_locp", `<gg:t>${ggNum(t)}</gg:t><gg:sg>0</gg:sg>`], [ti(locus.driver), ti(locus.of), ti(o.on)], pointFields(o, s.p)), "point");
          break;
        }
        const how = { circle: "pton_c", poly: "pton_pol", line: "pton_l", curve: elements.get(o.on) === "circle_arc" ? "pton_arc" : "pton_gco" }[on.t as "circle" | "poly" | "line" | "curve"];
        record(o, objs.add("point", [how, `<gg:t>${ggNum(t)}</gg:t><gg:rstv>0</gg:rstv><gg:aani>0</gg:aani><gg:aanb>0</gg:aanb><gg:sg>0</gg:sg>`], [ti(o.on)], pointFields(o, s.p)), "point");
        break;
      }
      case "transform": {
        // The vertex, end or centre an image came with goes with it, as the handheld makes them.
        const image = o.corner ? p.objects.find((x) => x.id === o.corner) : undefined;
        const [shown, i] = [elements.get(o.corner ?? ""), image?.kind === "transform" ? cornersOf(p.objects, image.of).indexOf(o.of) : -1];
        const vertexOf = i < 0 ? undefined : shown === "circle" ? "center_c" : shown === "triangle" || shown === "polygon" ? "vx_pol" : ["segment", "vector", "ray"].includes(shown ?? "") ? "vx_subl" : undefined;
        if (vertexOf) {
          const fields = pointFields(o, s?.t === "pt" ? s.p : NOWHERE).filter(([f]) => f !== "stat");
          record(o, objs.add("point", vertexOf === "center_c" ? vertexOf : [vertexOf, `<gg:i>${i}</gg:i>`], [ti(o.corner!)], [...fields, ["stat", 64]]), "point");
          break;
        }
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
          const amount = o.by[1] ? ti(o.by[1]) : o.amount !== undefined ? typedNumber(o.amount, (graph || degree !== 1) && o.op === "rotation") : 0;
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
        if (element === "segment" && !p.objects.some((x) => x.kind === "transform" && x.corner === o.id)) (s?.t === "line" ? [s.p, s.q] : [NOWHERE, NOWHERE]).forEach((q, i) => objs.add("point", ["vx_subl", `<gg:i>${i}</gg:i>`], [id], [...pointFields(null, q, !o.hidden).slice(0, -1), ["stat", 64]]));
        break;
      }
      case "measure": {
        // What it measures, by what that was written as: a measurement of a shape that doesn't exist right now is kept too.
        const one = o.of[0] ? { t: sortOf(o.of[0]) } : undefined;
        const par = o.of.map(ti);
        if (o.what === "dangle") {
          // Anticlockwise from the first side (dira 0) or clockwise (1), its arc in the handheld's colour for that way (ctcw green, ckws red).
          const id = value(o, ["dirangle_ppp", `<gg:dira>${o.cw ? 1 : 0}</gg:dira><gg:ckws>16646144</gg:ckws><gg:ctcw>98304</gg:ctcw>`], par);
          objs.add("circle_arc", "dirangle_ca", [id], [["alco", o.cw ? 16646144 : 98304], ["apst", 0], ["apth", 0], ["asho", o.hidden ? 0 : 1], ["lbl", ""], ["stat", 0]]);
        } else if (o.what === "angle") {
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
        // One of the page's sliders is the problem's variable of its name (Axiom reads it without listing it).
        const sliders = freeNames(o.expr).filter((n) => p.sliders?.some((sl) => sl.name === n));
        const vars: Record<string, string> = { ...Object.fromEntries(sliders.map((n) => [n, `=${n}`])), ...o.vars };
        const names = Object.keys(vars).sort();
        const onPage = names.filter((n) => !vars[n]!.startsWith("="));
        const fromProblem = names.some((n) => vars[n]!.startsWith("="));
        const text = objs.add("text", ["text_", "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0</gg:t>"], [], [
          ["chrs", chrs("1 1 2 0 0 0", typed)],
          ["deta", 1],
          ["atta", 0],
          ["x", ggNum(page(o.at).x)],
          ["y", ggNum(page(o.at).y + 2 * high)],
          ["w", ggNum(wide(o.expr))],
          ["h", ggNum(high)],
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
          `<gg:vars>${esc(list(names))}</gg:vars><gg:type>${list(names.map((n) => (vars[n]!.startsWith("=") ? 1 : 0)))}</gg:type>` +
          `<gg:iobj>${list(onPage.map((_, k) => k + 1))}</gg:iobj><gg:varl></gg:varl><gg:isgm>1</gg:isgm>`;
        // The handheld marks a Calculate that reads the problem's variables with 8192 (not one stored in a variable).
        value(o, ["calc", sub], [expr, ...onPage.map((n) => ti(vars[n]!))], fromProblem ? 8208 : 16);
        break;
      }
      case "coords":
        if (!noCoords.has(o.id)) coordinates(o);
        break;
      case "transfer":
        transfer(o);
        break;
    }
  }

  place(plane);

  // The variables the conditions read, added up in one expression: the handheld works the conditions out again as one of them changes.
  const conditioned = [...p.objects.filter((o) => ids.has(o.id)), ...(p.texts ?? [])];
  const read = new Set([...reads, ...conditioned.flatMap((o) => (o.cond ? [o.hidden ? "" : o.cond.show, o.cond.line, o.cond.fill].flatMap((src) => (src?.trim() ? freeNames(src) : [])) : []))]);
  if (read.size)
    objs.add("expression", "r_dexpr", [], [
      ["expr", toTiText([...read].sort().join("+"))],
      ["prms", ""],
      ["xtpe", 0],
      ["acol", 65536],
      ["relv", ""],
      ["lbl", ""],
      ["stat", 73744],
    ]);

  // Free texts (Actions ▸ Text). Axiom keeps a text's baseline; the card keeps its box's top-left
  // corner, the baseline being about three quarters of the box's height down (as geographer.ts reads it).
  for (const t of p.texts ?? []) {
    const q = page({ x: t.x, y: t.y + 0.74 * high });
    objs.add("text", ["text_", "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0</gg:t>"], [], [
      ["chrs", chrs("1 1 2 0 0 0", tiLabel(t.text))],
      ["deta", 1],
      ["atta", 0],
      ["x", ggNum(q.x)],
      ["y", ggNum(q.y)],
      ["w", ggNum(wide(t.text))],
      ["h", ggNum(high)],
      ["atco", 1],
      ["afon", 0],
      ["asho", 1],
      ["ldis", 0],
      ["stat", 0],
      ...conditions(t),
    ]);
  }
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The figure's separate parts, by object: each object joined to everything it shares a parent or a child with. */
function parts(objs: GeoObj[]): Map<string, Set<string>> {
  const part = new Map<string, Set<string>>();
  for (const o of objs) {
    const joined = new Set([o.id]);
    for (const r of refsOf(o)) for (const x of part.get(r) ?? []) joined.add(x);
    for (const x of joined) part.set(x, joined);
  }
  return part;
}

/** Whether an object is an angle in the page's degrees: a measured one, or a rotation's typed on the page. */
export const isAngle = (o: GeoObj) => (o.kind === "measure" && (o.what === "angle" || o.what === "dangle")) || (o.kind === "transform" && o.op === "rotation" && o.amount !== undefined);

/**
 * The Coordinates and Equations that can't go in the file. What they're on has
 * to be in the analytic window (analyticWindow), where the handheld reads and
 * writes angles in the document's Graphing Angle, not the Geometry Angle: in
 * radians for degrees, a part of the figure with an angle in it would measure 1.33 for 76°
 * and turn 90 radians for 90° (checked on a real CX II CAS). So unless the
 * two are the same (sameAngle), such a part keeps its angles and loses its coordinates.
 * What's in an opened file's own window is read there already; nothing else on that page can have them.
 */
function coordsLeftOut({ objects: objs, unit }: GeometryPage, sameAngle: boolean): Set<string> {
  const out = new Set<string>();
  if (unit) {
    const { window } = inOwnUnits(objs);
    return new Set(objs.filter((o) => o.kind === "coords" && !window.has(o.id)).map((o) => o.id));
  }
  if (sameAngle || !objs.some((o) => o.kind === "coords")) return out;
  const part = parts(objs);
  const angles = objs.filter(isAngle);
  for (const o of objs) if (o.kind === "coords" && angles.some((a) => part.get(o.id)?.has(a.id))) out.add(o.id);
  return out;
}

/**
 * The analytic window for a page: its range in cm, whether it shows, and which
 * free points belong to it. An opened file's own window stays as it was, with what was in it. On the handheld only what's in the analytic window
 * has coordinates or an equation: the points it's built on are points of the
 * window's axes, and nothing is drawn between one of those and a point of the
 * page. So a part of the figure with coordinates goes in the window, which
 * grows to hold what they're on. So does a part wholly inside it, which is
 * grey under the window otherwise, unless something's measured or turned
 * there: the window has its own units (4 u for 4 cm) and angles. Coordinates
 * on a page with no window (Axiom's own axes run right across it) get one
 * that fills the screen. All checked on a real CX II CAS.
 */
function analyticWindow(p: GeometryPage, shapes: Map<string, Shape>, region: Region, noCoords: Set<string>): { frame: Frame; shown: boolean; inWindow: Set<string> } {
  if (p.unit) {
    const w = p.window ?? { xmin: -10, xmax: 10, ymin: -20 / 3, ymax: 20 / 3 };
    const frame = { umin: w.xmin / p.unit.x, umax: w.xmax / p.unit.x, vmin: w.ymin / p.unit.y, vmax: w.ymax / p.unit.y };
    return { frame, shown: Boolean(p.analytic), inWindow: new Set(inOwnUnits(p.objects).window.keys()) };
  }
  const labelled = p.objects.filter((o) => o.kind === "coords" && !o.hidden && !noCoords.has(o.id));
  const shown = Boolean(p.analytic || p.axes || labelled.length);
  const frame = { ...FRAME };
  const inWindow = new Set<string>();
  if (!shown) return { frame, shown, inWindow };
  if (!p.analytic) {
    const v = p.view ?? VIEW;
    const [w, h] = [v.w / 2 + 1, (v.w * ASPECT * region.h) / region.w / 2 + 1];
    Object.assign(frame, { umin: Math.min(-1, v.x - w), umax: Math.max(1, v.x + w), vmin: Math.min(-1, v.y - h), vmax: Math.max(1, v.y + h) });
  }
  for (const o of labelled) {
    const s = o.kind === "coords" ? shapes.get(o.of) : undefined;
    const r = s?.t === "circle" ? s.r : 0;
    for (const q of s?.t === "pt" ? [s.p] : s?.t === "circle" ? [s.c] : s?.t === "line" ? [s.p, s.q] : []) {
      frame.umin = Math.min(frame.umin, Math.floor(q.x - r));
      frame.umax = Math.max(frame.umax, Math.ceil(q.x + r));
      frame.vmin = Math.min(frame.vmin, Math.floor(q.y - r));
      frame.vmax = Math.max(frame.vmax, Math.ceil(q.y + r));
    }
  }
  for (const ids of new Set(parts(p.objects).values())) {
    const measured = p.objects.some((o) => ids.has(o.id) && (isAngle(o) || o.kind === "measure" || o.kind === "calc"));
    const pts = p.objects.filter((o) => o.kind === "point" && ids.has(o.id)) as Extract<GeoObj, { kind: "point" }>[];
    if (labelled.some((o) => ids.has(o.id)) || (!measured && pts.every((q) => q.x >= frame.umin && q.x <= frame.umax && q.y >= frame.vmin && q.y <= frame.vmax))) for (const q of pts) inWindow.add(q.id);
  }
  return { frame, shown, inWindow };
}

/**
 * The analytic window and what's drawn with it, as a new plane Geometry page
 * has them: the axes system (fsmo 1), the two axes and their names, the grid,
 * the four end values and the two tick numbers (the handheld writes their
 * text itself). One unit is a centimetre, so coordinates read as on Axiom,
 * unless an opened file has its own (p.unit).
 */
function writeAxes(objs: GgObjects, p: GeometryPage, frame: Frame, shown: boolean): number {
  const w = frame.umax - frame.umin;
  const h = frame.vmax - frame.vmin;
  const units = p.unit ?? { x: 1, y: 1 };
  const range = { umin: frame.umin * units.x, umax: frame.umax * units.x, vmin: frame.vmin * units.y, vmax: frame.vmax * units.y };
  const { fixed } = (p.unit && p.window) || {};
  const [xscl, yscl] = p.unit && p.window ? [p.window.xscl, p.window.yscl] : [1, 1];
  const sys = objs.add("axes_system", "axes", [], [
    ["umin", ggNum(range.umin)],
    ["umax", ggNum(range.umax)],
    ["vmin", ggNum(range.vmin)],
    ["vmax", ggNum(range.vmax)],
    ["srfx", ggNum(ORIGIN.x + frame.umin)],
    ["srfy", ggNum(ORIGIN.y + frame.vmin)],
    ["srfw", ggNum(w)],
    ["srfh", ggNum(h)],
    ["fsmo", 1],
    ["timu", fixed?.x ? 1 : 0],
    ["timv", fixed?.y ? 1 : 0],
    ["tivu", ggNum(fixed?.x ? xscl : -1)],
    ["tivv", ggNum(fixed?.y ? yscl : -1)],
    ["acol", 0],
    ["apth", 1],
    ["asho", 1],
    // Axes right across the page have no end values, as Axiom draws them.
    ["aalh", (p.unit ? !p.hideEndValues : p.analytic) ? 0 : 1],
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
  const grid = shown && (p.grid || p.gsettings?.grid) ? 1 : 0;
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
  number("axisval", 0, range.umax);
  number("axisval", 1, range.umin);
  number("axisval", 2, range.vmax);
  number("axisval", 3, range.vmin);
  number("axistic", 0, xscl, "<gg:eh></gg:eh>");
  number("axistic", 1, yscl, "<gg:eh></gg:eh>");
  return sys;
}

/** Axiom shows view.w across the page's region and the handheld 32 / rscl across the screen: the rscl that shows the same. */
const zoomOf = (p: GeometryPage, region: Region) => (32 * region.w) / (p.view && p.view.w > 0 ? p.view.w : p.view ? 32 * region.w : VIEW.w);

/**
 * The card around the figure. The top-left corner of the app's region is the
 * page point (vpx, vpy) and rscl its zoom, any number: 1 shows 32 cm across
 * the whole screen, 2 shows 16, 0.5 shows 64, and a region of a Page Layout
 * shows its share of that at the same scale (checked on a real CX II CAS).
 * scle stays 1: anything else makes the handheld show the page at 2 whatever
 * rscl says. mode 0 shows the analytic window, 2 hides it. View ▸ Hide Scale
 * is the scale tool's vis.
 */
function card(objs: GgObjects, p: GeometryPage, region: Region, analytic: boolean): string {
  const v = p.view ?? VIEW;
  const zoom = zoomOf(p, region);
  const w = (32 / zoom) * region.w;
  const h = ((32 * ASPECT) / zoom) * region.h;
  const vpx = ORIGIN.x + v.x - w / 2;
  const vpy = ORIGIN.y + v.y + h / 2;
  const fig =
    `<gg:fig><gg:ver>10</gg:ver>${objs.xml()}${figureTools(!p.hideScale)}<gg:anim>0</gg:anim><gg:w>100</gg:w><gg:h>100</gg:h>` +
    `<gg:vpx>${ggNum(vpx)}</gg:vpx><gg:vpy>${ggNum(vpy)}</gg:vpy><gg:geos>1</gg:geos><gg:geou>cm</gg:geou><gg:mode>${analytic ? 0 : 2}</gg:mode>` +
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
    `${fig}${(p.sliders ?? []).map(sliderXml).join("")}${editors}</wdgt></card>`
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

/** The object an image (of an image …) was first made from, and the map from its place to the image's (turns: what a turn read off the page is in). */
function original(all: GeoObj[], id: string, shapes: Map<string, Shape>, turns?: AngleUnit): { of: GeoObj; carry: (p: Pt) => Pt } | undefined {
  const maps: ((p: Pt) => Pt)[] = [];
  let o = all.find((x) => x.id === id);
  while (o?.kind === "transform") {
    const m = mapping(o, shapes, turns);
    if (!m) return undefined;
    maps.push(m.map);
    const of: string = o.of;
    o = all.find((x) => x.id === of);
  }
  return o && { of: o, carry: (p) => maps.reduceRight((q, f) => f(q), p) };
}

/**
 * How many of the handheld's steps along a line Axiom's one is. Both start at
 * the same point and go the same way, but on a line built another way than
 * through two points (a perpendicular, a bisector, a tangent) the handheld's
 * step is 1 cm; an image's is its original's, moved with it (checked on a real
 * CX II CAS).
 */
function lineUnit(all: GeoObj[], id: string, shapes: Map<string, Shape>, turns?: AngleUnit): number {
  const of = original(all, id, shapes, turns)?.of;
  const s = of && !["segment", "line", "ray", "vector"].includes(of.kind) ? shapes.get(of.id) : undefined;
  return s?.t === "line" ? Math.hypot(s.q.x - s.p.x, s.q.y - s.p.y) || 1 : 1;
}

/** A side of a polygon and a fraction of it, as the handheld counts them: a regular polygon's clockwise from its first vertex (checked on a real CX II CAS), Axiom's the other way. */
function sideOf(all: GeoObj[], id: string, t: number, shapes: Map<string, Shape>, turns?: AngleUnit): number {
  const of = original(all, id, shapes, turns)?.of;
  return of?.kind === "regpoly" ? of.n - t : t;
}

/**
 * Where a point is on a conic, as the handheld keeps it: t of the conic's
 * rational form, about its own centre and axes. An ellipse is
 * a(1 − t²)/(1 + t²), −2bt/(1 + t²) with its x axis from the first focus to the
 * second; a hyperbola a(1 + t²)/(1 − t²), −2bt/(1 − t²); a parabola t² away from
 * the directrix and 2√f·t along it, to the left facing away (f from vertex to
 * focus). One through five points counts from the first of them instead. An
 * image has its own t, from its own foci or points. All checked on a real CX II CAS.
 */
function onConic(all: GeoObj[], id: string, at: Pt, shapes: Map<string, Shape>, turns?: AngleUnit): number | undefined {
  const root = original(all, id, shapes, turns);
  if (root?.of.kind !== "conic") return undefined;
  const pts = root.of.of.flatMap((x) => {
    const s = shapes.get(x);
    return s?.t === "pt" ? [root.carry(s.p)] : s?.t === "line" ? [root.carry(s.p), root.carry(s.q)] : [];
  });
  const [f, g, h] = pts;
  if (!f || !g || !h) return undefined;
  const span = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y);
  const first = root.of.type === "five" ? f : undefined;
  let k: { kind: string; o: Pt; a: number; b: number; angle: number } | undefined;
  if (first) {
    const c = conicOfFive(pts);
    if (c?.kind === "parabola") k = { kind: c.kind, o: { x: c.vertex[0], y: c.vertex[1] }, a: Math.abs(c.p), b: 0, angle: c.p < 0 ? c.angle + Math.PI : c.angle };
    else if (c) k = { kind: c.kind === "circle" ? "ellipse" : c.kind, o: { x: c.centre[0], y: c.centre[1] }, ...(c.kind === "circle" ? { a: c.r, b: c.r, angle: 0 } : { a: c.a, b: c.b, angle: c.angle }) };
  } else if (root.of.type === "parabola") {
    const u = ((f.x - g.x) * (h.x - g.x) + (f.y - g.y) * (h.y - g.y)) / span(g, h) ** 2;
    const foot = { x: g.x + u * (h.x - g.x), y: g.y + u * (h.y - g.y) };
    k = { kind: "parabola", o: { x: (f.x + foot.x) / 2, y: (f.y + foot.y) / 2 }, a: span(f, foot) / 2, b: 0, angle: Math.atan2(f.y - foot.y, f.x - foot.x) };
  } else {
    const c = span(f, g) / 2;
    const a = Math.abs(root.of.type === "ellipse" ? span(h, f) + span(h, g) : span(h, f) - span(h, g)) / 2;
    k = { kind: root.of.type, o: { x: (f.x + g.x) / 2, y: (f.y + g.y) / 2 }, a, b: Math.sqrt(Math.abs(a * a - c * c)), angle: Math.atan2(g.y - f.y, g.x - f.x) };
  }
  if (!k || !(k.a > 0)) return undefined;
  const { kind, o, a, b, angle } = k;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  /** The point's own number: how far along a parabola, or the angle round an ellipse (a hyperbola's by its secant and tangent). */
  const place = (p: Pt) => {
    const [u, v] = [(p.x - o.x) * cos + (p.y - o.y) * sin, (p.y - o.y) * cos - (p.x - o.x) * sin];
    if (kind === "parabola") return v;
    return kind === "ellipse" ? Math.atan2(v / b, u / a) : Math.atan2(((v / b) * a) / u, a / u);
  };
  if (kind === "parabola") return (place(at) - (first ? place(first) : 0)) / (2 * Math.sqrt(a));
  const [p1, q1] = [(first ? place(first) : 0) / 2, place(at) / 2];
  // tan((p1 − q1)) on an ellipse; on a hyperbola (tan p1 − tan q1)/(1 − tan p1 tan q1).
  const [top, foot] = [Math.sin(p1 - q1), kind === "ellipse" ? Math.cos(p1 - q1) : Math.cos(p1 + q1)];
  // The far vertex is t without end: a million is within a ten-thousandth of a millimetre.
  return Math.abs(foot) * 1e6 < Math.abs(top) ? 1e6 * Math.sign(top * foot || 1) : top / foot;
}

/**
 * Where a Point On sits, as the handheld keeps it: along a line, a fraction
 * from its first point to its second (lineUnit's steps on one with no two
 * points); on a circle, an angle (radians) anticlockwise, from the through
 * point for a circle drawn through one and from the right otherwise; on a
 * polygon, the side's number plus the fraction along it; on an arc, a fraction
 * from its first point to its last; on a conic, onConic's t; on a locus, where
 * its driver is on its own object. Undefined on what the handheld has no such
 * point for (a locus's image that lociOfImages couldn't make a locus).
 */
export function pointOnParam(all: GeoObj[], o: Extract<GeoObj, { kind: "pointon" }>, shapes: Map<string, Shape>, turns?: AngleUnit): number | undefined {
  const on = shapes.get(o.on);
  if (on?.t === "line") return o.t * lineUnit(all, o.on, shapes, turns);
  if (on?.t === "circle") {
    const c = all.find((x) => x.id === o.on);
    const through = c?.kind === "circle" && c.through ? shapes.get(c.through) : undefined;
    const from = through?.t === "pt" ? Math.atan2(through.p.y - on.c.y, through.p.x - on.c.x) : 0;
    const t = o.t - from;
    return ((t % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  }
  if (on?.t === "poly") {
    const pts = on.pts;
    const sides = pts.map((a, i) => Math.hypot(pts[(i + 1) % pts.length]!.x - a.x, pts[(i + 1) % pts.length]!.y - a.y));
    const total = sides.reduce((a, b) => a + b, 0);
    let left = total * Math.max(0, Math.min(1, o.t));
    for (let i = 0; i < sides.length; i++) {
      if (left <= sides[i]! || i === sides.length - 1) return sideOf(all, o.on, i + (sides[i]! > 0 ? Math.min(1, left / sides[i]!) : 0), shapes, turns);
      left -= sides[i]!;
    }
  }
  if (on?.t === "curve") {
    const curve = all.find((x) => x.id === o.on);
    if (curve?.kind === "locus") {
      // Where the driver is for this point (settled made it so).
      const driver = all.find((x) => x.id === curve.driver);
      return driver?.kind === "pointon" ? pointOnParam(all, { ...driver, t: o.t }, shapes, turns) : undefined;
    }
    if (original(all, o.on, shapes, turns)?.of.kind === "arc") return o.t;
    const at = pointAt(on, o.t);
    return at && onConic(all, o.on, at, shapes, turns);
  }
  return undefined;
}
