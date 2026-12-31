// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A piecewise at a point, its limits, derivative and integrals, each answer
 * checked on a real CX II CAS. Through the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-piecewise
 */
import { beforeAll, describe, expect, it } from "vitest";
import { print } from "../math/print";
import { decided } from "./eval-piecewise";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";

describe("decided", () => {
  it("keeps the first piece whose condition holds", () => {
    expect(decided("piecewise(true,4,false,-4,undef)")).toBe("(4)");
    expect(decided("piecewise(false,4,true,-4,undef)+1")).toBe("(-4)+1");
    expect(decided("piecewise(false,4,false,-4,undef)")).toMatch(/^\(?undef\)?$/);
  });
  it("leaves a piecewise whose conditions aren't settled", () => {
    expect(decided("piecewise(x<0,x^2,2*x)")).toBe("piecewise(x<0,x^2,2*x)");
    expect(decided("x^2+1")).toBe("x^2+1");
  });
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
let giac: Giac;
describe.skipIf(!on)("a piecewise on the engine", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });
  const answer = async (line: string) => {
    const r = await evaluate(line, giac, { settings: DEFAULT_SETTINGS });
    return r.ok ? print(r.output) : r.error;
  };
  const F = "piecewise(x^2,x<0,2x,x≥0)";
  const G = "piecewise(x+1,x<1,x^2,1≤x and x<3,9,x≥3)";
  const PDF = "piecewise(3/4*(1-x^2),-1≤x≤1)";

  it.each([
    [`${F}|x=-2`, "4"],
    [`${F}|x=3`, "6"],
    ["piecewise(x^2,x<0,2x,x>0)|x=0", "undef"],
    [`2*${F}|x=-2`, "8"],
    [`${G}|x=2`, "4"],
    [`${PDF}|x=2`, "undef"],
    ["piecewise(a*x,x<0,b*x,x≥0)|x=2", "2*b"],
    [F, "piecewise(x^2,x<0,2*x,x≥0)"],
    ["piecewise(x+1,x<1,x^2)", "piecewise(x+1,x<1,x^2,x≥1)"],
    ["piecewise(5,x<0,5,x≥0)", "piecewise(5,x<0,5,x≥0)"],
    ["piecewise(1,x<0,5,0≤x<2,5,x≥2)", "piecewise(1,x<0,5,0≤x<2,5,x≥2)"],
    // What's left over names its condition: this one read 0≤x>4.
    ["piecewise(x,0≤x≤4,0)", "piecewise(x,0≤x≤4,0,x<0 or x>4)"],
    ["piecewise(x,x>0 and x<4,0)", "piecewise(x,0<x<4,0,x≤0 or x≥4)"],
    ["piecewise(x,4≥x≥0,0)", "piecewise(x,0≤x≤4,0,x<0 or x>4)"],
    ["piecewise(x,x≤0 or x≥4,0)", "piecewise(x,x≤0 or x≥4,0,0<x<4)"],
    ["piecewise(1,0≤x≤1,2,1<x≤3,0)", "piecewise(1,0≤x≤1,2,1<x≤3,0,x<0 or x>3)"],
    ["piecewise(1,x<0,2,0≤x≤3,0)", "piecewise(1,x<0,2,0≤x≤3,0,x>3)"],
    ["when(0≤x≤4,x,0)", "piecewise(x,0≤x≤4,0,x<0 or x>4)"],
    ["∫(piecewise(x/8,0≤x≤4,0,x<0 or x>4),x,-∞,∞)", "1"],
    [`limit(${F},x,0)`, "0"],
    [`limit(${F},x,-2)`, "4"],
    [`limit(${G},x,1)`, "undef"],
    [`limit(${G},x,∞)`, "9"],
    [`Σ(${F},x,-2,2)`, "11"],
    // The derivative has no value where the pieces don't meet in one slope.
    [`d(${F},x)`, "piecewise(2*x,x<0,2,x>0)"],
    [`d(${F},x)|x=-2`, "-4"],
    ["d(piecewise(x^2,x<1,2x-1,x≥1),x)", "piecewise(2*x,x<1,2,x≥1)"],
    ["d(piecewise(3/4*(1-x^2),-1≤x≤1,0),x)", "piecewise(-3*x/2,-1<x<1,0,x<-1 or x>1)"],
    // The antiderivative joins the pieces up.
    ["∫(piecewise(x^2,x<1,3,x≥1),x)", "piecewise(x^3/3,x≤1,3*x-8/3,x>1)"],
    [`∫(${G},x)`, "piecewise(x^2/2+x,x≤1,x^3/3+7/6,1<x≤3,9*x-101/6,x>3)"],
    [`∫(${F},x,-1,3)`, "28/3"],
    [`∫(${F},x,-1,1.5)`, "2.58333"],
    [`∫(${PDF},x,-1,1)`, "1"],
    [`∫(${PDF},x,0,2)`, "undef"],
    // The median, with the piecewise typed in place: this lost the engine.
    ["solve(∫(piecewise(x/8,0≤x≤4,0),x,0,m)=0.5,m)", "m=2.82843"],
    [`solve(∫(${F},x,0,k)=4,k)`, "k=2."],
  ])("%s", async (line, expected) => expect((await answer(line)).replace(/−/g, "-")).toBe(expected));

  it("works for a function defined as one", async () => {
    await answer(`Define f(x)=${F}`);
    expect(await answer("f(-2)")).toBe("4");
    expect(await answer("f(3)")).toBe("6");
    expect(await answer("∫(f(x),x,-1,4)")).toBe("49/3");
    expect(await answer("limit(f(x),x,1)")).toBe("2");
    await answer("Define f(x)=piecewise(x/8,0≤x≤4,0)");
    expect(await answer("solve(∫(f(x),x,0,m)=0.5,m)")).toBe("m=2.82843");
    expect(await answer("f(k)")).toBe("piecewise(k/8,0≤k≤4,0,k<0 or k>4)");
    await answer("DelVar f");
  });
});
