// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * shift, rotate, complex roots of a polynomial typed in decimals, sums of
 * constants, solutions in Approximate and angles in degrees, each checked on a real CX II CAS. Through the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/commands-on-engine
 */
import { beforeAll, describe, expect, it } from "vitest";
import { print } from "../math/print";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";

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

  it("doesn't store an equation's right side in a function's parameter", async () => {
    // x=2 on its own is an assignment to Giac: g(3) was 12.
    for (const line of ["Define f(x)=x=2", "Define g(x)=∫(x^2,x)"]) await answer(line);
    expect([await answer("g(3)"), await answer("f(2)"), await answer("f(k)")]).toEqual(["9", "true", "k=2"]);
    await giac("purge(f,g)");
  });

  it.each([
    ["shift(41)", "20"],
    ["shift(41,3)", "328"],
    ["shift(-7,-1)", "-4"],
    ["shift(2^62,1)", "-9223372036854775808"],
    ["shift(1,64)", "0"],
    ["shift(-1,-70)", "-1"],
    ["rotate(-8)", "9223372036854775804"],
    ["rotate(-8,1)", "-15"],
    ["rotate(1,65)", "2"],
    ["rotate(1,-1)", "-9223372036854775808"],
    ["shift({1,2,3,4})", "{undef,1,2,3}"],
    ["shift({1,2,3,4},1)", "{2,3,4,undef}"],
    ["shift({1,2,3,4},-2)", "{undef,undef,1,2}"],
    ["shift(\"abcd\")", "\" abc\""],
    ["shift(\"abcd\",1)", "\"bcd \""],
    ["rotate({1,2,3,4},1)", "{2,3,4,1}"],
    ["cPolyRoots(-6*x^3-1.5*x^2-2*x-1,x)", "{-0.41487,0.082435-0.62844*i,0.082435+0.62844*i}"],
    ["cPolyRoots(3*x^3-6*x^2+x+9,x)", "{-0.953057,1.47653-0.983681*i,1.47653+0.983681*i}"],
  ])("%s is %s", async (entry, want) => expect(await answer(entry)).toBe(want));

  it.each([
    ["[a,2]▶Polar", "[√(a^2+4)∠π/2-tan⁻¹(a/2)]"],
    ["[a,b]▶Polar", "[√(a^2+b^2)∠sign(b)*π/2-tan⁻¹(a/b)]"],
    ["[3,4]▶Polar", "[5∠π/2-tan⁻¹(3/4)]"],
    ["polyEval({1,2,3},x+1)", "x^2+4*x+6"],
    ["polyEval({1,2,3},1/x)", "(3*x^2+2*x+1)/x^2"],
    ["propFrac(7/2+3*i)", "7/2+3*i"],
    ["propFrac([[7/2,1][2,3]])", "[[3+1/2,1][2,3]]"],
    ["limit(1/x,x,0,2)", "∞"],
    ["limit(1/x,x,0,-3)", "-∞"],
    ["tPdf(0,2.5)", "0.361809"],
  ])("%s is %s", async (entry, want) => expect(await answer(entry)).toBe(want));

  it("cPolyRoots lists a root twice where it is one twice", async () => expect(await answer("cPolyRoots((x-0.5)^2*(x+1),x)")).toBe("{-1.,0.5,0.5}"));

  // Constants in order, and sinh and cosh of a logarithm.
  it.each([
    ["2-π", "2-π"],
    ["-π+2", "2-π"],
    ["3-√(2)", "3-√(2)"],
    ["√(2)-3", "√(2)-3"],
    ["-√(2)+1", "1-√(2)"],
    ["1/2-√(3)/2", "1/2-√(3)/2"],
    ["2/3-ℯ", "2/3-ℯ"],
    ["π-ℯ", "π-ℯ"],
    ["ℯ-π", "ℯ-π"],
    ["1-ln(2)", "1-ln(2)"],
    ["ln(2)-1", "ln(2)-1"],
    ["2-sin(1)", "2-sin(1)"],
    ["√(3)-π", "√(3)-π"],
    ["√(2)-√(3)", "√(2)-√(3)"],
    ["5-√(3)-√(2)", "-√(3)-√(2)+5"],
    ["π-4", "π-4"],
    ["-1-√(2)", "-√(2)-1"],
    ["-√(2)-1", "-√(2)-1"],
    ["-3-π", "-π-3"],
    ["3+π", "π+3"],
    ["1+√(2)", "√(2)+1"],
    ["ln(2)+1", "ln(2)+1"],
    ["sinh(ln(3))", "4/3"],
    ["cosh(ln(5))", "13/5"],
    ["sinh(2*ln(3))", "40/9"],
    ["cosh(ln(2)/2)", "3*√(2)/4"],
    ["sinh⁻¹(2.)", "1.44364"],
    ["cosh⁻¹(1)", "0"],
    ["sinh⁻¹(0)", "0"],
    ["sinh⁻¹(x)", "sinh⁻¹(x)"],
    ["tanh⁻¹(1/2)", "ln(3)/2"],
    ["tanh⁻¹(1)", "undef"],
    ["tanh⁻¹(-1.)", "undef"],
    ["solve(0.5*x=3,x)", "x=6."],
    ["solve(x^2=4.,x)", "x=-2. or x=2."],
    ["zeros(0.5*x^2-2,x)", "{-2.,2.}"],
    ["solve(x+0.5=1.5,x)", "x=1."],
    ["solve(x+0.5=1.5 and y=2,{x,y})", "x=1. and y=2."],
  ])("%s is %s", async (entry, want) => expect(await answer(entry)).toBe(want));

  const under = async (line: string, settings: object) => {
    const r = await evaluate(line, giac, { settings: { ...DEFAULT_SETTINGS, ...settings } });
    return r.ok ? print(r.output) : r.error;
  };
  it.each([
    ["solve(2x+3=7,x)", "x=2."],
    ["solve(x^2-5x+6=0,x)", "x=2. or x=3."],
    ["zeros(x^2-5x+6,x)", "{2.,3.}"],
    ["solve(x+y=3,x)", "x=3.-y"],
    ["solve(2*x=a,x)", "x=0.5*a"],
    ["solve({x+y=3,x-y=1},{x,y})", "x=2. and y=1."],
    ["solve(x+y=3 and x-y=1,{x,y})", "x=2. and y=1."],
    ["solve(x^2=a,x)", "x=-√(a) and a≥0. or x=√(a) and a≥0."],
    ["solve(x^2<4,x)", "-2.<x<2."],
    ["solve(sin(x)=0,x)", "x=3.14159*n1"],
    ["solve(sin(x)=0,x)|0≤x≤2*π", "x=0. or x=3.14159 or x=6.28319"],
    ["factor(x^2-4)", "(x-2.)*(x+2.)"],
    ["factor(x^2-5x+6)", "(x-3.)*(x-2.)"],
    ["factor(12)", "12."],
    ["expand((x+1)^2)", "x^2+2.*x+1."],
    ["d(x^2,x)", "2.*x"],
    ["∫(x^2,x)", "0.333333*x^3"],
    ["x^2+2*x", "x^2+2.*x"],
    ["(x+1)^2", "(x+1.)^2"],
    ["{1,2,3}", "{1.,2.,3.}"],
    ["polyRoots(x^2-4,x)", "{-2.,2.}"],
    ["nSolve(x=2,x)", "2."],
    ["linSolve({x+y=3,x-y=1},{x,y})", "{2.,1.}"],
    ["fMin(x^2-4*x,x)", "x=2."],
    ["true", "true"],
    ["2→c", "2."],
    ["dim({1,2,3})", "3."],
    ["gcd(4,6)", "2."],
  ])("%s is %s in Approximate", async (entry, want) => expect(await under(entry, { mode: "approx" })).toBe(want));

  // No decimal is left in Exact, but in a measurement; an equation nothing solves exactly stays unsolved.
  it.each([
    ["normCdf(-1,1)", "34134474043687/50000000000000"],
    ["normCdf(4,∞)", "3960754323897/125000000000000000"],
    ["binomPdf(5,0.3,2)", "3087/10000"],
    ["poissPdf(3,2)", "22404180765539/100000000000000"],
    ["eigVl([[2,1][1,2]])", "{3,1}"],
    ["approx(√(2))", "14142135623731/10000000000000"],
    ["approx(√(2)*x)", "14142135623731*x/10000000000000"],
    ["nSolve(x^2=2,x)", "14142135623731/10000000000000"],
    ["mean({1.5,2.5})", "2"],
    ["5_ft", "1.524*_m"],
    ["5_ft▶_m", "381/250*_m"],
    ["1_kg▶_lb", "2.20462*_lb"],
    ["string(approx(√(2)))", "\"1.41421\""],
  ])("%s is %s in Exact", async (entry, want) => expect(await under(entry, { mode: "exact" })).toBe(want));

  it.each([
    ["angle(1+i)", "45"],
    ["angle(-1+i)", "135"],
    ["angle(1-i)", "-45"],
    ["angle(i)", "90"],
    ["angle(2)", "0"],
    ["angle(√(3)+i)", "30"],
    ["[1,1]▶Polar", "[√(2)∠45]"],
    ["[1,√(3)]▶Polar", "[2∠60]"],
  ])("%s is %s in degrees", async (entry, want) => {
    await giac("angle_radian:=0");
    const is = await under(entry, { angle: "deg" });
    await giac("angle_radian:=1");
    expect(is).toBe(want);
  });

  it.each([
    // Vectors by length and angle, as they're typed on the handheld.
    ["[5,∠π/3]", "[5/2,5*√(3)/2]"],
    ["[5,∠π/3]+[1,1]", "[7/2,5*√(3)/2+1]"],
    ["[5,∠π/3,2]", "[5/2,5*√(3)/2,2]"],
    ["[2,∠π/3,∠π/4]", "[√(2)/2,√(6)/2,√(2)]"],
    ["[5,∠π/3]▶Polar", "[5∠π/3]"],
    ["norm([5,∠π/3])", "5"],
    ["[(1∠π),2]", "[-1,2]"],
    ["(2∠π/2+π/3)", "-√(3)+i"],
    // Giac's normal() stops on roots of sums that share a letter.
    ["(√(x+h)-√(x))/h", "(√(x+h)-√(x))/h"],
    ["(√(2*x+2*h+1)-√(2*x+1))/h", "(√(2*x+2*h+1)-√(2*x+1))/h"],
    ["((√(x+h)-√(x))*(√(x+h)+√(x)))/h", "1"],
    ["1/(√(x+h)+√(x))", "1/(√(x+h)+√(x))"],
  ])("%s is %s", async (entry, want) => expect(await answer(entry)).toBe(want));

  it("(f(x+h)-f(x))/h with f a root", async () => {
    await answer("Define f(x)=√(x)");
    expect(await answer("(f(x+h)-f(x))/h")).toBe("(√(x+h)-√(x))/h");
    await giac("purge(f)");
  });

  it("A solution worked out with a stored decimal is a decimal", async () => {
    await answer("0.5→b");
    expect(await answer("solve(b*x=3,x)")).toBe("x=6.");
    await giac("purge(b)");
  });
});
