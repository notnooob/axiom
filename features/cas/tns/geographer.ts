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
import { meet, paramAt, resolve, nextLabel, nextId, type GeoAttrs, type GeoObj, type Pt, type Shape, type TransformOp } from "../geometry/model";
import { autoScale, windowInput, type GraphWindow } from "../graphs/model";
import type { GraphFunction, RelationOp, Slider } from "../state/document";
import { fromTiChars, fromTiText } from "./ti-text";
import { textWidth } from "./geographer-write";

/** One object of <gg:objs>: its element name and its children's text by name. */
export type RawObj = { type: string; fields: Record<string, string> };

export type GeoGrapherPage = {
  /** Graphs when it has graphs or shows its axes; else plane Geometry. */
  app: "graphs" | "geometry";
  window: GraphWindow;
  axes: boolean;
  grid: boolean;
  /** In graph coordinates on a Graphs page, cm on a Geometry page. */
  objects: GeoObj[];
  /** The graphed functions of x, in order, as typed (f1 …), with their Attributes when they differ from Axiom's own. */
  functions: { n?: number; text: string; hidden?: boolean; attrs?: GraphFunction["attrs"] }[];
  /** Graphs: relations (rel1: y>x−3), parametric and polar curves, and scatter plots of two lists. */
  relations: { n: number; text: string; op: RelationOp; hidden?: boolean; colour?: string }[];
  parametrics: { n: number; x: string; y: string; tmin: number; tmax: number; tstep: number; polar?: boolean; hidden?: boolean; colour?: string }[];
  scatters: { n: number; x: string; y: string; hidden?: boolean }[];
  /** A shown grid drawn as lines rather than dots. */
  gridLines: boolean;
  /** View ▸ Hide Axes End Values (the axes system's aalh 1). */
  hideEndValues?: boolean;
  /** Free texts on the page, where they sit. */
  texts: { x: number; y: number; text: string }[];
  /** Geometry: what's in view (cm). */
  view: { x: number; y: number; w: number };
  /** Objects that couldn't be brought across. */
  lost: number;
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

/** onLost: told of each object left out (for checking a file by hand). */
export function readGeoGrapher(raw: RawObj[], onLost?: (o: RawObj) => void): GeoGrapherPage {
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
  const axisShown = raw.some((o) => o.type === "axis" && shown(o)) && (!axesSys || shown(axesSys));
  const graphs = raw.filter((o) => o.type.startsWith("graph") || o.type === "scatter_plot");
  // The axes system's fsmo is 1 on a plane Geometry page (its axes, when shown, are the
  // analytic window) and 0 on Graphs; a file without it is Graphs if it graphs anything.
  const app = f.fsmo !== undefined ? (f.fsmo === "1" && !graphs.length ? "geometry" : "graphs") : graphs.length || axisShown ? "graphs" : "geometry";
  // A Graphs page's construction is in graph coordinates; a Geometry page's in cm about the origin.
  const at = (o: RawObj): Pt | null => {
    const x = num(o.fields.x);
    const y = num(o.fields.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return app === "graphs" ? { x: (x - x0) * kx, y: (y - y0) * ky } : { x: x - x0, y: y - y0 };
  };

  const byId = new Map<string, RawObj>();
  for (const o of raw) if (o.fields.id) byId.set(o.fields.id, o);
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
  /** A length or a step on the page (cm) in the construction's units. */
  const vec = (dx: number, dy: number): Pt => (app === "graphs" ? { x: dx * kx, y: dy * ky } : { x: dx, y: dy });
  /**
   * Where a value's text box sits, as a measurement's `at` (its middle, near its foot).
   * The handheld anchors the box by its top-left corner and measures its width again
   * each time it saves, so the middle is taken with the width the writer gives the same
   * text: a page sent to the handheld and back keeps its values where they were.
   */
  const boxAt = (t: RawObj): Pt | null => {
    const tl = at(t);
    const words = (t.fields.chrs ?? "").replace(/^(?:\S+\s+){6}/, "").trim();
    const [w, h] = [words ? textWidth(words) : num(t.fields.w), num(t.fields.h)];
    if (!tl || !Number.isFinite(w) || !Number.isFinite(h)) return null;
    const d = vec(w / 2, -h);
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
  let lost = 0;
  const lose = (o: RawObj) => {
    lost++;
    onLost?.(o);
  };
  let shapes: Map<string, Shape> | null = null;
  const shape = (id: string) => (shapes ??= resolve(objects)).get(id);
  const add = (o: GeoObj, ti: string, src: RawObj) => {
    const attrs = geoAttrs(src);
    const label = labels.get(ti);
    const obj = { ...o, ...(shown(src) ? {} : { hidden: true }), ...(attrs ? { attrs } : {}), ...(label ? { label } : {}) } as GeoObj;
    objects.push(obj);
    ids.set(ti, obj.id);
    shapes = null;
  };
  /** A hidden point Axiom needs where TI keeps a direction or a size instead (line_p's direction, rect_pp's width). */
  const helperAt = (q: Pt) => {
    const h = nextId(objects, "point");
    objects.push({ id: h, kind: "point", x: q.x, y: q.y, hidden: true });
    shapes = null;
    return h;
  };
  /** The two points a segment, line, ray or vector was drawn through. */
  const ends = (aid: string | undefined): [string, string] | null => {
    const s = objects.find((x) => x.id === aid);
    return s && (s.kind === "segment" || s.kind === "line" || s.kind === "ray" || s.kind === "vector") ? [s.a, s.b] : null;
  };
  /** Transformed images by TI id (for the vertices TI makes on them), and the vertices of shapes TI builds whole. */
  const images = new Map<string, Extract<GeoObj, { kind: "transform" }>>();
  const vertices = new Map<string, (string | undefined)[]>();
  /** Where TI shows each value (by TI id), for values Axiom would otherwise write on top of each other. */
  const valueAt = new Map<string, Pt>();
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
  const texts: GeoGrapherPage["texts"] = [];

  for (const o of raw) {
    const ti = o.fields.id ?? "";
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
        if (ctor.startsWith("pton") && all && p.length === 1) {
          // A point on an object: kept on it. (On a function's graph it stays where it is.)
          const s = shape(p[0]!);
          if (s && s.t !== "pt" && s.t !== "value") {
            add({ id: name, kind: "pointon", on: p[0]!, t: paramAt(s, pos) }, ti, o);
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
            const step = vec(d[0]!, d[1]!);
            const kind = ctor === "ray_p" ? "ray" : "line";
            add({ id: id(kind), kind, a: p[0]!, b: helperAt({ x: s.p.x + step.x, y: s.p.y + step.y }) }, ti, o);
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
            const step = vec(d * ux, d * uy);
            const c = helperAt(b?.t === "pt" ? { x: b.p.x + step.x, y: b.p.y + step.y } : (thirdAt ?? step));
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
          // A circle about a point with the radius it was drawn with (cm).
          add({ id: id("circle"), kind: "circle", centre: p[0]!, r: vec(num(o.fields["circle_p.r"]), 0).x }, ti, o);
        else if (ctor === "compass_ps" && all && p.length === 2)
          // Compass: about a point, as wide as a segment.
          add({ id: id("compass"), kind: "compass", centre: p[0]!, r: [p[1]!] }, ti, o);
        else lose(o);
        break;
      case "circle_arc":
        if (ctor === "carc_ppp" && all && p.length === 3) add({ id: id("arc"), kind: "arc", a: p[0]!, b: p[1]!, c: p[2]! }, ti, o);
        // arcofa is the arc marking a measured angle, drawn with the measurement.
        else if (ctor !== "arcofa") lose(o);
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
        if (box) valueAt.set(ti, box);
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
        else if (ctor === "slope_l" && all && p.length === 1) add({ id: id("measure"), kind: "measure", what: "slope", of: p, ...store, ...where }, ti, o);
        else if (ctor === "coord_p" && p[0] && !coordsDone.has(p[0])) {
          // Two numbers per point (x and y): one Coordinates object.
          coordsDone.add(p[0]);
          add({ id: id("coords"), kind: "coords", of: p[0] }, ti, o);
        }
        break;
      }
      case "funcfamily": {
        // A function giving a list (a*x+{1,2,3}): one function, from the family's expression
        // (its first parent), drawn as the graphs that name the family as their parent.
        const e = byId.get(par[0] ?? "");
        const text = minus((e?.fields.expr ?? "").trim());
        const m = /^f(\d+)$/.exec((e?.fields.lbl ?? "").trim());
        const member = raw.find((g) => g.type === "graph" && (g.fields.par ?? "").trim() === ti);
        const attrs = m && member ? graphAttrs(member, Number(m[1])) : undefined;
        if (text) functions.push({ ...(m ? { n: Number(m[1]) } : {}), text, ...(member && !shown(member) ? { hidden: true } : {}), ...(attrs ? { attrs } : {}) });
        else lose(o);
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
        if (text) functions.push({ ...(m ? { n: Number(m[1]) } : {}), text, ...(shown(o) ? {} : { hidden: true }), ...(attrs ? { attrs } : {}) });
        break;
      }
      case "graph_r": {
        // A relation (rel1: y>x−3, x²+y²=9): the text as typed and its relation sign.
        const text = minus((o.fields.rlst ?? "").trim());
        const op = text.match(/[≤≥≠<>=]/)?.[0] as RelationOp | undefined;
        const m = /^rel(\d+)$/.exec((o.fields.rllb ?? "").trim());
        const colour = curveHex(o.fields.alco);
        if (text && op) relations.push({ n: m ? Number(m[1]) : relations.length + 1, text, op, ...(shown(o) ? {} : { hidden: true }), ...(colour ? { colour } : {}) });
        else lose(o);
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
          parametrics.push({ n: m ? Number(m[1]) : parametrics.length + 1, x, y, tmin, tmax, tstep, ...(polar ? { polar } : {}), ...(shown(o) ? {} : { hidden: true }), ...(colour ? { colour } : {}) });
        else lose(o);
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
        if (ctor === "text_" && !par.length && shown(o)) {
          const top = at(o);
          const t = chrsText(o.fields.chrs ?? "").trim();
          // TI keeps a text's top-left corner and Axiom its baseline, about three quarters of the
          // box's height down on a Geometry page (checked on a real CX II CAS).
          const h = num(o.fields.h);
          const pos = top && app === "geometry" && Number.isFinite(h) ? { x: top.x, y: top.y - 0.74 * h } : top;
          if (pos && t) texts.push({ ...pos, text: t });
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
      default:
        // Graphs Axiom doesn't read yet (sequences, differential equations …) are counted, so the student is told.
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
      return from ? { ...img, id: name, of: from } : null;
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

  // A value stays beside what it measures, as on the handheld; but two that Axiom would write in
  // the same place (a circle's area and circumference both go at its centre) go where TI had them.
  if (valueAt.size) {
    const placed = new Map([...valueAt].flatMap(([ti, q]) => (ids.has(ti) ? [[ids.get(ti)!, q] as const] : [])));
    const sh = resolve(objects);
    const spots = objects.flatMap((ob) => {
      const s = sh.get(ob.id);
      return ob.kind === "measure" && !ob.at && placed.has(ob.id) && s?.t === "value" && !s.arc ? [{ id: ob.id, at: s.at }] : [];
    });
    const crowded = new Set(spots.filter((a) => spots.some((b) => b !== a && Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y) < 1)).map((a) => a.id));
    for (let k = 0; k < objects.length; k++) if (crowded.has(objects[k]!.id)) objects[k] = { ...objects[k]!, at: placed.get(objects[k]!.id)! } as GeoObj;
  }

  // A point's label where the card put it (dragged there), kept beside the
  // point as it moves, as on the handheld: drawn in the usual place, a point at the screen's
  // edge can have its name off the screen where the handheld shows it.
  if (app === "geometry") {
    const shapesNow = resolve(objects);
    for (const [ti, lo] of labelPlace) {
      const id = ids.get(ti);
      const k = id ? objects.findIndex((ob) => ob.id === id) : -1;
      const sh = id ? shapesNow.get(id) : undefined;
      const tl = at(lo);
      // A label never moved is written at its point itself, and drawn in the usual place; a moved
      // one is drawn in the middle of its box (x, y its top-left, w, h its size), as the handheld does.
      const moved = sh?.t === "pt" && tl && Math.hypot(tl.x - sh.p.x, tl.y - sh.p.y) > 1e-6;
      const [w, h] = [num(lo.fields.w), num(lo.fields.h)];
      const mid = tl && Number.isFinite(w) && Number.isFinite(h) ? { x: tl.x + w / 2, y: tl.y - h / 2 } : tl;
      if (k >= 0 && moved && mid && sh?.t === "pt" && objects[k]!.label) objects[k] = { ...objects[k]!, labelAt: { x: mid.x - sh.p.x, y: mid.y - sh.p.y } };
    }
  }

  let view = { x: 0, y: 0, w: 20 };
  if (app === "geometry") {
    // What's in view on a Geometry page whose card has no view of its own: everything shown, with a margin.
    const pts: Pt[] = [];
    const shapesNow = resolve(objects);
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
    const [vpx, vpy] = [num(fig.vpx), num(fig.vpy)];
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
  // A relation or curve keeps its colour only when it isn't the one Axiom would give it in its
  // place (after the functions, the relations …), so the page keeps Axiom's own palette otherwise.
  const nF = functions.length;
  const nP = parametrics.filter((c) => !c.polar).length;
  const own = (hex: string | undefined, place: number) => (hex && hex !== AUTO_TI[(place - 1) % AUTO_TI.length] ? (TI_NAMED[hex] ?? hex) : undefined);
  for (const r of relations) {
    const c = own(r.colour, nF + r.n);
    if (c) r.colour = c;
    else delete r.colour;
  }
  for (const c of parametrics) {
    const k = own(c.colour, nF + relations.length + (c.polar ? nP : 0) + c.n);
    if (k) c.colour = k;
    else delete c.colour;
  }
  const hideEndValues = axesSys?.fields.aalh === "1";
  if (app === "geometry") {
    // geos: the page's lengths are its cm over geos (0.5 shows a side 8 cm long on the page as
    // 16 cm, checked on a real CX II CAS). Axiom's cm are the ones measured, so the whole page,
    // its view with it, is scaled by 1/geos: it looks the same and measures what the handheld does.
    const geos = fig.geos === undefined ? 1 : num(fig.geos);
    if (Number.isFinite(geos) && geos > 0 && geos !== 1) {
      const k = 1 / geos;
      const sc = (q: Pt): Pt => ({ x: q.x * k, y: q.y * k });
      for (let i = 0; i < objects.length; i++) objects[i] = scaled(objects[i]!, k);
      for (const t of texts) Object.assign(t, sc(t));
      view = { x: view.x * k, y: view.y * k, w: view.w * k };
    }
  }
  return { app, window, axes, grid, gridLines, ...(hideEndValues ? { hideEndValues } : {}), objects, functions, relations, parametrics, scatters, texts, view, lost };
}

/** A Geometry object with every length in it (a place, a radius, a label's offset) k times as long. */
export function scaled(o: GeoObj, k: number): GeoObj {
  const sc = (q: Pt): Pt => ({ x: q.x * k, y: q.y * k });
  const out = { ...o, ...(o.labelAt ? { labelAt: sc(o.labelAt) } : {}) } as GeoObj;
  if (out.kind === "point") return { ...out, x: out.x * k, y: out.y * k };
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
const TI_NAMED: Record<string, string> = { "#0000ff": "Blue", "#ff0000": "Red", "#008000": "Green", "#ff9933": "Orange", "#ff00ff": "Purple", "#3399ff": "Teal", "#000000": "Black" };
/** The colours Axiom gives f1, f2 … in turn when none is chosen (graphs-app.tsx), as the handheld's. */
const AUTO_TI = ["#0000ff", "#ff0000", "#008000", "#ff9933", "#ff00ff", "#3399ff"];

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
    const hex = `#${((c ^ 0x010000) & 0xffffff).toString(16).padStart(6, "0")}`;
    if (hex !== AUTO_TI[(n - 1) % AUTO_TI.length]) colour = TI_NAMED[hex] ?? hex;
  }
  const attrs = { ...(weight ? { weight } : {}), ...(style ? { style } : {}), ...(colour ? { colour } : {}) };
  return Object.keys(attrs).length ? attrs : undefined;
}

/** A curve's colour (alco: 0xRRGGBB with the lowest bit of red flipped) as #rrggbb; 0 or nothing is none of its own. */
function curveHex(alco: string | undefined): string | undefined {
  const c = Number(alco);
  return alco && Number.isInteger(c) && c > 0 ? `#${((c ^ 0x010000) & 0xffffff).toString(16).padStart(6, "0")}` : undefined;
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
 * A Graphs page's functions: the card's graphs, and only those (a problem's
 * f1, f2 … may be graphed on another page, or only defined on a Calculator
 * page), numbered as the card names them. Each takes the problem's own copy
 * of its text where `typed` has one (x^2/4 where the card writes
 * ((x^(2))/(4))), else the card's.
 */
export function pageFunctions(fns: GeoGrapherPage["functions"], typed: (name: string) => string | undefined): { n: number; text: string; hidden?: boolean; attrs?: GraphFunction["attrs"] }[] {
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
