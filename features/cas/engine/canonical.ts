// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import { isCommand, mapAst, num, type Ast } from "../math/ast";
import { numericValue } from "./format";
import { print } from "../math/print";
import { hyperbolic, likeFactors, sharedPowers } from "./products";
import { commonFactors, squareRoots } from "./roots";
import { trigTogether } from "./trig";

/**
 * Rewrites an answer into the handheld's normal form, where Giac's differs:
 * terms in order of the main variables' degree (r to z, then a, b, c …,
 * highest power first, constants last), "a−b" rather than
 * "a+−b", "x/2" rather than "1/2·x", and no "·1". A series (taylor) is
 * listed lowest power first. asGiven: a command's own form (comDenom's
 * bracketed sums, completeSquare's) keeps its numbers where they are; apart:
 * expand's, which keeps ℯ·ℯ^x.
 */
export function canonical(input: Ast, opts: { ascending?: boolean; asGiven?: boolean; apart?: boolean } = {}): Ast {
  const shared = opts.asGiven ? (a: Ast) => a : commonFactors;
  const cosh = opts.asGiven || opts.apart ? (a: Ast) => a : hyperbolic;
  const out = mapAst(opts.asGiven ? input : trigTogether(opts.apart ? input : sharedPowers(input)), (a) => minusOut(fractionSigns(orderSum(orderProduct(reorderMade(tidy(halfPowers(squareRoots(shared(likeFactors(cosh(expFactor(productPower(ePower(largest(a))))), opts.apart))))))), false))));
  // Only the series itself runs lowest power first; its brackets stay as they are: (x−1)².
  return opts.ascending ? orderSum(out, true) : out;
}

/** One step of an answer put back in order after what's in it was rewritten. */
export const placed = (a: Ast): Ast => minusOut(fractionSigns(orderSum(orderProduct(reorderMade(tidy(a))), false)));

/**
 * A constant power of ℯ stays a power when it's negative: 1/ℯ is ℯ^(−1) and
 * 3/ℯ² is 3·ℯ^(−2) on the handheld (fMin(x·ln(x),x) is x=ℯ^(−1)), where
 * Giac writes 1/exp(1). A power with a variable in it keeps its fraction.
 */
function ePower(a: Ast): Ast {
  if (!(a.k === "bin" && a.op === "/")) return a;
  // 1/(2·ℯ^4) is ℯ^(−4)/2.
  if (a.b.k === "bin" && a.b.op === "*" && !isSum(a.a.k === "neg" ? a.a.a : a.a)) {
    const [n, p] = [a.b.a, a.b.b];
    const top = isNum(n) ? ePower({ ...a, b: p }) : a;
    return top === a || (top.k === "bin" && top.op === "/") ? a : { k: "bin", op: "/", a: top, b: n };
  }
  const b = a.b;
  const k: Ast | null =
    b.k === "sym" && b.name === "ℯ" ? num("1") : b.k === "bin" && b.op === "^" && b.a.k === "sym" && b.a.name === "ℯ" && !hasVars(b.b) && b.b.k !== "neg" ? b.b : null;
  if (!k) return a;
  const p: Ast = { k: "bin", op: "^", a: { k: "sym", name: "ℯ" }, b: { k: "neg", a: k } };
  return isNum(a.a, "1") ? p : isNum(a.a, "-1") ? { k: "neg", a: p } : { k: "bin", op: "*", a: a.a, b: p };
}

/**
 * A sum whose terms all have the same ℯ^(u) or 2^(u) in them (u with a
 * variable) has it taken out, as the handheld writes a derivative: (2·x³+3·x²)·ℯ^(2·x)
 * for d(x³·ℯ^(2x),x), where Giac gives 2·x³·ℯ^(2·x)+3·x²·ℯ^(2·x).
 */
function expFactor(a: Ast): Ast {
  if (!(a.k === "bin" && (a.op === "+" || a.op === "-"))) return a;
  const terms = flatten(a);
  if (terms.length < 2) return a;
  let key: string | null = null;
  let power: Ast | null = null;
  const rests: { neg: boolean; t: Ast }[] = [];
  for (const { neg, t } of terms) {
    const factors: Ast[] = [];
    const walk = (x: Ast): void => {
      if (x.k === "bin" && x.op === "*") {
        walk(x.a);
        walk(x.b);
      } else factors.push(x);
    };
    walk(t.k === "neg" ? t.a : t);
    const sign = t.k === "neg" ? !neg : neg;
    const isPower = (f: Ast) => f.k === "bin" && f.op === "^" && ((f.a.k === "sym" && f.a.name === "ℯ") || wholeNumber(f.a));
    const at = factors.findIndex((f) => isPower(f) && f.k === "bin" && hasVars(f.b));
    if (at < 0 || factors.filter(isPower).length !== 1) return a;
    const k = print(factors[at]!);
    if (key !== null && key !== k) return a;
    [key, power] = [k, factors[at]!];
    const rest = factors.filter((_, i) => i !== at);
    rests.push({ neg: sign, t: rest.length ? rest.reduce((l, r): Ast => ({ k: "bin", op: "*", a: l, b: r })) : num("1") });
  }
  const sum = rests.slice(1).reduce<Ast>((acc, u) => ({ k: "bin", op: u.neg ? "-" : "+", a: acc, b: u.t }), rests[0]!.neg ? { k: "neg", a: rests[0]!.t } : rests[0]!.t);
  // Numbers are added, 2·2^x−2^x.
  if (rests.every((u) => isNum(u.t) && /^\d+$/.test(u.t.v))) {
    const n = rests.reduce((m, u) => m + BigInt((u.t as { v: string }).v) * (u.neg ? -1n : 1n), 0n);
    const t: Ast = n === 0n ? num("0") : n === 1n || n === -1n ? power! : { k: "bin", op: "*", a: num(String(n < 0n ? -n : n)), b: power! };
    return n < 0n ? { k: "neg", a: t } : t;
  }
  // In the bracket a positive term leads: (2·x−x²)·ℯ^(−x).
  const inner = canonical(sum);
  const t = flatten(inner);
  const order = t[0]!.neg && t.some((u) => !u.neg) ? [...t.filter((u) => !u.neg), ...t.filter((u) => u.neg)] : null;
  const lead = order ? order.slice(1).reduce<Ast>((acc, u) => ({ k: "bin", op: u.neg ? "-" : "+", a: acc, b: u.t }), order[0]!.t) : inner;
  return { k: "bin", op: "*", a: lead, b: power! };
}

/**
 * B^k·√(B) is B^((2k+1)/2), as the handheld keeps it: x^(3/2), not Giac's
 * √(x)·x, and ∫(√(x),x) is 2·x^(3/2)/3. True of the principal values for
 * every B, so it holds for negative x as well.
 */
function halfPowers(a: Ast): Ast {
  if (!(a.k === "bin" && (a.op === "*" || a.op === "/"))) return a;
  // Factors above the bar, through any fraction in the product (2·√(x)/3·x), and those below it.
  const factors: Ast[] = [];
  const below: Ast[] = [];
  const walk = (x: Ast): void => {
    if (x.k === "bin" && x.op === "*") {
      walk(x.a);
      walk(x.b);
    } else if (x.k === "bin" && x.op === "/") {
      walk(x.a);
      below.push(x.b);
    } else factors.push(x);
  };
  walk(a);
  const root = factors.findIndex((f) => f.k === "call" && f.f === "√" && f.args.length === 1 && hasVars(f.args[0]!));
  if (root < 0) return a;
  // √(B)·√(B) is B.
  const twin = factors.findIndex((f, i) => i !== root && print(f) === print(factors[root]!));
  if (twin >= 0) {
    const B0 = (factors[root] as { args: Ast[] }).args[0]!;
    const rest = factors.map((g, i) => (i === root ? B0 : g)).filter((_, i) => i !== twin);
    const prod = rest.reduce((l, r): Ast => ({ k: "bin", op: "*", a: l, b: r }));
    return below.length ? { k: "bin", op: "/", a: prod, b: below.reduce((l, r): Ast => ({ k: "bin", op: "*", a: l, b: r })) } : prod;
  }
  const B = (factors[root] as { args: Ast[] }).args[0]!;
  const key = print(B);
  const at = factors.findIndex((f, i) => i !== root && (print(f) === key || (f.k === "bin" && f.op === "^" && print(f.a) === key && f.b.k === "num" && /^\d+$/.test(f.b.v))));
  if (at < 0) return a;
  const f = factors[at]!;
  const k = f.k === "bin" && f.op === "^" && f.b.k === "num" ? Number(f.b.v) : 1;
  const merged: Ast = { k: "bin", op: "^", a: B, b: { k: "bin", op: "/", a: num(String(2 * k + 1)), b: num("2") } };
  const top = factors.map((g, i) => (i === at ? merged : g)).filter((_, i) => i !== root);
  const times = (xs: Ast[]): Ast => xs.reduce((l, r): Ast => ({ k: "bin", op: "*", a: l, b: r }));
  return below.length ? { k: "bin", op: "/", a: times(top), b: times(below) } : times(top);
}

/**
 * A whole power of a product or quotient of single factors is shared out,
 * as the handheld does: (x·y)² is x²·y², (2·x)³ is 8·x³ and (x/y)² is x²/y².
 * A sum inside stays a bracket ((x+1)·x)² is left alone).
 */
function productPower(a: Ast): Ast {
  if (!(a.k === "bin" && a.op === "^" && a.b.k === "num" && /^\d+$/.test(a.b.v))) return a;
  const base = a.a;
  if (!(base.k === "bin" && (base.op === "*" || base.op === "/"))) return a;
  const n = BigInt(a.b.v);
  const single = (x: Ast): boolean =>
    x.k === "sym" || (x.k === "num" && /^\d+$/.test(x.v)) || x.k === "call" || (x.k === "bin" && x.op === "^" && x.a.k === "sym" && x.b.k === "num" && /^\d+$/.test(x.b.v));
  const walk = (x: Ast): boolean => (x.k === "bin" && (x.op === "*" || x.op === "/") ? walk(x.a) && walk(x.b) : single(x));
  if (!walk(base)) return a;
  const raise = (x: Ast): Ast => {
    if (x.k === "bin" && (x.op === "*" || x.op === "/")) return { ...x, a: raise(x.a), b: raise(x.b) };
    if (x.k === "num") return num((BigInt(x.v) ** n).toString());
    if (x.k === "bin" && x.op === "^" && x.b.k === "num") return { ...x, b: num((BigInt(x.b.v) * n).toString()) };
    return { k: "bin", op: "^", a: x, b: num(n.toString()) };
  };
  return raise(base);
}

/**
 * Factor order in a product, as the handheld writes one (checked on a real
 * CX II CAS): the number, then each factor by its main variable, a–q first
 * and r–z last with constants between them: 2·a·√(2)·x, h·π·r^2, (a+1)·x,
 * √(a)·b, α·π·x. Longer names and Greek letters come after a–q. Of factors
 * with the same main variable the variable leads, then sums, then functions:
 * x·(x+1)·sin(x). i is last.
 */
function factorGroup(a: Ast): number {
  if (a.k === "sym" && a.name === "i") return 9;
  if (wholeNumber(a)) return 0;
  // x·log(2), but ln(2)·x.
  if (a.k === "call" && a.f === "log" && !hasVars(a)) return 8;
  const v = mainVar(a);
  if (v === undefined) return 5;
  if (a.k === "call" && /^\p{L}/u.test(a.f) && !isCommand(a.f)) return 1;
  return LAST.test(v) ? 6 : v.length > 1 ? 3 : /[a-z]/.test(v) ? 2 : 4;
}
const LAST = /^[r-z]$/;
/** 12, 2^3 or −5: what a coefficient or a factorisation is made of. */
const wholeNumber = (a: Ast): boolean => a.k === "num" || (a.k === "neg" && wholeNumber(a.a)) || (a.k === "bin" && ["^", "/"].includes(a.op) && isNum(a.a) && a.b.k === "num");
/** The variable a factor or a term goes by: the first of those in it. */
export function mainVar(a: Ast): string | undefined {
  const names: string[] = [];
  mapAst(a, (x) => {
    if (x.k === "sym" && !CONSTANT_SYMS.has(x.name)) names.push(x.name);
    return x;
  });
  return names.sort(byVar)[0];
}
const isSum = (a: Ast): boolean => (a.k === "bin" && (a.op === "+" || a.op === "-")) || (a.k === "bin" && a.op === "^" && isSum(a.a));
const holdsSum = (a: Ast): boolean => isSum(a) || (a.k === "neg" ? holdsSum(a.a) : a.k === "bin" && a.op === "*" && (holdsSum(a.a) || holdsSum(a.b)));
/** |x|·|x+1|^3 and |x−2|^7·|x+2|: sizes go by what's inside them. */
function absOrder(p: Ast, q: Ast): number {
  const [a, b] = [p, q].map((x) => (x.k === "bin" && x.op === "^" ? x.a : x)).map((x) => (x.k === "call" && x.f === "abs" ? x.args[0]! : null));
  return !a || !b ? 0 : isSum(a) && isSum(b) ? sumOrder(a, b) : Number(isSum(a)) - Number(isSum(b));
}
/** Of factors that go by the same variable: the variable, sums, functions, sums of functions: √(x)·(x+1), sin(x)·(sin(x)+1). */
function factorKind(a: Ast): number {
  if (a.k === "sym" || (a.k === "bin" && a.op === "^" && a.a.k === "sym" && a.a.name !== "ℯ" && !namesOf(a.b).has(a.a.name))) return 0;
  // (x−2)·√(−3·(x−2)), as (x−2)·√(x+1).
  if (a.k === "call" && a.f === "√") return holdsSum(a.args[0]!) ? 1.5 : 0;
  // (ℯ^x+1)·ℯ^(−x), cos(x)·ℯ^(−x) and (ln(x)+1)·x^x: these come last, and ℯ^x·ln(x) before other functions.
  if (a.k === "bin" && a.op === "^" && hasVars(a.b)) return a.a.k === "sym" && a.a.name !== "ℯ" ? 4 : a.b.k === "neg" || (isSum(a.b) && flatten(a.b)[0]!.neg) ? 4 : 1.9;
  return isSum(a) ? (funcRank(a) ? 3 : 1) : 2;
}
/** A sum's whole or decimal coefficients of one variable, highest power first; null for any other sum. */
function coefficients(a: Ast): number[] | null {
  const at = a.k === "bin" && a.op === "^" ? a.a : a;
  const v = mainVar(at);
  const out: number[] = [];
  for (const { neg, t } of flatten(at)) {
    const [c, x]: [number, Ast | 0] = t.k === "num" ? [Number(t.v), 0] : t.k === "bin" && t.op === "*" && t.a.k === "num" ? [Number(t.a.v), t.b] : [1, t];
    const n = x === 0 ? 0 : x.k === "sym" && x.name === v ? 1 : x.k === "bin" && x.op === "^" && x.a.k === "sym" && x.a.name === v && x.b.k === "num" ? Number(x.b.v) : NaN;
    if (!Number.isInteger(n) || n < 0 || n > 50 || !Number.isFinite(c)) return null;
    out[n] = neg ? -c : c;
  }
  return Array.from(out, (c) => c ?? 0).reverse();
}
/**
 * (x+1)·(x+3), (x−2)·(x−1), (x+3)·(2·x+1), (x−1)·(x^2+x+1): the lower degree, then the smaller number,
 * a power that isn't there or has no number coming before both: (x^2+1)·(x^2+x+1)·(x^2−x+1), but (x^2−2·x+2)·(x^2+2·x+2).
 */
function sumOrder(p: Ast, q: Ast): number {
  const [a, b] = [coefficients(p), coefficients(q)];
  if (!a || !b) return conjugateOrder(p, q);
  if (a.length !== b.length) return a.length - b.length;
  const k = a.findIndex((c, i) => c !== b[i]);
  if (k < 0) return 0;
  const written = (c: number) => (k === a.length - 1 || (c !== 0 && c !== 1) ? 2 : c);
  return written(a[k]!) - written(b[k]!) || a[k]! - b[k]!;
}
const holdsName = (a: Ast, name = "π"): boolean => {
  let found = false;
  mapAst(a, (x) => (x.k === "sym" && x.name === name && (found = true), x));
  return found;
};
/** ℯ, ℯ^2 or ℯ^(−1), but not ℯ^π. */
const eToANumber = (a: Ast): boolean => (a.k === "sym" ? a.name === "ℯ" : a.k === "bin" && a.op === "^" && a.a.k === "sym" && a.a.name === "ℯ" && Number.isFinite(Number(print(a.b).replace(/[()]/g, ""))));
/** Constants: π·√(3), π^2·ln(π), (√(3)−1)·√(2) and √(2)·ln(2), but ln(2)·π·√(2) and ℯ^2·(π−10). ℯ^2 leads, ℯ^2·√(10) and ℯ^2·cos(2), but for what has an ℯ in it, ln(ℯ^2+1)·ℯ, and √(2)·ℯ^2 (2 is less than ℯ). */
function constantRank(a: Ast, besidePi: boolean, besideE: boolean): number {
  const at = a.k === "bin" && a.op === "^" ? a.a : a;
  if (besideE) {
    if (eToANumber(a)) return -1;
    if (holdsName(at, "ℯ") && (isSum(at) || (at.k === "call" && at.f !== "√"))) return -2;
    if (isNum(at.k === "call" && at.f === "√" ? at.args[0]! : at, "2")) return -2;
  }
  if (holdsName(a)) return at.k === "sym" ? 1 : isSum(a) ? 1.2 : 1.5;
  if (isSum(a)) return 2;
  if ((a.k === "call" && (a.f === "√" || a.f === "root")) || (a.k === "bin" && a.op === "^" && at.k === "num")) return 3;
  return besidePi ? 0 : 4;
}

/** Names in a product go in alphabetical order on the handheld (2·a·x, x²·y²), unlike the terms of a sum, where x leads (x−a). */
const alphabetical = (m: string, n: string): number => (m < n ? -1 : m > n ? 1 : 0);

export function orderProduct(a: Ast): Ast {
  if (!(a.k === "bin" && a.op === "*")) return a;
  const factors: Ast[] = [];
  const walk = (x: Ast) => {
    if (x.k === "bin" && x.op === "*") {
      walk(x.a);
      walk(x.b);
    } else factors.push(x);
  };
  walk(a);
  if (factors.length < 2) return a;
  const besidePi = factors.some((f) => !hasVars(f) && holdsName(f));
  const besideE = factors.some(eToANumber);
  const sorted = factors
    .map((f, i) => ({ f, i, c: factorGroup(f), v: mainVar(f) ?? "", kind: factorKind(f), rank: constantRank(f, besidePi, besideE) }))
    .sort(
      (p, q) =>
        p.c - q.c ||
        (p.c === 1 ? alphabetical((p.f as { f: string }).f, (q.f as { f: string }).f) : 0) ||
        alphabetical(p.v, q.v) ||
        (p.c === 5 ? p.rank - q.rank : p.kind - q.kind) ||
        (isSum(p.f) && isSum(q.f) ? sumOrder(p.f, q.f) : 0) ||
        (p.kind === 2 && q.kind === 2 ? trigOrder(p.f, q.f) || absOrder(p.f, q.f) : 0) ||
        p.i - q.i,
    )
    .map((x) => x.f);
  // 10·2·2^(1/3) → 20·2^(1/3) and 8·3·ln(2) → 24·ln(2): the whole numbers a
  // root's whole part or a log's power (8·ln(8)) leaves in a product join the
  // coefficient (Giac's own products carry one at most). A
  // product of numbers alone is a factorisation and stays: factor(1001) is
  // 7·11·13, factor(420) is 2^2·3·5·7.
  const whole = (x: Ast | undefined): string | null => (x && x.k === "num" && /^\d+$/.test(x.v) ? x.v : null);
  const numeric = (x: Ast) => x.k === "num" || (x.k === "bin" && x.op === "^" && x.a.k === "num" && x.b.k === "num");
  let out = sorted;
  if (!sorted.every(numeric)) {
    // ln(2)·3·ln(2): the numbers lead, and a constant that comes twice is squared, 3·(ln(2))^2.
    const wholes = sorted.filter((x) => whole(x));
    const rest: { f: Ast; n: number }[] = [];
    for (const f of sorted.filter((x) => !whole(x))) {
      const same = f.k === "sym" || factorGroup(f) === 5 || factorGroup(f) === 0 ? rest.find((r) => print(r.f) === print(f)) : undefined;
      if (same) same.n++;
      else rest.push({ f, n: 1 });
    }
    if (wholes.length > 1 || rest.some((r) => r.n > 1)) {
      const c = wholes.reduce((m, x) => m * BigInt(whole(x)!), 1n);
      out = [...(wholes.length ? [num(c.toString())] : []), ...rest.map((r): Ast => (r.n === 1 ? r.f : tidy({ k: "bin", op: "^", a: r.f, b: num(String(r.n)) })))];
    }
  }
  return out.slice(1).reduce<Ast>((acc, f) => ({ k: "bin", op: "*", a: acc, b: f }), out[0]!);
}

/**
 * x+√3 before x−√3, and x+√a before x−√a: of two factors that differ only
 * in the sign of a radical or symbolic term, the handheld puts + first.
 * Integer constants keep Giac's order: (x−2)·(x+2).
 */
function conjugateOrder(p: Ast, q: Ast): number {
  const tp = flatten(p);
  const tq = flatten(q);
  if (tp.length < 2 || tp.length !== tq.length) return 0;
  if (print(tp[0]!.t) !== print(tq[0]!.t) || tp[0]!.neg !== tq[0]!.neg) return 0;
  // Pairs by the size of their radical: (x+√2)·(x−√2)·(x+√3)·(x−√3).
  if (tp.length === 2 && print(tp[1]!.t) !== print(tq[1]!.t)) {
    const [m, n] = [numericValue(tp[1]!.t), numericValue(tq[1]!.t)];
    const radical = (t: Ast) => t.k !== "num" && !hasI(t) && !hasVars(t);
    return radical(tp[1]!.t) && radical(tq[1]!.t) && Number.isFinite(m) && Number.isFinite(n) ? m - n : 0;
  }
  // Conjugates differ only in the sign of one term.
  const differ = tp.map((t, k) => print(t.t) === print(tq[k]!.t) && t.neg !== tq[k]!.neg);
  const same = tp.map((t, k) => print(t.t) === print(tq[k]!.t) && t.neg === tq[k]!.neg);
  const d = differ.indexOf(true);
  if (d < 1 || differ.filter(Boolean).length !== 1 || same.filter(Boolean).length !== tp.length - 1) return 0;
  const t = tp[d]!.t;
  // x−1 before x+1, x−1.5·y before x+1.5·y and x−i before x+i; but x+√3 before x−√3.
  const minusFirst = t.k === "num" || (t.k === "sym" && t.name === "i") || (t.k === "bin" && t.op === "*" && t.a.k === "num" && t.a.v.includes(".") && !hasI(t));
  return (tp[d]!.neg ? 1 : -1) * (minusFirst ? -1 : 1);
}

/** Variable order in a sum: r … z, then a … q, longer names, and Greek and accented letters (x+a, r+h, a+x1, x+α). */
const varRank = (name: string): number => (LAST.test(name) ? 0 : /^[a-q]$/.test(name) ? 1 : name.length > 1 ? 2 : 3);
const byVar = (m: string, n: string) => varRank(m) - varRank(n) || alphabetical(m, n);

const isNum = (a: Ast, v?: string): a is { k: "num"; v: string } => a.k === "num" && (v === undefined || a.v === v);

/**
 * A leading minus is taken out of a real constant sum, −(√2−1) rather than
 * −√2+1, and out of a fraction's numerator, −(√5−1)/2.
 */
function minusOut(a: Ast): Ast {
  const flip = (sum: Ast): Ast | null => {
    if (!(sum.k === "bin" && (sum.op === "+" || sum.op === "-"))) return null;
    const terms = flatten(sum);
    if (!terms[0]!.neg || terms.every((t) => t.neg) || terms.some((t) => hasI(t.t))) return null;
    const flipped = terms.map((t) => ({ neg: !t.neg, t: t.t }));
    return flipped.slice(1).reduce<Ast>((acc, t) => ({ k: "bin", op: t.neg ? "-" : "+", a: acc, b: t.t }), flipped[0]!.t);
  };
  if (a.k === "bin" && (a.op === "+" || a.op === "-") && !hasVars(a) && !flatten(a).some((t) => t.t.k === "bin" && t.t.op === "/")) {
    // With ℯ^(−1) in it the positive term goes first instead: ∫(ℯ^(−x),x,0,1) is 1−ℯ^(−1) on the handheld.
    const terms = flatten(a);
    const ePow = (t: Ast): boolean => print(t).includes("ℯ^(-");
    if (terms.some((t) => ePow(t.t)) && terms[0]!.neg && !terms.every((t) => t.neg)) {
      const order = [...terms.filter((t) => !t.neg), ...terms.filter((t) => t.neg)];
      return order.slice(1).reduce<Ast>((acc, t) => ({ k: "bin", op: t.neg ? "-" : "+", a: acc, b: t.t }), order[0]!.t);
    }
    const f = flip(a);
    if (f) return { k: "neg", a: f };
  }
  if (a.k === "bin" && a.op === "/") {
    const f = flip(a.a);
    if (f) return { k: "neg", a: { ...a, a: f } };
  }
  return a;
}

/**
 * A sum in a fraction, above or below the bar or a factor of either, keeps
 * the standard order (no positive term swapped to the front, as at the top
 * of an answer: 3/2−x/2), and a negative lead comes out as the fraction's
 * sign: x=−(b−d)/(a−c), y=x·z/(x−z), 1/(2·(x−1)), −(ℯ^(x·y)·y−1)/(x·ℯ^(x·y)−1).
 * Sums with i are the complex forms' business and stay as they are.
 */
function fractionSigns(a: Ast): Ast {
  // A fraction that tidy() made under a minus, −((−√D−b)/5), cancels the two signs.
  if (a.k === "neg" && a.a.k === "bin" && a.a.op === "/") {
    const f = fractionSigns(a.a);
    return f === a.a ? a : f.k === "neg" ? f.a : { k: "neg", a: f };
  }
  if (!(a.k === "bin" && a.op === "/")) return a;
  let neg = false;
  const fix = (x: Ast): Ast => {
    if (x.k === "bin" && x.op === "*") return { ...x, a: fix(x.a), b: fix(x.b) };
    if (!(x.k === "bin" && (x.op === "+" || x.op === "-")) || hasI(x)) return x;
    // A constant keeps its order unless every term is negative: −1/(π+2).
    if (!hasVars(x) && !flatten(x).every((u) => u.neg)) return x;
    const terms = hasVars(x) ? flatten(orderSum(x, false, false)) : flatten(x);
    const lead = terms[0]!.neg;
    if (lead) neg = !neg;
    const t = lead ? terms.map((u) => ({ neg: !u.neg, t: u.t })) : terms;
    return t.slice(1).reduce<Ast>((acc, u) => ({ k: "bin", op: u.neg ? "-" : "+", a: acc, b: u.t }), t[0]!.neg ? { k: "neg", a: t[0]!.t } : t[0]!.t);
  };
  // A sign already on the numerator joins the one taken out: −x·z/(z−x) is x·z/(x−z).
  let top = a.a;
  if (top.k === "neg") [neg, top] = [true, top.a];
  else if (top.k === "num" && top.v.startsWith("-")) [neg, top] = [true, num(top.v.slice(1))];
  const made: Ast = { ...a, a: fix(top), b: fix(a.b) };
  // (A/2)/a, left when the sign came off the inner fraction, is A/(2·a).
  const out = top.k === "bin" && top.op === "/" ? tidy(made) : made;
  if (print(out) === print(top === a.a ? a : { ...a, a: top }) && top === a.a) return a;
  return neg ? { k: "neg", a: out } : out;
}

/** A product tidy() just made, under a sign or a minus or over a fraction's bar, is put in order too: x−y·i, not x−i·y. */
function reorderMade(a: Ast): Ast {
  if (a.k === "bin" && a.op === "/" && a.a.k === "bin" && a.a.op === "*") return { ...a, a: orderProduct(a.a) };
  if (a.k === "neg" && a.a.k === "bin" && a.a.op === "*") return { ...a, a: orderProduct(a.a) };
  if (a.k === "bin" && (a.op === "+" || a.op === "-") && a.b.k === "bin" && a.b.op === "*") return { ...a, b: orderProduct(a.b) };
  return a;
}

/** The whole k-th root of n for the largest k ≥ 2, or null when n is no perfect power. */
function perfectPower(n: bigint): { m: bigint; k: number } | null {
  if (n < 4n) return null;
  // Past a double's range (ln(2^1100)) the estimate below is Infinity: use the primes' exponents.
  if (!Number.isFinite(Number(n))) {
    const f = primeFactors(n);
    if (!f) return null;
    const k = [...f.values()].reduce((g, e) => Number(gcdBig(BigInt(g), BigInt(e))), 0);
    if (k < 2) return null;
    return { m: [...f].reduce((m, [p, e]) => m * p ** BigInt(e / k), 1n), k };
  }
  for (let k = Math.floor(Math.log2(Number(n))); k >= 2; k--) {
    const m = BigInt(Math.round(Number(n) ** (1 / k)));
    for (const c of [m - 1n, m, m + 1n]) if (c > 1n && c ** BigInt(k) === n) return { m: c, k };
  }
  return null;
}

/**
 * ln(16) → 4·ln(2), ln(9/4) → 2·ln(3/2): the log of an exact power is written
 * as a multiple, as the handheld always does (no example has the log of a
 * perfect power). A coefficient left over a number then reduces: ln(4)/10 → ln(2)/5.
 */
function logOfPower(a: Ast): Ast {
  if (!(a.k === "call" && a.f === "ln" && a.args.length === 1)) return a;
  const r = ratOf(a.args[0]!);
  if (!r || r[0] < 2n) return a;
  const top = r[1] === 1n ? perfectPower(r[0]) : null;
  if (top) return { k: "bin", op: "*", a: num(String(top.k)), b: { ...a, args: [num(top.m.toString())] } };
  if (r[1] === 1n) return a;
  // A fraction: both parts the same power.
  const [pt, pb] = [perfectPower(r[0]), perfectPower(r[1])];
  if (!pt || !pb) return a;
  for (let k = Math.min(pt.k, pb.k); k >= 2; k--) {
    if (pt.k % k || pb.k % k) continue;
    const [m, n] = [pt.m ** BigInt(pt.k / k), pb.m ** BigInt(pb.k / k)];
    return { k: "bin", op: "*", a: num(String(k)), b: { ...a, args: [{ k: "bin", op: "/", a: num(m.toString()), b: num(n.toString()) }] } };
  }
  return a;
}

/** c·X/d with whole c and d: the common factor cancels, 2·ln(2)/10 → ln(2)/5. */
function reduceRatio(a: Ast): Ast {
  if (!(a.k === "bin" && a.op === "/" && a.b.k === "num" && /^\d+$/.test(a.b.v) && a.b.v !== "0")) return a;
  // −16^(1/4)/2 is −2/2 once the root is whole: the sign waits outside, −1.
  if (a.a.k === "neg") {
    const inner: Ast = { ...a, a: a.a.a };
    const pos = reduceRatio(inner);
    return pos === inner ? a : { k: "neg", a: pos };
  }
  const n = ratOf(a);
  if (n) {
    const g = gcdBig(n[0], n[1]);
    if (g === 1n) return a;
    return n[1] === g ? num((n[0] / g).toString()) : { ...a, a: num((n[0] / g).toString()), b: num((n[1] / g).toString()) };
  }
  const factors: Ast[] = [];
  const walk = (x: Ast) => {
    if (x.k === "bin" && x.op === "*") {
      walk(x.a);
      walk(x.b);
    } else factors.push(x);
  };
  walk(a.a);
  const whole = factors.filter((f) => f.k === "num" && /^\d+$/.test(f.v)) as { k: "num"; v: string }[];
  if (whole.length === 0 || factors.length === whole.length) return a;
  const c = whole.reduce((acc, f) => acc * BigInt(f.v), 1n);
  const d = BigInt(a.b.v);
  const g = gcdBig(c, d);
  if (g === 1n && whole.length === 1) return a;
  const rest = factors.filter((f) => !whole.includes(f as { k: "num"; v: string }));
  const parts = c / g === 1n ? rest : [num((c / g).toString()), ...rest];
  const numer = orderProduct(parts.slice(1).reduce<Ast>((acc, f) => ({ k: "bin", op: "*", a: acc, b: f }), parts[0]!));
  return d / g === 1n ? numer : { ...a, a: numer, b: num((d / g).toString()) };
}

/** A positive integer or fraction of integers, as [numerator, denominator]. */
function ratOf(a: Ast): [bigint, bigint] | null {
  if (a.k === "num" && /^\d+$/.test(a.v)) return [BigInt(a.v), 1n];
  if (a.k === "bin" && a.op === "/" && a.a.k === "num" && a.b.k === "num" && /^\d+$/.test(a.a.v) && /^\d+$/.test(a.b.v)) {
    return BigInt(a.b.v) === 0n ? null : [BigInt(a.a.v), BigInt(a.b.v)];
  }
  return null;
}

const gcdBig = (m: bigint, n: bigint): bigint => (n === 0n ? (m < 0n ? -m : m) : gcdBig(n, m % n));

/** Prime factors by trial division, or null when a large cofactor is left unsplit. */
function primeFactors(n: bigint): Map<bigint, number> | null {
  const out = new Map<bigint, number>();
  let rest = n;
  for (let d = 2n; d <= 100000n && d * d <= rest; d += d === 2n ? 1n : 2n) {
    while (rest % d === 0n) {
      out.set(d, (out.get(d) ?? 0) + 1);
      rest /= d;
    }
  }
  if (rest > 1n) {
    if (rest > 100000n * 100000n) return null;
    out.set(rest, (out.get(rest) ?? 0) + 1);
  }
  return out;
}

/**
 * The handheld's form for a root of a number, N^(p/q) with q ≥ 3: whole
 * powers come out as a coefficient, the primes left over are grouped by
 * their exponent, and the groups go largest base first, so every base is
 * squarefree and every exponent below 1: 130000^(1/5) → 13^(1/5)·10^(4/5),
 * 18^(1/3) → 3^(2/3)·2^(1/3), 9^(1/3) → 3^(2/3), 16^(1/4) → 2. A fraction
 * is rationalised, (27/4)^(1/3) → 3·2^(1/3)/2, and a power of a root merges,
 * (2^(1/7))^4 → 2^(4/7). Square roots print as √ and are left alone.
 */
function radicalForm(a: Ast): Ast | null {
  if (!(a.k === "bin" && a.op === "^")) return null;
  let base = ratOf(a.a);
  let exp = ratOf(a.b);
  // (b^(m/n))^k with a whole k: one power, b^(m·k/n).
  if (!base && exp && exp[1] === 1n && a.a.k === "bin" && a.a.op === "^") {
    const inner = ratOf(a.a.b);
    base = ratOf(a.a.a);
    if (!inner || !base) return null;
    exp = [inner[0] * exp[0], inner[1]];
  }
  if (!base || !exp || base[0] === 0n) return null;
  const g = gcdBig(exp[0], exp[1]);
  const [p, q] = [exp[0] / g, exp[1] / g];
  if (q < 3n || p === 0n) return null;
  const top = primeFactors(base[0]);
  const bottom = primeFactors(base[1]);
  if (!top || !bottom) return null;
  const powers = new Map<bigint, bigint>();
  for (const [f, e] of top) powers.set(f, BigInt(e));
  for (const [f, e] of bottom) powers.set(f, (powers.get(f) ?? 0n) - BigInt(e));
  let [cn, cd] = [1n, 1n];
  // Groups of primes by their leftover exponent r/q, in lowest terms.
  const groups = new Map<string, { r: bigint; s: bigint; base: bigint }>();
  for (const [f, e] of powers) {
    const total = e * p;
    // Floor division, so a prime in the denominator leaves a positive remainder: 2^(−2/3) = 2^(1/3)/2.
    let whole = total / q;
    if (total % q !== 0n && total < 0n) whole -= 1n;
    const rem = total - whole * q;
    if (whole > 0n) cn *= f ** whole;
    if (whole < 0n) cd *= f ** -whole;
    if (rem === 0n) continue;
    const h = gcdBig(rem, q);
    const key = `${rem / h}/${q / h}`;
    const grp = groups.get(key) ?? { r: rem / h, s: q / h, base: 1n };
    grp.base *= f;
    groups.set(key, grp);
  }
  const roots = [...groups.values()].sort((m, n) => Number(n.base - m.base));
  const factors: Ast[] = [
    ...(cn !== 1n || roots.length === 0 ? [num(cn.toString())] : []),
    // 200^(1/4) is √(5)·2^(3/4).
    ...roots.map((r): Ast => (r.s === 2n ? { k: "call", f: "√", args: [num(r.base.toString())] } : { k: "bin", op: "^", a: num(r.base.toString()), b: { k: "bin", op: "/", a: num(r.r.toString()), b: num(r.s.toString()) } })),
  ];
  const product = factors.slice(1).reduce<Ast>((acc, f) => ({ k: "bin", op: "*", a: acc, b: f }), factors[0]!);
  const out: Ast = cd === 1n ? product : { k: "bin", op: "/", a: product, b: num(cd.toString()) };
  return print(out) === print(a) ? null : out;
}

/** Local clean-ups, applied bottom-up. */
function tidy(a: Ast): Ast {
  if (a.k === "call") return logOfPower(a);
  if (a.k === "neg" && a.a.k === "neg") return a.a.a;
  // −(b−c) → c−b
  if (a.k === "neg" && a.a.k === "bin" && a.a.op === "-") return { k: "bin", op: "-", a: a.a.b, b: a.a.a };
  // −(b−c)/a → (c−b)/a
  if (a.k === "neg" && a.a.k === "bin" && a.a.op === "/" && a.a.a.k === "bin" && a.a.a.op === "-") {
    return { ...a.a, a: { k: "bin", op: "-", a: a.a.a.b, b: a.a.a.a } };
  }
  if (a.k !== "bin") return a;
  const { op, a: l, b: r } = a;
  if (op === "*") {
    if (isNum(r, "1")) return l;
    if (isNum(l, "1")) return r;
    // 1/2·x → x/2, (3/4)·x → 3·x/4, 1/2·(a+b) → (a+b)/2: the handheld
    // writes the denominator last.
    if (l.k === "bin" && l.op === "/" && isNum(l.a) && isNum(l.b) && (r.k !== "bin" || r.op === "+" || r.op === "-" || r.op === "^" || (r.op === "*" && isNum(r.a)))) {
      const numer = l.a.v === "1" ? r : { k: "bin" as const, op: "*" as const, a: l.a, b: r };
      return reduceRatio({ k: "bin", op: "/", a: numer, b: l.b });
    }
    // π/180·cos(x) → π·cos(x)/180, as the handheld writes a derivative in degrees or gradians.
    if (l.k === "bin" && l.op === "/" && l.a.k === "sym" && l.a.name === "π" && isNum(l.b) && (r.k === "sym" || r.k === "call" || (r.k === "bin" && r.op === "^"))) {
      return { k: "bin", op: "/", a: { k: "bin", op: "*", a: l.a, b: r }, b: l.b };
    }
    // 1/ln(2)·ln(x) → ln(x)/ln(2)
    if (l.k === "bin" && l.op === "/" && isNum(l.a, "1") && !isNum(l.b)) return { k: "bin", op: "/", a: r, b: l.b };
    // √3/6·(x−2) → √3·(x−2)/6, sin(1)/cos(1)³·y → sin(1)·y/cos(1)³: the handheld writes a
    // product over one bar (a series' terms too: cos(2)·(x−2)²/2), checked on a real CX II CAS.
    if (l.k === "bin" && l.op === "/" && l.a.k !== "neg" && !(isNum(l.a) && l.a.v.startsWith("-")) && r.k !== "list" && r.k !== "mat")
      return { k: "bin", op: "/", a: { k: "bin", op: "*", a: l.a, b: r }, b: l.b };
    // (−a)·b → −(a·b), so the sign leads the term; also (−2)·π² and a·(−b).
    if (l.k === "neg") return { k: "neg", a: tidy({ k: "bin", op: "*", a: l.a, b: r }) };
    // (isNum(l,"1") above narrows l's type; the literal is read back plainly.)
    const lit = l as Ast;
    if (lit.k === "num" && lit.v.startsWith("-")) return { k: "neg", a: tidy({ k: "bin", op: "*", a: num(lit.v.slice(1)), b: r }) };
    if (r.k === "neg") return { k: "neg", a: tidy({ k: "bin", op: "*", a: l, b: r.a }) };
    // (−1/2)·x → −(x/2)
    if (l.k === "bin" && l.op === "/" && (l.a.k === "neg" || (isNum(l.a) && l.a.v.startsWith("-")))) {
      const top = l.a.k === "neg" ? l.a.a : num((l.a as { v: string }).v.slice(1));
      return { k: "neg", a: tidy({ k: "bin", op: "*", a: { ...l, a: top }, b: r }) };
    }
  }
  if (op === "/" && l.k === "bin" && l.op === "*" && isNum(l.b, "1")) return { ...a, a: l.a };
  // a/(−b) → −(a/b): no 2/-(…) on screen.
  if (op === "/" && r.k === "neg") return { k: "neg", a: { ...a, b: r.a } };
  // (A/2)/a → A/(2·a)
  if (op === "/" && l.k === "bin" && l.op === "/") return tidy({ k: "bin", op: "/", a: l.a, b: { k: "bin", op: "*", a: l.b, b: r } });
  // (−√D−b)/(2·a) → −(√D+b)/(2·a): a numerator whose terms are all negative.
  if (op === "/" && l.k === "bin" && (l.op === "+" || l.op === "-")) {
    const terms = flatten(l);
    if (terms.every((t) => t.neg)) {
      const sum = terms.slice(1).reduce<Ast>((acc, t) => ({ k: "bin", op: "+", a: acc, b: t.t }), terms[0]!.t);
      return { ...a, a: { k: "neg", a: orderSum(sum, false) } };
    }
  }
  // −3/2 is drawn with the minus before the bar, not in the numerator.
  if (op === "/" && isNum(l) && l.v.startsWith("-")) return { k: "neg", a: { ...a, a: num(l.v.slice(1)) } };
  if (op === "^" && isNum(r, "1")) return l;
  if (op === "^") {
    const rf = radicalForm(a);
    if (rf) return rf;
  }
  if (op === "/") {
    const lp = reduceRatio(a);
    if (lp !== a) return lp;
  }
  if (op === "+" && r.k === "neg") return { k: "bin", op: "-", a: l, b: r.a };
  // a + (−b)/c → a − b/c
  if (op === "+" && r.k === "bin" && r.op === "/" && r.a.k === "neg") {
    return { k: "bin", op: "-", a: l, b: { ...r, a: r.a.a } };
  }
  if (op === "+" && r.k === "bin" && r.op === "/" && isNum(r.a) && r.a.v.startsWith("-")) {
    return { k: "bin", op: "-", a: l, b: { ...r, a: num(r.a.v.slice(1)) } };
  }
  if (op === "+" && isNum(r) && r.v.startsWith("-")) return { k: "bin", op: "-", a: l, b: num(r.v.slice(1)) };
  if (op === "-" && r.k === "neg") return { k: "bin", op: "+", a: l, b: r.a };
  return a;
}

type Term = { neg: boolean; t: Ast };

function flatten(a: Ast, neg = false, out: Term[] = []): Term[] {
  if (a.k === "bin" && a.op === "+") {
    flatten(a.a, neg, out);
    flatten(a.b, neg, out);
  } else if (a.k === "bin" && a.op === "-") {
    flatten(a.a, neg, out);
    flatten(a.b, !neg, out);
  } else if (a.k === "neg") {
    flatten(a.a, !neg, out);
  } else out.push({ neg, t: a });
  return out;
}

/** Exponents of each variable in a term's polynomial part. */
function degrees(a: Ast, into: Map<string, number> = new Map()): Map<string, number> {
  if (a.k === "sym" && a.name !== "i") into.set(a.name, (into.get(a.name) ?? 0) + 1);
  else if (a.k === "bin" && a.op === "*") {
    degrees(a.a, into);
    degrees(a.b, into);
  } else if (a.k === "bin" && a.op === "/") degrees(a.a, into);
  else if (a.k === "bin" && a.op === "^" && a.a.k === "sym" && a.b.k === "num") {
    into.set(a.a.name, (into.get(a.a.name) ?? 0) + Number(a.b.v));
  } else if (a.k === "bin" && a.op === "^" && a.a.k === "sym" && a.b.k === "bin" && a.b.op === "/" && isNum(a.b.a) && isNum(a.b.b)) {
    into.set(a.a.name, (into.get(a.a.name) ?? 0) + Number(a.b.a.v) / Number(a.b.b.v));
  } else if (a.k === "bin" && a.op === "^" && (a.a.k === "bin" && (a.a.op === "+" || a.a.op === "-")) && a.b.k === "num") {
    // (x+y)² counts as its leading term squared, so it sorts ahead of −y².
    const total = (m: Map<string, number>) => [...m.values()].reduce((s, v) => s + v, 0);
    const lead = flatten(a.a).map((t) => degrees(t.t)).sort((p, q) => total(q) - total(p))[0];
    for (const [k, v] of lead ?? []) into.set(k, (into.get(k) ?? 0) + v * Number(a.b.v));
  } else if (a.k === "neg") degrees(a.a, into);
  return into;
}

/**
 * Where a term stands among those with its variable `v` in them, highest
 * first; null without it. A function of v leads (ℯ^x ahead of the rest), then
 * a fraction over a sum of it (2/(x−1)+x+1), then its powers: x^2, x, √(x), 1/x.
 */
function standing(a: Ast, v: string): number | null {
  if (!namesOf(a).has(v)) return null;
  const den = denominatorOf(a);
  const root = (x: Ast): number => (x.k === "call" && x.f === "√" ? (degrees(x.args[0]!).get(v) ?? 0) / 2 : x.k === "bin" && (x.op === "*" || x.op === "/") ? root(x.a) + (x.op === "*" ? root(x.b) : 0) : x.k === "neg" ? root(x.a) : 0);
  const over = den && namesOf(den).has(v) ? (sumOf(den, v) || funcRank(den) ? 1000 : -(degrees(den).get(v) ?? 0) - root(den)) : 0;
  return (degrees(a).get(v) ?? 0) + root(a) + over + 10_000 * funcRank(a, v);
}
/** Whether a product has a sum with v in it as a factor: 25·(5·x+3). */
const sumOf = (a: Ast, v: string): boolean => (isSum(a) ? namesOf(a).has(v) : a.k === "bin" && a.op === "*" && (sumOf(a.a, v) || sumOf(a.b, v)));
export const namesOf = (a: Ast): Set<string> => {
  const names = new Set<string>();
  mapAst(a, (x) => {
    if (x.k === "sym" && !CONSTANT_SYMS.has(x.name)) names.add(x.name);
    return x;
  });
  return names;
};

function denominatorOf(a: Ast): Ast | null {
  if (a.k === "bin" && a.op === "/") return a.b;
  if (a.k === "bin" && a.op === "*") return denominatorOf(a.a) ?? denominatorOf(a.b);
  if (a.k === "neg") return denominatorOf(a.a);
  return null;
}

function compareTerms(p: Ast, q: Ast): number {
  for (const n of [...new Set([...namesOf(p), ...namesOf(q)])].sort(byVar)) {
    const [sp, sq] = [standing(p, n), standing(q, n)];
    if (sp !== sq) return sp === null ? 1 : sq === null ? -1 : sq - sp;
    // b·cos(x)+a·sin(x): by the function of the variable, whatever is beside it.
    const [fp, fq] = [trigOf(p, n), trigOf(q, n)];
    if (fp && fq && fp.args === fq.args && fp.f !== fq.f) return fp.f < fq.f ? -1 : 1;
  }
  // sin(3·x)+sin(x), ln(x+1)+ln(x): of one function of each, the one of more; sin(2·x)+cos(x) too.
  const [gp, gq] = [functionOf(p), functionOf(q)];
  if (gp && gq && (gp.f === gq.f || (TRIG.includes(gp.f) && TRIG.includes(gq.f)))) {
    const [cp, cq] = [coefficients(gp.of), coefficients(gq.of)];
    if (cp && cq && mainVar(gp.of) === mainVar(gq.of)) {
      if (cp.length !== cq.length) return cq.length - cp.length;
      if (cp[0] !== cq[0]) return cq[0]! - cp[0]!;
      if (isSum(gp.of) !== isSum(gq.of)) return isSum(gp.of) ? -1 : 1;
    }
  }
  // ℯ^(2·x)+2·ℯ^x: of two powers of one number, the higher.
  const [ep, eq] = [powerIn(p), powerIn(q)];
  if (ep && eq && ep.of === eq.of && Number.isFinite(ep.n) && Number.isFinite(eq.n) && ep.n !== eq.n) return eq.n - ep.n;
  // 1/(x+1)+1/(x−1)+1/x: of two fractions over sums, the larger number under the bar first.
  const [dp, dq] = [denominatorOf(p), denominatorOf(q)];
  if (dp && dq && isSum(dp) && isSum(dq) && coefficients(dp) && coefficients(dq) && sumOrder(dp, dq)) return -sumOrder(dp, dq);
  // A plain number is last: x+2·√(2)+3.
  if (!hasVars(p) && !hasVars(q) && !hasI(p) && !hasI(q) && isNum(p) !== isNum(q)) return isNum(p) ? 1 : -1;
  // The imaginary part comes after the real part: x+1+2·i.
  const i = Number(hasI(p)) - Number(hasI(q));
  if (i) return i;
  // cos(x)·sin(y) before sin(x)·cos(y): by the function of the first variable.
  const [tp, tq] = [trigKey(p), trigKey(q)];
  return tp && tq && tp !== tq ? (tp < tq ? -1 : 1) : 0;
}

/** max(2,x), max(b,a), max(x,x^2) and max(2·x,x+1): the two in the order opposite to a sum's, sums last. */
function largest(a: Ast): Ast {
  if (!(a.k === "call" && (a.f === "max" || a.f === "min") && a.args.length === 2 && hasVars(a))) return a;
  const [p, q] = a.args as [Ast, Ast];
  const [m, n] = [mainVar(p), mainVar(q)];
  const order =
    m !== n ? (m === undefined ? -1 : n === undefined ? 1 : byVar(n, m)) : Number(isSum(p)) - Number(isSum(q)) || compareTerms(q, p) || Number(p.k === "neg") - Number(q.k === "neg");
  return order > 0 ? { ...a, args: [q, p] } : a;
}

/** The one function of a variable a term is a number of: 3·sin(2·x). */
function functionOf(a: Ast): { f: string; of: Ast } | null {
  if (a.k === "neg" || (a.k === "bin" && a.op === "/" && !hasVars(a.b))) return functionOf(a.a);
  if (a.k === "bin" && a.op === "*") return hasVars(a.a) ? (hasVars(a.b) ? null : functionOf(a.a)) : functionOf(a.b);
  return a.k === "call" && a.args.length === 1 && a.f !== "√" && hasVars(a) ? { f: a.f, of: a.args[0]! } : null;
}

/** The power with a variable in it that a term has as a factor, ℯ^(2·x), and what its exponent is where every variable is 1. */
function powerIn(a: Ast): { of: string; n: number } | null {
  if (a.k === "neg") return powerIn(a.a);
  if (a.k === "bin" && a.op === "*") return powerIn(a.a) ?? powerIn(a.b);
  if (a.k !== "bin" || a.op !== "^" || !hasVars(a.b) || hasVars(a.a)) return null;
  return { of: print(a.a), n: numericValue(mapAst(a.b, (x) => (x.k === "sym" && !CONSTANT_SYMS.has(x.name) ? num("1") : x))) };
}

/** The one sin, cos or tan of a variable a term has as a factor, and what it's of. */
function trigOf(a: Ast, v: string): { f: string; args: string } | null {
  if (a.k === "neg") return trigOf(a.a, v);
  if (a.k === "bin" && a.op === "*") {
    const [l, r] = [trigOf(a.a, v), trigOf(a.b, v)];
    return l && r ? null : (l ?? r);
  }
  if (a.k === "bin" && a.op === "/") return trigOf(a.a, v);
  return a.k === "call" && TRIG.includes(a.f) && namesOf(a).has(v) ? { f: a.f, args: a.args.map((x) => print(x)).join() } : null;
}

/** 2 for a term with ℯ^(…v…), 1 for another function of v, else 0; of any variable without a v. A square root is a power. */
function funcRank(a: Ast, v?: string): number {
  let rank = 0;
  const has = (x: Ast) => (v === undefined ? hasVars(x) : namesOf(x).has(v));
  mapAst(a, (x) => {
    if (x.k === "bin" && x.op === "^" && x.a.k === "sym" && x.a.name === "ℯ" && has(x.b)) rank = 2;
    else if (x.k === "call" && !(x.f === "√" && !isSum(x.args[0]!)) && x.args.some(has)) rank = Math.max(rank, 1);
    return x;
  });
  return rank;
}

const CONSTANT_SYMS = new Set(["π", "ℯ", "i", "∞"]);
const hasVars = (a: Ast): boolean => {
  let found = false;
  mapAst(a, (x) => {
    if (x.k === "sym" && !CONSTANT_SYMS.has(x.name)) found = true;
    return x;
  });
  return found;
};

/** Reorder a sum of terms the way the handheld prints it. */
export function orderSum(a: Ast, ascending: boolean, swap = true): Ast {
  if (!(a.k === "bin" && (a.op === "+" || a.op === "-"))) return a;
  const terms = flatten(a);
  if (terms.length < 2) return a;
  // A constant: only the imaginary part moves, after the real part (1+√3·i).
  if (!terms.some((t) => hasVars(t.t))) {
    if (!terms.some((t) => hasI(t.t)) || ascending) return a;
    const sorted = [...terms].sort((p, q) => Number(hasI(p.t)) - Number(hasI(q.t)));
    if (sorted[0]!.neg && sorted.length > 1) {
      const k = sorted.findIndex((x) => !x.neg);
      if (k > 0 && !hasI(sorted[k]!.t)) sorted.unshift(...sorted.splice(k, 1));
    }
    return sorted.slice(1).reduce<Ast>(
      (acc, t) => ({ k: "bin", op: t.neg ? "-" : "+", a: acc, b: t.t }),
      sorted[0]!.neg ? { k: "neg", a: sorted[0]!.t } : sorted[0]!.t,
    );
  }
  const sorted = terms
    .map((t, i) => ({ ...t, i }))
    .sort((p, q) => (ascending ? -1 : 1) * compareTerms(p.t, q.t) || p.i - q.i);
  // A negative lead swaps with a positive term of the same total degree
  // (b³/3 − a³/3), or of the same function (c1·sin(x) − cos(x)), or with the
  // only other term (3/2 − x/2, x − cos(x)).
  if (sorted[0]!.neg && !ascending && swap) {
    const total = (x: Ast) => [...degrees(x).values()].reduce((s, v) => s + v, 0);
    const lead = total(sorted[0]!.t);
    const under = denominatorOf(sorted[0]!.t);
    const v = funcRank(sorted[0]!.t) ? mainVar(sorted[0]!.t) : undefined;
    let k = under && hasVars(under) ? -1 : sorted.findIndex((x) => !x.neg && (v ? standing(x.t, v) === standing(sorted[0]!.t, v) : total(x.t) === lead));
    if (k < 0 && sorted.length === 2 && !sorted[1]!.neg) k = 1;
    if (k > 0) sorted.unshift(...sorted.splice(k, 1));
  } else if (sorted[0]!.neg && ascending) {
    // Lowest power first, but not a leading minus: z−1, not −1+z.
    const k = sorted.findIndex((x) => !x.neg);
    if (k > 0) sorted.unshift(...sorted.splice(k, 1));
  }
  return sorted.slice(1).reduce<Ast>(
    (acc, t) => ({ k: "bin", op: t.neg ? "-" : "+", a: acc, b: t.t }),
    sorted[0]!.neg ? { k: "neg", a: sorted[0]!.t } : sorted[0]!.t,
  );
}

function hasI(a: Ast): boolean {
  let found = false;
  mapAst(a, (x) => {
    if (x.k === "sym" && x.name === "i") found = true;
    return x;
  });
  return found;
}

const TRIG = ["sin", "cos", "tan"];
/** sin(x) and cos(x) as factors: by argument variable, then sin, cos, tan (2·sin(x)·cos(x)). */
function trigCall(a: Ast): { v: string; f: string } | null {
  const c = a.k === "bin" && a.op === "^" ? a.a : a;
  if (c.k !== "call" || !TRIG.includes(c.f) || !c.args[0]) return null;
  const names: string[] = [];
  mapAst(c.args[0], (x) => {
    if (x.k === "sym" && !CONSTANT_SYMS.has(x.name)) names.push(x.name);
    return x;
  });
  return { v: names.sort(byVar)[0] ?? "", f: c.f };
}
function trigOrder(p: Ast, q: Ast): number {
  const [a, b] = [trigCall(p), trigCall(q)];
  if (!a || !b) return 0;
  return byVar(a.v, b.v) || TRIG.indexOf(a.f) - TRIG.indexOf(b.f);
}
/** A term's trig factor on its first variable, by name ("cos" < "sin"), for ordering sums. */
function trigKey(a: Ast): string | null {
  const found: { v: string; f: string }[] = [];
  mapAst(a, (x) => {
    const t = trigCall(x);
    if (t && x.k === "call") found.push(t);
    return x;
  });
  if (found.length < 2) return null;
  return found.sort((p, q) => byVar(p.v, q.v))[0]!.f;
}
