// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { palette } from "@/shared/lib/tokens";
import type { Giac } from "../engine/evaluate";
import { regression } from "../engine/stats";
import { statProcedure } from "../engine/stats-tests";
import { RENAME_IN } from "../engine/translate";
import { parseNumbers } from "../graphs/analyze";
import { SliderMenu } from "../graphs/graphs-app";
import type { GraphWindow } from "../graphs/model";
import { mathStack } from "../math/font";
import { SliderView } from "../graphs/sliders";
import type { DataStatsPage } from "../state/document";
import { toggleSelection } from "./keys";
import type { DataUnder } from "./data-menu";
import {
  autoBins,
  axisMarks,
  boxPlot,
  CAT_PLOTS,
  categoryCounts,
  categoryWindow,
  columnOrder,
  dotStacks,
  edgeBars,
  effectivePlot,
  equationFn,
  expandSummary,
  fitWindow,
  forceValues,
  histogramBars,
  layoutOf,
  logicalPage,
  normalCurve,
  normalScores,
  ONE_VAR,
  parseValues,
  paleOf,
  pieSlices,
  plotMargins,
  replacedAxis,
  POINT_PLOTS,
  residuals,
  residualSource,
  equationLabel,
  labelNumber,
  splitCounts,
  splitGroups,
  swapWindow,
  ticks,
  yAxisTitle,
  type AxisMark,
  type DataInfo,
  type Values,
} from "./plot";

/** The regressions worked out by the statistics procedures (an iterative fit) rather than stats.ts's closed forms. */
const ITERATIVE = new Set(["SinReg", "Logistic", "LogisticD"]);

/** A function sampled at even steps (Plot Function's points), read between them. */
function sampled(f: [number, number][]): (x: number) => number {
  return (x) => {
    if (f.length < 2) return NaN;
    const step = f[1]![0] - f[0]![0];
    const i = Math.floor((x - f[0]![0]) / step);
    const a = f[i];
    const b = f[i + 1];
    if (!a) return NaN;
    if (!b) return Math.abs(x - a[0]) < 1e-9 ? a[1] : NaN;
    return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  };
}

const PLOT = "#2c64c8";
/** A box plot's fill, the handheld's blue. */
const BOX_FILL = "#1892ff";
const STRIP = "#b8509c";
const FN = "#d6271c";
const SELECTED = "#e0832a";
/** A selected point's or bar's fill, under its heavy black edge, as the handheld marks a selection. */
const PALE = "#d3e6fb";

/** A small seeded random number generator (mulberry32): the same places for the same seed. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** The handheld's blue for a chart's dots, bars and slices, and the caption's dots (checked on a real CX II CAS). */
const CHART_BLUE = "#1892ff";
/**
 * Each category's colour, in the order the categories first appear, for a dot, bar or pie chart and a plot split by
 * a categorical list: the handheld's eight, read off its screen with no menu open (checked on a real CX II CAS).
 */
const SPLIT_COLOURS = [CHART_BLUE, "#ff9a31", "#008200", "#ff0000", "#ffff00", "#ff00ff", "#0000ff", "#9c3400"];
/**
 * The page round the plot, its grid lines at the numbered ticks, and the lines through 0 a scatter plot draws in
 * view, as the handheld colours them (checked on a real CX II CAS).
 */
const MARGIN = "#e7e3e7";
const GRID = "#e7e3e7";
const ZERO = "#7b7d7b";
/** "Click to add variable", in the handheld's grey. */
const HINT = "#7b7d7b";
/** One canvas, kept for measuring the axes' numbers before the plot is laid out. */
let measurer: CanvasRenderingContext2D | null = null;
const measure = () => (measurer ??= document.createElement("canvas").getContext("2d"));
/** A pie chart's slices, in turn. */
const SLICES = ["#2c64c8", "#e0832a", "#3c9a4a", "#c8453c", "#8a5cc2", "#2aa3b8", "#c25c9e", "#9a8a2a"];

/** What each plot is called, for screen readers. */
const PLOT_NAMES: Record<DataStatsPage["plot"], string> = {
  dot: "dot plot",
  box: "box plot",
  histogram: "histogram",
  normprob: "normal probability plot",
  scatter: "scatter plot",
  xyline: "XY line plot",
  dotchart: "dot chart",
  bar: "bar chart",
  pie: "pie chart",
};

/** Text cut to fit a width, with an ellipsis, so long category names don't run into each other. */
function fit(g: CanvasRenderingContext2D, text: string, width: number): string {
  if (g.measureText(text).width <= width) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > width) t = t.slice(0, -1);
  return `${t}…`;
}

/** A number as the page's Display Digits ask (Auto: up to 4 significant figures, trailing zeros dropped). */
export function shown(v: number, digits = "Auto"): string {
  if (!Number.isFinite(v)) return "undef";
  const m = /^Float(\d+)$/.exec(digits);
  const s = m ? v.toFixed(Number(m[1])) : String(Number(v.toPrecision(4)));
  return s.replace("-", "−");
}

/** A place Graph Trace stops at (or a point a click can select), on screen, with what it says there. */
type Stop = { sx: number; sy: number; text: string };
/** A point drawn on screen, by its place in the list (for Select All Points and clicks), and what hovering over it shows. */
type Mark = { sx: number; sy: number; r: number; index: number; text: string; tip: string; fill?: string };
/**
 * Something else the pointer can be over, on screen: a bar (its points, which
 * a click selects) or a part of a box plot (Q₁, the median …), with what
 * hovering shows and where.
 */
type Hot = { x0: number; y0: number; x1: number; y1: number; indices: number[]; tip: string; at: [number, number]; bar?: boolean; fill?: string };
/** A value with no dot of its own (in a histogram or box plot), by its place on screen: what a box dragged round it selects, ringed on a box plot. */
type Ghost = { sx: number; sy: number; index: number; ring: boolean };

/**
 * Data & Statistics: a list on the x-axis (dot plot, box plot, histogram,
 * normal probability plot) or up the y-axis, or two lists (scatter, XY
 * line), with "Click to add variable" along each axis, as the handheld lays
 * it out. A list of text plots as a dot, bar or pie chart. What Analyze
 * adds (a regression, a movable line, functions, values, a normal curve) is
 * drawn over the data.
 *
 * A plot up the y-axis is drawn as the same plot along x, turned: the
 * drawing works in "logical" coordinates (the plotted list along, its
 * counts up), and the canvas maps them across. Text is drawn upright.
 */
export function DataStatsApp({
  page,
  giac,
  ready,
  defined,
  toGiac,
  onAxis,
  onPage,
  onTidy,
  onData,
  onWindow,
  onInfo,
  onSay,
  onSlider,
  onSliderTyped,
  onSliderAction,
  caption,
  pointer,
  onCtxMenu,
}: {
  /** Kept up to date with what the pointer is over (unset once it leaves the page), for the ctrl menu, as the handheld's is for what's under its pointer. */
  pointer?: { current: DataUnder | undefined };
  /** A right-click: the ctrl menu for what's under the pointer. */
  onCtxMenu?: () => void;
  page: DataStatsPage;
  giac: Giac | null;
  ready: boolean;
  /** The problem's variable names, a new set each time a definition changes, so the lists are fetched again then. */
  defined: ReadonlySet<string>;
  /** A typed expression (TI syntax) as the engine's own. */
  toGiac: (text: string) => string;
  onAxis: (axis: "x" | "y") => void;
  /** A change made on the page itself: the movable line, a text dragged, points selected. */
  onPage: (fn: (p: DataStatsPage) => DataStatsPage) => void;
  /** A change the page makes by itself, following one the student made (else onPage). */
  onTidy?: (fn: (p: DataStatsPage) => DataStatsPage) => void;
  /** A point dragged to new values: each list's item (from 0) and what it now holds. */
  onData?: (changes: { name: string; index: number; value: number }[]) => void;
  /** The window as drawn, for Zoom In/Out and Window Settings. */
  onWindow: (w: GraphWindow | null) => void;
  /** What the lists turned out to be, which changes what the menu offers. */
  onInfo?: (info: DataInfo) => void;
  /** Graph Trace's readout, for screen readers. */
  onSay?: (text: string) => void;
  onSlider?: (name: string, value: number, final: boolean) => void;
  onSliderTyped?: (name: string, text: string) => void;
  onSliderAction?: (name: string, action: "move" | "settings" | "animate" | "minimize" | "delete") => void;
  /**
   * With no variable on the page yet, the list whose values are scattered over it
   * (Set Caption's, else the problem's first list), as the handheld shows them.
   */
  caption?: string;
}) {
  // The variables raw's values were fetched for.
  const rawVars = useRef<{ x?: string; y?: string }>({ x: page.x, y: page.y });
  const [raw, setRaw] = useState<{ x: Values | null; y: Values | null; xFreq: number[]; yFreq: number[]; split: string[] | null; edges: number[] | null }>({
    x: null,
    y: null,
    xFreq: [],
    yFreq: [],
    split: null,
    edges: null,
  });
  const [extra, setExtra] = useState<{
    fns: [number, number][][];
    values: { at: number; label: string }[];
    shade?: { parts: [number, number][][]; area: number; label?: string };
  }>({ fns: [], values: [] });
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // The page under the strip: the plot and the room round it for the axes' numbers and names, drawn on their own canvas.
  const area = useRef<HTMLDivElement>(null);
  const axesCanvas = useRef<HTMLCanvasElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [sliderMenu, setSliderMenu] = useState<{ name: string; x: number; y: number } | null>(null);
  // What the last drawing put where: points (for clicks), texts (for dragging) and the trace's readout.
  const marks = useRef<Mark[]>([]);
  const textBoxes = useRef<{ x: number; y: number; w: number; h: number }[]>([]);
  const hots = useRef<Hot[]>([]);
  const ghosts = useRef<Ghost[]>([]);
  // The lines Analyze drew (and their equations' boxes), for what the ctrl menu is over.
  const lineHits = useRef<{ under: DataUnder; pts: [number, number][]; box?: { x0: number; x1: number; y0: number; y1: number } }[]>([]);
  // What the pointer is over (its label, as the handheld shows one), and a box being dragged round points.
  const [hover, setHover] = useState<{ text: string; x: number; y: number; centre: boolean } | null>(null);
  const [lasso, setLasso] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  // A new plot under a still pointer: what it was over has gone.
  useEffect(() => setHover(null), [page.plot, page.x, page.y, page.split, page.bins, page.window]);
  const said = useRef("");

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRoom({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The lists' values, fetched afresh when the page's variables change: an opened document's are replayed after the page shows.
  useEffect(() => {
    if (!giac || !ready) return;
    let cancelled = false;
    void (async () => {
      const get = async (name?: string) => (name ? await giac(`evalf(${RENAME_IN[name] ?? name})`) : "");
      const x = page.x ? parseValues(await get(page.x)) : null;
      const y = page.y ? parseValues(await get(page.y)) : null;
      const xFreq = parseNumbers(await get(page.xSummary));
      const yFreq = parseNumbers(await get(page.ySummary));
      const s = page.split ? parseValues(await get(page.split)) : null;
      // A split list of numbers splits by each number, as categories.
      const split = s ? (forceValues(s, "cat").cats ?? null) : null;
      let edges: number[] | null = null;
      if (page.binEdges)
        try {
          edges = parseNumbers(await giac(`evalf(${toGiac(page.binEdges)})`)).filter(Number.isFinite);
        } catch {
          edges = [];
        }
      if (cancelled) return;
      rawVars.current = { x: page.x, y: page.y };
      setRaw({ x, y, xFreq, yFreq, split, edges });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toGiac changes each render; the bins' text stands for it
  }, [giac, ready, defined, page.x, page.y, page.xSummary, page.ySummary, page.split, page.binEdges]);

  // The empty page's caption: the values scattered over it, before a variable is added.
  const captionOf = !page.x && !page.y && !page.xSummary && !page.ySummary ? caption : undefined;
  const [captionVals, setCaptionVals] = useState<string[] | null>(null);
  useEffect(() => {
    if (!giac || !ready || !captionOf) {
      setCaptionVals(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const v = parseValues(await giac(`evalf(${RENAME_IN[captionOf] ?? captionOf})`).catch(() => ""));
      if (!cancelled) setCaptionVals(v.cats ?? v.nums.map((n) => (Number.isFinite(n) ? shown(n, page.digits) : "")));
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the digits only change how numbers read
  }, [giac, ready, defined, captionOf]);

  // A point being dragged: the item's new values in the x and y lists, drawn (and worked into every
  // statistic) until the lists come back from the engine with them.
  const [nudge, setNudge] = useState<{ index: number; x?: number; y?: number } | null>(null);
  useEffect(() => setNudge(null), [raw]);
  const nudged = (v: Values | null, value: number | undefined) =>
    v && nudge && value !== undefined && !v.cats ? { ...v, nums: v.nums.map((n, i) => (i === nudge.index ? value : n)) } : v;
  // Force Numeric / Force Categorical, then which list is plotted: x along, or y up (drawn turned).
  const nx = nudge?.x;
  const ny = nudge?.y;
  const xv = useMemo(() => {
    const v = nudged(raw.x, nx);
    return v ? forceValues(v, page.forceX) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nudge.index is part of nx's change
  }, [raw.x, page.forceX, nx, nudge?.index]);
  const yv = useMemo(() => {
    const v = nudged(raw.y, ny);
    return v ? forceValues(v, page.forceY) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nudge.index is part of ny's change
  }, [raw.y, page.forceY, ny, nudge?.index]);
  const lay = layoutOf(xv, yv);
  const both = lay === "bothCat";
  // A categorical list added on the other axis of a categorical plot takes the place of the one there (replacedAxis),
  // judged by the lists whose values were last drawn without two categorical lists.
  const lastVars = useRef(rawVars.current);
  useEffect(() => {
    const now = rawVars.current;
    if (!both) {
      lastVars.current = now;
      return;
    }
    const drop = replacedAxis(lastVars.current, now);
    if (!drop) return;
    lastVars.current = { x: drop === "x" ? undefined : now.x, y: drop === "y" ? undefined : now.y };
    (onTidy ?? onPage)((p) => ({
      ...p,
      ...(drop === "x" ? { x: undefined, xSummary: undefined, forceX: undefined } : { y: undefined, ySummary: undefined, forceY: undefined }),
      plot: ONE_VAR.includes(p.plot) ? p.plot : "dot",
      window: undefined,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onTidy changes each render
  }, [both, raw, onPage]);
  const main = lay && lay !== "bothCat" ? lay.main : null;
  const two = Boolean(lay && lay !== "bothCat" && lay.two);
  // Numbers against categories: the numbers' plot, split by the categories (the axis they're on).
  const by = lay && lay !== "bothCat" ? (lay.by ?? null) : null;
  const vertical = main === "y";
  const mainV = vertical ? yv : xv;
  const otherV = two ? (vertical ? xv : yv) : null;
  const summary = vertical ? page.xSummary : page.ySummary;
  const freq = vertical ? raw.xFreq : raw.yFreq;
  // A list of text is categorical: it makes dot charts, bar charts and pie charts, not dot plots.
  const categorical = Boolean(mainV?.cats);
  const plot = effectivePlot(logicalPage(page, { main, two }), categorical);
  const one = ONE_VAR.includes(plot) || CAT_PLOTS.includes(plot);
  const cats = mainV?.cats;
  const nums = mainV?.nums;
  // Each category's count (or its summary list's total), in the page's Sort order.
  // Down the y-axis the first category is at the top, so the columns run the other way up.
  const counts = useMemo(
    () => (cats ? columnOrder(categoryCounts(cats, summary ? freq : undefined, page.sort ?? "alpha"), vertical, plot) : null),
    [cats, summary, freq, page.sort, vertical, plot],
  );
  // Split Categories by Variable on a categorical plot: each category's count in each group of the split list.
  const catSplit = useMemo(
    () => (cats && page.split && raw.split && plot !== "pie" ? splitCounts(cats, raw.split, summary ? freq : undefined) : null),
    [cats, page.split, raw.split, plot, summary, freq],
  );
  // Each category keeps its colour whatever the order, as on the handheld: by its place in alpha order (checked on a real CX II CAS).
  const catColour = useMemo(() => new Map(cats ? categoryCounts(cats, undefined, "alpha").map((c, i) => [c.name, SPLIT_COLOURS[i % SPLIT_COLOURS.length]!]) : []), [cats]);
  // A summary list counts each value that many times; it has to hold whole numbers to do that.
  const expanded = useMemo(() => (!cats && summary && nums ? expandSummary(nums, freq) : null), [cats, summary, nums, freq]);
  const badSummary = Boolean(!cats && summary && !expanded);
  // Categorical values become their category's column number (0, 1 …), so a y list plots in columns.
  const xs = useMemo(() => {
    if (cats && counts) {
      const at = new Map(counts.map((c, i) => [c.name, i]));
      return cats.map((c) => at.get(c) ?? NaN);
    }
    return expanded ?? (summary ? [] : (nums ?? []));
  }, [cats, counts, expanded, summary, nums]);
  // The one-list plots leave out what isn't a number (an empty cell, text forced numeric).
  const values = useMemo(() => (one && !cats ? xs.filter(Number.isFinite) : xs), [one, cats, xs]);
  // The histogram's bins: the student's, or the handheld's own from all the values (a split shares them).
  const bins = useMemo(() => (plot === "histogram" && !cats && values.length ? (page.bins ?? autoBins(values)) : null), [plot, cats, values, page.bins]);
  const shownBins = bins;
  const info: DataInfo = { xText: Boolean(raw.x?.cats), yText: Boolean(raw.y?.cats), main, categorical, two, by, bins };
  const infoKey = JSON.stringify(info);
  const tellInfo = useRef(onInfo);
  tellInfo.current = onInfo;
  useEffect(() => {
    tellInfo.current?.(JSON.parse(infoKey) as DataInfo);
  }, [infoKey]);
  // Split Categories by Variable: the numbers in a band for each category of the split list.
  // Numbers against a categorical list split by it the same way.
  const splitBy = by ? ((by === "x" ? xv : yv)?.cats ?? null) : page.split ? raw.split : null;
  const bands = useMemo(
    () => (splitBy && one && !cats && !summary && nums ? splitGroups(nums, splitBy) : null),
    [splitBy, one, cats, summary, nums],
  );
  // Kept between renders, so what's worked out from them (the regression, the drawing) isn't redone each time.
  const ys = useMemo(() => (one || !otherV ? [] : otherV.nums.slice(0, xs.length)), [one, otherV, xs.length]);
  const pts = useMemo(
    () =>
      one
        ? []
        : xs
            .slice(0, ys.length)
            .map((x, i) => [x, ys[i]!] as [number, number])
            .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)),
    [one, xs, ys],
  );
  const edges = plot === "histogram" && page.binEdges && raw.edges && raw.edges.length > 1 ? raw.edges : null;
  const usable = !both && (counts ? counts.length > 0 : values.length > 0) && (one || pts.length > 0);
  const fitted = useMemo((): GraphWindow | null => {
    if (!usable) return null;
    // Split, the columns' heights are the groups' counts.
    if (counts && one && catSplit) return categoryWindow(counts.map((c) => ({ n: Math.max(0, ...catSplit.groups.map((gr) => catSplit.n(c.name, gr))) })), plot);
    if (counts && one) return categoryWindow(counts, plot, Boolean(summary));
    // Categories against a y list: a column for each category, the y list's spread up the side.
    if (counts) return { ...fitWindow({ ...page, plot }, pts.map((p) => p[0]), pts.map((p) => p[1])), xmin: -0.6, xmax: counts.length - 0.4 };
    if (edges) {
      const bars = edgeBars(values, edges, page.histScale);
      const span = edges.at(-1)! - edges[0]!;
      return { xmin: edges[0]! - span * 0.04, xmax: edges.at(-1)! + span * 0.04, ymin: 0, ymax: Math.max(1e-9, ...bars.map((b) => b.h)) * 1.15, xscl: 1, yscl: 1 };
    }
    const f = fitWindow({ ...page, plot }, values, ys);
    // Split bands: each band's stacks or bars are drawn on the tallest band's scale.
    if (bands && plot !== "box") {
      const tallest = bands.map((b) => fitWindow({ ...page, plot, bins: bins ?? undefined }, b.values, []).ymax);
      return { ...f, ymax: Math.max(...tallest) };
    }
    return f;
  }, [usable, counts, one, plot, page, pts, values, ys, edges, bands, catSplit, bins]);
  // The window is kept as the screen shows it; a plot up the y-axis works in it turned.
  const w: GraphWindow | null = page.window ? (vertical ? swapWindow(page.window) : page.window) : fitted;
  const tellWindow = useRef(onWindow);
  tellWindow.current = onWindow;
  const shownKey = JSON.stringify(w && (vertical ? swapWindow(w) : w));
  useEffect(() => {
    // A block, not an arrow's value: React would take what onWindow returns for a clean-up.
    tellWindow.current(JSON.parse(shownKey) as GraphWindow | null);
  }, [shownKey]);

  const reg = useMemo(() => {
    // Categories have no numeric x for a regression to fit.
    if (!page.regression || pts.length < 2 || counts) return null;
    try {
      const [rx, ry] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
      const r = ITERATIVE.has(page.regression) ? statProcedure(page.regression, [rx, ry]) : regression(page.regression, rx, ry);
      const r2 = r.rows.find(([k]) => k === "r²" || k === "R²");
      return { eqn: r.regEqn ?? "", r2: typeof r2?.[1] === "number" ? r2[1] : undefined };
    } catch {
      return null;
    }
  }, [page.regression, pts, counts]);

  // Plot Function and Plot Value: worked out by the engine over the window (again when a slider moves).
  // The normal curve Show Normal PDF draws, as an expression in x the engine can shade under.
  const normalExpr = useMemo(() => {
    if (!page.normalPdf || !bins || values.length < 2) return undefined;
    const n = values.length;
    const mean = values.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
    const k = page.histScale === "density" ? 1 : page.histScale === "percent" ? 100 * bins.width : n * bins.width;
    return sd > 0 ? `${k}*exp(-0.5*((x-(${mean}))/${sd})^2)/(${sd}*sqrt(2*pi))` : undefined;
  }, [page.normalPdf, page.histScale, bins, values]);
  const fnKey = JSON.stringify([normalExpr, page.functions, page.values, page.names?.values, page.shade, w && [w.xmin, w.xmax], xs.length, page.sliders?.map((s) => s.value), reg?.eqn]);
  useEffect(() => {
    if (!giac || !ready || !w) return;
    let cancelled = false;
    void (async () => {
      const fns: [number, number][][] = [];
      for (const f of page.functions ?? []) {
        try {
          const step = (w.xmax - w.xmin) / 120;
          const ys2 = parseNumbers(await giac(`evalf(seq(${toGiac(f)},x,${w.xmin},${w.xmax},${step}))`));
          fns.push(ys2.map((y, i) => [w.xmin + i * step, y]));
        } catch {
          fns.push([]);
        }
      }
      const vals: { at: number; label: string }[] = [];
      for (const [i, v] of (page.values ?? []).entries()) {
        try {
          const at = parseNumbers(await giac(`evalf(${toGiac(v)})`))[0];
          // v1, v2 … as the handheld names them: v1:=5. (checked on a real CX II CAS).
          if (at !== undefined) vals.push({ at, label: `${page.names?.values?.[i] ?? `v${vals.length + 1}`}:=${labelNumber(at, page.digits)}` });
        } catch {
          // A value that doesn't work out isn't drawn.
        }
      }
      // Shade Under Function: the curve between the bounds, and the area the engine works out under it.
      let shade: { parts: [number, number][][]; area: number; label?: string } | undefined;
      const s = page.shade;
      // Function -1 is the regression shown, which can be shaded under too (checked on a real CX II CAS).
      // Function -2 is the histogram's normal curve, on the bars' scale.
      const f = s ? (s.fn === -1 ? reg?.eqn : s.fn === -2 ? normalExpr : page.functions?.[s.fn]) : undefined;
      if (s && f) {
        try {
          const parts: [number, number][][] = [];
          let total = 0;
          for (const r of [s, ...(s.also ? [s.also] : [])]) {
            const [a, b] = parseNumbers(await giac(`evalf([${toGiac(r.from)},${toGiac(r.to)}])`));
            if (!(Number.isFinite(a) && Number.isFinite(b) && a !== b)) continue;
            const lo = Math.min(a!, b!);
            const step = (Math.max(a!, b!) - lo) / 100;
            const ys2 = parseNumbers(await giac(`evalf(seq(${toGiac(f)},x,${lo},${lo + 100 * step},${step}))`));
            const area = parseNumbers(await giac(`evalf(int(${toGiac(f)},x,${a},${b}))`))[0];
            parts.push(ys2.slice(0, 101).map((y, i) => [lo + i * step, y]));
            total += area ?? NaN;
          }
          if (parts.length) shade = { parts, area: total, label: s.label };
        } catch {
          // Bounds that don't work out shade nothing.
        }
      }
      if (!cancelled) setExtra({ fns, values: vals, shade });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fnKey stands for them
  }, [giac, ready, fnKey]);


  // What residuals are measured from, as the handheld picks: the regression, else the movable line, else the first function.
  const movable = page.movable;
  const firstFn = extra.fns[0];
  // What Analyze added last comes first, as the handheld measures from the selected curve (residualSource).
  const source = residualSource({ ...page, regression: reg ? page.regression : undefined, functions: firstFn?.length ? page.functions : undefined });
  const lastFn = page.lastAdded === "functions" ? extra.fns.at(-1) : firstFn;
  const against = useMemo<((x: number) => number) | null>(() => {
    if (one || counts) return null;
    if (source === "regression" && reg) return equationFn(reg.eqn);
    if (source === "movable" && movable) return (x) => movable.m * x + movable.b;
    if (source === "functions" && lastFn?.length) return sampled(lastFn);
    return null;
  }, [one, counts, reg, movable, lastFn, source]);
  const resid = useMemo(() => (against ? residuals(pts, against) : []), [against, pts]);
  const residualPlot = Boolean(page.residualPlot && against && resid.length && !vertical);

  // The curves Graph Trace can follow after the data (▲ ▼ move between them), each with its name.
  const curves = useMemo(() => {
    const out: { f: (x: number) => number; name: string }[] = [];
    if (one && !counts) {
      extra.fns.forEach((f, i) => out.push({ f: sampled(f), name: `f(x) = ${page.functions?.[i]}` }));
      return out;
    }
    if (counts) return out;
    if (reg) out.push({ f: equationFn(reg.eqn), name: "regression" });
    if (movable && movable.vx === undefined) out.push({ f: (x) => movable.m * x + movable.b, name: "movable line" });
    extra.fns.forEach((f, i) => out.push({ f: sampled(f), name: `f(x) = ${page.functions?.[i]}` }));
    return out;
  }, [one, counts, reg, movable, extra.fns, page.functions]);

  // Movable line: dragging near its middle slides it, nearer an end turns it about the middle.
  const drag = useRef<
    | { mode: "slide" | "turn" | "vslide"; cx: number }
    | { mode: "text"; i: number; dx: number; dy: number }
    | { mode: "box"; x0: number; y0: number }
    /** A point: it moves along the plotted list (along), up the other one (up), or both. */
    | { mode: "point"; index: number; x0: number; y0: number; moved: boolean; along: boolean; up: boolean }
    | null
  >(null);
  const toWorld = (e: ReactPointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    // With the residual plot under it, the data fills the top two thirds.
    const h = residualPlot ? r.height * (2 / 3) : r.height;
    return { x: w!.xmin + ((e.clientX - r.left) / r.width) * (w!.xmax - w!.xmin), y: w!.ymax - ((e.clientY - r.top) / h) * (w!.ymax - w!.ymin) };
  };

  // One of the handheld's pixels: its screen is 320 of them across.
  const tp = room.w / 320;
  const fs = Math.max(9, room.w * 0.026);
  // The axes' numbers and names in the page's face, 11 of the handheld's pixels tall, as it writes them.
  const numFont = `${17 * tp}px "Source Sans 3 Variable", sans-serif`;
  /**
   * The plot's place on the page and its axes' ticks, as the handheld lays them out (checked on a real CX II CAS):
   * the numbers sit outside the plot, under it and down its left, with the room they need (plotMargins), and each
   * axis is ticked for its length (axisMarks). along: the plotted list's axis; up: its counts or the other list.
   */
  const layout = useMemo(() => {
    const none = { L: 21 * tp, B: 21 * tp, along: null as AxisMark[] | null, up: null as AxisMark[] | null, bandNames: false, alongNames: false };
    const m = measure();
    if (!w || !room.w || plot === "pie" || !m) return none;
    m.font = numFont;
    const ink = (t: string) => {
      const k = m.measureText(t);
      return (k.actualBoundingBoxLeft + k.actualBoundingBoxRight) / tp || k.width / tp;
    };
    const percent = plot === "histogram" && page.histScale === "percent";
    const countStep = (plot === "histogram" && (page.histScale ?? "count") === "count") || (plot === "bar" && !summary) ? ("whole" as const) : undefined;
    const alongStep = plot === "histogram" && bins && !edges ? bins.width : undefined;
    // A split plot's bands are numbered only for a histogram's counts, band by band; down the y-axis they have none.
    const upNums = (!one || plot === "histogram" || plot === "normprob" || plot === "bar") && (!bands || (plot === "histogram" && !vertical));
    const bandNames = Boolean(bands && !vertical);
    const bottomLabels = vertical ? upNums : true;
    const B = (bottomLabels ? 43 : 21) * tp;
    const high = (room.h - B) / tp;
    const upLength = (len: number) => (bands && !vertical ? len / bands.length : residualPlot ? (len * 2) / 3 : len);
    const upMarks = (len: number, across: boolean) =>
      upNums ? axisMarks(w.ymin, w.ymax, upLength(len), { vertical: !across, labelWidth: ink, step: countStep, suffix: percent ? "%" : "", maxLabels: across ? undefined : 3 }) : null;
    let along: AxisMark[] | null = null;
    let up: AxisMark[] | null = null;
    let leftLabels: number | null = null;
    if (vertical) {
      if (counts) leftLabels = Math.min(60, Math.max(0, ...counts.map((c) => ink(c.name))));
      else along = axisMarks(w.xmin, w.xmax, high, { vertical: true, labelWidth: ink, step: alongStep });
      if (along) leftLabels = Math.max(0, ...along.filter((t) => t.label).map((t) => ink(t.label!)));
    } else {
      up = upMarks(high, false);
      if (up) leftLabels = Math.max(0, ...up.filter((t) => t.label).map((t) => ink(t.label!)));
    }
    const L = plotMargins({ leftLabels, bandNames, bottomLabels }).left * tp;
    const wide = (room.w - L) / tp;
    if (vertical) up = upMarks(wide, true);
    else if (!counts) along = axisMarks(w.xmin, w.xmax, wide, { vertical: false, labelWidth: ink, step: alongStep });
    return { L, B, along, up, bandNames, alongNames: Boolean(counts) };
  }, [w, room.w, room.h, tp, numFont, plot, page.histScale, bins, edges, one, bands, vertical, residualPlot, counts, summary]);
  const size = useMemo(() => ({ w: Math.max(0, room.w - layout.L), h: Math.max(0, room.h - layout.B) }), [room.w, room.h, layout.L, layout.B]);

  // The page's picture, once the browser has decoded it.
  const [picture, setPicture] = useState<HTMLImageElement | null>(null);
  const pictureSrc = page.image?.src;
  useEffect(() => {
    setPicture(null);
    if (!pictureSrc) return;
    const el = new Image();
    el.onload = () => setPicture(el);
    el.src = pictureSrc;
  }, [pictureSrc]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !size.w || !size.h) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = size.w * dpr;
    c.height = size.h * dpr;
    const g = c.getContext("2d");
    if (!g) return;
    const screen = () => g.setTransform(dpr, 0, 0, dpr, 0, 0);
    screen();
    g.fillStyle = palette.casScreen;
    g.fillRect(0, 0, size.w, size.h);
    // The room round the plot, in the handheld's grey; the axes and their numbers go on it below.
    const ac = axesCanvas.current;
    ac && ((ac.width = room.w * dpr), (ac.height = room.h * dpr));
    const ga = ac?.getContext("2d") ?? null;
    if (ga) {
      ga.setTransform(dpr, 0, 0, dpr, 0, 0);
      ga.fillStyle = MARGIN;
      ga.fillRect(0, 0, room.w, room.h);
    }
    // The page's picture, behind everything; boxed while Select Image moves it.
    if (page.image && picture) {
      const { x, y, w: iw, aspect } = page.image;
      const [px, py, pw] = page.image.page ? [x * room.w - layout.L, y * room.h, iw * room.w] : [x * size.w, y * size.h, iw * size.w];
      g.drawImage(picture, px, py, pw, pw * aspect);
      if (page.imageSel) {
        g.strokeStyle = "#1f4fd8";
        g.setLineDash([4, 3]);
        g.lineWidth = 1.5;
        g.strokeRect(px, py, pw, pw * aspect);
        g.setLineDash([]);
      }
    }
    g.font = `${fs}px "Source Sans 3 Variable", sans-serif`;
    marks.current = [];
    lineHits.current = [];
    hots.current = [];
    ghosts.current = [];
    const stops: Stop[] = [];

    // Insert Text: drawn upright on the screen, over everything; the selected one boxed.
    const drawTexts = () => {
      screen();
      g.font = `${fs}px "Source Sans 3 Variable", sans-serif`;
      g.textAlign = "left";
      textBoxes.current = (page.texts ?? []).map((t, i) => {
        const x = t.x * size.w;
        const y = t.y * size.h;
        const tw = g.measureText(t.text).width;
        g.fillStyle = palette.casInk;
        g.fillText(t.text, x, y + fs * 0.8);
        if (page.textSel === i) {
          g.strokeStyle = PLOT;
          g.setLineDash([3, 2]);
          g.lineWidth = 1;
          g.strokeRect(x - 2, y - 1, tw + 4, fs * 1.1);
          g.setLineDash([]);
        }
        return { x: x - 2, y: y - 1, w: tw + 4, h: fs * 1.1 };
      });
    };
    // Graph Trace: a ring at the stop and what it says there; the readout goes to screen readers too.
    const drawTrace = () => {
      if (!page.trace) return;
      screen();
      const targets = [stops, ...curveStops()];
      const k = ((page.trace.target % targets.length) + targets.length) % targets.length;
      const list = targets[k]!;
      if (!list.length) return;
      const s = list[((page.trace.i % list.length) + list.length) % list.length]!;
      g.strokeStyle = SELECTED;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(s.sx, s.sy, fs * 0.45, 0, Math.PI * 2);
      g.stroke();
      g.font = `${fs}px "Source Sans 3 Variable", sans-serif`;
      const tw = g.measureText(s.text).width;
      const bx = Math.min(Math.max(2, s.sx + fs * 0.6), size.w - tw - fs * 0.6);
      const by = Math.max(fs * 0.2, Math.min(s.sy - fs * 1.8, size.h - fs * 1.6));
      g.fillStyle = "rgba(255,255,255,0.92)";
      g.fillRect(bx - 3, by, tw + 6, fs * 1.3);
      g.strokeStyle = SELECTED;
      g.lineWidth = 1;
      g.strokeRect(bx - 3, by, tw + 6, fs * 1.3);
      g.fillStyle = palette.casInk;
      g.textAlign = "left";
      g.fillText(s.text, bx, by + fs * 0.95);
      if (said.current !== s.text) {
        said.current = s.text;
        onSay?.(s.text);
      }
    };
    let curveStops: () => Stop[][] = () => [];

    // A page saved with no caption (an empty one): the handheld names none and scatters nothing (checked on a real CX II CAS).
    if (!w && captionOf === "") {
      g.font = `${fs}px "Source Sans 3 Variable", sans-serif`;
      g.textAlign = "left";
      g.fillStyle = palette.casInk;
      g.fillText("Caption: <none>", fs * 0.5, fs * 1.4);
      drawTexts();
      return;
    }

    if (!w && captionOf && captionVals) {
      // As the handheld shows a page with no variable yet: the caption list's values as labelled dots
      // scattered over it, each in its own place for the page (seeded, so they don't jump about).
      const rand = seeded(page.id * 7919 + [...captionOf].reduce((h, ch) => h * 31 + ch.charCodeAt(0), 0));
      // The handheld's dots: 13 of its pixels across with a black edge, each value beside its dot in the maths face
      // (checked on a real CX II CAS).
      const px = tp;
      const r = 6 * px;
      g.font = `${fs}px "Source Sans 3 Variable", sans-serif`;
      g.textAlign = "left";
      g.fillStyle = palette.casInk;
      g.fillText(`Caption: ${captionOf}`, fs * 0.5, fs * 1.4);
      g.font = `${fs}px ${mathStack()}`;
      const sel = page.selected;
      captionVals.forEach((v, i) => {
        if (!v) return;
        const sx = r * 2 + rand() * (size.w - r * 4 - fs * 2);
        const sy = fs * 3 + rand() * (size.h - fs * 3 - r * 3);
        const chosen = sel === "all" || (Array.isArray(sel) && sel.includes(i));
        g.fillStyle = chosen ? PALE : CHART_BLUE;
        g.beginPath();
        g.arc(sx, sy, r, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = palette.casInk;
        g.lineWidth = chosen ? 2.5 : px;
        g.stroke();
        g.fillStyle = palette.casInk;
        g.fillText(v, sx + r * 1.5, sy + fs * 0.35);
        marks.current.push({ sx, sy, r, index: i, text: `${captionOf} = ${v}`, tip: v });
      });
      drawTexts();
      return;
    }

    if (!w) {
      g.fillStyle = palette.casInk;
      g.textAlign = "center";
      g.font = `${fs * 1.4}px ${mathStack()}`;
      g.fillText(
        both
          ? "Two categorical lists: split one by the other"
          : badSummary
            ? "Frequencies must be whole numbers"
            : // A list with entries but no numbers (text forced numeric) has no numeric data (checked on a real CX II CAS).
              !cats && nums?.length && !nums.some(Number.isFinite)
              ? "No numeric data"
              : page.x || page.y
              ? "No data in this variable"
              : "No lists in this problem",
        size.w / 2,
        size.h / 2,
      );
      drawTexts();
      return;
    }

    // A pie chart has no axes: each category's slice, named, clockwise from the top.
    if (plot === "pie" && counts) {
      const total = counts.reduce((n, c) => n + c.n, 0);
      const cx = size.w / 2;
      const cy = size.h / 2;
      // 67 of the handheld's pixels across the radius, in the middle of the page (checked on a real CX II CAS).
      const r = Math.min(67 * tp, size.h * 0.4);
      const sel = page.selected;
      pieSlices(counts).forEach((sl, i) => {
        // A slice holding a selected point turns pale inside a heavier edge, as a bar does (checked on a real CX II CAS).
        const picked = Boolean(sel && cats && !summary && cats.some((k, j) => k === sl.name && (sel === "all" || sel.includes(j))));
        const colour = catColour.get(sl.name) ?? SLICES[i % SLICES.length]!;
        g.fillStyle = picked ? paleOf(colour) : colour;
        g.beginPath();
        g.moveTo(cx, cy);
        g.arc(cx, cy, r, sl.from, sl.to);
        g.closePath();
        g.fill();
        // Each slice edged in black, as the handheld draws them (checked on a real CX II CAS).
        g.strokeStyle = palette.casInk;
        g.lineWidth = (picked ? 3 : 1) * tp;
        g.stroke();
        if (!sl.share) return;
        const mid = (sl.from + sl.to) / 2;
        const lx = cx + Math.cos(mid) * r * 1.12;
        const ly = cy + Math.sin(mid) * r * 1.12;
        g.fillStyle = palette.casInk;
        g.textAlign = Math.cos(mid) > 0.15 ? "left" : Math.cos(mid) < -0.15 ? "right" : "center";
        const room = Math.cos(mid) > 0.15 ? size.w - lx : Math.cos(mid) < -0.15 ? lx : size.w;
        const share = `${((sl.n / (total || 1)) * 100).toFixed(1)}%`;
        const full = `${sl.name}: ${shown(sl.n, page.digits)} (${share})`;
        g.fillText(fit(g, sl.name, room - fs * 0.3), lx, ly + (Math.sin(mid) > 0.5 ? fs * 0.8 : Math.sin(mid) < -0.5 ? 0 : fs * 0.35));
        // Show All Labels writes each slice's share inside it, haloed in white; the names stay outside (checked on a real CX II CAS).
        if (page.labels) {
          const ix = cx + Math.cos(mid) * r * 0.62;
          const iy = cy + Math.sin(mid) * r * 0.62 + fs * 0.35;
          g.textAlign = "center";
          g.strokeStyle = "#ffffff";
          g.lineWidth = fs * 0.2;
          g.lineJoin = "round";
          g.strokeText(share, ix, iy);
          g.fillText(share, ix, iy);
        }
        stops.push({ sx: cx + Math.cos(mid) * r * 0.6, sy: cy + Math.sin(mid) * r * 0.6, text: full });
      });
      drawTrace();
      drawTexts();
      return;
    }

    // Logical coordinates: the plotted list along (width lw), its counts or the other list up (height lh).
    // Up the y-axis, the canvas turns them: screen x = lh − y, screen y = lw − x.
    const lw = vertical ? size.h : size.w;
    const lh = vertical ? size.w : size.h;
    const logical = () => (vertical ? g.setTransform(0, -dpr, -dpr, 0, lh * dpr, lw * dpr) : screen());
    const S = (lx: number, ly: number): [number, number] => (vertical ? [lh - ly, lw - lx] : [lx, ly]);
    /** Text at a logical place, drawn upright: the place as it falls on the screen, with the alignment given for each way round. */
    const put = (text: string, at: [number, number], align: CanvasTextAlign, turned?: { dx: number; dy: number; align: CanvasTextAlign }) => {
      const [sx, sy] = S(at[0], at[1]);
      screen();
      g.textAlign = vertical && turned ? turned.align : align;
      g.fillText(text, sx + (vertical && turned ? turned.dx : 0), sy + (vertical && turned ? turned.dy : 0));
      logical();
    };
    logical();

    // The plot fills the canvas: its axes and their numbers are on the room round it (drawAxes). Show Residual Plot
    // gives the lower third to the residuals.
    const plotH = one ? lh : residualPlot ? lh * (2 / 3) : lh;
    const X = (x: number) => ((x - w.xmin) / (w.xmax - w.xmin)) * lw;
    // Split bands: each band its own height, stacked from the top; Y works in the band being drawn.
    let bandTop = 0;
    let bandH = plotH;
    const Y = (y: number) => bandTop + ((w.ymax - y) / (w.ymax - w.ymin)) * bandH;
    const numbered = (marks: AxisMark[] | null) => (marks ?? []).filter((t) => t.label);
    // A split histogram's bands touch, each standing on its own axis (checked on a real CX II CAS).
    const bandGap = plot === "histogram" ? 0 : fs * 0.3;

    // Grid behind everything, in the handheld's pale grey: a line at each numbered tick along (not between
    // categories), and up where the numbers mean something (a scale, z, the other list; not a dot or box plot's).
    const gridUp = () => {
      g.strokeStyle = GRID;
      g.lineWidth = tp;
      g.beginPath();
      for (const t of numbered(layout.up)) {
        if (Y(t.at) <= bandTop + tp || Y(t.at) >= bandTop + bandH - tp / 2) continue;
        g.moveTo(0, Y(t.at));
        g.lineTo(lw, Y(t.at));
      }
      g.stroke();
    };
    g.strokeStyle = GRID;
    g.lineWidth = tp;
    g.beginPath();
    for (const t of numbered(layout.along)) {
      g.moveTo(X(t.at), 0);
      g.lineTo(X(t.at), plotH);
    }
    g.stroke();
    if (!bands) gridUp();
    // The lines through 0 in view, darker than the grid: along any list of numbers, and up the other list of two
    // (checked on a real CX II CAS).
    g.strokeStyle = ZERO;
    g.lineWidth = tp;
    g.beginPath();
    if (!counts && w.xmin < 0 && w.xmax > 0) {
      g.moveTo(X(0), 0);
      g.lineTo(X(0), plotH);
    }
    if (!one && w.ymin < 0 && w.ymax > 0) {
      g.moveTo(0, Y(0));
      g.lineTo(lw, Y(0));
    }
    g.stroke();
    if (counts && one && summary && plot === "bar") {
      // A summary list's bars stand on 0, drawn across.
      g.strokeStyle = palette.casInk;
      g.lineWidth = tp;
      g.beginPath();
      g.moveTo(0, Y(0));
      g.lineTo(lw, Y(0));
      g.stroke();
    }

    /**
     * The axes on the room round the plot, as the handheld draws them (checked on a real CX II CAS): a black line
     * along the plot's foot and left side where there are numbers, a tick 6 pixels long pointing out at each number
     * and 3 at the bare ticks, the numbers 2 pixels under the foot's ticks and 4 left of the side's. A category's name
     * sits under its column with no axis. A split plot's category names run up the left beside their bands.
     */
    const drawAxes = () => {
      if (!ga) return;
      const L = layout.L;
      const foot = size.h;
      ga.font = numFont;
      ga.fillStyle = palette.casInk;
      ga.textAlign = "left";
      ga.textBaseline = "alphabetic";
      const inkOf = (t: string) => ga.measureText(t);
      // Screen places on the plot canvas: along values run across (or up, turned), the other values up (or across).
      const alongAt = (v: number) => (vertical ? lw - X(v) : X(v));
      const upAt = (v: number) => (vertical ? lh - Y(v) : Y(v));
      const footMarks = vertical ? layout.up : layout.along;
      const sideMarks = vertical ? layout.along : layout.up;
      const footPos = vertical ? upAt : alongAt;
      const sidePos = vertical ? alongAt : upAt;
      const sideLine = Boolean(sideMarks);
      if (footMarks) {
        ga.fillRect(L - (sideLine ? tp : 0), foot, room.w - L + (sideLine ? tp : 0), tp);
        for (const t of footMarks) {
          const x = L + footPos(t.at);
          if (x < L - tp / 2 || x > room.w + tp / 2) continue;
          ga.fillRect(x - tp / 2, foot + tp, tp, (t.label ? 6 : 3) * tp);
          if (!t.label) continue;
          const k = inkOf(t.label);
          ga.fillText(t.label, x - (k.actualBoundingBoxRight - k.actualBoundingBoxLeft) / 2, foot + 20 * tp);
        }
      }
      /** The side's ticks and numbers for the band from top to bottom (the whole plot unless split). */
      const side = (marks: AxisMark[], top: number, bottom: number) => {
        for (const t of marks) {
          const y = sidePos(t.at);
          if (y < top - tp / 2 || y > bottom + tp / 2) continue;
          const len = (t.label ? 6 : 3) * tp;
          ga.fillRect(L - tp - len, y - tp / 2, len, tp);
          if (!t.label) continue;
          const k = inkOf(t.label);
          ga.fillText(t.label, L - 11 * tp - k.actualBoundingBoxRight, y + 2.5 * tp);
        }
      };
      if (sideMarks) {
        ga.fillRect(L - tp, 0, tp, foot + tp);
        if (bands && !vertical) {
          const each = (plotH - bandGap * (bands.length - 1)) / bands.length;
          bands.forEach((_, k) => {
            bandTop = k * (each + bandGap);
            bandH = each;
            side(sideMarks, bandTop, bandTop + bandH);
            // Each band but the last stands on a line of its own, out to its ticks.
            if (k < bands.length - 1) ga.fillRect(L - 7 * tp, Y(0) - tp / 2, 7 * tp, tp);
          });
          bandTop = 0;
          bandH = plotH;
        } else side(sideMarks, 0, foot);
      }
      if (counts) {
        // A category's name under its column, 6 pixels higher than a number would be; up the y-axis, left of its column.
        const across = one ? X(1) - X(0) : vertical ? 60 * tp : X(1) - X(0);
        counts.forEach((c, i) => {
          const at = alongAt(i);
          if (at < -tp || at > (vertical ? foot : size.w) + tp) return;
          if (vertical) {
            const name = fit(ga, c.name, 60 * tp);
            ga.fillText(name, L - 11 * tp - ga.measureText(name).width, at + 4 * tp);
          } else {
            const name = fit(ga, c.name, across - 2 * tp);
            ga.fillText(name, L + at - ga.measureText(name).width / 2, foot + 14 * tp);
          }
        });
      }
      if (bands && !vertical) {
        // Each band's name up the left, beside its numbers, in the middle of its band.
        const each = (plotH - bandGap * (bands.length - 1)) / bands.length;
        bands.forEach((b, k) => {
          const mid = k * (each + bandGap) + each / 2;
          ga.save();
          ga.translate(35.5 * tp, mid);
          ga.rotate(-Math.PI / 2);
          const name = fit(ga, b.name, each - 2 * tp);
          ga.fillText(name, -ga.measureText(name).width / 2, 0);
          ga.restore();
        });
      }
    };
    drawAxes();

    const dotR = Math.max(2.5, size.w * 0.008);
    // A scatter plot's and a normal probability plot's points: the dot plot's dots, 13 of the handheld's pixels
    // across in the chart blue with a black edge (checked on a real CX II CAS).
    const ptFill = page.fill ?? CHART_BLUE;
    const dot = (x: number, y: number, r = dotR) => {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    };
    /** A point a click can select: its screen place, kept for hit-testing. */
    const mark = (lx: number, ly: number, r: number, index: number, text: string, tip = text, fill?: string) => {
      const [sx, sy] = S(lx, ly);
      marks.current.push({ sx, sy, r, index, text, tip, fill });
    };
    /** A bar or a part of a box plot, from its logical corners: what's under the pointer there, and what it says. */
    const hot = (lx0: number, ly0: number, lx1: number, ly1: number, indices: number[], tip: string, at: [number, number], bar = false, fill?: string) => {
      const [ax, ay] = S(lx0, ly0);
      const [bx, by] = S(lx1, ly1);
      hots.current.push({ x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by), indices, tip, at: S(at[0], at[1]), bar, fill });
    };
    const ghost = (lx: number, ly: number, index: number, ring: boolean) => {
      const [sx, sy] = S(lx, ly);
      ghosts.current.push({ sx, sy, index, ring });
    };
    const stop = (lx: number, ly: number, text: string) => {
      const [sx, sy] = S(lx, ly);
      stops.push({ sx, sy, text });
    };
    const label = (text: string, at: [number, number]) => {
      g.fillStyle = palette.casInk;
      put(text, at, "center", { dx: fs * 0.3, dy: fs * 0.35, align: "left" });
    };
    const name = vertical ? page.y : page.x;
    g.fillStyle = g.strokeStyle = PLOT;

    /** One numeric list's plot, in the band set by bandTop and bandH. */
    /** A split group's mark: a circle, square, triangle or diamond, in its colour with a dark edge. */
    const shape = (k: number, x: number, y: number, r: number, colour: string, edge = 0.75) => {
      g.fillStyle = colour;
      g.strokeStyle = palette.casInk;
      g.lineWidth = edge;
      g.beginPath();
      const kind = k % 4;
      if (kind === 0) g.arc(x, y, r, 0, Math.PI * 2);
      else if (kind === 1) g.rect(x - r, y - r, r * 2, r * 2);
      else if (kind === 2) {
        g.moveTo(x, y - r * 1.1);
        g.lineTo(x + r * 1.1, y + r);
        g.lineTo(x - r * 1.1, y + r);
        g.closePath();
      } else {
        g.moveTo(x, y - r * 1.2);
        g.lineTo(x + r * 1.2, y);
        g.lineTo(x, y + r * 1.2);
        g.lineTo(x - r * 1.2, y);
        g.closePath();
      }
      g.fill();
      g.stroke();
    };
    /** The split list's key, top left as the handheld draws it: its name, then each group's mark and name. */
    const splitKey = (mark: "shape" | "square") => {
      if (!catSplit || !page.split || page.hideLegend) return;
      screen();
      g.font = `${fs}px "Source Sans 3 Variable", sans-serif`;
      const lineH = fs * 1.35;
      const wide = Math.max(g.measureText(page.split).width, ...catSplit.groups.map((gr) => g.measureText(gr).width + fs * 1.4)) + fs * 0.8;
      const high = lineH * (catSplit.groups.length + 1) + fs * 0.3;
      g.fillStyle = palette.casScreen;
      g.fillRect(1, 1, wide, high);
      g.strokeStyle = palette.casInk;
      g.lineWidth = 0.75;
      g.strokeRect(1, 1, wide, high);
      g.fillStyle = palette.casInk;
      g.textAlign = "left";
      g.fillText(page.split, fs * 0.4, lineH * 0.85);
      catSplit.groups.forEach((gr, k) => {
        const y = lineH * (k + 1.5);
        const colour = SPLIT_COLOURS[k % SPLIT_COLOURS.length]!;
        if (mark === "shape") shape(k, fs * 0.85, y, fs * 0.38, colour);
        else shape(1, fs * 0.85, y, fs * 0.38, colour);
        g.fillStyle = palette.casInk;
        g.fillText(gr, fs * 1.6, y + fs * 0.35);
      });
      logical();
    };
    const drawOne = (vals: number[], idx: number[], tag: string, colour = PLOT) => {
      g.fillStyle = g.strokeStyle = colour;
      const bottom = bandTop + bandH;
      if (plot === "dot") {
        // As the handheld draws them: 13 of its pixels across, the chart blue with a black edge, stacked 14 pixels
        // apart with the lowest 2 pixels above the axis (checked on a real CX II CAS). Tall stacks get smaller dots.
        const stacks = dotStacks(vals);
        const most = Math.max(1, ...stacks.map(([, h]) => h));
        const px = tp;
        const pitch = Math.min(14 * px, (bandH - fs * 0.5) / most);
        const r = Math.min(6 * px, pitch * 0.43);
        const at = (h: number) => bottom - 2 * px - r - px / 2 - (h - 1) * pitch;
        const fill = colour === PLOT ? (page.fill ?? CHART_BLUE) : colour;
        const seen = new Map<number, number>();
        stacks.forEach(([x, h], j) => {
          shape(0, X(x), at(h), r, fill, px);
          mark(X(x), at(h), r, idx[j]!, `${tag}${name} = ${shown(x, page.digits)}`, shown(x, page.digits), fill);
          seen.set(x, h);
        });
        // One stop for each value, at the top of its stack.
        for (const [x, h] of [...seen].sort((a, b) => a[0] - b[0]))
          stop(X(x), at(h), `${tag}${name} = ${shown(x, page.digits)}${h > 1 ? ` (${h} values)` : ""}`);
      } else if (plot === "box") {
        const b = boxPlot(vals, page.extendWhiskers);
        const mid = bandTop + bandH * 0.5;
        // Half the band tall, filled in the chart blue (or its category's colour) with 1-pixel black lines, as the
        // handheld draws a box plot (checked on a real CX II CAS).
        const half = bandH * 0.25;
        g.lineWidth = tp;
        g.fillStyle = colour === PLOT ? (page.fill ?? BOX_FILL) : colour;
        g.fillRect(X(b.q1), mid - half, X(b.q3) - X(b.q1), half * 2);
        g.strokeStyle = palette.casInk;
        g.strokeRect(X(b.q1), mid - half, X(b.q3) - X(b.q1), half * 2);
        g.beginPath();
        g.moveTo(X(b.median), mid - half);
        g.lineTo(X(b.median), mid + half);
        g.moveTo(X(b.lo), mid);
        g.lineTo(X(b.q1), mid);
        g.moveTo(X(b.q3), mid);
        g.lineTo(X(b.hi), mid);
        g.stroke();
        for (const o of b.outliers) {
          g.beginPath();
          g.moveTo(X(o) - 4, mid - 4);
          g.lineTo(X(o) + 4, mid + 4);
          g.moveTo(X(o) + 4, mid - 4);
          g.lineTo(X(o) - 4, mid + 4);
          g.stroke();
        }
        const five: [string, number][] = [
          [page.extendWhiskers || !b.outliers.length ? "minX" : "Lower whisker", b.lo],
          ["Q1", b.q1],
          ["Median", b.median],
          ["Q3", b.q3],
          [page.extendWhiskers || !b.outliers.length ? "maxX" : "Upper whisker", b.hi],
        ];
        const outs = b.outliers.map((o): [string, number] => ["Outlier", o]);
        for (const [k, v] of [...five, ...outs].sort((p, q) => p[1] - q[1])) stop(X(v), mid, `${tag}${k} = ${shown(v, page.digits)}`);
        // Hovering over a part names it, above the box (Q₁: 2, Median: 3); the values have no dots, but a box dragged round them selects them.
        const TIP: Record<string, string> = { minX: "MinX", maxX: "MaxX", Q1: "Q₁", Q3: "Q₃" };
        for (const [k, v] of [...five, ...outs]) {
          const at = vals.flatMap((u, j) => (u === v ? [idx[j]!] : []));
          hot(X(v) - 4, mid - half - 2, X(v) + 4, mid + half + 2, k === "Outlier" ? at : [], `${tag}${TIP[k] ?? k}: ${shown(v, page.digits)}`, [X(v), mid - half - fs * 0.2]);
        }
        vals.forEach((v, j) => ghost(X(v), mid, idx[j]!, true));
      } else if (plot === "histogram") {
        // One set of bins for the whole plot, split or not: Equal Bin Width is the plot's.
        const bins = shownBins ?? page.bins ?? autoBins(vals);
        const bars = edges ? edgeBars(vals, edges, page.histScale) : histogramBars(vals, bins, page.histScale);
        bars.forEach((bin, k) => {
          // Its points, for a click to select and for hovering to count: the last bar takes its right edge too.
          const last = k === bars.length - 1;
          const inBar = vals.flatMap((v, j) => (v >= bin.from && (v < bin.to || (last && v <= bin.to)) ? [idx[j]!] : []));
          const n = inBar.length;
          hot(X(bin.from), Y(bin.h), X(bin.to), Y(0), inBar, `${tag}[${bin.from.toFixed(3)}, ${bin.to.toFixed(3)}) ${n} ${n === 1 ? "point" : "points"}`, [(X(bin.from) + X(bin.to)) / 2, Y(bin.h) - fs * 0.2], true);
          // The chart blue, edged in black, as the handheld draws its bars (checked on a real CX II CAS).
          g.fillStyle = colour === PLOT ? (page.fill ?? CHART_BLUE) : colour;
          g.fillRect(X(bin.from), Y(bin.h), X(bin.to) - X(bin.from), Y(0) - Y(bin.h));
          g.strokeStyle = palette.casInk;
          g.lineWidth = tp;
          g.strokeRect(X(bin.from), Y(bin.h), X(bin.to) - X(bin.from), Y(0) - Y(bin.h));
          if (page.labels) label(shown(bin.h, page.digits), [(X(bin.from) + X(bin.to)) / 2, Y(bin.h) - fs * 0.3]);
          stop((X(bin.from) + X(bin.to)) / 2, Y(bin.h), `${tag}[${shown(bin.from, page.digits)}, ${shown(bin.to, page.digits)}): ${shown(bin.h, page.digits)}`);
        });
        vals.forEach((v, j) => ghost(X(v), Y(0) - 2, idx[j]!, false));
        if (page.normalPdf && vals.length > 1 && !edges) {
          // The normal curve with the data's mean and sd, on the bars' scale.
          const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
          const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (vals.length - 1));
          g.strokeStyle = "#1e8c2f";
          g.lineWidth = 1.5;
          g.beginPath();
          for (let i = 0; i <= 160; i++) {
            const x = w.xmin + ((w.xmax - w.xmin) * i) / 160;
            const y = normalCurve(x, mean, sd, vals.length, bins.width, page.histScale);
            if (i) g.lineTo(X(x), Y(y));
            else g.moveTo(X(x), Y(y));
          }
          g.stroke();
        }
      } else if (plot === "normprob") {
        const order = vals.map((v, j) => [v, idx[j]!] as const).sort((a, b) => a[0] - b[0]);
        normalScores(vals).forEach(([x, z], j) => {
          shape(0, X(x), Y(z), 6 * tp, ptFill, tp);
          mark(X(x), Y(z), 6 * tp, order[j]![1], `${tag}${name} = ${shown(x, page.digits)}, z = ${shown(z, page.digits)}`, `(${shown(x, page.digits)},${shown(z, page.digits)})`);
          stop(X(x), Y(z), `${tag}${name} = ${shown(x, page.digits)}, z = ${shown(z, page.digits)}`);
        });
      }
    };

    if (plot === "dotchart" && counts && cats && catSplit) {
      // Split: each category's column holds a stack for each group, side by side, each group its own colour and
      // shape, an empty group a short line on the axis (checked on a real CX II CAS).
      const G = catSplit.groups.length || 1;
      const most = Math.max(1, ...counts.flatMap((c) => catSplit.groups.map((gr) => Math.round(catSplit.n(c.name, gr)))));
      // The same marks as an unsplit dot chart: 13 of the handheld's pixels, each touching the next.
      const px = tp;
      const pitch = Math.min(12 * px, (plotH - fs) / most);
      const r = pitch / 2;
      counts.forEach((c, i) => {
        catSplit.groups.forEach((gr, k) => {
          const cx = X(i - 0.4 + ((k + 0.5) * 0.8) / G);
          const n = Math.round(catSplit.n(c.name, gr));
          const colour = SPLIT_COLOURS[k % SPLIT_COLOURS.length]!;
          g.fillStyle = g.strokeStyle = colour;
          if (!n) {
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(cx - r * 1.2, plotH - 1);
            g.lineTo(cx + r * 1.2, plotH - 1);
            g.stroke();
          }
          const items = summary ? [] : cats.flatMap((kk, j) => (kk === c.name && raw.split?.[j] === gr ? [j] : []));
          for (let h = 1; h <= n; h++) {
            const ly = plotH - r - px / 2 - (h - 1) * pitch;
            shape(k, cx, ly, r, colour, px);
            if (items[h - 1] !== undefined) mark(cx, ly, r, items[h - 1]!, `${name} = ${c.name}, ${page.split} = ${gr}`, `${c.name}, ${gr}`, colour);
          }
          stop(cx, plotH - r - px / 2 - (Math.max(1, n) - 1) * pitch, `${c.name}, ${gr}: ${shown(n, page.digits)}`);
        });
      });
      splitKey("shape");
    } else if (plot === "bar" && counts && catSplit) {
      // Split: a bar for each group in each category's column, side by side, each group its own colour.
      const G = catSplit.groups.length || 1;
      const slot = (X(1) - X(0)) * (0.78 / G);
      counts.forEach((c, i) => {
        catSplit.groups.forEach((gr, k) => {
          const cx = X(i - 0.39 + ((k + 0.5) * 0.78) / G);
          const n = catSplit.n(c.name, gr);
          const half = slot * 0.42;
          const colour = SPLIT_COLOURS[k % SPLIT_COLOURS.length]!;
          const inBar = summary ? [] : cats!.flatMap((kk, j) => (kk === c.name && raw.split?.[j] === gr ? [j] : []));
          hot(cx - half, Y(n), cx + half, Y(0), inBar, `${c.name}, ${gr}: ${shown(n, page.digits)}`, [cx, Y(n) - fs * 0.2], true, colour);
          g.fillStyle = colour;
          g.fillRect(cx - half, Y(n), half * 2, Y(0) - Y(n));
          g.strokeStyle = n ? palette.casInk : colour;
          g.lineWidth = n ? 1 : 2;
          g.strokeRect(cx - half, Y(n), half * 2, Y(0) - Y(n));
          if (page.labels) label(shown(n, page.digits), [cx, Y(n) - fs * 0.3]);
          stop(cx, Y(n), `${c.name}, ${gr}: ${shown(n, page.digits)}`);
        });
      });
      splitKey("square");
    } else if (plot === "dotchart" && counts && cats) {
      // A stack of dots over each category, one for each time it appears, standing on the foot of the plot: as the
      // handheld draws them, 13 of its pixels across with a black edge, each touching the next (checked on a real
      // CX II CAS). Tall stacks get smaller dots to fit.
      const most = Math.max(1, ...counts.map((c) => Math.round(c.n)));
      const px = tp;
      const pitch = Math.min(12 * px, (plotH - fs) / most);
      const r = pitch / 2;
      counts.forEach((c, i) => {
        // Each category in its own colour, as the handheld draws a dot chart.
        const colour = page.fill ?? catColour.get(c.name) ?? PLOT;
        // Without a summary list, each dot is one of the list's entries, in order.
        const items = summary ? [] : cats.flatMap((k, j) => (k === c.name ? [j] : []));
        const at = (h: number) => plotH - r - px / 2 - (h - 1) * pitch;
        for (let h = 1; h <= Math.round(c.n); h++) {
          shape(0, X(i), at(h), r, colour, px);
          if (items[h - 1] !== undefined) mark(X(i), at(h), r, items[h - 1]!, `${name} = ${c.name}`, c.name, colour);
        }
        stop(X(i), at(Math.max(1, Math.round(c.n))), `${c.name}: ${shown(c.n, page.digits)}`);
      });
    } else if (plot === "bar" && counts) {
      // Bars four fifths of a column wide, each category in its own colour, edged in black; the pointer over one
      // names it with its count and share, "b: 2 cases (25.0%)" (checked on a real CX II CAS).
      const half = (X(1) - X(0)) * 0.4;
      const total = counts.reduce((t, c) => t + c.n, 0) || 1;
      counts.forEach((c, i) => {
        const inBar = summary || !cats ? [] : cats.flatMap((k, j) => (k === c.name ? [j] : []));
        const tip = `${c.name}: ${shown(c.n, page.digits)} ${c.n === 1 ? "case" : "cases"} (${((c.n / total) * 100).toFixed(1)}%)`;
        const colour = page.fill ?? catColour.get(c.name) ?? CHART_BLUE;
        hot(X(i) - half, Y(c.n), X(i) + half, Y(0), inBar, tip, [X(i), Y(c.n) - fs * 0.2], true, colour);
        g.fillStyle = colour;
        g.fillRect(X(i) - half, Y(c.n), half * 2, Y(0) - Y(c.n));
        g.strokeStyle = palette.casInk;
        g.lineWidth = tp;
        g.strokeRect(X(i) - half, Y(c.n), half * 2, Y(0) - Y(c.n));
        // Show All Labels: the count and its share over each bar, inside the top of one with no room above
        // (checked on a real CX II CAS).
        if (page.labels) {
          const room = vertical || Y(c.n) > fs * 1.6;
          label(`${shown(c.n, page.digits)} (${((c.n / total) * 100).toFixed(1)}%)`, [X(i), room ? Y(c.n) - fs * 0.3 : Y(c.n) + fs * 1.1]);
        }
        stop(X(i), Y(c.n), `${c.name}: ${shown(c.n, page.digits)}`);
      });
    } else if (one && bands) {
      // A band for each category of the split list, named at its left, each with its own plot of the values in it.
      const gap = bandGap;
      const each = (plotH - gap * (bands.length - 1)) / bands.length;
      bands.forEach((b, k) => {
        // Across the x-axis the first category is at the left, down the y-axis at the top (checked on a real CX II CAS).
        const pos = vertical ? bands.length - 1 - k : k;
        bandTop = pos * (each + gap);
        bandH = each;
        if (plot === "histogram" && !vertical) {
          gridUp();
          // Each band but the last stands on an axis of its own, drawn right across (the last's is the plot's foot).
          if (pos < bands.length - 1) {
            g.fillStyle = palette.casInk;
            g.fillRect(0, Y(0) - tp / 2, lw, tp);
          }
        }
        const idx = (nums ?? []).flatMap((v, j) => (splitBy?.[j] === b.name && Number.isFinite(v) ? [j] : []));
        // Split by a list on the other axis, each category has its own colour, as the handheld draws it.
        drawOne(b.values, idx, `${b.name}: `, by ? SPLIT_COLOURS[k % SPLIT_COLOURS.length] : undefined);
        // Against a categorical list the bands have no rule between them (checked on a real CX II CAS).
        if (pos && !by) {
          g.strokeStyle = palette.casRule;
          g.lineWidth = 0.5;
          g.beginPath();
          g.moveTo(0, bandTop - gap / 2);
          g.lineTo(lw, bandTop - gap / 2);
          g.stroke();
        }
        // Across the x-axis the names are up the left, beside the plot (drawAxes); down the y-axis each sits under
        // the middle of its band.
        if (vertical) {
          g.fillStyle = palette.casLabel;
          put(fit(g, b.name, bandH), [fs * 0.3, bandTop + bandH / 2], "left", { dx: 0, dy: 0, align: "center" });
        }
      });
      bandTop = 0;
      bandH = plotH;
    } else if (one) {
      const idx = expanded ? values.map((_, j) => j) : (nums ?? []).flatMap((v, j) => (Number.isFinite(v) ? [j] : []));
      drawOne(values, idx, "");
    } else {
      const ordered = pts.slice().sort((a, b) => a[0] - b[0]);
      if (plot === "xyline" || page.connect) {
        g.lineWidth = 1.2;
        g.beginPath();
        ordered.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
        g.stroke();
      }
      const yName = vertical ? page.x : page.y;
      const xText = (x: number) => (counts ? (counts[x]?.name ?? "") : shown(x, page.digits));
      const pair = (x: number, y: number) => `${name} = ${xText(x)}, ${yName} = ${shown(y, page.digits)}`;
      xs.slice(0, ys.length).forEach((x, j) => {
        const y = ys[j]!;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        shape(0, X(x), Y(y), 6 * tp, ptFill, tp);
        mark(X(x), Y(y), 6 * tp, j, pair(x, y), `(${xText(x)},${shown(y, page.digits)})`, ptFill);
      });
      for (const [x, y] of ordered) stop(X(x), Y(y), pair(x, y));
    }

    // Selected points (Select All Points, or a click): ringed, and what a single one is, said at the top left.
    const sel = page.selected;
    if (sel) {
      screen();
      const has = (i: number) => sel === "all" || sel.includes(i);
      const chosen = marks.current.filter((m) => has(m.index));
      // As the handheld marks what's selected: filled pale inside a heavy black edge, a dot, a bar
      // holding any selected value, or a ring on a box plot's line for each selected value. A category's dots
      // and bars turn a pale version of their own colour, inside an edge three pixels wide (checked on a real CX II CAS).
      g.strokeStyle = palette.casInk;
      g.lineWidth = counts ? 3 * tp : 2.5;
      for (const h of hots.current)
        if (h.bar && h.indices.some(has)) {
          g.fillStyle = h.fill ? paleOf(h.fill) : PALE;
          g.fillRect(h.x0, h.y0, h.x1 - h.x0, h.y1 - h.y0);
          g.strokeRect(h.x0, h.y0, h.x1 - h.x0, h.y1 - h.y0);
        }
      const rings = ghosts.current.filter((gh) => gh.ring && has(gh.index));
      for (const m of [...chosen, ...rings.map((gh) => ({ sx: gh.sx, sy: gh.sy, r: Math.max(3, size.w * 0.009), fill: undefined }))]) {
        g.fillStyle = m.fill ? paleOf(m.fill) : PALE;
        g.beginPath();
        g.arc(m.sx, m.sy, m.r, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      const count = chosen.length || ghosts.current.filter((gh) => has(gh.index)).length;
      g.fillStyle = SELECTED;
      g.textAlign = "left";
      // Select All on a dot, bar or pie chart says nothing at the top (checked on a real CX II CAS).
      if (count && !(counts && sel === "all")) g.fillText(chosen.length === 1 ? chosen[0]!.text : `${count} points selected`, fs * 0.5, fs * 1.3);
      logical();
    }

    // What Analyze added, with its equation written at the top, as on the handheld.
    const labels: { text: string; colour: string; under?: DataUnder }[] = [];
    /** A line drawn for Analyze, kept on screen for the ctrl menu's pointer (a hundred samples across). */
    const hitLine = (under: DataUnder, f: (x: number) => number) => {
      const pts: [number, number][] = [];
      for (let i = 0; i <= 100; i++) {
        const x = w.xmin + ((w.xmax - w.xmin) * i) / 100;
        const y = f(x);
        if (Number.isFinite(y)) pts.push(S(X(x), Y(y)));
      }
      lineHits.current.push({ under, pts });
    };
    const curve = (f: (x: number) => number, colour: string) => {
      g.strokeStyle = colour;
      g.lineWidth = 1.6;
      g.beginPath();
      let on = false;
      for (let i = 0; i <= 200; i++) {
        const x = w.xmin + ((w.xmax - w.xmin) * i) / 200;
        const y = f(x);
        if (!Number.isFinite(y)) {
          on = false;
          continue;
        }
        if (on) g.lineTo(X(x), Y(y));
        else g.moveTo(X(x), Y(y));
        on = true;
      }
      g.stroke();
    };
    if (reg) {
      curve(equationFn(reg.eqn), "#1f4fd8");
      hitLine({ at: "regression" }, equationFn(reg.eqn));
      labels.push({ text: equationLabel(reg.eqn, page.digits), colour: "#1f4fd8", under: { at: "regression" } });
      if (page.diagnostics && reg.r2 !== undefined) labels.push({ text: `r² = ${shown(reg.r2, page.digits)}`, colour: "#1f4fd8" });
    }
    if (page.movable?.vx !== undefined) {
      // One list's movable line: up the plot at its x, labelled with it.
      const vx = page.movable.vx;
      g.strokeStyle = palette.casInk;
      g.lineWidth = 2;
      g.beginPath();
      lineHits.current.push({ under: { at: "movable" }, pts: [S(X(vx), Y(w.ymin)), S(X(vx), Y(w.ymax))] });
      g.moveTo(X(vx), Y(w.ymin));
      g.lineTo(X(vx), Y(w.ymax));
      g.stroke();
      g.fillStyle = palette.casInk;
      g.textAlign = "left";
      g.font = `${fs}px ${mathStack()}`;
      g.fillText(shown(vx, page.digits), X(vx) + fs * 0.6, Y((w.ymin + w.ymax) / 2));
    } else if (page.movable) {
      const { m, b } = page.movable;
      curve((x) => m * x + b, "#555");
      hitLine({ at: "movable" }, (x) => m * x + b);
      // Named as the handheld defines it, m1(x):=1.14583·x−3.8125, the intercept left off at 0 (checked on a real CX II CAS).
      labels.push({ text: `${page.names?.movable ?? "m1"}(x):=${labelNumber(m, page.digits)}·x${b ? `${b < 0 ? "−" : "+"}${labelNumber(Math.abs(b), page.digits)}` : ""}`, colour: "#555", under: { at: "movable" } });
    }
    if (extra.shade) {
      let drawn = false;
      for (const part of extra.shade.parts) {
        const sp = part.filter(([, y]) => Number.isFinite(y));
        if (sp.length < 2) continue;
        g.fillStyle = "rgba(214, 39, 28, 0.18)";
        g.beginPath();
        g.moveTo(X(sp[0]![0]), Y(0));
        for (const [x, y] of sp) g.lineTo(X(x), Y(y));
        g.lineTo(X(sp.at(-1)![0]), Y(0));
        g.closePath();
        g.fill();
        drawn = true;
      }
      // Shade P value names its area as the test's P value; Shade Under Function shows the area it worked out.
      if (drawn) labels.push({ text: extra.shade.label ?? `Area = ${shown(extra.shade.area, page.digits)}`, colour: FN });
    }
    extra.fns.forEach((f, i) => {
      lineHits.current.push({ under: { at: "function", i }, pts: f.filter(([, y]) => Number.isFinite(y)).map(([x, y]) => S(X(x), Y(y))) });
      g.strokeStyle = FN;
      g.lineWidth = 1.6;
      g.beginPath();
      f.forEach(([x, y], j) => (j && Number.isFinite(y) ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
      g.stroke();
      // f1, f2 … as the handheld names them: f1(x):=x+2 (checked on a real CX II CAS).
      labels.push({ text: `${page.names?.functions?.[i] ?? `f${i + 1}`}(x):=${page.functions?.[i]}`, colour: FN, under: { at: "function", i } });
    });
    for (const [vi, v] of extra.values.entries()) {
      lineHits.current.push({ under: { at: "value", i: vi }, pts: [S(X(v.at), 0), S(X(v.at), plotH)] });
      g.strokeStyle = "#1e8c2f";
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(X(v.at), 0);
      g.lineTo(X(v.at), plotH);
      g.stroke();
      labels.push({ text: v.label, colour: "#1e8c2f", under: { at: "value", i: vi } });
    }
    // Residuals: from the regression, else the movable line, else the first plotted function.
    if (against && resid.length) {
      const f = against;
      if (page.residualSquares) {
        g.strokeStyle = "#8a5cc2";
        g.fillStyle = "rgba(138, 92, 194, 0.15)";
        g.lineWidth = 1;
        let sum = 0;
        for (const [x, r] of resid) {
          sum += r * r;
          // A square on screen: as wide as the gap is tall.
          const side = Math.abs(Y(f(x)) - Y(f(x) + r));
          g.fillRect(X(x), Math.min(Y(f(x)), Y(f(x) + r)), side, side);
          g.strokeRect(X(x), Math.min(Y(f(x)), Y(f(x) + r)), side, side);
        }
        labels.push({ text: `Sum of squares = ${labelNumber(sum, page.digits)}`, colour: "#8a5cc2" });
      }
      if (residualPlot) {
        const top = plotH + fs * 0.4;
        const h = size.h - top - fs * 0.3;
        // The residuals' own scale, their range with a tenth of it either side, as the handheld scales its residual
        // plot, with the line at 0 always in view (checked on a real CX II CAS).
        const rs = resid.map(([, r]) => r);
        const [rlo, rhi] = [Math.min(0, ...rs), Math.max(0, ...rs)];
        const pad = (rhi - rlo || 1) * 0.1;
        const RY = (r: number) => top + ((rhi + pad - r) / (rhi - rlo + 2 * pad)) * h;
        g.strokeStyle = palette.casInk;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(0, plotH);
        g.lineTo(size.w, plotH);
        g.stroke();
        g.strokeStyle = palette.casRule;
        g.beginPath();
        g.moveTo(0, RY(0));
        g.lineTo(size.w, RY(0));
        g.stroke();
        g.fillStyle = PLOT;
        for (const [x, r] of resid) dot(X(x), RY(r));
        // Its scale's numbers down the left, and its name, Residual, written up the side as the handheld's.
        g.fillStyle = palette.casLabel;
        g.textAlign = "left";
        const rt = ticks(rlo - pad, rhi + pad, 2);
        const places = Math.max(1, -Math.floor(Math.log10((rt[1] ?? 1) - (rt[0] ?? 0)) + 1e-9));
        for (const t of rt) if (RY(t) > top + fs * 0.5 && RY(t) < size.h - fs * 0.2) g.fillText(t.toFixed(places).replace("-", "−"), fs * 1.4, RY(t) + fs * 0.35);
        g.save();
        g.translate(fs * 0.9, top + h / 2);
        g.rotate(-Math.PI / 2);
        g.textAlign = "center";
        g.fillText("Residual", 0, 0);
        g.restore();
      }
    }

    // Each curve's stops for Graph Trace: a fiftieth of the window apart, starting in the middle.
    curveStops = () =>
      curves.map((cv) => {
        const out: Stop[] = [];
        const dx = (w.xmax - w.xmin) / 50;
        for (let i = -25; i <= 25; i++) {
          const x = (w.xmin + w.xmax) / 2 + i * dx;
          const y = cv.f(x);
          if (!Number.isFinite(y)) continue;
          const [sx, sy] = S(X(x), Y(y));
          out.push({ sx, sy, text: `${cv.name}: x = ${shown(x, page.digits)}, y = ${shown(y, page.digits)}` });
        }
        // Start in the middle of the window.
        const mid = Math.floor(out.length / 2);
        return [...out.slice(mid), ...out.slice(0, mid)];
      });

    screen();
    g.textAlign = "right";
    // Hide Text: the lines and shading stay, what they say doesn't (a class can guess the equation first).
    (page.hideText ? [] : labels).forEach((l, i) => {
      g.fillStyle = l.colour;
      g.fillText(l.text, size.w - fs * 0.5, fs * (1.3 + i * 1.25));
      // An equation is the ctrl menu's way to its line too, as on the handheld.
      if (l.under) lineHits.current.push({ under: l.under, box: { x0: size.w - fs * 0.5 - g.measureText(l.text).width, x1: size.w - fs * 0.5, y0: fs * (0.3 + i * 1.25), y1: fs * (1.5 + i * 1.25) }, pts: [] });
    });
    drawTrace();
    drawTexts();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onSay only reports; it needn't redraw
  }, [size, w, page, plot, counts, cats, badSummary, both, values, xs, ys, pts, one, reg, extra, against, resid, residualPlot, vertical, bands, edges, curves, expanded, nums, splitBy, by, summary, fs, picture, captionOf, captionVals, catSplit, catColour, shownBins, tp, room, layout, numFont]);

  // A trace that's ended starts its readout afresh next time.
  useEffect(() => {
    if (!page.trace) said.current = "";
  }, [page.trace]);

  // The axis the counts run along names what they measure (Frequency, z-Quantile …), or the summary list.
  const countTitle = one && !summary ? yAxisTitle({ ...page, plot }) : undefined;
  const axisLabel = (axis: "x" | "y") => {
    const own = axis === "x" ? (page.x ?? page.xSummary) : (page.y ?? page.ySummary);
    // Split categories are named with the list they're split by: "cs / gs", as on the handheld.
    const name = own && catSplit && main === axis ? `${own} / ${page.split}` : own;
    // The axis the plot doesn't run along carries its title when there's no list on it.
    const countsAxis = (vertical ? "x" : "y") === axis;
    const title = countsAxis && main && !(axis === "x" ? page.x : page.y) ? countTitle : undefined;
    return (
      <button
        type="button"
        tabIndex={-1}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onAxis(axis)}
        onPointerEnter={() => {
          if (pointer) pointer.current = { at: "axis", axis };
        }}
        onPointerLeave={() => {
          if (pointer) pointer.current = undefined;
        }}
        onContextMenu={(e) => ctxAt(e, { at: "axis", axis })}
        aria-label={title ? `${axis}-axis: ${title}; add a ${axis} variable` : name ? `${axis} variable ${name}; change` : `Add ${axis} variable`}
        // On the room round the plot: the y-axis's name in a column down the left, the x-axis's under the numbers,
        // in the page's face as the handheld writes them, "Click to add variable" smaller and grey.
        className="absolute flex items-center justify-center overflow-hidden whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 hover:opacity-90 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none"
        style={
          axis === "x"
            ? { left: layout.L, right: 0, bottom: 0, height: (layout.B > 30 * tp ? 22 : 21) * tp }
            : { left: 0, top: 0, width: 21 * tp, height: size.h }
        }
      >
        <span className={axis === "y" ? "-rotate-90" : ""} style={{ fontSize: (name || title ? 17 : 13.5) * tp, lineHeight: 1, color: name || title ? palette.casInk : HINT }}>
          {name ? name : title ? title : "Click to add variable"}
        </span>
      </button>
    );
  };

  /** The nearest point within reach of a place on the canvas. */
  const pointAt = (px: number, py: number): Mark | null => {
    let best: Mark | null = null;
    let bestD = Infinity;
    for (const m of marks.current) {
      const d = Math.hypot(m.sx - px, m.sy - py);
      if (d <= Math.max(m.r * 2, 7) && d < bestD) [best, bestD] = [m, d];
    }
    return best;
  };
  /** Every point's place in its list, drawn as a dot or not. */
  const allIndices = () => [...new Set([...marks.current.map((m) => m.index), ...ghosts.current.map((g) => g.index), ...hots.current.flatMap((h) => h.indices)])];
  const select = (ids: number[]) => onPage((p) => ({ ...p, selected: toggleSelection(p.selected, ids, allIndices()), textSel: undefined }));
  /** What hovering at a place shows: a point's value beside it, else a bar's or a box plot part's above it. */
  const hoverAt = (px: number, py: number): { text: string; x: number; y: number; centre: boolean } | null => {
    const m = pointAt(px, py);
    if (m) return { text: m.tip, x: m.sx + m.r + 2, y: m.sy - m.r, centre: false };
    const h = hots.current.find((t) => px >= t.x0 && px <= t.x1 && py >= t.y0 && py <= t.y1);
    return h ? { text: h.tip, x: h.at[0], y: h.at[1], centre: true } : null;
  };
  /** What's under the pointer, for the ctrl menu: a point, a bar or a box plot's part, then a line Analyze drew (or its equation), else blank plot. */
  const targetAt = (px: number, py: number): DataUnder => {
    if (pointAt(px, py) || hots.current.some((t) => px >= t.x0 && px <= t.x1 && py >= t.y0 && py <= t.y1)) return { at: "point" };
    let best: DataUnder | null = null;
    let bestD = 6;
    for (const h of lineHits.current) {
      if (h.box && px >= h.box.x0 && px <= h.box.x1 && py >= h.box.y0 && py <= h.box.y1) return h.under;
      for (let i = 0; i + 1 < h.pts.length; i++) {
        const [[ax, ay], [bx, by]] = [h.pts[i]!, h.pts[i + 1]!];
        const dx = bx - ax;
        const dy = by - ay;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(ax + t * dx - px, ay + t * dy - py);
        if (d < bestD) [best, bestD] = [h.under, d];
      }
    }
    return best ?? { at: "empty" };
  };
  /** A right-click: the ctrl menu for what's there, as on the handheld. */
  const ctxAt = (e: { preventDefault: () => void }, under: DataUnder) => {
    if (!onCtxMenu) return;
    e.preventDefault();
    if (pointer) pointer.current = under;
    onCtxMenu();
  };
  /** Where a corner of a dragged box is on the axes: x alone for one list, (x, y) for two. */
  const cornerText = (px: number, py: number): string => {
    if (!w || !size.w) return "";
    const f = (v: number) => v.toFixed(3);
    const dataH = residualPlot ? size.h * (2 / 3) : size.h;
    if (vertical) {
      const x = w.xmin + ((size.h - py) / size.h) * (w.xmax - w.xmin);
      return one ? f(x) : `(${f(w.ymin + ((size.w - px) / size.w) * (w.ymax - w.ymin))}, ${f(x)})`;
    }
    const x = w.xmin + (px / size.w) * (w.xmax - w.xmin);
    return one ? f(x) : `(${f(x)}, ${f(w.ymax - (py / dataH) * (w.ymax - w.ymin))})`;
  };

  /**
   * A place on the canvas as values: along the plotted list, and up the other
   * one (two lists), undoing the turn of a plot up the y-axis.
   */
  const valuesAt = (px: number, py: number) => {
    const [lw, lh] = vertical ? [size.h, size.w] : [size.w, size.h];
    const [lx, ly] = vertical ? [lw - py, lh - px] : [px, py];
    const high = residualPlot ? lh * (2 / 3) : lh;
    return { along: w!.xmin + (lx / lw) * (w!.xmax - w!.xmin), up: w!.ymax - (ly / high) * (w!.ymax - w!.ymin) };
  };
  /** A dragged value as the handheld stores it: to three decimals. */
  const three = (v: number) => Number(v.toFixed(3));
  // Which way a point can be dragged: along a numeric list plotted as dots (not counted from a summary list), and
  // up a numeric list against it in a scatter or XY line plot.
  const alongOk = Boolean(onData && !summary && !cats && (plot === "dot" || plot === "scatter" || plot === "xyline"));
  const upOk = Boolean(onData && two && otherV && !otherV.cats && (plot === "scatter" || plot === "xyline"));
  /** The x and y lists' names, by which way the plot runs. */
  const alongKey = vertical ? "y" : "x";
  const upKey = vertical ? "x" : "y";

  const summaryNote = summary ? `, summary list ${summary}` : "";
  const ariaLabel = `Data and statistics: ${PLOT_NAMES[plot]}${main ? ` of ${main === "y" ? page.y : page.x}` : ""}${two ? ` against ${main === "y" ? page.x : page.y}` : ""}${summaryNote}${
    bands ? `, split by ${by ? (by === "x" ? page.x : page.y) : page.split}` : ""
  }${countTitle && main ? `, ${countTitle} on the ${vertical ? "x" : "y"}-axis` : ""}${counts ? `: ${(vertical ? [...counts].reverse() : counts).map((c) => `${c.name} ${shown(c.n, page.digits)}`).join(", ")}` : ""}${
    // The empty page's caption, which the canvas shows as "Caption: …".
    captionOf !== undefined ? `, caption ${captionOf || "none"}` : ""
  }`;

  return (
    <div className="absolute inset-0 flex flex-col bg-casScreen font-casui">
      <div aria-hidden className="h-[0.8cqw] shrink-0" style={{ background: STRIP }} />
      <div ref={area} className="relative min-h-0 flex-1 overflow-hidden">
        <canvas ref={axesCanvas} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
        {axisLabel("y")}
        {axisLabel("x")}
        <div ref={box} className="absolute top-0 right-0" style={{ left: layout.L, bottom: layout.B }}>
          <canvas
            ref={canvas}
            className="absolute inset-0 h-full w-full"
            role="img"
            aria-label={ariaLabel}
            onPointerDown={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const px = e.clientX - r.left;
              const py = e.clientY - r.top;
              // A text first: pick it up to move it.
              const ti = textBoxes.current.findIndex((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
              if (ti >= 0) {
                const t = page.texts![ti]!;
                drag.current = { mode: "text", i: ti, dx: px / r.width - t.x, dy: py / r.height - t.y };
                onPage((p) => ({ ...p, textSel: ti, selected: undefined }));
                e.currentTarget.setPointerCapture(e.pointerId);
                return;
              }
              // Then the movable line: a vertical one slides along x.
              if (page.movable?.vx !== undefined && w) {
                const p = toWorld(e);
                if (Math.abs(p.x - page.movable.vx) <= (w.xmax - w.xmin) * 0.04) {
                  drag.current = { mode: "vslide", cx: 0 };
                  e.currentTarget.setPointerCapture(e.pointerId);
                  return;
                }
              } else if (page.movable && w && !vertical) {
                const p = toWorld(e);
                const { m, b } = page.movable;
                if (Math.abs(m * p.x + b - p.y) <= (w.ymax - w.ymin) * 0.08) {
                  const cx = (w.xmin + w.xmax) / 2;
                  drag.current = { mode: page.movable.lock || Math.abs(p.x - cx) > (w.xmax - w.xmin) * 0.2 ? "turn" : "slide", cx };
                  e.currentTarget.setPointerCapture(e.pointerId);
                  return;
                }
              }
              // Then a point or a bar: a click adds it to what's selected, or lets it go if it's selected
              // already. On nothing, a drag draws a box round points, and a click lets everything go.
              // A point: a click selects it, a drag moves it, changing the data, as on the handheld.
              const hit = pointAt(px, py);
              if (hit && w && (alongOk || upOk)) {
                drag.current = { mode: "point", index: hit.index, x0: px, y0: py, moved: false, along: alongOk, up: upOk };
                e.currentTarget.setPointerCapture(e.pointerId);
                return;
              }
              if (hit) return select([hit.index]);
              const bar = hots.current.find((h) => h.bar && px >= h.x0 && px <= h.x1 && py >= h.y0 && py <= h.y1);
              if (bar) return bar.indices.length ? select(bar.indices) : undefined;
              drag.current = { mode: "box", x0: px, y0: py };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerLeave={() => {
              setHover(null);
              if (pointer) pointer.current = undefined;
            }}
            onContextMenu={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              ctxAt(e, targetAt(e.clientX - r.left, e.clientY - r.top));
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              const r = e.currentTarget.getBoundingClientRect();
              const [px, py] = [e.clientX - r.left, e.clientY - r.top];
              if (!d && pointer) pointer.current = targetAt(px, py);
              if (!d) return setHover(hoverAt(px, py));
              if (d.mode === "box") return setLasso({ x0: d.x0, y0: d.y0, x1: px, y1: py });
              if (d.mode === "point") {
                if (Math.abs(px - d.x0) + Math.abs(py - d.y0) > 3) d.moved = true;
                if (!d.moved || !w) return;
                const v = valuesAt(px, py);
                const next: { index: number; x?: number; y?: number } = { index: d.index };
                if (d.along) next[alongKey] = three(v.along);
                if (d.up) next[upKey] = three(v.up);
                setNudge(next);
                // Where it is, beside it: (x, y) for two lists, as the handheld shows it while dragging.
                const at = (key: "x" | "y") => (next[key] ?? (key === "x" ? xv : yv)?.nums[d.index] ?? NaN).toFixed(3);
                setHover({ text: d.up ? `(${at("x")}, ${at("y")})` : at(alongKey), x: px + fs * 0.6, y: py - fs * 0.3, centre: false });
                return;
              }
              if (d.mode === "text") {
                const r = e.currentTarget.getBoundingClientRect();
                const x = Math.min(0.95, Math.max(0, (e.clientX - r.left) / r.width - d.dx));
                const y = Math.min(0.95, Math.max(0, (e.clientY - r.top) / r.height - d.dy));
                onPage((p) => ({ ...p, texts: (p.texts ?? []).map((t, j) => (j === d.i ? { ...t, x, y } : t)) }));
                return;
              }
              if (!page.movable || !w) return;
              const p = toWorld(e);
              if (d.mode === "vslide") return onPage((q) => (q.movable ? { ...q, movable: { ...q.movable, vx: Number(p.x.toPrecision(6)) } } : q));
              const { m, b, lock } = page.movable;
              const set = (m2: number, b2: number) => onPage((q) => (q.movable ? { ...q, movable: { ...q.movable, m: m2, b: b2 } } : q));
              if (lock) set(p.x ? p.y / p.x : m, 0);
              else if (d.mode === "slide") set(m, p.y - m * p.x);
              else {
                // Turn about the line's point at the middle of the window.
                const cy = m * d.cx + b;
                const m2 = p.x !== d.cx ? (p.y - cy) / (p.x - d.cx) : m;
                set(m2, cy - m2 * d.cx);
              }
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              drag.current = null;
              if (d?.mode === "point") {
                if (!d.moved || !nudge) return select([d.index]);
                const changes = (["x", "y"] as const).flatMap((key) => {
                  const name = key === "x" ? page.x : page.y;
                  const value = nudge[key];
                  return name && value !== undefined ? [{ name, index: d.index, value }] : [];
                });
                onData?.(changes);
                // The point moved stays selected, as on the handheld.
                onPage((p) => ({ ...p, selected: p.selected === "all" || p.selected?.includes(d.index) ? p.selected : [d.index], textSel: undefined }));
                // Should the lists not change (a formula's values), the point goes back.
                const mine = nudge;
                setTimeout(() => setNudge((n) => (n === mine ? null : n)), 3000);
                return;
              }
              if (d?.mode !== "box") return;
              setLasso(null);
              const r = e.currentTarget.getBoundingClientRect();
              const [px, py] = [e.clientX - r.left, e.clientY - r.top];
              if (Math.abs(px - d.x0) + Math.abs(py - d.y0) <= 4) {
                if (page.selected || page.textSel !== undefined) onPage((p) => ({ ...p, selected: undefined, textSel: undefined }));
                return;
              }
              const [x0, x1] = [Math.min(d.x0, px), Math.max(d.x0, px)];
              const [y0, y1] = [Math.min(d.y0, py), Math.max(d.y0, py)];
              const ids = [...marks.current, ...ghosts.current].filter((m) => m.sx >= x0 && m.sx <= x1 && m.sy >= y0 && m.sy <= y1).map((m) => m.index);
              if (ids.length) onPage((p) => ({ ...p, selected: toggleSelection(p.selected, ids, allIndices(), true), textSel: undefined }));
            }}
            style={{ cursor: hover ? "pointer" : "default" }}
          />
          {/* What the pointer is over, as the handheld labels it: a point's value or coordinates beside it, a bar's or a box plot part's above it. */}
          {hover && !lasso && (
            <div
              aria-hidden
              className="pointer-events-none absolute whitespace-nowrap font-casmath text-casInk"
              style={{ left: hover.x, top: hover.y, fontSize: fs, transform: hover.centre ? "translate(-50%, -100%)" : "translate(0, -100%)" }}
            >
              {hover.text}
            </div>
          )}
          {/* A box dragged round points: dashed, with where its sides are on the axes at two corners. */}
          {lasso && (
            <>
              <div
                aria-hidden
                className="pointer-events-none absolute border border-dashed border-casInk"
                style={{ left: Math.min(lasso.x0, lasso.x1), top: Math.min(lasso.y0, lasso.y1), width: Math.abs(lasso.x1 - lasso.x0), height: Math.abs(lasso.y1 - lasso.y0) }}
              />
              {[
                [lasso.x0, lasso.y0],
                [lasso.x1, lasso.y1],
              ].map(([x, y], k) => (
                <div
                  key={k}
                  aria-hidden
                  className="pointer-events-none absolute whitespace-nowrap font-casmath text-casInk"
                  style={{ left: x! + 3, top: y!, fontSize: fs * 0.9, transform: "translate(0, -100%)" }}
                >
                  {cornerText(x!, y!)}
                </div>
              ))}
            </>
          )}
          {/* Insert Slider: the Graphs page's sliders, for variables in a plotted function or value. */}
          {(page.sliders ?? []).map((sl, k) => (
            <SliderView
              key={sl.name}
              slider={sl}
              index={k}
              fs={fs}
              size={size}
              active={false}
              onValue={(v, final) => onSlider?.(sl.name, v, final)}
              onTyped={(text) => onSliderTyped?.(sl.name, text)}
              onMenu={(x, y) => {
                const r = box.current!.getBoundingClientRect();
                setSliderMenu({ name: sl.name, x: x - r.left, y: y - r.top });
              }}
            />
          ))}
          {sliderMenu && (
            <SliderMenu
              slider={page.sliders?.find((sl) => sl.name === sliderMenu.name)}
              at={sliderMenu}
              fs={fs}
              without={["move", "animate"]}
              onPick={(action) => {
                setSliderMenu(null);
                onSliderAction?.(sliderMenu.name, action);
              }}
              onClose={() => setSliderMenu(null)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/** Whether the page's plot is one Select All Points works on. */
export const pointPlot = (plot: DataStatsPage["plot"]) => POINT_PLOTS.includes(plot);
