// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { lettersInGiac, RENAME_IN, translate, userName } from "./translate";

const giac = (s: string) => translate(parse(s), { angle: "rad" }).giac;

describe("translation to Giac", () => {
  it.each([
    ["identity(2)", "idn(2)"],
    ["sin⁻¹(1)", "asin(1)"],
    ["int(2.5)", "floor(2.5)"],
    ["polyRemainder(x^3+1,x+2,x)", "rem((x^3)+1,x+2,x)"],
    // Distributions answer in decimals; Giac's normal_cdf takes μ and σ before the bounds.
    ["normCdf(-∞,1.5,0,1)", "evalf(normal_cdf(0,1,-inf,1.5))"],
    ["binomCdf(10,0.3,2,5)", "evalf(binomial_cdf(10,0.3,2,5))"],
  ])("%s → %s", (input, out) => expect(giac(input)).toBe(out));
  it("checks a sample has two values before its standard deviation", () => {
    // Giac's stddevp is the sample one (the handheld's stDevSamp).
    expect(giac("stDevSamp({1,2,3})")).toBe('ifte(size([1,2,3])<2,"Error: Dimension error",normal(stddevp([1,2,3])))');
  });
  it("pivots ref on the largest entry, keeping Giac's ref for a matrix with names", () => {
    const out = giac("ref([[1,2][3,4]])");
    expect(out).toContain("abs(evalf(M_[K_,J_]))>abs(evalf(M_[P_,J_]))");
    expect(out).toContain("size(lname([[1,2],[3,4]]))>0,ref([[1,2],[3,4]])");
  });
});
describe("piecewise", () => {
  it("is undef where no piece holds, so Giac never throws (and restarts) there", () => {
    expect(giac("piecewise(2*sin(x),x>0)")).toBe("piecewise(x>0,2*sin(x),undef)");
    expect(giac("piecewise(-x,x<0,x^2,x≥1)")).toBe("piecewise(x<0,-x,x>=1,x^2,undef)");
    // Nowhere is left out here, and an undef Giac can see makes the integral undef.
    expect(giac("piecewise(-x,x<0,x^2,x≥0)")).toBe("piecewise(x<0,-x,x>=0,x^2,x^2)");
    // An otherwise value stays the last argument.
    expect(giac("piecewise(1,x>0,2)")).toBe("piecewise(x>0,1,2)");
  });
});

describe("a quote inside a string", () => {
  // The handheld's "a""b" is the string a"b; Giac takes it with the quote escaped.
  it("goes to Giac escaped", () => expect(giac('"a""b"')).toBe('"a\\"b"'));
});

describe("& between strings", () => {
  // Giac's + would also join a number ("ab"+3 is "ab3"); the handheld refuses anything but two strings.
  it("joins two strings and refuses anything else as Giac's error", () => {
    const out = giac('"ab"&s');
    expect(out).toContain('type(P_)==DOM_STRING and type(Q_)==DOM_STRING,P_+Q_,error("Wrong kind of input")');
    expect(out).toContain('("ab",s)');
  });
});

describe("names with letters Giac can't work with", () => {
  it("are sent as plain ones", () => {
    expect(giac("ω")).toBe("uc__969_u");
    expect(giac("xα")).toBe("uc_x_945_u");
    expect(giac("x₁")).toBe("uc_x_8321_u");
    expect(giac("θ")).toBe("theta");
    expect(giac("θ1")).toBe("uc__952_1u");
  });
  it("reads each back", () => {
    for (const n of ["ω", "é", "xα", "x₁", "a_é", "θ1", "αx"]) expect(userName(RENAME_IN[n]!)).toBe(n);
    for (const n of ["x", "uc_x", "π", "ℯ"]) expect(RENAME_IN[n]).toBeUndefined();
    expect(userName(RENAME_IN["stat.x̄"]!)).toBe("stat.x̄");
  });
  it("gives what an earlier Axiom saved the same names, strings and held parameters aside", () => {
    expect(lettersInGiac('α:=5')).toBe(`${RENAME_IN["α"]}:=5`);
    expect(lettersInGiac('f(α_p_):=α_p_^2+x')).toBe(`f(${RENAME_IN["α"]}_p_):=${RENAME_IN["α"]}_p_^2+x`);
    expect(lettersInGiac('s:="α"')).toBe('s:="α"');
    expect(lettersInGiac("v_i:=5*axunit_s+stat_46_s+u_2")).toBe(`${RENAME_IN["v_i"]}:=5*axunit_s+stat_46_s+u_2`);
  });
});
