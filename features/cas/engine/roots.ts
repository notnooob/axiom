// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Square roots as the handheld writes them (checked on a real CX II CAS):
 * whole squares come out and a number under the root is written once,
 * √(8·x) → 2·√(2·x), √(x/2) → √(2·x)/2, √(4·x+4) → 2·√(x+1); a number's root
 * joins the letters' one, √(2)·√(a) → √(2·a); and one under the bar is
 * rationalised where it's a number and left where it isn't,
 * 1/√(2·x) → √(2)/(2·√(x)). True for every value, negative ones too: only a
 * positive number is ever taken in or out.
 *
 * And the factors a sum's terms share, taken out as the handheld takes them
 * (`commonFactors`): 4·x+8 → 4·(x+2), and |x| → x·sign(x) beside other factors.
 */
import { mapAst, num, type Ast } from "../math/ast";
import { print } from "../math/print";
import { mainVar, namesOf, orderProduct, orderSum } from "./canonical";

export const times = (xs: Ast[]): Ast => (xs.length ? xs.reduce((a, b): Ast => ({ k: "bin", op: "*", a, b })) : num("1"));
export const over = (a: Ast, b: Ast): Ast => (b.k === "num" && b.v === "1" ? a : { k: "bin", op: "/", a, b });
const root = (a: Ast): Ast => ({ k: "call", f: "√", args: [a] });
export const whole = (a: Ast): bigint | null => (a.k === "num" && /^\d{1,30}$/.test(a.v) && a.v !== "0" ? BigInt(a.v) : null);
const gcd = (m: bigint, n: bigint): bigint => (n === 0n ? m : gcd(n, m % n));
const isRoot = (a: Ast): a is Extract<Ast, { k: "call" }> => a.k === "call" && a.f === "√" && a.args.length === 1;
export const decimal = (a: Ast): boolean => {
  let found = false;
  mapAst(a, (x) => (x.k === "num" && !/^-?\d+$/.test(x.v) && (found = true), x));
  return found;
};

/** 4., which a power of ℯ and a common factor take as 4. */
export const wholeDecimal = (x: number): boolean => Math.abs(x) >= 1 && Math.abs(x) < 1e6 && Math.abs(x - Math.round(x)) < 1e-12 * Math.abs(x);

/** The factors above and below the bar, through any fractions in the product, and its sign. */
export function factorsOf(a: Ast, top: Ast[] = [], below: Ast[] = [], sign = { neg: false }): { top: Ast[]; below: Ast[]; sign: { neg: boolean } } {
  if (a.k === "neg") {
    sign.neg = !sign.neg;
    factorsOf(a.a, top, below, sign);
  } else if (a.k === "bin" && a.op === "*") {
    factorsOf(a.a, top, below, sign);
    factorsOf(a.b, top, below, sign);
  } else if (a.k === "bin" && a.op === "/") {
    factorsOf(a.a, top, below, sign);
    factorsOf(a.b, below, top, sign);
  } else if (a.k === "num" && a.v.startsWith("-")) {
    sign.neg = !sign.neg;
    top.push(num(a.v.slice(1)));
  } else top.push(a);
  return { top, below, sign };
}

/** n as s²·m with m free of squares. */
function squares(n: bigint): { s: bigint; m: bigint } {
  let [s, m] = [1n, n];
  for (let d = 2n; d * d <= m && d < 10000n; d++) while (m % (d * d) === 0n) [s, m] = [s * d, m / (d * d)];
  return { s, m };
}

export type Term = { neg: boolean; t: Ast };
export function terms(a: Ast, neg = false, out: Term[] = []): Term[] {
  if (a.k === "bin" && (a.op === "+" || a.op === "-")) {
    terms(a.a, neg, out);
    terms(a.b, a.op === "-" ? !neg : neg, out);
  } else if (a.k === "neg") terms(a.a, !neg, out);
  else out.push({ neg, t: a });
  return out;
}
export const sum = (ts: Term[]): Ast => ts.slice(1).reduce<Ast>((a, { neg, t }) => ({ k: "bin", op: neg ? "-" : "+", a, b: t }), ts[0]!.neg ? { k: "neg", a: ts[0]!.t } : ts[0]!.t);

/** A term's factors as powers of what they are: x^2·sin(x) is x twice and sin(x) once. */
type Powers = Map<string, { of: Ast; n: number }>;
export function powers(xs: Ast[]): Powers {
  const out: Powers = new Map();
  for (const x of xs) {
    const k = x.k === "bin" && x.op === "^" ? whole(x.b) : null;
    const of = k !== null && x.k === "bin" ? x.a : x;
    const key = print(of);
    out.set(key, { of, n: (out.get(key)?.n ?? 0) + Number(k ?? 1n) });
  }
  return out;
}
/** Each product with the factors that are there twice as one power: Giac's limit() leaves 1/x/x, which is 1/x². */
export const powersTogether = (a: Ast): Ast =>
  mapAst(a, (x) => {
    if (x.k !== "bin" || (x.op !== "*" && x.op !== "/")) return x;
    const { top, below, sign } = factorsOf(x);
    const once = (xs: Ast[]) => [...xs.filter((y) => whole(y) !== null), ...[...powers(xs.filter((y) => whole(y) === null)).values()].flatMap(({ of, n }) => raised(of, n))];
    const [p, q] = [once(top), once(below)];
    if (p.length === top.length && q.length === below.length) return x;
    const out = over(times(p), times(q));
    return sign.neg ? { k: "neg", a: out } : out;
  });
export const raised = (of: Ast, n: number): Ast[] => (n === 0 ? [] : n === 1 ? [of] : [{ k: "bin", op: "^", a: of, b: num(String(n)) }]);

/** An expression as p/q·(shared factors)·v: its number (positive), what every term of a sum has in it, and the rest; null for a number alone. */
export function content(u: Ast): { p: bigint; q: bigint; shared: Ast[]; v: Ast | null } {
  const each = terms(u).map(({ neg, t }) => {
    const { top, below, sign } = factorsOf(t);
    const product = (xs: Ast[]) => xs.reduce((n, x) => n * (whole(x) ?? 1n), 1n);
    return { neg: neg !== sign.neg, p: product(top), q: product(below), top: top.filter((x) => whole(x) === null), below: below.filter((x) => whole(x) === null) };
  });
  // A sum's numbers: the largest that divides every term, over the least that clears its fractions.
  const p = each.map((e) => e.p).reduce(gcd);
  const q = each.map((e) => e.q).reduce((m, n) => (m * n) / gcd(m, n));
  if (each.length === 1) {
    const e = each[0]!;
    const v = e.top.length || e.below.length || e.neg ? over(times(e.top), times(e.below)) : null;
    return { p: e.p, q: e.q, shared: [], v: v && e.neg ? { k: "neg", a: v } : v };
  }
  const all = each.map((e) => powers(e.top));
  const common = [...all[0]!].flatMap(([key, { of }]) => {
    const n = Math.min(...all.map((m) => m.get(key)?.n ?? 0));
    return n ? [{ key, of, n }] : [];
  });
  const inner = sum(
    each.map((e, i) => {
      const c = (e.p / p) * (q / e.q);
      const rest = common.length ? [...all[i]!].flatMap(([key, { of, n }]) => raised(of, n - (common.find((x) => x.key === key)?.n ?? 0))) : e.top;
      return { neg: e.neg, t: over(times(c === 1n && rest.length ? rest : [num(c.toString()), ...rest]), times(e.below)) };
    }),
  );
  return { p, q, shared: common.flatMap(({ of, n }) => raised(of, n)), v: inner };
}

/** n·v under one root. A sum that starts with a minus gives it to the number: √(−2·(2·x−5)). */
function under(n: bigint, v: Ast): Ast {
  if (n === 1n) {
    // √(2−√(2)), not √(−√(2)+2).
    const ts = terms(v);
    const k = ts[0]!.neg ? ts.findIndex((t) => !t.neg) : 0;
    if (k > 0) ts.unshift(...ts.splice(k, 1));
    return root(ts.length > 1 ? sum(ts) : v);
  }
  const { top: all, below, sign } = factorsOf(v);
  const top = all.filter((x) => whole(x) !== 1n);
  const at = top.findIndex((x) => x.k === "bin" && (x.op === "+" || x.op === "-"));
  let neg = sign.neg;
  if (at >= 0) {
    const ts = terms(orderSum(top[at]!, false, false));
    if (ts[0]!.neg) {
      neg = !neg;
      top[at] = sum(ts.map((t) => ({ ...t, neg: !t.neg })));
    }
  }
  const inner = over(orderProduct(times([num(n.toString()), ...top])), times(below));
  return root(neg ? { k: "neg", a: inner } : inner);
}

export const letters = (a: Ast): boolean => {
  let found = false;
  mapAst(a, (x) => (x.k === "sym" && !["π", "ℯ", "i", "∞"].includes(x.name) && (found = true), x));
  return found;
};
const isPi = (x: Ast): boolean => x.k === "sym" && x.name === "π";
export const isSum = (a: Ast): boolean => a.k === "bin" && (a.op === "+" || a.op === "-");

/** Which of the roots takes a number in: the last letter's (√(a)·√(2·b)), and a sum's only when there's no other. −1 for none. */
function hostOf(roots: Ast[]): number {
  const key = (v: Ast) => `${isSum(v) ? 0 : 1}${print(v)}`;
  return roots.reduce((best, v, i) => (best < 0 || key(v) > key(roots[best]!) ? i : best), -1);
}

/** √(x^2·y) is |x|·√(y): the even powers of a letter or a sum put with the factors outside, and what's left; null for nothing. */
function squaresOut(v: Ast, outside: Ast[]): Ast | null {
  const { top, below, sign } = factorsOf(v);
  const left = top.flatMap((x) => {
    const n = x.k === "bin" && x.op === "^" ? whole(x.b) : null;
    if (n === null || n % 2n || x.k !== "bin" || !letters(x)) return [x];
    const half = raised(x.a, Number(n / 2n));
    outside.push(...(n % 4n ? half.map((y): Ast => ({ k: "call", f: "abs", args: [y] })) : half));
    return [];
  });
  if (left.length === top.length) return v;
  if (!left.length && !below.length && !sign.neg) return null;
  const inner = over(times(left), times(below));
  return sign.neg ? { k: "neg", a: inner } : inner;
}

/** The square roots of a product, a fraction or a root, in the handheld's form; the same tree where nothing changes. */
export function squareRoots(a: Ast): Ast {
  // 2^(1/2) is √(2), and (√(2))^2 is 2.
  if (a.k === "bin" && a.op === "^" && whole(a.a) !== null && print(a.b) === "1/2") return root(a.a);
  if (a.k === "bin" && a.op === "^" && isRoot(a.a) && print(a.b) === "2") return a.a.args[0]!;
  // (√(2)·√(x))^(−1), a derivative's own form, is 1/(…).
  const minusOne = a.k === "bin" && a.op === "^" && ((a.b.k === "neg" && a.b.a.k === "num" && a.b.a.v === "1") || (a.b.k === "num" && a.b.v === "-1"));
  if (minusOne) return factorsOf(a.a).top.some(isRoot) ? squareRoots(over(num("1"), a.a)) : a;
  if (!(isRoot(a) || (a.k === "bin" && (a.op === "*" || a.op === "/")))) return a;
  const { top, below, sign } = factorsOf(a);
  // One number's root is the engine's business unless it's under the bar, 5/√(2), but √(2)·√(2)·cos(x) isn't left as it is.
  const all = [...top, ...below].filter(isRoot);
  if (!(all.some((x) => whole(x.args[0]!) === null) || all.length > 1 || below.some(isRoot)) || decimal(a)) return a;
  // c/d outside the roots, and √(n) above the bar: √(p/q) = √(p·q)/q and 1/√(p/q) = √(p·q)/p.
  let [c, d, n] = [1n, 1n, 1n];
  const up: Ast[] = [];
  const down: Ast[] = [];
  const rest: Ast[] = [];
  const beneath: Ast[] = [];
  const sort = (side: Ast[], bottom: boolean) => {
    const [mine, other] = bottom ? [down, up] : [up, down];
    for (const x of side) {
      const w = whole(x);
      if (w !== null) bottom ? (d *= w) : (c *= w);
      else if (!isRoot(x)) (bottom ? beneath : rest).push(x);
      else {
        const { p, q, shared, v: inner } = content(x.args[0]!);
        const v = inner && squaresOut(shared.length ? times([...shared, inner]) : inner, bottom ? beneath : rest);
        n *= p * q;
        d *= bottom ? p : q;
        // A number such as π under the bar has a root of its own: √(x/π) is √(x)/√(π).
        if (v?.k === "bin" && v.op === "/" && !letters(v.b)) {
          if (whole(v.a) === null) mine.push(v.a);
          other.push(v.b);
        } else if (v) mine.push(v);
      }
    }
  };
  sort(top, false);
  sort(below, true);
  // √(x)·√(x) is x, and √(2)·√(x)·x is √(2)·x^(3/2).
  const power = (v: Ast, k: number): Ast => ({ k: "bin", op: "^", a: v, b: { k: "bin", op: "/", a: num(String(2 * k + 1)), b: num("2") } });
  for (let i = up.length - 1; i > 0; i--) {
    const twin = up.findIndex((x) => print(x) === print(up[i]!));
    if (twin < i) rest.push(up.splice(i, 1)[0]!), up.splice(twin, 1), i--;
  }
  for (let i = up.length - 1; i >= 0; i--) {
    const v = up[i]!;
    const at = rest.findIndex((x) => print(x) === print(v) || (x.k === "bin" && x.op === "^" && print(x.a) === print(v) && whole(x.b) !== null));
    if (at < 0) continue;
    const x = rest[at]!;
    rest[at] = power(v, x.k === "bin" && x.op === "^" && print(x.a) === print(v) ? Number(whole(x.b)) : 1);
    up.splice(i, 1);
  }
  // √(π)·√(x) is √(π·x).
  const pi = up.findIndex(isPi);
  if (pi >= 0 && up.length > 1) {
    up.splice(pi, 1);
    const at = hostOf(up);
    up[at] = times([{ k: "sym", name: "π" }, up[at]!]);
  }
  // √(x)/x is 1/√(x), and x/√(x) is √(x).
  const cancel = (roots: Ast[], others: Ast[], into: Ast[]) => {
    for (let i = roots.length - 1; i >= 0; i--) {
      const at = others.findIndex((x) => print(x) === print(roots[i]!));
      if (at < 0) continue;
      others.splice(at, 1);
      into.push(...roots.splice(i, 1));
    }
  };
  cancel(up, beneath, down);
  cancel(down, rest, up);
  for (let i = up.length - 1; i >= 0; i--) {
    const at = down.findIndex((x) => print(x) === print(up[i]!));
    if (at >= 0) down.splice(at, 1), up.splice(i, 1);
  }
  const { s, m } = squares(n);
  c *= s;
  const g = gcd(c, d);
  [c, d] = [c / g, d / g];
  // The number goes under the last letter's root (√(a)·√(2·b)), a sum's only when there's no other.
  const host = hostOf(up);
  const roots = up.map((v, i) => under(i === host ? m : 1n, v));
  if (host < 0 && m !== 1n) roots.push(root(num(m.toString())));
  const factors = [...rest, ...roots];
  const high = orderProduct(times([...(c === 1n && factors.length ? [] : [num(c.toString())]), ...factors]));
  const low = [...(d === 1n ? [] : [num(d.toString())]), ...beneath, ...down.map((v) => under(1n, v))];
  const made = over(high, times(low));
  const out: Ast = sign.neg ? { k: "neg", a: made } : made;
  return print(out) === print(a) ? a : out;
}

/** A function or a power of a number with a letter in it: sin(x), ℯ^x, n!, but not √(x). */
export const transcendental = (a: Ast): boolean =>
  letters(a) && ((a.k === "post" && a.op === "!") || (a.k === "call" && a.f !== "√" && a.f !== "abs") || (a.k === "bin" && a.op === "^" && (letters(a.b) || transcendental(a.a))));

/**
 * A sum beside another factor, under a bar or over one, or to a power, gives
 * up what all its terms share, and the numbers cancel (checked on a real CX II
 * CAS): (4·x+2)/2 is 2·x+1, (4·x+8)/6 is 2·(x+2)/3, (x^2+x)/3 is x·(x+1)/3,
 * (4−x)·3 is −3·(x−4) and (2·x+4)^2 is 4·(x+2)^2. On its own it stays 4·x+8,
 * and so does one beside nothing but a function: (4·x+4)·ℯ^x. |u| over u is
 * sign(u), and u times sign(u) is |u|.
 */
export function commonFactors(a: Ast): Ast {
  const square = a.k === "bin" && a.op === "^" && isSum(a.a) && (whole(a.b) ?? 0n) > 1n;
  if (!square && !(a.k === "bin" && (a.op === "*" || a.op === "/"))) return a;
  const { top, below, sign } = factorsOf(a);
  let found = absolutes(top, below);
  const held = !below.length && top.filter((x) => !transcendental(x)).length < 2 && !square;
  // A sum without the product's main variable is its coefficient, (2·a+4·b)·x, and stays, as a constant one does.
  const main = mainVar(a);
  const leads = (s: Ast): boolean => main !== undefined && namesOf(s).has(main);
  const complex = print(a).split(/[^\p{L}]+/u).includes("i");
  const decimals = decimal(a);
  let [c, d, neg] = [1n, 1n, sign.neg];
  const take = (side: Ast[], bottom: boolean, mine: Ast[]) => {
    for (const x of side) {
      const n = whole(x);
      if (n !== null) {
        bottom ? (d *= n) : (c *= n);
        continue;
      }
      const s = held || complex || decimals ? null : sumIn(x);
      // A constant sum, 4·√(2)+4, only for a number under the bar.
      if (!s || (!leads(s.of) && !below.some((y) => whole(y) !== null))) {
        mine.push(x);
        continue;
      }
      const ordered = letters(s.of) ? orderSum(s.of, false, false) : s.of;
      const { p, q, shared, v } = content(ordered);
      const lead = letters(s.of) ? terms(v!)[0]!.neg : terms(v!).every((t) => t.neg);
      if (p === 1n && q === 1n && !shared.length && !lead) {
        mine.push(x);
        continue;
      }
      found = true;
      const k = BigInt(s.n);
      bottom ? ((d *= p ** k), (c *= q ** k)) : ((c *= p ** k), (d *= q ** k));
      if (lead && s.n % 2) neg = !neg;
      const inner = lead ? sum(terms(v!).map((t) => ({ ...t, neg: !t.neg }))) : v!;
      for (const y of [...shared, inner]) for (const { of, n: m } of powers([y]).values()) mine.push(...raised(of, m * s.n));
    }
  };
  const [high, low]: [Ast[], Ast[]] = [[], []];
  take(top, false, high);
  take(below, true, low);
  // (x+1)·(2·x+2) is 2·(x+1)^2, once both are the same sum.
  const merged = powers(high);
  if (merged.size < high.length && [...merged.values()].some((m) => m.n > 1 && isSum(m.of))) {
    found = true;
    high.splice(0, high.length, ...[...merged.values()].flatMap(({ of, n }) => raised(of, n)));
  }
  const g = gcd(c, d);
  if (!found && g === 1n) return a;
  [c, d] = [c / g, d / g];
  // A number's own sign stays in it: (2−√(3))/4, for the caller to write as it does any other.
  if (neg && c === 1n && high.length === 1 && isSum(high[0]!) && !letters(high[0]!)) {
    neg = false;
    high[0] = sum(terms(high[0]!).map((t) => ({ ...t, neg: !t.neg })));
  }
  const made = over(times(c === 1n && high.length ? high : [num(c.toString()), ...high]), times(d === 1n && low.length ? low : [num(d.toString()), ...low]));
  return neg ? { k: "neg", a: made } : made;
}
/** A sum, or a whole power of one, as the sum and its power. */
function sumIn(x: Ast): { of: Ast; n: number } | null {
  if (isSum(x)) return { of: x, n: 1 };
  const n = x.k === "bin" && x.op === "^" && isSum(x.a) ? whole(x.b) : null;
  return n && n < 100n ? { of: (x as Extract<Ast, { k: "bin" }>).a, n: Number(n) } : null;
}

/**
 * |u| is u·sign(u), so beside a power of u the two come down to one power and
 * at most one sign: |u|/u and u/|u| are sign(u), |u|/u² is 1/|u|, u·sign(u)
 * is |u| and |u|·sign(u) is u. Changes the factors themselves; whether it did.
 */
function absolutes(top: Ast[], below: Ast[]): boolean {
  const of = (x: Ast): Ast | null => (x.k === "call" && (x.f === "abs" || x.f === "sign") && x.args.length === 1 && letters(x) ? x.args[0]! : null);
  let found = false;
  for (const u of new Map([...top, ...below].flatMap((x) => (of(x) ? [[print(of(x)!), of(x)!]] : []))).values()) {
    const key = print(u);
    const power = (x: Ast): number => (print(x) === key ? 1 : x.k === "bin" && x.op === "^" && print(x.a) === key ? Number(whole(x.b) ?? 0n) : 0);
    const mine = (x: Ast) => power(x) > 0 || (of(x) && print(of(x)!) === key);
    const [high, low] = [top.filter(mine), below.filter(mine)];
    if (high.length + low.length < 2) continue;
    const abs = (x: Ast) => Number(x.k === "call" && x.f === "abs" && !power(x));
    const degree = (xs: Ast[]) => xs.reduce((n, x) => n + power(x) + abs(x), 0);
    const n = degree(high) - degree(low);
    const odd = [...high, ...low].filter((x) => !power(x)).length % 2 === 1;
    const to = (k: number): Ast[] => (k === 0 ? [] : k === 1 ? [u] : [{ k: "bin", op: "^", a: u, b: num(String(k)) }]);
    const made = !odd ? to(Math.abs(n)) : n === 0 ? [{ k: "call", f: "sign", args: [u] } as Ast] : [...to(Math.abs(n) - 1), { k: "call", f: "abs", args: [u] } as Ast];
    if (made.map((x) => print(x)).join() === (n < 0 ? low : high).map((x) => print(x)).join() && !(n < 0 ? high : low).length) continue;
    for (const side of [top, below]) side.splice(0, side.length, ...side.filter((x) => !mine(x)));
    (n < 0 ? below : top).push(...made);
    found = true;
  }
  return found;
}
