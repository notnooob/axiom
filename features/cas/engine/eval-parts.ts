// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The parts of an entry worked out before the whole goes to Giac, each as the
 * handheld does (checked on a real CX II CAS):
 * - expr("[1,2;3,4]") reads its string as if it had been typed, and
 *   string(√(2)) writes its answer as it's shown. Giac's own would read and
 *   write Giac's syntax ({1,2} was an error, √(2) came back as sqrt(2)).
 * - nCr, gcd, normPdf … of a list or matrix, one element at a time.
 * - {1,2}≤{1,3} element by element, and {1,2}<3 false.
 * - What a matrix or list can hold: 1=1 in one is true, and another list or
 *   matrix in one is an error. [solve(x=1,x),2] is [x=1,2].
 * - x|w, where w holds x=1.
 * - Each value of a list or matrix worked out as it is on its own:
 *   {x}·x² is {x³}, and [1.5,1/3] keeps its 1/3.
 */
import { isCommand, mapAst, num, parse, sym, type Ast, type BinOp } from "../math/ast";
import { print } from "../math/print";
import { pm } from "./plus-minus";
import { chain, isCondition, isRelation, isTruth } from "./conditions";
import { mayHold } from "./eval-conditions";
import { ofMatrix } from "./eval-square";
import { formatted, kindOfValue, valuesIn, WRITTEN } from "./eval-catalog";
import type { EvalResult } from "./evaluate";
import { unrounded } from "./format";
import { listy, RENAME_IN, type Ctx } from "./translate";

type Run = (text: string) => Promise<EvalResult>;
type Call = Extract<Ast, { k: "call" }>;
/** Which names in the entry hold lists and matrices (containerVars). */
export type Held = Pick<Ctx, "lists" | "matrices" | "rows">;

const SIZES = "Error: Sizes do not match";
const KIND = "Error: Wrong kind of input";
const DIMENSION = "Error: Dimension error";
const COUNT = "Error: Argument error";

/** Thrown to stop the entry with its message. */
export class PartError extends Error {}

export const has = (a: Ast, test: (x: Ast) => boolean): boolean => {
  let found = false;
  mapAst(a, (x) => {
    if (test(x)) found = true;
    return x;
  });
  return found;
};

/** Commands whose second argument is a variable of their own: a call in seq(string(k),k,1,3) can't be worked out before k has a value. */
const BINDS = new Set("Σ sumSeq Π seq seqGen limit lim ∫ integral d derivative nInt nDerivative solve cSolve nSolve zeros cZeros fMin fMax nfMin nfMax taylor series arcLen tangentLine normalLine countIf sumIf".split(" "));

/** Commands that work out only the arguments they need: a call in one is bound as WAITS too. */
const LAZY = new Set(["when", "piecewise"]);
export const WAITS = "*";

/** Every call of the entry, inner ones first, worked out by `f`, which is told the names bound around it. */
export async function eachCall(a: Ast, f: (c: Call, bound: Set<string>) => Promise<Ast>, bound = new Set<string>()): Promise<Ast> {
  const go = (x: Ast) => eachCall(x, f, bound);
  switch (a.k) {
    case "bin": {
      // …|x=2 gives x its value after.
      const names = a.op === "|" ? new Set([...bound, ...namesIn(a.b)]) : bound;
      return { ...a, a: await eachCall(a.a, f, names), b: await go(a.b) };
    }
    case "define":
      return { ...a, rhs: await go(a.rhs) };
    case "neg":
    case "not":
    case "post":
      return { ...a, a: await go(a.a) };
    case "list":
      return { ...a, items: await Promise.all(a.items.map(go)) };
    case "mat":
      return { ...a, rows: await Promise.all(a.rows.map((r) => Promise.all(r.map(go)))) };
    case "call": {
      const own = BINDS.has(a.f) ? new Set([...bound, ...a.args.slice(1).flatMap(namesIn), "?"]) : LAZY.has(a.f) ? new Set([...bound, WAITS]) : bound;
      const args: Ast[] = [];
      for (const x of a.args) args.push(await eachCall(x, f, own));
      return f({ ...a, args }, bound);
    }
    default:
      return a;
  }
}

export function namesIn(a: Ast): string[] {
  const names: string[] = [];
  mapAst(a, (x) => {
    if (x.k === "sym") names.push(x.name);
    return x;
  });
  return names;
}

const stores = (a: Ast) => has(a, (x) => x.k === "define" || (x.k === "bin" && (x.op === "→" || x.op === ":=" || x.op === ":")));

/** An answer as string() writes it: a row is a matrix of one row, [[1,2,3]]. */
function written(a: Ast): string {
  if (a.k === "mat" && a.rows.length === 1) return `[${print(a)}]`;
  return print(a);
}

/** Names that are values of their own. */
const NAMELESS = new Set(["π", "ℯ", "i", "∞", "true", "false", "undef"]);

/** Commands that count a string's characters, or give one's number. */
const LETTERS = new Set(["dim", "ord", "mid", "left", "right", "inString"]);

/** One of LETTERS on a string with a character past ASCII ("cm²"), which Giac would count as several; null leaves it to Giac. */
function lettersOf(c: Call, text: string): Ast | null {
  const s = [...text];
  if (s.every((ch) => ch < "\u0080")) return null;
  const n = c.args.slice(1).map((x) => (x.k === "num" && /^\d+$/.test(x.v) ? Number(x.v) : x.k === "str" ? x.v : null));
  if (n.includes(null)) return null;
  const [p, q] = n;
  if (c.f === "dim" && !n.length) return num(s.length);
  if (c.f === "ord" && !n.length) return num(s[0]!.codePointAt(0)!);
  if (c.f === "inString" && typeof p === "string") {
    const at = text.indexOf(p, s.slice(0, Number(q ?? 1) - 1).join("").length);
    return num(at < 0 ? 0 : [...text.slice(0, at)].length + 1);
  }
  if (typeof p !== "number") return null;
  if (c.f === "left") return { k: "str", v: s.slice(0, p).join("") };
  if (c.f === "right") return { k: "str", v: p ? s.slice(-p).join("") : "" };
  return c.f === "mid" && p > 0 ? { k: "str", v: s.slice(p - 1, typeof q === "number" ? p - 1 + q : undefined).join("") } : null;
}

/** A one-line function's parameters and what was typed for it, from its name; null for any other name. */
type Lookup = (name: string) => Promise<{ params: string[]; body: Ast } | null>;

/** A call of the student's own, whose function may have an expr( in it: h("x^2",3) of Define h(s,x)=expr(s). */
const ownCall = (x: Ast): boolean => x.k === "call" && !isCommand(x.f) && x.f !== "index";

/**
 * The entry with each expr( and string( worked out: expr's string read as
 * maths, in its place, and string's answer as text. One that needs a name with
 * no value yet (seq(string(k),k,1,3)) is left to Giac. The text alone, for an
 * entry that is one expr( (a Define or LU in it runs as if typed). `show` gives
 * an answer as the Document Settings show it, for string().
 */
export async function textCalls(a: Ast, run: Run, show: Run, own: Lookup, kind: (name: string) => Promise<Ast>): Promise<Ast | { typed: string }> {
  if (defines(a) || !has(a, (x) => x.k === "call" && (x.f === "expr" || x.f === "string" || WRITTEN.has(x.f) || LETTERS.has(x.f) || ownCall(x)))) return a;
  // exp▶list(solve(…),x)|x>0: the condition is on what's solved.
  a = mapAst(a, (x) => (x.k === "bin" && x.op === "|" && x.a.k === "call" && x.a.f === "exp▶list" ? { ...x.a, args: [{ ...x, a: x.a.args[0]! }, ...x.a.args.slice(1)] } : x));
  let typed: string | undefined;
  const out = await eachCall(a, async (c, bound) => {
    const [x] = c.args;
    if (c.f === "string" && c.args.length !== 1) throw new PartError(COUNT);
    if (ownCall(c)) {
      const f = await own(c.f);
      if (!f || f.params.length !== c.args.length || !has(f.body, (y) => y.k === "call" && (y.f === "expr" || WRITTEN.has(y.f)))) return c;
      // The string first, then the parameters in what it says: x in "x^2" is the function's x.
      const put = (y: Ast) => mapAst(y, (z) => (z.k === "sym" && f.params.includes(z.name) ? c.args[f.params.indexOf(z.name)]! : z));
      // getType of a parameter is of what was given for it.
      for (const [i, p] of f.params.entries()) {
        if (!has(f.body, (y) => y.k === "call" && y.f === "getType" && y.args.some((z) => z.k === "sym" && z.name === p))) continue;
        const given = await run(print(c.args[i]!));
        if (!given.ok) throw new PartError(given.error);
        f.body = mapAst(f.body, (y) => (y.k === "call" && y.f === "getType" && y.args.length === 1 && y.args[0]!.k === "sym" && y.args[0]!.name === p ? kindOfValue(given.output) : y));
      }
      const read = await textCalls(mapAst(f.body, (y) => (y.k === "call" && (y.f === "expr" || WRITTEN.has(y.f)) ? put(y) : y)), run, show, own, kind);
      return put("typed" in read ? parse(read.typed) : read);
    }
    if (WRITTEN.has(c.f)) {
      const [, y] = c.args;
      if (!x || c.args.length > 2 || (c.f === "getType" && y) || (c.f === "exp▶list" && !y)) throw new PartError(COUNT);
      if (c.f === "getType") {
        if (x.k !== "sym" || isCommand(x.name) || NAMELESS.has(x.name)) throw new PartError("Error: Expected a variable name");
        return bound.has(x.name) ? c : kind(x.name);
      }
      if (namesIn(x).some((n) => bound.has(n))) return c;
      const r = await (c.f === "format" ? show : run)(print(c.f === "format" ? { k: "call", f: "approx", args: [x] } : x));
      if (!r.ok) throw new PartError(r.error);
      if (c.f === "exp▶list") return valuesIn(r.output, y!);
      const s = y && y.k !== "str" ? await run(print(y)) : null;
      if (s && !s.ok) throw new PartError(s.error);
      const spec = s?.ok ? s.output : y;
      if (spec && spec.k !== "str") throw new PartError(KIND);
      return formatted(r.output, spec ? spec.v : null);
    }
    if (LETTERS.has(c.f) && x && (x.k === "str" || (x.k === "sym" && !bound.has(x.name)))) {
      const r = x.k === "str" ? null : await run(print(x));
      const s = r?.ok ? r.output : x;
      return (s.k === "str" && lettersOf(c, s.v)) || c;
    }
    if ((c.f !== "expr" && c.f !== "string") || c.args.length !== 1 || !x || stores(x) || namesIn(x).some((n) => bound.has(n))) return c;
    const r = x.k === "str" ? null : await (c.f === "string" ? show : run)(print(x));
    if (r && !r.ok) throw new PartError(r.error);
    const value = r?.ok ? r.output : x;
    if (c.f === "string") return { k: "str", v: written(value) };
    if (value.k !== "str") throw new PartError(KIND);
    typed = value.v;
    if (a.k === "call" && a.f === "expr") return c;
    return parse(value.v);
  });
  return a.k === "call" && a.f === "expr" && typed !== undefined ? { typed } : out;
}

/**
 * The entry with each sign( of something that is 0 as ±1, the handheld's
 * answer: sign(x−1)|x=1, sign({−2,0,3}), a function of the student's own that
 * comes to one, and d(|x|,x)|x=0, where the derivative is sign(x).
 */
export async function signsOfZero(a: Ast, run: Run, own: Lookup): Promise<Ast> {
  const theirs = (x: Ast) => x.k === "call" && !isCommand(x.f) && /^\p{L}/u.test(x.f) && x.f !== "index";
  if (defines(a) || !has(a, (x) => x.k === "call" && (x.f === "sign" || ((x.f === "d" || x.f === "derivative") && has(x, (y) => y.k === "call" && y.f === "abs")) || theirs(x)))) return a;
  // sign(x)|x=0: x is 0 inside.
  const at = a.k === "bin" && a.op === "|" && conditions(a.b).every((c) => c.k === "bin" && c.op === "=" && c.a.k === "sym") ? a : null;
  const given = new Set(at ? namesIn(at.b) : []);
  let changed = false;
  const of = async (c: Call, bound: Set<string>): Promise<Ast> => {
    const [x] = c.args;
    if (c.f === "sign" && c.args.length === 1 && x) {
      const names = namesIn(x);
      if (names.some((n) => bound.has(n) && !given.has(n))) return c;
      const r = await run(at && names.some((n) => given.has(n)) ? `${print(x)}|${print(at.b)}` : print(x));
      if (!r.ok) return c;
      const zero = (y: Ast) => y.k === "num" && Number(y.v) === 0;
      const one = (y: Ast): Ast => (zero(y) ? pm(num("1")) : { ...c, args: [y] });
      const cells = r.output.k === "list" ? r.output.items : r.output.k === "mat" ? r.output.rows.flat() : [r.output];
      if (!cells.some(zero)) return c;
      changed = true;
      return r.output.k === "list" ? { k: "list", items: r.output.items.map(one) } : r.output.k === "mat" ? { ...r.output, rows: r.output.rows.map((row) => row.map(one)) } : one(r.output);
    }
    let inner: Ast | null = null;
    if (at && (c.f === "d" || c.f === "derivative") && has(c, (y) => y.k === "call" && y.f === "abs")) {
      const r = await run(print(c));
      inner = r.ok ? r.output : null;
    } else if (theirs(c)) {
      const f = await own(c.f);
      if (f && f.params.length === c.args.length) inner = mapAst(f.body, (z) => (z.k === "sym" && f.params.includes(z.name) ? c.args[f.params.indexOf(z.name)]! : z));
    }
    if (!inner) return c;
    const before = changed;
    changed = false;
    const out = await eachCall(inner, of, bound);
    const did = changed;
    changed ||= before;
    return did ? out : c;
  };
  const out = await eachCall(a, of);
  return changed ? out : a;
}

/** Commands whose answer is x=… : what a list or matrix can hold, and right( and left( take a side of. */
const ANSWERS = new Set(["solve", "cSolve", "fMin", "fMax"]);
const answers = (a: Ast): boolean => (a.k === "bin" && a.op === "|" ? answers(a.a) : a.k === "call" && ANSWERS.has(a.f));
/** Commands with a form of their own, which Giac's list loses: {factor(12),2} was {12,2} and {deSolve(…)} had no y=. */
const FORMS = new Set(
  "nSolve deSolve zeros cZeros polyRoots cPolyRoots polyCoeffs domain factor cFactor propFrac completeSquare comDenom expand series taylor when piecewise nfMin nfMax dim eigVl binomPdf binomCdf poissPdf poissCdf geomPdf geomCdf".split(" "),
);
/** Whether a value in a list or matrix is worked out as an entry of its own: x=1 or x=2, x<1, not x=1, factor(12). */
const alone = (a: Ast): boolean =>
  answers(a) || a.k === "not" || (a.k === "bin" && (["and", "or", "xor", "<", ">", "≤", "≥", "≠"].includes(a.op) || (a.op === "|" && alone(a.a)))) || (a.k === "call" && FORMS.has(a.f));

/** A relation in a list without the limits after its |: {2·x=4|x>1,3} is {2·x=4,3}, where on its own it's 2·x=4 and x>1. */
function unlimited(x: Ast): Ast {
  if (x.k !== "bin" || x.op !== "|" || !isRelation(x.a) || chain(x.a)) return x;
  const values = conditions(x.b).filter((c) => !isRelation(c) || c.op === "=");
  return values.length ? { ...x, b: values.reduce((p, q) => ({ k: "bin", op: "and", a: p, b: q })) } : x.a;
}

/** Its values as answers of their own; ones that are all lists as long as each other are the rows of a matrix, {zeros(x^2−1,x)} is [[−1,1]]. */
async function eachAlone(a: Extract<Ast, { k: "list" | "mat" }>, cond: Ast | null, run: Run): Promise<Ast> {
  const all: Ast[] = [];
  for (const x of a.k === "list" ? a.items : a.rows.flat()) {
    const r = await run(print(unlimited(cond ? { k: "bin", op: "|", a: x, b: cond } : x)));
    if (!r.ok) throw new PartError(r.error);
    all.push(r.output);
  }
  if (a.k === "mat") {
    if (all.some(isBox)) throw new PartError(KIND);
    return { ...a, rows: a.rows.map((r) => r.map(() => all.shift()!)) };
  }
  if (!all.some(isBox)) return { k: "list", items: all };
  const rows = all.map((x) => (x.k === "list" ? x.items : []));
  if (rows.some((r) => !r.length || r.length !== rows[0]!.length)) throw new PartError(KIND);
  return { k: "mat", rows };
}

/** augment({1},{2}), two lists or two matrices put together. */
async function putTogether(a: Call, run: Run): Promise<Ast> {
  if (a.args.length !== 2) throw new PartError(`Error: Too ${a.args.length < 2 ? "few" : "many"} arguments`);
  const [p, q] = [await run(print(a.args[0]!)), await run(print(a.args[1]!))];
  if (!p.ok || !q.ok) throw new PartError(!p.ok ? p.error : (q as { error: string }).error);
  const [l, r] = [p.output, q.output];
  if (!isBox(l) || !isBox(r) || l.k !== r.k) throw new PartError(KIND);
  if (l.k === "list" || r.k === "list") return { k: "list", items: [...(l as { items: Ast[] }).items, ...(r as { items: Ast[] }).items] };
  if (l.rows.length !== r.rows.length) throw new PartError(DIMENSION);
  return { k: "mat", rows: l.rows.map((x, i) => [...x, ...r.rows[i]!]) };
}

/**
 * A list or matrix with solve(…), a relation or a command's own form in it, as
 * each value's own answer, with what a | after the whole gives it; and right(solve(x=1,x)), 1. Giac would put in the
 * values alone, and decide x=1 or x=2 there and then.
 */
export async function answerCells(a: Ast, run: Run): Promise<{ whole: Ast } | Ast> {
  const [at, cond] = a.k === "bin" && a.op === "|" ? [a.a, a.b] : [a, null];
  const cells = at.k === "list" ? at.items : at.k === "mat" ? at.rows.flat() : [];
  if (isBox(at) && cells.some((x) => alone(x) || (mayHold(x) && (!!cond || !isRelation(x) || !!chain(x))))) return { whole: await eachAlone(at, cond, run) };
  if (at.k === "call" && !cond && at.f === "augment" && at.args.some((x) => x.k !== "sym")) return { whole: await putTogether(at, run) };
  // {nSolve(…),3}→l keeps the values, as numbers.
  if (a.k === "bin" && (a.op === "→" || a.op === ":=")) {
    const value = a.op === "→" ? a.a : a.b;
    if (isBox(value) && (value.k === "list" ? value.items : value.rows.flat()).some((x) => x.k === "call" && FORMS.has(x.f))) {
      const out = await eachAlone(value, null, run);
      if (!has(out, (x) => x.k === "bin" && !ARITHMETIC.has(x.op))) return a.op === "→" ? { ...a, a: mapAst(out, unrounded) } : { ...a, b: mapAst(out, unrounded) };
    }
  }
  const sided = (x: Ast): x is Call => x.k === "call" && (x.f === "right" || x.f === "left") && x.args.length === 1 && (answers(x.args[0]!) || isCondition(x.args[0]!));
  if (!has(a, sided)) return a;
  let joined: Ast | null = null;
  const out = await eachCall(a, async (c) => {
    if (!sided(c)) return c;
    const r = await run(print(c.args[0]!));
    if (r.ok && isRelation(r.output) && !isRelation(r.output.a)) return c.f === "right" ? r.output.b : r.output.a;
    // right(x=1 and y=2) has no one side to take.
    if (r.ok && sided(a) && isCondition(r.output)) joined = { ...c, args: [r.output] };
    return c;
  });
  return joined ? { whole: joined } : out;
}

/** The entry with a condition kept in a variable (x=1→w, then x^2|w) in its place. */
export async function namedConditions(a: Ast, run: Run): Promise<Ast> {
  if (a.k === "define" || !has(a, (x) => x.k === "bin" && x.op === "|" && conditions(x.b).some((c) => c.k === "sym"))) return a;
  const relation = (x: Ast): boolean => x.k === "bin" && (["=", "<", ">", "≤", "≥", "≠"].includes(x.op) || (x.op === "and" && relation(x.a) && relation(x.b)));
  const go = async (x: Ast): Promise<Ast> => {
    if (x.k !== "bin") return x;
    if (x.op !== "|") return { ...x, a: await go(x.a), b: await go(x.b) };
    const kept: Ast[] = [];
    let never = false;
    for (const c of conditions(x.b)) {
      const r = c.k === "sym" ? await run(print(c)) : null;
      if (!r) kept.push(c);
      else if (r.ok && relation(r.output)) kept.push(r.output);
      else if (r.ok && r.output.k === "bin" && r.output.op === "or") kept.push(c);
      else if (r.ok && isTruth(r.output) && r.output.name === "false") never = true;
      // x|true is x, and 5, or a name with nothing in it, is no condition.
      else if (!(r.ok && r.output.k === "sym" && r.output.name === "true")) throw new PartError("Error: Invalid constraint");
    }
    const inner = await go(x.a);
    if (never) {
      // Nothing is x where nothing holds: undef, false of a condition; a list and text have no x to lack.
      const r = await run(print(inner));
      if (!r.ok) throw new PartError(r.error);
      return isTruth(r.output) || isCondition(r.output) ? { k: "sym", name: "false" } : isBox(r.output) || r.output.k === "str" ? r.output : { k: "sym", name: "undef" };
    }
    return kept.length ? { ...x, a: inner, b: kept.reduce((p, q) => ({ k: "bin", op: "and", a: p, b: q })) } : inner;
  };
  return go(a);
}
const conditions = (a: Ast): Ast[] => (a.k === "bin" && a.op === "and" ? [...conditions(a.a), ...conditions(a.b)] : [a]);

/** The functions worked out element by element, two lists pair by pair. */
const PAIRS = new Set(["nCr", "nPr", "gcd", "lcm", "log", "max", "min", "char", "abs", "cot⁻¹"]);
/** The distributions' values that can be a list, by position; the rest are numbers. */
const VALUES: Record<string, number> = {
  normPdf: 0, tPdf: 0, "χ²Pdf": 0, FPdf: 0, poissPdf: 1, geomPdf: 1, binomPdf: 2,
  invNorm: 0, invt: 0, "invχ²": 0, invF: 0, invBinom: -1, invBinomN: -1,
};
/** Where the cumulative ones' two bounds are: both lists or neither (the last alone where there's one bound). */
const BOUNDS: Record<string, number> = { normCdf: 0, tCdf: 0, "χ²Cdf": 0, FCdf: 0, poissCdf: 1, geomCdf: 1, binomCdf: 2 };

const threads = (f: string) => PAIRS.has(f) || f in VALUES || f in BOUNDS;

/** Commands that don't take a list, and which argument mustn't be one. */
const NO_LIST: Record<string, number> = { completeSquare: 0, isPrime: 0 };

export const isBox = (a: Ast): a is Extract<Ast, { k: "list" | "mat" }> => a.k === "list" || a.k === "mat";

/** Whether an argument may be a list or matrix, from how it's written and what its names hold. */
export const boxed = (a: Ast, held: Held): boolean =>
  isBox(a) || (a.k === "sym" ? holds(a.name, held) : has(a, (x) => isBox(x) || (x.k === "sym" && holds(x.name, held)) || (x.k === "call" && listy(x, held as Ctx))));

function holds(name: string, held: Held): boolean {
  const n = RENAME_IN[name] ?? name;
  return !!(held.lists?.has(n) || held.matrices?.has(n) || held.rows?.has(n));
}

/** Whether the entry has anything elementWise() or cellsChecked() would look at, so Giac is asked about its names only then. */
export const hasParts = (a: Ast): boolean =>
  has(a, (x) => ofMatrix(x) || ownCall(x) || (x.k === "call" && (threads(x.f) || x.f in NO_LIST)) || isBox(x) || (x.k === "bin" && (["<", ">", "≤", "≥"].includes(x.op) || x.op in DOTTED || (["*", "/", "^"].includes(x.op) && x.b.k !== "num"))));

/** A function's own definition: its parameters, and the names in it, have their values later. */
export const defines = (a: Ast) => a.k === "define" || (a.k === "bin" && ((a.op === ":=" && a.a.k === "call" && a.a.f !== "index") || (a.op === "→" && a.b.k === "call" && a.b.f !== "index")));

/** nCr({4,5},2) as {nCr(4,2),nCr(5,2)}, a named or worked-out list by its values (in a definition, only one written out). */
export async function elementWise(a: Ast, held: Held, run: Run): Promise<Ast> {
  const later = defines(a);
  if (later) held = {};
  const out = await eachCall(later ? a : await products(a, held, run), async (c, bound) => {
    if (c.f in NO_LIST) {
      const x = c.args[NO_LIST[c.f]!];
      // isPrime({x,2}) is left as it is (eval-held.ts).
      if (x && boxed(x, held) && !(c.f === "isPrime" && namesIn(x).length)) throw new PartError(KIND);
      if (c.f !== "isPrime" || !x || isBox(x)) return c;
      return print(x) === "∞" || print(x) === "undef" || (x.k === "bin" && x.op === "/" && x.a.k === "num" && x.b.k === "num" && Number(x.a.v) % Number(x.b.v)) || (x.k === "num" && !Number.isInteger(Number(x.v))) ? sym("false") : c;
    }
    // The largest of more than two is a list's: max({1,2,3}).
    if ((c.f === "max" || c.f === "min") && c.args.length !== 1 && c.args.length !== 2) throw new PartError(c.args.length ? "Error: Too many arguments" : "Error: Too few arguments");
    // The log of a matrix is a square one's, not each number's.
    if (c.f === "ln" && c.args[0]?.k === "mat" && c.args[0].rows.length !== c.args[0].rows[0]!.length) throw new PartError(KIND);
    if (!threads(c.f) || !c.args.some((x) => boxed(x, held))) return c;
    // max({1,5}) is one number.
    if (c.args.length === 1 && c.f !== "normPdf" && c.f !== "invNorm" && c.f !== "char" && c.f !== "abs" && c.f !== "cot⁻¹") return c;
    const args: Ast[] = [];
    for (const x of c.args) {
      if (isBox(x) || later || !boxed(x, held) || namesIn(x).some((n) => bound.has(n))) {
        args.push(x);
        continue;
      }
      const r = await run(print(x));
      if (!r.ok) throw new PartError(r.error);
      args.push(isBox(r.output) ? r.output : x);
    }
    const lists = args.filter(isBox);
    if (!lists.length) return c;
    if (c.f === "log" && lists.some((l) => l.k === "mat")) throw new PartError(KIND);
    if (!PAIRS.has(c.f)) {
      const first = VALUES[c.f] ?? BOUNDS[c.f]!;
      const places = c.f in BOUNDS && args.length > first + 1 ? [first, first + 1] : [first];
      if (args.some((x, i) => isBox(x) && (x.k === "mat" || !places.includes(i)))) throw new PartError(KIND);
      if (places.some((i) => !isBox(args[i]!))) throw new PartError("Error: Argument error");
    }
    const [head] = lists as [Ast & { k: "list" | "mat" }];
    if (lists.some((l) => l.k !== head.k)) throw new PartError(SIZES);
    const at = (x: Ast, i: number, j: number) => (x.k === "list" ? x.items[i]! : x.k === "mat" ? x.rows[i]![j]! : x);
    if (head.k === "list") {
      if (lists.some((l) => l.k === "list" && l.items.length !== head.items.length)) throw new PartError(SIZES);
      return { k: "list", items: head.items.map((_, i) => ({ ...c, args: args.map((x) => at(x, i, 0)) })) };
    }
    if (lists.some((l) => l.k === "mat" && (l.rows.length !== head.rows.length || l.rows[0]!.length !== head.rows[0]!.length))) throw new PartError(SIZES);
    return { k: "mat", rows: head.rows.map((r, i) => r.map((_, j) => ({ ...c, args: args.map((x) => at(x, i, j)) }))) };
  });
  return compared(out, held, run);
}

const DOTTED: Partial<Record<BinOp, BinOp>> = { ".+": "+", ".-": "-", ".*": "*", "./": "/", ".^": "^" };

/**
 * Products of matrices with one of one row, as the handheld has them and Giac
 * doesn't (it reads [5,6] as a column where that fits): [[1,2][3,4]]·[5,6] and
 * [1,2]^2 are dimension errors, and [[1][2]]·[3,4] is [[3,4][6,8]]. Nothing is
 * divided by a matrix, a list and a matrix don't mix, and x.·y with neither a
 * list nor a matrix is x·y.
 */
async function products(a: Ast, held: Held, run: Run): Promise<Ast> {
  if (a.k === "neg") return { ...a, a: await products(a.a, held, run) };
  if (a.k === "bin" && a.op === "|") return { ...a, a: await products(a.a, held, run) };
  if (a.k !== "bin" || !ARITHMETIC.has(a.op)) return a;
  const [l, r] = [await products(a.a, held, run), await products(a.b, held, run)];
  const kind = (x: Ast): "list" | "mat" | null => {
    if (isBox(x)) return x.k;
    if (x.k === "neg") return kind(x.a);
    if (x.k === "sym") return !holds(x.name, held) ? null : held.lists?.has(RENAME_IN[x.name] ?? x.name) && !held.rows?.has(RENAME_IN[x.name] ?? x.name) ? "list" : "mat";
    return x.k === "bin" && ARITHMETIC.has(x.op) ? (kind(x.a) ?? kind(x.b)) : null;
  };
  const [p, q] = [kind(l), kind(r)];
  const out: Ast = { ...a, a: l, b: r };
  const plain = DOTTED[a.op];
  if (!p && !q) return plain && !has(l, (x) => x.k === "call") && !has(r, (x) => x.k === "call") ? { ...out, op: plain } : out;
  if (p && q && p !== q) throw new PartError(["*", "/", "^"].includes(a.op) ? KIND : SIZES);
  if (a.op === "/" && q === "mat") throw new PartError(KIND);
  const oneRow = (x: Ast): boolean => (x.k === "mat" ? x.rows.length === 1 && x.rows[0]!.length > 1 : x.k === "neg" ? oneRow(x.a) : x.k === "sym" && !!held.rows?.has(RENAME_IN[x.name] ?? x.name));
  // Only a square one has a power.
  for (const x of a.op === "^" ? [l, r] : []) {
    const m = x.k === "sym" && kind(x) === "mat" ? await run(print(x)) : null;
    const of = m?.ok ? m.output : x;
    if (oneRow(x) || (of.k === "mat" && of.rows.length !== of.rows[0]!.length)) throw new PartError(DIMENSION);
  }
  if (a.op !== "*" || p !== "mat" || q !== "mat" || !oneRow(r)) return out;
  const [x, y] = [await run(print(l)), await run(print(r))];
  if (!x.ok || !y.ok || x.output.k !== "mat" || y.output.k !== "mat") return out;
  if (x.output.rows[0]!.length !== 1) throw new PartError(DIMENSION);
  const [column, row] = [x.output.rows.map((c) => unrounded(c[0]!)), y.output.rows[0]!.map(unrounded)];
  return { k: "mat", rows: column.map((c) => row.map((d): Ast => ({ k: "bin", op: "*", a: c, b: d }))) };
}

/** {1,2}≤{1,3} is {true,true}; an order between lists of different sizes, or a list and a number, is false, and so is [1,2]={1,2}. */
async function compared(a: Ast, held: Held, run: Run): Promise<Ast> {
  if (a.k === "bin" && a.op === "=" && isBox(a.a) && isBox(a.b) && a.a.k !== a.b.k) return sym("false");
  if (a.k !== "bin" || !["<", ">", "≤", "≥"].includes(a.op) || (!boxed(a.a, held) && !boxed(a.b, held))) return a;
  const side = async (x: Ast) => {
    if (x.k === "list") return x;
    const r = await run(print(x));
    if (!r.ok) throw new PartError(r.error);
    return r.output;
  };
  const [l, r] = [await side(a.a), await side(a.b)];
  if (l.k === "list" && r.k === "list" && l.items.length === r.items.length) return { k: "list", items: l.items.map((x, i) => ({ ...a, a: x, b: r.items[i]! })) };
  return (l.k === "list" || r.k === "list") && l.k !== "mat" && r.k !== "mat" ? sym("false") : a;
}

/** Whether a value in a list or matrix is itself one, from how it's written and what its names hold. */
function nested(a: Ast, held: Held): boolean {
  if (isBox(a)) return true;
  if (a.k === "sym") return holds(a.name, held);
  if (a.k === "neg") return nested(a.a, held);
  if (a.k === "bin") return ["+", "-", "*", "/", "^"].includes(a.op) && listy(a, held as Ctx);
  if (a.k !== "call") return false;
  // randInt(1,6) is one number, and left("abc",1) text.
  if (a.f === "randInt") return a.args.length > 2;
  if (["left", "right", "mid"].includes(a.f)) return !!a.args[0] && nested(a.args[0], held);
  return listy(a, held as Ctx);
}

/**
 * The entry with what its lists and matrices hold checked: a list or matrix in
 * one is refused, but for a list of lists all as long as each other, which is
 * a matrix. An = with nothing left to vary is true or false there, unless it's
 * in a command's argument, where it may be an equation to solve.
 */
export async function cellsChecked(a: Ast, held: Held, run: Run): Promise<Ast> {
  if (defines(a)) return a;
  mapAst(a, (x) => {
    if (x.k === "mat" && x.rows.some((r) => r.some((c) => nested(c, held)))) throw new PartError(KIND);
    if (x.k === "list" && x.items.some((c) => nested(c, held))) {
      const sizes = x.items.map((c) => (c.k === "list" ? c.items.length : -1));
      if (sizes.some((n) => n < 1 || n !== sizes[0])) throw new PartError(KIND);
    }
    return x;
  });
  const decided = async (x: Ast): Promise<Ast> => {
    if (x.k !== "bin" || x.op !== "=") return x;
    const r = await run(print(x));
    return r.ok && r.output.k === "sym" && ["true", "false"].includes(r.output.name) ? r.output : x;
  };
  if (a.k === "bin" && a.op === "→") return { ...a, a: await cellsChecked(a.a, held, run) };
  if (a.k === "bin" && a.op === ":=") return { ...a, b: await cellsChecked(a.b, held, run) };
  if (a.k === "list" && a.items.some((x) => x.k === "bin" && x.op === "=")) return { ...a, items: await Promise.all(a.items.map(decided)) };
  if (a.k === "mat" && a.rows.some((r) => r.some((x) => x.k === "bin" && x.op === "="))) return { ...a, rows: await Promise.all(a.rows.map((r) => Promise.all(r.map(decided)))) };
  return a;
}

/** Commands that put values together by adding and multiplying them, which Giac leaves unfinished: dotP([x,1],[x,2]) is x·x+2. */
const COMBINES = new Set("seq cumulativeSum ΔList crossP dotP mean".split(" "));
const ARITHMETIC = new Set(["+", "-", "*", "/", "^", ".+", ".-", ".*", "./", ".^"]);

/** Whether an entry's answer has its values worked out one by one (cellsWorked): a list or matrix from arithmetic, or what one of COMBINES gives. */
export function worksCells(a: Ast, answer: Ast): boolean {
  if (a.k === "bin" && a.op === "|") return worksCells(a.a, answer);
  if (a.k === "call") return COMBINES.has(a.f);
  return isBox(answer) && (isBox(a) || a.k === "neg" || (a.k === "bin" && ARITHMETIC.has(a.op)));
}

/** Whether a value could still come to something shorter: not a number, a name, a fraction of whole numbers or text. */
function unfinished(a: Ast): boolean {
  if (a.k === "neg") return unfinished(a.a);
  if (a.k === "bin" && a.op === "/" && a.a.k === "num" && a.b.k === "num") return false;
  return a.k === "bin" && ARITHMETIC.has(a.op) && !has(a, (x) => isBox(x) || x.k === "str" || (x.k === "sym" && /^_|^undef$/.test(x.name)) || (x.k === "bin" && !ARITHMETIC.has(x.op)));
}

/** A list or matrix with each value as the handheld works it out on its own: Giac leaves {x}·x² as {x·x²} and {π/6}·180/π as {30·π/π}. */
export async function cellsWorked(a: Ast, run: Run): Promise<Ast> {
  const cells = a.k === "list" ? a.items : a.k === "mat" ? a.rows.flat() : [a];
  if (cells.length > 100 || !cells.some(unfinished)) return a;
  const done = new Map<string, Ast>();
  for (const x of cells) {
    const text = print(unrounded(x));
    if (!unfinished(x) || done.has(text)) continue;
    const r = await run(text);
    done.set(text, r.ok && !isBox(r.output) ? r.output : x);
  }
  const worked = (x: Ast) => done.get(print(unrounded(x))) ?? x;
  if (a.k === "list") return { ...a, items: a.items.map(worked) };
  return a.k === "mat" ? { ...a, rows: a.rows.map((r) => r.map(worked)) } : worked(a);
}
