// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A one-line function's definition as the handheld keeps it: what was typed,
 * where the engine's own copy is worked out as it's defined (derivative(x^2,x)
 * is 2*x to Giac, and x*k|k=2 is x*2). Recall Definition, the .tns export and
 * the function table read it, and expr( works on the parameters in it. It's
 * kept in the engine beside the function (sourceVar), as a Func's lines are.
 */
import { isCommand, mapAst, parse, type Ast } from "../math/ast";
import { print } from "../math/print";
import { isPlusMinus, isSign, pm } from "./plus-minus";
import { decodeSource, encodeSource, sourceVar } from "./program";
import { giacName } from "./translate";

const RELATIONS = new Set(["=", "≠", "<", ">", "≤", "≥"]);
const and = (list: Ast[]): Ast => list.reduce((a, b) => ({ k: "bin", op: "and", a, b }));
const conjuncts = (a: Ast): Ast[] => (a.k === "bin" && a.op === "and" ? [...conjuncts(a.a), ...conjuncts(a.b)] : [a]);

/** A number as the handheld writes it back: 1.50 is 1.5, .5 is 0.5, 2.0 is 2. and 1E3 is 1000. (a decimal still, so with its point). */
function keptNumber(v: string): string {
  if (!/^-?(\d+\.?\d*|\.\d+)(E[-+]?\d+)?$/i.test(v) || !/[.E]/i.test(v)) return v;
  const x = Math.abs(Number(v));
  if (x && (x < 1e-3 || x >= 1e14)) return v;
  const [, sign, whole, part = "", exp = "0"] = /^(-?)(\d*)\.?(\d*)(?:E([-+]?\d+))?$/i.exec(v)!;
  // The point moved by hand, so no digit is lost.
  const digits = `${whole}${part}`;
  const at = whole!.length + Number(exp);
  const [a, b] = at <= 0 ? ["0", "0".repeat(-at) + digits] : [digits.slice(0, at).padEnd(at, "0"), digits.slice(at)];
  return `${sign}${a.replace(/^0+(?=\d)/, "") || "0"}.${b.replace(/0+$/, "")}`;
}

/** Names with a sign of their own, which the handheld writes instead. */
const SIGNS: Record<string, string> = {
  derivative: "d", integral: "∫", arcsin: "sin⁻¹", arccos: "cos⁻¹", arctan: "tan⁻¹", arccsc: "csc⁻¹", arcsec: "sec⁻¹", arccot: "cot⁻¹",
};

/**
 * A right side as the handheld keeps it (each checked on a real CX II CAS):
 * as typed but for its numbers and those signs, and for conditions, where an inequality or ≠
 * becomes piecewise(…) and any others stay after the |: x*k|k>0 and k=2 is
 * piecewise(x*k,k>0)|k=2. One with an or in it stays as it is.
 */
export function keptForm(a: Ast): Ast {
  return mapAst(a, (x) => {
    if (x.k === "num") return { ...x, v: keptNumber(x.v) };
    if (x.k === "call" && x.f === "exp" && x.args.length === 1) return { k: "bin", op: "^", a: { k: "sym", name: "ℯ" }, b: x.args[0]! };
    if (x.k === "call" && x.f in SIGNS) return { ...x, f: SIGNS[x.f]! };
    // A ± is a sign's variable times what's after it by now (plus-minus.ts), ±1 the variable alone.
    if (isSign(x)) return pm({ k: "num", v: "1" });
    if (x.k === "bin" && x.op === "*" && isPlusMinus(x.a) && print(x.a) === "±1") return pm(x.b);
    if (x.k !== "bin" || x.op !== "|") return x;
    const all = conjuncts(x.b);
    const domain = all.filter((c) => c.k === "bin" && RELATIONS.has(c.op) && c.op !== "=");
    if (!domain.length || all.some((c) => c.k === "bin" && !RELATIONS.has(c.op))) return x;
    const values = all.filter((c) => !domain.includes(c));
    const pieces: Ast = { k: "call", f: "piecewise", args: [x.a, and(domain)] };
    return values.length ? { ...x, a: pieces, b: and(values) } : pieces;
  });
}

/** The same of a right side as text; one that can't be read stays as it is. */
export function keptText(body: string): string {
  try {
    return print(keptForm(parse(body)));
  } catch {
    return body;
  }
}

/** What an entry defines or stores to, and what it puts there; null for any other entry. */
export const definedPair = (a: Ast): [Ast, Ast] | null =>
  a.k === "define" ? [a.lhs, a.rhs] : a.k === "bin" && a.op === "→" ? [a.b, a.a] : a.k === "bin" && a.op === ":=" ? [a.a, a.b] : null;

/** The note that keeps a one-line function's definition (f(x):=…, …→f(x) or Define), as Giac's command; null for any other entry. */
export function sourceNote(entry: Ast): string | null {
  const [lhs, rhs] = definedPair(entry) ?? [];
  if (!rhs || lhs?.k !== "call" || lhs.f === "index") return null;
  return `${sourceVar(lhs.f)}:="${encodeSource(print({ k: "define", lhs, rhs: keptForm(rhs) }))}"`;
}

/** A one-line function's name, parameters and right side from the definition kept; null for a Func, a Prgm or a library's. */
export function readSource(text: string): { name: string; params: string[]; body: string } | null {
  const m = /^Define ([^\s(=]+)\(([^)]*)\)=([\s\S]*)$/.exec(text);
  if (!m || /^\s*(Func|Prgm)\b/i.test(m[3]!)) return null;
  return { name: m[1]!, params: m[2]!.split(",").filter(Boolean), body: m[3]! };
}

/** The same with its right side read. */
export function parsedSource(text: string | null): { params: string[]; body: Ast } | null {
  const s = text === null ? null : readSource(text);
  try {
    return s && { params: s.params, body: parse(s.body) };
  } catch {
    return null;
  }
}

/** What each function an entry calls says, and each one those call, as typed and without its strings. */
async function* calledBodies(text: string, giac: (cmd: string) => Promise<string>): AsyncGenerator<string> {
  const seen = new Set<string>();
  const calls = (t: string) => [...t.matchAll(/([\p{L}][\p{L}\p{N}_]*)\(/gu)].map((m) => m[1]!).filter((f) => !isCommand(f) && !seen.has(f));
  const next = calls(text);
  while (next.length) {
    const f = next.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    const body = decodeSource(await giac(sourceVar(f)))?.replace(/"[^"]*"/g, "");
    if (!body) continue;
    yield body;
    next.push(...calls(body));
  }
}

const SEARCHES = /(solve|zeros|polyroots|fmin|fmax)\(/i;
/**
 * run() with the same random numbers each time for an entry that looks for
 * roots, in itself or in a function it calls. Giac's numeric solver starts
 * again from a random place when it gets stuck, so nSolve(−x^3+8·x^2+4·x+2=0,x=0)
 * found its root one time and none the next. The random numbers the student
 * draws go on as if nothing had been asked, and an entry with rand in it is
 * left to them.
 */
export async function steadily<T>(text: string, giac: (cmd: string) => Promise<string>, run: () => Promise<T>): Promise<T> {
  let [searches, draws] = [SEARCHES.test(text), /\brand/i.test(text)];
  if (!draws) for await (const body of calledBodies(text, giac)) {
    searches ||= SEARCHES.test(body);
    draws ||= /\brand/i.test(body);
  }
  if (!searches || draws) return run();
  const next = (await giac("rand(1000000000)")).trim();
  await giac("srand(1)");
  try {
    return await run();
  } finally {
    await giac(`srand(${next})`);
  }
}

const COMPLEX = /(?<![\p{L}\p{N}_])(?:cSolve|cZeros|cPolyRoots|cFactor)\(/u;
/**
 * Whether an entry has a command that works in complex numbers in it, or a list
 * with i stored in a name, or calls a function with either, or i, in it or in one it calls. In Real mode the handheld then
 * answers with i all the same, as for one typed: g(2) of ℯ^(i·x) is ℯ^(2·i),
 * where √(x) of −1 is an error.
 */
export async function callsComplex(a: Ast, giac: (cmd: string) => Promise<string>): Promise<boolean> {
  if (COMPLEX.test(print(a))) return true;
  const names = new Set<string>();
  mapAst(a, (x) => (x.k === "sym" && !["i", "π", "ℯ"].includes(x.name) && names.add(x.name), x));
  for (const n of names) if (/\bi\b/.test(await giac(giacName(n)))) return true;
  for await (const body of calledBodies(print(a), giac)) {
    // 2i is 2·i, and x2i a name.
    if (/(?<![\p{L}_][\p{L}\p{N}_]*)(i(?![\p{L}\p{N}_(]))/u.test(body.replace(/^Define [^=]*=/, "")) || COMPLEX.test(body)) return true;
  }
  return false;
}
