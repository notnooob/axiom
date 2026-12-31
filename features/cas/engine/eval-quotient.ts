// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A quotient as the handheld leaves it (checked on a real CX II CAS): each
 * bracket stays, x/(x+1)² and ((x+1)/(x−1))² as (x+1)²/(x−1)², and one above
 * and one below give up only what they share, (x²−4)/(x²+x−6) → (x+2)/(x+3).
 * Giac's normal() cancels too, but multiplies everything out.
 */
import { isCommand, mapAst, num, type Ast } from "../math/ast";
import { print } from "../math/print";
import { constantPower, polynomial, productOf, together, written, type Power } from "./brackets";
import { canonical, mainVar, orderSum } from "./canonical";
import type { EvalResult } from "./evaluate";
import { content, decimal, factorsOf, isSum, letters, over, sum, terms, times, type Term } from "./roots";

type Work = (command: (e: string) => string, a: Ast) => Promise<Ast | null>;

/** A bracket with a fraction in it, 1+1/x: one fraction, (x+1)/x, before anything else. */
const fraction = (a: Ast): boolean => a.k === "bin" && ((a.op === "/" && letters(a.b)) || (a.op !== "^" && (fraction(a.a) || fraction(a.b))) || (a.op === "^" && fraction(a.a)));

/** √(l/g), which 2·π·√(l/g) keeps: normal() has √(g·l)·|g|/g^2. */
const rootOver = (a: Ast): boolean => a.k === "call" && a.f === "√" && factorsOf(a.args[0]!).below.some(letters);

async function oneFraction(a: Ast, work: Work): Promise<Ast | null> {
  if (isSum(a)) return fraction(a) ? work((e) => `normal(${e})`, a) : a;
  if (a.k === "neg") {
    const x = await oneFraction(a.a, work);
    return x && { ...a, a: x };
  }
  if (a.k !== "bin" || !["*", "/", "^"].includes(a.op)) return a;
  const [x, y] = [await oneFraction(a.a, work), a.op === "^" ? a.b : await oneFraction(a.b, work)];
  return x && y && { ...a, a: x, b: y };
}

/** The product or quotient, read from Giac without normal(), with what's above and below cancelled; null for one that isn't all brackets and single factors. */
export async function quotientKept(a: Ast, work: Work): Promise<Ast | null> {
  if (!["*", "/", "^"].includes(a.k === "bin" ? a.op : "") && a.k !== "neg") return null;
  const flat = await oneFraction(a, work);
  if (!flat) return null;
  const { top, below } = factorsOf(flat);
  if (!below.some(letters) && !fraction(flat) && !top.some(rootOver)) return null;
  const p = productOf(flat, letters, true);
  if (!p) return null;
  let bases = p.bases;
  const mine = (b: Power) => b.q === 1 && polynomial(b.of, letters);
  for (let guard = 0; guard < 12; guard++) {
    const pairs = bases.filter((b) => mine(b) && b.p > 0).flatMap((b) => bases.filter((c) => mine(c) && c.p < 0 && (isSum(b.of) || isSum(c.of))).map((c) => [b, c] as const));
    if (!pairs.length) break;
    const list: Ast = { k: "list", items: pairs.flat().map((b) => b.of) };
    // Where they share a factor: it, and what each has left.
    const shared = await work((e) => `(L_->[seq((G_->[G_,normal(L_[2*K_]/G_),normal(L_[2*K_+1]/G_)])(gcd(L_[2*K_],L_[2*K_+1])),K_,0,${pairs.length - 1})])(${e})`, list);
    if (!shared) return null;
    const rows = shared.k === "mat" ? shared.rows : shared.k === "list" ? shared.items.map((x) => (x.k === "list" ? x.items : [])) : [];
    if (rows.length !== pairs.length || rows.some((r) => r.length !== 3)) return null;
    const at = rows.findIndex((r) => letters(r[0]!));
    if (at < 0) break;
    // A decimal's rounding could hide or make one: left to normal().
    if (decimal(a)) return null;
    const [b, c] = pairs[at]!;
    const [g, u, w] = rows[at] as [Ast, Ast, Ast];
    const all: Power[] = [...bases.filter((x) => x !== b && x !== c), { of: g, p: b.p + c.p, q: 1 }];
    for (const [x, n] of [[u, b.p], [w, c.p]] as const)
      if (letters(x)) all.push({ of: x, p: n, q: 1 });
      else (n > 0 ? p.c : p.under).push(constantPower(x, Math.abs(n)));
    bases = together(all);
  }
  return canonical(written({ ...p, bases }));
}

/** What getNum and getDenom give, with the numbers and letters every term shares taken out: getDenom((x+1)/(4−2·x)) is 2·(x−2). */
export async function partOf(a: Ast, work: Work): Promise<Ast | null> {
  // 9·(x+2)² is a power; (x+1)·(x+2) stays x²+3·x+2.
  const f = await work((e) => `factor(${e})`, a);
  const p = f && productOf(f, letters, true);
  if (p && p.bases.filter((b) => isSum(b.of)).length === 1) return canonical(written(p));
  if (!isSum(a)) return null;
  const { p: over, q, shared, v } = content(orderSum(a, false, false));
  const made = productOf(times([num(String(over)), ...shared, ...(v ? [v] : [])]), letters, true);
  return made && q === 1n ? canonical(written(made)) : null;
}

/** f(x+h), a student's own function. */
const callsOwn = (a: Ast): boolean => {
  let found = false;
  mapAst(a, (x) => (x.k === "call" && !isCommand(x.f) && (found = true), x));
  return found;
};
/** Below the bar of a term: a sum, or a root of one. */
const sumsBelow = (t: Ast): Ast[] =>
  factorsOf(t).below.flatMap((x) => {
    const of = x.k === "bin" && x.op === "^" ? x.a : x;
    const inner = of.k === "call" && of.f === "√" ? of.args[0]! : of;
    return isSum(inner) ? [inner] : [];
  });

/**
 * A sum of fractions with something outside: (1/(x+h)−1/x)/h is
 * 1/(h·(x+h))−1/(h·x) on the handheld and 3·(1/(x+1)+1/(x+2)) is
 * 3/(x+2)+3/(x+1), where (1/(x+1)+1/x)/x is one fraction: what's outside goes
 * into each term when it's numbers and letters other than the brackets' own.
 * null for anything else, which is one fraction.
 */
export async function sharedAmong(a: Ast, run: (text: string) => Promise<EvalResult>): Promise<Ast | null> {
  if (a.k !== "bin" || (a.op !== "*" && a.op !== "/") || decimal(a)) return null;
  const { top, below, sign } = factorsOf(a);
  const [inside, ...more] = top.filter((x) => isSum(x));
  const plain = [...top.filter((x) => x !== inside), ...below].map((x) => (x.k === "bin" && x.op === "^" && x.b.k === "num" ? x.a : x));
  if (!inside || more.length || !(fraction(inside) || callsOwn(inside)) || !plain.every((x) => x.k === "sym" || !letters(x))) return null;
  const r = await run(print(inside));
  if (!r.ok || !isSum(r.output)) return null;
  const ts = terms(r.output);
  const outside = new Set(plain.flatMap((x) => (x.k === "sym" ? [x.name] : [])));
  if (!ts.some(({ t }) => sumsBelow(t).some((s) => letters(s) && !outside.has(mainVar(s)!)))) return null;
  // x/(x+1) is 1−1/(x+1) by then.
  if (ts.some(({ t }) => sumsBelow(t).some((s) => factorsOf(t).top.some((x) => x.k !== "call" && mainVar(x) === mainVar(s))))) return null;
  const out: Term[] = [];
  for (const { neg, t } of ts) {
    const each = await run(print(over(times([...top.filter((x) => x !== inside), t]), times(below))));
    if (!each.ok) return null;
    out.push(...terms(each.output, neg !== sign.neg));
  }
  const lead = out[0]!.neg ? out.findIndex((x) => !x.neg) : 0;
  if (lead > 0) out.unshift(...out.splice(lead, 1));
  return sum(out);
}
