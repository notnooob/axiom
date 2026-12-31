// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Functions the handheld leaves as they are while they hold a letter with no
 * value (each checked on a real CX II CAS): isPrime(x), iPart(x+1), round(x,2.),
 * gcd(x,2), log(x), binomPdf(n,p,3). Giac refuses some (isPrime(x) was an
 * error), answers others too early (gcd(x,2) was 1), and writes the rest as
 * something else (log(x) as ln(x)/ln(10), round(x,2) with a floor in it).
 *
 * Each such call goes to Giac under a name it doesn't know (translate.ts), so it
 * comes back untouched inside a bigger answer: 2·iPart(x)+iPart(x) is
 * 3·iPart(x). One whose letters have values, or are the variable of a solve,
 * d or ∫ around it, is worked out as ever.
 */
import { mapAst, num, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import type { EvalResult } from "./evaluate";
import { eachCall, isBox, namesIn, PartError } from "./eval-parts";
import { unrounded } from "./format";
import { hasPlusMinus } from "./plus-minus";
import { HELD } from "./translate";

type Run = (text: string) => Promise<EvalResult>;
type Call = Extract<Ast, { k: "call" }>;

/** Worked out value by value over a list; isPrime({x,2}) stays whole. */
const EACH = new Set(["iPart", "fPart", "round", "gcd", "lcm", "mod", "remain", "log", "sinh⁻¹", "cosh⁻¹"]);
/** Names that are values, not letters waiting for one. */
const VALUES = new Set(["π", "ℯ", "i", "∞", "undef", "true", "false", ""]);

const bin = (op: "+" | "-" | "*" | "/" | "^", a: Ast, b: Ast): Ast => ({ k: "bin", op, a, b });
const call = (f: string, ...args: Ast[]): Ast => ({ k: "call", f, args });
const kept = (f: string, ...args: Ast[]): Ast => ({ k: "call", f, args, held: true });
const whole = (a: Ast | undefined): number | null => (a?.k === "num" && /^\d+$/.test(a.v) ? Number(a.v) : null);
const letters = (a: Ast): boolean => namesIn(a).some((n) => !VALUES.has(n));

/** What log(π) can be in and stay as it is. */
const CONSTANTS = new Set(["log", "sinh⁻¹", "cosh⁻¹", "ln", "√", "root", "sin", "cos", "tan", "abs"]);

/** A whole number as m^k with the largest k: 8 is 2^3. */
function asPower(n: number): [number, number] {
  for (let k = Math.floor(Math.log2(n)); k > 1; k--) {
    const m = Math.round(n ** (1 / k));
    if (m ** k === n) return [m, k];
  }
  return [n, 1];
}

/** log(u,b) as the handheld writes it: log(10^x) is x, log(8,x) is 3·log(2,x), log(1/3) is −log(3); null when it's left to the engine. */
function logOf(u: Ast, b: Ast): Ast | null {
  const base = print(b);
  if (base === "ℯ") return call("ln", u);
  if (base === "0") return sym("undef");
  // log(16,√(2)) is 8.
  if (b.k === "call" && b.f === "√" && whole(b.args[0])) return bin("*", num("2"), logOf(u, b.args[0]!) ?? kept("log", u, b.args[0]!));
  if (print(u) === base) return num("1");
  if (print(u) === "1") return num("0");
  if (u.k === "bin" && u.op === "^" && print(u.a) === base) return u.b;
  const log = (x: Ast): Ast => (base === "10" ? kept("log", x) : kept("log", x, b));
  // A power of a number comes out, one of a letter doesn't: 2·log(ℯ), x·log(2), but log(x^2). So does a root: log(x)/2.
  if (u.k === "bin" && u.op === "^" && !letters(u.a)) return bin("*", u.b, logOf(u.a, b) ?? log(u.a));
  if (u.k === "call" && u.f === "√") return bin("/", logOf(u.args[0]!, b) ?? log(u.args[0]!), num("2"));
  if (u.k === "bin" && u.op === "/" && print(u.a) === "1" && whole(u.b)) return { k: "neg", a: logOf(u.b, b) ?? log(u.b) };
  const n = whole(u);
  // log(2/3) is −log(3/2).
  if (u.k === "bin" && u.op === "/" && whole(u.a) && whole(u.b) && whole(u.a)! < whole(u.b)!) return { k: "neg", a: log(bin("/", u.b, u.a)) };
  const [m, k] = n !== null && n > 1 && n <= Number.MAX_SAFE_INTEGER ? asPower(n) : [0, 1];
  if (k > 1) {
    // log(8,4) is 3/2: both powers of 2.
    const c = whole(b);
    const [bm, bk] = c !== null && c > 1 ? asPower(c) : [0, 1];
    if (bm === m) return bin("/", num(String(k)), num(String(bk)));
    return bin("*", num(String(k)), logOf(num(String(m)), b) ?? log(num(String(m))));
  }
  return n === null && !letters(u) && !letters(b) && !/[πℯ]/.test(print(u) + base) ? null : log(u);
}

/** sinh⁻¹(2) and cosh⁻¹(3/2) stay as they are, where Giac writes logarithms; null for one that's 0, an error or 1. */
async function inverseOf(f: string, x: Ast, run: Run): Promise<Ast | null> {
  const above = async (n: number) => {
    const r = await run(`${print(x)}>${n}`);
    return r.ok && r.outputText === "true";
  };
  if (await above(f === "sinh⁻¹" ? 0 : 1)) return kept(f, x);
  if (f === "cosh⁻¹" || print(x) === "0") return null;
  const minus = await run(`-(${print(x)})`);
  return minus.ok && !/\bi\b/.test(minus.outputText) ? { k: "neg", a: kept(f, unrounded(minus.output)) } : null;
}

/** The entry with each call the handheld leaves alone held out of Giac's way. `run` works an argument out; `exact`: not an entry that asks for decimals. */
export async function heldCalls(a: Ast, run: Run, exact: boolean): Promise<Ast> {
  // x=7 in isPrime(x)|x=7 is x's value inside; x>0 says nothing about it.
  const at = a.k === "bin" && a.op === "|" ? a : null;
  // log(π) is left alone too, but not where a decimal is wanted, or a command would have to work with it.
  let plain = !/\d\.|\.\d/.test(print(a));
  await eachCall(a, async (c) => {
    if (!CONSTANTS.has(c.f)) plain = false;
    return c;
  });
  if (a.k === "post") plain = false;
  // log(x)▶ln is to be written in ln.
  if (a.k === "post" && /^▶(ln|logbase)/.test(a.op)) return a;
  // log(2)·x is x·log(2): with a letter beside it, Giac's ln(2)/ln(10) wouldn't come back together.
  const inLetters = letters(a);
  const relations = at ? conjuncts(at.b) : [];
  const given = new Set(relations.flatMap((c) => (c.k === "bin" && c.op === "=" && c.a.k === "sym" ? [c.a.name] : [])));
  const values = relations.filter((c) => c.k === "bin" && c.op === "=" && c.a.k === "sym").map((c) => print(c)).join(" and ");
  const hold = async (c: Call, bound: Set<string>): Promise<Ast> => {
    if (!HELD.includes(c.f) || !c.args.length) return c;
    // {1,2,3}[x] waits for x, whatever is in the list.
    if (c.f === "index") {
      const at = c.args.slice(1);
      if (!at.flatMap(namesIn).some((n) => !VALUES.has(n) && !given.has(n)) || at.flatMap(namesIn).some((n) => bound.has(n))) return c;
      const places: Ast[] = [];
      for (const x of at) {
        const r = x.k === "num" ? null : await run(print(x));
        if (r && !r.ok) return c;
        places.push(r?.ok ? unrounded(r.output) : x);
      }
      if (!places.some(letters)) return c;
      const list = await run(print(c.args[0]!));
      return list.ok ? kept("index", isBox(list.output) ? mapAst(list.output, unrounded) : list.output, ...places) : c;
    }
    // nInt's own variable isn't one waiting for a value.
    const own = c.f === "nInt" && c.args[1] ? print(c.args[1]) : null;
    const names = c.args.flatMap(namesIn).filter((n) => n !== own);
    const signs = c.args.some(hasPlusMinus);
    const constant = exact && plain && c.f === "log" && (inLetters || /[πℯ√]|^10\^|^1\//.test(c.args.map((x) => print(x)).join()));
    const hyperbolic = exact && plain && (c.f === "sinh⁻¹" || c.f === "cosh⁻¹");
    if (!names.some((n) => !VALUES.has(n)) && !signs && !constant && !hyperbolic && !c.args.some(isBox)) return c;
    if (names.some((n) => bound.has(n))) return c;
    const args: Ast[] = [];
    for (const x of c.args) {
      if (x.k === "num" || x.k === "str") {
        args.push(x);
        continue;
      }
      const r = await run(values && namesIn(x).some((n) => given.has(n)) ? `${print(x)}|${values}` : print(x));
      if (!r.ok) return c;
      args.push(unrounded(r.output));
    }
    // isPrime(x)|x=7 is isPrime(7).
    const out = held(c.f, args);
    const [x] = args;
    if (hyperbolic && x!.k === "list" && !letters(x!)) return { k: "list", items: await Promise.all(x!.items.map(async (y) => (await inverseOf(c.f, y, run)) ?? call(c.f, y))) };
    if (!out && hyperbolic && !isBox(x!)) return (await inverseOf(c.f, x!, run)) ?? c;
    return out ?? (values && !args.some(letters) ? { ...c, args } : c);
  };
  // …|x=7 around it all: x isn't bound, it has a value.
  return at ? { ...at, a: await eachCall(at.a, hold) } : eachCall(a, hold);
}

/** A call with its arguments worked out: held if there's a letter still in it, null if not. */
function held(f: string, args: Ast[]): Ast | null {
  const list = args.find(isBox);
  if (list && EACH.has(f)) {
    // round(1.234,{1,2}) isn't one of them: only a list to round is taken apart.
    if (f === "round" && !isBox(args[0]!)) return args[1] && isBox(args[1]) ? kept(f, ...args) : null;
    if (args.some((x) => isBox(x) && x.k !== list.k)) return null;
    const at = (x: Ast, i: number, j: number) => (f === "round" && x !== args[0] ? x : x.k === "list" ? x.items[i] : x.k === "mat" ? x.rows[i]?.[j] : x);
    const each = (i: number, j: number): Ast | null => {
      const of = args.map((x) => at(x, i, j));
      return of.some((x) => !x) ? null : (held(f, of as Ast[]) ?? call(f, ...(of as Ast[])));
    };
    if (list.k === "list") {
      const items = list.items.map((_, i) => each(i, 0));
      return items.includes(null) ? null : { k: "list", items: items as Ast[] };
    }
    const rows = list.rows.map((r, i) => r.map((_, j) => each(i, j)));
    return rows.some((r) => r.includes(null)) ? null : { k: "mat", rows: rows as Ast[][] };
  }
  const [x, y] = args as [Ast, Ast?];
  if (f === "round" && y && isBox(y)) return kept(f, ...args);
  if (f === "log") {
    if (isBox(x) || (y && isBox(y)) || args.length > 2) return null;
    return logOf(x, y ?? num("10"));
  }
  if (!args.some((z) => letters(z) || hasPlusMinus(z))) return null;
  if ((f === "gcd" || f === "lcm") && args.length > 2) throw new PartError("Error: Argument error");
  if (f === "inString" && args.length < 2) throw new PartError("Error: Argument error");
  if (f === "isPrime" && hasPlusMinus(x)) throw new PartError("Error: Domain error");
  switch (f) {
    // Of what's never below 0 they're the same: iPart(x^2) is floor(x^2).
    case "iPart":
      return (x.k === "call" && x.f === "abs") || (x.k === "bin" && x.op === "^" && x.b.k === "num" && Number(x.b.v) % 2 === 0) ? call("floor", x) : kept(f, x);
    case "remain":
      return y ? bin("-", x, bin("*", y, kept("iPart", bin("/", x, y)))) : null;
    case "round":
      return kept(f, x, ...(y ? [whole(y) === null ? y : num(`${whole(y)}.`)] : []));
    // A string's letters are counted, and a list of names is a list.
    case "left":
    case "right":
      return args.length === 1 && x.k === "sym" ? kept(f, x) : null;
    default:
      return kept(f, ...args);
  }
}

const conjuncts = (a: Ast): Ast[] => (a.k === "bin" && a.op === "and" ? [...conjuncts(a.a), ...conjuncts(a.b)] : [a]);

/**
 * What a call comes to before it could be held: 10^(2·log(x)) is x^2,
 * sinh(sinh⁻¹(x)) is x and cot⁻¹(x) is π/2−tan⁻¹(x).
 */
export const writtenOut = (x: Ast, quarter: Ast): Ast => {
  if (x.k === "bin" && x.op === "^") {
    const [k, log] = x.b.k === "bin" && x.b.op === "*" ? [x.b.a, x.b.b] : [null, x.b];
    if (log.k !== "call" || log.f !== "log" || !log.args[0] || print(x.a) !== print(log.args[1] ?? num("10"))) return x;
    return k ? bin("^", log.args[0], k) : log.args[0];
  }
  if (x.k === "call") {
    const [p] = x.args;
    if ((x.f === "sinh" || x.f === "cosh") && p?.k === "call" && p.f === `${x.f}⁻¹` && p.args[0]) return p.args[0];
    if (x.f === "cot⁻¹" && p && letters(p)) return bin("-", quarter, call("tan⁻¹", p));
  }
  return x;
};
