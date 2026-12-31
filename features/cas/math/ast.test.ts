// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { ParseError, parse } from "./ast";
import { print } from "./print";
import { astToRow, rowToLinear } from "./tree";

// Typed as a student types them; printing the parse gives the same text back.
const SAME = [
  "solve(x^2=2,x)", "∫(x^2,x,0,3)", "derivative(x^3,x)", "[[1,2][3,4]]", "{1,2,3}", "x+y|x=2",
  "5→a", "a:=5", "f(x):=x^2", "sin(π/6)", "√(2)", "3!", "-x^2", "(-2)^2", "nCr(5,2)", "x≤3", "x≠2",
  "ℯ^x", "1/(x+1)", "x^(1/3)", "abs(x-1)", "{1,2}+3", "x and y", "not x", "seq(n^2,n,1,5)",
  "Σ(n,n,1,10)", "mean({1,2,3})", "[1,2,3]", "3.5E2", "i^2", "5°", "x_1", '"abc"', "limit(1/x,x,0,1)",
];

describe("parse and print", () => {
  it.each(SAME)("%s prints back as typed", (s) => expect(print(parse(s))).toBe(s));
  it("writes implied multiplication out", () => {
    expect(print(parse("2x+3"))).toBe("2*x+3");
    expect(print(parse("x^2-5x+6"))).toBe("x^2-5*x+6");
  });
  it("takes all that's after ∠ as the angle, and [r,∠θ] as one entry of a vector", () => {
    // Checked on a real CX II CAS: (2∠π/2+π/3) is −√(3)+i, and (2∠1)+1 has its 1 outside.
    expect(parse("(2∠π/2+x)")).toMatchObject({ op: "∠", b: { op: "+" }, boxed: true });
    expect(parse("(2∠1)+1")).toMatchObject({ op: "+", a: { op: "∠" } });
    expect(print(parse("[√(5),∠π/2-tan⁻¹(1/2)]"))).toBe("[√(5)∠π/2-tan⁻¹(1/2)]");
    expect(parse("[2,∠x,∠y]")).toEqual(parse("[2∠x∠y]"));
    for (const s of ["[2∠x+1,3]", "[(1∠2),3]", "(2∠x+1)+1"]) {
      expect(print(parse(s))).toBe(s);
      expect(print(parse(rowToLinear(astToRow(parse(s)))))).toBe(s);
    }
    expect(() => parse("[1,2,∠x]")).toThrow(ParseError);
    expect(() => parse("{1,∠x}")).toThrow(ParseError);
  });
  it("brackets a negative exponent", () => expect(print(parse("2^-1"))).toBe("2^(-1)"));
  it.each(["(1.5)ʳ", "(95.493)ᵍ", "1ʳ", "-3ʳ", "xʳ", "(√(2))ʳ", "(π/4)ʳ", "85.9437°"])("writes %s with the handheld's brackets", (s) => {
    expect(print(parse(s))).toBe(s);
    expect(print(parse(rowToLinear(astToRow(parse(s)))))).toBe(s);
  });
  it.each(["[1,2].*[3,4]", "[1,2].+[3,4].*[2,2]", "a.^2", "a./(b+1)", "(-a).-b"])("%s, element by element, prints back as typed", (s) => {
    expect(print(parse(s))).toBe(s.replace("[1,2].+[3,4].*[2,2]", "[1,2].+([3,4].*[2,2])"));
    expect(print(parse(rowToLinear(astToRow(parse(s)))))).toBe(print(parse(s)));
  });
  it("shows a decimal base in brackets, (2.5)ˣ", () => {
    expect(astToRow(parse("2.5^x"))[0]).toMatchObject({ t: "group" });
    expect(astToRow(parse("25^x"))[0]).toEqual({ t: "ch", c: "2" });
  });
  it("reads 2.+3 as the number 2. and a +", () => expect(print(parse("2.+3"))).toBe("2.+3"));
  it("keeps the square in χ² command names, but not after a variable", () => {
    expect(parse("χ²Pdf(2,3)")).toEqual({ k: "call", f: "χ²Pdf", args: [{ k: "num", v: "2" }, { k: "num", v: "3" }] });
    expect(print(parse("invχ²(0.95,3)"))).toBe("invχ²(0.95,3)");
    expect(print(parse("x²"))).toBe("x^2");
  });
  it("ignores a comment after ©", () => {
    expect(print(parse("2+3 ©the total"))).toBe("2+3");
    expect(print(parse('"a©b"'))).toBe('"a©b"');
  });
  it.each([
    ["2+", "unexpected end"],
    ["(x", "expected )"],
    [")", "unexpected input"],
    ["1,,2", "unexpected input"],
    ["2**3", "unexpected input"],
  ])("%s is a syntax error", (s, msg) => {
    expect(() => parse(s)).toThrow(ParseError);
    expect(() => parse(s)).toThrow(msg);
  });
});

describe("quotes inside a string", () => {
  // Two quotes in a string are one quote, as the handheld reads "a""b" and as Giac writes one back.
  it("reads a doubled quote as one", () => {
    expect(parse('"hello"""')).toEqual({ k: "str", v: 'hello"' });
    expect(parse('"a""b"')).toEqual({ k: "str", v: 'a"b' });
    expect(parse('""""')).toEqual({ k: "str", v: '"' });
    expect(parse('""')).toEqual({ k: "str", v: "" });
  });
  it("writes a quote twice again", () => {
    for (const s of ['"hello"""', '"a""b"', '""""', 'len("say ""hi""")']) expect(print(parse(s))).toBe(s);
  });
  it("still ends a string at a single quote", () => expect(print(parse('"a"+"b"'))).toBe('"a"+"b"'));
});

describe("& between strings", () => {
  // Checked on a real CX II CAS: & binds tighter than × and negation, looser than ^, and before =.
  const tree = (s: string) => JSON.stringify(parse(s));
  it("joins tighter than × and negation, looser than ^", () => {
    expect(tree('"a"&"b"*2')).toBe(tree('("a"&"b")*2'));
    expect(tree('-"a"&"b"')).toBe(tree('-("a"&"b")'));
    expect(tree('"a"&"b"^2')).toBe(tree('"a"&("b"^2)'));
    expect(tree('"a"&"b"="ab"')).toBe(tree('("a"&"b")="ab"'));
  });
  it("prints with the handheld's brackets and reads back the same", () => {
    expect(print(parse('-"a"&"b"'))).toBe('-("a"&"b")');
    expect(print(parse('("a"&"b")*x'))).toBe('("a"&"b")*x');
    expect(print(parse('"a"&("b"&"c")'))).toBe('"a"&"b"&"c"');
    expect(print(parse('"x="&string(3)'))).toBe('"x="&string(3)');
    for (const s of ['"a"&("b"+"c")', '"a"&"b"="ab"', '("a"&"b")^2']) expect(print(parse(print(parse(s))))).toBe(print(parse(s)));
    expect(print(parse('"a"&("b"+"c")'))).toBe('"a"&("b"+"c")');
  });
});

describe("a matrix with its rows after semicolons", () => {
  // All checked on a real CX II CAS.
  it.each([
    ["[1,2;3,4]", "[[1,2][3,4]]"],
    ["[1;2;3]", "[[1][2][3]]"],
    ["[x^2+1,sin(y);{1}[1],-2]", "[[x^2+1,sin(y)][{1}[1],-2]]"],
    ["det([1,2;3,4])+1", "det([[1,2][3,4]])+1"],
    ["[1,2;3,4]→m", "[[1,2][3,4]]→m"],
    ["f(a):=[a,1;0,a]", "f(a):=[[a,1][0,a]]"],
    ["m*[1;2]", "m*[[1][2]]"],
  ])("%s is %s", (typed, rows) => expect(parse(typed)).toEqual(parse(rows)));
  it.each(["[1,2;3]", "[1,2;]", "[;]", "[]", "[1,,2]", "[1,;2,3]", "[[1,2;3,4]]", "[[1;2],[3;4]]", "[[1,2][3]]", "[[1,2],[3,4]]", "[[1,2][3,4],[5,6]]", "[[1,2],]", "{1;2}", "(1;2)", "f(1;2)", "1;2"])(
    "%s is a syntax error",
    (s) => expect(() => parse(s)).toThrow(ParseError),
  );
  it("takes Giac's own answers as they come", () => {
    expect(parse("[]", { giac: true })).toEqual({ k: "mat", rows: [[]] });
    expect(parse("[[1,2],[3]]", { giac: true })).toMatchObject({ k: "mat" });
  });
});
