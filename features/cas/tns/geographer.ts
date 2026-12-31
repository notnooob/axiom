// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * TI.GeoGrapher, the handheld's Graphs & Geometry card, read into Axiom's own
 * models: a Geometry page (objects in cm) or a Graphs page (functions, the
 * window, and a construction over the graph in its coordinates).
 *
 * The card's <gg:objs> lists objects in the order they were made, each with
 * an id, its parents' ids (par), an empty element naming how it was built
 * (point_ a free point, seg_pp a segment through two points, pton_pol a
 * point on a polygon …) and its attributes. Positions (x, y) are page
 * centimetres, y up; the axes_system's window maps them to graph
 * coordinates: the visible surface (srfx, srfy, srfw, srfh) shows
 * umin…umax across and vmin…vmax up.
 *
 * Objects built in ways Axiom has no match for are counted in `lost`, so
 * the student is told; labels, tick numbers and other decoration are not.
 */
import { coordsFrom, hangAt, hangBase, meet, placeOn, planeFigures, refsOf, resolve, windowUnits, nextLabel, nextId, type GeoAttrs, type GeoCond, type GeoObj, type Pt, type Shape, type TransformOp } from "../geometry/model";
import { numberColour, solutionColour } from "../graphs/colours";
import type { AxisPart } from "../graphs/targets";
import { autoScale, windowInput, type GraphWindow, type Mark } from "../graphs/model";
import { DE_DEFAULTS, PLANE_VIEW, type CustomPlot, type DESettings, type GraphDE, type GraphFunction, type GraphSequence, type GraphsPage, type RelationOp, type Slider } from "../state/document";
import { fromTiChars, fromTiText } from "./ti-text";
import { planeOrigin, TEXT_H, textWidth } from "./geographer-write";
import { angleOf, HELPER_COLOUR, pointOnParam } from "./geometry-write";
import { read3d, type Read3d, unshaded } from "./graph3d";
import { readMarks } from "./marks";

/** One object of <gg:objs>: its element name and its children's text by name. */
export type RawObj = { type: string; fields: Record<string, string> };

export type GeoGrapherPage = Read3d & {
  /** Graphs when it has graphs or shows its axes; else plane Geometry. */
  app: "graphs" | "geometry";
  window: GraphWindow;
  axes: boolean;
  /** Geometry: its axes run right across the page rather than being its analytic window. */
  pageAxes?: boolean;
  /** Geometry: the analytic window's units in a centimetre, across and up, when it isn't Axiom's own (1 cm units) and is shown, holds something or has a range of its own. */
  unit?: Pt;
  grid: boolean;
  /** In graph coordinates on a Graphs page, cm on a Geometry page. */
  objects: GeoObj[];
  /** The graphed functions of x, in order, as typed (f1 …), with their Attributes when they differ from Axiom's own. */
  /** cond: Set Conditions' expressions, as typed. */
  functions: { n?: number; text: string; hidden?: boolean; attrs?: GraphFunction["attrs"]; cond?: GeoCond }[];
  /** Graphs: relations (rel1: y>x−3), parametric and polar curves, and scatter plots of two lists. */
  relations: { n: number; text: string; op: RelationOp; hidden?: boolean; colour?: string; cond?: GeoCond }[];
  parametrics: { n: number; x: string; y: string; tmin: number; tmax: number; tstep: number; polar?: boolean; hidden?: boolean; colour?: string; cond?: GeoCond }[];
  scatters: { n: number; x: string; y: string; hidden?: boolean }[];
  /** Sequences (u1 …): the term, the initial terms as typed and their values, and the n range and step. */
  sequences: Omit<GraphSequence, "row" | "depth">[];
  /** Custom plots (p1 …) of one sequence's terms against another's. */
  customPlots: CustomPlot[];
  /** The labels hidden or deleted on their own, their graphs shown, as the page keeps them (label:f1, label:u1, label:p1). */
  hiddenLabels: string[];
  /** The labels' own Set Conditions, by the same names. */
  labelConds: Record<string, GeoCond>;
  /** The axes', their names' and their numbers' Set Conditions. */
  axisConds: NonNullable<GraphsPage["axisConds"]>;
  /** How many graphs each function giving a list has, by its number. */
  families: Record<number, number>;
  /** What Analyze Graph found and left marked. */
  marks: Mark[];
  /** Differential equations (d1 …), and their settings where they aren't Axiom's own defaults. */
  des: Omit<GraphDE, "row">[];
  deSettings?: DESettings;
  /** A shown grid drawn as lines rather than dots. */
  gridLines: boolean;
  /** View ▸ Hide Axes End Values (the axes system's aalh 1). */
  hideEndValues?: boolean;
  /** Free texts on the page, where they sit; plane: on a Graphs page's plane, in cm. */
  texts: { x: number; y: number; text: string; plane?: true; cond?: GeoCond }[];
  /** Geometry: what's in view (cm). */
  view: { x: number; y: number; w: number };
  /** Graphs: its plane, with the analytic window's frame, when it's in its Plane Geometry view or has something on it; hideAnalytic: that view, with the window hidden or showing. */
  plane?: GraphsPage["plane"];
  hideAnalytic?: boolean;
  /** Objects that couldn't be brought across. */
  lost: number;
  /** Parts of the page's differential equations that came across but aren't shown (readSystem). */
  unshown: number;
};

/** TI writes − (U+2212) for a minus sign in numbers and expressions. */
const minus = (s: string) => s.replace(/−/g, "-");
/** A number as the card writes it: − for minus, and its own E for a power of ten (−1E+6 for −1000000; checked on a real CX II CAS). */
const num = (s: string | undefined) => (s === undefined ? NaN : Number(minus(s).replace(/\uF000/g, "E")));

/**
 * The child that names how an object was built: the first after its id and
 * parents. It may hold a value (pton_g: where on the graph, ×100000).
 */
function ctorOf(o: RawObj): string {
  for (const k of Object.keys(o.fields)) if (k !== "id" && k !== "par") return k;
  return "";
}

/** A text's characters: six numbers of formatting, then the text, in Axiom's characters (TI's own ℯ, 𝑖 …). */
const chrsText = (chrs: string) => fromTiChars(chrs.replace(/^(?:\S+(?: |$)){6}/, ""));

const VAR = /^[A-Za-z][A-Za-z0-9_]*$/;
const SLIDER_NAME = /^\p{L}[\p{L}\p{N}_]*$/u;

/** onLost: told of each object left out (for checking a file by hand). degree: what a degree is in the file's Graphing Angle, which a Graphs page turns by (1, or π/180 in radians); geo: in its Geometry Angle. */
export function readGeoGrapher(raw: RawObj[], onLost?: (o: RawObj) => void, degree = 1, geo = 1): GeoGrapherPage {
  const axesSys = raw.find((o) => o.type === "axes_system");
  const f = axesSys?.fields ?? {};
  const [umin, umax, vmin, vmax] = [num(f.umin), num(f.umax), num(f.vmin), num(f.vmax)];
  const [srfx, srfy, srfw, srfh] = [num(f.srfx), num(f.srfy), num(f.srfw), num(f.srfh)];
  const ok = [umin, umax, vmin, vmax, srfx, srfy, srfw, srfh].every(Number.isFinite) && srfw > 0 && srfh > 0 && umax > umin && vmax > vmin;
  const window: GraphWindow = ok ? readWindow(raw, f, umin, umax, vmin, vmax) : { xmin: -10, xmax: 10, ymin: -20 / 3, ymax: 20 / 3, xscl: 1, yscl: 1 };
  // Page cm → graph units, and where the origin sits on the page.
  const kx = ok ? (umax - umin) / srfw : 1;
  const ky = ok ? (vmax - vmin) / srfh : 1;
  const x0 = ok ? srfx - umin / kx : 50;
  const y0 = ok ? srfy - vmin / ky : 50;

  const shown = (o: RawObj) => o.fields.asho !== "0";
  // Axes their Show When hides are written as hidden, as a graph is.
  const axisShown = raw.some((o) => o.type === "axis" && shown(o)) && (!axesSys || shown(axesSys) || Boolean(axesSys.fields.lhf?.trim()));
  const graphs = raw.filter((o) => o.type.startsWith("graph") || o.type === "scatter_plot");
  // The axes system's fsmo is 1 on a plane Geometry page (its axes, when shown, are the
  // analytic window) and 0 on Graphs; a file without it is Graphs if it graphs anything.
  const app = f.fsmo !== undefined ? (f.fsmo === "1" && !graphs.length ? "geometry" : "graphs") : graphs.length || axisShown ? "graphs" : "geometry";
  const byId = new Map<string, RawObj>();
  for (const o of raw) if (o.fields.id) byId.set(o.fields.id, o);
  // What's in a Geometry page's analytic window stands on points of its axes, and is in the window's
  // units, its lengths and directions too, as on a Graphs page (checked on a real CX II CAS). One of 1 cm units is Axiom's own (geometry-write.ts), read as cm.
  const inWindow = new Set<string>();
  if (app === "geometry" && Math.abs(kx - 1) + Math.abs(ky - 1) > 1e-9) {
    const typeOf = new Map(raw.map((o) => [o.fields.id, o.type]));
    for (const o of raw)
      if (o.fields.id && o.type !== "label" && o.type !== "text" && (o.fields["pton_axes.x"] !== undefined || (o.fields.par ?? "").split(/\s+/).some((x) => inWindow.has(x) && typeOf.get(x) !== "number"))) inWindow.add(o.fields.id);
  }
  // A Graphs page has a plane as well as its graph, and what stands on free points of the page rather than points
  // of the axes is on that, in cm, wherever the graph is moved to (checked on a real CX II CAS).
  const onPlane = new Set<string>();
  if (app === "graphs") {
    for (const o of raw)
      if (o.fields.id && o.type !== "label" && o.type !== "text" && (o.fields.point_ !== undefined || (o.fields.par ?? "").split(/\s+/).some((x) => onPlane.has(x) && byId.get(x)?.type !== "number"))) onPlane.add(o.fields.id);
  }
  /** The axes themselves, which a text on the graph hangs on. */
  const axesId = axesSys?.fields.id;
  const onAxes = (o: RawObj) => axesId !== undefined && (o.fields.par ?? "").split(/\s+/).includes(axesId);
  /** A text's place is on the plane when it's free of the axes, unless it's a value of the graph's. */
  const inPlane = (o: RawObj): boolean => {
    if (app !== "graphs") return false;
    if (o.type === "label") return onPlane.has((o.fields.par ?? "").trim().split(/\s+/)[0] ?? "");
    if (o.type !== "text") return onPlane.has(o.fields.id ?? "");
    const of = byId.get((o.fields.par ?? "").trim().split(/\s+/)[0] ?? "");
    return of && of.fields.id !== axesId ? !onAxes(o) && (onPlane.has(of.fields.id!) || of.fields.calc !== undefined) : !onAxes(o);
  };
  // A Graphs page's construction is in graph coordinates; a Geometry page's in cm about the origin.
  const at = (o: RawObj): Pt | null => {
    if (inPlane(o)) {
      const [x, y] = [num(o.fields.x), num(o.fields.y)];
      return Number.isFinite(x) && Number.isFinite(y) ? { x: x - planeOrigin.x, y: y - planeOrigin.y } : null;
    }
    const graph = app === "graphs" || inWindow.has(o.fields.id ?? "");
    // A point of the axes says where it is on them, in full.
    const on = graph ? { x: num(o.fields["pton_axes.x"]), y: num(o.fields["pton_axes.y"]) } : null;
    if (on && Number.isFinite(on.x) && Number.isFinite(on.y)) return on;
    const x = num(o.fields.x);
    const y = num(o.fields.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return graph ? { x: (x - x0) * kx, y: (y - y0) * ky } : { x: x - x0, y: y - y0 };
  };

  /** The card's own settings (mode, vpx, vpy, scle, rscl), passed as a "fig" object after the others. */
  const fig = raw.find((o) => o.type === "fig")?.fields ?? {};
  // A name shown beside an object is a label object of its own (lbl_p for a point); a
  // measurement's value is a text whose parent it is.
  const labels = new Map<string, string>();
  /** Each label's own place (its top-left corner), where the handheld draws it beside its point. */
  const labelPlace = new Map<string, RawObj>();
  const textOf = new Map<string, RawObj>();
  for (const o of raw) {
    const par0 = (o.fields.par ?? "").trim().split(/\s+/)[0] ?? "";
    if (o.type === "label" && ctorOf(o) !== "lbl_a" && shown(o) && par0) {
      labels.set(par0, chrsText(o.fields.chrs ?? "").trim());
      labelPlace.set(par0, o);
    }
    if (o.type === "text" && par0 && !textOf.has(par0)) textOf.set(par0, o);
  }
  /** A step on the page (cm) in the construction's units. A radius, a direction or a width in the file is in those units already: a circle on a graph measures its r in them, and is drawn an ellipse where they differ across and up (checked on a real CX II CAS). */
  const vec = (dx: number, dy: number, o: RawObj): Pt => (app === "graphs" && !inPlane(o) ? { x: dx * across.x, y: dy * across.y } : { x: dx, y: dy });
  /** On a page whose analytic window is hidden the graph's words aren't drawn: their boxes are as wide as Graphing draws them, over all of the page. */
  const rscl = num(fig.rscl) > 0 ? num(fig.rscl) : 1;
  const [vpx, vpy] = [num(fig.vpx), num(fig.vpy)];
  const hiddenWindow = f.fsmo === "1" && fig.mode === "2";
  const across = hiddenWindow ? { x: ((umax - umin) * rscl) / 32, y: ((vmax - vmin) * rscl * 3) / 64 } : { x: kx, y: ky };
  /** A text's width (cm): on a page zoomed in it's that much smaller, as its height h says (Axiom's own once weren't). */
  const widthOf = (words: string, h: number) => textWidth(words) / (Math.abs(h * rscl - TEXT_H) < 0.01 ? rscl : 1);
  /**
   * Where a value's text box sits, as a measurement's `at` (its middle, near its foot).
   * The handheld anchors the box by its top-left corner and measures its width again
   * each time it saves, so the middle is taken with the width the writer gives the same
   * text: a page sent to the handheld and back keeps its values where they were.
   */
  const boxAt = (t: RawObj): Pt | null => {
    const tl = at(t);
    const words = (t.fields.chrs ?? "").replace(/^(?:\S+\s+){6}/, "").trim();
    const h = num(t.fields.h);
    const w = words ? widthOf(words, h) : num(t.fields.w);
    if (!tl || !Number.isFinite(w) || !Number.isFinite(h)) return null;
    const d = vec(w / 2, -h, t);
    return { x: tl.x + d.x, y: tl.y + d.y };
  };

  const objects: GeoObj[] = [];
  /** TI id → Axiom id, for objects that became one. */
  const ids = new Map<string, string>();
  /** TI's sequences (where a line meets a circle): their two parents. */
  const seqs = new Map<string, [string, string]>();
  /** Numbers (typed values, measurements) by TI id, for a circle's radius. */
  const numbers = new Map<string, number>();
  const coordsDone = new Set<string>();
  /** The text showing a measurement or an object's coordinates or equation, by the Axiom id of those. */
  const wordsOf = new Map<string, RawObj>();
  let lost = 0;
  const lose = (o: RawObj) => {
    lost++;
    onLost?.(o);
  };
  let shapes: Map<string, Shape> | null = null;
  /** What the page's angles are in, which a turn by a number read off it is by. */
  const angles = app === "graphs" ? { angle: angleOf(degree), geoAngle: angleOf(geo) } : { angle: angleOf(geo), graphAngle: angleOf(degree) };
  const shape = (id: string) => (shapes ??= resolve(objects, angles)).get(id);
  const add = (o: GeoObj, ti: string, src: RawObj) => {
    const attrs = geoAttrs(src);
    const label = labels.get(ti);
    const cond = conditions(src) ?? conditions(textOf.get(ti));
    // asho 0 on an object with a Show When is what that made it as the file was saved, not Hide/Show.
    const obj = { ...o, ...(shown(src) || cond?.show ? {} : { hidden: true }), ...(attrs ? { attrs } : {}), ...(label ? { label } : {}), ...(cond ? { cond } : {}) } as GeoObj;
    if (attrs?.colour === HELPER_COLOUR) {
      const { colour: _colour, ...rest } = attrs;
      if (Object.keys(rest).length) obj.attrs = rest;
      else delete obj.attrs;
      if (obj.hidden && !label && !cond) helpers.add(obj.id);
    }
    // Words on the plane, unlike those measured from the Graphing view, don't hang on the axes.
    const words = obj.kind === "measure" || obj.kind === "calc" || obj.kind === "coords" ? textOf.get(ti) : undefined;
    if (words && obj.kind === "measure" && !obj.at) wordsOf.set(obj.id, words);
    if (words ? inPlane(words) && !onAxes(words) : obj.kind === "point" && onPlane.has(ti)) obj.plane = true;
    objects.push(obj);
    if (obj.kind === "point" && inWindow.has(ti)) windowPoints.add(obj.id);
    ids.set(ti, obj.id);
    shapes = null;
  };
  /** The hidden objects Axiom's own export put in for the handheld, by Axiom id. */
  const helpers = new Set<string>();
  /** The points of the analytic window, by Axiom id: in its units until everything's read. */
  const windowPoints = new Set<string>();
  /** A hidden point Axiom needs where TI keeps a direction or a size instead (line_p's direction, rect_pp's width). */
  const helperAt = (q: Pt, ti: string) => {
    const h = nextId(objects, "point");
    if (inWindow.has(ti)) windowPoints.add(h);
    objects.push({ id: h, kind: "point", x: q.x, y: q.y, hidden: true, ...(onPlane.has(ti) ? { plane: true as const } : {}) });
    shapes = null;
    return h;
  };
  /** The two points a segment, line, ray or vector was drawn through. */
  const ends = (aid: string | undefined): [string, string] | null => {
    const s = objects.find((x) => x.id === aid);
    return s && (s.kind === "segment" || s.kind === "line" || s.kind === "ray" || s.kind === "vector") ? [s.a, s.b] : null;
  };
  /** Set Conditions' expressions on an object: Show When (lhf), its line's and its fill's colour numbers (dlc, dfc). */
  const conditions = (src: RawObj | undefined): GeoCond | undefined => {
    const [show, line, fill] = ["lhf", "dlc", "dfc"].map((k) => fromTiText(src?.fields[k] ?? "").trim());
    return show || line || fill ? { ...(show ? { show } : {}), ...(line ? { line } : {}), ...(fill ? { fill } : {}) } : undefined;
  };
  /** The value a number on the page is, by its TI id: a measurement or a Calculate, or for one typed there a hidden Calculate of it. */
  const valueOf = (n: string): string | undefined => {
    const known = ids.get(n);
    if (known) return known;
    const [v, src] = [numbers.get(n), byId.get(n)];
    if (v === undefined || src?.type !== "number") return undefined;
    const typed = { id: id("calc"), kind: "calc" as const, expr: String(v), vars: {}, at: { x: 0, y: 0 } };
    objects.push({ ...typed, hidden: true });
    ids.set(n, typed.id);
    shapes = null;
    return typed.id;
  };
  /** Transformed images by TI id (for the vertices TI makes on them), and the vertices of shapes TI builds whole. */
  const images = new Map<string, Extract<GeoObj, { kind: "transform" }>>();
  const vertices = new Map<string, (string | undefined)[]>();
  // The file's own point names are kept, so an unnamed point made before A doesn't take A.
  const NAME = /^[A-Z]\d*$/;
  const reserved = new Set(raw.filter((o) => o.type === "point").map((o) => (o.fields.lbl ?? "").trim()).filter((l) => NAME.test(l)));
  const pointName = (lbl: string | undefined) => {
    const l = (lbl ?? "").trim();
    if (NAME.test(l) && !objects.some((o) => o.id === l)) return l;
    // nextLabel skips names in use; the reserved ones count as in use.
    return nextLabel([...objects, ...[...reserved].map((r) => ({ id: r, kind: "point" as const, x: 0, y: 0 }))]);
  };
  const id = (kind: GeoObj["kind"]) => nextId(objects, kind);

  const functions: GeoGrapherPage["functions"] = [];
  const relations: GeoGrapherPage["relations"] = [];
  const parametrics: GeoGrapherPage["parametrics"] = [];
  const scatters: GeoGrapherPage["scatters"] = [];
  const sequences: GeoGrapherPage["sequences"] = [];
  const customPlots: CustomPlot[] = [];
  const hiddenLabels: string[] = [];
  const labelConds: Record<string, GeoCond> = {};
  // The axes' own Set Conditions: on the axes system, on each axis' label, and on each number's text.
  const axisConds: GeoGrapherPage["axisConds"] = {};
  const axisCond = (part: AxisPart, o: RawObj | undefined) => {
    const cond = conditions(o);
    if (cond) axisConds[part] = cond;
  };
  const numberWords = (of: RawObj | undefined, type: string) => of && raw.find((o) => o.type === type && o.fields.par?.trim() === of.fields.id);
  axisCond("axes", raw.find((o) => o.type === "axes_system"));
  for (const [axis, part] of [["xaxis", "axis:x"], ["yaxis", "axis:y"]] as const) axisCond(part, numberWords(raw.find((o) => o.type === "axis" && ctorOf(o) === axis), "label"));
  (["axis:xmax", "axis:xmin", "axis:ymax", "axis:ymin"] as const).forEach((part, ty) => axisCond(part, numberWords(raw.find((o) => o.fields["axisval.ty"] === String(ty)), "text")));
  (["axis:xscl", "axis:yscl"] as const).forEach((part, ty) => axisCond(part, numberWords(raw.find((o) => o.fields["axistic.ty"] === String(ty)), "text")));
  const families: Record<number, number> = {};
  /**
   * A shown graph whose label isn't: one hidden is kept with asho 0, one deleted isn't in the file (both checked on
   * a real CX II CAS). its: a field the handheld always writes on a kind of curve Axiom once wrote with no label: a
   * file straight from then has neither, and hid nothing.
   */
  const checkLabel = (o: RawObj, name: string | undefined, its?: string) => {
    const id = o.fields.id ?? "";
    if (its && o.fields[its] === undefined && !raw.some((l) => l.type === "label" && l.fields.par?.trim() === id)) return;
    const cond = conditions(raw.find((l) => l.type === "label" && l.fields.par?.trim() === id));
    if (name && cond) labelConds[`label:${name}`] = cond;
    // One its own Show When hides is written as hidden (checked on a real CX II CAS).
    if (name && shown(o) && !labels.has(id) && !cond?.show) hiddenLabels.push(`label:${name}`);
  };
  /** A graph's Set Conditions, and whether it's hidden: not by Show When, which writes it as hidden while it's false (checked on a real CX II CAS). */
  const conditioned = (o: RawObj) => {
    const cond = conditions(o);
    return { ...(shown(o) || cond?.show ? {} : { hidden: true as const }), ...(cond ? { cond } : {}) };
  };
  const { marks, taken } = readMarks(raw, at);
  const texts: GeoGrapherPage["texts"] = [];

  for (const o of raw) {
    const ti = o.fields.id ?? "";
    // Part of what Analyze Graph marked (marks.ts).
    if (taken.has(ti)) continue;
    const ctor = ctorOf(o);
    const par = (o.fields.par ?? "").split(/\s+/).filter(Boolean);
    const p = par.map((x) => ids.get(x));
    const all = p.every((x): x is string => x !== undefined);
    // An image (of a point, a segment, a polygon …) is filed under the kind of object it is,
    // named for how it was made, the original first.
    const op = TRANSFORMS[ctor];
    if (op) {
      transform(o, op, par, p);
      continue;
    }
    switch (o.type) {
      case "point": {
        if (ctor === "oaxes") break;
        // A sequence's initial term, drawn as a point to drag: the sequence has it.
        // So is where a differential equation's solution starts.
        if (ctor === "pton_gseq_it" || ctor === "pton_gdfq_it") break;
        // A point where a line and a circle didn't meet when the file was saved is kept at (0, 0).
        const pos = ctor === "obj_seq" && o.fields.x === "0" && o.fields.y === "0" ? null : at(o);
        const name = pointName(o.fields.lbl);
        if (ctor === "obj_seq") {
          // One of the points where a line meets a circle, or two circles meet: the one nearest
          // where the file left it, else the one the file numbers.
          const pair = seqs.get(par[0] ?? "");
          const [a, b] = pair ? pair.map((x) => ids.get(x)) : [];
          if (a && b) {
            const [sa, sb] = [shape(a), shape(b)];
            const pts = sa && sb ? meet(sa, sb) : [];
            const i = num(o.fields["obj_seq.i"]);
            let n = Number.isInteger(i) && i >= 0 ? i : 0;
            if (pos && pts.length) {
              n = 0;
              pts.forEach((q, k) => {
                if (Math.hypot(q.x - pos.x, q.y - pos.y) < Math.hypot(pts[n]!.x - pos.x, pts[n]!.y - pos.y)) n = k;
              });
            }
            add({ id: name, kind: "intersection", of: [a, b], n }, ti, o);
            break;
          }
        }
        if (!pos) {
          lose(o);
          break;
        }
        if (ctor === "midpt_s" || ctor === "midpt_pp") {
          // The midpoint of a segment, or of two points.
          const of = ctor === "midpt_s" ? ends(p[0]) : all && p.length === 2 ? ([p[0]!, p[1]!] as [string, string]) : null;
          if (of) {
            add({ id: name, kind: "midpoint", of }, ti, o);
            break;
          }
        }
        if (ctor === "point_ll" && all && p.length === 2) {
          // Where two lines (segments, rays) cross.
          add({ id: name, kind: "intersection", of: [p[0]!, p[1]!], n: 0 }, ti, o);
          break;
        }
        if (ctor === "vx_pol" || ctor === "vx_subl" || ctor === "center_c") {
          // A vertex (an end, a centre) TI makes for a shape it built whole: a rectangle's, a
          // regular polygon's, or an image's, which moves with it.
          const v = vertex(o, ctor, par[0] ?? "", name, pos);
          if (v) {
            if (v !== true) add(v, ti, o);
            break;
          }
        }
        // A point on an object: kept on it. (On a function's graph it stays where it is.) One on a
        // locus has the locus's own two points as parents first.
        const on = ctor === "pton_locp" ? p[2] : p.length === 1 ? p[0] : undefined;
        if (ctor.startsWith("pton") && all && on) {
          const s = shape(on);
          if (s && s.t !== "pt" && s.t !== "value") {
            // A path that goes over the same places twice has the point where the file has its driver.
            const driver = ctor === "pton_locp" ? objects.find((x) => x.id === p[0]) : undefined;
            const t = num(o.fields["pton_locp.t"]);
            const off = (u: number) => {
              const d = Math.abs((driver?.kind === "pointon" ? (pointOnParam(objects, { ...driver, t: u }, shapes!) ?? NaN) : NaN) - t);
              return driver?.kind === "pointon" && shape(driver.on)?.t === "circle" ? Math.min(d, 2 * Math.PI - d) : d;
            };
            add({ id: name, kind: "pointon", on, ...(placeOn(objects, on, pos, angles, Number.isFinite(off(0)) ? off : undefined) ?? { t: 0 }) }, ti, o);
            break;
          }
        }
        if (ctor === "meastr_r" || ctor === "meastr_v" || ctor === "meastr_c") {
          // Measurement transfer: a number along a ray or a vector from its start, or round a circle from a point on it.
          const [onto, from, n] = ctor === "meastr_c" ? [p[0], p[1], par[2]] : [p[0], ends(p[0])?.[0], par[1]];
          const measure = n && onto && from ? valueOf(n) : undefined;
          if (onto && from && measure) {
            add({ id: name, kind: "transfer", measure, onto, from }, ti, o);
            break;
          }
        }
        if (ctor !== "point_" && !ctor.startsWith("pton") && ctor !== "obj_seq") lose(o);
        add({ id: name, kind: "point", x: pos.x, y: pos.y }, ti, o);
        break;
      }
      case "segment":
      case "line":
      case "ray":
      case "vector": {
        const two = all && p.length === 2;
        if ((ctor === "seg_pp" || ctor === "line_pp" || ctor === "ray_pp") && two) {
          const kind = ctor === "seg_pp" ? "segment" : ctor === "ray_pp" ? "ray" : "line";
          add({ id: id(kind), kind, a: p[0]!, b: p[1]! }, ti, o);
        } else if (ctor === "vector_pp" && two) add({ id: id("vector"), kind: "vector", a: p[0]!, b: p[1]! }, ti, o);
        else if ((ctor === "paraline_lp" || ctor === "perpline_lp") && two) {
          const kind = ctor === "paraline_lp" ? "parallel" : "perpendicular";
          add({ id: id(kind), kind, through: p[1]!, to: p[0]! }, ti, o);
        } else if (ctor === "side_pol" && all && p.length === 1) {
          const side = polygonSide(p[0]!, ti);
          if (side) add({ id: id("segment"), kind: "segment", a: side[0], b: side[1] }, ti, o);
          else lose(o);
        } else if ((ctor === "line_p" || ctor === "ray_p") && all && p.length === 1) {
          // A line or ray from one point, its direction kept as a unit vector (ux, uy):
          // here, through that point and a hidden one a step along it.
          const old = (minus(o.fields[ctor] ?? "").match(/-?\d*\.?\d+(?:[eE]-?\d+)?/g) ?? []).map(Number);
          const d = o.fields[`${ctor}.ux`] !== undefined ? [num(o.fields[`${ctor}.ux`]), num(o.fields[`${ctor}.uy`])] : old;
          const s = shape(p[0]!);
          if (d.length === 2 && d.every(Number.isFinite) && s?.t === "pt") {
            const step = { x: d[0]!, y: d[1]! };
            const kind = ctor === "ray_p" ? "ray" : "line";
            add({ id: id(kind), kind, a: p[0]!, b: helperAt({ x: s.p.x + step.x, y: s.p.y + step.y }, ti) }, ti, o);
          } else lose(o);
        } else if (ctor === "perpbis_s" || ctor === "perpbis_pp") {
          // The perpendicular bisector of a segment, or of two points.
          const of: [string, string] | null = ctor === "perpbis_s" ? ends(p[0]) : two ? [p[0]!, p[1]!] : null;
          if (of) add({ id: id("bisector"), kind: "bisector", a: of[0], b: of[1] }, ti, o);
          else lose(o);
        } else if (ctor === "anglebis_ppp" && all && p.length === 3) {
          // TI draws it as a whole line through the vertex (the middle point); Axiom's is a ray from it.
          add({ id: id("anglebisector"), kind: "anglebisector", a: p[0]!, b: p[1]!, c: p[2]! }, ti, o);
        } else if (ctor === "tgline_p" && all && p.length === 1) {
          // The tangent at a point on a circle.
          const at0 = objects.find((x) => x.id === p[0]);
          const to = at0?.kind === "pointon" ? at0.on : undefined;
          if (to && shape(to)?.t === "circle") add({ id: id("tangent"), kind: "tangent", to, at: p[0]! }, ti, o);
          else lose(o);
        } else lose(o);
        break;
      }
      case "triangle":
      case "polygon":
        if ((ctor === "triangle_ppp" || ctor === "pol_pts") && all && p.length >= 3) add({ id: id("polygon"), kind: "polygon", pts: p }, ti, o);
        else if (ctor === "rect_pp" && all && p.length === 2) {
          // A rectangle on side ab, its other side d long along (ux, uy): the third corner is
          // kept as a hidden point (shown if TI shows it), which sets the width as Axiom's does.
          const [d, ux, uy] = [num(o.fields["rect_pp.d"]), num(o.fields["rect_pp.ux"]), num(o.fields["rect_pp.uy"])];
          // On corners that don't exist right now, the third corner is kept where the file has it, if anywhere.
          const b = shape(p[1]!);
          const third = raw.find((q) => q.fields.vx_pol !== undefined && q.fields["vx_pol.i"] === "2" && (q.fields.par ?? "").trim() === ti);
          const thirdAt = third && !(third.fields.x === "0" && third.fields.y === "0") ? at(third) : null;
          if ([d, ux, uy].every(Number.isFinite) && all && p.length === 2) {
            const step = { x: d * ux, y: d * uy };
            const c = helperAt(b?.t === "pt" ? { x: b.p.x + step.x, y: b.p.y + step.y } : (thirdAt ?? step), ti);
            add({ id: id("rectangle"), kind: "rectangle", a: p[0]!, b: p[1]!, c }, ti, o);
            vertices.set(ids.get(ti)!, [p[0], p[1], c]);
          } else lose(o);
        } else if (ctor === "pol_reg" && all && p.length === 2 && Number(o.fields["pol_reg.s"]) >= 3) {
          // A regular polygon from its centre and a vertex, s sides.
          add({ id: id("regpoly"), kind: "regpoly", centre: p[0]!, vertex: p[1]!, n: Number(o.fields["pol_reg.s"]) }, ti, o);
          vertices.set(ids.get(ti)!, [p[1]]);
        } else lose(o);
        break;
      case "circle":
        if (ctor === "circle_pr" && par.length === 2 && p[0] && Number.isFinite(numbers.get(par[1]!) ?? NaN))
          add({ id: id("circle"), kind: "circle", centre: p[0], r: Math.abs(numbers.get(par[1]!)!) }, ti, o);
        else if (ctor === "circle_pp" && all && p.length === 2) add({ id: id("circle"), kind: "circle", centre: p[0]!, through: p[1]! }, ti, o);
        else if (ctor === "circle_p" && all && p.length === 1 && num(o.fields["circle_p.r"]) > 0)
          // A circle about a point with the radius it was drawn with (cm, or on a graph its units).
          add({ id: id("circle"), kind: "circle", centre: p[0]!, r: num(o.fields["circle_p.r"]) }, ti, o);
        else if (ctor === "compass_ps" && all && p.length === 2)
          // Compass: about a point, as wide as a segment.
          add({ id: id("compass"), kind: "compass", centre: p[0]!, r: [p[1]!] }, ti, o);
        else lose(o);
        break;
      case "circle_arc":
        if (ctor === "carc_ppp" && all && p.length === 3) add({ id: id("arc"), kind: "arc", a: p[0]!, b: p[1]!, c: p[2]! }, ti, o);
        // arcofa and dirangle_ca are the arcs marking a measured angle, drawn with the measurement.
        else if (ctor !== "arcofa" && ctor !== "dirangle_ca") lose(o);
        break;
      case "polyline":
        // A locus: the path the second point takes as the first (a point on an object) runs along it.
        if (ctor === "locus_pt" && all && p.length === 2) add({ id: id("locus"), kind: "locus", of: p[1]!, driver: p[0]! }, ti, o);
        else lose(o);
        break;
      case "sequence":
        if ((ctor === "pts_lc" || ctor === "pts_cc") && par.length === 2) seqs.set(ti, [par[0]!, par[1]!]);
        break;
      case "number": {
        const v = num(o.fields.num);
        if (Number.isFinite(v)) numbers.set(ti, v);
        const lbl = (o.fields.lbl ?? "").trim();
        const store = VAR.test(lbl) ? { store: lbl } : {};
        // A value TI shows where the student left it (its text not attached) stays there.
        const text = textOf.get(ti);
        const box = text ? boxAt(text) : null;
        const where = box && text?.fields.atta === "0" ? { at: box } : {};
        const what = MEASURES[ctor];
        // Length of one segment, or between two points (length_pp).
        if (what && all && p.length === (ctor === "length_pp" ? 2 : 1)) add({ id: id("measure"), kind: "measure", what, of: p, ...store, ...where }, ti, o);
        else if (ctor === "calc" && par.length) {
          // Calculate: an expression (the first parent) and its variables, each with its type: 0 a
          // value on the page, the parent iobj names (1 the first after the expression), 1 one of
          // the problem's variables, with no parent (checked on a real CX II CAS: q+k, k the problem's,
          // is vars "k q", type "1 0", iobj "1").
          const expr = fromTiText(byId.get(par[0] ?? "")?.fields.expr ?? "").trim();
          const list = (k: string) => (o.fields[`calc.${k}`] ?? "").split(/[\s,]+/).filter(Boolean);
          const [names, types, iobj] = [list("vars"), list("type"), list("iobj")];
          const vars: Record<string, string> = {};
          let next = 0;
          names.forEach((n, k) => {
            if (types[k] === "1") {
              vars[n] = `=${n}`;
              return;
            }
            const j = Number(iobj[next] ?? next + 1);
            next++;
            vars[n] = p[j] ?? `=${n}`;
          });
          for (const n of (o.fields["calc.varl"] ?? "").split(/[\s,]+/).filter(Boolean)) vars[n] ??= `=${n}`;
          const place = (text && boxAt(text)) ?? at(o);
          if (expr && place) add({ id: id("calc"), kind: "calc", expr, vars, at: place, ...store }, ti, o);
          else lose(o);
        } else if (ctor === "angle_ppp" && all && p.length === 3) add({ id: id("measure"), kind: "measure", what: "angle", of: p, ...store, ...where }, ti, o);
        else if (ctor === "dirangle_ppp" && all && p.length === 3)
          // A directed angle: anticlockwise from its first side to its last, or clockwise (dira 1), as a negative angle.
          add({ id: id("measure"), kind: "measure", what: "dangle", of: p, ...(o.fields["dirangle_ppp.dira"] === "1" ? { cw: true as const } : {}), ...store, ...where }, ti, o);
        else if (ctor === "slope_l" && all && p.length === 1) add({ id: id("measure"), kind: "measure", what: "slope", of: p, ...store, ...where }, ti, o);
        else if (ctor === "coord_p" && p[0] && !coordsDone.has(p[0])) {
          // Two numbers per point (x and y): one Coordinates object.
          coordsDone.add(p[0]);
          add({ id: id("coords"), kind: "coords", of: p[0] }, ti, o);
          const text = textOf.get(ti);
          if (text) wordsOf.set(ids.get(ti)!, text);
        }
        break;
      }
      case "funcfamily": {
        // A function giving a list (a*x+{1,2,3}): one function, from the family's expression
        // (its first parent), drawn as the graphs that name the family as their parent.
        const e = byId.get(par[0] ?? "");
        const text = minus((e?.fields.expr ?? "").trim());
        const m = /^f(\d+)$/.exec((e?.fields.lbl ?? "").trim());
        const members = raw.filter((g) => g.type === "graph" && (g.fields.par ?? "").trim() === ti);
        const member = members[0];
        // The handheld keeps empty places after a family's graphs, for a longer list.
        if (m) families[Number(m[1])] = members.filter((g) => g.fields.expr?.trim()).length;
        const attrs = m && member ? graphAttrs(member, Number(m[1])) : undefined;
        const cond = conditions(member);
        if (text) functions.push({ ...(m ? { n: Number(m[1]) } : {}), text, ...(member && !shown(member) && !cond?.show ? { hidden: true } : {}), ...(attrs ? { attrs } : {}), ...(cond ? { cond } : {}) });
        else lose(o);
        if (text && member) checkLabel(member, m?.[0], "alas");
        break;
      }
      case "graph":
      case "graph_c": {
        // A family's member (f4_1, f4_2 …) is drawn from the family's function, read above.
        if (ctor === "obj_seq" && byId.get(par[0] ?? "")?.type === "funcfamily") break;
        const e = byId.get(par[1] ?? "");
        const text = minus((e?.fields.expr ?? o.fields.expr ?? "").trim());
        const m = /^f(\d+)$/.exec((e?.fields.lbl ?? "").trim());
        const attrs = m ? graphAttrs(o, Number(m[1])) : undefined;
        const cond = conditions(o);
        if (text) functions.push({ ...(m ? { n: Number(m[1]) } : {}), text, ...(shown(o) || cond?.show ? {} : { hidden: true }), ...(attrs ? { attrs } : {}), ...(cond ? { cond } : {}) });
        if (text) checkLabel(o, m?.[0]);
        break;
      }
      case "graph_r": {
        // A relation (rel1: y>x−3, x²+y²=9): the text as typed and its relation sign.
        const text = minus((o.fields.rlst ?? "").trim());
        const op = text.match(/[≤≥≠<>=]/)?.[0] as RelationOp | undefined;
        const m = /^rel(\d+)$/.exec((o.fields.rllb ?? "").trim());
        const colour = curveHex(o.fields.alco);
        if (text && op) relations.push({ n: m ? Number(m[1]) : relations.length + 1, text, op, ...conditioned(o), ...(colour ? { colour } : {}) });
        else lose(o);
        if (text && op) checkLabel(o, m?.[0], "alas");
        break;
      }
      case "graphp":
      case "graphpol": {
        // A parametric curve (x1(t), y1(t)) or a polar one (r1(θ)), over its t range and step.
        const polar = o.type === "graphpol";
        const g = polar ? "graphpol_e" : "graphp_e";
        const [tmin, tmax, tstep] = [num(o.fields[`${g}.tmin`]), num(o.fields[`${g}.tmax`]), num(o.fields[`${g}.step`])];
        const x = minus((polar ? o.fields.exp : o.fields.expu) ?? "").trim();
        const y = polar ? "" : minus(o.fields.expv ?? "").trim();
        const m = /^[xr](\d+)$/.exec(((polar ? o.fields.pre : o.fields.preu) ?? "").trim());
        const colour = curveHex(o.fields.alco);
        if (x && (polar || y) && [tmin, tmax, tstep].every(Number.isFinite) && tstep > 0)
          parametrics.push({ n: m ? Number(m[1]) : parametrics.length + 1, x, y, tmin, tmax, tstep, ...(polar ? { polar } : {}), ...conditioned(o), ...(colour ? { colour } : {}) });
        else lose(o);
        if (x && (polar || y)) checkLabel(o, m?.[0], "adsp");
        break;
      }
      case "graphseq": {
        const s = readSequence(o, byId.get(par[1] ?? ""), sequences.length + 1);
        if (s) sequences.push({ ...s, ...conditioned(o) });
        else lose(o);
        if (s) checkLabel(o, `u${s.n}`);
        break;
      }
      case "graphphs": {
        // A custom plot (p1) of two sequences by name; adcn 1 joins its dots. Its n range isn't
        // read: the handheld itself starts at 1 to 99 again when it opens the file.
        const [n, x, y] = ["pnam", "pre1", "pre2"].map((k) => Number(/^[pu](\d+)$/.exec((o.fields[k] ?? "").trim())?.[1]));
        const colour = curveHex(o.fields.alco);
        if (x && y) customPlots.push({ n: n || customPlots.length + 1, x, y, ...conditioned(o), ...(colour ? { colour } : {}), ...(o.fields.adcn === "1" ? { joined: true } : {}) });
        else lose(o);
        if (x && y && n) checkLabel(o, `p${n}`);
        break;
      }
      case "scatter_plot": {
        // Its parent pairs two expressions, the x and y lists by name (s1: xs, ys).
        const pair = byId.get(par[0] ?? "");
        const [xe, ye] = (pair?.fields.par ?? "").split(/\s+/).map((id) => byId.get(id)?.fields.expr?.trim() ?? "");
        const m = /^s(\d+)$/.exec((pair?.fields.lbl ?? "").trim());
        if (xe && ye && VAR.test(xe) && VAR.test(ye)) scatters.push({ n: m ? Number(m[1]) : scatters.length + 1, x: xe, y: ye, ...(shown(o) ? {} : { hidden: true }) });
        else lose(o);
        break;
      }
      case "text":
        // A text on a graph hangs on its axes (an_text_), one on the plane on nothing.
        if (((ctor === "text_" && !par.length) || (app === "graphs" && ctor === "an_text_" && par.length === 1 && onAxes(o))) && (shown(o) || conditions(o)?.show)) {
          const top = at(o);
          const t = chrsText(o.fields.chrs ?? "").trim();
          // TI keeps a text's top-left corner and Axiom its baseline, about three quarters of the
          // box's height down on a Geometry page (checked on a real CX II CAS).
          const h = num(o.fields.h);
          const pos = top && app === "geometry" && Number.isFinite(h) ? { x: top.x, y: top.y - 0.74 * h } : top;
          if (pos && t) texts.push({ ...pos, text: t, ...(inPlane(o) ? { plane: true as const } : {}), ...(conditions(o) ? { cond: conditions(o) } : {}) });
        } else if ((ctor === "equa_l" || ctor === "equa_c") && p[0]) {
          // Coordinates and Equations on a line or a circle: its equation, a text with the line or circle its parent.
          add({ id: id("coords"), kind: "coords", of: p[0] }, ti, o);
          wordsOf.set(ids.get(ti)!, o);
        }
        break;
      case "geoellipse":
      case "geohyperbola":
      case "geoparabola":
      case "geogenericconic": {
        // A conic from the Shapes menu, its parents as Axiom's conic keeps them (a parabola's focus, then its directrix).
        const [type, n] = CONICS[ctor] ?? [];
        if (type && all && p.length === n) add({ id: id("conic"), kind: "conic", type, of: p }, ti, o);
        else lose(o);
        break;
      }
      case "graph3d":
      case "graph3dp":
        // 3D Graphing's surfaces and view are read on their own (graph3d.ts).
        break;
      case "graphdfq":
        // One of a differential equation's solutions: the system has them all (readSystem).
        break;
      default:
        // Graphs Axiom doesn't read yet are counted, so the student is told.
        if (o.type.startsWith("graph")) lose(o);
        // Axes, ticks, labels, the 3D view, expressions behind graphs, arcs marking angles: the view, not the construction.
        break;
    }
  }

  /** A polygon's side for TI's side_pol: the one the points built on it sit on, else the next one not yet taken. */
  function polygonSide(poly: string, ti: string): [string, string] | null {
    const pg = objects.find((x) => x.id === poly);
    if (pg?.kind !== "polygon") return null;
    const sides = pg.pts.map((a, i) => [a, pg.pts[(i + 1) % pg.pts.length]!] as [string, string]);
    // Points made on this side later: TI keeps where they were.
    const onIt: Pt[] = [];
    for (const [sid, pair] of seqsAhead(ti)) {
      for (const q of raw) if (q.type === "point" && (q.fields.par ?? "").trim() === sid) {
        const pos = at(q);
        if (pos && pair.includes(ti)) onIt.push(pos);
      }
    }
    const pt = (pid: string) => {
      const s = shape(pid);
      return s?.t === "pt" ? s.p : null;
    };
    if (onIt.length) {
      let best: [string, string] | null = null;
      let bestD = Infinity;
      for (const sd of sides) {
        const [a, b] = [pt(sd[0]), pt(sd[1])];
        if (!a || !b) continue;
        const d = onIt.reduce((t, q) => t + distToSegment(q, a, b), 0);
        if (d < bestD) [best, bestD] = [sd, d];
      }
      if (best) return best;
    }
    const taken = objects.filter((x) => x.kind === "segment").map((x) => (x.kind === "segment" ? `${x.a}|${x.b}` : ""));
    return sides.find(([a, b]) => !taken.includes(`${a}|${b}`)) ?? null;
  }
  /** The sequences made after `ti`, with their parents' TI ids. */
  function seqsAhead(ti: string): [string, string[]][] {
    return raw
      .filter((q) => q.type === "sequence" && Number(q.fields.id) > Number(ti))
      .map((q) => [q.fields.id ?? "", (q.fields.par ?? "").split(/\s+/)]);
  }

  /**
   * An image under a Transformation tool. Its parents are the original, then
   * what it's taken by: a point (symmetry), a line (reflection), a vector
   * (translation), or a number and a centre (rotation in degrees anticlockwise,
   * dilation by a factor; the number typed on the page, or a measurement).
   */
  function transform(o: RawObj, op: TransformOp, par: string[], p: (string | undefined)[]) {
    const of = p[0];
    let by: string[] | null = null;
    let amount: number | undefined;
    // By a vector (transl_vo), or from one point to another (transl_ppo, checked on a real CX II CAS).
    if (op === "translation") by = par.length === 3 ? (p[1] && p[2] ? [p[1], p[2]] : null) : ends(p[1]);
    else if (op === "symmetry" || op === "reflection") by = p[1] ? [p[1]] : null;
    else if (p[2]) {
      const m = objects.find((x) => x.id === p[1]);
      if (m?.kind === "measure" || m?.kind === "calc") by = [p[2], m.id];
      else if (Number.isFinite(numbers.get(par[1] ?? "") ?? NaN)) {
        by = [p[2]];
        amount = numbers.get(par[1]!)!;
        const turn = (app === "graphs" && !onPlane.has(o.fields.id ?? "")) || inWindow.has(o.fields.id ?? "") ? degree : geo;
        if (op === "rotation" && turn !== 1) amount = Number((amount / turn).toFixed(9));
      }
    }
    if (!of || !by) return lose(o);
    // Named for what it is now, or (an image of something that doesn't exist right now) for what the card files it as.
    const src = shape(of);
    const filed: Record<string, GeoObj["kind"]> = { segment: "segment", vector: "segment", line: "line", ray: "ray", circle: "circle", triangle: "polygon", polygon: "polygon", circle_arc: "arc" };
    const name = src
      ? src.t === "pt"
        ? pointName(o.fields.lbl)
        : id(src.t === "circle" ? "circle" : src.t === "line" ? (src.bound === "segment" ? "segment" : src.bound) : src.t === "curve" ? "arc" : "polygon")
      : o.type === "point"
        ? pointName(o.fields.lbl)
        : id(filed[o.type] ?? "polygon");
    const img = { id: name, kind: "transform" as const, op, of, by, ...(amount !== undefined ? { amount } : {}) };
    add(img, o.fields.id ?? "", o);
    images.set(o.fields.id ?? "", img);
  }

  /** A shape's corner (a polygon's vertex, a segment's end) as one of its points, if it has one. */
  function cornerOf(aid: string, i: number): string | undefined {
    const s = objects.find((x) => x.id === aid);
    if (s?.kind === "polygon") return s.pts[i];
    if (s?.kind === "circle" || s?.kind === "compass") return i === -1 ? s.centre : undefined;
    const two = ends(aid);
    if (two) return two[i];
    return vertices.get(aid)?.[i];
  }

  /**
   * A point TI makes on a shape it built whole: a rectangle's or a regular
   * polygon's vertex, or an image's vertex, end or centre (moved with the
   * image, as the original's). An Axiom object for it; true when it's one
   * already there; null when it can't be followed.
   */
  function vertex(o: RawObj, ctor: string, parent: string, name: string, pos: Pt): GeoObj | true | null {
    const ti = o.fields.id ?? "";
    const i = ctor === "center_c" ? -1 : num(o.fields[`${ctor}.i`]);
    if (!Number.isInteger(i)) return null;
    const img = images.get(parent);
    if (img) {
      const from = cornerOf(img.of, i);
      return from ? { ...img, id: name, of: from, corner: img.id } : null;
    }
    const sid = ids.get(parent) ?? "";
    const s = objects.find((x) => x.id === sid);
    const vs = vertices.get(sid);
    if (!s || !vs) return null;
    if (s.kind === "rectangle") {
      if (i === 3) {
        // The fourth corner: the first moved as the second was to the third.
        vs[3] = name;
        return { id: name, kind: "transform", op: "translation", of: s.a, by: [s.b, s.c] };
      }
      const known = vs[i];
      if (!known) return null;
      ids.set(ti, known);
      // The third corner was kept hidden until now; TI shows it as a point.
      const k = objects.findIndex((x) => x.id === known);
      if (i === 2 && k >= 0 && shown(o)) {
        const attrs = geoAttrs(o);
        const { hidden: _hidden, ...rest } = objects[k]!;
        objects[k] = { ...rest, ...(attrs ? { attrs } : {}) } as GeoObj;
      }
      return true;
    }
    if (s.kind === "regpoly") {
      if (i === 0 && vs[0]) {
        ids.set(ti, vs[0]);
        return true;
      }
      const [c, v] = [shape(s.centre), shape(s.vertex)];
      if (i < 1 || i >= s.n) return null;
      if (c?.t !== "pt" || v?.t !== "pt") {
        // Its centre or first vertex isn't there right now: clockwise, as the handheld numbers them.
        vs[i] = name;
        return { id: name, kind: "transform", op: "rotation", of: s.vertex, by: [s.centre], amount: (-i * 360) / s.n };
      }
      // The vertex turned i steps about the centre; TI may go either way round, so the way that lands where the file has it.
      const turn = (deg: number) => {
        const r = (deg * Math.PI) / 180;
        const d = { x: v.p.x - c.p.x, y: v.p.y - c.p.y };
        return { x: c.p.x + d.x * Math.cos(r) - d.y * Math.sin(r), y: c.p.y + d.x * Math.sin(r) + d.y * Math.cos(r) };
      };
      const step = (i * 360) / s.n;
      const [ccw, cw] = [turn(step), turn(-step)];
      const amount = Math.hypot(ccw.x - pos.x, ccw.y - pos.y) <= Math.hypot(cw.x - pos.x, cw.y - pos.y) ? step : -step;
      vs[i] = name;
      return { id: name, kind: "transform", op: "rotation", of: s.vertex, by: [s.centre], amount };
    }
    return null;
  }

  if (helpers.size) objects.splice(0, objects.length, ...withoutHelpers(objects, helpers));

  // The window's figures are all read: their points go where they are on the page, as Axiom keeps them.
  if (windowPoints.size)
    for (let k = 0; k < objects.length; k++) {
      const o = objects[k]!;
      if (o.kind === "point" && windowPoints.has(o.id)) objects[k] = { ...o, x: o.x / kx, y: o.y / ky, unit: { x: kx, y: ky } };
    }
  shapes = null;

  // A point's label where the card put it (dragged there), kept beside the
  // point as it moves, as on the handheld: drawn in the usual place, a point at the screen's
  // edge can have its name off the screen where the handheld shows it.
  if (labelPlace.size || wordsOf.size) {
    const shapesNow = resolve(objects, { ...angles, aspect: across.x / across.y });
    const flat = app === "graphs" ? planeFigures(objects) : null;
    // How many of an object's units a centimetre of the page is, as the file has it and as its words are drawn.
    const [paper, page] = [{ x: 1, y: 1 }, { x: kx, y: ky }];
    const cmOf = (id: string) => (flat && !flat.has(id) ? [page, across] : [paper, paper]) as [Pt, Pt];
    // What's measured, coordinates, equations and the labels of lines, circles and polygons hang from what they're about by their box's top-left corner.
    const hangingFrom = (k: number, o: Extract<GeoObj, { kind: "measure" | "coords" }>, id: string, text: RawObj) => {
      const name = ctorOf(text);
      const [dx, dy, t, px, py] = ["dx", "dy", "t", "px", "py"].map((f) => num(text.fields[`${name}.${f}`]));
      const held = text.fields.atta !== "0" && [dx, dy, t].every(Number.isFinite);
      const by = held ? { x: dx!, y: dy! } : { x: 0, y: 0 };
      const [cm, drawn] = cmOf(id);
      // A figure on the plane measured from Graphing says where its words are on the graph.
      const onGraph = flat?.has(id) && !inPlane(text) && Number.isFinite(px) && Number.isFinite(py);
      const tl = onGraph ? { x: vpx + ((px! - umin) / (umax - umin)) * (32 / rscl) - planeOrigin.x, y: vpy - ((vmax - py!) / (vmax - vmin)) * (64 / 3 / rscl) - planeOrigin.y } : at(text);
      const from = hangBase(o, held ? t! : 0.5, shapesNow);
      if (!tl || !from) return;
      // Where it hangs from, by the file; an older file of Axiom's own had its words' place without what they hang by.
      const foot = { x: tl.x - (by.x + from.by.x) * cm.x + from.by.x * drawn.x, y: tl.y - (by.y + from.by.y) * cm.y + from.by.y * drawn.y };
      const hang = hangAt(o, shapesNow, foot, drawn, held ? t! : 0.5);
      if (hang) objects[k] = { ...objects[k]!, hang: Math.hypot(hang.dx, hang.dy) < 0.02 ? { t: hang.t, dx: by.x, dy: by.y } : { t: hang.t, dx: hang.dx + by.x, dy: hang.dy + by.y } };
    };
    for (const [ti, lo] of labelPlace) {
      const id = ids.get(ti);
      const k = id ? objects.findIndex((ob) => ob.id === id) : -1;
      const sh = id ? shapesNow.get(id) : undefined;
      const tl = at(lo);
      if (k < 0 || sh?.t !== "pt" || !tl || !objects[k]!.label) {
        if (k >= 0 && sh && sh.t !== "pt" && sh.t !== "value" && objects[k]!.label) hangingFrom(k, { id: "", kind: "coords", of: id! }, id!, lo);
        continue;
      }
      // A label never moved is written at its point itself, and drawn in the usual place; a moved
      // one is drawn in the middle of its box (x, y its top-left, w, h its size), as the handheld does.
      const [cm] = cmOf(id!);
      const by = { x: (tl.x - sh.p.x) / cm.x, y: (tl.y - sh.p.y) / cm.y };
      const [w, h] = [num(lo.fields.w), num(lo.fields.h)];
      const half = Number.isFinite(w) && Number.isFinite(h) ? { x: w / 2, y: h / 2 } : { x: 0, y: 0 };
      if (Math.hypot(by.x, by.y) > 1e-6) objects[k] = { ...objects[k]!, labelAt: { x: by.x + half.x, y: by.y - half.y } };
    }
    for (const [id, text] of wordsOf) {
      const k = objects.findIndex((ob) => ob.id === id);
      const o = objects[k];
      if (o?.kind === "measure" || o?.kind === "coords") hangingFrom(k, o, id, text);
    }
  }

  let view = { x: 0, y: 0, w: 20 };
  const mode = app === "graphs" && f.fsmo === "1" && (fig.mode === "0" || fig.mode === "2") ? { hideAnalytic: fig.mode === "2" } : undefined;
  let plane: GeoGrapherPage["plane"];
  if (mode || objects.some((o) => o.plane) || texts.some((t) => t.plane)) {
    const w = 32 / rscl;
    plane = Number.isFinite(vpx) && Number.isFinite(vpy) ? { x: vpx + w / 2 - planeOrigin.x, y: vpy - w / 3 - planeOrigin.y, w } : { ...PLANE_VIEW };
    const [l, b] = [srfx - planeOrigin.x, srfy - planeOrigin.y];
    if (mode && ok) plane.frame = { xmin: l, xmax: l + srfw, ymin: b, ymax: b + srfh };
  }
  if (app === "geometry") {
    // What's in view on a Geometry page whose card has no view of its own: everything shown, with a margin.
    const pts: Pt[] = [];
    const shapesNow = resolve(objects, angles);
    for (const ob of objects) {
      const sh = shapesNow.get(ob.id);
      if (ob.hidden || !sh) continue;
      if (sh.t === "pt") pts.push(sh.p);
      else if (sh.t === "circle") pts.push({ x: sh.c.x - sh.r, y: sh.c.y - sh.r }, { x: sh.c.x + sh.r, y: sh.c.y + sh.r });
      else if (sh.t === "poly") pts.push(...sh.pts);
    }
    for (const t of texts) pts.push(t);
    if (pts.length) {
      const xs = pts.map((q) => q.x);
      const ys = pts.map((q) => q.y);
      const [l, r, b, t] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      // The screen is about 4:3; a little room round the edge.
      view = { x: (l + r) / 2, y: (b + t) / 2, w: Math.max(8, (r - l) * 1.25, (t - b) * 1.25 * (4 / 3)) };
    }
    // The card's own view when it has one: vpx, vpy is the screen's top-left corner, and the
    // screen shows 32 cm by 21⅓ over the zoom, rscl, any number. That's with scle 1 (1.5 counts as 1);
    // any other scle shows the page at zoom 2 whatever rscl says (each checked on a real CX II CAS).
    const scle = fig.scle === undefined ? 1 : num(fig.scle);
    const rscl = fig.rscl === undefined ? 1 : num(fig.rscl);
    const zoom = !Number.isFinite(scle) || Math.trunc(scle) === 1 ? rscl : 2;
    if (Number.isFinite(vpx) && Number.isFinite(vpy) && Number.isFinite(zoom) && zoom > 0) {
      const w = 32 / zoom;
      view = { x: vpx + w / 2 - x0, y: vpy - w / 3 - y0, w };
    }
  }
  const gridObj = raw.find((o) => o.type === "grid" && shown(o));
  const grid = !!gridObj;
  // agst 1 is a dot grid and 2 a lined one (checked on a real CX II CAS).
  const gridLines = gridObj?.fields.agst === "2";
  // A plane Geometry page writes its axes as shown even when the analytic window is hidden:
  // the card's mode says which, 0 showing it and 2 not (checked on a real CX II CAS).
  const axes = app === "geometry" && fig.mode !== undefined ? fig.mode === "0" : axisShown;
  // A graph keeps its colour only when it isn't the one its number gives it, so the page keeps Axiom's own palette otherwise.
  const system = readSystem(raw);
  if (system) lost += system.lost;
  const des = system?.des ?? [];
  const own = (g: { n: number; colour?: string }, auto: string) => {
    const c = ownColour(g.colour, auto);
    if (c) g.colour = c;
    else delete g.colour;
  };
  for (const g of [...relations, ...parametrics, ...sequences]) own(g, numberColour(g.n));
  for (const d of des) own(d, solutionColour(d.n));
  const hideEndValues = axesSys?.fields.aalh === "1";
  // The analytic window as the file has it: nothing to say of one that's hidden, empty and as the handheld starts it (−10 to 10 across).
  const usual = Math.abs(umin + 10) + Math.abs(umax - 10) < 1e-6;
  let unit = app === "geometry" && ok && Math.abs(kx - 1) + Math.abs(ky - 1) > 1e-9 && (axes || inWindow.size || !usual) ? { x: kx, y: ky } : undefined;
  if (app === "geometry") {
    // geos: the page's lengths are its cm over geos (0.5 shows a side 8 cm long on the page as
    // 16 cm, checked on a real CX II CAS). Axiom's cm are the ones measured, so the whole page,
    // its view with it, is scaled by 1/geos: it looks the same and measures what the handheld does.
    const geos = fig.geos === undefined ? 1 : num(fig.geos);
    if (Number.isFinite(geos) && geos > 0 && geos !== 1) {
      const k = 1 / geos;
      const sc = (q: Pt): Pt => ({ x: q.x * k, y: q.y * k });
      const units = windowUnits(objects);
      // A radius in the analytic window is in its units, which geos leaves alone.
      for (let i = 0; i < objects.length; i++) {
        const o = objects[i]!;
        objects[i] = o.kind === "circle" && units.has(o.id) ? o : scaled(o, k);
      }
      if (unit) unit = { x: unit.x / k, y: unit.y / k };
      for (const t of texts) Object.assign(t, sc(t));
      view = { x: view.x * k, y: view.y * k, w: view.w * k };
    }
  }
  if (unit) {
    // Its ticks are further apart than a graph's; the first one's number says how far.
    for (const [ty, scl] of [["0", "xscl"], ["1", "yscl"]] as const) {
      const tick = num(raw.find((o) => o.fields["axistic.ty"] === ty)?.fields.num);
      if (tick > 0) window[scl] = tick;
    }
  }
  // An analytic window of 1 cm units with no end values is how Axiom's own axes, right across the page, are written (geometry-write.ts).
  const pageAxes = app === "geometry" && axes && hideEndValues && Math.abs(kx - 1) < 1e-9 && Math.abs(ky - 1) < 1e-9;
  return { app, window, axes, ...(pageAxes ? { pageAxes } : {}), ...(unit ? { unit } : {}), grid, gridLines, ...(hideEndValues ? { hideEndValues } : {}), objects, functions, relations, parametrics, scatters, sequences, customPlots, hiddenLabels, labelConds, axisConds, families, marks, des, ...(system?.settings ? { deSettings: system.settings } : {}), ...read3d(raw, fig.mode, lose), texts, view, ...(plane ? { plane } : {}), ...mode, lost, unshown: system?.unshown ?? 0 };
}

/** A Geometry object with every length in it (a place, a radius, a label's offset) k times as long. */
export function scaled(o: GeoObj, k: number): GeoObj {
  const sc = (q: Pt): Pt => ({ x: q.x * k, y: q.y * k });
  const out = { ...o, ...(o.labelAt ? { labelAt: sc(o.labelAt) } : {}) } as GeoObj;
  if (out.kind === "point") return { ...out, x: out.x * k, y: out.y * k, ...(out.unit ? { unit: { x: out.unit.x / k, y: out.unit.y / k } } : {}) };
  if (out.kind === "circle" && out.r !== undefined) return { ...out, r: out.r * k };
  if ((out.kind === "measure" || out.kind === "calc") && out.at) return { ...out, at: sc(out.at) } as GeoObj;
  return out;
}

/**
 * A Geometry page's view when it's one region of a Page Layout: readGeoGrapher
 * takes the card's corner (vpx, vpy) as the whole screen's, but in a region
 * it's the region's top-left, at the same scale, so the region shows its share
 * of the width and height (checked on a real CX II CAS). `region` is that
 * share, across and down (geometry-write.ts's geometryRegion).
 */
export function regionView(view: { x: number; y: number; w: number }, region: { w: number; h: number }): { x: number; y: number; w: number } {
  if (region.w === 1 && region.h === 1) return view;
  const [left, top] = [view.x - view.w / 2, view.y + view.w / 3];
  const [w, h] = [view.w * region.w, ((view.w * 2) / 3) * region.h];
  return { x: left + w / 2, y: top - h / 2, w };
}

/**
 * The window: its ends, its scales (timu/timv 1 with tivu/tivv when one was
 * typed in Window Settings, else Auto), and an end the handheld keeps as
 * typed, such as Zoom – Trig's 2*π, from the end's own label.
 */
function readWindow(raw: RawObj[], f: Record<string, string>, xmin: number, xmax: number, ymin: number, ymax: number): GraphWindow {
  const typed = (on: string | undefined, v: number) => on === "1" && Number.isFinite(v) && v > 0;
  const [tx, ty] = [num(f.tivu), num(f.tivv)];
  const fx = typed(f.timu, tx);
  const fy = typed(f.timv, ty);
  const w: GraphWindow = {
    xmin,
    xmax,
    ymin,
    ymax,
    xscl: fx ? tx : autoScale(xmin, xmax),
    yscl: fy ? ty : autoScale(ymin, ymax, "y"),
    ...(fx || fy ? { fixed: { ...(fx ? { x: true } : {}), ...(fy ? { y: true } : {}) } } : {}),
  };
  // Each end's value (axisval, ty 0 to 3: xmax, xmin, ymax, ymin) carries its label, a text whose parent it is.
  const ends = ["xmax", "xmin", "ymax", "ymin"] as const;
  const text: NonNullable<GraphWindow["text"]> = {};
  for (const o of raw) {
    if (o.type !== "number" || o.fields.axisval === undefined) continue;
    const k = ends[Number(o.fields["axisval.ty"])];
    // The end as typed is the number's tge (2*π); an older file has only its label's text.
    const label = raw.find((t) => t.type === "text" && (t.fields.par ?? "").trim() === o.fields.id);
    const s = minus(fromTiChars(o.fields.tge ?? "").trim() || chrsText(label?.fields.chrs ?? "").trim());
    // Only a symbolic end: a number is shown rounded and isn't the end itself.
    if (!k || !s || /^-?[\d.]+(?:[eEᴇ][-+]?\d+)?$/.test(s)) continue;
    // The end is the typed text's own value (2π in full) when the file's rounded number is it.
    const exact = windowInput(s);
    if (Number.isFinite(exact) && Math.abs(exact - w[k]) <= 1e-9 * Math.max(1, Math.abs(exact))) w[k] = exact;
    text[k] = { s, v: w[k] };
  }
  return Object.keys(text).length ? { ...w, text } : w;
}

/** The handheld's colours for Axiom's named ones, as export writes them (its list has no purple or teal: the nearest). */
const TI_NAMED: Record<string, string> = { "#0000ff": "Blue", "#ff0000": "Red", "#008000": "Green", "#ff9933": "Orange", "#ff00ff": "Purple", "#3399ff": "Teal", "#000000": "Black", "#993300": "Brown" };
/** The handheld's colour as Axiom names it, or nothing when it's the one Axiom would give the graph anyway. */
const ownColour = (hex: string | undefined, auto: string) => (hex && TI_NAMED[hex] !== auto ? (TI_NAMED[hex] ?? hex) : undefined);

/**
 * A function graph's Line Weight (apth: 0 thin, the handheld's default, 1
 * medium, 2 thick), Line Style (apst: 0 continuous, 1 dotted, 2 dashed) and
 * colour (alco: 0xRRGGBB with the lowest bit of red flipped), all checked on
 * a real CX II CAS. The colour is left unset when it's the one Axiom would
 * give this function anyway, so the page keeps Axiom's own palette.
 */
function graphAttrs(o: RawObj, n: number): GraphFunction["attrs"] | undefined {
  // Thin is the handheld's default but not Axiom's, which draws a function with no weight set at
  // medium: so 0 is Thin, and 1 is left unset (export.ts writes an unset weight as 1).
  const weight = ({ "0": "Thin", "2": "Thick" } as const)[o.fields.apth as "0" | "2"];
  const style = ({ "1": "Dotted", "2": "Dashed" } as const)[o.fields.apst as "1" | "2"];
  const c = Number(o.fields.alco);
  let colour: string | undefined;
  // 0 is no colour of its own (TI writes it on numbers and texts), not #010000.
  if (o.fields.alco && Number.isInteger(c) && c > 0) {
    const hex = unshaded(`#${((c ^ 0x010000) & 0xffffff).toString(16).padStart(6, "0")}`);
    colour = ownColour(hex, numberColour(n));
  }
  const attrs = { ...(weight ? { weight } : {}), ...(style ? { style } : {}), ...(colour ? { colour } : {}) };
  return Object.keys(attrs).length ? attrs : undefined;
}

/** A curve's colour (alco: 0xRRGGBB with the lowest bit of red flipped) as #rrggbb; 0 or nothing is none of its own. */
function curveHex(alco: string | undefined): string | undefined {
  const c = Number(alco);
  return alco && Number.isInteger(c) && c > 0 ? unshaded(`#${((c ^ 0x010000) & 0xffffff).toString(16).padStart(6, "0")}`) : undefined;
}

/**
 * A sequence (u1): its expression, the initial terms as typed (inis, a
 * backslash between) and as numbers (iniv, mantissa and signed exponent),
 * the n range and step, and its look: adst the point style, adct 1 with the
 * points joined (all checked on a real CX II CAS). Null when it holds no
 * expression or range, or an initial term has no value. `next` numbers one with no name.
 */
function readSequence(o: RawObj, e: RawObj | undefined, next: number): GeoGrapherPage["sequences"][number] | null {
  const rhs = minus((o.fields.orgs || o.fields.exp1 || e?.fields.expr || "").trim());
  const g = (k: string) => o.fields[`graphseq_e.${k}`];
  const [nmin, nmax, nstep] = [num(g("nmin")), num(g("nmax")), num(g("step"))];
  if (!rhs || ![nmin, nmax, nstep].every(Number.isInteger) || nstep < 1) return null;
  const init = (g("inis") ?? "").split("\\").map((t) => minus(fromTiChars(t)).trim()).filter(Boolean).join(",");
  const initValues = (g("iniv") ?? "").split(",").filter((t) => t.trim()).map(num);
  // An initial term with no value (a variable that isn't defined): the handheld draws nothing, and nor can Axiom.
  if (!initValues.every(Number.isFinite)) return null;
  const colour = curveHex(o.fields.alco);
  const dots = Number(o.fields.adst);
  const m = /^u(\d+)$/.exec((o.fields.pre1 ?? "").trim());
  return {
    n: m ? Number(m[1]) : next,
    rhs,
    init,
    initValues,
    nmin,
    nmax,
    nstep,
    ...(colour ? { colour } : {}),
    ...(o.fields.adct === "1" ? { joined: true } : {}),
    ...(Number.isInteger(dots) && dots > 0 ? { dots } : {}),
  };
}

/**
 * The differential equations a card shows: the problem's one system, from its
 * de1 (geographer-write.ts's deSym says what x holds) and each y1p, which the
 * import hands over as a "system" object, and which are shown and in what
 * colour, from the card. An equation whose name isn't y and a number gets the
 * next one free. unshown counts what the page keeps and Axiom doesn't show:
 * the initial conditions after the first, a direction field or axes of the
 * student's own choosing, and an equation that uses another's y. lost is 1
 * when the system can't be read. Null when the card has none.
 */
function readSystem(raw: RawObj[]): { des: GeoGrapherPage["des"]; settings?: DESettings; lost: number; unshown: number } | null {
  if (!raw.some((o) => o.type === "diffeqfoc")) return null;
  const vars = raw.find((o) => o.type === "system")?.fields ?? {};
  const x = (vars.x ?? "").match(/"[^"]*"|[^,"]+/g) ?? [];
  const [method, field, axes, start, end, step, resolution, iterations] = x.slice(0, 8).map(num) as [number, number, number, number, number, number, number, number];
  const names = (x[11] ?? "").replace(/"/g, "").split(",").map((t) => t.trim()).filter(Boolean);
  const [count, starts] = [names.length, num(x[12])];
  if (!count || num(x[10]) !== count || ![start, end, step, resolution, starts].every(Number.isFinite) || !(step > 0)) return { des: [], lost: 1, unshown: 0 };
  // y0 is absent for all of them together: the handheld takes an initial condition for every equation or for none.
  // Every condition's x₀ comes first, then each equation's y₀s in turn; each of froms is one condition: x₀, then the y₀s.
  const froms = Array.from({ length: starts }, (_, i) => Array.from({ length: count + 1 }, (_, k) => num(x[13 + k * starts + i]))).filter((from) => from.every(Number.isFinite));
  // Then 1, which are plotted, and the axes: each one's kind (4 x, 1 y1, 2 y1′), and their y's.
  const [kindX, kindY, yX, yY] = x.slice(15 + starts * (count + 1)).map((t) => t.replace(/"/g, ""));
  const taken = new Set(names.flatMap((t) => /^y(\d+)$/.exec(t)?.[1] ?? []).map(Number));
  let unshown = Math.max(0, starts - 1) + (field === 2 || axes === 1 ? 1 : 0);
  const called = new Map<string, string>();
  const des = names.map((name, i) => {
    let y = Number(/^y(\d+)$/.exec(name)?.[1] ?? 0);
    let rhs = vars[`${name}p`] ?? "";
    const uses = (t: string) => new RegExp(`(?<![\\p{L}\\p{N}_.])${t}(?![\\p{L}\\p{N}_(.])`, "gu");
    if (names.some((other) => other !== name && uses(other).test(rhs))) unshown++;
    if (!y) {
      for (y = 1; taken.has(y); y++);
      taken.add(y);
      rhs = rhs.replace(uses(name), `y${y}`);
    }
    called.set(name, `y${y}`);
    // Its family of solutions is on the card only while it's plotted.
    const family = raw.find((o) => o.type === "diffeqfoc" && o.fields.lbl === `de1_${i + 1}`);
    const solution = (k: number) => family && raw.find((o) => o.type === "graphdfq" && (o.fields.par ?? "").trim() === family.fields.id && o.fields["obj_seq.i"] === String(k));
    const graph = solution(0);
    const look = solutionLook(graph);
    const colour = curveHex(graph?.fields.alco);
    return {
      n: i + 1,
      y,
      rhs: minus(rhs),
      ...(froms[0] ? { x0: froms[0][0]!, y0: froms[0][i + 1]! } : {}),
      ...(family && family.fields.asho !== "0" ? {} : { hidden: true }),
      ...(colour ? { colour } : {}),
      ...(look ? { look } : {}),
      ...(froms.length > 1
        ? {
            starts: froms.slice(1).map((from, k) => {
              const own = solutionLook(solution(k + 1), ["alco"]);
              return { x0: from[0]!, y0: from[i + 1]!, ...(own ? { look: own } : {}) };
            }),
          }
        : {}),
    };
  });
  const axis = (kind: string | undefined, y: string | undefined) => (kind === "4" ? "x" : `${called.get(y ?? "") ?? ""}${kind === "2" ? "'" : ""}`);
  const [across, up] = [axis(kindX, yX), axis(kindY, yY)];
  const [tolerance, at] = [num(x[8]), num(x[9])];
  const settings: DESettings = {
    method: method === 1 ? "Runge-Kutta" : "Euler",
    iterations: iterations >= 1 ? Math.round(iterations) : 1,
    field: field === 1 ? "Slope" : "None",
    start,
    end,
    step,
    resolution: Math.round(resolution),
    ...(tolerance >= 0 && tolerance !== 0.001 ? { tolerance } : {}),
    ...(field === 2 ? { direction: Number.isFinite(at) ? at : 0 } : {}),
    ...(axes === 1 && /\w/.test(across) && /\w/.test(up) ? { axes: [across, up] as [string, string] } : {}),
  };
  const usual = (Object.keys(settings) as (keyof DESettings)[]).every((k) => settings[k] === DE_DEFAULTS[k]);
  return { des, ...(usual ? {} : { settings }), lost: 0, unshown };
}

/** How a solution of a differential equation is drawn unless it's changed on the handheld: its line's style and weight, shown, its points' style (twice), and joined or not. */
export const SOLUTION_LOOK = { apst: 0, apth: 0, asho: 1, adst: 2, ansy: 2, adcn: 0 };
/** What's been changed of that on one solution's graph, and any of `also` it has: kept to go back into a file. */
function solutionLook(graph: RawObj | undefined, also: string[] = []): Record<string, string> | undefined {
  const own = [...Object.entries(SOLUTION_LOOK), ...also.map((k) => [k, ""] as const)].flatMap(([k, usual]) => {
    const v = graph?.fields[k]?.trim() ?? "";
    return /^\d+$/.test(v) && v !== String(usual) ? [[k, v]] : [];
  });
  return own.length ? (Object.fromEntries(own) as Record<string, string>) : undefined;
}

/** The Transformation tools' images, by how TI says each was made (the original is always the first parent). */
const TRANSFORMS: Record<string, TransformOp> = { symm_po: "symmetry", refl_lo: "reflection", transl_vo: "translation", transl_ppo: "translation", rot_ao: "rotation", rot_pno: "dilation" };
/** Measurement ▸ Length, Area and Perimeter of one object. */
const MEASURES: Record<string, "length" | "area" | "perimeter"> = { length_s: "length", length_pp: "length", area_pol: "area", area_c: "area", perim_pol: "perimeter", perim_c: "perimeter" };
/** The Conics tools, by element: ellipse and hyperbola from two foci and a point, parabola from a focus and a directrix, a conic through five points. */
const CONICS: Record<string, [Extract<GeoObj, { kind: "conic" }>["type"], number]> = { el_ffp: ["ellipse", 3], hyperb_ffp: ["hyperbola", 3], pab_fd: ["parabola", 2], conic_5p: ["five", 5] };

/**
 * A Geometry object's Attributes and colours, all checked on a real CX II
 * CAS: Line Weight (apth) and Line Style (apst) as on a graph; its colour
 * (alco, a point's acol) with the lowest bit of red flipped, black being the
 * usual; its fill (afco) with the lowest bit of green flipped, a value past
 * 0xffffff meaning no fill.
 */
function geoAttrs(o: RawObj): GeoAttrs | undefined {
  const weight = ({ "1": "Medium", "2": "Thick" } as const)[o.fields.apth as "1" | "2"];
  const style = ({ "1": "Dotted", "2": "Dashed" } as const)[o.fields.apst as "1" | "2"];
  const hex = (v: number) => `#${v.toString(16).padStart(6, "0")}`;
  const c = Number(o.fields.alco ?? o.fields.acol);
  // TI writes acol 0 on a measurement's or Calculate's number: no colour of its own, so the
  // page's black, not 0 ^ 0x010000 = #010000 (checked on a real CX II CAS).
  const line = Number.isInteger(c) && c > 0 && c <= 0xffffff ? hex(c ^ 0x010000) : undefined;
  const colour = line && line !== "#000000" ? (TI_NAMED[line] ?? line) : undefined;
  const f = Number(o.fields.afco);
  // Kept as the colour itself: Axiom's Fill Color offers the handheld's own fifteen, by value.
  const fill = Number.isInteger(f) && f >= 0 && f <= 0xffffff ? hex(f ^ 0x000100) : undefined;
  const attrs = { ...(weight ? { weight } : {}), ...(style ? { style } : {}), ...(colour ? { colour } : {}), ...(fill ? { fill } : {}) };
  return Object.keys(attrs).length ? attrs : undefined;
}

/**
 * What Axiom's export built with hidden helpers (geometry-write.ts), as it was before: a transfer along
 * what it was laid on, a tangent at its own point, a compass of two points, an image of a locus. Then the
 * helpers nothing stands on go. One the student has shown, or built on, on the handheld stays.
 */
function withoutHelpers(objects: GeoObj[], helpers: Set<string>): GeoObj[] {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const helper = <K extends GeoObj["kind"]>(id: string, kind: K) => {
    const o = helpers.has(id) ? byId.get(id) : undefined;
    return o?.kind === kind ? (o as GeoObj & { kind: K }) : undefined;
  };
  /** The point a helper line from a circle's centre goes through, for where that line meets the circle. */
  const through = (foot: string) => {
    const at = helper(foot, "intersection");
    return at && (helper(at.of[0], "line") ?? helper(at.of[1], "line"))?.b;
  };
  /** What a helper ray runs along: the object its two points are on, or the one through them. */
  const along = (ray: GeoObj & { kind: "ray" }): string | undefined => {
    const step = helper(ray.b, "transform");
    const [a, b] = step?.op === "translation" ? step.by : [ray.a, ray.b];
    const [u, v] = [helper(a!, "pointon"), helper(b!, "pointon")];
    if (u && u.on === v?.on) return u.on;
    return objects.find((o) => !helpers.has(o.id) && (o.kind === "segment" || o.kind === "line" || o.kind === "ray" || o.kind === "vector") && o.a === a && o.b === b)?.id;
  };
  for (const o of objects) {
    let was = o;
    if (o.kind === "transfer") {
      const ray = helper(o.onto, "ray");
      const [onto, from] = [ray ? along(ray) : o.onto, through(o.from) ?? o.from];
      if (onto) was = { ...o, onto, from };
    } else if (o.kind === "perpendicular") {
      const foot = helper(o.to, "line") && helper(o.through, "intersection");
      const at = through(o.through);
      const circle = foot && foot.of.find((id) => id !== o.to);
      if (at && circle) {
        const { through: _through, ...rest } = o;
        was = { ...rest, kind: "tangent", to: circle, at };
      }
    } else if (o.kind === "compass" && o.r.length === 1) {
      const width = helper(o.r[0]!, "segment");
      if (width) was = { ...o, r: [width.a, width.b] };
    } else if (o.kind === "locus") {
      const image = helper(o.of, "transform");
      const of = image && objects.find((x) => x.kind === "locus" && x.id !== o.id && x.driver === o.driver && x.of === image.of);
      if (image && of) {
        const { driver: _driver, ...rest } = o;
        was = { ...rest, kind: "transform", op: image.op, of: of.id, by: image.by, ...(image.amount !== undefined ? { amount: image.amount } : {}) };
      }
    }
    byId.set(o.id, was);
  }
  const out = objects.map((o) => byId.get(o.id)!);
  for (let i = out.length - 1; i >= 0; i--) if (helpers.has(out[i]!.id) && !out.some((o) => refsOf(o).includes(out[i]!.id))) out.splice(i, 1);
  return out;
}

/**
 * A Graphs page's functions: the card's graphs, and only those (a problem's
 * f1, f2 … may be graphed on another page, or only defined on a Calculator
 * page), numbered as the card names them. Each takes the problem's own copy
 * of its text where `typed` has one (x^2/4 where the card writes
 * ((x^(2))/(4))), else the card's.
 */
export function pageFunctions(fns: GeoGrapherPage["functions"], typed: (name: string) => string | undefined): (GeoGrapherPage["functions"][number] & { n: number })[] {
  const used = new Set(fns.map((f) => f.n).filter((n): n is number => n !== undefined));
  let next = 1;
  const out = fns.map((f) => {
    let n = f.n;
    if (n === undefined) {
      while (used.has(next)) next++;
      n = next;
      used.add(n);
    }
    return { ...f, n, text: typed(`f${n}`) ?? f.text };
  });
  return out.sort((a, b) => a.n - b.n);
}

/**
 * The sliders a Graphs card holds, each a Slider widget of its own inside
 * it (checked on a real CX II CAS): orientation 1 is vertical, step 0 is
 * Automatic, Display Digits 1 is Float with SliderNumberDigits places, and
 * SliderRatioX/Y place it as a fraction of the graph's width and height.
 */
export function readSliders(widgets: Record<string, string>[]): Slider[] {
  const out: Slider[] = [];
  for (const s of widgets) {
    const name = (s.SliderName ?? "").trim();
    const [value, min, max, step] = [num(s.SliderValue), num(s.SliderMin), num(s.SliderMax), num(s.SliderStep)];
    // A slider's variable may have any letters (θ, ä), as the handheld's names do.
    if (!SLIDER_NAME.test(name) || ![value, min, max].every(Number.isFinite) || out.some((x) => x.name === name)) continue;
    const digits = Number(s.SliderNumberDigits);
    const [rx, ry] = [num(s.SliderRatioX), num(s.SliderRatioY)];
    out.push({
      name,
      value,
      min,
      max,
      step: Number.isFinite(step) && step > 0 ? step : "auto",
      ...(s.SliderOrientation === "1" ? { vertical: true } : {}),
      ...(s.SliderMinimized === "1" ? { minimized: true } : {}),
      ...(s.SliderAnimate === "1" ? { animating: true } : {}),
      // Float 3 is the default, so it's left unset.
      ...(s.SliderDisplayDigits === "1" && Number.isInteger(digits) && digits >= 1 && digits <= 12 && digits !== 3 ? { digits: `Float ${digits}` } : {}),
      ...(s.SliderShowVar === "0" ? { hideName: true } : {}),
      ...(s.SliderShowScale === "0" ? { hideScale: true } : {}),
      ...([rx, ry].every((v) => Number.isFinite(v) && v >= 0 && v <= 1) ? { at: { x: rx, y: ry } } : {}),
    });
  }
  return out;
}

function distToSegment(q: Pt, a: Pt, b: Pt): number {
  const d = { x: b.x - a.x, y: b.y - a.y };
  const len = d.x * d.x + d.y * d.y;
  const t = len ? Math.max(0, Math.min(1, ((q.x - a.x) * d.x + (q.y - a.y) * d.y) / len)) : 0;
  return Math.hypot(q.x - a.x - t * d.x, q.y - a.y - t * d.y);
}
