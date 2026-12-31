// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What a distribution takes and what it's 0 for, as the handheld has it
 * (checked on a real CX II CAS), where Giac gives undef, an error or a
 * negative probability:
 *
 * - More successes than trials, fewer than none, or a first success before
 *   the first trial can't happen: binomPdf(2,0.9,8) is 0.
 * - Cdf bounds past the ends are cut to them, and only the whole numbers
 *   between them count: binomCdf(2,0.9,−3,1) is binomCdf(2,0.9,0,1), and
 *   geomCdf(0.3,2.5,4.5) is P(X=3 or 4).
 * - normCdf goes by the rational approximation of the normal tail that Hastings
 *   gave (26.2.17 in Abramowitz and Stegun), so its answers past the seventh
 *   place are that one's: normCdf(4,∞) is 3.1686E−5, not 3.16712E−5.
 * - A probability over 1, a trial count that isn't whole, a standard
 *   deviation of 0 or less, or bounds the wrong way round is a domain error.
 */
import { mapAst, type Ast } from "../math/ast";
import { print } from "../math/print";
import { tCdf, tInv } from "./distributions";
import { numericValue } from "./format";

export class DistributionError extends Error {
  constructor() {
    super("Error: Domain error");
  }
}

type Call = Extract<Ast, { k: "call" }>;
const NONE: Ast = { k: "num", v: "0." };
const number = (n: number): Ast => (n < 0 ? { k: "neg", a: { k: "num", v: String(-n) } } : { k: "num", v: String(n) });
const demand = (ok: boolean) => {
  if (!ok) throw new DistributionError();
};

const decimal = (n: number): Ast => {
  const v = Math.abs(n).toString();
  const a: Ast = { k: "num", v: /[.e]/.test(v) ? v.replace("e", "E") : `${v}.` };
  return n < 0 ? { k: "neg", a } : a;
};

/** The counted ones: how many parameters come first, the least value, and the greatest from the parameters (checked too). */
const COUNTED: Record<string, { first: number; least: number; most: (p: number[]) => number }> = {
  binom: { first: 2, least: 0, most: ([n, p]) => (demand(Number.isInteger(n) && n! >= 0 && p! >= 0 && p! <= 1), n!) },
  poiss: { first: 1, least: 0, most: ([mean]) => (demand(mean! > 0), Infinity) },
  geom: { first: 1, least: 1, most: ([p]) => (demand(p! >= 0 && p! <= 1), Infinity) },
};

function counted(x: Call, kind: string, pdf: boolean, value: (a: Ast) => number): Ast {
  const { first, least, most } = COUNTED[kind]!;
  const parameters = x.args.slice(0, first).map(value);
  if (parameters.some(Number.isNaN)) return x;
  const top = most(parameters);
  const rest = x.args.slice(first);
  if (!rest.length) return x;
  if (pdf) {
    const one = (k: Ast): Ast => {
      const n = value(k);
      if (Number.isNaN(n)) return { ...x, args: [...x.args.slice(0, first), k] };
      demand(Number.isInteger(n));
      if (n < least || n > top) return NONE;
      // Giac has no geometric with p=1, a success at once.
      return kind === "geom" && parameters[0] === 1 ? (n === 1 ? { k: "num", v: "1." } : NONE) : { ...x, args: [...x.args.slice(0, first), k] };
    };
    const [k] = rest;
    if (k!.k !== "list") return one(k!);
    const items = k!.items.map(one);
    return items.every((y) => y.k === "call") ? x : { k: "list", items };
  }
  const [lo, hi] = rest.length === 1 ? [least, value(rest[0]!)] : rest.map(value);
  if (Number.isNaN(lo) || Number.isNaN(hi)) return x;
  demand(Number.isFinite(lo) && Number.isFinite(hi) && lo! <= hi!);
  const [from, to] = [Math.max(Math.ceil(lo!), least), Math.min(Math.floor(hi!), top)];
  if (from > to) return NONE;
  if (rest.length === 1 || (from === lo && to === hi)) return x;
  return { ...x, args: [...x.args.slice(0, first), number(from), number(to)] };
}

/** The chance of more than x, from 0 on. */
function tail(x: number): number {
  if (x > 40) return 0;
  const t = 1 / (1 + 0.2316419 * x);
  const b = [0.31938153, -0.356563782, 1.781477937, -1.821255978, 1.330274429];
  return (Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI)) * b.reduceRight((sum, c) => (sum + c) * t, 0);
}
/** The chance between two places on the standard normal curve, to the handheld's 14 digits. */
export function normalBetween(from: number, to: number): number {
  if (from >= 0) return Number((tail(from) - tail(to)).toPrecision(14));
  // Below a place, in units of the 15th place after the point.
  const below = (x: number): number => (x < 0 ? 1e15 - below(-x) : Math.round((1 - tail(x)) * 1e15));
  const between: number = below(to) - below(from);
  const more = 10 ** Math.max(String(between).length - 14, 0);
  return (Math.round(between / more) * more) / 1e15;
}

/** The entry with its distributions' numbers put right; the same one if they are. Throws DistributionError. */
export function distributions(a: Ast, value: (a: Ast) => number = numericValue): Ast {
  return mapAst(a, (x) => {
    if (x.k !== "call") return x;
    const m = /^(binom|poiss|geom)([PC])df$/.exec(x.f);
    if (m && x.args.length <= COUNTED[m[1]!]!.first + (m[2] === "P" ? 1 : 2)) return counted(x, m[1]!, m[2] === "P", value);
    const at = (i: number, otherwise: number) => (x.args[i] ? value(x.args[i]!) : otherwise);
    // NaN (a letter, ∞) passes each of these.
    if (x.f === "normPdf") demand(!(at(2, 1) <= 0));
    if (x.f === "normCdf") {
      const [p, q] = x.args;
      // Bounds in two lists, a pair at a time.
      if (p?.k === "list" && q?.k === "list" && p.items.length === q.items.length) return { k: "list", items: p.items.map((y, i) => distributions({ ...x, args: [y, q.items[i]!, ...x.args.slice(2)] }, value)) };
      demand(!(at(3, 1) <= 0));
      const end = (i: number) => {
        const [y, sign] = x.args[i]?.k === "neg" ? [(x.args[i] as Extract<Ast, { k: "neg" }>).a, -1] : [x.args[i], 1];
        return ((y?.k === "sym" && y.name === "∞" ? sign * Infinity : at(i, NaN)) - at(2, 0)) / at(3, 1);
      };
      const [from, to] = [end(0), end(1)];
      if (x.args.length < 2 || x.args.length > 4 || Number.isNaN(from) || Number.isNaN(to)) return x;
      const between = normalBetween(from, to);
      demand(between >= 0);
      return decimal(between);
    }
    if (x.f === "invt" || x.f === "invBinom") demand(!(at(0, NaN) < 0 || at(0, NaN) > 1) && !(x.f === "invt" && at(1, NaN) <= 0));
    if (x.f === "invt" && at(1, NaN) > 0 && (at(0, NaN) === 0 || at(0, NaN) === 1)) return at(0, NaN) ? { k: "sym", name: "∞" } : { k: "neg", a: { k: "sym", name: "∞" } };
    // Giac's t has only whole degrees of freedom.
    const df = at(x.f === "tCdf" ? 2 : 1, NaN);
    if ((x.f === "tCdf" || x.f === "invt") && df > 0 && !Number.isInteger(df)) {
      const end = (i: number) => (["∞", "-∞"].includes(print(x.args[i]!)) ? (x.args[i]!.k === "neg" ? 0 : 1) : tCdf(at(i, NaN), df));
      const p = x.f === "invt" ? at(0, NaN) : end(1) - end(0);
      demand(!(p < 0));
      if (!Number.isNaN(p) && (x.f === "tCdf" || (p > 0 && p < 1))) return decimal(x.f === "invt" ? tInv(p, df) : p);
    }
    if (x.f === "tCdf" || x.f === "χ²Cdf" || x.f === "FCdf") demand(!(at(0, NaN) > at(1, NaN)));
    if (x.f === "χ²Pdf" && at(0, NaN) < 0 && at(1, NaN) > 0) return NONE;
    return x;
  });
}

/** Whether an entry has any of these in it. */
export function hasDistribution(a: Ast): boolean {
  let found = false;
  mapAst(a, (x) => {
    if (x.k === "call" && /^(binom|poiss|geom|norm|t|χ²|F)[PC]df$|^inv(t|Binom)$/.test(x.f)) found = true;
    return x;
  });
  return found;
}
