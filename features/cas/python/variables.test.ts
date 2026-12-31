// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import type { EvalResult } from "../engine/evaluate";
import { answerPython, type Problem, type VarRequest } from "./variables";

/** A problem whose names hold these: the kind, the exact answer and the decimal one. */
const HELD: Record<string, [kind: string, exact: string, decimal?: string]> = {
  n: ["NUM", "3"],
  neg: ["NUM", "-2.5"],
  two: ["NUM", "2."],
  big: ["NUM", "1.ᴇ20"],
  half: ["NUM", "1/2", "0.5"],
  root: ["EXPR", "√(2)", "1.41421356237"],
  s: ["STR", '"hi"'],
  e: ["EXPR", "x+1", "x+1."],
  l: ["LIST", "{1,1/2,√(2)}", "{1.,0.5,1.41421356237}"],
  words: ["LIST", '{"a","b"}'],
  g: ["FUNC", "g"],
  "g(3)": ["", "9"],
  "g(0.5)": ["", "0.25"],
};
function problem() {
  const stored: string[] = [];
  const give = (t: string): EvalResult => ({ ok: true, input: parse(t), output: parse(t), outputText: t });
  const p: Problem = {
    evaluate: async (line, approx) => (HELD[line] ? give(approx ? (HELD[line][2] ?? HELD[line][1]) : HELD[line][1]) : { ok: false, input: parse("0"), error: "Error: Too few arguments" }),
    store: async (line) => (line.startsWith("sin:") ? { ok: false, input: parse("0"), error: "Error: Reserved name" } : (stored.push(line), give("0"))),
    kind: async (name) => HELD[name]?.[0],
  };
  const ask = (op: VarRequest["op"], name: string, value = "") => answerPython({ op, name, value }, p);
  return { ask, stored };
}

describe("a Python program's variables (messages and types as a real CX II CAS gives them)", () => {
  it("gives a whole number back as an int and anything else as a float", async () => {
    const { ask } = problem();
    expect(await Promise.all(["n", "neg", "two", "big", "half", "root"].map((v) => ask("value", v)))).toEqual(["3", "-2.5", "2.0", "100000000000000000000.0", "0.5", "1.41421356237"].map((v) => `{"ok":${v}}`));
    expect(await ask("list", "l")).toBe('{"ok":[1,0.5,1.41421356237]}');
    expect([await ask("call", "g", "3"), await ask("call", "g", "0.5")]).toEqual(['{"ok":9}', '{"ok":0.25}']);
  });

  it("says what's wrong with a name that can't be read", async () => {
    const { ask } = problem();
    const said = async (r: Promise<string>) => Object.values(JSON.parse(await r) as object).join(" ");
    expect(await said(ask("value", "nope"))).toBe("Variable does not exist TypeError");
    expect(await said(ask("value", "g"))).toBe("Error reading variable TypeError");
    for (const v of ["s", "e", "l"]) expect(await said(ask("value", v))).toBe("invalid syntax for number ValueError");
    expect(await said(ask("list", "n"))).toBe("Variable must be a list TypeError");
    expect(await said(ask("list", "words"))).toBe("invalid syntax for number ValueError");
    expect(await said(ask("call", "n", "3"))).toBe("Variable must be a function TypeError");
  });

  it("stores a number or a list, Python's exponent as the calculator writes it", async () => {
    const { ask, stored } = problem();
    for (const [n, v] of [["a", "3"], ["b", "1e+20"], ["c", "2.5e-07"], ["d", "{1,0.5}"]] as const) await ask("store", n, v);
    expect(stored).toEqual(["a:=3", "b:=1.ᴇ20", "c:=2.5ᴇ-7", "d:={1,0.5}"]);
    expect(JSON.parse(await ask("store", "a b", "1"))).toEqual({ error: "Invalid variable name", kind: "TypeError" });
    expect(JSON.parse(await ask("store", "sin", "1"))).toEqual({ error: "Invalid variable name", kind: "TypeError" });
  });
});
