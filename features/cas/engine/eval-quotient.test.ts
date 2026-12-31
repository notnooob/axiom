// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Quotients and their brackets, each checked on a real CX II CAS. Through
 * the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-quotient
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
    ["x/(x+1)^2", "x/(x+1)^2"],
    ["(x-1)^2/(x+1)", "(x-1)^2/(x+1)"],
    ["(x-1)^2/(x+1)^2", "(x-1)^2/(x+1)^2"],
    ["x/(x+1)^3", "x/(x+1)^3"],
    ["5/(2*x+3)^2", "5/(2*x+3)^2"],
    ["(x+1/x)^2", "(x^2+1)^2/x^2"],
    ["x^2/(x^2-4)^2", "x^2/(x^2-4)^2"],
    ["(2*x+4)/(x+1)^2", "2*(x+2)/(x+1)^2"],
    ["(x+1)^2/x", "(x+1)^2/x"],
    ["(x+1)^2/(x*(x-1))", "(x+1)^2/(x*(x-1))"],
    ["1/((x-1)*(x+2))", "1/((x-1)*(x+2))"],
    ["1/((x-1)^2*(x+2))", "1/((x-1)^2*(x+2))"],
    ["x/((x-1)*(x+2))", "x/((x-1)*(x+2))"],
    ["(x+1)*(x+2)/(x-3)", "(x+1)*(x+2)/(x-3)"],
    ["(x^2-1)/(x+1)", "x-1"],
    ["(x^2-1)/(x+2)", "(x^2-1)/(x+2)"],
    ["(x^2+3*x)/(x+1)", "x*(x+3)/(x+1)"],
    ["(x^2-4)/(x^2+x-6)", "(x+2)/(x+3)"],
    ["x*(x+1)^2", "x*(x+1)^2"],
    ["x^2*(x+1)^3", "x^2*(x+1)^3"],
    ["2*(x+1)^2", "2*(x+1)^2"],
    ["(x+1)^2/2", "(x+1)^2/2"],
    ["(2*x+4)^2/3", "4*(x+2)^2/3"],
    ["(x+1)^2/(2*x+2)", "(x+1)/2"],
    ["(x+2)^4/(x+2)^2", "(x+2)^2"],
    ["ln(x)/(x+1)^2", "ln(x)/(x+1)^2"],
    ["sin(x)/(x+1)^2", "sin(x)/(x+1)^2"],
    ["√(x)/(x+1)^2", "√(x)/(x+1)^2"],
    ["(x+1)/√(x)", "(x+1)/(√(x))"],
    ["1/√(x+1)^3", "1/(x+1)^(3/2)"],
    ["a/(x+1)^2", "a/(x+1)^2"],
    ["(a*x+b)/(x+1)^2", "(a*x+b)/(x+1)^2"],
    ["1/x+1/(x+1)^2", "1/(x+1)^2+1/x"],
    ["(x+1)/(x^2+2*x+1)", "1/(x+1)"],
    ["(x+1)/(x^2+3*x+2)", "1/(x+2)"],
    ["x^2+2*x+1", "x^2+2*x+1"],
    ["1/(x^2+2*x+1)", "1/(x^2+2*x+1)"],
    ["x/(x^2+2*x+1)", "x/(x^2+2*x+1)"],
    ["x*ℯ^x/(x+1)^2", "x*ℯ^x/(x+1)^2"],
    ["((x+h)^2-x^2)/h", "2*x+h"],
    ["1/(1+1/x)", "x/(x+1)"],
    ["1/(1/x+1/y)", "x*y/(x+y)"],
    ["x/(1+1/x)", "x^2/(x+1)"],
    ["(1+1/x)/(1-1/x)", "(x+1)/(x-1)"],
    ["(1/x+1)*(x+2)", "(x+1)*(x+2)/x"],
    ["(x+1)/x/(x+2)", "(x+1)/(x*(x+2))"],
    ["1/x/(x+1)", "1/(x*(x+1))"],
    ["(1/x)^2", "1/x^2"],
    ["(x/(x+1))^2", "x^2/(x+1)^2"],
    ["((x+1)/(x-1))^2", "(x+1)^2/(x-1)^2"],
    ["((x+1)/(x-1))^2*(x-1)", "(x+1)^2/(x-1)"],
    ["(2*x+2)/(x+1)", "2"],
    ["(2*x+2)/(3*x+3)", "2/3"],
    ["(x^2+2*x+1)/(x+1)", "x+1"],
    ["(x^2+2*x+1)/(x+1)^2", "1"],
    ["(x^2+2*x+1)/(x+2)^2", "(x^2+2*x+1)/(x+2)^2"],
    ["(x^3-1)/(x-1)", "x^2+x+1"],
    ["(x^3-1)/(x-1)^2", "(x^2+x+1)/(x-1)"],
    ["(x^2-5*x+6)/(x-3)", "x-2"],
    ["(x^2-5*x+6)/(x^2-9)", "(x-2)/(x+3)"],
    ["(x-3)*(x+2)/(x^2-9)", "(x+2)/(x+3)"],
    ["(x-3)*(x+2)/((x-3)*(x+5))", "(x+2)/(x+5)"],
    ["(a+b)^2/(a^2-b^2)", "(a+b)/(a-b)"],
    ["(a^2-b^2)/(a-b)", "a+b"],
    ["(a^2+2*a*b+b^2)/(a+b)", "a+b"],
    ["(x+y)^2/(x*y)", "(x+y)^2/(x*y)"],
    ["(x^2-y^2)/(x+y)^2", "(x-y)/(x+y)"],
    ["x^2*(x+1)/(x*(x+2))", "x*(x+1)/(x+2)"],
    ["(x^2+x)/(x^2-x)", "(x+1)/(x-1)"],
    ["x*(x+1)/(x^2-1)", "x/(x-1)"],
    ["4*(x+1)/(6*(x+2)^2)", "2*(x+1)/(3*(x+2)^2)"],
    ["(6*x+4)/(4*(x+2)^2)", "(3*x+2)/(2*(x+2)^2)"],
    ["(1-x)/(x-1)", "-1"],
    ["(1-x)/(x+1)^2", "-(x-1)/(x+1)^2"],
    ["(3-x)^2/(x-3)", "x-3"],
    ["(2-x)/(x^2-4)", "-1/(x+2)"],
    ["(x+1)^2*(x-1)/(x+1)", "(x-1)*(x+1)"],
    ["(x+1)^(1/2)/(x+1)", "1/(√(x+1))"],
    ["(x+1)/√(x+1)", "√(x+1)"],
    ["x/√(x)", "√(x)"],
    ["(x+1)^2/(x+1)^(3/2)", "√(x+1)"],
    ["(x^2+1)^2/(x^2+1)", "x^2+1"],
    ["sin(x)*(x+1)/(x+1)^2", "sin(x)/(x+1)"],
    ["(ℯ^(2*x)-1)/(ℯ^x-1)", "ℯ^x+1"],
    ["(x^4-1)/(x^2+1)", "x^2-1"],
    ["1/((x+1)^2*(x+1))", "1/(x+1)^3"],
    ["-1/(x+1)^2", "-1/(x+1)^2"],
    ["-(x+2)/(x+1)^2", "-(x+2)/(x+1)^2"],
    ["(-x-2)/(x+1)^2", "-(x+2)/(x+1)^2"],
    ["(-x-2)/(-x+1)^2", "-(x+2)/(x-1)^2"],
    ["1/(2-x)", "-1/(x-2)"],
    ["1/(2-x)^2", "1/(x-2)^2"],
    ["1/(2-x)^3", "-1/(x-2)^3"],
    ["3/(4-2*x)", "-3/(2*(x-2))"],
    ["getNum((2*x+4)/(x+1))", "2*(x+2)"],
    ["getNum((3-6*x)/(x+1))", "-3*(2*x-1)"],
    ["getDenom((x+1)/(4-2*x))", "2*(x-2)"],
    ["getNum((x^2+x)/(x+3))", "x*(x+1)"],
    ["getDenom((x+1)/(2*x^2+4*x))", "2*x*(x+2)"],
    ["getNum(1/x+1/y)", "x+y"],
    ["getDenom(1/x+1/y)", "x*y"],
    ["getDenom((x+1)/(3*x+6)^2)", "9*(x+2)^2"],
    ["getDenom(1/(x^2-2*x+1.5))", "x^2-2*x+1.5"],
    ["getNum((x^2-2*x+1.5)/x)", "x^2-2*x+1.5"],
    // A sum of fractions times numbers and other letters: each term has them.
    ["(1/(x+h)-1/x)/h", "1/(h*(x+h))-1/(h*x)"],
    ["(1/(a+h)-1/a)/h", "1/((a+h)*h)-1/(a*h)"],
    ["(1/√(x+h)-1/√(x))/h", "1/(h*√(x+h))-1/(h*√(x))"],
    ["3*(1/(x+1)+1/(x+2))", "3/(x+2)+3/(x+1)"],
    ["-2*(1/(x+1)-1/(x-1))", "2/(x-1)-2/(x+1)"],
    ["(1/(x+1)+x)/2", "1/(2*(x+1))+x/2"],
    ["(1/(2+h)-1/2)/h", "-1/(2*(h+2))"],
    ["(1/(x+1)+1/x)/x", "(2*x+1)/(x^2*(x+1))"],
    ["(1/x+1/y)/z", "(x+y)/(x*y*z)"],
    ["(1/x-1/a)/(x-a)", "-1/(a*x)"],
    ["limit((1/(x+h)-1/x)/h,h,0)", "-1/x^2"],
    ["limit((1/(x+h)^2-1/x^2)/h,h,0)", "-2/x^3"],
    ["limit((1-cos(x))/x^2,x,3)", "-(cos(3)-1)/9"],
    ["expand((4*x^2+0.5*x-1)/(2*x-6))", "18.25/(x-3)+2*x+6.25"],
    ["expand((6*x+0.5)/(3*x-3))", "2.16667/(x-1)+2"],
    ["expand((-4*x-1.5)/(-3*x+6))", "3.16667/(x-2)+4/3"],
  ])("%s is %s", async (entry, want) => expect(await answer(entry)).toBe(want));

  it("A function of getDenom is given its number before the fraction is worked out", async () => {
    await answer("Define g(x)=getDenom((4*x^2-2*x+6)/(4*x^2-1.5))");
    expect(await answer("g(2)")).toBe("1");
  });

  it("A quotient is worth the same as it was typed", async () => {
    let seed = 23;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const factor = () => ["x","2","3","a","(x+1)","(x-2)^2","(2*x-4)","(3-x)","(x^2-1)","(x+1/x)","√(x)","√(x+1)","ℯ^x","ln(x)","sin(x)","(x+a)","(1-x)^3","x^2"][next(18)]!;
    const number = async (g: string) => Number(await giac(`evalf(subst(${g},[x,a],[1.37,0.63]))`));
    const inGiac = (s: string) => toGiac(parse(s), { angle: "rad", mode: "auto" } as never);
    for (let i = 0; i < 200; i++) {
      const typed =
        i % 4 === 3
          ? `${next(2) ? "-" : ""}(${factor()}/${factor()}${next(2) ? "+" : "-"}${factor()}/${factor()})${next(2) ? "*" : "/"}${["a", "3", "x", "2*a", "a^2", "√(2)"][next(6)]!.replace("2*a", "(2*a)")}`
          : Array.from({ length: 2 + next(3) }, factor).reduce((s, f) => `${s}${next(2) ? "*" : "/"}${f}`);
      const out = await answer(typed);
      const [p, q] = [await number(inGiac(typed)), await number(inGiac(out))];
      if (Number.isFinite(p)) expect(Math.abs(p - q), `${typed} was ${out}`).toBeLessThan(1e-7 * (1 + Math.abs(p)));
    }
  }, 120_000);
});
