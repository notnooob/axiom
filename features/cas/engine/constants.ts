// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Terms without a letter in the order the handheld writes them (each checked
 * on a real CX II CAS): by what a term is made of, logarithms first, then
 * inverse trig, trig, powers of ℯ, π, roots and numbers. −ln(π)/2+3·ln(6)+π/2−3,
 * sin(4)/2−sin(2)/2, 5·ℯ^2/2+4·ℯ−2·π, √(5)/8−√(3)+3/8.
 */
import { mapAst, num, type Ast } from "../math/ast";
import { print } from "../math/print";
import { orderProduct } from "./canonical";
import { numericValue } from "./format";
import { hyperbolic } from "./products";
import { decimal, factorsOf, isSum, letters, over, sum, terms, times, whole, type Term } from "./roots";

const holds = (a: Ast, test: (x: Ast) => boolean): boolean => {
  let found = false;
  mapAst(a, (x) => (test(x) && (found = true), x));
  return found;
};
const isName = (x: Ast, ...of: string[]) => x.k === "sym" && of.includes(x.name);
const imaginary = (a: Ast) => holds(a, (x) => isName(x, "i"));
/** 5, 3/2 or −2. */
const isNumber = (a: Ast): boolean => a.k === "num" || (a.k === "neg" && isNumber(a.a)) || (a.k === "bin" && a.op === "/" && isNumber(a.a) && isNumber(a.b));

const TRIG = ["cos", "sin", "tan", "cosh", "sinh", "tanh"];
/** What a factor is, higher first, and its size among its own kind. */
type Kernel = { rank: number; n: number; name: number };
const kernel = (rank: number, n = 0, name = 0): Kernel => ({ rank, n, name });
const compare = (p: Kernel, q: Kernel) => q.rank - p.rank || (Math.abs(q.n - p.n) > 1e-12 ? q.n - p.n : 0) || p.name - q.name;

function kernelOf(x: Ast): Kernel | null {
  if (isNumber(x)) return null;
  if (isSum(x)) return leading(x);
  if (isName(x, "π")) return kernel(40, 1);
  if (isName(x, "ℯ")) return kernel(50, 1);
  if (x.k === "bin" && x.op === "^") {
    if (isName(x.a, "ℯ")) return isNumber(x.b) ? kernel(50, numericValue(x.b)) : kernel(52, numericValue(x.b));
    if (!isNumber(x.b)) return kernel(51, numericValue(x.b));
    const n = numericValue(x.b);
    if (isNumber(x.a)) return kernel(10, numericValue(x.a), -n);
    const of = kernelOf(x.a);
    return of && (isName(x.a, "π") ? { ...of, n } : { ...of, n: of.rank === 40 ? of.n * n : of.n });
  }
  if (x.k !== "call" || x.args.length !== 1) return kernel(30);
  const [u] = x.args as [Ast];
  if (x.f === "√") return isNumber(u) ? kernel(10, numericValue(u), -0.5) : kernel(20, numericValue(u));
  if (x.f === "ln" || x.f === "log") return isNumber(u) ? kernel(60, numericValue(u)) : kernel(90, isName(u, "π", "ℯ") ? 0 : 1);
  // tan⁻¹(π/2), then tan⁻¹(√(3)/3), then ln(5), then tan⁻¹(1/2).
  if (x.f.endsWith("⁻¹")) return kernel(isNumber(u) ? 59 : holds(u, (y) => isName(y, "π", "ℯ")) ? 81 : 80);
  const trig = TRIG.indexOf(x.f);
  return trig >= 0 ? kernel(70, Math.abs(numericValue(u)), trig) : kernel(30);
}
/** A sum goes by the highest of what's in it. */
const leading = (a: Ast): Kernel | null => terms(a).map(({ t }) => kernelsOf(t)[0] ?? null).reduce<Kernel | null>((m, k) => (!m ? k : k && compare(k, m) < 0 ? k : m), null);
/** What a term's factors are, highest first. */
const kernelsOf = (t: Ast): Kernel[] => factorsOf(t).top.flatMap((x) => kernelOf(x) ?? []).sort(compare);

/** Of two terms without a letter, which is written first. */
export function constantOrder(p: Ast, q: Ast): number {
  const [a, b] = [kernelsOf(p), kernelsOf(q)];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (!a[i] || !b[i]) return a[i] ? -1 : 1;
    const c = compare(a[i]!, b[i]!);
    if (Number.isNaN(c)) return 0;
    if (c) return c;
  }
  return 0;
}

const plain = (a: Ast) => !letters(a) && !imaginary(a) && !decimal(a);

/** The terms without a letter of a sum in order, where they are; the others keep their places. */
export function constantsInOrder(ts: Term[]): Term[] {
  const mine = ts.filter(({ t }) => plain(t));
  if (mine.length < 2) return ts;
  const sorted = mine.map((x, i) => ({ x, i })).sort((p, q) => constantOrder(p.x.t, q.x.t) || p.i - q.i);
  let k = 0;
  return ts.map((x) => (mine.includes(x) ? sorted[k++]!.x : x));
}

/**
 * An answer's sum of constants: in order, and of two terms the positive one
 * first, 1−cos(2). A root of an equation made of roots keeps its bracket
 * instead, −(√(13)−2) and −(√(5)+2), but π−sin⁻¹(√(3)/3).
 */
function constantSum(a: Ast, root: boolean): Ast {
  const was = isSum(a) || (a.k === "neg" && isSum(a.a)) ? signedTerms(a) : null;
  if (!was || was.length < 2 || was.length > 40) return a;
  const ts = constantsInOrder(was);
  if (!was.every(({ t }) => plain(t))) return a.k === "neg" || sameOrder(was, ts) ? a : sum(ts);
  const [p, q] = ts as [Term, Term];
  if (root && p.neg && !ts.some(({ t }) => t.k === "bin" && t.op === "/") && (kernelsOf(p.t)[0]?.rank ?? 0) <= 20) return { k: "neg", a: sum(ts.map((x) => ({ ...x, neg: !x.neg }))) };
  return ts.length === 2 && p.neg && !q.neg ? sum([q, p]) : sum(ts);
}
/** A sum's terms, each with the minus that's inside it brought to the front: −7·ℯ^(−6)/4. */
export const signedTerms = (a: Ast): Term[] =>
  terms(a).map((x) => {
    const bare = unsigned(x.t);
    return bare === x.t ? x : { neg: !x.neg, t: bare };
  });
function unsigned(t: Ast): Ast {
  if (t.k === "neg") return t.a;
  if (t.k === "num" && t.v.startsWith("-")) return num(t.v.slice(1));
  if (!(t.k === "bin" && (t.op === "*" || t.op === "/"))) return t;
  const a = unsigned(t.a);
  return a === t.a ? t : t.op === "*" && whole(a) === 1n ? t.b : { ...t, a };
}
const sameOrder = (a: Term[], b: Term[]) => a.every((x, i) => x === b[i]);

/**
 * (√(3)+1)/2 in a typed sum is √(3)/2+1/2, and 2·(√(3)+3) is 2·√(3)+6: each
 * term over its own number. In a definite integral over what else is there
 * too: (3^π−3)/ln(3) is 3^π/ln(3)−3/ln(3).
 */
function apart(ts: Term[], over1 = false): Term[] {
  return ts.flatMap(({ neg, t }) => {
    const { top, below, sign } = factorsOf(t);
    const at = top.findIndex((x) => isSum(x) && plain(x));
    const [beside, beneath] = [top.filter((x, i) => i !== at && whole(x) === null), below.filter((x) => whole(x) === null)];
    if (at < 0 || beside.length || (!over1 && beneath.length) || beneath.some((x) => isSum(x) || holds(x, (y) => isName(y, "ℯ") && x !== y && !(x.k === "bin" && x.op === "^" && isName(x.a, "ℯ") && isNumber(x.b))))) return [{ neg, t }];
    const product = (xs: Ast[]) => xs.reduce((n, x) => n * (whole(x) ?? 1n), 1n);
    const [n, d] = [product(top), product(below)];
    return terms(top[at]!).map((x) => {
      const f = factorsOf(x.t);
      const [p, q] = [n * product(f.top), d * product(f.below)];
      const g = gcd(p, q);
      const rest = f.top.filter((y) => whole(y) === null);
      return {
        neg: (neg !== sign.neg) !== (x.neg !== f.sign.neg),
        t: cancelled(p / g, rest, q / g, [...f.below.filter((y) => whole(y) === null), ...beneath]),
      };
    });
  });
}
/** p·top/(q·below), with ℯ and π once: ℯ^4/(4·ℯ^2) is ℯ^2/4, 3/(4·ℯ^2) is 3·ℯ^(−2)/4 and π/π^2 is 1/π. */
function cancelled(p: bigint, top: Ast[], q: bigint, below: Ast[]): Ast {
  const net = (of: string) => {
    let n = 0;
    const left = [top, below].map((side, i) =>
      side.filter((x) => {
        const k = isName(x, of) ? 1 : x.k === "bin" && x.op === "^" && isName(x.a, of) && isNumber(x.b) ? numericValue(x.b) : null;
        if (k === null || !Number.isInteger(k)) return true;
        n += i ? -k : k;
        return false;
      }),
    ) as [Ast[], Ast[]];
    [top, below] = left;
    return n;
  };
  const [e, pi] = [net("ℯ"), net("π")];
  const name = (of: string, n: number): Ast => (n === 1 ? { k: "sym", name: of } : { k: "bin", op: "^", a: { k: "sym", name: of }, b: n < 0 ? { k: "neg", a: num(String(-n)) } : num(String(n)) });
  const up = [...(e ? [name("ℯ", e)] : []), ...(pi > 0 ? [name("π", pi)] : []), ...top];
  return over(times([...(p === 1n && up.length ? [] : [num(String(p))]), ...up]), times([...(q === 1n ? [] : [num(String(q))]), ...(pi < 0 ? [name("π", -pi)] : []), ...below]));
}
const gcd = (m: bigint, n: bigint): bigint => (n ? gcd(n, m % n) : m);

const ROOTS = new Set(["solve", "cSolve", "zeros", "cZeros", "polyRoots", "cPolyRoots", "tan", "cot", "sin", "cos", "sec", "csc", "eigVl"]);
const isIntegral = (a: Ast | undefined) => a?.k === "call" && (a.f === "∫" || a.f === "integral") && a.args.length === 4;

/**
 * −ln(√(5)−2) is ln(√(5)+2): of a pair whose product is 1 the handheld has the
 * one with a plus. And ln(4·√(5)+9)/8 is ln(√(5)+2)/4, the root of what's in it.
 */
function conjugateLog(a: Ast): Ast {
  if (a.k === "neg" && a.a.k === "neg") return a.a.a;
  if (!(a.k === "neg" || (a.k === "bin" && (a.op === "*" || a.op === "/")))) return a;
  const { top, below, sign } = factorsOf(a);
  const at = top.findIndex((x) => x.k === "call" && x.f === "ln" && plain(x));
  if (at < 0 || top.length + below.length > 6) return a;
  const inner = (top[at] as Extract<Ast, { k: "call" }>).args[0]!;
  const ts = terms(inner);
  const n = ts.find(({ t }) => whole(t) !== null);
  const r = ts.find(({ t }) => whole(t) === null);
  if (ts.length !== 2 || !n || !r || n.neg === r.neg) return a;
  const f = factorsOf(r.t);
  const roots = f.top.filter((x) => whole(x) === null);
  const m = roots.length === 1 && !f.below.length && roots[0]!.k === "call" && roots[0]!.f === "√" ? whole(roots[0]!.args[0]!) : null;
  if (m === null) return a;
  const k = f.top.reduce((c, x) => c * (whole(x) ?? 1n), 1n);
  const [b, square] = [whole(n.t)!, k * k * m];
  if (b * b - square !== 1n && square - b * b !== 1n) return a;
  const [plus, d] = [{ neg: false, t: r.t }, below.reduce((c, x) => c * (whole(x) ?? 1n), 1n)];
  let made = sum([plus, { neg: false, t: n.t }]);
  let half = d;
  // b+√(b²−1) is (√((b+1)/2)+√((b−1)/2))².
  if (b * b - square === 1n && d % 2n === 0n) {
    const parts = [(b + 1n) / 2n, (b - 1n) / 2n];
    const root = (x: bigint): { w: bigint; m: bigint } => {
      let [w, rest] = [1n, x];
      for (let i = 2n; i * i <= rest && i < 1000n; i++) while (rest % (i * i) === 0n) [w, rest] = [w * i, rest / (i * i)];
      return { w, m: rest };
    };
    const [p, q] = parts.map(root) as [{ w: bigint; m: bigint }, { w: bigint; m: bigint }];
    if (b % 2n && (p.m === 1n || q.m === 1n)) {
      const [x, y] = p.m === 1n ? [q, p] : [p, q];
      const s: Ast = { k: "call", f: "√", args: [num(String(x.m))] };
      made = sum([{ neg: false, t: x.w === 1n ? s : times([num(String(x.w)), s]) }, { neg: false, t: num(String(y.w)) }]);
      half = d / 2n;
    }
  }
  const out = over(times(top.map((x, i): Ast => (i === at ? { k: "call", f: "ln", args: [made] } : x))), times([...(half === 1n ? [] : [num(String(half))]), ...below.filter((x) => whole(x) === null)]));
  return sign.neg ? out : { k: "neg", a: out };
}
/** Whether an entry is a power of a sum, or a sum with more than one term that isn't 0: cos(5π/12)^2+sin(2π) is −(√(3)−2)/4, one value. */
const added = (input: Ast): boolean => (input.k === "bin" && input.op === "^" && whole(input.b) !== null && isSum(input.a)) || isSum(input) && terms(input).filter(({ t }) => !(Math.abs(numericValue(t)) < 1e-12)).length > 1;

/** A number times a bracket of π and an inverse tangent. */
const anAngle = (t: Ast): boolean => {
  const at = factorsOf(t).top.filter((x) => whole(x) === null);
  return at.length === 1 && isSum(at[0]!) && terms(at[0]!).every((x) => factorsOf(x.t).top.every((y) => whole(y) !== null || isName(y, "π") || (y.k === "call" && y.f === "tan⁻¹")));
};
const rootOfSum = (t: Ast): boolean => holds(t, (x) => (x.k === "call" && x.f === "√" && isSum(x.args[0]!)) || (x.k === "bin" && x.op === "^" && isSum(x.a)));

/** −6·√(47)/7·π·4 as −24·π·√(47)/7, and 2·π/((√(2)+10)/3) as 6·π/(√(2)+10): one fraction, one number in front. */
function oneFraction(a: Ast): Ast {
  const inside = (x: Ast): boolean => x.k === "bin" && (x.op === "/" || (x.op === "*" && (inside(x.a) || inside(x.b)))) || (x.k === "neg" && inside(x.a));
  if (a.k !== "bin" || (a.op !== "*" && a.op !== "/") || !plain(a)) return a;
  const { top, below, sign } = factorsOf(a);
  const numbers = top.filter((x) => whole(x) !== null).length;
  // factor(420) is 2^2·3·5·7, a product of numbers alone.
  if (!top.some((x) => holds(x, (y) => y.k === "sym" || y.k === "call"))) return a;
  if (!(a.op === "*" ? inside(a) : inside(a.b)) && numbers < 2) return a;
  const product = (xs: Ast[]) => xs.reduce((m, x) => m * (whole(x) ?? 1n), 1n);
  const [n, d] = [product(top), product(below)];
  const g = gcd(n, d);
  const rest = (xs: Ast[], k: bigint) => [...(k === 1n && xs.some((x) => whole(x) === null) ? [] : [num(String(k))]), ...xs.filter((x) => whole(x) === null)];
  const under = rest(below, d / g);
  const out = over(orderProduct(times(rest(top, n / g))), orderProduct(times(under)));
  return sign.neg ? { k: "neg", a: out } : out;
}

/** Every sum of constants in an answer as the handheld writes it. */
export function constantsWritten(output: Ast, input: Ast | undefined): Ast {
  const asked = input?.k === "bin" && input.op === "|" ? input.a : input;
  // A student's function may give an equation's roots: a list of them.
  const root = asked?.k === "call" && (ROOTS.has(asked.f) || output.k === "list");
  const integral = isIntegral(asked);
  // A limit keeps the bracket it's found with: −(cos(1)−1).
  if (output.k === "neg" && asked?.k === "call" && /^lim(it)?$/.test(asked.f)) return output;
  const go = (a: Ast): Ast => {
    switch (a.k) {
      case "list":
        return { ...a, items: a.items.map(go) };
      case "mat":
        return { ...a, rows: a.rows.map((r) => r.map(go)) };
      case "bin":
        if (["=", "or", "and", "<", ">", "≤", "≥", "≠"].includes(a.op)) return { ...a, a: go(a.a), b: go(a.b) };
    }
    if (asked && (integral || added(asked)) && plain(a)) {
      const ts = terms(a);
      // One inverse tangent and π keep theirs: −(2·tan⁻¹(2/3)−π)/4 is ∫(1/(x^2+4),x,0,3).
      const out = integral && ts.length === 1 && anAngle(ts[0]!.t) ? ts : apart(ts, integral);
      if (out.length > ts.length && !(integral && out.some(({ t }) => rootOfSum(t))) && !out.some(({ t }) => print(t) === "0")) return constantSum(integral ? hyperbolic(sum(out), true) : sum(out), false);
    }
    return constantSum(a, root);
  };
  // A logarithm that was typed stays as it was: −ln(√(2)−1)/2.
  const log = (x: Ast) => x.k === "call" && x.f === "ln";
  let joined = false;
  const one = mapAst(output, (x) => {
    const y = oneFraction(x);
    if (y !== x) joined = true;
    return y;
  });
  if (joined) output = one;
  const free = holds(output, log) && !(asked && holds(asked, log));
  const first = go(free ? mapAst(output, conjugateLog) : output);
  // Again on one that came out of a bracket: (√(2)−ln(√(2)−1))/2.
  const out = free ? go(mapAst(first, conjugateLog)) : first;
  return print(out) === print(output) ? output : out;
}
