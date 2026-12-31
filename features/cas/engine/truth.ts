// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * true and false in a calculation: true·3, −(2>1) and sum({true,1}) are
 * errors on the handheld, and a graph of true·x is taken and draws nothing
 * (each checked on a real CX II CAS). To Giac they're 1 and 0.
 */
import { mapAst, parse, sym, type Ast } from "../math/ast";
import { isRelation, number } from "./conditions";
import { PartError } from "./eval-parts";

const ERROR = "Error: true and false can't be used in a calculation";

const MATHS = new Set(["+", "-", "*", "/", "^", ".+", ".-", ".*", "./", ".^"]);
/** Functions of numbers. The handheld leaves floor(true), iPart(true) and gcd(true,2) as they are. */
const OF_NUMBERS = new Set(
  ["abs", "√", "root", "ln", "log", "exp", "sign", "conj", "real", "imag", "angle", "sum", "product", "mean", "median", "max", "min", "nCr", "nPr", "det", "Σ", "Π"].concat(
    ["sin", "cos", "tan", "csc", "sec", "cot"].flatMap((f) => [f, `${f}⁻¹`, `${f}h`, `${f}h⁻¹`]),
  ),
);

const isWord = (a: Ast) => a.k === "sym" && (a.name === "true" || a.name === "false");
/** true or false, a comparison of numbers or lists, or isPrime(…), or a list or matrix with one. */
function isTruthful(a: Ast): boolean {
  if (a.k === "list") return a.items.some(isTruthful);
  if (a.k === "mat") return a.rows.some((r) => r.some(isTruthful));
  if (isRelation(a)) return a.a.k === "list" || a.b.k === "list" || (number(a.a) !== null && number(a.b) !== null);
  if (a.k === "not") return isTruthful(a.a);
  if (a.k === "bin" && ["and", "or", "xor"].includes(a.op)) return isTruthful(a.a) && isTruthful(a.b);
  return isWord(a) || (a.k === "call" && a.f === "isPrime");
}

/** What a step of a calculation works on; none for anything else. */
function operands(a: Ast): Ast[] {
  if (a.k === "neg") return [a.a];
  if (a.k === "post") return a.op === "!" || a.op === "%" || a.op === "°" || a.op === "ᵀ" ? [a.a] : [];
  if (a.k === "bin") return MATHS.has(a.op) ? [a.a, a.b] : [];
  // solve(x=true,x)
  if (a.k === "call" && (a.f === "solve" || a.f === "cSolve") && a.args[0]?.k === "bin" && isRelation(a.args[0])) return [a.args[0].a, a.args[0].b].filter(isWord);
  // Every term of Σ(k>1,k,1,3) is true or false.
  if (a.k === "call" && (a.f === "Σ" || a.f === "Π")) return a.args.slice(0, 1).map((x) => (isRelation(x) ? sym("true") : x));
  return a.k === "call" && OF_NUMBERS.has(a.f) ? a.args : [];
}

const some = (a: Ast, test: (x: Ast) => boolean): boolean => {
  let found = false;
  mapAst(a, (x) => {
    if (operands(x).some(test)) found = true;
    return x;
  });
  return found;
};

/** Whether a calculation in it works on a condition, whatever its names hold: x·(x>1). */
export const onCondition = (a: Ast): boolean => some(a, (x) => isTruthful(x) || isRelation(x));

/** Refuses an entry that calculates with true or false. */
export function refuseTruth(a: Ast): void {
  // What a function is, is looked at when it's called.
  if (a.k === "define" || (a.k === "bin" && ((a.op === ":=" && a.a.k === "call") || (a.op === "→" && a.b.k === "call")))) return;
  let x: Ast = a;
  if (a.k === "bin" && a.op === "|") {
    // (x>1)·x|x=3 is true·3.
    const given = new Map<string, Ast>();
    const read = (c: Ast) => {
      if (c.k === "bin" && c.op === "and") [c.a, c.b].forEach(read);
      else if (isRelation(c) && c.op === "=" && c.a.k === "sym" && number(c.b) !== null) given.set(c.a.name, c.b);
    };
    read(a.b);
    x = mapAst(a.a, (y) => (y.k === "sym" ? (given.get(y.name) ?? y) : y));
  }
  if (some(x, isTruthful)) throw new PartError(ERROR);
}

/** An expression with undef for each calculation on the word true or false, for a graph or a function: neither has a value. */
export const withoutTruth = (a: Ast): Ast => mapAst(a, (x) => (operands(x).some(isWord) ? sym("undef") : x));

/** Whether a graph isn't drawn for that, by what's typed or by a function it calls (functions: as definedFunctions gives them). */
export function undrawnTruth(text: string, functions: ReadonlyMap<string, { source?: string }>, seen = new Set<string>()): boolean {
  let a: Ast;
  try {
    a = parse(text);
  } catch {
    return false;
  }
  if (some(a, isWord)) return true;
  const called: string[] = [];
  mapAst(a, (x) => {
    if (x.k === "call" && !seen.has(x.f)) called.push(x.f);
    return x;
  });
  return called.some((f) => {
    const source = functions.get(f)?.source;
    return !seen.has(f) && !!seen.add(f) && source !== undefined && undrawnTruth(source, functions, seen);
  });
}
