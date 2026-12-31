// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Antiderivatives as they're written, each checked on a real CX II CAS. Through
 * the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-integral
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
    ["∫(cos(x)^2,x)", "sin(x)*cos(x)/2+x/2"],
    ["∫(sin(2*x)^2,x)", "x/2-sin(2*x)*cos(2*x)/4"],
    ["∫(cos(3*x)^2,x)", "sin(3*x)*cos(3*x)/6+x/2"],
    ["∫(sin(x)^2,x)", "x/2-sin(x)*cos(x)/2"],
    ["∫(sin(a*x)^2,x)", "x/2-sin(a*x)*cos(a*x)/(2*a)"],
    ["∫(sin(x)*cos(x)^2,x)", "-(cos(x))^3/3"],
    ["∫(sin(x)^2*cos(x),x)", "(sin(x))^3/3"],
    ["∫((sin(x)+cos(x))^2,x)", "x-(cos(x))^2"],
    ["∫(sin(x)*cos(x),x)", "-(cos(x))^2/2"],
    ["∫(sin(x)^3,x)", "(-(sin(x))^2/3-2/3)*cos(x)"],
    ["∫(5*sin(x)^3,x)", "-5*((sin(x))^2+2)*cos(x)/3"],
    ["∫(-sin(x)^3,x)", "((sin(x))^2+2)*cos(x)/3"],
    ["∫(a*cos(x)^3,x)", "a*sin(x)*((cos(x))^2+2)/3"],
    ["∫(cos(2*x)^3,x)", "sin(2*x)*(cos(2*x))^2/6+sin(2*x)/3"],
    ["∫(sin(a*x)^3,x)", "(-(sin(a*x))^2/(3*a)-2/(3*a))*cos(a*x)"],
    ["∫(sin(x)^4,x)", "(-(sin(x))^3/4-3*sin(x)/8)*cos(x)+3*x/8"],
    ["∫(5*sin(x)^4,x)", "-5*(sin(x)*(2*(sin(x))^2+3)*cos(x)-3*x)/8"],
    ["∫(cos(x)^5,x)", "sin(x)*(3*(cos(x))^4+4*(cos(x))^2+8)/15"],
    ["∫(sin(2*x)^6,x)", "5*x/16-sin(2*x)*(8*(sin(2*x))^4+10*(sin(2*x))^2+15)*cos(2*x)/96"],
    ["∫(sin(x)^2*cos(x)^2,x)", "-sin(x)*(cos(x))^3/4+sin(x)*cos(x)/8+x/8"],
    ["∫(sin(x)^4*cos(x)^3,x)", "-sin(x)*((5*(sin(x))^2+3)*(cos(x))^4-(cos(x))^2-2)/35"],
    ["∫(sin(x)^3*cos(x)^3,x)", "(-(sin(x))^2/6-1/12)*(cos(x))^4"],
    ["∫(1/cos(x)^2,x)", "tan(x)"],
    ["∫(1/cos(x),x)", "ln(-abs(cos(x))/(sin(x)-1))"],
    ["∫(1/sin(x),x)", "ln(abs(sin(x))/(cos(x)+1))"],
    ["∫(tan(x),x)", "-ln(abs(cos(x)))"],
    ["∫(1/tan(x),x)", "ln(abs(sin(x)))"],
    ["∫(cos(x-1)^2,x)", "sin(x-1)*cos(x-1)/2+x/2"],
    ["∫(1+cos(x)^2,x)", "sin(x)*cos(x)/2+3*x/2"],
    ["∫((1+cos(x))^2,x)", "sin(x)*cos(x)/2+2*sin(x)+3*x/2"],
    ["∫(sin(x/2)^2,x)", "x/2-sin(x/2)*cos(x/2)"],
    ["∫(1/√(x^2+1),x)", "ln(√(x^2+1)+x)"],
    ["∫(1/cos(2*x),x)", "ln(-abs(cos(2*x))/(sin(2*x)-1))/2"],
    ["∫(1/sin(3*x),x)", "ln(abs(sin(3*x))/(cos(3*x)+1))/3"],
    ["∫(1/tan(2*x),x)", "ln(abs(sin(2*x)))/2"],
    ["∫(2/cos(x),x)", "2*ln(-abs(cos(x))/(sin(x)-1))"],
    ["∫(1/cos(3*x+1),x)", "ln(-abs(cos(3*x+1))/(sin(3*x+1)-1))/3"],
    ["∫(5/tan(x/2),x)", "10*ln(abs(sin(x/2)))"],
    ["∫(cos(x)/sin(x),x)", "ln(abs(sin(x)))"],
    ["∫(3*cos(2*x)/sin(2*x),x)", "3*ln(abs(sin(2*x)))/2"],
    ["∫(1/√(x^2+4),x)", "ln(√(x^2+4)+x)"],
    ["∫(1/√(x^2-1),x)", "ln(√(x^2-1)+x)"],
    ["∫(√(x^2-4),x)", "x*√(x^2-4)/2-2*ln(√(x^2-4)+x)"],
    ["∫(1/√(4*x^2+1),x)", "ln(√(4*x^2+1)+2*x)/2"],
    ["∫(1/√(x^2-9),x)", "ln(√(x^2-9)+x)"],
    ["∫(1/(x^2-1),x)", "-ln(abs(x+1)/(abs(x-1)))/2"],
    ["∫(1/(x^2-4),x)", "-ln(abs(x+2)/(abs(x-2)))/4"],
    ["∫(1/(1-x^2),x)", "ln(abs(x+1)/(abs(x-1)))/2"],
    ["∫(1/(x*(x+1)),x)", "ln(abs(x)/(abs(x+1)))"],
    ["∫(x/(x^2+1),x)", "ln(x^2+1)/2"],
    ["∫(1/(x^2+4),x)", "tan⁻¹(x/2)/2"],
    ["∫(1/√(4-x^2),x)", "sin⁻¹(x/2)"],
    ["∫(2*x/(x^2-1),x)", "ln(abs(x^2-1))"],
    ["∫((2*x+1)/(x^2+x+1),x)", "ln(x^2+x+1)"],
    ["∫(1/(x^2+2*x+5),x)", "tan⁻¹((x+1)/2)/2"],
    ["∫(ln(x),x)", "x*ln(x)-x"],
    ["∫(x*ln(x),x)", "x^2*ln(x)/2-x^2/4"],
    ["∫(ln(x)/x,x)", "(ln(x))^2/2"],
    ["∫(x*ℯ^x,x)", "(x-1)*ℯ^x"],
    ["∫(x^2*ℯ^(-x),x)", "(-x^2-2*x-2)*ℯ^(-x)"],
    ["∫(x*ℯ^(-x^2),x)", "-ℯ^(-x^2)/2"],
    ["∫(x/√(x+1),x)", "2*(x-2)*√(x+1)/3"],
    ["∫(√(2*x+1),x)", "(2*x+1)^(3/2)/3"],
    ["∫((2*x+1)^5,x)", "(2*x+1)^6/12"],
    ["∫((x^2+1)^2,x)", "x^5/5+2*x^3/3+x"],
    ["∫(x*(x^2+1)^4,x)", "(x^2+1)^5/10"],
    ["∫(1/(2*x+3)^2,x)", "-1/(2*(2*x+3))"],
    ["∫(sin⁻¹(x),x)", "x*sin⁻¹(x)+√(1-x^2)"],
    ["∫(tan⁻¹(x),x)", "x*tan⁻¹(x)-ln(x^2+1)/2"],
    ["∫(x*sin(2*x),x)", "sin(2*x)/4-x*cos(2*x)/2"],
    ["∫(1/(ℯ^x+1),x)", "x-ln(ℯ^x+1)"],
    ["∫(x^3/(x^2+1),x)", "-(ln(x^2+1)-x^2)/2"],
    ["∫((x+1)/(x-1),x)", "2*ln(abs(x-1))+x"],
    ["∫(x/(x+1)^2,x)", "ln(abs(x+1))+1/(x+1)"],
    ["∫(1/(x^2*(x+1)),x)", "ln(abs(x+1)/(abs(x)))-1/x"],
    ["∫(2^x,x)", "2^x/(ln(2))"],
    ["∫(a^x,x)", "a^x/(ln(a))"],
    ["∫(1/(a*x+b),x)", "ln(abs(a*x+b))/a"],
    ["∫(cos(x)^2*tan(x),x)", "-(cos(x))^2/2"],
    ["∫(1/((x-1)*(x-2)),x)", "ln(abs(x-2)/(abs(x-1)))"],
    ["∫(1/((x+1)*(x+2)),x)", "ln(abs(x+1)/(abs(x+2)))"],
    ["∫(1/((2*x+1)*(x-3)),x)", "ln(abs(x-3)/(abs(2*x+1)))/7"],
    ["∫(1/(x*(x-1)),x)", "ln(abs(x-1)/(abs(x)))"],
    ["∫(1/(x*(2-x)),x)", "-ln(abs(x-2)/(abs(x)))/2"],
    ["∫(1/(y*(1-y)),y)", "-ln(abs(y-1)/(abs(y)))"],
    ["∫(x/((x+1)*(x+2)),x)", "ln((x+2)^2/(abs(x+1)))"],
    ["∫(5/(x^2+5*x+6),x)", "-5*ln(abs(x+3)/(abs(x+2)))"],
    ["∫(1/(x^2-5*x+4),x)", "-ln(abs(x-1)/(abs(x-4)))/3"],
    ["∫(1/(p*(100-p)),p)", "-ln(abs(p-100)/(abs(p)))/100"],
    ["∫(1/((x-3)*(x+5)),x)", "ln(abs(x-3)/(abs(x+5)))/8"],
    ["∫(1/(x*(x+2)),x)", "ln(abs(x)/(abs(x+2)))/2"],
    ["∫(1/((x+3)*(x-1)),x)", "ln(abs(x-1)/(abs(x+3)))/4"],
    ["∫(1/(4-x^2),x)", "ln(abs(x+2)/(abs(x-2)))/4"],
    ["∫(1/(9*x^2-4),x)", "-ln(abs(3*x+2)/(abs(3*x-2)))/12"],
    ["∫((x+3)/(x^2-1),x)", "ln((x-1)^2/(abs(x+1)))"],
    ["∫((3*x+5)/((x+1)*(x+2)),x)", "ln((x+1)^2*abs(x+2))"],
    ["∫(1/(x-1)-1/(x+1),x)", "ln(abs(x-1)/(abs(x+1)))"],
    ["∫(1/x-1/(x+1),x)", "ln(abs(x)/(abs(x+1)))"],
    ["∫(1/(x+1)-1/x,x)", "ln(abs(x+1)/(abs(x)))"],
    ["∫(1/((x-1)*(x-2)*(x-3)),x)", "ln(abs((x-3)*(x-1))/(x-2)^2)/2"],
    ["∫(1+sin(x),x)", "x-cos(x)"],
    ["∫(x-cos(x),x)", "x^2/2-sin(x)"],
  ])("%s is %s", async (entry, want) => expect(await answer(entry)).toBe(want));

  it("Every one's derivative is what was integrated", async () => {
    const inGiac = (s: string) => toGiac(parse(s), { angle: "rad", mode: "auto" } as never);
    for (const f of ["1/sin(2*x+1)", "3/(5*cos(x/2))", "-2/tan(3*x)", "sin(3*x)^2", "x*cos(2*x)^2", "x*sin(x)^2", "(1+cos(x))^2", "cos(x-2)^2", "1/√(9*x^2+4)", "√(x^2+3)", "√(x^2-1)", "1/(x^2-1)", "x/((x+1)*(x+2))", "1/(9*x^2-4)", "1/(x^2+5*x+6)", "(x+3)/(x^2-1)", "1/((x-1)*(x-2)*(x-3))", "7/(x*(3-2*x))", "1/(x*(x^2-9))", "sin(x)^2*cos(x)^2", "sin(x)^4", "sin(2*x)^5*cos(2*x)^2", "-3*cos(x/3+1)^6", "2/3*sin(1-x)^4*cos(1-x)^2"]) {
      const out = await answer(`∫(${f},x)`);
      for (const at of ["2.37", "4.61"]) {
        const [p, q] = [Number(await giac(`evalf(subst(diff(${inGiac(out)},x),x,${at}))`)), Number(await giac(`evalf(subst(${inGiac(f)},x,${at}))`))];
        expect(Math.abs(p - q), `${f} was ${out}`).toBeLessThan(1e-7 * (1 + Math.abs(q)));
      }
    }
  });
});
