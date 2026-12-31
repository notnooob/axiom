// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * tan⁻¹(2) in an answer as the handheld writes it, π/2−tan⁻¹(1/2): of a
 * fraction above 1 it always takes the upside-down one from a quarter turn, in
 * solve(tan(x)=2,x) and angle(1+2i) too (each form checked on a real CX II
 * CAS). Only in radians: in degrees the handheld's own answer has π's in it
 * that cancel, −90·(tan⁻¹(1/2)·π/90−π)/π, and tan⁻¹(2) says the same.
 */
import { mapAst, num, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { factorsOf, isSum, over, sum, terms, times, whole, type Term } from "./roots";

/** A fraction of two whole numbers. */
type Part = { n: bigint; d: bigint };
const gcd = (m: bigint, n: bigint): bigint => (n ? gcd(n, m % n) : m < 0n ? -m : m);
const part = (n: bigint, d: bigint): Part => ({ n: n / gcd(n, d), d: d / gcd(n, d) });
const plus = (a: Part, b: Part): Part => part(a.n * b.d + b.n * a.d, a.d * b.d);
const by = (a: Part, b: Part): Part => part(a.n * b.n, a.d * b.d);

/** k·x for a whole number or a fraction k: 3·π/2, and k itself with no x. */
const multiple = ({ n, d }: Part, x: Ast): Term => {
  const size = n < 0n ? -n : n;
  return { neg: n < 0n, t: over(size === 1n ? x : times([num(String(size)), x]), num(String(d))) };
};

/** 1/q for tan⁻¹(q) with q a fraction above 1, or null. */
function upsideDown(a: Ast): Ast | null {
  if (a.k !== "call" || a.f !== "tan⁻¹" || a.args.length !== 1) return null;
  const { top, below, sign } = factorsOf(a.args[0]!);
  const [n, d] = [top, below].map((xs) => (xs.length > 1 ? null : xs.length ? whole(xs[0]!) : 1n));
  return !sign.neg && n && d && n > d ? { k: "call", f: "tan⁻¹", args: [over(num(String(d)), num(String(n)))] } : null;
}

/** A term that is a number times tan⁻¹(q) or π: which, and the number. */
function measured({ neg, t }: Term): { of: Ast; k: Part } | null {
  const { top, below, sign } = factorsOf(t);
  const [is, rest] = [top.filter((x) => whole(x) === null), top.filter((x) => whole(x) !== null)];
  if (is.length !== 1 || below.some((x) => whole(x) === null)) return null;
  const n = rest.reduce((m, x) => m * whole(x)!, 1n);
  return { of: is[0]!, k: part(neg !== sign.neg ? -n : n, below.reduce((m, x) => m * whole(x)!, 1n)) };
}

const isPi = (a: Ast) => a.k === "sym" && a.name === "π";
const has = (a: Ast, test: (x: Ast) => boolean): boolean => {
  let found = false;
  mapAst(a, (x) => (test(x) && (found = true), x));
  return found;
};
/** With a letter or a logarithm in it: before the angles, where a number is after them. */
const leads = (a: Ast) => has(a, (x) => (x.k === "sym" && !["π", "ℯ", "i"].includes(x.name)) || (x.k === "call" && x.f === "ln"));

/** outer·(ts) with each tan⁻¹(q) from a quarter turn, or null if there's none among its terms. */
function turned(ts: Term[], outer: Part): Ast | null {
  const each = ts.map((x) => ({ x, m: measured(x) }));
  if (!each.some(({ m }) => m && upsideDown(m.of))) return null;
  let quarter: Part = { n: 0n, d: 1n };
  const angles = new Map<string, { of: Ast; k: Part }>();
  const others: Term[] = [];
  for (const { x, m } of each) {
    const under = m && upsideDown(m.of);
    const angle = under ?? (m?.of.k === "call" && m.of.f === "tan⁻¹" ? m.of : null);
    if (m && angle) {
      const k = under ? part(-m.k.n, m.k.d) : m.k;
      const was = angles.get(print(angle));
      angles.set(print(angle), { of: angle, k: was ? plus(was.k, k) : k });
      if (under) quarter = plus(quarter, by(m.k, { n: 1n, d: 2n }));
    } else if (m && isPi(m.of)) quarter = plus(quarter, m.k);
    else others.push(x);
  }
  const left = [...angles.values()].filter(({ k }) => k.n);
  const pi = sym("π");
  // −(2·tan⁻¹(1/2)−π)/4 for tan⁻¹(2)/2: over one denominator, but for π/2−tan⁻¹(1/2) and tan⁻¹(1/2)+π/2.
  if (!others.length && left.length === 1 && quarter.n && (outer.n !== 1n || outer.d !== 1n)) {
    const [a, b] = [by(left[0]!.k, outer), by(quarter, outer)];
    if (!(a.n > 0n && b.n > 0n) && !(a.n === -1n && a.d === 1n && b.n === 1n && b.d === 2n)) {
      const d = (a.d * b.d) / gcd(a.d, b.d);
      const [p, q] = [(a.n * d) / a.d, (b.n * d) / b.d];
      const [g, neg] = [gcd(p, q), p < 0n];
      const inside = sum([multiple({ n: (neg ? -p : p) / g, d: 1n }, left[0]!.of), multiple({ n: (neg ? -q : q) / g, d: 1n }, pi)]);
      const t = over(g === 1n ? inside : times([num(String(g)), inside]), num(String(d)));
      return neg ? { k: "neg", a: t } : t;
    }
    [left[0]!.k, quarter, outer] = [a, b, { n: 1n, d: 1n }];
  }
  if (outer.n !== 1n || outer.d !== 1n) return null;
  const out: Term[] = [
    ...others.filter(({ t }) => leads(t)),
    ...left.sort((p, q) => Number(p.k.n < 0n) - Number(q.k.n < 0n)).map(({ of, k }) => multiple(k, of)),
    ...(quarter.n ? [multiple(quarter, pi)] : []),
    ...others.filter(({ t }) => !leads(t)),
  ];
  if (!out.length) return num("0");
  return sum(out.length === 2 && out[0]!.neg && !out[1]!.neg ? [out[1]!, out[0]!] : out);
}

/** An answer with each tan⁻¹ of a fraction above 1 written so. */
export function arctansWritten(a: Ast): Ast {
  if (!has(a, (x) => upsideDown(x) !== null)) return a;
  const go = (x: Ast): Ast => {
    if (isSum(x)) return turned(terms(x), { n: 1n, d: 1n }) ?? sum(terms(x).map(({ neg, t }) => ({ neg, t: go(t) })));
    // A number times tan⁻¹(2), or times a sum with it.
    const m = measured({ neg: false, t: x });
    const now = m && turned(isSum(m.of) ? terms(m.of) : [{ neg: false, t: m.of }], m.k);
    if (now) return now;
    switch (x.k) {
      case "bin":
        return { ...x, a: go(x.a), b: go(x.b) };
      case "neg":
        return { ...x, a: go(x.a) };
      case "call":
        // sin(x+tan⁻¹(2)) would be a cosine there: left as it is.
        return ["sin", "cos", "tan"].includes(x.f) ? x : { ...x, args: x.args.map(go) };
      case "list":
        return { ...x, items: x.items.map(go) };
      case "mat":
        return { ...x, rows: x.rows.map((r) => r.map(go)) };
      default:
        return x;
    }
  };
  return go(a);
}

/**
 * tan(tan⁻¹(2)+tan⁻¹(3)), a sine, cosine or tangent of angles added that aren't
 * all known: the handheld works it out by the addition formulas, −1, where
 * sin(2·tan⁻¹(1/2)) stays. 2·tan⁻¹(2) is such a sum, π−2·tan⁻¹(1/2).
 */
export function addsAngles(a: Ast): boolean {
  const [x] = a.k === "call" && ["sin", "cos", "tan"].includes(a.f) ? a.args : [];
  const inverse = (y: Ast) => y.k === "call" && /^(sin|cos|tan)⁻¹$/.test(y.f);
  if (!x || inverse(x) || !has(x, inverse) || has(x, (y) => y.k === "sym" && y.name !== "π") || /\d\.|\.\d/.test(print(x))) return false;
  return isSum(x) || has(x, (y) => upsideDown(y) !== null);
}
