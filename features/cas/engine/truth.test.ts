// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * true and false in a calculation, as a real CX II CAS answers them:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/truth
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { definedFunctions } from "./client";
import { sourceNote } from "./eval-source";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";
import { fnBody } from "../graphs/definitions";
import { undrawnTruth, withoutTruth } from "./truth";

describe("a graph of true or false", () => {
  it("has no value where it calculates with one", () => {
    expect(print(withoutTruth(parse("true*x+1")))).toBe("undef+1");
    expect(print(withoutTruth(parse("when(true,x,1)")))).toBe("when(true,x,1)");
  });
  it("is undef to the engine, not x", () => {
    expect(fnBody("true*x", DEFAULT_SETTINGS)).toContain("undef");
  });
  it("isn't drawn, nor is one that calls a function with one", () => {
    const functions = definedFunctions([sourceNote(parse("h(x):=true*x"))!, "h(x_p_):=undef", sourceNote(parse("k(x):=x^2"))!, "k(x_p_):=x_p_^2"]);
    expect(["true*x", "h(x)+1", "k(x)", "x^2", "when(true,x,1)", "x*("].map((t) => undrawnTruth(t, functions))).toEqual([true, true, false, false, false, false]);
  });
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
describe.skipIf(!on)("true and false in a calculation", () => {
  let giac: Giac;
  let restart: () => Promise<void>;
  beforeAll(async () => ({ giac, restart } = await (await import("../../../scripts/node-engine")).nodeEngine()), 60_000);
  beforeEach(() => restart());
  const answer = async (lines: string) => {
    let said = "";
    for (const line of lines.split(" ;; ")) {
      const r = await evaluate(line, giac, { settings: DEFAULT_SETTINGS });
      said = r.ok ? r.outputText : r.error;
    }
    return said;
  };

  it.each(
    ("true*3|true+false|true*x|-true|2^true|√(true)|true!|sin(true)|(2>1)*3|x*(2=2)|{true,1}+1|[true,1]*2|sum({true,false})|true→w ;; w*3|{true,1}→l ;; l+1|" +
      "when(true,true,2)*3|seq(true,k,1,2)*2|Define g(x)=true*x ;; g(3)|Define g(x)=x*3 ;; g(true)|Define g(x)=(x>1)*x ;; g(3)|5→x ;; (x>1)*2|approx(true*3)|solve(true*x=3,x)|" +
      "solve(x=true,x)|derivative(true*x,x)|isPrime(7)+1|not true*3|({1,2,3}>2)*1|Σ(k>1,k,1,3)").split("|"),
  )("%s is an error", async (lines) => expect(await answer(lines)).toBe("Error: true and false can't be used in a calculation"));

  it.each([
    ["(x>1)*x|x=3", "Error: true and false can't be used in a calculation"],
    ["true and true", "true"],
    ["true=1", "false"],
    ["true≠false", "true"],
    ["x+1=true", "x+1=true"],
    ["{true,1}", "{true,1}"],
    ["dim({true,1})", "2"],
    ["when(true,1,2)", "1"],
    ["countIf({1,2,3},?>1)", "2"],
    ["true→w ;; w", "true"],
    ["Define g(x)=x*(x>1) ;; g(x)", "x*(x>1)"],
  ])("%s is %s", async (lines, want) => expect(await answer(lines)).toBe(want));
});
