// SPDX-License-Identifier: GPL-3.0-or-later
// Data & Statistics pages to and from TI's card (datagrapher.ts), the cards
// kept as they came (rawCards), and pages Axiom can't open going back whole.
// Fixtures are Axiom's own export or minimal XML written for these tests.
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../engine/evaluate";
import type { CasDocument, DataStatsPage, Page } from "../state/document";
import { dataGrapherCard, readDataGrapher, type DataLists, type RawDataGrapher } from "./datagrapher";
import { decodeTns } from "./decode";
import { exportTns } from "./export";
import { rawCards } from "./import";

const raw = (r: Partial<RawDataGrapher>): RawDataGrapher => ({ elements: [], ...r });

describe("readDataGrapher", () => {
  it("reads every plot type from galileoType", () => {
    const plots = ["1", "2", "3", "6", "7", "8", "9"].map((g) => readDataGrapher(raw({ x: "xs", galileo: g })).plot);
    expect(plots).toEqual(["dot", "histogram", "box", "normprob", "dotchart", "bar", "pie"]);
    expect(readDataGrapher(raw({ x: "xs", y: "ys", galileo: "0" })).plot).toBe("scatter");
    expect(readDataGrapher(raw({ x: "xs", y: "ys", galileo: "0", lineBetween: "1" })).plot).toBe("xyline");
  });

  it("falls back to a scatter or a dot plot when the type is missing", () => {
    expect(readDataGrapher(raw({ x: "xs", y: "ys" })).plot).toBe("scatter");
    expect(readDataGrapher(raw({ x: "xs" })).plot).toBe("dot");
    expect(readDataGrapher(raw({ galileo: "5", caption: "cs" }))).toEqual({ plot: "dot", caption: "cs" });
  });

  it("keeps an empty page's missing caption as none rather than the problem's first list", () => {
    expect(readDataGrapher(raw({ galileo: "1" })).caption).toBe("");
    expect(readDataGrapher(raw({ galileo: "1", caption: "  " })).caption).toBe("");
    // With a variable on the page the caption isn't shown, so nothing is set.
    expect(readDataGrapher(raw({ x: "xs", galileo: "1" })).caption).toBeUndefined();
  });

  it("reads whiskers, bins and the movable line", () => {
    expect(readDataGrapher(raw({ x: "xs", galileo: "3", whisker: "0" })).extendWhiskers).toBe(true);
    expect(readDataGrapher(raw({ x: "xs", galileo: "3", whisker: "1" })).extendWhiskers).toBeUndefined();
    expect(readDataGrapher(raw({ x: "xs", galileo: "2", binWidth: "2.000000000000000E+00000", binAlignment: "5.000000000000000E-00001" })).bins).toEqual({ width: 2, start: 0.5 });
    const line = readDataGrapher(raw({ x: "xs", y: "ys", galileo: "0", movable: { slope: "5.625000000000001E+00000", intercept: "−7.5E-00001", lock: "1" } }));
    expect(line.movable).toEqual({ m: 5.625, b: -0.75, lock: true });
  });

  it("reads plotted functions, values and regressions without their names", () => {
    const page = readDataGrapher(
      raw({
        x: "xs",
        y: "ys",
        galileo: "0",
        elements: [
          { type: "UserFunction", expression: "f1(x) := 2*x+5" },
          { type: "UserValue", expression: "v1 := mean(xs)" },
          { type: "RegressionFunction", expression: "QuadReg  xs,ys" },
          { type: "QuantileFunction", expression: "anything" },
        ],
      }),
    );
    expect(page).toEqual({ plot: "scatter", x: "xs", y: "ys", functions: ["2*x+5"], values: ["mean(xs)"], regression: "QuadReg" });
  });
});

describe("rawCards", () => {
  it("gives each top-level card exactly as written", () => {
    const a = '<card clay="0"><wdgt type="TI.ScriptApp"><sc:script><![CDATA[s = "</card>"]]></sc:script></wdgt></card>';
    const b = "<card><x></x><y a=\"1\">2 > 1</y><card>inner</card></card>";
    const c = "<card/>";
    const xml = `<prob><!-- <card> --><sym></sym>${a}${b}${c}</prob>`;
    expect(rawCards(xml)).toEqual([a, b, c]);
  });
});

/** A lists page with xs, ys (numbers) and cs (categories), as Axiom keeps one. */
const LISTS: Page = {
  kind: "lists",
  id: 1,
  problem: 1,
  sel: { row: 2, col: 0 },
  edit: null,
  cols: [
    { name: "xs", cells: ["1", "4", "2"] },
    { name: "ys", cells: ["3", "6", "9"] },
    { name: "cs", cells: ['"A"', '"B"', '"A"'] },
  ],
};

const stats = (id: number, p: Omit<DataStatsPage, "kind" | "id" | "problem">): Page => ({ kind: "datastats", id, problem: 1, ...p });

describe("dataGrapherCard", () => {
  const lists = (): DataLists => {
    let k = 0;
    return { categorical: (n) => n === "cs", numbers: (n) => (n === "xs" ? [1, 4, 2] : n === "ys" ? [3, 6, 9] : undefined), fresh: (b) => `${b}${++k}` };
  };

  it("writes each plot's codes as a real CX II CAS does", () => {
    const card = (plot: DataStatsPage["plot"], x = "xs", y?: string) => dataGrapherCard({ plot, x, ...(y ? { y } : {}) }, lists());
    expect(card("histogram")).toContain('<dg:PlotType galileoType="2">&gt;2</dg:PlotType><dg:PlotType2>2</dg:PlotType2>');
    expect(card("normprob")).toContain('<dg:PlotType galileoType="6">&gt;1</dg:PlotType><dg:PlotType2>6</dg:PlotType2>');
    expect(card("pie", "cs")).toContain('<dg:PlotType galileoType="9">&gt;1</dg:PlotType><dg:PlotType2>1</dg:PlotType2>');
    expect(card("xyline", "xs", "ys")).toContain("<dg:LineBetweenPoints>1</dg:LineBetweenPoints>");
    expect(card("pie", "cs")).toContain('role="PrimaryNominal"');
    expect(dataGrapherFieldsOf(dataGrapherCard({ plot: "dot" }, lists()))).toContain('galileoType="5"');
  });

  it("gives a plot of numbers its window and leaves categories to lay themselves out", () => {
    expect(dataGrapherCard({ plot: "scatter", x: "xs", y: "ys", window: { xmin: -1, xmax: 5, ymin: 0, ymax: 10 } }, lists())).toContain(
      '<dg:DG_AXIS Orientation="horizontal"><dg:WorldMin>-1.000000000000000E+00000</dg:WorldMin><dg:WorldMax>5.000000000000000E+00000</dg:WorldMax></dg:DG_AXIS>',
    );
    expect(dataGrapherCard({ plot: "dot", x: "xs" }, lists())).toContain('<dg:DG_AXIS Orientation="vertical">');
    expect(dataGrapherCard({ plot: "bar", x: "cs" }, lists())).not.toContain("DG_AXIS");
  });

  it("gives each regression the subtype the handheld fits it by, so it survives the handheld's save", () => {
    const card = (regression: string) => dataGrapherCard({ plot: "scatter", x: "xs", y: "ys", regression }, lists());
    expect(card("LinRegMx")).toContain('<dg:FunctionSubType value="1">LeastSquares_mx</dg:FunctionSubType><dg:SubTypeHigh value="0"/><dg:Association>ys</dg:Association><dg:Expression>LinRegMx  xs,ys</dg:Expression>');
    expect(card("MedMed")).toContain('<dg:FunctionSubType value="3">Median-Median</dg:FunctionSubType>');
    expect(card("LogisticD")).toContain('<dg:FunctionSubType value="11">Logistic</dg:FunctionSubType>');
    expect(card("Logistic")).toContain('<dg:FunctionSubType value="12">Logistic_d0</dg:FunctionSubType>');
    expect(card("QuadReg")).toMatch(/QuadReg {2}xs,ys<\/dg:Expression><dg:Orientation>horizontal<\/dg:Orientation><dg:TextFixed>1<\/dg:TextFixed>/);
    // Every regression Axiom reads back is one it writes with its subtype.
    for (const r of ["LinRegBx", "CubicReg", "QuartReg", "PowerReg", "ExpReg", "LnReg", "SinReg"]) {
      expect(card(r)).toMatch(/<dg:FunctionSubType value="\d+">/);
      expect(readDataGrapher(raw({ x: "xs", y: "ys", galileo: "0", elements: [{ type: "RegressionFunction", expression: `${r}  xs,ys` }] })).regression).toBe(r);
    }
  });

  it("names each plotted value afresh, as the handheld does", () => {
    const l = lists();
    expect(dataGrapherCard({ plot: "dot", x: "xs", values: ["mean(xs)", "median(xs)"] }, l)).toMatch(/v1 := mean\(xs\).*v2 := median\(xs\)/s);
  });
});

const dataGrapherFieldsOf = (card: string) => card.slice(card.indexOf("<dg:DG_PLOT>"), card.indexOf("</dg:DG_PLOT>"));

describe("exporting Data & Statistics and kept pages", () => {
  it("writes Data & Statistics pages made here, and drops none", () => {
    const doc: CasDocument = {
      title: "t",
      active: 0,
      pages: [LISTS, stats(2, { plot: "histogram", x: "xs", bins: { width: 2, start: 0.5 } }), stats(3, { plot: "scatter", x: "xs", y: "ys", regression: "LinRegMx", functions: ["2*x+5"] }), stats(4, { plot: "dot", x: "xs", values: ["mean(xs)"] })],
      pendingSym: { "1": ["v1:=7"] },
    };
    const { bytes, dropped } = exportTns(doc, DEFAULT_SETTINGS);
    expect(dropped).toBe(0);
    const p1 = decodeTns(bytes).xml.get("Problem1.xml")!;
    const cards = rawCards(p1);
    expect(cards.filter((c) => c.includes('type="TI.DataGrapher"'))).toHaveLength(3);
    expect(p1).toContain("<dg:BinWidth>2.000000000000000E+00000</dg:BinWidth><dg:BinAlignment>5.000000000000000E-00001</dg:BinAlignment>");
    expect(p1).toContain("<dg:Expression>LinRegMx  xs,ys</dg:Expression>");
    expect(p1).toContain("<dg:Expression>2*x+5</dg:Expression>");
    // v1 is the problem's already, so the plotted value takes the next name.
    expect(p1).toContain("<dg:Expression>v2 := mean(xs)</dg:Expression>");
  });

  it("puts a page it can't open, and an untouched Data & Statistics page, back byte for byte", () => {
    const lua = '<card clay="0" h1="10000" h2="10000" w1="10000" w2="10000"><isDummyCard>0</isDummyCard><flag>0</flag><wdgt xmlns:sc="urn:TI.ScriptApp" type="TI.ScriptApp" ver="1.0"><sc:script><![CDATA[if a > b then print("</card>") end]]></sc:script></wdgt></card>';
    const kept = '<card clay="0" h1="10000" h2="10000" w1="10000" w2="10000"><isDummyCard>0</isDummyCard><flag>0</flag><wdgt xmlns:dg="urn:TI.DataGrapher" type="TI.DataGrapher" ver="1.0"><dg:x></dg:x><dg:t>&gt;1</dg:t></wdgt></card>';
    const doc: CasDocument = {
      title: "t",
      active: 0,
      pages: [
        { kind: "unsupported", id: 1, problem: 1, app: "Lua program", xml: lua } as Page,
        { ...stats(2, { plot: "dot", x: "xs" }), xml: kept } as Page,
      ],
    };
    const { bytes, dropped } = exportTns(doc, DEFAULT_SETTINGS);
    expect(dropped).toBe(0);
    const cards = rawCards(decodeTns(bytes).xml.get("Problem1.xml")!);
    expect(cards).toEqual([lua, kept]);
  });
});
