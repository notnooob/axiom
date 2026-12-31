// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import { emptyEdit, type EditState } from "../math/editor";
import type { Row } from "../math/tree";
import { STANDARD, type GraphWindow, type Mark, type Tool } from "../graphs/model";
import type { AxisPart } from "../graphs/targets";
import { geoAngleOf, graphAngleOf, type GeoCond, type GeoObj, type GeoTool, type Hang } from "../geometry/model";
import type { AngleUnit } from "../geometry/numeric";
import type { Look3D, View3D } from "../graphs/view3d";
import type { PageGroup } from "./layout";
import type { FnTableState } from "../table/fn-table";

/**
 * One document of problems, each with any number of pages (1.1, 1.2, 2.1 …).
 * Variables live in the engine, so every page in a problem sees the same
 * ones; each problem has its own, as on the handheld (the engine is swapped
 * over when the active page moves to another problem).
 */
export type AppKind = "calculator" | "graphs" | "lists" | "python" | "pyshell" | "datastats" | "notes" | "geometry";

export type HistoryEntry = {
  id: number;
  input: Row;
  /** The linear text that was evaluated (what Enter on a history row pastes). */
  inputText: string;
  output: Row;
  outputText: string;
  /**
   * The answer at the precision it was worked out to, when the output shows
   * it rounded to Display Digits: what ans carries on with after a reload.
   */
  ansText?: string;
  /** An error replaces the output, shown as the handheld's message. */
  error?: string;
  /** The handheld's ⚠ message for the answer, a line per string ("" between paragraphs). */
  warning?: string[];
  /** What a program showed (Disp), a line per entry, each its parts: a string in quotes is plain text, anything else maths. */
  display?: string[][];
  /**
   * An entry read from a .tns file: its row as the file wrote it (the XML
   * inside <sp:erow>), written back unchanged, so the handheld gets its own
   * entry again: the mode it was worked out in, the text as typed (Ans, its
   * templates), a program's output and the answer in its own form.
   */
  tns?: string;
};

/** A selected history item: up-arrow from the entry line walks these. */
/**
 * A selected history item; `scroll` is how many steps a too-wide one has been
 * scrolled with →. A click puts a caret in it instead (`caret`): the arrows
 * move it and shift+arrows select part of the line, which stays read-only.
 */
export type HistorySelection = { entry: number; part: "input" | "output"; scroll?: number; caret?: EditState };

export type CalculatorPage = {
  kind: "calculator";
  id: number;
  /** The problem it belongs to, 1 … (missing on documents saved before problems: 1). */
  problem?: number;
  history: HistoryEntry[];
  edit: EditState;
  sel: HistorySelection | null;
  /**
   * A page read from a .tns: its mFlags and its entry line (<sp:auth>) as the
   * file wrote them, and the entry line's text then (typed), so an entry line
   * left as it came goes back unchanged.
   */
  tns?: { mFlags?: string; auth?: string; typed: string };
};

export type GraphFunction = {
  /** 1 for f1 … */
  n: number;
  text: string;
  row: Row;
  hidden?: boolean;
  /** Attributes: line weight, style and colour (a palette name); unset is the handheld's default. */
  attrs?: { weight?: "Thin" | "Medium" | "Thick"; style?: "Continuous" | "Dotted" | "Dashed"; colour?: string };
  /** Set Conditions' Show When, Line Color and Fill Color (as typed, and for the engine): drawn unless the first is false, in the colour the second's number picks. */
  condition?: { text: string; giac: string };
  line?: { text: string; giac: string };
  fill?: { text: string; giac: string };
};

/** A Text on a Graphs page, at a point of the graph; plane: of its plane (cm), where it was put in the Plane Geometry view. hidden and colour: only as its conditions have it drawn (graphs/conditions.ts). */
export type GraphText = { x: number; y: number; text: string; plane?: true; cond?: GeoCond; hidden?: boolean; colour?: string };

/** A relation in x and y: x²+y²=4 draws a curve, y<x+1 shades a region. */
export type RelationOp = "=" | "<" | ">" | "≤" | "≥" | "≠";
/** colour: its own (a palette name or hex), as a file from the handheld gives each curve; unset follows its place after the functions. cond: its Set Conditions, as typed; inside: the region's colour, only as they have it drawn (graphs/conditions.ts). */
export type GraphRelation = { n: number; text: string; row: Row; op: RelationOp; hidden?: boolean; colour?: string; cond?: GeoCond; inside?: string };

/** A parametric curve: x(t) and y(t) for t from tmin to tmax in steps of tstep. */
export type GraphParametric = {
  n: number;
  x: string;
  y: string;
  xRow: Row;
  yRow: Row;
  tmin: number;
  tmax: number;
  tstep: number;
  hidden?: boolean;
  /** A polar curve r(θ): `x` holds r and `y` is unused; it's drawn as r·cos θ, r·sin θ, with t standing for θ. */
  polar?: boolean;
  /** Its own colour (a palette name or hex), as a file from the handheld gives it; unset follows its place after the relations. */
  colour?: string;
  /** Its Set Conditions, as typed. */
  cond?: GeoCond;
};

/**
 * A differential equation y′ = f(x, y) (Graph Entry → Diff Eq): d1 with its
 * own y (y1, or the next one the page's parametric curves leave free), a
 * slope field, and the solution through (x0, y0) when that's given. One from
 * a handheld's file may have a colour of its own, as a relation's. starts and
 * look come from one too, aren't shown, and only go back into it: the
 * solution's further initial conditions, and what's set on each solution's
 * graph besides its colour (tns/geographer.ts's solutionLook).
 */
export type GraphDE = {
  n: number;
  y: number;
  rhs: string;
  row: Row;
  x0?: number;
  y0?: number;
  hidden?: boolean;
  colour?: string;
  starts?: { x0: number; y0: number; look?: Record<string, string> }[];
  look?: Record<string, string>;
};

/**
 * A sequence (Graph Entry ▸ Sequence): u1(n) from n and its earlier terms,
 * its initial terms (as many as it looks back, comma-separated), and the n
 * range and step its points are drawn for. A sequence from a handheld's file
 * may have its own look: colour as a relation's, joined (its points
 * connected), and dots, the handheld's number for its point style, which
 * isn't drawn here but goes back into a file.
 */
export type GraphSequence = {
  n: number;
  rhs: string;
  row: Row;
  init: string;
  initValues: number[];
  depth: number;
  nmin: number;
  nmax: number;
  nstep: number;
  hidden?: boolean;
  colour?: string;
  joined?: boolean;
  dots?: number;
  /** Its Set Conditions, as typed. */
  cond?: GeoCond;
};

/** A Custom sequence plot: one sequence's terms (x) against another's (y). colour and joined come from a .tns file, as a sequence's do. */
export type CustomPlot = { n: number; x: number; y: number; hidden?: boolean; colour?: string; joined?: boolean; cond?: GeoCond };

/** The Differential Equation dialog's settings, one set per page; defaults as on the handheld. */
export type DESettings = {
  method: "Euler" | "Runge-Kutta";
  iterations: number;
  field: "Slope" | "None";
  start: number;
  end: number;
  step: number;
  resolution: number;
  /**
   * What a .tns's system also sets and Axiom doesn't show, kept to go back into one: Runge-Kutta's error
   * tolerance, the x a direction field is drawn at, and what the axes stand for (x, y1, y1' …).
   */
  tolerance?: number;
  direction?: number;
  axes?: [across: string, up: string];
};
export const DE_DEFAULTS: DESettings = { method: "Euler", iterations: 1, field: "Slope", start: -10, end: 10, step: 0.1, resolution: 14 };

/**
 * A slider on a Graphs page: it sets a variable (shared with the rest of the
 * problem) between min and max. step "auto" is a tenth of the range (see
 * sliderStep).
 */
export type Slider = {
  name: string;
  value: number;
  min: number;
  max: number;
  step: number | "auto";
  vertical?: boolean;
  minimized?: boolean;
  animating?: boolean;
  /** Display Digits, as the settings list names it ("Float 3", the default). */
  digits?: string;
  /** Show Variable and Show Scale turned off (both are on by default). */
  hideName?: boolean;
  hideScale?: boolean;
  /** Where Move put it, as fractions of the graph's width and height; unset, it takes the next place down the left. */
  at?: { x: number; y: number };
};

/** A scatter plot (s1 …): an x list and a y list, by variable name. */
export type ScatterPlot = { n: number; x: string; y: string; hidden?: boolean };

/** A picture behind a Graphs or a Geometry page: a data URL, and its box as fractions of the page's width (x, w) and height (y, h). */
export type PagePicture = { src: string; x: number; y: number; w: number; h: number };

export type GraphsPage = {
  kind: "graphs";
  id: number;
  problem?: number;
  /** View ▸ Hide Scale in the Plane Geometry view: the 1 cm bar at the top right is hidden. */
  hideScale?: boolean;
  /** The imported card, written back unchanged on export while the page is unedited. */
  xml?: string;
  /** How many graphs a function has whose list isn't in its text (graphs/family.ts), by its number: worked out as it's drawn, not the student's. */
  families?: Record<number, number>;
  /** Graphs take their colours by their own number, in the handheld's order (graphs/colours.ts); unset on pages from before, which keep theirs. */
  numbered?: true;
  image?: PagePicture;
  /** Select ▸ Image is moving the picture. */
  imageSel?: boolean;
  /** The last mark, an eccentricity or a radius, is being put somewhere: it follows the pointer until a click. */
  placing?: boolean;
  functions: GraphFunction[];
  /** Missing on documents saved before relations existed. */
  relations?: GraphRelation[];
  parametrics?: GraphParametric[];
  des?: GraphDE[];
  deSettings?: DESettings;
  sequences?: GraphSequence[];
  customPlots?: CustomPlot[];
  sliders?: Slider[];
  scatters?: ScatterPlot[];
  /** The parametric entry line's five fields (x, y, tmin, tmax, tstep), or a Diff Eq's three (f, x0, y0), while it's open; `field` is the one being edited. */
  parDraft?: { field: number; rows: Row[]; fresh?: boolean; polar?: boolean; range?: string[] };
  window: GraphWindow;
  /** Trace Step: how far one arrow press moves a trace along x; unset is Auto (a hundredth of the window). */
  traceStep?: number;
  /** The window last set in Window Settings, which Zoom – User goes back to. */
  userWindow?: GraphWindow;
  /**
   * Zoom – Box (and Select ▸ Region): the crosshair, and the first corner once it's set.
   * With factor, Zoom – In (½) or Zoom – Out (2): each click zooms about the pointer by it.
   */
  zoomBox?: { x: number; y: number; first?: { x: number; y: number }; select?: boolean; factor?: number };
  /** Texts placed with Actions ▸ Text and Calculate. */
  texts?: GraphText[];
  /** What Select ▸ Region picked: marks and texts by index, which del deletes. */
  selected?: { marks: number[]; texts: number[] };
  /** The function last clicked, for its context menu (drawn bolder). */
  pick?: number;
  /** The context menu's Pin: the view stays where it is. */
  pinAll?: boolean;
  /**
   * Objects pinned in place with their own Pin (graphs/targets.ts keys: f1, rel1, label:f1, text:0):
   * a pinned graph can't be dragged into a new shape, a pinned text can't be moved.
   */
  pinned?: string[];
  /** The axes' own Pin, apart from the page's. */
  pinAxes?: boolean;
  /** The axes' Color ▸ Line Color (a hex), unset for the usual ink. */
  axesColour?: string;
  /** Objects selected by clicking them, one per click (graphs/targets.ts keys); a click on empty graph paper lets them go. */
  picked?: string[];
  /** Graphs' labels hidden or deleted on their own (label:f1 …): the graph stays. */
  hiddenLabels?: string[];
  /** Graphs' labels' own Set Conditions (label:f1 …), apart from their graphs'. */
  labelConds?: Record<string, GeoCond>;
  /** Set Conditions on the axes and what's written on them (graphs/targets.ts AxisPart). */
  axisConds?: Partial<Record<AxisPart, GeoCond>>;
  /** What those make of them now, only as the page is drawn (graphs/conditions.ts). */
  axisLooks?: Partial<Record<AxisPart, { hide: boolean; line?: string }>>;
  /** The pointer the arrows move over the graph (fractions of its width and height, from the top left), once they have. */
  ptr?: { x: number; y: number };
  /** MathDraw: a stroke drawn on the graph becomes the line or circle it looks like. */
  mathDraw?: boolean;
  /** View: Graphing (unset), Plane Geometry (no axes) or 3D Graphing. */
  view?: "plane" | "3d";
  /**
   * The page's plane, which Plane Geometry shows and the graph is laid over: what of it is in view, as a Geometry
   * page's, and where on it the analytic window's frame is (cm; PLANE_FRAME unless a file says), which only that
   * view has. What's on it are the objects of geo that planeFigures gives, and the texts marked plane. Set once the
   * page has shown Plane Geometry; unset on a page saved in that view before the two were apart (withPlanes).
   */
  plane?: { x: number; y: number; w: number; frame?: PlaneFrame };
  /** 3D Graphing's surfaces z1(x, y) …, and how the view is turned. */
  surfaces?: { n: number; text: string; row: Row; hidden?: boolean; look?: Look3D }[];
  /** 3D Graphing's parametric surfaces xp1(t, u), yp1, zp1 …, drawn over range: tmin, tmax, umin, umax (3D Plot Parameters). */
  psurfaces?: { n: number; texts: string[]; rows: Row[]; range: number[]; hidden?: boolean; look?: Look3D }[];
  /** 3D Graphing's eye, ranges, View toggles and running tool (graphs/view3d.ts). */
  view3d?: View3D;
  /** View ▸ Hide Analytic Window, Hide Axes End Values and Hide Object Selection Guides. */
  hideAnalytic?: boolean;
  hideEndValues?: boolean;
  hideGuides?: boolean;
  /** Graphs & Geometry Settings, as the dialog's fields left them. */
  gsettings?: GeoSettings;
  /** Path Plot: a point running along a graph, drawing it as it goes. */
  pathPlot?: { kind: "fn" | "par"; n: number; polar?: boolean; started: number };
  /** Path Setup: how long a Path Plot takes, in seconds. */
  pathSeconds?: number;
  /** Geometry ▸ tools on the graph: a construction drawn over it, in its coordinates. */
  geo?: {
    objects: GeoObj[];
    tool?: { name: GeoTool; picked: string[] } | null;
    sel?: string | null;
    /** As on a Geometry page: a label being typed or an object being redefined (the selected object's menu). */
    mode?: GeoMode | null;
    /** As on a Geometry page: the objects Geometry Trace follows, and the ones pinned in place. */
    traced?: string[];
    traceErased?: number;
    pinned?: string[];
  };
  /** Geometry Trace: a moved graph leaves its earlier positions drawn faintly; the number goes up on each Erase. */
  geoTrace?: boolean;
  traceErased?: number;
  /** The entry line: which f (or rel) it's editing, or null when hidden. */
  editing: number | null;
  /** "rel", "par" or "de" while the entry line edits a relation, a parametric or a Diff Eq ("scatter": a scatter plot's x and y lists), else a function. */
  entryKind?: "rel" | "par" | "de" | "seq" | "z" | "zp" | "scatter";
  edit: EditState;
  tool: Tool | null;
  marks: Mark[];
  table: boolean;
  /** The split-screen table has the keys (and the menu is the table's), as it does once Ctrl+T opens it on the handheld. */
  tableFocus?: boolean;
  /** The split-screen table (table/fn-table.ts): its columns, cursor and Table Settings, while it shows; Remove Table forgets them, as on the handheld. */
  tableState?: FnTableState;
  grid: "none" | "dot" | "line";
  axes: boolean;
};

/**
 * Lists & Spreadsheet. Each column has an optional name (which makes it a
 * list variable for the whole problem), an optional column formula, and its
 * cells as typed ("=" starts a cell formula). `values` holds what each cell
 * shows after the last recalculation.
 */
export type ListsColumn = {
  name?: string;
  formula?: string;
  cells: string[];
  values?: string[];
  /**
   * A .tns's Data Capture column: its =capture(…) formula, written back on
   * export. Axiom can't capture, so its cells hold what was captured, typed.
   */
  capture?: string;
  /** The width a .tns gave the column besides its native one (TI's columnWidth), written back while the width is unchanged. */
  tiWidth?: [native: number, width: number];
};
/** row: 0 is the name row, 1 the ◆ formula row, 2… the cells (cell index row − 2). */
export type ListsSel = { row: number; col: number };
export type ListsPage = {
  kind: "lists";
  id: number;
  problem?: number;
  cols: ListsColumn[];
  sel: ListsSel;
  /** Actions ▸ Select (or ▲ from a column's name): the whole row or column of the selection is picked, for its context menu. Any key lets it go. */
  pick?: "row" | "col";
  /**
   * A block of cells, from the selected cell to this corner: dragged across with the
   * mouse or grown with shift and the arrows, as on the handheld. Copy, Cut and del
   * work on all of it; any other key lets it go.
   */
  block?: ListsSel;
  /** The cell being edited, or null. */
  edit: EditState | null;
  /**
   * Table ▸ Switch to Table: the page shows a function table
   * (table/fn-table.ts) instead of its cells, until it's switched back.
   */
  table?: FnTableState;
  /** The function table while the cells show: switching to it again brings it back as it was, as on the handheld. */
  tableKept?: FnTableState;
  /** Column widths set with Resize, in cqw, by column; unset is the standard width. */
  widths?: Record<number, number>;
  /** What a .tns's colour block (TI's <tb:color>) held besides the colours Axiom reads into `styles`, written back as it came. */
  tiColor?: string;
  /** The sheet's id as a .tns brought it (TI's tb:guid), written back as it came. */
  tiGuid?: string;
  /**
   * A mode the arrows drive until Enter or Esc, as on the handheld: Move
   * Column (to: the gap it goes into), Resize Column Width (from: the width
   * before), Fill (how far the range reaches down and right).
   */
  mode?:
    | { kind: "move"; to: number }
    | { kind: "resize"; from: number }
    | { kind: "fill"; rows: number; cols: number }
    /** Resize Row Height: ▲ ▼ change the selected row's height. */
    | { kind: "rowsize"; from: number }
    /** Select Formula Range, while a formula is being edited: the arrows stretch a range from the cell, written into the formula at the cursor. */
    | { kind: "range"; base: EditState; to: { row: number; col: number } };
  /** Rows' heights (cqw) where Resize Row Height changed them. */
  heights?: Record<number, number>;
  /** Data ▸ Auto, Exact or Approximate for a column's formulas, in place of the document's setting. */
  colModes?: Record<number, "auto" | "exact" | "approx">;
  /**
   * Color ▸ Fill Color and Text Color, by cell ("col:row" in the selection's
   * rows), by picked column and by picked row. A cell shows its own colour,
   * else its row's (unless a column coloured later took that column out of
   * the row: `fillOff`, `textOff`), else its column's, as on the handheld.
   */
  styles?: Record<string, ListsCellStyle>;
  colStyles?: Record<number, ListsCellStyle>;
  rowStyles?: Record<number, ListsRowStyle>;
};
export type ListsCellStyle = { fill?: string; text?: string };
export type ListsRowStyle = ListsCellStyle & { fillOff?: number[]; textOff?: number[] };

/**
 * Data & Statistics: a plot of a list (x) or two lists (x against y), by
 * variable name, with what's been added to it from Analyze. `window` unset
 * fits the data.
 */
/** dotchart, bar and pie draw categorical data: a list of text ("red", "blue" …). */
export type DataPlot = "dot" | "box" | "histogram" | "normprob" | "scatter" | "xyline" | "dotchart" | "bar" | "pie";
/** Actions ▸ Sort for categorical plots: the order the categories first appear in, by count, or A–Z. */
export type CategoryOrder = "list" | "value" | "alpha";
/** Histogram Scale: what a bar's height counts (Frequency, Percent or Density on the y-axis). */
export type HistScale = "count" | "percent" | "density";
export type DataStatsPage = {
  kind: "datastats";
  id: number;
  problem?: number;
  x?: string;
  y?: string;
  plot: DataPlot;
  window?: GraphWindow;
  connect?: boolean;
  extendWhiskers?: boolean;
  bins?: { width: number; start: number };
  /** Unset is Count, the handheld's default. */
  histScale?: HistScale;
  /** A regression command (LinRegMx, QuadReg …) shown with its equation. */
  regression?: string;
  /** The movable line: y = m·x + b, or with one list a vertical line at x = vx, as the handheld draws it then. */
  movable?: { m: number; b: number; lock?: boolean; vx?: number };
  /** What Analyze added last, which Remove names and takes away first, as the handheld's selection does. */
  lastAdded?: "regression" | "movable" | "functions" | "values";
  /** Analyze ▸ Residuals: squares from each point to the curve, and a plot of the residuals under the data. */
  residualSquares?: boolean;
  residualPlot?: boolean;
  /** Plot Function: expressions in x. */
  functions?: string[];
  /** Plot Value: expressions (mean(a) …) drawn as vertical lines. */
  values?: string[];
  /** The variable each of those is, and the movable line (data/plotted.ts): f1, v1, m1 … */
  names?: { functions?: string[]; values?: string[]; movable?: string };
  /** Shade Under Function: which plotted function (its index in functions) and the bounds, as typed; Shade P value adds the other tail (also) and names the area (label). */
  shade?: { fn: number; from: string; to: string; also?: { from: string; to: string }; label?: string };
  normalPdf?: boolean;
  /**
   * Add Y Summary List: how many of each x value (or category), in place of
   * a y variable. The plot counts each x that many times.
   */
  ySummary?: string;
  /** Show All Labels: counts on every bar and slice. */
  labels?: boolean;
  /** Unset is Alpha Order, the handheld's own until another is picked. */
  sort?: CategoryOrder;
  /** Add X Summary List: the frequencies for a y list plotted up the y-axis. */
  xSummary?: string;
  /** Variable Bin Width: the bins' boundaries, as typed (a list, or a list's name). */
  binEdges?: string;
  /** Force Numeric or Force Categorical for each list. */
  forceX?: "num" | "cat";
  forceY?: "num" | "cat";
  /** Set Caption: the list whose values the page scatters before a variable is added (unset: the problem's first list; empty: none, "Caption: <none>"). */
  caption?: string;
  /** Split Categories by Variable: a categorical list that splits a numeric plot into one band per category. */
  split?: string;
  /** Hide Legend (ctrl menu on a split chart): the split list's key put away. */
  hideLegend?: boolean;
  /** Insert Text: notes on the plot, placed as fractions of its width and height. */
  texts?: { text: string; x: number; y: number }[];
  /**
   * A picture behind the plot (doc ▸ Insert ▸ Image): its top left and width as
   * fractions of the page, and its height over its width. page: unset on one from before,
   * whose fractions are of the plot alone, without its axes. imageSel: Select Image is moving it.
   */
  image?: { src: string; x: number; y: number; w: number; aspect: number; page?: true };
  imageSel?: boolean;
  /** Actions ▸ Hide Text: the analyses' equations and values (regressions, the movable line, functions, plotted values) are hidden, the lines stay. */
  hideText?: boolean;
  /** The text selected (clicked), for Del to remove. */
  textSel?: number;
  /** Insert Slider: variables a plotted function or value can use. */
  sliders?: Slider[];
  /** Selected points (Select All Points, or a click): their places in the list. */
  selected?: "all" | number[];
  /** Graph Trace: what's traced (0 the data, then each curve) and how far along. */
  trace?: { target: number; i: number };
  digits?: string;
  diagnostics?: boolean;
  xml?: string;
  /** The context menu's Color ▸ Fill Color: the plot's fill (unset, the usual blue). */
  fill?: string;
};

/** A Python program in the editor: one file per page, as on the handheld. */
export type PythonPage = {
  kind: "python";
  id: number;
  problem?: number;
  file: string;
  source: string;
  /**
   * A .tns's program with editor text never stored (TI's .pyt beside its .py, dirf
   * -10000000): its name, dirf and a hash of the text as it came. While the text and
   * name are unchanged, export writes back what the file had, unstored text and all.
   */
  tns?: { file: string; dirf: string; hash: string };
};
/** The Python Shell: what's been printed and typed, and the line being typed. */
export type ShellLine = { kind: "in" | "out" | "err"; text: string };
export type PyShellPage = { kind: "pyshell"; id: number; problem?: number; lines: ShellLine[]; input: string };

/** Text formatting in Notes. */
/** Text formatting: Format text's buttons, and Text color and Fill color (CSS colours). */
/** size: Format Text's size in points (11 unless set); serif: its TI-Nspire font rather than TI-Nspire Sans. */
export type NotesStyle = { b?: boolean; i?: boolean; u?: boolean; s?: boolean; sub?: boolean; sup?: boolean; color?: string; fill?: string; size?: number; serif?: boolean };
/** A maths box. inactive: Deactivate keeps its result as it is; warn: the warning its result came with (Show Warning Info). */
export type NotesMath = { math: string; out?: string; approx?: boolean; hideIn?: boolean; hideOut?: boolean; inactive?: boolean; warn?: string };
/**
 * A piece of a Notes paragraph: plain text (a string), formatted text, a maths
 * box (its input, and its result once worked out), a chem box, or a comment.
 */
export type NotesRun = string | ({ text: string } & NotesStyle) | NotesMath | { chem: string } | { comment: string; by: "Teacher" | "Reviewer" } | NotesSliderRun;
/** Insert ▸ Slider: where in the text a page's slider (by name, from `sliders`) sits. */
export type NotesSliderRun = { slider: string };
/** hideAnswer: Templates ▸ Hide Answer (Q&A), the answers of a Q&A page hidden. */
export type NotesPage = { kind: "notes"; id: number; problem?: number; paras: NotesRun[][]; xml?: string; hideAnswer?: boolean; sliders?: Slider[] };

/**
 * A Geometry page: its construction, the tool in use (and what it has picked so
 * far), the selected object, and whether the axes and grid show.
 */
/** Graphs & Geometry Settings, as the dialog's fields left them (one dialog for both apps, as on the handheld). */
/** grid: a Geometry page's Settings ▸ Grid, kept for its analytic window (Plane Geometry draws none). */
export type GeoSettings = { digits?: string; graphAngle?: string; geoAngle?: string; hideLabels?: boolean; tooltips?: boolean; poi?: boolean; intAngles?: boolean; labelPoints?: boolean; analyticInPlane?: boolean; grid?: "dot" | "line" };

type GeoPt = { x: number; y: number };
/**
 * A Geometry page's pointing mode other than a construction tool, as the
 * handheld's Actions items work: Calculate (pick the expression, a value
 * for each variable, then where the result goes), Redefine (pick a point,
 * then where it goes), Set Conditions (pick an object), MathDraw, Select ▸
 * Region and Zoom – Box (drag a box), and Label (typing an object's label
 * in place).
 */
export type GeoMode =
  | { kind: "calculate"; text?: number; expr?: string; names?: string[]; vars?: Record<string, string>; place?: GeoPt }
  | { kind: "redefine"; id?: string }
  | { kind: "conditions" }
  /** Trace ▸ Geometry Trace with nothing selected: each object clicked starts (or stops) leaving a trace. */
  | { kind: "trace" }
  | { kind: "mathdraw" }
  | { kind: "region" | "zoombox"; from?: GeoPt; to?: GeoPt }
  /** hang: where a line's, circle's or shape's first label goes, by the pointer. */
  | { kind: "label"; id: string; text: string; hang?: Hang };

export type GeometryPage = {
  kind: "geometry";
  id: number;
  problem?: number;
  objects: GeoObj[];
  tool?: { name: GeoTool; picked: string[] } | null;
  sel?: string | null;
  image?: PagePicture;
  /** Select ▸ Image is moving the picture. */
  imageSel?: boolean;
  axes?: boolean;
  grid?: boolean;
  /** View ▸ Show Analytic Window: a framed window around the origin with numbered axes, where coordinates are read. */
  analytic?: boolean;
  /** What's shown: the centre (cm) and the width across; unset is (0, 0) and 32 cm. */
  view?: { x: number; y: number; w: number };
  /** Texts placed with Actions ▸ Text, at a point of the plane (cm). */
  texts?: GraphText[];
  /** View ▸ Hide Scale: the "1 cm" bar at the top right taken away. */
  hideScale?: boolean;
  /** View ▸ Hide Object Selection Guides: the tool's prompt and the page's hint taken away. */
  hideGuides?: boolean;
  /** Geometry Trace: these objects leave their earlier places drawn faintly as things move; Erase Geometry Trace counts up. */
  traced?: string[];
  traceErased?: number;
  /** The context menu's Pin: these points stay where they are when dragged. */
  pinned?: string[];
  /** The page's own Pin: nothing drags and the view doesn't pan or zoom by pointing. */
  pinAll?: boolean;
  /** Trace ▸ Path Plot ▸ Path Setup: how long a Path Plot takes, in seconds, kept for when the page shows graphs. */
  pathSeconds?: number;
  /** Calculate, Redefine, Set Conditions, MathDraw, a box being dragged, or a label being typed. */
  mode?: GeoMode | null;
  /** What Select ▸ Region took in: Delete and Hide Selection act on them all. */
  multi?: string[];
  /** Insert Slider: variables the page's Calculate and conditions can use, shared with the problem. */
  sliders?: Slider[];
  gsettings?: GeoSettings;
  /** Window Settings' view, for Zoom – User (pages from before Window Settings set the analytic window). */
  userView?: { x: number; y: number; w: number };
  /**
   * Window Settings: the analytic window's range, in its own units (unset: −10 to 10 across), which Show
   * Analytic Window graphs in. The plane itself isn't moved by it, as on the handheld.
   */
  window?: GraphWindow;
  /**
   * The analytic window of a page from a .tns: `window`'s units in a centimetre, across and up, about the
   * origin. analytic says whether it shows; what's in it goes with it. Unset, the window is Axiom's own.
   */
  unit?: GeoPt;
  /** View ▸ Hide Axes End Values, for that window. */
  hideEndValues?: boolean;
  /** The imported card, written back unchanged on export while the page is unedited. */
  xml?: string;
};

/** A page from an app that isn't built yet (Lua, Widgets…), kept so the document stays whole. */
/**
 * The Program Editor: a function or program's text, Define line to End line,
 * as it's being written. stored: the text as last stored in the problem (the
 * name shows * while they differ); readOnly: opened with View; status: the
 * header's message after Check Syntax or Store, until the next change.
 */
export type ProgramPage = { kind: "program"; id: number; problem?: number; name: string; source: string; stored?: string; readOnly?: boolean; status?: string };
export type UnsupportedPage = { kind: "unsupported"; id: number; problem?: number; app: string; xml?: string };

export type Page = CalculatorPage | GraphsPage | ListsPage | PythonPage | PyShellPage | NotesPage | UnsupportedPage | DataStatsPage | GeometryPage | ProgramPage;

export type CasDocument = {
  title: string;
  pages: Page[];
  active: number;
  /** The engine definitions of each problem other than the active one, by problem number. */
  problems?: Record<string, string[]>;
  /**
   * Imported variables not yet in the engine, as TI statements (a:=3,
   * Define f(x)=…), by problem: evaluated the first time the problem is shown.
   */
  pendingSym?: Record<string, string[]>;
  /** Names given with Problem ▸ Rename, by problem number. */
  problemNames?: Record<string, string>;
  /** Pages sharing one screen (doc ▸ Page Layout), state/layout.ts. */
  groups?: PageGroup[];
  /**
   * An opened .tns's entries no page reads (a Notes page's picture, a Python
   * library's compiled module), base64 by entry name: written back into the
   * .tns as they came, so the pages kept as TI wrote them still find them.
   */
  tnsFiles?: Record<string, string>;
  /**
   * An opened .tns's problem parts no page reads, by problem number, written
   * back as they came: sym, the variables that are the handheld's own working
   * (stat.stat, u1.initialterms: ownWorking in tns/sym.ts); results, each set of
   * statistics results that came with a stat.stat, by its group; extra, what the problem
   * holds besides its variables and pages (a Vernier DataQuest page's data);
   * attrs, each variable's flags and colour (its entry's f and c) where they
   * aren't 0, as TI wrote them (a library's LibPriv data, a graphed function's colour);
   * consts, the arbitrary constants (c5, n1) its variables held as TI's own characters.
   */
  tnsProblems?: Record<string, { sym?: string; results?: Record<string, string>; extra?: string; attrs?: Record<string, [f: number, c: number]>; consts?: string[] }>;
  /** An opened .tns's Document.xml: its settings Axiom doesn't have (a read-only lock, Graphs & Geometry's) and its rights go back as they came. */
  tnsDocument?: string;
};

let nextId = 1;
export const newId = () => nextId++;

/** After restoring a saved document, keep new ids clear of the old ones. */
export function bumpIds(doc: CasDocument): void {
  for (const p of doc.pages) {
    nextId = Math.max(nextId, p.id + 1);
    if (p.kind === "calculator") for (const h of p.history) nextId = Math.max(nextId, h.id + 1);
  }
}

export function newPage(kind: AppKind, problem = 1): Page {
  if (kind === "calculator") return { kind, id: newId(), problem, history: [], edit: emptyEdit(), sel: null };
  if (kind === "lists") return { kind, id: newId(), problem, cols: [], sel: { row: 2, col: 0 }, edit: null };
  if (kind === "python") return { kind, id: newId(), problem, file: "program.py", source: "" };
  if (kind === "pyshell") return { kind, id: newId(), problem, lines: [], input: "" };
  if (kind === "datastats") return { kind, id: newId(), problem, plot: "dot" };
  if (kind === "notes") return { kind, id: newId(), problem, paras: [] };
  if (kind === "geometry") return { kind, id: newId(), problem, objects: [] };
  return {
    kind,
    id: newId(),
    problem,
    numbered: true,
    functions: [],
    window: STANDARD,
    editing: 1,
    edit: emptyEdit(),
    tool: null,
    marks: [],
    table: false,
    grid: "none",
    axes: true,
  };
}

export function newDocument(first: AppKind = "calculator", title = "Untitled"): CasDocument {
  return { title, pages: [newPage(first)], active: 0 };
}

export const problemOf = (p: Page | undefined): number => p?.problem ?? 1;

/**
 * What a figure on a graph is measured in: angles in the page's Graphing Angle, lengths in u, the axes'
 * units; one on its plane in the Geometry Angle (geoAngle: Degree unless changed), and cm, whichever view
 * shows. Auto, and a Graphing Angle not set, is the document's angle (`angle`). All checked on a real CX II CAS.
 */
export const graphMeasures = (p: GraphsPage, angle: AngleUnit): { angle: AngleUnit; geoAngle: AngleUnit; unit: "u" } => ({
  angle: graphAngleOf(p, angle),
  geoAngle: geoAngleOf(p, angle),
  unit: "u",
});

/** The analytic window's frame on a page's plane, in cm. */
export type PlaneFrame = { xmin: number; xmax: number; ymin: number; ymax: number };
/** Where the handheld puts it: 9.6 by 7.1 cm, left of the middle (checked on a real CX II CAS). */
export const PLANE_FRAME: PlaneFrame = { xmin: -12, xmax: -2.4, ymin: -5.24, ymax: 1.86 };
/** What a page's plane shows until it's moved: as a new Geometry page (geometry-app.tsx's VIEW). */
export const PLANE_VIEW = { x: 0, y: 0, w: 32 };

/** Whether a Graphs page shows only its plane: Plane Geometry with the analytic window hidden. */
export const showsPlane = (p: GraphsPage): boolean => p.view === "plane" && p.hideAnalytic !== false;

/** The range a Graphs page is drawn over: its window, or where only its plane shows, what's in view of that, in cm. */
export function shownWindow(p: GraphsPage): GraphWindow {
  if (!showsPlane(p)) return p.window;
  const { x, y, w } = p.plane ?? PLANE_VIEW;
  // The screen is two thirds as high as it's wide.
  return { ...p.window, xmin: x - w / 2, xmax: x + w / 2, ymin: y - w / 3, ymax: y + w / 3 };
}

/**
 * A document from before a page's plane and its graph were apart, as it is now: Plane Geometry drew the graph's
 * drawings then, one unit a centimetre, so on a page saved in that view they're the plane's, where they were.
 */
export function withPlanes(doc: CasDocument): CasDocument {
  const older = (p: Page): p is GraphsPage => p.kind === "graphs" && showsPlane(p) && !p.plane;
  if (!doc.pages.some(older)) return doc;
  return {
    ...doc,
    pages: doc.pages.map((p) => {
      if (!older(p)) return p;
      const { xmin, xmax, ymin, ymax } = p.window;
      return {
        ...p,
        plane: { x: (xmin + xmax) / 2, y: (ymin + ymax) / 2, w: xmax - xmin },
        ...(p.geo ? { geo: { ...p.geo, objects: p.geo.objects.map((o) => (o.kind === "point" || o.kind === "measure" || o.kind === "calc" || o.kind === "coords" ? { ...o, plane: true as const } : o)) } } : {}),
        ...(p.texts ? { texts: p.texts.map((t) => ({ ...t, plane: true as const })) } : {}),
      };
    }),
  };
}

/**
 * What a page shows while it's being worked on, rather than what it holds:
 * the tool in use, the selection, the entry line. Changing only these leaves
 * an imported page's original card still true to it.
 */
const VIEW_ONLY: Partial<Record<Page["kind"], ReadonlySet<string>>> = {
  graphs: new Set(["tool", "editing", "entryKind", "edit", "parDraft", "zoomBox", "selected", "mathDraw", "pathPlot", "imageSel", "placing", "families"]),
  geometry: new Set(["tool", "sel", "view", "imageSel"]),
  datastats: new Set(["imageSel"]),
};

/** Whether next changes what page p holds (so its imported card no longer matches), not just how it's being worked on. */
export function editsContent(p: Page, next: Page): boolean {
  if (p === next) return false;
  if (p.kind !== next.kind) return true;
  const view = VIEW_ONLY[p.kind];
  const a = p as Record<string, unknown>;
  const b = next as Record<string, unknown>;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k === "xml" || view?.has(k) || a[k] === b[k]) continue;
    // A Graphs page's construction: its tool and selection are view, its objects are content.
    if (k === "geo" && p.kind === "graphs") {
      const g = a.geo as GraphsPage["geo"];
      const h = b.geo as GraphsPage["geo"];
      if ((g?.objects ?? []) === (h?.objects ?? []) || (!g?.objects?.length && !h?.objects?.length)) continue;
    }
    return true;
  }
  return false;
}

/** A page's label, problem.page: 2.1 is the first page of problem 2. Pages laid out together on one screen share theirs. */
export function pageLabel(doc: CasDocument, i: number): string {
  const p = doc.pages[i];
  const n = problemOf(p);
  const groupOf = (id: number) => (doc.groups ?? []).findIndex((g) => g.slots.includes(id));
  const counted = new Set<number>();
  let within = 0;
  for (const q of doc.pages) {
    const g = groupOf(q.id);
    const unit = g < 0 || !counted.has(g);
    if (g >= 0) counted.add(g);
    if (unit && problemOf(q) === n) within++;
    if (q === p || (g >= 0 && g === groupOf(p?.id ?? -1))) break;
  }
  return `${n}.${within}`;
}

/**
 * A new problem after the active one's last page: one Calculator page, active.
 * It takes the next number and the problems after it move up one, as the
 * handheld numbers them (checked on a real CX II CAS: inserted after 1.1, the
 * old 2.1 becomes 3.1), with everything kept by problem number.
 */
export function insertProblem(doc: CasDocument): CasDocument {
  const current = problemOf(doc.pages[doc.active]);
  const next = current + 1;
  let at = doc.active;
  while (at + 1 < doc.pages.length && problemOf(doc.pages[at + 1]) === current) at++;
  const pages = doc.pages.map((p) => (problemOf(p) > current ? { ...p, problem: problemOf(p) + 1 } : p));
  pages.splice(at + 1, 0, newPage("calculator", next));
  const up = <T>(map: Record<string, T> | undefined) =>
    map && Object.fromEntries(Object.entries(map).map(([k, v]) => [String(Number(k) > current ? Number(k) + 1 : Number(k)), v]));
  return {
    ...doc,
    pages,
    active: at + 1,
    ...(doc.problems ? { problems: up(doc.problems) } : {}),
    ...(doc.pendingSym ? { pendingSym: up(doc.pendingSym) } : {}),
    ...(doc.problemNames ? { problemNames: up(doc.problemNames) } : {}),
    ...(doc.tnsProblems ? { tnsProblems: up(doc.tnsProblems) } : {}),
  };
}
