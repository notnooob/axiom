// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
/**
 * The Graphs page's state and window presets. Functions are defined in the
 * engine as f1(x), f2(x) …, so a Calculator page in the same problem can use
 * them, as on the handheld.
 */
export type GraphWindow = {
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
  xscl: number;
  yscl: number;
  /**
   * An end the handheld keeps as typed, such as Zoom – Trig's 2*π: shown in
   * Window Settings and at the axis's end while the number is still v.
   */
  text?: Partial<Record<"xmin" | "xmax" | "ymin" | "ymax", { s: string; v: number }>>;
  /** A scale typed in Window Settings rather than Auto: Zoom – In and Out keep it. */
  fixed?: { x?: boolean; y?: boolean };
};

/** A window end as the handheld writes it: its text if it has one, else up to 13 decimal places (−6.6666666666667, 13.3333333333333). */
export function windowValue(w: GraphWindow, k: "xmin" | "xmax" | "ymin" | "ymax"): string {
  const t = w.text?.[k];
  if (t && t.v === w[k]) return t.s;
  return windowNumber(w[k]);
}

/**
 * A Window Settings field's value: a number, or arithmetic on numbers and π
 * (2*π, -π/2, 10^2), as the handheld takes there. NaN when it isn't one.
 */
export function windowInput(text: string): number {
  const src = text.replace(/\s+/g, "").replace(/[−–]/g, "-").replace(/·|×/g, "*").replace(/÷/g, "/").replace(/ᴇ/g, "E");
  let i = 0;
  const peek = () => src[i];
  const num = (): number => {
    if (peek() === "(") {
      i++;
      const v = sum();
      if (src[i++] !== ")") return NaN;
      return v;
    }
    if (peek() === "π") { i++; return Math.PI; }
    const m = /^(\d+\.?\d*|\.\d+)(E[-+]?\d+)?/.exec(src.slice(i));
    if (!m) return NaN;
    i += m[0].length;
    return Number(m[0]);
  };
  const unary = (): number => (peek() === "-" ? (i++, -unary()) : peek() === "+" ? (i++, unary()) : power());
  const power = (): number => {
    const b = num();
    if (peek() === "^") { i++; return b ** unary(); }
    // A number followed by π or a bracket multiplies it (2π).
    if (peek() === "π" || peek() === "(") return b * power();
    return b;
  };
  const product = (): number => {
    let v = unary();
    while (peek() === "*" || peek() === "/") v = src[i++] === "*" ? v * unary() : v / unary();
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (peek() === "+" || peek() === "-") v = src[i++] === "+" ? v + product() : v - product();
    return v;
  };
  const v = sum();
  return i === src.length && src.length > 0 ? v : NaN;
}

/**
 * A typed window end kept as the handheld keeps it: −1/3 stays −1/3, and a
 * product gets its * (2π is 2*π; checked on a real CX II CAS).
 */
export function windowText(typed: string): string {
  return typed
    .trim()
    .replace(/−/g, "-")
    .replace(/[·×]/g, "*")
    .replace(/(\d|\)|π)(?=[π(])/g, "$1*");
}

/**
 * A window number with up to 13 decimal places, trailing zeros dropped, as the
 * handheld's Window Settings show it (checked on a real CX II CAS). Never more
 * than 16 significant digits, so a typed 12345.678 stays 12345.678 rather than
 * showing the binary float's 12345.6779999999999.
 */
export function windowNumber(v: number): string {
  if (!Number.isFinite(v)) return String(v);
  if (v !== 0 && (Math.abs(v) >= 1e15 || Math.abs(v) < 1e-12)) {
    // 14 significant digits in scientific notation (1E15, -2.5E-13), as the handheld writes a number this size.
    const [m, e] = v.toExponential(13).split("e");
    return `${m!.replace(/\.?0+$/, "")}E${Number(e)}`;
  }
  // At most 16 significant digits, cut rather than rounded, so fewer decimals past 999: Zoom – Fit's
  // 107.0197745302515, 10998.68274548679 and 109.7889185104237 for 109.78891851042379… (checked on a
  // real CX II CAS). A number that's short as written (a typed 12345.678) stays as it is.
  const short = String(Math.abs(v)).replace(/^0\.0*|\./g, "").length <= 12;
  const cut = short ? v : Number(v.toExponential(20).replace(/^(-?\d\.\d{15})\d+/, "$1"));
  const decimals = Math.max(0, Math.min(13, 15 - Math.floor(Math.log10(Math.abs(v || 1)))));
  const fixed = cut.toFixed(decimals);
  const s = fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
  return s === "-0" ? "0" : s;
}

/** The handheld's standard window (the screen is wider than it is tall). */
export const STANDARD: GraphWindow = { xmin: -10, xmax: 10, ymin: -20 / 3, ymax: 20 / 3, xscl: 1, yscl: 1 };

/** Whether a window is still the standard one: nobody (the student, a zoom, or the file it came in) has set it. */
export const isStandardWindow = (w: GraphWindow) => (["xmin", "xmax", "ymin", "ymax"] as const).every((k) => Math.abs(w[k] - STANDARD[k]) < 1e-9);

/** A place Graph Trace stops at, with the name the handheld gives it. */
export type TraceStop = { x: number; label: "zero" | "minimum" | "maximum" | "y-intercept" };

/** The stop Graph Trace is on, if it's on one. */
export const stopAt = (tool: { x: number; stops?: TraceStop[] }): TraceStop | undefined =>
  tool.stops?.find((s) => Math.abs(s.x - tool.x) <= 1e-9 * Math.max(1, Math.abs(s.x)));

export type AnalyzeKind = "zero" | "min" | "max" | "inflection" | "integral" | "intersection" | "bounded";

export type Tool =
  /**
   * Graph Trace on a function (fn, x), or on a relation or parametric curve:
   * `at` is the distance along the relation's curve, or t. NaN until the page
   * puts it at the curve's starting point.
   */
  /**
   * stops: the traced function's zeros, extrema and y-intercept, which an arrow press stops at
   * (analyze.ts traceStops); off: the step the trace was on when it stopped, which it goes back to.
   */
  | { kind: "trace"; fn: number; x: number; curve?: { kind: "rel" | "par"; n: number; at: number; polar?: boolean }; all?: boolean; stops?: TraceStop[]; off?: number }
  /**
   * An Analyze Graph tool. With two or more graphs it starts at "graph": the
   * student clicks the graph to search (or picks it with ↑/↓ and Enter), then
   * the lower and upper bounds.
   */
  | { kind: "bounds"; type: AnalyzeKind; fn: number; stage: "graph" | "lower" | "upper"; lower?: number; x: number }
  | { kind: "dydx"; fn: number; x: number };

export type Mark =
  /** rel: the point is on a relation (Analyze Conics), not a function. */
  | { kind: "point"; fn: number; x: number; y: number; title?: string; rel?: number }
  /** other: Bounded Area's second function; without it the area is under fn (∫). */
  | { kind: "area"; fn: number; a: number; b: number; value: number; other?: number }
  /** Analyze Conics: a line a·x + b·y = c (an axis, a directrix, an asymptote), and a value (e, r, latus rectum) of relation rel. */
  | { kind: "line"; rel: number; a: number; b: number; c: number; title: string }
  | { kind: "value"; rel: number; title: string; value: number };

/**
 * A page's marks once function n has a new expression: the points and areas
 * found on the old one are dropped (they'd sit where the new curve isn't);
 * unchanged, the marks stay as they are.
 */
export function marksAfterEdit(p: { functions: { n: number; text: string }[]; marks: Mark[] }, n: number, text: string): Mark[] {
  const old = p.functions.find((f) => f.n === n);
  if (!old || old.text === text) return p.marks;
  return p.marks.filter((m) => !(m.kind === "point" ? m.rel === undefined && m.fn === n : m.kind === "area" && (m.fn === n || m.other === n)));
}

/** Whether two marks are the same feature: the same kind on the same graph, at the same place to rounding. */
export function sameMark(m: Mark, n: Mark): boolean {
  const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  if (m.kind === "point" && n.kind === "point") return m.fn === n.fn && m.rel === n.rel && m.title === n.title && near(m.x, n.x) && near(m.y, n.y);
  if (m.kind === "area" && n.kind === "area") return m.fn === n.fn && m.other === n.other && near(m.a, n.a) && near(m.b, n.b);
  return false;
}

/** Plotted values for one function across the window. */
export type Samples = { n: number; xs: number[]; ys: number[] };

/**
 * A number cut (not rounded) to 14 significant digits, as the handheld keeps
 * the window it works out for Zoom – In and Out: −10…10 by ±6.6666666666667
 * zoomed in twice is ±1.6666666666666, not …667 (checked on a real CX II CAS).
 */
export function cut14(v: number): number {
  if (!Number.isFinite(v) || v === 0) return v;
  const [m, e] = Math.abs(v).toExponential(15).split("e");
  const digits = m!.replace(".", "").slice(0, 14);
  return Math.sign(v) * Number(`${digits[0]}.${digits.slice(1)}e${e}`);
}

/** A number rounded to the handheld's 14 significant digits. */
export const round14 = (v: number) => (Number.isFinite(v) && v !== 0 ? Number(v.toPrecision(14)) : v);

/**
 * The window f times as wide and tall, centred on (x, y): Zoom – In is ½ and
 * Zoom – Out 2 (checked on a real CX II CAS: In about the origin from the
 * standard window is −5…5 by ±3.3333333333333). Scales go back to Auto, and
 * an end kept as text (2*π) becomes a number.
 */
export function zoomAbout(w: GraphWindow, x: number, y: number, f: number): GraphWindow {
  const hx = ((w.xmax - w.xmin) * f) / 2;
  const hy = ((w.ymax - w.ymin) * f) / 2;
  const [xmin, xmax, ymin, ymax] = [x - hx, x + hx, y - hy, y + hy].map(cut14) as [number, number, number, number];
  return { xmin, xmax, ymin, ymax, xscl: keptScale(w, "x", xmin, xmax), yscl: keptScale(w, "y", ymin, ymax), ...(w.fixed ? { fixed: w.fixed } : {}) };
}

/**
 * The handheld's graph area in pixels. Zoom – Box's corners land on whole
 * pixels, so its window ends are XMin + p·width/318 and YMax − q·height/212:
 * a box from pixel (1, 56) to (150, 194) on the standard window is
 * −9.937106918239…−0.5660377358491 by −5.5345911949686…3.1446540880503
 * (checked on a real CX II CAS).
 */
export const PLOT_PX = { w: 318, h: 212 } as const;

/** The whole pixel (p across from XMin, q down from YMax) nearest to (x, y). */
export function pixelOf(w: GraphWindow, x: number, y: number): [number, number] {
  return [Math.round(((x - w.xmin) * PLOT_PX.w) / (w.xmax - w.xmin)), Math.round(((w.ymax - y) * PLOT_PX.h) / (w.ymax - w.ymin))];
}

/** Pixel (p, q)'s place in the window. */
export function pixelAt(w: GraphWindow, p: number, q: number): [number, number] {
  return [w.xmin + p * ((w.xmax - w.xmin) / PLOT_PX.w), w.ymax - q * ((w.ymax - w.ymin) / PLOT_PX.h)];
}

/** (x, y) moved onto the nearest whole pixel, as the handheld's pointer always is. */
export function snapToPixel(w: GraphWindow, x: number, y: number): [number, number] {
  const [p, q] = pixelOf(w, x, y);
  return pixelAt(w, p, q);
}

/**
 * Zoom – Box's window from two corners, each on its whole pixel; null when
 * they share a column or a row, which leaves the window as it was (checked on
 * a real CX II CAS). A scale typed in Window Settings is kept.
 */
export function boxWindow(w: GraphWindow, a: { x: number; y: number }, b: { x: number; y: number }): GraphWindow | null {
  const [pa, qa] = pixelOf(w, a.x, a.y);
  const [pb, qb] = pixelOf(w, b.x, b.y);
  if (pa === pb || qa === qb) return null;
  const [xmin, ymax] = pixelAt(w, Math.min(pa, pb), Math.min(qa, qb));
  const [xmax, ymin] = pixelAt(w, Math.max(pa, pb), Math.max(qa, qb));
  return { xmin, xmax, ymin, ymax, xscl: keptScale(w, "x", xmin, xmax), yscl: keptScale(w, "y", ymin, ymax), ...(w.fixed ? { fixed: w.fixed } : {}) };
}

/**
 * A scale for a moved window: Auto stays Auto (worked out again), and a
 * scale typed in Window Settings is kept, as Zoom – In and Out keep it
 * (checked on a real CX II CAS: XScale 2 is still 2 after Zoom – In).
 */
export function keptScale(w: GraphWindow, axis: "x" | "y", lo: number, hi: number): number {
  return w.fixed?.[axis] ? (axis === "x" ? w.xscl : w.yscl) : autoScale(lo, hi, axis);
}

/** A window with both scales Auto, as Zoom – User brings the user window back (checked on a real CX II CAS). */
export function withAutoScales(w: GraphWindow): GraphWindow {
  const { fixed: _, ...rest } = w;
  return { ...rest, xscl: autoScale(w.xmin, w.xmax), yscl: autoScale(w.ymin, w.ymax, "y") };
}

/**
 * Zoom – Fit, checked on a real CX II CAS: the functions' lowest and highest
 * values across the window, with a tenth of that height added above and
 * below (x²−3 on −10…10 fits about −13…107); x stays. A parametric or polar
 * curve or a scatter plot is fitted both ways, its points' extent (with the
 * window's width when there are functions too) padded by a tenth each side:
 * x = 2cos(t), y = sin(t) fits −2.4…2.4 by −1.2…1.2. With nothing to fit, or
 * a flat graph (y = 5), the window stays as it was.
 */
export function fitWindow(w: GraphWindow, samples: Samples[], points: [number, number][] = []): GraphWindow {
  const ys = [...samples.flatMap((s) => s.ys.filter(Number.isFinite)), ...points.map((p) => p[1])];
  if (!ys.length) return w;
  const span = (lo: number, hi: number) => [lo - (hi - lo) / 10, hi + (hi - lo) / 10] as const;
  // The handheld keeps the lowest and highest values to its 14 digits before padding them: y = x's
  // top at 10.000901234568 fits to 12.0009913580248, not …247 (checked on a real CX II CAS).
  const [ylo, yhi] = [Math.min(...ys), Math.max(...ys)].map(round14) as [number, number];
  if (yhi - ylo < 1e-9 && !points.length) return w;
  // Fit leaves both scales Auto (checked on a real CX II CAS).
  let out: GraphWindow = { ...withAutoScales(w), text: { xmin: w.text?.xmin, xmax: w.text?.xmax } };
  if (yhi - ylo >= 1e-9) {
    const [ymin, ymax] = span(ylo, yhi);
    out = { ...out, ymin, ymax, yscl: autoScale(ymin, ymax, "y") };
  }
  if (points.length) {
    const xs = [...points.map((p) => p[0]), ...(samples.length ? [w.xmin, w.xmax] : [])];
    const [xlo, xhi] = [Math.min(...xs), Math.max(...xs)];
    if (xhi - xlo >= 1e-9) {
      const [xmin, xmax] = span(xlo, xhi);
      out = { ...out, xmin, xmax, xscl: autoScale(xmin, xmax), text: {} };
    }
  }
  return out;
}

/**
 * How far past XMax Zoom – Fit's last sample lies, for a window w wide. The
 * handheld samples from XMin exactly to a point just beyond XMax, so a rising
 * graph's top is taken a hair past the edge: y = x on −10…10 has its top at
 * x = 10.000901234568 and fits −12.0000901234568…12.0009913580248, and x²−3's
 * top is there too. (Its samples in between are adaptive, which this doesn't
 * follow.) The gap is about w/21000 cut to one significant digit d·10^k, then
 * 10^k/81 more (0.0123456…): 9.0123456790e-4 for w = 20, 4.0123456790e-5 for
 * w = 1, 1.0123456790e-3 for w = 40 (checked on a real CX II CAS for widths
 * 0.5 to 100, whatever XMin is).
 */
export function fitOvershoot(w: number): number {
  if (!(w > 0) || !Number.isFinite(w)) return 0;
  const v = w * FIT_GAP;
  const k = Math.floor(Math.log10(v));
  const p = 10 ** k;
  // The digit as the handheld cuts it, with a hair of slack for binary rounding (2·4.75e-5 is 9.5e-5, not 9.4999…).
  const d = Math.min(9, Math.max(1, Math.floor(v / p + 1e-9)));
  return p * (d + 1 / 81);
}
const FIT_GAP = 4.75e-5;

/** Zoom – Fit's last sample: just past XMax, to the handheld's 14 digits (10.000401234568 on 0…10). */
export const fitLastX = (w: GraphWindow) => round14(w.xmax + fitOvershoot(w.xmax - w.xmin));

/**
 * Zoom – Data: the scatter plots' points with a tenth of their spread added
 * each side ({1,5,9,20} by {−4,2,30,11} is −0.9…21.9 by −7.4…33.4); with no
 * points the window grows by 1 each way (−10…10 becomes −11…11). Checked on
 * a real CX II CAS. A flat spread grows by 1 each way too.
 */
export function dataWindow(w: GraphWindow, points: [number, number][]): GraphWindow {
  const ok = points.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  const span = (vs: number[], lo: number, hi: number) => {
    if (!vs.length) return [lo - 1, hi + 1] as const;
    const [a, b] = [Math.min(...vs), Math.max(...vs)];
    return b - a < 1e-12 ? ([a - 1, b + 1] as const) : ([a - (b - a) / 10, b + (b - a) / 10] as const);
  };
  const [xmin, xmax] = span(ok.map((p) => p[0]), w.xmin, w.xmax);
  const [ymin, ymax] = span(ok.map((p) => p[1]), w.ymin, w.ymax);
  return { xmin, xmax, ymin, ymax, xscl: autoScale(xmin, xmax), yscl: autoScale(ymin, ymax, "y") };
}

/** Zoom presets by menu id. Positions not yet checked on hardware are approximate. */
export function zoomed(
  id: string,
  w: GraphWindow,
  samples: Samples[],
  aspect: number,
  points: [number, number][] = [],
  /** The graphing angle, which sets Zoom – Trig's width. */
  angle: "rad" | "deg" | "grad" = "rad",
): GraphWindow {
  const cx = (w.xmin + w.xmax) / 2;
  const cy = (w.ymin + w.ymax) / 2;
  switch (id) {
    // About the window's middle; on the page they ask for a centre first (startZoomAt).
    case "zoomIn":
      return zoomAbout(w, cx, cy, 1 / 2);
    case "zoomOut":
      return zoomAbout(w, cx, cy, 2);
    // Checked on a real CX II CAS: the origin a sixth of the way in from the bottom left, −4…20 by −8/3…40/3.
    case "zoomQuadrant1":
      return { xmin: -4, xmax: 20, ymin: -8 / 3, ymax: 40 / 3, xscl: autoScale(-4, 20), yscl: autoScale(-8 / 3, 40 / 3, "y") };
    // Checked on a real CX II CAS: −2π…2π, kept as 2*π, by −4π/3…4π/3 (the screen's shape), scales Auto.
    // In degrees −360…360 and in gradians −400…400, by −4…4 (checked on a real CX II CAS).
    case "zoomTrig":
      if (angle !== "rad") {
        const e = angle === "deg" ? 360 : 400;
        return { xmin: -e, xmax: e, ymin: -4, ymax: 4, xscl: autoScale(-e, e), yscl: autoScale(-4, 4, "y") };
      }
      return {
        xmin: -2 * Math.PI,
        xmax: 2 * Math.PI,
        // The height as the handheld stores it, to 14 digits: Zoom – Out from here is ±8.3775804095728.
        ymin: -4.1887902047864,
        ymax: 4.1887902047864,
        xscl: autoScale(-2 * Math.PI, 2 * Math.PI),
        yscl: autoScale((-4 * Math.PI) / 3, (4 * Math.PI) / 3, "y"),
        text: { xmin: { s: "-2*π", v: -2 * Math.PI }, xmax: { s: "2*π", v: 2 * Math.PI } },
      };
    // Checked on a real CX II CAS: −32…32 by −21.3…21.3, scales Auto.
    case "zoomDecimal":
      return { xmin: -32, xmax: 32, ymin: -21.3, ymax: 21.3, xscl: autoScale(-32, 32), yscl: autoScale(-21.3, 21.3, "y") };
    // Checked on a real CX II CAS: x stays, and y is scaled about 0 (not its middle) to x's pixel size:
    // −10…10 by 2…4 becomes 13.3333333333333…26.6666666666667, and a Zoom – Fit of x²−3 about −1.44…11.89.
    case "zoomSquare": {
      const k = (w.xmax - w.xmin) / aspect / (w.ymax - w.ymin);
      const { ymin: _a, ymax: _b, ...text } = w.text ?? {};
      const [ymin, ymax] = [w.ymin * k, w.ymax * k];
      return { ...w, ymin, ymax, yscl: autoScale(ymin, ymax, "y"), text, fixed: { x: w.fixed?.x } };
    }
    case "zoomFit":
      return fitWindow(w, samples, points);
    case "zoomStandard":
      return STANDARD;
    default:
      return w;
  }
}

/**
 * A window end as the axis writes it: two decimal places, trailing zeros
 * dropped (13.33, 4.19, −13, 107.02, 42.6; checked on a real CX II CAS), or
 * three significant figures when two places would leave nothing.
 */
export function endNumber(v: number): string {
  if (!Number.isFinite(v)) return String(v);
  if (v !== 0 && Math.abs(v) < 0.01) return String(Number(v.toPrecision(3)));
  const s = String(Number(v.toFixed(2)));
  return s === "-0" ? "0" : s;
}

/** Coordinates on graph labels: three significant figures, like the handheld's graph labels. */
export function fmt3(v: number, digits = 3): string {
  if (!Number.isFinite(v)) return "undef";
  if (Math.abs(v) < 1e-10) return "0";
  const s = Number(v.toPrecision(digits));
  if (Math.abs(s) >= 1e6 || Math.abs(s) < 1e-3) return s.toExponential(2).replace("e", "E").replace("+", "");
  return String(s);
}

/**
 * Where each marked point's coordinate label goes, in screen px: below right of
 * its point as on the handheld, or else below left, above right or above left,
 * whichever is on screen and clear of the other labels, every dot and the axes' numbers. Two
 * points close together (the roots and vertex of a parabola) would otherwise
 * print their numbers over each other.
 */
export function placePointLabels(
  pts: { x: number; y: number; w: number; h: number }[],
  W: number,
  H: number,
  dot: number,
  /** Other writing on the graph to keep clear of (the axes' numbers). */
  avoid: { left: number; top: number; w: number; h: number }[] = [],
): { left: number; top: number }[] {
  type Box = { left: number; top: number; w: number; h: number };
  const overlap = (a: Box, b: Box) =>
    Math.max(0, Math.min(a.left + a.w, b.left + b.w) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.top + a.h, b.top + b.h) - Math.max(a.top, b.top));
  const dots = pts.map((p): Box => ({ left: p.x - dot, top: p.y - dot, w: dot * 2, h: dot * 2 }));
  const g = dot * 0.6;
  const spots = pts.map((p) => ([[g, g], [-p.w - g, g], [g, -p.h - g], [-p.w - g, -p.h - g]] as const).map(([dx, dy]): Box => ({ left: p.x + dx, top: p.y + dy, w: p.w, h: p.h })));
  const pick = spots.map(() => 0);
  // A few rounds in which each label takes its best spot given where the others are now: one greedy pass can't
  // move an earlier label out of a later one's way.
  for (let round = 0; round < 4; round++)
    spots.forEach((options, i) => {
      let bestCost = Infinity;
      options.forEach((box, k) => {
        let cost = (box.w * box.h - overlap(box, { left: 0, top: 0, w: W, h: H })) * 4;
        pick.forEach((o, j) => j !== i && (cost += overlap(box, spots[j]![o]!) + overlap(box, dots[j]!)));
        for (const a of avoid) cost += overlap(box, a);
        if (cost < bestCost - 0.5) [pick[i], bestCost] = [k, cost];
      });
    });
  return spots.map((options, i) => ({ left: options[pick[i]!]!.left, top: options[pick[i]!]!.top }));
}

/** A page's Display Digits (Graphs ▸ Settings): Float 4 unless chosen, as the handheld's default (checked on a real CX II CAS). */
export const pageDigits = (p: { gsettings?: { digits?: string } }) => Number(p.gsettings?.digits?.replace("Float", "")) || 4;

/**
 * Window Settings' "Auto" tick spacing, as the handheld picks it (checked on a
 * real CX II CAS): the axis's length over 20 for x, or over 40/3 for y (the
 * screen is two thirds as tall, so both come to a tick every 16 pixels at
 * most), brought down to 1, 2 or 5 times a power of ten. A mantissa of exactly
 * 2 or 5 goes down too: −10…10 ticks every 1, −5…5 every 0.2 (not 0.5),
 * −2π…2π every 0.5.
 */
export function autoScale(lo: number, hi: number, axis: "x" | "y" = "x"): number {
  const range = hi - lo;
  if (!(range > 0) || !Number.isFinite(range)) return 1;
  const raw = range / (axis === "x" ? 20 : 40 / 3);
  let p = 10 ** Math.floor(Math.log10(raw));
  // A hair of slack so 1.0000000000000002 is still 1.
  let m = Number((raw / p).toPrecision(12));
  if (m >= 10) [m, p] = [m / 10, p * 10];
  if (m < 1) [m, p] = [m * 10, p / 10];
  return Number(((m > 5 ? 5 : m > 2 ? 2 : 1) * p).toPrecision(12));
}

/**
 * Engine names for a Graphs page's curves. Each page has its own, so a page
 * never redraws another's: f1 on a new page doesn't change f1 on page 1.
 * The plain name f1 is also defined, for the Calculator (the latest
 * definition wins, as on the handheld).
 */
export const fnName = (page: number, n: number) => `g${page}f${n}_`;
export const relName = (page: number, n: number) => `g${page}r${n}_`;
/** A polar curve's pair has names of its own: r1 and x1 are two curves (numbered apart, as on the handheld). */
export const parNames = (page: number, n: number, polar?: boolean): [string, string] =>
  polar ? [`g${page}px${n}_`, `g${page}py${n}_`] : [`g${page}x${n}_`, `g${page}y${n}_`];
/**
 * Whether a curve is parametric curve n (x n, y n) or, with `polar`, polar
 * curve n (r n). The handheld numbers the two kinds apart, so a page can hold
 * x1 and r1 both (checked on a real CX II CAS).
 */
export const isPar = (c: { n: number; polar?: boolean }, n: number, polar?: boolean) => c.n === n && !c.polar === !polar;
/** A Diff Eq's slope, f(x, y). */
export const deName = (page: number, n: number) => `g${page}d${n}_`;
