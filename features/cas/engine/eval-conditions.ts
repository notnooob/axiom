// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Conditions kept in a variable, and those joined by and, or, xor and not
 * (each checked on a real CX II CAS).
 *
 * x=1 and y=2→w keeps the condition, and so do solve(x^2=1,x)→s and
 * [solve(x=1,x),2]→m: wherever the name is used after, the condition stands in
 * its place, worked out with what its names hold by then. Giac would work it
 * out as it's stored (x=1 is false to it) and hand back that, so it's stored
 * unevaluated, w:='(x=1) and (y=2)', and an entry that names it has the
 * condition put in before Giac sees it. A function that is a condition, or
 * that names one, is put in as it was typed in the same way.
 */
import { isCommand, mapAst, parse, type Ast } from "../math/ast";
import { print } from "../math/print";
import { chain, eachRelation, holdsCondition, isCondition, isName as isBare, isRelation, isTruth, MIRROR, number, plainJoins, simplified, terms, type Relation } from "./conditions";
import { definedPair, parsedSource } from "./eval-source";
import { format, unrounded } from "./format";
import { keyOf, putInto, rewritten, written, type Written } from "./joined";
import type { EvalResult } from "./evaluate";
import { PartError } from "./eval-parts";
import { decodeSource, sourceVar } from "./program";
import { giacName } from "./translate";
import { onCondition } from "./truth";

type Giac = (cmd: string) => Promise<string>;
type Run = (text: string) => Promise<EvalResult>;

const JOINS = new Set(["and", "or", "xor", "nand", "nor", "⇒", "⇔"]);

/** A name on its own in a term, as terms() gives it. */
const isHeld = (a: Ast): boolean => isBare(a);

const CONSTANTS = new Set(["i", "π", "ℯ", "true", "false", "undef", "ans", "Ans"]);
const isName = (n: string) => /^\p{L}[\p{L}\p{N}_]*$/u.test(n) && !CONSTANTS.has(n);

function names(a: Ast): Set<string> {
  const out = new Set<string>();
  mapAst(a, (x) => {
    if (x.k === "sym" && isName(x.name)) out.add(x.name);
    return x;
  });
  return out;
}

/** piecewise(2,x=1,3,x≠1) as piecewise(2,x=1,3): the last piece is what's left. */
function otherwise(a: Ast): Ast {
  if (a.k !== "call" || a.f !== "piecewise" || a.args.length !== 4) return a;
  const [, c, , d] = a.args as [Ast, Ast, Ast, Ast];
  const rest = simplified({ k: "not", a: c });
  return rest && print(rest) === print(simplified(d) ?? d) ? { ...a, args: a.args.slice(0, 3) } : a;
}

/** What each of these names keeps that is or holds a condition; row(n) is the mark of a matrix of one row. */
async function kept(of: Iterable<string>, giac: Giac, row: (name: string) => string): Promise<Map<string, Ast>> {
  const out = new Map<string, Ast>();
  const list = [...of];
  if (!list.length) return out;
  // true is a whole number to Giac, type and all.
  const type = (n: string) => `ifte(type(${n})==DOM_INT,ifte(string(${n})=="true",yes,ifte(string(${n})=="false",no,0)),type(${n}))`;
  const types = (await giac(`[${list.map((n) => type(giacName(n))).join(",")}]`)).replace(/^\s*(list)?\[|\]\s*$/g, "").split(",").map((t) => t.trim());
  for (const [k, n] of list.entries()) {
    if (types[k] === "yes" || types[k] === "no") out.set(n, { k: "sym", name: types[k] === "yes" ? "true" : "false" });
    if (types[k] !== "expression" && types[k] !== "vector") continue;
    // In a list: a number on its own comes with its decimal, sqrt(2)=1.41421356237.
    const read = async () => (await giac(`[${giacName(n)}]`)).trim().replace(/^(?:list)?\[|\]$/g, "");
    let raw = await read();
    if (!/[=<>≠]|\b(true|false)\b/.test(raw)) continue;
    // With a decimal in it, again with every digit the handheld keeps.
    if (/\d\.\d/.test(raw)) {
      await giac("Digits:=14");
      raw = await read();
      await giac("Digits:=12");
    }
    try {
      // A stored ≠ comes back as <>.
      const value = format(raw.replace(/<>|!=/g, "≠"), { hint: "bool", digits: 14, listify: !raw.startsWith("[[") && (await giac(`${row(giacName(n))}==1`)).trim() !== "true" });
      if ((holdsCondition(value) || /\b(true|false)\b/.test(raw)) && !names(value).has(n)) out.set(n, mapAst(value, otherwise));
    } catch {
      // Not one that can be read: left to Giac.
    }
  }
  return out;
}

/** An entry with each condition kept in a variable in its name's place; own: the names that are only a variable in it (the x of solve(…,x)). */
export async function withConditions(a: Ast, giac: Giac, own: Set<string>, row: (name: string) => string): Promise<Ast> {
  const pair = definedPair(a);
  // A function's names are looked up when it's called.
  if (pair?.[0].k === "call" && pair[0].f !== "index") return a;
  const body = pair ? pair[1] : a;
  const free = names(body);
  for (const n of own) free.delete(n);
  // The student's one-line functions, as typed: one that is a condition, or names one.
  const calls = new Map<string, { params: string[]; body: Ast }>();
  const fs = new Set<string>();
  mapAst(body, (x) => {
    if (x.k === "call" && x.f !== "index" && isName(x.f) && !isCommand(x.f)) fs.add(x.f);
    return x;
  });
  for (const f of fs) {
    const s = parsedSource(decodeSource(await giac(sourceVar(f))));
    if (!s) continue;
    calls.set(f, s);
    for (const n of names(s.body)) if (!s.params.includes(n)) free.add(n);
  }
  const found = await kept(free, giac, row);
  const put = (x: Ast, given?: Map<string, Ast>) => mapAst(x, (y) => (y.k === "sym" && (given?.get(y.name) ?? (own.has(y.name) ? undefined : found.get(y.name)))) || y);
  const givenTruth = new Set<string>();
  mapAst(body, (x) => {
    if (x.k === "call" && x.args.some(isTruth)) givenTruth.add(x.f);
    return x;
  });
  for (const [f, s] of calls) if (!givenTruth.has(f) && !isCondition(s.body) && !mayHold(s.body, SOLVED) && !onCondition(s.body) && ![...names(s.body)].some((n) => found.has(n) && !s.params.includes(n))) calls.delete(f);
  if (!found.size && !calls.size && !(pair ?? [a]).some((x) => holdsItem(x))) return a;
  const out = mapAst(put(body), (x) => {
    const s = x.k === "call" ? calls.get(x.f) : undefined;
    if (!s || x.k !== "call" || x.args.length !== s.params.length) return x;
    // seq(g(k),k,1,3), where g solves: Giac works it out for each k.
    if (!isCondition(s.body) && x.args.some((y) => [...names(y)].some((n) => own.has(n)))) return x;
    const rooted = new Set<string>();
    mapAst(s.body, (y) => {
      if (y.k === "call" && ROOTS.has(y.f) && y.args[1]?.k === "sym") rooted.add(y.args[1].name);
      return y;
    });
    return put(s.body, new Map(s.params.map((p, i): [string, Ast] => [p, x.args[i]!]).filter(([p, v]) => v.k === "sym" || !rooted.has(p))));
  });
  // An item of one that holds a condition: Giac would work the whole of it out.
  const picked = mapAst(out, (x) => (x.k === "call" && x.f === "index" ? (itemOf(x) ?? x) : x));
  if (!pair) return picked;
  return a.k === "define" ? { ...a, rhs: picked } : a.k === "bin" && a.op === "→" ? { ...a, a: picked } : { ...(a as Extract<Ast, { k: "bin" }>), b: picked };
}

/**
 * A function that answers with cSolve(…,x) for its own x, given a number:
 * the handheld solves for x and then asks whether the number is a solution, so
 * g(2) of g(x)=cSolve(x^2=4,x) is true and g(3) false, where solve is an error.
 */
export async function complexSolves(a: Ast, giac: Giac, run: Run): Promise<Ast> {
  const calls: Extract<Ast, { k: "call" }>[] = [];
  mapAst(definedPair(a)?.[0].k === "call" ? { k: "num", v: "0" } : a, (x) => {
    if (x.k === "call" && x.f !== "index" && isName(x.f) && !isCommand(x.f) && x.args.some((y) => !names(y).size)) calls.push(x);
    return x;
  });
  const now = new Map<string, Ast>();
  for (const c of calls) {
    const s = parsedSource(decodeSource(await giac(sourceVar(c.f))));
    if (!s || s.params.length !== c.args.length) continue;
    const at = (x: Ast | undefined) => (x?.k === "sym" ? s.params.indexOf(x.name) : -1);
    const put = (x: Ast, but = -1) => mapAst(x, (y) => (at(y) >= 0 && at(y) !== but ? c.args[at(y)]! : y));
    const solves: { x: Ast; to: Ast }[] = [];
    mapAst(s.body, (x) => {
      if (x.k === "call" && x.f === "cSolve") for (const v of x.args[1]?.k === "list" ? x.args[1].items.slice(0, 1) : x.args.slice(1, 2)) if (at(v) >= 0 && !names(c.args[at(v)]!).size) solves.push({ x, to: v });
      return x;
    });
    if (!solves.length) continue;
    const found = new Map<string, Ast>();
    for (const { x, to } of solves) {
      const r = await run(print(put(x, at(to))));
      if (!r.ok) continue;
      const tested = await run(print(put(r.output)));
      if (tested.ok) found.set(print(x), tested.output);
    }
    if (found.size) now.set(print(c), put(mapAst(s.body, (x) => found.get(print(x)) ?? x)));
  }
  return now.size ? mapAst(a, (x) => (x.k === "call" ? now.get(print(x)) ?? x : x)) : a;
}

/** l[1] or m[1,2] of a list or matrix written out, with a condition in it: the item. */
function itemOf(a: Extract<Ast, { k: "call" }>): Ast | null {
  const [box, ...at] = a.args;
  if (!box || (box.k !== "list" && box.k !== "mat") || !mayHold(box) || !at.every((x) => x.k === "num" && /^\d+$/.test(x.v))) return null;
  const [i, j] = at.map((x) => Number((x as { v: string }).v) - 1);
  if (box.k === "list") return at.length === 1 ? (box.items[i!] ?? null) : null;
  return at.length === 2 ? (box.rows[i!]?.[j!] ?? null) : null;
}
const holdsItem = (a: Ast): boolean => {
  let found = false;
  mapAst(a, (x) => {
    if (x.k === "call" && x.f === "index" && itemOf(x)) found = true;
    return x;
  });
  return found;
};

/** Commands that answer with a list of roots, in order: g(2) of g(x)=zeros(x^2-4,x) is all of them, x being its own. */
const ROOTS = new Set(["zeros", "cZeros", "polyRoots", "cPolyRoots"]);
/** Commands whose answer can be a condition, or is worked out for what the function is given. */
const SOLVED = new Set(["solve", "cSolve", "deSolve", "fMin", "fMax", "domain", ...ROOTS]);
const ANSWERS = new Set([...SOLVED, "when", "piecewise"]);
/** Commands that rewrite what they're given. */
const REWRITES = new Set(["approx", "factor", "cFactor", "expand", "comDenom", "propFrac"]);

/** Whether what's stored could be a condition, or hold one, from how it's written; of: the commands that count. */
export function mayHold(a: Ast, of = ANSWERS): boolean {
  const within = (x: Ast) => mayHold(x, of);
  switch (a.k) {
    case "bin":
      return isRelation(a) || JOINS.has(a.op) || (a.op === "|" ? within(a.a) : within(a.a) || within(a.b));
    case "not":
      return true;
    case "neg":
    case "post":
      return within(a.a);
    case "list":
      return a.items.some(within);
    case "mat":
      return a.rows.some((r) => r.some(within));
    case "call":
      return of.has(a.f) || (REWRITES.has(a.f) && !!a.args[0] && within(a.args[0]));
    default:
      return false;
  }
}

/** Whether a function's line returns or keeps a condition, or the answer of a solve for a name of its own. */
export function lineHolds(line: string, params: string[]): boolean {
  try {
    const value = /^\s*Return\s+([\s\S]+)$/i.exec(line)?.[1];
    const from = value === undefined ? definedPair(parse(line))?.[1] : parse(value);
    if (!from || !mayHold(from, SOLVED)) return false;
    let forParam = false;
    mapAst(from, (x) => {
      if (x.k === "call" && SOLVED.has(x.f) && x.args.slice(1).some((y) => [...names(y)].some((n) => params.includes(n)))) forParam = true;
      return x;
    });
    return !forParam;
  } catch {
    return false;
  }
}

/** What a store or Define of a name keeps where that's a condition or holds one (value: at full precision), or true or false; null for any other entry. */
export async function conditionStored(a: Ast, run: Run): Promise<{ name: string; shown: Ast; value: Ast; warning?: Extract<EvalResult, { ok: true }>["warning"] } | null> {
  const [to, from] = definedPair(a) ?? [];
  if (to?.k !== "sym" || !from || !mayHold(from)) return null;
  const r = await run(print(from));
  if (!r.ok) return null;
  if (!isTruth(r.output) && (!holdsCondition(r.output) || names(r.output).has(to.name))) return null;
  return { name: to.name, shown: r.output, value: unrounded(r.output), warning: r.warning };
}

/** What and, or and the rest can never join. */
const neither = (x: Ast) => x.k === "str" || (x.k === "sym" && x.name === "undef");
const WHOLES = "Error: Argument must be true, false or a whole number";

/**
 * Whole numbers, and lists and matrices of them or of true and false, joined
 * by and, or, xor, nand, nor, ⇒, ⇔ and not: the numbers bit by bit, a list or
 * matrix element by element. A number with a list stays, the number first, as
 * the handheld leaves it (3 and {1,2}). null for any other entry.
 */
export async function bitwise(a: Ast, run: Run): Promise<Ast | null> {
  const joins = plainJoins(a, true);
  const inner = (x: Ast): boolean => x.k === "not" || (x.k === "bin" && JOINS.has(x.op));
  if (!inner(joins)) return null;
  const whole = (x: Ast): bigint | null => (x.k === "num" && /^-?\d+$/.test(x.v) ? BigInt(x.v) : x.k === "neg" && x.a.k === "num" && /^\d+$/.test(x.a.v) ? -BigInt(x.a.v) : null);
  const number = (n: bigint): Ast => {
    const v = BigInt.asIntN(64, n);
    return v < 0n ? { k: "neg", a: { k: "num", v: String(-v) } } : { k: "num", v: String(v) };
  };
  const truth = (x: Ast) => (isTruth(x) ? x.name === "true" : null);
  const bool = (v: boolean): Ast => ({ k: "sym", name: String(v) });
  const box = (x: Ast) => x.k === "list" || x.k === "mat";
  /** Each element of a box, or of two the same size; undefined for one that can't be. */
  const each = (x: Ast, y: Ast | null, f: (p: Ast, q: Ast) => Ast | null): Ast | null => {
    const rows = (z: Ast) => (z.k === "list" ? [z.items] : z.k === "mat" ? z.rows : []);
    const [p, q] = [rows(x), rows(y ?? x)];
    if (y && (x.k !== y.k || p.length !== q.length || p.some((r, i) => r.length !== q[i]!.length))) throw new PartError("Error: Sizes do not match");
    const out = p.map((r, i) => r.map((z, j) => f(z, q[i]![j]!)));
    if (out.some((r) => r.includes(null))) return null;
    return x.k === "list" ? { k: "list", items: out[0] as Ast[] } : { k: "mat", rows: out as Ast[][] };
  };
  let numbers = false;
  const join = (op: string, x: Ast, y: Ast): Ast | null => {
    if (box(x) && box(y)) return each(x, y, (p, q) => join(op, p, q));
    if (box(x) !== box(y)) return op === "xor" ? null : box(x) ? { k: "bin", op: op as "and", a: y, b: x } : { k: "bin", op: op as "and", a: x, b: y };
    const [p, q] = [whole(x), whole(y)];
    if (p !== null && q !== null) return number(op === "and" ? p & q : op === "or" ? p | q : p ^ q);
    const [s, t] = [truth(x), truth(y)];
    if (s !== null && t !== null) return bool(op === "and" ? s && t : op === "or" ? s || t : s !== t);
    if (p !== null || q !== null) throw new PartError(WHOLES);
    return null;
  };
  const flip = (x: Ast): Ast | null => {
    if (box(x)) return each(x, null, flip);
    const n = whole(x);
    const s = truth(x);
    return n !== null ? number(~n) : s !== null ? bool(!s) : null;
  };
  const go = async (x: Ast): Promise<Ast | null> => {
    if (x.k === "not") {
      const v = await go(x.a);
      return v && flip(v);
    }
    if (inner(x) && x.k === "bin") {
      const p = await go(x.a);
      const q = p && (await go(x.b));
      return p && q && join(x.op, p, q);
    }
    // A test, x>1, is what the rest of this file is for.
    if (isTruth(x)) return x;
    if (neither(x)) throw new PartError(WHOLES);
    if (isRelation(x)) return null;
    if (whole(x) !== null) numbers = true;
    const r = whole(x) !== null ? null : await run(print(x));
    if (r && !r.ok) return null;
    const v = r?.ok ? r.output : x;
    if (whole(v) !== null || box(v)) numbers = true;
    return v;
  };
  const out = await go(joins);
  return numbers ? out : null;
}

/**
 * A relation solved as the handheld solves it once it's joined to another: one
 * with a name on one side alone, times a number and with one added (2·x+1<y is
 * x<(y−1)/2), or an equation of a power of a number, a logarithm or a number
 * over the name's (2^x=8 is x=3). null for any other, which it leaves: x^2=4,
 * a·x=4 and x+y=3.
 */
async function isolated(r: Relation, run: Run): Promise<Ast | null> {
  const [left, right] = [names(r.a), names(r.b)];
  if (r.a.k === "sym" && left.size && !right.has(r.a.name)) return null;
  const all = new Set([...left, ...right]);
  const x = left.size === 1 && !right.size ? [...left][0]! : left.size === 1 && !right.has([...left][0]!) ? [...left][0]! : all.size === 1 ? [...all][0]! : null;
  if (!x) return null;
  const name: Ast = { k: "sym", name: x };
  const value = async (t: Ast) => {
    const v = await run(print(t));
    return v.ok ? v.output : null;
  };
  const minus = (a: Ast, b: Ast): Ast => ({ k: "bin", op: "-", a, b });
  const over = (a: Ast, b: Ast): Ast => ({ k: "bin", op: "/", a, b });
  const at0 = (a: Ast) => mapAst(a, (y) => (y.k === "sym" && y.name === x ? ({ k: "num", v: "0" } as Ast) : y));
  const own = right.has(x) ? minus(r.a, r.b) : r.a;
  const rest: Ast = right.has(x) ? { k: "num", v: "0" } : r.b;
  const times = await value({ k: "call", f: "expand", args: [over({ k: "call", f: "expand", args: [minus(own, at0(own))] }, name)] });
  const by = times && number(times);
  if (by) {
    const to = await value(over(minus(rest, at0(own)), times));
    return to && { ...r, op: by > 0 ? r.op : MIRROR[r.op]!, a: name, b: to };
  }
  // x^2−4=0 is x^2=4: a number added goes to the other side all the same.
  if (all.size === 1 && !right.size && r.a.k === "bin" && ["+", "-"].includes(r.a.op) && [r.a.a, r.a.b].some((y) => number(y) !== null)) {
    const [a, b] = [await value(minus(r.a, at0(r.a))), await value(minus(r.b, at0(r.a)))];
    return a && b && { ...r, a, b };
  }
  const isLog = (y: Ast) => y.k === "call" && (y.f === "ln" || y.f === "log");
  const inverse = isLog(r.a) || (r.a.k === "bin" && (((r.a.op === "^" || r.a.op === "/") && number(r.a.a) !== null) || (r.a.op === "/" && isLog(r.a.a) && number(r.a.b) !== null)));
  if (all.size > 1 || !inverse || (r.op !== "=" && r.op !== "≠")) return null;
  const found = await value({ k: "call", f: "solve", args: [{ ...r, op: "=" }, name] });
  if (found && isTruth(found)) return found.name === "false" ? { k: "sym", name: String(r.op === "≠") } : null;
  return found && isRelation(found) && found.op === "=" && number(found.b) !== null ? { ...found, op: r.op } : null;
}

/** What a name is equal to in a term, x=2 or y=2·x, put in the term's other relations, each worked out again: x=2 and y=x+1 is x=2 and y=3. */
async function putIn(term: Ast[], between: Map<string, Written>, work: (x: Ast) => Promise<Ast | null>): Promise<Ast[] | null> {
  const out = [...term];
  for (let i = 0; i < out.length; i++) {
    const e = out[i]!;
    if (!isRelation(e) || isHeld(e) || e.op !== "=" || e.a.k !== "sym" || names(e.b).has(e.a.name)) continue;
    const name = e.a.name;
    for (let j = 0; j < out.length; j++) {
      const r = out[j]!;
      // x=1 and x>0 are two tests of one name, which joining them is for.
      if (j === i || !isRelation(r) || isHeld(r) || !names(r).has(name) || (number(e.b) !== null && r.a.k === "sym" && number(r.b) !== null)) continue;
      const w = between.get(keyOf(r));
      const now = (w && putInto(w, name, e.b)) ?? (await work(mapAst(r, (y) => (y.k === "sym" && y.name === name ? e.b : y))));
      if (!now) return null;
      out[j] = now;
    }
  }
  return out;
}

const inequality = (a: Ast) => isRelation(a) && a.op !== "=";
const conjuncts = (a: Ast): Ast[] => (a.k === "bin" && a.op === "and" ? [...conjuncts(a.a), ...conjuncts(a.b)] : [a]);
const and = (list: Ast[]): Ast => list.reduce((a, b) => ({ k: "bin", op: "and", a, b }));

/** A joined condition with each relation in it solved, and what a name is equal to put in the others. */
async function settled(a: Ast, run: Run, between: Map<string, Written>): Promise<Ast> {
  const solved = async (x: Ast): Promise<Ast> => {
    if (!isRelation(x) || isHeld(x)) return x;
    const w = written(x);
    if (!w) return (await isolated(x, run)) ?? x;
    const to = w.alone ?? w.shown;
    between.set(keyOf(to), w);
    return to;
  };
  const each = (await eachRelation(a, solved)) ?? a;
  const list = terms(each);
  if (!list || !list.some((t) => t.some((e) => isRelation(e) && !isHeld(e) && e.op === "=" && e.a.k === "sym" && t.some((r) => r !== e && !isHeld(r) && names(r).has((e.a as { name: string }).name))))) return each;
  const out: Ast[] = [];
  for (const t of list) {
    const now = await putIn(t, between, async (x) => {
      const r = await run(print(x));
      return r.ok && (isTruth(r.output) || isRelation(r.output)) ? solved(r.output) : null;
    });
    out.push(and((now ?? t).map((x) => (isBare(x) ? (x.op === "=" ? x.a : { k: "not", a: x.a }) : x))));
  }
  return out.length ? out.reduce((p, q) => ({ k: "bin", op: "or", a: p, b: q })) : { k: "sym", name: "false" };
}

/**
 * One relation with a limit after its |, 2·x=4|x>1: the handheld keeps both,
 * 2·x=4 and x>1, unless the limit settles it: 2·x>4|x<1 is false, x^2>4|x>5
 * is true, and so is 2·x=4|x>3 false, having no solution there. It looks for
 * none in ℯ^(x)=2 or sin(x)=1/2, nor where another name is in it.
 */
async function limited(r: Relation, work: (x: Ast) => Promise<Ast | null>, given: Ast[], run: Run, direct: () => Promise<EvalResult>): Promise<Ast | null> {
  const sure = await direct();
  // |x|=2|x>0 is x=2.
  if (sure.ok && (isTruth(sure.output) || (isRelation(sure.output) && sure.output.op === "=" && sure.output.a.k === "sym" && number(sure.output.b) !== null))) return sure.output;
  const own = await work(r);
  if (!own || !isRelation(own) || own.op === "≠") return own;
  const [x, ...more] = names(own);
  if (!x || more.length) return own;
  // x+1>4 is x>3.
  if (own.op !== "=" && own.a.k === "bin" && ["+", "-"].includes(own.a.op) && own.a.a.k === "sym" && number(own.a.b) !== null && number(own.b) !== null) return (await isolated(own, run)) ?? own;
  let algebraic = true;
  mapAst(own, (y) => {
    if ((y.k === "call" && y.f !== "√") || (y.k === "bin" && y.op === "^" && number(y.b) === null)) algebraic = false;
    return y;
  });
  if (!algebraic) return own;
  const found = await run(print({ k: "bin", op: "|", a: { k: "call", f: "solve", args: [own, { k: "sym", name: x }] }, b: and(given) }));
  return found.ok && isTruth(found.output) && found.output.name === "false" ? found.output : own;
}

/**
 * Relations joined by and, or, xor and not, each worked out on its own and
 * joined as the handheld does (conditions.ts), with what a | adds: x=1 and
 * y=2|x=1 is y=2, and x>1|x<5 is 1<x<5. null leaves the entry to the usual path.
 * direct: the entry worked out without this.
 */
export async function conditionEntry(a: Ast, run: Run, direct: () => Promise<EvalResult>): Promise<EvalResult | null> {
  const [lhs, given] = a.k === "bin" && a.op === "|" ? [a.a, conjuncts(a.b)] : [a, []];
  const alone = isRelation(lhs) && !chain(lhs);
  if (!isCondition(lhs) && !(lhs.k === "not" || (lhs.k === "bin" && JOINS.has(lhs.op)))) return null;
  if (given.some((c) => !isRelation(c))) return null;
  // x>0 after the | joins the answer; x=1 is put in.
  const limits = given.filter(inequality);
  const values = given.filter((c) => !inequality(c));
  // One relation without a limit is worked out as any entry is.
  const plain = (x: Ast) => isRelation(x) && (x.a.k === "sym" || x.b.k === "sym");
  if (alone && !limits.length) return null;
  const work = (conditions: Ast[]) => async (x: Ast): Promise<Ast | null> => {
    const name = x.k === "sym";
    if (isTruth(x)) return x;
    if (neither(x)) throw new PartError(WHOLES);
    // 5 nand 3.5 has nothing smaller to work out: refused as any entry is.
    if (x === lhs && !isRelation(x)) return null;
    const r = await run(print(conditions.length ? { k: "bin", op: "|", a: x, b: and(conditions) } : x));
    return r.ok && (isTruth(r.output) || isCondition(r.output) || (name && r.output.k === "sym")) ? r.output : null;
  };
  // 2·x=y stays with one after the |, and is x=y/2 joined to one.
  const one = alone && lhs.a.k !== "sym" && !(lhs.b.k === "sym" && number(lhs.a) !== null);
  const own = one ? await limited(lhs, work(values), given, run, direct) : await eachRelation(lhs, (x) => work(plain(x) ? values : given)(x));
  const with_ = own && limits.length ? await eachRelation(and(limits), work(values)) : null;
  const all: Ast | null = limits.length ? own && with_ && { k: "bin", op: "and", a: own, b: with_ } : own;
  const between = new Map<string, Written>();
  const joined = all && !one && (limits.length || !isRelation(lhs) || chain(lhs)) ? await settled(all, run, between) : all;
  const simple = joined && simplified(joined);
  const output = simple && rewritten(simple, between);
  return output && { ok: true, input: a, output, outputText: print(output) };
}

