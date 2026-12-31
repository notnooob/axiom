// SPDX-License-Identifier: GPL-3.0-or-later
/** What a distribution takes, and what it's 0 for: each checked on a real CX II CAS. */
import { describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { distributions } from "./eval-distribution";

const put = (line: string) => {
  try {
    return print(distributions(parse(line)));
  } catch (e) {
    return (e as Error).message;
  }
};
const DOMAIN = "Error: Domain error";

describe("distributions", () => {
  it.each([
    // What can't happen is 0, where Giac says undef or stops.
    ["binomPdf(2,0.9,8)", "0."],
    ["binomPdf(2,0.9,-1)", "0."],
    ["geomPdf(0.3,0)", "0."],
    ["geomPdf(1,1)", "1."],
    ["poissPdf(3,-1)", "0."],
    ["binomPdf(3,0.5,{0,1,5})", "{binomPdf(3,0.5,0),binomPdf(3,0.5,1),0.}"],
    ["binomCdf(2,0.9,3,10)", "0."],
    ["poissCdf(3,-3,-1)", "0."],
    // Bounds are cut to the ends, and only whole numbers between them count.
    ["binomCdf(2,0.9,-3,1)", "binomCdf(2,0.9,0,1)"],
    ["binomCdf(5,0.3,-1,8)", "binomCdf(5,0.3,0,5)"],
    ["geomCdf(0.3,2.5,4.5)", "geomCdf(0.3,3,4)"],
    ["poissCdf(3,1.5,2.5)", "poissCdf(3,2,2)"],
    // These were numbers: −0.2499, −0.224042, 0.439247, 1.2, −0.682689.
    ["geomCdf(0.3,5,2)", DOMAIN],
    ["poissCdf(3,4,2)", DOMAIN],
    ["binomPdf(2.5,0.3,1)", DOMAIN],
    ["geomPdf(1.2,1)", DOMAIN],
    ["normCdf(-1,1,0,-1)", DOMAIN],
    ["normPdf(1,0,-1)", DOMAIN],
    ["binomPdf(5,0.3,1.5)", DOMAIN],
    ["tCdf(2,1,5)", DOMAIN],
  ])("%s", (line, expected) => expect(put(line)).toBe(expected));

  // The handheld's own approximation, off in the eighth figure, with each area cut to 15 places.
  it.each([
    ["normCdf(-1,1,0,1)", "0.68268948087374"],
    ["normCdf(-∞,1,0,1)", "0.84134474043687"],
    ["normCdf(1,-1,10,1)", "0."],
    ["normCdf(1,0,0,1)", DOMAIN],
    ["tCdf(-∞,∞,2.5)", "1."],
    ["tCdf(1,-1,2.5)", DOMAIN],
    ["invt(0,3)", "-∞"],
    ["invt(2.5,3)", DOMAIN],
    ["invt(0.5,-1)", DOMAIN],
    ["invBinom(-1,5,0.5)", DOMAIN],
    ["invt(1,2.5)", "∞"],
  ])("%s", (line, expected) => expect(put(line)).toBe(expected));

  it.each(["binomPdf(5,0.3,2)", "binomCdf(5,0.3,1,3)", "binomCdf(5,0.3,3)", "binomPdf(5,0.3)", "binomPdf(n,0.3,x)", "normCdf(a,b,μ,σ)", "poissCdf(3,2)", "geomCdf(0.3,2,4)", "1+binomPdf(10,1/2,3)"])(
    "leaves %s",
    (line) => expect(put(line)).toBe(print(parse(line))),
  );
});
