// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * solve for an unknown that's in the equation once, as the handheld does it:
 * by undoing what's done to it a layer at a time, each layer that isn't always
 * possible leaving its condition (each form checked on a real CX II CAS).
 * solve(x=2·ℯ^(3·y)−1,y) is y=ln((x+1)/2)/3 and x>−1, solve(f=k/r^2,r) is
 * r=−√(k/f) and k/f≥0 or r=√(k/f) and k/f≥0, and solve(y=|x|,x) is x=−y and
 * y≥0 or x=y and y≥0, which Giac doesn't solve.
 *
 * ℯ^u=W and b^u=W need W>0; √(u)=W, |u|=W and u^n=W with n even need W≥0. A
 * term, a factor, ln, log and an odd power need nothing. A condition that holds
 * for every value goes. sin and cos need −1≤W≤1 (their solutions are Giac's),
 * and sin⁻¹ an angle it can give. An unknown in more than one place gives no
 * conditions.
 */
import { mapAst, num, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { canonical } from "./canonical";
import { numericValue, shownDecimal, unrounded } from "./format";
import { content, decimal, factorsOf, isSum, letters, over, sum, terms, times, whole } from "./roots";
import { translate } from "./translate";
import type { Giac, Settings } from "./evaluate";

type Bin = Extract<Ast, { k: "bin" }>;
type Op = "≥" | ">" | "≤" | "<";
const FLIP: Record<Op, Op> = { "≥": "≤", "≤": "≥", ">": "<", "<": ">" };
const CONSTANTS = new Set(["π", "ℯ", "i", "∞"]);
const bin = (op: Bin["op"], a: Ast, b: Ast): Bin => ({ k: "bin", op, a, b });
const value = (a: Ast): number => numericValue(unrounded(a));

export function names(a: Ast): Set<string> {
  const out = new Set<string>();
  mapAst(a, (x) => (x.k === "sym" && !CONSTANTS.has(x.name) && out.add(x.name), x));
  return out;
}
function count(a: Ast, name: string): number {
  let n = 0;
  mapAst(a, (x) => (x.k === "sym" && x.name === name && n++, x));
  return n;
}
/** The handheld's order of names in a condition: r to z, then a to q. */
const rank = (n: string): string => (n >= "r" ? "0" : "1") + n;
const byRank = (a: string, b: string): number => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0);

/** A term's number and what's left of it. */
function parted(t: Ast): { c: number; rest: Ast[]; below: Ast[] } {
  const { top, below, sign } = factorsOf(t);
  let c = sign.neg ? -1 : 1;
  for (const x of top) if (!letters(x)) c *= value(x);
  for (const x of below) if (!letters(x)) c /= value(x);
  return { c, rest: top.filter(letters), below: below.filter(letters) };
}
const powerOf = (fs: Ast[], name: string): number => fs.reduce((n, f) => n + (f.k === "sym" && f.name === name ? 1 : f.k === "bin" && f.op === "^" && f.a.k === "sym" && f.a.name === name ? value(f.b) : 0), 0);

/** The number of the term that leads: the highest power of the first name, then of the next. */
function leading(s: Ast): number {
  const order = [...names(s)].sort(byRank);
  const ts = terms(s).map(({ neg, t }) => parted(neg ? { k: "neg", a: t } : t));
  const best = ts.reduce((p, q) => {
    for (const n of order) {
      const d = powerOf(q.rest, n) - powerOf(p.rest, n);
      if (d) return d > 0 ? q : p;
    }
    return p;
  });
  return best.c;
}

/** Whether it's never negative as it's written: y^2+1, a^2+b^2. */
const never = (a: Ast): boolean =>
  !letters(a) ? value(a) >= 0 : a.k === "bin" && a.op === "^" && !letters(a.a) && value(a.a) > 0 ? true : isSum(a) ? terms(a).every(({ neg, t }) => !neg && never(t)) : a.k === "bin" && a.op === "^" && a.b.k === "num" && Number(a.b.v) % 2 === 0 ? true : (a.k === "bin" && (a.op === "*" || a.op === "/") && never(a.a) && never(a.b)) || (a.k === "call" && a.f === "abs");

const tidy = (a: Ast): Ast => canonical(a, { asGiven: true });
type Condition = { all: Ast[][] };
/** W≥0 or W>0 as the handheld writes it: numbers out of it, its first term positive, and solved where the name is alone. Alternatives (y<−2, y>2) each go with every solution; null where it isn't one it writes. */
async function condition(w: Ast, op: Op, read: Read, inexact: boolean, half: boolean, digits: number): Promise<Condition | null> {
  if (!letters(w)) return { all: [[]] };
  if (never(w) && (op === "≥" || (isSum(w) && terms(w).some(({ t }) => !letters(t))))) return { all: [[]] };
  const { top, below, sign } = factorsOf(w);
  let scaled = sign.neg || half;
  let flip = sign.neg;
  const side = (fs: Ast[]) =>
    fs.flatMap((f) => {
      if (!letters(f)) {
        if (value(f) < 0) flip = !flip;
        scaled = true;
        return [];
      }
      if (!isSum(f)) return [f];
      const lead = leading(f);
      if (lead < 0) flip = !flip;
      if (inexact) {
        // By its first number: 1.5−0.5·y is y−3.
        if (Math.abs(lead) === 1 && lead > 0) return [f];
        scaled = true;
        return [sum(terms(f).map(({ neg, t }) => {
          const p = parted(neg ? { k: "neg", a: t } : t);
          const c = p.c / lead;
          const n = Math.abs(Math.abs(c) - 1) < 1e-13 && p.rest.length + p.below.length ? [] : [shownDecimal(Math.abs(c), digits)];
          return { neg: c < 0, t: over(times(n.length || p.rest.length ? [...n, ...p.rest] : [num("1.")]), times(p.below)) };
        }))].map(tidy);
      }
      const { p, q, shared, v } = content(f);
      if (p !== 1n || q !== 1n || lead < 0) scaled = true;
      const u = v ?? num("1");
      return [...shared, tidy(lead < 0 ? sum(terms(u).map(({ neg, t }) => ({ neg: !neg, t }))) : u)];
    });
  const [up, down] = [side(top), side(below)];
  const rel: Op = flip ? FLIP[op] : op;
  const strict = op === ">";
  // One bracket on its own: y−3≥0 is y≥3 (but y−3≤0 for 3−y≥0), and 2·y+1≥0 y≥−1/2.
  const alone = (f: Ast, r: Op, solve: boolean): Ast | null => {
    if (!isSum(f)) return bin(r, f, num(inexact ? "0." : "0"));
    const ts = terms(f).map(({ neg, t }) => ({ neg, t, ...parted(neg ? { k: "neg", a: t } : t) }));
    const [n, others] = [ts.filter((t) => !t.rest.length && !t.below.length), ts.filter((t) => t.rest.length || t.below.length)];
    // x^2−2·x−8: no condition.
    if ([...names(f)].some((x) => new Set(others.map((t) => powerOf(t.rest, x)).filter((k) => k > 0)).size > 1)) return null;
    const lead = leading(f);
    if ((solve || inexact) && n.length === 1 && others.length === 1 && lead > 0) {
      const c = -n[0]!.c / lead;
      const by: Ast = inexact ? shownDecimal(Math.abs(c), digits) : over(n[0]!.t, Math.abs(lead) === 1 ? num("1") : num(String(lead)));
      return bin(r, over(times(others[0]!.rest), times(others[0]!.below)), c < 0 ? { k: "neg", a: by } : by);
    }
    return solve && !inexact && lead > 1 ? bin(r, bin("/", f, num(String(lead))), num("0")) : bin(r, f, num(inexact ? "0." : "0"));
  };
  const all = [...up, ...down];
  if (!all.length) return { all: [[]] };
  if (strict) {
    const single = async (f: Ast, r: Op): Promise<Ast[] | null> => {
      const free = [...names(f)];
      const a = alone(f, r, free.length === 1);
      if (!a || a.k !== "bin") return null;
      if (free.length > 1 || a.a.k === "sym") return [a];
      const solved = await read(`solve(${print(a)},${free[0]})`, inexact);
      const out: Ast[] = [];
      const split = (x: Ast): void => (x.k === "bin" && x.op === "or" ? (split(x.a), split(x.b)) : void out.push(x));
      if (solved) split(solved);
      return out.length && out.every((x) => x.k === "bin" && x.a.k === "sym" && x.op in FLIP) ? out : null;
    };
    if (all.length === 1) {
      const a = await single(all[0]!, rel);
      return a && { all: a.map((x) => [x]) };
    }
    if (all.length > 2) return null;
    const [p, q] = all.sort((x, y) => byRank([...names(x)].sort(byRank)[0]!, [...names(y)].sort(byRank)[0]!)) as [Ast, Ast];
    const [a, b, c, d] = [await single(p, ">"), await single(q, rel), await single(p, "<"), await single(q, FLIP[rel])];
    return a?.length === 1 && b?.length === 1 && c?.length === 1 && d?.length === 1 ? { all: [[a[0]!, b[0]!], [c[0]!, d[0]!]] } : null;
  }
  if (all.length === 1 && up.length === 1) {
    const a = alone(up[0]!, rel, !scaled);
    return a && { all: [[a]] };
  }
  const written = await read(print(over(times(up), times(down))), false);
  return written && { all: [[bin(rel, written, num(inexact ? "0." : "0"))]] };
}

/** −1≤W≤1 as the handheld writes it: −2≤y≤2 for y/2, and −1≤y/a≤1. */
async function range(w: Ast, [lo, hi]: [Ast, Ast], read: Read, inexact: boolean): Promise<Condition | null> {
  const w0 = await read(print(w), inexact);
  if (!w0) return null;
  const e = unrounded(w0);
  if (!letters(e)) return { all: [[]] };
  const [y, ...more] = [...names(e)];
  const { rest, below } = parted(e);
  const only = rest.length === 1 && !below.length ? rest[0]! : null;
  const linear = !more.length && count(e, y!) === 1 && (only ? only.k === "sym" || (isSum(only) && terms(only).every(({ t }) => !letters(t) || parted(t).rest.every((x) => x.k === "sym"))) : isSum(e) && terms(e).every(({ t }) => !letters(t) || (parted(t).rest.every((x) => x.k === "sym") && !parted(t).below.length)));
  if (!linear) {
    const shown = await read(print(e), false);
    return shown && { all: [[bin("≤", bin("≤", lo, shown), hi)]] };
  }
  const ends: Ast[] = [];
  for (const end of [lo, hi]) {
    const at = await read(`solve(${print(bin("=", e, end))},${y})`, inexact);
    if (!at || at.k !== "bin" || at.op !== "=") return null;
    ends.push(at.b);
  }
  const [p, q] = value(ends[0]!) < value(ends[1]!) ? ends : [ends[1]!, ends[0]!];
  return { all: [[bin("≤", bin("≤", p!, sym(y!)), q!)]] };
}
type Need = { w: Ast; op: Op; in?: undefined } | { w: Ast; op?: undefined; in: [Ast, Ast] };

/** Reads an entry; approx for a decimal answer. */
type Read = (entry: string, approx: boolean) => Promise<Ast | null>;

/** n as p/q with a small q, 2/3. */
function fraction(n: number): [number, number] | null {
  for (let q = 1; q < 12; q++) if (Math.abs(n * q - Math.round(n * q)) < 1e-9) return [Math.round(n * q), q];
  return null;
}

/** The solutions of a=b for v with their conditions, or null for one it leaves to Giac. `given` is Giac's answer's solutions, none where it found none. */
export async function isolated(a: Ast, b: Ast, v: string, given: Ast[], read: Read, giac: Giac, settings: Settings): Promise<Ast | null> {
  if (count(a, v) + count(b, v) !== 1) return null;
  let [s, w] = count(a, v) ? [a, b] : [b, a];
  if (!letters(w)) {
    // Numbers on both sides: Giac's answer, unless a letter is beside the unknown.
    if (names(s).size < 2) return null;
  }
  const inexact = decimal(a) || decimal(b) || settings.mode === "approx";
  const needs: Need[] = [];
  /** The second solution, from an even power or |u|, the number its root is multiplied by, and which of the two has the minus. */
  let second: Ast | null = null;
  let gain = 1;
  let minus = false;
  let shifted = false;
  /** (x−1/2)^2 is worked with as (2·x−1)^2/4. */
  let half = false;
  /** A root of the handheld's own, 1/√(y) for √(1/y); and a bracket squared with more beside it, multiplied out. */
  let own = false;
  /** Shifted inside and outside, 1/(x−1)^2+1. */
  let joined = false;
  /** The unknown in a sin or cos: Giac's solutions. */
  let wave = false;
  let spread = false;
  s = mapAst(s, (x) => {
    if (x.k !== "bin" || (x.op !== "+" && x.op !== "-") || !count(x, v)) return x;
    const [u, c] = count(x.a, v) ? [x.a, x.b] : [x.b, x.a];
    if (c.k !== "bin" || c.op !== "/" || whole(c.a) === null || whole(c.b) === null) return x;
    half = true;
    const by: Ast = u.k === "sym" ? bin("*", c.b, u) : { k: "bin", op: "*", a: c.b, b: u };
    return bin("/", count(x.a, v) ? bin(x.op, by, c.a) : bin(x.op, c.a, by), c.b);
  });
  const each = (f: (x: Ast) => Ast) => {
    w = f(w);
    if (second) second = f(second);
  };
  const scale = (x: Ast, by: 1 | -1) => {
    if (second) gain *= letters(x) ? Math.abs(parted(x).c) ** by : rational(x) ** by;
    if (second && !letters(x) && value(x) < 0) minus = !minus;
  };
  const two = async (root: Ast) => {
    const work = quotient(root) ? root : await read(print(root), inexact);
    if (!work) return false;
    const r = unrounded(work);
    // a·√(b) for √(a^2·b): the two signs stand for |a|.
    const plain = root.k === "call" && root.f === "abs" ? r : mapAst(r, (x) => (x.k === "call" && x.f === "abs" && x.args.length === 1 && letters(x) ? x.args[0]! : x));
    const { top, below } = factorsOf(plain);
    gain = letters(plain) ? top.reduce((n, x) => n * rational(x), 1) / below.reduce((n, x) => n * rational(x), 1) : 1;
    [w, second, minus] = [{ k: "neg", a: plain }, plain, true];
    return true;
  };
  /** The w^(q/p) of a layer: over one denominator, a number over letters in two roots (1/√(y)), and a decimal's number out. */
  const rooted = async (p: number, q: number): Promise<Ast | null> => {
    const power = (x: Ast): Ast => (p === 2 && q === 1 ? { k: "call", f: "√", args: [x] } : bin("^", x, over(num(String(q)), num(String(p)))));
    const was = await read(print(w), inexact);
    if (!was) return null;
    let e = unrounded(was);
    const f = factorsOf(e);
    for (const [i, x] of f.top.entries()) if (isSum(x) && terms(x).some(({ t }) => factorsOf(t).below.some(letters))) f.top[i] = (await read(`comDenom(${print(x)})`, inexact)) ?? x;
    e = over(times(f.top), times(f.below));
    if (f.sign.neg) e = { k: "neg", a: e };
    w = e;
    const { top, below, sign } = factorsOf(e);
    const c = (sign.neg ? -1 : 1) * [...top.filter((x) => !letters(x)), num("1")].reduce((n, x) => n * value(x), 1);
    if (!top.some(letters) && below.some(letters) && c > 0) {
      own = true;
      const [n, m] = [below.filter((x) => !letters(x)), below.filter(letters)];
      const up = await read(print(power(over(times(top), times(n)))), inexact);
      return up && over(unrounded(up), times(m.map(power)));
    }
    // √(−2.·(y−3.)) is 1.41421·√(3.−y), and √(2.·v/m) 1.41421·√(v/m).
    if (inexact && top.some(letters) && (c < 0 ? p % 2 === 0 : below.some(letters))) {
      const u = over(times(top.filter(letters)), times(below.filter(letters)));
      const d = below.filter((x) => !letters(x)).reduce((n, x) => n / value(x), Math.abs(c));
      return times([shownDecimal(d ** (q / p), 15), power(c < 0 ? { k: "neg", a: u } : u)]);
    }
    // b·√(a^2−x^2)/a, its two signs standing for |b/a|.
    const square = (x: Ast) => x.k === "bin" && x.op === "^" && letters(x.a) && x.b.k === "num" && Number(x.b.v) % 2 === 0;
    // x^4=4·a^2 is left to Giac.
    if (p > 2 && p % 2 === 0 && [...top, ...below].some(square)) return null;
    if (p === 2 && q === 1 && [...top, ...below].some(square)) {
      const half = (fs: Ast[]) => fs.filter(square).map((x) => (Number(((x as Bin).b as { v: string }).v) === 2 ? (x as Bin).a : bin("^", (x as Bin).a, num(String(Number(((x as Bin).b as { v: string }).v) / 2)))));
      const under = over(times(top.filter((x) => !square(x))), times(below.filter((x) => !square(x))));
      if (letters(under)) return over(times([...half(top), power(sign.neg ? { k: "neg", a: under } : under)]), times(half(below)));
    }
    return power(e);
  };
  for (let guard = 0; guard < 40 && !(s.k === "sym" && s.name === v); guard++) {
    if (s.k === "neg") {
      s = s.a;
      each((x) => ({ k: "neg", a: x }));
      minus = !minus;
    } else if (s.k === "bin" && (s.op === "+" || s.op === "-")) {
      const inA = count(s.a, v) > 0;
      const other = inA ? s.b : s.a;
      const { op } = s;
      shifted = true;
      s = inA ? s.a : s.b;
      if (op === "+") each((x) => bin("-", x, other));
      else if (inA) each((x) => bin("+", x, other));
      else {
        each((x) => bin("-", other, x));
        minus = !minus;
      }
    } else if (s.k === "bin" && s.op === "*") {
      const other = count(s.a, v) ? s.b : s.a;
      s = count(s.a, v) ? s.a : s.b;
      each((x) => bin("/", x, other));
      scale(other, -1);
    } else if (s.k === "bin" && s.op === "/") {
      const other = count(s.a, v) ? s.b : s.a;
      if (count(s.a, v)) {
        s = s.a;
        each((x) => bin("*", x, other));
        scale(other, 1);
      } else {
        // 1/(x−1)^2+1: the handheld takes these over one denominator, and gives no condition.
        const under: Ast = s.b;
        if (isSum(under.k === "bin" && under.op === "^" ? under.a : under)) shifted ? (joined = true) : (own = true);
        s = under;
        each((x) => bin("/", other, x));
        if (second) gain = rational(other) / gain;
      }
    } else if (s.k === "bin" && s.op === "^" && !count(s.b, v)) {
      const n = letters(s.b) ? NaN : value(s.b);
      const f = Number.isFinite(n) && n ? fraction(n) : null;
      if (!f) return null;
      const [p, q] = f;
      if (p < 0) {
        each((x) => bin("/", num("1"), x));
        s = bin("^", s.a, p === -1 && q === 1 ? num("1") : over(num(String(-p)), num(String(q))));
        continue;
      }
      if (p % 2 === 0 || q % 2 === 0) needs.push({ w, op: "≥" });
      const root = await rooted(p, q);
      if (!root) return null;
      if (p % 2 === 0 || q % 2 === 0) needs[needs.length - 1]!.w = w;
      if (p === 1 && q === 1) s = s.a;
      else if (p % 2 === 0) {
        if (second || !(await two(root))) return null;
        s = s.a;
      } else {
        if (second) return null;
        w = root;
        s = s.a;
      }
    } else if (s.k === "bin" && s.op === "^") {
      if (second) return null;
      // ℯ^u or b^u. ln(b/p), not ln(b)−ln(p), where the two may both be below 0.
      needs.push({ w, op: ">" });
      if (names(w).size > 1) own = true;
      const base = s.a;
      w = { k: "call", f: "ln", args: [w] };
      if (!(base.k === "sym" && base.name === "ℯ")) w = bin("/", w, { k: "call", f: "ln", args: [base] });
      s = s.b;
    } else if (s.k === "call" && s.args.length === 1 && s.f === "√") {
      if (second) return null;
      needs.push({ w, op: "≥" });
      spread = isSum(w) || (w.k === "bin" && w.op === "/" && isSum(w.a));
      w = bin("^", w, num("2"));
      s = s.args[0]!;
    } else if (s.k === "call" && s.args.length === 1 && s.f === "abs") {
      if (second) return null;
      needs.push({ w, op: "≥" });
      const e = await read(print(w), inexact);
      if (!e || !(await two(e))) return null;
      if (letters(e) && isSum(e) && leading(e) < 0) minus = false;
      s = s.args[0]!;
    } else if (s.k === "call" && s.f === "ln" && s.args.length === 1) {
      each((x) => bin("^", sym("ℯ"), x));
      s = s.args[0]!;
    } else if (s.k === "call" && s.args.length === 1 && (s.f === "sin" || s.f === "cos") && given.length) {
      const one = num(inexact ? "1." : "1");
      needs.push({ w: second ?? w, in: [{ k: "neg", a: one }, one] });
      wave = true;
      break;
    } else if (s.k === "call" && s.args.length === 1 && ["sin⁻¹", "cos⁻¹", "tan⁻¹"].includes(s.f)) {
      if (second) return null;
      const turn: Ast = settings.angle === "deg" ? num("180") : settings.angle === "grad" ? num("200") : sym("π");
      const right: Ast = settings.angle === "rad" ? over(turn, num("2")) : num(settings.angle === "deg" ? "90" : "100");
      needs.push({ w, in: s.f === "cos⁻¹" ? [num("0"), turn] : [{ k: "neg", a: right }, right] });
      w = { k: "call", f: s.f.slice(0, 3), args: [w] };
      s = s.args[0]!;
    } else return null;
  }
  if (!wave && !(s.k === "sym" && s.name === v)) return null;
  let out = second ? [w, second] : [w];
  if (!wave && given.length && given.length !== out.length) return null;
  // The one with the minus is first, unless its root is multiplied by a number: 3·√(y), then −3·√(y).
  if (second && minus !== (!half && Math.abs(gain - 1) < 1e-9)) out = [second, w];
  if (joined && !second) return null;
  if (!wave && !(await checked(a, b, v, out, needs, giac, settings))) return null;
  if (joined) return over1(out, v, read, inexact);
  const shown: Condition[] = [];
  for (const need of needs) {
    if (need.in) {
      const c = await range(need.w, need.in, read, inexact);
      if (!c) return null;
      shown.push(c);
      continue;
    }
    const { w, op } = need;
    const e = await read(print(w), inexact);
    const c = e && (await condition(e, op, read, inexact, half, settings.digits));
    if (!c) return null;
    shown.push(c);
  }
  const values: Ast[] = [];
  const parts = inexact && out.some(quotient);
  if (wave) {
    // −sin⁻¹(y)+2·n·π+π, then sin⁻¹(y)+2·n·π.
    const back = (b: Ast) => /^-?[^s]*-[^s]*sin⁻¹|^-/.test(print((b as Bin).b));
    const [p, q] = given as [Bin, Bin];
    values.push(...(given.length === 2 && !back(p) && back(q) && /sin⁻¹/.test(print(q.b)) ? [q, p] : (given as Bin[])).map((b) => b.b));
  } else for (const x of out) {
    const sumOf = spread && isSum(x) ? `expand(${print(x)})` : print(x);
    const r = !second && !own && !(spread && isSum(x)) && given.length ? (given[0] as Bin).b : await read(sumOf, inexact && !parts);
    if (!r) return null;
    values.push(parts ? wholesOut(r) : inexact && second ? led(r) : r);
  }
  // The conditions, the last layer's first: y^2≥1 and y≥0.
  const sets = shown.reverse().reduce<Ast[][]>((p, c) => p.flatMap((x) => c.all.map((y) => together(x, y))), [[]]);
  const solutions = sets.flatMap((set) => values.map((x) => {
    const own = bin("=", sym(v), x);
    // A decimal's conditions go in the order of their names: x≥0.5 and y=√(x−0.5).
    const before = inexact ? set.filter((c) => byRank([...names(c)].sort(byRank)[0] ?? v, v) < 0) : [];
    return [...before, own, ...set.filter((c) => !before.includes(c))].reduce((p, q) => bin("and", p, q));
  }));
  return solutions.reduce((p, q) => bin("or", p, q));
}

/** Letters over letters under a root, or a root below the bar: approx() would put those over one denominator, |m|·√(m·v)/m^2. */
function quotient(a: Ast): boolean {
  let found = false;
  mapAst(a, (x) => {
    const u = x.k === "call" && x.f === "√" ? x.args[0]! : x.k === "bin" && x.op === "^" && !letters(x.b) ? x.a : null;
    if ((u && u.k === "bin" && u.op === "/" && letters(u.a) && letters(u.b)) || (x.k === "bin" && x.op === "/" && ((x.b.k === "call" && x.b.f === "√") || (x.b.k === "bin" && x.b.op === "^" && x.b.b.k === "bin")))) found = true;
    return x;
  });
  return found;
}
/** 0.707107/√(y)+1.: the number beside a decimal's root a decimal. */
const wholesOut = (a: Ast): Ast => (isSum(a) ? sum(terms(a).map(({ neg, t }) => ({ neg, t: whole(t) !== null ? num(`${whole(t)}.`) : t }))) : a);

/** x=(√(y−1)+1)/√(y−1) or x=(√(y−1)−1)/√(y−1), for y=1/(x−1)^2+1: over one denominator, without a condition. */
async function over1(out: Ast[], v: string, read: Read, inexact: boolean): Promise<Ast | null> {
  const values: Ast[] = [];
  for (const x of out) {
    const r = await read(print(x), false);
    if (!r || !isSum(r) || terms(r).length !== 2) return null;
    const [n, f] = [terms(r).find(({ t }) => !letters(t)), terms(r).find(({ t }) => letters(t))];
    if (!n || !f) return null;
    const { top, below, sign } = factorsOf(f.t);
    const root = below.filter(letters);
    if (root.length !== 1 || top.some(letters)) return null;
    // h ± c/√(D) as h·(√(D) ± c/h)/√(D).
    const h = n.neg ? value(n.t) * -1 : value(n.t);
    const c = ((f.neg !== sign.neg ? -1 : 1) * top.reduce((m, y) => m * value(y), 1)) / below.filter((y) => !letters(y)).reduce((m, y) => m * value(y), 1) / h;
    if (!inexact && !Number.isInteger(c)) return null;
    const size = inexact ? shownDecimal(Math.abs(c), 6) : num(String(Math.abs(c)));
    const above = sum([{ neg: false, t: root[0]! }, { neg: c < 0, t: size }]);
    const by = Math.abs(h) === 1 ? [] : [inexact ? shownDecimal(Math.abs(h), 6) : (await read(String(Math.abs(h)), false))!];
    const all = over(times([...by, above]), root[0]!);
    values[c < 0 ? 1 : 0] = h < 0 ? { k: "neg", a: all } : all;
  }
  return values[0] && values[1] ? bin("or", bin("=", sym(v), values[0]), bin("=", sym(v), values[1])) : null;
}

/** −(√(y−3.)−0.5) and 0.707107·(√(y−3.)+0.707107): a decimal answer's root comes first, its number out, unless the number beside it is 1. */
function led(x: Ast): Ast {
  if (!isSum(x) || terms(x).length !== 2) return x;
  const ts = terms(x).map(({ neg, t }) => parted(neg ? { k: "neg", a: t } : t));
  const [n, r] = [ts.find((t) => !t.rest.length && !t.below.length), ts.find((t) => t.rest.length || t.below.length)];
  if (!n || !r || Math.abs(Math.abs(n.c) - 1) < 1e-9 || Math.abs(r.c - 1) < 1e-9) return x;
  const c = n.c / r.c;
  const inside = sum([{ neg: false, t: over(times(r.rest.length ? r.rest : [num("1.")]), times(r.below)) }, { neg: c < 0, t: shownDecimal(Math.abs(c), 6) }]);
  const out = Math.abs(Math.abs(r.c) - 1) < 1e-9 ? inside : bin("*", shownDecimal(Math.abs(r.c), 6), inside);
  return r.c < 0 ? { k: "neg", a: out } : out;
}

/** Two layers' conditions, each once, and y>0 for y≥0 and y>0. */
function together(a: Ast[], b: Ast[]): Ast[] {
  const out = [...a];
  for (const c of b) {
    if (out.some((d) => print(d) === print(c))) continue;
    const k = out.findIndex((d) => d.k === "bin" && c.k === "bin" && print(d.a) === print(c.a) && print(d.b) === print(c.b) && d.op[0] !== c.op[0] && (d.op === "≥" || d.op === "≤" || c.op === "≥" || c.op === "≤"));
    if (k >= 0 && c.k === "bin" && (c.op === ">" || c.op === "<")) out[k] = c;
    else if (k < 0) out.push(c);
  }
  return out;
}

/** A factor's number: 2, 0.5, and 1 for √(2) or π, which don't change the order. */
function rational(x: Ast): number {
  if (x.k === "neg") return rational(x.a);
  if (x.k === "num") return Math.abs(value(x));
  return x.k === "bin" && x.op === "/" && whole(x.a) !== null && whole(x.b) !== null ? value(x) : 1;
}

/** Every solution put back into the equation, at places where its conditions hold. */
async function checked(a: Ast, b: Ast, v: string, out: Ast[], needs: Need[], giac: Giac, settings: Settings): Promise<boolean> {
  const g = (x: Ast) => translate(x, settings).giac;
  const free = [...new Set([...names(a), ...names(b)])].filter((n) => n !== v);
  const name = (n: string) => g(sym(n));
  const each = [...needs.map((n) => g(n.w)), ...out.flatMap((x) => [`subst(${g(a)},${name(v)}=(${g(x)}))`, `subst(${g(b)},${name(v)}=(${g(x)}))`])];
  let tried = 0;
  for (let round = 0; round < 3 && tried < 4; round++) {
    const at = [...Array(8).keys()].map((k) => free.map((n, i) => `${name(n)}=${((k * 8 + round * 5 + 3) * (i * 2 + 7) * 0.37) % 11.3 * (((k + round * 8) >> i) & 1 ? -1 : 1)}`));
    const text = await giac(`evalf([${at.map((t) => (t.length ? `subst([${each.join(",")}],[${t.join(",")}])` : `[${each.join(",")}]`)).join(",")}])`);
    const rows = [...text.replace(/^\s*(list)?\[/, "").matchAll(/\[([^[\]]*)\]/g)].map((m) => m[1]!.split(",").map(Number));
    for (const row of rows) {
      if (row.length !== each.length || !needs.every((n, i) => (n.in ? row[i]! > value(n.in[0]) && row[i]! < value(n.in[1]) : n.op === ">" ? row[i]! > 1e-9 : row[i]! >= 0))) continue;
      const sides = row.slice(needs.length);
      if (!sides.every(Number.isFinite)) continue;
      for (let i = 0; i < sides.length; i += 2) if (Math.abs(sides[i]! - sides[i + 1]!) > 1e-7 * Math.max(1, Math.abs(sides[i]!))) return false;
      tried++;
    }
  }
  return tried > 0;
}

const RELATION = new Set(["<", ">", "≤", "≥"]);
const joined = (a: Ast): Ast[] => (a.k === "bin" && a.op === "and" ? [...joined(a.a), ...joined(a.b)] : [a]);

/**
 * The solutions of solve(…,x)|x>0, from those without the condition: x=√(y−3)
 * and √(y−3)>0 and y≥3. One that can never be there goes, x=−√(y−3), where the
 * handheld lists it beside √(y−3)<0. Null where it can't tell.
 */
export async function solutionsWithin(answer: Ast, on: Ast, v: string, read: Read, giac: Giac, settings: Settings): Promise<Ast | null> {
  const every = joined(on).flatMap((c) => (c.k === "bin" && c.a.k === "bin" && RELATION.has(c.op) && RELATION.has(c.a.op) ? [c.a, { ...c, a: c.a.b }] : [c])) as Bin[];
  const about = (c: Ast, own: boolean) => c.k === "sym" && (c.name === v) === own;
  if (!every.every((c) => c.k === "bin" && RELATION.has(c.op) && ((c.a.k === "sym" && !letters(c.b)) || (c.b.k === "sym" && !letters(c.a))))) return null;
  const asks = every.filter((c) => about(c.a, true) || about(c.b, true));
  // y>5 goes with each: x=√(y−3)+1 and y>5.
  const others = every.filter((c) => !asks.includes(c)).map((c) => (c.a.k === "sym" ? c : bin(FLIP[c.op as Op], c.b, c.a)));
  const branches: Ast[] = [];
  const split = (x: Ast): void => (x.k === "bin" && x.op === "or" ? (split(x.a), split(x.b)) : void branches.push(x));
  split(answer);
  const kept: Ast[] = [];
  const g = (x: Ast) => translate(x, settings).giac;
  for (const b of branches) {
    const parts = joined(b);
    const own = parts.find((p) => p.k === "bin" && p.op === "=" && p.a.k === "sym" && p.a.name === v) as Bin | undefined;
    if (!own || !letters(own.b) || parts.some((p) => p !== own && !(p.k === "bin" && RELATION.has(p.op)))) return null;
    const free = [...names(own.b)];
    if (free.some((n) => /^[nc]\d+$/.test(n))) return null;
    const conds = parts.filter((p) => p !== own).flatMap((p) => { const c = p as Bin; return c.a.k === "bin" && RELATION.has(c.a.op) ? [c.a, { ...c, a: c.a.b }] : [c]; });
    // x>0 for this solution: √(y−3)>0.
    const less = (c: Ast) => (c.k === "num" && Number(c.v) === 0 ? own.b : bin("-", own.b, c));
    const mine = asks.map((c): { d: Ast; op: Op } => (c.a.k === "sym" ? { d: less(c.b), op: c.op as Op } : { d: less(c.a), op: FLIP[c.op as Op] }));
    const each = [...conds.map((c) => bin("-", c.a, c.b)), ...mine.map((m) => m.d)].map(g);
    const at = [...Array(40).keys()].map((k) => free.map((n, i) => `${g(sym(n))}=${((k * 8 + 3) * (i * 2 + 7) * 0.37) % 31.3 * ((k >> i) & 1 ? -1 : 1) * ((k >> 2) & 1 ? 0.07 : 1)}`));
    const text = await giac(`evalf([${at.map((t) => `subst([${each.join(",")}],[${t.join(",")}])`).join(",")}])`);
    const holds = (x: number, op: string) => (op === ">" ? x > 1e-9 : op === "<" ? x < -1e-9 : op === "≥" ? x > -1e-9 : x < 1e-9);
    const rows = [...text.replace(/^\s*(list)?\[/, "").matchAll(/\[([^[\]]*)\]/g)].map((m) => m[1]!.split(",").map(Number)).filter((r) => r.length === each.length && conds.every((c, i) => holds(r[i]!, (c as Bin).op)) && r.every(Number.isFinite));
    if (rows.length < 3) return null;
    const some = mine.map((m, i) => rows.filter((r) => holds(r[conds.length + i]!, m.op)).length);
    if (!rows.some((r) => mine.every((m, i) => holds(r[conds.length + i]!, m.op)))) continue;
    const extra: Ast[] = [];
    for (const [i, m] of mine.entries()) {
      // √(y−3)≥0 says nothing; √(y−3)>0 leaves y=3 out.
      if (some[i] === rows.length && (m.op === "≤" || m.op === "≥" || (!conds.some((c) => /[≤≥]/.test((c as Bin).op)) && !/√|\^\(1\//.test(print(m.d))))) continue;
      const inexact = decimal(own.b) || decimal(on);
      const e = await read(print(m.d), inexact);
      const up: Op = m.op === "<" || m.op === "≤" ? FLIP[m.op] : m.op;
      const w = e && (up === m.op ? e : await read(`-(${print(e)})`, inexact));
      const c = w && (await condition(w, up, read, inexact, false, settings.digits));
      if (!e) return null;
      extra.push(...(c?.all.length === 1 ? c.all[0]! : [bin(m.op, e, num(inexact ? "0." : "0"))]));
    }
    const i = parts.indexOf(own);
    const set = together([], [...extra, ...parts.filter((p) => p !== own), ...others]).filter((c, _, all) => {
      // y>0 says 1/y≥0.
      const u = c.k === "bin" && c.a.k === "bin" && c.a.op === "/" && c.a.b.k === "sym" ? c.a.b.name : null;
      if (u) return !all.some((d) => d.k === "bin" && d.op === ">" && d.a.k === "sym" && d.a.name === u);
      // And y>1, y>0.
      return !all.some((d) => d !== c && d.k === "bin" && c.k === "bin" && RELATION.has(d.op) && RELATION.has(c.op) && />|≥/.test(d.op) === />|≥/.test(c.op) && print(d.a) === print(c.a) && (value(d.b) - value(c.b)) * (/>|≥/.test(c.op) ? 1 : -1) > 0);
    });
    kept.push([...set.slice(0, i), own, ...set.slice(i)].reduce((p, q) => bin("and", p, q)));
  }
  return kept.length ? kept.reduce((p, q) => bin("or", p, q)) : sym("false");
}

/** Two solutions a ± root in the handheld's order: the minus first, unless the root is multiplied by a number. */
export function rootOrder(p: Ast, q: Ast): [Ast, Ast] {
  const rooty = (y: Ast) => {
    let found = false;
    mapAst(y, (z) => (z.k === "call" && z.f === "√" && letters(z) && (found = true), z));
    return found;
  };
  const at = (x: Ast): { gain: number; neg: boolean } | null => {
    const { top, below, sign } = factorsOf(x);
    const by = top.reduce((n, y) => n * rational(y), 1) / below.reduce((n, y) => n * rational(y), 1);
    const s = top.filter(isSum).find(rooty);
    if (!s) return top.some(rooty) || below.some(rooty) ? { gain: by, neg: sign.neg } : null;
    const inner = terms(s).filter(({ t }) => rooty(t));
    if (inner.length !== 1) return null;
    const t = factorsOf(inner[0]!.t);
    const g = t.top.reduce((n, y) => n * rational(y), 1) / t.below.reduce((n, y) => n * rational(y), 1);
    // (√(…)−u)/a is multiplied, by 1/a.
    const lettered = [...top, ...below].some((y) => y !== s && letters(y));
    return { gain: lettered ? 2 : by * g, neg: sign.neg !== (inner[0]!.neg !== t.sign.neg) };
  };
  const [x, y] = [at(p), at(q)];
  if (!x || !y || x.neg === y.neg || Math.abs(x.gain - y.gain) > 1e-6 * x.gain) return [p, q];
  if (decimal(p) || decimal(q)) return [led(p), led(q)];
  const [m, n] = x.neg === Math.abs(x.gain - 1) < 1e-6 ? [p, q] : [q, p];
  // −(√(b^2−c)−b), where a root undone on its own is 2−√(y).
  const front = (z: Ast): Ast => {
    const ts = isSum(z) && Math.abs(x.gain - 1) < 1e-6 ? terms(z) : [];
    const k = ts.findIndex(({ neg, t }) => neg && rooty(t));
    return k < 0 || ts.length !== 2 ? z : { k: "neg", a: sum([{ neg: false, t: ts[k]!.t }, { neg: !ts[1 - k]!.neg, t: ts[1 - k]!.t }]) };
  };
  return [front(m), front(n)];
}
