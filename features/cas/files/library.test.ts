// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { libName, statementLibrary } from "./library";

describe("statementLibrary", () => {
  it("finds the LibPub and LibPriv objects a .tns brings, block or one line, and nothing else", () => {
    const defs = statementLibrary([
      "Define LibPub area(r)=π*r^2",
      "Define LibPriv helper(x)=Func\r:Return x+1\r:EndFunc",
      "Define plain(x)=x^3",
      "Define LibPub broken(=",
    ]);
    expect(defs.map((d) => [d.name, d.access, d.kind])).toEqual([
      ["area", "LibPub", "Func"],
      ["helper", "LibPriv", "Func"],
    ]);
    // Each keeps its own text, which Refresh Libraries defines from.
    expect(defs[0]!.source).toBe("Define LibPub area(r)=π*r^2");
    expect(defs[0]!.lines).toEqual(["Return π*r^2"]);
  });
});

describe("libName", () => {
  it("names a library from its file, as it's typed before the backslash", () => {
    expect(libName("VS Lib.tns")).toBe("vslib");
  });
});
