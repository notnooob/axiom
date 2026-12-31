// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import type { Giac } from "../engine/evaluate";
import { exactConic, feature, type ConicFeature, type ExactConic } from "./conics";
import type { GraphsPage } from "../state/document";
import { FAMILY_SIZE, familyMembers, graphsIn, memberFn, memberIndex, ownerFn } from "./family";
import { fnName, relName, type AnalyzeKind, type GraphWindow, type Mark, type Samples, type TraceStop } from "./model";
import { readSurd } from "./surd";

/**
 * Numbers for the Graphs page, from the engine: plot samples, a function's
 * value or slope at a point, and the Analyze Graph results. Dummy names
 * (X_, K_) keep a user's own x or k from leaking in: Giac's functions see
 * the names of whatever calls them, so every name here has a capital, which
 * nothing a student types can have (the parser folds names to lower case,
 * and the handheld takes k_ as a name too).
 */

/** Parse a Giac list of decimals; anything non-real or undefined is NaN. */
export function parseNumbers(raw: string): number[] {
  const body = raw.trim().replace(/^\[|\]$/g, "");
  if (!body) return [];
  return body.split(",").map((s) => {
    // Giac prints a negative zero as "0.-000000000000000".
    if (/^0\.-0+$/.test(s.trim())) return 0;
    const v = s.trim().replace(/e\+?/, "e");
    return /^-?[\d.]+(e-?\d+)?$/.test(v) ? Number(v) : NaN;
  });
}

/** One number; a list (a family's function asked for whole) isn't one. */
const parseNumber = (raw: string) => (raw.includes("[") ? NaN : (parseNumbers(raw)[0] ?? NaN));

const num = (v: number) => (Number.isFinite(v) ? v.toPrecision(15) : "0");

/** A function's graph, or each graph of one giving a list (graphs/family.ts). */
export async function sample(giac: Giac, f: string, n: number, w: GraphWindow, count = 320): Promise<Samples[]> {
  const h = (w.xmax - w.xmin) / count;
  const raw = await giac(`evalf(seq(${f}(${num(w.xmin)}+K_*${num(h)}),K_,0,${count}))`);
  const at = (ys: number[]) => ys.map((_, k) => w.xmin + k * h);
  const body = raw.trim().replace(/^\[|\]$/g, "");
  if (!body.includes("[") || /error/i.test(raw)) {
    const ys = parseNumbers(raw);
    return [{ n, xs: at(ys), ys }];
  }
  // A list at each x, or one undef where a condition (|x>0) rules it out.
  const rows = (body.match(/\[[^\]]*\]|[^,[\]]+/g) ?? []).map(parseNumbers);
  return Array.from({ length: Math.min(FAMILY_SIZE, Math.max(...rows.map((r) => r.length))) }, (_, i) => {
    const ys = rows.map((r) => r[i] ?? NaN);
    return { n: memberFn(n, i), xs: at(ys), ys };
  });
}

/** A relation's left − right side over a grid: vals[j][i] at x = xmin + i·hx, y = ymin + j·hy. */
export type RelGrid = { n: number; nx: number; ny: number; w: GraphWindow; vals: number[][] };

export async function sampleGrid(giac: Giac, rel: string, n: number, w: GraphWindow, nx = 160, ny = 120): Promise<RelGrid> {
  const hx = (w.xmax - w.xmin) / nx;
  const hy = (w.ymax - w.ymin) / ny;
  const raw = await giac(
    `evalf(seq(seq(${rel}(${num(w.xmin)}+Ii_*${num(hx)},${num(w.ymin)}+J_*${num(hy)}),Ii_,0,${nx}),J_,0,${ny}))`,
  );
  // Split by rows, keeping a NaN for anything that isn't a real number (undef, complex).
  const rows = raw
    .trim()
    .replace(/^\[\[|\]\]$/g, "")
    .split("],[");
  const vals = rows.map((r) => r.split(",").map((t) => (/^[-+0-9.eE]+$/.test(t.trim()) ? Number(t) : NaN)));
  return { n, nx, ny, w, vals };
}

/** A parametric curve's points at t = tmin, tmin + tstep, … up to tmax. */
export type ParSamples = { n: number; polar?: boolean; pts: [number, number][] };

export async function sampleParametric(
  giac: Giac,
  names: [string, string],
  c: { n: number; polar?: boolean; tmin: number; tmax: number; tstep: number },
): Promise<ParSamples> {
  const count = Math.min(2000, Math.floor((c.tmax - c.tmin) / c.tstep + 1e-9));
  const raw = await giac(
    `evalf(seq([${names[0]}(${num(c.tmin)}+K_*${num(c.tstep)}),${names[1]}(${num(c.tmin)}+K_*${num(c.tstep)})],K_,0,${count}))`,
  );
  const pts = raw
    .trim()
    .replace(/^\[\[|\]\]$/g, "")
    .split("],[")
    .map((p) => p.split(",").map((t) => (/^[-+0-9.eE]+$/.test(t.trim()) ? Number(t) : NaN)) as [number, number]);
  return { n: c.n, ...(c.polar ? { polar: true } : {}), pts };
}

export async function valueAt(giac: Giac, f: string, x: number): Promise<number> {
  return parseNumber(await giac(`evalf(${f}(${num(x)}))`));
}

export async function slopeAt(giac: Giac, f: string, x: number): Promise<number> {
  return parseNumber(await giac(`evalf(subst(diff(${f}(X_),X_),X_=${num(x)}))`));
}

/** Dense samples on [a,b], then narrow in three times on the best one. */
async function extremum(giac: Giac, f: string, a: number, b: number, want: "min" | "max") {
  let lo = a;
  let hi = b;
  let best = { x: NaN, y: NaN };
  for (let round = 0; round < 4; round++) {
    const count = round ? 80 : 400;
    const h = (hi - lo) / count;
    const ys = parseNumbers(await giac(`evalf(seq(${f}(${num(lo)}+K_*${num(h)}),K_,0,${count}))`));
    let bi = -1;
    ys.forEach((y, i) => {
      if (!Number.isFinite(y)) return;
      if (bi < 0 || (want === "min" ? y < ys[bi]! : y > ys[bi]!)) bi = i;
    });
    if (bi < 0) break;
    best = { x: lo + bi * h, y: ys[bi]! };
    lo = Math.max(a, best.x - 2 * h);
    hi = Math.min(b, best.x + 2 * h);
  }
  // Finish on f′(x)=0 near the best sample, so x²−4 gives x=0 rather than
  // 4.98E-7. A minimum at a bound has no such root and keeps the sample.
  if (Number.isFinite(best.x) && hi > lo) {
    const x = await rootIn(giac, `diff(${f}(X_),X_)=0`, lo, hi);
    if (Number.isFinite(x)) {
      const y = await valueAt(giac, f, x);
      if (Number.isFinite(y) && (want === "min" ? y <= best.y + 1e-9 : y >= best.y - 1e-9)) best = { x, y };
    }
  }
  return best;
}

/**
 * The roots of an equation on [a,b], left to right (or just the first). Sampled first, so a root where
 * the graph only touches the axis ((x−2)², no sign change for bisection to
 * find) and a root at an end of the interval are found too; then refined:
 * a sign change by fsolve in its bracket, a touch point by f′=0 there.
 */
export async function rootsIn(giac: Giac, equation: string, a: number, b: number, touch = true, firstOnly = false): Promise<number[]> {
  const found: number[] = [];
  const take = (r: number) => {
    if (!found.some((f) => Math.abs(f - r) <= 1e-9 * Math.max(1, Math.abs(r)))) found.push(r);
    return firstOnly;
  };
  const [lhs, rhs] = equation.split("=");
  const g = `(${lhs})-(${rhs ?? "0"})`;
  const count = firstOnly ? 400 : 1600;
  const h = (b - a) / count;
  const ys = parseNumbers(await giac(`evalf(seq(subst(${g},X_=${num(a)}+K_*${num(h)}),K_,0,${count}))`));
  const xs = ys.map((_, k) => a + k * h);
  // The size of g for "zero to rounding": the median sample, as a pole (tan) makes the largest meaningless.
  const sizes = ys.filter(Number.isFinite).map(Math.abs).sort((p, q) => p - q);
  const scale = Math.max(1, sizes[Math.floor(sizes.length / 2)] ?? 1);
  const valueAtX = async (x: number) => parseNumbers(await giac(`evalf(subst(${g},X_=${num(x)}))`))[0] ?? NaN;
  const inside = (x: number) => Number.isFinite(x) && x >= a - 1e-9 && x <= b + 1e-9;
  /** The sign change in [lo,hi] (g(lo) = ylo) by halving, to double precision; undefined if g breaks off inside. */
  const bisect = async (lo: number, hi: number, ylo: number): Promise<number | undefined> => {
    for (let k = 0; k < 60 && hi - lo > 1e-15 * Math.max(1, Math.abs(lo)); k++) {
      const m = (lo + hi) / 2;
      const ym = await valueAtX(m);
      if (!Number.isFinite(ym)) return undefined;
      if (ym === 0) return m;
      if (Math.sign(ym) === Math.sign(ylo)) [lo, ylo] = [m, ym];
      else hi = m;
    }
    return (lo + hi) / 2;
  };
  // A root is accepted only when g is zero to rounding there: x·ℯ^(3x) is
  // −2.5E−5 at x=−4, tiny beside 6.5E5 at x=4, but no root.
  for (let i = 0; i < ys.length; i++) {
    const y = ys[i]!;
    if (!Number.isFinite(y)) continue;
    if (y === 0) {
      if (take(xs[i]!)) return found;
      continue;
    }
    // Coming in from where g is undefined (the edge of ln's or √'s domain): a
    // root can sit between the edge and this sample, unseen by the grid.
    const before = ys[i - 1];
    if (before !== undefined && !Number.isFinite(before)) {
      let [out, inn] = [xs[i - 1]!, xs[i]!];
      for (let k = 0; k < 60; k++) {
        const m = (out + inn) / 2;
        if (Number.isFinite(await valueAtX(m))) inn = m;
        else out = m;
      }
      const edge = await valueAtX(inn);
      if (Number.isFinite(edge) && edge * y < 0) {
        const r = parseNumbers(await giac(`fsolve(${g}=0,X_=${num(inn)}..${num(xs[i]!)})`)).find(inside);
        if (r !== undefined && Math.abs(await valueAtX(r)) <= 1e-6 * scale && take(r)) return found;
      }
    }
    const next = ys[i + 1];
    if (next !== undefined && !Number.isFinite(next)) {
      let [inn, out] = [xs[i]!, xs[i + 1]!];
      for (let k = 0; k < 60; k++) {
        const m = (out + inn) / 2;
        if (Number.isFinite(await valueAtX(m))) inn = m;
        else out = m;
      }
      const edge = await valueAtX(inn);
      if (Number.isFinite(edge) && edge * y < 0) {
        const r = parseNumbers(await giac(`fsolve(${g}=0,X_=${num(xs[i]!)}..${num(inn)})`)).find(inside);
        if (r !== undefined && Math.abs(await valueAtX(r)) <= 1e-6 * scale && take(r)) return found;
      }
    }
    if (next !== undefined && Number.isFinite(next) && y * next < 0) {
      // Giac's bisection finds nothing when the root sits on the bracket's end to rounding
      // (2^x−x² at the sample 4.0, a hair below 0): halving the bracket here finds it.
      const r = parseNumbers(await giac(`fsolve(${g}=0,X_=${num(xs[i]!)}..${num(xs[i + 1]!)})`)).find(inside) ?? (await bisect(xs[i]!, xs[i + 1]!, y));
      // A jump through a pole changes sign too; only a real root counts.
      if (r !== undefined && Math.abs(await valueAtX(r)) <= 1e-6 * Math.max(Math.abs(y), Math.abs(next)) && take(r)) return found;
      continue;
    }
    // A touch point: |g| has a small local minimum here.
    const prev = ys[i - 1];
    // A candidate is small beside the whole graph; only an exact zero (below) is accepted.
    if (!touch || Math.abs(y) > 1e-2 * scale) continue;
    const lower = (v: number | undefined) => v === undefined || !Number.isFinite(v) || Math.abs(y) <= Math.abs(v);
    if (!lower(prev) || !lower(next)) continue;
    // Not where g has died away (2^x near −1000): that's no touch, and fsolve never comes back from numbers so small.
    if (![prev, y, next].some((v) => v !== undefined && Math.abs(v) > 1e-150)) continue;
    const lo = xs[Math.max(0, i - 1)]!;
    const hi = xs[Math.min(xs.length - 1, i + 1)]!;
    const r = parseNumbers(await giac(`fsolve(diff(${g},X_)=0,X_=${num(lo)}..${num(hi)})`)).find(inside);
    // A touch point's value is zero to rounding: (x−2)² gives ~1E−30 there.
    if (r !== undefined && Math.abs(await valueAtX(r)) <= 1e-12 * Math.max(1, scale) && take(r)) return found;
    // An end of the interval that is a root: the minimum of |g| sits on it.
    for (const end of [a, b]) if (Math.abs(end - xs[i]!) < h / 2 && Math.abs(await valueAtX(end)) <= 1e-12 * Math.max(1, scale) && take(end)) return found;
  }
  // A root sitting exactly on an end of the interval (5cos(t)−4cos(5t/2)=1 at t=4π).
  for (const end of [a, b]) {
    const v = await valueAtX(end);
    if (Number.isFinite(v) && Math.abs(v) <= 1e-12 * Math.max(1, scale) && take(end)) return found;
  }
  return found.sort((p, q) => p - q);
}

/** The leftmost root of an equation on [a,b], or NaN. */
export async function rootIn(giac: Giac, equation: string, a: number, b: number, touch = true): Promise<number> {
  return (await rootsIn(giac, equation, a, b, touch, true))[0] ?? NaN;
}

/**
 * Where Graph Trace stops and what it calls the place, as the handheld's trace
 * does: each zero, minimum and maximum in the window, and the y-intercept.
 * Where two meet, a zero wins over the y-intercept, which wins over an
 * extremum (x³−3x at 0 reads "zero"; x²−4 at 0 reads "y-intercept").
 */
export async function traceStops(giac: Giac, f: string, w: GraphWindow): Promise<TraceStop[]> {
  const found: TraceStop[] = [];
  const add = (x: number, label: TraceStop["label"]) => {
    if (Number.isFinite(x) && !found.some((s) => Math.abs(s.x - x) <= 1e-9 * Math.max(1, Math.abs(x)))) found.push({ x, label });
  };
  for (const x of await rootsIn(giac, `${f}(X_)=0`, w.xmin, w.xmax)) add(x, "zero");
  if (w.xmin < 0 && w.xmax > 0 && Number.isFinite(await valueAt(giac, f, 0))) add(0, "y-intercept");
  // f′ changes sign at an extremum (touch=false: x³ has none at 0); the neighbours say which.
  const h = (w.xmax - w.xmin) * 1e-4;
  for (const x of await rootsIn(giac, `diff(${f}(X_),X_)=0`, w.xmin, w.xmax, false)) {
    const [l, m, r] = parseNumbers(await giac(`evalf([${f}(${num(x - h)}),${f}(${num(x)}),${f}(${num(x + h)})])`));
    if (!Number.isFinite(l!) || !Number.isFinite(m!) || !Number.isFinite(r!)) continue;
    if (m! <= l! && m! <= r!) add(x, "minimum");
    else if (m! >= l! && m! >= r!) add(x, "maximum");
  }
  return found.sort((p, q) => p.x - q.x);
}

/** Run an Analyze Graph tool over [a,b]. Null when nothing is found there. */
export async function analyze(
  giac: Giac,
  type: AnalyzeKind,
  fn: number,
  name: string,
  other: string | undefined,
  a: number,
  b: number,
  otherN?: number,
): Promise<Mark | null> {
  const point = async (x: number, title: string): Promise<Mark | null> => {
    if (!Number.isFinite(x)) return null;
    const y = await valueAt(giac, name, x);
    return Number.isFinite(y) ? { kind: "point", fn, x, y, title, within: [a, b], ...(type === "intersection" && otherN !== undefined ? { other: otherN } : {}) } : null;
  };
  switch (type) {
    case "zero":
      return point(await rootIn(giac, `${name}(X_)=0`, a, b), "zero");
    case "inflection":
      // f″ has to change sign: x⁴ has no inflection at 0.
      return point(await rootIn(giac, `diff(${name}(X_),X_,2)=0`, a, b, false), "inflection");
    case "intersection":
      if (other === undefined) return null;
      return point(await rootIn(giac, `${name}(X_)=${other}(X_)`, a, b), "intersection");
    case "min":
    case "max": {
      const e = await extremum(giac, name, a, b, type);
      return Number.isFinite(e.y)
        ? { kind: "point", fn, x: e.x, y: e.y, title: type === "min" ? "minimum" : "maximum", within: [a, b] }
        : null;
    }
    case "bounded": {
      // The area between the two graphs: ∫|f − g| over the bounds, always positive.
      if (other === undefined || otherN === undefined) return null;
      const v = parseNumber(await giac(`evalf(romberg(abs(${name}(X_)-${other}(X_)),X_,${num(a)},${num(b)}))`));
      return Number.isFinite(v) ? { kind: "area", fn, other: otherN, a, b, value: v } : null;
    }
    case "integral": {
      const v = parseNumber(await giac(`evalf(integrate(${name}(X_),X_,${num(a)},${num(b)}))`));
      return Number.isFinite(v) ? { kind: "area", fn, a, b, value: v } : null;
    }
  }
}

/** dy/dx at x of function fn's graph, or null where it has none (a corner, off its domain). */
export async function slopeMark(giac: Giac, fn: number, name: string, x: number): Promise<Mark | null> {
  const [y, value] = [await valueAt(giac, name, x), await slopeAt(giac, name, x)];
  return Number.isFinite(y) && Number.isFinite(value) ? { kind: "slope", fn, x, y, value } : null;
}

let conicCount = 0;
/** The conic a relation's engine function (left − right) is, or null. Exact from exact coefficients, as the handheld answers; decimals when approx. */
export async function conicOf(giac: Giac, name: string, approx: boolean): Promise<ExactConic | null> {
  // Ax²+Bxy+Cy²+Dx+Ey+F from the derivatives at the origin.
  const at0 = (d: string) => `subst(${d},[X_,Y_],[0,0])`;
  // A name of its own: two of these can be asking at once.
  const P = `P${++conicCount}_`;
  const terms = [at0(`diff(${P},X_,2)/2`), at0(`diff(diff(${P},X_),Y_)`), at0(`diff(${P},Y_,2)/2`), at0(`diff(${P},X_)`), at0(`diff(${P},Y_)`), at0(P)];
  await giac(`${P}:=expand(${name}(X_,Y_))`);
  // Second degree in x and y together, or it isn't a conic.
  const degree = Number((await giac(`degree(subst(${P},[X_,Y_],[T_*X_,T_*Y_]),T_)`)).trim());
  const read = async (of: string) => (degree === 2 ? await giac(of) : "").trim().replace(/^\[|\]$/g, "").split(",");
  const exact = await read(`[${terms.join(",")}]`);
  const coeffs = (await read(`evalf([${terms.join(",")}])`)).map(Number);
  await giac(`purge(${P})`);
  if (coeffs.length !== 6 || coeffs.some((v) => !Number.isFinite(v))) return null;
  return exactConic(coeffs.map((v, i) => (approx || exact.length !== 6 ? { v, exact: null } : readSurd(exact[i]!, v))));
}

/** The Analyze Conics item each mark's title is from. */
const CONIC_ITEM: Record<string, ConicFeature> = {
  center: "center",
  vertex: "vertices",
  focus: "foci",
  "axis of symmetry": "axes",
  directrix: "directrix",
  asymptote: "asymptotes",
  radius: "radius",
  eccentricity: "eccentricity",
  "latus rectum": "latus",
};
const POINT_KIND: Record<string, AnalyzeKind> = { zero: "zero", minimum: "min", maximum: "max", inflection: "inflection", intersection: "intersection" };

/**
 * A page's marks worked out again on its graphs as they are now, each that has
 * moved or gone with what it is now: the handheld's follow their graph when it's
 * edited or a slider moves it, and hide while there's nothing to show (checked on
 * a real CX II CAS). One that hasn't moved keeps its own numbers, so a page only
 * looked at is left as it was. decimal: how Analyze Conics writes a number with no exact form.
 */
export async function followMarks(giac: Giac, p: Pick<GraphsPage, "id" | "window" | "marks" | "functions">, approx: boolean, decimal: (v: number) => string): Promise<Map<Mark, Mark>> {
  const w = p.window;
  const conics = new Map<number, Promise<ExactConic | null>>();
  const graphs = new Set(graphsIn({ functions: p.functions }));
  const sizes = new Map<number, Promise<number>>();
  /** Whether the page has this graph now. A family whose list isn't in its text is asked how long it is: a place it hasn't got would stop the engine. */
  const drawn = async (fn: number) => {
    const n = ownerFn(fn);
    const f = p.functions.find((g) => g.n === n);
    if (graphs.has(fn) || !f || familyMembers(f.text)) return graphs.has(fn);
    if (!sizes.has(n)) sizes.set(n, sample(giac, fnName(p.id, n), n, w, 8).then((s) => s.filter((g) => memberIndex(g.n) >= 0).length));
    return memberIndex(fn) < (await sizes.get(n)!);
  };
  const now = async (m: Mark): Promise<Mark | null> => {
    if ("rel" in m && m.rel !== undefined) {
      const item = CONIC_ITEM[m.title ?? ""];
      if (!item) return m;
      if (!conics.has(m.rel)) conics.set(m.rel, conicOf(giac, relName(p.id, m.rel), approx));
      const k = await conics.get(m.rel)!;
      const res = k && feature(k, item, decimal);
      if (!res) return null;
      const i = "i" in m && m.i !== undefined ? m.i : p.marks.filter((o) => "rel" in o && o.rel === m.rel && o.title === m.title).indexOf(m);
      const found = m.kind === "point" ? res.points[i] : m.kind === "line" ? res.lines[i] : m.kind === "chord" ? res.chords[i] : res.values[0];
      return found ? ({ ...m, ...found } as Mark) : null;
    }
    if (!("fn" in m)) return m;
    const name = fnName(p.id, m.fn);
    const other = "other" in m ? m.other : undefined;
    if (!(await drawn(m.fn)) || (other !== undefined && !(await drawn(other)))) return null;
    const again = (kind: AnalyzeKind, a: number, b: number) => analyze(giac, kind, m.fn, name, other === undefined ? undefined : fnName(p.id, other), a, b, other);
    if (m.kind === "slope") return slopeMark(giac, m.fn, name, m.x);
    if (m.kind === "area") return again(other === undefined ? "integral" : "bounded", m.a, m.b);
    const kind = POINT_KIND[m.title ?? ""];
    if (!kind) {
      const y = await valueAt(giac, name, m.x);
      return Number.isFinite(y) ? { ...m, y } : null;
    }
    // One from before its bounds were kept is looked for close about where it was, as it's written for the handheld (tns/marks.ts).
    const near = (w.xmax - w.xmin) / 200;
    const found = await again(kind, ...(m.within ?? ([m.x - near, m.x + near] as [number, number])));
    if (found?.kind !== "point" || m.within) return found;
    const { within: _, ...rest } = found;
    return rest;
  };
  const out = new Map<Mark, Mark>();
  for (const m of p.marks) {
    const n = await now(m);
    if (!n) {
      if (!m.gone) out.set(m, { ...m, gone: true });
    } else if (m.gone || moved(m, n, w)) {
      const { gone: _, ...shown } = n;
      out.set(m, shown as Mark);
    }
  }
  return out;
}

/** Whether a mark worked out again is anywhere else: by more than two ways of working out the same place can differ. */
function moved(m: Mark, n: Mark, w: GraphWindow): boolean {
  const far = (a: number, b: number, size: number) => Math.abs(a - b) > 1e-5 * Math.max(size, 1e-300);
  const [dx, dy] = [w.xmax - w.xmin, w.ymax - w.ymin];
  const ends = (a: [number, number], b: [number, number]) => far(a[0], b[0], dx) || far(a[1], b[1], dy);
  const value = (a: number, b: number) => Math.abs(a - b) > 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
  if (m.kind === "point" && n.kind === "point") return far(m.x, n.x, dx) || far(m.y, n.y, Math.max(dy, Math.abs(n.y)));
  if (m.kind === "slope" && n.kind === "slope") return far(m.y, n.y, Math.max(dy, Math.abs(n.y))) || value(m.value, n.value);
  if (m.kind === "line" && n.kind === "line") {
    // The same line has the same direction and distance from the origin, whatever its a, b and c are times.
    const unit = (l: { a: number; b: number; c: number }) => ((r) => [l.a / r, l.b / r, l.c / r])(Math.hypot(l.a, l.b) * (l.a < -1e-12 * Math.abs(l.b) || (Math.abs(l.a) <= 1e-12 * Math.abs(l.b) && l.b < 0) ? -1 : 1));
    const [s, t] = [unit(m), unit(n)];
    return value(s[0]!, t[0]!) || value(s[1]!, t[1]!) || far(s[2]!, t[2]!, Math.hypot(dx, dy));
  }
  if (m.kind === "chord" && n.kind === "chord") return ends(m.from, n.from) || ends(m.to, n.to);
  return "value" in m && "value" in n && value(m.value, n.value);
}

/** A relation's curve as paths through the grid, for Graph Trace: anticlockwise when closed, left to right when not. */
export type RelPath = { pts: [number, number][]; closed: boolean; len: number[] };

/**
 * The edge where left = right, found cell by cell as drawRelation finds it,
 * with the pieces joined into paths through the cell edges they share.
 */
export function relationPaths(grid: RelGrid): RelPath[] {
  const { nx, ny, vals, w } = grid;
  const X = (i: number) => w.xmin + (i / nx) * (w.xmax - w.xmin);
  const Y = (j: number) => w.ymin + (j / ny) * (w.ymax - w.ymin);
  const points = new Map<string, [number, number]>();
  const links = new Map<string, string[]>();
  const link = (p: string, q: string) => {
    links.set(p, [...(links.get(p) ?? []), q]);
    links.set(q, [...(links.get(q) ?? []), p]);
  };
  const limit = 1e6 * (Math.abs(w.xmax - w.xmin) + Math.abs(w.ymax - w.ymin));
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const [a, b, c, d] = [vals[j]?.[i], vals[j]?.[i + 1], vals[j + 1]?.[i], vals[j + 1]?.[i + 1]];
      if ([a, b, c, d].some((v) => v === undefined || !Number.isFinite(v))) continue;
      if (Math.max(Math.abs(a!), Math.abs(b!), Math.abs(c!), Math.abs(d!)) > limit) continue;
      const hit: string[] = [];
      const edge = (id: string, p: number, q: number, x0: number, y0: number, x1: number, y1: number) => {
        if (p <= 0 === q <= 0) return;
        const t = p / (p - q);
        points.set(id, [x0 + t * (x1 - x0), y0 + t * (y1 - y0)]);
        hit.push(id);
      };
      edge(`h${i},${j}`, a!, b!, X(i), Y(j), X(i + 1), Y(j));
      edge(`v${i + 1},${j}`, b!, d!, X(i + 1), Y(j), X(i + 1), Y(j + 1));
      edge(`h${i},${j + 1}`, d!, c!, X(i + 1), Y(j + 1), X(i), Y(j + 1));
      edge(`v${i},${j}`, c!, a!, X(i), Y(j + 1), X(i), Y(j));
      for (let k = 0; k + 1 < hit.length; k += 2) link(hit[k]!, hit[k + 1]!);
    }
  const used = new Set<string>();
  const walk = (from: string): string[] => {
    const out = [from];
    used.add(from);
    for (let at = from; ; ) {
      const next = (links.get(at) ?? []).find((q) => !used.has(q));
      if (!next) break;
      used.add(next);
      out.push(next);
      at = next;
    }
    return out;
  };
  const paths: RelPath[] = [];
  // Open paths start at an end (a point with one link); then the loops.
  const ends = [...links.keys()].filter((k) => links.get(k)!.length === 1);
  for (const start of [...ends, ...links.keys()]) {
    if (used.has(start)) continue;
    const ids = walk(start);
    if (ids.length < 2) continue;
    let pts = ids.map((id) => points.get(id)!);
    const closed = (links.get(ids.at(-1)!) ?? []).includes(ids[0]!) && ids.length > 2;
    if (closed) {
      pts.push(pts[0]!);
      let area = 0;
      for (let k = 0; k + 1 < pts.length; k++) area += pts[k]![0] * pts[k + 1]![1] - pts[k + 1]![0] * pts[k]![1];
      if (area < 0) pts = pts.reverse();
    } else if (pts[0]![0] > pts.at(-1)![0]) pts = pts.reverse();
    const len = [0];
    for (let k = 1; k < pts.length; k++) len.push(len[k - 1]! + Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]));
    paths.push({ pts, closed, len });
  }
  return paths.sort((p, q) => q.len.at(-1)! - p.len.at(-1)!);
}

/** The point a distance `at` along a path: a loop wraps round, an open path stops at its ends. */
export function pointAlong(path: RelPath, at: number): [number, number] {
  const total = path.len.at(-1)!;
  const s = path.closed ? ((at % total) + total) % total : Math.max(0, Math.min(total, at));
  let k = 1;
  while (k < path.len.length - 1 && path.len[k]! < s) k++;
  const [s0, s1] = [path.len[k - 1]!, path.len[k]!];
  const t = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
  const [p, q] = [path.pts[k - 1]!, path.pts[k]!];
  return [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
}

/** Where Graph Trace starts on a relation's curve: 15° round from its centre (1.93, 0.518 on x²+y²=4, as on the handheld). */
export function relationStart(path: RelPath): number {
  if (!path.closed) return path.len.at(-1)! / 2;
  const n = path.pts.length - 1;
  const cx = path.pts.slice(0, n).reduce((s, p) => s + p[0], 0) / n;
  const cy = path.pts.slice(0, n).reduce((s, p) => s + p[1], 0) / n;
  let best = 0;
  let gap = Infinity;
  for (let k = 0; k < n; k++) {
    const a = Math.atan2(path.pts[k]![1] - cy, path.pts[k]![0] - cx);
    const d = Math.abs(a - Math.PI / 12);
    if (d < gap) [gap, best] = [d, path.len[k]!];
  }
  return best;
}

/** The distance along a path of its point nearest (x, y), for the pointer. */
export function nearestAlong(path: RelPath, x: number, y: number): number {
  let best = 0;
  let gap = Infinity;
  for (let k = 0; k < path.pts.length; k++) {
    const d = Math.hypot(path.pts[k]![0] - x, path.pts[k]![1] - y);
    if (d < gap) [gap, best] = [d, path.len[k]!];
  }
  return best;
}

/** A slope field: slopes[j][i] at the centre of cell (i, j) of a res × res grid over the window. */
export type SlopeField = { res: number; w: GraphWindow; slopes: number[][] };

export async function sampleField(giac: Giac, f: string, w: GraphWindow, res: number): Promise<SlopeField> {
  const hx = (w.xmax - w.xmin) / res;
  const hy = (w.ymax - w.ymin) / res;
  const raw = await giac(
    `evalf(seq(seq(${f}(${num(w.xmin)}+(Ii_+0.5)*${num(hx)},${num(w.ymin)}+(J_+0.5)*${num(hy)}),Ii_,0,${res - 1}),J_,0,${res - 1}))`,
  );
  const rows = raw
    .trim()
    .replace(/^\[\[|\]\]$/g, "")
    .split("],[");
  return { res, w, slopes: rows.map((r) => r.split(",").map((t) => (/^[-+0-9.eE]+$/.test(t.trim()) ? Number(t) : NaN))) };
}

/**
 * The solution through (x0, y0), by Euler's method or Runge–Kutta (RK4), from
 * x0 out to Plot End and back to Plot Start: a point each Plot Step, worked
 * in `iterations` smaller steps between.
 */
export async function solveDE(
  giac: Giac,
  f: string,
  x0: number,
  y0: number,
  s: { method: "Euler" | "Runge-Kutta"; iterations: number; start: number; end: number; step: number },
): Promise<[number, number][]> {
  const h = s.step / Math.max(1, Math.round(s.iterations));
  const it = Math.max(1, Math.round(s.iterations));
  const move =
    s.method === "Euler"
      ? "Y_:=Y_+H_*F_(X_,Y_);"
      : "K1_:=F_(X_,Y_); K2_:=F_(X_+H_/2,Y_+H_*K1_/2); K3_:=F_(X_+H_/2,Y_+H_*K2_/2); K4_:=F_(X_+H_,Y_+H_*K3_); Y_:=Y_+H_*(K1_+2*K2_+2*K3_+K4_)/6;";
  // One engine call each way: a loop that stops at the end or once the values run off.
  const run = (to: number, sign: number) => {
    const n = Math.min(4000, Math.max(0, Math.floor((Math.abs(to - x0) + 1e-9) / s.step)));
    return `((F_,X0_,Y0_,H_,N_,M_)->{ local L_,X_,Y_,K_,J_,K1_,K2_,K3_,K4_; L_:=[[X0_,Y0_]]; X_:=X0_; Y_:=Y0_; for (K_:=1;K_<=N_;K_++) { for (J_:=1;J_<=M_;J_++) { ${move} X_:=X_+H_; } Y_:=evalf(Y_); if (type(Y_)!=DOM_FLOAT || abs(Y_)>1e12) break; L_:=append(L_,[evalf(X_),Y_]); } return L_; })(${f},${num(x0)},${num(y0)},${num(sign * h)},${n},${it})`;
  };
  const parse = (raw: string): [number, number][] =>
    raw
      .trim()
      .replace(/^\[\[|\]\]$/g, "")
      .split("],[")
      .map((p) => p.split(",").map((t) => (/^[-+0-9.eE]+$/.test(t.trim()) ? Number(t) : NaN)) as [number, number])
      .filter((p) => p.length === 2 && p.every(Number.isFinite));
  const ahead = x0 < s.end ? parse(await giac(run(s.end, 1))) : [[x0, y0] as [number, number]];
  const back = x0 > s.start ? parse(await giac(run(s.start, -1))) : [];
  return [...back.reverse(), ...ahead.slice(back.length ? 1 : 0)];
}
