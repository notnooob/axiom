// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { palette } from "@/shared/lib/tokens";
import { cn } from "@/shared/lib/utils";
import type { Giac } from "../engine/evaluate";
import type { Cursor } from "../math/cursor";
import { selection } from "../math/editor";
import { MathView } from "../math/render";
import { parse } from "../math/ast";
import { astToRow, chars } from "../math/tree";
import { DE_DEFAULTS, PLANE_VIEW, showsPlane, type GraphRelation, type GraphsPage, type GraphText, type PlaneFrame } from "../state/document";
import {
  nearestAlong,
  parseNumbers,
  pointAlong,
  relationPaths,
  relationStart,
  sample,
  sampleField,
  solveDE,
  type SlopeField,
  sampleGrid,
  sampleParametric,
  slopeAt,
  traceStops,
  valueAt,
  type ParSamples,
  type RelGrid,
} from "./analyze";
import { formatFloat } from "../engine/format";
import { placingValue } from "./graph-keys";
import { SliderView } from "./sliders";
import { decimalsFor, dragShape, grab, shapeAt, shapeOf, shapeText, type Grab, type Shape } from "./manipulate";
import { autoColour, conditionColour, dashPattern, NAMED_COLOURS, weightFactor } from "./colours";
import { acrossWindow, autoScale, deName, endNumber, fnName, isPar, isStandardWindow, labelRow, pageNumber, parNames, placePointLabels, relName, stopAt, tickNumber, wheelZoom, type GraphWindow, type Samples, type TraceStop, belowOthers } from "./model";
import { graphSaid } from "../a11y";
import { axesColour } from "./conditions";
import { isObj, isPinned, labelHidden, nearCurve, objKey, objOf, onAxes, targetTip, type AxisPart, type GraphObj, type GraphTarget, type Labelled } from "./targets";
import { seqTerms, type SeqTerms } from "./sequence";
import type { Highlight } from "../screen/highlights";
import { FlagBadge, flagHex } from "../screen/flag";
import { PagePicture } from "../screen/page-picture";
import { RENAME_IN } from "../engine/translate";
import { FunctionTable } from "../table/function-table";
import { familySizes, graphName, graphsOf, memberIndex, ownerFn } from "./family";
import { openTable, sortFns, type TableFn } from "../table/fn-table";

/** The colour a graph is drawn in: the one it has of its own (a palette name, or a hex from the context menu's Color ▸ or a handheld file), or its number's. */
const drawnIn = (page: GraphsPage, kind: Parameters<typeof autoColour>[1], n: number, own?: string) =>
  (own && (NAMED_COLOURS[own] ?? (own.startsWith("#") ? own : undefined))) || NAMED_COLOURS[autoColour(page, kind, n)]!;
const fnColour = (page: GraphsPage, n: number) => drawnIn(page, "fn", ownerFn(n), page.functions.find((f) => f.n === ownerFn(n))?.attrs?.colour);
const relColour = (page: GraphsPage, n: number) => drawnIn(page, "rel", n, page.relations?.find((r) => r.n === n)?.colour);
/** Polar curves are numbered apart from parametric ones. */
const parColour = (page: GraphsPage, c: { n: number; polar?: boolean; colour?: string }) =>
  drawnIn(page, c.polar ? "polar" : "par", c.n, c.colour ?? page.parametrics?.find((q) => q.n === c.n && !q.polar === !c.polar)?.colour);
const seqColour = (page: GraphsPage, n: number) => drawnIn(page, "seq", n, page.sequences?.find((s) => s.n === n)?.colour);
const deColour = (page: GraphsPage, n: number) => drawnIn(page, "de", n, page.des?.find((d) => d.n === n)?.colour);
const customColour = (page: GraphsPage, n: number) => drawnIn(page, "custom", n, page.customPlots?.find((c) => c.n === n)?.colour);

/** A Custom plot draws its sequences' terms from n=1 to this one, as the handheld's does each time a document opens. */
const CUSTOM_LAST = 99;

/**
 * The Graphs page: axes with a tick per unit and the window's end values,
 * each function in its colour with its "f1(x)=…" label beside the curve,
 * marks left by Analyze Graph, the trace cursor and bound prompts, and the
 * entry line across the top. Text sizes follow the screen's width, so the
 * labels keep their size when the table takes half the screen.
 */
export function GraphsApp({
  page,
  giac,
  tableGiac,
  ready,
  onSamples,
  onPoints,
  onLists,
  onFamilies,
  onFollow,
  onPlace,
  onWindow,
  onToolX,
  onTraceStops,
  onBox,
  onMathDraw,
  onPick,
  onHover,
  onContext,
  onTextMove,
  onShape,
  degrees = false,
  onConfirm,
  onToolFn,
  onEditFn,
  onEditRel,
  onEditPar,
  onEditSeq,
  onDESettings,
  onSlider,
  onSliderTyped,
  onSliderAction,
  onSliderPlace,
  onCursor,
  onSelect,
  highlights = [],
  tableFns,
  onTableLine,
  frame,
}: {
  /** The problem's functions for the split-screen table's picker (the page's own when unset). */
  tableFns?: TableFn[];
  /** The table's cursor cell as its line shows it, for Copy. */
  onTableLine?: (text: string) => void;
  /** The analytic window's frame on the page's plane (cm), in Plane Geometry with it showing: the graph is drawn in it. */
  frame?: PlaneFrame;
  page: GraphsPage;
  /** The engine in the page's Graphing Angle, and for its split-screen table in the document's (checked on a real CX II CAS). */
  giac: Giac | null;
  tableGiac: Giac | null;
  ready: boolean;
  onSamples: (s: Samples[]) => void;
  /** The parametric and polar curves' and scatter plots' points, which Zoom – Fit fits as well. */
  onPoints?: (pts: [number, number][]) => void;
  /** The page's curves changed (an edit, a slider): what Analyze Graph marked on them is worked out again. */
  /** Have the functions defined for the lists they name as they are now; whether any had to be. */
  onLists?: () => Promise<boolean>;
  /** How many graphs each family has whose list isn't in its text, as it was drawn. */
  onFamilies?: (families: GraphsPage["families"]) => void;
  onFollow?: (giac: Giac, cancelled: () => boolean) => void;
  /** An eccentricity or a radius being put on the graph follows the pointer to (x, y); done: it was clicked there. */
  onPlace?: (x: number, y: number, done: boolean) => void;
  /** The mouse moved the window: a drag pans, the wheel zooms. */
  onWindow: (w: GraphWindow) => void;
  /** The mouse moved a trace point or a bound. */
  onToolX: (x: number) => void;
  /** Graph Trace on function fn: where it stops (its zeros, extrema and y-intercept in the window). */
  onTraceStops?: (fn: number, stops: TraceStop[]) => void;
  /** MathDraw: a finished stroke, in graph units. */
  onMathDraw?: (pts: [number, number][]) => void;
  /** A click on an object (a graph, a graph's label, a text: graphs/targets.ts) or on empty space (null). */
  onPick?: (o: GraphObj | null) => void;
  /** The pointer is over this (null: it left the page), for the ctrl menu. */
  onHover?: (t: GraphTarget | null) => void;
  /** A right-click on this: its ctrl menu, as ctrl+menu with the pointer there. */
  onContext?: (t: GraphTarget) => void;
  /** A text dragged to a new place, in graph units. */
  onTextMove?: (i: number, x: number, y: number) => void;
  /** A graph dragged by hand (a line, a parabola, a sine or cosine wave): function n's new text. */
  onShape?: (n: number, text: string) => void;
  /** The page's Graphing Angle isn't radians: waves can't be dragged then. */
  degrees?: boolean;
  /** Zoom – Box: the pointer moved the crosshair (set: false) or clicked a corner (set: true). */
  onBox?: (x: number, y: number, set: boolean) => void;
  /** A click that sets a bound, or dy/dx's point, at x, as Enter does. */
  onConfirm: (x: number) => void;
  /**
   * Analyze Graph, choosing a graph: the pointer is over function n. `pick`:
   * it was clicked, so take it and start the lower bound at x.
   */
  onToolFn: (n: number, pick?: { x: number }) => void;
  /** Double-clicking a curve's label edits that function (or relation). */
  onEditFn: (n: number) => void;
  onEditRel: (n: number) => void;
  onEditPar: (n: number, polar?: boolean) => void;
  /** A double-click on a sequence's label opens it in the entry line. */
  onEditSeq?: (n: number) => void;
  /** The Diff Eq entry line's … button: the Differential Equation settings. */
  onDESettings: () => void;
  /** A slider moved; final when the drag or step has finished. */
  onSlider: (name: string, value: number, final: boolean) => void;
  /** A value typed into a slider, as text. */
  onSliderTyped: (name: string, text: string) => void;
  /** A choice from a slider's right-click menu (Move is handled here). */
  onSliderAction: (name: string, action: "settings" | "animate" | "minimize" | "delete") => void;
  /** Move put a slider somewhere, as fractions of the graph's width and height. */
  onSliderPlace: (name: string, at: { x: number; y: number }) => void;
  onCursor: (c: Cursor) => void;
  /** A drag across the entry line selects that stretch of it. */
  onSelect: (from: Cursor, to: Cursor) => void;
  /** The assistant's highlights on this page: a function (a halo under its curve) or a point (a ring). */
  highlights?: Highlight[];
}) {
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  /** What's under the insides of the figures drawn on the graph: inequalities' regions, the grid and shading. */
  const paper = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0, sw: 0, sh: 0 });
  const [samples, setSamples] = useState<Samples[]>([]);
  const [toolY, setToolY] = useState<number>(NaN);
  /** Trace All: each visible function's value at the trace's x. */
  const [allYs, setAllYs] = useState<{ n: number; y: number }[]>([]);
  /** Geometry Trace: the graphs' earlier places, drawn faintly. */
  const ghosts = useRef<Samples[][]>([]);
  const lastSamples = useRef<Samples[]>([]);
  /** Path Plot: how far along (0 to 1) the running point is. */
  const [pathT, setPathT] = useState(0);
  /** MathDraw: the stroke being drawn, in graph units. */
  const [stroke, setStroke] = useState<[number, number][] | null>(null);
  const [slope, setSlope] = useState<number>(NaN);
  const w = page.window;

  useEffect(() => {
    const el = box.current;
    const r = root.current;
    if (!el || !r) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight, sw: r.clientWidth, sh: r.clientHeight }));
    ro.observe(el);
    ro.observe(r);
    return () => ro.disconnect();
  }, [page.table]);

  // Resample whenever the functions or the window change.
  // Slider values are part of every curve's key: moving one redraws them.
  const sliderKey = (page.sliders ?? []).map((sl) => `${sl.name}=${sl.value}`).join("|");
  const fnKey = page.functions.map((f) => `${f.n}:${f.text}:${f.hidden ? 1 : 0}:${f.condition?.giac ?? ""}:${f.line?.giac ?? ""}`).join("|") + sliderKey;
  /**
   * Curves whose sampling stopped the engine (a Giac exception restarts it): skipped until they change.
   * Without this, the restart made the page ready again, which sampled the same curve again, forever,
   * and no curve on the page ever drew.
   */
  const crashed = useRef(new Set<string>());
  /** Counts the times a list a function names came or went, for what's worked out from it again. */
  const [relisted, setRelisted] = useState(0);
  /**
   * giac for a trace or a bound, once the page's curves are in the engine: a document can open with a tool in use,
   * and Trace's search on a curve not there yet stopped the engine, so the definitions still going in were lost and
   * no curve drew. A command that stops it all the same isn't asked twice, as for the curves themselves.
   */
  const ask: Giac | null =
    giac && ready
      ? async (cmd) => {
          const key = `${fnKey}:${cmd}`;
          if (crashed.current.has(key)) return "undef";
          const raw = await giac(cmd);
          if (/^Error:/.test(raw.trim()) && !/Interrupted/.test(raw)) crashed.current.add(key);
          return raw;
        }
      : null;
  useEffect(() => {
    if (!giac || !ready) return;
    let cancelled = false;
    void (async () => {
      const out: Samples[] = [];
      if (await onLists?.()) setRelisted((k) => k + 1);
      for (const f of page.functions) {
        if (f.hidden) continue;
        const key = `${fnName(page.id, f.n)}:${f.text}:${sliderKey}:${w.xmin},${w.xmax}`;
        if (crashed.current.has(key)) continue;
        // Set Conditions: drawn whole unless Show When is false, even when it's in x or has no value (checked on a real CX II CAS).
        if (f.condition && /^(false|0)$/.test((await giac(`evalb(${f.condition.giac})`)).trim())) continue;
        let raw = "";
        const s = await sample(async (c) => (raw = await giac(c)), fnName(page.id, f.n), f.n, w);
        // Interrupted is another command's restart, not this curve's: it's sampled again once the engine is back.
        if (/^Error:/.test(raw.trim()) && !/Interrupted/.test(raw)) crashed.current.add(key);
        // Its Line Color colours the curve and its label; Fill Color shows nothing on a function there either.
        const colour = f.line && conditionColour(parseNumbers(await giac(`evalf(${f.line.giac})`))[0] ?? NaN);
        out.push(...s.map((g) => ({ ...g, colour })));
      }
      if (!cancelled) {
        setSamples(out);
        onSamples(out);
        const families = familySizes(page, out);
        if (JSON.stringify(families) !== JSON.stringify(page.families)) onFamilies?.(families);
        // A graph let go after a drag is drawn from the engine again once its new definition is in.
        setShaped(null);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fnKey stands for page.functions
  }, [giac, ready, fnKey, w]);

  // Relations: left − right over a grid, resampled with the window.
  const [grids, setGrids] = useState<RelGrid[]>([]);
  const relations = page.relations ?? [];
  const relKey = relations.map((r) => `${r.n}:${r.text}:${r.hidden ? 1 : 0}`).join("|") + sliderKey;
  useEffect(() => {
    if (!giac || !ready) return;
    let cancelled = false;
    void (async () => {
      const out: RelGrid[] = [];
      for (const r of relations) if (!r.hidden) out.push(await sampleGrid(giac, relName(page.id, r.n), r.n, w));
      if (!cancelled) setGrids(out);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- relKey stands for relations
  }, [giac, ready, relKey, w]);

  // A mark added is looked at too: an undo can bring back one from before a slider moved.
  useEffect(() => {
    if (!ask || !page.marks.length) return;
    let cancelled = false;
    onFollow?.(ask, () => cancelled);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- giac and ready stand for ask, the keys for the curves
  }, [giac, ready, fnKey, relKey, page.marks.length, relisted]);

  // Parametric curves: points at each t step, resampled when the curves change.
  const [pars, setPars] = useState<ParSamples[]>([]);
  const parametrics = page.parametrics ?? [];
  const parKey =
    sliderKey +
    parametrics.map((c) => `${c.polar ? "r" : "x"}${c.n}:${c.x}:${c.y}:${c.tmin}:${c.tmax}:${c.tstep}:${c.hidden ? 1 : 0}`).join("|");
  useEffect(() => {
    if (!giac || !ready) return;
    let cancelled = false;
    void (async () => {
      const out: ParSamples[] = [];
      for (const c of parametrics) if (!c.hidden) out.push(await sampleParametric(giac, parNames(page.id, c.n, c.polar), c));
      if (!cancelled) setPars(out);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- parKey stands for parametrics
  }, [giac, ready, parKey]);

  // Sequences: each one's terms over its n range, and the Custom plots drawn from them.
  const [seqPts, setSeqPts] = useState<{ n: number; custom?: boolean; pts: [number, number][] }[]>([]);
  const sequences = page.sequences ?? [];
  const customs = page.customPlots ?? [];
  const seqKey =
    sliderKey +
    sequences.map((s) => `${s.n}:${s.rhs}:${s.initValues.join(",")}:${s.nmin}:${s.nmax}:${s.nstep}:${s.hidden ? 1 : 0}`).join("|") +
    customs.map((c) => `${c.n}:${c.x}:${c.y}:${c.hidden ? 1 : 0}`).join("|");
  useEffect(() => {
    if (!giac || !ready || (!sequences.length && !customs.length)) return setSeqPts([]);
    let cancelled = false;
    void (async () => {
      // A Custom plot has its own n range, whatever its sequences': only the terms before a recursive
      // one's first are missing, so one in n alone is worked out from n=1 (checked on a real CX II CAS).
      const first = (s: SeqTerms) => (customs.length && !s.initValues.length ? Math.min(1, s.nmin) : s.nmin);
      const last = (nmax: number) => (customs.length ? Math.max(nmax, CUSTOM_LAST) : nmax);
      const terms = await seqTerms(giac, page.id, sequences, (s) => [first(s), last(sequences.find((q) => q.n === s.n)!.nmax)]);
      const out: { n: number; custom?: boolean; pts: [number, number][] }[] = [];
      for (const s of sequences) {
        if (s.hidden) continue;
        const pts: [number, number][] = [];
        (terms.get(s.n) ?? []).forEach((v, i) => {
          const n = first(s) + i;
          if (n >= s.nmin && n <= s.nmax && (n - s.nmin) % s.nstep === 0) pts.push([n, v]);
        });
        out.push({ n: s.n, pts });
      }
      for (const c of customs) {
        const [sx, sy] = [sequences.find((s) => s.n === c.x), sequences.find((s) => s.n === c.y)];
        if (c.hidden || !sx || !sy) continue;
        const [tx, ty] = [terms.get(c.x) ?? [], terms.get(c.y) ?? []];
        const pts: [number, number][] = [];
        for (let k = Math.max(1, first(sx), first(sy)); k <= CUSTOM_LAST; k++) pts.push([tx[k - first(sx)]!, ty[k - first(sy)]!]);
        out.push({ n: c.n, custom: true, pts });
      }
      if (!cancelled) setSeqPts(out);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seqKey stands for the sequences
  }, [giac, ready, seqKey]);

  // Scatter plots: each pair of lists' points, fetched afresh when the plots
  // change (a list edited on a Lists page is new when this page next opens).
  const [scatterPts, setScatterPts] = useState<{ n: number; pts: [number, number][] }[]>([]);
  const scatters = page.scatters ?? [];
  const scKey = scatters.map((sc) => `${sc.n}:${sc.x}:${sc.y}:${sc.hidden ? 1 : 0}`).join("|");
  const fitted = useRef(false);
  useEffect(() => {
    if (!giac || !ready || !scatters.length) return;
    let cancelled = false;
    void (async () => {
      const out: { n: number; pts: [number, number][] }[] = [];
      for (const sc of scatters) {
        if (sc.hidden) continue;
        const xs = parseNumbers(await giac(`evalf(${RENAME_IN[sc.x] ?? sc.x})`));
        const ys = parseNumbers(await giac(`evalf(${RENAME_IN[sc.y] ?? sc.y})`));
        out.push({ n: sc.n, pts: xs.slice(0, ys.length).map((x, i) => [x, ys[i]!] as [number, number]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)) });
      }
      if (cancelled) return;
      setScatterPts(out);
      // A page that's only a plot (as Data & Statistics makes) fits its window to the data once, as the handheld does,
      // unless its window was set: a file's own window is kept (checked on a real CX II CAS).
      const all = out.flatMap((s) => s.pts);
      if (!fitted.current && all.length && !page.functions.length && isStandardWindow(page.window)) {
        fitted.current = true;
        const [x0, x1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
        const [y0, y1] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
        const dx = (x1 - x0 || 1) * 0.1;
        const dy = (y1 - y0 || 1) * 0.1;
        const win = { xmin: x0 - dx, xmax: x1 + dx, ymin: y0 - dy, ymax: y1 + dy };
        onWindow({ ...win, xscl: autoScale(win.xmin, win.xmax), yscl: autoScale(win.ymin, win.ymax, "y") });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scKey stands for scatters
  }, [giac, ready, scKey]);

  // What Zoom – Fit fits besides the functions: every parametric or polar curve's, sequence's and scatter
  // plot's points (checked on a real CX II CAS: a sequence's terms widen x to its n range).
  useEffect(() => {
    onPoints?.([...pars, ...seqPts, ...scatterPts].flatMap((c) => c.pts.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y))));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onPoints is a fresh arrow each render
  }, [pars, seqPts, scatterPts]);

  // Diff Eqs: the first one's slope field (the axes follow the page's first
  // Diff Eq, as on the handheld) and each one's solution through its (x0, y0).
  const [field, setField] = useState<SlopeField | null>(null);
  const [solutions, setSolutions] = useState<{ n: number; pts: [number, number][] }[]>([]);
  const des = page.des ?? [];
  const deSet = page.deSettings ?? DE_DEFAULTS;
  const deKey =
    sliderKey + JSON.stringify(deSet) + des.map((d) => `${d.n}:${d.rhs}:${d.x0}:${d.y0}:${d.hidden ? 1 : 0}`).join("|");
  useEffect(() => {
    if (!giac || !ready) return;
    let cancelled = false;
    void (async () => {
      const first = des.find((d) => !d.hidden);
      const f = first && deSet.field === "Slope" ? await sampleField(giac, deName(page.id, first.n), w, deSet.resolution) : null;
      const sols = [];
      for (const d of des)
        if (!d.hidden && d.x0 !== undefined && d.y0 !== undefined)
          sols.push({ n: d.n, pts: await solveDE(giac, deName(page.id, d.n), d.x0, d.y0, deSet) });
      if (!cancelled) {
        setField(f);
        setSolutions(sols);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deKey stands for des and deSet
  }, [giac, ready, deKey, w]);

  const [sliderMenu, setSliderMenu] = useState<{ name: string; x: number; y: number } | null>(null);
  /** The slider last used, drawn in blue; the newest until one is touched. */
  const [usedSlider, setUsedSlider] = useState<string | null>(null);
  const sliders = page.sliders ?? [];
  const activeSlider = sliders.some((sl) => sl.name === usedSlider) ? usedSlider : (sliders.at(-1)?.name ?? null);
  // New sliders take over: the first of a batch (a, then b) is the one in blue.
  const sliderNames = sliders.map((sl) => sl.name).join(",");
  const seenSliders = useRef(sliderNames);
  useEffect(() => {
    const before = new Set(seenSliders.current.split(","));
    const added = sliderNames.split(",").find((n) => n && !before.has(n));
    if (added) setUsedSlider(added);
    seenSliders.current = sliderNames;
  }, [sliderNames]);
  /** After Move: the slider follows the pointer until a click (or a tap) puts it down there. */
  const [moving, setMoving] = useState<string | null>(null);
  // The graph under the pointer: drawn heavier, with its name beside the pointer, as the handheld shows it.
  const [hoverFn, setHoverFn] = useState<{ n: number; x: number; y: number; mode?: Grab["mode"] } | null>(null);
  // What else the pointer is over (an axis, a curve, a label, a text): its words beside the pointer, as the handheld writes them.
  const [hoverT, setHoverT] = useState<{ t: GraphTarget; x: number; y: number } | null>(null);
  /** The mark under the pointer whose label was left out for want of room (`leftOutAt`), by its place in page.marks. */
  const [pointed, setPointed] = useState<number>();
  /** A text being dragged: which, where the pointer took it, and whether it has moved. */
  const textDrag = useRef<{ i: number; dx: number; dy: number; moved: boolean; x0: number; y0: number } | null>(null);
  // Dragging a graph by hand: what was grabbed, and the shape it has now (drawn, and its label written, as it moves).
  const shapeDrag = useRef<{ n: number; grab: Grab; lift: number; x: number; y: number; moved: boolean } | null>(null);
  const [shaped, setShaped] = useState<{ n: number; shape: Shape; text: string } | null>(null);
  const shapes = useMemo(
    () => new Map(page.functions.flatMap((f) => (f.hidden || f.condition ? [] : [[f.n, shapeOf(f.text, !degrees)] as const]))),
    [page.functions, degrees],
  );
  const placeAt = (name: string, e: { clientX: number; clientY: number }) => {
    const r = (frame ? root : box).current!.getBoundingClientRect();
    onSliderPlace(name, {
      x: Math.min(0.9, Math.max(0, (e.clientX - r.left) / r.width)),
      y: Math.min(0.9, Math.max(0, (e.clientY - r.top) / r.height)),
    });
  };

  const tool = page.tool;
  // Graph Trace on a relation follows its longest piece of curve.
  const paths = useMemo(() => new Map(grids.map((g) => [g.n, relationPaths(g)[0]])), [grids]);
  // Every piece of each relation's curve, for finding the one under the pointer.
  const relCurves = useMemo(() => grids.filter((g) => !(page.relations ?? []).find((r) => r.n === g.n)?.hidden).map((g) => ({ n: g.n, pts: relationPaths(g).flatMap((q) => [...q.pts, [NaN, NaN] as [number, number]]) })), [grids, page.relations]);
  const curve = tool?.kind === "trace" ? tool.curve : undefined;
  const relPath = curve?.kind === "rel" ? paths.get(curve.n) : undefined;
  // A relation's trace starts at its starting point once the curve is known.
  useEffect(() => {
    if (curve?.kind === "rel" && !Number.isFinite(curve.at) && relPath) onToolX(relationStart(relPath));
  }, [curve, relPath, onToolX]);
  const [parPt, setParPt] = useState<[number, number] | null>(null);
  const curvePt: [number, number] | null =
    curve?.kind === "rel" ? (relPath && Number.isFinite(curve.at) ? pointAlong(relPath, curve.at) : null) : curve?.kind === "par" ? parPt : null;
  useEffect(() => {
    if (!ask || curve?.kind !== "par" || !Number.isFinite(curve.at)) return;
    let cancelled = false;
    void (async () => {
      const [gx, gy] = parNames(page.id, curve.n, curve.polar);
      const [x, y] = parseNumbers(await ask(`evalf([${gx}(${curve.at}),${gy}(${curve.at})])`));
      if (!cancelled) setParPt(Number.isFinite(x) && Number.isFinite(y) ? [x!, y!] : null);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- giac and ready stand for ask
  }, [giac, ready, curve, page.id, parKey]);
  useEffect(() => {
    if (!ask || !tool || curve) return;
    let cancelled = false;
    void (async () => {
      const y = await valueAt(ask, fnName(page.id, tool.fn), tool.x);
      const s = tool.kind === "dydx" ? await slopeAt(ask, fnName(page.id, tool.fn), tool.x) : NaN;
      const all: { n: number; y: number }[] = [];
      if (tool.kind === "trace" && tool.all)
        for (const n of graphsOf(page)) all.push({ n, y: await valueAt(ask, fnName(page.id, n), tool.x) });
      if (!cancelled) {
        setToolY(y);
        setSlope(s);
        setAllYs(all);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- giac and ready stand for ask
  }, [giac, ready, tool, curve, page.id]);

  // Graph Trace's stops on the traced function, found again when the curves or the window change.
  const traceFn = tool?.kind === "trace" && !tool.all && !curve ? tool.fn : null;
  useEffect(() => {
    if (!ask || traceFn === null || !onTraceStops) return;
    let cancelled = false;
    void traceStops(ask, fnName(page.id, traceFn), w).then((stops) => {
      if (!cancelled) onTraceStops(traceFn, stops);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- giac and ready stand for ask
  }, [giac, ready, traceFn, samples, w, page.id, onTraceStops]);

  // Mouse: drag the background to pan, wheel to zoom about the pointer. With a
  // tool running, the trace point or bound follows the pointer and a click
  // sets the bound.
  const drag = useRef<{ x: number; y: number; w: GraphWindow; moved: boolean } | null>(null);
  const xAt = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    return w.xmin + ((clientX - r.left) / r.width) * (w.xmax - w.xmin);
  };
  const yAt = (clientY: number) => {
    const r = box.current!.getBoundingClientRect();
    return w.ymax - ((clientY - r.top) / r.height) * (w.ymax - w.ymin);
  };
  /** The trace position under the pointer: x on a function, the nearest point on a curve. */
  const traceAt = (e: ReactPointerEvent): number => {
    const [x, y] = [xAt(e.clientX), yAt(e.clientY)];
    if (curve?.kind === "rel") return relPath ? nearestAlong(relPath, x, y) : NaN;
    if (curve?.kind === "par") {
      const c = parametrics.find((q) => isPar(q, curve.n, curve.polar));
      const pts = pars.find((q) => isPar(q, curve.n, curve.polar))?.pts ?? [];
      let [best, gap] = [0, Infinity];
      pts.forEach(([px, py], k) => {
        const d = Math.hypot(px - x, py - y);
        if (d < gap) [gap, best] = [d, k];
      });
      return c ? Math.min(c.tmax, c.tmin + best * c.tstep) : NaN;
    }
    return x;
  };
  /** The function whose curve is under the pointer (within a few pixels), for choosing a graph. */
  const graphAt = (e: ReactPointerEvent): number | undefined => {
    const r = box.current!.getBoundingClientRect();
    const [x, Y] = [xAt(e.clientX), e.clientY - r.top];
    const reach = Math.max(14, r.height * 0.05);
    let [best, gap]: [number | undefined, number] = [undefined, reach];
    for (const s of samples) {
      if (s.xs.length < 2) continue;
      const dx = s.xs[1]! - s.xs[0]!;
      const i = Math.round((x - s.xs[0]!) / dx);
      // The nearest of a few samples either side, so a steep curve is still easy to hit.
      for (let k = Math.max(0, i - 3); k <= Math.min(s.xs.length - 1, i + 3); k++) {
        const y = s.ys[k];
        if (y === undefined || !Number.isFinite(y)) continue;
        const d = Math.hypot(((s.xs[k]! - x) / (w.xmax - w.xmin)) * r.width, ((w.ymax - y) / (w.ymax - w.ymin)) * r.height - Y);
        if (d < gap) [gap, best] = [d, s.n];
      }
    }
    return best;
  };
  /**
   * What's under the pointer (graphs/targets.ts): a label or text it's on, one of the axes' numbers, a
   * function, a relation or a parametric or polar curve, the axes, or else the page. Objects come before
   * the axes, as on the handheld.
   */
  const targetAt = (e: { clientX: number; clientY: number; target: EventTarget | null }): GraphTarget => {
    const el = (e.target as Element | null)?.closest?.("[data-gobj]");
    const o = el ? objOf(el.getAttribute("data-gobj") ?? "") : null;
    if (o) return o;
    const r = box.current!.getBoundingClientRect();
    const [X, Y] = [e.clientX - r.left, e.clientY - r.top];
    const num = axisNumberBoxes(page, size.w, size.h, size.sw).find((b) => X >= b.left - 2 && X <= b.left + b.w + 2 && Y >= b.top - 2 && Y <= b.top + b.h + 2);
    if (num) return { kind: "value", end: num.end, part: num.part };
    const name = axisNames(page, size.w, size.h, size.sw).find((b) => Math.abs(X - b.mid) <= b.half + 2 && Math.abs(Y - b.y - b.half) <= b.half + 2);
    if (name) return { kind: "axisName", part: name.part };
    const n = graphAt(e as ReactPointerEvent);
    if (n !== undefined) return { kind: "fn", n: ownerFn(n) };
    const reach = Math.max(6, r.height * 0.02);
    const toX = (x: number) => ((x - w.xmin) / (w.xmax - w.xmin)) * r.width;
    const toY = (y: number) => ((w.ymax - y) / (w.ymax - w.ymin)) * r.height;
    const c = pars.find((q) => !parametrics.find((pc) => isPar(pc, q.n, q.polar))?.hidden && nearCurve(q.pts, toX, toY, X, Y, reach));
    if (c) return { kind: "par", n: c.n, ...(c.polar ? { polar: true } : {}) };
    const rel = relCurves.find((q) => nearCurve(q.pts, toX, toY, X, Y, reach));
    if (rel) return { kind: "rel", n: rel.n };
    if (!page.axisLooks?.axes?.hide && onAxes(page, r.width, r.height, X, Y)) return { kind: "axes" };
    return { kind: "page" };
  };
  // The keypad's pointer (graph-keys.ts movePointer): shown once the arrows move it, until the mouse moves;
  // what it's over is worked out as for the mouse, so ctrl+menu there gives that thing's menu.
  const [kbdPtr, setKbdPtr] = useState(false);
  const firstPtr = useRef(page.ptr);
  useEffect(() => {
    const at = page.ptr;
    const el = box.current;
    if (!at || at === firstPtr.current || !el) return;
    firstPtr.current = undefined;
    setKbdPtr(true);
    const r = el.getBoundingClientRect();
    const [cx, cy] = [r.left + at.x * r.width, r.top + at.y * r.height];
    const t = targetAt({ clientX: cx, clientY: cy, target: document.elementFromPoint(cx, cy) });
    onHover?.(t);
    setHoverT(t.kind === "page" ? null : { t, x: at.x * r.width, y: at.y * r.height });
    setPointed(leftOutAt(at.x * r.width, at.y * r.height));
    setHoverFn(t.kind === "fn" ? { n: t.n, x: at.x * r.width, y: at.y * r.height } : null);
    // Only a move of the pointer looks again; the page's other changes leave what it's over alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.ptr]);
  /** A click's object: what it landed on, if that's something a click selects. */
  const clickAt = (e: ReactPointerEvent): GraphObj | null => {
    const t = targetAt(e);
    return isObj(t) ? t : null;
  };
  const choosing = tool?.kind === "bounds" && tool.stage === "graph";
  const latest = useRef({ w, onWindow });
  latest.current = { w, onWindow };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const { w: cur, onWindow: set } = latest.current;
      const r = el.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width;
      const fy = (e.clientY - r.top) / r.height;
      set(wheelZoom(cur, cur.xmin + fx * (cur.xmax - cur.xmin), cur.ymax - fy * (cur.ymax - cur.ymin), e.deltaY > 0));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  const pointer = {
    // Moving a slider: the click that puts it down lands on the slider itself
    // (it follows the pointer) or a label, which keep their clicks. Take it first.
    onPointerDownCapture: (e: ReactPointerEvent) => {
      if (!moving || e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();
      placeAt(moving, e);
      setMoving(null);
    },
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      if (page.zoomBox) {
        onBox?.(xAt(e.clientX), yAt(e.clientY), true);
        return;
      }
      if (page.mathDraw) {
        setStroke([[xAt(e.clientX), yAt(e.clientY)]]);
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
      if (tool) {
        if (choosing) {
          const n = graphAt(e);
          if (n !== undefined) onToolFn(n, { x: xAt(e.clientX) });
        } else if (tool.kind === "bounds") onConfirm(xAt(e.clientX));
        else if (tool.kind === "dydx") onConfirm(traceAt(e));
        else onToolX(traceAt(e));
        return;
      }
      // The page's Pin holds the view still.
      if (page.pinAll) {
        onPick?.(clickAt(e));
        return;
      }
      // On a graph the handheld can reshape (a line, a parabola, a wave): grab it there. Anywhere else the drag pans.
      const n = onShape ? graphAt(e) : undefined;
      // A pinned graph holds its shape: a click on it only selects it (checked on a real CX II CAS).
      if (n !== undefined && isPinned(page, { kind: "fn", n: ownerFn(n) })) {
        onPick?.({ kind: "fn", n: ownerFn(n) });
        return;
      }
      // Pinned axes hold the window: a drag that starts on them doesn't pan.
      if (page.pinAxes && n === undefined && targetAt(e).kind === "axes") return;
      const shape = n === undefined ? null : shapes.get(n);
      if (n !== undefined && shape) {
        const [x, y] = [xAt(e.clientX), yAt(e.clientY)];
        const on = shapeAt(shape, x);
        shapeDrag.current = { n, grab: grab(shape, x, on, w.xmin, w.xmax), lift: on - y, x: e.clientX, y: e.clientY, moved: false };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        return;
      }
      setHoverFn(null);
      drag.current = { x: e.clientX, y: e.clientY, w, moved: false };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent) => {
      if (page.zoomBox) {
        onBox?.(xAt(e.clientX), yAt(e.clientY), false);
        return;
      }
      if (stroke) {
        setStroke([...stroke, [xAt(e.clientX), yAt(e.clientY)]]);
        return;
      }
      if (moving) {
        placeAt(moving, e);
        return;
      }
      if (kbdPtr) setKbdPtr(false);
      const sd = shapeDrag.current;
      if (sd) {
        if (Math.abs(e.clientX - sd.x) + Math.abs(e.clientY - sd.y) > 3) sd.moved = true;
        if (!sd.moved) return;
        const shape = dragShape(sd.grab, xAt(e.clientX), yAt(e.clientY) + sd.lift);
        // Written to what a pixel is worth along each axis, as the handheld rounds them.
        const text = shapeText(shape, decimalsFor((w.xmax - w.xmin) / (size.w || 1)), decimalsFor((w.ymax - w.ymin) / (size.h || 1)));
        setShaped({ n: sd.n, shape, text });
        return;
      }
      const d = drag.current;
      if (d) {
        const dx = ((e.clientX - d.x) / size.w) * (d.w.xmax - d.w.xmin);
        const dy = ((e.clientY - d.y) / size.h) * (d.w.ymax - d.w.ymin);
        if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true;
        if (d.moved)
          onWindow({ ...d.w, xmin: d.w.xmin - dx, xmax: d.w.xmax - dx, ymin: d.w.ymin + dy, ymax: d.w.ymax + dy });
      } else if (choosing) {
        const n = graphAt(e);
        if (n !== undefined && n !== tool.fn) onToolFn(n);
      } else if (tool) onToolX(tool.kind === "bounds" ? xAt(e.clientX) : traceAt(e));
      else {
        const n = graphAt(e);
        const r = box.current!.getBoundingClientRect();
        // Over a graph that can be dragged, the pointer shows what a drag there would do.
        const shape = n === undefined || !onShape || page.pinAll || isPinned(page, { kind: "fn", n: ownerFn(n) }) ? null : shapes.get(n);
        const x = xAt(e.clientX);
        const mode = shape ? grab(shape, x, shapeAt(shape, x), w.xmin, w.xmax).mode : undefined;
        setHoverFn(n === undefined ? null : { n, x: e.clientX - r.left, y: e.clientY - r.top, mode });
        const t = targetAt(e);
        onHover?.(t);
        setHoverT(t.kind === "page" ? null : { t, x: e.clientX - r.left, y: e.clientY - r.top });
        setPointed(leftOutAt(e.clientX - r.left, e.clientY - r.top));
      }
    },
    onPointerLeave: () => {
      setHoverFn(null);
      setHoverT(null);
      setPointed(undefined);
      onHover?.(null);
    },
    // A right-click is ctrl+menu with the pointer there, as on the handheld.
    onContextMenu: (e: ReactMouseEvent) => {
      if (tool || page.zoomBox) return;
      e.preventDefault();
      onContext?.(targetAt(e));
    },
    onPointerUp: (e: ReactPointerEvent) => {
      const sd = shapeDrag.current;
      if (sd) {
        shapeDrag.current = null;
        if (!sd.moved || !shaped) {
          setShaped(null);
          onPick?.({ kind: "fn", n: sd.n });
        } else {
          onShape?.(sd.n, shaped.text);
          // Should the engine refuse it, the graph goes back to what it was.
          const mine = shaped;
          setTimeout(() => setShaped((s) => (s === mine ? null : s)), 3000);
        }
        return;
      }
      // A click (no drag) on a graph picks it, for its context menu; on empty space it lets it go.
      if (drag.current && !drag.current.moved) onPick?.(clickAt(e));
      drag.current = null;
      if (stroke) {
        if (stroke.length > 4) onMathDraw?.(stroke);
        setStroke(null);
      }
    },
  };

  const px = (x: number) => ((x - w.xmin) / (w.xmax - w.xmin)) * size.w;
  const py = (y: number) => ((w.ymax - y) / (w.ymax - w.ymin)) * size.h;

  // Geometry Trace keeps each earlier set of curves while it's on; Erase (or turning it off) clears them.
  useEffect(() => {
    if (page.geoTrace && lastSamples.current.length && lastSamples.current !== samples) ghosts.current = [...ghosts.current, lastSamples.current].slice(-80);
    lastSamples.current = samples;
  }, [samples, page.geoTrace]);
  useEffect(() => {
    ghosts.current = [];
  }, [page.traceErased, page.geoTrace]);

  // Path Plot: the point runs from one end to the other over the set time.
  useEffect(() => {
    const run = page.pathPlot;
    if (!run) return setPathT(0);
    let frame = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - run.started) / ((page.pathSeconds ?? 4) * 1000));
      setPathT(t);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [page.pathPlot, page.pathSeconds]);

  useEffect(() => {
    if (!size.w) return;
    const dpr = window.devicePixelRatio || 1;
    const [under, g] = [paper.current, canvas.current].map((c) => {
      if (!c) return null;
      c.width = size.w * dpr;
      c.height = size.h * dpr;
      const to = c.getContext("2d");
      to?.setTransform(dpr, 0, 0, dpr, 0, 0);
      return to;
    });
    if (!under || !g) return;
    const halos: { n: number; colour: string; solid?: boolean }[] = highlights.flatMap((h) => (h.target.kind === "fn" ? [{ n: h.target.n, colour: flagHex(h.tone) }] : []));
    if (hoverFn && !tool) halos.push({ n: hoverFn.n, colour: samples.find((s) => s.n === hoverFn.n)?.colour ?? fnColour(page, hoverFn.n), solid: true });
    // A graph being dragged is drawn from its new shape until the engine has it.
    const shown = shaped ? samples.map((sm) => (sm.n === shaped.n ? { ...sm, ys: sm.xs.map((x) => shapeAt(shaped.shape, x)) } : sm)) : samples;
    drawPaper(under, size.w, size.h, page, shown, grids);
    draw(g, size.w, size.h, size.sw, page, shown, toolY, grids, pars, field, solutions, halos);
    const toX = (x: number) => ((x - page.window.xmin) / (page.window.xmax - page.window.xmin)) * size.w;
    const toY = (y: number) => ((page.window.ymax - y) / (page.window.ymax - page.window.ymin)) * size.h;
    // Geometry Trace: earlier places of each graph, faint.
    if (!page.hideAnalytic && ghosts.current.length) {
      g.save();
      g.globalAlpha = 0.25;
      g.lineWidth = Math.max(1, size.w * 0.003);
      for (const set of ghosts.current)
        for (const s of set) {
          g.strokeStyle = fnColour(page, s.n);
          g.beginPath();
          let pen = false;
          s.xs.forEach((x, i) => {
            const y = s.ys[i]!;
            if (!Number.isFinite(y)) return void (pen = false);
            if (pen) g.lineTo(toX(x), toY(y));
            else g.moveTo(toX(x), toY(y));
            pen = true;
          });
          g.stroke();
        }
      g.restore();
    }
    // Path Plot: the graph drawn bold as far as the running point, and the point itself.
    if (page.pathPlot && !page.hideAnalytic) {
      const run = page.pathPlot;
      const pts: [number, number][] =
        run.kind === "fn"
          ? (() => {
              const s = samples.find((q) => ownerFn(q.n) === run.n);
              return s ? s.xs.map((x, i) => [x, s.ys[i]!] as [number, number]) : [];
            })()
          : (pars.find((q) => isPar(q, run.n, run.polar))?.pts ?? []);
      const upto = Math.max(1, Math.round(pts.length * pathT));
      g.save();
      g.strokeStyle = palette.casInk;
      g.lineWidth = Math.max(2, size.w * 0.006);
      g.beginPath();
      let pen = false;
      let last: [number, number] | null = null;
      for (const [x, y] of pts.slice(0, upto)) {
        if (!Number.isFinite(y) || !Number.isFinite(x)) {
          pen = false;
          continue;
        }
        if (pen) g.lineTo(toX(x), toY(y));
        else g.moveTo(toX(x), toY(y));
        pen = true;
        last = [x, y];
      }
      g.stroke();
      if (last) {
        g.fillStyle = palette.casF2;
        g.beginPath();
        g.arc(toX(last[0]), toY(last[1]), Math.max(4, size.w * 0.009), 0, 2 * Math.PI);
        g.fill();
      }
      g.restore();
    }
    // Sequences: a dot per term, joined where the handheld's file joined them; a Custom plot's the same (dots alone unless its Attributes join them, checked on a real CX II CAS).
    const ww = page.window;
    const X = (x: number) => ((x - ww.xmin) / (ww.xmax - ww.xmin)) * size.w;
    const Y = (y: number) => ((ww.ymax - y) / (ww.ymax - ww.ymin)) * size.h;
    for (const s of seqPts) {
      const custom = page.customPlots?.find((c) => c.n === s.n);
      g.fillStyle = g.strokeStyle = s.custom ? customColour(page, s.n) : seqColour(page, s.n);
      const r = Math.max(2, size.w * 0.005);
      if ((s.custom ? custom : page.sequences?.find((q) => q.n === s.n))?.joined) {
        g.lineWidth = Math.max(1, size.w * 0.003);
        g.beginPath();
        s.pts.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)).forEach(([x, y], k) => (k ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
        g.stroke();
      }
      for (const [x, y] of s.pts) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        g.beginPath();
        g.arc(X(x), Y(y), r, 0, 2 * Math.PI);
        g.fill();
      }
    }
    // Scatter plots: a small square per point, in the plot's colour.
    for (const sc of scatterPts) {
      g.fillStyle = drawnIn(page, "scatter", sc.n);
      for (const [x, y] of sc.pts)
        g.fillRect(((x - ww.xmin) / (ww.xmax - ww.xmin)) * size.w - 2.5, ((ww.ymax - y) / (ww.ymax - ww.ymin)) * size.h - 2.5, 5, 5);
    }
  }, [size, page, samples, toolY, grids, pars, field, solutions, scatterPts, seqPts, highlights, pathT, hoverFn?.n, tool, shaped]);

  /** Where a highlighted function's number goes: on its curve, from a third of the way across, in the middle of the window's height (clear of the top bar and the entry line). */
  const onCurve = (n: number) => {
    const s = samples.find((x) => ownerFn(x.n) === n);
    if (!s) return null;
    const span = w.ymax - w.ymin;
    const from = Math.floor(s.xs.length / 3);
    for (const band of [0.25, 0.1]) {
      for (let k = 0; k < s.xs.length; k++) {
        const i = (from + k) % s.xs.length;
        const y = s.ys[i];
        if (y !== undefined && Number.isFinite(y) && y > w.ymin + band * span && y < w.ymax - band * span) return { x: px(s.xs[i]!), y: py(y) };
      }
    }
    return null;
  };

  const labelFor = (n: number) => {
    const s = samples.find((x) => x.n === n);
    if (!s) return null;
    // The handheld writes the label just right of the curve, in the upper
    // part of the window: take the rightmost point there.
    const span = w.ymax - w.ymin;
    for (let i = s.ys.length - 1; i >= 0; i--) {
      const y = s.ys[i];
      if (y !== undefined && Number.isFinite(y) && y > w.ymin + 0.45 * span && y < w.ymax - 0.12 * span) {
        return { x: px(s.xs[i]!) + fs * 0.7, y: py(y) + fs * 1.2 };
      }
    }
    const order = [0.78, 0.7, 0.85, 0.6, 0.9, 0.5, 0.4, 0.3, 0.2];
    for (const frac of order) {
      const i = Math.floor(frac * (s.ys.length - 1));
      const y = s.ys[i];
      if (y !== undefined && Number.isFinite(y) && y < w.ymax && y > w.ymin) return { x: px(s.xs[i]!), y: py(y) };
    }
    return null;
  };

  // The page's plane: all of the page, under the graph or, in Plane Geometry, round the analytic window's frame.
  const plane = page.plane ?? PLANE_VIEW;
  const cm = (frame ? size.sw : size.w) / plane.w;
  const framed = frame && { left: size.sw / 2 + (frame.xmin - plane.x) * cm, top: size.sh / 2 - (frame.ymax - plane.y) * cm, width: (frame.xmax - frame.xmin) * cm, height: (frame.ymax - frame.ymin) * cm };
  /** Where a text's (0, 0) is in the box, and its units' sizes: the plane's cm, or the graph's. */
  const textUnits = (t: GraphText) =>
    t.plane
      ? { left: (frame ? size.sw : size.w) / 2 - plane.x * cm - (framed?.left ?? 0), top: (frame ? size.sh : size.h) / 2 + plane.y * cm - (framed?.top ?? 0), x: cm, y: cm }
      : { left: px(0), top: py(0), x: size.w / (w.xmax - w.xmin), y: size.h / (w.ymax - w.ymin) };
  /** On the whole page rather than in the frame, over what's drawn on the plane. */
  const wholePage = framed && { left: -framed.left, top: -framed.top, width: size.sw, height: size.sh };

  const fs = Math.max(10, size.sw * 0.04);
  // The labels' sizes as drawn, read after each render and before it's painted, so they're placed by what they really
  // take up; an estimate from the text stands in until a label has been drawn once.
  const labelEls = useRef(new Map<string, HTMLElement>());
  const [labelSize, setLabelSize] = useState<Record<string, { w: number; h: number; em?: number }>>({});
  useLayoutEffect(() => {
    let next: typeof labelSize | null = null;
    for (const [k, el] of labelEls.current) {
      const [w, h] = [el.offsetWidth, el.offsetHeight];
      const was = labelSize[k];
      if (!was || Math.abs(was.w - w) > 0.5 || Math.abs(was.h - h) > 0.5) {
        // Its width in ems, which markFont sizes it by: kept while it's only the pixels' rounding that has changed it.
        const em = w / parseFloat(getComputedStyle(el).fontSize);
        (next ??= { ...labelSize })[k] = { w, h, em: was?.em && Math.abs(em / was.em - 1) < 0.03 ? was.em : em };
      }
    }
    if (next) setLabelSize(next);
  });
  const measured = (k: string) => (el: HTMLElement | null) => void (el ? labelEls.current.set(k, el) : labelEls.current.delete(k));
  // What Analyze Graph wrote for mark i (a tilted conic's exact equation can be twice as wide as the page), small enough
  // to be read whole: the handheld runs it off the edge, and nothing else shows it.
  const markFont = (i: number, base: number) => (size.w ? Math.min(base, (size.w * 0.97) / (labelSize[`p${i}`]?.em ?? 1)) : base);
  const axisBoxes = axisNumberBoxes(page, size.w, size.h, size.sw);
  const pointText = (m: { x: number; y: number; text?: [string, string] }) => (m.text ? m.text.join() : `${pageNumber(page, m.x)},${pageNumber(page, m.y)}`);
  const points = page.marks.flatMap((m, i) =>
    m.kind === "point" && !m.gone ? [{ i, x: px(m.x), y: py(m.y), drop: m.text?.join(), ...(labelSize[`p${i}`] ?? { w: fs * 0.95 * (0.56 * pointText(m).length + 0.9), h: fs * 0.95 * 1.3 }) }] : [],
  );
  const overlaps = (a: Box, b: Box) => a.left < b.left + b.w && b.left < a.left + a.w && a.top < b.top + b.h && b.top < a.top + a.h;
  // The functions' labels first, kept off the curves, the axis numbers and the marked points; then the points' labels,
  // kept off those.
  // A graph being dragged: its label says its new function as it moves, as the handheld's does.
  const fnsShown = shaped
    ? page.functions.map((f) => {
        if (f.n !== shaped.n) return f;
        try {
          return { ...f, text: shaped.text, row: astToRow(parse(shaped.text)) };
        } catch {
          return f;
        }
      })
    : page.functions;
  // The colour its Set Conditions give a function, or its own; one they hide has no label either.
  const colourNow = (n: number) => samples.find((s) => s.n === n)?.colour ?? fnColour(page, n);
  // Each graph of a family has a label of its own, its name alone (f1_1, f1_2 …), as on the handheld.
  const named = fnsShown
    .filter((f) => !f.hidden && (!f.condition || samples.some((s) => ownerFn(s.n) === f.n)))
    .flatMap((f) => {
      const members = samples.filter((s) => ownerFn(s.n) === f.n && memberIndex(s.n) >= 0);
      return members.length ? members.map((s) => ({ ...f, n: s.n, text: "" })) : [f];
    });
  const fnLabels = placeLabels(named, labelFor, size.w, fs, (f) => labelSize[`f${f.n}`] ?? { w: fs * 0.6 * (6 + f.text.length), h: fs * 1.6 }, (b) => {
    const inside = (x: number, y: number) => x >= b.left && x <= b.left + b.w && y >= b.top && y <= b.top + b.h;
    let n = 0;
    for (const sm of samples) sm.xs.forEach((x, i) => inside(px(x), py(sm.ys[i]!)) && n++);
    for (const a of axisBoxes) if (overlaps(a, b)) n += 20;
    for (const q of points) if (inside(q.x, q.y)) n += 40;
    // Off the graph is worst of all: the label couldn't be read.
    if (b.left < 0 || b.top < 0 || b.left + b.w > size.w || b.top + b.h > size.h) n += 1000;
    return n;
  });
  const showLabels = !page.hideAnalytic && !page.gsettings?.hideLabels;
  // A selected label or text, or the one under the pointer, is lit, as the handheld shades it.
  const lit = (key: string) => (page.picked ?? []).includes(key) || (hoverT && isObj(hoverT.t) && objKey(hoverT.t) === key);
  // What's under a graph's label shows half through, so it reads over a region or a curve, as on the handheld (checked on a real CX II CAS).
  const labelLit = (g: Labelled) => (lit(objKey({ kind: "label", of: g })) ? "bg-casSelectSoft" : "bg-casScreen/50");
  const textLit = (i: number) => (lit(objKey({ kind: "text", i })) ? "bg-casSelectSoft" : undefined);
  const fnBoxes = showLabels ? fnLabels.map((l) => ({ left: l.left, top: l.top, ...(labelSize[`f${l.f.n}`] ?? { w: fs * 0.6 * (6 + l.f.text.length), h: fs * 1.6 }) })) : [];
  // Analyze Conics' equations and lengths are placed with them; a value is where it was put, which they keep off.
  const sized = (i: number, text: string) => labelSize[`p${i}`] ?? { w: fs * 0.95 * (0.56 * text.length + 0.9), h: fs * 1.3 };
  const conics = page.marks.flatMap((m, i) => {
    if (m.gone) return [];
    if (m.kind === "chord") return [{ i, x: px(m.from[0]), y: py(m.from[1]), drop: m.text, ...sized(i, m.text) }];
    if (m.kind !== "line" || !m.text) return [];
    const e = acrossWindow(m, w);
    return e ? [{ i, x: 0, y: 0, along: [px(e[0]), py(e[1]), px(e[2]), py(e[3])] as [number, number, number, number], drop: m.text, ...sized(i, m.text) }] : [];
  });
  const values = page.marks.flatMap((m, i) => {
    if (m.gone || m.kind !== "value" || !m.at) return [];
    const box = sized(i, m.text ?? "");
    return [{ i, left: Math.max(0, Math.min(px(m.at[0]), size.w - box.w)), top: Math.max(0, Math.min(py(m.at[1]), size.h - box.h)), ...box }];
  });
  const relLabels = relations
    .filter((r) => !r.hidden)
    .map((r, k) => {
      const at = relLabelAt(grids.find((g) => g.n === r.n), size.w, size.h, fs, k);
      const box = labelSize[`rel${r.n}`] ?? { w: 0, h: 0 };
      // Whole on the page, where it fits, and below a function's label already there.
      return { r, ...box, ...belowOthers({ left: Math.max(0, Math.min(at.left, size.w - box.w)), top: at.top, ...box }, fnBoxes, size.h) };
    });
  const relBoxes = showLabels ? relLabels.filter(({ r }) => !labelHidden(page, { kind: "rel", n: r.n })) : [];
  const parLabels = parametrics
    .filter((c) => !c.hidden)
    .map((c, k) => {
      const at = parLabelAt(
        pars.find((p) => isPar(p, c.n, c.polar)),
        w,
        size.w,
        size.h,
        fs,
        k + relations.length,
      );
      const box = labelSize[parId(c)] ?? { w: 0, h: 0 };
      return { c, ...box, ...belowOthers({ ...at, ...box }, [...fnBoxes, ...relBoxes], size.h) };
    });
  const parBoxes = showLabels ? parLabels.filter(({ c }) => !labelHidden(page, { kind: "par", n: c.n, polar: c.polar })) : [];
  const placed = [...points, ...conics];
  const pointAt = new Map(
    placePointLabels(placed, size.w, size.h, Math.max(2.5, size.sw * 0.007), [...axisBoxes, ...[...fnBoxes, ...relBoxes, ...parBoxes, ...values].map(({ left, top, w, h }) => ({ left, top, w, h, must: true }))]).map((at, k) => {
      const { i, w, h } = placed[k]!;
      return [i, { ...at, w, h }];
    }),
  );
  // A label left out for want of room shows while the pointer is on its mark.
  const leftOutAt = (x: number, y: number) =>
    [...pointAt].find(([i, at]) => {
      const m = page.marks[i];
      const e = !at.hidden || !m ? null : m.kind === "point" ? [m.x, m.y, m.x, m.y] : m.kind === "chord" ? [...m.from, ...m.to] : m.kind === "line" ? acrossWindow(m, w) : null;
      return e && nearCurve([[e[0]!, e[1]!], [e[2]!, e[3]!]], px, py, x, y, fs * 0.5);
    })?.[0];
  const shown = (i: number) => (pointAt.get(i)?.hidden ? (i === pointed && !tool ? "z-10 bg-casScreen" : "invisible") : undefined);
  // Settings and View: plot labels and their tool tips can be hidden, as can the whole analytic window.
  const tips = page.gsettings?.tooltips !== false && !page.hideGuides;
  // While a tool runs, a click on a label goes to the graph under it (a bound
  // set where a label sits); the labels edit on double-click otherwise.
  const passThrough = tool ? "pointer-events-none" : undefined;
  return (
    <div ref={root} className="absolute inset-0 flex border-t-[0.6cqw] border-casStrip">
      {framed && page.image && <PagePicture image={page.image} />}
      <div
        ref={box}
        {...pointer}
        className={cn(
          "touch-none",
          // In a frame the graph's labels and drawings aren't cut at its edge (checked on a real CX II CAS).
          framed ? "absolute outline-[0.3cqw] outline-casInk" : "relative min-w-0 flex-1 overflow-hidden",
          // A page with a picture behind it is clear: the picture is drawn under it (PagePicture).
          !page.image && "bg-casScreen",
          tool ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing",
        )}
        // ✥ over a graph a drag would slide, ⤡ where it would stretch or turn it, as the handheld's pointer shows.
        // A pinned object shows the hand: it can be clicked, not dragged.
        style={!tool && hoverFn?.mode ? { cursor: hoverFn.mode === "move" ? "move" : "nwse-resize", ...framed } : !tool && hoverT && isObj(hoverT.t) && isPinned(page, hoverT.t) ? { cursor: "pointer", ...framed } : framed}
      >
        {page.image && !framed && <PagePicture image={page.image} />}
        {/* The insides of the figures drawn on the page go between what's drawn here, as on the handheld: the plane's under the regions, the graph's over them and under its axes and curves (GeometryApp fills these; checked on a real CX II CAS). */}
        <div aria-hidden data-figures="plane" className="pointer-events-none absolute inset-0" />
        <canvas ref={paper} aria-hidden className="absolute inset-0 h-full w-full" />
        <div aria-hidden data-figures="graph" className="pointer-events-none absolute inset-0" />
        <canvas ref={canvas} role="img" aria-label={graphSaid(page)} className="absolute inset-0 h-full w-full" />
        {kbdPtr && page.ptr && !tool && (
          <svg aria-hidden viewBox="0 0 12 18" className="pointer-events-none absolute z-10 text-casInk" style={{ left: page.ptr.x * size.w, top: page.ptr.y * size.h, width: fs * 0.8, height: fs * 1.2 }}>
            <path d="M0.5 0.5v14.5l3.6-3.4 2.6 5.8 2.4-1.1-2.6-5.6h4.8z" fill="white" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
          </svg>
        )}
        {hoverT && tips && (pointed === undefined || !pointAt.get(pointed)?.hidden) && !tool && !shaped && !moving && (
          <div
            aria-hidden
            className="pointer-events-none absolute flex items-center gap-[0.3em] whitespace-nowrap font-casui text-casInk"
            style={{ left: hoverT.x + fs * 0.4, top: hoverT.y + fs * 0.5, fontSize: fs }}
          >
            {hoverT.t.kind === "fn" ? (
              <span>
                graph <i className="font-casmath">{graphName(hoverFn?.n ?? hoverT.t.n)}</i>
              </span>
            ) : (
              <span>{targetTip(hoverT.t)}</span>
            )}
            {/* A pinned object shows a pin after its name, as the handheld's pointer does. */}
            {isObj(hoverT.t) && isPinned(page, hoverT.t) && <PinGlyph />}
          </div>
        )}
        {fnLabels.map(({ f, left, top }) => (
          <div
            key={f.n}
            ref={measured(`f${f.n}`)}
            title={tips ? "Double-click to edit" : undefined}
            hidden={!showLabels || labelHidden(page, { kind: "fn", n: ownerFn(f.n) })}
            data-gobj={objKey({ kind: "label", of: { kind: "fn", n: ownerFn(f.n) } })}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onPick?.({ kind: "label", of: { kind: "fn", n: ownerFn(f.n) } })}
            onDoubleClick={() => onEditFn(ownerFn(f.n))}
            // w-max: its own width, not what's left before the edge, so it's measured (and placed) whole.
            className={cn("absolute w-max cursor-pointer", labelLit({ kind: "fn", n: ownerFn(f.n) }), passThrough)}
            // A family's names are small and light, as on the handheld.
            style={{ left, top, color: colourNow(f.n), fontSize: memberIndex(f.n) < 0 ? fs : fs * 0.8 }}
          >
            <span className={cn("inline-flex items-center", memberIndex(f.n) < 0 && "font-bold")}>
              <span className="font-casmath">{graphName(f.n)}</span>
              {memberIndex(f.n) < 0 && <MathView row={[...chars("(x)="), ...labelRow(f.row, page.gsettings?.digits)]} />}
            </span>
          </div>
        ))}
        {relLabels.map(({ r, ...at }) => {
            return (
              <div
                key={`rel${r.n}`}
                ref={measured(`rel${r.n}`)}
                title={tips ? "Double-click to edit" : undefined}
                hidden={!showLabels || labelHidden(page, { kind: "rel", n: r.n })}
                data-gobj={objKey({ kind: "label", of: { kind: "rel", n: r.n } })}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onPick?.({ kind: "label", of: { kind: "rel", n: r.n } })}
                onDoubleClick={() => onEditRel(r.n)}
                className={cn("absolute w-max cursor-pointer whitespace-nowrap", labelLit({ kind: "rel", n: r.n }), passThrough)}
                style={{ left: at.left, top: at.top, color: relColour(page, r.n), fontSize: fs }}
              >
                {/* The relation alone, not its name, as on the handheld (checked on a real CX II CAS). */}
                <span className="inline-flex items-center">
                  <MathView row={labelRow(r.row, page.gsettings?.digits)} />
                </span>
              </div>
            );
          })}
        {parLabels
          .map(({ c, ...at }) => {
            return (
              <div
                key={parId(c)}
                ref={measured(parId(c))}
                title={tips ? "Double-click to edit" : undefined}
                hidden={!showLabels || labelHidden(page, { kind: "par", n: c.n, polar: c.polar })}
                data-gobj={objKey({ kind: "label", of: { kind: "par", n: c.n, polar: c.polar } })}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onPick?.({ kind: "label", of: { kind: "par", n: c.n, polar: c.polar } })}
                onDoubleClick={() => onEditPar(c.n, c.polar)}
                className={cn("absolute flex cursor-pointer flex-col whitespace-nowrap", labelLit({ kind: "par", n: c.n, polar: c.polar }), passThrough)}
                style={{ left: at.left, top: at.top, color: parColour(page, c), fontSize: fs }}
              >
                {c.polar ? (
                  <span className="inline-flex items-center">
                    <b className="font-casmath">r{c.n}</b>
                    <MathView row={[...chars("(θ)="), ...labelRow(c.xRow, page.gsettings?.digits)]} />
                  </span>
                ) : (
                  <>
                    <span className="inline-flex items-center">
                      <b className="font-casmath">x{c.n}</b>
                      <MathView row={[...chars("(t)="), ...labelRow(c.xRow, page.gsettings?.digits)]} />
                    </span>
                    <span className="inline-flex items-center">
                      <b className="font-casmath">y{c.n}</b>
                      <MathView row={[...chars("(t)="), ...labelRow(c.yRow, page.gsettings?.digits)]} />
                    </span>
                  </>
                )}
              </div>
            );
          })}
        {seqPts
          .filter((s) => !s.custom)
          .map((s, k) => {
            const seq = sequences.find((q) => q.n === s.n);
            // One with nothing to draw (u2(n)=u1(n−1), both from n=1) has no label either, as on the handheld.
            if (!seq || !s.pts.some(([, y]) => Number.isFinite(y))) return null;
            const at = parLabelAt(s, w, size.w, size.h, fs, k + relations.length + parametrics.length);
            return (
              <div
                key={`seq${s.n}`}
                title={tips ? "Double-click to edit" : undefined}
                hidden={!showLabels || labelHidden(page, { kind: "seq", n: s.n })}
                data-gobj={objKey({ kind: "label", of: { kind: "seq", n: s.n } })}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onPick?.({ kind: "label", of: { kind: "seq", n: s.n } })}
                onDoubleClick={() => onEditSeq?.(s.n)}
                className={cn("absolute inline-flex cursor-pointer items-center whitespace-nowrap", labelLit({ kind: "seq", n: s.n }), passThrough)}
                style={{ left: at.left, top: at.top, color: seqColour(page, s.n), fontSize: fs }}
              >
                <b className="font-casmath">u{s.n}</b>
                <MathView row={[...chars("(n)="), ...labelRow(seq.row, page.gsettings?.digits)]} />
              </div>
            );
          })}
        {/* A Custom plot's label, p1:(u1(n),u2(n)), just under its first point on screen, as the handheld's (checked on a real CX II CAS). */}
        {seqPts
          .filter((s) => s.custom)
          .map((s) => {
            const c = customs.find((q) => q.n === s.n);
            const first = s.pts.find(([x, y]) => x >= w.xmin && x <= w.xmax && y >= w.ymin && y <= w.ymax);
            if (!c || !first) return null;
            const left = ((first[0] - w.xmin) / (w.xmax - w.xmin)) * size.w;
            const top = ((w.ymax - first[1]) / (w.ymax - w.ymin)) * size.h + fs * 0.2;
            return (
              <div
                key={`custom${s.n}`}
                hidden={!showLabels || labelHidden(page, { kind: "custom", n: s.n })}
                data-gobj={objKey({ kind: "label", of: { kind: "custom", n: s.n } })}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onPick?.({ kind: "label", of: { kind: "custom", n: s.n } })}
                className={cn("absolute inline-flex cursor-pointer items-center whitespace-nowrap", labelLit({ kind: "custom", n: s.n }), passThrough)}
                // Kept on screen: a first point near the right or bottom edge would leave nothing to read.
                style={{ left: Math.max(0, Math.min(left, size.w - fs * 9)), top: Math.min(top, size.h - fs * 1.6), color: customColour(page, s.n), fontSize: fs }}
              >
                <i className="font-casmath">p{s.n}</i>
                <MathView row={chars(":(")} />
                <b className="font-casmath">u{c.x}</b>
                <MathView row={chars("(n),")} />
                <b className="font-casmath">u{c.y}</b>
                <MathView row={chars("(n))")} />
              </div>
            );
          })}
        {/* Plane Geometry's scale at the top right, as the Geometry app shows it: a bar one unit (1 cm) long at this zoom. */}
        {page.view === "plane" && !page.hideScale && size.w > 0 && (
          <div aria-hidden className="pointer-events-none absolute top-[1.4cqw] right-[2cqw] flex flex-col items-center text-[2.8cqw] text-casInk" style={framed && { right: `calc(2cqw - ${size.sw - framed.left - framed.width}px)`, top: `calc(1.4cqw - ${framed.top}px)` }}>
            <span className="h-[0.8cqw] border-x border-b border-casInk" style={{ width: `${cm}px` }} />
            <span className="italic">1 cm</span>
          </div>
        )}
        <div className={wholePage ? "pointer-events-none absolute [&>*]:pointer-events-auto" : "contents"} style={wholePage && { ...wholePage, zIndex: 1 }}>
        {sliders.map((sl, k) => (
          <SliderView
            key={sl.name}
            slider={sl}
            index={k}
            fs={fs}
            size={wholePage ? { w: size.sw, h: size.sh } : size}
            active={sl.name === activeSlider}
            onValue={(v, final) => {
              setUsedSlider(sl.name);
              onSlider(sl.name, v, final);
            }}
            onTyped={(text) => {
              setUsedSlider(sl.name);
              onSliderTyped(sl.name, text);
            }}
            onMenu={(x, y) => {
              const r = box.current!.getBoundingClientRect();
              setUsedSlider(sl.name);
              setSliderMenu({ name: sl.name, x: x - r.left, y: y - r.top });
            }}
          />
        ))}
        {/* Move takes the pointer wherever it is on the page. */}
        {wholePage && moving && <div className="absolute inset-0" />}
        </div>
        {sliderMenu && (
          <SliderMenu
            slider={sliders.find((sl) => sl.name === sliderMenu.name)}
            at={sliderMenu}
            fs={fs}
            onPick={(action) => {
              setSliderMenu(null);
              if (action === "move") setMoving(sliderMenu.name);
              else onSliderAction(sliderMenu.name, action);
            }}
            onClose={() => setSliderMenu(null)}
          />
        )}
        <ConicMarks page={page} px={px} py={py} fs={fs} at={new Map([...pointAt, ...values.map((v) => [v.i, v] as const)])} measured={measured} font={markFont} shown={shown} />
        {(page.texts ?? []).map((t, i) => {
          // Plane Geometry alone shows only the texts put there (checked on a real CX II CAS).
          if (t.hidden || (showsPlane(page) && !t.plane)) return null;
          const u = textUnits(t);
          return (
          <div
            key={`text${i}`}
            data-gobj={objKey({ kind: "text", i })}
            // A text is picked by a click and moved by a drag, unless it's pinned (checked on a real CX II CAS).
            onPointerDown={(e) => {
              if (e.button !== 0 || tool) return;
              e.stopPropagation();
              textDrag.current = { i, dx: t.x - e.clientX / u.x, dy: t.y + e.clientY / u.y, moved: false, x0: e.clientX, y0: e.clientY };
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = textDrag.current;
              if (!d || d.i !== i) return;
              if (Math.abs(e.clientX - d.x0) + Math.abs(e.clientY - d.y0) > 3) d.moved = true;
              if (d.moved && !isPinned(page, { kind: "text", i })) onTextMove?.(i, d.dx + e.clientX / u.x, d.dy - e.clientY / u.y);
            }}
            onPointerUp={() => {
              const d = textDrag.current;
              textDrag.current = null;
              if (d && !d.moved) onPick?.({ kind: "text", i });
            }}
            className={cn(
              "absolute whitespace-nowrap font-casui text-casInk",
              tool ? "pointer-events-none" : "cursor-pointer",
              page.selected?.texts.includes(i) && "outline-dashed outline-1 outline-casSelect",
              textLit(i),
            )}
            style={{ left: u.left + t.x * u.x, top: u.top - t.y * u.y, color: t.colour, fontSize: fs }}
          >
            {t.text}
          </div>
          );
        })}
        {page.selected?.marks.map((i) => {
          const m = page.marks[i];
          return (m?.kind === "point" || m?.kind === "slope") && !m.gone ? <div key={`sel${i}`} className="pointer-events-none absolute rounded-full border-2 border-casSelect" style={{ left: px(m.x) - fs * 0.6, top: py(m.y) - fs * 0.6, width: fs * 1.2, height: fs * 1.2 }} /> : null;
        })}
        {stroke && stroke.length > 1 && (
          <svg className="pointer-events-none absolute inset-0 h-full w-full">
            <polyline points={stroke.map(([x, y]) => `${px(x)},${py(y)}`).join(" ")} fill="none" className="stroke-casInk" strokeWidth={2} />
          </svg>
        )}
        {page.marks.map((m, i) =>
          m.gone || m.kind === "line" || m.kind === "value" || m.kind === "chord" ? null : m.kind === "point" ? (
            <div
              key={i}
              ref={measured(`p${i}`)}
              className={cn("pointer-events-none absolute flex w-max items-center whitespace-nowrap font-casui text-casInk", m.text ? "bg-casScreen/70" : "h-[1.3em]", shown(i))}
              style={{ left: pointAt.get(i)?.left, top: pointAt.get(i)?.top, fontSize: markFont(i, fs * 0.95) }}
            >
              <span className="font-casmath text-[1.3em] leading-none">(</span>
              {m.text ? (
                <>
                  <MathView row={rowFor(m.text[0])} />,<MathView row={rowFor(m.text[1])} />
                </>
              ) : (
                pointText(m)
              )}
              <span className="font-casmath text-[1.3em] leading-none">)</span>
            </div>
          ) : (
            <div
              key={i}
              className="pointer-events-none absolute whitespace-nowrap font-casui text-casInk"
              style={{
                left: px(m.kind === "slope" ? m.x : (m.a + m.b) / 2) + fs * 0.4,
                top: (m.kind === "slope" ? py(m.y) : areaLabelY(m, samples, py, size.h)) + fs * 0.2,
                fontSize: fs * 0.95,
              }}
            >
              {pageNumber(page, m.value)}
            </div>
          ),
        )}
        {highlights.map((h) => {
          // A point: a ring round it. A function: its number on the curve (the halo is drawn with the curve).
          const at = h.target.kind === "point" ? { x: px(h.target.x), y: py(h.target.y) } : h.target.kind === "fn" ? onCurve(h.target.n) : null;
          if (!at) return null;
          return (
            <div key={`flag${h.n}`} className="pointer-events-none absolute" style={{ left: at.x, top: at.y }}>
              {h.target.kind === "point" && (
                <span aria-hidden className={cn("absolute size-[5cqw] -translate-x-1/2 -translate-y-1/2 rounded-full ring-[length:0.6cqw]", h.tone === "look" ? "ring-casLook" : "ring-casFlag")} />
              )}
              {/* Beside a curve's point, level with it; above-right of a marked point, clear of its ring. */}
              <FlagBadge n={h.n} tone={h.tone} className={cn("absolute", h.target.kind === "fn" ? "-top-[1.9cqw] left-[1.6cqw]" : "-top-[6.5cqw] left-[1.2cqw]")} />
            </div>
          );
        })}
        {placingValue(page) && onPlace && (
          <div
            className="absolute inset-0 z-10 cursor-crosshair touch-none"
            onPointerMove={(e) => onPlace(xAt(e.clientX), yAt(e.clientY), false)}
            onPointerDown={(e) => {
              e.stopPropagation();
              onPlace(xAt(e.clientX), yAt(e.clientY), true);
            }}
          />
        )}
        {page.zoomBox && <ZoomBoxOverlay box={page.zoomBox} px={px} py={py} />}
        {tool && <ToolOverlay page={page} y={toolY} slope={slope} curvePt={curvePt} fs={fs} px={px} py={py} allYs={allYs} />}
        {page.editing !== null && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute inset-x-0 top-0 flex min-h-[9cqw] cursor-text items-center gap-[0.4em] border-b-[0.3cqw] border-casStrip bg-casScreen py-[1cqw] pl-[4.4cqw] pr-[2cqw] text-[4.4cqw]"
            style={wholePage && { left: wholePage.left, top: wholePage.top, width: wholePage.width, zIndex: 1 }}
          >
            <span aria-hidden className="mr-[2cqw] h-[4cqw] w-[4cqw] shrink-0 border-[0.25cqw] border-casRule" />
            {page.entryKind === "par" && page.parDraft ? (
              <ParametricEntry page={page} onCursor={onCursor} onSelect={onSelect} />
            ) : page.entryKind === "scatter" && page.parDraft ? (
              <ScatterEntry page={page} onCursor={onCursor} onSelect={onSelect} />
            ) : page.entryKind === "seq" && page.parDraft ? (
              <SequenceEntry page={page} onCursor={onCursor} onSelect={onSelect} />
            ) : page.entryKind === "de" && page.parDraft ? (
              <DEEntry page={page} onCursor={onCursor} onSelect={onSelect} onSettings={onDESettings} />
            ) : (
              <>
                <MathView row={chars(page.entryKind === "rel" ? `rel${page.editing}:` : `f${page.editing}(x)=`)} />
                <MathView
                  row={page.edit.row}
                  cursor={page.edit.cursor}
                  selection={selection(page.edit)}
                  onPick={onCursor}
                  onSelect={onSelect}
                />
              </>
            )}
          </div>
        )}
      </div>
      {page.table && <GraphTable page={page} giac={tableGiac} ready={ready} fns={tableFns} onLine={onTableLine} />}
    </div>
  );
}

type Box = { left: number; top: number; w: number; h: number };

/** Label positions beside each curve, nudged down so no two overlap. */
function placeLabels<F extends { n: number; text: string }>(
  fns: F[],
  labelFor: (n: number) => { x: number; y: number } | null,
  width: number,
  fs: number,
  /** Each label's size as drawn (measured once it has been). */
  sizeOf: (f: F) => { w: number; h: number },
  /** How much of the graph (curve points, axis numbers) a box would cover. */
  crowd: (box: { left: number; top: number; w: number; h: number }) => number = () => 0,
): { f: F; left: number; top: number }[] {
  const out: { f: F; left: number; top: number; w: number; h: number }[] = [];
  for (const f of fns) {
    const at = labelFor(f.n);
    if (!at) continue;
    const { w, h } = sizeOf(f);
    // Just right of the curve and above it, as on the handheld, when that's clear; otherwise pulled in from the right
    // edge, or left of the curve, and above or below it: whichever runs over the least of the graph (another curve,
    // an axis number, a marked point).
    const margin = fs * 0.3;
    const xs = at.x + w + margin <= width ? [at.x] : [Math.min(at.x, width * 0.62), Math.max(0, width - w - margin), Math.max(0, at.x - w - fs * 0.6)];
    const tops = [Math.max(2, at.y - fs * 2.1), at.y + fs * 0.6];
    const spots = tops.flatMap((t) => xs.map((x) => ({ left: x, top: t })));
    const best = spots.reduce((b, sp) => (crowd({ ...sp, w, h }) < crowd({ ...b, w, h }) - 0.5 ? sp : b));
    const left = best.left;
    let top = best.top;
    // Nudged down, a line at a time, past any label already placed where it would go.
    for (let guard = 0; guard < 8; guard++) {
      const clash = out.some((o) => o.left < left + w && left < o.left + o.w && o.top < top + h && top < o.top + o.h);
      if (!clash) break;
      top += h + fs * 0.2;
    }
    out.push({ f, left, top, w, h });
  }
  return out;
}

function ToolOverlay({
  page,
  y,
  slope,
  curvePt,
  fs,
  px,
  py,
  allYs = [],
}: {
  page: GraphsPage;
  y: number;
  slope: number;
  allYs?: { n: number; y: number }[];
  /** The trace point on a relation or parametric curve. */
  curvePt: [number, number] | null;
  fs: number;
  px: (x: number) => number;
  py: (y: number) => number;
}) {
  const tool = page.tool!;
  const curve = tool.kind === "trace" ? tool.curve : undefined;
  if (curve) {
    const colour = curve.kind === "rel" ? relColour(page, curve.n) : parColour(page, curve);
    return (
      <>
        {curvePt && <TraceMark x={px(curvePt[0])} y={py(curvePt[1])} colour={colour} fs={fs} />}
        <div
          className="absolute bottom-[1.2cqw] right-[1.6cqw] whitespace-nowrap"
          style={{ color: colour, fontSize: fs * 1.1 }}
        >
          <span className="flex items-center gap-[0.35em] font-casui">
            <b className="font-casmath">{curve.kind === "rel" ? `rel${curve.n}:` : `x${curve.n},y${curve.n}:`}</b>
            <span className="font-casmath text-[1.25em] leading-none">(</span>
            {curvePt ? `${pageNumber(page, curvePt[0])} , ${pageNumber(page, curvePt[1])}` : "undef"}
            <span className="font-casmath text-[1.25em] leading-none">)</span>
            {curve.kind === "par" && (
              <>
                ,<i className="font-casmath">t</i>= {pageNumber(page, curve.at)}
              </>
            )}
          </span>
        </div>
      </>
    );
  }
  const colour = fnColour(page, tool.fn);
  if (tool.kind === "trace" && tool.all) {
    // Trace All: a mark on each function, and each one's point listed in its colour.
    return (
      <>
        {allYs.map((p) => Number.isFinite(p.y) && <TraceMark key={p.n} x={px(tool.x)} y={py(p.y)} colour={fnColour(page, p.n)} fs={fs} />)}
        <div className="absolute bottom-[1.2cqw] right-[1.6cqw] flex flex-col items-end whitespace-nowrap" style={{ fontSize: fs }}>
          {allYs.map((p) => (
            <span key={p.n} className="font-casui" style={{ color: fnColour(page, p.n) }}>
              <b className="font-casmath">{graphName(p.n)}:</b> ({pageNumber(page, tool.x)} , {Number.isFinite(p.y) ? pageNumber(page, p.y) : "undef"})
            </span>
          ))}
        </div>
      </>
    );
  }
  if (tool.kind === "bounds") {
    const line = (x: number) => (
      <div
        className="pointer-events-none absolute bottom-0 top-0 border-l-[0.75cqw] border-dotted border-casInk"
        style={{ left: px(x) - 1 }}
      />
    );
    return (
      <>
        {tool.lower !== undefined && line(tool.lower)}
        {tool.stage !== "graph" && line(tool.x)}
        <div
          className="absolute bottom-[1.2cqw] left-[1.2cqw] border border-casInk bg-casScreen px-[1.2cqw] py-[0.4cqw] font-casui"
          style={{ fontSize: fs * 0.9 }}
        >
          {tool.stage === "graph" ? "which graph?" : tool.stage === "lower" ? "lower bound?" : "upper bound?"}
        </div>
      </>
    );
  }
  // At a zero, minimum, maximum or the y-intercept, the trace says so beside its mark.
  const stop = tool.kind === "trace" ? stopAt(tool) : undefined;
  return (
    <>
      {Number.isFinite(y) && <TraceMark x={px(tool.x)} y={py(y)} colour={colour} fs={fs} />}
      {tool.kind === "dydx" && (
        <div className="absolute bottom-[1.2cqw] left-[1.2cqw] border border-casInk bg-casScreen px-[1.2cqw] py-[0.4cqw] font-casui" style={{ fontSize: fs * 0.9 }}>
          position?
        </div>
      )}
      {stop && Number.isFinite(y) && (
        <div
          className="pointer-events-none absolute whitespace-nowrap border border-casInk bg-casScreen px-[0.6cqw] font-casui text-casInk"
          style={{ left: px(tool.x) + fs * 0.9, top: py(y) - fs * 1.2, fontSize: fs * 0.9 }}
        >
          {stop.label}
        </div>
      )}
      <div
        className="absolute bottom-[1.2cqw] right-[1.6cqw] whitespace-nowrap"
        style={{ color: colour, fontSize: fs * 1.1 }}
      >
        {tool.kind === "dydx" ? (
          <span className="font-casmath">
            <b>dy/dx</b>={pageNumber(page, slope)}
          </span>
        ) : (
          <span className="flex items-center gap-[0.35em] font-casui">
            <b className="font-casmath">{graphName(tool.fn)}:</b>
            <span className="font-casmath text-[1.25em] leading-none">(</span>
            {pageNumber(page, tool.x)} , {Number.isFinite(y) ? pageNumber(page, y) : "undef"}
            <span className="font-casmath text-[1.25em] leading-none">)</span>
          </span>
        )}
      </div>
    </>
  );
}

/** The trace point: a ringed cross. */
function TraceMark({ x, y, colour, fs }: { x: number; y: number; colour: string; fs: number }) {
  return (
    <svg
      className="pointer-events-none absolute"
      style={{ left: x - fs * 1.1, top: y - fs * 1.1 }}
      width={fs * 2.2}
      height={fs * 2.2}
      viewBox="0 0 22 22"
    >
      <circle cx="11" cy="11" r="4.6" fill="none" stroke={colour} strokeWidth="1.3" />
      <path d="M2 2 L20 20 M20 2 L2 20" stroke={colour} strokeWidth="1.1" />
    </svg>
  );
}

/** Split-screen table: the page's table (fn-table.ts), outlined while it has the keys. */
function GraphTable({ page, giac, ready, fns, onLine }: { page: GraphsPage; giac: Giac | null; ready: boolean; fns?: TableFn[]; onLine?: (text: string) => void }) {
  const all = fns ?? sortFns(graphFunctions(page));
  return (
    <FunctionTable
      state={page.tableState ?? openTable(graphFunctions(page).map((f) => f.label), all)}
      fns={all}
      giac={giac}
      ready={ready}
      focused={Boolean(page.tableFocus)}
      onLine={onLine}
      className={cn("w-1/2 shrink-0 border-l-[0.4cqw] border-casF6", page.tableFocus && "outline outline-[0.4cqw] -outline-offset-[0.4cqw] outline-casSelect")}
    />
  );
}

/** A Graphs page's shown functions, for a table: f1 … with their colours. */
export const graphFunctions = (page: GraphsPage): TableFn[] =>
  page.functions
    .filter((f) => !f.hidden && f.text.trim() !== "")
    .map((f) => ({ name: fnName(page.id, f.n), label: `f${f.n}`, n: f.n, text: f.text, colour: fnColour(page, f.n) }));

function niceTicks(lo: number, hi: number, scl: number): number[] {
  if (!(scl > 0) || (hi - lo) / scl > 80) return [];
  const out: number[] = [];
  for (let t = Math.ceil(lo / scl) * scl; t <= hi; t += scl) if (Math.abs(t) > 1e-12) out.push(t);
  return out;
}

/**
 * The numbers along the axes, where draw writes them: the window's end values
 * (x below the axis at each end, y left of it, unless hidden) and the first
 * tick on each positive half, as on the handheld; not when the ticks are too
 * dense to draw, or the number would sit on the other axis with no tick under
 * it. Point labels keep clear of them (placePointLabels).
 */
/** A window end's number on the axis: its text when it was set as one (Zoom – Trig's 2·π, as the handheld writes it), else endNumber's. */
function endText(w: GraphsPage["window"], k: "xmin" | "xmax" | "ymin" | "ymax"): string {
  const t = w.text?.[k];
  return t && t.v === w[k] ? t.s.replace(/\*/g, "·") : endNumber(w[k]);
}

function axisNumbers(page: GraphsPage, W: number, H: number) {
  /** end: one of the window's end values, else the first tick's number. */
  type N = { text: string; part: AxisPart; x: number; y: number; align: "left" | "right" | "center"; baseline: "top" | "bottom" | "middle"; end?: boolean };
  const w = page.window;
  if (!page.axes || page.hideAnalytic) return [];
  const px = (x: number) => ((x - w.xmin) / (w.xmax - w.xmin)) * W;
  const py = (y: number) => ((w.ymax - y) / (w.ymax - w.ymin)) * H;
  const ax = Math.min(Math.max(py(0), 0), H);
  const ay = Math.min(Math.max(px(0), 0), W);
  const tick = Math.max(2.5, W * 0.008);
  // An axis pushed to the edge (0 isn't in the window) keeps its numbers on screen: x's go above it
  // at the bottom, y's to its right at the left, as the handheld writes them.
  const xb = ax > H - H * 0.07;
  const yl = ay < W * 0.08;
  const xy = xb ? ax - tick - 1 : ax + tick + 1;
  const xBase: N["baseline"] = xb ? "bottom" : "top";
  const yx = yl ? ay + tick + 2 : ay - tick - 2;
  const yAlign: N["align"] = yl ? "left" : "right";
  const out: N[] = [];
  if (!page.hideEndValues)
    out.push(
      { text: endText(w, "xmin"), part: "axis:xmin", x: 2, y: xy, align: "left", baseline: xBase, end: true },
      { text: endText(w, "xmax"), part: "axis:xmax", x: W - 2, y: xy, align: "right", baseline: xBase, end: true },
      { text: endText(w, "ymax"), part: "axis:ymax", x: yx, y: 2, align: yAlign, baseline: "top", end: true },
      // In the bottom-left corner it would sit on XMin's: the handheld leaves it out there.
      ...(xb && yl ? [] : [{ text: endText(w, "ymin"), part: "axis:ymin" as const, x: yx, y: H - 2, align: yAlign, baseline: "bottom" as const, end: true }]),
    );
  // The first tick's number, when that tick is in the window.
  if (w.xscl > 0 && w.xscl > w.xmin && w.xscl < w.xmax && niceTicks(w.xmin, w.xmax, w.xscl).length) out.push({ text: tickNumber(page, "x"), part: "axis:xscl", x: px(w.xscl), y: xy, align: "center", baseline: xBase });
  if (w.yscl > 0 && w.yscl > w.ymin && w.yscl < w.ymax && niceTicks(w.ymin, w.ymax, w.yscl).length) out.push({ text: tickNumber(page, "y"), part: "axis:yscl", x: yx, y: py(w.yscl), align: yAlign, baseline: "middle" });
  // One whose Show When is false isn't there; the axes' own leaves them all (checked on a real CX II CAS).
  return page.axisLooks ? out.filter((n) => !page.axisLooks?.[n.part]?.hide) : out;
}

/** The axes' names where draw writes them, and about where each is: its middle, its top and half its size (pixels). Hidden with the axes, or by their own Show When. */
function axisNames(page: GraphsPage, W: number, H: number, SW: number) {
  if (!page.axes || page.hideAnalytic || page.axisLooks?.axes?.hide) return [];
  const w = page.window;
  const ax = Math.min(Math.max((w.ymax / (w.ymax - w.ymin)) * H, 0), H);
  const ay = Math.min(Math.max((-w.xmin / (w.xmax - w.xmin)) * W, 0), W);
  const tick = Math.max(2.5, W * 0.008);
  const f = Math.max(8, SW * 0.025);
  // With the y-axis at the left edge its YMax sits right of it, and the y goes after that (9.33 y).
  const past = ay < W * 0.08 && !page.hideEndValues && !page.axisLooks?.["axis:ymax"]?.hide ? endText(w, "ymax").length * f * 0.56 + f * 0.4 : 0;
  const half = f * 0.4;
  const names = [
    { name: "x", part: "axis:x" as const, mid: W - 3 - f * 0.26, y: ax - tick - f, half },
    { name: "y", part: "axis:y" as const, mid: ay + tick + 2 + past + f * 0.26, y: 1, half },
  ];
  return names.filter((n) => !page.axisLooks?.[n.part]?.hide);
}

/** axisNumbers as boxes (the canvas's font, Arial digits about 0.56em wide). */
function axisNumberBoxes(page: GraphsPage, W: number, H: number, SW: number) {
  const f = Math.max(8, SW * 0.025);
  return axisNumbers(page, W, H).map((n) => {
    const w = n.text.length * f * 0.56;
    return { left: n.align === "left" ? n.x : n.align === "right" ? n.x - w : n.x - w / 2, top: n.baseline === "top" ? n.y : n.baseline === "bottom" ? n.y - f : n.y - f / 2, w, h: f, end: Boolean(n.end), part: n.part };
  });
}

/** Where an integral's value goes: just below the curve at the middle of the bounds. */
function areaLabelY(
  m: { fn: number; a: number; b: number },
  samples: Samples[],
  py: (y: number) => number,
  H: number,
): number {
  const s = samples.find((x) => x.n === m.fn);
  const mid = (m.a + m.b) / 2;
  if (!s) return py(0);
  let best = 0;
  let bestD = Infinity;
  s.xs.forEach((x, i) => {
    if (Math.abs(x - mid) < bestD && Number.isFinite(s.ys[i])) {
      bestD = Math.abs(x - mid);
      best = s.ys[i]!;
    }
  });
  return Math.min(H * 0.9, Math.max(py(0), py(best)));
}

/**
 * Where a relation's label goes: just right of the rightmost point of its
 * curve in the upper part of the window, or the top right when no curve
 * shows (a shaded region with its edge off screen). Stacked so labels don't
 * collide.
 */
function relLabelAt(grid: RelGrid | undefined, W: number, H: number, fs: number, k: number) {
  const fallback = { left: W * 0.62, top: fs * 0.6 + k * fs * 1.9 };
  if (!grid) return fallback;
  const { nx, ny, vals } = grid;
  for (let i = nx - 1; i >= 0; i--) {
    for (let j = ny; j >= Math.floor(ny * 0.45); j--) {
      const a = vals[j]?.[i];
      const b = vals[j]?.[i + 1];
      if (a !== undefined && b !== undefined && Number.isFinite(a) && Number.isFinite(b) && a <= 0 !== b <= 0) {
        const left = Math.min(((i + 1) / nx) * W + fs * 0.4, W * 0.62);
        const top = Math.max(2, (1 - j / ny) * H - fs * 2) + k * fs * 1.9;
        return { left, top };
      }
    }
  }
  return fallback;
}

/** A palette colour's red, green and blue. */
function rgb(colour: string): [number, number, number] {
  const n = parseInt(colour.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Zoom – Box: the crosshair, and the box from the first corner to it. */
/** The small pin a pinned object shows beside the pointer: a pushpin leaning right, its head up. */
function PinGlyph() {
  return (
    <svg aria-hidden viewBox="0 0 10 14" className="h-[0.8em] w-[0.6em] text-casInk" fill="currentColor">
      <path d="M5.2 0.6 9.4 3.4 7.6 5.2 7.9 8.3 6.9 9.2 4.6 7.6 1 13.4 0.6 13 3.6 6.8 1.6 4.3 2.6 3.4 5.4 4.1z" />
    </svg>
  );
}

function ZoomBoxOverlay({ box, px, py }: { box: NonNullable<GraphsPage["zoomBox"]>; px: (x: number) => number; py: (y: number) => number }) {
  const [X, Y] = [px(box.x), py(box.y)];
  const f = box.first;
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      {f && (
        <rect
          x={Math.min(px(f.x), X)}
          y={Math.min(py(f.y), Y)}
          width={Math.abs(X - px(f.x))}
          height={Math.abs(Y - py(f.y))}
          // Zoom – Box draws an unfilled grey dashed box from the 1st corner to the pointer (checked on a real CX II CAS).
          className={box.select ? "fill-casSelect/10 stroke-casInk" : "fill-none stroke-casInk/55"}
          strokeDasharray={box.select ? "4 3" : "3 3"}
        />
      )}
      <path d={`M${X - 10} ${Y}H${X + 10}M${X} ${Y - 10}V${Y + 10}`} className="stroke-casInk" strokeWidth={1.5} />
      {/* The handheld's tooltip by the pointer: Zoom – In/Out ask where to zoom about, Zoom – Box for each corner. */}
      {(box.factor || !box.select) && (
        <g transform={`translate(${X + 12} ${Y + 8})`}>
          <rect width={box.factor ? 50 : 74} height={18} rx={2} className="fill-[#fff8b0] stroke-casRule" />
          <text x={4} y={13} className="fill-casInk" style={{ font: "12px sans-serif" }}>
            {box.factor ? "Center?" : box.first ? "2nd corner?" : "1st corner?"}
          </text>
        </g>
      )}
    </svg>
  );
}

/** A mark's own maths (√(7)/4, y=3/2*x) as a row to draw. */
const rowFor = (text: string) => {
  try {
    return astToRow(parse(text));
  } catch {
    return chars(text);
  }
};

/**
 * Analyze Conics' lines (axes, directrices, asymptotes) dashed across the
 * window with their equations, a latus rectum's chords with their length, a
 * circle's radius, and the values (an eccentricity, a radius) where they were
 * put, all as the handheld draws them. A value from before these had places is
 * listed with its name at the top left.
 */
function ConicMarks({
  page,
  px,
  py,
  fs,
  at,
  measured,
  font,
  shown,
}: {
  page: GraphsPage;
  px: (x: number) => number;
  py: (y: number) => number;
  fs: number;
  /** Where each mark's writing goes, by its place in page.marks. */
  at: Map<number, { left: number; top: number; w: number; h: number; far?: boolean }>;
  measured: (key: string) => (el: HTMLElement | null) => void;
  /** A mark's font size, from the one it has where it fits the page. */
  font: (i: number, base: number) => number;
  /** What a label left out for want of room is drawn with. */
  shown: (i: number) => string | undefined;
}) {
  const w = page.window;
  const spot = (i: number) => ({ left: at.get(i)?.left, top: at.get(i)?.top });
  const marks = page.marks.flatMap((m, i) => (m.gone ? [] : [{ m, i }]));
  const lines = marks.flatMap(({ m, i }) => {
    if (m.kind !== "line") return [];
    const e = acrossWindow(m, w);
    return e ? [{ m, i, e }] : [];
  });
  const chords = marks.flatMap(({ m, i }) => (m.kind === "chord" ? [{ ...m, at: i }] : []));
  const values = marks.flatMap(({ m, i }) => (m.kind === "value" ? [{ m, i }] : []));
  // A label too wide to go beside its point: a thin line from one to the other.
  const leaders = marks.flatMap(({ m, i }) => {
    const to = at.get(i);
    if (!to?.far || (m.kind !== "point" && m.kind !== "chord")) return [];
    const [x, y] = m.kind === "point" ? [px(m.x), py(m.y)] : [px(m.from[0]), py(m.from[1])];
    return [{ i, x, y, x2: Math.max(to.left, Math.min(x, to.left + to.w)), y2: Math.max(to.top, Math.min(y, to.top + to.h)) }];
  });
  if (!lines.length && !chords.length && !values.length && !leaders.length) return null;
  const listed = values.filter(({ m }) => !m.at);
  const dot = Math.max(2.5, fs * 0.17);
  // Writing over a curve keeps the screen's colour faintly behind it, as the handheld's does.
  const label = "pointer-events-none absolute flex w-max items-center whitespace-nowrap bg-casScreen/70";
  return (
    <>
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-hidden">
        {lines.map(({ m, e }, i) => (
          <line key={i} x1={px(e[0])} y1={py(e[1])} x2={px(e[2])} y2={py(e[3])} stroke={relColour(page, m.rel)} strokeWidth={1.2} strokeDasharray="6 4" />
        ))}
        {[...chords.map((m) => ({ ...m, stroke: relColour(page, m.rel) })), ...values.flatMap(({ m }) => (m.spoke ? [{ ...m.spoke, rel: m.rel, stroke: palette.casDim }] : []))].map((m, i) => (
          <g key={`c${i}`} fill={relColour(page, m.rel)}>
            <line x1={px(m.from[0])} y1={py(m.from[1])} x2={px(m.to[0])} y2={py(m.to[1])} stroke={m.stroke} strokeWidth={1.2} strokeDasharray="6 4" />
            {[m.from, m.to].map(([x, y], j) => (
              <circle key={j} cx={px(x)} cy={py(y)} r={dot} />
            ))}
          </g>
        ))}
        {leaders.map(({ i, x, y, x2, y2 }) => (
          <line key={`p${i}`} x1={x} y1={y} x2={x2} y2={y2} stroke={palette.casDim} strokeWidth={1} />
        ))}
      </svg>
      {lines.map(
        ({ m, i }) =>
          m.text && (
            <div key={`l${i}`} ref={measured(`p${i}`)} className={cn(label, shown(i))} style={{ ...spot(i), color: relColour(page, m.rel), fontSize: font(i, fs) }}>
              <MathView row={rowFor(m.text)} />
            </div>
          ),
      )}
      {chords.map((m) => (
        <div key={`d${m.at}`} ref={measured(`p${m.at}`)} className={cn(label, "gap-[0.3em] text-casInk", shown(m.at))} style={{ ...spot(m.at), fontSize: font(m.at, fs * 0.95) }}>
          <MathView row={rowFor(m.text)} />
          <i className="font-casmath">u</i>
        </div>
      ))}
      {values.map(
        ({ m, i }) =>
          m.at && (
            <div key={`v${i}`} ref={measured(`p${i}`)} className={cn(label, "text-casInk")} style={{ ...spot(i), fontSize: font(i, fs * 0.95) }}>
              <MathView row={rowFor(m.text ?? pageNumber(page, m.value))} />
            </div>
          ),
      )}
      {listed.length > 0 && (
        <div className="pointer-events-none absolute left-[1.2cqw] top-[10cqw] flex flex-col font-casui text-casInk" style={{ fontSize: fs * 0.95 }}>
          {listed.map(({ m }, i) => (
            <span key={i}>
              {m.title}: {pageNumber(page, m.value)}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

/** What an entry line reports from the mouse: a click places the cursor, a drag selects. */
type EntryHandlers = { onCursor: (c: Cursor) => void; onSelect: (from: Cursor, to: Cursor) => void };

/**
 * The parametric entry line: x(t)= and y(t)= on two lines, then the t range
 * and step, as on the handheld. Tab and the arrows move between the five
 * fields; the one being edited shows the cursor.
 */
function ParametricEntry({ page, onCursor, onSelect }: { page: GraphsPage } & EntryHandlers) {
  const d = page.parDraft!;
  const n = page.editing!;
  if (d.polar) return <PolarEntry page={page} onCursor={onCursor} onSelect={onSelect} />;
  const field = (i: number) =>
    i === d.field ? (
      <MathView
        row={page.edit.row}
        cursor={page.edit.cursor}
        selection={selection(page.edit)}
        onPick={onCursor}
        onSelect={onSelect}
        className={d.fresh && page.edit.row.length ? "bg-casSelectSoft" : undefined}
      />
    ) : (
      <MathView row={d.rows[i]!} />
    );
  return (
    <span className="flex flex-col gap-[0.8cqw]">
      <span className="inline-flex items-center">
        <MathView row={chars(`x${n}(t)=`)} />
        {field(0)}
      </span>
      <span className="inline-flex items-center">
        <MathView row={chars(`y${n}(t)=`)} />
        {field(1)}
      </span>
      <span className="inline-flex items-center text-[0.85em]">
        {field(2)}
        <MathView row={chars("≤t≤")} className="mx-[0.2em]" />
        {field(3)}
        <MathView row={chars("tstep=")} className="ml-[1.4em]" />
        {field(4)}
      </span>
    </span>
  );
}

/** The sequence entry line: u(n)=, Initial Terms:, then nmin ≤ n ≤ nmax and nstep. */
function SequenceEntry({ page, onCursor, onSelect }: { page: GraphsPage } & EntryHandlers) {
  const d = page.parDraft!;
  const field = (i: number) =>
    i === d.field ? (
      <MathView row={page.edit.row} cursor={page.edit.cursor} selection={selection(page.edit)} onPick={onCursor} onSelect={onSelect} className={d.fresh && page.edit.row.length ? "bg-casSelectSoft" : undefined} />
    ) : (
      <MathView row={d.rows[i]!} />
    );
  return (
    <span className="flex flex-col gap-[0.8cqw]">
      <span className="inline-flex items-center">
        <MathView row={chars(`u${page.editing}(n)=`)} />
        {field(0)}
      </span>
      <span className="inline-flex items-center text-[0.85em]">
        <span className="mr-[0.4em] font-casui">Initial Terms:</span>
        {field(1)}
      </span>
      <span className="inline-flex items-center text-[0.85em]">
        {field(2)}
        <MathView row={chars("≤n≤")} className="mx-[0.2em]" />
        {field(3)}
        <MathView row={chars("nstep=")} className="ml-[1.4em]" />
        {field(4)}
      </span>
    </span>
  );
}

/** The scatter plot entry line: s1, then its x and y lists on two lines inside a brace, as the handheld draws it. */
function ScatterEntry({ page, onCursor, onSelect }: { page: GraphsPage } & EntryHandlers) {
  const d = page.parDraft!;
  const field = (i: number) =>
    i === d.field ? (
      <MathView row={page.edit.row} cursor={page.edit.cursor} selection={selection(page.edit)} onPick={onCursor} onSelect={onSelect} className={d.fresh && page.edit.row.length ? "bg-casSelectSoft" : undefined} />
    ) : (
      <MathView row={d.rows[i]!} />
    );
  return (
    <span className="inline-flex items-center gap-[0.6em]">
      <span className="font-casui">s{page.editing}</span>
      <span className="flex flex-col gap-[0.4cqw] border-l-[0.25cqw] border-casInk pl-[0.4em]">
        <span className="inline-flex items-center">
          <MathView row={chars("x←")} />
          {field(0)}
        </span>
        <span className="inline-flex items-center">
          <MathView row={chars("y←")} />
          {field(1)}
        </span>
      </span>
    </span>
  );
}

/** The polar entry line: r(θ)=, then the θ range and step. */
function PolarEntry({ page, onCursor, onSelect }: { page: GraphsPage } & EntryHandlers) {
  const d = page.parDraft!;
  const field = (i: number) =>
    i === d.field ? (
      <MathView row={page.edit.row} cursor={page.edit.cursor} selection={selection(page.edit)} onPick={onCursor} onSelect={onSelect} className={d.fresh && page.edit.row.length ? "bg-casSelectSoft" : undefined} />
    ) : (
      <MathView row={d.rows[i]!} />
    );
  return (
    <span className="flex flex-col gap-[0.8cqw]">
      <span className="inline-flex items-center">
        <MathView row={chars(`r${page.editing}(θ)=`)} />
        {field(0)}
      </span>
      <span className="inline-flex items-center text-[0.85em]">
        {field(1)}
        <MathView row={chars("≤θ≤")} className="mx-[0.2em]" />
        {field(2)}
        <MathView row={chars("θstep=")} className="ml-[1.4em]" />
        {field(3)}
      </span>
    </span>
  );
}

/** The Diff Eq entry line: d1: y1′=f, the initial condition (x0, y10), and … for the settings. */
function DEEntry({ page, onCursor, onSelect, onSettings }: { page: GraphsPage; onSettings: () => void } & EntryHandlers) {
  const d = page.parDraft!;
  const n = page.editing!;
  const y = (page.des ?? []).find((q) => q.n === n)?.y ?? deYFree(page);
  const field = (i: number) =>
    i === d.field ? (
      <MathView
        row={page.edit.row}
        cursor={page.edit.cursor}
        selection={selection(page.edit)}
        onPick={onCursor}
        onSelect={onSelect}
        className={d.fresh && page.edit.row.length ? "bg-casSelectSoft" : undefined}
      />
    ) : (
      <MathView row={d.rows[i]!} />
    );
  // An empty field shows as a box to type in.
  const box = (i: number) =>
    i !== d.field && !d.rows[i]!.length ? (
      <span className="inline-block h-[1em] w-[1.6em] border border-casRule align-middle" />
    ) : (
      field(i)
    );
  return (
    <span className="flex flex-1 flex-col gap-[0.8cqw]">
      <span className="inline-flex items-center">
        <MathView row={chars(`d${n}: y${y}'=`)} />
        {field(0)}
        <button
          type="button"
          aria-label="Differential Equation settings"
          onClick={onSettings}
          className="ml-auto border border-casRule px-[0.5em] font-casui text-[0.8em] leading-tight hover:bg-casRowAlt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 disabled:opacity-50 disabled:pointer-events-none"
        >
          …
        </button>
      </span>
      <span className="inline-flex items-center text-[0.85em]">
        <MathView row={chars(`(x0,y${y}0): (`)} />
        {box(1)}
        <MathView row={chars(",")} className="mx-[0.2em]" />
        {box(2)}
        <MathView row={chars(")")} />
      </span>
    </span>
  );
}

/** The y a new Diff Eq takes, for the entry line before it's plotted. */
function deYFree(p: GraphsPage): number {
  const used = new Set([...(p.parametrics ?? []).filter((c) => !c.polar).map((c) => c.n), ...(p.des ?? []).map((d) => d.y)]);
  let y = 1;
  while (used.has(y)) y++;
  return y;
}

/** A slider's right-click menu, in the handheld's menu style and order. */
export function SliderMenu({
  slider,
  at,
  fs,
  without = [],
  onPick,
  onClose,
}: {
  slider: import("../state/document").Slider | undefined;
  at: { x: number; y: number };
  fs: number;
  /** Items a page leaves out (Data & Statistics has no Move or Animate). */
  without?: ("move" | "settings" | "animate" | "minimize" | "delete")[];
  onPick: (action: "move" | "settings" | "animate" | "minimize" | "delete") => void;
  onClose: () => void;
}) {
  if (!slider) return null;
  const items: [string, "move" | "settings" | "animate" | "minimize" | "delete"][] = [
    ["Move", "move"],
    ["Settings...", "settings"],
    [slider.minimized ? "Maximize" : "Minimize", "minimize"],
    [slider.animating ? "Stop Animate" : "Animate", "animate"],
    ["Delete", "delete"],
  ].filter(([, a]) => !without.includes(a as (typeof without)[number])) as typeof items;
  return (
    <div className="absolute inset-0" onPointerDown={(e) => (e.stopPropagation(), onClose())}>
      <div
        role="menu"
        className="absolute border border-casRule bg-casScreen font-casui"
        style={{ left: at.x, top: at.y, fontSize: fs * 0.9 }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {items.map(([label, action], i) => (
          <button
            key={action}
            type="button"
            tabIndex={-1}
            role="menuitem"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(action)}
            className="flex w-full items-center gap-[0.6em] whitespace-nowrap px-[0.6em] py-[0.25em] text-left hover:bg-casSelect hover:text-casScreen focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 disabled:opacity-50 disabled:pointer-events-none"
          >
            <span>{i + 1}</span>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

const parId = (c: { n: number; polar?: boolean }) => `${c.polar ? "pol" : "par"}${c.n}`;

/** Where a parametric curve's label goes: right of its rightmost point in the upper part of the window. */
function parLabelAt(p: ParSamples | undefined, w: GraphWindow, W: number, H: number, fs: number, k: number) {
  const fallback = { left: W * 0.62, top: fs * 0.6 + k * fs * 3.6 };
  if (!p) return fallback;
  let best: [number, number] | null = null;
  const mid = w.ymin + 0.45 * (w.ymax - w.ymin);
  for (const [x, y] of p.pts)
    if (Number.isFinite(x) && Number.isFinite(y) && x < w.xmax && y > mid && y < w.ymax && (!best || x > best[0]))
      best = [x, y];
  if (!best) return fallback;
  const left = Math.min(((best[0] - w.xmin) / (w.xmax - w.xmin)) * W + fs * 0.4, W * 0.62);
  const top = Math.max(2, ((w.ymax - best[1]) / (w.ymax - w.ymin)) * H - fs * 1.6) + k * fs * 1.9;
  return { left, top };
}

/** Does a relation hold where left − right is v? */
function holds(op: GraphRelation["op"], v: number): boolean {
  switch (op) {
    case "<":
      return v < 0;
    case ">":
      return v > 0;
    case "≤":
      return v <= 0;
    case "≥":
      return v >= 0;
    case "≠":
      return v !== 0;
    default:
      return false;
  }
}

/**
 * A relation's edge, where left = right, traced cell by cell (marching squares).
 * The edge is solid for =, ≤ and ≥, dashed for <, > and ≠, as on the handheld.
 */
function drawEdge(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  grid: RelGrid,
  rel: GraphRelation,
  colour: string,
) {
  const { nx, ny, vals, w } = grid;
  const px = (x: number) => ((x - w.xmin) / (w.xmax - w.xmin)) * W;
  const py = (y: number) => ((w.ymax - y) / (w.ymax - w.ymin)) * H;
  const X = (i: number) => w.xmin + (i / nx) * (w.xmax - w.xmin);
  const Y = (j: number) => w.ymin + (j / ny) * (w.ymax - w.ymin);
  g.strokeStyle = colour;
  g.lineWidth = Math.max(1.2, W * 0.004);
  // The edge is drawn in small pieces, one per cell, so a dash pattern would
  // restart in each; dash by position on screen instead.
  const dashed = rel.op === "<" || rel.op === ">" || rel.op === "≠";
  const dash = Math.max(6, W * 0.014);
  g.beginPath();
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const v00 = vals[j]?.[i];
      const v10 = vals[j]?.[i + 1];
      const v01 = vals[j + 1]?.[i];
      const v11 = vals[j + 1]?.[i + 1];
      if ([v00, v10, v01, v11].some((v) => v === undefined || !Number.isFinite(v))) continue;
      const a = v00!,
        b = v10!,
        c = v01!,
        d = v11!;
      const pts: [number, number][] = [];
      const edge = (p: number, q: number, x0: number, y0: number, x1: number, y1: number) => {
        if (p <= 0 === q <= 0) return;
        const t = p / (p - q);
        pts.push([px(x0 + t * (x1 - x0)), py(y0 + t * (y1 - y0))]);
      };
      edge(a, b, X(i), Y(j), X(i + 1), Y(j));
      edge(b, d, X(i + 1), Y(j), X(i + 1), Y(j + 1));
      edge(d, c, X(i + 1), Y(j + 1), X(i), Y(j + 1));
      edge(c, a, X(i), Y(j + 1), X(i), Y(j));
      // A jump across an asymptote (1/x = y) isn't a crossing: skip cells
      // whose values are huge and of opposite sign.
      const span = Math.max(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d));
      if (span > 1e6 * (Math.abs(w.xmax - w.xmin) + Math.abs(w.ymax - w.ymin))) continue;
      for (let k = 0; k + 1 < pts.length; k += 2) {
        const [x0, y0] = pts[k]!;
        const [x1, y1] = pts[k + 1]!;
        if (dashed && (Math.floor((x0 + x1) / 2 / dash) + Math.floor((y0 + y1) / 2 / dash)) % 2) continue;
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
      }
    }
  g.stroke();
}

/** An inequality's region, half its colour: what's under it shows through, as on the handheld (checked on a real CX II CAS). */
function drawRegion(g: CanvasRenderingContext2D, W: number, H: number, { nx, ny, vals }: RelGrid, rel: GraphRelation, colour: string) {
  if (rel.op === "=") return;
  // One pixel per grid cell, scaled up with smoothing: a soft edge rather
  // than a staircase.
  const off = document.createElement("canvas");
  off.width = nx;
  off.height = ny;
  const o = off.getContext("2d");
  if (o) {
    const img = o.createImageData(nx, ny);
    const [r, gr, b] = rgb(rel.inside ?? colour);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const c = [vals[j]?.[i], vals[j]?.[i + 1], vals[j + 1]?.[i], vals[j + 1]?.[i + 1]].filter(
          (v): v is number => v !== undefined && Number.isFinite(v),
        );
        if (!c.length || !holds(rel.op, c.reduce((s, v) => s + v, 0) / c.length)) continue;
        const k = ((ny - 1 - j) * nx + i) * 4;
        img.data[k] = r;
        img.data[k + 1] = gr;
        img.data[k + 2] = b;
        img.data[k + 3] = 128;
      }
    o.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(off, 0, 0, W, H);
  }
}

/** What a graph's figures are drawn over: its inequalities' regions, the grid over them, and the shading under its curves. */
function drawPaper(g: CanvasRenderingContext2D, W: number, H: number, page: GraphsPage, samples: Samples[], grids: RelGrid[]) {
  const w: GraphWindow = page.window;
  const px = (x: number) => ((x - w.xmin) / (w.xmax - w.xmin)) * W;
  const py = (y: number) => ((w.ymax - y) / (w.ymax - w.ymin)) * H;
  g.clearRect(0, 0, W, H);
  if (page.hideAnalytic) return;
  for (const grid of grids) {
    const rel = (page.relations ?? []).find((r) => r.n === grid.n);
    if (rel) drawRegion(g, W, H, grid, rel, relColour(page, rel.n));
  }

  // Grid.
  if (page.grid !== "none") {
    g.fillStyle = palette.casRule;
    g.strokeStyle = palette.casRule;
    g.lineWidth = 0.6;
    for (const x of niceTicks(w.xmin, w.xmax, w.xscl))
      for (const y of niceTicks(w.ymin, w.ymax, w.yscl)) {
        if (page.grid === "dot") g.fillRect(px(x) - 0.6, py(y) - 0.6, 1.2, 1.2);
      }
    if (page.grid === "line") {
      g.beginPath();
      for (const x of niceTicks(w.xmin, w.xmax, w.xscl)) {
        g.moveTo(px(x), 0);
        g.lineTo(px(x), H);
      }
      for (const y of niceTicks(w.ymin, w.ymax, w.yscl)) {
        g.moveTo(0, py(y));
        g.lineTo(W, py(y));
      }
      g.stroke();
    }
  }

  // Integral shading under the curve.
  for (const m of page.marks) {
    if (m.kind !== "area" || m.gone) continue;
    const s = samples.find((x) => x.n === m.fn);
    if (!s) continue;
    g.fillStyle = palette.casShade;
    g.beginPath();
    const o = m.other === undefined ? undefined : samples.find((x) => x.n === m.other);
    if (o) {
      // Bounded Area: along one graph, back along the other.
      const inside = (xs: number[], ys: number[]) => xs.flatMap((x, i) => (x >= m.a && x <= m.b && Number.isFinite(ys[i]!) ? [[px(x), py(ys[i]!)] as const] : []));
      const top = inside(s.xs, s.ys);
      const bottom = inside(o.xs, o.ys).reverse();
      [...top, ...bottom].forEach(([X, Y], k) => (k ? g.lineTo(X, Y) : g.moveTo(X, Y)));
      g.closePath();
      g.fill();
      continue;
    }
    g.moveTo(px(m.a), py(0));
    s.xs.forEach((x, i) => {
      const y = s.ys[i]!;
      if (x >= m.a && x <= m.b && Number.isFinite(y)) g.lineTo(px(x), py(y));
    });
    g.lineTo(px(m.b), py(0));
    g.closePath();
    g.fill();
  }
}

function draw(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  SW: number,
  page: GraphsPage,
  samples: Samples[],
  toolY: number,
  grids: RelGrid[],
  pars: ParSamples[],
  field: SlopeField | null,
  solutions: { n: number; pts: [number, number][] }[],
  /**
   * The assistant highlighted these functions: a wide, faint stroke of its
   * colour under each one's curve. A solid one is the graph under the
   * pointer, drawn heavier in its own colour.
   */
  halos: { n: number; colour: string; solid?: boolean }[] = [],
) {
  const w: GraphWindow = page.window;
  const px = (x: number) => ((x - w.xmin) / (w.xmax - w.xmin)) * W;
  const py = (y: number) => ((w.ymax - y) / (w.ymax - w.ymin)) * H;
  g.clearRect(0, 0, W, H);
  // Hide Analytic Window: no axes, grid or graphs; marks and texts stay.
  if (page.hideAnalytic) return;
  const fs = Math.max(8, SW * 0.025);

  // A slope field: a short grey segment at the centre of each cell, at the
  // slope's angle on screen, all the same length.
  if (field) {
    const cw = W / field.res;
    const ch = H / field.res;
    const half = Math.min(cw, ch) * 0.36;
    const kx = W / (w.xmax - w.xmin);
    const ky = H / (w.ymax - w.ymin);
    g.strokeStyle = palette.casDim;
    g.lineWidth = Math.max(1, W * 0.0024);
    g.beginPath();
    field.slopes.forEach((row, j) =>
      row.forEach((m, i) => {
        if (!Number.isFinite(m)) return;
        const a = Math.atan2(m * ky, kx);
        const [cx, cy] = [(i + 0.5) * cw, H - (j + 0.5) * ch];
        g.moveTo(cx - half * Math.cos(a), cy + half * Math.sin(a));
        g.lineTo(cx + half * Math.cos(a), cy - half * Math.sin(a));
      }),
    );
    g.stroke();
  }

  // Relations' edges go under the axes.
  for (const grid of grids) {
    const rel = (page.relations ?? []).find((r) => r.n === grid.n);
    if (rel) drawEdge(g, W, H, grid, rel, relColour(page, rel.n));
  }

  // Axes, a tick per scale unit, the window's end values and the axis names.
  if (page.axes && !page.axisLooks?.axes?.hide) {
    // Color ▸ Line Color on the axes colours them; unset, they're the ink's.
    g.strokeStyle = g.fillStyle = axesColour(page) ?? palette.casInk;
    g.lineWidth = 1;
    const ax = Math.min(Math.max(py(0), 0), H);
    const ay = Math.min(Math.max(px(0), 0), W);
    g.beginPath();
    g.moveTo(0, ax);
    g.lineTo(W, ax);
    g.moveTo(ay, 0);
    g.lineTo(ay, H);
    const tick = Math.max(2.5, W * 0.008);
    for (const x of niceTicks(w.xmin, w.xmax, w.xscl)) {
      g.moveTo(px(x), ax - tick);
      g.lineTo(px(x), ax + tick);
    }
    for (const y of niceTicks(w.ymin, w.ymax, w.yscl)) {
      g.moveTo(ay - tick, py(y));
      g.lineTo(ay + tick, py(y));
    }
    g.stroke();
    // Arrowheads at the positive ends.
    const ah = Math.max(3, W * 0.012);
    g.beginPath();
    g.moveTo(W, ax);
    g.lineTo(W - ah * 1.6, ax - ah * 0.8);
    g.lineTo(W - ah * 1.6, ax + ah * 0.8);
    g.closePath();
    g.moveTo(ay, 0);
    g.lineTo(ay - ah * 0.8, ah * 1.6);
    g.lineTo(ay + ah * 0.8, ah * 1.6);
    g.closePath();
    g.fill();
    g.font = `${fs * 1.05}px Arial, Helvetica, sans-serif`;
    g.textAlign = "right";
    g.textBaseline = "bottom";
    if (!page.axisLooks?.["axis:x"]?.hide) g.fillText("x", W - 3, ax - tick);
    g.textAlign = "left";
    g.textBaseline = "top";
    // With the y-axis at the left edge its YMax sits right of it, and the y goes after that (9.33 y).
    const yEnd = ay < W * 0.08 && !page.hideEndValues && !page.axisLooks?.["axis:ymax"]?.hide ? g.measureText(endText(w, "ymax")).width + fs * 0.4 : 0;
    if (!page.axisLooks?.["axis:y"]?.hide) g.fillText("y", ay + tick + 2 + yEnd, 1);
  }
  g.font = `${fs}px Arial, Helvetica, sans-serif`;
  for (const n of axisNumbers(page, W, H)) {
    g.fillStyle = page.axisLooks?.[n.part]?.line ?? page.axesColour ?? palette.casInk;
    g.textAlign = n.align;
    g.textBaseline = n.baseline;
    g.fillText(n.text, n.x, n.y);
  }

  // Curves, broken at gaps and at jumps across an asymptote.
  // An Analyze Graph tool's graph is drawn bolder, so it's clear which one it searches.
  // A graph picked for its context menu is drawn bolder too.
  const searched = page.tool?.kind === "bounds" && samples.length > 1 ? page.tool.fn : page.pick;
  for (const s of samples) {
    const attrs = page.functions.find((f) => f.n === ownerFn(s.n))?.attrs;
    g.strokeStyle = s.colour ?? fnColour(page, s.n);
    g.lineWidth = Math.max(1.2, W * 0.004) * weightFactor(attrs?.weight) * (s.n === searched || ownerFn(s.n) === searched ? 2 : 1);
    g.setLineDash(dashPattern(attrs?.style));
    const path = new Path2D();
    let pen = false;
    for (let i = 0; i < s.xs.length; i++) {
      const y = s.ys[i]!;
      if (!Number.isFinite(y)) {
        pen = false;
        continue;
      }
      const prev = s.ys[i - 1];
      const jump = prev !== undefined && Number.isFinite(prev) && Math.abs(py(y) - py(prev)) > H * 1.5;
      const X = px(s.xs[i]!);
      const Y = Math.max(-H, Math.min(2 * H, py(y)));
      if (!pen || jump) path.moveTo(X, Y);
      else path.lineTo(X, Y);
      pen = true;
    }
    const halo = halos.find((x) => x.n === s.n || x.n === ownerFn(s.n));
    if (halo) {
      g.save();
      g.strokeStyle = halo.colour;
      g.globalAlpha = halo.solid ? 1 : 0.3;
      g.lineWidth = halo.solid ? Math.max(3, W * 0.008) : Math.max(6, W * 0.022);
      g.lineCap = g.lineJoin = "round";
      g.stroke(path);
      g.restore();
    }
    g.stroke(path);
  }

  g.setLineDash([]);

  // Parametric curves: the points at each t step, joined.
  for (const p of pars) {
    g.strokeStyle = parColour(page, p);
    g.lineWidth = Math.max(1.2, W * 0.004);
    g.beginPath();
    let pen = false;
    for (const [x, y] of p.pts) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        pen = false;
        continue;
      }
      const X = px(x);
      const Y = Math.max(-H, Math.min(2 * H, py(y)));
      if (pen) g.lineTo(X, Y);
      else g.moveTo(X, Y);
      pen = true;
    }
    g.stroke();
  }

  // Diff Eq solutions through their initial conditions, with the starting point marked.
  for (const sol of solutions) {
    const de = (page.des ?? []).find((d) => d.n === sol.n);
    g.strokeStyle = g.fillStyle = deColour(page, sol.n);
    g.lineWidth = Math.max(1.2, W * 0.004);
    g.beginPath();
    sol.pts.forEach(([x, y], k) => {
      const [X, Y] = [px(x), Math.max(-H, Math.min(2 * H, py(y)))];
      if (k) g.lineTo(X, Y);
      else g.moveTo(X, Y);
    });
    g.stroke();
    if (de?.x0 !== undefined && de.y0 !== undefined) {
      g.beginPath();
      g.arc(px(de.x0), py(de.y0), Math.max(2.5, SW * 0.007), 0, Math.PI * 2);
      g.fill();
    }
  }

  // Analyze Graph points, and an integral's bounds: black, as on the handheld.
  g.fillStyle = palette.casInk;
  g.strokeStyle = palette.casInk;
  g.lineWidth = 1;
  const dot = (x: number, y: number) => {
    g.beginPath();
    g.arc(x, y, Math.max(2.5, SW * 0.007), 0, Math.PI * 2);
    g.fill();
  };
  for (const m of page.marks) {
    if (m.gone) continue;
    if (m.kind === "point" || m.kind === "slope") dot(px(m.x), py(m.y));
    else if (m.kind === "area") {
      const s = samples.find((x) => x.n === m.fn);
      for (const b of [m.a, m.b]) {
        const i = s ? s.xs.reduce((best, x, k) => (Math.abs(x - b) < Math.abs(s.xs[best]! - b) ? k : best), 0) : -1;
        const y = s && i >= 0 ? s.ys[i]! : 0;
        if (Number.isFinite(y)) {
          g.beginPath();
          g.moveTo(px(b), py(0));
          g.lineTo(px(b), py(y));
          g.stroke();
        }
        dot(px(b), py(0));
      }
    }
  }
  void toolY;
}
