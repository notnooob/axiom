// SPDX-License-Identifier: GPL-3.0-or-later
/** Answers without a letter, each form checked on a real CX II CAS. */
import { describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { canonical } from "./canonical";
import { constantsWritten } from "./constants";

const written = (answer: string, entry = "1") => print(constantsWritten(parse(answer), parse(entry)));

describe("Sums of constants", () => {
  it.each([
    // Logarithms, trig, powers of ℯ, π, roots, numbers.
    ["π/2+ln(2)-2", "ln(2)+π/2-2"],
    ["-π/4-sin(2)/4+1/2", "-sin(2)/4-π/4+1/2"],
    ["π+ℯ", "ℯ+π"],
    ["12*π-π^3/2", "12*π-π^3/2"],
    ["-9/4+π^2/16+9*ln(3)/2", "9*ln(3)/2+π^2/16-9/4"],
    ["π/2+tan⁻¹(16/π)", "tan⁻¹(16/(π))+π/2"],
    ["2*√(5)+2*ℯ^(-1)*√(10)", "2*ℯ^(-1)*√(10)+2*√(5)"],
    // Of two terms the positive one leads.
    ["-(cos(2)-1)", "1-cos(2)"],
    ["-(√(5)-3)", "3-√(5)"],
    // A letter's sum keeps its own order.
    ["x=-(y-1.5)", "x=-(y-1.5)"],
  ])("%s is written %s", (answer, want) => expect(written(answer)).toBe(want));

  it.each([
    // A root made of roots keeps its bracket; a limit too.
    ["x=-(√(13)-2)", "solve(x^2-4*x-9=0,x)", "x=-(√(13)-2)"],
    ["-(cos(1)-1)", "limit((1-cos(x))/x^2,x,1)", "-(cos(1)-1)"],
    ["x=π-sin⁻¹(√(3)/3)", "solve(sin(x)=1/√(3),x)|0≤x≤π", "x=π-sin⁻¹(√(3)/3)"],
    // A typed sum's terms each have their own number under them, one value's don't.
    ["(2*√(2-√(2))+2-√(3))/4", "cos(5*π/12)^2+sin(π/8)", "√(2-√(2))/2-√(3)/4+1/2"],
    ["-(√(3)-2)/4", "cos(5*π/12)^2", "-(√(3)-2)/4"],
    // As a definite integral's do, ℯ and π cancelled in each.
    ["(ℯ^4+3)/(4*ℯ^2)", "∫(x*ℯ^(2x),x,-1,1)", "ℯ^2/4+3*ℯ^(-2)/4"],
    ["(ℯ^4-1)/(2*ℯ^2)", "∫(ℯ^(2x),x,-1,1)", "sinh(2)"],
    ["(3^π-3)/ln(3)", "∫(3^x,x,1,π)", "3^π/(ln(3))-3/(ln(3))"],
  ])("%s for %s is written %s", (answer, entry, want) => expect(written(answer, entry)).toBe(want));

  it.each([
    ["-ln(√(17)-4)/4", "ln(√(17)+4)/4"],
    ["-(ln(-(4*√(5)-9))/8)", "ln(√(5)+2)/4"],
    ["-(ln(-(12*√(2)-17))/8)", "ln(2*√(2)+3)/4"],
    ["√(17)-ln(-(8*√(17)-33))/8", "ln(√(17)+4)/4+√(17)"],
    ["-ln(√(5)-1)/4", "-ln(√(5)-1)/4"],
  ])("the logarithm of a pair with product 1: %s is written %s", (answer, want) => expect(written(answer)).toBe(want));
});

describe("Products of constants", () => {
  it.each([
    ["√(23)*ℯ", "ℯ*√(23)"],
    ["√(10)*ℯ^2/10", "ℯ^2*√(10)/10"],
    ["ℯ^2*√(2)", "√(2)*ℯ^2"],
    ["ℯ*ln(ℯ^2+1)", "ln(ℯ^2+1)*ℯ"],
    ["-4*ℯ*(ℯ^2-69)", "-4*(ℯ^2-69)*ℯ"],
    ["5/(4*ℯ^4)", "5*ℯ^(-4)/4"],
    ["5/√(2)", "5*√(2)/2"],
    ["cos⁻¹(1/√(3))", "cos⁻¹(√(3)/3)"],
  ])("%s is written %s", (answer, want) => expect(print(canonical(parse(answer)))).toBe(want));
});
