// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Sequences on a Graphs page (Graph Entry ▸ Sequence): u1(n) defined from
 * n, its own earlier terms, u1(n−1), u1(n−2) …, with as many initial terms
 * as it looks back, and any other sequence's terms, u2(n−1), plotted as
 * points (n, u1(n)). A Custom plot draws one sequence's terms against
 * another's.
 */
import type { Giac, Settings } from "../engine/evaluate";
import { SEQ_MISUSED, translate } from "../engine/translate";
import { call, mapAst, num, parse, type Ast } from "../math/ast";

/** The engine's name for a page's sequence, a function of n. */
export const seqName = (page: number, n: number) => `g${page}u${n}_`;

/** How far u(n−2)'s or u(n+1)'s argument is from n (−2, 1; 0 for u(n)); null for any other argument. */
function shiftOf(arg: Ast): number | null {
  if (arg.k === "sym" && arg.name === "n") return 0;
  if (arg.k !== "bin" || (arg.op !== "-" && arg.op !== "+") || arg.a.k !== "sym" || arg.a.name !== "n" || arg.b.k !== "num") return null;
  return arg.op === "-" ? -Number(arg.b.v) : Number(arg.b.v);
}

/**
 * The page's names for the engine's working on its sequences. A Giac
 * function's own names are seen by whatever it calls, so a slider called k
 * would be read as the loop's k: every one here has a capital in it, which
 * nothing typed can have (the parser folds names to lower case).
 */
const at = (page: number) => {
  const g = `g${page}Sq`;
  return { ref: `${g}_`, term: `${g}R_`, value: `${g}F_`, draw: `${g}D_`, start: `${g}N_`, plain: `${g}P_`, terms: `${g}T_`, faults: `${g}X_`, busy: `${g}L_`, fault: `${g}E_`, reset: `${g}I_` };
};

/**
 * u1(n) = rhs as an engine function of n, with each sequence's term in it
 * (u1(n−1), u2(2n), u3(5) …) looked up by SEQ's ref, and how many of its own
 * terms back it looks (depth). Its own term at n or after (u1(n), u1(n+1)) is
 * an error.
 */
export function seqDefinition(page: number, n: number, rhs: string, settings: Settings): { def: string; depth: number; body: Ast } {
  const own = `u${n}`;
  let depth = 0;
  let bad = false;
  const body = mapAst(parse(rhs), (a) => {
    const m = a.k === "call" && a.args.length === 1 ? /^u(\d+)$/.exec(a.f) : null;
    if (!m || a.k !== "call") return a;
    const shift = shiftOf(a.args[0]!);
    if (a.f === own && shift !== null) {
      if (shift >= 0) bad = true;
      else depth = Math.max(depth, Math.ceil(-shift));
    }
    return call(at(page).ref, num(Number(m[1])), a.args[0]!, num(shift ? 1 : 0));
  });
  if (bad) throw new Error("Error: A term can only use earlier terms, as u(n−1)");
  return { def: `${seqName(page, n)}(n):=${translate(body, settings).giac}`, depth, body };
}

/** The engine's name for another term in a sequence's definition. */
export const seqRef = (page: number) => at(page).ref;

/** What working out a sequence's terms needs of it. */
export type SeqTerms = { n: number; rhs: string; initValues: number[]; nmin: number };

/** The most terms of one sequence worked out, for itself or for another. */
const MOST = 5000;

/** Whether a sequence uses a term by its place, u(n−1) (its own or another's). */
function shifted(s: SeqTerms): boolean {
  try {
    let found = false;
    mapAst(parse(s.rhs), (a) => {
      if (a.k === "call" && /^u\d+$/.test(a.f) && a.args.length === 1 && shiftOf(a.args[0]!)) found = true;
      return a;
    });
    return found;
  } catch {
    return false;
  }
}

/**
 * The engine functions that give a page's sequences' terms, and the commands
 * that start them afresh, as the handheld works them (checked on a real
 * CX II CAS):
 * - One with initial terms, or that uses another as u(n−1), has a term at
 *   each whole n from its first; asked for any other it's undefined.
 * - One in n alone (n/2) has a value at any n, before its first too.
 * - u2(n) = u1(n−1) where that's before u1's first term is a fault, not a
 *   gap, and so is one that needs itself: a sequence whose first worked-out
 *   term is one isn't drawn (see seqTerms).
 * Terms are kept as they're worked out, in order from the first, so u1(99)
 * never nests 99 deep.
 */
function seqProgram(page: number, seqs: SeqTerms[]): string[] {
  const g = at(page);
  const list = (f: (s: SeqTerms) => string | number) => `[${seqs.map(f).join(",")}]`;
  const value = seqs.reduceRight((rest, s, i) => `ifte(M_==${i},${seqName(page, s.n)}(A_),${rest})`, "undef");
  // A number the page has no sequence for may be a function of the student's own, u9(n).
  const others = [...new Set(seqs.flatMap((s) => [...s.rhs.matchAll(/(?<![\p{L}\p{N}_.])u(\d+)(?=\()/gu)].map((m) => Number(m[1]))))].filter((n) => !seqs.some((s) => s.n === n));
  const missing = others.reduceRight((rest, n) => `ifte(U_==${n},evalf(u${n}(A_)),${rest})`, "undef");
  return [
    `${g.value}(M_,A_):=${value}`,
    `${g.term}(M_,A_):={ local V_,J_,O_; ` +
      `if (${g.plain}[M_]) { if (${g.busy}[M_]) { ${g.fault}:=1; return undef; } ${g.busy}[M_]:=1; V_:=evalf(${g.value}(M_,A_)); ${g.busy}[M_]:=0; return V_; } ` +
      `V_:=evalf(A_); if (type(V_)!=DOM_FLOAT) return undef; J_:=round(V_); if (abs(V_-J_)>1e-9) return undef; J_:=J_-${g.start}[M_]; if (J_<0 or J_>=${MOST}) return undef; ` +
      `while (size(${g.terms}[M_])<=J_) { if (${g.busy}[M_]) { ${g.fault}:=1; return undef; } ${g.busy}[M_]:=1; O_:=${g.fault}; ${g.fault}:=0; ` +
      `V_:=evalf(${g.value}(M_,${g.start}[M_]+size(${g.terms}[M_]))); ${g.busy}[M_]:=0; ` +
      `${g.terms}[M_]:=append(${g.terms}[M_],V_); ${g.faults}[M_]:=append(${g.faults}[M_],${g.fault}); ${g.fault}:=O_; } ` +
      `if (${g.faults}[M_][J_]) ${g.fault}:=1; return ${g.terms}[M_][J_]; }`,
    `${g.ref}(U_,A_,K_):={ local M_; M_:=member(U_,${list((s) => s.n)})-1; if (M_<0) return ${missing}; ` +
      `if (K_ and evalf(A_)<${g.start}[M_]) { ${g.fault}:=1; return undef; } return ${g.term}(M_,A_); }`,
    `${g.draw}(M_,A_,C_,S_):={ local L_,V_,K_; L_:=[]; for (K_:=0;K_<C_;K_++) { ${g.fault}:=0; V_:=${g.term}(M_,A_+K_); if (${g.fault} and K_==S_) return L_; L_:=append(L_,V_); } return L_; }`,
    // One command to start them, so another run of the page's can't come between its parts.
    `${g.reset}(A_):={ ${g.start}:=${list((s) => s.nmin)}; ${g.plain}:=${list((s) => (s.initValues.length || shifted(s) ? 0 : 1))}; ` +
      `${g.terms}:=${list((s) => `[${s.initValues.join(",")}]`)}; ${g.faults}:=${list((s) => `[${s.initValues.map(() => 0).join(",")}]`)}; ` +
      `${g.busy}:=${list(() => 0)}; ${g.fault}:=0; return A_; }`,
  ];
}

/**
 * u1(n) as the rest of the problem has it, for each of a page's sequences:
 * u3(5) in the Calculator, seq(u4(k),k,1,4), solve(u3(n)=4,n). As on a real
 * CX II CAS, one in n alone is a function of n, exact and at any n (n/2 at 5
 * is 5/2), and one with initial terms or a u(n−1) has terms only: decimals,
 * at whole n from its first, and an error anywhere else.
 */
export function seqCalls(page: number, seqs: SeqTerms[], settings: Settings): string[] {
  const g = at(page);
  const defs: string[] = [];
  let terms = false;
  for (const [i, s] of seqs.entries()) {
    if (!s.initValues.length && !shifted(s)) {
      try {
        defs.push(`u${s.n}(n):=${translate(parse(s.rhs), settings).giac}`);
      } catch {
        // One that no longer parses isn't drawn either.
      }
      continue;
    }
    terms = true;
    // A name with no value yet (u4(k)|k=3) waits for one. Everything starts afresh each time, as a variable in a sequence may have changed.
    defs.push(
      `u${s.n}(A_):={ local V_; V_:=evalf(A_); if (type(V_)!=DOM_FLOAT) return 'u${s.n}'(A_); if (abs(V_-round(V_))>1e-9 or V_<${s.nmin} or V_>=${s.nmin + MOST}) error("${SEQ_MISUSED}"); ` +
        `${g.reset}(0); V_:=evalf(${g.term}(${i},V_)); if (${g.fault}) error("${SEQ_MISUSED}"); return V_; }`,
    );
  }
  return terms ? [...seqProgram(page, seqs), ...defs] : defs;
}

/**
 * The terms of a page's sequences, each from `from` to `to` (at most 2000 of
 * them), by its number: NaN where one is undefined, and nothing after the
 * initial terms of a sequence whose first worked-out term is a fault.
 */
export async function seqTerms(giac: Giac, page: number, seqs: SeqTerms[], range: (s: SeqTerms) => [from: number, to: number]): Promise<Map<number, number[]>> {
  const out = new Map<number, number[]>();
  if (!seqs.length) return out;
  for (const c of [...seqProgram(page, seqs), `${at(page).reset}(0)`]) await giac(c);
  for (const [i, s] of seqs.entries()) {
    const [from, to] = range(s);
    const count = Math.max(0, Math.min(2000, Math.floor(to - from + 1)));
    out.set(s.n, parseTerms(await giac(`evalf(${at(page).draw}(${i},${from},${count},${s.nmin + s.initValues.length - from}))`)));
  }
  return out;
}

/** Whether a sequence's first term after its initial ones can't be worked out: the handheld won't take one with initial terms then (checked on a real CX II CAS). */
export async function seqFaulty(giac: Giac, page: number, seqs: SeqTerms[], s: SeqTerms): Promise<boolean> {
  const first = s.nmin + s.initValues.length;
  return !(await seqTerms(giac, page, seqs, () => [first, first])).get(s.n)?.length;
}

/** Giac's list of terms as numbers (undef and the like as NaN). */
export function parseTerms(raw: string): number[] {
  const inner = raw.trim().replace(/^(list)?\[|\]$/g, "");
  if (!inner.trim()) return [];
  return inner.split(",").map((t) => (/^[-+0-9.eE]+$/.test(t.trim()) ? Number(t) : NaN));
}
