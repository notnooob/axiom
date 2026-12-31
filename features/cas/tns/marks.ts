// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What Analyze Graph found and left on a Graphs page, in the handheld's
 * TI.GeoGrapher card, both ways: written for geographer-write.ts and read for
 * geographer.ts. Checked on a real CX II CAS, which opens these files and goes
 * on working each result out again as its graph changes.
 *
 *   - A zero, minimum, maximum or inflection is a point on the graph (pgrng)
 *     holding the bounds it was looked for between and which it is (poi, in
 *     POI's order); an intersection is one on two graphs (pggrng). Its label
 *     is Coordinates and Equations': a number for x, one for y and a text.
 *   - An integral or a bounded area is two points on the x axis (pton_a), its
 *     value (intg_g from the graph and the two points, area_gg from both
 *     graphs), a text showing it and the shading (a hint, integral_hint or area_hint).
 *
 *   - A slope is a point on the graph (pton_g) and dy/dx there (dydx_g).
 *   - Analyze Conics' come in pairs, each a sequence under the relation's graph
 *     (conic_foci …) of two points, two lines with their equations (equa_x) or
 *     two chords with their lengths (lengths_x); a parabola's hold one, and an
 *     empty second. A centre (conic_ctr), an eccentricity (conic_ecc) and a
 *     radius (conic_srad, conic_nrad) are single. A number's text is its exact
 *     form (tge); a line's equation is the only place the file keeps the line.
 */
import { evalNumber, geoFormat } from "../geometry/numeric";
import { classify, exactConic, feature } from "../graphs/conics";
import { graphsIn, graphText, memberFn } from "../graphs/family";
import { acrossWindow, type Mark } from "../graphs/model";
import type { GraphsPage } from "../state/document";
import type { RawObj } from "./geographer";
import { ggNum, pageSurface, solvedRelation, textWidth, toPage, type GgObjects } from "./geographer-write";
import { angleOf } from "./geometry-write";
import { fromTiText, TI_E, toTiText } from "./ti-text";

type Pt = { x: number; y: number };

/** Which feature a point is, by the card's poi (1 a zero …). */
const POI = ["zero", "minimum", "maximum", "inflection", "intersection"];
/** Analyze Conics' pairs: a mark's title and the sequence it's in. */
const PAIRS: Record<string, string> = {
  vertex: "conic_vertices",
  focus: "conic_foci",
  "axis of symmetry": "conic_saxes",
  directrix: "conic_directx",
  asymptote: "conic_asympt",
  "latus rectum": "conic_latusr",
};
/** A line of text's height on the page (cm). */
const TEXT_H = 2.2138364779874;

/** The graphs a card draws of a page's functions, each of a family's its own (graphs/family.ts). */
const curves = (p: GraphsPage) => new Set(graphsIn(p));

/** Which of its pair a conic's mark is: as it says, or for one from before they were numbered, by its place among them. */
const pairIndex = (p: GraphsPage, m: Extract<Mark, { rel?: number }>) =>
  ("i" in m ? m.i : undefined) ?? p.marks.filter((o) => "rel" in o && o.rel === m.rel && o.kind === m.kind && o.title === m.title).indexOf(m);

/**
 * Whether the card can carry a mark: on a function, with the second function an
 * intersection or a bounded area needs, or on a relation as the handheld shows
 * a conic's (an ellipse's other two vertices, and values with no place of their
 * own, are from before Axiom did).
 */
function writable(p: GraphsPage, m: Mark): boolean {
  if ("rel" in m && m.rel !== undefined) {
    if (!p.relations?.some((r) => r.n === m.rel && r.op === "=")) return false;
    if (m.kind === "value") return !!m.at && (m.title === "eccentricity" || (m.title === "radius" && !!m.spoke));
    return (m.kind === "point" && m.title === "center") || (PAIRS[m.title ?? ""] !== undefined && pairIndex(p, m) < 2);
  }
  if (!("fn" in m)) return false;
  const on = curves(p);
  if (!on.has(m.fn) || ("other" in m && m.other !== undefined && !on.has(m.other))) return false;
  return m.kind !== "point" || m.title !== "intersection" || m.other !== undefined;
}

/** How many of a page's marks its card can't carry. */
export const marksUnwritten = (p: GraphsPage) => p.marks.filter((m) => !writable(p, m)).length;

/** Each mark the card can carry. graphs and relations: the card's id for each function's and relation's graph, with a relation's colour; degree: a degree in the file's Graphing Angle. */
export function markObjects(
  objs: GgObjects,
  axes: { system: number; x: number },
  graphs: ReadonlyMap<number, number>,
  relations: ReadonlyMap<number, { graph: number; colour: number }>,
  p: GraphsPage,
  degree: number,
): void {
  const w = p.window;
  const point = (how: string | [string, string], par: number[], x: number, y: number, colour = 65536, more: [string, string | number][] = []) => {
    const at = toPage(w, { x, y });
    return objs.add("point", how, par, [
      ["x", ggNum(at.x)],
      ["y", ggNum(at.y)],
      ["acol", colour],
      ["adst", 0],
      ["ansy", 0],
      ["asho", 1],
      ["aloc", 0],
      ...more,
      ["stat", 0],
    ]);
  };
  const number = (how: string | [string, string], par: number[], v: number, colour: number, exact = "") =>
    objs.add("number", how, par, [
      ["num", ggNum(v)],
      ["cpr", 0],
      ["anst", 0],
      ["apre", 4],
      ["aloc", 0],
      ["asho", 1],
      ["acol", colour],
      ["tge", exact],
      ["anfc", 1],
      ["lbl", ""],
      ["stat", 16],
    ]);
  /** A result's words, their top-left corner at (x, y) of the graph and dy cm from there. */
  const text = (how: [string, string], par: number[], chrs: string, width: number, x: number, y: number, dy = 0, colour = 1) => {
    const at = toPage(w, { x, y });
    objs.add("text", how, par, [
      ["chrs", chrs],
      ["deta", 1],
      ["atta", 1],
      ["x", ggNum(at.x)],
      ["y", ggNum(at.y + dy)],
      ["w", ggNum(width)],
      ["h", ggNum(TEXT_H)],
      ["atco", colour],
      ["afon", 0],
      ["asho", 1],
      ["ldis", 0],
      ["stat", 0],
    ]);
  };
  /** A text placed on its own (an_text_), dx and dy cm from what it's about. */
  const placed = (par: number[], chrs: string, words: string, x: number, y: number, dx = 0, dy = 0) => {
    const at = { x: x + (dx * (w.xmax - w.xmin)) / pageSurface.w, y: y + (dy * (w.ymax - w.ymin)) / pageSurface.h };
    text(["an_text_", `<gg:dx>${ggNum(dx)}</gg:dx><gg:dy>${ggNum(dy)}</gg:dy><gg:t>0</gg:t><gg:px>${ggNum(at.x)}</gg:px><gg:py>${ggNum(at.y)}</gg:py>`], [...par, axes.system], chrs, textWidth(words), at.x, at.y);
  };
  /** A point's coordinates: a number for each and a text of five runs, as Coordinates and Equations' (geometry-write.ts). */
  const coordinates = (of: number, m: Pt, exact?: [string, string]) => {
    const words = exact?.map((s) => toTiText(s)) ?? [m.x, m.y].map((v) => geoFormat(v));
    const xy = [m.x, m.y].map((v, i) => number(["coord_p", `<gg:ty>${i}</gg:ty>`], [of, axes.system], v, 65536, exact ? words[i] : ""));
    placed(xy, `4 1 2 1 0 0 (\n1 2 1 0 0 1 ${words[0]}\n5 3 2 1 0 0 ,\n2 4 1 0 0 2 ${words[1]}\n3 5 2 1 0 0 )\n`, `(${words.join()})`, m.x, m.y, 0, -0.3);
  };
  /** One of a conic's points, which says where it is a second time, exactly: a file without freezes the handheld as it opens. */
  const conicPoint = (how: string | [string, string], par: number, m: Extract<Mark, { kind: "point" }>) =>
    coordinates(point(how, [par], m.x, m.y, undefined, [...[m.x, m.y].map((v, i): [string, string] => [["xx", "xy"][i]!, m.text && !m.text[i]!.includes(".") ? toTiText(m.text[i]!) : ggNum(v)]), ["qy", 0], ["qr", 0]]), m, m.text);
  /** A dashed line or segment of a conic's. */
  const dashed = (type: string, how: string | [string, string], par: number[], colour: number) =>
    objs.add(type, how, par, [
      ["smrt", 0],
      ["alco", colour],
      ["acst", 0],
      ["apst", 1],
      ["apth", 0],
      ["asho", 1],
      ["ales", 0],
      ["stat", 0],
    ]);
  /** The sequences so far, by relation and what they hold. */
  const pairs = new Map<string, number>();
  const conic = (m: Mark, on: { graph: number; colour: number }) => {
    // The relation's colour a fifth of the way to white, as the handheld draws what goes with it.
    const pale = [16, 8, 0].reduce((c, s) => c + (((v) => v + Math.floor((255 - v) / 5))((on.colour >> s) & 255) << s), 0);
    const ends = (seg: number, from: [number, number], to: [number, number]) => [from, to].forEach(([x, y], i) => point(["vx_subl", `<gg:i>${i}</gg:i>`], [seg], x, y, pale));
    if (m.kind === "value") {
      const exact = toTiText(m.text ?? geoFormat(m.value));
      let of: number;
      if (m.spoke) {
        const { from, to } = m.spoke;
        const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
        const r = Math.hypot(dx, dy) || 1;
        const seg = dashed("segment", ["conic_srad", `<gg:ux>${ggNum(dx / r)}</gg:ux><gg:uy>${ggNum(dy / r)}</gg:uy>`], [on.graph], 0x565555);
        ends(seg, from, to);
        of = number("conic_nrad", [on.graph, seg], m.value, 0, exact);
      } else of = number("conic_ecc", [on.graph], m.value, 0, exact);
      // The handheld measures the text's place from the circle's centre, or from where it starts to draw the conic.
      const [x, y] = m.spoke?.from ?? start(p, m.rel, degree) ?? m.at!;
      placed([of], `1 1 1 0 0 1 ${exact}\n`, exact, x, y, ((m.at![0] - x) * pageSurface.w) / (w.xmax - w.xmin), ((m.at![1] - y) * pageSurface.h) / (w.ymax - w.ymin));
      return;
    }
    if (m.kind === "point" && m.title === "center") return conicPoint("conic_ctr", on.graph, m);
    if (m.kind !== "point" && m.kind !== "line" && m.kind !== "chord") return;
    const key = `${m.rel} ${m.title}`;
    const seq = pairs.get(key) ?? objs.add("sequence", PAIRS[m.title!]!, [on.graph], [["lbl", ""], ["stat", 16]]);
    pairs.set(key, seq);
    const member: [string, string] = ["obj_seq", `<gg:i>${pairIndex(p, m)}</gg:i>`];
    if (m.kind === "point") conicPoint(member, seq, m);
    else if (m.kind === "line") {
      const line = dashed("line", member, [seq], pale);
      const upright = Math.abs(m.b) <= 1e-9 * Math.abs(m.a);
      const words = toTiText(m.text ?? (upright ? `x=${geoFormat(m.c / m.a)}` : `y=${geoFormat(-m.a / m.b)}*x+${geoFormat(m.c / m.b)}`));
      // Two thirds along what the window shows of it; t counts across the whole window (up it for an upright line).
      const [x1, y1, x2, y2] = acrossWindow(m, w) ?? [0, 0, 0, 0];
      const [x, y] = [x1 + (x2 - x1) * 0.68, y1 + (y2 - y1) * 0.68];
      const t = upright ? (y - w.ymin) / (w.ymax - w.ymin) : (x - w.xmin) / (w.xmax - w.xmin);
      text(["equa_x", `<gg:t>${ggNum(t)}</gg:t><gg:dx>0</gg:dx><gg:dy>0</gg:dy>`], [seq, line, axes.system], `1 1 2 1 0 0 ${words}\n`, textWidth(words), x, y, 0, on.colour);
    } else {
      const seg = dashed("segment", member, [seq], pale);
      ends(seg, m.from, m.to);
      const exact = toTiText(m.text);
      placed([number("lengths_x", [seq, seg, axes.system], m.value, 0, exact)], `1 1 1 0 0 1 ${exact} u\n`, `${exact} u`, ...m.from, 0.5);
    }
  };

  for (const m of p.marks) {
    if (!writable(p, m)) continue;
    if ("rel" in m && m.rel !== undefined) {
      conic(m, relations.get(m.rel)!);
      continue;
    }
    if (!("fn" in m)) continue;
    if (m.kind === "slope") {
      const at = point(["pton_g", onGraph(m.x)], [graphs.get(m.fn)!], m.x, m.y);
      const words = geoFormat(m.value);
      text(["text_", "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0</gg:t>"], [number("dydx_g", [graphs.get(m.fn)!, at], m.value, 0)], `1 1 1 0 0 1 ${words}\n`, textWidth(words), m.x, m.y);
      continue;
    }
    const on = [m.fn, ...(m.other === undefined ? [] : [m.other])].map((n) => graphs.get(n)!);
    if (m.kind === "area") {
      const ends = [m.a, m.b].map((x) => point(["pton_a", `<gg:type>1</gg:type><gg:t>${ggNum(x)}</gg:t><gg:aani>0</gg:aani><gg:aanb>0</gg:aanb><gg:sg>0</gg:sg>`], [axes.x], x, 0));
      const value = number(m.other === undefined ? "intg_g" : "area_gg", [...on, ...ends], m.value, 0);
      // The handheld writes the value halfway along, down from the (first) graph.
      const mid = (m.a + m.b) / 2;
      const y = evalNumber(graphText(p, m.fn)!, { x: mid }, angleOf(degree));
      const words = geoFormat(m.value);
      text(["text_", "<gg:dx>0</gg:dx><gg:dy>0</gg:dy><gg:t>0.5</gg:t>"], [value], `1 1 1 0 0 1 ${words}\n`, textWidth(words), mid, Number.isFinite(y) ? y : 0);
      objs.add(m.other === undefined ? "integral_hint" : "area_hint", m.other === undefined ? "intg_hint" : "area_gg_hint", [...on, ...ends, value], [
        ["alco", 65536],
        // Light grey; a fill has the lowest bit of its green flipped, as a line has its red's.
        ["afco", 0xc0c0c0 ^ 0x000100],
        ["apst", 0],
        ["avst", 0],
        ["apth", 0],
        ["asho", 1],
      ]);
      continue;
    }
    const poi = POI.indexOf(m.title ?? "") + 1;
    // Bounds to look between: the student's own, or for a mark from before they were kept, close about the point.
    const [lo, hi] = m.within ?? [m.x - (w.xmax - w.xmin) / 200, m.x + (w.xmax - w.xmin) / 200];
    const at = point(
      poi
        ? [m.other === undefined ? "pgrng" : "pggrng", `<gg:min>${ggNum(lo)}</gg:min><gg:max>${ggNum(hi)}</gg:max><gg:poi>${poi}</gg:poi><gg:rgt>1</gg:rgt><gg:frtx>0</gg:frtx><gg:frty>0</gg:frty><gg:scdx>0</gg:scdx><gg:scdy>0</gg:scdy>`]
        : ["pton_g", onGraph(m.x)],
      poi ? on : on.slice(0, 1),
      m.x,
      m.y,
    );
    coordinates(at, m);
  }
}

/**
 * Where the handheld starts to draw relation n, a conic: where the other
 * variable is 0 for one it solves (y=x²/4−3), else a circle's or an ellipse's
 * right end, or a hyperbola's first vertex (checked on a real CX II CAS; for
 * an ellipse turned from the axes it's somewhere else again, and this its vertex).
 */
function start(p: GraphsPage, n: number, degree: number): [number, number] | null {
  const relation = p.relations?.find((r) => r.n === n)?.text ?? "";
  const vars = Object.fromEntries((p.sliders ?? []).map((s) => [s.name, s.value]));
  const at = (x: number, y: number, of: string) => evalNumber(of, { ...vars, x, y }, angleOf(degree));
  const solved = solvedRelation(relation);
  const from: [number, number] | null = solved && (solved.for === "y" ? [0, at(0, 0, solved.text)] : [at(0, 0, solved.text), 0]);
  if (from) return from.every(Number.isFinite) ? from : null;
  const terms = conicTerms(relation, vars, angleOf(degree));
  const k = terms && classify(terms);
  if (!k || k.kind === "parabola") return null;
  const [x, y] = k.centre;
  if (k.kind === "circle") return [x + k.r, y];
  if (k.kind === "ellipse" && Math.abs(Math.cos(k.angle)) < 1e-9) return [x + k.b, y];
  return [x + k.a * Math.cos(k.angle), y + k.a * Math.sin(k.angle)];
}

/** A relation's left − right as Ax² + Bxy + Cy² + Dx + Ey + F, taking it for a conic, or null where it can't be worked out here. */
function conicTerms(relation: string, vars: Record<string, number> = {}, angle?: ReturnType<typeof angleOf>): number[] | null {
  const [left, right] = relation.split("=");
  const at = (x: number, y: number) => evalNumber(`(${left})-(${right})`, { ...vars, x, y }, angle);
  const [f, px, mx, py, my, pp] = [at(0, 0), at(1, 0), at(-1, 0), at(0, 1), at(0, -1), at(1, 1)] as [number, number, number, number, number, number];
  const [a, c, d, e] = [(px + mx) / 2 - f, (py + my) / 2 - f, (px - mx) / 2, (py - my) / 2];
  const terms = [a, pp - a - c - d - e - f, c, d, e, f];
  return terms.every(Number.isFinite) ? terms : null;
}

/** A point on a function's graph at x. */
const onGraph = (x: number) => `<gg:t>${ggNum(x)}</gg:t><gg:rstv>0</gg:rstv><gg:eqnm>1</gg:eqnm><gg:gcrx>0</gg:gcrx><gg:gcry>0</gg:gcry><gg:aani>0</gg:aani><gg:aanb>0</gg:aanb><gg:sg>0</gg:sg>`;

/**
 * The marks a card holds, and the ids of the objects that make them up, which
 * aren't then read as a construction. A result the student changed or built on
 * (its label deleted, something hidden, a segment from the point) is left to
 * be read as points and values, as is one on a graph Axiom has no function for.
 * at: where an object on the page is on the graph.
 */
export function readMarks(raw: RawObj[], at: (o: RawObj) => Pt | null): { marks: Mark[]; taken: Set<string> } {
  const byId = new Map(raw.map((o) => [o.fields.id ?? "", o]));
  const parents = (o: RawObj | undefined) => (o?.fields.par ?? "").split(/\s+/).filter(Boolean);
  const children = new Map<string, RawObj[]>();
  for (const o of raw) for (const id of new Set(parents(o))) children.set(id, [...(children.get(id) ?? []), o]);
  const under = (o: RawObj) => children.get(o.fields.id ?? "") ?? [];
  const num = (s: string | undefined) => (s === undefined || !s.trim() ? NaN : Number(s.replace(/−/g, "-").replaceAll(TI_E, "E")));
  const functionOf = (id: string | undefined) => {
    const graph = byId.get(id ?? "");
    if (graph?.type !== "graph") return undefined;
    // One of a family's graphs is an element of it, and the family has the function.
    const family = byId.get(parents(graph)[0] ?? "");
    const i = family?.type === "funcfamily" ? num(graph.fields["obj_seq.i"]) : NaN;
    const n = /^f(\d+)$/.exec(byId.get((Number.isFinite(i) ? parents(family)[0] : parents(graph)[1]) ?? "")?.fields.lbl?.trim() ?? "");
    return n ? (Number.isFinite(i) ? memberFn(Number(n[1]), i) : Number(n[1])) : undefined;
  };
  /** A relation's number, for one Axiom draws from its equation. */
  const relationOf = (id: string | undefined) => {
    const graph = byId.get(id ?? "");
    const n = graph?.type === "graph_r" ? /^rel(\d+)$/.exec((graph.fields.rllb ?? "").trim()) : null;
    return n ? Number(n[1]) : undefined;
  };
  /** A text's own words, in Axiom's characters. */
  const words = (o: RawObj | undefined) => fromTiText((o?.fields.chrs ?? "").replace(/^(?:\S+\s+){6}/, "").trim());
  /** A point's two coordinates: their numbers and texts. */
  const coordinatesOf = (o: RawObj) => {
    const coords = under(o).filter((c) => c.type === "number" && c.fields.coord_p !== undefined);
    const xy = ["0", "1"].map((ty) => coords.find((c) => c.fields["coord_p.ty"] === ty)?.fields);
    const [x, y] = xy.map((f) => num(f?.num));
    const label = coords[0] && under(coords[0]).find((c) => c.type === "text");
    if (!label || coords.length !== 2 || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x: x!, y: y!, text: xy.map((f) => fromTiText((f!.tge ?? "").trim())) as [string, string], of: [...coords, label] };
  };
  /** Both ends of a segment, as a mark keeps them. */
  const endsOf = (o: RawObj) => {
    const pts = under(o).filter((c) => c.type === "point" && c.fields.vx_subl !== undefined);
    const [from, to] = ["0", "1"].map((i) => pts.find((c) => c.fields["vx_subl.i"] === i)).map((c) => c && at(c));
    return pts.length === 2 && from && to ? { from: [from.x, from.y] as [number, number], to: [to.x, to.y] as [number, number], of: pts } : null;
  };
  const marks: Mark[] = [];
  const taken = new Set<string>();
  /** Take a mark if its objects are all shown and nothing else is built on them. */
  const take = (m: Mark, of: RawObj[]) => {
    const own = new Set(of);
    if (of.some((o) => o.fields.asho === "0" || o.fields.lhf?.trim() || under(o).some((c) => !own.has(c)))) return;
    marks.push(m);
    for (const o of of) taken.add(o.fields.id ?? "");
  };

  /** One of Analyze Conics' pairs. */
  const pair = (seq: RawObj, rel: number) => {
    const relation = fromTiText((byId.get(parents(seq)[0] ?? "")?.fields.rlst ?? "").trim());
    const title = Object.keys(PAIRS).find((t) => PAIRS[t]! in seq.fields);
    if (!title) return;
    taken.add(seq.fields.id ?? "");
    const all = under(seq);
    for (const o of all) {
      const i = num(o.fields["obj_seq.i"]);
      const c = o.type === "point" ? coordinatesOf(o) : null;
      if (c) take({ kind: "point", fn: 0, rel, x: c.x, y: c.y, title, text: c.text, i }, [o, ...c.of]);
      if (o.type !== "line" && o.type !== "segment") continue;
      const length = all.find((n) => n.type === "number" && parents(n).includes(o.fields.id ?? ""));
      const label = o.type === "line" ? under(o)[0] : length && under(length)[0];
      const text = words(label);
      const line = o.type === "line" ? conicLine(relation, title, text) : null;
      const ends = o.type === "segment" ? endsOf(o) : null;
      if (line) take({ kind: "line", rel, ...line, title, text, i }, [o, label!]);
      else if (ends && length && /\d.* u$/.test(text)) take({ kind: "chord", rel, from: ends.from, to: ends.to, value: num(length.fields.num), title, text: text.replace(/ u$/, ""), i }, [o, ...ends.of, length, label!]);
      // A parabola's second, which there isn't: no equation, no length.
      else for (const part of [o, ...under(o), ...(length ? [length, ...under(length)] : [])]) taken.add(part.fields.id ?? "");
    }
  };

  for (const o of raw) {
    const on = parents(o);
    const [fn, second] = [functionOf(on[0]), functionOf(on[1])];
    if (o.type === "point" && ("pgrng" in o.fields || "pggrng" in o.fields)) {
      const how = "pgrng" in o.fields ? "pgrng" : "pggrng";
      const title = POI[num(o.fields[`${how}.poi`]) - 1];
      const [lo, hi] = [num(o.fields[`${how}.min`]), num(o.fields[`${how}.max`])];
      const c = coordinatesOf(o);
      if (!title || fn === undefined || (how === "pggrng" && second === undefined) || !c || !Number.isFinite(lo) || !Number.isFinite(hi)) continue;
      take({ kind: "point", fn, x: c.x, y: c.y, title, within: [lo, hi], ...(second === undefined ? {} : { other: second }) }, [o, ...c.of]);
    }
    if (o.type === "number" && "dydx_g" in o.fields && fn !== undefined) {
      const point = byId.get(on[1] ?? "");
      const [x, value, where] = [num(point?.fields["pton_g.t"]), num(o.fields.num), point && at(point)];
      const label = under(o).filter((c) => c.type === "text");
      if (point && where && label.length === 1 && Number.isFinite(x) && Number.isFinite(value)) take({ kind: "slope", fn, x, y: where.y, value }, [o, point, ...label]);
    }
    const rel = relationOf(on[0]);
    if (rel !== undefined) {
      if (o.type === "sequence") pair(o, rel);
      const c = o.type === "point" && "conic_ctr" in o.fields && coordinatesOf(o);
      if (c) take({ kind: "point", fn: 0, rel, x: c.x, y: c.y, title: "center", text: c.text, i: 0 }, [o, ...c.of]);
      const radius = "conic_nrad" in o.fields;
      if (o.type === "number" && (radius || "conic_ecc" in o.fields)) {
        const [label] = under(o);
        const place = [num(label?.fields["an_text_.px"]), num(label?.fields["an_text_.py"])] as [number, number];
        const seg = radius ? byId.get(on[1] ?? "") : undefined;
        const ends = seg && endsOf(seg);
        if (!label || !place.every(Number.isFinite) || !Number.isFinite(num(o.fields.num)) || (radius && !ends)) continue;
        const m = { kind: "value" as const, rel, title: radius ? "radius" : "eccentricity", value: num(o.fields.num), text: words(label), at: place };
        if (seg && ends) take({ ...m, spoke: { from: ends.from, to: ends.to } }, [o, label, seg, ...ends.of]);
        else take(m, [o, label]);
      }
    }
    if (o.type === "number" && ("intg_g" in o.fields || "area_gg" in o.fields)) {
      const both = "area_gg" in o.fields;
      const ends = on.slice(both ? 2 : 1).map((id) => byId.get(id));
      const [a, b] = ends.map((e) => num(e?.fields["pton_a.t"]));
      const value = num(o.fields.num);
      const shown = under(o);
      if (fn === undefined || (both && second === undefined) || ends.length !== 2 || !ends.every((e) => e?.fields["pton_a.type"] === "1") || ![a, b, value].every(Number.isFinite)) continue;
      if (!["text", both ? "area_hint" : "integral_hint"].every((t) => shown.some((c) => c.type === t))) continue;
      take({ kind: "area", fn, a: a!, b: b!, value, ...(both ? { other: second! } : {}) }, [o, ...(ends as RawObj[]), ...shown]);
    }
  }
  return { marks, taken };
}

/**
 * One of a conic's lines from its equation. In Approximate mode the equation is
 * rounded as it's shown (x=4.041) and the file keeps nothing closer, so the line
 * is the relation's own that rounds to it.
 */
function conicLine(relation: string, title: string, equation: string): ReturnType<typeof lineOf> {
  const said = lineOf(equation);
  const terms = said && equation.includes(".") ? conicTerms(relation) : null;
  const k = terms && exactConic(terms.map((v) => ({ v, exact: null })));
  const own = k && feature(k, title === "directrix" ? "directrix" : title === "asymptote" ? "asymptotes" : "axes")?.lines;
  // Both as an equation says a line: x=c, or y=m·x+c.
  const upright = said?.b === 0;
  for (const l of own || []) {
    const by = upright ? l.a : l.b;
    if (Math.abs(by) <= 1e-9 * Math.hypot(l.a, l.b)) continue;
    const [a, b, c] = upright ? [1, 0, l.c / by] : [l.a / by, 1, l.c / by];
    if ([a - said!.a, b - said!.b, c - said!.c].every((d, i) => Math.abs(d) <= 1e-3 * Math.max(1, Math.abs([a, b, c][i]!)))) return { a, b, c };
  }
  return said;
}

/** The line a·x + b·y = c an equation says (x=1, y=3/2*x), or null where it isn't one that can be worked out. */
function lineOf(equation: string): { a: number; b: number; c: number } | null {
  const [side, is] = [equation[0], equation.slice(2)];
  if (equation[1] !== "=" || (side !== "x" && side !== "y")) return null;
  const at = (x: number) => evalNumber(is, side === "y" ? { x } : {});
  const [c, next] = [at(0), at(1)];
  if (!Number.isFinite(c) || !Number.isFinite(next)) return null;
  return side === "x" ? { a: 1, b: 0, c } : { a: c - next, b: 1, c };
}

/**
 * Whether the handheld is showing a mark it saved. When a graph changes so
 * that a result is gone (no zero between its bounds any more), the handheld
 * hides the point but saves its last place, with nothing in the file to say so
 * (checked on a real CX II CAS): it's then no longer on its graph. A function
 * that can't be worked out here is taken at the file's word.
 */
export function onItsGraph(m: Mark, functions: GraphsPage["functions"], degree: number): boolean {
  if ((m.kind !== "point" && m.kind !== "slope") || ("rel" in m && m.rel !== undefined)) return true;
  return [m.fn, "other" in m ? m.other : undefined].every((n) => {
    const text = n === undefined ? undefined : graphText({ functions }, n);
    const y = text !== undefined ? evalNumber(text, { x: m.x }, angleOf(degree)) : NaN;
    return !Number.isFinite(y) || Math.abs(y - m.y) <= 1e-4 * Math.max(1, Math.abs(y));
  });
}
