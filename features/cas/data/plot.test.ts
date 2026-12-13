// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  autoBins,
  axisMarks,
  plotMargins,
  boxPlot,
  categoryCounts,
  columnOrder,
  paleOf,
  replacedAxis,
  categoryWindow,
  dotStacks,
  edgeBars,
  effectivePlot,
  equationFn,
  expandSummary,
  fitWindow,
  forceValues,
  fiveNumber,
  histogram,
  histogramBars,
  histogramWindowX,
  invNorm,
  layoutOf,
  logicalPage,
  normalCurve,
  parseValues,
  pieSlices,
  splitCounts,
  residuals,
  splitGroups,
  swapWindow,
  ticks,
  yAxisTitle,
} from "./plot";
import { equationLabel, labelNumber, residualSource } from "./plot";

describe("data & statistics numbers", () => {
  it("five-number summary as the handheld works it out", () => {
    expect(fiveNumber([1, 2, 3, 4, 5, 6, 7])).toEqual({ min: 1, q1: 2, median: 4, q3: 6, max: 7 });
    expect(fiveNumber([1, 2, 3, 4, 5, 6])).toEqual({ min: 1, q1: 2, median: 3.5, q3: 5, max: 6 });
  });
  it("box plot outliers beyond 1.5 IQR, none when extended", () => {
    const b = boxPlot([1, 2, 3, 4, 5, 6, 40]);
    expect(b.outliers).toEqual([40]);
    expect(b.hi).toBe(6);
    expect(boxPlot([1, 2, 3, 4, 5, 6, 40], true).outliers).toEqual([]);
  });
  it("bins and counts", () => {
    const xs = [1, 2, 2, 3, 9, 10];
    const bins = autoBins(xs);
    expect(bins.width).toBeGreaterThan(0);
    expect(histogram(xs, bins).reduce((n, b) => n + b.n, 0)).toBe(6);
  });
  it("dot stacks, normal scores, ticks, regression equations", () => {
    expect(dotStacks([3, 3, 4, 3])).toEqual([[3, 1], [3, 2], [4, 1], [3, 3]]);
    expect(invNorm(0.975)).toBeCloseTo(1.959964, 5);
    expect(ticks(0, 10)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(equationFn("2*x+1")(3)).toBe(7);
    expect(equationFn("1.5+2*ln(x)")(Math.E)).toBeCloseTo(3.5);
    expect(equationFn("alert(1)")(1)).toBeNaN();
  });
  it("sinusoidal and logistic equations, whatever the signs", () => {
    expect(equationFn("2*sin(0.5*x+-1)+3")(2)).toBeCloseTo(3);
    expect(equationFn("10/(1+4*ℯ^(-0.5*x))")(0)).toBeCloseTo(2);
    // A negative b makes "--" in the logistic equation.
    expect(equationFn("10/(1+4*ℯ^(--0.5*x))")(0)).toBeCloseTo(2);
    expect(equationFn("10/(1+4*ℯ^(--0.5*x))")(2)).toBeCloseTo(10 / (1 + 4 * Math.E));
    expect(equationFn("1e-7*x+2")(1)).toBeCloseTo(2);
  });
  it("residuals from a curve", () => {
    expect(residuals([[1, 3], [2, 4], [3, 8]], (x) => 2 * x)).toEqual([[1, 1], [2, 0], [3, 2]]);
    expect(residuals([[0, 1]], () => NaN)).toEqual([]);
  });
});

// The handheld's automatic bins and window, list by list (checked on a real CX II CAS): width, alignment, XMin, XMax.
describe("histogram bins and window", () => {
  const cases: [number[], number, number, number, number][] = [
    [[0, 100], 10, 0, -5, 125],
    [Array.from({ length: 20 }, (_, i) => i + 1), 1, 0, 0.5, 22.5],
    [[0, 3.7], 0.2, 0, -0.1, 4.1],
    [[-3.5, 0.25, 2, 2, 6.75, 10, 41], 2, -5.5, -5, 45],
    [[0, 1000], 100, 0, -50, 1250],
    [[0, 0.37], 0.02, 0, -0.01, 0.41],
    [[5, 6, 6, 7, 7, 7, 8, 8, 9, 30], 2, 3, 3, 33],
    [[5, 30], 2, 3, 3, 33],
    [[0, 25], 2, 0, -1, 29],
    [[1, 25], 2, 0, -1, 29],
    [[1, 26], 2, 0, -1, 31],
    [[1, 24], 2, 0, -1, 29],
    [[3, 27], 2, 1, 1, 31],
    [[5, 29], 2, 3, 3, 33],
    [[0.5, 25.5], 2, 0, -1, 29],
    [[-3, 21], 2, -5, -5, 25],
    [[1, 51], 5, 0, -2.5, 62.5],
    [[1.3, 4.4], 0.2, 1.1, 1.1, 4.7],
    [[1, 2, 4, 7, 8, 8, 9, 12], 1, 0, 0.5, 14.5],
    [[0, 10], 1, -1, -0.5, 12.5],
    [[0, 15], 1, -1, -0.5, 17.5],
    [[0, 9], 1, -1, -0.5, 11.5],
    [[0, 2], 1, -1, -0.5, 4.5],
    [[0, 10.5], 1, 0, -0.5, 12.5],
    [[-17, -2], 1, -18, -17.5, 0.5],
    [[1, 2, 3], 1, 0, 0.5, 5.5],
    [[1, 2, 3, 1, 2, 3], 1, 0, 0.5, 5.5],
    [[10, 11, 12, 13, 14, 15], 1, 9, 9.5, 17.5],
    [[1, 2, 3.5], 0.2, 0.8, 0.9, 3.9],
    [[0.5, 0.5, 1, 1.5, 2.5], 0.2, 0.3, 0.3, 2.9],
    [[3, 3, 3], 1, 2.5, 1.5, 4.5],
    [[30, 30], 1, 29.5, 28.5, 31.5],
    [[0, 0], 1, -0.5, -1.5, 1.5],
    [[2.5, 2.5], 10, -2.5, -15, 15],
    [[0.25, 0.25], 10, -4.75, -15, 15],
    [[7.5, 7.5], 10, 2.5, -5, 25],
    [[-2.5, -2.5], 10, -7.5, -15, 15],
  ];
  it.each(cases)("%j: width %d, alignment %d, x %d…%d", (xs, width, start, xmin, xmax) => {
    const bins = autoBins(xs);
    expect(bins).toEqual({ width, start });
    expect(histogramWindowX(xs, bins)).toEqual([xmin, xmax]);
  });
  it("keeps the automatic x range for the student's own bins", () => {
    const w = fitWindow({ kind: "datastats", id: 1, plot: "histogram", bins: { width: 3, start: 0.5 } }, [1, 26], []);
    expect([w.xmin, w.xmax, w.ymax]).toEqual([-1, 31, 1.15]);
  });
  it("tops the window at the tallest bar and 15% more", () => {
    expect(fitWindow({ kind: "datastats", id: 1, plot: "histogram" }, [5, 6, 6, 7, 7, 7, 8, 8, 9, 30], []).ymax).toBeCloseTo(5.75);
  });
});

describe("histogram scale", () => {
  const xs = [1, 2, 2, 3, 3, 3, 4, 4, 4, 4];
  const bins = { width: 1, start: 0.5 };
  it("counts, percents and densities", () => {
    expect(histogramBars(xs, bins).map((b) => b.h)).toEqual([1, 2, 3, 4]);
    expect(histogramBars(xs, bins, "percent").map((b) => b.h)).toEqual([10, 20, 30, 40]);
    const wide = { width: 2, start: 0.5 };
    const d = histogramBars(xs, wide, "density");
    expect(d.reduce((a, b) => a + b.h * wide.width, 0)).toBeCloseTo(1);
  });
  it("names the y-axis as the handheld does", () => {
    expect(yAxisTitle({ plot: "histogram" })).toBe("Frequency");
    expect(yAxisTitle({ plot: "histogram", histScale: "percent" })).toBe("Percent");
    expect(yAxisTitle({ plot: "histogram", histScale: "density" })).toBe("Density");
    expect(yAxisTitle({ plot: "normprob" })).toBe("z-Quantile");
    expect(yAxisTitle({ plot: "dot" })).toBeUndefined();
    expect(yAxisTitle({ plot: "box" })).toBeUndefined();
  });
  it("fits the window to the scaled bars and scales the normal curve with them", () => {
    const page = { kind: "datastats", id: 1, plot: "histogram", bins } as const;
    expect(fitWindow(page, xs, []).ymax).toBeCloseTo(4 * 1.15);
    expect(fitWindow({ ...page, histScale: "percent" }, xs, []).ymax).toBeCloseTo(40 * 1.15);
    const win = fitWindow(page, xs, []);
    expect(win.xmin).toBeLessThanOrEqual(0.5);
    expect(win.xmax).toBeGreaterThanOrEqual(4.5);
    expect(normalCurve(0, 0, 1, 10, 2, "count")).toBeCloseTo(normalCurve(0, 0, 1, 10, 2, "density") * 20);
    expect(normalCurve(0, 0, 1, 10, 2, "percent")).toBeCloseTo(normalCurve(0, 0, 1, 10, 2, "density") * 200);
  });

  it("reads a list of text as categories, and numbers as numbers", () => {
    expect(parseValues("[1.0,2.5,-3]")).toEqual({ nums: [1, 2.5, -3] });
    expect(parseValues('["red","blue, green",2.0,undef]')).toEqual({ nums: [], cats: ["red", "blue, green", "2", ""], text: [true, true, false, false] });
    expect(parseValues("")).toEqual({ nums: [] });
  });
  it("counts categories in list, value or A–Z order, with a summary list's totals", () => {
    const cats = ["b", "a", "b", "", "c", "b", "a"];
    expect(categoryCounts(cats)).toEqual([
      { name: "b", n: 3 },
      { name: "a", n: 2 },
      { name: "c", n: 1 },
    ]);
    expect(categoryCounts(cats, undefined, "alpha").map((c) => c.name)).toEqual(["a", "b", "c"]);
    expect(categoryCounts(["x", "y", "x"], [2, 5, 1], "value")).toEqual([
      { name: "y", n: 5 },
      { name: "x", n: 3 },
    ]);
  });
  it("pie slices share the circle, clockwise from three o'clock", () => {
    const s = pieSlices([
      { name: "a", n: 1 },
      { name: "b", n: 3 },
    ]);
    expect(s[0]!.share).toBe(0.25);
    expect(s[0]!.from).toBeCloseTo(0);
    expect(s[1]!.to).toBeCloseTo(2 * Math.PI);
  });
  it("counts each category in each of a split list's groups, the groups A–Z", () => {
    const s = splitCounts(["a", "b", "a", "c", "b", "a", "a", "c"], ["m", "f", "m", "f", "f", "m", "m", "f"]);
    expect(s.groups).toEqual(["f", "m"]);
    expect([s.n("a", "f"), s.n("a", "m"), s.n("b", "f"), s.n("c", "m")]).toEqual([0, 4, 2, 0]);
    expect(splitCounts(["a", "a"], ["x", "y"], [3, 2]).n("a", "x")).toBe(3);
  });
  it("repeats values by a summary list of whole numbers", () => {
    expect(expandSummary([1, 2, 3], [2, 0, 1])).toEqual([1, 1, 3]);
    expect(expandSummary([1, 2], [1.5, 1])).toBeNull();
  });
  it("falls back to a plot that suits the data", () => {
    expect(effectivePlot({ plot: "dot" }, true)).toBe("dotchart");
    expect(effectivePlot({ plot: "histogram", ySummary: "f" }, true)).toBe("bar");
    expect(effectivePlot({ plot: "pie" }, true)).toBe("pie");
    expect(effectivePlot({ plot: "pie" }, false)).toBe("dot");
    expect(effectivePlot({ plot: "bar", ySummary: "f" }, false)).toBe("histogram");
    expect(effectivePlot({ plot: "box" }, false)).toBe("box");
  });
  it("a bar chart's window has a column for each category", () => {
    const w = categoryWindow([{ n: 4 }, { n: 10 }], "bar");
    expect([w.xmin, w.xmax, w.ymin]).toEqual([-0.5, 1.5, 0]);
    // A tenth above the tallest bar, as the handheld scales it.
    expect(w.ymax).toBeCloseTo(11);
    expect(yAxisTitle({ plot: "bar" })).toBe("Frequency");
  });
  it("a summary list's bar chart takes in 0 and its totals, a tenth either side", () => {
    const w = categoryWindow([{ n: 8 }, { n: 3 }, { n: 2 }], "bar", true);
    expect(w.ymin).toBeCloseTo(-0.8);
    expect(w.ymax).toBeCloseTo(8.8);
    expect(categoryWindow([{ n: -2 }, { n: 3 }], "bar", true).ymin).toBeCloseTo(-2.5);
  });

  it("forces text numeric, and numbers categorical", () => {
    expect(forceValues({ nums: [], cats: ["12", "−3", "", "a"] }, "num").nums).toEqual([12, -3, NaN, NaN]);
    // Text that reads as a number is still text: Force Numeric leaves it out.
    expect(forceValues(parseValues('["3","1",2]'), "num").nums).toEqual([NaN, NaN, 2]);
    expect(forceValues({ nums: [1, 2.5, NaN] }, "cat").cats).toEqual(["1", "2.5", ""]);
    expect(forceValues({ nums: [1] })).toEqual({ nums: [1] });
  });
  it("plots x along, y up, and numbers against categories split by them", () => {
    const n = { nums: [1] };
    const c = { nums: [], cats: ["a"] };
    expect(layoutOf(null, null)).toBeNull();
    expect(layoutOf(n, null)).toEqual({ main: "x", two: false });
    expect(layoutOf(null, c)).toEqual({ main: "y", two: false });
    expect(layoutOf(n, n)).toEqual({ main: "x", two: true });
    // Numbers against categories: the numbers' plot, split by the categories' axis.
    expect(layoutOf(c, n)).toEqual({ main: "y", two: false, by: "x" });
    expect(layoutOf(n, c)).toEqual({ main: "x", two: false, by: "y" });
    expect(layoutOf(c, c)).toBe("bothCat");
  });
  it("sees a list up the y-axis with its x summary list as the plot's own", () => {
    const p = { kind: "datastats", id: 1, plot: "histogram", y: "h", xSummary: "f" } as const;
    expect(logicalPage(p, { main: "y", two: false })).toEqual({ plot: "histogram", y: undefined, ySummary: "f" });
    expect(swapWindow({ xmin: 0, xmax: 1, ymin: 2, ymax: 3, xscl: 1, yscl: 1 })).toMatchObject({ xmin: 2, xmax: 3, ymin: 0, ymax: 1 });
  });
  it("counts values between variable bin boundaries, the last bin taking its right edge", () => {
    const bars = edgeBars([0, 5, 10, 12, 30, 50, 60], [50, 0, 10, 50], "count");
    expect(bars.map((b) => [b.from, b.to, b.n])).toEqual([
      [0, 10, 2],
      [10, 50, 4],
    ]);
    expect(edgeBars([1, 2, 3, 4], [0, 2, 4], "density").map((b) => b.h)).toEqual([0.125, 0.375]);
  });
  it("splits values by category, in alpha order", () => {
    expect(splitGroups([1, 2, 3, NaN, 5], ["m", "f", "m", "f", ""])).toEqual([
      { name: "f", values: [2] },
      { name: "m", values: [1, 3] },
    ]);
  });
  it("runs a chart's categories top to bottom up the y-axis, but not a pie's", () => {
    expect(columnOrder(["a", "b", "c"], true, "dotchart")).toEqual(["c", "b", "a"]);
    expect(columnOrder(["a", "b", "c"], true, "pie")).toEqual(["a", "b", "c"]);
    expect(columnOrder(["a", "b", "c"], false, "bar")).toEqual(["a", "b", "c"]);
  });
  it("a categorical list added on the other axis empties the one that was there", () => {
    expect(replacedAxis({ x: "cs" }, { x: "cs", y: "gs" })).toBe("x");
    expect(replacedAxis({ y: "cs" }, { x: "gs", y: "cs" })).toBe("y");
    expect(replacedAxis({ x: "cs", y: "gs" }, { x: "cs", y: "gs" })).toBe(null);
  });
  it("pales a colour four fifths of the way to white, as a selected bar is filled", () => {
    expect(paleOf("#1892ff")).toBe("#d1e9ff");
    expect(paleOf("#008200")).toBe("#cce6cc");
    expect(paleOf("red", "#eeeeee")).toBe("#eeeeee");
  });
  it("puts categories in alpha order by their text, digits and all", () => {
    expect(categoryCounts(["1", "2", "4", "12", "2"], undefined, "alpha").map((c) => c.name)).toEqual(["1", "12", "2", "4"]);
    expect(categoryCounts(["3", "1", "2", "2", "3"]).map((c) => c.name)).toEqual(["3", "1", "2"]);
  });
});

// What Analyze writes on a scatter plot, as the handheld writes it.
describe("Analyze labels", () => {
  it("writes numbers as Float 6, small ones to six places, a whole one with its point", () => {
    expect(labelNumber(1.1098339719029373)).toBe("1.10983");
    expect(labelNumber(0.005495680437943484)).toBe("0.005496");
    expect(labelNumber(5)).toBe("5.");
    expect(labelNumber(6.31928, "Float2")).toBe("6.3");
  });
  it("writes a regression's equation with a negative coefficient after its plus, and powers raised", () => {
    expect(equationLabel("1.1098339719029373*x+2.049808429118775")).toBe("y = 1.10983·x+2.04981");
    expect(equationLabel("-0.009294568648361838*x^3+0.19458303030761992*x^2+-0.011723484777243094*x+3.4387762407727798")).toBe(
      "y = −0.009295·x³+0.194583·x²+−0.011723·x+3.43878",
    );
    expect(equationLabel("2.939978894575808*x^(0.6309009803183264)")).toBe("y = 2.93998·x^(0.630901)");
  });
  it("measures residuals from what was added last, else the regression, the movable line, a function", () => {
    expect(residualSource({ regression: "LinRegMx", movable: { m: 1, b: 0 } })).toBe("regression");
    expect(residualSource({ regression: "LinRegMx", movable: { m: 1, b: 0 }, lastAdded: "movable" })).toBe("movable");
    expect(residualSource({ functions: ["x"], lastAdded: "values" })).toBe("functions");
    expect(residualSource({ movable: { m: 0, b: 0, vx: 3 } })).toBe(null);
  });
});

describe("axis ticks", () => {
  // A number's ink in the handheld's pixels: digits 8, a point 4, a minus 8, less a pixel.
  const labelWidth = (s: string) => [...s].reduce((n, c) => n + (c === "." ? 4 : c === "%" ? 12 : 8), -1);
  const numbered = (m: { at: number; label?: string }[]) => m.filter((t) => t.label).map((t) => t.label);
  const at = (m: { at: number }[]) => m.map((t) => t.at);

  it("numbers every tick when there's room across, with the step's decimals", () => {
    // A scatter plot's x-axis of 1…5 (checked on a real CX II CAS).
    const m = axisMarks(0.6, 5.4, 265, { vertical: false, labelWidth });
    expect(at(m)).toEqual([1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]);
    expect(numbered(m)).toEqual(["1.0", "1.5", "2.0", "2.5", "3.0", "3.5", "4.0", "4.5", "5.0"]);
  });

  it("numbers every other tick when the numbers would touch, from the first", () => {
    // A dot plot of 1…7 along x: numbers at 0.5, 1.5 …, bare ticks between.
    const m = axisMarks(0.4, 7.6, 299, { vertical: false, labelWidth });
    expect(at(m)[0]).toBe(0.5);
    expect(at(m).at(-1)).toBe(7.5);
    expect(numbered(m)).toEqual(["0.5", "1.5", "2.5", "3.5", "4.5", "5.5", "6.5", "7.5"]);
  });

  it("numbers the middle tick of each run up the side", () => {
    expect(numbered(axisMarks(0.6, 5.4, 170, { vertical: true, labelWidth }))).toEqual(["1.5", "3.0", "4.5"]);
    expect(numbered(axisMarks(0.4, 7.6, 192, { vertical: true, labelWidth }))).toEqual(["1.0", "2.5", "4.0", "5.5", "7.0"]);
  });

  it("counts the numbered ticks from 0 when 0 is in view", () => {
    const m = axisMarks(-3.8, 5.8, 170, { vertical: true, labelWidth });
    expect(at(m)).toEqual([-3, -2, -1, 0, 1, 2, 3, 4, 5]);
    expect(numbered(m)).toEqual(["−3", "0", "3"]);
    expect(numbered(axisMarks(-2.4, 2.4, 265, { vertical: false, labelWidth }))).toEqual(["−2.0", "−1.0", "0.0", "1.0", "2.0"]);
  });

  it("steps a histogram's axis by whole bins and its counts by whole numbers", () => {
    expect(numbered(axisMarks(0.5, 9.5, 278, { vertical: false, labelWidth, step: 1 }))).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    expect(numbered(axisMarks(0, 3.45, 265, { vertical: false, labelWidth, step: "whole" }))).toEqual(["0", "1", "2", "3"]);
    // A split histogram's band: 0, 1, 2 up its side.
    expect(numbered(axisMarks(0, 2.3, 85, { vertical: true, labelWidth, step: "whole" }))).toEqual(["0", "1", "2"]);
  });

  it("writes a percent scale with its sign", () => {
    const m = axisMarks(0, 46, 85, { vertical: true, labelWidth, suffix: "%" });
    expect(at(m)).toEqual([0, 10, 20, 30, 40]);
    expect(numbered(m)).toEqual(["0%", "20%", "40%"]);
  });

  it("lays out the room for the numbers and names round the plot", () => {
    expect(plotMargins({ leftLabels: null, bottomLabels: true })).toEqual({ left: 21, bottom: 43 });
    expect(plotMargins({ leftLabels: 19, bottomLabels: true })).toEqual({ left: 54, bottom: 43 });
    expect(plotMargins({ leftLabels: 7, bandNames: true, bottomLabels: true })).toEqual({ left: 63, bottom: 43 });
    expect(plotMargins({ leftLabels: 19, bottomLabels: false })).toEqual({ left: 54, bottom: 21 });
  });
});

describe("axis ticks up the side of the counts", () => {
  const labelWidth = (s: string) => s.length * 8;
  const numbered = (m: { at: number; label?: string }[]) => m.filter((t) => t.label).map((t) => t.label);
  it("numbers no more than three ticks (checked on a real CX II CAS)", () => {
    // A histogram's frequencies to 3.45 and a bar chart's to 5.5.
    expect(numbered(axisMarks(0, 3.45, 170, { vertical: true, labelWidth, step: "whole", maxLabels: 3 }))).toEqual(["0", "2"]);
    expect(numbered(axisMarks(0, 5.5, 170, { vertical: true, labelWidth, step: "whole", maxLabels: 3 }))).toEqual(["0", "2", "4"]);
    expect(numbered(axisMarks(0, 2.3, 85, { vertical: true, labelWidth, step: "whole", maxLabels: 3 }))).toEqual(["0", "1", "2"]);
  });
});
