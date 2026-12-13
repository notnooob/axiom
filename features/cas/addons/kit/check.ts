// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Is a student's answer right? Shared by Practice and Teacher Kit. Answers are
 * compared numerically by the engine (AgentHost.evaluate) at a few sample
 * points, so any equivalent form passes (2x+2 and 2(x+1)), and each answer's
 * variables are replaced by numbers first, so a variable the student has
 * defined (x:=3) can't change the result. Pure apart from `evaluate`.
 */
import { mapAst, num, parse, sym, type Ast } from "../../math/ast";
import { print } from "../../math/print";
import type { EngineStatus } from "../../engine/client";

export type Evaluate = (text: string) => Promise<{ ok: boolean; text: string }>;

/**
 * Whether the engine can take a check now. Busy is up: it's working out
 * something (often the check before this one), and a new one waits its turn,
 * as the shell treats it.
 */
export const engineUp = (status: EngineStatus) => status === "ready" || status === "busy";

/** Names that are constants, never variables to sample. */
const CONSTANTS = new Set(["π", "ℯ", "i", "∞"]);
/** Sample points: away from 0, 1 and the integers, where wrong answers often agree. */
const POINTS = [0.37, 1.29, 2.11];

/** What a student types for a constant, as the parser names it. */
function normalise(a: Ast): Ast {
  return mapAst(a, (x) => (x.k === "sym" && x.name === "e" ? sym("ℯ") : x.k === "sym" && x.name === "pi" ? sym("π") : x));
}

/** Parsed and normalised, or null when it isn't maths the parser reads. */
export function read(text: string): Ast | null {
  try {
    return normalise(parse(text.trim()));
  } catch {
    return null;
  }
}

/** The variables in an answer, in order of first use. */
export function variables(a: Ast): string[] {
  const out: string[] = [];
  mapAst(a, (x) => {
    if (x.k === "sym" && !CONSTANTS.has(x.name) && !out.includes(x.name)) out.push(x.name);
    return x;
  });
  return out;
}

/** The answer with each variable replaced by its value. */
export function substitute(a: Ast, values: Record<string, number>): string {
  return print(mapAst(a, (x) => (x.k === "sym" && x.name in values ? num(values[x.name]!) : x)));
}

/** An equation's right side when its left is a lone variable ("y=2x+1", "x=3"); otherwise the answer itself. */
function rhs(a: Ast): Ast {
  return a.k === "bin" && a.op === "=" && a.a.k === "sym" ? a.b : a;
}

/** Whether the engine says |a − b| is tiny next to b, for each pair at once. */
async function close(evaluate: Evaluate, pairs: [string, string][]): Promise<boolean> {
  if (!pairs.length) return false;
  const test = pairs.map(([a, b]) => `approx(abs((${a})-(${b}))-10^(-6)*(1+abs(${b})))<0`).join(" and ");
  const r = await evaluate(test);
  return r.ok && r.text === "true";
}

/**
 * The same expression or value: equal at every sample point, for every
 * variable either side uses. "y=2x+1" counts as "2x+1".
 */
export async function sameExpression(evaluate: Evaluate, answer: string, expected: string): Promise<boolean> {
  const a = read(answer);
  const e = read(expected);
  if (!a || !e) return false;
  const s = rhs(a);
  const t = rhs(e);
  const names = [...new Set([...variables(t), ...variables(s)])];
  const pairs = POINTS.map((p, n): [string, string] => {
    // A different value for each variable, so x+y can't pass for 2x.
    const values = Object.fromEntries(names.map((v, k) => [v, p + k * 0.53 + n * 0.01]));
    return [substitute(s, values), substitute(t, values)];
  });
  return close(evaluate, pairs);
}

/**
 * An antiderivative: right up to its constant, so F(b) − F(a) must match the
 * expected one's for a few intervals (+C, or any other constant, passes).
 */
export async function sameAntiderivative(evaluate: Evaluate, answer: string, expected: string, v = "x"): Promise<boolean> {
  const a = read(answer.replace(/\+\s*c\s*$/i, ""));
  const e = read(expected);
  if (!a || !e) return false;
  const at = (x: Ast, p: number) => substitute(x, { [v]: p });
  const pairs = POINTS.map((p, n): [string, string] => {
    const q = POINTS[(n + 1) % POINTS.length]!;
    return [`(${at(a, q)})-(${at(a, p)})`, `(${at(e, q)})-(${at(e, p)})`];
  });
  return close(evaluate, pairs);
}

/** The values in an answer such as "x=2 or x=−3", "2, −3" or "{−3,2}". */
export function splitValues(answer: string): string[] {
  // Commas inside brackets belong to a call (max(1,2)), so only top-level ones split.
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const c of answer.replace(/[{}]/g, "").replace(/\s+(?:or|and)\s+/gi, ";")) {
    if (c === "(" || c === "[") depth++;
    if (c === ")" || c === "]") depth--;
    if ((c === "," || c === ";") && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += c;
  }
  parts.push(cur);
  return parts.map((s) => s.replace(/^\s*[a-zA-Zθ]\s*=/, "").trim()).filter(Boolean);
}

/** The same values in any order: every expected value given once, and nothing else. */
export async function sameValues(evaluate: Evaluate, answer: string, expected: string[]): Promise<boolean> {
  const given = splitValues(answer);
  if (given.length !== expected.length) return false;
  const rest = [...expected];
  for (const g of given) {
    if (!read(g)) return false;
    let hit = -1;
    for (let k = 0; k < rest.length && hit < 0; k++) if (await close(evaluate, [[g, rest[k]!]])) hit = k;
    if (hit < 0) return false;
    rest.splice(hit, 1);
  }
  return true;
}

/** One answer against an answer key: a list of values when the key has several, otherwise an expression. */
export function sameAnswer(evaluate: Evaluate, answer: string, key: string): Promise<boolean> {
  const keys = splitValues(key);
  return keys.length > 1 ? sameValues(evaluate, answer, keys) : sameExpression(evaluate, answer, key);
}
