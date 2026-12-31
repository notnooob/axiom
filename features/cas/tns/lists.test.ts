// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Lists & Spreadsheet pages in .tns files, both ways: column formulas,
 * columns in their places, widths, statistics columns, captured data and the
 * named columns' lists. The shapes are the ones a real CX II CAS writes
 * (checked on one); the fixtures are written here or are Axiom's own export.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../engine/evaluate";
import type { CasDocument, ListsPage } from "../state/document";
import { decodeTns } from "./decode";
import { exportTns } from "./export";
import { columnList, readColumns, shownInMode, type RawColumn } from "./import";
import { readTiColour } from "./lists-colour";

const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const tag = (xml: string, name: string) => {
  const m = new RegExp(`<tb:${name}>([^<]*)</tb:${name}>`).exec(xml);
  return m ? unesc(m[1]!) : undefined;
};

/** The sheet's columns in an exported Problem1.xml, read the way import.ts reads the widget (no DOMParser in these tests). */
function exportedColumns(xml: string): RawColumn[] {
  const table = xml.slice(xml.indexOf("<tb:columns>"), xml.indexOf("</tb:columns>"));
  return [...table.matchAll(/<tb:column type="([^"]*)">([\s\S]*?)<\/tb:column>/g)].map(([, type, body]) => {
    const head = body!.slice(0, body!.indexOf("<tb:cells>"));
    return {
      type: type!,
      name: tag(head, "globalName"),
      formula: tag(head, "formula"),
      width: Number(tag(head, "columnWidth")),
      cells: [...body!.matchAll(/<tb:cell>([\s\S]*?)<\/tb:cell>/g)].map(([, c]) => ({ row: Number(tag(c!, "rowId")), formula: tag(c!, "formula") ?? "", data: tag(c!, "data") ?? "" })),
    };
  });
}

const sheet = (cols: ListsPage["cols"], extra: Partial<ListsPage> = {}): ListsPage => ({ kind: "lists", id: 1, problem: 1, cols, sel: { row: 2, col: 0 }, edit: null, ...extra });
const problem1 = (doc: CasDocument) => decodeTns(exportTns(doc, DEFAULT_SETTINGS).bytes).xml.get("Problem1.xml")!;
const cell = (row: number, formula: string, data = formula) => ({ row, formula, data });
const empty = (): RawColumn => ({ type: "cell-column", width: 70, cells: [] });

describe("reading a Lists & Spreadsheet page", () => {
  it("keeps a column formula on its column, and every column at its letter", () => {
    const { cols } = readColumns([
      { type: "cell-column", name: "xs", width: 70, cells: [cell(1, "1"), cell(2, "2")] },
      { type: "formula-column", name: "ys", formula: "=xs^2", width: 70, cells: [cell(1, "=1", "1"), cell(2, "=4", "4")] },
      { type: "cell-column", width: 70, cells: [cell(1, "=a1+b1", "2")] },
    ]);
    expect(cols).toEqual([
      { name: "xs", cells: ["1", "2"], values: ["1", "2"] },
      { name: "ys", formula: "=xs^2", cells: [], values: ["1", "4"] },
      { cells: ["=a1+b1"], values: ["2"] },
    ]);
  });

  it("leaves off the empty columns after the last one used, but keeps a gap between columns", () => {
    const { cols } = readColumns([empty(), { type: "cell-column", width: 70, cells: [cell(1, "99")] }, empty(), empty()]);
    expect(cols).toEqual([{ cells: [], values: [] }, { cells: ["99"], values: ["99"] }]);
  });

  it("keeps a gap in a column, and text and exact values as typed", () => {
    const { cols } = readColumns([{ type: "cell-column", width: 70, cells: [cell(1, "1/2"), cell(2, "√(2)"), cell(3, '"hello"'), cell(5, "3.5")] }]);
    expect(cols[0]).toEqual({ cells: ["1/2", "√(2)", '"hello"', "", "3.5"], values: ["1/2", "√(2)", '"hello"', "", "3.5"] });
  });

  it("reads a formula's #ERR as an error cell and undef as undef, but keeps the text #ERR typed into a cell", () => {
    // What a real CX II CAS writes for =√(−4), =1/0 and the typed text "#ERR".
    const { cols } = readColumns([
      { type: "cell-column", width: 70, cells: [cell(1, "=√(−4)", '"#ERR"'), cell(2, "=1/0", "undef"), cell(3, '"#ERR"')] },
      { type: "formula-column", formula: "=√(xs)", width: 70, cells: [cell(1, "", '"#ERR"')] },
    ]);
    expect(cols[0]!.values).toEqual(["Error", "undef", '"#ERR"']);
    expect(cols[0]!.cells).toEqual(["=√(−4)", "=1/0", '"#ERR"']);
    expect(cols[1]!.values).toEqual(["Error"]);
    // Written back as TI writes it, and read again the same.
    const back = exportedColumns(problem1({ title: "t", active: 0, pages: [sheet(cols)] }));
    expect(back[0]!.cells.map((c) => c.data)).toEqual(['"#ERR"', "undef", '"#ERR"']);
    expect(readColumns(back).cols[0]!.values).toEqual(["Error", "undef", '"#ERR"']);
  });

  it("reads a resized column's width in screen units, and none for the standard width", () => {
    const { widths } = readColumns([empty(), { type: "formula-column", formula: "=seq(n,n,1,3)", width: 102, cells: [cell(1, "=1", "1")] }]);
    expect(widths).toEqual({ 1: 30.6 });
  });

  it("keeps a statistics column's formula whole, with its copy of the results, and reads the results' names in Axiom's characters", () => {
    const { cols } = readColumns([
      { type: "cell-column", width: 70, cells: [cell(1, '=""', '""'), cell(2, '="sx := s₋₁x"', '"sx := s₋₁x"')] },
      { type: "formula-column", formula: "=OneVar(vals,1): CopyVar Stat., Stat1.", width: 70, cells: [cell(1, '="One-Variable Statistics"', '"One-Variable Statistics"')] },
    ]);
    expect(cols[0]!.values).toEqual(['"x̄"', '"sx := sₙ₋₁x"']);
    expect(cols[1]!.formula).toBe("=OneVar(vals,1): CopyVar Stat., Stat1.");
  });

  it("brings captured data across as typed values, keeping the capture formula", () => {
    const { cols } = readColumns([{ type: "capture column", formula: "=capture(w,0)", width: 70, cells: [cell(1, "=3", "3"), cell(2, "=5", "5")] }]);
    expect(cols).toEqual([{ capture: "=capture(w,0)", cells: ["3", "5"], values: ["3", "5"] }]);
  });

  it("keeps an empty capture column, and an empty column with a width of its own", () => {
    const { cols, widths } = readColumns([{ type: "capture column", formula: "=capture(w,0)", width: 70, cells: [] }, empty(), { ...empty(), native: 74, width: 72 }, empty()]);
    expect(cols).toEqual([{ capture: "=capture(w,0)", cells: [], values: [] }, { cells: [], values: [] }, { cells: [], values: [], tiWidth: [74, 72] }]);
    expect(widths).toEqual({ 2: 22.2 });
  });

  it("reads the width the handheld draws (the native one), keeping the other when it differs", () => {
    const { cols, widths } = readColumns([{ type: "cell-column", native: 112, width: 110, cells: [cell(1, "1")] }, { type: "cell-column", native: 70, width: 70, cells: [cell(1, "2")] }]);
    expect(widths).toEqual({ 0: 33.6 });
    expect(cols[0]!.tiWidth).toEqual([112, 110]);
    expect(cols[1]!.tiWidth).toBeUndefined();
  });

  it("makes a named column's list from its cells when the file leaves it out, a gap as undef", () => {
    expect(columnList({ cells: [], values: ["1", "", "3", "", ""] })).toBe("{1,undef,3}");
  });

  it("shows typed numbers in the document's mode, and keeps them as typed in the cells and the list", () => {
    const cols = shownInMode([{ name: "aa", cells: ["1", "1/2", "π"], values: ["1", "1/2", "π"] }, { formula: "=aa*2", cells: [], values: ["2", "1"] }], { ...DEFAULT_SETTINGS, mode: "approx" });
    expect(cols[0]).toEqual({ name: "aa", cells: ["1", "1/2", "π"], values: ["1.", "0.5", "π"] });
    expect(cols[1]!.values).toEqual(["2", "1"]);
    // The list is what was typed, as a real CX II CAS keeps it in Approximate mode.
    expect(columnList(cols[0]!)).toBe("{1,1/2,π}");
  });

  it("makes a formula's #UNDEF and its errors gaps in the list, but keeps the text #UNDEF typed into a cell", () => {
    expect(columnList({ formula: "=h*2", cells: [], values: ["300", '"#UNDEF"', "342", "Error"] })).toBe("{300,undef,342}");
    expect(columnList({ cells: ["=1/0", '"#UNDEF"'], values: ['"#UNDEF"', '"#UNDEF"'] })).toBe('{undef,"#UNDEF"}');
  });
});

describe("writing a Lists & Spreadsheet page", () => {
  const doc = (page: ListsPage, pendingSym?: CasDocument["pendingSym"]): CasDocument => ({ title: "t", active: 0, pages: [page], ...(pendingSym ? { pendingSym } : {}) });

  it("writes a column formula as TI's formula column, each cell holding what it worked out", () => {
    const xml = problem1(doc(sheet([{ name: "xs", cells: ["1", "2"], values: ["1", "2"] }, { name: "ys", formula: "=xs^2", cells: [], values: ["1", "4"] }])));
    expect(xml).toContain(
      '<tb:column type="formula-column"><tb:globalName>ys</tb:globalName><tb:columnWidthNative>70</tb:columnWidthNative><tb:columnWidth>70</tb:columnWidth>' +
        "<tb:columnFlags>0</tb:columnFlags><tb:formula>=xs^2</tb:formula><tb:cells><tb:cell><tb:rowId>1</tb:rowId><tb:formula>=1</tb:formula><tb:data>1</tb:data></tb:cell>",
    );
  });

  it("never writes or reads a column formula as ==, from a page that had one", () => {
    const xml = problem1(doc(sheet([{ name: "ys", formula: "==xs*2", cells: [], values: [] }])));
    expect(xml).toContain("<tb:formula>=xs*2</tb:formula>");
    expect(readColumns([{ type: "formula-column", formula: "==xs*2", width: 70, cells: [] }]).cols[0]!.formula).toBe("=xs*2");
  });

  it("comes back as it went: columns, formulas, widths, gaps, text and statistics", () => {
    const page = sheet(
      [
        { name: "h", cells: ["150", "", "171"], values: ["150", "", "171"] },
        { cells: [] },
        { name: "dbl", formula: "=h*2", cells: [], values: ["300", "undef", "342"] },
        { cells: ['="Title"', '="x̄"', '="sx := sₙ₋₁x"'], values: ['"Title"', '"x̄"', '"sx := sₙ₋₁x"'] },
        { formula: "=OneVar(h,1)", cells: [], values: ['"One-Variable Statistics"', "160.5", "14.849242404917"] },
        { cells: ["1/3", '"red"', "=a1*2"], values: ["1/3", '"red"', "300"] },
      ],
      { widths: { 2: 36 } },
    );
    const back = readColumns(exportedColumns(problem1(doc(page))));
    expect(back.cols).toEqual(page.cols.map((c) => ({ ...c, values: c.values ?? [] })));
    expect(back.widths).toEqual({ 2: 36 });
  });

  it("writes x̄ and ₙ in TI's own characters, and a cell in error as TI's #ERR", () => {
    const xml = problem1(doc(sheet([{ cells: ['="x̄"', "=√(−4)"], values: ['"x̄"', "Error"] }])));
    expect(xml).toContain("<tb:formula>=&quot;&quot;</tb:formula><tb:data>&quot;&quot;</tb:data>");
    expect(xml).toContain("<tb:formula>=√(−4)</tb:formula><tb:data>&quot;#ERR&quot;</tb:data>");
  });

  it("writes a named column's list once, with a gap as undef, even when it was imported too", () => {
    const xml = problem1(doc(sheet([{ name: "h", cells: ["150", "", "171"], values: ["150", "", "171"] }]), { "1": ["h:={150,undef,171}", "m:={1,2}", "a:=3"] }));
    expect(xml.match(/<n>h<\/n>/g)).toHaveLength(1);
    expect(xml).toContain('<e t="1" f="0" c="0"><n>h</n><v>{150,undef,171}</v></e>');
    expect(xml).toContain('<e t="1" f="0" c="0"><n>m</n><v>{1,2}</v></e>');
    expect(xml).toContain('<e t="3" f="0" c="0"><n>a</n><v>3</v></e>');
  });
});

describe("a Lists page from a .tns, written back as it came", () => {
  const doc = (page: ListsPage): CasDocument => ({ title: "t", active: 0, pages: [page] });

  it("writes a capture column back with its formula, and its cells as a formula's", () => {
    const xml = problem1(doc(sheet([{ name: "w", capture: "=capture(w,0)", cells: ["3", "5"], values: ["3", "5"] }])));
    expect(xml).toContain('<tb:column type="capture column"><tb:globalName>w</tb:globalName>');
    expect(xml).toContain("<tb:formula>=capture(w,0)</tb:formula><tb:cells><tb:cell><tb:rowId>1</tb:rowId><tb:formula>=3</tb:formula><tb:data>3</tb:data>");
    const back = readColumns(exportedColumns(xml)).cols;
    expect(back).toEqual([{ name: "w", capture: "=capture(w,0)", cells: ["3", "5"], values: ["3", "5"] }]);
  });

  it("writes a column formula typed over a capture as a formula column", () => {
    const xml = problem1(doc(sheet([{ formula: "=seq(n,n,1,2)", capture: "=capture(w,0)", cells: [], values: ["1", "2"] }])));
    expect(xml).toContain('<tb:column type="formula-column">');
    expect(xml).not.toContain("capture");
  });

  it("writes both widths as the file had them while the width is unchanged, and the new one twice once resized", () => {
    const col = { cells: ["1"], values: ["1"], tiWidth: [112, 110] as [number, number] };
    expect(problem1(doc(sheet([col], { widths: { 0: 33.6 } })))).toContain("<tb:columnWidthNative>112</tb:columnWidthNative><tb:columnWidth>110</tb:columnWidth>");
    expect(problem1(doc(sheet([col], { widths: { 0: 36 } })))).toContain("<tb:columnWidthNative>120</tb:columnWidthNative><tb:columnWidth>120</tb:columnWidth>");
  });

  it("keeps the sheet's id from the file, and makes one only for a new sheet", () => {
    const id = "8B29C1598CB04CCCA125E0034EF52186";
    expect(problem1(doc(sheet([{ cells: ["1"] }], { tiGuid: id })))).toContain(`<tb:guid>${id}</tb:guid>`);
    const fresh = /<tb:guid>([^<]*)<\/tb:guid>/.exec(problem1(doc(sheet([{ cells: ["1"] }], { tiGuid: "<evil/>" }))))![1];
    expect(fresh).toMatch(/^[0-9A-F]{32}$/);
  });

  it("writes a typed cell's data as typed, whatever it shows", () => {
    // In Approximate mode 1/2 shows as 0.5, but the handheld's file keeps 1/2 (checked on a real CX II CAS).
    const xml = problem1(doc(sheet([{ cells: ["1", "1/2"], values: ["1.", "0.5"] }])));
    expect(xml).toContain("<tb:formula>1</tb:formula><tb:data>1</tb:data>");
    expect(xml).toContain("<tb:formula>1/2</tb:formula><tb:data>1/2</tb:data>");
  });

  it("writes a formula column's #UNDEF cell as undef in the column's list", () => {
    const xml = problem1(doc(sheet([{ name: "dbl", formula: "=h*2", cells: [], values: ["300", '"#UNDEF"', "360"] }])));
    expect(xml).toContain("<n>dbl</n><v>{300,undef,360}</v>");
  });
});

describe("a Lists page's colours", () => {
  const ZEROS = "0".repeat(52);
  it("writes the page's colours after the table, as TI keeps them", () => {
    const xml = problem1({ title: "t", active: 0, pages: [sheet([{ cells: ["1"] }], { styles: { "0:2": { fill: "#ff0000" } }, colStyles: { 2: { fill: "#ffff00" } } })] });
    expect(xml).toMatch(/<\/tb:table><tb:color version="2\.0"><tb:columns>0000F0[0-9A-F]{46}<\/tb:columns><tb:cells>[A-Za-z0-9+/=]+<\/tb:cells><\/tb:color><\/wdgt>/);
    expect(readTiColour(/<tb:color[\s\S]*<\/tb:color>/.exec(xml)![0])).toEqual({ styles: { "0:2": { fill: "#ff0000" } }, colStyles: { 2: { fill: "#ffff00" } } });
  });

  it("writes the empty colour block for a page without colours, as the handheld does", () => {
    expect(problem1({ title: "t", active: 0, pages: [sheet([{ cells: ["1"] }])] })).toContain(`</tb:table><tb:color version="2.0"><tb:columns>${ZEROS}</tb:columns></tb:color></wdgt>`);
  });

  it("keeps what a file's colour block held besides colours, but nothing that isn't plain data", () => {
    const kept = '<tb:shade xmlns:tb="urn:tabulator">AAEC</tb:shade>';
    expect(problem1({ title: "t", active: 0, pages: [sheet([{ cells: ["1"] }], { tiColor: kept })] })).toContain(`${ZEROS}</tb:columns>${kept}</tb:color>`);
    const bad = "<tb:shade>x</tb:shade><evil/></tb:color><tb:x>";
    expect(problem1({ title: "t", active: 0, pages: [sheet([{ cells: ["1"] }], { tiColor: bad })] })).toContain(`${ZEROS}</tb:columns></tb:color></wdgt>`);
  });
});
