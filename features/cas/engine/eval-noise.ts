// SPDX-License-Identifier: GPL-3.0-or-later
import { type Ast } from "../math/ast";
import { RENAME_IN, translate } from "./translate";
import type { Giac, Settings } from "./evaluate";

/**
 * Where a numeric root really is. At a root of high order an equation is zero
 * to rounding all around it: sin(x)=x is, for every x within 1E−8 of 0, so a
 * numeric solver stops anywhere there, and with |x>0 it "found" −1.7E−8. The
 * handheld has the same noise (sin(x)=x|x>0 is x=1.ᴇ−38 on a real CX II CAS,
 * the smallest number it can put above 0), which isn't a solution either: a
 * root that is only the noise round an exact one is that one (x=0), and goes
 * when the entry's own condition leaves it out.
 */

/** How large the numbers are that an expression is worked out from, which its rounding error follows: Σ|terms| for a sum. */
export function magnitude(e: Ast, giac: (x: Ast) => string): string {
  const m = (x: Ast): string => magnitude(x, giac);
  if (e.k === "neg") return m(e.a);
  if (e.k === "bin") {
    if (e.op === "+" || e.op === "-") return `(${m(e.a)}+${m(e.b)})`;
    if (e.op === "*") return `(${m(e.a)}*${m(e.b)})`;
    if (e.op === "^" && e.b.k === "num") return `(${m(e.a)}^${giac(e.b)})`;
  }
  return `abs(${giac(e)})`;
}

const RELATIONS = new Set(["<", ">", "≤", "≥", "≠"]);
/** The relations between the variable and a constant a "|" condition is made of (a<x<b is two). */
export function edges(cond: Ast | undefined, name: string): { op: string; at: Ast }[] {
  const isX = (y: Ast) => y.k === "sym" && y.name === name;
  const has = (a: Ast): boolean => isX(a) || ("a" in a && has(a.a)) || ("b" in a && has(a.b)) || (a.k === "call" && a.args.some(has));
  const turn: Record<string, string> = { "<": ">", ">": "<", "≤": "≥", "≥": "≤", "≠": "≠" };
  const out: { op: string; at: Ast }[] = [];
  const walk = (r: Ast | undefined): void => {
    if (r?.k !== "bin") return;
    if (r.op === "and") return walk(r.a), walk(r.b);
    if (!RELATIONS.has(r.op)) return;
    if (r.a.k === "bin" && RELATIONS.has(r.a.op)) {
      walk(r.a);
      walk({ ...r, a: r.a.b });
    } else if (isX(r.a) && !has(r.b)) out.push({ op: r.op, at: r.b });
    else if (isX(r.b) && !has(r.a)) out.push({ op: turn[r.op]!, at: r.a });
  };
  walk(cond);
  return out;
}

const holds = (x: number, op: string, at: number) => (op === "<" ? x < at : op === ">" ? x > at : op === "≤" ? x <= at : op === "≥" ? x >= at : x !== at);

/**
 * Each numeric root of L=R where it really is, or null for one its condition
 * leaves out. The places a root is tried at are the ends of the condition and
 * the nearest whole number: it moves there when the equation holds there and,
 * to rounding, everywhere on the way. An exact root (`exact`) stays where it
 * is, but the condition can leave it out too (sin(x)=x/2|x≠0).
 */
export async function steadyRoots(roots: number[], L: Ast, R: Ast, name: string, cond: Ast | undefined, giac: Giac, settings: Settings, exact: boolean[] = []): Promise<(number | null)[]> {
  const t = (x: Ast) => translate(x, settings).giac;
  const numbers = async (cmd: string) => (await giac(cmd)).trim().replace(/^(list)?\[|\]$/g, "").split(",").map(Number);
  const ends: { op: string; at: number }[] = [];
  for (const e of edges(cond, name)) {
    const at = Number((await giac(`evalf(${t(e.at)})`)).trim());
    if (Number.isFinite(at)) ends.push({ op: e.op, at });
  }
  const X = RENAME_IN[name] ?? name;
  const F = `[(${t(L)})-(${t(R)}),${magnitude({ k: "bin", op: "-", a: L, b: R }, t)}]`;
  const out: (number | null)[] = [];
  for (const [i, r] of roots.entries()) {
    let x = r;
    if (exact[i]) {
      out.push(ends.some((e) => e.op === "≠" && Math.abs(r - e.at) <= 1e-12 * Math.max(1, Math.abs(r))) ? null : r);
      continue;
    }
    for (const c of [...ends.map((e) => e.at), Math.round(r)]) {
      if (c === r || Math.abs(r - c) > 1e-2) continue;
      let noise = true;
      for (const part of [0, 0.25, 0.5, 0.75, 1]) {
        const [gap, size] = await numbers(`evalf(subst(${F},${X}=${c + part * (r - c)}))`);
        // 0 at the place itself, where a product or a power leaves no size to judge by.
        if (!(Math.abs(gap!) <= 2e-14 * size!)) noise = false;
        if (!noise) break;
      }
      if (noise) {
        x = c;
        break;
      }
    }
    out.push(ends.every((e) => holds(x, e.op, e.at) || (e.op !== "<" && e.op !== ">" && e.op !== "≠" && Math.abs(x - e.at) <= 1e-9 * Math.max(1, Math.abs(e.at)))) ? x : null);
  }
  return out;
}
