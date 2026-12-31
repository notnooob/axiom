// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The relations Giac decides too early, worked out the handheld's way.
 *
 * Giac's != compares the two sides as they're written, so x≠2 with x unset
 * is true there; on the handheld it stays x≠2, like x=2 and x<2. So a≠b is
 * worked out as a=b and turned round: false where a=b is true, true where it's
 * false, and the inequation where the equation stays (x+1≠x is true, x≠x is
 * false, {1,2}≠{1,3} is {false,true}). The same holds where an entry is a
 * when( or piecewise( with such a condition, and for not x=2 (x≠2). All
 * checked on a real CX II CAS.
 */
import { sym, type Ast, type BinOp } from "../math/ast";
import { print } from "../math/print";
import { numericValue } from "./format";
import type { EvalResult } from "./evaluate";

/** Runs an entry's text through the Calculator, as a line of its own. */
type Run = (text: string) => Promise<EvalResult>;

const FLIP: Record<string, BinOp> = { "=": "≠", "≠": "=", "<": "≥", "≥": "<", ">": "≤", "≤": ">" };
/** The same relation read from the other side: x<2 is 2>x. */
const MIRROR: Record<string, BinOp> = { "=": "=", "≠": "≠", "<": ">", ">": "<", "≤": "≥", "≥": "≤" };

const isRelation = (x: Ast): x is Extract<Ast, { k: "bin" }> => x.k === "bin" && x.op in FLIP;
const isBool = (x: Ast, v?: "true" | "false") => x.k === "sym" && (v ? x.name === v : x.name === "true" || x.name === "false");

/** A condition when( and piecewise( can turn round: relations, joined by and/or, or under not. */
function isCondition(x: Ast): boolean {
  if (x.k === "bin") return x.op in FLIP || ((x.op === "and" || x.op === "or") && isCondition(x.a) && isCondition(x.b));
  return x.k === "not" && isCondition(x.a);
}

/** A chain's relations, each with the middle first: 0≤x≤4 is x≥0 and x≤4. */
const links = (x: Ast): [Ast, Ast] | null =>
  isRelation(x) && isRelation(x.a) && !isRelation(x.a.a) ? [{ ...x.a, op: MIRROR[x.a.op]!, a: x.a.b, b: x.a.a }, { ...x, a: x.a.b }] : null;

/** Two ends of one thing as the handheld writes them, 0≤x≤4: from 4≥x≥0, 0≤x and x≤4, x>0 and x<4. */
function interval(x: Ast): Ast {
  const two = links(x) ?? (x.k === "bin" && x.op === "and" && isRelation(x.a) && isRelation(x.b) ? ([x.a, x.b] as const) : null);
  if (!two) return x;
  const from = (r: Ast, m: string): Ast | null => (!isRelation(r) || isRelation(r.a) ? null : print(r.a) === m ? r : print(r.b) === m ? { ...r, op: MIRROR[r.op]!, a: r.b, b: r.a } : null);
  const [p] = two;
  for (const m of isRelation(p) ? [p.a, p.b] : []) {
    if (!Number.isNaN(numericValue(m))) continue;
    const ends = two.map((r) => from(r, print(m)) as Extract<Ast, { k: "bin" }> | null);
    const [lo, hi] = [ends.find((r) => r?.op === ">" || r?.op === "≥"), ends.find((r) => r?.op === "<" || r?.op === "≤")];
    if (lo && hi) return { k: "bin", op: hi.op, a: { k: "bin", op: MIRROR[lo.op]!, a: lo.b, b: m }, b: hi.b };
  }
  return x;
}

/** The opposite condition, as the handheld writes it: x≠2 for x=2, x=2 or x=3 for x≠2 and x≠3, x<0 or x>4 for 0≤x≤4. */
function opposite(x: Ast): Ast {
  if (isBool(x)) return sym(x.k === "sym" && x.name === "true" ? "false" : "true");
  const two = links(x);
  if (two) return { k: "bin", op: "or", a: opposite(two[0]), b: opposite(two[1]) };
  if (x.k === "bin" && x.op in FLIP) return { ...x, op: FLIP[x.op]! };
  if (x.k === "bin" && (x.op === "and" || x.op === "or")) return interval({ ...x, op: x.op === "and" ? "or" : "and", a: opposite(x.a), b: opposite(x.b) });
  if (x.k === "not") return x.a;
  if (x.k === "list") return { ...x, items: x.items.map(opposite) };
  if (x.k === "mat") return { ...x, rows: x.rows.map((r) => r.map(opposite)) };
  return { k: "not", a: x };
}

/**
 * A relation as the answer gives it, turned to read the way it was typed: Giac
 * gives x<2 back as 2>x and x+1<3 as 3>x+1, but the handheld keeps x<2 (and
 * 2>x as 2>x), checked on a real CX II CAS.
 */
export function oriented(typed: Ast, got: Ast): Ast {
  if (typed.k === "bin" && typed.op === "|") return oriented(typed.a, got);
  if (isRelation(typed) && isRelation(got) && typed.op !== got.op && MIRROR[typed.op] === got.op) return { ...got, op: typed.op, a: got.b, b: got.a };
  if (typed.k === "bin" && got.k === "bin" && typed.op === got.op && (typed.op === "and" || typed.op === "or"))
    return { ...got, a: oriented(typed.a, got.a), b: oriented(typed.b, got.b) };
  return got;
}

/**
 * Entries whose relations Giac would decide wrongly: a≠b (and a≠b|…), not of
 * an = or ≠, = and ≠ between lists of different sizes, solve( of a ≠, and
 * when( or a piecewise( with a relation for its condition. null leaves the
 * entry to the usual path.
 */
export async function relationEntry(a: Ast, run: Run): Promise<EvalResult | null> {
  const [lhs, cond] = a.k === "bin" && a.op === "|" ? [a.a, a.b] : [a, undefined];
  const withCond = (x: Ast): Ast => (cond ? { k: "bin", op: "|", a: x, b: cond } : x);
  const answer = (output: Ast): EvalResult => ({ ok: true, input: a, output, outputText: print(output) });
  const again = async (x: Ast): Promise<EvalResult> => {
    const r = await run(print(x));
    return r.ok ? { ...r, input: a } : r;
  };
  // The answer with the constraint's inequalities joined on, as the handheld gives x≠2|x>0:
  // x>0 and x≠2 (true|x>0 is x>0, and x≠−1|x>0 is x>0).
  const joined = async (turned: Ast, constraint?: Ast): Promise<EvalResult> => {
    if (!constraint || isBool(turned, "false")) return answer(turned);
    const c = await run(print(constraint));
    if (!c.ok) return c;
    return answer(conjoin([turned, c.output]));
  };

  // not x=2 is x≠2 and not x≠2 is x=2, as the handheld writes them.
  if (lhs.k === "not" && isRelation(lhs.a) && (lhs.a.op === "=" || lhs.a.op === "≠")) return again(withCond(opposite(lhs.a)));

  if (isRelation(lhs) && (lhs.op === "=" || lhs.op === "≠")) {
    // Lists of different sizes are never equal: {1,2}≠{1} is true (Giac pads one of them).
    if (lhs.a.k === "list" && lhs.b.k === "list" && lhs.a.items.length !== lhs.b.items.length) return answer(sym(lhs.op === "≠" ? "true" : "false"));
    if (lhs.op === "=") return null;
    // x≠2|x>0: the constraint joins the answer, x>0 and x≠2, as the handheld gives it;
    // substitutions (x≠2|x=3) are made in the equation as usual.
    const inequalities = cond && conjuncts(cond).every((c) => isRelation(c) && c.op !== "=");
    const r = await run(print(inequalities ? { ...lhs, op: "=" } : withCond({ ...lhs, op: "=" })));
    return r.ok ? joined(opposite(r.output), inequalities ? cond : undefined) : r;
  }

  // solve(x^2≠4,x) is the opposite of solve(x^2=4,x): x≠−2 and x≠2 (false for no
  // solution becomes true); with |x>0 the constraint joins it, x>0 and x≠1.
  if (lhs.k === "call" && (lhs.f === "solve" || lhs.f === "cSolve") && lhs.args.length >= 2 && isRelation(lhs.args[0]!) && lhs.args[0].op === "≠") {
    const eq: Ast = { ...lhs, args: [{ ...lhs.args[0], op: "=" }, ...lhs.args.slice(1)] };
    const inequalities = cond && conjuncts(cond).every((c) => isRelation(c) && c.op !== "=" && c.op !== "≠");
    const r = await run(print(withCond(eq)));
    return r.ok ? joined(opposite(r.output), inequalities ? cond : undefined) : r;
  }

  if (cond) return null;
  // when(condition, if true, if false[, if unknown]) and piecewise(value, condition[, otherwise]).
  const parts =
    lhs.k === "call" && lhs.f === "when" && lhs.args.length >= 2 && lhs.args.length <= 4
      ? { c: lhs.args[0]!, yes: lhs.args[1]!, no: lhs.args[2], unknown: lhs.args[3] }
      : lhs.k === "call" && lhs.f === "piecewise" && (lhs.args.length === 2 || lhs.args.length === 3)
        ? { c: lhs.args[1]!, yes: lhs.args[0]!, no: lhs.args[2], unknown: undefined }
        : null;
  if (!parts || !isCondition(parts.c)) return null;
  // Giac's own piecewise keeps x<2 open and decides it later; only = and ≠ go wrong there.
  const decidedTooEarly = (x: Ast): boolean =>
    (isRelation(x) && (x.op === "=" || x.op === "≠")) || (x.k === "bin" && (decidedTooEarly(x.a) || decidedTooEarly(x.b))) || (x.k === "not" && decidedTooEarly(x.a));
  if (lhs.k === "call" && lhs.f === "piecewise" && !decidedTooEarly(parts.c) && !parts.no) return null;
  const typed = interval(parts.c);
  const c = await run(print(typed));
  if (!c.ok) return c;
  if (isBool(c.output, "true")) return again(parts.yes);
  if (isBool(c.output, "false")) return parts.no ? again(parts.no) : answer(sym("undef"));
  if (!isCondition(c.output)) return null;
  if (parts.unknown) return again(parts.unknown);
  const shown = interval(oriented(typed, c.output));
  const yes = await run(print(parts.yes));
  if (!yes.ok) return yes;
  if (!parts.no) return answer({ k: "call", f: "piecewise", args: [yes.output, shown] });
  const no = await run(print(parts.no));
  if (!no.ok) return no;
  // when(x≠2,1,0) is piecewise(1,x≠2,0,x=2): the otherwise piece names its condition.
  return answer({ k: "call", f: "piecewise", args: [yes.output, shown, no.output, opposite(shown)] });
}

/**
 * Conditions joined by and, simplified as the handheld does: a point x≠c another
 * condition already leaves out goes (x≠−1 and x>0 is x>0), x≠c with x=c is false,
 * true drops out, and conditions on one name against numbers are put in order of
 * their numbers (x>−5 and x≠−2 and x≠2), as checked on a real CX II CAS.
 */
export function conjoin(parts: Ast[]): Ast {
  let all = parts.flatMap(conjuncts).filter((x) => !isBool(x, "true"));
  if (all.some((x) => isBool(x, "false"))) return sym("false");
  const points = all.map(onePoint);
  const out: Ast[] = [];
  for (const [k, x] of all.entries()) {
    const p = points[k];
    if (p?.op === "≠") {
      const others = points.filter((q, j) => j !== k && q && q.v === p.v);
      if (others.some((q) => q!.op === "=" && q!.c === p.c)) return sym("false");
      // Left out already by a condition that isn't a point (x<0 for x≠2), or a repeat.
      if (others.some((q) => q!.op !== "≠" && !holds(q!.op, p.c, q!.c))) continue;
      if (points.some((q, j) => j < k && q?.op === "≠" && q.v === p.v && q.c === p.c)) continue;
    }
    out.push(x);
  }
  all = out;
  const kept = all.map(onePoint);
  if (kept.every((p) => p && p.v === kept[0]!.v)) all = all.map((x, k) => ({ x, c: kept[k]!.c, k })).sort((p, q) => p.c - q.c || p.k - q.k).map((p) => p.x);
  if (!all.length) return sym("true");
  return all.reduce((acc, x) => ({ k: "bin", op: "and", a: acc, b: x }));
}

function conjuncts(a: Ast): Ast[] {
  return a.k === "bin" && a.op === "and" ? [...conjuncts(a.a), ...conjuncts(a.b)] : [a];
}

/** v op c with v a name and c a number, read either way round (2≠x is x≠2). */
function onePoint(x: Ast): { v: string; op: BinOp; c: number } | null {
  if (!isRelation(x)) return null;
  const n = (y: Ast) => {
    const k = numericValue(y);
    return Number.isFinite(k) ? k : null;
  };
  if (x.a.k === "sym" && n(x.b) !== null) return { v: x.a.name, op: x.op, c: n(x.b)! };
  if (x.b.k === "sym" && n(x.a) !== null) return { v: x.b.name, op: MIRROR[x.op]!, c: n(x.a)! };
  return null;
}

const holds = (op: BinOp, p: number, q: number): boolean =>
  op === "=" ? p === q : op === "≠" ? p !== q : op === "<" ? p < q : op === ">" ? p > q : op === "≤" ? p <= q : p >= q;

/**
 * x≠c joined to another condition on x by and/or, as the handheld simplifies it:
 * x≠2 and x>5 is x>5, x≠2 or x>5 is x≠2, x≠2 or x<5 and x≠2 or x=2 are true,
 * x≠2 and x=2 is false; x≠2 and x<5 stays as it is. null when neither side is
 * such an x≠c, or the two are about different names.
 */
export function joinRelations(op: "and" | "or", l: Ast, r: Ast): Ast | null {
  const [p, q] = [onePoint(l), onePoint(r)];
  if (!p || !q || p.v !== q.v) return null;
  const pair = p.op === "≠" ? { hole: p, other: q, otherAst: r, holeAst: l } : q.op === "≠" ? { hole: q, other: p, otherAst: l, holeAst: r } : null;
  if (!pair) return null;
  const { hole, other, otherAst, holeAst } = pair;
  // Does the other condition hold at the point x≠c leaves out?
  const atHole = holds(other.op, hole.c, other.c);
  if (op === "or") return atHole ? sym("true") : holeAst;
  if (!atHole) return otherAst;
  return other.op === "=" ? sym("false") : null;
}
