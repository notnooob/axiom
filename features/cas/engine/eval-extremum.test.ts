// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * fMin and fMax where the place repeats, with bounds, and at poles, against
 * answers checked on a real CX II CAS. They need the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-extremum
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { divisors, places } from "./eval-extremum";
import { DEFAULT_SETTINGS, evaluate, setupCommands, type Giac, type Settings } from "./evaluate";

describe("Reading a function and an answer", () => {
  it("finds what a function divides by, a tangent's cosine included", () => {
    expect(divisors(parse("tan(2x)+1/(x-1)+x^-2")).map(print)).toEqual(["cos(2*x)", "x-1", "x"]);
    expect(divisors(parse("sin(x)+x^2"))).toEqual([]);
  });
  it("takes the places from x=1 or x=2, and nothing else", () => {
    expect(places(parse("x=1 or x=2"), "x")?.map(print)).toEqual(["1", "2"]);
    expect(places(parse("0≤x≤1"), "x")).toBeNull();
  });
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
let giac: Giac;
let close: () => void;

describe.skipIf(!on)("On the engine", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    const engine = await (await import("../../../scripts/node-engine.ts")).nodeEngine();
    giac = engine.giac;
    close = engine.close;
  });
  afterAll(() => close?.());

  /** The last line's answer, its n1, n2 … (which count on) as n. */
  const answer = async (line: string, settings: Settings = DEFAULT_SETTINGS) => {
    const r = await evaluate(line, giac, { settings });
    return r.ok ? print(r.output).replace(/\bn\d+/g, "n") : r.error;
  };

  it.each([
    ["fMin(sin(x),x)", "x=(4*n-1)*π/2"],
    ["fMax(sin(x),x)", "x=(4*n+1)*π/2"],
    ["fMin(cos(x),x)", "x=(2*n-1)*π"],
    ["fMax(cos(2x),x)", "x=n*π"],
    ["fMin(2*sin(3*x)+1,x)", "x=(4*n-1)*π/6"],
    ["fMax(-3*cos(π*x)+2,x)", "x=2*n-1"],
    ["fMin(3*sin(π*x/6)+5,x)", "x=3*(4*n-1)"],
    ["fMin(3*sin(π/6*(x-2))+5,x)", "x=12*n-1"],
    ["fMin(sin(x-π/3),x)", "x=(12*n-1)*π/6"],
    ["fMin(sin(x)+sin(2*x),x)", "x=2*n*π-cos⁻¹((√(33)-1)/8)"],
    ["fMax(4-3*cos(2*π*x/5),x)", "x=5*(2*n-1)/2"],
    ["fMin(tan(x),x)", "x=(2*n-1)*π/2"],
    ["fMin(-1*cos(-3*x),x)", "x=2*n*π/3"],
  ])("%s is %s, everywhere it happens", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });

  it("gives one family for places evenly spaced, and none that isn't reached", async () => {
    // The handheld adds x=−∞ and x=∞ to these, where the function has no limit.
    expect(await answer("fMin(sin(x)^2,x)")).toBe("x=n*π");
    expect(await answer("fMin(abs(sin(x)),x)")).toBe("x=n*π");
  });

  it("finds the highest of a wave that dies away", async () => {
    // The handheld lists every peak here, x=0 and x=∞.
    expect(await answer("fMax(ℯ^(-x)*sin(x),x)|x≥0")).toBe("x=π/4");
  });

  it.each(["fMax(x*sin(x),x)", "fMax(x*sin(x),x)|x≥0", "fMax(ℯ^(x)*sin(x),x)", "fMax(sin(x)+sin(√(2)*x),x)", "fMax(x*sin(x)^2,x)", "fMax(ln(x)*sin(x),x)"])("%s has no highest place, and says so", async (entry) => {
    // The handheld answers these with one peak of many (x=673.873), or a place that isn't one.
    expect(await answer(entry)).toBe("Error: No maximum found. Try limits, as in |0≤x≤10");
  });

  it.each([
    ["fMax(x*sin(x),x)|0≤x≤10", "x=7.97867"],
    ["fMax(x+sin(x),x)", "x=∞"],
    ["fMin(x^2+10*sin(x),x)", "x=-1.30644"],
    ["fMax(sin(x)/(1+x^2),x)", "x=0.798017"],
    ["fMax(sin(x^2),x)", "x=√(2*(4*n+1)*π)/2 and n≥0 or x=-√(2*(4*n+1)*π)/2 and n≥0"],
    ["fMax(sin(ln(x)),x)", "x=ℯ^(2*n*π+π/2)"],
    ["fMin(x^2*sin(x)^2,x)", "x=n*π"],
  ])("%s is %s, looked for along the curve", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });

  it.each([
    ["fMin(√(sin(x)+1),x)", "x=(4*n-1)*π/2"],
    ["fMin(√(sin(x)+1),x)|0≤x≤2*π", "x=3*π/2"],
    ["fMin(√(sin(x)),x)", "x=n*π"],
    ["fMin(sin(x)+a,x)", "x=(4*n-1)*π/2"],
    ["fMin(sin(a*x),x)", "x=(4*n-1)*π/(2*a)"],
    ["fMin(sin(x-a),x)", "x=a+(4*n-1)*π/2"],
    ["fMax(sin(x/k),x)", "x=(4*n+1)*π*k/2"],
    ["fMin(a*sin(x),x)|a>0", "x=(4*n-1)*π/2 and a>0"],
    // The handheld gives every peak and trough, whichever a's sign makes them.
    ["fMin(a*sin(x),x)", "x=(4*n-1)*π/2 and a>0 or x=(4*n+1)*π/2 and a<0"],
  ])("%s is %s, found inside what's round it", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });

  it("works in degrees", async () => {
    const deg: Settings = { ...DEFAULT_SETTINGS, angle: "deg" };
    for (const c of setupCommands(deg)) await giac(c);
    try {
      expect(await answer("fMin(sin(x),x)", deg)).toBe("x=90*(4*n-1)");
      expect(await answer("fMax(cos(2x),x)", deg)).toBe("x=180*n");
      expect(await answer("fMin(tan(x),x)|0≤x≤180", deg)).toBe("x=90");
    } finally {
      for (const c of setupCommands(DEFAULT_SETTINGS)) await giac(c);
    }
  });

  it.each([
    ["fMin(sin(x),x,0,2*π)", "x=3*π/2"],
    ["fMin(x^2,x,1,3)", "x=1"],
    ["fMax(x^2,x,-3,2)", "x=-3"],
    ["fMin(x^3-3x,x,-3)", "x=-3"],
    ["fMin(sin(x),x)|0≤x≤4*π", "x=3*π/2 or x=7*π/2"],
    ["fMin(sin(x),x)|x>0", "x=(4*n-1)*π/2 and n≥1"],
    ["fMin(tan(x),x)|0≤x≤π", "x=π/2"],
    ["fMin(1/sin(x),x)|0≤x≤2*π", "x=π or x=2*π"],
    ["fMax(sin(x)/x,x)", "x=0"],
    ["fMin(5,x)", "true"],
    ["fMin(x^2-2x,x)→wmin", "x=1"],
  ])("%s is %s", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });
});
