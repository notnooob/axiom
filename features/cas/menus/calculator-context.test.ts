// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { calculatorContextMenu, mathMenu, selectVariable } from "./calculator-menu";
import { looksOff, type Menu } from "./types";

const labels = (m: Menu) => m.map((i) => `${i.label}${looksOff(i) ? " [g]" : ""}`);
const base = { entry: true, selection: false, warning: false, variables: [] as string[] };

describe("the Calculator's ctrl menu, as checked on a real CX II CAS", () => {
  it("greys Clear History on an empty page, and Paste until something's been copied", () => {
    expect(labels(calculatorContextMenu({ ...base, history: false, clip: false }))).toEqual([
      "Clear History [g]",
      "Cut [g]",
      "Copy [g]",
      "Paste [g]",
      "Delete [g]",
      "Select Variable",
      "Symbols...",
      "Math Templates...",
    ]);
    const m = calculatorContextMenu({ ...base, history: true, clip: true, selection: true });
    expect(labels(m).slice(0, 5)).toEqual(["Clear History", "Cut", "Copy", "Paste", "Delete"]);
  });

  it("opens Select Variable onto a greyed <none> with no variables, drawn enabled", () => {
    const sv = selectVariable([]);
    expect(looksOff(sv)).toBe(false);
    expect(sv.items?.map((i) => [i.label, looksOff(i)])).toEqual([["<none>", true]]);
    expect(selectVariable(["a", "b"]).items?.map((i) => i.label)).toEqual(["a", "b"]);
  });

  it("leads with Graph and Math Actions where the expression has them, in the entry line or on a history entry", () => {
    const entry = calculatorContextMenu({ ...base, history: true, math: mathMenu("x^2-1") });
    expect(labels(entry).slice(0, 3)).toEqual(["Math Actions", "Clear History", "Cut [g]"]);
    const relation = calculatorContextMenu({ ...base, entry: false, math: mathMenu("y=x^2+1") });
    expect(relation.map((i) => i.label)).toEqual(["Graph", "Math Actions", "Show Warning Info...", "Clear History", "Copy", "Delete"]);
    const none = calculatorContextMenu({ ...base, entry: false, math: mathMenu("1.5") });
    expect(none.map((i) => i.label)).toEqual(["Show Warning Info...", "Clear History", "Copy", "Delete"]);
  });
});
