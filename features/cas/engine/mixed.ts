// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Decimals beside exact numbers, as the handheld works them out (each form
 * checked on a real CX II CAS). A number is only a decimal where a decimal
 * went into it: 2·x+0.5 keeps its 2, 5·x+2.25+4·x−1.5 is 9·x+0.75, and
 * 1.5·x·180/π is 85.9437·x. A coefficient that comes to 1 isn't written.
 *
 * A bracket with a decimal in it gives up its first coefficient where it's
 * multiplied, divided or raised: (0.5·x+1)/2 is 0.25·(x+2.) and (2·x+0.5)^2 is
 * 4·(x+0.25)^2; on its own it stays 0.5·x+1.
 */
import { mapAst, num, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { canonical, mainVar, orderSum } from "./canonical";
import { numericValue, shownDecimal, unrounded } from "./format";
import { content, decimal, factorsOf, isSum, letters, over, powers, raised, sum, terms, times, transcendental, whole, wholeDecimal, type Term } from "./roots";

/** What multiplies the letters of a term: a fraction, times numbers such as π and √(2), or all of it as one decimal. */
type Coef = { n: bigint; d: bigint; top: Ast[]; below: Ast[]; x: number | null };

const ONE: Coef = { n: 1n, d: 1n, top: [], below: [], x: null };
const isOne = (c: Coef) => c.x === null && c.n === c.d && !c.top.length && !c.below.length;
const isExactRatio = (c: Coef) => c.x === null && !c.top.length && !c.below.length;
const gcd = (m: bigint, n: bigint): bigint => (n === 0n ? (m < 0n ? -m : m) : gcd(n, m % n));
const value = (a: Ast): number => numericValue(unrounded(a));

function valueOf(c: Coef): number {
  if (c.x !== null) return c.x;
  const exact = Number(c.n) / Number(c.d);
  return c.top.length || c.below.length ? (exact * value(times(c.top))) / value(times(c.below)) : exact;
}

function ratio(n: bigint, d: bigint, top: Ast[] = [], below: Ast[] = []): Coef {
  const g = gcd(n, d) || 1n;
  const s = d < 0n ? -1n : 1n;
  return { n: (s * n) / g, d: (s * d) / g, top, below, x: null };
}
const inexact = (x: number): Coef => ({ ...ONE, x });
const isUnit = (x: number) => Math.abs(Math.abs(x) - 1) < 1e-13;

function multiply(p: Coef, q: Coef): Coef {
  if (p.x !== null || q.x !== null) return inexact(valueOf(p) * valueOf(q));
  return ratio(p.n * q.n, p.d * q.d, [...p.top, ...q.top], [...p.below, ...q.below]);
}
const inverse = (c: Coef): Coef => (c.x !== null ? inexact(1 / c.x) : ratio(c.d, c.n, c.below, c.top));
function raise(c: Coef, k: number): Coef {
  let out = ONE;
  for (let i = 0; i < Math.abs(k); i++) out = multiply(out, c);
  return k < 0 ? inverse(out) : out;
}

/** A number as its coefficient; null for anything with a letter in it, or without a value. */
function coefOf(a: Ast): Coef | null {
  if (letters(a)) return null;
  const n = whole(a);
  if (n !== null) return ratio(n, 1n);
  const v = value(a);
  if (!Number.isFinite(v)) return null;
  return decimal(a) ? inexact(v) : v === 0 ? { ...ONE, n: 0n } : { ...ONE, top: [a] };
}

type Part = { c: Coef; rest: Ast[]; below: Ast[] };

const signed = (v: number, of: Ast): Ast => (v < 0 ? { k: "neg", a: of } : of);
/** 0.25·(x+2.), 3/(2·(x+0.25)), −x. A decimal that is 1 isn't written beside letters: 0.5·(2·x+4) is x+2. */
function written({ c, rest, below }: Part): Ast {
  if (c.x !== null) {
    if (isUnit(c.x) && rest.length) return signed(c.x, over(times(rest), times(below)));
    const n = shownDecimal(Math.abs(c.x), 15);
    return signed(c.x, over(times([n, ...rest]), times(below)));
  }
  const size = c.n < 0n ? -c.n : c.n;
  const top = [...(size === 1n ? [] : [num(String(size))]), ...c.top, ...rest];
  return signed(c.n < 0n ? -1 : 1, over(times(top), times([...(c.d === 1n ? [] : [num(String(c.d))]), ...c.below, ...below])));
}

/** A term as its number and what's left. */
function parted(a: Ast): Part {
  const { top, below, sign } = factorsOf(a);
  let c: Coef = sign.neg ? { ...ONE, n: -1n } : ONE;
  const [rest, low]: [Ast[], Ast[]] = [[], []];
  for (const x of top) {
    const k = coefOf(x);
    k ? (c = multiply(c, k)) : rest.push(x);
  }
  for (const x of below) {
    const k = coefOf(x);
    k && valueOf(k) !== 0 ? (c = multiply(c, inverse(k))) : low.push(x);
  }
  return { c, rest, below: low };
}

/** Set while comDenom's answer is written: its brackets start with 1 all the same, 6·(…)/(x^2−2.16667·x+0.333333). */
let monic = false;

/** 0.5·x+1 as 0.5 and x+2., and 2·x+4 as 2 and x+2 where a decimal is beside it: the first coefficient, or what whole numbers share. A whole decimal beside a whole number shares too: 2.·x+4 is 2 and x+2, and 2.·x+3 has nothing to give. */
function firstOut(s: Ast): { c: Coef; of: Ast } | null {
  const parts = terms(orderSum(canonical(s), false, false)).map(({ neg, t }) => parted(neg ? { k: "neg", a: t } : t));
  let lead = parts[0]!.c;
  const wholes = parts.map(({ c }) => (c.x === null ? (isExactRatio(c) ? c : null) : wholeDecimal(c.x) ? ratio(BigInt(Math.round(c.x)), 1n) : null));
  const shared = (!monic || parts.every((p) => p.c.x === null)) && parts.some((p) => p.c.x === null) && wholes.every((c) => c !== null);
  if (parts.every((p) => p.c.x === null) && !shared) return null;
  if (shared) {
    const n = wholes.reduce((g, c) => gcd(g, c.n), 0n);
    const d = wholes.reduce((m, c) => (m * c.d) / gcd(m, c.d), 1n);
    lead = ratio(valueOf(lead) < 0 ? -n : n, d);
  }
  if (isOne(lead) || valueOf(lead) === 0) return null;
  const by = inverse(lead);
  return { c: lead, of: sum(parts.map((p) => asTerm({ ...p, c: multiply(p.c, by) }))) };
}
const asTerm = (p: Part): Term => {
  const t = written(p);
  return t.k === "neg" ? { neg: true, t: t.a } : { neg: false, t };
};

/** A product or quotient, its numbers brought together. */
function product(a: Ast): Ast {
  let { c, rest, below } = parted(a);
  // Whether a decimal is anywhere in it: only then do whole numbers leave a bracket here (roots.ts does the rest).
  const take = (xs: Ast[], sign: 1 | -1) =>
    xs.map((x) => {
      const n = isSum(x) ? 1 : x.k === "bin" && x.op === "^" && isSum(x.a) ? Number(whole(x.b) ?? 0n) : 0;
      if (!n || n > 30) return x;
      const s = firstOut(n === 1 && isSum(x) ? x : (x as Extract<Ast, { k: "bin" }>).a);
      if (!s) return x;
      c = multiply(c, raise(s.c, sign * n));
      return n === 1 ? s.of : { ...(x as Extract<Ast, { k: "bin" }>), a: s.of };
    });
  // On its own beside nothing but a function it stays: (0.35·x+1.)·(1.41907)^x.
  const held = !below.length && isOne(c) && rest.filter((x) => !transcendental(x)).length < 2 && rest.length > 1;
  if (!held) {
    rest = take(rest, 1);
    below = take(below, -1);
  }
  // (x+1)/(0.5·x+0.5): a bracket above and below.
  for (const x of [...rest]) {
    const at = below.findIndex((y) => print(canonical(y)) === print(canonical(x)));
    if (at < 0) continue;
    rest = rest.filter((y) => y !== x);
    below = below.filter((_, i) => i !== at);
  }
  // (2.·x+2)·(x+1) is 2·(x+1)^2.
  if (rest.filter(isSum).length > 1) rest = [...powers(rest).values()].flatMap((x) => raised(x.of, x.n));
  return written({ c, rest, below });
}

/** A sum: numbers times brackets multiplied out, and terms alike brought together. */
function total(a: Ast): Ast {
  type Group = { rest: Ast[]; below: Ast[]; cs: Coef[] };
  const groups = new Map<string, Group>();
  const add = (p: Part) => {
    const key = print(canonical(over(times(p.rest), times(p.below))));
    const g = groups.get(key) ?? { rest: p.rest, below: p.below, cs: [] };
    g.cs.push(p.c);
    groups.set(key, g);
  };
  // a+0.5·(b+c) stays: nothing else is without the main variable (eval-sum.ts).
  const v = mainVar(a);
  const without = terms(a).filter(({ t }) => v === undefined || !names(t).has(v));
  const held = without.length === 1 && terms(a).length > 1 && terms(a).every(({ t }) => t === without[0]!.t || !parted(t).rest.some(isSum)) ? without[0]!.t : null;
  const walk = (x: Ast, by: Coef): void => {
    for (const { neg, t } of terms(x)) {
      const p = parted(t);
      const c = multiply(by.x !== null && isUnit(by.x) ? ratio(by.x < 0 ? -1n : 1n, 1n) : by, neg ? { ...p.c, ...(p.c.x === null ? { n: -p.c.n } : { x: -p.c.x }) } : p.c);
      if (t !== held && p.rest.length === 1 && !p.below.length && isSum(p.rest[0]!)) walk(p.rest[0]!, c);
      else add({ ...p, c });
    }
  };
  // ln(3·x)+0.5 is ln(x)+1.59861.
  const beside = terms(a).some(({ t }) => !letters(t) && decimal(t));
  walk(beside ? mapTerms(a, (t) => (t.k === "call" && (t.f === "ln" || t.f === "log") && t.args.length === 1 && logged(t, t.args[0]!, true)) || t) : a, ONE);
  // A term that comes to nothing as a decimal leaves the number beside it one: 0.·x+2 is 2.
  let faded = false;
  const kept: Part[] = [];
  for (const { rest, below, cs } of groups.values()) {
    if (cs.some((c) => c.x !== null) || (cs.length > 1 && !cs.every(isExactRatio) && cs.some((c) => decimal(written({ c, rest: [], below: [] }))))) {
      const vs = cs.map(valueOf);
      const v = vs.reduce((p, q) => p + q, 0);
      if (Math.abs(v) <= 1e-13 * Math.max(...vs.map(Math.abs))) faded = true;
      else kept.push({ c: inexact(v), rest, below });
      continue;
    }
    const [plain, other] = [cs.filter(isExactRatio), cs.filter((c) => !isExactRatio(c))];
    const n = plain.reduce((p, q) => ratio(p.n * q.d + q.n * p.d, p.d * q.d), ratio(0n, 1n));
    if (n.n !== 0n) kept.push({ c: n, rest, below });
    for (const c of other) kept.push({ c, rest, below });
  }
  const number = kept.filter((p) => !p.rest.length && !p.below.length);
  if (faded && number.length) {
    const v = number.reduce((s, p) => s + valueOf(p.c), 0);
    return sum([...kept.filter((p) => !number.includes(p)), { c: { ...ONE, x: v }, rest: [], below: [] }].map(asTerm));
  }
  return kept.length ? sum(kept.map(asTerm)) : num(faded ? "0." : "0");
}

const names = (a: Ast): Set<string> => {
  const out = new Set<string>();
  mapAst(a, (x) => (x.k === "sym" && out.add(x.name), x));
  return out;
};

const RELATION = new Set(["=", "≠", "<", ">", "≤", "≥", "and", "or", "xor", "|"]);

export function mixed(a: Ast): Ast {
  if (!decimal(a)) return a;
  switch (a.k) {
    case "neg":
      return a.a.k === "num" ? a : product({ ...a, a: mixed(a.a) });
    case "list":
      return { ...a, items: a.items.map(mixed) };
    case "mat":
      return { ...a, rows: a.rows.map((r) => r.map(mixed)) };
    case "call": {
      const args = a.args.map(mixed);
      const [u] = args;
      if (args.length === 1 && u && letters(u)) {
        // √(2.5·x) is 1.58114·√(x), and |2·x+0.5| is 2·|x+0.25|.
        if (a.f === "√") return rooted({ ...a, args }, u, 0.5);
        if (a.f === "ln" || a.f === "log") {
          const l = logged({ ...a, args }, u, false);
          if (l) return l;
        }
        const s = a.f === "abs" && isSum(u) ? firstOut(u) : null;
        if (s) return written({ c: positive(s.c), rest: [{ ...a, args: [s.of] }], below: [] });
      }
      return constant({ ...a, args });
    }
    case "bin": {
      if (RELATION.has(a.op)) return { ...a, a: mixed(a.a), b: mixed(a.b) };
      const x = { ...a, a: mixed(a.a), b: mixed(a.b) };
      if (!letters(x)) return constant(x);
      if (a.op === "+" || a.op === "-") return total(x);
      if (a.op === "*" || a.op === "/") return product(x);
      if (a.op === "^") return power(x);
      return x;
    }
    default:
      return a;
  }
}
/** The same for comDenom's answer. */
export function mixedMonic(a: Ast): Ast {
  monic = true;
  try {
    return mixed(a);
  } finally {
    monic = false;
  }
}
/**
 * expand's partial fractions of a fraction with a decimal in it, which come back exact: 0.5/(x·(x+1)) is
 * 0.5/x−0.5/(x+1). A bracket from one typed with a decimal starts with x, 0.1/(x+0.5)−0.2/(2·x−9) of
 * 3/((−3·x−1.5)·(2·x−9)), as checked on a real CX II CAS.
 */
export function decimalFractions(a: Ast, typed: Ast): Ast {
  if (decimal(a) || !decimal(typed)) return a;
  const given: Ast[] = [];
  // 2·x+3. is a whole number's still.
  const part = (x: Ast) => terms(x).some(({ t }) => factorsOf(t).top.some((y) => decimal(y) && !letters(y) && !wholeDecimal(value(y))));
  mapAst(typed, (x) => (isSum(x) && part(x) && names(x).size === 1 && given.push(x), x));
  const at = (x: Ast, v: string, n: number) => value(mapAst(x, (y) => (y.k === "sym" && y.name === v ? num(String(n)) : y)));
  const bracket = (x: Ast): { of: Ast; by: number } | null => {
    const [v, more] = names(x);
    if (!isSum(x) || !v || more) return null;
    const [q, p] = [at(x, v, 0), at(x, v, 1) - at(x, v, 0)];
    // Only one that is p·x+q, and nought where one typed is.
    if (!Number.isFinite(p) || Math.abs(at(x, v, 3) - 3 * p - q) > 1e-9 * Math.abs(p) || !given.some((g) => names(g).has(v) && Math.abs(at(g, v, -q / p)) < 1e-9)) return null;
    return { of: { k: "bin", op: q / p < 0 ? "-" : "+", a: sym(v), b: shownDecimal(Math.abs(q / p), 15) }, by: p };
  };
  const { below } = factorsOf(typed);
  if (!below.length && !isSum(typed)) return a;
  return mapTerms(a, (t) => {
    const f = factorsOf(t);
    if (!f.below.some(letters)) return t;
    let c = 1;
    const kept = (xs: Ast[]) => xs.filter((x) => letters(x) || ((c *= value(x)), false));
    const top = kept(f.top);
    const n = c;
    c = 1;
    const low = kept(f.below);
    c = n / c;
    const parts = low.map((x) => {
      const k = x.k === "bin" && x.op === "^" ? Number(whole(x.b) ?? 0n) : 1;
      const b = k ? bracket(k > 1 ? (x as Extract<Ast, { k: "bin" }>).a : x) : null;
      if (!b) {
        // 1/((2·a−2·b)·(x+b)) is 0.5/((a−b)·(x+b)).
        const { p, q, shared, v } = isSum(x) ? content(x) : { p: 1n, q: 1n, shared: [], v: null };
        if (!v || shared.length || q !== 1n || p === 1n) return x;
        c /= Number(p);
        return v;
      }
      c /= b.by ** k;
      return raised(b.of, k)[0]!;
    });
    if (!Number.isFinite(c)) return t;
    const signed: Ast = over(times([Math.abs(Math.abs(c) - 1) < 1e-12 ? num("1") : shownDecimal(Math.abs(c), 15), ...top]), times(parts));
    return f.sign.neg !== c < 0 ? { k: "neg", a: signed } : signed;
  });
}
/** Multiplied out, on its own too: deSolve's y=1.25·x^2+c1. */
export const apart = (a: Ast): Ast => {
  const p = decimal(a) ? parted(a) : null;
  return p && p.rest.length === 1 && !p.below.length && isSum(p.rest[0]!) ? total({ k: "bin", op: "+", a, b: num("0") }) : a;
};
/** A sum's terms alike brought together: 1/x^2+1/x^2 is 2/x^2. */
export const gathered = (a: Ast): Ast => (isSum(a) ? total(a) : a);
/** factor's answer where nothing in it is multiplied: 0.5·x+1 is 0.5·(x+2.). */
export function factored(a: Ast): Ast {
  const s = isSum(a) && decimal(a) ? firstOut(a) : null;
  return s ? written({ c: s.c, rest: [s.of], below: [] }) : a;
}
const positive = (c: Coef): Coef => (c.x !== null ? inexact(Math.abs(c.x)) : { ...c, n: c.n < 0n ? -c.n : c.n });

/** A number with a decimal in it is one decimal: ln(2.5)+π. */
function constant(a: Ast): Ast {
  if (letters(a) || !decimal(a)) return a;
  const v = value(a);
  return Number.isFinite(v) ? signed(v, shownDecimal(Math.abs(v), 15)) : a;
}

/** (0.5·x)^2 is 0.25·x^2 and (2·x+0.5)^2 is 4·(x+0.25)^2; x^2. is x^2. */
function power(x: Extract<Ast, { k: "bin" }>): Ast {
  // ℯ^(2.·x) is ℯ^(2·x), where 2^(2.·x) is a decimal's power.
  if (letters(x.b)) return letters(x.a) || (x.a.k === "sym" && x.a.name === "ℯ") ? { ...x, b: mapAst(x.b, (y) => (y.k === "num" && decimal(y) && wholeDecimal(Number(y.v)) ? num(String(Math.round(Number(y.v)))) : y)) } : x;
  const e = value(x.b);
  if (!Number.isFinite(e)) return x;
  const b = Number.isInteger(e) && Math.abs(e) < 1e6 && decimal(x.b) ? signed(e, num(String(Math.abs(e)))) : x.b;
  const p = { ...x, b };
  if (e === 1) return x.a;
  if (!Number.isInteger(e)) {
    const q = decimal(x.a) ? rooted(p, x.a, e) : p;
    // x^(−1.5) is 1/x^1.5.
    return q === p && e < 0 ? over(num("1"), { ...p, b: constant({ k: "neg", a: b }) }) : q;
  }
  if (Math.abs(e) > 30 || !decimal(x.a)) return p;
  const s = isSum(x.a) ? firstOut(x.a) : null;
  if (s && e < 0) return written({ c: raise(s.c, e), rest: [], below: raised(s.of, -e) });
  if (s) return written({ c: raise(s.c, e), rest: [{ ...p, a: s.of }], below: [] });
  const { c, rest, below } = parted(x.a);
  if (isSum(x.a) || isOne(c) || !rest.length) return p;
  return written({ c: raise(c, e), rest: [{ ...p, a: over(times(rest), times(below)) }], below: [] });
}

const mapTerms = (a: Ast, f: (t: Ast) => Ast): Ast => sum(terms(a).map(({ neg, t }) => ({ neg, t: f(t) })));

/** ln(0.5·x) is ln(x)−0.693147, and ln(2·x+0.5) is ln(2·(x+0.25)); wholes: a whole number comes out too. */
function logged(a: Extract<Ast, { k: "call" }>, of: Ast, wholes: boolean): Ast | null {
  if (isSum(of)) {
    const s = decimal(of) ? firstOut(of) : null;
    return s && s.c.x === null ? { ...a, args: [written({ c: s.c, rest: [s.of], below: [] })] } : null;
  }
  const { c, rest, below } = parted(of);
  const v = valueOf(c);
  if (!(v > 0) || !rest.length || (c.x === null && (!wholes || isOne(c)))) return null;
  const n = a.f === "ln" ? Math.log(v) : Math.log10(v);
  const left: Ast = { ...a, args: [over(times(rest), times(below))] };
  return { k: "bin", op: n < 0 ? "-" : "+", a: left, b: shownDecimal(Math.abs(n), 15) };
}

/** A positive decimal out of a root, or any power that isn't whole. */
function rooted(typed: Ast, of: Ast, e: number): Ast {
  const part = isSum(of) ? firstOut(of) : null;
  const { c, rest, below } = part ? { c: part.c, rest: [part.of], below: [] } : parted(of);
  if (c.x === null && part && c.n > 0n && typed.k === "call") {
    // √(8.·x+8) is 2·√(2·(x+1)).
    let k = 1n;
    for (let m = 2n; m < 1000n && m * m <= c.n; m++) if (c.n % (m * m) === 0n) k = m;
    const under: Ast = { ...typed, args: [written({ c: ratio(c.n / (k * k), c.d), rest, below })] };
    return written({ c: ratio(k, 1n), rest: [under], below: [] });
  }
  if (c.x === null || c.x < 0) return typed;
  const inner = over(times(rest), times(below));
  const left: Ast = typed.k === "call" ? { ...typed, args: [inner] } : { ...(typed as Extract<Ast, { k: "bin" }>), a: inner };
  return written({ c: inexact(c.x ** e), rest: [left], below: [] });
}

/** An expression multiplied right out, terms alike together, as a trig function's angle is (phase.ts); null for one with a bracket under the bar as well as above it, or too long. */
export function spreadOut(a: Ast): { neg: boolean; t: Ast; letters: boolean; pi: boolean; ratio: { n: bigint; d: bigint } | null }[] | null {
  const groups = new Map<string, Part>();
  let long = false;
  const add = (p: Part) => {
    // x/x, once (x+1)/x is apart.
    const [up, down] = [powers(p.rest), powers(p.below)];
    for (const [key, x] of up) {
      const y = down.get(key);
      if (!y) continue;
      const n = Math.min(x.n, y.n);
      x.n -= n;
      y.n -= n;
    }
    const of = (m: typeof up) => [...m.values()].flatMap((x) => raised(x.of, x.n));
    const [rest, below] = [of(up), of(down)];
    const letters = print(canonical(over(times(rest), times(below))));
    const near = [...groups.entries()].filter(([, g]) => print(canonical(over(times(g.rest), times(g.below)))) === letters);
    const decimals = p.c.x !== null || near.some(([, g]) => g.c.x !== null);
    const key = decimals ? letters : `${letters};${print(canonical(over(times(p.c.top), times(p.c.below))))}`;
    if (decimals) {
      for (const [k] of near) groups.delete(k);
      const v = near.reduce((s, [, g]) => s + valueOf(g.c), valueOf(p.c));
      groups.set(key, { c: inexact(v), rest, below });
      return;
    }
    const had = groups.get(key);
    groups.set(key, { c: had ? { ...p.c, ...pick(ratio(had.c.n * p.c.d + p.c.n * had.c.d, had.c.d * p.c.d)) } : p.c, rest, below });
  };
  const pick = ({ n, d }: Coef) => ({ n, d });
  const walk = (x: Ast, c: Coef, rest: Ast[], below: Ast[]): void => {
    for (const { neg, t } of terms(x)) {
      const p = parted(neg ? { k: "neg", a: t } : t);
      // √(2)−1 is a number to parted(), and a bracket here.
      const own: Coef = { ...p.c, top: p.c.top.filter((y) => !isSum(y)) };
      const all: Part = { c: multiply(c, own), rest: [...rest, ...p.rest, ...p.c.top.filter(isSum)], below: [...below, ...p.below] };
      const at = all.rest.findIndex((y) => isSum(y) || (y.k === "bin" && y.op === "^" && isSum(y.a) && whole(y.b) !== null));
      if (groups.size > 40 || all.rest.length > 12) long = true;
      if (long) return;
      if (at < 0) {
        add(all);
        continue;
      }
      if (all.below.some(isSum)) {
        long = true;
        return;
      }
      const y = all.rest[at]!;
      const others = all.rest.filter((_, i) => i !== at);
      if (isSum(y)) walk(y, all.c, others, all.below);
      else walk((y as Extract<Ast, { k: "bin" }>).a, all.c, [...others, ...raised((y as Extract<Ast, { k: "bin" }>).a, Number(whole((y as Extract<Ast, { k: "bin" }>).b)) - 1)], all.below);
    }
  };
  walk(a, ONE, [], []);
  if (long) return null;
  return [...groups.values()]
    .filter((g) => valueOf(g.c) !== 0)
    .map((g) => {
      const letters = g.rest.length + g.below.length > 0;
      const pi = g.c.top.length === 1 && !g.c.below.length && g.c.top[0]!.k === "sym" && g.c.top[0]!.name === "π";
      return { ...asTerm(g), letters, pi, ratio: !letters && (pi || isExactRatio(g.c)) ? { n: g.c.n, d: g.c.d } : null };
    });
}
