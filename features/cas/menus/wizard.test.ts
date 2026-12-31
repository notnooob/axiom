// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { CONFIDENCE_INTERVALS, STAT_CALCULATIONS, STAT_TESTS } from "./calculator-menu";
import { COLOURS_ASIDE } from "../graphs/colours";
import type { MenuAction } from "./types";
import { buildWizard, openAside, openWizard, wizardKeyPress, type WizardState } from "./wizard";

type Dialog = Extract<MenuAction, { kind: "wizard" }>;
const dialogOf = (items: { label: string; action?: MenuAction }[], label: string) => items.find((i) => i.label === label)!.action as Dialog;
const type = (w: WizardState, text: string) => wizardKeyPress(w, { k: "text", text }).state!;
const tab = (w: WizardState) => wizardKeyPress(w, { k: "tab" }).state!;

describe("statistics dialogs, step by step as on the handheld", () => {
  it("asks Num of Lists first, then the lists; Esc goes back a step", () => {
    const first = openWizard(dialogOf(STAT_CALCULATIONS, "One-Variable Statistics..."));
    expect(first.wizard.fields.map((f) => f.label)).toEqual(["Num of Lists:"]);
    const second = wizardKeyPress(type(first, "2"), { k: "enter" }).state!;
    expect(second.wizard.fields.map((f) => f.label)).toEqual(["X1 List:", "X2 List:"]);
    expect(wizardKeyPress(second, { k: "esc" }).state).toBe(second.back);
    const filled = type(tab(type(second, "a")), "b");
    expect(wizardKeyPress(filled, { k: "enter" }).done).toBe("OneVar 2,a,b");
  });

  it("asks Data or Stats, and words the hypothesis while the command takes its code", () => {
    const first = openWizard(dialogOf(STAT_TESTS, "t Test..."));
    expect(first.values).toEqual(["Data"]);
    const data = wizardKeyPress(first, { k: "enter" }).state!;
    expect(data.wizard.fields.map((f) => f.label)).toEqual(["μ0:", "List:", "Frequency List:", "Alternate Hyp:"]);
    expect(data.values[3]).toBe("Ha: μ ≠ μ0");
    const done = { ...data, values: ["5", "a", "1", "Ha: μ > μ0"] };
    expect(buildWizard(done)).toBe("tTest 5,a,1,1");
  });

  it("refuses OK with a required field empty, naming it as the handheld's Input Error does", () => {
    const stats = wizardKeyPress({ ...openWizard(dialogOf(CONFIDENCE_INTERVALS, "t Interval...")), values: ["Stats"] }, { k: "enter" }).state!;
    const r = wizardKeyPress(stats, { k: "enter" });
    expect(r.error).toBe("Input Error: Required field is empty! Field # 1: x̄:");
    expect(r.state).toBe(stats);
  });
});

describe("Conditional Attributes' Colors...", () => {
  const dialog = openWizard({ kind: "wizard", title: "Conditional Attributes", fields: [{ label: "Show When:" }, { label: "Line Color:" }], aside: COLOURS_ASIDE, build: "{0};{1}" });
  const press = (w: WizardState, k: "tab" | "enter" | "esc" | "right" | "click") => wizardKeyPress(w, { k });

  it("comes after the fields and before OK and Cancel, as on the handheld", () => {
    const colours = tab(tab(type(dialog, "a>0")));
    expect(press(tab(colours), "enter").done).toBe("a>0;");
    expect(press(press(colours, "right").state!, "enter").done).toBe("a>0;");
    expect(press(tab(tab(colours)), "enter")).toEqual({ state: null, button: undefined });
    expect(tab(tab(tab(colours))).focus).toBe(0);
  });

  it("opens the chart over the dialog, and OK or esc there goes back to it as it was", () => {
    const colours = tab(tab(type(dialog, "a>0")));
    for (const chart of [press(colours, "enter").state!, press(colours, "click").state!, openAside(colours)]) {
      expect(chart.wizard.chart).toHaveLength(15);
      for (const k of ["enter", "esc", "click"] as const) expect(press(chart, k)).toMatchObject({ state: colours });
    }
  });
});
