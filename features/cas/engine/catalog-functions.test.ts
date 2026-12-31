// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The Catalog's functions Giac has no word for, and those worked out before
 * an entry reaches it. The ones on the engine, against answers checked on a
 * real CX II CAS:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/catalog-functions
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isReservedName, num, parse, type Ast } from "../math/ast";
import { print } from "../math/print";
import { conversionArg, formatted, rungeKutta, toBase, valuesIn } from "./eval-catalog";
import { DEFAULT_SETTINGS, evaluate, setupCommands, type Giac, type Settings } from "./evaluate";

describe("format", () => {
  it.each([
    ["1.234567", "f3", "1.235"],
    ["1.234567", "s2", "1.23E0"],
    ["1234567", "s4", "1.2346E6"],
    ["1234567", "e2", "1.23E6"],
    ["0.00012345", "e2", "123.E-6"],
    ["0.00012345", "s3", "1.235E-4"],
    ["1234.567", "g3", "1,234.567"],
    ["1234.5678", "g2,r;", "1,234;57"],
    ["1.234567", "g3,r:", "1:235"],
    ["1234567", "f2", "1234567.00"],
    ["100", "f0", "100."],
    ["2.5", "f0", "3."],
    // A half goes away from 0, as decimals and not as the double just under it.
    ["1.005", "f2", "1.01"],
    ["-2.345", "f2", "-2.35"],
    ["9.99", "s1", "1.0E1"],
  ])("%s as %s is %s", (value, spec, want) => {
    const v: Ast = value.startsWith("-") ? { k: "neg", a: num(value.slice(1)) } : num(value);
    expect(formatted(v, spec)).toEqual({ k: "str", v: want });
  });
  it("refuses a form it doesn't know, and what isn't a number", () => {
    for (const spec of ["q", "n2", "f1,", ""]) expect(() => formatted(num("1.5"), spec)).toThrow("Domain error");
    expect(() => formatted(parse("x"), "f2")).toThrow("Wrong kind of input");
  });
});

describe("exp▶list", () => {
  it.each([
    ["x=1 or x=2 or x=3", "x", "{1,2,3}"],
    ["x=1 or y=2", "x", "{1}"],
    ["x=1 and y=2", "{x,y}", "[1,2]"],
    ["x=1 and y=2", "x", "{piecewise(1,y=2)}"],
    ["false", "x", "{}"],
    ["x>1", "x", "{}"],
  ])("%s for %s is %s", (a, of, want) => expect(print(valuesIn(parse(a), parse(of)))).toBe(want));
});

describe("▶logbase and ▶approxFraction with what's in their brackets", () => {
  it("keeps the brackets with the conversion", () => {
    const a = parse("1+0.333▶approxFraction(0.01)");
    expect(a).toMatchObject({ k: "post", op: "▶approxFraction(0.01)" });
    expect(print(a)).toBe("(1+0.333)▶approxFraction(0.01)");
    expect(print(conversionArg(a, "▶approxFraction")!)).toBe("0.01");
    expect(conversionArg(parse("0.333▶approxFraction()"), "▶approxFraction")).toBeNull();
  });
  it.each([
    ["ln(x)", "10", "log(x)/(log(ℯ))"],
    ["ln(x)/(ln(5))", "2", "log(x,2)/(log(5,2))"],
    ["ln(5)", "5", "1/(log(ℯ,5))"],
    ["log(x,5)", "5", "log(x,5)"],
  ])("%s to base %s is %s", (a, base, want) => expect(print(toBase(parse(a), parse(base))).replace(/\((log\([^()]*\))\)/g, "$1")).toBe(want.replace(/\((log\([^()]*\))\)/g, "$1")));
});

describe("rk23", () => {
  const run = async (f: (x: number, y: number[]) => number[], range: [number, number], start: number[], step: number, tolerance = 0.001) => {
    const r = await rungeKutta(async (x, y) => f(x, y), range, start, step, tolerance);
    return r.rows.map((row) => row.slice(1).map((v) => Number(v.toPrecision(6))));
  };
  it("takes the handheld's steps, so its answers", async () => {
    expect(await run((_, [y]) => [0.001 * y! * (100 - y!)], [0, 100], [10], 10)).toEqual([[23.1888, 45.0689, 69.0426, 85.8952, 94.4508, 98.3324, 99.5445, 99.867, 100.042, 100.047]]);
    expect(await run((_, [y]) => [-0.5 * y!], [0, 2], [1], 1, 0.0001)).toEqual([[0.606498, 0.367823]]);
    expect(await run((_, [p, q]) => [p!, -q!], [0, 1], [1, 2], 1)).toEqual([[2.71774], [0.73556]]);
  });
  it("ends at the last answer, not past it", async () => {
    expect(await run((x, [y]) => [x + y!], [0, 1], [1], 0.3)).toEqual([[1.39965, 2.04383, 3.01829]]);
  });
  it("is undef from a slope that can't be worked out on", async () => {
    const r = await rungeKutta(async () => null, [0, 1], [1], 0.5, 0.001);
    expect(r).toEqual({ xs: [0, 0.5, 1], rows: [[1, NaN, NaN]] });
  });
});

describe("names", () => {
  it.each([
    ["sumSeq(k,k,1,5)", "Σ(k,k,1,5)"],
    ["prodSeq(k,k,1,5)", "Π(k,k,1,5)"],
    ["nDeriv(x^2,x)", "centralDiff(x^2,x)"],
    ["arcsin(1/2)", "sin⁻¹(1/2)"],
    ["chi2Cdf(0,1,2)", "χ²Cdf(0,1,2)"],
    ["R▶Pθ(1,1)", "R▶Pθ(1,1)"],
    ["GETTYPE(a)", "getType(a)"],
    ["5=:a", "5→a"],
    ["a=>b", "a⇒b"],
    ["a<=>b", "a⇔b"],
    ["a or b nand c and d", "a or b nand c and d"],
    ["(a nand b) or c", "(a nand b) or c"],
    ["[1,2] .* [3,4]", "[1,2].*[3,4]"],
    ["3 .+[1,2]", "3 .+[1,2]"],
  ])("%s reads as %s", (typed, want) => expect(print(parse(typed))).toBe(want));
  it("are taken, as the handheld's are", () => {
    for (const n of ["getType", "format", "ifFn", "seqn", "nand", "rk23"]) expect(isReservedName(n)).toBe(true);
  });
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
let giac: Giac;
let close: () => void;

describe.skipIf(!on)("On the engine, as the handheld answers", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    const engine = await (await import("../../../scripts/node-engine.ts")).nodeEngine();
    giac = engine.giac;
    close = engine.close;
  });
  afterAll(() => close?.());
  beforeEach(async () => {
    await giac("restart");
    for (const c of setupCommands(DEFAULT_SETTINGS)) await giac(c);
  });

  /** The last of some lines' answer, or its error (the lines parted by " ; "). */
  const answer = async (lines: string, settings: Partial<Settings> = {}) => {
    let out = "";
    for (const l of lines.split(" ; ")) {
      const r = await evaluate(l, giac, { settings: { ...DEFAULT_SETTINGS, ...settings } });
      out = r.ok ? print(r.output) : r.error;
    }
    return out;
  };
  const NAME = "Error: Expected a variable name";
  const DOMAIN = "Error: Domain error";
  const KIND = "Error: Wrong kind of input";

  it.each([
    ["x>1 nand x<5", "x≤1 or x≥5"],
    ["x=1⇔x=2", "x≠1 and x≠2"],
    ["not(x>1⇒y<5)", "x>1 and y≥5"],
    ["a nand b", "not a or not b"],
    ["true→a ; a and b", "b"],
    ["Define g(x)=x>1⇒x<5 ; g(3)", "true"],
    ["5 nand 3", "-2"],
    ["7 nand 3 nand 2", "-1"],
    ["7 or 8 nand 3", "-4"],
    ["5→a ; 3→b ; a⇒b", "-5"],
    ["5→a ; not a", "-6"],
    ["Define g(x,y)=x nand y ; g(5,3)", "-2"],
    ["{1,2,3} nand {3,4,5}", "{-2,-1,-2}"],
    ["{true,false} nor {false,false}", "{false,true}"],
    ["[[1,2][3,4]]⇒[[1,1][1,1]]", "[[-1,-3][-3,-5]]"],
    ["{1,2} and 3", "3 and {1,2}"],
    ["5 nand 3.5", "Error: Argument must be true, false or a whole number"],
    ["3→a ; a and b", "Error: Argument must be true, false or a whole number"],
    ["when(x>1 nand x<5,1,2)|x=3", "2"],
    ["Define g(x)=Func:If x>1 nand x<5 Then:Return 1:EndIf:Return 2:EndFunc ; g(3)", "2"],
  ])("%s is %s", async (typed, want) => expect(await answer(typed)).toBe(want));

  it.each([
    ["getType(x)", "NONE"],
    ["5→a ; getType(a)", "NUM"],
    ["1/2→a ; getType(a)", "NUM"],
    ["true→a ; getType(a)", "EXPR"],
    ["π→a ; getType(a)", "EXPR"],
    ["x^2=4→w ; getType(w)", "EXPR"],
    ["{1,2}→a ; getType(a)", "LIST"],
    ["[1,2]→a ; getType(a)", "MAT"],
    ["Define g(x)=x^2 ; getType(g)", "FUNC"],
    ["Define g(x)=Prgm:Disp x:EndPrgm ; getType(g)", "PRGM"],
    ["Define g(v)=getType(v) ; g(x)", "EXPR"],
    ["Define g(v)=getType(v) ; g([1,2])", "MAT"],
  ])("%s is %s", async (typed, want) => expect(await answer(typed)).toBe(`"${want}"`));

  it.each([
    ["getType(5)", NAME],
    ["getType(π)", NAME],
    ["exp▶list(solve(x^2-x-2=0,x),x)", "{-1,2}"],
    ["exp▶list(solve(sin(x)=0,x),x)|0≤x≤6", "{0,π}"],
    ["exp▶list(solve(x+y=3 and x-y=1,{x,y}),{x,y})", "[2,1]"],
    ["solve(x^2=9,x)→s ; exp▶list(s,x)", "{-3,3}"],
    ["Define g(a)=exp▶list(solve(x^2=a,x),x) ; g(4)", "{-2,2}"],
    ["format(π,\"f4\")", '"3.1416"'],
    ["Define g(x)=format(x,\"f1\")&\"cm\" ; g(2.25)", '"2.3cm"'],
    ["ln(x)▶logbase(10)", "log(x)/(log(ℯ))"],
    ["log(x,5)▶logbase(2)", "log(x,2)/(log(5,2))"],
  ])("%s is %s", async (typed, want) => expect(await answer(typed)).toBe(want));

  it.each([
    ["centralDiff(x^2,x)", "2.*x"],
    ["centralDiff(x^2,x,h)", "2*x"],
    ["centralDiff(sin(x),x=0,0.1)", "0.998334"],
    ["Define g(x)=centralDiff(x^3,x) ; g(2)", "12."],
    ["centralDiff(x^2,5)", NAME],
    ["avgRC(x^2,x,h)", "2*x+h"],
    ["2→x ; avgRC(x^2-x+2,x)", "3.001"],
    ["derivative(x^3,x,-1)", "x^4/4"],
    ["derivative(x^3,x=2)", NAME],
    ["dominantTerm(sin(x),x,π)", "π-x"],
    ["interpolate({0,1,2,3},{0,2,3},{1,5,7},{2,2,1})", "{1,3,5,7}"],
    ["Define g(t)=interpolate(t,{0,2},{0,2},{1,1}) ; g(1)", "1"],
    ["5→x ; rk23(x+y,x,y,{0,1},1,0.3)", "[[0.,0.3,0.6,0.9][1.,1.39965,2.04383,3.01829]]"],
  ])("%s is %s", async (typed, want) => expect(await answer(typed)).toBe(want));

  it.each([
    ["approxRational(0.333,5*10^(-5))", "333/1000"],
    ["approxRational(π,0.01)", "22/7"],
    ["approxRational(0.37,0.03)", "7/19"],
    ["approxRational(π)", "5419351/1725033"],
    ["1+0.333▶approxFraction(0.01)", "4/3"],
    ["colAugment([[1,2][3,4]],[[5,6]])", "[[1,2][3,4][5,6]]"],
    ["colAugment([1,2],[3,4])", "[[1,2][3,4]]"],
    ["colAugment({1,2},{3,4})", KIND],
    ["constructMat(1/(m+n),m,n,2,3)", "[[1/2,1/3,1/4][1/3,1/4,1/5]]"],
    ["constructMat(x,x,5,2,2)", NAME],
    ["5→n ; constructMat(m*n,m,n,2,2)", "[[1,2][2,4]]"],
    ["[1,2] .* [3,4]", "[3,8]"],
    ["{1,2} .* [3,4]", "Error: Sizes do not match"],
    ["freqTable▶list({1,2,3,4},{1,4,3,1})", "{1,2,2,2,2,3,3,3,4}"],
    ["frequency({1,2,ℯ,3,π,4,5,6,\"hello\",7},{2.5,4.5})", "{2,4,3}"],
    ["ifFn({1,2,3}<2.5,{4,5,6},{7,8,9})", "{4,5,9}"],
    ["ifFn({2,\"a\"}<2.5,{6,7},{9,10},\"err\")", '{6,"err"}'],
    ["count({1,\"a\",x})", "1"],
    ["count({1,2},{3,4,5})", "5"],
    ["shift({1,2,3},1)", "{2,3,undef}"],
    ["isVoid(x)", "isVoid(x)"],
    ["5→x ; isVoid(x)", "false"],
    ["inString(\"abcabc\",\"b\",3)", "5"],
    ["inString(\"abc\",\"z\")", "0"],
    ["invBinom(0.5,10,0.5,1)", "[[4,0.376953][5,0.623047]]"],
    ["invBinomN(0.01,0.5,5,1)", "[[21,0.013302][22,0.00845]]"],
    ["randBin(5,0,3)", "{0,0,0}"],
    ["randBin(5,0.5,0)", DOMAIN],
    ["polyDegree(randPoly(x,3),x)", "3"],
    ["root(8)", "2*√(2)"],
    ["cosh(ln(2))", "5/4"],
    ["csch⁻¹(0.5)", "1.44364"],
    ["prodSeq({k,2},k,1,3)", "{6,8}"],
    ["solve(system(x+y=3,x-y=1),{x,y})", "x=2 and y=1"],
  ])("%s is %s", async (typed, want) => expect(await answer(typed)).toBe(want));

  it.each([
    ["seqn(u(n-1)/n,{6},6)", "{6,3,1,1/4,1/20,1/120}"],
    ["seqn(n^2,5)", "{1,4,9,16,25}"],
    ["seqn(u(n-1)*2,{1},5,10)", "{1,2,4,8}"],
    ["seqn(10-n^2,5,8)", "{}"],
  ])("%s is %s", async (typed, want) => expect(await answer(typed)).toBe(want));

  it("takes a point's angle in the document's unit", async () => {
    expect(await answer("R▶Pθ(-1,1)")).toBe("3*π/4");
    expect(await answer("P▶Ry(4,π/3)")).toBe("2*√(3)");
    for (const c of setupCommands({ ...DEFAULT_SETTINGS, angle: "deg" })) await giac(c);
    expect(await answer("R▶Pθ(1,1)", { angle: "deg" })).toBe("45");
    expect(await answer("P▶Rx(2,60)", { angle: "deg" })).toBe("1");
  });
  it("draws the same numbers after RandSeed", async () => {
    expect(await answer("RandSeed 5")).toBe("Done");
    const first = await answer("randInt(1,1000)");
    expect(await answer("RandSeed 5 ; randInt(1,1000)")).toBe(first);
  });
  it("keeps the five numbers of FiveNumSummary", async () => {
    expect(await answer("FiveNumSummary {1,2,3,4,5},{1,1,1,1,2}")).toBe('[["Title","Five-Number Summary"]["MinX",1.]["Q₁X",2.]["MedianX",3.5]["Q₃X",5.]["MaxX",5.]]');
    expect(await answer("stat.medianx")).toBe("3.5");
  });
});
