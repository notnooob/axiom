// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Conditions joined by and, or, xor and not, written as the handheld answers
 * them (checked on a real CX II CAS): x>1 and x<5 is 1<x<5, x=1 and x=2 is
 * false, x=1 or x>0 is x>0, and not (x=1 and y=2) is x≠1 or y≠2. Giac decides
 * most of these as it reads them, x=1 being false to it while x has no value.
 *
 * The condition is multiplied out into terms joined by or, each made of tests
 * joined by and. A name's tests against numbers are the pieces of the number
 * line they leave (each number, and each gap between two), so joining them is
 * joining those; any other test, x>a, is one against its own right side.
 */
import { mapAst, sym, type Ast, type BinOp } from "../math/ast";
import { print } from "../math/print";
import { numericValue, unrounded } from "./format";

type Bin = Extract<Ast, { k: "bin" }>;

export type Relation = Bin & { op: "=" | "≠" | "<" | ">" | "≤" | "≥" };

const NOT: Record<string, BinOp> = { "=": "≠", "≠": "=", "<": "≥", "≥": "<", ">": "≤", "≤": ">" };
/** The same relation read from the other side: x<2 is 2>x. */
export const MIRROR: Record<string, BinOp> = { "=": "=", "≠": "≠", "<": ">", ">": "<", "≤": "≥", "≥": "≤" };
/** Whether a relation holds below its right side, at it and above it. */
const HOLDS: Record<string, [boolean, boolean, boolean]> = {
  "=": [false, true, false], "≠": [true, false, true], "<": [true, false, false], "≤": [true, true, false], ">": [false, false, true], "≥": [false, true, true],
};

export const isRelation = (a: Ast): a is Relation => a.k === "bin" && a.op in NOT;
export const isTruth = (a: Ast): a is Extract<Ast, { k: "sym" }> & { name: "true" | "false" } => a.k === "sym" && (a.name === "true" || a.name === "false");
const isJoin = (a: Ast): a is Bin & { op: "and" | "or" | "xor" } => a.k === "bin" && (a.op === "and" || a.op === "or" || a.op === "xor");
/** Whether an answer is a condition: relations, joined or not. */
export const isCondition = (a: Ast): boolean => isRelation(a) || (isJoin(a) && isCondition(a.a) && isCondition(a.b)) || (a.k === "not" && isCondition(a.a));

const isWhole = (a: Ast): boolean => (a.k === "num" ? /^-?\d+$/.test(a.v) : a.k === "neg" && isWhole(a.a));
/**
 * nand, nor, ⇒ and ⇔ as the and, or, xor and not they stand for, which is
 * also how the handheld answers them: x>1⇒y<5 is x≤1 or y<5. One with a whole
 * number, which works on its bits (5 nand 3 is −2), is left for `bits` to say.
 */
export const plainJoins = (a: Ast, bits = false): Ast =>
  mapAst(a, (x) => {
    if (x.k !== "bin" || (!bits && (isWhole(x.a) || isWhole(x.b)))) return x;
    const not = (y: Ast): Ast => (isRelation(y) && !chain(y) ? { ...y, op: NOT[y.op]! } : { k: "not", a: y });
    switch (x.op) {
      case "nand":
        return { ...x, op: "or", a: not(x.a), b: not(x.b) };
      case "nor":
        return { ...x, op: "and", a: not(x.a), b: not(x.b) };
      case "⇒":
        return { ...x, op: "or", a: not(x.a) };
      case "⇔":
        return { ...x, op: "xor", b: not(x.b) };
      default:
        return x;
    }
  });

/** 1<x<5 as its two relations, or null for any other. */
export function chain(a: Ast): [Ast, Ast] | null {
  if (!isRelation(a) || !isRelation(a.a) || a.op === "=" || a.op === "≠" || a.a.op === "=" || a.a.op === "≠") return null;
  return [a.a, { ...a, a: a.a.b }];
}

/** A condition with each relation in it, and anything that isn't one, given by `f`; null once `f` gives null. */
export async function eachRelation(a: Ast, f: (x: Ast) => Promise<Ast | null>): Promise<Ast | null> {
  const two = chain(a);
  if (two) return eachRelation({ k: "bin", op: "and", a: two[0], b: two[1] }, f);
  if (a.k === "not") {
    const x = await eachRelation(a.a, f);
    return x && { ...a, a: x };
  }
  if (!isJoin(a)) return f(a);
  const x = await eachRelation(a.a, f);
  const y = x && (await eachRelation(a.b, f));
  return x && y && { ...a, a: x, b: y };
}

/** One subject's tests in a term: which pieces of its line they leave. */
type Tests = { of: Ast; line: Line; on: boolean[] };
/** What a subject is compared with, in order; numbers for a name's own, one right side for any other. */
type Line = { key: string; at: { x: Ast; n: number }[]; numbers: boolean };
type Term = Tests[];

const LIMIT = 24;

/** What a name on its own is compared with: a is a=true, though it's written a, and not a for a≠true. */
const HELD: Ast = { k: "sym", name: "true" };
export const isName = (a: Ast): a is Relation => isRelation(a) && a.b === HELD;

/** The terms of a condition, each a list of relations; null for something that isn't a condition, or too many. */
export function terms(a: Ast, not = false): Bin[][] | null {
  if (isTruth(a)) return (a.name === "true") !== not ? [[]] : [];
  if (a.k === "not") return terms(a.a, !not);
  const two = chain(a);
  if (two) return terms({ k: "bin", op: "and", a: two[0], b: two[1] }, not);
  if (isRelation(a)) return [[not ? { ...a, op: NOT[a.op]! } : a]];
  if (a.k === "sym") return [[{ k: "bin", op: not ? "≠" : "=", a, b: HELD }]];
  if (!isJoin(a)) return null;
  if (a.op === "xor") {
    // x=1 xor y=2 is x≠1 and y=2 or x=1 and y≠2, but x>1 xor y=2 has x>1 first.
    const [no, yes] = [{ k: "not", a: a.a } as Ast, { k: "not", a: a.b } as Ast];
    const one: Ast = { k: "bin", op: "and", a: a.a, b: not ? a.b : yes };
    const other: Ast = { k: "bin", op: "and", a: no, b: not ? yes : a.b };
    const first = (isRelation(a.a) && a.a.op === "=") || a.a.k === "sym";
    return terms({ k: "bin", op: "or", a: first ? other : one, b: first ? one : other });
  }
  const [l, r] = [terms(a.a, not), terms(a.b, not)];
  if (!l || !r) return null;
  const all = (a.op === "and") !== not ? l.flatMap((x) => r.map((y) => [...x, ...y])) : [...l, ...r];
  return all.length > LIMIT ? null : all;
}

/** Equations joined by or, xor or not as the ones joined by and that each make it true: (x=1 or x=2) and y=3 is x=1 and y=3, or x=2 and y=3. null where there's nothing to take apart. */
export function alternatives(a: Ast): Ast[] | null {
  let apart = false;
  const look = (x: Ast): void => {
    if (x.k === "not" || (isJoin(x) && x.op !== "and")) apart = true;
    else if (isJoin(x)) (look(x.a), look(x.b));
  };
  look(a);
  if (!apart) return null;
  return terms(a)?.map((t) => (t.length ? t.reduce((p, q): Bin => ({ k: "bin", op: "and", a: p, b: q })) : sym("true"))) ?? null;
}

/** A number's value, at the precision it was worked out to; null for anything else, and for sin(1), which depends on the angle. */
export function number(a: Ast): number | null {
  if (/\b(sin|cos|tan)\(/.test(print(a))) return null;
  const n = numericValue(unrounded(a));
  return Number.isFinite(n) ? n : null;
}

/** A relation with its name on the left: 5>x is x<5. */
function turned(a: Bin): Bin {
  if (isName(a)) return a;
  const named = a.a.k === "sym" && number(a.a) === null;
  const other = a.b.k === "sym" && number(a.b) === null;
  return !named && other && number(a.a) !== null ? { ...a, op: MIRROR[a.op]!, a: a.b, b: a.a } : a;
}

/** The handheld's order of names: r to z, then every other (x=2 and a=3). */
export const inOrder = (p: string, q: string) => (/^[r-z]$/.test(p) === /^[r-z]$/.test(q) ? (p < q ? -1 : p > q ? 1 : 0) : /^[r-z]$/.test(p) ? -1 : 1);
/** The name a relation goes by in that order: the first of its left side, or of 0<x<2. */
export function nameOf(a: Ast): string {
  const found: string[] = [];
  const of = isRelation(a) ? (number(a.a) !== null ? a.b : isRelation(a.a) ? a.a.b : a.a) : a;
  mapAst(of, (x) => {
    if (x.k === "sym" && number(x) === null && x.name !== "i") found.push(x.name);
    return x;
  });
  return found.sort(inOrder)[0] ?? "";
}

const same = (p: number, q: number) => p === q || Math.abs(p - q) < 1e-13 * Math.max(Math.abs(p), Math.abs(q));
const keyOf = (a: Bin) => (a.a.k === "sym" && number(a.b) !== null ? a.a.name : `${print(a.a)} ? ${print(a.b)}`);

/** The condition written as the handheld answers it, or null where it's something else. */
export function simplified(a: Ast): Ast | null {
  const all = terms(a)?.map((t) => t.map(turned));
  if (!all) return null;
  const lines = new Map<string, Line>();
  for (const r of all.flat()) {
    const key = keyOf(r);
    const n = number(r.b);
    const line = lines.get(key) ?? { key, at: [], numbers: r.a.k === "sym" && n !== null };
    if (!line.numbers) line.at = [{ x: r.b, n: 0 }];
    else if (!line.at.some((p) => same(p.n, n!))) line.at.push({ x: r.b, n: n! });
    lines.set(key, line);
  }
  for (const l of lines.values()) l.at.sort((p, q) => p.n - q.n);

  let out: Term[] = [];
  for (const t of all) {
    const term: Term = [];
    for (const r of t) {
      const line = lines.get(keyOf(r))!;
      const at = line.numbers ? line.at.findIndex((p) => same(p.n, number(r.b)!)) : 0;
      const [below, here, above] = HOLDS[r.op]!;
      const on = Array.from({ length: 2 * line.at.length + 1 }, (_, i) => (i < 2 * at + 1 ? below : i === 2 * at + 1 ? here : above));
      const had = term.find((x) => x.line === line);
      if (had) had.on = had.on.map((v, i) => v && on[i]!);
      else term.push({ of: r.a, line, on });
    }
    // One that can't hold goes, and so does a test that always does.
    if (term.every((x) => x.on.some(Boolean))) out.push(term.filter((x) => !x.on.every(Boolean)));
  }
  out = joined(out);
  if (!out.length) return sym("false");
  if (out.some((t) => !t.length)) return sym("true");

  // Written in order: by name in a term, and terms of x=… by their numbers.
  const plain = out.every((t) => t.every((x) => x.line.numbers));
  for (const t of out) t.sort((p, q) => inOrder(nameOf(p.of), nameOf(q.of)));
  const written = out.flatMap(pieces);
  if (plain && written.every((w) => w.points)) written.sort((p, q) => byPoints(p.points!, q.points!));
  else written.sort((p, q) => inOrder(nameOf(p.parts[0]!), nameOf(q.parts[0]!)));
  // Names on their own: not a and b or a and not b, not a before a.
  const named = (t: Ast[]) => t.filter(isName);
  if (written.some((w) => named(w.parts).length)) {
    const names = [...new Set(written.flatMap((w) => named(w.parts).map((p) => print(p.a))))].sort(inOrder);
    const rank = (w: Written) => names.map((n) => ["≠", "=", undefined].indexOf(named(w.parts).find((p) => print(p.a) === n)?.op as "=")).join("");
    if (written.every((w) => w.parts.every(isName))) written.sort((p, q) => (rank(p) < rank(q) ? -1 : rank(p) > rank(q) ? 1 : 0));
    for (const w of written) w.parts = w.parts.map((p) => (!isName(p) ? p : p.op === "=" ? p.a : { k: "not", a: p.a }));
  }
  const joinAll = (op: BinOp, list: Ast[]) => list.reduce((p, q): Ast => ({ k: "bin", op, a: p, b: q }));
  return joinAll("or", written.map((w) => joinAll("and", w.parts)));
}

/** Terms with one inside another left out, and two that differ in one subject alone made one. */
function joined(list: Term[]): Term[] {
  const on = (t: Term, line: Line) => t.find((x) => x.line === line)?.on;
  const inside = (p: Term, q: Term) => q.every((x) => on(p, x.line)?.every((v, i) => !v || x.on[i]!) ?? false);
  const out = [...list];
  for (let i = 0; i < out.length; i++)
    for (let j = i + 1; j < out.length; j++) {
      const [p, q] = [out[i]!, out[j]!];
      let one: Term | null = inside(q, p) ? p : inside(p, q) ? q : null;
      if (!one && p.length === q.length) {
        const apart = p.filter((x) => !on(q, x.line)?.every((v, k) => v === x.on[k]));
        const other = apart.length === 1 ? on(q, apart[0]!.line) : undefined;
        if (other) one = p.map((x) => (x === apart[0] ? { ...x, on: x.on.map((v, k) => v || other[k]!) } : x)).filter((x) => !x.on.every(Boolean));
      }
      if (!one) continue;
      out[i] = one;
      out.splice(j, 1);
      // Everything again against the new one.
      i = -1;
      break;
    }
  return out;
}

type Written = { parts: Ast[]; points: Map<string, number> | null };

/** A term written out: once for each separate piece of a line it leaves (x=1 or x=2). */
function pieces(t: Term): Written[] {
  let out: Written[] = [{ parts: [], points: new Map() }];
  for (const x of t) {
    const runs: [number, number][] = [];
    for (let i = 0; i < x.on.length; i++) {
      if (!x.on[i]) continue;
      let j = i;
      // A single number left out is x≠2, not a gap.
      while (x.on[j + 1] || (j % 2 === 0 && x.on[j + 2])) j++;
      runs.push([i, j]);
      i = j;
    }
    out = out.flatMap((w) =>
      runs.map(([i, j]) => ({
        parts: [...w.parts, ...run(x, i, j)],
        points: w.points && i === j && i % 2 ? new Map([...w.points, [x.line.key, x.line.at[(i - 1) / 2]!.n]]) : null,
      })),
    );
  }
  for (const w of out) w.parts = betweenNames(w.parts);
  return out;
}

/** One run of a line's pieces: x=2, x>1, 1<x≤5, and x≠3 for each number missing from it. */
function run({ of, line, on }: Tests, i: number, j: number): Ast[] {
  const rel = (op: BinOp, a: Ast, b: Ast): Ast => ({ k: "bin", op, a, b });
  const at = (k: number) => line.at[k]!.x;
  if (i === j && i % 2) return [rel("=", of, at((i - 1) / 2))];
  const holes = line.at.flatMap((p, k) => (2 * k + 1 > i && 2 * k + 1 < j && !on[2 * k + 1] ? [rel("≠", of, p.x)] : []));
  const low = i === 0 ? null : { x: at(i % 2 ? (i - 1) / 2 : i / 2 - 1), open: i % 2 === 0 };
  const high = j === on.length - 1 ? null : { x: at(j % 2 ? (j - 1) / 2 : j / 2), open: j % 2 === 0 };
  if (low && high) return [...holes, rel(high.open ? "<" : "≤", rel(low.open ? "<" : "≤", low.x, of), high.x)];
  if (low) return [rel(low.open ? ">" : "≥", of, low.x), ...holes];
  return high ? [...holes, rel(high.open ? "<" : "≤", of, high.x)] : holes;
}

/** x>a and x<b as a<x<b. */
function betweenNames(parts: Ast[]): Ast[] {
  const end = (a: Ast, ops: string[]) => (isRelation(a) && a.a.k === "sym" && ops.includes(a.op) ? a : null);
  for (const [i, p] of parts.entries()) {
    const low = end(p, [">", "≥"]);
    const j = low ? parts.findIndex((q) => end(q, ["<", "≤"]) && (q as Bin).a.k === "sym" && print((q as Bin).a) === print(low.a)) : -1;
    if (!low || j < 0) continue;
    const high = parts[j] as Bin;
    const both: Ast = { ...high, a: { k: "bin", op: MIRROR[low.op]!, a: low.b, b: low.a } };
    return parts.flatMap((q, k) => (k === Math.min(i, j) ? [both] : k === i || k === j ? [] : [q]));
  }
  return parts;
}

function byPoints(p: Map<string, number>, q: Map<string, number>): number {
  const names = [...new Set([...p.keys(), ...q.keys()])].sort(inOrder);
  for (const n of names) {
    const [a, b] = [p.get(n), q.get(n)];
    if (a !== b) return a === undefined ? 1 : b === undefined ? -1 : a - b;
  }
  return 0;
}

/** Whether an answer holds a condition Giac would decide when it's stored: x=1, {x=1,2}, piecewise(2,x=1,3,x≠1). */
export function holdsCondition(a: Ast): boolean {
  let found = false;
  mapAst(a, (x) => {
    if (isRelation(x)) found = true;
    return x;
  });
  return found;
}
