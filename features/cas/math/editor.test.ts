// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import * as E from "./editor";

const type = (s: E.EditState, t: string) => [...t].reduce((a, c) => E.typeChar(a, c), s);

describe("entry line editing", () => {
  it("fills a fraction's slots in order, then leaves it", () => {
    let s = E.insertTemplate(E.emptyEdit(), "frac");
    expect(s.cursor.path).toEqual([{ node: 0, slot: "num" }]);
    s = E.nextSlot(type(s, "2"));
    expect(s.cursor.path).toEqual([{ node: 0, slot: "den" }]);
    s = type(E.moveRight(type(s, "3")), "+x");
    expect(E.rowText(s)).toBe("(2)/(3)+x");
  });
  it("types into an exponent until the cursor steps out", () => {
    let s = type(E.insertTemplate(type(E.emptyEdit(), "x"), "pow"), "2");
    expect(E.rowText(s)).toBe("x^(2)");
    s = type(E.moveRight(s), "+1");
    expect(E.rowText(s)).toBe("x^(2)+1");
  });
  it("deletes back out of a template: its contents, then the empty template", () => {
    let s = type(E.insertTemplate(E.emptyEdit(), "sqrt"), "5");
    s = E.backspace(s);
    expect(E.rowText(s)).toBe("√()");
    s = E.backspace(s);
    expect(s.row).toEqual([]);
  });
  it("opens brackets as a pair and steps over the closing one", () => {
    let s = type(E.emptyEdit(), "(");
    expect(s.row).toEqual([{ t: "group", open: "(", arg: [] }]);
    s = type(s, "x)");
    expect(E.rowText(s)).toBe("(x)");
  });
  it("closes a new bracket at the end of the slot, round what follows, as the handheld does", () => {
    // √(|9−x) then ( is √((9−x)).
    let s = type(E.insertTemplate(E.emptyEdit(), "sqrt"), "9-x");
    s = type(E.moveLeft(E.moveLeft(E.moveLeft(s))), "(");
    expect(E.rowText(s)).toBe("√((9-x))");
    // 2+|3*4 then ( is 2+(3*4), with the cursor before the 3.
    s = type(E.moveLeft(E.moveLeft(E.moveLeft(type(E.emptyEdit(), "2+3*4")))), "(");
    expect(E.rowText(s)).toBe("2+(3*4)");
    expect(s.cursor).toEqual({ path: [{ node: 2, slot: "arg" }], index: 0 });
  });
  it("moves the closing bracket to where ) is typed", () => {
    let s = type(E.moveLeft(E.moveLeft(E.moveLeft(type(E.emptyEdit(), "2+3*4")))), "(");
    s = type(E.moveRight(s), ")");
    expect(E.rowText(s)).toBe("2+(3)*4");
    expect(s.cursor).toEqual({ path: [], index: 3 });
  });
});
