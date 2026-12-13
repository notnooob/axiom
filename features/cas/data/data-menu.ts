// SPDX-License-Identifier: GPL-3.0-or-later
import { app, greyAll, na, off, rule, sub, wiz, type Menu, type MenuItem } from "../menus/types";
import type { DataStatsPage } from "../state/document";
import { CAT_PLOTS, effectivePlot, logicalPage, NO_INFO, POINT_PLOTS, residualSource, type DataInfo } from "./plot";

const tick = (on: boolean | undefined, label: string) => `${on ? "✓ " : ""}${label}`;

/** Each regression's name as Analyze ▸ Regression shows it, without its "Show". */
const REG_LABELS: Record<string, string> = {
  LinRegMx: "Linear (mx+b)",
  LinRegBx: "Linear (a+bx)",
  MedMed: "Median-Median",
  QuadReg: "Quadratic",
  CubicReg: "Cubic",
  QuartReg: "Quartic",
  PowerReg: "Power",
  ExpReg: "Exponential",
  LnReg: "Logarithmic",
  SinReg: "Sinusoidal",
  Logistic: "Logistic (d=0)",
  LogisticD: "Logistic (d≠0)",
};

/** The regressions that are straight lines, which residual squares can be drawn to. */
const LINES = new Set(["LinRegMx", "LinRegBx", "MedMed"]);

/** The items as they are when `on`, every one greyed (and why) when not. */
const greyUnless = (on: boolean, why: string, items: Menu): Menu => (on ? items : greyAll(items, why));
const greyUnlessItem = (on: boolean, why: string, item: Menu[number]): Menu[number] => greyUnless(on, why, [item])[0]!;

/**
 * The menu key on a Data & Statistics page, laid out as the handheld's
 * (greyed: not built yet, or not for this data). A categorical list (text)
 * offers the dot, bar and pie charts in place of the numeric plots; info
 * says what the page's lists turned out to be.
 */
export function dataMenu(p: DataStatsPage, info: DataInfo = NO_INFO, noLists = false): Menu {
  const { categorical } = info;
  // A scatter plot with its points connected is an XY line plot, as the handheld treats it (checked on a real CX II CAS).
  const fitted = effectivePlot(logicalPage(p, info), categorical);
  const plot = p.connect && fitted === "scatter" && info.two ? "xyline" : fitted;
  // Numbers split by a categorical list on the other axis (by), or by Split Categories.
  const by = info.by ?? null;
  // A summary list in place of the other variable.
  const summary = Boolean(p.ySummary || p.xSummary);
  // Two numeric lists: the scatter plots and everything fitted to them.
  const two = info.two && !categorical;
  const shown = Boolean(info.main);
  // A list up the y-axis with an X summary list.
  const upSummary = info.main === "y" && Boolean(p.xSummary);
  // Residuals are measured from what's been added to a scatter: a regression, the movable line or a function.
  const against = two && Boolean(p.regression || p.movable || p.functions?.length);
  // The plot already shown is greyed, as the handheld greys it, rather than ticked.
  const current = (label: string, kind: DataStatsPage["plot"]) => (plot === kind && shown ? na(label, "it's the plot already") : app(label, `dsPlot:${kind}`));
  const num = (label: string, kind: DataStatsPage["plot"]) =>
    categorical
      ? na(label, "the list is categorical (text); it plots as a dot, bar or pie chart")
      : two
        ? na(label, "it plots one list: remove the other variable first")
        : // A summary list makes a histogram or a box plot, not a dot plot or a normal probability plot (checked on a real CX II CAS).
          summary && (kind === "dot" || kind === "normprob")
          ? na(label, "not with a summary list")
          : current(label, kind);
  const cat = (label: string, kind: DataStatsPage["plot"]) =>
    categorical && !info.two
      ? // A summary list makes a bar or pie chart, not a dot chart, and split categories can't make a pie (checked on a real CX II CAS).
        summary && kind === "dotchart"
        ? na(label, "not with a summary list")
        : p.split && kind === "pie"
          ? na(label, "remove the split variable first")
          : current(label, kind)
      : na(label, categorical ? "remove the other variable first" : "needs a categorical list (text)");
  const needY = categorical ? "needs two numeric lists" : "add a y variable first";
  // Force Numeric reads text such as "12" as numbers; on a list of numbers the item forces it categorical. Ticked while it's on.
  const force = (axis: "X" | "Y") => {
    const has = axis === "X" ? p.x : p.y;
    const forced = axis === "X" ? p.forceX : p.forceY;
    const text = axis === "X" ? info.xText : info.yText;
    // A summary list in the variable's place can be forced numeric, as on the handheld (checked on a real CX II CAS).
    const sum = axis === "X" ? p.xSummary : p.ySummary;
    if (!has && sum) return app(tick(forced === "num", `Force Numeric ${axis}`), `dsForceSum${axis}`);
    if (!has) return na(`Force Numeric ${axis}`, `add a${axis === "X" ? "n x" : " y"} variable first`);
    const kind = forced ? (forced === "num" ? "Numeric" : "Categorical") : text ? "Numeric" : "Categorical";
    return app(tick(Boolean(forced), `Force ${kind} ${axis}`), `dsForce${axis}`);
  };
  // Remove is named for what it takes away, as the handheld names it ("Hide Linear (mx+b)" for a shown regression), and greyed with nothing to take.
  // Each takes away only what it names: "Remove Plotted Function", "Remove Plotted Value" (checked on a real CX II CAS).
  // With more than one thing added, Remove names the one added last, as the handheld's selection (checked on a real CX II CAS).
  const last =
    p.lastAdded === "movable" && p.movable
      ? app("Remove Movable Line", "dsRemove:movable")
      : p.lastAdded === "functions" && p.functions?.length && !p.shade
        ? app("Remove Plotted Function", "dsRemove:functions")
        : p.lastAdded === "values" && p.values?.length && !p.shade
          ? app("Remove Plotted Value", "dsRemove:values")
          : null;
  const remove = last
    ? last
    : p.regression
    ? app(`Hide ${REG_LABELS[p.regression] ?? "Regression"}`, "dsRemove:regression")
    : p.movable
      ? app("Remove Movable Line", "dsRemove:movable")
      : // A shown normal curve is what Remove takes away, named for it (checked on a real CX II CAS).
        p.normalPdf && plot === "histogram"
        ? app("Hide Normal PDF", "dsNormal")
        : p.functions?.length && !p.shade
          ? app("Remove Plotted Function", "dsRemove:functions")
          : p.values?.length && !p.shade
            ? app("Remove Plotted Value", "dsRemove:values")
            : p.functions?.length || p.values?.length || p.shade || p.normalPdf
              ? app("Remove", "dsRemoveAnalysis")
              : na("Remove", "there's nothing added to the plot");
  const menu: Menu = [
    sub("Plot Type", greyUnless(shown, "add a variable first", [
      num("Dot Plot", "dot"),
      num("Box Plot", "box"),
      num("Histogram", "histogram"),
      num("Normal Probability Plot", "normprob"),
      rule(two ? current("Scatter Plot", "scatter") : na("Scatter Plot", needY)),
      two ? current("XY Line Plot", "xyline") : na("XY Line Plot", needY),
      rule(cat("Dot Chart", "dotchart")),
      cat("Bar Chart", "bar"),
      cat("Pie Chart", "pie"),
    ])),
    sub("Plot Properties", [
      // Connected, the item offers to hide the lines, as on the handheld (checked on a real CX II CAS).
      shown && (plot === "scatter" || plot === "xyline")
        ? app(plot === "xyline" || p.connect ? "Hide Connecting Lines" : "Connect Data Points", "dsConnect")
        : na("Connect Data Points", "for scatter and XY line plots"),
      // As the handheld's: Histogram Scale first, then Bin Settings with its two kinds of bins.
      sub("Histogram Properties", greyUnless(shown && plot === "histogram", "for histograms", [
        // The scale in use is greyed, as the handheld greys it; a summary list's histogram has no other scale
        // (checked on a real CX II CAS: Histogram Scale greyed, Bin Settings still offered).
        sub(
          "Histogram Scale",
          greyUnless(
            !summary,
            "a summary list's histogram shows its totals",
            (
              [
                ["Frequency", "count"],
                ["Percent", "percent"],
                ["Density", "density"],
              ] as const
            ).map(([label, kind]) => ((p.histScale ?? "count") === kind ? na(label, "it's the scale already") : app(label, `dsScale:${kind}`))),
          ),
        ),
        sub("Bin Settings", [
          wiz(
            "Equal Bin Width",
            "Equal Bin Width Settings",
            [
              // Opened on the bins as drawn, the handheld's own until the student sets some (checked on a real CX II CAS).
              { label: "Width:", value: String((p.bins ?? info.bins)?.width ?? ""), hint: "auto" },
              { label: "Alignment:", value: String((p.bins ?? info.bins)?.start ?? ""), hint: "auto" },
            ],
            "ds:bins:{0}:{1}",
          ),
          // Bins between boundaries the student gives, a list or a list's name.
          wiz("Variable Bin Width", "Variable Bin Width Settings", [{ label: "Bin Boundaries:", value: p.binEdges ?? "", hint: "{0,10,25,50}" }], "ds:vbins:{0}"),
        ]),
      ])),
      shown && plot === "box" ? app(tick(p.extendWhiskers, "Extend Box Plot Whiskers"), "dsWhiskers") : na("Extend Box Plot Whiskers", "for box plots"),
      // Counts on every bar and slice.
      shown && (plot === "bar" || plot === "pie")
        ? app(tick(p.labels, "Show All Labels"), "dsLabels")
        : na("Show All Labels", "for bar and pie charts"),
      // Both variables in place, a split, a summary list or a pie chart: the handheld greys Add X Variable, but keeps
      // Add Y Variable with two lists (to change it) (checked on a real CX II CAS).
      // A normal probability plot's y-axis is its z-quantiles, so there's no second list to add either.
      // Split categories grey it too (checked on a real CX II CAS).
      rule(two || by || summary || (categorical && p.split) || (shown && plot === "pie") || (shown && plot === "normprob" && info.main === "x") ? na("Add X Variable", "remove a variable first") : app("Add X Variable", "dsAxis:x")),
      // How many of each y value: a frequency list in place of an x variable, for a list plotted up the y-axis.
      p.y && !p.x && shown ? app("Add X Summary List", "dsAxis:xsum") : na("Add X Summary List", p.x ? "remove the x variable first" : "add a y variable first"),
      p.x || p.xSummary ? app("Remove X Variable", "dsRemoveX") : na("Remove X Variable", "there's no x variable"),
      // With only a list of numbers up the y-axis the handheld greys Add Y Variable too: the list goes on the x-axis
      // first; a categorical one can still be changed. A split or a summary list greys it as well (checked on a real CX II CAS).
      // The residual plot shown greys it as well, as on the handheld (checked on a real CX II CAS).
      by || summary || (categorical && p.split) || (p.y && !p.x && !categorical) || (against && p.residualPlot)
        ? na("Add Y Variable", p.y && !p.x ? "add an x variable first" : against && p.residualPlot ? "hide the residual plot first" : "remove a variable first")
        : app("Add Y Variable", "dsAxis:y"),
      // How many of each x value: a frequency list in place of a y variable.
      // A pie chart's summary list stays as it is: the handheld greys changing it (checked on a real CX II CAS).
      p.x && !p.y && shown && !(plot === "pie" && p.ySummary)
        ? app("Add Y Summary List", "dsAxis:sum")
        : na("Add Y Summary List", p.y ? "remove the y variable first" : p.x ? "not on a pie chart with a summary list" : "add an x variable first"),
      p.y || p.ySummary ? app("Remove Y Variable", "dsRemoveY") : na("Remove Y Variable", "there's no y variable"),
      rule(force("X")),
      force("Y"),
      // A band for each category of another list, each with its own plot of the numbers in it.
      // Splitting is for categories (a numeric list is split by adding a categorical one on the other axis), as on the handheld (checked on a real CX II CAS).
      // A pie chart can't be split either (checked on a real CX II CAS).
      shown && categorical && !info.two && !p.split && plot !== "pie"
        ? app("Split Categories by Variable", "dsAxis:split")
        : na("Split Categories by Variable", "for a categorical list (text)"),
      by
        ? app("Remove Split Variable", by === "x" ? "dsRemoveX" : "dsRemoveY")
        : p.split
          ? app("Remove Split Variable", "dsRemoveSplit")
          : na("Remove Split Variable", "the plot isn't split"),
      // The caption's points are on the page even before a variable is, so there's something to clear (checked on a real CX II CAS).
      rule(app("Clear All", "dsClearAll")),
    ]),
    sub("Actions", [
      remove,
      // Greyed with no text on the page to hide, as on the handheld.
      p.texts?.length ? app(p.hideText ? "Show Text" : "Hide Text", "dsHideText") : na("Hide Text", "insert text first"),
      rule(app("Insert Text", "dsText")),
      app("Insert Slider", "dsSlider"),
      // Points, bars and the empty page's caption can all be selected (checked on a real CX II CAS).
      rule(
        (shown && (POINT_PLOTS.includes(plot) || plot === "histogram" || plot === "bar" || plot === "box" || plot === "pie")) || (!shown && !noLists && !p.x && !p.y)
          ? app("Select All Points", "dsSelectAll")
          : na("Select All Points", "for plots drawn as points or bars"),
      ),
      p.image ? app("Select Image", "dsSelectImage") : na("Select Image", "insert one first: doc ▸ Insert ▸ Image"),
      categorical && !info.two
        ? // No tick on the order in use: the handheld marks none (checked on a real CX II CAS).
          sub("Sort", [app("List Order", "dsSort:list"), app("Value Order", "dsSort:value"), app("Alpha Order", "dsSort:alpha")])
        : sub("Sort", greyAll([app("List Order", "dsSort:list"), app("Value Order", "dsSort:value"), app("Alpha Order", "dsSort:alpha")], "for categorical data (a list of text)")),
    ]),
    sub("Analyze", [
      remove,
      // With one list the movable line is vertical, at an x value, as on the handheld.
      rule(shown && !categorical ? app("Add Movable Line", "dsMovable") : na("Add Movable Line", categorical ? "categorical plots have no x scale" : "add a variable first")),
      p.movable && p.movable.vx === undefined ? app(p.movable.lock ? "Unlock Movable Line Intercept" : "Lock Intercept at Zero", "dsLock") : na("Lock Intercept at Zero", "add a movable line to a scatter plot first"),
      // A function needs a y scale to draw against: a scatter plot, an XY line plot, a histogram or a normal probability plot's z.
      ["scatter", "xyline", "histogram", "normprob"].includes(plot) && shown && !upSummary
        ? wiz("Plot Function", "Plot Function", [{ label: "f(x)=", value: "" }], "ds:fn:{0}")
        : na("Plot Function", "for scatter plots, XY line plots, histograms and normal probability plots"),
      // Categorical plots have no numeric x to shade along.
      // A shown normal curve can be shaded under too (checked on a real CX II CAS).
      (p.functions?.length || (p.regression && two) || (p.normalPdf && plot === "histogram")) && !CAT_PLOTS.includes(plot)
        ? app("Shade Under Function", "dsShade")
        : na("Shade Under Function", CAT_PLOTS.includes(plot) ? "categorical plots have no x scale" : "plot a function first"),
      rule(
        two && (plot === "scatter" || plot === "xyline")
          ? sub(
              "Regression",
              // The one shown reads Hide, as on the handheld (checked on a real CX II CAS).
              Object.entries(REG_LABELS).map(([cmd, label]) => app(`${p.regression === cmd ? "Hide" : "Show"} ${label}`, `dsReg:${cmd}`)),
            )
          : sub("Regression", greyAll(Object.entries(REG_LABELS).map(([cmd, label]) => app(`Show ${label}`, `dsReg:${cmd}`)), needY)),
      ),
      rule(
        sub("Residuals", [
          // Squares are drawn to a line: a linear regression or the movable line, not a curve (checked on a real CX II CAS).
          two && (residualSource(p) === "regression" ? LINES.has(p.regression ?? "") : residualSource(p) === "movable")
            ? // Shown, each item offers to hide them, as on the handheld (checked on a real CX II CAS).
              app(`${p.residualSquares ? "Hide" : "Show"} Residual Squares`, "dsResidSquares")
            : na("Show Residual Squares", "show a linear regression or the movable line first"),
          against ? app(`${p.residualPlot ? "Hide" : "Show"} Residual Plot`, "dsResidPlot") : na("Show Residual Plot", "show a regression, movable line or function first"),
        ]),
      ),
      // Opens empty, as the handheld's v1 := box does (checked on a real CX II CAS).
      rule(greyUnlessItem(shown && !categorical, categorical ? "categorical plots have no x scale" : "add a variable first", wiz("Plot Value", "Plot Value", [{ label: "Value:", value: "" }], "ds:value:{0}"))),
      // Shown, it offers to hide it, as the handheld words it (checked on a real CX II CAS).
      // A histogram up the y-axis from a summary list takes neither a function nor a normal curve (checked on a real CX II CAS).
      plot === "histogram" && shown && !upSummary ? app(p.normalPdf ? "Hide Normal PDF" : "Show Normal PDF", "dsNormal") : na("Show Normal PDF", upSummary ? "not for a histogram of a summary list up the y-axis" : "for histograms"),
      // ◄ ► along the data (or a curve), ▲ ▼ between them.
      // Greyed while tracing, as on the handheld: esc or enter ends it (checked on a real CX II CAS).
      p.trace ? na("Graph Trace", "tracing already: esc ends it") : shown ? app("Graph Trace", "dsTrace") : na("Graph Trace", "add a variable first"),
    ]),
    // A dot chart has no window to set; a bar or pie chart only fits its data again (checked on a real CX II CAS).
    // A pie chart from a summary list keeps Zoom – Data (checked on a real CX II CAS).
    sub("Window/Zoom", greyUnless(shown && plot !== "dotchart" && (plot !== "pie" || summary), shown ? "this chart has no window to set" : "add a variable first", [
      categorical ? na("Window Settings...", "a categorical plot has no window to set") : app("Window Settings...", "dsWindow"),
      app("Zoom – Data", "dsZoomData"),
      categorical ? na("Zoom – In", "a categorical plot has no window to set") : app("Zoom – In", "dsZoomIn"),
      categorical ? na("Zoom – Out", "a categorical plot has no window to set") : app("Zoom – Out", "dsZoomOut"),
    ])),
    rule(app("Settings...", "dsSettings")),
  ];
  // A dot chart has nothing to analyse: the whole menu is greyed (checked on a real CX II CAS).
  if (shown && plot === "dotchart") {
    const i = menu.findIndex((m) => m.label === "Analyze");
    menu[i] = { ...menu[i]!, items: greyAll(menu[i]!.items!, "a dot chart has nothing to analyse") };
  }
  // With no lists in the problem the handheld greys every menu that needs one; Actions and Settings stay.
  return noLists ? menu.map((m) => (m.items && m.label !== "Actions" ? { ...m, items: greyAll(m.items, "there are no lists in this problem") } : m)) : menu;
}

/**
 * What the pointer is over on a Data & Statistics page, which the ctrl menu is for, as the handheld
 * picks it: blank plot, a point (or a bar, or a part of a box plot), an axis (its numbers or its name),
 * the movable line, the regression, a plotted function or a plotted value (by its place in the list).
 */
export type DataUnder =
  | { at: "empty" }
  | { at: "point" }
  | { at: "axis"; axis: "x" | "y" }
  | { at: "movable" }
  | { at: "regression" }
  | { at: "function"; i: number }
  | { at: "value"; i: number };

/**
 * ctrl menu on a Data & Statistics page, for what the pointer is over, as
 * the handheld's (checked on a real CX II CAS). Over the plot: the other
 * plots it can make and what fits that plot (Zoom, Connect Data Points,
 * Extend Box Plot Whiskers, a histogram's Scale and Bin Settings), with
 * Color only over a point or a bar. Over an axis: its variable's items.
 * Over a line Analyze added: what takes it away and works with it. On a page
 * with no variable yet, the ways to add one and Set Caption. With no pointer
 * (keys alone), selected points count as being under it.
 */
export function dataContextMenu(p: DataStatsPage, info: DataInfo = NO_INFO, palette: [string, string][] = [], noLists = false, under?: DataUnder): Menu {
  const full = dataMenu(p, info, noLists);
  const find = (label: string) => full.find((m) => m.label === label);
  const item = (menu: string, label: string) => find(menu)?.items?.find((m) => m.label.replace(/^✓ /, "") === label);
  const live = (it: MenuItem | undefined): it is MenuItem => Boolean(it?.action || it?.items);
  if (!info.main) {
    const none = "there are no lists in this problem";
    const add = (label: string, id: string) => (noLists ? na(label, none) : app(label, id));
    return [
      add("Add X Variable", "dsAxis:x"),
      add("Add Y Variable", "dsAxis:y"),
      add("Add X Variable with Summary List", "dsAxis:xws"),
      add("Add Y Variable with Summary List", "dsAxis:yws"),
      add("Set Caption", "dsAxis:caption"),
    ];
  }
  const at = under ?? { at: p.selected ? "point" : "empty" };
  const plot = effectivePlot(logicalPage(p, info), info.categorical);
  const zoomItems = (find("Window/Zoom")?.items ?? []).slice(0, 4);
  const zoom = zoomItems.some((m) => m.action) ? [sub("Zoom", zoomItems)] : [];
  const trace = item("Analyze", "Graph Trace") ?? na("Graph Trace", "tracing already: esc ends it");
  // A line Analyze added is coloured on the handheld; not built here yet, so its Line Color keeps its place, greyed.
  const lineColour = sub("Color", [off("Line Color"), na("Fill Color", "a line has no inside to fill"), na("Text Color", "it isn't a text")]);
  const two = info.two && !info.categorical;
  // Residuals from the line under the pointer: picking one measures from it.
  const residPlot = (from: string) =>
    two ? app(`${p.residualPlot ? "Hide" : "Show"} Residual Plot`, `dsResidPlot:${from}`) : na("Show Residual Plot", "for a scatter plot");
  const shade = (p.shade ? na("Shade Under Function", "it's shaded already: Analyze ▸ Remove first") : app("Shade Under Function", "dsShade"));
  if (at.at === "movable")
    return [
      app("Remove Movable Line", "dsRemove:movable"),
      two ? app(`${p.residualSquares ? "Hide" : "Show"} Residual Squares`, "dsResidSquares:movable") : na("Show Residual Squares", "for a scatter plot"),
      residPlot("movable"),
      trace,
      lineColour,
    ];
  if (at.at === "regression") return [app("Remove Regression", "dsRemove:regression"), shade, residPlot("regression"), trace, lineColour];
  if (at.at === "function") return [app("Remove Plotted Function", `dsRemove:functions:${at.i}`), shade, residPlot("functions"), trace, lineColour];
  if (at.at === "value") return [app("Remove Plotted Value", `dsRemove:values:${at.i}`)];
  if (at.at === "axis") {
    const A = at.axis.toUpperCase();
    const has = at.axis === "x" ? p.x || p.xSummary : p.y || p.ySummary;
    // An axis with no list: add one, or a summary list; a histogram's counts can be zoomed from there (checked on a real CX II CAS).
    if (!has) {
      const sum = item("Plot Properties", `Add ${A} Summary List`);
      return [app("Add Variable", `dsAxis:${at.axis}`), ...(live(sum) ? [sum] : []), ...(plot === "histogram" ? zoom : [])];
    }
    const force = find("Plot Properties")?.items?.find((m) => new RegExp(`^(✓ )?Force (Numeric|Categorical) ${A}$`).test(m.label));
    const add = item("Plot Properties", `Add ${A} Variable`);
    const remove = item("Plot Properties", `Remove ${A} Variable`);
    const split = item("Plot Properties", "Split Categories by Variable");
    const own = [...(live(force) ? [force] : []), ...(live(add) ? [add] : []), ...(live(remove) ? [remove] : [])];
    // Up the y-axis of a two-list plot, Add Y Variable leads (to change the list); along x it's left out there (checked on a real CX II CAS).
    const items = at.axis === "y" && (p.x || p.xSummary) && live(add) ? [add, ...own.filter((m) => m !== add)] : own;
    return [...items, ...(at.axis === info.main && live(split) ? [split] : []), ...zoom].map((m) => ({ ...m, rule: false }));
  }
  // The plots it can switch to: the enabled ones, the one showing left out.
  const plots = (find("Plot Type")?.items ?? []).filter((m) => m.action).map((m) => ({ ...m, rule: false }));
  const sort = item("Actions", "Sort");
  // Connected (an XY line plot), the item reads Hide Connecting Lines here too.
  const connect = item("Plot Properties", "Connect Data Points") ?? item("Plot Properties", "Hide Connecting Lines");
  // Color is for the plot under the pointer: over a point or a bar, not blank paper (checked on a real CX II CAS).
  const fill =
    at.at === "point"
      ? [
          sub("Color", [
            na("Line Color", "the plot has no line"),
            sub("Fill Color", [...palette.map(([name, hex]) => app(name, `dsFill:${hex}`)), app("Auto", "dsFill:")]),
            na("Text Color", "the plot has no text"),
          ]),
        ]
      : [];
  // A categorical plot: the other charts, Show All Labels after a rule on a bar or pie chart, Sort; no Zoom
  // (checked on a real CX II CAS).
  if (info.categorical) {
    const labels = item("Plot Properties", "Show All Labels");
    const withLabels = labels && labels.action ? [{ ...labels, rule: true }] : [];
    // Split, the key can be put away and brought back (checked on a real CX II CAS).
    const legend = p.split ? [app(p.hideLegend ? "Show Legend" : "Hide Legend", "dsLegend")] : [];
    return [...plots, ...withLabels, ...(sort ? [{ ...sort, rule: false }] : []), ...legend, ...fill];
  }
  if (plot === "scatter" || plot === "xyline") return [...zoom, ...(connect ? [{ ...connect, rule: false }] : []), ...fill];
  // A histogram: its scale (the others than the one in use) and its bins, as Plot Properties ▸ Histogram Properties has them.
  const hist = find("Plot Properties")?.items?.find((m) => m.label === "Histogram Properties")?.items ?? [];
  const scales = hist.find((m) => m.label === "Histogram Scale")?.items ?? [];
  const otherScales = scales.filter((m) => m.action);
  const histItems =
    plot === "histogram"
      ? [sub("Scale", otherScales.length ? otherScales : scales), sub("Bin Settings", hist.find((m) => m.label === "Bin Settings")?.items ?? [])]
      : [];
  return [...plots, ...(plot === "box" ? [app(tick(p.extendWhiskers, "Extend Box Plot Whiskers"), "dsWhiskers")] : []), ...histItems, ...zoom, ...fill];
}
