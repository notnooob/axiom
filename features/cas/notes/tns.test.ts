// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { NotesPage, NotesRun } from "../state/document";
import { colourNumber, notesCardFields, parseXml, readNotesCard, readTree, type XEl } from "./tns";

// Hand-made trees in the shape the handheld saves (a format table, then paragraphs of words).
const fmt = (i: number, a: string) =>
  `<formatEntry entryIndex="${i}" entryID="${i}" entryRefCnt="1" tc="1" fc="268435199" fs="11" fst="0" cc="0" fest="0" feun="0" fesub="0" fesup="0" fn0="TI-Nspire Sans" ${a}></formatEntry>`
    // Later attributes stand in for the defaults above.
    .replace(/ (\w+)="[^"]*"(?=.* \1=")/g, "");
const tree = (formats: string[], paras: string[]) =>
  `<r2dtotree version="1"><formatManager tableSize="${formats.length}" capacity="10">${formats.join("")}</formatManager><node name="1doc">${paras
    .map((p) => `<node name="1para"><node name="1rtline">${p}</node></node>`)
    .join("")}</node></r2dtotree>`;

/** The fields notesCardFields writes, read back the way import.ts reads a card. */
function fieldsOf(xml: string) {
  const w = parseXml(`<w>${xml}</w>`)!;
  const get = (n: string) => w.kids.find((k): k is XEl => typeof k !== "string" && k.name === `np:${n}`);
  const text = (e?: XEl) => (e ? e.kids.map((k) => (typeof k === "string" ? k : "")).join("") : undefined);
  return { fmtxt: text(get("fmtxt")), fmqatq: text(get("fmqatq")), fmqata: text(get("fmqata")), qah: get("fmqata")?.attrs.qah, fmprfs: text(get("fmprfs")), fmprfr: text(get("fmprfr")) };
}
const roundTrip = (page: Pick<NotesPage, "paras" | "hideAnswer">) => readNotesCard(fieldsOf(notesCardFields(page)));

describe("Notes from TI", () => {
  it("reads each word's runs with their formats", () => {
    const formats = [fmt(0, ""), fmt(1, 'fst="1"'), fmt(2, 'tc="16711681"'), fmt(3, 'fc="16776704"'), fmt(4, 'fs="16" fn0="TI-Nspire" fst="2" feun="1"'), fmt(5, 'fesup="1"')];
    const t = tree(formats, [
      `<leaf name="1word" np="2" id0="0" pp0="3" id1="1" pp1="4">the </leaf><leaf name="1word" np="1" id0="1" pp0="5">bold </leaf><leaf name="1word" np="1" id0="2" pp0="3">red</leaf>`,
      `<leaf name="1word" np="1" id0="3" pp0="4">lit </leaf><leaf name="1word" np="1" id0="4" pp0="3">big</leaf>`,
      `<leaf name="1word" np="3" id0="0" pp0="1" id1="5" pp1="2" id2="0" pp2="3">x2 </leaf><leaf name="1word" np="1" id0="0" pp0="0"/>`,
    ]);
    expect(readTree(t)).toEqual([
      ["the", { text: " bold ", b: true }, { text: "red", color: "#ff0000" }],
      [{ text: "lit ", fill: "#ffff00" }, { text: "big", size: 16, serif: true, i: true, u: true }],
      ["x", { text: "2", sup: true }, " "],
    ]);
  });

  it("reads maths boxes: results, hidden parts, inactive, a 2D input as linear text, and one not worked out", () => {
    const box = (attrs: string, input: string, out?: string) =>
      `<node name="0el" flags="8" id0="0"><mbox><attr ${attrs}/><out>${out !== undefined ? `<full>${out}</full>` : ""}<err>0</err></out></mbox>${input}${out !== undefined ? `<node name="0el" id0="0"><leaf name="0text" readonly="1" np="1" id0="0" pp0="1">${out}</leaf></node>` : ""}</node>`;
    const leaf = (t: string) => `<node name="0el" id0="0"><leaf name="0text" np="1" id0="0" pp0="${t.length}">${t}</leaf></node>`;
    const frac = `<node name="0el" id0="0"><leaf name="0text" np="1" id0="0" pp0="0"/><node name="0fraction" id0="0">((<node name="0el" id0="0"><leaf name="0text" np="1" id0="0" pp0="1">1</leaf></node>)/(<node name="0el" id0="0"><leaf name="0text" np="1" id0="0" pp0="1">3</leaf></node>))</node></node>`;
    const t = tree([fmt(0, "")], [
      `<leaf name="1word" np="1" id0="0" pp0="4">Sum </leaf>${box('iomode="1" comp="2" active="true"', leaf("1+2"), "3")}`,
      box('iomode="2" comp="2" active="true"', leaf("2/4"), "1/2"),
      box('iomode="3" comp="2" active="false"', frac, "1/3"),
      box('iomode="1" comp="1" active="true"', leaf("a*2")),
    ]);
    expect(readTree(t)).toEqual([
      ["Sum ", { math: "1+2", out: "3" }],
      [{ math: "2/4", out: "1/2", hideIn: true }],
      [{ math: "1/3", out: "1/3", hideOut: true, inactive: true }],
      [{ math: "a*2" }],
    ]);
  });

  it("reads TI's private derivative d in text as a d", () => {
    const t = tree([fmt(0, ""), fmt(1, 'fst="1"')], [`<leaf name="1word" np="2" id0="0" pp0="3" id1="1" pp1="5">Thi\uf008\uf008 </leaf>`]);
    expect(readTree(t)).toEqual([["Thi", { text: "dd ", b: true }]]);
  });

  it("reads chem boxes, shapes and comments", () => {
    const formats = [fmt(0, ""), fmt(1, 'fst="1"')];
    const t = tree(formats, [
      `<leaf name="1word" np="1" id0="0" pp0="0"/><node name="0el" flags="32" id0="0"><node name="0el" id0="0"><leaf name="0text" np="1" id0="0" pp0="5">CO₂</leaf></node></node><leaf name="1word" np="1" id0="0" pp0="4"> gas</leaf>`,
      `<leaf name="1tri" np="1" id0="0" pp0="3">PQR</leaf>`,
      `<leaf name="1word" np="1" id0="0" pp0="4">See </leaf><leaf name="1word" np="1" id0="1" pp0="10">[Teacher: </leaf><leaf name="1word" np="1" id0="0" pp0="5">units</leaf><leaf name="1word" np="1" id0="1" pp0="1">]</leaf>`,
    ]);
    expect(readTree(t)).toEqual([[{ chem: "CO2" }, " gas"], ["△PQR"], ["See ", { comment: "units", by: "Teacher" }]]);
  });

  it("reads Q&A and Proof pages from their own fields, and an empty page as no paragraphs", () => {
    const one = (word: string) => tree([fmt(0, "")], [`<leaf name="1word" np="1" id0="0" pp0="${word.length}">${word}</leaf>`]);
    expect(readNotesCard({ fmqatq: one("Why?"), fmqata: one("Because"), qah: "1" })).toEqual({
      paras: [[{ text: "Question:", b: true }, " Why?"], [{ text: "Answer:", b: true }, " Because"]],
      hideAnswer: true,
    });
    expect(readNotesCard({ fmprfs: one("a=a"), fmprfr: one("reflexive") }).paras).toEqual([
      [{ text: "Statements", b: true }, " | ", { text: "Reasons", b: true }],
      ["a=a | reflexive"],
    ]);
    expect(readNotesCard({ fmtxt: tree([fmt(0, "")], ['<leaf name="1word" np="1" id0="0" pp0="0"/>']) }).paras).toEqual([]);
  });
});

describe("Notes to TI", () => {
  const rich: NotesRun[][] = [
    ["Plain ", { text: "bold", b: true }, " x", { text: "2", sup: true }, " ", { text: "red", color: "#ff0000" }, " ", { text: "lit", fill: "rgb(255, 255, 0)" }],
    [],
    ["Sum ", { math: "1+2", out: "3" }, " then ", { math: "a*2" }, " ", { math: "1/3", out: "1/3", hideOut: true, inactive: true }],
    [{ chem: "H2SO4" }, " and ", { comment: "check", by: "Reviewer" }],
    ["π≈3.14 “quoted” <tag> & 𝑥"],
  ];

  it("writes maths boxes in TI's characters and reads them back", () => {
    const paras: NotesRun[][] = [[{ math: "ℯ^(1)+d(x^2,x)", out: "2*x+ℯ" }, " ", { math: "solve(x^2=-4,x)", out: "x=-2*i or x=2*i" }]];
    const x = fieldsOf(notesCardFields({ paras })).fmtxt!;
    expect(x).toContain("\uF03F^(1)+\uF008(x^2,x)");
    expect(x).toContain("<full>x=−2*\uF02F or x=2*\uF02F</full>");
    // TI's i comes back as Axiom's 𝑖, its − as -.
    expect(readNotesCard(fieldsOf(notesCardFields({ paras }))).paras).toEqual([[{ math: "ℯ^(1)+d(x^2,x)", out: "2*x+ℯ" }, " ", { math: "solve(x^2=-4,x)", out: "x=-2*𝑖 or x=2*𝑖" }]]);
  });

  it("writes a box's strings in the handheld's template, and reads them back", () => {
    const paras: NotesRun[][] = [[{ math: '"a"&x', out: '"a"&x' }, " ", { math: '"b c"' }, " ", { math: "30°15'20\"", out: "2723*π/16200" }]];
    const x = fieldsOf(notesCardFields({ paras })).fmtxt!;
    expect(x).toMatch(/<node name="0mline" id0="\d+">&quot;<node name="0el" id0="\d+"><leaf name="0text" np="1" id0="\d+" pp0="1">a<\/leaf><\/node>&quot;<\/node>/);
    expect(x).toContain("30°15'20''</leaf>");
    expect(roundTrip({ paras }).paras).toEqual(paras);
  });

  it("comes back as it went", () => {
    expect(roundTrip({ paras: rich }).paras).toEqual(rich.map((p) => p.map((r) => (typeof r === "object" && "fill" in r ? { ...r, fill: "#ffff00" } : r))));
    const qa: NotesRun[][] = [[{ text: "Question:", b: true }, " Why?"], ["second line"], [{ text: "Answer:", b: true }, " Because ", { math: "2+2", out: "4" }]];
    expect(roundTrip({ paras: qa, hideAnswer: true })).toEqual({ paras: qa, hideAnswer: true });
    const proof: NotesRun[][] = [[{ text: "Statements", b: true }, " | ", { text: "Reasons", b: true }], ["AB=BA | given"], ["x=x | reflexive"]];
    expect(roundTrip({ paras: proof }).paras).toEqual(proof);
    expect(roundTrip({ paras: [] }).paras).toEqual([]);
  });

  it("writes Q&A and Proof pages as the handheld's templates", () => {
    const qa = notesCardFields({ paras: [[{ text: "Question:", b: true }, " Why?"], [{ text: "Answer:", b: true }, " Because"]], hideAnswer: true });
    expect(qa).toMatch(/^<np:fmqatq>.*<\/np:fmqatq><np:fmqata qah="1">.*<\/np:fmqata>$/);
    expect(notesCardFields({ paras: [[{ text: "Statements", b: true }, " | ", { text: "Reasons", b: true }], ["a | b"]] })).toMatch(/^<np:fmprfs>.*<np:fmprfr>/);
    // Two questions on a page aren't the template: plain text.
    expect(notesCardFields({ paras: [[{ text: "Question:", b: true }], [{ text: "Question:", b: true }], [{ text: "Answer:", b: true }]] })).toMatch(/^<np:fmtxt>/);
  });

  it("writes a word a leaf, its formats as runs, with TI's colours and counts", () => {
    const x = fieldsOf(notesCardFields({ paras: [["two words ", { text: "x", b: true }, "2", " 𝑥y"]] })).fmtxt!;
    // The handheld wraps only between leaves, so each word (and its spaces) is one; positions count characters.
    expect(x).toContain('<leaf name="1word" np="1" id0="0" pp0="4">two </leaf><leaf name="1word" np="1" id0="0" pp0="6">words </leaf>');
    expect(x).toContain('<leaf name="1word" np="2" id0="1" pp0="1" id1="0" pp1="3">x2 </leaf>');
    expect(x).toContain('pp0="2">𝑥y</leaf>');
    // Black is 1 and no fill is TI's out-of-range value; each entry counts the runs that use it.
    expect(x).toMatch(/entryIndex="0"[^>]*entryRefCnt="5" tc="1" fc="268435199"/);
    expect(x).toMatch(/entryIndex="1"[^>]*entryRefCnt="1"[^>]*fst="1"/);
  });

  it("writes a box never worked out as TI does, so the handheld works it out", () => {
    const x = fieldsOf(notesCardFields({ paras: [[{ math: "a+1" }, { math: "1/0", out: "Error: Division by zero" }]] })).fmtxt!;
    expect(x.match(/comp="1"/g)).toHaveLength(2);
    expect(x).not.toContain("<full>");
  });

  it("writes a box not yet evaluated in black with the templates it was typed with, and reads it back as typed", () => {
    const paras: NotesRun[][] = [[{ math: "(1)/(2)-x^(2)+√(8)" }, " ", { math: "1/2+x" }, " ", { math: "2/6", out: "1/3" }], [{ math: "[[1,2,3][,,]]" }]];
    const x = fieldsOf(notesCardFields({ paras })).fmtxt!;
    // Stacked, raised and under a root on the handheld; the minus after the fraction still subtracts.
    expect(x).toContain('<node name="0fraction" id0="1">((<node name="0el" id0="1"><leaf name="0text" np="1" id0="1" pp0="1">1</leaf></node>)/(');
    expect(x).toContain('pp0="2">-x</leaf><node name="0power"');
    expect(x).toContain('<node name="0sqrt"');
    expect(x).toContain('<node name="0matrix" id0="1" data="3">[[<node name="0el" id0="1"><leaf name="0text" np="1" id0="1" pp0="1">1</leaf></node>,');
    // Typed on one line, it stays on one line; evaluated, it goes as its text in blue (TI lays it out again).
    expect(x).toContain('pp0="5">1/2+x</leaf>');
    expect(x).toMatch(/entryIndex="1"[^>]*tc="1"[^>]*fn0="TI-Nspire"/);
    expect(x).toContain('tc="254"');
    expect(readNotesCard(fieldsOf(notesCardFields({ paras }))).paras).toEqual(paras);
  });

  it("reads CSS colours", () => {
    expect(colourNumber("#f00")).toBe(0xff0000);
    expect(colourNumber("rgb(0, 128, 0)")).toBe(0x008000);
    expect(colourNumber("rgba(0, 0, 0, 0)")).toBeNull();
    expect(colourNumber("transparent")).toBeNull();
  });
});
