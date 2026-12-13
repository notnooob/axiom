// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A problem's variables both ways: TI's <sym> entries to statements
 * (import.ts) and the engine's definitions to entries (sym.ts, export.ts),
 * with the types, library flags and private characters a real CX II CAS uses.
 * Fixtures are Axiom's own export or entries written here by hand.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../engine/evaluate";
import { encodeSource } from "../engine/program";
import { newPage, type CasDocument } from "../state/document";
import { decodeTns } from "./decode";
import { exportTns, pendingVar } from "./export";
import { statements, type SymEntry } from "./import";
import { definedVars, fromSymChars, storedValueKey, storesToValue, symType, tiValue, toSymChars, typedLines, withStoredValues } from "./sym";

const src = (text: string) => `src_${/Define\s+(?:Lib\w+\s+)?(\w+)/.exec(text)![1]}_:="${encodeSource(text)}"`;

/** The <sym> entries of an exported problem, read as import.ts reads them (without a DOM). */
function symOf(xml: string): Map<string, SymEntry> {
  const unxml = (s: string) => s.replace(/&#13;/g, "\r").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const out = new Map<string, SymEntry>();
  for (const m of xml.matchAll(/<e t="(\d+)" f="(\d+)"[^>]*><n>([^<]*)<\/n>(?:<p>([^<]*)<\/p>)?<v>([^<]*)<\/v><\/e>/g))
    out.set(unxml(m[3]!), { t: m[1]!, f: m[2]!, ...(m[4] !== undefined ? { p: unxml(m[4]) } : {}), v: fromSymChars(unxml(m[5]!)).replace(/\r/g, "\n") });
  return out;
}

describe("TI's variables to statements", () => {
  it("brings every type across, expressions and booleans (type 4) included", () => {
    const sym = new Map<string, SymEntry>([
      ["a", { t: "3", v: "5" }],
      ["b", { t: "3", v: "2/3" }],
      ["w", { t: "4", v: "t^2+1" }],
      ["bo", { t: "4", v: "true" }],
      ["l1", { t: "1", v: "{1,2,3}" }],
      ["m1", { t: "2", v: "[[1,2][3,4]]" }],
      ["s1", { t: "5", v: '"hello"' }],
      ["θ", { t: "3", v: "1.5" }],
      ["f", { t: "6", p: "x", v: "x^2+1" }],
    ]);
    expect(statements(sym)).toEqual({
      run: ["a:=5", "b:=2/3", "w:=t^2+1", "bo:=true", "l1:={1,2,3}", "m1:=[[1,2][3,4]]", 's1:="hello"', "θ:=1.5", "Define f(x)=x^2+1"],
      skipped: 0,
    });
  });

  it("keeps a library function's or program's access from its flags", () => {
    const sym = new Map<string, SymEntry>([
      ["pub", { t: "6", f: "65536", p: "x", v: "Func\n:Return x+1\n:EndFunc" }],
      ["priv", { t: "7", f: "196608", p: "", v: "Prgm\n:Disp 1\n:EndPrgm" }],
      ["mine", { t: "6", f: "0", p: "x", v: "Func\n:©keeps its comment: and colon\n:  Return x\n:EndFunc" }],
    ]);
    expect(statements(sym).run).toEqual([
      "Define LibPub pub(x)=Func\nReturn x+1\nEndFunc",
      "Define LibPriv priv()=Prgm\nDisp 1\nEndPrgm",
      "Define mine(x)=Func\n©keeps its comment: and colon\n  Return x\nEndFunc",
    ]);
  });

  it("keeps a one-line library function's access, and its value written back keeps the flag", () => {
    const sym = new Map<string, SymEntry>([
      ["area", { t: "6", f: "65536", p: "r", v: "π*r^2" }],
      ["half", { t: "6", f: "196608", p: "x", v: "x/2" }],
    ]);
    expect(statements(sym).run).toEqual(["Define LibPub area(r)=π*r^2", "Define LibPriv half(x)=x/2"]);
    // Opened here, the engine keeps the one line as typed in the function's source.
    const vars = definedVars(["area(r):={return(pi*r^2);}", src("Define LibPub area(r)=π*r^2"), "half(x):={return(x/2);}", src("Define LibPriv half(x)=x/2")]);
    expect(vars.get("area")).toMatchObject({ t: 6, f: 65536, params: "r" });
    expect(vars.get("half")).toMatchObject({ t: 6, f: 196608, params: "x" });
    expect(vars.get("area")!.value).toContain("Return π*r^2");
    // Never opened, it goes back on one line with its flag.
    expect(pendingVar("Define LibPub area(r)=π*r^2")).toEqual(["area", { t: 6, f: 65536, params: "r", value: "π*r^2" }]);
  });

  it("reads TI's own characters for 𝑖, ℯ, ᵀ, ᴇ and the derivative", () => {
    expect(fromSymChars("3+4*")).toBe("3+4*𝑖");
    expect(fromSymChars("^2")).toBe("ℯ^2");
    expect(fromSymChars("[[1,2][3,4]]")).toBe("[[1,2][3,4]]ᵀ");
    expect(fromSymChars("1.5−20")).toBe("1.5ᴇ−20");
    expect(fromSymChars("(x^3,x)")).toBe("d(x^3,x)");
    expect(toSymChars("3+4*𝑖+ℯ")).toBe("3+4*+");
  });
});

describe("the engine's definitions to TI's variables", () => {
  const defs = [
    "a:=5",
    "b:=2/3",
    "w:=(t^2)+1",
    "c2:=sqrt(2)+pi",
    "l1:=[1,2,3]",
    "m1:=[[1,2],[3,4]]",
    's1:="hello"',
    "f(x_p_):=x_p_^2+1",
    "theta:=1.5",
    "z:=3+(4*i)",
    "bo:=true",
    "tiny:=1.5e-20",
    "neg:=-2.5",
    "g12f1_(x):=x",
    "gone:=1",
    "purge(gone)",
    "g(x):={return(regroup(2*x));}",
    src("Define LibPub g(x)=Func\n©doubles: x\n  Return 2*x\nEndFunc"),
    "purge(pr)",
    src('Define pr()=Prgm:Disp "hi":EndPrgm'),
  ];

  it("writes each with TI's type, name and text", () => {
    const vars = Object.fromEntries(definedVars(defs));
    expect(vars).toEqual({
      a: { t: 3, value: "5" },
      b: { t: 3, value: "2/3" },
      w: { t: 4, value: "t^2+1" },
      c2: { t: 4, value: "√(2)+π" },
      l1: { t: 1, value: "{1,2,3}" },
      m1: { t: 2, value: "[[1,2][3,4]]" },
      s1: { t: 5, value: '"hello"' },
      f: { t: 6, params: "x", value: "x^2+1" },
      θ: { t: 3, value: "1.5" },
      z: { t: 4, value: "3+4*" },
      bo: { t: 4, value: "true" },
      tiny: { t: 3, value: "1.5−20" },
      neg: { t: 3, value: "−2.5" },
      // A block keeps its comments and indents, and LibPub is its flags.
      g: { t: 6, f: 65536, params: "x", value: "Func\r:©doubles: x\r:  Return 2*x\r:EndFunc" },
      pr: { t: 7, f: 0, params: "", value: 'Prgm\r:Disp "hi"\r:EndPrgm' },
    });
  });

  it("types a value as TI does", () => {
    expect([symType("{1}"), symType("[[1]]"), symType("−2.5"), symType("2/3"), symType("x+1"), symType('"s"')]).toEqual([1, 2, 3, 3, 4, 5]);
    expect(tiValue("[[1,2,3]]")).toBe("[1,2,3]");
  });

  it("keeps a typed block's comments and indents", () => {
    expect(typedLines("Define p()=Prgm:©note:Disp 1:EndPrgm")).toEqual(["©note", "Disp 1"]);
    expect(typedLines("Define p()=Prgm\n©a: b\n  Disp 1\nEndPrgm")).toEqual(["©a: b", "  Disp 1"]);
    expect(typedLines("Define p()=Prgm\nDisp 1")).toBeNull();
  });

  it("keeps a library's lines as they came: a one-line If, trailing spaces, the derivative", () => {
    const s = 'Define LibPub g(a,t)=Func\n  If a≠"ok":Return a\n©help  \nReturn when(d(a,t)=0,"d(x)",1)\nEndFunc';
    expect(pendingVar(s)![1].value).toBe('Func\r:  If a≠"ok":Return a\r:©help  \r:Return when((a,t)=0,"d(x)",1)\r:EndFunc');
  });

  it("puts an imported statement back as it came", () => {
    expect(pendingVar("z:=3+4*𝑖")).toEqual(["z", { t: 4, value: "3+4*" }]);
    expect(pendingVar("Define LibPriv h(x)=Func\n©c\n  Return x\nEndFunc")).toEqual(["h", { t: 6, f: 196608, params: "x", value: "Func\r:©c\r:  Return x\r:EndFunc" }]);
  });

  it("writes a program from its Program Editor page, comments and indents kept", () => {
    // The engine keeps a definition as one line, without its comments.
    const typed = "Define p(n)=\nPrgm\n©count up: to n\nFor i,1,n\n  Disp i\nEndFor\nEndPrgm";
    const doc: CasDocument = { title: "t", active: 0, pages: [{ kind: "program", id: 1, problem: 1, name: "p", source: typed, stored: typed }] };
    const p1 = decodeTns(exportTns(doc, DEFAULT_SETTINGS, ["purge(p)", src("Define p(n)=Prgm:For i,1,n:Disp i:EndFor:EndPrgm")]).bytes).xml.get("Problem1.xml")!;
    expect(p1).toContain("<v>Prgm&#13;:©count up: to n&#13;:For i,1,n&#13;:  Disp i&#13;:EndFor&#13;:EndPrgm</v>");
  });

  it("round-trips a problem's variables through a .tns", () => {
    const doc: CasDocument = { title: "t", active: 0, pages: [newPage("calculator")] };
    const p1 = decodeTns(exportTns(doc, DEFAULT_SETTINGS, defs).bytes).xml.get("Problem1.xml")!;
    expect(p1).toContain('<e t="6" f="65536" c="0"><n>g</n><p>x</p><v>Func&#13;:©doubles: x&#13;:  Return 2*x&#13;:EndFunc</v></e>');
    expect(statements(symOf(p1)).run).toEqual([
      "a:=5",
      "b:=2/3",
      "w:=t^2+1",
      "c2:=√(2)+π",
      "l1:={1,2,3}",
      "m1:=[[1,2][3,4]]",
      's1:="hello"',
      "Define f(x)=x^2+1",
      "θ:=1.5",
      "z:=3+4*𝑖",
      "bo:=true",
      "tiny:=1.5ᴇ−20",
      "neg:=−2.5",
      "Define LibPub g(x)=Func\n©doubles: x\n  Return 2*x\nEndFunc",
      'Define pr()=Prgm\nDisp "hi"\nEndPrgm',
    ]);
  });
});

describe("a variable worked out from others", () => {
  const defs = ["a:=5", "b:=a^2", "c:=(x^2)+q", "f(x_p_):=a*x_p_", "s:=\"a b\"", "d:=2.5e-3", "e_:=a+1"];

  it("is one whose definition names something, the latest of each, functions and literals left alone", () => {
    expect([...storesToValue(defs)]).toEqual([["b", 1], ["c", 2], ["e_", 6]]);
    expect([...storesToValue([...defs, "purge(b)", "c:=4"]).keys()]).toEqual(["e_"]);
    expect([...storesToValue(["b:=a^2", "a:=1", "b:=a^2"])]).toEqual([["b", 2]]);
  });

  it("goes into the document as the value the engine holds, as the handheld keeps it", () => {
    const values = new Map([[storedValueKey(defs, 1), "25"], [storedValueKey(defs, 2), "x^2+q"]]);
    const out = withStoredValues(defs, values);
    expect(out).toEqual(["a:=5", "b:=25", "c:=x^2+q", "f(x_p_):=a*x_p_", 's:="a b"', "d:=2.5e-3", "e_:=a+1"]);
    expect(definedVars(out).get("b")).toEqual({ t: 3, value: "25" });
    expect(definedVars(out).get("f")).toMatchObject({ t: 6, value: "a*x" });
    // A value read for other definitions (another problem's a) isn't used.
    expect(withStoredValues(["a:=7", "b:=a^2"], values)).toEqual(["a:=7", "b:=a^2"]);
  });
});

describe("a graphed function's colour", () => {
  it("goes in its entry's c, as the handheld draws it from there", () => {
    const g = newPage("graphs");
    if (g.kind !== "graphs") throw new Error("unreachable");
    g.functions = [
      { n: 1, text: "x^2", row: [] },
      { n: 2, text: "x+1", row: [], attrs: { colour: "Green" } },
    ] as typeof g.functions;
    const doc: CasDocument = { title: "t", active: 0, pages: [g] };
    const xml = decodeTns(exportTns(doc, DEFAULT_SETTINGS).bytes).xml.get("Problem1.xml")!;
    expect(xml).toContain('<e t="6" f="0" c="255"><n>f1</n>');
    expect(xml).toContain('<e t="6" f="0" c="32768"><n>f2</n>');
  });
});

describe("a variable's flags and colour from a .tns", () => {
  const problem1 = (doc: CasDocument) => decodeTns(exportTns(doc, DEFAULT_SETTINGS).bytes).xml.get("Problem1.xml")!;

  it("keeps a library's private data (strings, matrices) private, as the file had it", () => {
    const calc = newPage("calculator", 1);
    const doc: CasDocument = {
      title: "t",
      active: 0,
      pages: [calc],
      pendingSym: { "1": ['lib_name:="Lin Alg"', 'lib_strings:=[["a","b"]]', "plain:=3"] },
      tnsProblems: { "1": { attrs: { lib_name: [196608, 0], lib_strings: [196608, 0] } } },
    };
    const xml = problem1(doc);
    expect(xml).toContain('<e t="5" f="196608" c="0"><n>lib_name</n>');
    expect(xml).toContain('<e t="2" f="196608" c="0"><n>lib_strings</n>');
    expect(xml).toContain('<e t="3" f="0" c="0"><n>plain</n>');
  });

  it("keeps a graphed function's colour on a Graphs page kept as it came, and adds no function the file didn't have", () => {
    // A kept page that graphs f1 (named, so in the file's variables) and y=2*x (no name: no variable on the handheld).
    const g = newPage("graphs", 1);
    if (g.kind !== "graphs") throw new Error("unreachable");
    g.functions = [
      { n: 1, text: "x^2", row: [] },
      { n: 2, text: "2*x", row: [] },
    ] as typeof g.functions;
    g.xml = '<card clay="0"><isDummyCard>0</isDummyCard><flag>0</flag><wdgt type="TI.GeoGrapher"></wdgt></card>';
    const doc: CasDocument = { title: "t", active: 0, pages: [g], pendingSym: { "1": ["Define f1(x)=x^2"] }, tnsProblems: { "1": { attrs: { f1: [0, 255] } } } };
    const xml = problem1(doc);
    expect(xml).toContain('<e t="6" f="0" c="255"><n>f1</n>');
    expect(xml).not.toContain("<n>f2</n>");
  });
});
