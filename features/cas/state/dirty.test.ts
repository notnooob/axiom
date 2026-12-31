// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { newDocument, newPage, type CasDocument } from "./document";
import { changesContent } from "./dirty";

const doc = (): CasDocument => {
  const d = newDocument("calculator", "Work");
  return { ...d, pages: [...d.pages, newPage("graphs")], pendingSym: { "1": ["a:=5"] } };
};

describe("changesContent", () => {
  it("doesn't count moving to another page or the engine's bookkeeping", () => {
    const d = doc();
    expect(changesContent(d, { ...d, active: 1 })).toBe(false);
    expect(changesContent(d, { ...d, pendingSym: {} })).toBe(false);
    expect(changesContent(d, { ...d, problems: { "2": ["b:=1"] } })).toBe(false);
    // The same pages, rebuilt.
    expect(changesContent(d, { ...d, pages: d.pages.map((p) => ({ ...p })) })).toBe(false);
  });

  it("doesn't count a Graphs page's pointer moving, a selection or a family's size, but counts a pin", () => {
    const d = doc();
    const g = d.pages[1]! as Extract<CasDocument["pages"][number], { kind: "graphs" }>;
    expect(changesContent(d, { ...d, pages: [d.pages[0]!, { ...g, ptr: { x: 0.6, y: 0.5 }, picked: ["f1"], families: { 1: 3 } }] })).toBe(false);
    expect(changesContent(d, { ...d, pages: [d.pages[0]!, { ...g, pinned: ["f1"] }] })).toBe(true);
  });

  it("counts a change to what the document holds", () => {
    const d = doc();
    expect(changesContent(d, { ...d, pages: d.pages.slice(0, 1) })).toBe(true);
    expect(changesContent(d, { ...d, pages: [d.pages[0]!, { ...d.pages[1]!, problem: 2 }] })).toBe(true);
    expect(changesContent(d, { ...d, title: "Other" })).toBe(true);
    expect(changesContent(d, { ...d, problemNames: { "1": "Algebra" } })).toBe(true);
  });

  it("doesn't count a Lists sheet working its values out again, but counts a typed cell", () => {
    const sheet = newPage("lists");
    if (sheet.kind !== "lists") throw new Error("unreachable");
    const d: CasDocument = { title: "Data", active: 0, pages: [{ ...sheet, cols: [{ name: "xs", cells: ["1", "1/2"] }] }] };
    const recalculated: CasDocument = { ...d, pages: [{ ...sheet, cols: [{ name: "xs", cells: ["1", "1/2"], values: ["1.", "0.5"] }] }] };
    const typed: CasDocument = { ...d, pages: [{ ...sheet, cols: [{ name: "xs", cells: ["1", "2"], values: ["1.", "0.5"] }] }] };
    expect(changesContent(d, recalculated)).toBe(false);
    expect(changesContent(recalculated, typed)).toBe(true);
  });
});
