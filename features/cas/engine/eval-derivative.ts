// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Derivatives of products, quotients and powers as the handheld writes them
 * (each form checked on a real CX II CAS): d(x²/(x+3),x) is x·(x+6)/(x+3)²,
 * d(x²·(x+1)³,x) is x·(x+1)²·(5·x+2), and a second derivative keeps its
 * bracket, 2·(3·x²−1)/(x²+1)³. Giac's diff() leaves the rule it used,
 * −(x²−2·x·(x+3))/(x+3)², and multiplies a second derivative's bracket out.
 *
 * A term is a constant times powers of polynomials b^n, with ℯ^u perhaps. Its
 * derivative is each of those powers one lower, times one polynomial, the sum
 * of n·b'·(the other brackets) and u'·(all of them): only that is multiplied
 * out. The terms of a sum are each worked on their own, 1/(x+1)+1/(x+2) giving
 * two fractions, and so are the two halves of ln(x)/x: 1/x²−ln(x)/x².
 */
import { mapAst, num, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { bin, int, polynomial, productOf, together, written, type Power, type Product } from "./brackets";
import { canonical, orderSum } from "./canonical";
import type { EvalResult } from "./evaluate";
import { gathered } from "./mixed";
import { content, decimal, factorsOf, isSum, over, powers, sum, terms, times, whole, type Term } from "./roots";

type Run = (text: string, approx?: boolean) => Promise<EvalResult>;
/** An expression worked out by Giac and read back. */
type Work = (command: (e: string) => string, a: Ast) => Promise<Ast | null>;

const FUNCTION = /\b(ln|sin|cos|tan)\(/;
const names = (a: Ast, v: string): boolean => {
  let found = false;
  mapAst(a, (x) => (x.k === "sym" && x.name === v && (found = true), x));
  return found;
};

/** The derivative of constant·brackets·ℯ^u, as such a product; null when Giac can't, "zero" for a constant. */
async function lowered(t: Product, v: string, work: Work): Promise<Product | "zero" | null> {
  if (!t.bases.length && !t.exp) return "zero";
  // The rule, in Giac's words: brackets are a list, so each is written once.
  const list: Ast = { k: "list", items: [...t.bases.map((b) => b.of), ...(t.exp ? [t.exp] : [])] };
  const n = t.bases.length;
  const others = (i: number) => t.bases.flatMap((_, j) => (j === i ? [] : [`(B_[${j}])`]));
  const parts = [
    ...t.bases.map(({ p, q }, i) => [`(${p}/${q})`, `diff(B_[${i}],${v})`, ...others(i)].join("*")),
    ...(t.exp ? [[`diff(B_[${n}],${v})`, ...others(-1)].join("*")] : []),
  ];
  const r = await work((e) => `(B_->normal(${parts.join("+")}))(${e})`, list);
  if (!r) return null;
  if (r.k === "num" && Number(r.v) === 0) return "zero";
  const out: Product = { ...t, c: [...t.c], under: [...t.under], bases: [] };
  const { p, q, shared, v: rest } = content(isSum(r) ? orderSum(r, false, false) : r);
  if (p !== 1n) out.c.push(num(String(p)));
  if (q !== 1n) out.under.push(num(String(q)));
  const made: Power[] = t.bases.map((b) => ({ ...b, p: b.p - b.q }));
  for (const x of [...shared, ...(rest ? [rest] : [])]) {
    const { top, below, sign } = factorsOf(x);
    if (sign.neg) out.c.push(int(-1));
    out.under.push(...below);
    for (const { of, n: k } of powers(top).values()) names(of, v) ? made.push({ of, p: k, q: 1 }) : out.c.push(k === 1 ? of : bin("^", of, int(k)));
  }
  out.bases = together(made);
  return out;
}

/** (x−1)/x²·ℯ^x is (1/x−1/x²)·ℯ^x: only a power of x is under it. */
function apartUnder(t: Product, v: string): Ast {
  const low = t.bases.filter((b) => b.p < 0);
  const high = t.bases.filter((b) => b.p > 0);
  if (!t.exp || low.length !== 1 || low[0]!.of.k !== "sym" || high.length !== 1 || high[0]!.p !== 1 || high[0]!.q !== 1 || !isSum(high[0]!.of)) return written(t);
  const each = terms(high[0]!.of).map(({ neg, t: x }): Term => ({ neg, t: canonical(written({ ...productOf(x, (y) => names(y, v))!, bases: together([...productOf(x, (y) => names(y, v))!.bases, low[0]!]) })) }));
  return written({ ...t, bases: [{ of: sum(each), p: 1, q: 1 }] });
}

/** A term's derivative as terms, or null where Giac's own answer is the one to show; better: whether it's written differently from that. */
async function derived(t: Ast, v: string, order: number, run: Run, work: Work): Promise<{ out: Ast[]; better: boolean } | null> {
  const p = productOf(t, (y) => names(y, v));
  if (!p) return null;
  // √(x+1)·x keeps the two halves of the rule.
  if (p.bases.some((b) => b.q > 1 && b.p > 0) && p.bases.length > 1 && p.bases.filter((b) => b.p > 0).length > 1) return null;
  const quotient = p.bases.some((b) => b.p < 0);
  if (p.f) {
    if (p.exp || !(quotient || p.f.n < 0)) return null;
    const { of, n } = p.f;
    const inner = await run(print({ k: "call", f: "derivative", args: [of, sym(v)] }));
    if (!inner.ok || isSum(inner.output)) return null;
    const half = await lowered({ ...p, f: null }, v, work);
    const other = productOf(times([...(n === 1 ? [] : [int(n)]), written({ ...p, f: n === 1 ? null : { of, n: n - 1 } }), inner.output]), (y) => names(y, v));
    if (!half || !other) return null;
    return { out: [written(other), ...(half === "zero" ? [] : [written({ ...half, f: p.f })])], better: true };
  }
  if (p.exp && !quotient) return null;
  const d = await lowered(p, v, work);
  if (!d) return null;
  return { out: d === "zero" ? [] : [apartUnder(d, v)], better: p.bases.length > 1 || !!p.exp || (order > 1 && p.bases.some((b) => b.p < 0 || isSum(b.of))) };
}

/** A decimal as the fraction it is: 2.25 is 9/4. */
export const exactly = (a: Ast): Ast =>
  mapAst(a, (x) => {
    const m = x.k === "num" ? /^(\d*)\.(\d{0,12})$/.exec(x.v) : null;
    if (!m) return x;
    let [p, q] = [BigInt((m[1] ?? "") + (m[2] ?? "") || "0"), 10n ** BigInt(m[2]!.length)];
    const g = ((a: bigint, b: bigint) => { while (b) [a, b] = [b, a % b]; return a || 1n; })(p, q);
    [p, q] = [p / g, q / g];
    return over(num(String(p)), num(String(q)));
  });

/** d(f,x) and d(f,x,n) with a product, a quotient or a power to tidy; null leaves it to Giac. */
export async function derivativeEntry(a: Ast, radians: boolean, run: Run, work: Work): Promise<EvalResult | null> {
  if (a.k !== "call" || (a.f !== "derivative" && a.f !== "d") || a.args.length < 2 || a.args.length > 3) return null;
  const [f, v, n] = a.args;
  const order = n ? Number(whole(n) ?? 0n) : 1;
  if (v!.k !== "sym" || order < 1 || order > 6 || !f || f.k === "list" || f.k === "mat") return null;
  const x = v!.name;
  const r = await run(print(f));
  if (!r.ok || !names(r.output, x)) return null;
  const decimals = decimal(r.output) || decimal(f);
  let left = terms(decimals ? exactly(r.output) : r.output);
  if (left.length > 12) return null;
  // x²·√(x) is one power of x, typed as two.
  const typed = factorsOf(f);
  let better = !/[a-zωℯ]\(|ℯ\^/.test(print(f).replace(/√\(/g, "(")) && [...typed.top, ...typed.below].filter((y) => names(y, x)).length > 1;
  for (let i = 0; i < order; i++) {
    const next: Term[] = [];
    left = left.filter(({ t }) => names(t, x));
    // Trig in degrees has its own π/180.
    const each: Awaited<ReturnType<typeof derived>>[] = [];
    for (const { t } of left) each.push(radians || !/sin|cos|tan/.test(print(t)) ? await derived(t, x, order, run, work) : null);
    better ||= each.some((d) => d?.better);
    if (order === 1 && (!better || each.every((d) => !d))) return null;
    for (const [k, { neg, t }] of left.entries()) {
      const d = each[k];
      if (d) {
        for (const y of d.out) next.push(...terms(y, neg));
        continue;
      }
      if (decimals) return null;
      const y = await run(print({ k: "call", f: "derivative", args: [t, v!] }));
      if (!y.ok) return null;
      next.push(...terms(y.output, neg));
    }
    if (!next.length) return null;
    left = terms(canonical(gathered(sum(next))));
  }
  if (!better) return null;
  // The polynomials among them are one: (x+1)²+x² is 4·x+2 once it's lowered.
  const poly = left.filter(({ t }) => polynomial(t, (y) => names(y, x)));
  let output = canonical(sum(left));
  if (left.length > 1 && poly.length > 1) {
    const p = await run(print(sum(poly)));
    if (!p.ok) return null;
    output = canonical(sum([...left.filter((t) => !poly.includes(t)), ...terms(p.output)]));
  }
  // cos(x)/x−sin(x)/x² and 2·ln(x)/x³−3/x³: cos, other functions, then what has none, and a positive one leads, 1/x²−ln(x)/x².
  if (left.some(({ t }) => FUNCTION.test(print(t)) && t.k === "bin" && t.op === "/")) {
    const rank = (t: Ast) => (/cos\(/.test(print(t)) ? 0 : FUNCTION.test(print(t)) ? 1 : 2);
    const power = (t: Ast) => Number(/\)\)\^(\d+)/.exec(print(t))?.[1] ?? 1);
    const ts = terms(output).sort((p, q) => rank(p.t) - rank(q.t) || power(p.t) - power(q.t));
    const k = ts[0]!.neg ? ts.findIndex((t) => !t.neg) : 0;
    if (k > 0) ts.unshift(...ts.splice(k, 1));
    output = sum(ts);
  }
  if (decimals) {
    const y = await run(print(output), true);
    if (!y.ok) return null;
    output = y.output;
  }
  return { ok: true, input: a, output, outputText: print(output) };
}
