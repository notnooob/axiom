// SPDX-License-Identifier: GPL-3.0-or-later
/** The var key's list: order, pictures, what each page leaves out and what picking types, each as a real CX II CAS has it. */
import { describe, expect, it } from "vitest";
import { menuSaid } from "../a11y";
import { hasGlyph } from "./icons";
import { clickAsKeys, menuKeyPress, openMenuOn } from "./menu";
import { app, sub } from "./types";
import { byName, variablesMenu, withKinds, type VarKind, type VarKinds } from "./variables";

const kinds = (of: Record<string, VarKind>, locked: string[] = []): VarKinds => new Map(Object.entries(of).map(([n, kind]) => [n, { kind, locked: locked.includes(n) }]));
const ALL = kinds({ k: "NUM", c: "EXPR", "stat.resid": "LIST", "stat.results": "MAT", "stat.regeqn": "FUNC", p: "PRGM", s: "STR", "stat.r": "NUM" }, ["k"]);
const names = [...ALL.keys()];

describe("The var key's list", () => {
  it("is in a dictionary's order", () => {
    const order = ["a_b", "a1", "ab", "stat.r", "stat.r²", "stat.regeqn", "stat.x̄", "stat.x̄list", "stat.ȳ", "stat.σx", "stat.Σx", "stat.Σx²", "stat.Σxy", "stat.σy"];
    expect([...order].reverse().sort(byName)).toEqual(order);
  });

  it("shows what each holds, with a padlock on a locked one, in the picture and in words", () => {
    const m = variablesMenu(names, ALL, "calculator");
    expect(m.map((r) => [r.label, r.said])).toEqual([["c", "expression"], ["k", "number, locked"], ["p", "program"], ["s", "text"], ["stat.r", "number"], ["stat.regeqn", "function"], ["stat.resid", "list"], ["stat.results", "matrix"]]);
    expect(m.every((r) => hasGlyph(r.glyph!))).toBe(true);
    expect(m.filter((r) => r.locked).map((r) => r.label)).toEqual(["k"]);
    expect(menuSaid(m, { path: [1] })).toBe("k, number, locked. 2 of 8");
  });

  it("types the name, and a function's or program's bracket", () => {
    const m = variablesMenu(names, ALL);
    expect(m.map((r) => r.action?.kind === "app" && r.action.id)).toEqual(["varpick:c", "varpick:k", "varpick:p(", "varpick:s", "varpick:stat.r", "varpick:stat.regeqn(", "varpick:stat.resid", "varpick:stat.results"]);
  });

  it("leaves out what a page can't use", () => {
    const on = (page: "graphs" | "geometry" | "lists" | "notes") => variablesMenu(names, ALL, page).map((r) => r.label);
    expect(on("notes")).toHaveLength(8);
    expect(on("graphs")).toEqual(["c", "k", "stat.r", "stat.regeqn", "stat.resid"]);
    expect(on("geometry")).toEqual(on("graphs"));
    expect(on("lists")).toEqual(["c", "k", "s", "stat.r", "stat.regeqn", "stat.resid"]);
  });

  it("has no keys of its own: ▲ from the first goes to the last, and a letter does nothing", () => {
    const m = variablesMenu(names, ALL);
    const open = openMenuOn(m);
    expect(menuKeyPress(m, open, { k: "char", c: "3" }).state).toEqual(open);
    expect(menuKeyPress(m, open, { k: "up" }).state!.path).toEqual([7]);
    expect(clickAsKeys(m, open, [2])).toEqual([{ k: "down" }, { k: "down" }, { k: "enter" }]);
  });

  it("says so when there are none", () => expect(variablesMenu([], new Map())[0]).toMatchObject({ label: "(no variables)", unavailable: expect.any(String) }));

  it("lends its pictures to a menu that names variables, and leaves the rest of it alone", () => {
    const [link, other] = withKinds([sub("Link To:", [app("stat.r", "listsCellLink:stat.r"), app("new", "listsCellLink:new")]), app("Unlink", "listsCellUnlink")], ALL);
    expect(link!.items![0]).toMatchObject({ glyph: "varNumber", action: { id: "listsCellLink:stat.r" } });
    expect(link!.items![1]!.glyph).toBeUndefined();
    expect(other).toEqual(app("Unlink", "listsCellUnlink"));
  });
});
