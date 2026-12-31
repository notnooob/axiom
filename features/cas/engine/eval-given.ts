// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Conditions Giac would lose inside an entry, each worked out first (checked
 * on a real CX II CAS):
 * - Values after a | that rest on each other, or come with a limit:
 *   x+y|x=y and y=2 is 4, and √(x^2)|x>0 and x=k is k. Giac puts each in once,
 *   and none at all beside a limit.
 * - A when( or piecewise( with = or ≠ in it: when(x=1,2,3)+1 keeps its
 *   pieces, where Giac would take x=1 as false and answer 4.
 * - A value that leaves part of an entry without one: x/x|x=0 is undef, where
 *   Giac has cancelled it to 1 by then.
 */
import { mapAst, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { holdsCondition, isCondition, isRelation, isTruth } from "./conditions";
import { eachCall } from "./eval-parts";
import type { EvalResult } from "./evaluate";
import { unrounded } from "./format";

type Run = (text: string) => Promise<EvalResult>;
type Call = Extract<Ast, { k: "call" }>;

const conjuncts = (a: Ast): Ast[] => (a.k === "bin" && a.op === "and" ? [...conjuncts(a.a), ...conjuncts(a.b)] : [a]);
const given = (a: Ast, list: Ast[]): Ast => (list.length ? { k: "bin", op: "|", a, b: list.reduce((x, y) => ({ k: "bin", op: "and", a: x, b: y })) } : a);
const equal = (a: Ast, b: Ast): Ast => ({ k: "bin", op: "=", a, b });
const failed = (input: Ast): EvalResult => ({ ok: false, input, error: "Error: Invalid constraint" });

function mentions(a: Ast, name: string): boolean {
  let found = false;
  mapAst(a, (x) => {
    if (x.k === "sym" && x.name === name) found = true;
    return x;
  });
  return found;
}

/**
 * An entry's values after a |, each with the others put in, and its limits
 * apart: the answer, or null where they need none of it. own: the variables of
 * the entry's commands, whose limits are for the command (∫(…,x)|x>0 and k=2).
 */
export async function chainedValues(a: Ast, own: Set<string>, run: Run): Promise<EvalResult | null> {
  if (a.k !== "bin" || a.op !== "|") return null;
  if (conjuncts(a.b).some((c) => c.k === "bin" && c.op === "or")) {
    // x|x=1 or x=2 is x, which could be either; x|(x=1 or x=2) and x>1 is 2.
    const c = await run(print(a.b));
    if (!c.ok || !isCondition(c.output)) return null;
    return again(a, c.output.k === "bin" && c.output.op === "or" ? a.a : { ...a, b: unrounded(c.output) }, run);
  }
  const values = new Map<string, Ast>();
  const limits: Ast[] = [];
  let chained = false;
  for (const c of conjuncts(a.b)) {
    if (!isRelation(c)) return null;
    if (c.op !== "=") {
      limits.push(c);
      continue;
    }
    if (c.a.k !== "sym") return null;
    const name = c.a.name;
    const put = (x: Ast) => mapAst(x, (y) => (y.k === "sym" ? (values.get(y.name) ?? y) : y));
    const value = put(c.b);
    if ([...values.keys()].some((n) => n === name || mentions(c.b, n)) || [...values.values()].some((v) => mentions(v, name))) chained = true;
    if (value.k === "sym" && value.name === name) continue;
    // x=1 and x=2, or x=y+1 and y=x+1: nothing meets both.
    if (values.has(name) || mentions(value, name)) return failed(a);
    for (const [n, v] of values) values.set(n, mapAst(v, (y) => (y.k === "sym" && y.name === name ? value : y)));
    values.set(name, value);
  }
  const eqs = [...values].map(([n, v]) => equal(sym(n), v));
  const apart = limits.length > 0 && values.size > 0 && !limits.some((l) => [...own].some((n) => mentions(l, n)));
  if (!apart) return chained ? again(a, given(a.a, [...eqs, ...limits]), run) : null;
  const rest: Ast[] = [];
  for (const l of limits) {
    const r = await run(print(given(l, eqs)));
    if (!r.ok) return null;
    if (isTruth(r.output) && r.output.name === "false") return failed(a);
    // k>0 is still to be met; a+1>0 can't be put to Giac, so it's left out.
    if (isRelation(r.output) && (r.output.a.k === "sym" || r.output.b.k === "sym")) rest.push(unrounded(r.output));
  }
  const first = await run(print(given(a.a, eqs)));
  if (!first.ok || !rest.length) return first.ok ? { ...first, input: a } : first;
  const then = await run(print(given(unrounded(first.output), rest)));
  return { ...(then.ok ? then : first), input: a };
}

async function again(input: Ast, a: Ast, run: Run): Promise<EvalResult> {
  const r = await run(print(a));
  return r.ok ? { ...r, input } : r;
}

const isPieces = (a: Ast): a is Call => a.k === "call" && ((a.f === "when" && (a.args.length === 2 || a.args.length === 3)) || (a.f === "piecewise" && a.args.length > 1));
/** A condition Giac decides as soon as it reads it: x=1 is false to it. */
const tooEarly = (a: Ast): boolean => (isRelation(a) && (a.op === "=" || a.op === "≠")) || (a.k === "bin" && (tooEarly(a.a) || tooEarly(a.b))) || (a.k === "not" && tooEarly(a.a));

/** A when( or piecewise( as its pieces, value and condition, the last with none where it's the otherwise. */
function piecesOf(a: Call): [Ast, Ast | null][] {
  if (a.f === "when") return [[a.args[1]!, a.args[0]!], ...(a.args[2] ? [[a.args[2], { k: "not", a: a.args[0]! }] as [Ast, Ast]] : [])];
  return Array.from({ length: Math.ceil(a.args.length / 2) }, (_, i) => [a.args[2 * i]!, a.args[2 * i + 1] ?? null]);
}

/** Those of an entry with an = or ≠ for a condition, worked out piece by piece: the entry itself, or parts of a sum or a list. */
export async function openPieces(a: Ast, run: Run): Promise<EvalResult | null> {
  const [lhs, cond] = a.k === "bin" && a.op === "|" ? [a.a, conjuncts(a.b)] : [a, []];
  if (cond.some((c) => !(isRelation(c) && c.op === "=")) || a.k === "define" || (a.k === "bin" && (a.op === "→" || a.op === ":="))) return null;
  const early = (x: Ast): x is Call => isPieces(x) && piecesOf(x).some(([, c]) => c && tooEarly(c));
  if (early(lhs)) {
    // One when( or one piece and its otherwise, with nothing after it, is relationEntry's.
    if (!cond.length && (lhs.f === "when" || lhs.args.length < 4)) return null;
    return pieces(a, piecesOf(lhs), cond, run);
  }
  let any = false;
  mapAst(lhs, (x) => {
    if (early(x)) any = true;
    return x;
  });
  if (!any) return null;
  // Each kept under a name of its own while the rest is worked out.
  const kept = new Map<string, Ast>();
  let changed = false;
  const out = await eachCall(lhs, async (c, bound) => {
    if (!early(c) || bound.size) return c;
    const r = await run(print(given(c, cond)));
    if (!r.ok) return c;
    changed = true;
    if (!holdsCondition(r.output)) return unrounded(r.output);
    const name = `piece${kept.size + 1}_cas`;
    kept.set(name, r.output);
    return sym(name);
  });
  if (!changed) return null;
  const r = await run(print(given(out, cond)));
  if (!r.ok) return r;
  const output = mapAst(r.output, (x) => (x.k === "sym" ? (kept.get(x.name) ?? x) : x));
  return { ...r, input: a, output, outputText: print(output) };
}

async function pieces(input: Ast, list: [Ast, Ast | null][], cond: Ast[], run: Run): Promise<EvalResult | null> {
  const args: Ast[] = [];
  for (const [value, c] of list) {
    const test = c && (await run(print(given(c, cond))));
    if (test && (!test.ok || !(isTruth(test.output) || isCondition(test.output)))) return null;
    const holds = test?.ok ? test.output : null;
    if (holds && isTruth(holds) && holds.name === "false") continue;
    const v = await run(print(given(value, cond)));
    if (!v.ok) return v;
    // The first piece that holds is the answer, whatever comes after it.
    const settled = !holds || isTruth(holds);
    if (settled && !args.length) return { ...v, input };
    args.push(v.output, ...(settled ? [] : [holds]));
    if (settled) break;
  }
  const output: Ast = args.length ? { k: "call", f: "piecewise", args } : sym("undef");
  return { ok: true, input, output, outputText: print(output) };
}

/** The engine answers one at a time. */
async function inTurn(list: Ast[], f: (x: Ast) => Promise<Ast>): Promise<Ast[]> {
  const out: Ast[] = [];
  for (const x of list) out.push(await f(x));
  return out;
}

const CALCULATES = new Set(["+", "-", "*", "/", "^"]);

/** An entry with undef for each part its values after a | leave without one, x/x|x=0, x^0|x=0 and x-x|x=∞; as it is where they leave none. */
export async function unvalued(a: Ast, run: Run): Promise<Ast> {
  if (a.k !== "bin" || a.op !== "|") return a;
  const values = conjuncts(a.b).filter((c) => isRelation(c) && c.op === "=" && c.a.k === "sym");
  if (!values.length) return a;
  const at = async (x: Ast) => {
    const r = values.some((c) => mentions(x, print((c as Extract<Ast, { k: "bin" }>).a))) ? await run(print(given(x, values))) : null;
    return r?.ok ? r.outputText : "";
  };
  const isZero = (x: string) => /^-?0\.?$/.test(x);
  const isEndless = (x: string) => /^-?∞$|^undef$/.test(x);
  const go = async (x: Ast): Promise<Ast> => {
    if (x.k === "neg") return { ...x, a: await go(x.a) };
    if (x.k === "list") return { ...x, items: await inTurn(x.items, go) };
    // when(x=0,1,x/x) never comes to the last: only functions of one number.
    if (x.k === "call" && x.args.length === 1) return { ...x, args: [await go(x.args[0]!)] };
    // 1/(1/x) is x before x has its value.
    if (x.k !== "bin" || !CALCULATES.has(x.op) || (x.op === "/" && x.b.k === "bin" && x.b.op === "/")) return x;
    const same = print(x.a) === print(x.b);
    const none =
      (x.op === "/" && isZero(await at(x.b))) ||
      ((x.op === "/" || x.op === "-") && same && isEndless(await at(x.a))) ||
      (x.op === "^" && print(x.b) === "0" && /^-?(0\.?|∞)$|^undef$/.test(await at(x.a))) ||
      (x.op === "*" && ((print(x.a) === "0" && isEndless(await at(x.b))) || (print(x.b) === "0" && isEndless(await at(x.a)))));
    if (none) return sym("undef");
    const [p, q] = [await go(x.a), await go(x.b)];
    return p === x.a && q === x.b ? x : { ...x, a: p, b: q };
  };
  const body = await go(a.a);
  return print(body) === print(a.a) ? a : { ...a, a: body };
}
