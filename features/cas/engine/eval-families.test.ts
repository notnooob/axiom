// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * General solutions with a domain or a decimal, against answers checked on a
 * real CX II CAS (which writes some conditions twice, 2·n−1>0 and n≥1). They
 * need the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-families
 */
import { beforeAll, describe, expect, it } from "vitest";
import { print } from "../math/print";
import { DEFAULT_SETTINGS, evaluate, setupCommands, type Giac, type Settings } from "./evaluate";

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
let giac: Giac;

describe.skipIf(!on)("On the engine", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });

  const answer = async (line: string, settings: Settings = DEFAULT_SETTINGS) => {
    const r = await evaluate(line, giac, { settings });
    return r.ok ? print(r.output).replace(/\bn\d+/g, "n") : r.error;
  };

  it.each([
    ["solve(sin(x)=-1,x)|x>0", "x=2*n*π-π/2 and n≥1"],
    ["solve(sin(x)=0,x)|x>0", "x=n*π and n≥1"],
    ["solve(sin(x)=0,x)|x≥0", "x=n*π and n≥0"],
    ["solve(cos(x)=0,x)|x<0", "x=(2*n-1)*π/2 and n≤0"],
    ["solve(sin(x)=1/2,x)|x>0", "x=2*n*π+π/6 and n≥0 or x=2*n*π+5*π/6 and n≥0"],
    ["solve(tan(x)=1,x)|x>10", "x=n*π+π/4 and n≥3"],
    ["solve(sin(x)=0,x)|x>1000", "x=n*π and n≥319"],
    ["solve(sin(x)=0,x)|x≠0", "x=n*π and n≠0"],
    ["solve(sin(x)=0,x)|0≤x≤7", "x=0 or x=π or x=2*π"],
    ["solve(sin(x)=0,x)", "x=n*π"],
    ["solve(x^2=4,x)|x>0", "x=2"],
  ])("%s is %s", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });

  it.each([
    ["solve(sin(x)=0.3,x)", "x=6.28319*n+0.304693 or x=6.28319*n+2.8369"],
    ["solve(sin(x)=0.3,x)|x>0", "x=6.28319*n+0.304693 and n≥0 or x=6.28319*n+2.8369 and n≥0"],
    ["solve(sin(x)=0.3,x)|0≤x≤3", "x=0.304693 or x=2.8369"],
    ["solve(x^2=0.3,x)", "x=-0.547723 or x=0.547723"],
  ])("%s, with a decimal, is %s", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });

  it.each([
    ["solve(cos(x)=1/3,x)", "x=2*n*π-cos⁻¹(1/3) or x=2*n*π+cos⁻¹(1/3)"],
    ["solve(cos(2*x)=1/3,x)", "x=(4*n*π-2*cos⁻¹(1/3))/4 or x=(4*n*π+2*cos⁻¹(1/3))/4"],
    ["solve(sin(2*x)=1/3,x)", "x=(2*n*π+sin⁻¹(1/3))/2 or x=(2*n*π-sin⁻¹(1/3)+π)/2"],
    ["solve(tan(2*x)=2,x)", "x=(2*n*π-2*tan⁻¹(1/2)+π)/4"],
    ["solve(cos(x)=cos(2),x)", "x=2*n*π-2 or x=2*n*π+2"],
    ["solve(cos(x)=0.3,x)", "x=6.28319*n-1.2661 or x=6.28319*n+1.2661"],
    ["solve(cos(x+1)=0.3,x)", "x=6.28319*n-2.2661 or x=6.28319*n+0.266104"],
    ["solve(cos(x/2)=0.3,x)", "x=12.5664*n-2.53221 or x=12.5664*n+2.53221"],
    ["solve(sin(2*x)=0.8,x)", "x=3.14159*(n+0.147584) or x=3.14159*(n+0.352416)"],
    ["solve(cos(x)=0.5,x)", "x=6.28319*(n-0.166667) or x=6.28319*(n+0.166667)"],
    ["solve(sin(π*x)=1/2,x)", "x=(12*n+1)/6 or x=(12*n+5)/6"],
    ["solve(cos(π*x)=0,x)", "x=(2*n-1)/2"],
    ["solve(cos(π*x)=-1,x)", "x=2*n-1"],
    ["solve(sin(π*x/12)=1/2,x)", "x=2*(12*n+1) or x=2*(12*n+5)"],
    ["solve(sin(π*(x-1)/6)=1/2,x)", "x=6*(2*n-1) or x=2*(6*n+1)"],
    ["solve(cos(x/2)=1/2,x)", "x=2*(6*n-1)*π/3 or x=2*(6*n+1)*π/3"],
    ["solve(cos(π*x)=0.3,x)", "x=2.*(n-0.201507) or x=2.*(n+0.201507)"],
    ["solve(sin(π*x/6)=0.3,x)", "x=12.*(n+0.048493) or x=12.*(n+0.451507)"],
    ["solve(3*sin(π*x/6)+2=3.5,x)", "x=12.*n+1. or x=12.*n+5."],
    ["solve(sin(x)=1/3,x)", "x=2*n*π+sin⁻¹(1/3) or x=2*n*π-sin⁻¹(1/3)+π"],
  ])("%s is %s, the minus first and the period in front", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });

  it("reads a function of the student's own", async () => {
    await answer("Define k(t)=2.5*sin(0.5*t)+4");
    expect(await answer("solve(k(t)=5,t)")).toBe("t=12.5664*n+0.823034 or t=12.5664*n+5.46015");
    expect(await answer("solve(k(t)=5,t)|0≤t≤15")).toBe("t=0.823034 or t=5.46015 or t=13.3894");
  });

  it("gives every zero", async () => {
    expect(await answer("zeros(x*sin(x),x)|x≥0")).toBe("{piecewise(n*π,n≥0),0}");
    expect(await answer("zeros(sin(x),x)")).toBe("{n*π}");
    expect(await answer("zeros(sin(x),x)|x>0")).toBe("{piecewise(n*π,n≥1)}");
    expect(await answer("zeros(sin(x),x)|0≤x≤4")).toBe("{0,π}");
  });

  it("gives a family once in degrees", async () => {
    const deg: Settings = { ...DEFAULT_SETTINGS, angle: "deg" };
    for (const c of setupCommands(deg)) await giac(c);
    try {
      expect(await answer("solve(sin(x)=-1,x)", deg)).toBe("x=90*(4*n-1)");
      expect(await answer("solve(sin(x)=-1,x)|x>0", deg)).toBe("x=90*(4*n-1) and n≥1");
      for (const [entry, want] of [
        ["solve(sin(x)=1/2,x)", "x=30*(12*n+1) or x=30*(12*n+5)"],
        ["solve(cos(x)=1/2,x)", "x=60*(6*n-1) or x=60*(6*n+1)"],
        ["solve(tan(x)=1,x)", "x=45*(4*n+1)"],
        ["solve(cos(x)=-1,x)", "x=180*(2*n-1)"],
        ["solve(cos(x)=0,x)", "x=90*(2*n-1)"],
        ["solve(tan(2*x)=1,x)", "x=45*(4*n+1)/2"],
        ["solve(sin(30*x)=1/2,x)", "x=12*n+1 or x=12*n+5"],
        ["solve(cos(x-20)=1/2,x)", "x=40*(9*n-1) or x=40*(9*n+2)"],
        ["solve(sin(x)=0.5,x)", "x=360.*(n+0.083333) or x=360.*(n+0.416667)"],
        ["zeros(cos(x)-1/2,x)", "{60*(6*n-1),60*(6*n+1)}"],
      ])
        expect(await answer(entry!, deg), entry).toBe(want);
    } finally {
      for (const c of setupCommands(DEFAULT_SETTINGS)) await giac(c);
    }
  });
});
