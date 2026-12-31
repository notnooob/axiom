// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A function holding a derivative, an integral, a limit or a sum, defined in
 * one angle unit and called in another, and integrals in Degree mode, against
 * answers checked on a real CX II CAS. The last two parts need the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-limit
 */
import { beforeAll, describe, expect, it } from "vitest";
import { curveDefinition } from "../graphs/definitions";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { giacFromRadians, PICKS, toRadians } from "./eval-limit";
import { DEFAULT_SETTINGS, evaluate, setupCommands, type Giac, type Settings } from "./evaluate";

describe("Between angle units", () => {
  it("writes an entry in radians", () => {
    expect(print(toRadians(parse("sin(x)+x"), "deg"))).toBe("sin(x*π/180)+x");
    expect(print(toRadians(parse("sin⁻¹(x)"), "grad"))).toBe("sin⁻¹(x)*200/(π)");
  });

  it("turns Giac's answer back, inside and out", () => {
    expect(giacFromRadians("cos(x*pi/180)", "deg")).toBe("cos(regroup((x*pi/180)*180/pi))");
    expect(giacFromRadians("2*atan(sin(y))", "deg")).toBe("2*(atan(sin(regroup((y)*180/pi)))*pi/180)");
    expect(giacFromRadians("x^2+mysin(x)", "deg")).toBe("x^2+mysin(x)");
  });

  it("leaves a curve with nothing to work out as it is, without asking the engine", async () => {
    const asked: string[] = [];
    const giac: Giac = async (c) => (asked.push(c), "0");
    expect(await curveDefinition("g1f1_(x):=sin(x)", "sin(x)", giac, DEFAULT_SETTINGS)).toBe("g1f1_(x):=sin(x)");
    expect(asked).toEqual([]);
  });
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
const UNITS = ["rad", "deg", "grad"] as const;

describe.skipIf(!on)("On the engine", () => {
  let giac: Giac;
  beforeAll(async () => {
    giac = (await (await import("../../../scripts/node-engine")).nodeEngine()).giac;
  }, 60_000);

  const answer = async (line: string, angle: Settings["angle"] = "rad") => {
    const settings = { ...DEFAULT_SETTINGS, angle };
    for (const c of setupCommands(settings)) await giac(c);
    const r = await evaluate(line, giac, { settings });
    return r.ok ? print(r.output) : r.error;
  };

  it.each([
    ["derivative(sin(x),x)", "g(60)", "cos(60)", "π/360"],
    ["∫(cos(t),t,0,x)", "g(30)", "sin(30)", "90/(π)"],
    ["∫(1/(t^2+1),t,0,x)", "g(1)", "π/4", "π/4"],
    ["limit(sin(t*x)/t,t,0)", "g(2)", "2", "π/90"],
    ["x^2+derivative(x^3,x)", "g(2)", "16", "16"],
    ["sin(30)*x", "g(2)", "2*sin(30)", "1"],
  ])("g(x)=%s: %s is %s in radians and %s in degrees, whichever it was defined in", async (body, call, rad, deg) => {
    for (const unit of UNITS) {
      await answer(`Define g(x)=${body}`, unit);
      expect([unit, await answer(call, "rad"), await answer(call, "deg")]).toEqual([unit, rad, deg]);
    }
  });

  it("does the same for a function that calls another", async () => {
    await answer("Define f(x)=sin(x)");
    await answer("Define g(x)=derivative(f(x),x)");
    expect(await answer("g(60)", "deg")).toBe("π/360");
    expect(await answer("derivative(g(x),x)")).toBe("-sin(x)");
  });

  it.each([
    ["∫(1/(t^2+1),t,0,1)", "π/4"],
    ["∫(sin(x),x,0,60)", "90/(π)"],
    ["∫(cos(x)^3,x,0,90)", "120/(π)"],
    ["∫(sin(2*x+30),x)", "-90*cos(2*x+30)/(π)"],
    ["limit(tan⁻¹(x),x,∞)", "90"],
    ["limit((sin(x+h)-sin(x))/h,h,0)", "π*cos(x)/180"],
  ])("%s in degrees is %s", async (entry, want) => {
    await answer("DelVar x,t,h,f,g");
    expect(await answer(entry, "deg")).toBe(want);
  });

  it("draws a curve that's a derivative in the graph's own angle", async () => {
    for (const angle of UNITS) {
      await answer("0", angle);
      const def = await curveDefinition("g1f1_(x):=diff(sin(x),x)", "derivative(sin(x),x)", giac, { ...DEFAULT_SETTINGS, angle });
      expect(def).toContain(PICKS);
      await giac(def);
      await answer("0", "deg");
      expect(Number(await giac("evalf(g1f1_(60))"))).toBeCloseTo(Math.PI / 360, 12);
      await answer("0", "rad");
      expect(Number(await giac("evalf(g1f1_(60))"))).toBeCloseTo(Math.cos(60), 12);
    }
  });
});
