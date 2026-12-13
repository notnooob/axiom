// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { financeKeyPress, newFinance, type FinanceState } from "./finance-solver";

const press = (s: FinanceState, ...keys: ("up" | "down" | "tab")[]) => keys.reduce((x, k) => financeKeyPress(x, { k }).state!, s);

describe("Finance Solver", () => {
  it("opens with the handheld's values: 0. for the five, PpY and CpY 1, payments at the END", () => {
    expect(newFinance().values).toEqual(["0.", "0.", "0.", "0.", "0.", "1", "1", "END"]);
  });

  it("moves between N, I(%), PV, Pmt and FV with ▲ and ▼", () => {
    expect(press(newFinance(), "down", "down").focus).toBe(2);
    expect(press(newFinance(), "up").focus).toBe(7);
  });

  it("counts PpY up and down with ▲ and ▼, never below 1, and CpY follows it", () => {
    const atPpY = { ...newFinance(), focus: 5 };
    const up = press(atPpY, "up");
    expect(up.focus).toBe(5);
    expect(up.values.slice(5, 7)).toEqual(["2", "2"]);
    expect(press(atPpY, "down").values[5]).toBe("1");
    // Tab still moves on, to CpY, which counts by itself.
    const cpy = press(up, "tab", "up");
    expect([cpy.focus, cpy.values[5], cpy.values[6]]).toEqual([6, "2", "3"]);
  });
});
