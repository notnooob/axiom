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
 *   PlotLine type=Movable   the movable line: SymName (m1), Slope, Intercept, LockIntercept;
 *                           UnivarX is one list's, Slope where it stands
 *   PlotElement             a plotted function (UserFunction, "f1(x) := …"), a plotted
 *                           value (UserValue, "v1 := …") or a regression (RegressionFunction,
 *                           "LinRegMx  xs,ys")
 */
import type { DataPlot, DataStatsPage } from "../state/document";
import { plotted as plottedAs } from "../data/plotted";
import { autoBins, categoryCounts, categoryWindow, effectivePlot, fitWindow, logicalPage, splitGroups, swapWindow } from "../data/plot";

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
  /** ShowMoveableLine was 1: the movable line's Slope, Intercept and LockIntercept, its variable, and whether it's one list's upright line. */
  movable?: { slope: string; intercept: string; lock?: string; name?: string; upright?: boolean };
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
    if (m !== undefined && raw.movable.upright) out.movable = { m: 0, b: 0, vx: m };
    else if (m !== undefined && b !== undefined) out.movable = { m, b, ...(raw.movable.lock === "1" ? { lock: true } : {}) };
    if (out.movable && raw.movable.name?.trim()) out.names = { movable: raw.movable.name.trim() };
  }
  for (const e of raw.elements) {
    const expr = e.expression.trim();
    if (e.type === "UserFunction") {
      // "f1(x) := 2*x+5": the page keeps the expression; f1 itself comes across with the problem's variables.
      const body = expr.replace(/^[^:=]*\(\s*\w+\s*\)\s*:=\s*/, "");
      if (body) {
        (out.functions ??= []).push(body);
        ((out.names ??= {}).functions ??= []).push(/^(\w+)\s*\(\s*\w+\s*\)\s*:=/.exec(expr)?.[1] ?? "");
      }
    } else if (e.type === "UserValue") {
      const body = expr.replace(/^\s*\w+\s*:=\s*/, "");
      if (body) {
        (out.values ??= []).push(body);
        ((out.names ??= {}).values ??= []).push(/^(\w+)\s*:=/.exec(expr)?.[1] ?? "");
      }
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
  /** A list of categories, for the bands numbers split by it are in. */
  groups?: (name: string) => string[] | undefined;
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
  // As it's drawn: a list of categories given the dot plot of numbers freezes the handheld when its page is
  // shown (checked on a real CX II CAS).
  const page = { kind: "datastats" as const, id: 0, ...p };
  const lay = layout(p, categorical);
  const plotted = effectivePlot(logicalPage(page, lay), Boolean(lay.list && categorical(lay.list)));
  const [galileo, text, second] = PLOT_CODES[plotted] ?? PLOT_CODES.dot;
  const names = [...new Set([p.x, p.y, p.caption].filter((n): n is string => Boolean(n)))];
  const attr = (name: string) => `<dg:DG_ATTRIBUTE><dg:AttrName>${esc(name)}</dg:AttrName><dg:Color value="2003455"></dg:Color></dg:DG_ATTRIBUTE>`;
  const axisAttr = (tag: "XAttr" | "YAttr", name: string | undefined) => {
    if (!name) return "";
    const [place, intPlace] = tag === "XAttr" ? ["XAxis", 1] : ["YAxis", 2];
    const axis = tag === "XAttr" ? "x" : "y";
    const primary = axis === lay.main;
    const [role, intRole] = axis === lay.by ? ["SplitNominal", 6] : categorical(name) ? (primary ? ["PrimaryNominal", 4] : ["SecondaryNominal", 5]) : primary ? ["PrimaryNumeric", 1] : ["SecondaryNumeric", 2];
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
  for (const [i, f] of (p.functions ?? []).entries()) elements.push(element("Function", "UserFunction", 6, p.names?.functions?.[i] ? `${p.names.functions[i]}(x) := ${f}` : f, "<dg:Association></dg:Association><dg:IndependentVar>x</dg:IndependentVar>"));
  // A plotted value is named, as the handheld names it ("v1 := mean(xs)"): given
  // bare, it draws the line but leaves the number off its label (checked on a
  // real CX II CAS).
  for (const [i, v] of (p.values ?? []).entries()) elements.push(element("value", "UserValue", 4, `${p.names?.values?.[i] || lists.fresh("v")} := ${v}`, "<dg:Association></dg:Association>"));
  const upright = p.movable?.vx !== undefined && p.x && !p.y;
  const [slope, intercept] = p.movable ? (upright ? [p.movable.vx!, 0] : [p.movable.m, p.movable.b]) : [0, 0];
  const line = plottedAs(p).find((v) => v.kind === "movable");
  const lineName = line ? `<dg:SymName>${line.name}</dg:SymName><dg:LineEquation>${line.name}${line.fn ? "(x)" : ""} := ${line.text}</dg:LineEquation>` : "";
  const movable = p.movable && (upright || (p.x && p.y))
    ? `<dg:PlotLine type="${upright ? "UnivarX" : "Movable"}">${lineName}<dg:Slope>${tiNum(slope)}</dg:Slope><dg:Intercept>${tiNum(intercept)}</dg:Intercept><dg:ColorLine>65536</dg:ColorLine>` +
      `<dg:LockIntercept>${p.movable.lock ? 1 : 0}</dg:LockIntercept><dg:DrawSquares>0</dg:DrawSquares></dg:PlotLine>`
    : "";
  // Its bins, automatic ones too: a histogram split by categories with none freezes the handheld as its page is
  // shown. Orientation 0 is one up the y-axis (both checked on a real CX II CAS).
  const values = (lay.list && lists.numbers(lay.list)) || [];
  const bins = p.bins ?? (values.length ? autoBins(values) : { width: 1, start: 0 });
  const histogram = plotted === "histogram"
    ? `<dg:Histogram><dg:Orientation>${lay.main === "y" ? 0 : 1}</dg:Orientation><dg:BinWidth>${tiNum(bins.width)}</dg:BinWidth><dg:BinAlignment>${tiNum(bins.start)}</dg:BinAlignment><dg:BinRanges></dg:BinRanges></dg:Histogram>`
    : "";
  const plot =
    `<dg:DG_PLOT><dg:PlotType galileoType="${p.x || p.y ? galileo : 5}">&gt;${p.x || p.y ? text : 0}</dg:PlotType><dg:PlotType2>${p.x || p.y ? second : 5}</dg:PlotType2>` +
    `<dg:sortOrder>0</dg:sortOrder>${p.caption ? `<dg:Caption>${esc(p.caption)}</dg:Caption>` : ""}<dg:FreqAttr> </dg:FreqAttr><dg:FreqType>3</dg:FreqType>` +
    `<dg:ShowLeastSquareLine>0</dg:ShowLeastSquareLine><dg:ShowMoveableLine>${movable ? 1 : 0}</dg:ShowMoveableLine>${movable}${elements.join("")}${histogram}` +
    (plotted === "box" ? `<dg:WhiskerType>${p.extendWhiskers ? 0 : 1}</dg:WhiskerType>` : "") +
    (plotted === "scatter" || plotted === "xyline" ? `<dg:LineBetweenPoints>${plotted === "xyline" ? 1 : 0}</dg:LineBetweenPoints>` : "") +
    `<dg:PlotInstance type="${p.x || p.y ? galileo : 5}"></dg:PlotInstance></dg:DG_PLOT>`;
  return (
    `<card clay="0" h1="10000" h2="10000" w1="10000" w2="10000"><isDummyCard>0</isDummyCard><flag>0</flag>` +
    `<wdgt xmlns:dg="urn:TI.DataGrapher" type="TI.DataGrapher" ver="1.0"><dg:DG_WIDGET><dg:DC_Listen>0</dg:DC_Listen>` +
    `<dg:DG_DATASRC>${names.map(attr).join("")}</dg:DG_DATASRC><dg:DG_GRAPH>${axisAttr("XAttr", p.x)}${axisAttr("YAttr", p.y)}${plot}${axes({ ...page, plot: plotted }, lay, lists)}</dg:DG_GRAPH></dg:DG_WIDGET>` +
    `<dg:mFlags>3072</dg:mFlags><dg:value>4</dg:value></wdgt></card>`
  );
}

/**
 * Which list a page plots, and on which axis, as the handheld keeps it: a list alone on either axis, two lists
 * of numbers against each other (two), or numbers split by the categories on the other axis (by), whose axis
 * has a role of its own. As plot.ts's layoutOf has it from the lists' values.
 */
function layout(p: DataGrapherFields, categorical: (name: string) => boolean): { main: "x" | "y"; list?: string; two: boolean; by?: "x" | "y" } {
  const [cx, cy] = [Boolean(p.x && categorical(p.x)), Boolean(p.y && categorical(p.y))];
  if (!p.x || !p.y) return p.x || !p.y ? { main: "x", list: p.x, two: false } : { main: "y", list: p.y, two: false };
  if (cx === cy) return { main: "x", list: p.x, two: true };
  return cx ? { main: "y", list: p.y, two: false, by: "x" } : { main: "x", list: p.x, two: false, by: "y" };
}

/** The card's two axes, holding the window, for a plot of numbers or a bar chart (a dot chart or a pie chart of categories lays itself out). */
function axes(p: DataStatsPage, lay: ReturnType<typeof layout>, lists: DataLists): string {
  const other = lay.two ? p.y : undefined;
  const bars = p.plot === "bar" && lay.list ? lists.groups?.(lay.list) : undefined;
  if (!lay.list || (lists.categorical(lay.list) && !bars) || (other && lists.categorical(other))) return "";
  let w = p.window;
  if (!w && bars) {
    w = categoryWindow(categoryCounts(bars), "bar");
    if (lay.main === "y") w = swapWindow(w);
  } else if (!w) {
    const xs = lists.numbers(lay.list);
    const ys = other ? lists.numbers(other) : [];
    if (!xs?.length || !ys) return "";
    // Split by categories, a histogram is as tall as its tallest band.
    const bands = p.plot === "histogram" && lay.by ? splitGroups(xs, lists.groups?.(p[lay.by]!) ?? []) : [];
    w = fitWindow(p, xs, ys);
    if (bands.length) w.ymax = Math.max(...bands.map((b) => fitWindow({ ...p, bins: p.bins ?? autoBins(xs) }, b.values, []).ymax));
    if (lay.main === "y") w = swapWindow(w);
  }
  // The categories' axis is 0 to 1, but for a histogram's counts and a normal probability plot's scores (checked on a real CX II CAS).
  const across = bars ? lay.main : p.plot === "dot" || p.plot === "box" ? lay.by : undefined;
  if (across) w = across === "x" ? { ...w, xmin: 0, xmax: 1 } : { ...w, ymin: 0, ymax: 1 };
  if (![w.xmin, w.xmax, w.ymin, w.ymax].every(Number.isFinite)) return "";
  const axis = (dir: string, lo: number, hi: number) =>
    `<dg:DG_AXIS Orientation="${dir}"><dg:WorldMin>${tiNum(lo)}</dg:WorldMin><dg:WorldMax>${tiNum(hi)}</dg:WorldMax></dg:DG_AXIS>`;
  return axis("horizontal", w.xmin, w.xmax) + axis("vertical", w.ymin, w.ymax);
}
