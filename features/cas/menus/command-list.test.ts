// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { searchCommands } from "@/lib/command-search";
import { menuPathOf } from "./menu-paths";
import { calculatorMenu } from "./calculator-menu";
import { paletteCommands, templateCommands } from "./command-list";
import { DOC_MENU, SETTINGS_MENU } from "./doc-menus";

const list = paletteCommands(calculatorMenu, DOC_MENU, SETTINGS_MENU);

describe("paletteCommands", () => {
  it("gives solve its menu path and keys, and finds it first", () => {
    const at = menuPathOf("solve")!;
    const solve = list.find((c) => c.label === "solve()")!;
    expect(solve.path.join(" ▸ ")).toBe(at.path);
    expect(solve.keys).toBe(at.keys);
    expect(solve.action).toEqual({ kind: "insert", text: "solve(" });
    expect(searchCommands(list, "solve")[0]).toBe(solve);
  });

  it("lists the document menu and leaves out greyed items", () => {
    expect(list.some((c) => c.group === "Document" && c.path.join(" ▸ ") === "File ▸ New Document")).toBe(true);
    expect(list.every((c) => c.action)).toBe(true);
  });

  it("adds Catalog commands the menus don't have, once each", () => {
    const labels = list.map((c) => c.label.toLowerCase());
    expect(labels.filter((l) => l === "solve()")).toHaveLength(1);
    expect(list.some((c) => c.group === "Catalog")).toBe(true);
    expect(new Set(list.map((c) => c.id)).size).toBe(list.length);
  });

  it("lists the settings once: the doc menu's Settings & Status before Home's copies", () => {
    const status = list.find((c) => c.label === "Status")!;
    expect(status.group).toBe("Document");
    expect(status.keys).toBe("doc 7 4");
    expect(list.filter((c) => c.label === "Status")).toHaveLength(1);
    expect(list.filter((c) => c.label === "Document Settings")).toHaveLength(1);
    expect(list.filter((c) => c.label === "Handheld Setup")).toHaveLength(1);
  });
});

describe("templateCommands", () => {
  const templates = templateCommands();

  it("offers the grid's built cells, and names them by what they insert", () => {
    expect(templates.find((c) => c.label === "Fraction")?.action).toEqual({ kind: "template", template: "frac" });
    expect(templates.find((c) => c.label === "Matrix, m by n")?.action).toMatchObject({ kind: "wizard" });
    // The greyed cells (Piecewise, n pieces …) insert nothing, so they stay out.
    expect(templates.some((c) => c.label === "Piecewise, n pieces")).toBe(false);
    expect(new Set(templates.map((c) => c.id)).size).toBe(templates.length);
  });

  it("is found by typing what it is", () => {
    expect(searchCommands(templates, "fraction")[0]?.label).toBe("Fraction");
  });
});
