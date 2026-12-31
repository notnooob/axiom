// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Analyze Conics: a relation that's a conic, Ax² + Bxy + Cy² + Dx + Ey + F = 0,
 * read for its centre, vertices, foci, axes of symmetry, directrices,
 * asymptotes, radius, eccentricity and latus rectum. A tilted conic (B ≠ 0)
 * is turned to line up with the axes, worked out there, and turned back.
 * Each result keeps its exact form where it has one (surd.ts), as the handheld
 * writes it: (√(7),0), y=8·√(3)/3+1, 9/2 u, 3·√(22·(√(5)+2))/11 (checked on a
 * real CX II CAS).
 */
import { add, isSum, neg, over, root, sub, surdText, times, whole, type Surd } from "./surd";

export type Conic =
  | { kind: "circle"; centre: Pt; r: number }
  | { kind: "ellipse" | "hyperbola"; centre: Pt; a: number; b: number; angle: number }
  | { kind: "parabola"; vertex: Pt; p: number; angle: number };

export type Pt = [number, number];

/** A conic whose numbers keep their exact form. */
export type ExactConic =
  | { kind: "circle"; centre: ExactPt; r: Surd }
  /** a2 and b2: the squares of half the main axis (an ellipse's long one, a hyperbola's from vertex to vertex) and half the other; along: the main axis's direction; asymptotes: a hyperbola's two directions. */
  | { kind: "ellipse" | "hyperbola"; centre: ExactPt; a2: Surd; b2: Surd; along: ExactPt; asymptotes: ExactPt[] }
  /** p: from the vertex to the focus, along the axis. */
  | { kind: "parabola"; vertex: ExactPt; p: Surd; along: ExactPt };

type ExactPt = [Surd, Surd];

export type ConicFeature = "center" | "vertices" | "foci" | "axes" | "directrix" | "asymptotes" | "radius" | "eccentricity" | "latus";

/** Each result's numbers, with what the handheld writes beside it (text). A line is a·x + b·y = c. */
export type ConicResult = {
  points: { x: number; y: number; text: [string, string]; title: string }[];
  lines: { a: number; b: number; c: number; text: string; title: string }[];
  /** The latus rectum: a chord across the conic, and its length. */
  chords: { from: [number, number]; to: [number, number]; value: number; text: string; title: string }[];
  /** spoke: the radius itself, drawn from the centre to a point of the circle. */
  values: { value: number; text: string; title: string; spoke?: { from: [number, number]; to: [number, number] } }[];
};

const tiny = (v: number, scale: number) => Math.abs(v) < 1e-9 * Math.max(1, scale);
const sum = (...xs: Surd[]) => xs.reduce(add);
const square = (x: Surd) => times(x, x);
const half = (x: Surd) => over(x, whole(2));

/** The conic with these coefficients, in decimals; null when they don't make one. */
export function classify(terms: number[]): Conic | null {
  const k = exactConic(terms.map((v) => ({ v, exact: null })));
  if (!k) return null;
  if (k.kind === "circle") return { kind: "circle", centre: [k.centre[0].v, k.centre[1].v], r: k.r.v };
  const angle = Math.atan2(k.along[1].v, k.along[0].v);
  if (k.kind === "parabola") return { kind: "parabola", vertex: [k.vertex[0].v, k.vertex[1].v], p: k.p.v, angle };
  return { kind: k.kind, centre: [k.centre[0].v, k.centre[1].v], a: Math.sqrt(k.a2.v), b: Math.sqrt(k.b2.v), angle };
}

/** The conic with these coefficients, or null when they don't make one (a pair of lines, a point, nothing). */
export function exactConic(terms: Surd[]): ExactConic | null {
  const [A, B, C, D, E, F] = terms as [Surd, Surd, Surd, Surd, Surd, Surd];
  const scale = Math.max(...[A, B, C, D, E, F].map((t) => Math.abs(t.v)));
  if (!(scale > 0)) return null;
  // Turn by φ so the xy term goes: u along the conic's own axis.
  const straight = tiny(B.v, scale);
  const phi = straight ? 0 : 0.5 * Math.atan2(B.v, A.v - C.v);
  const h = root(add(square(sub(A, C)), square(B)));
  const cos2 = straight ? whole(1) : over(sub(A, C), h);
  const c: Surd = straight ? whole(1) : { ...root(half(add(whole(1), cos2))), v: Math.cos(phi) };
  const s0 = straight ? whole(0) : root(half(sub(whole(1), cos2)));
  const s: Surd = straight ? s0 : { ...(B.v < 0 ? neg(s0) : s0), v: Math.sin(phi) };
  const a2 = straight ? A : half(sum(A, C, h));
  const c2 = straight ? C : half(sum(A, C, neg(h)));
  const d2 = add(times(D, c), times(E, s));
  const e2 = sub(times(E, c), times(D, s));
  const back = ([u, v]: ExactPt): ExactPt => [sub(times(u, c), times(v, s)), add(times(u, s), times(v, c))];
  const [alongU, alongV]: [ExactPt, ExactPt] = [[c, s], [neg(s), c]];
  // An ellipse's and a hyperbola's first vertex is the one to the right, or the top one of an upright one.
  const rightwards = (d: ExactPt): ExactPt => (d[0].v < -1e-9 ? [neg(d[0]), neg(d[1])] : d);
  if (tiny(a2.v, scale) !== tiny(c2.v, scale)) {
    // A parabola: one squared term. Written as (w − w0)² = 4p(z − z0), along u or v.
    const onU = tiny(a2.v, scale);
    const [sq, lin, other] = onU ? [c2, d2, e2] : [a2, e2, d2];
    if (tiny(lin.v, scale)) return null;
    const w0 = neg(over(half(other), sq));
    const z0 = over(sub(over(square(other), times(whole(4), sq)), F), lin);
    const p = neg(over(lin, times(whole(4), sq)));
    return { kind: "parabola", vertex: onU ? back([z0, w0]) : back([w0, z0]), p, along: onU ? alongU : alongV };
  }
  if (tiny(a2.v, scale)) return null;
  const centre = back([neg(over(half(d2), a2)), neg(over(half(e2), c2))]);
  const K = sum(neg(F), over(square(d2), times(whole(4), a2)), over(square(e2), times(whole(4), c2)));
  if (tiny(K.v, scale)) return null;
  // The conic is u²/P + v²/Q = 1 about its centre.
  const [P, Q] = [over(K, a2), over(K, c2)];
  if (a2.v * c2.v > 0) {
    if (P.v < 0) return null;
    if (Math.abs(P.v - Q.v) < 2e-9 * Math.max(P.v, Q.v)) return { kind: "circle", centre, r: root(P) };
    return P.v > Q.v ? { kind: "ellipse", centre, a2: P, b2: Q, along: alongU, asymptotes: [] } : { kind: "ellipse", centre, a2: Q, b2: P, along: rightwards(alongV), asymptotes: [] };
  }
  // A hyperbola opens along u when P > 0, else along v.
  const [m2, n2, along] = P.v > 0 ? [P, neg(Q), alongU] : [Q, neg(P), rightwards(alongV)];
  // Far out only Ax² + Bxy + Cy² counts: its two lines, straight from the coefficients, where turning gives roots of roots.
  const wide = root(sub(square(B), times(whole(4), times(A, C))));
  const lines: ExactPt[] = tiny(C.v, scale) ? [[whole(0), whole(1)], [B, neg(A)]] : [wide, neg(wide)].map((w) => [whole(1), over(sub(w, B), times(whole(2), C))]);
  // The one turned back from the main axis first.
  const t = -Math.sqrt(n2.v / m2.v);
  const first = [along[0].v - t * along[1].v, along[1].v + t * along[0].v] as const;
  const off = (d: ExactPt) => Math.abs(d[0].v * first[1] - d[1].v * first[0]) / Math.hypot(d[0].v, d[1].v);
  return { kind: "hyperbola", centre, a2: m2, b2: n2, along, asymptotes: lines.sort((p, q) => off(p) - off(q)) };
}

/**
 * What one Analyze Conics item shows for a conic; null when it doesn't apply
 * (a circle's asymptotes), where the handheld shows nothing. decimal: how a
 * number with no exact form is written.
 */
export function feature(k: ExactConic, f: ConicFeature, decimal: (v: number) => string = String): ConicResult | null {
  const out: ConicResult = { points: [], lines: [], chords: [], values: [] };
  const written = (v: Surd) => surdText(v) ?? decimal(v.v);
  const value = (v: Surd, title: string) => out.values.push({ value: v.v, text: written(v), title });
  if (f === "eccentricity") {
    value(k.kind === "circle" ? whole(0) : k.kind === "parabola" ? whole(1) : root(over(focal2(k), k.a2)), "eccentricity");
    return out;
  }
  const point = ([x, y]: ExactPt, title: string) => out.points.push({ x: x.v, y: y.v, text: [written(x), written(y)], title });
  if (k.kind === "circle") {
    if (f === "center") point(k.centre, "center");
    else if (f === "radius") {
      // Up to the right: the handheld draws it towards where the circle was clicked.
      const [x, y, r] = [k.centre[0].v, k.centre[1].v, k.r.v];
      out.values.push({ value: r, text: written(k.r), title: "radius", spoke: { from: [x, y], to: [x + (r * Math.sqrt(3)) / 2, y + r / 2] } });
    } else return null;
    return out;
  }
  const [c, s] = k.along;
  const origin = k.kind === "parabola" ? k.vertex : k.centre;
  /** The point t along the conic's main axis and n across it. */
  const at = (t: Surd, n: Surd = whole(0)): ExactPt => [sum(origin[0], times(t, c), neg(times(n, s))), sum(origin[1], times(t, s), times(n, c))];
  /** The line through a point in a direction, and its equation: x=… when it's upright, else y=…. */
  const line = (p: ExactPt, [dx, dy]: ExactPt, title: string) => {
    const k0 = sub(times(dy, p[0]), times(dx, p[1]));
    out.lines.push({ a: dy.v, b: -dx.v, c: k0.v, text: lineText(p, [dx, dy], written), title });
  };
  const across: ExactPt = [neg(s), c];
  /** Both ends of the main axis's span t each side of the centre, or a parabola's one. */
  const sides = (t: Surd): Surd[] => (k.kind === "parabola" ? [t] : [t, neg(t)]);
  const focus = k.kind === "parabola" ? k.p : root(focal2(k));
  switch (f) {
    case "center":
      if (k.kind === "parabola") return null;
      point(k.centre, "center");
      return out;
    case "vertices":
      // An ellipse's are the ends of its long axis alone, as on the handheld.
      if (k.kind === "parabola") point(k.vertex, "vertex");
      else for (const t of sides(root(k.a2))) point(at(t), "vertex");
      return out;
    case "foci":
      for (const t of sides(focus)) point(at(t), "focus");
      return out;
    case "axes":
      line(origin, [c, s], "axis of symmetry");
      if (k.kind !== "parabola") line(origin, across, "axis of symmetry");
      return out;
    case "directrix":
      for (const t of k.kind === "parabola" ? [neg(k.p)] : sides(over(times(k.a2, focus), focal2(k)))) line(at(t), across, "directrix");
      return out;
    case "asymptotes": {
      if (k.kind !== "hyperbola") return null;
      for (const d of k.asymptotes) line(origin, d, "asymptote");
      return out;
    }
    case "latus": {
      const reach = k.kind === "parabola" ? times(whole(2), k.p) : over(times(k.b2, root(k.a2)), k.a2);
      const length = times(whole(reach.v < 0 ? -2 : 2), reach);
      // The left (or lower) focus' comes first, as the handheld numbers them.
      for (const t of sides(focus).reverse()) {
        // From its upper end, or the right one of a level chord.
        const [from, to] = [at(t, reach), at(t, neg(reach))].sort((p, q) => (Math.abs(p[1].v - q[1].v) > 1e-9 ? q[1].v - p[1].v : q[0].v - p[0].v)) as [ExactPt, ExactPt];
        out.chords.push({ from: [from[0].v, from[1].v], to: [to[0].v, to[1].v], value: length.v, text: written(length), title: "latus rectum" });
      }
      return out;
    }
    default:
      return null;
  }
}

/** The distance from the centre to a focus, squared. */
const focal2 = (k: { kind: "ellipse" | "hyperbola"; a2: Surd; b2: Surd }) => (k.kind === "ellipse" ? sub(k.a2, k.b2) : add(k.a2, k.b2));

/** A line's equation as the handheld writes it: x=1, y=0, y=-x+2·√(2). */
function lineText(p: ExactPt, [dx, dy]: ExactPt, written: (v: Surd) => string): string {
  if (tiny(dx.v, Math.abs(dy.v))) return `x=${written(p[0])}`;
  const m = over(dy, dx);
  if (tiny(m.v, 1)) return `y=${written(p[1])}`;
  const [slope, up] = [written(m), sub(p[1], times(m, p[0]))];
  const mx = slope === "1" ? "x" : slope === "-1" ? "-x" : isSum(m) ? `(${slope})*x` : `${slope}*x`;
  const k = written(up);
  return `y=${mx}${tiny(up.v, 1) ? "" : k.startsWith("-") ? k : `+${k}`}`;
}
