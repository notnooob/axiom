// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { regression } from "./stats";

const row = (rows: [string, unknown][], name: string) => rows.find((r) => r[0] === name)?.[1] as number;

describe("polynomial regressions", () => {
  it("CubicReg recovers a cubic from its own points", () => {
    const xs = [0, 1, 2, 3, 4, 5];
    const r = regression("CubicReg", xs, xs.map((x) => x ** 3 - 2 * x + 1));
    expect(r.rows[1]).toEqual(["RegEqn", "a*x^3+b*x^2+c*x+d"]);
    [1, 0, -2, 1].forEach((v, i) => expect(row(r.rows, "abcd"[i]!)).toBeCloseTo(v, 9));
    expect(row(r.rows, "R²")).toBeCloseTo(1, 12);
  });
  it("QuartReg names five coefficients", () => {
    const xs = [-2, -1, 0, 1, 2, 3];
    const r = regression("QuartReg", xs, xs.map((x) => 2 * x ** 4 - x));
    expect(r.rows.map((x) => x[0])).toEqual(["Title", "RegEqn", "a", "b", "c", "d", "e", "R²", "Resid"]);
    expect(row(r.rows, "a")).toBeCloseTo(2, 9);
    expect(row(r.rows, "d")).toBeCloseTo(-1, 9);
  });
  it("needs one more point than the degree", () => {
    expect(() => regression("QuartReg", [1, 2, 3, 4], [1, 2, 3, 4])).toThrow("Dimension error");
  });
});

describe("Median-Median line", () => {
  it("goes through the three groups' median points", () => {
    const xs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const r = regression("MedMed", xs, [2, 3, 5, 4, 6, 7, 9, 8, 10, 12]);
    expect(row(r.rows, "m")).toBeCloseTo(1, 12);
    expect(row(r.rows, "b")).toBeCloseTo(1, 12);
  });
  it("keeps points with the same x in one group, as the handheld groups them", () => {
    // Checked on a real CX II CAS: y = 1.11765·x+2.19608 (groups of 3, 3 and 2, the two 8s together).
    const r = regression("MedMed", [1, 2, 4, 7, 8, 8, 9, 12], [3, 5, 6, 9, 11, 10, 14, 15]);
    expect(row(r.rows, "m")).toBeCloseTo(1.117647, 5);
    expect(row(r.rows, "b")).toBeCloseTo(2.196078, 5);
  });
  // Each checked on a real CX II CAS: [x, y, m, b].
  it.each([
    // An even split goes to the outer group when the sizes are equal (n = 9) or the outer one is smaller (n = 10).
    [[1, 2, 3, 4, 5, 6, 6, 8, 9], [3, 1, 4, 1.5, 9, 2.6, 5.3, 5.8, 9.7], 0.51, 2.305],
    [[1, 2, 3, 3, 4, 5, 6, 6, 7, 8], [1, 3, 2, 5, 4, 6, 8, 7, 9, 10], 1.5, -1.41667],
    // An uneven split goes to the side holding more of the run.
    [[1, 2, 3, 3, 3, 6, 7, 8, 9], [3, 1, 4, 1.5, 9, 2.6, 5.3, 5.8, 9.7], 0.584615, 1.2641],
    [[1, 2, 2, 2, 3, 4], [1, 3, 2, 4, 5, 7], 2, -1],
  ])("puts a run of equal x on the boundary where the handheld does (%j)", (x, y, m, b) => {
    const r = regression("MedMed", x, y);
    expect(row(r.rows, "m")).toBeCloseTo(m, 4);
    expect(row(r.rows, "b")).toBeCloseTo(b, 4);
  });
});
