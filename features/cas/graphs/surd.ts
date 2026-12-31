// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Numbers that keep their exact form where it's a sum of fractions times
 * roots: square roots (8·√3/3+1), and square roots of p+q·√n
 * (3·√(55·(13·√5+30))/55), which a tilted conic's answers are, for the results
 * the handheld writes exactly on a graph (Analyze Conics). Each has its decimal
 * value too, which is all that's left of one that has no such form (a root of
 * three terms) or came from a decimal.
 */

type Frac = { n: bigint; d: bigint };
/**
 * f times a root: √r, or √(r·(p+q·√n)) with p and q sharing no factor and
 * p+q·√n > 0. r has no square in it, and is 1 for a plain number.
 */
type Term = { f: Frac; r: bigint; in?: { p: bigint; q: bigint; n: bigint } };
export type Surd = { v: number; exact: Term[] | null };

const gcd = (a: bigint, b: bigint): bigint => (b ? gcd(b, a % b) : a < 0n ? -a : a);
const frac = (n: bigint, d: bigint): Frac => {
  const g = gcd(n, d) * (d < 0n ? -1n : 1n);
  return { n: n / g, d: d / g };
};
const ZERO: Frac = { n: 0n, d: 1n };
const plus = (a: Frac, b: Frac) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
const mul = (a: Frac, b: Frac) => frac(a.n * b.n, a.d * b.d);
/** Past this the exact form is no use to read, and a square root's factors take too long to find. */
const LONG = 10n ** 12n;

/** n = k²·m with m free of squares. */
function squares(n: bigint): { k: bigint; m: bigint } {
  let k = 1;
  let m = Number(n);
  for (let p = 2; p * p <= m; p++) while (m % (p * p) === 0) [m, k] = [m / (p * p), k * p];
  return { k: BigInt(k), m: BigInt(m) };
}
/** √a when that's a fraction. */
function rational(a: Frac): Frac | null {
  if (a.n < 0n) return null;
  const whole = (n: bigint) => {
    if (n < 2n) return n;
    // Newton's way down to the whole part of √n.
    let r = 1n << BigInt((n.toString(2).length + 1) >> 1);
    for (let next = (r + n / r) >> 1n; next < r; next = (r + n / r) >> 1n) r = next;
    return r * r === n ? r : null;
  };
  const [n, d] = [whole(a.n), whole(a.d)];
  return n === null || d === null ? null : { n, d };
}

const inexact = (v: number): Surd => ({ v, exact: null });
const plain = (f: Frac, r = 1n): Term => ({ f, r });
const same = (a: Term, b: Term) => a.r === b.r && a.in?.p === b.in?.p && a.in?.q === b.in?.q && a.in?.n === b.in?.n;

/** a+b·√n, from terms that make one; null for any others. */
type Pair = { a: Frac; b: Frac; n: bigint };
function pair(terms: Term[]): Pair | null {
  const roots = terms.filter((t) => t.r !== 1n);
  if (terms.some((t) => t.in) || roots.length > 1) return null;
  return { a: terms.find((t) => t.r === 1n)?.f ?? ZERO, b: roots[0]?.f ?? ZERO, n: roots[0]?.r ?? 1n };
}
const terms = ({ a, b, n }: Pair): Term[] => [...(b.n ? [plain(b, n)] : []), ...(a.n ? [plain(a)] : [])];
/** Whether a+b·√n is above, below or at 0, exactly. */
function sign({ a, b, n }: Pair): number {
  const [s, t] = [a, b].map((f) => (f.n > 0n ? 1 : f.n < 0n ? -1 : 0)) as [number, number];
  if (s === t || !t) return s;
  if (!s) return t;
  const d = a.n * a.n * b.d * b.d - b.n * b.n * n * a.d * a.d;
  return d > 0n ? s : t;
}
/** a² − b²·n, which is (a+b·√n)(a−b·√n). */
const norm = ({ a, b, n }: Pair) => plus(mul(a, a), mul(mul(b, b), { n: -n, d: 1n }));

/** The terms of √(a+b·√n), which is above 0. */
function rootOf(e: Pair): Term[] | null {
  const single = (f: Frac): Term[] | null => {
    if (f.n * f.d > LONG) return null;
    const { k, m } = squares(f.n * f.d);
    return [plain(frac(k, f.d), m)];
  };
  if (!e.b.n) return single(e.a);
  // √(a+b√n) = √x ± √y with x+y = a and 4xy = b²n, when those are fractions.
  const d = e.a.n > 0n && rational(norm(e));
  if (d) {
    const half = (f: Frac) => frac(f.n, f.d * 2n);
    const [x, y] = [single(half(plus(e.a, d))), single(half(plus(e.a, { n: -d.n, d: d.d })))];
    if (!x || !y) return null;
    return e.b.n < 0n ? [...x, ...y.map((t) => ({ ...t, f: { n: -t.f.n, d: t.f.d } }))] : [...x, ...y];
  }
  // Over one denominator D: √((P+Q√n)/D) = √(D·P+D·Q√n)/D.
  const D = (e.a.d * e.b.d) / gcd(e.a.d, e.b.d);
  const [P, Q] = [e.a.n * (D / e.a.d) * D, e.b.n * (D / e.b.d) * D];
  const g = gcd(P, Q);
  if (g > LONG) return null;
  const { k, m } = squares(g);
  return [{ f: frac(k, D), r: m, in: { p: P / g, q: Q / g, n: e.n } }];
}
/** What a term's root is of: r·(p+q√n), or r. */
const inside = (t: Term): Pair => (t.in ? { a: { n: t.r * t.in.p, d: 1n }, b: { n: t.r * t.in.q, d: 1n }, n: t.in.n } : { a: { n: t.r, d: 1n }, b: ZERO, n: 1n });

/** Two terms' product, or null when it's no sum of these roots. */
function product(s: Term, t: Term): Term[] | null {
  const f = mul(s.f, t.f);
  let root: Term[] | null;
  if (!s.in && !t.in) {
    // √r·√s = g·√(rs/g²), both free of squares.
    const g = gcd(s.r, t.r);
    root = [plain({ n: g, d: 1n }, (s.r / g) * (t.r / g))];
  } else {
    const [a, b] = [inside(s), inside(t)];
    if (s.in && t.in && a.n !== b.n) return null;
    const n = s.in ? a.n : b.n;
    root = rootOf({ a: plus(mul(a.a, b.a), mul(mul(a.b, b.b), { n, d: 1n })), b: plus(mul(a.a, b.b), mul(a.b, b.a)), n });
  }
  return root && root.map((x) => ({ ...x, f: mul(x.f, f) }));
}

/** Two roots of p+q√n as one, where one is the other times some a+b√n: null where it isn't, so nothing that comes to 0 is left written out. */
function joined(s: Term, t: Term): Term[] | null {
  if (!s.in || !t.in || s.in.n !== t.in.n) return null;
  const both = product({ ...s, f: { n: 1n, d: 1n } }, { ...t, f: { n: 1n, d: 1n } });
  const ratio = both && pair(both);
  if (!ratio || (ratio.b.n && ratio.n !== s.in.n)) return null;
  // f√S + g√T = (f·√(ST)/T + g)·√T
  const over = quotient(terms(ratio), inside(t));
  const c = over && pair(collect([...over.map((x) => ({ ...x, f: mul(x.f, s.f) })), plain(t.f)]));
  if (!c) return null;
  const up = sign(c);
  if (!up) return [];
  const sq: Pair = { a: plus(mul(c.a, c.a), mul(mul(c.b, c.b), { n: c.n, d: 1n })), b: mul(mul(c.a, c.b), { n: 2n, d: 1n }), n: c.b.n ? c.n : s.in.n };
  const [e, n] = [inside(t), { n: s.in.n, d: 1n }];
  const root = rootOf({ a: plus(mul(sq.a, e.a), mul(mul(sq.b, e.b), n)), b: plus(mul(sq.a, e.b), mul(sq.b, e.a)), n: s.in.n });
  return root && root.map((x) => ({ ...x, f: { n: up < 0 ? -x.f.n : x.f.n, d: x.f.d } }));
}

/** Terms over a+b√n: times a−b√n, over a²−b²n. */
function quotient(by: Term[], e: Pair): Term[] | null {
  const d = norm(e);
  if (!d.n) return null;
  const out = by.flatMap((s) => terms({ a: e.a, b: { n: -e.b.n, d: e.b.d }, n: e.n }).map((t) => product(s, t)));
  return out.some((x) => !x) ? null : collect((out as Term[][]).flat()).map((t) => ({ ...t, f: mul(t.f, frac(d.d, d.n)) }));
}

/** Terms with the same root put together. */
function collect(all: Term[]): Term[] {
  const out: Term[] = [];
  for (let t of all) {
    const at = out.findIndex((s) => same(s, t));
    if (at >= 0) t = { ...t, f: plus(out.splice(at, 1)[0]!.f, t.f) };
    if (t.f.n) out.push(t);
  }
  return out;
}

function surd(v: number, all: Term[] | null): Surd {
  if (!all) return inexact(v);
  let exact = collect(all);
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < exact.length && !again; i++)
      for (let j = i + 1; j < exact.length && !again; j++) {
        const one = joined(exact[i]!, exact[j]!);
        if (!one) continue;
        exact = collect([...exact.filter((_, k) => k !== i && k !== j), ...one]);
        again = true;
      }
  }
  const big = (n: bigint) => n > LONG || n < -LONG;
  const long = exact.some((t) => big(t.r) || big(t.f.d) || big(t.f.n) || (t.in && (big(t.in.p) || big(t.in.q))));
  return { v: exact.length ? v : 0, exact: long ? null : exact };
}

/** A whole number or a fraction as the engine writes it ("-3/4") exactly; anything else only as its value. */
export function readSurd(text: string, value: number): Surd {
  const m = /^\(?([-+]?\d+)(?:\/(\d+))?\)?$/.exec(text.trim());
  return m && m[2] !== "0" ? surd(value, [plain(frac(BigInt(m[1]!), BigInt(m[2] ?? "1")))]) : inexact(value);
}
export const whole = (n: number): Surd => surd(n, [plain({ n: BigInt(n), d: 1n })]);

export const add = (a: Surd, b: Surd): Surd => surd(a.v + b.v, a.exact && b.exact && [...a.exact, ...b.exact]);
export const neg = (a: Surd): Surd => times(a, whole(-1));
export const sub = (a: Surd, b: Surd): Surd => add(a, neg(b));
export function times(a: Surd, b: Surd): Surd {
  const all = a.exact?.flatMap((s) => (b.exact ?? []).map((t) => product(s, t)));
  return surd(a.v * b.v, !all || !b.exact || all.some((x) => !x) ? null : (all as Term[][]).flat());
}
export function over(a: Surd, b: Surd): Surd {
  const v = a.v / b.v;
  if (!a.exact || !b.exact?.length) return inexact(v);
  const e = pair(b.exact);
  if (e) return surd(v, quotient(a.exact, e));
  // 1/(f·√E) = √E/(f·E)
  const [t, more] = b.exact;
  if (!t || more) return inexact(v);
  const top = times(a, { v: 0, exact: [{ ...t, f: { n: 1n, d: 1n } }] }).exact;
  const { a: p, b: q, n } = inside(t);
  return surd(v, top && quotient(top, { a: mul(p, t.f), b: mul(q, t.f), n }));
}
export function root(a: Surd): Surd {
  const v = Math.sqrt(a.v);
  if (a.exact?.length === 0) return whole(0);
  const e = a.exact && pair(a.exact);
  return e && sign(e) > 0 ? surd(v, rootOf(e)) : inexact(v);
}

/** a+b√n as it's typed: the positive part first, and the root before the plain number (13·√5+30, but 10−3·√5). */
const written = (all: Term[]) =>
  [...all]
    .sort((s, t) => Number(t.f.n > 0n) - Number(s.f.n > 0n) || Number(Boolean(t.in)) - Number(Boolean(s.in)) || (s.r === t.r ? 0 : s.r > t.r ? -1 : 1))
    .map((t, i) => {
      const n = t.f.n < 0n ? -t.f.n : t.f.n;
      // Nothing under the root but a sum needs no brackets of its own.
      const e: string = t.in ? written([plain({ n: t.in.q, d: 1n }, t.in.n), plain({ n: t.in.p, d: 1n })].filter((x) => x.f.n)) : `${t.r}`;
      const under = !t.in || t.r === 1n ? e : t.in.p ? `${t.r}*(${e})` : `${t.r}*${e}`;
      const top = !t.in && t.r === 1n ? `${n}` : n === 1n ? `√(${under})` : `${n}*√(${under})`;
      return `${t.f.n < 0n ? "-" : i ? "+" : ""}${top}${t.f.d === 1n ? "" : `/${t.f.d}`}`;
    })
    .join("");

/**
 * The exact form as it's typed, or null: positive terms first and roots before
 * the plain number, as the handheld orders them (2·√3+1, but 1−2·√3).
 */
export function surdText(a: Surd): string | null {
  return a.exact && (written(a.exact) || "0");
}
/** Whether it's written as more than one term, which a number in front of a variable needs brackets round. */
export const isSum = (a: Surd) => (a.exact?.length ?? 0) > 1;
