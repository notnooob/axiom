// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../engine/evaluate";
import { fnBody } from "./definitions";

describe("A Graphs function's engine definition", () => {
  it("restricts the domain after |, as Define does", () => {
    expect(fnBody("x^2|0≤x≤3", DEFAULT_SETTINGS)).toMatch(/^piecewise\(/);
    expect(fnBody("x^2", DEFAULT_SETTINGS)).not.toMatch(/piecewise/);
  });
});
