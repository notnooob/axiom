// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A product or quotient as its brackets, each to a power: what the handheld
 * keeps as it was typed, x/(x+1)² and x²·(x+3)⁵, where Giac's normal() and
 * diff() multiply them out (eval-quotient.ts, eval-derivative.ts).
 */
import { num, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { canonical, orderSum } from "./canonical";
import { content, factorsOf, isSum, over, powers, times, whole } from "./roots";

export type Power = { of: Ast; p: number; q: number };
export type Product = { c: Ast[]; under: Ast[]; bases: Power[]; exp: Ast | null; f: { of: Ast; n: number } | null };

const FUNCTIONS = new Set(["ln", "sin", "cos", "tan⁻¹", "sin⁻¹", "cos⁻¹"]);
/** Whether an expression has the name in it, or any name: what the brackets are brackets of. */
export type Has = (a: Ast) => boolean;
export const bin = (op: "+" | "*" | "^" | "/", a: Ast, b: Ast): Ast => ({ k: "bin", op, a, b });
export const int = (n: number): Ast => (n < 0 ? { k: "neg", a: num(String(-n)) } : num(String(n)));

/** A polynomial: sums, products and whole powers of the name and of anything without it. */
export function polynomial(a: Ast, has: Has): boolean {
  if (!has(a) || a.k === "sym") return a.k !== "str";
  if (a.k === "neg") return polynomial(a.a, has);
  if (a.k !== "bin") return false;
  if (a.op === "+" || a.op === "-" || a.op === "*") return polynomial(a.a, has) && polynomial(a.b, has);
  if (a.op === "/") return polynomial(a.a, has) && !has(a.b);
  return a.op === "^" && (whole(a.b) ?? 99n) < 13n && polynomial(a.a, has);
}

/** A constant to a whole power, a number worked out. */
export const constantPower = (a: Ast, n: bigint | number): Ast => {
  const k = whole(a);
  return k !== null ? num(String(k ** BigInt(n))) : Number(n) === 1 ? a : bin("^", a, num(String(n)));
};

/** 3, −2 or 3/2 as a fraction; null for any other power. */
function rational(a: Ast): { p: number; q: number } | null {
  if (a.k === "neg") {
    const r = rational(a.a);
    return r && { p: -r.p, q: r.q };
  }
  const [p, q] = a.k === "bin" && a.op === "/" ? [whole(a.a), whole(a.b)] : [whole(a), 1n];
  return p === null || q === null || p > 50n || q > 50n ? null : { p: Number(p), q: Number(q) };
}

const big = (m: bigint, n: bigint): bigint => (n ? big(n, m % n) : m);
const gcd = (m: number, n: number): number => (n ? gcd(n, m % n) : Math.abs(m));

/** Powers of the same bracket as one. */
export function together(ps: Power[]): Power[] {
  const out = new Map<string, Power>();
  for (const { of, p, q } of ps) {
    const key = print(canonical(of));
    const had = out.get(key) ?? { of, p: 0, q: 1 };
    const n = had.p * q + p * had.q;
    const g = gcd(n, had.q * q) || 1;
    out.set(key, { of: had.of, p: n / g, q: (had.q * q) / g });
  }
  return [...out.values()].filter((b) => b.p);
}

/** A term as its constant, its brackets, its ℯ^u and one function; null for anything else. any: other factors that aren't sums stand as they are. */
export function productOf(t: Ast, has: Has, any = false): Product | null {
  const { top, below, sign } = factorsOf(t);
  const out: Product = { c: sign.neg ? [int(-1)] : [], under: [], bases: [], exp: null, f: null };
  const bases: Power[] = [];
  for (const [side, s] of [[top, 1], [below, -1]] as const)
    for (const x of side) {
      if (!has(x)) {
        (s > 0 ? out.c : out.under).push(x);
        continue;
      }
      // A power with a letter in it, 2^x or ℯ^x.
      if (any && x.k === "bin" && x.op === "^" && has(x.b)) {
        (s > 0 ? out.c : out.under).push(x);
        continue;
      }
      if (x.k === "bin" && x.op === "^" && x.a.k === "sym" && x.a.name === "ℯ") {
        if (!polynomial(x.b, has)) return null;
        const u: Ast = s > 0 ? x.b : { k: "neg", a: x.b };
        out.exp = out.exp ? bin("+", out.exp, u) : u;
        continue;
      }
      const root = x.k === "call" && x.f === "√" && x.args.length === 1;
      const n = root ? { p: 1, q: 2 } : x.k === "bin" && x.op === "^" ? rational(x.b) : { p: 1, q: 1 };
      const of = root ? x.args[0]! : x.k === "bin" && x.op === "^" ? x.a : x;
      // ((x+1)/(x−1))^2 and (x·(x+1))^2: each of what's in it.
      if (n && of.k === "bin" && (of.op === "*" || of.op === "/") && n.q === 1 && Math.abs(n.p) < 13) {
        const inside = productOf(of, has, any);
        if (!inside || inside.exp || inside.f) return null;
        const up = s * n.p > 0;
        const k = Math.abs(n.p);
        for (const y of inside.c) (up ? out.c : out.under).push(constantPower(y, k));
        for (const y of inside.under) (up ? out.under : out.c).push(constantPower(y, k));
        for (const b of inside.bases) bases.push({ ...b, p: s * n.p * b.p });
        continue;
      }
      if (!n) return null;
      if (!any && of.k === "call" && FUNCTIONS.has(of.f) && n.q === 1 && !out.f) {
        out.f = { of, n: s * n.p };
        continue;
      }
      if (!polynomial(of, has)) {
        if (!any || isSum(of)) return null;
        bases.push({ of, p: s * n.p, q: n.q });
        continue;
      }
      // x²+3·x is x·(x+3), and 2·x+4 is 2·(x+2).
      const inside = n.q === 1 && isSum(of) ? content(orderSum(of, false, false)) : null;
      if (inside?.v && (inside.shared.length || inside.p !== 1n || inside.q !== 1n) && Math.abs(n.p) < 13) {
        const k = Math.abs(n.p);
        const up = s * n.p > 0;
        if (inside.p !== 1n) (up ? out.c : out.under).push(num(String(inside.p ** BigInt(k))));
        if (inside.q !== 1n) (up ? out.under : out.c).push(num(String(inside.q ** BigInt(k))));
        for (const { of: y, n: m } of powers([...inside.shared, inside.v]).values())
          if (has(y)) bases.push({ of: y, p: s * n.p * m, q: 1 });
          else (up ? out.c : out.under).push(constantPower(y, k * m));
      } else bases.push({ of, p: s * n.p, q: n.q });
    }
  out.bases = together(bases);
  return out;
}

/** The term written out again. */
export function written({ c, under, bases, exp, f }: Product): Ast {
  const [top, below]: [Ast[], Ast[]] = [[...c], [...under]];
  for (const { of, p, q } of [...bases, ...(f ? [{ of: f.of, p: f.n, q: 1 }] : [])]) {
    const n = Math.abs(p);
    const x: Ast = q === 2 && n === 1 ? { k: "call", f: "√", args: [of] } : q === 1 ? (n === 1 ? of : bin("^", of, int(n))) : bin("^", of, bin("/", int(n), int(q)));
    (p > 0 ? top : below).push(x);
  }
  if (exp) top.push(bin("^", sym("ℯ"), exp));
  // 9·5·10 is 450, and 6/4 is 3/2.
  const number = (xs: Ast[]) => xs.reduce((m, x) => m * (whole(x) ?? 1n), 1n);
  const [n, d] = [number(top), number(below)];
  const g = big(n, d);
  const rest = (xs: Ast[], k: bigint) => [...(k === 1n ? [] : [num(String(k))]), ...xs.filter((x) => whole(x) === null && !(x.k === "neg" && whole(x.a) === 1n))];
  const minus = top.filter((x) => x.k === "neg" && whole(x.a) === 1n).length % 2 === 1;
  const out = over(times(rest(top, n / g)), times(rest(below, d / g)));
  return minus ? { k: "neg", a: out } : out;
}
