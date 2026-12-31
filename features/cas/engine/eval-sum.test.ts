// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Sums, and what a bracket gives up beside a factor, each checked on a real
 * CX II CAS. Through the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-sum
 */
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { canonical } from "./canonical";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";
import { toGiac } from "./translate";

describe("What a sum gives up", () => {
  it.each([
    ["(4*x+2)/2", "2*x+1"],
    ["(4*x+8)/6", "2*(x+2)/3"],
    ["(4*x+2)/4", "(2*x+1)/2"],
    ["2*(4*x+8)", "8*(x+2)"],
    ["(x^2+x)/3", "x*(x+1)/3"],
    ["(a*x+a)/b", "a*(x+1)/b"],
    ["(4-x)*3", "-3*(x-4)"],
    ["(1-x)/(2-x)", "(x-1)/(x-2)"],
    ["(2*x+4)^2", "4*(x+2)^2"],
    ["(4-4*x)^3", "-64*(x-1)^3"],
    ["(x+1/2)^2", "(2*x+1)^2/4"],
    ["(x+3)*(x+1)", "(x+1)*(x+3)"],
    ["(x+1)*(2*x+2)", "2*(x+1)^2"],
    ["(2*x+2)/(4*x)", "(x+1)/(2*x)"],
    // On its own, beside a function alone, or as the coefficient of x, it stays.
    ["4*x+8", "4*x+8"],
    ["(4*x+4)*ℯ^x", "(4*x+4)*ℯ^x"],
    ["(2*a+4*b)*x", "(2*a+4*b)*x"],
    ["(4*√(2)+4)*x", "(4*√(2)+4)*x"],
    // |u| is u·sign(u).
    ["abs(x)/x", "sign(x)"],
    ["x/abs(x)", "sign(x)"],
    ["abs(x)/x^2", "1/(abs(x))"],
    ["x*sign(x)", "abs(x)"],
    ["abs(x)*sign(x)", "x"],
    ["2*abs(2*x-1)/(2*x-1)", "2*sign(2*x-1)"],
    ["x*abs(x)", "x*abs(x)"],
  ])("%s is %s", (typed, want) => expect(print(canonical(parse(typed)))).toBe(want));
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
    // Multiplied out beside anything else.
    ["2*(x+1)+x", "3*x+2"],
    ["(x+1)^2+3", "x^2+2*x+4"],
    ["(x+h)^2-x^2", "2*h*x+h^2"],
    ["(x+1)^2-3*(x+1)+2", "x^2-x"],
    ["100-(x+3)^2", "-x^2-6*x+91"],
    // But not a bracket that's the only term without the main variable.
    ["a+(b+c)/2", "a+(b+c)/2"],
    ["a-2*(b+c)", "a-2*(b+c)"],
    ["x+(y+1)/3", "x+(y+1)/3"],
    ["a*b+(b+c)/2", "a*b+(b+c)/2"],
    ["(b+c)^2+a", "a+(b+c)^2"],
    ["a+0.5*(b+c)", "a+0.5*(b+c)"],
    ["3+(b+c)/2", "b/2+c/2+3"],
    ["(√(2)+1)^2+x", "x+2*√(2)+3"],
    ["2*(x+1)+y", "2*x+y+2"],
    ["a+(b+c)/2+(d+f)/2", "a+b/2+c/2+d/2+f/2"],
    ["1-(1-x)^2", "2*x-x^2"],
    ["(x+1)^2/2+x", "x^2/2+2*x+1/2"],
    ["(x+1)/2+(x-1)/3", "5*x/6+1/6"],
    ["y=2*(x-1)+3", "y=2*x+1"],
    ["{2*(x+1)+x,1}", "{3*x+2,1}"],
    ["√(2*(x+1)+x)", "√(3*x+2)"],
    ["(2*(x+1)+x)/3", "(3*x+2)/3"],
    ["1.5*(x+2)+1", "1.5*x+4."],
    ["2*(x+1)", "2*(x+1)"],
    ["2*(x+1)=x+3", "2*(x+1)=x+3"],
    // What's in every term stays outside.
    ["x*(x+1)+x", "x*(x+2)"],
    ["x*(x+1)-x", "x^2"],
    ["n*(n+1)/2+n", "n*(n+3)/2"],
    ["2*π*r*(r+h)+2*π*r^2", "2*π*r*(2*r+h)"],
    ["a*(x+1)+b*(x+1)", "(a+b)*(x+1)"],
    // Collected by the main variable.
    ["a*x+b*x+c", "(a+b)*x+c"],
    ["x-k*x", "(1-k)*x"],
    ["√(2)*x+x", "(√(2)+1)*x"],
    ["a*b+a*c+k", "a*(b+c)+k"],
    ["x/a+x/b", "(1/a+1/b)*x"],
    ["(x+2)*(y+3)+1", "x*(y+3)+2*y+7"],
    ["u*v+v*w", "u*v+v*w"],
    // Functions and letters don't mix.
    ["(x+1)*sin(x)+x", "(x+1)*sin(x)+x"],
    ["(x+1)*sin(x)+sin(x)", "(x+2)*sin(x)"],
    ["x*ln(x)+ln(x)", "(x+1)*ln(x)"],
    ["(x+1)^2+sin(x)", "sin(x)+(x+1)^2"],
    ["2*(sin(x)+1)+3", "2*sin(x)+5"],
    ["(sin(x)+cos(x))^2+1", "2*sin(x)*cos(x)+2"],
    ["(ℯ^x+1)^2+1", "ℯ^(2*x)+2*ℯ^x+2"],
    // Fractions stay apart.
    ["1/x+1/y", "1/x+1/y"],
    ["x+1/x", "x+1/x"],
    ["a/b+c", "a/b+c"],
    ["1/x+2/x", "3/x"],
    ["1-1/(x+1)", "1-1/(x+1)"],
    ["0.5+1/x", "1/x+0.5"],
    ["x/(x+1)+x", "-1/(x+1)+x+1"],
    ["3-(x+2)/(x-1)", "2-3/(x-1)"],
    ["(x+1)/x+1", "(2*x+1)/x"],
    ["1/(x^2-1)+1/(x-1)", "(x+2)/((x-1)*(x+1))"],
    ["1/(x+1)^2+1/(x+1)", "(x+2)/(x+1)^2"],
    ["1/(1/a+1/b)", "a*b/(a+b)"],
    ["d(abs(x),x)", "sign(x)"],
    ["completeSquare(2*x^2+3*x+1,x)", "2*(x+3/4)^2-1/8"],
    ["comDenom(1/(2*x+2)+x)", "(2*x^2+2*x+1)/(2*x+2)"],
  ])("%s is %s", async (entry, want) => expect(await answer(entry)).toBe(want));

  it("A sum is worth the same as it was typed", async () => {
    let seed = 11;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const pick = <T,>(xs: T[]) => xs[next(xs.length)]!;
    const atom = () => pick(["x", "y", "a", "2", "3", "x^2", "√(x)", "sin(x)", "cos(x)", "ℯ^x", "(x+1)", "(2*x-4)", "(3-x)", "(x+y)", "(a-1)", "(x^2-1)", "(x+1/2)", "abs(x)", "(sin(x)+1)", "(y+3)^2", "(x-1)^3", "π"]);
    const term = () => Array.from({ length: 1 + next(3) }, atom).reduce((s, f) => `${s}${next(3) ? "*" : "/"}${f}`);
    for (let i = 0; i < 400; i++) {
      const typed = Array.from({ length: 2 + next(3) }, term).reduce((s, t) => `${s}${next(2) ? "+" : "-"}${t}`);
      const out = await answer(typed);
      const at = async (s: string) => Number(await giac(`evalf(subst(${toGiac(parse(s), { angle: "rad", mode: "auto" } as never)},[x,y,a],[1.37,2.21,-0.63]))`));
      const [p, q] = [await at(typed), await at(out)];
      if (Number.isFinite(p)) expect(Math.abs(p - q), `${typed} was ${out}`).toBeLessThan(1e-7 * (1 + Math.abs(p)));
    }
  }, 120_000);
});
