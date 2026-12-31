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

  it("reads plotted functions, values and regressions, and the variable each is", () => {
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
    expect(page).toEqual({ plot: "scatter", x: "xs", y: "ys", functions: ["2*x+5"], values: ["mean(xs)"], regression: "QuadReg", names: { functions: ["f1"], values: ["v1"] } });
  });

  it("reads the movable line's variable, and one list's upright line", () => {
    expect(readDataGrapher(raw({ x: "xs", y: "ys", galileo: "0", movable: { slope: "2", intercept: "1", name: "m1" } }))).toMatchObject({ movable: { m: 2, b: 1 }, names: { movable: "m1" } });
    expect(readDataGrapher(raw({ x: "xs", galileo: "1", movable: { slope: "2.5", intercept: "0", name: "m2", upright: true } }))).toMatchObject({ movable: { vx: 2.5 }, names: { movable: "m2" } });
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

  it("names what's plotted as the page's variables", () => {
    const card = dataGrapherCard({ plot: "scatter", x: "xs", y: "ys", functions: ["2*x"], values: ["mean(xs)"], movable: { m: 2, b: -1 }, names: { functions: ["f2"], values: ["v3"], movable: "m1" } }, lists());
    expect(card).toContain("<dg:Expression>f2(x) := 2*x</dg:Expression>");
    expect(card).toContain("<dg:Expression>v3 := mean(xs)</dg:Expression>");
    expect(card).toContain('<dg:PlotLine type="Movable"><dg:SymName>m1</dg:SymName><dg:LineEquation>m1(x) := 2.0*x-1.0</dg:LineEquation>');
    expect(dataGrapherCard({ plot: "dot", x: "xs", movable: { m: 0, b: 0, vx: 2.5 }, names: { movable: "m1" } }, lists())).toContain('<dg:PlotLine type="UnivarX"><dg:SymName>m1</dg:SymName><dg:LineEquation>m1 := 2.5</dg:LineEquation><dg:Slope>2.500');
  });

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

  describe("a list on the y-axis, and numbers split by categories (each checked on a real CX II CAS)", () => {
    const split = (): DataLists => ({ ...lists(), groups: (n) => (n === "cs" ? ["a", "b", "a"] : undefined) });
    const roles = (card: string) => [...card.matchAll(/role="(\w+)">(\w+)</g)].map((m) => `${m[2]} ${m[1]}`);
    const axes = (card: string) => [...card.matchAll(/<dg:WorldMin>([^<]+)<\/dg:WorldMin><dg:WorldMax>([^<]+)</g)].map((m) => [m[1], m[2]].map((v) => Number(v!.replace(/−/g, "-").replace(/E([-+]?)0*(\d)/, "e$1$2"))));

    it("gives a list alone on y its fit there", () => {
      const card = dataGrapherCard({ plot: "dot", y: "xs" }, split());
      expect(roles(card)).toEqual(["xs PrimaryNumeric"]);
      expect(axes(card)[1]).toEqual([0.7, 4.3]);
      expect(dataGrapherCard({ plot: "histogram", y: "xs" }, split())).toContain("<dg:Orientation>0</dg:Orientation>");
    });

    it("names the categories' axis a split, 0 to 1 but for a histogram's counts", () => {
      const across = dataGrapherCard({ plot: "dot", x: "xs", y: "cs" }, split());
      expect(roles(across)).toEqual(["xs PrimaryNumeric", "cs SplitNominal"]);
      expect(axes(across)).toEqual([[0.7, 4.3], [0, 1]]);
      const up = dataGrapherCard({ plot: "box", x: "cs", y: "xs" }, split());
      expect(roles(up)).toEqual(["cs SplitNominal", "xs PrimaryNumeric"]);
      expect(axes(up)).toEqual([[0, 1], [0.7, 4.3]]);
      const bands = axes(dataGrapherCard({ plot: "histogram", x: "xs", y: "cs" }, split()));
      expect(bands[1]![1]).toBeCloseTo(1.15);
    });

    it("gives a bar chart its axis of counts", () => {
      expect(axes(dataGrapherCard({ plot: "bar", x: "cs" }, split()))).toEqual([[0, 1], [0, 2.2]]);
      expect(axes(dataGrapherCard({ plot: "bar", y: "cs" }, split()))).toEqual([[0, 2.2], [0, 1]]);
    });

    it("never writes what freezes the handheld: a dot plot of numbers for categories, a histogram without its bins", () => {
      expect(dataGrapherCard({ plot: "dot", x: "cs" }, split())).toContain('galileoType="7"');
      expect(dataGrapherCard({ plot: "histogram", x: "xs", y: "cs" }, split())).toContain("<dg:BinWidth>");
    });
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

  it("gives a plot of a list from the Calculator, Notes or a program its axes, its exact values worked out", () => {
    const doc: CasDocument = {
      title: "t",
      active: 1,
      pages: [{ kind: "calculator", id: 1, problem: 1, history: [], entry: [] } as unknown as Page, stats(2, { plot: "dot", x: "la" }), stats(3, { plot: "dot", x: "cs" }), stats(4, { plot: "dot", x: "cs", y: "la" })],
    };
    const { bytes } = exportTns(doc, DEFAULT_SETTINGS, ["la:=[1/2,sqrt(4),3]", 'cs:=["a","b","a"]']);
    const cards = (decodeTns(bytes).xml.get("Problem1.xml") ?? "").split("<card ").filter((c) => c.includes("TI.DataGrapher"));
    expect(cards[0]).toContain("<dg:WorldMin>2.500000000000000E-00001</dg:WorldMin><dg:WorldMax>3.250000000000000E+00000</dg:WorldMax>");
    expect(cards[1]).toContain('role="PrimaryNominal">cs<');
    expect(cards[2]).toContain('role="SplitNominal">cs<');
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
