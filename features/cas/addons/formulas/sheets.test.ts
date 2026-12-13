// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { parse } from "../../math/ast";
import { rowOf } from "../kit/math";
import { SHEETS } from "./sheets";

const cards = SHEETS.flatMap((s) => s.formulas).filter((f) => !f.plain);
const flat = (row: unknown): string => JSON.stringify(row);

describe("formula sheets", () => {
  it("writes every card in syntax the entry line reads", () => {
    for (const f of cards) expect(() => parse(f.math), f.name).not.toThrow();
  });
  it("writes a derivative as the template, not d divided by dx", () => {
    for (const f of cards) expect(f.math, f.name).not.toMatch(/d\/dx\(/);
    expect(flat(rowOf("d(x^n,x)=n*x^(n-1)", true))).toContain('"t":"deriv"');
  });
  it("keeps capitals on the card", () => {
    expect(flat(rowOf("Δ=b^2-4*a*c", true))).toContain('"c":"Δ"');
    const triangle = flat(rowOf("A=1/2*a*b*sin(C)", true));
    expect(triangle).toContain('"c":"A"');
    expect(triangle).toContain('"c":"C"');
  });
  it("still folds what a student typed, as the handheld does", () => {
    expect(flat(rowOf("Δ=1"))).toContain('"c":"δ"');
  });
});
