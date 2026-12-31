// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Integrals that run off to infinity, limits where a function has no real
 * values, roots of negatives, sums with no closed form and slopes at a place, each answer checked on a real CX II CAS:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-improper
 */
import { beforeAll, describe, expect, it } from "vitest";
import { print } from "../math/print";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
const NOT_REAL = "Error: The result isn't a real number";
let giac: Giac;
describe.skipIf(!on)("answers off to infinity, or not real", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });
  const answer = async (line: string) => {
    const r = await evaluate(line, giac, { settings: DEFAULT_SETTINGS });
    return r.ok ? print(r.output) : r.error;
  };

  it.each([
    // Past a pole on the way to ∞, Giac gave the difference of the ends: −1, −1/2, ln(3)/4.
    ["∫(1/x^2,x,-1,∞)", "∞"],
    ["∫(1/(x-3)^2,x,1,∞)", "∞"],
    ["∫(1/(x^2-4),x,1,∞)", "undef"],
    ["∫(1/x^3,x,-1,∞)", "undef"],
    ["∫(1/x,x,-∞,∞)", "undef"],
    ["∫(x/(1+x^2),x,-∞,∞)", "undef"],
    ["∫(x^2+1/(x-3),x,1,∞)", "undef"],
    ["∫(1/(x-3)^2-1/(x-1)^2,x,0,5)", "undef"],
    ["∫(1/x^2,x,1,-1)", "-∞"],
    // With a decimal in it, two numbers in a list.
    ["∫(0.5*x,x,1,∞)", "∞"],
    ["∫(-x^2-1.5*x-9,x,1,∞)", "-∞"],
    ["∫(x^3-0.5*x,x,-∞,∞)", "undef"],
    ["∫(1/(x^2-2.5),x,1,3)", "undef"],
    ["∫(3.2/(x-1.2)^2,x,0,∞)", "∞"],
    // Fractional powers, and an abs that lost the engine.
    ["∫(1/x^(4/3),x,-1,1)", "∞"],
    ["∫(1/x^(1/3),x,-1,8)", "9/2"],
    ["∫(1/√(abs(3-x)),x,0,5)", "2*√(3)+2*√(2)"],
    // What converges still does.
    ["∫(1/(x-3)^2,x,4,∞)", "1"],
    ["∫(0.5*ℯ^(-0.5*x),x,0,∞)", "1."],
    ["∫(1/(1+x^2),x,-∞,∞)", "π"],
    ["∫(ℯ^(-x)*sin(x),x,0,∞)", "1/2"],
    ["∫(k,x,0,∞)", "undef"],
    ["limit(ln(x)/x,x,-∞)", "0"],
    ["limit(ln(x)/ln(-x),x,-∞)", "1"],
    ["limit(ln(x),x,-∞)", NOT_REAL],
    ["limit(ln(x),x,0,-1)", NOT_REAL],
    ["limit(√(x),x,0,-1)", "0"],
    ["limit(x*ln(x),x,0,-1)", "0"],
    ["limit(log(x,2)/log(x,4),x,∞)", "2"],
    ["(-5/6)^(1/2)", NOT_REAL],
    ["√(1-√(2))", NOT_REAL],
    ["√(ln(1/2))", NOT_REAL],
    ["ln(1-√(2))", NOT_REAL],
    ["√(-a)|a=π", NOT_REAL],
    ["(-5/6)^(1/3)", "-6^(2/3)*5^(1/3)/6"],
    ["√(-π)*√(-π)", "-π"],
    ["√(sin(4))", "√(sin(4))"],
    ["root(16,5)", "2^(4/5)"],
    ["root(200,4)", "√(5)*2^(3/4)"],
    ["root(27,4)", "3^(3/4)"],
    ["96^(5/3)", "768*3^(2/3)*2^(1/3)"],
    ["90^(1/4)", "10^(1/4)*√(3)"],
    ["solve(x^3=18,x)", "x=3^(2/3)*2^(1/3)"],
    ["fMin(x*ℯ^(-x),x)|x>0", "x=∞"],
    ["fMin(x*ℯ^(-x),x)|x≥0", "x=0 or x=∞"],
    ["fMax(x+1/x,x)", "x=0 or x=∞"],
    // With an answer only in Giac's Psi and Zeta, which the handheld hasn't got, as typed.
    ["Σ(1/k,k,1,n)", "Σ(1/k,k,1,n)"],
    ["Σ(1/k^3,k,1,∞)", "Σ(1/k^3,k,1,∞)"],
    ["Σ(1/k,k,1,n)|n=4", "25/12"],
    ["d(k!,k)", "d(k!,k)"],
    ["Π(k^2+1,k,1,n)", "Π(k^2+1,k,1,n)"],
    ["nDerivative(√(x),x=4)", "1/4"],
    ["nDerivative(sin(x),x=1)", "cos(1)"],
    ["nDerivative(x^3,x=2.)", "12."],
    ["nDerivative(x^3,x)|x=2", "12"],
    ["nDerivative(abs(x),x=0)", "undef"],
    ["nDerivative(x^3,x=2)*2", "24"],
    ["n:=2:binomPdf(n,0.9,8)", "0."],
    ["binomCdf(2,0.9,-3,1)", "0.19"],
    ["completeSquare(x^2-3*x+1.5,x)", "x^2-3.*x+1.5"],
    ["completeSquare(0.5*x^2-3*x+1=0,x)", "0.5*(x-3.)^2=3.5"],
  ])("%s", async (line, expected) => expect((await answer(line)).replace(/−/g, "-")).toBe(expected));
});
