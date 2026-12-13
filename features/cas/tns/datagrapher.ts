// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * TI's Data & Statistics card (TI.DataGrapher) and Axiom's Data & Statistics
 * page, both ways. import.ts reads the card's fields into a RawDataGrapher
 * (it has the DOM); everything here is plain data, so it's tested on its own.
 *
 * What the card holds, as a real CX II CAS writes it:
 *   XAttr, YAttr            the lists on each axis, by name
 *   PlotType galileoType    0 scatter (xy-line when LineBetweenPoints is 1), 1 dot plot,
 *                           2 histogram, 3 box plot, 5 nothing plotted yet, 6 normal
 *                           probability, 7 dot chart, 8 bar chart, 9 pie chart
 *   Caption                 the list scattered over an empty page
 *   WhiskerType             0 extended whiskers, 1 the usual (outliers shown)
 *   Histogram               BinWidth and BinAlignment (Equal Bin Width's two fields)
 *   PlotLine type=Movable   the movable line: Slope, Intercept, LockIntercept
 *   PlotElement             a plotted function (UserFunction, "f1(x) := …"), a plotted
 *                           value (UserValue, "v1 := …") or a regression (RegressionFunction,
 *                           "LinRegMx  xs,ys")
 */
import type { DataPlot, DataStatsPage } from "../state/document";
import { fitWindow } from "../data/plot";

/** A PlotElement: its FunctionType's name and its Expression. */
export type RawPlotElement = { type: string; expression: string };

export type RawDataGrapher = {
  x?: string;
  y?: string;
  /** PlotType's galileoType. */
  galileo?: string;
  lineBetween?: string;
  caption?: string;
  whisker?: string;
  binWidth?: string;
  binAlignment?: string;
  /** ShowMoveableLine was 1: the movable line's Slope, Intercept and LockIntercept. */
  movable?: { slope: string; intercept: string; lock?: string };
  elements: RawPlotElement[];
};

/** The page's fields read from a card (everything but kind, id and problem). */
export type DataGrapherFields = Omit<DataStatsPage, "kind" | "id" | "problem">;

const PLOTS: Record<string, DataPlot> = { "1": "dot", "2": "histogram", "3": "box", "6": "normprob", "7": "dotchart", "8": "bar", "9": "pie" };

/** The regressions Analyze ▸ Regression shows, by the command TI writes. */
const REGRESSIONS = new Set(["LinRegMx", "LinRegBx", "MedMed", "QuadReg", "CubicReg", "QuartReg", "PowerReg", "ExpReg", "LnReg", "SinReg", "Logistic", "LogisticD"]);

/** TI's numbers ("2.000000000000000E+00000") as plain ones, float noise rounded off. */
function num(s: string | undefined): number | undefined {
  if (s === undefined || s.trim() === "") return undefined;
  const v = Number(s.trim().replace(/−/g, "-"));
  return Number.isFinite(v) ? Number(v.toPrecision(12)) : undefined;
}

export function readDataGrapher(raw: RawDataGrapher): DataGrapherFields {
  const x = raw.x?.trim() || undefined;
  const y = raw.y?.trim() || undefined;
  let plot: DataPlot = PLOTS[raw.galileo ?? ""] ?? (x && y ? "scatter" : "dot");
  if (raw.galileo === "0") plot = raw.lineBetween === "1" ? "xyline" : "scatter";
  const out: DataGrapherFields = { plot, ...(x ? { x } : {}), ...(y ? { y } : {}) };
  const caption = raw.caption?.trim();
  if (caption) out.caption = caption;
  // A page with no variable and no caption shows "Caption: <none>", even once the problem has lists
  // (checked on a real CX II CAS), so it doesn't take the problem's first list as a new page does.
  else if (!x && !y) out.caption = "";
  if (plot === "box" && raw.whisker === "0") out.extendWhiskers = true;
  const width = num(raw.binWidth);
  if (plot === "histogram" && width && width > 0) out.bins = { width, start: num(raw.binAlignment) ?? 0 };
  if (raw.movable) {
    const m = num(raw.movable.slope);
    const b = num(raw.movable.intercept);
    if (m !== undefined && b !== undefined) out.movable = { m, b, ...(raw.movable.lock === "1" ? { lock: true } : {}) };
  }
  for (const e of raw.elements) {
    const expr = e.expression.trim();
    if (e.type === "UserFunction") {
      // "f1(x) := 2*x+5": the page keeps the expression; f1 itself comes across with the problem's variables.
      const body = expr.replace(/^[^:=]*\(\s*\w+\s*\)\s*:=\s*/, "");
      if (body) (out.functions ??= []).push(body);
    } else if (e.type === "UserValue") {
      const body = expr.replace(/^\s*\w+\s*:=\s*/, "");
      if (body) (out.values ??= []).push(body);
    } else if (e.type === "RegressionFunction") {
      const cmd = /^\s*(\w+)/.exec(expr)?.[1];
      if (cmd && REGRESSIONS.has(cmd)) out.regression = cmd;
    }
  }
  return out;
}

// ---- Writing a page made or edited here

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** galileoType, the PlotType text and PlotType2 for each plot, as a real CX II CAS writes them. */
const PLOT_CODES: Record<DataPlot, [galileo: number, text: number, second: number]> = {
  scatter: [0, 0, 0],
  xyline: [0, 0, 0],
  dot: [1, 1, 1],
  histogram: [2, 2, 2],
  box: [3, 3, 3],
  normprob: [6, 1, 6],
  dotchart: [7, 1, 1],
  bar: [8, 1, 1],
  pie: [9, 1, 1],
};

/** What the writer needs from the page's problem. */
export type DataLists = {
  /** Whether a list holds text, so its axis gets the role TI gives a list of categories. */
  categorical: (name: string) => boolean;
  /** A numeric list's values, for the window. */
  numbers: (name: string) => number[] | undefined;
  /** A name the problem doesn't use yet: `fresh("v")` gives v1, v2 … */
  fresh: (base: string) => string;
};

/**
 * Each regression's FunctionSubType (its number and name), as a real CX II CAS
 * writes it. The handheld fits a regression by this, not by its Expression: a
 * card without one shows the regression when it opens but drops it the next
 * time the handheld saves (checked on a real CX II CAS).
 */
const REGRESSION_SUBTYPES: Record<string, [number, string]> = {
  LinRegMx: [1, "LeastSquares_mx"],
  LinRegBx: [2, "LeastSquares_bx"],
  MedMed: [3, "Median-Median"],
  QuadReg: [4, "Quadratic"],
  CubicReg: [5, "Cubic"],
  QuartReg: [6, "Quartic"],
  PowerReg: [7, "Power"],
  ExpReg: [8, "Exponential"],
  LnReg: [9, "Logarithmic"],
  SinReg: [10, "Sinusoidal"],
  LogisticD: [11, "Logistic"],
  Logistic: [12, "Logistic_d0"],
};

/** A number in the card's own form, as TI reads it back ("2.000000000000000E+00000"). */
const tiNum = (v: number) => {
  const [m, e] = v.toExponential(15).split("e");
  const exp = Number(e);
  return `${m}E${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(5, "0")}`;
};

/**
 * A Data & Statistics page as TI's card, for a page made here or edited since
 * it was opened. `categorical` says which lists hold text, so each axis gets
 * the role TI gives a list of categories; `numbers` gives a numeric list's
 * values. The window goes in the axes: the handheld doesn't fit a numeric
 * plot to its data when it opens the page, it shows the window the card
 * holds (checked on a real CX II CAS), so it's the page's own, else the one
 * that fits the data.
 */
export function dataGrapherCard(p: DataGrapherFields, lists: DataLists): string {
  const categorical = lists.categorical;
  const [galileo, text, second] = PLOT_CODES[p.plot] ?? PLOT_CODES.dot;
  const names = [...new Set([p.x, p.y, p.caption].filter((n): n is string => Boolean(n)))];
  const attr = (name: string) => `<dg:DG_ATTRIBUTE><dg:AttrName>${esc(name)}</dg:AttrName><dg:Color value="2003455"></dg:Color></dg:DG_ATTRIBUTE>`;
  const axisAttr = (tag: "XAttr" | "YAttr", name: string | undefined) => {
    if (!name) return "";
    const [place, intPlace] = tag === "XAttr" ? ["XAxis", 1] : ["YAxis", 2];
    const [role, intRole] = categorical(name) ? [tag === "XAttr" ? "PrimaryNominal" : "SecondaryNominal", tag === "XAttr" ? 4 : 5] : [tag === "XAttr" ? "PrimaryNumeric" : "SecondaryNumeric", tag === "XAttr" ? 1 : 2];
    return `<dg:${tag} intPlace="${intPlace}" place="${place}" intRole="${intRole}" role="${role}">${esc(name)}</dg:${tag}>`;
  };
  const elements: string[] = [];
  const element = (kind: string, type: string, value: number, expr: string, extra = "", fixed = 0) =>
    `<dg:PlotElement ElementType="${kind}"><dg:FunctionType value="${value}">${type}</dg:FunctionType>${extra}<dg:Expression>${esc(expr)}</dg:Expression>` +
    `<dg:Orientation>horizontal</dg:Orientation><dg:TextFixed>${fixed}</dg:TextFixed><dg:DrawSquares>0</dg:DrawSquares><dg:ColorPlotLine>65536</dg:ColorPlotLine></dg:PlotElement>`;
  const subtype = p.regression ? REGRESSION_SUBTYPES[p.regression] : undefined;
  if (subtype && p.x && p.y) {
    // The handheld's own regression label can't be moved or edited (TextFixed 1).
    const extra = `<dg:FunctionSubType value="${subtype[0]}">${subtype[1]}</dg:FunctionSubType><dg:SubTypeHigh value="0"/><dg:Association>${esc(p.y)}</dg:Association>`;
    elements.push(element("Function", "RegressionFunction", 7, `${p.regression}  ${p.x},${p.y}`, extra, 1));
  }
  for (const f of p.functions ?? []) elements.push(element("Function", "UserFunction", 6, f, "<dg:Association></dg:Association><dg:IndependentVar>x</dg:IndependentVar>"));
  // A plotted value is named, as the handheld names it ("v1 := mean(xs)"): given
  // bare, it draws the line but leaves the number off its label (checked on a
  // real CX II CAS).
  for (const v of p.values ?? []) elements.push(element("value", "UserValue", 4, `${lists.fresh("v")} := ${v}`, "<dg:Association></dg:Association>"));
  const movable = p.movable && p.x && p.y
    ? `<dg:PlotLine type="Movable"><dg:Slope>${tiNum(p.movable.m)}</dg:Slope><dg:Intercept>${tiNum(p.movable.b)}</dg:Intercept><dg:ColorLine>65536</dg:ColorLine>` +
      `<dg:LockIntercept>${p.movable.lock ? 1 : 0}</dg:LockIntercept><dg:DrawSquares>0</dg:DrawSquares></dg:PlotLine>`
    : "";
  const histogram = p.plot === "histogram" && p.bins
    ? `<dg:Histogram><dg:Orientation>1</dg:Orientation><dg:BinWidth>${tiNum(p.bins.width)}</dg:BinWidth><dg:BinAlignment>${tiNum(p.bins.start)}</dg:BinAlignment><dg:BinRanges></dg:BinRanges></dg:Histogram>`
    : "";
  const plot =
    `<dg:DG_PLOT><dg:PlotType galileoType="${p.x || p.y ? galileo : 5}">&gt;${p.x || p.y ? text : 0}</dg:PlotType><dg:PlotType2>${p.x || p.y ? second : 5}</dg:PlotType2>` +
    `<dg:sortOrder>0</dg:sortOrder>${p.caption ? `<dg:Caption>${esc(p.caption)}</dg:Caption>` : ""}<dg:FreqAttr> </dg:FreqAttr><dg:FreqType>3</dg:FreqType>` +
    `<dg:ShowLeastSquareLine>0</dg:ShowLeastSquareLine><dg:ShowMoveableLine>${movable ? 1 : 0}</dg:ShowMoveableLine>${movable}${elements.join("")}${histogram}` +
    (p.plot === "box" ? `<dg:WhiskerType>${p.extendWhiskers ? 0 : 1}</dg:WhiskerType>` : "") +
    (p.plot === "scatter" || p.plot === "xyline" ? `<dg:LineBetweenPoints>${p.plot === "xyline" ? 1 : 0}</dg:LineBetweenPoints>` : "") +
    `<dg:PlotInstance type="${p.x || p.y ? galileo : 5}"></dg:PlotInstance></dg:DG_PLOT>`;
  return (
    `<card clay="0" h1="10000" h2="10000" w1="10000" w2="10000"><isDummyCard>0</isDummyCard><flag>0</flag>` +
    `<wdgt xmlns:dg="urn:TI.DataGrapher" type="TI.DataGrapher" ver="1.0"><dg:DG_WIDGET><dg:DC_Listen>0</dg:DC_Listen>` +
    `<dg:DG_DATASRC>${names.map(attr).join("")}</dg:DG_DATASRC><dg:DG_GRAPH>${axisAttr("XAttr", p.x)}${axisAttr("YAttr", p.y)}${plot}${axes(p, lists)}</dg:DG_GRAPH></dg:DG_WIDGET>` +
    `<dg:mFlags>3072</dg:mFlags><dg:value>4</dg:value></wdgt></card>`
  );
}

/** The card's two axes, holding the window, for a plot of numbers (a plot of categories lays itself out). */
function axes(p: DataGrapherFields, lists: DataLists): string {
  if (!p.x || lists.categorical(p.x) || (p.y && lists.categorical(p.y))) return "";
  let w = p.window;
  if (!w) {
    const xs = lists.numbers(p.x);
    const ys = p.y ? lists.numbers(p.y) : [];
    if (!xs?.length || !ys) return "";
    w = fitWindow({ kind: "datastats", id: 0, ...p }, xs, ys);
  }
  if (![w.xmin, w.xmax, w.ymin, w.ymax].every(Number.isFinite)) return "";
  const axis = (dir: string, lo: number, hi: number) =>
    `<dg:DG_AXIS Orientation="${dir}"><dg:WorldMin>${tiNum(lo)}</dg:WorldMin><dg:WorldMax>${tiNum(hi)}</dg:WorldMax></dg:DG_AXIS>`;
  return axis("horizontal", w.xmin, w.xmax) + axis("vertical", w.ymin, w.ymax);
}
