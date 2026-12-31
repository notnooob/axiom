// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The problem's variables from a Python program: ti_system's store_value,
 * store_list, recall_value, recall_list and eval_function. shims.ts checks
 * what a program passes and asks with a VarRequest; cas-app.tsx answers it
 * with the engine through answerPython. What each one takes, gives back and
 * says when it can't was read off a real CX II CAS: an exact whole number
 * comes back an int, any other number a float of 12 digits.
 */
import type { EvalResult } from "../engine/evaluate";
import type { Ast } from "../math/ast";

/** value: a number or {a,b,…} to store, or the function's argument, as Python writes it. */
export type VarRequest = { op: "store" | "value" | "list" | "call"; name: string; value: string };

/** The problem as the answers need it: working a line out (exact, or as a decimal), storing one, and what a name holds (NUM, LIST, FUNC …; undefined for nothing). */
export type Problem = {
  evaluate: (line: string, approx: boolean) => Promise<EvalResult>;
  store: (line: string) => Promise<EvalResult>;
  kind: (name: string) => Promise<string | undefined>;
};

/** Python's 1e+20 as an entry has it. */
const entryText = (value: string) => value.replace(/(\d)(\.\d*)?e([-+]?)0*(\d+)/gi, (_, a: string, f: string | undefined, sign: string, e: string) => `${a}${f ?? "."}ᴇ${sign === "-" ? "-" : ""}${e}`);

/** A number as JSON that Python reads as the int or float it is, or null for anything else. */
function numberJson(a: Ast): string | null {
  if (a.k === "neg") {
    const v = numberJson(a.a);
    return v && `-${v}`;
  }
  if (a.k !== "num") return null;
  if (/^\d+$/.test(a.v)) return a.v;
  const n = Number(a.v.replace(/ᴇ|E/, "e").replace(/−/g, "-"));
  if (!Number.isFinite(n)) return null;
  const t = String(n);
  return /[.e]/.test(t) ? t : `${t}.0`;
}

/** The answer as JSON for the program: { ok } or { error, kind }, the Python exception to raise. */
export async function answerPython({ op, name, value }: VarRequest, problem: Problem): Promise<string> {
  const no = (error: string, kind = "TypeError") => JSON.stringify({ error, kind });
  const notNumber = () => no("invalid syntax for number", "ValueError");
  if (!/^[\p{L}_][\p{L}\p{N}_.]*$/u.test(name)) return op === "store" ? no("Invalid variable name") : no("Variable does not exist");
  if (op === "store") return (await problem.store(`${name}:=${entryText(value)}`)).ok ? '{"ok":null}' : no("Invalid variable name");
  const kind = await problem.kind(name);
  if (op === "call" && kind !== "FUNC") return no("Variable must be a function");
  if (op === "list" && kind !== "LIST") return no("Variable must be a list");
  if (kind === undefined) return no("Variable does not exist");
  if (op === "value" && (kind === "FUNC" || kind === "PRGM")) return no("Error reading variable");
  const line = op === "call" ? `${name}(${entryText(value)})` : name;
  const exact = await problem.evaluate(line, false);
  if (!exact.ok) return no("Error reading variable");
  const items = (a: Ast) => (op === "list" ? (a.k === "list" ? a.items : null) : [a]);
  const whole = items(exact.output);
  // Whole numbers as they are; the rest (1/2, √(2)) as decimals.
  let out = whole?.map(numberJson) ?? [null];
  if (out.includes(null)) {
    const near = await problem.evaluate(line, true);
    const decimals = near.ok ? items(near.output) : null;
    out = out.map((v, i) => v ?? (decimals?.[i] ? numberJson(decimals[i]!) : null));
  }
  if (out.includes(null)) return notNumber();
  return `{"ok":${op === "list" ? `[${out.join(",")}]` : out[0]}}`;
}
