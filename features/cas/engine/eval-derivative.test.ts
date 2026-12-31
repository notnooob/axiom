// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Derivatives as they're written, each checked on a real CX II CAS. Through
 * the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-derivative
 */
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";
import { toGiac } from "./translate";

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
    ["derivative((x^2-1)/(x^2+1),x)", "4*x/(x^2+1)^2"],
    ["derivative(x^2*(x+1)^3,x)", "x*(x+1)^2*(5*x+2)"],
    ["derivative((x+1)^2*(x-3)^3,x)", "(x-3)^2*(x+1)*(5*x-3)"],
    ["derivative((2*x+1)^3*(x-1),x)", "(2*x+1)^2*(8*x-5)"],
    ["derivative((x^2+1)*(x-3),x)", "3*x^2-6*x+1"],
    ["derivative(x*(x+1),x)", "2*x+1"],
    ["derivative((x+1)*(x+2),x)", "2*x+3"],
    ["derivative((x+1)*(x+2)*(x+3),x)", "3*x^2+12*x+11"],
    ["derivative(x^2*(x+1),x)", "x*(3*x+2)"],
    ["derivative((x^2+3*x)^2,x)", "2*x*(x+3)*(2*x+3)"],
    ["derivative((x^2+3*x)^3,x,2)", "6*x*(x+3)*(5*x^2+15*x+9)"],
    ["derivative((x+1)/(x^2+2*x+2),x)", "-x*(x+2)/(x^2+2*x+2)^2"],
    ["derivative((3*x+2)/(2*x-5),x)", "-19/(2*x-5)^2"],
    ["derivative((x^2-4)/(x+1),x)", "(x^2+2*x+4)/(x+1)^2"],
    ["derivative(1/(x*(x+1)),x)", "-(2*x+1)/(x^2*(x+1)^2)"],
    ["derivative(1/(x^2*(x+1)),x)", "-(3*x+2)/(x^3*(x+1)^2)"],
    ["derivative(x/(x+1)^2,x)", "-(x-1)/(x+1)^3"],
    ["derivative(x/(x+1)^3,x)", "-(2*x-1)/(x+1)^4"],
    ["derivative(x^2/(x^2-4)^2,x)", "-2*x*(x^2+4)/(x^2-4)^3"],
    ["derivative(4/x+x^2,x)", "2*x-4/x^2"],
    ["derivative(4/x+x^2,x,2)", "8/x^3+2"],
    ["derivative(x+1/(x+1),x)", "1-1/(x+1)^2"],
    ["derivative(x^2+x/(x+1),x)", "1/(x+1)^2+2*x"],
    ["derivative(1/(x+1)+1/(x+2),x)", "-1/(x+2)^2-1/(x+1)^2"],
    ["derivative(sin(x)/x,x)", "cos(x)/x-sin(x)/x^2"],
    ["derivative(x/ln(x),x)", "1/(ln(x))-1/(ln(x))^2"],
    ["derivative(ℯ^x/(x+1),x)", "x*ℯ^x/(x+1)^2"],
    ["derivative(ℯ^x/x,x)", "(1/x-1/x^2)*ℯ^x"],
    ["derivative(x/ℯ^x,x)", "(1-x)*ℯ^(-x)"],
    ["derivative(ln(x)/(x+1),x)", "1/(x*(x+1))-ln(x)/(x+1)^2"],
    ["derivative(tan(x)/x,x)", "-(sin(x)*cos(x)-x)/(x^2*(cos(x))^2)"],
    ["derivative(sin(x)/cos(x),x)", "1/(cos(x))^2"],
    ["derivative((a*x+b)/(c*x+d),x)", "(a*d-b*c)/(c*x+d)^2"],
    ["derivative(a*x/(x^2+b^2),x)", "-a*(x^2-b^2)/(x^2+b^2)^2"],
    ["derivative(k/(x^2+k),x)", "-2*k*x/(x^2+k)^2"],
    ["derivative(x/√(x^2+1),x)", "1/(x^2+1)^(3/2)"],
    ["derivative(√(x)/x,x)", "-1/(2*x^(3/2))"],
    ["derivative(x^2*√(x),x)", "5*x^(3/2)/2"],
    ["derivative(√(x^2+1),x)", "x/(√(x^2+1))"],
    ["derivative(√((x+1)/(x-1)),x)", "-1/((x-1)^2*√((x+1)/(x-1)))"],
    ["d(√((x+1)/(x-1)),x)", "-1/((x-1)^2*√((x+1)/(x-1)))"],
    ["d(√(x/(x+1)),x)", "1/(2*(x+1)^2*√(x/(x+1)))"],
    ["derivative(abs(x),x)|x=0", "±1"],
    ["derivative(sinh⁻¹(2*x),x)", "2/(√(4*x^2+1))"],
    ["derivative((x^2+1)^(3/2),x)", "3*x*√(x^2+1)"],
    ["derivative(1/√(x),x)", "-1/(2*x^(3/2))"],
    ["derivative(1/√(x^2+1),x)", "-x/(x^2+1)^(3/2)"],
    ["derivative(1/√(x+1),x,2)", "3/(4*(x+1)^(5/2))"],
    ["derivative(√(x),x,2)", "-1/(4*x^(3/2))"],
    ["derivative(√(2*x+1),x,2)", "-1/(2*x+1)^(3/2)"],
    ["derivative(x*√(x+1),x,2)", "1/(2*√(x+1))+(x+2)/(4*(x+1)^(3/2))"],
    ["derivative((x-1)^2/(x+1),x)", "(x-1)*(x+3)/(x+1)^2"],
    ["derivative((x-1)^2/(x+1)^2,x)", "4*(x-1)/(x+1)^3"],
    ["derivative((x+2)^4,x,2)", "12*(x+2)^2"],
    ["derivative(x*(x+2)^4,x)", "(x+2)^3*(5*x+2)"],
    ["derivative(x*(x+2)^4,x,2)", "4*(x+2)^2*(5*x+4)"],
    ["derivative(1/(x^2-1),x)", "-2*x/(x^2-1)^2"],
    ["derivative(1/(2*x+3)^2,x)", "-4/(2*x+3)^3"],
    ["derivative(5/(2*x+3)^2,x,2)", "120/(2*x+3)^4"],
    ["derivative(x^3/3-1/x,x)", "x^2+1/x^2"],
    ["derivative((x^3+1)/x,x)", "(2*x^3-1)/x^2"],
    ["derivative((x^2+x+1)/x^2,x)", "-(x+2)/x^3"],
    ["derivative((x+1/x)^2,x)", "2*(x^2-1)*(x^2+1)/x^3"],
    ["derivative(x*(x-1)*(x-2),x)", "3*x^2-6*x+2"],
    ["derivative(ln(x^2+1),x,2)", "-2*(x^2-1)/(x^2+1)^2"],
    ["derivative(1/(x^2+1),x,2)", "2*(3*x^2-1)/(x^2+1)^3"],
    ["derivative(1/(x^2+1),x)", "-2*x/(x^2+1)^2"],
    ["derivative(9/(5*x-4),x,2)", "450/(5*x-4)^3"],
    ["derivative(9/(5*x-4),x)", "-45/(5*x-4)^2"],
    ["derivative(6*x^3+9/(5*x-4),x,2)", "450/(5*x-4)^3+36*x"],
    ["derivative(x/(x^2+1),x,2)", "2*x*(x^2-3)/(x^2+1)^3"],
    ["derivative(x/(x^2+1),x)", "-(x^2-1)/(x^2+1)^2"],
    ["derivative((x+1)/(x-1),x)", "-2/(x-1)^2"],
    ["derivative((x+1)/(x-1),x,2)", "4/(x-1)^3"],
    ["derivative(x^2/(x+3),x)", "x*(x+6)/(x+3)^2"],
    ["derivative(x^2/(x+3),x,2)", "18/(x+3)^3"],
    ["derivative(√(x^2+1),x,2)", "1/(x^2+1)^(3/2)"],
    ["derivative(tan⁻¹(x),x,2)", "-2*x/(x^2+1)^2"],
    ["derivative(1/x^2,x,2)", "6/x^4"],
    ["derivative(x*ln(x),x,2)", "1/x"],
    ["derivative(x^2*ℯ^x,x,2)", "(x^2+4*x+2)*ℯ^x"],
    ["derivative(sin(x)*ℯ^x,x,2)", "2*ℯ^x*cos(x)"],
    ["derivative(1/(x^2-4),x,2)", "2*(3*x^2+4)/(x^2-4)^3"],
    ["derivative(1/((x-1)*(x+2)),x)", "-(2*x+1)/((x-1)^2*(x+2)^2)"],
    ["derivative((x^2+1)/(x^2-1),x)", "-4*x/(x^2-1)^2"],
    ["derivative(1/(x^2+x+1),x)", "-(2*x+1)/(x^2+x+1)^2"],
    ["derivative(1/(x^2+x+1),x,2)", "6*x*(x+1)/(x^2+x+1)^3"],
    ["derivative(ln(x)/x,x)", "1/x^2-ln(x)/x^2"],
    ["derivative(ln(x)/x,x,2)", "2*ln(x)/x^3-3/x^3"],
    ["derivative(x^3*(x-2)^2,x)", "x^2*(x-2)*(5*x-6)"],
    ["derivative((2*x+1)^3,x)", "6*(2*x+1)^2"],
    ["derivative((2*x+1)^3,x,2)", "24*(2*x+1)"],
    ["derivative(cos(x)/x,x)", "-cos(x)/x^2-sin(x)/x"],
    ["derivative(x/√(x+1),x)", "(x+2)/(2*(x+1)^(3/2))"],
    ["derivative(x^3/(x^2+1),x)", "x^2*(x^2+3)/(x^2+1)^2"],
    ["derivative(1/(a*x+b),x)", "-a/(a*x+b)^2"],
    ["derivative(1/(a*x+b),x,2)", "2*a^2/(a*x+b)^3"],
    ["derivative(1/(x^3+1),x)", "-3*x^2/(x^3+1)^2"],
  ])("%s is %s", async (entry, want) => expect(await answer(entry)).toBe(want));

  it("A derivative is worth what Giac's is", async () => {
    let seed = 23;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const factor = () => ["x","2","3","a","(x+1)","(x-2)^2","(2*x-4)","(3-x)","(x^2-1)","(x+1/x)","√(x)","√(x+1)","ℯ^x","ln(x)","sin(x)","(x+a)","(1-x)^3","x^2"][next(18)]!;
    const number = async (g: string) => Number(await giac(`evalf(subst(${g},[x,a],[1.37,0.63]))`));
    const inGiac = (s: string) => toGiac(parse(s), { angle: "rad", mode: "auto" } as never);
    for (let i = 0; i < 200; i++) {
      const typed = Array.from({ length: 2 + next(3) }, factor).reduce((s, f) => `${s}${next(2) ? "*" : "/"}${f}`);
      const n = 1 + next(2);
      const out = await answer(`derivative(${typed},x,${n})`);
      const [p, q] = [await number(`diff(${inGiac(typed)},x,${n})`), await number(inGiac(out))];
      if (Number.isFinite(p)) expect(Math.abs(p - q), `${typed} was ${out}`).toBeLessThan(1e-7 * (1 + Math.abs(p)));
    }
  }, 120_000);
});
