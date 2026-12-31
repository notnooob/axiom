// SPDX-License-Identifier: GPL-3.0-or-later
/** What a function is refused for as it's typed, and what's left for the engine: each as a real CX II CAS has it. */
import { describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { argumentRefusal } from "./eval-arguments";

const FEW = "Error: Too few arguments";
const MANY = "Error: Too many arguments";
const KIND = "Error: Wrong kind of input";
const ARGUMENT = "Error: Argument error";
const DOMAIN = "Error: Domain error";
const TRUTH = "Error: true and false can't be used in a calculation";
const LIST = "Error: Expected a list";
const BOX = "Error: Expected a list or matrix";
const MATRIX = "Error: Expected a matrix";
const VARIABLE = "Error: Expected a variable name";
const SIZED = "Error: Expected text, a list or a matrix";

/** With 5 in a, {1,2} in l, a matrix in m, text in s and a condition in w. */
const HELD: Record<string, string> = { a: "NUM", l: "LIST", m: "MAT", s: "STR", w: "EXPR", f: "FUNC" };
const OWN: Record<string, string> = { f: "dim(x)", g: "x^2", c: "completeSquare(x^2+2*x,x)", k: "solve(x^2=4,x)|x>0", e: "expand((x+1)^2,x)", h: "dim(x)|x={1,2}" };
const said = (text: string) =>
  argumentRefusal(
    text,
    async (name) => HELD[name] ?? "NONE",
    async (name) => (OWN[name] ? { params: ["x"], body: parse(OWN[name]!) } : null),
  );

describe("what a function takes", () => {
  it.each([
    ["dim(65)", SIZED],
    ["dim(x)", SIZED],
    ["dim(x+1)", SIZED],
    ["dim(a)", SIZED],
    ["dim(2*a)", SIZED],
    ["dim(w)", SIZED],
    ["2*dim(65)+1", SIZED],
    ["{dim(65)}", SIZED],
    ["dim(solve(x^2=4,x))", SIZED],
    // The engine would never stop looking for its last term.
    ["seqn(n^2,x>1)", "Error: Domain error"],
    ["dim()", FEW],
    ["dim(l,l)", MANY],
    ['mid("2+3")', FEW],
    ["mid({1,2,3},0)", DOMAIN],
    ['left("abc",x)', DOMAIN],
    ["left(65,1)", ARGUMENT],
    ["augment({1,2},3)", BOX],
    ["augment({1,2},[1,2])", KIND],
    ["dotP(x,y)", BOX],
    ["sum(2)", BOX],
    ["mean(x)", BOX],
    ["norm({3,4})", MATRIX],
    ["det(x)", MATRIX],
    ["trace(l)", "Error: Needs a square matrix"],
    ["identity(l)", KIND],
    ["identity(0)", DOMAIN],
    ["newMat(2,2.5)", DOMAIN],
    ["char(6.5)", DOMAIN],
    ["char(65536)", DOMAIN],
    ["char(2+3*i)", DOMAIN],
    ["ord(l)", null],
    ["ord(97)", "Error: Expected text in quotes"],
    ['expr("2+3",2)', MANY],
    ["corrMat({1,2},3)", LIST],
    ["abs(true)", TRUTH],
    ["conj(x>1)", TRUTH],
    ["arcLen(x^2,2,0,1)", VARIABLE],
    ["solve(x^2=4,x+1)", VARIABLE],
    ["fMax(x^2,x>1)", VARIABLE],
    ["limit(x^2,x,l)", ARGUMENT],
    ["tvmN(true,2,3,4)", ARGUMENT],
    ["tvmN(1,2,3)", FEW],
    ["binomPdf(l,0.5,2)", KIND],
    ["nSolve(x^2,x)", "Error: nSolve needs one equation in one unknown"],
    ["SortA {3,1,2}", VARIABLE],
    ["SortA a", KIND],
    ["SortA l", null],
    ["Fill 2,x", VARIABLE],
    ["Fill 2,l", null],
    ["DelVar x+1", VARIABLE],
    ["DelVar x,y", null],
    ["RandSeed x", KIND],
    ["f(2)", SIZED],
    ["f(a)+1", SIZED],
    ["c(2)", VARIABLE],
    ["k(1/3)", VARIABLE],
  ])("%s: %s", async (text, want) => expect(await said(text)).toBe(want));

  // Right on the handheld, or not known before it's worked out.
  it.each([
    "dim(l)", "dim(m)", "dim(s)", "dim(l+1)", "dim(g(2))", "dim(dim(m))", "dim(seq(k^2,k,1,3))",
    "dim(x)|x={1,2}", "seq(dim(k),k,1,3)", "{1,2}→x:dim(x)", "Define g(x)=dim(x)", "g(x):=dim(x)", "dim(x)→g(x)",
    "when(true,1,dim(65))", 'left("abc",0)', 'left("abc",2.)', "identity(a)", "identity(l[2])", "newList(0)", "newMat(2.,2)",
    "solve({x+y=3,x-y=1},{x,y})", "solve({x+y=3,x-y=1},x,y)", "completeSquare(x^2+y^2+2*x,x,y)", "binomCdf(3,0.5,{0,1,5})", "binomPdf(0,0.3,0)",
    "nSolve(x^2=2,x=1)", "nDerivative(x^2,x=1)", "zeros({x+y,x-y},{x,y})", "max(1,2)", "max({1,2})", "piecewise(1,x>1,2,x≤1)", "normCdf(0,1)", "tvmN(5,1000,-90,0,1,1)",
    "isPrime(x)", "f(l)", "f(g(2))", "h(2)", "e(2)", "c(x)", "k(x)", "identity(n)|n=2", "sum({1,2})", "sum(m)", "dim(ans)", "log(8,2)", "log(8)", "d(x^2,x,2)", "∫(x^2,x)", "∫(x^2,x,0,1)", "Σ(k,k,1,n)", "dim(",
  ])("%s isn't", async (text) => expect(await said(text)).toBeNull());
});
