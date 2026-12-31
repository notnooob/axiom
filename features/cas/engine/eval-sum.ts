// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A sum as the handheld works it out (each form checked on a real CX II CAS).
 * One bracket on its own stays, 2·(x+1), but added to anything it's
 * multiplied out: 2·(x+1)+x is 3·x+2, (x+1)^2+3 is x^2+2·x+4 and
 * (x+h)^2−x^2 is 2·h·x+h^2. Terms alike in the main variable are collected,
 * a·x+b·x+c as (a+b)·x+c. What every term has in it stays outside,
 * x·(x+1)+x as x·(x+2), and fractions stay apart, 1/x+1/y, but for ones whose
 * denominators share a factor. A sum and functions don't mix:
 * (x+1)·sin(x)+x stays.
 *
 * Giac's regroup() leaves the brackets, and its normal() puts everything over
 * one denominator.
 */
import { mapAst, num, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { canonical, mainVar } from "./canonical";
import { factorsOf, isSum, over, powers, raised, sum, terms, times, transcendental, decimal, whole, type Term } from "./roots";

/** An expression simplified by Giac: expand, normal … of it, read back; null when it can't. */
export type Work = (command: (e: string) => string, a: Ast) => Promise<Ast | null>;

const names = (a: Ast): Set<string> => {
  const out = new Set<string>();
  mapAst(a, (x) => {
    if (x.k === "sym" && !["π", "ℯ", "i", "∞", "undef"].includes(x.name)) out.add(x.name);
    return x;
  });
  return out;
};
const has = (a: Ast, v: string) => names(a).has(v);
const isWhole = (x: Ast) => whole(x) !== null;
/** A sum, or a whole power of one, as a factor. */
const bracket = (x: Ast): boolean => isSum(x) || (x.k === "bin" && x.op === "^" && isSum(x.a) && isWhole(x.b));
const free = (a: Ast) => !names(a).size;

type Part = { neg: boolean; top: Ast[]; below: Ast[] };
const parted = ({ neg, t }: Term): Part => {
  const { top, below, sign } = factorsOf(t);
  return { neg: neg !== sign.neg, top, below };
};
const joined = ({ neg, top, below }: Part): Term => ({ neg, t: over(times(top.filter((x) => whole(x) !== 1n)), times(below.filter((x) => whole(x) !== 1n))) });
const total = (ps: Part[]): Ast => sum(ps.map(joined));

/** Whether what's in a term's factors is letters only, functions of them only, or both. */
function kind(p: Part): "letters" | "functions" | "both" | "number" {
  let [letters, functions] = [false, false];
  const look = (x: Ast): void => {
    if (free(x)) return;
    if (transcendental(x) && !(x.k === "bin" && x.op === "^" && !names(x.b).size)) functions = true;
    else if (x.k === "sym") letters = true;
    else if (x.k === "bin") {
      look(x.a);
      look(x.b);
    } else if (x.k === "neg") look(x.a);
    else if (x.k === "call") letters = true;
    else letters = functions = true;
  };
  [...p.top, ...p.below].forEach(look);
  return letters && functions ? "both" : letters ? "letters" : functions ? "functions" : "number";
}

/** Functions (and roots) as letters of their own while Giac multiplies out, so it leaves what's in them alone. */
async function multipliedOut(ps: Part[], work: Work): Promise<Part[] | null> {
  const kept = new Map<string, { name: string; of: Ast }>();
  const hide = (a: Ast): Ast => {
    if ((a.k === "call" || (a.k === "bin" && a.op === "^" && !isWhole(a.b))) && !(a.k === "call" && a.f === "index")) {
      const key = print(a);
      if (!kept.has(key)) kept.set(key, { name: `Zs${kept.size}_`, of: a });
      return sym(kept.get(key)!.name);
    }
    if (a.k === "bin") return { ...a, a: hide(a.a), b: hide(a.b) };
    return a.k === "neg" ? { ...a, a: hide(a.a) } : a;
  };
  const out = await work((e) => `expand(${ps.some((p) => decimal(total([p]))) ? e : `normal(${e})`})`, hide(total(ps)));
  if (!out) return null;
  const shown = canonical(mapAst(out, (x) => (x.k === "sym" && x.name.startsWith("Zs") ? ([...kept.values()].find((k) => k.name === x.name)?.of ?? x) : x)));
  return pythagoras(terms(mapAst(shown, squaredPower)).map(parted));
}
/** (ℯ^x)^2 is ℯ^(2·x). */
const squaredPower = (x: Ast): Ast =>
  x.k === "bin" && x.op === "^" && isWhole(x.b) && x.a.k === "bin" && x.a.op === "^" && x.a.a.k === "sym" && x.a.a.name === "ℯ" ? { ...x.a, b: canonical({ k: "bin", op: "*", a: x.b, b: x.a.b }) } : x;

/** sin(u)^2+cos(u)^2, each times the same, is 1 times it: (sin(x)+cos(x))^2+1 is 2·sin(x)·cos(x)+2. */
function pythagoras(ps: Part[]): Part[] {
  const squareOf = (x: Ast, f: string) => (x.k === "bin" && x.op === "^" && whole(x.b) === 2n && x.a.k === "call" && x.a.f === f ? print(x.a.args[0]!) : null);
  for (const p of ps) {
    const s = p.top.find((x) => squareOf(x, "sin") !== null);
    if (!s) continue;
    const others = (q: Part, x: Ast) => `${q.neg} ${q.top.filter((y) => y !== x).map((y) => print(y)).join("*")} ${q.below.map((y) => print(y)).join("*")}`;
    for (const q of ps) {
      const c = q.top.find((x) => squareOf(x, "cos") === squareOf(s, "sin"));
      if (!c || others(q, c) !== others(p, s)) continue;
      return pythagoras([...ps.filter((x) => x !== p && x !== q), { ...p, top: [num("1"), ...p.top.filter((x) => x !== s)] }]);
    }
  }
  return added(ps);
}

/** Terms alike but for their number, added: 1+1, 3·x−x. */
function added(ps: Part[]): Part[] {
  const out = new Map<string, { p: Part; n: bigint; d: bigint }>();
  const product = (xs: Ast[]) => xs.reduce((n, x) => n * (whole(x) ?? 1n), 1n);
  for (const p of ps) {
    const [top, below] = [p.top.filter((x) => !isWhole(x) && print(x) !== "0"), p.below.filter((x) => !isWhole(x))];
    const zero = p.top.some((x) => print(x) === "0");
    const [n, d] = [zero ? 0n : (p.neg ? -1n : 1n) * product(p.top), product(p.below)];
    const key = `${top.map((x) => print(x)).sort().join("*")}/${below.map((x) => print(x)).sort().join("*")}`;
    const was = out.get(key);
    out.set(key, was ? { p: was.p, n: was.n * d + n * was.d, d: was.d * d } : { p: { ...p, top, below }, n, d });
  }
  if (out.size === ps.length) return ps;
  const made = [...out.values()].filter((x) => x.n !== 0n).map(({ p, n, d }) => ({ neg: n < 0n, top: [num(String(n < 0n ? -n : n)), ...p.top], below: d === 1n ? p.below : [num(String(d)), ...p.below] }));
  return made.length ? made : [ZERO];
}
const ZERO: Part = { neg: false, top: [num("0")], below: [] };
const isZero = (p: Part) => p.top.some((x) => print(x) === "0")

/** a·x+b·x+c as (a+b)·x+c: by what each term has of the main variable, then the rest by the next one. */
async function collected(ps: Part[], work: Work): Promise<Part[]> {
  if (ps.length < 2) return ps;
  const v = mainVar(total(ps));
  if (v === undefined) return ps;
  const groups = new Map<string, { mine: Ast[]; rest: Part[]; first: Part }>();
  const others: Part[] = [];
  for (const p of ps) {
    const functions = p.top.filter(transcendental);
    const mine = functions.length ? functions : p.top.filter((x) => has(x, v) && !bracket(x));
    if (!mine.length || p.below.some((x) => has(x, v)) || (!functions.length && p.top.some((x) => bracket(x) && has(x, v)))) {
      others.push(p);
      continue;
    }
    const key = mine.map((x) => print(x)).sort().join("*");
    const g = groups.get(key) ?? { mine, rest: [], first: p };
    g.rest.push({ ...p, top: p.top.filter((x) => !mine.includes(x)) });
    groups.set(key, g);
  }
  const out: Part[] = [];
  for (const { mine, rest, first } of groups.values()) {
    if (rest.length === 1) {
      out.push(first);
      continue;
    }
    const c = await summed(total(rest), work);
    const { neg, top, below } = parted({ neg: false, t: c });
    if (print(c) !== "0") out.push({ neg, top: [...top, ...mine], below });
  }
  const apart = others.filter((p) => p.below.some((x) => has(x, v)) || [...p.top].some((x) => has(x, v)));
  const without = others.filter((p) => !apart.includes(p));
  return [...out, ...apart, ...(without.length === ps.length ? without : await collected(without, work))];
}

/** Terms with no variable under a bar. */
async function wholePart(ps: Part[], work: Work): Promise<Part[]> {
  ps = added(ps);
  if (ps.length < 2) return ps;
  const kinds = ps.map(kind);
  if (ps.some((p) => p.top.some(bracket))) {
    // What every term has in it: x in x·(x+1)+x, n+1 in n·(n+1)/2+n+1.
    if (!kinds.includes("both") && !(kinds.includes("letters") && kinds.includes("functions"))) {
      const counts = commonOf(ps);
      const v = mainVar(total(ps));
      if (counts.length) {
        const rest = ps.map((p) => ({ ...p, top: [...powers(p.top.filter((x) => !isWhole(x)))].flatMap(([key, { of, n }]) => raised(of, n - (counts.find((c) => c.key === key)?.n ?? 0))).concat(p.top.filter(isWhole)) }));
        if (counts.some((c) => v !== undefined && has(c.of, v)) || rest.some((p) => p.top.some(bracket))) {
          const inner = await summed(total(rest), work);
          if (print(inner) === "0") return [ZERO];
          const { neg, top, below } = parted({ neg: false, t: inner });
          return [{ neg, top: [...powers([...top.filter((x) => whole(x) !== 1n), ...counts.flatMap(({ of, n }) => raised(of, n))]).values()].flatMap(({ of, n }) => raised(of, n)), below }];
        }
      }
    }
    // a+(b+c)/2 stays: the bracket is the only term without the main variable, so has nothing to add to.
    const v = mainVar(total(ps));
    const [without, more] = [ps.filter((p) => v !== undefined && !has(total([p]), v)), ps.filter((p) => v !== undefined && has(total([p]), v))];
    if (without.length === 1 && names(total(without)).size && more.length && !more.some((p) => p.top.some(bracket))) return [...(await collected(more, work)), without[0]!];
    // Multiplied out: the letters' terms together, and the functions', each only with something to add to.
    const numbers = ps.filter((_, i) => kinds[i] === "number");
    const letters = ps.filter((_, i) => kinds[i] === "letters");
    const functions = ps.filter((_, i) => kinds[i] === "functions");
    const opened = (xs: Part[]) => xs.some((p) => p.top.some(bracket));
    const degree = Math.max(...ps.flatMap((p) => p.top.map((x) => (x.k === "bin" && x.op === "^" && isSum(x.a) ? Number(whole(x.b) ?? 0n) : 1))));
    const all = [...(letters.length + numbers.length > 1 || opened(functions) ? letters : []), ...(opened(functions) ? functions : []), ...numbers];
    if (all.length && opened(all) && degree <= 50) {
      const out = await multipliedOut(all, work);
      if (out) ps = [...out, ...ps.filter((p) => !all.includes(p))].filter((p) => !isZero(p));
      if (!ps.length) return [ZERO];
    }
  }
  return collected(ps, work);
}

/** The factors (not numbers) that are in every term, with the power of each. */
function commonOf(ps: Part[]): { key: string; of: Ast; n: number }[] {
  const all = ps.map((p) => powers(p.top.filter((x) => !isWhole(x))));
  return [...all[0]!].flatMap(([key, { of }]) => {
    const n = Math.min(...all.map((m) => m.get(key)?.n ?? 0));
    return n ? [{ key, of, n }] : [];
  });
}

/**
 * Fractions over the variables, by denominator: ones alike are added, ones
 * whose denominators share a factor joined, and x/(x+1) gives up its whole
 * part, 1−1/(x+1). Null when they go over one denominator instead: with a
 * trig function under a bar, and (x+1)/x+1, which is (2·x+1)/x.
 */
async function fractions(ps: Part[], beside: boolean, work: Work): Promise<{ apart: Term[]; whole: Term[] } | null> {
  const under = (p: Part) => canonical(times(p.below.filter((x) => !isWhole(x))));
  const plain = (d: Ast) => !isSum(d) && factorsOf(d).top.every((x) => !bracket(x));
  const key = (p: Part) => `${print(under(p))} ${kind({ ...p, below: [] }) === "functions"}`;
  let groups = [...new Map(ps.map((p) => [key(p), p])).values()].map((first) => ({ d: under(first), ps: ps.filter((p) => key(p) === key(first)) }));
  if (groups.some((g) => [...names(g.d)].length && hasTrig(g.d))) return null;
  for (let i = 0; i < groups.length; i++)
    for (let j = i + 1; j < groups.length; j++) {
      const [p, q] = [groups[i]!, groups[j]!];
      if ((plain(p.d) && plain(q.d)) || print(p.d) === print(q.d)) continue;
      const g = await work((e) => `gcd(${e})`, { k: "call", f: "gcd", args: [p.d, q.d] });
      if (!g) return null;
      if (free(g)) continue;
      groups = [{ d: p.d, ps: [...p.ps, ...q.ps] }, ...groups.filter((x) => x !== p && x !== q)];
      i = -1;
      break;
    }
  const apart: Term[] = [];
  const left: Term[] = [];
  for (const g of groups) {
    let t = total(g.ps);
    if (g.ps.length > 1) {
      const one = await work((e) => `(Q_->numer(Q_)/factor(denom(Q_)))(normal(${e}))`, t);
      if (!one) return null;
      t = one;
    }
    const [{ neg, t: f }] = terms(t) as [Term];
    if (terms(t).length > 1 || !factorsOf(f).below.some((x) => !free(x))) {
      left.push(...terms(t));
      continue;
    }
    const { top, below } = factorsOf(f);
    const [n, d] = [times(top), times(below)];
    const v = [...names(d)].find((x) => letterIn(n, x));
    if (v === undefined || top.some(transcendental) || (!beside && !plain(d))) {
      apart.push({ neg, t: f });
      continue;
    }
    if (plain(d)) return null;
    const main = mainVar(d)!;
    const parts = await work((e) => `(Q_->[quo(numer(Q_),denom(Q_),X_),rem(numer(Q_),denom(Q_),X_)/factor(denom(Q_))])(normal(${e}))`, mapAst(f, (x) => (x.k === "sym" && x.name === main ? sym("X_") : x)));
    const [quotient, rest] = parts?.k === "list" ? parts.items : parts?.k === "mat" ? parts.rows[0]! : [];
    if (!quotient || !rest) return null;
    const back = (x: Ast) => canonical(mapAst(x, (y) => (y.k === "sym" && y.name === "X_" ? sym(main) : y)));
    if (print(quotient) === "0" || factorsOf(quotient).below.some((x) => !free(x))) {
      apart.push({ neg, t: f });
      continue;
    }
    left.push(...terms(back(quotient)).map((x) => ({ neg: x.neg !== neg, t: x.t })));
    if (print(rest) !== "0") apart.push(...terms(back(rest)).map((x) => ({ neg: x.neg !== neg, t: x.t })));
  }
  return { apart, whole: left };
}
/** A letter outside any function. */
const letterIn = (a: Ast, v: string): boolean => (a.k === "sym" ? a.name === v : a.k === "bin" ? letterIn(a.a, v) || letterIn(a.b, v) : a.k === "neg" ? letterIn(a.a, v) : a.k === "call" && a.f === "√" ? letterIn(a.args[0]!, v) : false);
function hasTrig(a: Ast): boolean {
  let found = false;
  mapAst(a, (x) => {
    if (x.k === "call" && ["sin", "cos", "tan", "sec", "csc", "cot"].includes(x.f)) found = true;
    return x;
  });
  return found;
}

/** Thrown where a sum of fractions goes over one denominator: the caller has it that way already. */
export class OneDenominator extends Error {}

/** One sum, its own parts already done. */
async function summed(a: Ast, work: Work): Promise<Ast> {
  const ts = terms(a);
  if (ts.length < 2) return a;
  const v = mainVar(a);
  const ps = ts.map(parted);
  if (v === undefined) {
    const sums = added(ps);
    return sums === ps ? a : canonical(total(sums));
  }
  const over1 = ps.filter((p) => p.below.some((x) => has(x, v)));
  // Nothing else has v in it: 1/a+1/b under an x they share, or on its own.
  let rest = ps.filter((p) => !over1.includes(p));
  let apart: Term[] = [];
  if (over1.length) {
    const f = await fractions(over1, rest.length > 0, work);
    if (!f) throw new OneDenominator();
    apart = f.apart;
    rest = [...rest, ...f.whole.map(parted)].filter((p) => !isZero(p));
  }
  const w = (await wholePart(rest, work)).map(joined);
  const out = [...apart, ...w].filter((t, _, all) => all.length < 2 || print(t.t) !== "0");
  return canonical(out.length ? sum(out) : num("0"));
}

/** Functions that work on what's in them, so a sum there is worked out too: sin(2·(x+1)+x) is sin(3·x+2). */
export const TAKES_SUMS = new Set(["√", "root", "sin", "cos", "tan", "sec", "csc", "cot", "sin⁻¹", "cos⁻¹", "tan⁻¹", "sinh", "cosh", "tanh", "ln", "log", "abs", "exp", "±", "piecewise"]);

/** An answer with every sum in it worked out, inner ones first. */
export async function sumsWorked(a: Ast, work: Work): Promise<Ast> {
  const go = (x: Ast) => sumsWorked(x, work);
  const each = async (xs: Ast[]) => {
    const out: Ast[] = [];
    for (const x of xs) out.push(await go(x));
    return out;
  };
  switch (a.k) {
    case "bin": {
      if (a.op === "+" || a.op === "-") {
        const ts: Term[] = [];
        for (const { neg, t } of terms(a)) ts.push({ neg, t: await go(t) });
        return summed(sum(ts), work);
      }
      return { ...a, a: await go(a.a), b: await go(a.b) };
    }
    case "neg":
      return { ...a, a: await go(a.a) };
    case "list":
      return { ...a, items: await each(a.items) };
    case "mat": {
      const rows: Ast[][] = [];
      for (const r of a.rows) rows.push(await each(r));
      return { ...a, rows };
    }
    case "call":
      return { ...a, args: await each(a.args) };
    default:
      return a;
  }
}
