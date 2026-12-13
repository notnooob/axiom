// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { looksOff, type Menu } from "../menus/types";
import { newPage, type NotesPage } from "../state/document";
import { mathBoxAttributes, notesContextMenu, notesMenu, readMathBoxAttributes } from "./notes-menu";

const page = newPage("notes") as NotesPage;
const labels = (m: Menu | undefined) => (m ?? []).map((i) => `${i.label}${looksOff(i) ? " [g]" : ""}`);
const subOf = (m: Menu, label: string) => m.find((i) => i.label === label)?.items;

describe("the Notes menus, as checked on a real CX II CAS", () => {
  it("greys Activate in an active box, and the reports until the result has one", () => {
    const m = notesMenu(page, { inBox: true });
    expect(labels(subOf(m, "Actions"))).toEqual([
      "Evaluate",
      "Approximate",
      "Evaluate & Replace",
      "Deactivate",
      "Deactivate All",
      "Activate [g]",
      "Activate All",
    ]);
    expect(labels(subOf(m, "Math Box Options"))).toEqual(["Math Box Attributes...", "Show Warning Info... [g]", "Show Error... [g]"]);
    const off = notesMenu(page, { inBox: true, inactive: true, warning: true, error: true });
    expect(labels(subOf(off, "Actions")).slice(3, 6)).toEqual(["Deactivate [g]", "Deactivate All", "Activate"]);
    expect(labels(subOf(off, "Math Box Options"))).toEqual(["Math Box Attributes...", "Show Warning Info...", "Show Error..."]);
  });

  it("greys all of Math Box Options in the text", () => {
    expect(looksOff(notesMenu(page, false).find((i) => i.label === "Math Box Options")!)).toBe(true);
  });

  it("greys Paste until something's been cut or copied, and opens Select Variable onto <none>", () => {
    const m = notesContextMenu({ inBox: false, selection: false, warning: false, inactive: false, variables: [], clip: false });
    expect(labels(m).slice(0, 4)).toEqual(["Cut [g]", "Copy [g]", "Paste [g]", "Delete [g]"]);
    const sv = m.find((i) => i.label === "Select Variable")!;
    expect(looksOff(sv)).toBe(false);
    expect(labels(sv.items)).toEqual(["<none> [g]"]);
    const box = notesContextMenu({ inBox: true, selection: false, warning: false, inactive: false, variables: [], clip: true });
    expect(labels(box).slice(0, 5)).toEqual(["Show Warning Info [g]", "Cut [g]", "Copy [g]", "Paste", "Delete"]);
  });

  it("lays Math Box Attributes out as the handheld does, Input & Output the one built", () => {
    const w = mathBoxAttributes({ hideOut: true });
    expect(w.title).toBe("Math Box Attributes (Current)");
    expect(w.fields.map((f) => [f.label, f.value, Boolean(f.disabled)])).toEqual([
      ["Input & Output:", "Hide Output", false],
      ["Insert Symbol:", "▸", true],
      ["Display Digits:", "Auto", true],
      ["Angle:", "Auto", true],
      ["Wrap expressions", "Yes", true],
      ["Show warning indicator", "Yes", true],
    ]);
    expect(w.fields[0]!.options).toEqual(["Show Input & Output", "Hide Input", "Hide Output", "No Calculation"]);
    expect(readMathBoxAttributes("notesattrs:Hide Input")).toEqual({ hideIn: true, hideOut: false, noCalc: false });
    expect(readMathBoxAttributes("notesattrs:No Calculation")).toEqual({ hideIn: false, hideOut: true, noCalc: true });
  });

  it("trims the ctrl menu for a selection: Convert to Math Box in text, Math Actions in a box", () => {
    const text = notesContextMenu({ inBox: false, selection: true, warning: false, inactive: false, variables: [], clip: false });
    expect(labels(text)).toEqual(["Cut", "Copy", "Paste [g]", "Delete", "Format text...", "Color", "Convert to Math Box"]);
    const box = notesContextMenu({ inBox: true, selection: true, warning: false, inactive: false, variables: [], clip: false, selected: "3" });
    expect(box.map((i) => i.label)).toEqual(["Show Warning Info", "Math Actions", "Cut", "Copy", "Paste", "Delete", "Math Box Attributes...", "Actions", "Format text...", "Color"]);
    // An integer's Try to Factor asks nothing, so it has no "...", as checked on a real CX II CAS.
    expect(box[1]!.items?.map((i) => i.label)).toEqual(["Try to Factor"]);
  });

  it("leads a maths box's ctrl menu with Math Actions for its expression, and Graph for a relation", () => {
    const here = { inBox: true, selection: false, warning: false, inactive: false, variables: [], clip: false };
    expect(labels(notesContextMenu({ ...here, math: "x^2-1" })).slice(0, 4)).toEqual(["Show Warning Info [g]", "Math Actions", "Cut [g]", "Copy [g]"]);
    expect(labels(notesContextMenu({ ...here, math: "y=x^2" })).slice(0, 3)).toEqual(["Show Warning Info [g]", "Graph", "Math Actions"]);
    expect(labels(notesContextMenu({ ...here, math: "1.5" })).slice(0, 2)).toEqual(["Show Warning Info [g]", "Cut [g]"]);
  });
});
