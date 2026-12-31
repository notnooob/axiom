// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Powers with a letter in the exponent, each checked on a real CX II CAS.
 * Through the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/products
 */
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { canonical } from "./canonical";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";
import { toGiac } from "./translate";

const shown = (t: string) => print(parse(t));

describe("Powers brought together", () => {
  it.each([
    ["2^(x+1)", "2*2^x"],
    ["2^(x-1)", "2^x/2"],
    ["2^(3*x+2)", "4*8^x"],
    ["2^(-2*x)", "(1/4)^x"],
    ["(1/2)^x", "2^(-x)"],
    ["(3/2)^(-x)", "(2/3)^x"],
    ["(1/4)^x", "(1/4)^x"],
    ["8^(x/3)", "2^x"],
    ["2^(3*x/2)", "2^(3*x/2)"],
    ["4^(x+1/2)", "2*4^x"],
    ["2^(x+1/2)", "2^(x+1/2)"],
    ["√(2)^x", "2^(x/2)"],
    ["(2^x)^2", "4^x"],
    ["2^x*3^x", "6^x"],
    ["6^x/2^x", "3^x"],
    ["2^n*3^n/6^n", "1"],
    ["3^(x+1)/3^x", "3"],
    ["x/2^x", "x*2^(-x)"],
    ["ℯ^x*ℯ^2", "ℯ^(x+2)"],
    ["ℯ/ℯ^x", "ℯ^(1-x)"],
    ["2/ℯ^x", "2*ℯ^(-x)"],
    ["(x+1)/ℯ^x", "(x+1)*ℯ^(-x)"],
    ["(ℯ^x)^2/x", "ℯ^(2*x)/x"],
    ["ℯ^(3*ln(x))", "x^3"],
    ["ℯ^(-ln(x))", "1/x"],
    ["ℯ^(2*ln(x)+x)", "x^2*ℯ^x"],
    ["ℯ^(x*ln(2))", "2^x"],
    ["100*ℯ^(-ln(2)*t/30)", "100*2^(-t/30)"],
    ["a^x/a^2", "a^(x-2)"],
    ["x^(n+1)/x^n", "x"],
    ["(x^n)^2", "x^(2*n)"],
    ["x^(1/3)*√(x)", "x^(5/6)"],
    ["ℯ^(-0.05*x)", "0.951229424500714^x"],
    ["0.5^(x+1)", "0.5*0.5^x"],
    ["1.5^x*2^x", "3.^x"],
    ["ℯ^x-ℯ^(-x)", "2*sinh(x)"],
    ["3*ℯ^x+3*ℯ^(-x)+1", "6*cosh(x)+1"],
    ["ℯ^x-2*ℯ^(-x)", "ℯ^x-2*ℯ^(-x)"],
    ["x*2^x+2^x", "(x+1)*2^x"],
    ["ln(x)*ℯ^x", "ℯ^x*ln(x)"],
    ["2*ℯ^x+ℯ^(2*x)+1", "ℯ^(2*x)+2*ℯ^x+1"],
    // What every power has in it is taken out.
    ["ℯ^(x+h)-ℯ^x", "(ℯ^h-1)*ℯ^x"],
    ["(2^(x+h)-2^x)/h", "(2^h-1)*2^x/h"],
    ["(3*ℯ^(x+h)-3*ℯ^x)/h", "3*(ℯ^h-1)*ℯ^x/h"],
    ["(ℯ^(2*x+2*h)-ℯ^(2*x))/h", "(ℯ^(2*h)-1)*ℯ^(2*x)/h"],
    ["(ℯ^(-x-h)-ℯ^(-x))/h", "-(ℯ^h-1)*ℯ^(-x-h)/h"],
    ["ℯ^(x+1)-ℯ^x", "(ℯ-1)*ℯ^x"],
    ["a^(x+1)-a^x", "(a-1)*a^x"],
    ["2^(x+2)-2^x", "3*2^x"],
    ["ℯ^(x+1)+x", "ℯ^(x+1)+x"],
    ["ℯ^(2*x)-ℯ^x", "ℯ^(2*x)-ℯ^x"],
  ])("%s is %s", (typed, answer) => {
    expect(print(canonical(parse(typed)))).toBe(shown(answer));
  });
});

describe.runIf(process.env.AXIOM_BENCH)("On the engine, as the handheld answers", () => {
  let giac: Giac;
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });
  const answer = async (line: string) => {
    const r = await evaluate(line, giac, { settings: DEFAULT_SETTINGS });
    if (r.ok && r.definition) await giac(r.definition);
    return r.ok ? print(r.output) : r.error;
  };

  it("keeps the 0.95 of a model that decays by it", async () => {
    expect(await answer("Define mdl(x)=100*0.95^x")).toBe("Done");
    expect(await answer("mdl(x)")).toBe("100*0.95^x");
    expect(await answer("mdl(2)")).toBe("90.25");
    expect(await answer("d(mdl(x),x)")).toBe("-5.12933*0.95^x");
    expect(await answer("DelVar mdl")).toBe("Done");
  });
  it.each([
    ["factor(ℯ^(2*x)-1)", "(ℯ^x-1)*(ℯ^x+1)"],
    ["d(x*2^x,x)", "(ln(2)*x+1)*2^x"],
    ["2^(x+1)-2^x", "2^x"],
    ["∫(2^(x+1),x)", "2*2^x/(ln(2))"],
    ["expand((ℯ^x+1)^2)", "(ℯ^x)^2+2*ℯ^x+1"],
  ])("%s is %s", async (entry, want) => expect(await answer(entry)).toBe(want));

  it("A product is worth the same as it was typed", async () => {
    let seed = 5;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const pick = <T,>(xs: T[]) => xs[next(xs.length)]!;
    const base = () => pick(["2", "3", "4", "(1/2)", "(2/3)", "ℯ", "ℯ", "a", "x", "0.5", "1.5", "√(2)", "10"]);
    const power = () => pick(["x", "(-x)", "(x+1)", "(2*x-1)", "(x/2)", "(3*x/2+1/2)", "(y-x)", "(-2*x)", "(a*x)", "(x^2)", "(0.5*x)", "2", "(1/3)", "(x+0.5)", "(ln(x))", "(2*ln(y)-x)"]);
    for (let i = 0; i < 300; i++) {
      const typed = Array.from({ length: 1 + next(3) }, () => `${base()}^${power()}`).reduce((s, f) => `${s}${next(3) ? "*" : "/"}${f}`);
      const out = await answer(typed);
      const at = async (s: string) => Number(await giac(`evalf(subst(${toGiac(parse(s), { angle: "rad", mode: "auto" } as never)},[x,y,a],[1.37,2.21,0.63]))`));
      const [p, q] = [await at(typed), await at(out)];
      expect(Math.abs(p - q), `${typed} was ${out}`).toBeLessThan(1e-4 * (1 + Math.abs(p)));
    }
  }, 120_000);
});
