// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { looksOff, type Menu } from "../menus/types";
import { newPage, type DataStatsPage } from "../state/document";
import { dataContextMenu, dataMenu } from "./data-menu";
import { NO_INFO, type DataInfo } from "./plot";

const at = (m: Menu, ...labels: string[]) => labels.reduce<Menu[number] | undefined>((it, l) => (it ? it.items : m)?.find((x) => x.label.replace(/^✓ /, "") === l), undefined);
const off = (m: Menu, ...labels: string[]) => looksOff(at(m, ...labels)!);
const page = (p: Partial<DataStatsPage>) => ({ ...(newPage("datastats") as DataStatsPage), ...p });
const one: DataInfo = { ...NO_INFO, main: "x" };
const two: DataInfo = { ...NO_INFO, main: "x", two: true };

// Each case as the handheld's software showed it, with lists aa and bb in the problem.
describe("Data & Statistics menu greying", () => {
  it("with no variable on the plot, greys Plot Type, Analyze and Window/Zoom, and keeps Add X and Add Y Variable", () => {
    const m = dataMenu(page({}), NO_INFO);
    expect(off(m, "Plot Type")).toBe(true);
    expect(off(m, "Analyze")).toBe(true);
    expect(off(m, "Window/Zoom")).toBe(true);
    expect(off(m, "Plot Properties", "Connect Data Points")).toBe(true);
    expect(off(m, "Plot Properties", "Add X Variable")).toBe(false);
    expect(off(m, "Plot Properties", "Add Y Variable")).toBe(false);
  });
  it("offers each plot's own properties only on that plot", () => {
    const box = dataMenu(page({ x: "aa", plot: "box" }), one);
    expect(off(box, "Plot Properties", "Extend Box Plot Whiskers")).toBe(false);
    expect(off(box, "Plot Properties", "Histogram Properties")).toBe(true);
    expect(off(box, "Plot Properties", "Connect Data Points")).toBe(true);
    const hist = dataMenu(page({ x: "aa", plot: "histogram" }), one);
    expect(off(hist, "Plot Properties", "Histogram Properties")).toBe(false);
    expect(off(hist, "Plot Properties", "Show All Labels")).toBe(true);
  });
  it("greys the one-list plots with two lists, so a box plot never carries a regression", () => {
    const m = dataMenu(page({ x: "aa", y: "bb", plot: "scatter" }), two);
    expect(off(m, "Plot Type", "Box Plot")).toBe(true);
    expect(off(m, "Plot Type", "XY Line Plot")).toBe(false);
    expect(off(m, "Analyze", "Regression")).toBe(false);
    expect(off(m, "Plot Properties", "Add X Variable")).toBe(true);
    expect(off(dataMenu(page({ x: "aa", plot: "box" }), one), "Analyze", "Regression")).toBe(true);
  });
  it("greys Hide Text with no text on the page", () => {
    expect(off(dataMenu(page({ x: "aa" }), one), "Actions", "Hide Text")).toBe(true);
    expect(off(dataMenu(page({ x: "aa", texts: [{ text: "hi", x: 0, y: 0 }] }), one), "Actions", "Hide Text")).toBe(false);
  });
  it("splits only categories, and greys a dot chart's Analyze and Window/Zoom", () => {
    expect(off(dataMenu(page({ x: "aa" }), one), "Plot Properties", "Split Categories by Variable")).toBe(true);
    const chart = dataMenu(page({ x: "cc", plot: "dotchart" }), { ...one, xText: true, categorical: true });
    expect(off(chart, "Plot Properties", "Split Categories by Variable")).toBe(false);
    expect(off(chart, "Analyze")).toBe(true);
    expect(off(chart, "Window/Zoom")).toBe(true);
  });
  it("greys Add Y Variable for numbers up the y-axis alone, not for categories", () => {
    expect(off(dataMenu(page({ y: "aa" }), { ...NO_INFO, main: "y" }), "Plot Properties", "Add Y Variable")).toBe(true);
    expect(off(dataMenu(page({ y: "cc", plot: "dotchart" }), { ...NO_INFO, main: "y", yText: true, categorical: true }), "Plot Properties", "Add Y Variable")).toBe(false);
  });
  it("treats numbers against categories as one list split by them", () => {
    const m = dataMenu(page({ x: "cc", y: "aa", plot: "scatter" }), { ...NO_INFO, main: "y", xText: true, by: "x" });
    expect(off(m, "Plot Type", "Dot Plot")).toBe(true);
    expect(off(m, "Plot Type", "Box Plot")).toBe(false);
    expect(off(m, "Plot Properties", "Connect Data Points")).toBe(true);
    expect(off(m, "Plot Properties", "Add X Variable")).toBe(true);
    expect(off(m, "Plot Properties", "Add Y Variable")).toBe(true);
    expect(off(m, "Plot Properties", "Remove Split Variable")).toBe(false);
    expect(off(m, "Analyze", "Add Movable Line")).toBe(false);
    expect(off(m, "Analyze", "Plot Function")).toBe(true);
  });
  it("with a summary list, offers a histogram or box plot, or a bar or pie chart", () => {
    const hist = dataMenu(page({ x: "aa", ySummary: "ff", plot: "histogram" }), one);
    expect(off(hist, "Plot Type", "Dot Plot")).toBe(true);
    expect(off(hist, "Plot Type", "Normal Probability Plot")).toBe(true);
    expect(off(hist, "Plot Type", "Box Plot")).toBe(false);
    expect(off(hist, "Plot Properties", "Add X Variable")).toBe(true);
    expect(off(hist, "Plot Properties", "Force Numeric Y")).toBe(false);
    expect(off(hist, "Actions", "Select All Points")).toBe(false);
    const bar = dataMenu(page({ x: "cc", ySummary: "ff", plot: "bar" }), { ...one, xText: true, categorical: true });
    expect(off(bar, "Plot Type", "Dot Chart")).toBe(true);
    expect(off(bar, "Analyze", "Plot Value")).toBe(true);
    expect(off(bar, "Window/Zoom", "Window Settings...")).toBe(true);
    expect(off(bar, "Window/Zoom", "Zoom – Data")).toBe(false);
  });
  it("on an empty page with lists, keeps Clear All and Select All Points for the caption's points", () => {
    const m = dataMenu(page({}), NO_INFO);
    expect(off(m, "Plot Properties", "Clear All")).toBe(false);
    expect(off(m, "Actions", "Select All Points")).toBe(false);
  });
  it("gives the ctrl menu the handheld has over each plot", () => {
    const labels = (m: Menu) => m.map((x) => x.label);
    expect(labels(dataContextMenu(page({}), NO_INFO))).toEqual([
      "Add X Variable",
      "Add Y Variable",
      "Add X Variable with Summary List",
      "Add Y Variable with Summary List",
      "Set Caption",
    ]);
    expect(labels(dataContextMenu(page({ x: "aa" }), one))).toEqual(["Box Plot", "Histogram", "Normal Probability Plot", "Zoom"]);
    expect(labels(dataContextMenu(page({ x: "aa", y: "bb", plot: "scatter" }), two))).toEqual(["Zoom", "Connect Data Points"]);
    expect(labels(dataContextMenu(page({ y: "cc", plot: "dotchart" }), { ...NO_INFO, main: "y", yText: true, categorical: true }))).toEqual([
      "Bar Chart",
      "Pie Chart",
      "Sort",
    ]);
  });
  it("a pie chart can't be split, and with a summary list keeps it", () => {
    const cat = { ...one, xText: true, categorical: true };
    expect(off(dataMenu(page({ x: "cc", plot: "pie" }), cat), "Plot Properties", "Split Categories by Variable")).toBe(true);
    expect(off(dataMenu(page({ x: "cc", plot: "pie" }), cat), "Plot Properties", "Add Y Summary List")).toBe(false);
    expect(off(dataMenu(page({ x: "cc", ySummary: "ff", plot: "pie" }), cat), "Plot Properties", "Add Y Summary List")).toBe(true);
    expect(off(dataMenu(page({ x: "cc", ySummary: "ff", plot: "bar" }), cat), "Plot Properties", "Add Y Summary List")).toBe(false);
    // Window/Zoom: greyed on a plain pie, but a summary list's pie keeps Zoom – Data.
    expect(off(dataMenu(page({ x: "cc", plot: "pie" }), cat), "Window/Zoom")).toBe(true);
    expect(off(dataMenu(page({ x: "cc", ySummary: "ff", plot: "pie" }), cat), "Window/Zoom")).toBe(false);
  });
  it("a categorical chart's Sort has no tick, its bar chart's ctrl menu has a rule before Show All Labels, and a split has Hide Legend", () => {
    const cat = { ...one, xText: true, categorical: true };
    const sort = at(dataMenu(page({ x: "cc", plot: "dotchart", sort: "value" }), cat), "Actions", "Sort")!;
    expect(sort.items!.map((x) => x.label)).toEqual(["List Order", "Value Order", "Alpha Order"]);
    const bar = dataContextMenu(page({ x: "cc", plot: "bar" }), cat);
    expect(bar.map((x) => x.label)).toEqual(["Dot Chart", "Pie Chart", "Show All Labels", "Sort"]);
    expect(bar[2]!.rule).toBe(true);
    const split = dataContextMenu(page({ x: "cc", split: "gg", plot: "dotchart" }), cat).map((x) => x.label);
    expect(split).toContain("Hide Legend");
    expect(dataContextMenu(page({ x: "cc", split: "gg", hideLegend: true, plot: "dotchart" }), cat).map((x) => x.label)).toContain("Show Legend");
    expect(off(dataMenu(page({ x: "cc", split: "gg", plot: "dotchart" }), cat), "Plot Properties", "Add X Variable")).toBe(true);
  });
  it("split categories: no pie chart, no second split, no y variable, and Remove Split Variable", () => {
    const m = dataMenu(page({ x: "cc", split: "gg", plot: "dotchart" }), { ...one, xText: true, categorical: true });
    expect(off(m, "Plot Type", "Pie Chart")).toBe(true);
    expect(off(m, "Plot Type", "Bar Chart")).toBe(false);
    expect(off(m, "Plot Properties", "Split Categories by Variable")).toBe(true);
    expect(off(m, "Plot Properties", "Add Y Variable")).toBe(true);
    expect(off(m, "Plot Properties", "Remove Split Variable")).toBe(false);
  });
});

// One list: what the handheld's Analyze menu does as things are added (checked on a real CX II CAS).
describe("Data & Statistics one-list analysis", () => {
  it("a shown normal curve is what Remove takes away, Show Normal PDF becomes Hide, and it can be shaded under", () => {
    const m = dataMenu(page({ x: "aa", plot: "histogram", normalPdf: true }), one);
    expect(at(m, "Analyze")!.items![0]!.label).toBe("Hide Normal PDF");
    expect(at(m, "Actions")!.items![0]!.label).toBe("Hide Normal PDF");
    expect(at(m, "Analyze", "Hide Normal PDF")).toBeDefined();
    expect(off(m, "Analyze", "Shade Under Function")).toBe(false);
    expect(off(dataMenu(page({ x: "aa", plot: "histogram" }), one), "Analyze", "Shade Under Function")).toBe(true);
  });
  it("greys Graph Trace while tracing", () => {
    expect(off(dataMenu(page({ x: "aa", plot: "dot", trace: { target: 0, i: 0 } }), one), "Analyze", "Graph Trace")).toBe(true);
    expect(off(dataMenu(page({ x: "aa", plot: "dot" }), one), "Analyze", "Graph Trace")).toBe(false);
  });
  it("a histogram up the y-axis from a summary list takes no function or normal curve; across, it does", () => {
    const up = dataMenu(page({ y: "aa", xSummary: "ff", plot: "histogram" }), { ...NO_INFO, main: "y" });
    expect(off(up, "Analyze", "Plot Function")).toBe(true);
    expect(off(up, "Analyze", "Show Normal PDF")).toBe(true);
    const across = dataMenu(page({ x: "aa", ySummary: "ff", plot: "histogram" }), one);
    expect(off(across, "Analyze", "Plot Function")).toBe(false);
    expect(off(across, "Analyze", "Show Normal PDF")).toBe(false);
  });
  it("Equal Bin Width opens on the bins as drawn", () => {
    const m = dataMenu(page({ x: "aa", plot: "histogram" }), { ...one, bins: { width: 2, start: 5 } });
    const w = at(m, "Plot Properties", "Histogram Properties", "Bin Settings", "Equal Bin Width")!.action;
    expect(w?.kind === "wizard" && w.fields.map((f) => f.value)).toEqual(["2", "5"]);
  });
  it("a summary list's histogram greys Histogram Scale but keeps Bin Settings", () => {
    const m = dataMenu(page({ x: "aa", ySummary: "bb", plot: "histogram" }), one);
    expect(off(m, "Plot Properties", "Histogram Properties", "Histogram Scale")).toBe(true);
    expect(off(m, "Plot Properties", "Histogram Properties", "Bin Settings")).toBe(false);
  });
  it("Plot Value opens empty", () => {
    const v = at(dataMenu(page({ x: "aa", plot: "histogram" }), one), "Analyze", "Plot Value")!.action;
    expect(v?.kind === "wizard" && v.fields.map((f) => f.value)).toEqual([""]);
  });
});

// Two numeric lists (scatter and XY line plots) and what Analyze adds, as the handheld showed them.
describe("Data & Statistics two-list analysis", () => {
  const xy = (p: Partial<DataStatsPage>) => page({ x: "aa", y: "bb", plot: "scatter", ...p });
  it("connected points are an XY line plot: Scatter Plot offered, XY Line Plot greyed, Hide Connecting Lines", () => {
    for (const p of [xy({ plot: "xyline" }), xy({ connect: true })]) {
      const m = dataMenu(p, two);
      expect(off(m, "Plot Type", "Scatter Plot")).toBe(false);
      expect(off(m, "Plot Type", "XY Line Plot")).toBe(true);
      expect(at(m, "Plot Properties", "Hide Connecting Lines")).toBeDefined();
      expect(at(dataContextMenu(p, two), "Hide Connecting Lines")).toBeDefined();
    }
  });
  it("names Remove for what it takes away: the regression, the movable line, a function or a value", () => {
    expect(at(dataMenu(xy({ regression: "QuadReg" }), two), "Analyze", "Hide Quadratic")?.action).toEqual({ kind: "app", id: "dsRemove:regression" });
    expect(at(dataMenu(xy({ movable: { m: 1, b: 0 } }), two), "Actions", "Remove Movable Line")?.action).toEqual({ kind: "app", id: "dsRemove:movable" });
    expect(at(dataMenu(xy({ functions: ["x+2"] }), two), "Analyze", "Remove Plotted Function")?.action).toEqual({ kind: "app", id: "dsRemove:functions" });
    expect(at(dataMenu(xy({ values: ["5"] }), two), "Analyze", "Remove Plotted Value")?.action).toEqual({ kind: "app", id: "dsRemove:values" });
  });
  it("with a regression and the movable line, Remove names the one added last", () => {
    expect(at(dataMenu(xy({ regression: "LinRegMx", movable: { m: 1, b: 0 }, lastAdded: "movable" }), two), "Analyze", "Remove Movable Line")).toBeDefined();
    expect(at(dataMenu(xy({ regression: "LinRegMx", movable: { m: 1, b: 0 }, lastAdded: "regression" }), two), "Analyze", "Hide Linear (mx+b)")).toBeDefined();
    // A function plotted after a linear regression is what residuals are measured from: no squares to a curve.
    const fn = dataMenu(xy({ regression: "LinRegMx", functions: ["x+2"], lastAdded: "functions" }), two);
    expect(at(fn, "Analyze", "Remove Plotted Function")).toBeDefined();
    expect(off(fn, "Analyze", "Residuals", "Show Residual Squares")).toBe(true);
    expect(off(fn, "Analyze", "Residuals", "Show Residual Plot")).toBe(false);
  });
  it("a locked movable line offers to unlock its intercept", () => {
    expect(off(dataMenu(xy({}), two), "Analyze", "Lock Intercept at Zero")).toBe(true);
    expect(off(dataMenu(xy({ movable: { m: 1, b: 2 } }), two), "Analyze", "Lock Intercept at Zero")).toBe(false);
    expect(at(dataMenu(xy({ movable: { m: 1, b: 0, lock: true } }), two), "Analyze", "Unlock Movable Line Intercept")).toBeDefined();
  });
  it("residuals: squares only to a line, Show becomes Hide, and the residual plot greys Add Y Variable", () => {
    expect(off(dataMenu(xy({}), two), "Analyze", "Residuals", "Show Residual Plot")).toBe(true);
    expect(off(dataMenu(xy({ regression: "QuadReg" }), two), "Analyze", "Residuals", "Show Residual Squares")).toBe(true);
    expect(off(dataMenu(xy({ functions: ["x+2"] }), two), "Analyze", "Residuals", "Show Residual Squares")).toBe(true);
    expect(off(dataMenu(xy({ functions: ["x+2"] }), two), "Analyze", "Residuals", "Show Residual Plot")).toBe(false);
    const on = dataMenu(xy({ regression: "LinRegMx", residualSquares: true, residualPlot: true }), two);
    expect(at(on, "Analyze", "Residuals", "Hide Residual Squares")).toBeDefined();
    expect(at(on, "Analyze", "Residuals", "Hide Residual Plot")).toBeDefined();
    expect(off(on, "Plot Properties", "Add Y Variable")).toBe(true);
    expect(off(dataMenu(xy({ regression: "LinRegMx", residualSquares: true }), two), "Plot Properties", "Add Y Variable")).toBe(false);
  });
  it("a regression shown reads Hide in Regression and lets it be shaded under", () => {
    const m = dataMenu(xy({ regression: "LinRegMx" }), two);
    expect(at(m, "Analyze", "Regression", "Hide Linear (mx+b)")).toBeDefined();
    expect(at(m, "Analyze", "Regression", "Show Linear (a+bx)")).toBeDefined();
    expect(off(m, "Analyze", "Shade Under Function")).toBe(false);
    expect(off(dataMenu(xy({ movable: { m: 1, b: 0 } }), two), "Analyze", "Shade Under Function")).toBe(true);
  });
});

// The ctrl menu is for what the pointer is over (each checked on a real CX II CAS).
describe("Data & Statistics ctrl menu by pointer", () => {
  const labels = (m: Menu) => m.map((x) => x.label);
  const xy = (p: Partial<DataStatsPage> = {}) => page({ x: "aa", y: "bb", plot: "scatter", ...p });
  it("adds Color over a point or a bar, not over blank paper", () => {
    expect(labels(dataContextMenu(page({ x: "aa" }), one, [], false, { at: "point" }))).toEqual(["Box Plot", "Histogram", "Normal Probability Plot", "Zoom", "Color"]);
    expect(labels(dataContextMenu(xy(), two, [], false, { at: "point" }))).toEqual(["Zoom", "Connect Data Points", "Color"]);
    expect(labels(dataContextMenu(page({ x: "aa", plot: "box" }), one, [], false, { at: "empty" }))).toEqual(["Dot Plot", "Histogram", "Normal Probability Plot", "Extend Box Plot Whiskers", "Zoom"]);
    // With no pointer on the page, selected points count as under it.
    expect(labels(dataContextMenu(page({ x: "aa", selected: [0] }), one))).toContain("Color");
  });
  it("gives a histogram its Scale (the other two) and Bin Settings", () => {
    const m = dataContextMenu(page({ x: "aa", plot: "histogram" }), one, [], false, { at: "point" });
    expect(labels(m)).toEqual(["Dot Plot", "Box Plot", "Normal Probability Plot", "Scale", "Bin Settings", "Zoom", "Color"]);
    expect(labels(at(m, "Scale")!.items!)).toEqual(["Percent", "Density"]);
    expect(labels(at(m, "Bin Settings")!.items!)).toEqual(["Equal Bin Width", "Variable Bin Width"]);
  });
  it("over an axis, offers its variable's items", () => {
    expect(labels(dataContextMenu(page({ x: "aa" }), one, [], false, { at: "axis", axis: "x" }))).toEqual(["Force Categorical X", "Add X Variable", "Remove X Variable", "Zoom"]);
    expect(labels(dataContextMenu(page({ x: "aa" }), one, [], false, { at: "axis", axis: "y" }))).toEqual(["Add Variable", "Add Y Summary List"]);
    expect(labels(dataContextMenu(page({ x: "aa", plot: "histogram" }), one, [], false, { at: "axis", axis: "y" }))).toEqual(["Add Variable", "Add Y Summary List", "Zoom"]);
    expect(labels(dataContextMenu(xy(), two, [], false, { at: "axis", axis: "x" }))).toEqual(["Force Categorical X", "Remove X Variable", "Zoom"]);
    expect(labels(dataContextMenu(xy(), two, [], false, { at: "axis", axis: "y" }))).toEqual(["Add Y Variable", "Force Categorical Y", "Remove Y Variable", "Zoom"]);
  });
  it("over a line Analyze added, takes that one away and works with it", () => {
    const p = xy({ movable: { m: 1, b: 0 }, regression: "LinRegMx", functions: ["3", "x"], values: ["5.5"] });
    expect(labels(dataContextMenu(p, two, [], false, { at: "movable" }))).toEqual(["Remove Movable Line", "Show Residual Squares", "Show Residual Plot", "Graph Trace", "Color"]);
    expect(labels(dataContextMenu(p, two, [], false, { at: "regression" }))).toEqual(["Remove Regression", "Shade Under Function", "Show Residual Plot", "Graph Trace", "Color"]);
    const fn = dataContextMenu(p, two, [], false, { at: "function", i: 1 });
    expect(labels(fn)).toEqual(["Remove Plotted Function", "Shade Under Function", "Show Residual Plot", "Graph Trace", "Color"]);
    expect(fn[0]!.action).toEqual({ kind: "app", id: "dsRemove:functions:1" });
    expect(at(fn, "Show Residual Plot")!.action).toEqual({ kind: "app", id: "dsResidPlot:functions" });
    expect(dataContextMenu(p, two, [], false, { at: "value", i: 0 })).toEqual([{ label: "Remove Plotted Value", action: { kind: "app", id: "dsRemove:values:0" } }]);
  });
});
