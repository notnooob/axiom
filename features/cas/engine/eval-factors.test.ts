// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * factor() over the decimals: the splitting itself, and, checked on a real
 * CX II CAS, through the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-factors
 */
import { beforeAll, describe, expect, it } from "vitest";
import { print } from "../math/print";
import { rootsOf, splitUp } from "./eval-factors";
import { DEFAULT_SETTINGS, evaluate, type Giac, type Settings } from "./evaluate";

const multiplied = (ps: number[][]): number[] =>
  ps.reduce((a, b) => {
    const out = Array<number>(a.length + b.length - 1).fill(0);
    a.forEach((x, i) => b.forEach((y, j) => (out[i + j]! += x * y)));
    return out;
  }, [1]);

describe("splitUp", () => {
  it("gives factors whose product is the polynomial", () => {
    for (const p of [[-2, 0, 1], [-2, 0, 0, 1], [-4, 0, 0, 0, 1], [6.5, 0, 5, 0, 1], [-1, -1, 0, 0, 0, 1], [2, 0, 0, 0, 0, 0, 1], [1, 0, 3, 0, 0, 0, 1], [16, 0, 0, 0, 1], [-1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], [5, 0, -5, 0, 1], [1, -3, 0, 1], [1, 1, 0, 0, 0, 0, 1]]) {
      const back = multiplied(splitUp(p)!);
      expect(back).toHaveLength(p.length);
      back.forEach((c, i) => expect(c).toBeCloseTo(p[i]!, 9));
    }
  });
  it("leaves x⁴+1 and x²+x+1 whole", () => {
    expect(splitUp([1, 0, 0, 0, 1])).toEqual([[1, 0, 0, 0, 1]]);
    expect(splitUp([1, 1, 1])).toHaveLength(1);
  });
  it("finds every root", () => {
    expect(rootsOf([-6, 11, -6, 1])!.map((z) => z.re).sort().map((x) => Number(x.toFixed(9)))).toEqual([1, 2, 3]);
  });
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
let giac: Giac;
describe.skipIf(!on)("factor on the engine", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });
  const answer = async (line: string, settings: Settings = DEFAULT_SETTINGS) => {
    const r = await evaluate(line, giac, { settings });
    return r.ok ? print(r.output) : r.error;
  };

  it.each([
    // Giac's decimal factors lose one of ±r, or repeat a conjugate.
    ["factor(x^4-1.)", "(x-1.)*(x+1.)*(x^2+1.)"],
    ["factor(x^4-4.)", "(x-1.41421)*(x+1.41421)*(x^2+2.)"],
    ["factor(x^4-16.)", "(x-2.)*(x+2.)*(x^2+4.)"],
    ["factor(x^4-1.,x)", "(x-1.)*(x+1.)*(x^2+1.)"],
    ["factor(x^4-4.*y^4)", "(x-1.41421*y)*(x+1.41421*y)*(x^2+2.*y^2)"],
    ["factor(x^4+x^2+2.)", "(x^2-1.35219*x+1.41421)*(x^2+1.35219*x+1.41421)"],
    ["factor(x^4+x^2+1.)", "(x^2+x+1.)*(x^2-x+1.)"],
    ["factor(x^6+3*x^2+1.)", "(x^2+0.322185)*(x^4-0.322185*x^2+3.1038)"],
    // Repeated factors stay together.
    ["factor((x-1.)^3)", "(x-1.)^3"],
    ["factor((x-0.1)^4)", "(x-0.1)^4"],
    ["factor(x*(x-0.5)^3)", "x*(x-0.5)^3"],
    // What isn't taken apart.
    ["factor(x^4+1.)", "x^4+1."],
    ["factor(x^4+2.)", "x^4+2."],
    ["factor(2*x^2+3.)", "2*x^2+3."],
    ["factor(x^5-1.)", "(x-1.)*(x^4+x^3+x^2+x+1.)"],
    ["factor(x^6+2.)", "(x^2+1.25992)*(x^4-1.25992*x^2+1.5874)"],
    ["factor(x^4+16.)", "(x^2-2.82843*x+4.)*(x^2+2.82843*x+4.)"],
    // Another letter outside.
    ["factor(x^2*y-2.*y)", "(x-1.41421)*(x+1.41421)*y"],
    ["factor(a*x^2-2.*a)", "a*(x-1.41421)*(x+1.41421)"],
    // As they were.
    ["factor(x^2-2.)", "(x-1.41421)*(x+1.41421)"],
    ["factor(3*x^2-6.)", "3*(x-1.41421)*(x+1.41421)"],
    ["factor(x^2-2.5*x+1)", "(x-2.)*(x-0.5)"],
    ["factor(ℯ^(2*x)-2.)", "(ℯ^x-1.41421)*(ℯ^x+1.41421)"],
    // A term without a number comes before one with, plus before minus.
    ["factor(x^6-1)", "(x-1)*(x+1)*(x^2+x+1)*(x^2-x+1)"],
    ["factor((x^2-x+1)*(x^2+1))", "(x^2+1)*(x^2-x+1)"],
    ["factor(x^4+4)", "(x^2-2*x+2)*(x^2+2*x+2)"],
  ])("%s is %s", async (entry, wanted) => expect(await answer(entry)).toBe(wanted));

  it.each([
    ["factor(x^2-2)", "(x-1.41421)*(x+1.41421)"],
    ["factor(x^2-2,x)", "(x-1.41421)*(x+1.41421)"],
    ["factor(3*x^2-6)", "3.*(x-1.41421)*(x+1.41421)"],
    ["factor(x^3-2)", "(x-1.25992)*(x^2+1.25992*x+1.5874)"],
    ["factor(x^3-3*x+1)", "(x-1.53209)*(x-0.347296)*(x+1.87939)"],
    ["factor(x^2-2*y^2)", "(x-1.41421*y)*(x+1.41421*y)"],
    ["factor((x^2-2)^2)", "(x-1.41421)^2*(x+1.41421)^2"],
    ["factor(x^2+1)", "x^2+1."],
    ["factor(x^2-a)", "x^2-a"],
  ])("%s is %s in Approximate mode", async (entry, wanted) => expect(await answer(entry, { ...DEFAULT_SETTINGS, mode: "approx" })).toBe(wanted));
});
