// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Data & Statistics, the numbers behind each plot: five-number summaries and
 * outliers for box plots, histogram bins, dot-plot stacks, normal scores,
 * and the window that fits the data. Pure, so they're tested on their own.
 */
import { formatFloat } from "../engine/format";
import type { GraphWindow } from "../graphs/model";
import type { CategoryOrder, DataPlot, DataStatsPage, HistScale } from "../state/document";

/** Quartiles as the handheld works them out: medians of the lower and upper halves (the median left out when n is odd). */
export function fiveNumber(values: number[]) {
  const v = values.slice().sort((a, b) => a - b);
  const med = (a: number[]) => (a.length % 2 ? a[(a.length - 1) / 2]! : (a[a.length / 2 - 1]! + a[a.length / 2]!) / 2);
  const half = Math.floor(v.length / 2);
  return { min: v[0]!, q1: med(v.slice(0, half)), median: med(v), q3: med(v.slice(v.length - half)), max: v.at(-1)! };
}

/** The box plot: whiskers stop at the last value within 1.5·IQR of the box (the rest are outliers), unless extended. */
export function boxPlot(values: number[], extend = false) {
  const f = fiveNumber(values);
  if (extend) return { ...f, lo: f.min, hi: f.max, outliers: [] as number[] };
  const iqr = f.q3 - f.q1;
  const inside = values.filter((x) => x >= f.q1 - 1.5 * iqr && x <= f.q3 + 1.5 * iqr);
  return { ...f, lo: Math.min(...inside), hi: Math.max(...inside), outliers: values.filter((x) => !inside.includes(x)) };
}

/** A number with its float noise rounded off (0.30000000000000004 → 0.3), so bin edges and windows read as typed. */
const clean = (x: number) => (Number.isFinite(x) ? Number(x.toPrecision(12)) : x);

/**
 * The handheld's own bins (checked on a real CX II CAS): the width is the
 * largest 1, 2 or 5 × 10^k that is at most a tenth of the data's range
 * ({0,10} → 1, {0,25} → 2, {0,3.7} → 0.2), and never under 1 when every
 * value is a whole number ({1,2,3} → 1, not 0.2). The bins start at the
 * smallest value, and Equal Bin Width's Alignment shows the edge a bin before
 * it ({5,…,30} → 3, so 5, 7, 9 …); but when the smallest value is at or
 * above zero and less than a bin above it, the bins line up on zero instead
 * ({1,26} → 0, 2, 4 …; {0,25} → 0), except whole numbers in bins of 1,
 * which keep the bin before ({0,10} → −1, {0,10.5} → 0). Data all the same value get one bin
 * centred on it: 1 wide for a whole number, 10 wide otherwise.
 */
export function autoBins(values: number[]): { width: number; start: number } {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  if (hi === lo) {
    const width = Number.isInteger(lo) ? 1 : 10;
    return { width, start: clean(lo - width / 2) };
  }
  const raw = (hi - lo) / 10;
  const p = 10 ** Math.floor(Math.log10(raw) + 1e-9);
  const fit = clean([5, 2, 1].map((k) => k * p).find((w) => w <= raw * (1 + 1e-9)) ?? p);
  const whole = values.every(Number.isInteger);
  const width = whole ? Math.max(fit, 1) : fit;
  return { width, start: !(whole && width === 1) && lo >= 0 && lo - width < 0 ? 0 : clean(lo - width) };
}

/**
 * A histogram's x window, as the handheld fits it (checked on a real CX II
 * CAS): always two bins' width more than the bins span, starting half a bin
 * below the multiple of the width under the smallest value. So {0,10} in
 * bins of 1 shows −0.5…12.5, and {5,30} in bins of 2 (from 5) 3…33. Data
 * all the same value show three bins' width round the multiple of the width
 * nearest it ({3,3,3} → 1.5…4.5, {7.5,7.5} → −5…25).
 */
export function histogramWindowX(values: number[], bins: { width: number; start: number }): [number, number] {
  const w = bins.width;
  const lo = Math.min(...values);
  if (lo === Math.max(...values)) {
    const c = Math.round(lo / w) * w;
    return [clean(c - 1.5 * w), clean(c + 1.5 * w)];
  }
  const bars = histogram(values, bins);
  const n = bars.length ? Math.round((bars.at(-1)!.to - bars[0]!.from) / w) : 1;
  const xmin = clean(Math.floor(lo / w + 1e-9) * w - w / 2);
  return [xmin, clean(xmin + (n + 2) * w)];
}

export function histogram(values: number[], bins: { width: number; start: number }) {
  const counts = new Map<number, number>();
  for (const x of values) {
    const i = Math.floor((x - bins.start) / bins.width + 1e-9);
    counts.set(i, (counts.get(i) ?? 0) + 1);
  }
  return [...counts].map(([i, n]) => ({ from: bins.start + i * bins.width, to: bins.start + (i + 1) * bins.width, n })).sort((a, b) => a.from - b.from);
}

/**
 * The bars' heights for Histogram Scale: Count (how many values), Percent
 * (of all the values) or Density (so the bars' areas add up to 1).
 */
export function histogramBars(values: number[], bins: { width: number; start: number }, scale: HistScale = "count") {
  const k = scale === "percent" ? 100 / values.length : scale === "density" ? 1 / (values.length * bins.width) : 1;
  return histogram(values, bins).map((b) => ({ ...b, h: b.n * k }));
}

/** The normal curve's height at x, on the same scale as the histogram's bars. */
export function normalCurve(x: number, mean: number, sd: number, n: number, width: number, scale: HistScale = "count") {
  const pdf = Math.exp(-0.5 * ((x - mean) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));
  return pdf * (scale === "density" ? 1 : scale === "percent" ? 100 * width : n * width);
}

/**
 * What the y-axis says for a one-list plot, as on the handheld: a histogram's
 * scale ("Frequency" for Count) and a normal probability plot's z-Quantile.
 * Dot and box plots have none: their y-axis still offers to add a variable.
 */
export function yAxisTitle(page: Pick<DataStatsPage, "plot" | "histScale">): string | undefined {
  if (page.plot === "bar") return "Frequency";
  if (page.plot === "histogram") return page.histScale === "percent" ? "Percent" : page.histScale === "density" ? "Density" : "Frequency";
  if (page.plot === "normprob") return "z-Quantile";
  return undefined;
}

/** Dot plot: each value's height in its stack (equal values stack up). */
export function dotStacks(values: number[]): [number, number][] {
  const seen = new Map<number, number>();
  return values.map((x) => {
    const h = (seen.get(x) ?? 0) + 1;
    seen.set(x, h);
    return [x, h];
  });
}

/** Normal probability plot: each sorted value against its normal score, z of (i − 0.5)/n. */
export function normalScores(values: number[]): [number, number][] {
  const v = values.slice().sort((a, b) => a - b);
  return v.map((x, i) => [x, invNorm((i + 0.5) / v.length)]);
}

/** Inverse standard normal (Acklam's approximation, relative error < 1.2e-9). */
export function invNorm(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  }
  if (p > 1 - lo) return -invNorm(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
}

/** The data's range with a tenth of it either side, as the handheld scales a plot (checked on a real CX II CAS: 1…12 shows −0.1…13.1). */
const pad = (lo: number, hi: number, k = 0.1): [number, number] => {
  const span = hi - lo || Math.abs(lo) || 1;
  return [lo - span * k, hi + span * k];
};

/** Which plots take one list and which take two. */
export const ONE_VAR: DataPlot[] = ["dot", "box", "histogram", "normprob"];
/** The plots for categorical data (a list of text). */
export const CAT_PLOTS: DataPlot[] = ["dotchart", "bar", "pie"];

/**
 * A list's values as the engine prints them: numbers, or, when the list
 * holds any text, categories, as the handheld treats a column of strings.
 * In a categorical list a number is a category too, and undef (an empty
 * cell) is "", kept so the values still line up with a summary list.
 */
export function parseValues(raw: string): Values {
  const body = raw.trim().replace(/^\[|\]$/g, "");
  if (!body) return { nums: [] };
  const items: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (ch === '"' && body[i - 1] !== "\\") quoted = !quoted;
    if (ch === "," && !quoted) {
      items.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  items.push(cur.trim());
  const text = (s: string) => /^".*"$/s.test(s);
  if (!items.some(text)) return { nums: toNumbers(items) };
  const cats = items.map((s) => {
    if (!s || s === "undef") return "";
    if (text(s)) return s.slice(1, -1).replace(/\\"/g, '"');
    const n = toNumbers([s])[0]!;
    return Number.isNaN(n) ? s : String(n);
  });
  return { nums: [], cats, text: items.map(text) };
}

function toNumbers(items: string[]): number[] {
  return items.map((s) => {
    // Giac prints a negative zero as "0.-000000000000000".
    if (/^0\.-0+$/.test(s)) return 0;
    const v = s.replace(/e\+?/, "e");
    return /^-?[\d.]+(e-?\d+)?$/.test(v) ? Number(v) : NaN;
  });
}

/**
 * Each category and how many there are, in the order asked for (Sort):
 * as they first appear in the list, most first, or A–Z. With a summary
 * list, each category counts its summary value instead of 1.
 */
export function categoryCounts(cats: string[], summary?: number[], order: CategoryOrder = "list"): { name: string; n: number }[] {
  const counts = new Map<string, number>();
  cats.forEach((c, i) => {
    if (!c) return;
    const k = summary ? summary[i] : 1;
    if (k === undefined || !Number.isFinite(k)) return;
    counts.set(c, (counts.get(c) ?? 0) + k);
  });
  const out = [...counts].map(([name, n]) => ({ name, n }));
  // Value Order puts the biggest first, so a bar chart reads as a Pareto chart.
  if (order === "value") out.sort((a, b) => b.n - a.n);
  // Alpha Order compares the text, digits too: "12" comes before "2" (checked on a real CX II CAS).
  else if (order === "alpha") out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

/**
 * Split Categories by Variable on a categorical plot: for each category, how
 * many of it fall in each of the split list's groups (with a summary list,
 * their summary values). The groups go A–Z, as the handheld's key lists them
 * (checked on a real CX II CAS).
 */
export function splitCounts(cats: string[], groups: string[], summary?: number[]): { groups: string[]; n: (cat: string, group: string) => number } {
  const names = [...new Set(groups.filter((g, i) => g && cats[i]))].sort((a, b) => a.localeCompare(b));
  const counts = new Map<string, number>();
  cats.forEach((c, i) => {
    const g = groups[i];
    if (!c || !g) return;
    const k = summary ? summary[i] : 1;
    if (k === undefined || !Number.isFinite(k)) return;
    counts.set(`${c}\u0000${g}`, (counts.get(`${c}\u0000${g}`) ?? 0) + k);
  });
  return { groups: names, n: (cat, group) => counts.get(`${cat}\u0000${group}`) ?? 0 };
}

/** A pie chart's slices, clockwise from three o'clock as the handheld starts them (checked on a real CX II CAS): each one's share and its start and end angles (radians). */
export function pieSlices(counts: { name: string; n: number }[]) {
  const total = counts.reduce((s, c) => s + Math.max(0, c.n), 0) || 1;
  let at = 0;
  return counts.map((c) => {
    const share = Math.max(0, c.n) / total;
    const slice = { ...c, share, from: at, to: at + share * Math.PI * 2 };
    at = slice.to;
    return slice;
  });
}

/**
 * Each value repeated as often as its summary (frequency) list says, for the
 * one-list plots. Frequencies must be whole numbers, 0 or more; returns
 * null when one isn't.
 */
export function expandSummary(values: number[], freq: number[]): number[] | null {
  const out: number[] = [];
  for (let i = 0; i < Math.min(values.length, freq.length); i++) {
    const k = freq[i]!;
    if (!Number.isInteger(k) || k < 0) return null;
    for (let j = 0; j < k; j++) out.push(values[i]!);
  }
  return out;
}

/**
 * The plot drawn for the data: a page keeps the plot it was given, but a
 * categorical list can't make a dot plot and numbers can't make a pie chart,
 * so each falls back to the handheld's default for its kind of data (a dot
 * chart, or a bar chart from a summary list; a dot plot, or a histogram from one).
 */
export function effectivePlot(page: Pick<DataStatsPage, "plot" | "y" | "ySummary">, categorical: boolean): DataPlot {
  if (categorical) {
    // A numeric y against categories plots each category's values in its own column.
    if (page.y) return "scatter";
    return CAT_PLOTS.includes(page.plot) ? page.plot : page.ySummary ? "bar" : "dotchart";
  }
  if (CAT_PLOTS.includes(page.plot)) return page.ySummary ? "histogram" : page.y ? "scatter" : "dot";
  // One list (numbers split by a list of categories is one list too) can't make a scatter plot.
  if (!page.y && (page.plot === "scatter" || page.plot === "xyline")) return page.ySummary ? "histogram" : "dot";
  return page.plot;
}

/** A dot or bar chart's window: a column for each category, and room above the tallest. */
export function categoryWindow(counts: { n: number }[], plot: DataPlot, summary = false): GraphWindow {
  // A summary list's totals can be anything, so its bars get the room a scatter plot would: the range from 0 to
  // the furthest total with a tenth either side, 0 drawn across (checked on a real CX II CAS: 8, 3, 2 show −0.8 to 8.8).
  if (summary && plot === "bar") {
    const lo = Math.min(0, ...counts.map((c) => c.n));
    const hi = Math.max(0, ...counts.map((c) => c.n));
    const span = hi - lo || 1;
    return { xmin: -0.5, xmax: counts.length - 0.5, ymin: lo - span * 0.1, ymax: hi + span * 0.1, xscl: 1, yscl: 1 };
  }
  const top = Math.max(1, ...counts.map((c) => c.n));
  // Half a column either side of the first and last, and a tenth above the tallest bar, as the handheld lays them
  // out (checked on a real CX II CAS: counts 4, 2, 2 reach 4.4).
  return { xmin: -0.5, xmax: counts.length - 0.5, ymin: 0, ymax: plot === "dotchart" ? top + 1 : top * 1.1, xscl: 1, yscl: 1 };
}

/** The window that fits the data for the page's plot (Zoom – Data). */
export function fitWindow(page: DataStatsPage, xs: number[], ys: number[]): GraphWindow {
  // A histogram's window takes in its automatic bars, with room either side, as the handheld fits it; the
  // student's own bins leave the x range where it was (checked on a real CX II CAS: {1,26} in bins of 3 from
  // 0.5 still shows −1…31), while the height follows the bars drawn.
  const [xmin, xmax] = page.plot === "histogram" && xs.length ? histogramWindowX(xs, autoBins(xs)) : pad(Math.min(...xs), Math.max(...xs));
  let y: [number, number];
  if (page.plot === "dot") y = [0, Math.max(...dotStacks(xs).map(([, h]) => h)) + 1];
  else if (page.plot === "box") y = [0, 1];
  else if (page.plot === "histogram") y = [0, Math.max(...histogramBars(xs, page.bins ?? autoBins(xs), page.histScale).map((b) => b.h)) * 1.15];
  else if (page.plot === "normprob") y = pad(...([Math.min(...normalScores(xs).map((s) => s[1])), Math.max(...normalScores(xs).map((s) => s[1]))] as [number, number]));
  else y = pad(Math.min(...ys), Math.max(...ys));
  return { xmin, xmax, ymin: y[0], ymax: y[1], xscl: 1, yscl: 1 };
}

/** Round tick positions across [lo, hi]. */
export function ticks(lo: number, hi: number, target = 6): number[] {
  const raw = (hi - lo) / target;
  if (!(raw > 0) || !Number.isFinite(raw)) return [];
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(Math.abs(t) < step * 1e-9 ? 0 : t);
  return out;
}

/** A tick on an axis: where it is, and its number when it's one of the numbered ones (the rest are short and bare). */
export type AxisMark = { at: number; label?: string };

/**
 * One axis's ticks as the handheld draws them (checked on a real CX II CAS): a
 * short tick at every multiple of a 1, 2 or 5 × 10^k step at least 12 of its
 * pixels apart, and a number on every nth of them, n the fewest that keeps the
 * numbers apart (their width and 6 pixels across, 36 pixels up the side). With 0
 * in view the numbered ticks count from 0 (−3, 0, 3); otherwise from the first
 * tick, numbering the middle one of each run (1.0, 2.5, 4.0 in ticks of 0.5).
 * Up the side of a plot's counts or second list it numbers no more than three
 * ticks (maxLabels: 0, 2, 4 for counts to 5).
 * Every number has the step's decimals ("1.0", "1.5"). A count only takes
 * whole steps, and a histogram's own axis whole bins (`step`). Lengths are in
 * the handheld's pixels; `labelWidth` measures a number in them.
 */
export function axisMarks(
  lo: number,
  hi: number,
  length: number,
  o: { vertical: boolean; labelWidth: (s: string) => number; step?: "whole" | number; suffix?: string; maxLabels?: number },
): AxisMark[] {
  const range = hi - lo;
  if (!(range > 0) || !Number.isFinite(range) || !(length > 0)) return [];
  const per = length / range;
  let s = NaN;
  const base = typeof o.step === "number" && o.step > 0 ? o.step : 1;
  for (let e = Math.floor(Math.log10(12 / per / base)) - 1; e < 400 && Number.isNaN(s); e++)
    for (const k of [1, 2, 5]) {
      const step = clean(base * k * 10 ** e);
      if ((o.step === "whole" || typeof o.step === "number") && step < base - 1e-12) continue;
      if (step * per >= 12 - 1e-9) {
        s = step;
        break;
      }
    }
  if (!Number.isFinite(s)) return [];
  let d = 0;
  while (d < 12 && Math.abs(Math.round(s * 10 ** d) - s * 10 ** d) > 1e-6) d++;
  const text = (t: number) => `${(Math.abs(t) < s * 1e-9 ? 0 : t).toFixed(d).replace(/^-/, "−")}${o.suffix ?? ""}`;
  const first = Math.ceil(lo / s - 1e-9);
  const last = Math.floor(hi / s + 1e-9);
  if (last < first || last - first > 2000) return [];
  const idx = Array.from({ length: last - first + 1 }, (_, j) => first + j);
  const need = o.vertical ? 36 : Math.max(...idx.map((i) => o.labelWidth(text(clean(i * s))))) + 6;
  const zero = first <= 0 && last >= 0;
  const isNumbered = (i: number, n: number) => (zero ? ((i % n) + n) % n === 0 : (i - first) % n === Math.floor((n - 1) / 2));
  let n = 1;
  while (n < idx.length && (n * s * per < need - 1e-9 || idx.filter((i) => isNumbered(i, n)).length > (o.maxLabels ?? Infinity))) n++;
  return idx.map((i) => {
    const at = clean(i * s);
    return isNumbered(i, n) ? { at, label: text(at) } : { at };
  });
}

/**
 * The room round a plot, in the handheld's pixels, as it lays the page out
 * (checked on a real CX II CAS): 21 for an axis's name alone, the left side
 * growing to hold its numbers (35 and the widest number's ink) and a column for
 * the split list's category names (21 more); the foot 43 with numbers or names
 * under the plot, 21 without.
 */
export function plotMargins(o: { leftLabels: number | null; bandNames?: boolean; bottomLabels: boolean }): { left: number; bottom: number } {
  return { left: (o.bandNames ? 21 : 0) + (o.leftLabels === null ? 21 : 35 + o.leftLabels), bottom: o.bottomLabels ? 43 : 21 };
}

/** A regression's own equation (from stats.ts or stats-tests.ts, our numbers) as a function of x. */
export function equationFn(eqn: string): (x: number) => number {
  const js = eqn
    .replace(/\^/g, "**")
    .replace(/\bln\(/g, "Math.log(")
    .replace(/\bsin\(/g, "Math.sin(")
    .replace(/ℯ\*\*/g, "Math.E**")
    // The logistic equation's −b with b already negative: "--" would be JavaScript's decrement.
    .replace(/-(?=-)/g, "- ");
  // Only digits, x, operators and those Math names come from our equations; anything else is refused.
  if (!/^[\d\s.e+\-*/()x]*$/.test(js.replace(/Math\.(log|sin|E)/g, ""))) return () => NaN;
  try {
    return new Function("x", `return ${js};`) as (x: number) => number;
  } catch {
    return () => NaN;
  }
}

/** Each point's residual from a curve: the point's y less the curve's, by x. */
export function residuals(pts: [number, number][], f: (x: number) => number): [number, number][] {
  return pts.map(([x, y]) => [x, y - f(x)] as [number, number]).filter(([, r]) => Number.isFinite(r));
}

/** A list's values: numbers, or categories (text). */
/** A list's values: numbers, or categories when it holds text (text: which entries were text, not numbers). */
export type Values = { nums: number[]; cats?: string[]; text?: boolean[] };

/**
 * Force Numeric (the list's numbers; every text entry is left out, even "12",
 * so a list of text has no numeric data, checked on a real CX II CAS) and
 * Force Categorical (each number a category of its own).
 */
export function forceValues(v: Values, force?: "num" | "cat"): Values {
  if (force === "num" && v.cats)
    return { nums: v.cats.map((c, i) => (c.trim() && !v.text?.[i] ? Number(c.replace(/−/g, "-")) : NaN)) };
  if (force === "cat" && !v.cats) return { nums: [], cats: v.nums.map((n) => (Number.isFinite(n) ? String(n) : "")) };
  return v;
}

/**
 * Which list the plot is of, as the handheld lays it out: x alone plots
 * along the x-axis, y alone up the y-axis. Numbers on one axis and
 * categories on the other are one list split by the other (by: the
 * categories' axis): a dot plot, box plot … of the numbers for each
 * category, in a band of its own (checked on a real CX II CAS). Two lists
 * of numbers make a scatter plot (two). Two categorical lists can't be
 * plotted against each other.
 */
export function layoutOf(x: Values | null, y: Values | null): { main: "x" | "y"; two: boolean; by?: "x" | "y" } | "bothCat" | null {
  if (!x && !y) return null;
  if (x && !y) return { main: "x", two: false };
  if (!x && y) return { main: "y", two: false };
  if (x!.cats && y!.cats) return "bothCat";
  if (x!.cats) return { main: "y", two: false, by: "x" };
  if (y!.cats) return { main: "x", two: false, by: "y" };
  return { main: "x", two: true };
}

/** Variable Bin Width: a bar between each pair of boundaries (the last takes its right edge too), scaled as Histogram Scale asks. */
export function edgeBars(values: number[], edges: number[], scale: HistScale = "count") {
  const e = [...new Set(edges.filter(Number.isFinite))].sort((a, b) => a - b);
  const n = values.length || 1;
  return e.slice(0, -1).map((from, i) => {
    const to = e[i + 1]!;
    const last = i === e.length - 2;
    const count = values.filter((v) => v >= from && (v < to || (last && v === to))).length;
    const h = scale === "percent" ? (count * 100) / n : scale === "density" ? count / (n * (to - from)) : count;
    return { from, to, n: count, h };
  });
}

/** Split Categories by Variable: the values in each category of the split list, in alpha order (checked on a real CX II CAS). */
export function splitGroups(values: number[], groups: string[]): { name: string; values: number[] }[] {
  const out = new Map<string, number[]>();
  values.forEach((v, i) => {
    const g = groups[i];
    if (!g || !Number.isFinite(v)) return;
    out.set(g, [...(out.get(g) ?? []), v]);
  });
  return [...out].map(([name, vs]) => ({ name, values: vs })).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * A categorical chart's columns, bottom to top in the drawing's own terms: down the y-axis the first category is at
 * the top, so they run the other way up; a pie keeps its order (checked on a real CX II CAS).
 */
export function columnOrder<T>(counts: T[], vertical: boolean, plot: DataPlot): T[] {
  return vertical && plot !== "pie" ? [...counts].reverse() : counts;
}

/**
 * Two categorical lists after a change of variables: the axis the new list takes the place of. A categorical list
 * added on the other axis of a categorical chart empties the axis that was there (checked on a real CX II CAS); with
 * neither changed (a page opened that way) nothing goes.
 */
export function replacedAxis(before: { x?: string; y?: string }, now: { x?: string; y?: string }): "x" | "y" | null {
  return now.y !== before.y ? "x" : now.x !== before.x ? "y" : null;
}

/** A colour four fifths of the way to white: how the handheld fills a selected category's dots, bars and slices. */
export function paleOf(hex: string, fallback = "#d3e6fb"): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return fallback;
  return `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.2 + 255 * 0.8).toString(16).padStart(2, "0")).join("")}`;
}

/** A window across: x and y swapped, for a plot drawn up the y-axis. */
export const swapWindow = (w: GraphWindow): GraphWindow => ({ xmin: w.ymin, xmax: w.ymax, ymin: w.xmin, ymax: w.xmax, xscl: w.yscl, yscl: w.xscl });

/** Plots drawn as points, which Select All Points and clicking work on. */
export const POINT_PLOTS: DataPlot[] = ["dot", "normprob", "scatter", "xyline", "dotchart"];

/** What the page's lists turned out to be, which the menu needs and only the fetched data can tell. */
export type DataInfo = {
  /** Whether each list holds text, before Force Numeric or Force Categorical. */
  xText: boolean;
  yText: boolean;
  /** The list the plot is of (null: none), whether it's categorical after forcing, and whether there's a second list. */
  main: "x" | "y" | null;
  categorical: boolean;
  two: boolean;
  /** Numbers split by a list of categories on the other axis: that axis. */
  by?: "x" | "y" | null;
  /** A histogram's bins as drawn (the student's, or the automatic ones), which Equal Bin Width opens on. */
  bins?: { width: number; start: number } | null;
};
export const NO_INFO: DataInfo = { xText: false, yText: false, main: null, categorical: false, two: false, by: null };

/** The page as its main list sees it: the other list as y, and the summary list on the other axis. */
export function logicalPage(p: DataStatsPage, info: Pick<DataInfo, "main" | "two">): Pick<DataStatsPage, "plot" | "y" | "ySummary"> {
  return { plot: p.plot, y: info.two ? (info.main === "y" ? p.x : p.y) : undefined, ySummary: info.main === "y" ? p.xSummary : p.ySummary };
}

/**
 * What the residuals are measured from: what Analyze added last, as the handheld measures them from
 * the selected curve (checked on a real CX II CAS: a function plotted after a linear regression greys
 * Show Residual Squares), else the regression, the movable line, then the first function.
 */
export function residualSource(p: Pick<DataStatsPage, "lastAdded" | "regression" | "movable" | "functions">): "regression" | "movable" | "functions" | null {
  const has = { regression: Boolean(p.regression), movable: Boolean(p.movable && p.movable.vx === undefined), functions: Boolean(p.functions?.length), values: false };
  if (p.lastAdded && has[p.lastAdded]) return p.lastAdded as "regression" | "movable" | "functions";
  return has.regression ? "regression" : has.movable ? "movable" : has.functions ? "functions" : null;
}

/**
 * A number in what Analyze writes on the plot (an equation, a plotted value, a sum of squares): as
 * the handheld's Float 6 (Auto) or the page's Float n, "1.10983", "0.005496", "5." (checked on a real CX II CAS).
 */
export function labelNumber(v: number, digits = "Auto"): string {
  const m = /^Float(\d+)$/.exec(digits);
  return formatFloat(v, m ? Number(m[1]) : 6).replace(/-/g, "−");
}

/**
 * A regression's equation as the handheld writes it on the plot: "y = 1.10983·x+2.04981", each
 * number as labelNumber shows it, a negative one after its plus ("+-0.011723", checked on a real CX
 * II CAS), and x², x³, x⁴ raised.
 */
export function equationLabel(eqn: string, digits = "Auto"): string {
  const text = eqn
    .replace(/\d+\.\d*(?:e[+-]?\d+)?|\d+e[+-]?\d+/g, (n) => labelNumber(Number(n), digits).replace(/^−/, "-"))
    .replace(/\^([234])(?![\d.])/g, (_, d: string) => "²³⁴"[Number(d) - 2]!)
    .replace(/\*/g, "·")
    .replace(/-/g, "−");
  return `y = ${text}`;
}
