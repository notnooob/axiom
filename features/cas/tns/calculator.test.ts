// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Reading a Calculator page's rows (TI.Scratchpad) from a .tns: TI's text for
 * the entries and answers, its ⚠ codes and the entry line it was saved with.
 * The texts are written here by hand in the shape TI writes them (checked on
 * a real CX II CAS); importTns itself needs a DOMParser, so these test the
 * pieces it reads each row with.
 */
import { describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { WARNINGS } from "../engine/warnings";
import { fromTiMath, pendingText, programOutput, tiWarning } from "./import";
import { decodeTns } from "./decode";
import { exportTns, programOutputTree, vectorAngles } from "./export";
import { tiConstants, withTiConstants } from "./ti-text";
import { DEFAULT_SETTINGS } from "../engine/evaluate";
import { newPage, type HistoryEntry } from "../state/document";
import { setRow } from "../math/editor";
import { astToRow } from "../math/tree";

const asAxiom = (ti: string) => print(parse(fromTiMath(ti)));

describe("a Calculator row's maths", () => {
  it("reads TI's own characters for ℯ, 𝑖, the derivative and an arbitrary integer", () => {
    expect(fromTiMath("^()")).toBe("ℯ^(𝑖)");
    expect(asAxiom("(sin(x^2),x)")).toBe("d(sin(x^2),x)");
    expect(asAxiom("x=1*π")).toBe("x=n1*π");
  });

  it("reads sums, products and limits as Axiom's templates", () => {
    expect(asAxiom("∑(n^2,n,1,10)")).toBe("Σ(n^2,n,1,10)");
    expect(asAxiom("∏(k,k,1,4)")).toBe("Π(k,k,1,4)");
    expect(asAxiom("lim(sin(x)/x,x,0)")).toBe("limit(sin(x)/x,x,0)");
    // Only the name lim, not the end of a longer one.
    expect(fromTiMath("climb(2)")).toBe("climb(2)");
  });

  it("reads a doubled quote in a string as one quote, and shows it doubled as TI does", () => {
    // TI writes the string hello" as "hello""" (checked on a real CX II CAS).
    expect(parse(fromTiMath('"hello"""'))).toEqual({ k: "str", v: 'hello"' });
    const row = astToRow(parse(fromTiMath('"a""b"')));
    expect(row.map((n) => (n.t === "ch" ? n.c : "")).join("")).toBe('"a""b"');
  });

  it("reads a polar vector's angle as part of its element", () => {
    expect(asAxiom("[[√(2),∠π/4]]")).toBe("[√(2)∠π/4]");
  });

  it("reads TI's minus sign in answers", () => {
    expect(asAxiom("[[−2,1][3/2,−1/2]]")).toBe("[[-2,1][3/2,-1/2]]");
    expect(asAxiom("x=−2 or x=2")).toBe("x=-2 or x=2");
  });
});

describe("a Calculator row's warning", () => {
  it("has none for TI's empty list", () => {
    expect(tiWarning("{}")).toBeUndefined();
    expect(tiWarning("")).toBeUndefined();
  });

  it("shows Axiom's message for a code it knows", () => {
    expect(tiWarning("{10009}")).toEqual(WARNINGS.widerDomain);
    expect(tiWarning("{10023}")).toEqual(WARNINGS.identityMatrix);
  });

  it("keeps a paragraph per code, and a general one for a code it doesn't know", () => {
    const w = tiWarning("{10009,10099}")!;
    expect(w.slice(0, WARNINGS.widerDomain.length)).toEqual(WARNINGS.widerDomain);
    expect(w[WARNINGS.widerDomain.length]).toBe("");
    expect(w.at(-1)).toMatch(/warning/);
  });
});

describe("the entry line a file was saved with", () => {
  const tree = (body: string) =>
    `<r2dtotree version="1"><formatManager tableSize="1" capacity="10"><formatEntry entryIndex="0" fn0="Font"></formatEntry></formatManager>${body}</r2dtotree>`;

  it("is empty when nothing was typed", () => {
    expect(pendingText(tree('<node name="0el"><leaf name="0text"><cursor index="0"/></leaf></node>'))).toBe("");
    expect(pendingText("")).toBe("");
  });

  it("is plain text as typed", () => {
    expect(pendingText(tree('<node name="0el"><leaf name="0text">3+4<cursor index="0"/></leaf></node>'))).toBe("3+4");
  });

  it("is a template's linear text, with its characters read", () => {
    const frac = tree(
      '<node name="0el"><leaf name="0text"/><node name="0fraction">((<node name="0el"><leaf name="0text">5</leaf></node>)/(<node name="0el"><leaf name="0text">6</leaf></node>))</node></node>',
    );
    expect(print(parse(pendingText(frac)))).toBe("5/6");
    expect(pendingText(tree('<node name="0el"><leaf name="0text">x&lt;2 and </leaf></node>'))).toBe("x<2 and ℯ");
  });
});

describe("the entry line written back", () => {
  const auth = (typed: string) => {
    const page = newPage("calculator");
    if (page.kind !== "calculator") throw new Error("unreachable");
    page.edit = setRow(astToRow(parse(typed)));
    const xml = decodeTns(exportTns({ title: "t", active: 0, pages: [page] }, DEFAULT_SETTINGS).bytes).xml.get("Problem1.xml")!;
    const m = /<sp:auth>([\s\S]*?)<\/sp:auth>/.exec(xml);
    return m && m[1]!.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  };

  it("keeps an entry typed but not entered, as TI reads it back", () => {
    const tree = auth("2^(10+7)");
    expect(tree).toMatch(/^<r2dtotree version="1">/);
    expect(print(parse(pendingText(tree!)))).toBe("2^(10+7)");
    expect(pendingText(auth("x<3")!)).toBe("x<3");
  });

  it("writes a fraction and a power as TI's own nodes, so they open stacked and raised", () => {
    const tree = auth("5/6+2^(3)")!;
    expect(tree).toContain('<node name="0fraction" id0="0">((');
    expect(tree).toContain('<node name="0power" id0="0">^(');
    expect(print(parse(pendingText(tree)))).toBe("5/6+2^3");
  });

  it("exports a Calculator page with no entry line at all (older documents)", () => {
    const page = newPage("calculator") as Record<string, unknown>;
    delete page.edit;
    const xml = decodeTns(exportTns({ title: "t", active: 0, pages: [page as never] }, DEFAULT_SETTINGS).bytes).xml.get("Problem1.xml")!;
    expect(xml).toContain("TI.Scratchpad");
    expect(xml).not.toContain("sp:auth");
  });

  it("writes nothing for an empty entry line", () => {
    const page = newPage("calculator");
    const xml = decodeTns(exportTns({ title: "t", active: 0, pages: [page] }, DEFAULT_SETTINGS).bytes).xml.get("Problem1.xml")!;
    expect(xml).not.toContain("sp:auth");
  });
});

describe("a program's output in a Calculator row", () => {
  // Rich text as TI keeps it: a paragraph a line, words and maths boxes (written here by hand in that shape).
  const para = (inner: string) => `<node name="1para"><node name="1rtline">${inner}</node></node>`;
  const word = (t: string) => `<leaf name="1word" np="1" id0="0" pp0="${t.length}">${t}</leaf>`;
  const box = (inner: string) => `<node name="0el" flags="16" id0="0">${inner}</node>`;
  const doc = (...p: string[]) => `<r2dtotree version="1"><formatManager tableSize="1" capacity="10"></formatManager><node name="1doc">${p.join("")}</node></r2dtotree>`;

  it("reads words as text and boxes as maths, a line per paragraph", () => {
    const tree = doc(para(word("big ") + box('<leaf name="0text">15</leaf>')), para(word("") + box('<leaf name="0text">−6</leaf>') + word("")));
    expect(programOutput(tree)).toEqual([['"big "', "15"], ["-6"]]);
  });

  it("reads a matrix box as its linear text, and a prompt with its answer as one line of text", () => {
    const matrix = box('<leaf name="0text"/><node name="0matrix">[[<node name="0el"><leaf name="0text">1</leaf></node>,<node name="0el"><leaf name="0text">2</leaf></node>]]</node>');
    expect(programOutput(doc(para(matrix), para(word("number? ") + word("7<cursor index=\"0\"/>"))))).toEqual([["[[1,2]]"], ['"number? 7"']]);
    expect(programOutput("")).toEqual([]);
  });

  it("writes Axiom's Disp lines the same way, and reads them back", () => {
    const lines = [['"hi"'], ['"big"', "15"], ["x^2/2"]];
    const tree = programOutputTree(lines, "pr()");
    expect(tree).toContain('<node name="1doc"><node name="1para">');
    expect(tree).toContain('<node name="0fraction" id0="0">');
    expect(programOutput(tree).map((l) => l.map((p) => (p.startsWith('"') ? p : print(parse(p)))))).toEqual(lines);
  });
});

describe("a Calculator row written back", () => {
  const rows = (...history: HistoryEntry[]) => {
    const page = newPage("calculator");
    if (page.kind !== "calculator") throw new Error("unreachable");
    page.history = history;
    return decodeTns(exportTns({ title: "t", active: 0, pages: [page] }, { ...DEFAULT_SETTINGS, angle: "rad" }).bytes).xml.get("Problem1.xml")!;
  };
  const entry = (input: string, output: string, more: Partial<HistoryEntry> = {}): HistoryEntry => ({
    id: 1,
    input: astToRow(parse(input)),
    inputText: input,
    output: astToRow(parse(output)),
    outputText: output,
    ...more,
  });

  it("writes a row read from a file as the file wrote it: its own mode and its text as typed", () => {
    const kept = '<sp:entr>2*π</sp:entr><sp:exct>Ans*π</sp:exct><sp:rslt><sp:warn2>{}</sp:warn2><sp:disp>2*π</sp:disp></sp:rslt><sp:ctxt ang="2" cplx="1" comp="3"/>';
    const xml = rows(entry("2*π", "2*π", { tns: kept }));
    expect(xml).toContain(`<sp:erow>${kept}</sp:erow>`);
  });

  it("writes a polar vector's angle as an element of its own, and leaves a polar complex number alone", () => {
    expect(vectorAngles("[√(2)∠π/4]")).toBe("[√(2),∠π/4]");
    expect(vectorAngles("[√(3)∠π/4∠cos⁻¹(√(3)/3)]")).toBe("[√(3),∠π/4,∠cos⁻¹(√(3)/3)]");
    expect(vectorAngles("[(1∠2),3]")).toBe("[(1∠2),3]");
    expect(fromTiMath(vectorAngles("[√(2)∠π/4]"))).toBe("[√(2)∠π/4]");
    expect(rows(entry("[1,1]▶Polar", "[√(2)∠π/4]"))).toContain("<sp:disp>[√(2),∠π/4]</sp:disp>");
  });

  it("writes an error in quotes where the answer goes, with no full-precision answer", () => {
    const xml = rows(entry("√(-4)", "0", { error: "Error: Non-real result" }));
    expect(xml).toContain("<sp:disp>&quot;Error: Non-real result&quot;</sp:disp></sp:rslt>");
  });

  it("writes a program's output before its Done", () => {
    const xml = rows(entry("pr()", "Done", { output: [], display: [['"hi"']] }));
    expect(xml).toMatch(/<sp:exct>pr\(\)<\/sp:exct><sp:intr>&lt;r2dtotree[\s\S]*hi[\s\S]*<\/sp:intr><sp:left>0<\/sp:left><sp:rslt>/);
    expect(xml).toContain("<sp:disp>Done</sp:disp></sp:rslt>");
  });
});

describe("what a file's Calculator page and variables held, written back", () => {
  const C = "\uF041";
  const N = "\uF042";

  it("names the arbitrary constants TI's text holds, and writes only those back in TI's characters", () => {
    expect(tiConstants(`[[(${C}5+${C}6)*t]]+${N}1`).sort()).toEqual(["c5", "c6", "n1"]);
    expect(withTiConstants('(c5+c6)*t+c1+"c5"', ["c5", "c6"])).toBe(`(${C}5+${C}6)*t+c1+"c5"`);
    expect(withTiConstants("c55+abc5", ["c5"])).toBe("c55+abc5");
  });

  it("keeps a variable's arbitrary constants as the file wrote them", () => {
    const doc = { title: "t", active: 0, pages: [newPage("calculator")], pendingSym: { "1": ["se:=[[c5*t,c1]]"] }, tnsProblems: { "1": { consts: ["c5"] } } };
    const xml = decodeTns(exportTns(doc, DEFAULT_SETTINGS).bytes).xml.get("Problem1.xml")!;
    expect(xml).toContain(`<n>se</n><v>[[${C}5*t,c1]]</v>`);
  });

  it("writes a page's mFlags and entry line back as the file had them, until the entry line changes", () => {
    const page = newPage("calculator");
    if (page.kind !== "calculator") throw new Error("unreachable");
    const auth = '<r2dtotree version="1"><node name="0el"><leaf name="0text"><cursor index="0"/></leaf></node></r2dtotree>';
    page.tns = { mFlags: "0", auth, typed: "" };
    const xml = (p: typeof page) => decodeTns(exportTns({ title: "t", active: 0, pages: [p] }, DEFAULT_SETTINGS).bytes).xml.get("Problem1.xml")!;
    expect(xml(page)).toContain("<sp:mFlags>0</sp:mFlags><sp:value>0</sp:value><sp:auth>&lt;r2dtotree");
    const typed = { ...page, edit: setRow(astToRow(parse("3+4"))) };
    expect(pendingText(/<sp:auth>([\s\S]*?)<\/sp:auth>/.exec(xml(typed))![1]!.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"'))).toBe("3+4");
  });
});
