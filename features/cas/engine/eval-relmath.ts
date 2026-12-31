// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Maths on a condition (each case checked on a real CX II CAS). The handheld
 * does to both sides what it's told to do to the condition, where the answer
 * is still sure to hold: (x>1)^2 is x^2>1, √(x>4) is √(x)>2 and m+m is
 * [2*x=2,4] for [x=1,2]→m, while (x<1)^2 stays as it is. Conditions joined by
 * and or or can't be worked with, and w=w is true for any condition. Giac
 * works some of these out as if the condition were a number, or decides it.
 */
import { type Ast, type BinOp } from "../math/ast";
import { print } from "../math/print";
import { isCondition, isRelation, isTruth, MIRROR, number } from "./conditions";
import { PartError } from "./eval-parts";
import { oriented } from "./eval-relation";
import type { EvalResult } from "./evaluate";
import { refuseTruth } from "./truth";

type Run = (text: string) => Promise<EvalResult>;
type Bin = Extract<Ast, { k: "bin" }>;
type Box = Extract<Ast, { k: "list" | "mat" }>;

const JOINED = "Error: Conditions joined by and or or can't be used in a calculation";

const num = (v: string): Ast => ({ k: "num", v });
const bin = (op: BinOp, a: Ast, b: Ast): Bin => ({ k: "bin", op, a, b });
const MATHS = new Set(["+", "-", "*", "/", "^", ".+", ".-", ".*", "./", ".^"]);
/** Functions that keep the order of what they're given, and so an inequality; from 0 on. */
const RISING = new Set(["√", "ln"]);
const isBox = (a: Ast): a is Box => a.k === "list" || a.k === "mat";
const isJoined = (a: Ast) => isCondition(a) && (!isRelation(a) || isRelation(a.a));

/** Whether an operand is a condition, or a list or matrix with one, as it's written. */
function holds(a: Ast): boolean {
  if (isCondition(a)) return true;
  if (a.k === "list") return a.items.some(holds);
  if (a.k === "mat") return a.rows.some((r) => r.some(holds));
  if (a.k === "neg") return holds(a.a);
  if (a.k === "bin") return MATHS.has(a.op) && (holds(a.a) || holds(a.b));
  if (a.k !== "call") return false;
  // when(c,true,2) and seq(true,k,1,2) can come to one.
  if (a.f === "when" || a.f === "seq") return (a.f === "seq" ? a.args.slice(0, 1) : a.args.slice(1)).some((x) => isTruth(x) || holds(x));
  return RISING.has(a.f) && a.args.length === 1 && holds(a.args[0]!);
}

/** An entry that works with a condition, or a list or matrix of them, worked out; null leaves it to the usual path. */
export async function relationMaths(a: Ast, run: Run): Promise<Ast | null> {
  const equal = a.k === "bin" && (a.op === "=" || a.op === "≠");
  const operands = a.k === "neg" ? [a.a] : a.k === "bin" && (equal || MATHS.has(a.op)) ? [a.a, a.b] : a.k === "call" && RISING.has(a.f) && a.args.length === 1 ? [a.args[0]!] : [];
  const counts = (x: Ast) => holds(x) || (equal && isTruth(x));
  if (!operands.some(counts)) return null;
  const values: Ast[] = [];
  for (const x of operands) {
    const r = await run(print(x));
    if (!r.ok) return null;
    values.push(oriented(x, r.output));
  }
  const [p, q] = values as [Ast, Ast?];
  // (x>1)·2 with 5 in x is true·2.
  if (!equal) refuseTruth(a.k === "bin" ? { ...a, a: p, b: q! } : a.k === "neg" ? { ...a, a: p } : { ...(a as Extract<Ast, { k: "call" }>), args: [p] });
  if (!values.some(counts)) return null;
  const side = async (x: Ast): Promise<Ast> => {
    const r = await run(print(x));
    return r.ok ? r.output : x;
  };
  const both = async (r: Bin, f: (x: Ast) => Ast, op: BinOp = r.op): Promise<Ast> => bin(op, await side(f(r.a)), await side(f(r.b)));

  if (equal) {
    const one = async (x: Ast, y: Ast): Promise<Ast> => {
      if (print(x) === print(y)) return { k: "sym", name: String(a.op === "=") };
      // x+1=true stays, and no number is true.
      if (isTruth(x) || isTruth(y)) {
        const other = isTruth(x) ? y : x;
        return isTruth(other) || isBox(other) || number(other) !== null ? { k: "sym", name: String(a.op === "≠") } : bin(a.op, x, y);
      }
      return isCondition(x) || isCondition(y) ? bin(a.op, x, y) : side(bin(a.op, x, y));
    };
    // A list is never one condition or number.
    if (isBox(p) !== isBox(q!)) return { k: "sym", name: String(a.op === "≠") };
    return isBox(p) ? each(p, q!, one) : one(p, q!);
  }

  /** f of both sides of an inequality, or null where that isn't sure to hold; turns: the way it points for a right side b. */
  const sides = async (r: Bin, f: (x: Ast) => Ast, turns: (op: BinOp, b: number | null) => BinOp | null): Promise<Ast | null> => {
    // 2>x as x<2, and written the way it was.
    const over = number(r.a) !== null && number(r.b) === null;
    const op = over ? turns(MIRROR[r.op]!, number(r.a)) : turns(r.op, number(r.b));
    return op ? both(r, f, over ? MIRROR[op]! : op) : null;
  };
  const up = (op: BinOp) => op === ">" || op === "≥";
  const fromZero = (op: BinOp, b: number | null) => (op === "=" || (b !== null && b >= 0 && up(op)) ? op : null);

  const power = async (x: Ast, n: Ast): Promise<Ast | null> => {
    const to = number(n);
    const f = (s: Ast) => bin("^", s, n);
    if (!isRelation(x)) {
      const base = number(x);
      const over = n as Bin;
      const g = (s: Ast) => bin("^", x, s);
      if (over.op === "=") return both(over, g);
      return base === null || base <= 0 || base === 1 || over.op === "≠" ? null : both(over, g, base > 1 ? over.op : MIRROR[over.op]!);
    }
    if (x.op === "=") return both(x, f);
    // (x>1)^n is ℯ^(n*(ln(x)>0)).
    if (to === null) {
      if (x.op === "≠" || (number(x.b) ?? 0) <= 0) return null;
      return bin("^", { k: "sym", name: "ℯ" }, bin("*", n, await both(x, (s) => ({ k: "call", f: "ln", args: [s] }))));
    }
    const whole = Number.isInteger(to);
    const odd = whole && Math.abs(to % 2) === 1;
    if (x.op === "≠") return odd && to > 0 ? both(x, f) : null;
    return sides(x, f, (op, b) => {
      if (to > 0 && odd) return op;
      if (to > 0 && !whole) return fromZero(op, b);
      // An even power, or one over it: x>3 and x<−3 are both x^2>9.
      const far = b !== null && ((b >= 0 && up(op)) || (b <= 0 && !up(op)));
      if (!far || (to < 0 && b === 0)) return null;
      if (to > 0) return b >= 0 && up(op) ? op : MIRROR[op]!;
      return odd || up(op) ? MIRROR[op]! : op;
    });
  };

  const one = async (op: BinOp, x: Ast, y: Ast | null): Promise<Ast> => {
    if (isJoined(x) || (y && isJoined(y))) throw new PartError(JOINED);
    const kept: Ast = y ? bin(op, x, y) : a.k === "call" ? { ...a, args: [x] } : { k: "neg", a: x };
    if (!isRelation(x) && !(y && isRelation(y))) return side(kept);
    const minus = (r: Bin) => both(r, (s) => ({ k: "neg", a: s }), MIRROR[r.op]!);
    if (!y) {
      if (a.k === "neg") return minus(x as Bin);
      return (await sides(x as Bin, (s) => ({ ...(kept as Extract<Ast, { k: "call" }>), args: [s] }), (o, b) => (a.k === "call" && a.f === "ln" ? (b !== null && b > 0 ? o : null) : fromZero(o, b)))) ?? kept;
    }
    if (op === "^") return (await power(x, y)) ?? kept;
    if (isRelation(x) && isRelation(y)) {
      if (op === "/") return x.op === "=" && y.op === "=" ? bin("=", await side(bin("/", x.a, y.a)), await side(bin("/", x.b, y.b))) : kept;
      if (op === "*" && print(x) === print(y)) return (await power(x, num("2"))) ?? kept;
      let z: Bin = op === "-" ? ((await minus(y)) as Bin) : y;
      const turn = !["=", "≠"].includes(x.op) && !["=", "≠"].includes(z.op) && up(x.op) !== up(z.op);
      if (turn) z = bin(MIRROR[z.op]!, z.b, z.a);
      if ([x.op, z.op].includes("≠") && x.op !== z.op && ![x.op, z.op].includes("=")) return kept;
      const positive = (r: Bin) => (number(r.b) ?? -1) >= 0;
      if (op === "*" && !(x.op === "=" && z.op === "=") && !(up(x.op) && up(z.op) && positive(x) && positive(z))) return kept;
      const sign = x.op === "=" ? z.op : z.op === "=" || x.op === z.op ? x.op : up(x.op) ? ">" : "<";
      const by = op === "-" ? "+" : op;
      return bin(sign, await side(bin(by, x.a, z.a)), await side(bin(by, x.b, z.b)));
    }
    const [r, c, left] = isRelation(x) ? [x, y, true] : [y as Bin, x, false];
    const n = number(c);
    const f = (s: Ast) => (left ? bin(op, s, c) : bin(op, c, s));
    if (op === "+") return both(r, f);
    if (op === "-") return both(r, f, left ? r.op : MIRROR[r.op]!);
    if (op === "/" && !left) {
      if (r.op === "=") return both(r, f);
      const over = await power(r, num("-1"));
      return over ? one("*", c, over) : kept;
    }
    if (op === "*" && n === 0) return bin("=", num("0"), num("0"));
    if (r.op === "=") return both(r, f);
    return n === null || n === 0 ? kept : both(r, f, n > 0 ? r.op : MIRROR[r.op]!);
  };

  if (a.k === "bin" && (isBox(p) || isBox(q!))) {
    const dot = a.op.startsWith(".");
    // Cell by cell: with a matrix, only a sum of two, one times a number or over one, and .+ and the rest.
    const [m, n] = [p.k === "mat", q!.k === "mat"];
    if (!dot && (m || n) && !(m && n ? a.op === "+" || a.op === "-" : a.op === "*" || (a.op === "/" && m))) return null;
    return each(p, q!, (x, y) => one((dot ? a.op.slice(1) : a.op) as BinOp, x, y));
  }
  if (isBox(p)) return each(p, null, (x) => one("+", x, null));
  // Giac does the same to both sides of an equation, but for c^(x=1), and 0=0 of 0·(x=1) and w−w.
  const equations = values.every((x) => !isRelation(x) || x.op === "=") && !values.some(isJoined);
  const own = a.k === "bin" && (a.op === "^" ? !isRelation(p) : a.op === "*" ? values.some((x) => number(x) === 0) : a.op === "-" && !!q && print(p) === print(q));
  if (equations && !own) return null;
  return one((a.k === "bin" ? a.op.replace(/^\./, "") : "+") as BinOp, p, q ?? null);
}

/** Each element of a list or matrix by f, with the same one of another its size or with what isn't one; null for sizes that differ. */
async function each(x: Ast, y: Ast | null, f: (p: Ast, q: Ast) => Promise<Ast>): Promise<Ast | null> {
  const box = (isBox(x) ? x : y) as Box;
  const rows = (z: Ast) => (z.k === "list" ? [z.items] : z.k === "mat" ? z.rows : null);
  const [p, q] = [rows(x), y && rows(y)];
  if (p && q && (x.k !== y!.k || p.length !== q.length || p.some((r, i) => r.length !== q[i]!.length))) return null;
  const out: Ast[][] = [];
  for (const [i, r] of (p ?? q!).entries()) {
    const row: Ast[] = [];
    for (const j of r.keys()) row.push(await f(p ? p[i]![j]! : x, q ? q[i]![j]! : (y as Ast)));
    out.push(row);
  }
  return box.k === "list" ? { ...box, items: out[0]! } : { ...box, rows: out };
}
