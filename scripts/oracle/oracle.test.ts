// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { normalise, parseAnswers, parseCases } from "./oracle";

describe("the TI oracle", () => {
  it("gives #before lines to the next entry only", () => {
    expect(parseCases("# note\n#before: 3→x\nx+1\n\nx+2\n")).toEqual([
      { input: "x+1", before: ["3→x"] },
      { input: "x+2", before: [] },
    ]);
  });

  it("keeps repeated inputs' answers in order", () => {
    expect(parseAnswers("f(3)\t13\r\nf(3)\t\r\nno tab\n").get("f(3)")).toEqual(["13", ""]);
  });

  it("writes TI's and Axiom's answers alike", () => {
    const same = (ti: string, axiom: string) => expect(normalise(ti)).toBe(normalise(axiom));
    same("x=2*n3*π+π/6", "x=2*n1*π+π/6");
    same("y=c6*ℯ^x-x-1", "y=c1*ℯ^x-x-1");
    same("[[−2,1][3/2,−1/2]]", "[[-2, 1][3/2, -1/2]]");
    same("9.53674ᴇ−7", "9.53674E-7");
    same("Error 910", "Error: Syntax error");
    same("", "Done");
    same("[[0,0,1]]", "[0,0,1]");
    same("[[1,2][3,4]]", "[[1,2][3,4]]");
    same("[[√(2),∠π/4]]", "[√(2)∠π/4]");
    same("x=ℯ^−1", "x=ℯ^(-1)");
    expect(normalise("ℯ^(-x)")).toBe("ℯ^(-x)");
    expect(normalise("12")).not.toBe(normalise("12."));
  });
});
