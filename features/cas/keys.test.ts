// SPDX-License-Identifier: GPL-3.0-or-later
// A device keyboard's typing, read from its hidden text box.
import { describe, expect, it } from "vitest";
import { typedKeys } from "./keys";

describe("typedKeys", () => {
  it("types what was added", () => {
    expect(typedKeys("", "x+1")).toEqual([{ k: "char", c: "x" }, { k: "char", c: "+" }, { k: "char", c: "1" }]);
  });

  it("deletes what was taken away, then types the rest (a word swapped for a suggestion)", () => {
    expect(typedKeys("sinn", "sin(")).toEqual([{ k: "backspace" }, { k: "char", c: "(" }]);
    expect(typedKeys("ab", "")).toEqual([{ k: "backspace" }, { k: "backspace" }]);
  });

  it("turns a new line into enter", () => {
    expect(typedKeys("2", "2\n")).toEqual([{ k: "enter" }]);
  });
});
