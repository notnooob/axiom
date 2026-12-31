// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * factor()'s answer as the handheld writes it (each form checked on a real
 * CX II CAS). A bracket starts with a plus: −(x²−3), −(2·x−1). With a letter
 * named, a pair ±√ is written from the square roots of its two terms,
 * (√(2)·x+√(3))·(√(2)·x−√(3)) for 2·x²−3, the minus first where the root has
 * a number in front or is one, (x−2·√(3))·(x+2·√(3)); and what Giac leaves
 * whole is split over other letters and cube and fourth roots: x²−a, x²+b·x+c,
 * x³−2, x⁴−2.
 */
import { num, type Ast } from "../math/ast";
import { print } from "../math/print";
import { canonical, orderSum } from "./canonical";
import { signedTerms } from "./constants";
import { splitTop } from "./domain";
import type { Giac } from "./evaluate";
import { content, decimal, factorsOf, isSum, letters, over, sum, terms, times, whole, type Term } from "./roots";

const bin = (op: "^" | "*" | "/", a: Ast, b: Ast): Ast => ({ k: "bin", op, a, b });
const root = (a: Ast): Ast => ({ k: "call", f: "√", args: [a] });
const isRoot = (a: Ast): a is Extract<Ast, { k: "call" }> => a.k === "call" && a.f === "√";
const gcd = (m: bigint, n: bigint): bigint => (n ? gcd(n, m % n) : m < 0n ? -m : m);
/** A square root as c·√(m), m free of squares; m 1 for a whole one. */
function squares(n: bigint): { c: bigint; m: bigint } {
  let [c, m] = [1n, n];
  for (let d = 2n; d * d <= m && d < 10000n; d++) while (m % (d * d) === 0n) [c, m] = [c * d, m / (d * d)];
  return { c, m };
}
const rootOf = (n: bigint): Ast => {
  const { c, m } = squares(n);
  return m === 1n ? num(String(c)) : times([...(c === 1n ? [] : [num(String(c))]), root(num(String(m)))]);
};

const holds = (a: Ast, v: string) => new RegExp(`(^|[^\\w])${v}([^\\w(]|$)`).test(print(a));
/** The highest power of v in a sum's terms. */
const degreeIn = (a: Ast, v: string): number => Math.max(...terms(a).map(({ t }) => Number(new RegExp(`(^|[^\\w])${v}\\^(\\d+)`).exec(print(t))?.[2] ?? (holds(t, v) ? 1 : 0))));

/** A factor and its power. */
type Part = { of: Ast; n: number };
const partOf = (x: Ast): Part => {
  const n = x.k === "bin" && x.op === "^" ? whole(x.b) : null;
  return n !== null && x.k === "bin" && isSum(x.a) ? { of: x.a, n: Number(n) } : { of: x, n: 1 };
};
const powered = ({ of, n }: Part): Ast => (n === 1 ? of : bin("^", of, num(String(n))));

/** c·√(n) as c²·n; null for anything else. */
function squared(t: Ast): bigint | null {
  const { top, below } = factorsOf(t);
  const roots = top.filter(isRoot);
  const n = roots.length === 1 ? whole(roots[0]!.args[0]!) : null;
  const others = top.filter((x) => !isRoot(x)).map(whole);
  if (n === null || below.length || others.some((x) => x === null)) return null;
  return others.reduce<bigint>((c, x) => c * x! * x!, n);
}
/** m of m·v; null for anything else. */
function slope(t: Ast, v: string): bigint | null {
  const { top, below } = factorsOf(t);
  const mine = top.filter((x) => x.k === "sym" && x.name === v);
  const others = top.filter((x) => !mine.includes(x)).map(whole);
  return mine.length === 1 && !below.length && others.every((x) => x !== null) ? others.reduce<bigint>((c, x) => c * x!, 1n) : null;
}

/** The pairs m·v±c·√(n) over what's under them, from the roots of their terms. */
function pairs(parts: Part[], v: string, under: bigint): bigint {
  for (let i = 0; i < parts.length; i++)
    for (let j = i + 1; j < parts.length; j++) {
      const [p, q] = [parts[i]!, parts[j]!];
      const [a, b] = [terms(p.of), terms(q.of)];
      if (p.n !== q.n || a.length !== 2 || b.length !== 2 || a[0]!.neg || b[0]!.neg || print(a[0]!.t) !== print(b[0]!.t) || print(a[1]!.t) !== print(b[1]!.t) || a[1]!.neg === b[1]!.neg) continue;
      const [m, r] = [slope(a[0]!.t, v), squared(a[1]!.t)];
      if (m === null || r === null) continue;
      const over = p.n === 1 && m > 1n && (m * m) % under === 0n && r % under === 0n ? under : 1n;
      if (over > 1n) under = 1n;
      const [x, c] = [(m * m) / over, r / over];
      const lead = rootOf(x);
      const first: Term = { neg: false, t: canonical(times([...(whole(lead) === 1n ? [] : [lead]), { k: "sym", name: v }])) };
      const made = (neg: boolean): Ast => sum([first, { neg, t: rootOf(c) }]);
      const minus = squares(c).c > 1n || squares(c).m === 1n;
      [parts[i], parts[j]] = [{ of: made(minus), n: p.n }, { of: made(!minus), n: p.n }];
    }
  return under;
}

/** x+2·√(3)−2 is x+2·(√(3)−1). */
function shared(of: Ast): Ast {
  const ts = terms(of);
  if (ts.length !== 3) return of;
  const at = ts.findIndex(({ t }) => squared(t) !== null);
  const k = ts.findIndex(({ t }) => whole(t) !== null);
  const x = ts.find((_, i) => i !== at && i !== k)!;
  if (at < 0 || k < 0 || !letters(x.t)) return of;
  const { c, m } = squares(squared(ts[at]!.t)!);
  const g = gcd(c, whole(ts[k]!.t)!);
  if (g === 1n) return of;
  const inner = sum([
    { neg: false, t: c === g ? root(num(String(m))) : bin("*", num(String(c / g)), root(num(String(m)))) },
    { neg: ts[at]!.neg !== ts[k]!.neg, t: num(String(whole(ts[k]!.t)! / g)) },
  ]);
  return sum([x, { neg: ts[at]!.neg, t: bin("*", num(String(g)), inner) }]);
}

/** The answer of factor(expr) or factor(expr,v), its brackets and pairs written so. */
export function factorsWritten(out: Ast, v?: string): Ast {
  if (!letters(out) || !(isSum(out) || (out.k === "bin" && ["*", "/", "^"].includes(out.op)) || out.k === "neg")) return out;
  const { top, below, sign } = factorsOf(out);
  let neg = sign.neg;
  const side = (xs: Ast[]) =>
    xs.map(partOf).map(({ of, n }): Part => {
      if (!isSum(of) || !letters(of)) return { of, n };
      const given = signedTerms(orderSum(of, false, false));
      const ordered = v ? [...given.filter(({ t }) => holds(t, v)), ...given.filter(({ t }) => !holds(t, v))] : given;
      if (!ordered[0]!.neg) return { of, n };
      if (n % 2) neg = !neg;
      return { of: sum(ordered.map((t) => ({ ...t, neg: !t.neg }))), n };
    });
  const sides = [side(top), side(below)] as [Part[], Part[]];
  if (v && !decimal(out)) {
    const isNumber = (p: Part) => whole(p.of) !== null;
    const product = (ps: Part[]) => ps.filter(isNumber).reduce((k, p) => k * whole(p.of)! ** BigInt(p.n), 1n);
    const [p, q] = sides;
    const under = product(q);
    const left = product(p) === 1n ? pairs(p, v, under) : (pairs(p, v, 1n), under);
    pairs(q, v, 1n);
    if (left !== under) sides[1] = q.filter((x) => !isNumber(x));
    for (const xs of sides) for (const x of xs) x.of = shared(x.of);
    // (x−1)·(x+1), then (x+√(2))·(x−√(2)), then x²+2.
    const place = (x: Part) => 2 * degreeIn(x.of, v) + (/√|\^\(\d+\/\d+\)/.test(print(x.of)) ? 1 : 0);
    for (const xs of sides) {
      const at = xs.flatMap((x, i) => (isSum(x.of) && holds(x.of, v) ? [i] : []));
      const mine = at.map((i) => xs[i]!).sort((p, q) => place(p) - place(q));
      at.forEach((i, k) => (xs[i] = mine[k]!));
    }
  }
  const made = over(times(sides[0].map(powered)), times(sides[1].map(powered)));
  const now: Ast = neg ? { k: "neg", a: made } : made;
  return print(now) === print(out) ? out : now;
}

/**
 * factor(expr,v)'s factors that Giac leaves whole: second degree over other
 * letters, x²−a, x²+b·x+c and x²+2·x−k, and v³ and v⁴ with a number or a
 * letter: (x−2^(1/3))·(x²+2^(1/3)·x+2^(2/3)). `read` is Giac's text as an answer.
 */
export async function splitFurther(out: Ast, v: string, giac: Giac, toGiac: (a: Ast) => string, read: (raw: string) => Ast): Promise<Ast> {
  if (decimal(out)) return out;
  const { top, below, sign } = factorsOf(out);
  let changed = false;
  const x: Ast = { k: "sym", name: v };
  /** What a factor splits into; under: what goes under them. */
  const split = async (y: Ast, under: Ast[]): Promise<Ast[]> => {
    const { of, n } = partOf(y);
    if (!isSum(of) || !holds(of, v) || /[√\]!]|sin|cos|tan|ln|log|ℯ|π|\^\(/.test(print(of))) return [y];
    const text = toGiac(of);
    const degree = Number((await giac(`degree(${text},${v})`)).trim());
    if (!(degree >= 2 && degree <= 4)) return [y];
    const raw = splitTop((await giac(`symb2poly(${text},${v})`)).trim().replace(/^(list|poly1)?\[|\]$/g, ""), ",");
    if (raw.length !== degree + 1) return [y];
    const cs = raw.map((r) => canonical(read(r)));
    const [a, b, c] = cs as [Ast, Ast, Ast];
    const zero = (z: Ast) => print(z) === "0";
    const minus = (z: Ast) => terms(z)[0]!.neg || print(z).startsWith("-");
    const less = (z: Ast) => canonical({ k: "neg", a: z });
    const made = (...fs: Ast[]): Ast[] => {
      changed = true;
      return fs.map((f) => powered({ of: f, n }));
    };
    const plus = (...ts: [boolean, Ast][]) => sum(ts.map(([neg, t]) => ({ neg, t })));
    if (degree === 2 && zero(b)) {
      if (!minus(c) || minus(a)) return [y];
      const [m, r] = [a, less(c)].map((z) => (whole(z) === null ? canonical(root(z)) : rootOf(whole(z)!))) as [Ast, Ast];
      const lead = print(m) === "1" ? x : canonical(times([m, x]));
      const one = whole(factorsOf(r).top[0]!) !== null;
      return made(plus([false, lead], [one, r]), plus([false, lead], [!one, r]));
    }
    if (degree === 2) {
      if (minus(a) || whole(a) === 0n) return [y];
      const d = canonical(read(await giac(`factor((${raw[1]})^2-4*(${raw[0]})*(${raw[2]}))`)));
      if (!letters(d)) return [y];
      // (2·a·x+√(b²−4·a·c)+b)·(2·a·x−√(b²−4·a·c)+b)/(4·a), less what's in all three.
      const spread = canonical(read(await giac(`normal((${raw[1]})^2-4*(${raw[0]})*(${raw[2]}))`)));
      const k = content(spread);
      const inside = squares(gcd(k.p, 0n)).c;
      const g = k.q === 1n && inside % 2n === 0n && content(b).p % 2n === 0n && content(b).q === 1n ? 2n : 1n;
      const r = canonical(root(g === 2n ? canonical(read(await giac(`normal(((${raw[1]})^2-4*(${raw[0]})*(${raw[2]}))/4)`))) : spread));
      const [lead, half] = [canonical(times([...(g === 2n ? [] : [num("2")]), a, x])), g === 2n ? canonical(read(await giac(`normal((${raw[1]})/2)`))) : b];
      const divisor = canonical(g === 2n ? a : times([num("4"), a]));
      const f = (neg: boolean) => plus([false, lead], [neg, r], [minus(half) && !isSum(half), minus(half) && !isSum(half) ? less(half) : half]);
      if (print(divisor) !== "1") under.push(...Array<Ast>(n).fill(divisor));
      return made(f(false), f(true));
    }
    if (whole(a) !== 1n || cs.slice(1, -1).some((z) => !zero(z))) return [y];
    const last = cs[degree]!;
    const size = minus(last) ? less(last) : last;
    if (!(whole(size) !== null || size.k === "sym")) return [y];
    const power = async (p: number, q: number): Promise<Ast> => canonical(read(await giac(`(${toGiac(size)})^(${p}/${q})`)));
    const pw = (k: number) => bin("^", x, num(String(k)));
    if (degree === 3) {
      const [r, s] = [await power(1, 3), await power(2, 3)];
      const neg = minus(last);
      return made(plus([false, x], [neg, r]), plus([false, pw(2)], [!neg, canonical(times([r, x]))], [false, s]));
    }
    if (!minus(last)) return [y];
    const [r, s] = [await power(1, 4), await power(1, 2)];
    const one = whole(factorsOf(r).top[0]!) !== null;
    return made(plus([false, x], [one, r]), plus([false, x], [!one, r]), plus([false, pw(2)], [false, s]));
  };
  const [up, down]: [Ast[], Ast[]] = [[], []];
  for (const y of top) up.push(...(await split(y, down)));
  for (const y of below) down.push(...(await split(y, up)));
  if (!changed) return out;
  const made = over(times(up), times(down));
  return sign.neg ? { k: "neg", a: made } : made;
}

/** comDenom's minus goes to the terms above the bar, a positive one of two first: (−3·x−2)/(x+1), (7−2·x)/(x−2). */
export function minusAbove(out: Ast): Ast {
  if (decimal(out)) return out;
  if (out.k === "bin" && out.op === "/" && out.a.k === "neg") return minusAbove({ k: "neg", a: { ...out, a: out.a.a } });
  if (out.k !== "neg") return out;
  const top = out.a.k === "bin" && out.a.op === "/" ? out.a.a : out.a;
  if (!isSum(top)) return out;
  const ts = signedTerms(top).map((t) => ({ ...t, neg: !t.neg }));
  const above = sum(ts.length === 2 && ts[0]!.neg && !ts[1]!.neg ? [ts[1]!, ts[0]!] : ts);
  return top === out.a ? above : { ...(out.a as Extract<Ast, { k: "bin" }>), a: above };
}

/**
 * getNum's and getDenom's sum with its minus out, −(x²+4·x−1), and one with
 * decimals with its leading number out, 1.5·(x+1.33333) and 2·(2·x+1.).
 * Under the bar a decimal is no part of it: getDenom(1/(0.5·x−3)) is x−6.
 */
export function partWritten(out: Ast, below: boolean): Ast {
  const a = out.k === "neg" ? out.a : out;
  if (!isSum(a) || !letters(a)) return below && decimal(out) && out.k === "bin" && out.op === "*" && out.a.k === "num" && /\.\d/.test(out.a.v) ? out.b : out;
  const ordered = signedTerms(orderSum(a, false, false)).map((t) => ({ ...t, neg: t.neg !== (out.k === "neg") }));
  const minus = ordered[0]!.neg;
  const ts = minus ? ordered.map((t) => ({ ...t, neg: !t.neg })) : ordered;
  const signed = (x: Ast): Ast => (minus ? { k: "neg", a: x } : x);
  if (!decimal(a)) return signed(sum(ts));
  const each = ts.map(({ neg, t }) => {
    const { top, below: under } = factorsOf(t);
    const n = top.filter((x): x is Extract<Ast, { k: "num" }> => x.k === "num");
    return { neg, n: n.reduce((m, x) => m * Number(x.full ?? x.v), 1), typed: n.length === 1 ? n[0]!.v : "1", rest: top.filter((x) => x.k !== "num"), whole: !under.length && n.length < 2 };
  });
  const lead = each[0]!.n;
  if (each.some((e) => !e.whole || !Number.isFinite(e.n)) || each.filter((e) => !e.rest.length).length > 1) return signed(sum(ts));
  const by = each.every((e) => Number.isInteger(e.n)) ? each.reduce((m, e) => Number(gcd(BigInt(m), BigInt(e.n))), 0) : lead;
  if (by === 1) return signed(sum(ts));
  // A number typed without a point stays exact, 3·(x³+0.5·x²+5·x/3−2); every other one is worked out, a decimal.
  const exact = (e: (typeof each)[number]) => !e.typed.includes(".") || (Number.isInteger(e.n) && Number.isInteger(e.n / by) && e === each[0]);
  const text = (n: number) => (Number.isInteger(n) ? `${n}.` : String(Number(n.toPrecision(14))));
  const inner = sum(
    each.map((e): Term => {
      if (!exact(e) || !Number.isInteger(by)) return { neg: e.neg, t: e.n === by && e.rest.length ? times(e.rest) : times([num(text(e.n / by)), ...e.rest]) };
      const g = Number(gcd(BigInt(e.n), BigInt(by)));
      return { neg: e.neg, t: over(times([...(e.n === g && e.rest.length ? [] : [num(String(e.n / g))]), ...e.rest]), num(String(by / g))) };
    }),
  );
  const dropped = below && (!Number.isInteger(by) || (each[0]!.typed.includes(".") && !each.every((e) => Number.isInteger(e.n))));
  return signed(dropped ? inner : bin("*", num(String(by)), inner));
}
