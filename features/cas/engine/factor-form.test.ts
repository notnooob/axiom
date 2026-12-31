// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * factor()'s brackets and pairs, each form checked on a real CX II CAS; the
 * ones that need the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/factor-form
 */
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";
import { factorsWritten, minusAbove, partWritten } from "./factor-form";

describe("factorsWritten", () => {
  it.each([
    ["3-x^2", "-(x^2-3)"],
    ["1-2*x", "-(2*x-1)"],
    ["-5*x^2-3*x+1", "-(5*x^2+3*x-1)"],
    ["b-a", "-(a-b)"],
    ["(2-x)*(x+1)", "-(x-2)*(x+1)"],
    ["(2-x)^2", "(x-2)^2"],
    ["a-b", "a-b"],
    ["x^2*(x-3)", "x^2*(x-3)"],
    ["360", "360"],
  ])("%s is %s", (typed, want) => expect(print(factorsWritten(parse(typed)))).toBe(want));
  it.each([
    ["(6*x+√(6))*(6*x-√(6))/6", "(√(6)*x-1)*(√(6)*x+1)"],
    ["(2*x+√(6))*(2*x-√(6))/2", "(√(2)*x+√(3))*(√(2)*x-√(3))"],
    ["(x+2*√(3))*(x-2*√(3))", "(x-2*√(3))*(x+2*√(3))"],
    ["(x+√(3))*(x-√(3))", "(x+√(3))*(x-√(3))"],
    ["(2*x+√(3))*(2*x-√(3))", "(2*x+√(3))*(2*x-√(3))"],
    ["(x+2*√(3)-2)*(x-2*√(3)-2)", "(x+2*(√(3)-1))*(x-2*(√(3)+1))"],
    ["(x-√(2))*(x-1)*(x+1)*(x+√(2))", "(x-1)*(x+1)*(x+√(2))*(x-√(2))"],
  ])("%s by x is %s", (typed, want) => expect(print(factorsWritten(parse(typed), "x"))).toBe(want));
});

describe("comDenom's, getNum's and getDenom's minus", () => {
  it.each([
    ["-(3*x+2)/(x+1)", "(-3*x-2)/(x+1)"],
    ["-(2*x-7)/(x-2)", "(7-2*x)/(x-2)"],
    ["-(x^2-2*x-2)/(x+1)", "(-x^2+2*x+2)/(x+1)"],
    ["-(a-b)/(a*b)", "(b-a)/(a*b)"],
    ["-x/(x+1)", "-x/(x+1)"],
    ["-(x^2-1.2)/x", "-(x^2-1.2)/x"],
  ])("%s is %s", (typed, want) => expect(print(minusAbove(parse(typed)))).toBe(want));
  it.each([
    ["3-2*x", false, "-(2*x-3)"],
    ["-x^2-4*x+1", false, "-(x^2+4*x-1)"],
    ["2*x+1", false, "2*x+1"],
    ["1.5*x+2.25", false, "1.5*(x+1.5)"],
    ["3*x^2-1.5", false, "3*(x^2-0.5)"],
    ["3-1.5*x", false, "-1.5*(x-2.)"],
    ["3*x^3+1.5*x^2+5*x-6", false, "3*(x^3+0.5*x^2+5*x/3-2)"],
    ["x^2-1.5", false, "x^2-1.5"],
    ["0.5*x-3", true, "x-6."],
    ["4*x+0.5", true, "4*(x+0.125)"],
    ["0.2*x", true, "x"],
  ])("%s (under the bar: %s) is %s", (typed, below, want) => expect(print(partWritten(parse(typed), below))).toBe(want));
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
let giac: Giac;
describe.skipIf(!on)("factor by a letter on the engine", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });
  const answer = async (line: string) => {
    const r = await evaluate(line, giac, { settings: DEFAULT_SETTINGS });
    return r.ok ? r.outputText : r.error;
  };
  const cases: [string, string, string][] = [
    ["x^2-a", "x", "(x+√(a))*(x-√(a))"],
    ["x^2-4*a", "x", "(x-2*√(a))*(x+2*√(a))"],
    ["a*x^2-4", "x", "(√(a)*x-2)*(√(a)*x+2)"],
    ["a*x^2-b", "x", "(√(a)*x+√(b))*(√(a)*x-√(b))"],
    ["x^2-a/4", "x", "(2*x+√(a))*(2*x-√(a))/4"],
    ["y^2-x", "y", "(y+√(x))*(y-√(x))"],
    ["x^2+b*x+c", "x", "(2*x+√(b^2-4*c)+b)*(2*x-√(b^2-4*c)+b)/4"],
    ["a*x^2+b*x+c", "x", "(2*a*x+√(b^2-4*a*c)+b)*(2*a*x-√(b^2-4*a*c)+b)/(4*a)"],
    ["x^2+2*x-k", "x", "(x+√(k+1)+1)*(x-√(k+1)+1)"],
    ["x^2-a*x-1", "x", "(2*x+√(a^2+4)-a)*(2*x-√(a^2+4)-a)/4"],
    ["x^2+a", "x", "x^2+a"],
    ["x^3-2", "x", "(x-2^(1/3))*(x^2+2^(1/3)*x+2^(2/3))"],
    ["x^3+9", "x", "(x+3^(2/3))*(x^2-3^(2/3)*x+3*3^(1/3))"],
    ["x^4-32", "x", "(x-2*2^(1/4))*(x+2*2^(1/4))*(x^2+4*√(2))"],
    ["x^4-9", "x", "(x+√(3))*(x-√(3))*(x^2+3)"],
    ["x^2*y-3*y", "x", "(x+√(3))*(x-√(3))*y"],
  ];
  it.each(cases)("factor(%s,%s) is %s", async (of, by, want) => {
    expect(await answer(`factor(${of},${by})`)).toBe(want);
    // The same everywhere: at a point inside every root.
    expect(Math.abs(Number(await answer(`approx((${want})-(${of})|x=1.3 and y=2.2 and a=0.7 and b=2.9 and c=-1.2 and k=0.4)`)))).toBeLessThan(1e-9);
  });

  it("factors over square roots after a function solved a cubic", async () => {
    await answer("Define g(x)=solve(3*x^3+2*x^2-3*x+5=0,x)");
    expect(await answer("factor(x^2-11,x)")).toBe("(x+√(11))*(x-√(11))");
  });

  it.each([
    ["factor(2*x^2+3.5*x)", "2*x*(x+1.75)"],
    ["factor(-2*x^2+4*x-1.5)", "-2*(x-1.5)*(x-0.5)"],
    ["factor(4*x^2-9.)", "(2*x-3.)*(2*x+3.)"],
    ["factor(8*x^3-1.)", "(2*x-1.)*(4*x^2+2*x+1.)"],
    ["factor(5*x^2-7.)", "5*x^2-7."],
    ["factor(2*x+3.)", "2*x+3."],
    ["factor(2.*x^2-8)", "2*(x-2)*(x+2)"],
    ["factor(3.*x^2-6)", "3*(x^2-2)"],
    ["factor(2.*x^2-7)", "2.*(x-1.87083)*(x+1.87083)"],
    ["factor(100.*x^2-1)", "100.*(x-0.1)*(x+0.1)"],
  ])("%s is %s", async (entry, want) => expect(await answer(entry)).toBe(want));
});
