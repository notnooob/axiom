// SPDX-License-Identifier: GPL-3.0-or-later
// Tests for the Graphs model's pure helpers.
import { describe, expect, it } from "vitest";
import { autoScale, dataWindow, endNumber, fitLastX, fitOvershoot, fitWindow, isStandardWindow, marksAfterEdit, placePointLabels, STANDARD, windowInput, windowNumber, windowText, windowValue, withAutoScales, zoomAbout, zoomed } from "./model";

describe("placePointLabels", () => {
  type Box = { left: number; top: number; w: number };
  const overlaps = (a: Box, b: Box, h: number) => a.left < b.left + b.w && b.left < a.left + a.w && Math.abs(a.top - b.top) < h;

  it("puts a lone label below right of its point", () => {
    const [at] = placePointLabels([{ x: 100, y: 100, w: 40, h: 12 }], 400, 300, 3);
    expect(at!.left).toBeGreaterThan(100);
    expect(at!.top).toBeGreaterThan(100);
  });

  it("keeps close points' labels apart (a parabola's roots and vertex)", () => {
    const pts = [
      { x: 270, y: 450, w: 50, h: 16 },
      { x: 336, y: 450, w: 50, h: 16 },
      { x: 303, y: 455, w: 80, h: 16 },
    ];
    const at = placePointLabels(pts, 600, 540, 3);
    for (let i = 0; i < at.length; i++)
      for (let j = i + 1; j < at.length; j++) expect(overlaps({ ...at[i]!, w: pts[i]!.w }, { ...at[j]!, w: pts[j]!.w }, 16)).toBe(false);
  });

  it("keeps a label on screen at the right edge", () => {
    const [at] = placePointLabels([{ x: 390, y: 100, w: 40, h: 12 }], 400, 300, 3);
    expect(at!.left + 40).toBeLessThanOrEqual(400);
  });
});

describe("marksAfterEdit", () => {
  const page = {
    functions: [
      { n: 1, text: "x^2-4" },
      { n: 2, text: "x" },
    ],
    marks: [
      { kind: "point" as const, fn: 1, x: 2, y: 0 },
      { kind: "point" as const, fn: 2, x: 0, y: 0 },
      { kind: "area" as const, fn: 2, other: 1, a: 0, b: 1, value: 1 },
    ],
  };
  it("drops the old function's points and areas when it changes", () => {
    expect(marksAfterEdit(page, 1, "x^2-9")).toEqual([page.marks[1]]);
  });
  it("keeps everything when the expression is the same", () => {
    expect(marksAfterEdit(page, 1, "x^2-4")).toBe(page.marks);
  });
});

describe("placePointLabels with writing to avoid", () => {
  it("moves a label off an axis number", () => {
    // The point at the origin; the x-axis's "1" sits just below right, where the label would go.
    const [at] = placePointLabels([{ x: 100, y: 100, w: 30, h: 12 }], 400, 300, 3, [{ left: 105, top: 104, w: 8, h: 10 }]);
    expect(at!.left + 30 <= 105 || at!.top + 12 <= 104).toBe(true);
  });
});

describe("zooms (checked on a real CX II CAS)", () => {
  const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 12);
  it("Zoom – Standard is −10…10 by ±20/3", () => {
    const w = zoomed("zoomStandard", { ...STANDARD, xmin: 3 }, [], 1.5);
    expect([w.xmin, w.xmax, windowNumber(w.ymin), windowNumber(w.ymax)]).toEqual([-10, 10, "-6.6666666666667", "6.6666666666667"]);
  });
  it("Zoom – Quadrant 1 is −4…20 by −8/3…40/3", () => {
    const w = zoomed("zoomQuadrant1", STANDARD, [], 1.5);
    expect([w.xmin, w.xmax, windowNumber(w.ymin), windowNumber(w.ymax)]).toEqual([-4, 20, "-2.6666666666667", "13.3333333333333"]);
  });
  it("Zoom – Trig is −2π…2π, written 2*π, by ±4.1887902047864", () => {
    const w = zoomed("zoomTrig", STANDARD, [], 1.5);
    expect([windowValue(w, "xmin"), windowValue(w, "xmax"), windowValue(w, "ymin"), windowValue(w, "ymax")]).toEqual(["-2*π", "2*π", "-4.1887902047864", "4.1887902047864"]);
  });
  it("Zoom – Decimal is ±32 by ±21.3", () => {
    const w = zoomed("zoomDecimal", STANDARD, [], 1.5);
    expect([w.xmin, w.xmax, w.ymin, w.ymax]).toEqual([-32, 32, -21.3, 21.3]);
  });
  it("Zoom – In halves the window about the pointer, Zoom – Out doubles it", () => {
    const i = zoomAbout(STANDARD, 0, 0, 1 / 2);
    expect([i.xmin, i.xmax, windowNumber(i.ymin), windowNumber(i.ymax)]).toEqual([-5, 5, "-3.3333333333333", "3.3333333333333"]);
    const o = zoomed("zoomOut", STANDARD, [], 1.5);
    expect([o.xmin, o.xmax]).toEqual([-20, 20]);
    near(o.ymax, 40 / 3);
  });
  it("Zoom – In drops an end kept as text (2*π)", () => {
    const w = zoomed("zoomIn", zoomed("zoomTrig", STANDARD, [], 1.5), [], 1.5);
    expect(w.text).toBeUndefined();
    near(w.xmax, Math.PI);
  });
  it("Zoom – Fit pads the graph's height by a tenth each way and keeps x", () => {
    const xs = Array.from({ length: 321 }, (_, k) => -10 + k / 16);
    const w = zoomed("zoomFit", STANDARD, [{ n: 1, xs, ys: xs.map((x) => x * x - 3) }], 1.5);
    expect([w.xmin, w.xmax]).toEqual([-10, 10]);
    near(w.ymin, -13);
    near(w.ymax, 107);
  });
  it("Zoom – Fit leaves a flat graph's window alone", () => {
    expect(zoomed("zoomFit", STANDARD, [{ n: 1, xs: [0, 1], ys: [5, 5] }], 1.5)).toBe(STANDARD);
  });
});

describe("window text", () => {
  it("writes up to 13 decimal places", () => {
    expect([windowNumber(-20 / 3), windowNumber(40 / 3), windowNumber(-10), windowNumber(0.5)]).toEqual(["-6.6666666666667", "13.3333333333333", "-10", "0.5"]);
  });
  it("never shows a float's noise, and writes a huge or tiny number with E", () => {
    expect([windowNumber(12345.678), windowNumber(7777.777), windowNumber(123456789012.345), windowNumber(100), windowNumber(-0)]).toEqual(["12345.678", "7777.777", "123456789012.345", "100", "0"]);
    expect([windowNumber(1e15), windowNumber(-2.5e-13), windowNumber(1e-13)]).toEqual(["1E15", "-2.5E-13", "1E-13"]);
  });
  it("reads arithmetic on π", () => {
    expect(windowInput("2*π")).toBeCloseTo(2 * Math.PI, 14);
    expect(windowInput("-π/2")).toBeCloseTo(-Math.PI / 2, 14);
    expect(windowInput("−1/3")).toBeCloseTo(-1 / 3, 14);
    expect(windowInput("1E3")).toBe(1000);
    expect(windowInput("abc")).toBeNaN();
  });
});

describe("autoScale (checked on a real CX II CAS)", () => {
  it("ticks every 1 on the standard window, both axes", () => {
    expect([autoScale(-10, 10), autoScale(-20 / 3, 20 / 3, "y")]).toEqual([1, 1]);
  });
  it("brings a mantissa of exactly 5 down to 2: −5…5 ticks every 0.2", () => {
    expect([autoScale(-5, 5), autoScale(-10 / 3, 10 / 3, "y")]).toEqual([0.2, 0.2]);
  });
  it("ticks Zoom – Trig every 0.5, Quadrant 1 every 1, −2.5…2.5 every 0.2, −1…1 every 0.1", () => {
    expect([autoScale(-2 * Math.PI, 2 * Math.PI), autoScale((-4 * Math.PI) / 3, (4 * Math.PI) / 3, "y")]).toEqual([0.5, 0.5]);
    expect([autoScale(-4, 20), autoScale(-8 / 3, 40 / 3, "y")]).toEqual([1, 1]);
    expect(autoScale(-2.5, 2.5)).toBe(0.2);
    expect([autoScale(-1, 1), autoScale(-3, 3, "y")]).toEqual([0.1, 0.2]);
  });
});

describe("Zoom – In and Out to 14 digits (checked on a real CX II CAS)", () => {
  it("zooms in twice from the standard window to ±1.6666666666666", () => {
    const w = zoomAbout(zoomAbout(STANDARD, 0, 0, 1 / 2), 0, 0, 1 / 2);
    expect([w.xmin, w.xmax, windowNumber(w.ymin), windowNumber(w.ymax), w.xscl, w.yscl]).toEqual([-2.5, 2.5, "-1.6666666666666", "1.6666666666666", 0.2, 0.2]);
  });
  it("zooms out from Zoom – Trig to ±12.566370614359 by ±8.3775804095728, ticks every 1", () => {
    const w = zoomed("zoomOut", zoomed("zoomTrig", STANDARD, [], 1.5), [], 1.5);
    expect([windowValue(w, "xmax"), windowValue(w, "ymin"), windowValue(w, "ymax"), w.xscl, w.yscl]).toEqual(["12.566370614359", "-8.3775804095728", "8.3775804095728", 1, 1]);
  });
  it("zooms out from Zoom – Decimal to ±64 by ±42.6, ticks every 5", () => {
    const w = zoomed("zoomOut", zoomed("zoomDecimal", STANDARD, [], 1.5), [], 1.5);
    expect([w.xmin, w.xmax, w.ymin, w.ymax, w.xscl, w.yscl]).toEqual([-64, 64, -42.6, 42.6, 5, 5]);
  });
  it("ticks Zoom – Decimal every 2", () => {
    const w = zoomed("zoomDecimal", STANDARD, [], 1.5);
    expect([w.xscl, w.yscl]).toEqual([2, 2]);
  });
});

describe("endNumber (checked on a real CX II CAS)", () => {
  it("writes an axis end to two decimal places", () => {
    expect([endNumber(40 / 3), endNumber(4.1887902047864), endNumber(-13.0012137898067), endNumber(107.0197745302515), endNumber(42.6), endNumber(-64), endNumber(-2 * Math.PI * 2)]).toEqual([
      "13.33", "4.19", "-13", "107.02", "42.6", "-64", "-12.57",
    ]);
  });
});

describe("Zoom – Square (checked on a real CX II CAS)", () => {
  const sq = (ymin: number, ymax: number) => zoomed("zoomSquare", { ...STANDARD, ymin, ymax }, [], 1.5);
  it("keeps x and scales y about 0", () => {
    const w = sq(2, 4);
    expect([w.xmin, w.xmax, windowNumber(w.ymin), windowNumber(w.ymax)]).toEqual([-10, 10, "13.3333333333333", "26.6666666666667"]);
  });
  it("widens a tall window's y back to the standard height", () => {
    const w = sq(-1, 1);
    expect([windowNumber(w.ymin), windowNumber(w.ymax), w.yscl]).toEqual(["-6.6666666666667", "6.6666666666667", 1]);
  });
  it("squares Zoom – Fit's x²−3 window about 0", () => {
    const w = sq(-13.0012137898067, 107.0197745302515);
    expect([windowNumber(w.ymin), windowNumber(w.ymax)]).toEqual(["-1.4443266933876", "11.8890066399457"]);
  });
});

describe("Zoom – Fit with curves and plots (checked on a real CX II CAS)", () => {
  it("fits a parametric ellipse both ways: −2.4…2.4 by −1.2…1.2", () => {
    const pts = Array.from({ length: 64 }, (_, k): [number, number] => [2 * Math.cos((k * Math.PI) / 32), Math.sin((k * Math.PI) / 32)]);
    const w = fitWindow(STANDARD, [], pts);
    [w.xmin, w.xmax, w.ymin, w.ymax].forEach((v, i) => expect(v).toBeCloseTo([-2.4, 2.4, -1.2, 1.2][i]!, 9));
  });
  it("with a function too, fits x round the window and the plot: −3.18…24.18", () => {
    const w0 = { ...STANDARD, xmin: -0.9, xmax: 21.9 };
    const xs = [-0.9, 0, 21.9];
    const w = fitWindow(w0, [{ n: 1, xs, ys: xs.map((x) => x * x - 3) }], [[1, -4], [5, 2], [9, 30], [20, 11]]);
    expect(w.xmin).toBeCloseTo(-3.18, 9);
    expect(w.xmax).toBeCloseTo(24.18, 9);
    expect(w.ymin).toBeCloseTo(-4 - 480.61 / 10, 9);
  });
  it("keeps Zoom – Trig's 2*π when only y is fitted", () => {
    const w = fitWindow(zoomed("zoomTrig", STANDARD, [], 1.5), [{ n: 1, xs: [0, 1], ys: [-1, 1] }]);
    expect([windowValue(w, "xmax"), w.ymin, w.ymax]).toEqual(["2*π", -1.2, 1.2]);
  });
});

describe("windowText (checked on a real CX II CAS)", () => {
  it("keeps a typed end, with its products written out", () => {
    expect([windowText("−1/3"), windowText("2π"), windowText("2·π"), windowText("-π/2")]).toEqual(["-1/3", "2*π", "2*π", "-π/2"]);
  });
});

describe("scales through a zoom (checked on a real CX II CAS)", () => {
  it("keeps a typed XScale and YScale through Zoom – In", () => {
    const w = zoomAbout({ xmin: -10, xmax: 10, ymin: -5, ymax: 5, xscl: 2, yscl: 0.5, fixed: { x: true, y: true } }, 0, 0, 1 / 2);
    expect([w.xmin, w.xmax, w.ymin, w.ymax, w.xscl, w.yscl]).toEqual([-5, 5, -2.5, 2.5, 2, 0.5]);
  });
  it("sets Auto scales on Zoom – Fit and Zoom – User", () => {
    const typed = { xmin: -5, xmax: 5, ymin: -2.5, ymax: 2.5, xscl: 2, yscl: 0.5 };
    expect(withAutoScales({ ...typed, fixed: { x: true, y: true } })).toMatchObject({ xscl: 0.2, yscl: 0.2 });
    expect(fitWindow(typed, [{ n: 1, xs: [0, 1], ys: [-1, 1] }]).yscl).toBe(0.1);
  });
});

describe("Zoom – Trig by graphing angle (checked on a real CX II CAS)", () => {
  it("is −360…360 by −4…4 in degrees and −400…400 in gradians", () => {
    const d = zoomed("zoomTrig", STANDARD, [], 1.5, [], "deg");
    const g = zoomed("zoomTrig", STANDARD, [], 1.5, [], "grad");
    expect([d.xmin, d.xmax, d.ymin, d.ymax, d.yscl, g.xmin, g.xmax]).toEqual([-360, 360, -4, 4, 0.5, -400, 400]);
  });
});

describe("Zoom – Data (checked on a real CX II CAS)", () => {
  it("fits the scatter plot with a tenth of its spread each side", () => {
    const w = dataWindow(STANDARD, [[1, -4], [5, 2], [9, 30], [20, 11]]);
    [w.xmin, w.xmax, w.ymin, w.ymax].forEach((v, i) => expect(v).toBeCloseTo([-0.9, 21.9, -7.4, 33.4][i]!, 12));
    expect([w.xscl, w.yscl]).toEqual([1, 2]);
  });
  it("grows the window by 1 each way with no plot", () => {
    const w = dataWindow(STANDARD, []);
    expect([w.xmin, w.xmax, windowNumber(w.ymin), windowNumber(w.ymax)]).toEqual([-11, 11, "-7.6666666666667", "7.6666666666667"]);
  });
});

describe("isStandardWindow", () => {
  it("tells a page's own window from the standard one, so a file's window isn't fitted over", () => {
    expect(isStandardWindow(STANDARD)).toBe(true);
    expect(isStandardWindow({ ...STANDARD, ymax: 6.6666666666667 })).toBe(true);
    expect(isStandardWindow({ xmin: -0.5, xmax: 4.5, ymin: -2.5, ymax: 8, xscl: 1, yscl: 1 })).toBe(false);
  });
});

describe("Zoom – Fit's last sample past XMax (checked on a real CX II CAS)", () => {
  it("lies about w/21000 past XMax, cut to one digit, plus a tenth of a tenth of that digit's place over 81", () => {
    const cases: [number, number][] = [[0.5, 2.012345679e-5], [1, 4.012345679e-5], [2, 9.012345679e-5], [3, 1.012345679e-4], [4, 1.012345679e-4], [5, 2.012345679e-4], [6, 2.012345679e-4], [7, 3.012345679e-4], [10, 4.012345679e-4], [11, 5.012345679e-4], [15, 7.012345679e-4], [20, 9.012345679e-4], [40, 1.012345679e-3], [100, 4.012345679e-3]];
    for (const [w, e] of cases) expect(fitOvershoot(w)).toBeCloseTo(e, 12);
  });
  // A rising or falling graph has its ends at XMin and just past XMax: the fit's last digits match the handheld's.
  const fit = (f: (x: number) => number, xmin: number, xmax: number) => {
    const xs = Array.from({ length: 321 }, (_, k) => xmin + ((xmax - xmin) * k) / 320);
    const x = fitLastX({ ...STANDARD, xmin, xmax });
    const w = fitWindow({ ...STANDARD, xmin, xmax }, [{ n: 1, xs, ys: xs.map(f) }, { n: 1, xs: [x], ys: [f(x)] }]);
    return [windowNumber(w.ymin), windowNumber(w.ymax)];
  };
  it.each([
    [-10, 10, "-12.0000901234568", "12.0009913580248"],
    [0, 1, "-0.1000040123457", "1.1000441358025"],
    [0, 3, "-0.3000101234568", "3.3001113580247"],
    [-1, 1, "-1.2000090123457", "1.2000991358025"],
    [5, 7, "4.7999909876543", "7.2000991358025"],
    [0, 20, "-2.0000901234568", "22.0009913580248"],
    [-10, 30, "-14.0001012345679", "34.0011135802469"],
  ])("y = x on %d…%d fits %s…%s", (xmin, xmax, lo, hi) => {
    expect(fit((x) => x, xmin, xmax)).toEqual([lo, hi]);
  });
  it("y = −x on the standard window fits the other way round", () => {
    expect(fit((x) => -x, -10, 10)).toEqual(["-12.0009913580248", "12.0000901234568"]);
  });
  it("x³ and eˣ on the standard window, and x³ on 0…2", () => {
    expect(fit((x) => x ** 3, -10, 10)).toEqual(["-1200.027039473779", "1200.297434211579"]);
    expect(fit(Math.exp, -10, 10)).toEqual(["-2204.632525568977", "24250.9583260579"]);
    expect(fit((x) => x ** 3, 0, 2)).toEqual(["-0.8001081530216", "8.8011896832374"]);
  });
  // (x−0.01)² from 0: its lowest sample is XMin's, its highest the one past XMax.
  it.each([
    [10, "-9.9807016827658", "109.7889185104237"],
    [11, "-12.079001738704", "132.870219125744"],
    [15, "-22.472002350408", "247.1932258544879"],
    [100, "-999.8801404988", "10998.68274548679"],
  ])("(x−0.01)² on 0…%d fits %s…%s", (xmax, lo, hi) => {
    expect(fit((x) => (x - 0.01) ** 2, 0, xmax)).toEqual([lo, hi]);
  });
});
