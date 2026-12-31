// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A piecewise's value, derivative and antiderivative as the handheld gives
 * them (each checked on a real CX II CAS):
 *
 * - At a point, the one piece whose condition holds: Giac leaves
 *   piecewise(true,4,false,−4,undef) for piecewise(x²,x<0,2·x,x≥0)|x=−2.
 * - ∫ joins the pieces up: ∫(piecewise(x²,x<1,3,x≥1),x) is
 *   piecewise(x³/3,x≤1,3·x−8/3,x>1), where Giac's 3·x jumps at 1.
 * - d has no value where the pieces don't meet in one slope:
 *   d(piecewise(x²,x<0,2·x,x≥0),x) is piecewise(2·x,x<0,2,x>0).
 */
import { mapAst, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { splitTop } from "./domain";
import type { EvalResult } from "./evaluate";

type Run = (text: string) => Promise<EvalResult>;

/** A name in place of undef where a piecewise has no piece, while Giac integrates it: an undef there makes the whole answer undef. */
export const NO_PIECE = "NOPIECE_";

/** Giac's text with every piecewise whose conditions are settled as the piece that holds. */
export function decided(raw: string): string {
  let out = raw;
  for (let from = out.lastIndexOf("piecewise("); from >= 0; from = from > 0 ? out.lastIndexOf("piecewise(", from - 1) : -1) {
    const open = from + "piecewise(".length;
    let depth = 1;
    let end = open;
    while (end < out.length && depth) {
      if ("([".includes(out[end]!)) depth++;
      if (")]".includes(out[end]!)) depth--;
      end++;
    }
    if (depth) return raw;
    const args = splitTop(out.slice(open, end - 1), ",");
    const left: string[] = [];
    let value = args.length % 2 ? args[args.length - 1]! : "undef";
    for (let i = 0; i + 1 < args.length; i += 2) {
      if (args[i] === "false") continue;
      if (args[i] === "true") {
        value = args[i + 1]!;
        break;
      }
      left.push(args[i]!, args[i + 1]!);
    }
    if (left.length === 2 * Math.floor(args.length / 2)) continue;
    out = `${out.slice(0, from)}${left.length ? `piecewise(${[...left, value].join(",")})` : `(${value})`}${out.slice(end)}`;
  }
  return out;
}

/** The parts of a or b or c. */
export const eitherOf = (c: Ast): Ast[] => (c.k === "bin" && c.op === "or" ? [...eitherOf(c.a), ...eitherOf(c.b)] : [c]);

type End = { at: Ast; closed: boolean };
type Piece = { value: Ast; lo?: End; hi?: End };
type Piecewise = Extract<Ast, { k: "call" }>;

/** The pieces of a piecewise as format writes it, each an interval of x, from the lowest up; what's left over has the otherwise value. Null for any other. */
function intervals(p: Piecewise, x: string): Piece[] | null {
  const mentions = (e: Ast) => {
    let found = false;
    mapAst(e, (y) => (y.k === "sym" && y.name === x && (found = true), y));
    return found;
  };
  const isX = (e: Ast) => e.k === "sym" && e.name === x;
  const pieces: Piece[] = [];
  for (let i = 0; i + 1 < p.args.length; i += 2) {
    let piece: Piece = { value: p.args[i]! };
    const read = (c: Ast): boolean => {
      if (c.k !== "bin") return false;
      if (c.op === "and") return read(c.a) && read(c.b);
      if (!["<", "≤", ">", "≥"].includes(c.op)) return false;
      if (c.a.k === "bin" && ["<", "≤"].includes(c.a.op) && isX(c.a.b)) return read(c.a) && read({ ...c, a: c.a.b });
      const [e, up] = isX(c.a) ? [c.b, c.op === "<" || c.op === "≤"] : isX(c.b) ? [c.a, c.op === ">" || c.op === "≥"] : [null, false];
      if (!e || mentions(e) || (up ? piece.hi : piece.lo)) return false;
      piece[up ? "hi" : "lo"] = { at: e, closed: c.op === "≤" || c.op === "≥" };
      return true;
    };
    // x<−1 or x>1 is two of them, with one value.
    for (const c of eitherOf(p.args[i + 1]!)) {
      piece = { value: p.args[i]! };
      if (!read(c)) return null;
      pieces.push(piece);
    }
  }
  return pieces;
}

const interval = ({ lo, hi }: Piece, x: string): Ast => {
  const X = sym(x);
  if (lo && hi) return { k: "bin", op: hi.closed ? "≤" : "<", a: { k: "bin", op: lo.closed ? "≤" : "<", a: lo.at, b: X }, b: hi.at };
  return hi ? { k: "bin", op: hi.closed ? "≤" : "<", a: X, b: hi.at } : { k: "bin", op: lo!.closed ? "≥" : ">", a: X, b: lo!.at };
};

/** The pieces in order with nothing between them but where no piece is; null if they overlap or can't be put in order. */
async function inOrder(p: Piecewise, x: string, run: Run): Promise<(Piece & { from: number; to: number })[] | null> {
  const read = intervals(p, x);
  if (!read?.length) return null;
  const number = async (e: End | undefined, none: number) => {
    if (!e) return none;
    const r = await run(`approx(${print(e.at)})`);
    const v = r.ok ? Number(print(r.output).replace("ᴇ", "e").replace(/E/, "e")) : NaN;
    return v;
  };
  const all: (Piece & { from: number; to: number })[] = [];
  for (const q of read) all.push({ ...q, from: await number(q.lo, -Infinity), to: await number(q.hi, Infinity) });
  if (all.some((q) => Number.isNaN(q.from) || Number.isNaN(q.to))) return null;
  // A piece with only an upper end starts where the one before it stops: x<1, x<3.
  if (p.args.length % 2) {
    const otherwise = p.args[p.args.length - 1]!;
    const sorted = [...all].sort((a, b) => a.from - b.from);
    let at: { n: number; end?: End } = { n: -Infinity };
    for (const q of sorted) {
      if (q.from > at.n) all.push({ value: otherwise, lo: at.end, hi: q.lo && { at: q.lo.at, closed: !q.lo.closed }, from: at.n, to: q.from });
      at = { n: q.to, end: q.hi && { at: q.hi.at, closed: !q.hi.closed } };
    }
    if (at.n < Infinity) all.push({ value: otherwise, lo: at.end, from: at.n, to: Infinity });
  }
  all.sort((a, b) => a.from - b.from);
  return all.some((q, i) => i > 0 && q.from < all[i - 1]!.to) ? null : all;
}

/** Changes the one piecewise in an answer; null if there are none, or several. */
async function changed(output: Ast, change: (p: Piecewise) => Promise<Ast | null>): Promise<Ast | null> {
  const found: Piecewise[] = [];
  mapAst(output, (x) => {
    if (x.k === "call" && x.f === "piecewise") found.push(x);
    return x;
  });
  if (found.length !== 1) return null;
  const to = await change(found[0]!);
  return to && mapAst(output, (x) => (x === found[0] || (x.k === "call" && x.f === "piecewise") ? to : x));
}

const at = (e: Ast, x: string, c: Ast): string => `(${print(e)})|${x}=${print(c)}`;
const isNoPiece = (e: Ast): boolean => print(e).includes(NO_PIECE);

/** Giac's antiderivative of a piecewise with each piece's constant such that it joins the one before. Null leaves it. */
export async function piecesJoined(output: Ast, x: string, run: Run): Promise<Ast | null> {
  return changed(output, async (p) => {
    const all = await inOrder(p, x, run);
    if (!all) return null;
    const pieces = all.filter((q) => !isNoPiece(q.value) && q.from < q.to);
    if (!pieces.length) return null;
    const out: Ast[] = [];
    let before: (typeof pieces)[number] | undefined;
    for (const [i, q] of pieces.entries()) {
      const joins = before && before.to === q.from;
      let value = q.value;
      if (joins) {
        const step = await run(`(${at(before!.value, x, q.lo!.at)})-(${at(q.value, x, q.lo!.at)})`);
        if (!step.ok || /undef|∞|\|/.test(print(step.output))) return null;
        if (print(step.output) !== "0") {
          const sum = await run(`(${print(q.value)})+(${print(step.output)})`);
          if (!sum.ok) return null;
          value = sum.output;
        }
      }
      const next = pieces[i + 1];
      out.push(value, interval({ value, lo: q.lo && { at: q.lo.at, closed: false }, hi: q.hi && { at: q.hi.at, closed: !!next && next.from === q.to } }, x));
      before = { ...q, value };
    }
    return { ...p, args: out };
  });
}

/** A derivative's piecewise without the points where the pieces of f don't meet, or meet in a corner. Null leaves it. */
export async function slopesOnly(output: Ast, of: Ast, x: string, run: Run): Promise<Ast | null> {
  return changed(output, async (p) => {
    const all = await inOrder(p, x, run);
    if (!all) return null;
    const same = async (c: Ast, q: Ast, r: Ast): Promise<boolean> => {
      const step = await run(`(${at(q, x, c)})-(${at(r, x, c)})`);
      if (!step.ok || !/^-?0\.?$/.test(print(step.output))) return false;
      const limit = await run(`limit(${print(of)},${x},${print(c)})`);
      return limit.ok && !/undef|limit/.test(print(limit.output));
    };
    const smooth: boolean[] = [];
    for (const [i, q] of all.entries()) smooth.push(i > 0 && all[i - 1]!.to === q.from && (await same(q.lo!.at, all[i - 1]!.value, q.value)));
    const open = all.map((q, i): Piece => ({ value: q.value, lo: q.lo && { at: q.lo.at, closed: q.lo.closed && smooth[i]! }, hi: q.hi && { at: q.hi.at, closed: q.hi.closed && !!smooth[i + 1] } }));
    const pieces = open.filter((_, i) => all[i]!.from < all[i]!.to);
    // The otherwise value's intervals are one piece, x<−1 or x>1, and the last.
    const otherwise = p.args.length % 2 ? p.args[p.args.length - 1]! : (pieces.find((q, i) => pieces.some((r, j) => j > i && r.value === q.value))?.value ?? null);
    const rest = pieces.filter((q) => q.value === otherwise);
    const out = pieces.filter((q) => q.value !== otherwise).flatMap((q) => [q.value, interval(q, x)]);
    if (rest.length) out.push(otherwise!, rest.map((q) => interval(q, x)).reduce((a, b): Ast => ({ k: "bin", op: "or", a, b })));
    return { ...p, args: out };
  });
}
