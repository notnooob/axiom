// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../engine/evaluate";
import { fnBody } from "./definitions";

describe("A Graphs function's engine definition", () => {
  it("restricts the domain after |, as Define does", () => {
    expect(fnBody("x^2|0≤x≤3", DEFAULT_SETTINGS)).toMatch(/^piecewise\(/);
    expect(fnBody("x^2", DEFAULT_SETTINGS)).not.toMatch(/piecewise/);
  });

  it("leaves ° and ∠ to the angle unit it's worked out in, the graph's or its table's", () => {
    // acos(−1) is π, 180 or 200 to Giac, so x° is x in degrees and x·π/180 in radians.
    for (const text of ["sin(x°)", "abs((2∠x))", "xʳ"]) {
      expect(fnBody(text, DEFAULT_SETTINGS)).toContain("acos(-1)");
      expect(fnBody(text, { ...DEFAULT_SETTINGS, angle: "deg" })).toBe(fnBody(text, { ...DEFAULT_SETTINGS, angle: "rad" }));
    }
  });
});
