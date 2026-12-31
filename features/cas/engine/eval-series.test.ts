// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * taylor about a point, each checked on a real CX II CAS. Through the
 * engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-series
 */
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";
import { toGiac } from "./translate";

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
let giac: Giac;
describe.skipIf(!on)("taylor on the engine", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });
  const answer = async (line: string) => {
    const r = await evaluate(line, giac, { settings: DEFAULT_SETTINGS });
    return r.ok ? print(r.output) : r.error;
  };

  it.each([
    // The point keeps its fraction inside the bracket.
    ["taylor(sin(x),x,3,π/2)", "1-(x-π/2)^2/2"],
    ["taylor(cos(x),x,3,π/4)", "√(2)/2-√(2)*(x-π/4)/2-√(2)*(x-π/4)^2/4+√(2)*(x-π/4)^3/12"],
    ["taylor(1/x,x,2,1/3)", "3-9*(x-1/3)+27*(x-1/3)^2"],
    ["taylor(x*sin(x),x,3,π/2)", "π/2+x-π/2-π*(x-π/2)^2/4-(x-π/2)^3/2"],
    // A lone x−a stays out of the constant.
    ["taylor(1/x,x,3,1)", "1-(x-1)+(x-1)^2-(x-1)^3"],
    ["taylor(1/x,x,2,-1)", "-1-(x+1)-(x+1)^2"],
    ["taylor(x^2-x+3,x,2,1)", "3+x-1+(x-1)^2"],
    ["taylor(-ln(x),x,3,1)", "-(x-1)+(x-1)^2/2-(x-1)^3/3"],
    ["taylor(-ln(x),x,2,1)", "(x-1)^2/2-x+1"],
    ["taylor(sin(x),x,3,π)", "(x-π)^3/6-x+π"],
    ["taylor(cos(x),x,1,π/2)", "-(x-π/2)"],
    // ℯ to a number turns the order round; ℯ and ℯ^a don't.
    ["taylor(ℯ^x,x,4,2)", "ℯ^2*(x-2)^4/24+ℯ^2*(x-2)^3/6+ℯ^2*(x-2)^2/2+ℯ^2*(x-2)+ℯ^2"],
    ["taylor(ℯ^x,x,2,-1)", "ℯ^(-1)*(x+1)^2/2+ℯ^(-1)*(x+1)+ℯ^(-1)"],
    ["taylor(ℯ^x+x,x,2,2)", "ℯ^2*(x-2)^2/2+(ℯ^2+1)*(x-2)+ℯ^2+2"],
    ["taylor(ℯ^2*ℯ^x,x,3)", "ℯ^2*x^3/6+ℯ^2*x^2/2+ℯ^2*x+ℯ^2"],
    ["taylor(ℯ^2*sin(x),x,3)", "ℯ^2*x-ℯ^2*x^3/6"],
    ["taylor(ℯ^x+x,x,2,1)", "ℯ+1+(ℯ+1)*(x-1)+ℯ*(x-1)^2/2"],
    ["taylor(ℯ^x,x,3,a)", "ℯ^a+ℯ^a*(x-a)+ℯ^a*(x-a)^2/2+ℯ^a*(x-a)^3/6"],
    ["taylor(1/x,x,3,b)", "1/b-(x-b)/b^2+(x-b)^2/b^3-(x-b)^3/b^4"],
    ["taylor(1/(x+a),x,2,1)", "1/(a+1)-(x-1)/(a+1)^2+(x-1)^2/(a+1)^3"],
    ["taylor(a*x^2+b*x+c,x,2,1)", "a+b+c+(2*a+b)*(x-1)+a*(x-1)^2"],
    // As they were.
    ["taylor(ln(x),x,3,1)", "x-1-(x-1)^2/2+(x-1)^3/3"],
    ["taylor(√(x),x,3,4)", "2+(x-4)/4-(x-4)^2/64+(x-4)^3/512"],
    ["taylor(sin(x),x,5)", "x-x^3/6+x^5/120"],
    ["taylor(ℯ^x,x,2,2)|x=3", "5*ℯ^2/2"],
    // No polynomial there: the entry comes back with its point.
    ["taylor(f(x),x,2,a)", "taylor(f(x),x,2,a)"],
    ["taylor(1/(1-x),x,3,1)", "taylor(-1/(x-1),x,3,1)"],
    ["taylor(1/(x-2),x,3,2)", "taylor(1/(x-2),x,3,2)"],
    ["taylor(tan(x),x,2,π/2)", "taylor(tan(x),x,2,π/2)"],
    ["taylor(√(x),x,3)", "taylor(√(x),x,3,0)"],
    ["taylor(ln(x),x,2)", "taylor(ln(x),x,2,0)"],
    ["taylor(abs(x),x,2)", "taylor(abs(x),x,2,0)"],
  ])("%s is %s", async (entry, wanted) => expect(await answer(entry)).toBe(wanted));

  it("is the same polynomial as the engine's, for every function and point", async () => {
    const wrong: string[] = [];
    for (const f of ["sin(x)", "cos(2*x)", "ℯ^x", "ℯ^(-x)", "x*ℯ^x", "ln(x+3)", "√(x+3)", "1/(x+4)", "tan(x/3)", "x^4-2*x", "-ln(x+3)", "(x+4)^(1/3)"])
      for (const at of ["1", "-1", "2", "1/2", "-1/2", "π/2", "π/6", "-π/3", "√(2)", "ln(2)", "ℯ"])
        for (const n of [1, 2, 3]) {
          const entry = `taylor(${f},x,${n},${at})`;
          const off = await giac(`evalf(subst((${toGiac(parse(await answer(entry)), DEFAULT_SETTINGS)})-(${toGiac(parse(entry), DEFAULT_SETTINGS)}),x=0.7))`);
          if (!(Math.abs(Number(off)) < 1e-9)) wrong.push(`${entry} ${off}`);
        }
    expect(wrong).toEqual([]);
  });
});
