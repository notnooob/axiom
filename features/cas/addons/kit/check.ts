// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Is a student's answer right? Shared by Practice and Teacher Kit. Answers are
 * compared numerically by the engine (AgentHost.evaluate) at a few sample
 * points, so any equivalent form passes (2x+2 and 2(x+1)), and each answer's
 * variables are replaced by numbers first, so a variable the student has
 * defined (x:=3) can't change the result. Nothing an answer says can act on the
 * calculator that marks it either: only maths that works out a value reaches
 * the engine (`markable`). Pure apart from `evaluate`.
 */
import { bin, mapAst, num, parse, sym, type Ast, type BinOp } from "../../math/ast";
import { print } from "../../math/print";
import type { EngineStatus } from "../../engine/client";

export type Evaluate = (text: string) => Promise<{ ok: boolean; text: string }>;

/**
 * Whether the engine can take a check now. Busy is up: it's working out
 * something (often the check before this one), and a new one waits its turn,
 * as the shell treats it.
 */
export const engineUp = (status: EngineStatus) => status === "ready" || status === "busy";

/**
 * Whether an answer is right, or null when it can't be marked: it asks for more
 * than a value (x:=5, solve(…)), it's an equation or an inequality written
 * another way, or the engine didn't settle it. Null is a person's to read, and
 * never a wrong answer.
 */
export type Verdict = boolean | null;

/** Names that are constants, never variables to sample. */
const CONSTANTS = new Set(["π", "ℯ", "i", "∞"]);
/** Sample points: away from 0, 1 and the integers, where wrong answers often agree. */
const POINTS = [0.37, 1.29, 2.11];

/** What a student types for a constant, as the parser names it. */
function normalise(a: Ast): Ast {
  return mapAst(a, (x) => (x.k === "sym" && x.name === "e" ? sym("ℯ") : x.k === "sym" && x.name === "pi" ? sym("π") : x));
}

/**
 * Parsed and normalised, or null when it isn't maths the parser reads. A comma
 * between a matrix's rows, [[1,2],[3,4]], is a Syntax error on the calculator
 * but no mistake in the maths, so an answer may have one.
 */
export function read(text: string): Ast | null {
  const t = text.trim();
  for (const x of new Set([t, t.replace(/\]\s*,\s*\[/g, "][")])) {
    try {
      return normalise(parse(x));
    } catch {
      // The other way of writing it, if there is one.
    }
  }
  return null;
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

const TRIG = ["sin", "cos", "tan", "csc", "sec", "cot", "sinh", "cosh", "tanh", "csch", "sech", "coth"];
/**
 * All an answer may call: functions that work out a value from the values given.
 * Nothing that stores, runs, answers the question itself (solve, zeros) or looks
 * at the document (a function of one's own, f1).
 */
const FUNCTIONS = new Set([
  ...TRIG.flatMap((f) => [f, `${f}⁻¹`, `arc${f}`, `a${f}`]),
  ..."√ sqrt root ln log log10 exp abs sign floor ceil ceiling round int iPart fPart intDiv mod remain gcd lcm min max nCr nPr".split(" "),
  ..."factor expand approx exact propFrac deg rad real imag conj index piecewise when det norm trace dotP dim sum mean median".split(" "),
]);
/** The ones that take an angle, and the ones that give one. */
const OF_ANGLE = new Set(TRIG.slice(0, 6));
const TO_ANGLE = new Set([...OF_ANGLE].flatMap((f) => [`${f}⁻¹`, `arc${f}`, `a${f}`]));
const RELATIONS = new Set(["=", "≠", "<", ">", "≤", "≥"]);
const JOINS = new Set(["and", "or", "xor"]);
/** Not :=, →, a second statement (:), a condition (|) or strings joined (&). */
const OPERATORS = new Set(["+", "-", "*", "/", "^", "∠", ...RELATIONS, ...JOINS]);
const POSTFIXES = new Set(["!", "%", "°", "ʳ", "ᵍ", "ᵀ", "▶decimal", "▶approxfraction", "▶dd", "▶dms", "▶rad", "▶grad"]);

/** The most digits an answer's exact working may run to: 1.01^1825 as a fraction has 3,650, and 9^9^9 far too many. */
const MOST_DIGITS = 20_000;
/** The longest whole number factor( is given: pulling a longer one apart can take for ever. */
const MOST_FACTORED = 30;

/** Whether a part is worked in decimals: it has one, or a letter, which is given one. Decimals don't grow longer. */
const inDecimals = (a: Ast): boolean => {
  let found = false;
  mapAst(a, (x) => {
    if ((x.k === "num" && /[.]/.test(x.v)) || (x.k === "sym" && !CONSTANTS.has(x.name))) found = true;
    return x;
  });
  return found;
};

/** Roughly how big a value is, for an exponent or under a factorial: any letter as 4, and at its largest where it isn't plain arithmetic. */
function size(a: Ast): number {
  switch (a.k) {
    case "num":
      return Number(a.v);
    case "sym":
      return 4;
    case "neg":
      return -size(a.a);
    case "bin": {
      const [x, y] = [size(a.a), size(a.b)];
      const v = a.op === "+" ? x + y : a.op === "-" ? x - y : a.op === "*" ? x * y : a.op === "/" ? x / y : a.op === "^" ? x ** y : NaN;
      if (!Number.isNaN(v)) return v;
    }
  }
  return 10 ** digits(a);
}

/**
 * About how many digits working an answer out exactly takes, or ∞ past the
 * limit anywhere inside it. The engine works in exact numbers before it
 * rounds, so (10^7)! or (1/3)^(10^7) would hold up the calculator marking it.
 */
function digits(a: Ast): number {
  const all = (xs: Ast[]) => xs.reduce((n, x) => n + digits(x), 1);
  const count = (): number => {
    switch (a.k) {
      case "num":
        return /[.]/.test(a.v) ? 1 : a.v.replace(/E.*/, "").length + Math.abs(Number(/E(.*)/.exec(a.v)?.[1] ?? 0));
      case "neg":
      case "not":
        return digits(a.a);
      case "post": {
        const n = a.op === "!" ? Math.abs(size(a.a)) : 0;
        return digits(a.a) + n * Math.log10(n + 1);
      }
      case "bin":
        return digits(a.a) * (a.op === "^" && !inDecimals(a) ? Math.max(1, Math.abs(size(a.b))) : 1) + digits(a.b);
      case "call": {
        const n = all(a.args);
        if (a.f === "factor" && n > MOST_FACTORED) return Infinity;
        return a.f === "nPr" || a.f === "nCr" ? n * Math.max(1, ...a.args.map((x) => Math.abs(size(x)))) : n;
      }
      case "list":
        return all(a.items);
      case "mat":
        return all(a.rows.flat());
      default:
        return 1;
    }
  };
  const n = count();
  return n <= MOST_DIGITS ? n : Infinity;
}

/** Whether an answer only works out a value, soon enough to wait for: all the engine is ever given of one. */
export function markable(a: Ast): boolean {
  let ok = true;
  mapAst(a, (x) => {
    if (x.k === "str" || x.k === "define") ok = false;
    if (x.k === "call" && !FUNCTIONS.has(x.f)) ok = false;
    if (x.k === "bin" && !OPERATORS.has(x.op)) ok = false;
    if (x.k === "post" && !POSTFIXES.has(x.op.toLowerCase())) ok = false;
    return x;
  });
  return ok && digits(a) < Infinity;
}

/** An answer the engine may be given, or null: one that isn't maths, or isn't only a value. */
function take(text: string): Ast | null {
  const a = read(text);
  return a && markable(a) ? a : null;
}

/** The unit a question's angles are in. */
export type AngleUnit = "rad" | "deg";
/** Half a turn, in each unit and as ° ʳ ᵍ count it. */
const HALF_TURN: Record<string, Ast> = { rad: sym("π"), deg: num(180), "ʳ": sym("π"), "°": num(180), "ᵍ": num(200) };

/**
 * The answer in its question's own unit whatever the Angle Mode: sin(u) is
 * sin(uʳ) (or sin(u°)), which every mode reads alike, sin⁻¹(u) is what's
 * divided by 1ʳ, and an angle with a sign of its own is that many units. One
 * converted (▶DMS) is the same angle.
 */
export function pinAngles(a: Ast, unit: AngleUnit): Ast {
  const mark = unit === "deg" ? "°" : "ʳ";
  const marked = (u: Ast): Ast => ({ k: "post", op: mark, a: u });
  return mapAst(a, (x) => {
    if (x.k === "post" && x.op in HALF_TURN) return x.op === mark ? x.a : bin("*", x.a, bin("/", HALF_TURN[unit]!, HALF_TURN[x.op]!));
    if (x.k === "post" && /^▶(dd|dms|rad|grad)$/i.test(x.op)) return x.a;
    if (x.k === "call" && OF_ANGLE.has(x.f)) return { ...x, args: x.args.map(marked) };
    if (x.k === "call" && TO_ANGLE.has(x.f)) return bin("/", x, marked(num(1)));
    if (x.k === "bin" && x.op === "∠") return { ...x, b: marked(x.b) };
    return x;
  });
}

/** An equation's right side when its left is a lone variable ("y=2x+1", "x=3"); otherwise the answer itself. */
function rhs(a: Ast): Ast {
  return a.k === "bin" && a.op === "=" && a.a.k === "sym" ? a.b : a;
}

/** Whether the engine says |a − b| is tiny next to b, for each pair at once. */
async function close(evaluate: Evaluate, pairs: [string, string][]): Promise<Verdict> {
  if (!pairs.length) return false;
  const test = [...new Set(pairs.map(([a, b]) => `approx(abs((${a})-(${b}))-10^(-6)*(1+abs(${b})))<0`))].join(" and ");
  const r = await evaluate(test);
  return !r.ok ? null : r.text === "true" ? true : r.text === "false" ? false : null;
}

/** Equal pair by pair, at every sample point for every variable any of them uses. */
function equal(evaluate: Evaluate, pairs: [Ast, Ast][]): Promise<Verdict> {
  const names = [...new Set(pairs.flatMap(([s, t]) => [...variables(t), ...variables(s)]))];
  return close(
    evaluate,
    POINTS.flatMap((p, n) => {
      // A different value for each variable, so x+y can't pass for 2x.
      const values = Object.fromEntries(names.map((v, k) => [v, p + k * 0.53 + n * 0.01]));
      return pairs.map(([s, t]): [string, string] => [substitute(s, values), substitute(t, values)]);
    }),
  );
}

const relation = (a: Ast): Extract<Ast, { k: "bin" }> | null => (a.k === "bin" && (RELATIONS.has(a.op) || JOINS.has(a.op)) ? a : null);
const FLIPPED: Partial<Record<BinOp, BinOp>> = { ">": "<", "≥": "≤" };

/**
 * The same equation or inequality, side for side or turned round (x>3, 3<x).
 * Trying numbers in one says nothing about it (x>3 and x>4 are both false at
 * 1), so one written any other way isn't wrong, only not marked.
 */
async function sameRelation(evaluate: Evaluate, s: Ast, t: Ast): Promise<true | null> {
  const [a, b] = [s, t].map((x) => {
    const r = relation(x);
    const op = r && FLIPPED[r.op];
    return op ? bin(op, r.b, r.a) : r;
  }) as [ReturnType<typeof relation>, ReturnType<typeof relation>];
  if (!a || !b || a.op !== b.op) return null;
  const same = async (x: Ast, y: Ast) => (relation(x) || relation(y) ? sameRelation(evaluate, x, y) : equal(evaluate, [[x, y]]));
  if ((await same(a.a, b.a)) && (await same(a.b, b.b))) return true;
  if (a.op === "<" || a.op === "≤") return null;
  return (await same(a.a, b.b)) && (await same(a.b, b.a)) ? true : null;
}

/** One answer against one expected: as values, or as an equation or inequality when either is one. */
const same = (evaluate: Evaluate, s: Ast, t: Ast): Promise<Verdict> =>
  relation(s) || relation(t) ? sameRelation(evaluate, s, t) : s.k === "mat" && t.k === "mat" ? matrices(evaluate, s, t) : equal(evaluate, [[s, t]]);

/** Two matrices: the same size, and equal entry by entry (the abs() of one is a matrix). */
async function matrices(evaluate: Evaluate, a: Extract<Ast, { k: "mat" }>, e: Extract<Ast, { k: "mat" }>): Promise<Verdict> {
  if (a.rows.length !== e.rows.length || a.rows.some((r, i) => r.length !== e.rows[i]!.length)) return false;
  return equal(
    evaluate,
    a.rows.flatMap((r, i) => r.map((x, j): [Ast, Ast] => [x, e.rows[i]![j]!])),
  );
}

/**
 * The same expression or value: equal at every sample point, for every
 * variable either side uses. "y=2x+1" counts as "2x+1".
 */
export async function sameExpression(evaluate: Evaluate, answer: string, expected: string): Promise<Verdict> {
  const a = take(answer);
  const e = take(expected);
  return a && e ? same(evaluate, rhs(a), rhs(e)) : null;
}

/**
 * An antiderivative: right up to its constant, so F(b) − F(a) must match the
 * expected one's for a few intervals (+C, or any other constant, passes).
 */
export async function sameAntiderivative(evaluate: Evaluate, answer: string, expected: string, v = "x"): Promise<Verdict> {
  const a = take(answer.replace(/\+\s*c\s*$/i, ""));
  const e = take(expected);
  if (!a || !e) return null;
  // Any other letter is a constant, the same number throughout.
  const others = Object.fromEntries([...variables(a), ...variables(e)].map((n) => [n, 0.83]));
  const at = (x: Ast, p: number) => substitute(x, { ...others, [v]: p });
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
export async function sameValues(evaluate: Evaluate, answer: string, expected: string[]): Promise<Verdict> {
  const given = splitValues(answer).map(take);
  const rest = expected.map(take);
  if (given.includes(null) || rest.includes(null)) return null;
  // −1<x<3 is one condition where the key has two.
  if (given.length !== rest.length) return [...given, ...rest].some((x) => relation(x!)) ? null : false;
  for (const g of given) {
    let hit = -1;
    let unsure = false;
    for (let k = 0; k < rest.length && hit < 0; k++) {
      const v = await same(evaluate, g!, rest[k]!);
      if (v) hit = k;
      unsure ||= v === null;
    }
    if (hit < 0) return unsure ? null : false;
    rest.splice(hit, 1);
  }
  return true;
}

/** A matrix as it's typed, rows split by ; or each in its own brackets: [1,2;3,4] or [[1,2][3,4]], a comma between those allowed. Null for anything else. */
export function readMatrix(text: string): Extract<Ast, { k: "mat" }> | null {
  const a = read(text);
  return a?.k === "mat" ? a : null;
}

/** The same matrix: the same size, and equal entry by entry (any equivalent entry passes). */
export async function sameMatrix(evaluate: Evaluate, answer: string, expected: string): Promise<Verdict> {
  const a = readMatrix(answer);
  const e = readMatrix(expected);
  if (!a || !e || !markable(a) || !markable(e)) return null;
  return matrices(evaluate, a, e);
}

/**
 * One answer against an answer key: a list of values when the key has several,
 * otherwise an expression. unit: what the question's angles are in, since the
 * marker's Angle Mode says nothing about that. Without one, an answer that's
 * right in one unit and not in the other isn't marked.
 */
export async function sameAnswer(evaluate: Evaluate, answer: string, key: string, unit?: AngleUnit): Promise<Verdict> {
  const several = splitValues(key).length > 1;
  const pinned = (text: string, u: AngleUnit) => {
    const pin = (t: string) => {
      const a = read(t);
      return a ? print(pinAngles(a, u)) : t;
    };
    return several ? splitValues(text).map(pin) : [pin(text)];
  };
  const verdict = ([a, k]: [string[], string[]]) => (several ? sameValues(evaluate, a.join(";"), k) : sameExpression(evaluate, a[0]!, k[0]!));
  const [first, second] = (unit ? [unit] : (["rad", "deg"] as const)).map((u): [string[], string[]] => [pinned(answer, u), pinned(key, u)]);
  const v = await verdict(first!);
  if (!second || JSON.stringify(second) === JSON.stringify(first)) return v;
  return (await verdict(second)) === v ? v : null;
}
