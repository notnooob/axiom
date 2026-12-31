// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The order an answer's terms and factors are written in, each checked on a
 * real CX II CAS. Through the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/answer-order
 */
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { canonical } from "./canonical";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";

const ordered = (s: string) => print(canonical(parse(s)));

describe("Order", () => {
  it.each([
    // Products: a–q, longer names, Greek, constants, then r–z.
    ["z*y*x*w*v*u*t*s*r*q*p*k*b*a", "a*b*k*p*q*r*s*t*u*v*w*x*y*z"],
    ["x*π", "π*x"],
    ["r^2*π*h", "h*π*r^2"],
    ["√(2)*x*a", "a*√(2)*x"],
    ["√(3)*x*π", "π*√(3)*x"],
    ["ln(2)*b", "b*ln(2)"],
    ["x*α", "α*x"],
    ["α*b", "b*α"],
    ["x*x1", "x1*x"],
    ["x*(a+1)", "(a+1)*x"],
    ["(x+1)*a", "a*(x+1)"],
    ["(r+h)*r*π", "π*r*(r+h)"],
    ["b*√(a)", "√(a)*b"],
    ["√(x)*a", "a*√(x)"],
    ["sin(x)*x", "x*sin(x)"],
    ["cos(x)*sin(x)", "sin(x)*cos(x)"],
    ["x*i*2", "2*x*i"],
    // Sums: r–z, then a–q, longer names, Greek; the highest power of each first.
    ["h+r", "r+h"],
    ["x+t", "t+x"],
    ["x1+x+α+a", "x+a+x1+α"],
    ["c+b*x+a*x^2", "a*x^2+b*x+c"],
    ["sin(x)+t", "t+sin(x)"],
    ["√(x)+x", "x+√(x)"],
    ["a*sin(x)+b*cos(x)", "b*cos(x)+a*sin(x)"],
    ["x^2+sin(t)", "sin(t)+x^2"],
  ])("%s is written %s", (typed, want) => expect(ordered(typed)).toBe(want));
});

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
    ["2ω+3ω", "5*ω"],
    ["ω*ω", "ω^2"],
    ["2É+3é", "5*é"],
    ["rθ+rθ", "2*rθ"],
    ["solve(x₁^2=4,x₁)", "x₁=-2 or x₁=2"],
    ["d(sin(ω*t),t)", "ω*cos(ω*t)"],
    ["solve(α+β=3 and α-β=1,{α,β})", "α=2 and β=1"],
    ["∫(sin(π*x),x)", "-cos(π*x)/(π)"],
  ])("%s is %s", async (entry, want) => expect(await answer(entry)).toBe(want));
  it("keeps a value, a function and a list under a Greek name", async () => {
    await answer("5→ω");
    expect(await answer("ω+1")).toBe("6");
    await answer("DelVar ω");
    await answer("Define γ(αx)=αx^2+ω");
    expect(await answer("γ(3)")).toBe("ω+9");
    await answer("{1,2,3}→β");
    expect(await answer("β+1")).toBe("{2,3,4}");
    await answer("DelVar γ,β");
  });
});
