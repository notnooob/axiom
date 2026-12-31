// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { giacName } from "../engine/translate";
import { financeFrom, financeKeyPress, financeText, newFinance, TVM_VARS, type FinanceState } from "./finance-solver";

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

  // All checked on a real CX II CAS.
  const solved = () => financeKeyPress({ ...newFinance(), values: ["10", "5", "−1000", "0", "0.", "1", "1", "END"], focus: 4 }, { k: "enter" });

  it("stores all eight tvm. variables as a field is worked out: whole numbers as typed, the answer to 14 digits", () => {
    const stored = ["10", "5", "-1000", "0", "1628.8946267774", "1", "1", "0"];
    expect(solved().define).toEqual(TVM_VARS.map((n, i) => `${giacName(n)}:=${stored[i]}`));
    const begin = financeKeyPress({ ...newFinance(), values: ["12.0", "6", "10000", "0.", "0", "3", "3", "BEGIN"], focus: 3 }, { k: "enter" });
    expect(begin.define!.map((d) => d.split(":=")[1])).toEqual(["12.0", "6", "10000", "-927.05486885246", "0", "3", "3", "1"]);
  });

  it("stores nothing until a field is worked out, nor when there's no answer", () => {
    expect(financeKeyPress(newFinance(), { k: "char", c: "5" }).define).toBeUndefined();
    const none = financeKeyPress(newFinance(), { k: "enter" });
    expect([none.define, none.error]).toEqual([undefined, "Error: No solution found"]);
  });

  it("shows every digit of the field being edited and the document's Display Digits of the rest", () => {
    const s = solved().state!;
    expect(financeText(s, 4, 6)).toBe("1628.8946267774");
    expect(financeText({ ...s, focus: 0 }, 4, 6)).toBe("1628.89");
    expect(financeText({ ...s, focus: 0 }, 2, 6)).toBe("−1000");
    // Until one is edited, the form is what the variables hold.
    expect([s.solved, financeKeyPress(s, { k: "char", c: "5" }).state!.solved]).toEqual([4, undefined]);
  });

  it("opens with what the tvm. variables hold, 0. or 1 where one is gone", () => {
    const { state, bad } = financeFrom(new Map([["tvm.i", "5"], ["tvm.pv", "-1000"], ["tvm.fv", "1628.89462677740"], ["tvm.cpy", "4"], ["tvm.pmtat", "1"]]));
    expect([state.values, bad]).toEqual([["0.", "5", "-1000", "0.", "1628.8946267774", "1", "4", "BEGIN"], undefined]);
  });

  it("goes back to its defaults when a tvm. variable isn't a number, and says which", () => {
    expect(financeFrom(new Map([["tvm.pv", "5"], ["tvm.n", "x+1"]]))).toEqual({ state: newFinance(), bad: "tvm.n" });
    expect(financeFrom(new Map([["tvm.pmtat", "3"]])).bad).toBe("tvm.pmtat");
  });
});
