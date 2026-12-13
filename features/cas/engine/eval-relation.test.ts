// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { conjoin, joinRelations, oriented } from "./eval-relation";

const p = (s: string) => parse(s);

// The handheld's answers, checked on a real CX II CAS.
describe("x≠c joined by and/or", () => {
  it.each([
    ["and", "x≠2", "x>5", "x>5"],
    ["or", "x≠2", "x>5", "x≠2"],
    ["or", "x≠2", "x<5", "true"],
    ["or", "x≠2", "x=2", "true"],
    ["and", "x≠2", "x=2", "false"],
    ["and", "x≠2", "x≠2", "x≠2"],
    ["or", "x≠2", "x≠3", "true"],
    ["and", "2≠x", "x>5", "x>5"],
  ] as const)("%s of %s and %s is %s", (op, l, r, want) => expect(print(joinRelations(op, p(l), p(r))!)).toBe(want));
  it.each([
    ["and", "x≠2", "x<5"],
    ["and", "x≠2", "x≠3"],
    ["and", "x≠2", "y>1"],
    ["or", "x=2", "x>5"],
  ] as const)("leaves %s of %s and %s as it is", (op, l, r) => expect(joinRelations(op, p(l), p(r))).toBeNull());
});

describe("a constraint joined to an answer", () => {
  it.each([
    [["x≠2", "x>0"], "x>0 and x≠2"],
    [["x≠-1", "x>0"], "x>0"],
    [["x≠-2", "x<0"], "x≠-2 and x<0"],
    [["x≠-2 and x≠2", "x>-5"], "x>-5 and x≠-2 and x≠2"],
    [["x≠2", "x≠3"], "x≠2 and x≠3"],
    [["true", "x>0"], "x>0"],
    [["x^2≠4", "x>0"], "x^2≠4 and x>0"],
  ])("%j is %s", (parts, want) => expect(print(conjoin(parts.map(p)))).toBe(want));
});

describe("a relation read the way it was typed", () => {
  it("turns Giac's 2>x back into x<2, and leaves 2>x typed as such", () => {
    expect(print(oriented(p("x<2"), p("2>x")))).toBe("x<2");
    expect(print(oriented(p("x+1<3"), p("3>x+1")))).toBe("x+1<3");
    expect(print(oriented(p("2>x"), p("2>x")))).toBe("2>x");
    expect(print(oriented(p("x≠2 and x<5"), p("x≠2 and 5>x")))).toBe("x≠2 and x<5");
    expect(print(oriented(p("x<y|y=2"), p("2>x")))).toBe("x<2");
  });
});
