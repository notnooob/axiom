// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A Taylor polynomial about a point, a term for each power of (x−a) as the
 * handheld writes it (checked on a real CX II CAS): taylor(sin(x),x,3,π/2) is
 * 1−(x−π/2)²/2, where the usual form of a sum would put the bracket over the
 * point's denominator and work a lone x−a into the constant. Lowest power
 * first, except that a coefficient with ℯ to a number (other than ℯ itself)
 * turns the order round: taylor(ℯ^x,x,2,2) is ℯ²·(x−2)²/2+ℯ²·(x−2)+ℯ².
 */
import { mapAst, num, type Ast } from "../math/ast";
import { canonical } from "./canonical";
import type { Giac, Settings } from "./evaluate";
import { constantSum, format } from "./format";
import { decimal, factorsOf, isSum, letters, over, sum, times, type Term } from "./roots";
import { toGiac } from "./translate";

const MAX_ORDER = 12;

/** Whether a coefficient has ℯ to a number in it: ℯ², ℯ^(1/2), but not ℯ or ℯ^a. */
function powerOfE(a: Ast): boolean {
  let found = false;
  mapAst(a, (x) => {
    if (x.k === "bin" && x.op === "^" && x.a.k === "sym" && x.a.name === "ℯ" && !letters(x.b) && canonical(x.b).k !== "sym") {
      let numbers = true;
      mapAst(x.b, (y) => (y.k === "sym" || y.k === "call" ? ((numbers = false), y) : y));
      if (numbers) found = true;
    }
    return x;
  });
  return found;
}

/** x−a with a kept whole: x−π/2, x+1. */
function awayFrom(x: Ast, a: Ast): Ast {
  const { top, below, sign } = factorsOf(a);
  return { k: "bin", op: sign.neg ? "+" : "-", a: x, b: over(times(top.filter((t) => !(t.k === "num" && t.v === "1"))), times(below)) };
}

/** Whether what Giac gave for a series is a polynomial in x: at a pole it's 1/(x−2), or undef. */
export async function isPolynomial(raw: string, x: Ast, giac: Giac, settings: Settings): Promise<boolean> {
  if (/undef|infinity|function_diff/.test(raw)) return false;
  return (await giac(`is_polynomial(${raw},${toGiac(x, settings)})`)).trim() !== "false";
}

/** The answer of taylor(f,x,n[,a]), given Giac's polynomial for it. Null leaves the answer as it is. */
export async function seriesWritten(call: Extract<Ast, { k: "call" }>, output: Ast, raw: string, giac: Giac, settings: Settings): Promise<Ast | null> {
  const [, x, order, at] = call.args;
  if (x?.k !== "sym" || order?.k !== "num" || !(Number(order.v) >= 1 && Number(order.v) <= MAX_ORDER) || decimal(output) || !letters(output)) return null;
  const about = canonical(at ?? num("0"));
  const zero = about.k === "num" && about.v === "0";
  if (decimal(about) || isSum(about) || (zero && !powerOfE(output))) return null;
  // Measured from the point, each bracket is H_ alone.
  const read = (await giac(`seq(ratnormal(coeff(subst(${raw},${toGiac(x, settings)}=H_+(${toGiac(about, settings)})),H_,K_)),K_,0,${order.v})`)).trim();
  if (/H_|K_|coeff|undef|rror/.test(read)) return null;
  const list = format(read, { hint: "plain", digits: settings.digits, decimal: false, listify: true });
  if (zero && list.k === "list" && list.items[0]?.k === "num" && list.items[0].v === "0") return null;
  if (list.k !== "list" || list.items.length !== Number(order.v) + 1) return null;
  const items = list.items.map((c) => constantSum(c));
  const from = zero ? x : awayFrom(x, about);
  const ts: Term[] = [];
  let lone: number | null = null;
  for (const [k, c] of items.entries()) {
    if (c.k === "num" && c.v === "0") continue;
    if (k === 0) {
      ts.push(c.k === "neg" ? { neg: true, t: c.a } : { neg: false, t: c });
      continue;
    }
    const { top, below: under, sign } = factorsOf(c);
    const kept = top.filter((t) => !(t.k === "num" && t.v === "1"));
    const below: Ast[] = [];
    for (const u of under) {
      // ℯ stays above the bar, ℯ^(−1)·(x+1)²/2, and a power of a sum stays one, (x−1)²/(a+1)³.
      const e = u.k === "sym" ? num("1") : u.k === "bin" && u.op === "^" ? u.b : null;
      if (e && powerOfE({ k: "bin", op: "^", a: u.k === "bin" ? u.a : u, b: num("2") })) kept.push(canonical({ k: "bin", op: "^", a: u.k === "bin" ? u.a : u, b: { k: "neg", a: e } }));
      else below.push(isSum(u) ? format(await giac(`factor(${toGiac(u, settings)})`), { hint: "plain", digits: settings.digits, decimal: false }) : u);
    }
    if (!kept.length && !below.length && k === 1) lone = ts.length;
    ts.push({ neg: sign.neg, t: over(times([...kept, k === 1 ? from : { k: "bin", op: "^", a: from, b: num(String(k)) }]), times(below)) });
  }
  if (!ts.length) return null;
  if (items.some(powerOfE)) return sum(ts.reverse());
  // −(x−1) and one term more: (x−1)²/2−x+1.
  if (lone === 0 && ts.length === 2 && ts[0]!.neg && !zero && from.k === "bin") {
    const away: Ast = { k: "bin", op: from.op === "+" ? "-" : "+", a: { k: "bin", op: "-", a: sum([ts[1]!]), b: x }, b: from.b };
    return away;
  }
  return sum(ts);
}
