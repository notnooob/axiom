// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { insertTemplate, emptyEdit, templateNode, typeChar } from "../math/editor";
import { chars, rowToLinear, type Row } from "../math/tree";
import type { TemplateId } from "../menus/types";
import { shownInput, shownOutput, templateOf, typedRow } from "./math-row";

const kinds = (row: Row) => row.map((n) => (n.t === "ch" ? n.c : n.t)).join(" ");

describe("a maths box's input as typed", () => {
  it("keeps text typed on one line on one line", () => {
    expect(typedRow("1/2+x")).toEqual(chars("1/2+x"));
    expect(kinds(typedRow("f(1)/(2)"))).toBe("f group / group");
  });

  it("reads templates back from their text", () => {
    expect(kinds(typedRow("(1)/(2)+√(8)+x^(3)"))).toBe("frac + sqrt + x sup");
    expect(typedRow("[[1,2][3,4]]")).toEqual([{ t: "matrix", cells: [[chars("1"), chars("2")], [chars("3"), chars("4")]] }]);
    expect(kinds(typedRow("root(8,3)+abs(x)+ℯ^(2)+log(8,2)"))).toBe("root + group + exp + logbase");
    expect(kinds(typedRow("d(x^(2),x)+∫(x,x,0,1)+Σ(k,k,1,n)+limit(1/x,x,∞)"))).toBe("deriv + integral + bigop + limit");
    // A power or root typed without brackets (an older box, or one from a file) is raised too.
    expect(kinds(typedRow("x^2+√2"))).toBe("x sup + sqrt");
  });

  it("leaves strings alone", () => {
    expect(typedRow('"(a)/(b)"')).toEqual(chars('"(a)/(b)"'));
  });

  it("comes back as it was written, for every template, empty or filled", () => {
    const ids: TemplateId[] = ["frac", "pow", "sqrt", "nroot", "abs", "exp", "deriv", "nderiv", "integral", "limit", "sum", "product", "matrix", "colmatrix"];
    for (const id of ids) {
      const row = [templateNode(id)];
      expect(typedRow(rowToLinear(row)), id).toEqual(row);
      expect(templateOf(rowToLinear(row)), id).toBe(id);
    }
    // Bounds or a base left empty mean the template without them (rowToLinear), so that is how they come back.
    expect(kinds(typedRow(rowToLinear([templateNode("defintegral")])))).toBe("integral");
    expect(kinds(typedRow(rowToLinear([templateNode("logbase")])))).toBe("l o g group");
    const typed = "2+".split("").reduce(typeChar, insertTemplate(emptyEdit(), "sqrt")).row;
    expect(typedRow(rowToLinear(typed))).toEqual(typed);
  });
});

describe("what a box shows", () => {
  it("lays an evaluated input out again, and draws the result in 2D", () => {
    expect(kinds(shownInput("2/6", true))).toBe("frac");
    expect(kinds(shownInput("2/6", false))).toBe("2 / 6");
    expect(kinds(shownOutput("x^3+2*√(2)+1/2"))).toBe("x sup + 2 * sqrt + frac");
    // Something the parser can't read is shown as it is.
    expect(shownOutput("2+")).toEqual(chars("2+"));
    expect(kinds(shownInput("2+", true))).toBe("2 +");
  });
});
