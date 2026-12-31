// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The angle in sin, cos and tan, each checked on a real CX II CAS. Through
 * the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/phase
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
    ["sin(x+π/3)", "sin(x+π/3)"],
    ["sin(x-π/3)", "-cos(x+π/6)"],
    ["sin(x+π/4)", "sin(x+π/4)"],
    ["sin(x-π/4)", "-cos(x+π/4)"],
    ["sin(x+2*π/3)", "cos(x+π/6)"],
    ["sin(x+5*π/4)", "-sin(x+π/4)"],
    ["sin(x+π/2)", "cos(x)"],
    ["sin(x+7)", "sin(x+7)"],
    ["sin(x-7)", "sin(x-7)"],
    ["sin(2-x)", "-sin(x-2)"],
    ["sin(π/3-x)", "cos(x+π/6)"],
    ["sin(-x-1)", "-sin(x+1)"],
    ["cos(x-π/3)", "sin(x+π/6)"],
    ["cos(x+π/6)", "cos(x+π/6)"],
    ["cos(π/4-2*x)", "sin(2*x+π/4)"],
    ["cos(x+5*π/6)", "-sin(x+π/3)"],
    ["cos(1-x)", "cos(x-1)"],
    ["tan(x-π/3)", "-1/(tan(x+π/6))"],
    ["tan(x+π/4)", "tan(x+π/4)"],
    ["tan(x+2*π/3)", "-1/(tan(x+π/6))"],
    ["tan(π/4-x)", "1/(tan(x+π/4))"],
    ["tan(x+π/2)", "-1/(tan(x))"],
    ["tan(2-x)", "-tan(x-2)"],
    ["sin(x-a)", "sin(x-a)"],
    ["sin(a-x)", "-sin(x-a)"],
    ["cos(a-x)", "cos(x-a)"],
    ["cos(b-a)", "cos(a-b)"],
    ["sin(3*x-π/2)", "-cos(3*x)"],
    ["sin(π*(x-1)/12)", "-cos(π*x/12+5*π/12)"],
    ["sin(π*(x+3)/6)", "cos(π*x/6)"],
    ["cos(π*(t-1)/3)", "sin(π*t/3+π/6)"],
    ["cos(2*π*(t-3)/7)", "-cos(2*π*t/7+π/7)"],
    ["2*sin(3*(x+π/4))-1", "2*cos(3*x+π/4)-1"],
    ["2*cos(3*(x+π/6))+4", "4-2*sin(3*x)"],
    ["-2*sin(2*(x-π/4))", "2*cos(2*x)"],
    ["tan(2*(x-π/8))", "-1/(tan(2*x+π/4))"],
    ["sin(2*(x-1.5))", "sin(2*x-3.)"],
    ["sin(0.5*(x-3))", "sin(0.5*x-1.5)"],
    ["sin((x+1)*(x-1))", "sin(x^2-1)"],
    ["sin(x*(x+1)*(x+2))", "sin(x^3+3*x^2+2*x)"],
    ["sin((x+1)/x)", "sin(1/x+1)"],
    ["sin(2*(x+1)/3)", "sin(2*x/3+2/3)"],
    ["sin(√(2)*(x+1))", "sin(√(2)*x+√(2))"],
    ["sin(1/(x*(x+1)))", "sin(1/(x*(x+1)))"],
    ["sin((2*x+4)/2)", "sin(x+2)"],
    ["cosh(2*(x-1))", "cosh(2*x-2)"],
    ["tanh(3*(x+a))", "tanh(3*(x+a))"],
    ["sin(2*(x+1))^2", "(sin(2*x+2))^2"],
    ["sin(2*(x+1))+cos(3*(x-1))", "cos(3*x-3)+sin(2*x+2)"],
    ["derivative(sin(2*(x-π/6)),x)", "2*sin(2*x+π/6)"],
    ["derivative(cos(π*(x-4)/6),x)", "π*sin(π*x/6+π/3)/6"],
    ["∫(sin(2*(x-π/6)),x)", "-sin(2*x+π/6)/2"],
    ["solve(sin(2*(x-π/6))=0,x)", "x=(3*n1-2)*π/6"],
    ["sin(x+100*π)", "sin(x)"],
    ["sin(x+π)", "-sin(x)"],
    ["cos(x+n*π)", "cos(x+n*π)"],
    ["sin((x+1)^5)", "sin(x^5+5*x^4+10*x^3+10*x^2+5*x+1)"],
    ["sin((x+y)^2)", "sin(x^2+2*x*y+y^2)"],
    ["sin(ln(2*(x+1)))", "sin(ln(2*(x+1)))"],
    ["sin(cos(2*(x+1)))", "sin(cos(2*x+2))"],
    ["sin(√(2*(x+1)))", "sin(√(2*(x+1)))"],
    ["sin(ℯ^(2*(x+1)))", "sin(ℯ^(2*x+2))"],
    ["sin(x)*cos(2*(x+1))", "sin(x)*cos(2*x+2)"],
    ["sin(x-π/3)+1", "1-cos(x+π/6)"],
    ["3*sin(x-π/3)+1", "1-3*cos(x+π/6)"],
    ["3*sin(x-π/3)+x", "x-3*cos(x+π/6)"],
    ["2*sin(x-π/3)+cos(x)", "cos(x)-2*cos(x+π/6)"],
    ["sin(x-π/3)^2", "(cos(x+π/6))^2"],
    ["1/sin(x-π/3)", "-1/(cos(x+π/6))"],
    ["-sin(x-π/3)", "cos(x+π/6)"],
    ["5-2*sin(x-π/3)", "2*cos(x+π/6)+5"],
    ["x*sin(x-π/3)", "-x*cos(x+π/6)"],
    ["sin(θ+π/6)", "sin(θ+π/6)"],
    ["sin(x+30)", "sin(x+30)"],
    ["sin(2*x+3*y+π/6)", "sin(2*x+3*y+π/6)"],
    ["sin(x-y)", "sin(x-y)"],
    ["sin(y-x)", "-sin(x-y)"],
    ["sin(2*(y-x))", "-sin(2*x-2*y)"],
    ["sin(π/6+x)", "sin(x+π/6)"],
    ["sin(π/6*x+π/3)", "sin(π*x/6+π/3)"],
    ["sin(x+1.5*π)", "sin(x+4.71239)"],
    ["sin(x+1/2)", "sin(x+1/2)"],
    ["sin(x-1/2)", "sin(x-1/2)"],
    ["sin(-2*x)", "-sin(2*x)"],
    ["cos(-2*x+1)", "cos(2*x-1)"],
    ["sin(x+π/3+1)", "sin(x+π/3+1)"],
    ["sin(4*π/7)", "cos(π/14)"],
    ["cos(5*π/7)", "-sin(3*π/14)"],
    ["tan(5*π/7)", "-1/(tan(3*π/14))"],
    ["sin(-π/7)", "-sin(π/7)"],
    ["sin(9*π/7)", "-cos(3*π/14)"],
    ["cos(π/5-1)", "sin(3*π/10+1)"],
    ["sin((√(2)-1)*3)", "sin(3*√(2)-3)"],
    ["sin(π/3*2+x)", "cos(x+π/6)"],
    ["sin(x-0.5)", "sin(x-0.5)"],
    ["sin(0.5-x)", "-sin(x-0.5)"],
    ["sin(a+b-c)", "sin(a+b-c)"],
    ["sin(-a-b)", "-sin(a+b)"],
    ["cos(-a+b)", "cos(a-b)"],
    ["sin(n*π+π/3)", "sin(n*π+π/3)"],
    ["sin(2*n*π)", "sin(2*n*π)"],
    ["cos((2*n+1)*π/2)", "-sin(n*π)"],
    ["sin(x+π/3)*sin(x-π/3)", "-sin(x+π/3)*cos(x+π/6)"],
    ["sin(x-π/3)=1/2", "-cos(x+π/6)=1/2"],
    ["sin(k*(x-h))", "sin(k*x-h*k)"],
    ["cos(k*x-k*h)", "cos(k*x-h*k)"],
    ["a*sin(k*(x-h))+c", "a*sin(k*x-h*k)+c"],
    ["sin(2*(x-π/6))|x=y", "-cos(2*y+π/6)"],
    ["sin((x-1)*(x+1)/x)", "sin(x-1/x)"],
    ["sin((x-1)/2)", "sin(x/2-1/2)"],
    ["sin((x-π)/2)", "-cos(x/2)"],
    ["sin((2*x-1)*π/4)", "-cos(π*x/2+π/4)"],
    ["sin(π*x-π/3)", "-cos(π*x+π/6)"],
    ["cos(100*π*t-π/6)", "sin(100*π*t+π/3)"],
    ["cos(ω*t-π/6)", "sin(ω*t+π/3)"],
    ["sin(x^2-π/6)", "-cos(x^2+π/3)"],
    ["sin(√(x)-π/6)", "-cos(√(x)+π/3)"],
    ["sin(1/x-π/6)", "-cos(1/x+π/3)"],
    ["sin(ln(x)-1)", "sin(ln(x)-1)"],
    ["sin(1-ln(x))", "-sin(ln(x)-1)"],
    ["sin(1-ℯ^x)", "-sin(ℯ^x-1)"],
    ["sin(1-x^2)", "-sin(x^2-1)"],
    ["sin(x-x^2)", "-sin(x^2-x)"],
    ["tan(1/2-x)", "-tan(x-1/2)"],
    ["derivative(sin(3*x-π/4),x)", "3*sin(3*x+π/4)"],
    ["derivative(cos(1-2*x),x)", "-2*sin(2*x-1)"],
    ["∫(cos(3*(x-π/4)),x)", "-sin(3*x+π/4)/3"],
    ["∫(sin(1-2*x),x)", "cos(2*x-1)/2"],
    ["expand(sin(2*(x+1)))", "sin(2*x+2)"],
    ["factor(sin(2*x+2))", "sin(2*x+2)"],
    ["{sin(x-π/3),1}", "{-cos(x+π/6),1}"],
    ["sin({x-π/3,2*(x+1)})", "{-cos(x+π/6),sin(2*x+2)}"],
    ["sin⁻¹(2*(x+1))", "sin⁻¹(2*(x+1))"],
    ["sinh(2*(x+1))", "sinh(2*x+2)"],
  ])("%s is %s", async (entry, want) => expect(await answer(entry)).toBe(want));

  it.each([
    ["sin(x-60)", "-cos(x+30)"],
    ["sin(x+30)", "sin(x+30)"],
    ["sin(2*(x-30))", "-cos(2*x+30)"],
    ["cos(x-90)", "sin(x)"],
    ["sin(100-x)", "sin(x+80)"],
    ["tan(x+45)", "tan(x+45)"],
    ["tan(x-45)", "-1/(tan(x+45))"],
    ["sin(x+120)", "cos(x+30)"],
    ["cos(x+200)", "-cos(x+20)"],
    ["sin(100)", "cos(10)"],
    ["cos(200)", "-cos(20)"],
    ["sin(-40)", "-sin(40)"],
    ["sin(20)", "sin(20)"],
    ["cos(50)", "sin(40)"],
    ["tan(100)", "-1/(tan(10))"],
    ["tan(50)", "1/(tan(40))"],
    ["sin(1/2)", "sin(1/2)"],
    ["sin(x+201/2)", "cos(x+21/2)"],
    ["sin(30*(x-1))", "-cos(30*x+60)"],
    ["sin(15*(t-6))+20", "20-cos(15*t)"],
    ["derivative(sin(x-60),x)", "π*sin(x+30)/180"],
    ["derivative(sin(2*(x-30)),x)", "π*sin(2*x+30)/90"],
    ["∫(sin(2*x+30),x)", "-90*cos(2*x+30)/(π)"],
    ["∫(cos(2*x-60),x)", "-90*cos(2*x+30)/(π)"],
    ["cos(45-x)", "sin(x+45)"],
    ["sin(1-x)", "cos(x+89)"],
    ["sin(x-1)", "-cos(x+89)"],
    ["cos(x-20)", "sin(x+70)"],
  ])("%s in degrees is %s", async (entry, want) => {
    await giac("angle_radian:=0");
    const r = await evaluate(entry, giac, { settings: { ...DEFAULT_SETTINGS, angle: "deg" } });
    await giac("angle_radian:=1");
    expect(r.ok && r.outputText).toBe(want);
  });

  it("A function of an angle is worth the same as it was typed", async () => {
    let seed = 23;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const factor = () => ["sin","cos","tan"][next(3)]!;
    const number = async (g: string) => Number(await giac(`evalf(subst(${g},[x,a],[1.37,0.63]))`));
    const inGiac = (s: string) => toGiac(parse(s), { angle: "rad", mode: "auto" } as never);
    for (let i = 0; i < 200; i++) {
      const n = () => 1 + next(12);
      const inner = [`${n()}*x`, `${n()}*a*x/${n()}`, `(${n()}-x)`, `(x+${n()})*(x-a)`, `(x-a)*π/${n()}`][next(5)]!;
      const typed = `${factor()}(${inner}${next(2) ? "+" : "-"}${n()}*π/${n()}${next(3) ? "" : "-1"})`;
      const out = await answer(typed);
      const [p, q] = [await number(inGiac(typed)), await number(inGiac(out))];
      if (Number.isFinite(p)) expect(Math.abs(p - q), `${typed} was ${out}`).toBeLessThan(1e-7 * (1 + Math.abs(p)));
    }
  }, 120_000);
});
