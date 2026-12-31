// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Numeric roots that are only rounding noise, and the conditions that leave a
 * root out. The answers need the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-noise
 */
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { edges, magnitude } from "./eval-noise";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";

describe("What a condition says about the variable", () => {
  it.each([
    ["x>0", ["> 0"]],
    ["0<x and x≤5", ["> 0", "≤ 5"]],
    ["0<x≤5", ["> 0", "≤ 5"]],
    ["x≠2 and k=3", ["≠ 2"]],
    ["x>y", ["> y"]],
    ["x+1>0", []],
  ])("%s", (cond, want) => {
    expect(edges(parse(cond), "x").map((e) => `${e.op} ${print(e.at)}`)).toEqual(want);
  });

  it("sizes what a sum is made from", () => {
    expect(magnitude(parse("(x-1)^2-2*x"), print)).toBe("(((abs(x)+abs(1))^2)+(abs(2)*abs(x)))");
  });
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
let giac: Giac;

describe.skipIf(!on)("On the engine", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });
  const answer = async (line: string) => {
    const r = await evaluate(line, giac, { settings: DEFAULT_SETTINGS });
    return r.ok ? print(r.output) : r.error;
  };

  it.each([
    ["solve(sin(x)=x,x)", "x=0."],
    ["solve(sin(x)=x,x)|x≥0", "x=0."],
    ["solve(sin(x)=x,x)|x>0", "false"],
    ["solve(sin(x)=x,x)|x<0", "false"],
    ["solve(cos(x)=1-x^2/2,x)|x>0", "false"],
    ["solve(tan(x)=x,x)|x>0 and x<5", "x=4.49341"],
    ["solve(2^x=x^2,x)|x>2", "x=4."],
    ["solve(2^x=x^2,x)|x>4", "false"],
    ["solve(2^x=x^2,x)|x≥4", "x=4."],
    ["solve(sin(x)=x/2,x)|x≠0", "x=-1.89549 or x=1.89549"],
    ["solve(x^2=0.000001,x)|x>0", "x=0.001"],
    ["zeros(sin(x)-x,x)|x>0", "{}"],
    ["nSolve(sin(x)=x,x)", "0."],
    ["nSolve(sin(x)=x,x)|x>0", '"No solution found"'],
    ["nSolve(2^x=x^2,x)|x>2", "4."],
  ])("%s is %s", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });
});
