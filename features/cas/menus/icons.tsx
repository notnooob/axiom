// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The small pictures beside menu items, drawn in our own hand after the
 * handheld's: it puts one on every item of the page menus' top level, the
 * doc and My Documents menus, and every item of the tool menus (Graphs,
 * Geometry, Data & Statistics, Notes), but none in the Calculator's command
 * lists. `withIcons` adds them to a menu by label, to the depth the handheld
 * does for that app; `MenuGlyph` draws one.
 */
import { memo, type ReactNode } from "react";
import type { Menu } from "./types";

const K = "var(--color-casInk)";
const B = "var(--color-casSelect)";

/** A few characters of text in the icon's box. */
const T = ({ x = 8, y = 11.5, s = 7, c = K, w, i, f, children }: { x?: number; y?: number; s?: number; c?: string; w?: number; i?: boolean; f?: "serif"; children: ReactNode }) => (
  <text x={x} y={y} fontSize={s} fill={c} stroke="none" textAnchor="middle" fontWeight={w} fontStyle={i ? "italic" : undefined} fontFamily={f === "serif" ? "var(--font-casmath), serif" : "system-ui, sans-serif"}>
    {children}
  </text>
);
const dot = (x: number, y: number, c = K, r = 1.1) => <circle key={`${x},${y}`} cx={x} cy={y} r={r} fill={c} stroke="none" />;
const axes = <path d="M3 1.5v12h11.5" />;
const cross = <path d="M1.5 8h13M8 1.5v13" />;
const lens = (cx = 6.5, cy = 6.5, r = 4.2) => (
  <>
    <circle cx={cx} cy={cy} r={r} />
    <path d={`M${cx + r * 0.7} ${cy + r * 0.7}l${13.8 - cx - r * 0.7} ${13.8 - cy - r * 0.7}`} strokeWidth={2} />
  </>
);
/** A zoom: a small lens over the axes, with a mark of its own. */
const zoomed = (mark: ReactNode) => (
  <>
    <path d="M2 1.5v13" />
    {lens(9, 8, 3.2)}
    {mark}
  </>
);
const arch = (label: string) => (
  <>
    <path d="M3 8c1-6 9-6 10 0" stroke={B} />
    <T y={15} s={5.5}>{label}</T>
  </>
);
const page = (inner: ReactNode) => (
  <>
    <path d="M3 1.5h7l3 3v10H3z" />
    {inner}
  </>
);
const dashed = (inner?: ReactNode) => (
  <>
    <rect x={1.5} y={1.5} width={13} height={13} strokeDasharray="2 1.4" />
    {inner}
  </>
);
const trash = <path d="M3 4h10M6 4V2.5h4V4M4.2 4l.9 10h5.8l.9-10M7 6.5v5M9 6.5v5" />;
const eye = (
  <>
    <path d="M1.2 8S4 3.5 8 3.5 14.8 8 14.8 8 12 12.5 8 12.5 1.2 8 1.2 8z" stroke={B} />
    <circle cx={8} cy={8} r={2.2} fill={B} stroke="none" />
  </>
);
const die = (
  <>
    <path d="M8 1.5 14 4.5v7L8 14.5 2 11.5v-7zM2 4.5l6 3 6-3M8 7.5v7" />
    {dot(8, 4.3, K, 0.8)}
    {dot(5, 9, K, 0.8)}
    {dot(11, 9, K, 0.8)}
  </>
);
const gear = (() => {
  const pts: string[] = [];
  for (let i = 0; i < 16; i++) {
    const r = i % 2 ? 4.8 : 6.8;
    const a = ((i * 22.5 - 11.25) * Math.PI) / 180;
    pts.push(`${(8 + r * Math.cos(a)).toFixed(2)} ${(8 + r * Math.sin(a)).toFixed(2)}`);
  }
  return (
    <>
      <path d={`M${pts.join("L")}z`} fill={K} stroke="none" />
      <circle cx={8} cy={8} r={2.2} fill="var(--color-casScreen)" stroke="none" />
    </>
  );
})();
const slider = (
  <>
    <path d="M1 5.5h14" />
    <path d="M5.5 2h5v4l-2.5 3-2.5-3z" fill={B} stroke="none" />
  </>
);
const abI = <T s={7} y={11} w={600} c={B}>AbI</T>;
const xMark = <path d="M3 3l10 10M13 3 3 13" stroke={B} strokeWidth={2} />;
const lock = (open: boolean) => (
  <>
    <rect x={2.5} y={7} width={9} height={7.5} rx={1} fill={K} stroke="none" />
    <path d={open ? "M8.5 7V4.5a2.6 2.6 0 0 1 5.2 0V6" : "M4.5 7V4.6a2.5 2.5 0 0 1 5 0V7"} strokeWidth={1.6} />
  </>
);
const scatterDots = [dot(6, 10, B), dot(8, 7, B), dot(10, 8.5, B), dot(12, 4.5, B)];
const ellipse = <ellipse cx={8} cy={8} rx={6.3} ry={3.8} />;
const curve = (c = B) => <path d="M2 13c2-11 5-11 7-4s3 4 5-1" stroke={c} />;
const layout = (d: string) => (
  <>
    <rect x={1.5} y={2.5} width={13} height={11} />
    {d && <path d={d} stroke={B} />}
  </>
);
const pointsArrow = (end: ReactNode) => (
  <>
    {dot(2.5, 12.5)}
    {dot(5, 10.5)}
    {dot(7.5, 8.5)}
    {end}
  </>
);

/** Every icon, by name. */
const GLYPHS: Record<string, ReactNode> = {
  // What a variable holds (menus/variables.ts).
  varNumber: (
    <>
      <T x={3} y={7} s={8} c={B} w={600}>0</T>
      <T x={8} y={11} s={8} w={600}>1</T>
      <T x={13} y={14.5} s={8} w={600}>2</T>
    </>
  ),
  varExpression: (
    <>
      <T x={3} y={11} s={8} w={600}>y</T>
      <path d="M6.2 7.4h3.6M6.2 10h3.6" stroke={B} strokeWidth={1.4} />
      <T x={13} y={11} s={8} w={600}>5</T>
    </>
  ),
  varList: (
    <>
      <path d="M4 2.5c-2 0-1.5 1.5-1.5 3S2 8 .8 8c1.2 0 1.7 1 1.7 2.5s-.5 3 1.5 3M12 2.5c2 0 1.5 1.5 1.5 3s.5 2.5 1.7 2.5c-1.2 0-1.7 1-1.7 2.5s.5 3-1.5 3" />
      {[dot(5.2, 8, B, 1.2), dot(8, 8, B, 1.2), dot(10.8, 8, B, 1.2)]}
    </>
  ),
  varMatrix: (
    <>
      <path d="M4 2H1.5v12H4M12 2h2.5v12H12" />
      {[4.6, 8, 11.4].flatMap((y) => [4.8, 8, 11.2].map((x) => dot(x, y, B, 1.1)))}
    </>
  ),
  varFunction: (
    <>
      <T x={3.5} y={12} s={12} c={B} i f="serif">f</T>
      <path d="M8.3 4c-1.6 2.5-1.6 6.5 0 9M13.7 4c1.6 2.5 1.6 6.5 0 9" />
      <path d="M9.5 6.5l3 4M12.5 6.5l-3 4" stroke={B} />
    </>
  ),
  varProgram: (
    <>
      <T y={7} s={7} w={600}>0101</T>
      <T y={14} s={7} w={600}>1010</T>
    </>
  ),
  varString: <path d="M1.5 8h3.4M6.3 8h3.4M11.1 8h3.4" stroke={B} strokeWidth={3} />,
  varLocked: (
    <>
      {/* Paper behind it, so it reads over the icon it sits on. */}
      <rect width={16} height={16} rx={2} fill="var(--color-casScreen)" stroke="none" />
      <path d="M5 7.5V5a3 3 0 0 1 6 0v2.5" strokeWidth={2} />
      <path d="M2.5 7.5h11v7.5h-11z" fill={K} stroke="none" />
    </>
  ),
  // The page menus' top level.
  actions: <path d="M9.6 1 3.5 9h4.2L6.3 15 12.5 6.8H8.3z" fill={K} stroke="none" />,
  number: (
    <>
      <T x={3.5} y={7} s={5.5}>1</T>
      <path d="M1.5 8h4" />
      <T x={3.5} y={14} s={5.5}>2</T>
      <path d="M6.5 8h3.5m-1.4-1.4L10 8l-1.4 1.4" stroke={B} />
      <T x={13} y={11} s={6}>.5</T>
    </>
  ),
  algebra: (
    <>
      <T x={5} y={12.5} s={12} c={B} f="serif">X</T>
      <path d="M10.5 7h4M10.5 10h4" />
    </>
  ),
  calculus: (
    <>
      <T x={4} y={13} s={13} f="serif">∫</T>
      <T x={11} y={13} s={9} c={B} i f="serif">d</T>
    </>
  ),
  probability: die,
  statistics: (
    <>
      <path d="M3.5 2.5h9" />
      <T y={14.5} s={12} f="serif">X</T>
    </>
  ),
  matrix: (
    <>
      <path d="M4.5 2H2v12h2.5M11.5 2H14v12h-2.5" stroke={B} />
      {[dot(6.3, 6), dot(9.7, 6), dot(6.3, 10), dot(9.7, 10)]}
    </>
  ),
  finance: (
    <>
      <T x={4} y={8} s={8} c={B}>$</T>
      <T x={10.5} y={14.5} s={10}>€</T>
    </>
  ),
  functions: (
    <>
      <T y={7} s={6.5} w={700}>01</T>
      <T y={14.5} s={6.5} w={700}>10</T>
    </>
  ),
  graphsView: (
    <>
      <rect x={1.5} y={1.5} width={13} height={13} />
      <path d="M1.5 5h13M8 5v9.5" />
      <path d="M9.5 13c1-5 2.5-5 3.5-1" stroke={B} />
      <path d="M3 8h3.5M3 10.5h3.5" stroke={B} />
    </>
  ),
  graphEntry: (
    <>
      <path d="M1.5 9h13M5 1.5v13" />
      <path d="M2 3c2 0 3 9 6 9s3-7 6-8" stroke={B} />
    </>
  ),
  windowZoom: lens(),
  trace: (
    <>
      <path d="M2 14c2-13 7-13 9-4" stroke={B} />
      <path d="M8 4v10.5" strokeDasharray="1.4 1.4" />
      <path d="M11 10l3 4" />
    </>
  ),
  analyzeGraph: (
    <>
      {lens(7, 7, 4.8)}
      <path d="M4 9c1-4 4-4 6-1" stroke={B} />
    </>
  ),
  table: (
    <>
      <rect x={1.5} y={1.5} width={13} height={13} />
      <path d="M1.5 5.5h13M1.5 9.5h13M6 1.5v13M10 1.5v13" />
      <path d="M2 2h4v3.5H2z" fill={B} stroke="none" opacity={0.35} />
    </>
  ),
  geometry: (
    <>
      <path d="M2 13 6.5 4 13 13z" fill={B} fillOpacity={0.3} stroke={B} />
      <path d="M9 2v6l1.6-1.4 1.2 2.6 1-.5-1.2-2.5H13.5z" fill={K} stroke="none" />
    </>
  ),
  settings: gear,
  pointsLines: <rect x={6.5} y={6.5} width={3} height={3} fill={K} stroke="none" />,
  shapes: (
    <>
      <path d="M2 13 7 3l5 10z" stroke={B} />
      <circle cx={10} cy={10} r={3.5} />
    </>
  ),
  measurement: (
    <>
      <path d="M1.5 11.5 11.5 1.5l3 3-10 10z" stroke={B} />
      <path d="M4 9l1.3 1.3M6 7l1.8 1.8M8 5l1.3 1.3M10 3l1.8 1.8" />
    </>
  ),
  construction: (
    <>
      <path d="M1.5 13.5h13M8 13.5V2" />
      {dot(8, 3, B, 1.4)}
    </>
  ),
  transformation: pointsArrow(<rect x={10.5} y={3} width={3.5} height={3.5} fill={B} stroke="none" />),
  insert: dashed(<path d="M4 4l7.5 7.5M11.5 6v5.5H6" stroke={B} strokeWidth={1.8} />),
  listsData: (
    <>
      <T y={8.5} s={6.5} c={B}>1,3,5</T>
      <path d="M2 13h12" strokeDasharray="1.2 1.6" />
    </>
  ),
  plotType: (
    <>
      {axes}
      <path d="M5 4h2M5 6.5h4M5 9h6" stroke={B} />
      {scatterDots.slice(2)}
    </>
  ),
  listPage: (
    <>
      <rect x={2} y={1.5} width={12} height={13} />
      <path d="M4.5 5h7M4.5 8h7M4.5 11h7" stroke={B} />
    </>
  ),
  analyzeData: (
    <>
      {axes}
      <path d="M4 12 13 3" stroke={B} />
      {[dot(6, 8), dot(9, 8.5), dot(11, 5)]}
    </>
  ),
  templates: dashed(<path d="M1.5 8h13M8 1.5v13" strokeDasharray="2 1.4" stroke={B} />),
  format: (
    <>
      <T x={6} y={13.5} s={13} c={B} w={700} f="serif">A</T>
      <path d="M13.5 2.5v12" />
    </>
  ),
  calculations: (
    <>
      <T x={4} y={13} s={12} f="serif">∫</T>
      <T x={11} y={12.5} s={10} c={B} w={700}>Σ</T>
    </>
  ),
  checkSyntax: (
    <>
      <rect x={1.5} y={3.5} width={11} height={11} />
      <path d="M3.5 8.5l3 3L14 2.5" stroke={B} strokeWidth={2} />
    </>
  ),
  defineVars: (
    <>
      {[dot(3, 5, B, 1.3), dot(3, 11, B, 1.3)]}
      <path d="M6.5 5h8M6.5 11h8" stroke={B} strokeWidth={1.6} />
    </>
  ),
  control: <T y={11} s={6.5} w={700} f="serif">If…</T>,
  transfers: <path d="M5 14V2.5M2.2 5.3 5 2.5l2.8 2.8M11 2v11.5M8.2 10.7 11 13.5l2.8-2.8" stroke={B} strokeWidth={1.7} />,
  io: (
    <>
      <T x={4} y={9} s={8} c={B}>I</T>
      <path d="M4 14 12 2" />
      <T x={11.5} y={14.5} s={8}>o</T>
    </>
  ),
  mode: (
    <>
      <path d="M11.5 1.5v5m-2-2 2 2 2-2" stroke={B} />
      <T y={14.5} s={6}>1.23</T>
    </>
  ),
  hub: <path d="M2 5h11m-3-3 3 3-3 3M14 11H3m3-3-3 3 3 3" stroke={B} strokeWidth={1.6} />,
  draw: (
    <>
      <rect x={1.5} y={1.5} width={13} height={13} stroke={B} />
      <circle cx={6} cy={6} r={2.3} />
      <path d="M8.5 12.5 11 8l2.5 4.5z" />
      <path d="M3 13h3" />
    </>
  ),
  // The Python editor's top level.
  run: <path d="M4 2.5 13 8l-9 5.5z" />,
  pyEdit: (
    <>
      <rect x={1.5} y={2.5} width={9} height={11} />
      <path d="M3.5 6h5M3.5 8.5h5M3.5 11h3" />
      <path d="M12 3h2.5v10H12" stroke={B} />
    </>
  ),
  math: (
    <>
      <T x={6} y={13} s={12}>√</T>
      <T x={12} y={9} s={7} c={B} i>x</T>
    </>
  ),
  plotlib: (
    <>
      {axes}
      <path d="M4 12c3-1 6-4 9-10" strokeDasharray="1 1.4" stroke={B} />
    </>
  ),
  tiHub: (
    <>
      <rect x={1.5} y={4} width={13} height={8} rx={3.5} fill={B} fillOpacity={0.25} />
      <path d="M4 8h8" />
    </>
  ),
  rover: (
    <>
      <path d="M2 10.5 4 5h8l2 5.5z" fill={B} stroke={B} />
      <circle cx={4.5} cy={12} r={1.6} fill={K} stroke="none" />
      <circle cx={11.5} cy={12} r={1.6} fill={K} stroke="none" />
    </>
  ),
  modules: (
    <>
      <circle cx={8} cy={5} r={3} />
      <circle cx={5} cy={10.5} r={3} />
      <circle cx={11} cy={10.5} r={3} />
    </>
  ),
  // The doc menu.
  file: page(<path d="M5 6.5h6M5 9h6M5 11.5h6" stroke={B} />),
  pencil: <path d="M10.8 2.2l3 3-8 8-4 1 1-4z" fill={K} stroke="none" />,
  docView: page(lens(8.5, 9, 2.6)),
  pageLayout: (
    <>
      <rect x={1.5} y={2} width={13} height={12} />
      <path d="M6.5 2v12M6.5 8h8" />
      <path d="M2 2.5h4v11H2z" fill={B} stroke="none" opacity={0.35} />
    </>
  ),
  refresh: <path d="M13.5 8.5a5.5 5.5 0 1 1-1.6-4.4M12.5 1.5v3.2H9.3" stroke={B} strokeWidth={1.5} />,
  login: (
    <>
      <circle cx={8} cy={5} r={3} stroke={B} />
      <path d="M2.5 14.5c0-3.4 2.4-5 5.5-5s5.5 1.6 5.5 5z" stroke={B} />
    </>
  ),
  pressToTest: lock(true),
  // My Documents.
  newFolder: (
    <>
      <path d="M1.5 4.5h4L7 6h7.5v8.5h-13z" />
      <path d="M12.5 1v4.5M10.2 3.2h4.6" stroke={B} strokeWidth={1.5} />
    </>
  ),
  rename: abI,
  saveAs: (
    <>
      <path d="M1.5 2h9.5l2 2v4M1.5 2v12h7" />
      <rect x={4} y={2} width={5} height={3.5} />
      <path d="M9.5 12h5m-2-2 2 2-2 2" stroke={B} strokeWidth={1.5} />
    </>
  ),
  open: <path d="M1.5 13V3h4L7 4.5h6V7M1.5 13l2.5-6h11L12.5 13z" />,
  expand: (
    <>
      <path d="M1.5 4.5h4L7 6h7.5v8.5h-13z" />
      <path d="M11 1.5l2 2 2-2" stroke={B} strokeWidth={1.5} />
    </>
  ),
  close: xMark,
  send: <path d="M2.5 2.5 14 8 2.5 13.5l2.5-5.5z" fill={B} stroke="none" />,
  expandAll: <path d="M3 2.5l5 4 5-4M3 8.5l5 4 5-4" stroke={B} strokeWidth={2} />,
  collapseAll: <path d="M3 7.5l5-4 5 4M3 13.5l5-4 5 4" stroke={B} strokeWidth={2} />,
  sendOS: (
    <>
      <rect x={1.5} y={1.5} width={8} height={13} rx={1} />
      <path d="M3.5 4h4v3h-4z" />
      <path d="M10 10h4.5m-2-2 2 2-2 2" stroke={B} strokeWidth={1.5} />
    </>
  ),
  trash,
  // Axiom's own items in My Documents and the doc menu.
  upload: <path d="M2 10.5v3.5h12v-3.5M8 11V2M4.5 5.5 8 2l3.5 3.5" stroke={B} strokeWidth={1.5} />,
  download: <path d="M2 10.5v3.5h12v-3.5M8 2v9M4.5 7.5 8 11l3.5-3.5" stroke={B} strokeWidth={1.5} />,
  problem: page(<T x={8} y={12} s={6.5} c={B} w={700}>1</T>),
  layout1: layout(""),
  layout2: layout("M8 2.5v11"),
  layout3: layout("M1.5 8h13"),
  // As state/layout.ts lays them out (the handheld's numbering).
  layout4: layout("M1.5 8h13M8 8v5.5"),
  layout5: layout("M1.5 8h13M8 2.5V8"),
  layout6: layout("M8 2.5v11M1.5 8H8"),
  layout7: layout("M8 2.5v11M8 8h6.5"),
  layout8: layout("M8 2.5v11M1.5 8h13"),
  // Graphs and Geometry: Actions.
  pointer: <path d="M4 1.5v11.5l3-2.8 2 4.6 1.8-.8-2-4.5h4.2z" />,
  select: (
    <>
      <path d="M6 14V6a1 1 0 0 1 2 0v3.5m0-1V7.5a1 1 0 0 1 2 0V9.5m0-.5a1 1 0 0 1 2 0v2.5C12 13 11 14.5 9 14.5H8c-1 0-1.8-.6-2.4-1.4L3.8 10.8a1 1 0 0 1 1.5-1.3L6 10.3" />
      <path d="M4 3 2.5 1.5M7 2V.5M10 3l1.5-1.5" stroke={B} />
    </>
  ),
  hideShow: eye,
  attributes: (
    <>
      <path d="M2 2.5h3M2 5.5h5M2 8.5h7M2 11.5h9M2 14.5h11" stroke={B} strokeWidth={1.6} />
      <path d="M10 2.5h4M12 5.5h2" />
    </>
  ),
  setConditions: (
    <>
      {[2.5, 6.5, 10.5].map((y) => (
        <rect key={y} x={1.5} y={y} width={3.5} height={3} stroke={B} />
      ))}
      <path d="M7 4h7.5M7 8h7.5M7 12h7.5" />
    </>
  ),
  text: abI,
  coordinates: <T y={10.5} s={5.5} c={B}>y=f(x)</T>,
  calculate: <T y={10.5} s={6.5}>a+b</T>,
  redefine: (
    <>
      <path d="M2 13 6 9" strokeDasharray="1.2 1.4" />
      {[dot(2, 13), dot(6, 9), dot(10, 5)]}
      <path d="M8 13.5c4 0 6-3 6-7m-2 1.5 2-2 2 2" stroke={B} />
    </>
  ),
  insertSlider: slider,
  mathDraw: (
    <>
      <path d="M2 14 7 3" stroke={B} strokeWidth={1.5} />
      <path d="M9 10l2.5 3 3-8" stroke={B} strokeWidth={1.5} />
      <path d="M1.5 14.5h13" />
    </>
  ),
  region: dashed(<path d="M9 9v5l1.3-1.2 1 2.2.9-.4-1-2.1h1.8z" fill={B} stroke="none" />),
  image: (
    <>
      <rect x={1.5} y={2.5} width={13} height={11} fill={K} stroke="none" />
      <path d="M2.5 12.5 6.5 7l3 3.5 2-2 2.5 4z" fill="var(--color-casScreen)" stroke="none" />
      <circle cx={11} cy={5.5} r={1.3} fill="var(--color-casScreen)" stroke="none" />
    </>
  ),
  linedGrid: <path d="M1.5 1.5h13v13h-13zM1.5 4.75h13M1.5 8h13M1.5 11.25h13M4.75 1.5v13M8 1.5v13M11.25 1.5v13" stroke={B} />,
  // Graphs: View.
  graphing: cross,
  planeGeometry: (
    <>
      <path d="M2 13 6 5l6 8z" stroke={B} />
      {[dot(6, 5, B, 1.4), dot(12, 13, K, 1.2)]}
    </>
  ),
  graphing3d: (
    <>
      <path d="M8 1.8 13.8 4.8v6.4L8 14.2 2.2 11.2V4.8zM2.2 4.8 8 7.8l5.8-3M8 7.8v6.4" />
    </>
  ),
  analyticWindow: (
    <>
      <rect x={1.5} y={1.5} width={13} height={13} />
      <path d="M4 3.5v9h9" stroke={B} strokeWidth={1.6} />
    </>
  ),
  axes: (
    <>
      <path d="M3 1.5v12h11.5" />
      <path d="M1.5 3l1.5-1.5L4.5 3M13 12l1.5 1.5L13 15" />
    </>
  ),
  dotGrid: <>{[3, 6.3, 9.7, 13].flatMap((y) => [3, 6.3, 9.7, 13].map((x) => dot(x, y, B, 0.8)))}</>,
  entryLine: (
    <>
      <path d="M3 1.5v10M1.5 10h13" />
      <rect x={6} y={11.5} width={8.5} height={3} stroke={B} />
    </>
  ),
  axesEnds: (
    <>
      <path d="M3 4v10h10" />
      <T x={5} y={4} s={4.5}>10</T>
      <T x={13} y={12} s={4.5}>10</T>
    </>
  ),
  selectionGuides: (
    <>
      <path d="M14.5 4h-8L2.5 8l4 4h8z" stroke={B} />
      <T x={10} y={10.3} s={6} c={B}>1</T>
    </>
  ),
  // Graphs: Graph Entry/Edit and its equation templates.
  function: (
    <>
      {cross}
      <path d="M4 2c1 9 7 9 8 0" stroke={B} strokeWidth={1.5} />
    </>
  ),
  relation: (
    <>
      <path d="M3 1.5v13M1.5 13h13" />
      <path d="M3 3l11 9" stroke={B} />
      <path d="M6 4l2-2M9 6.5 12 3.5M12 9l2.5-2.5" />
    </>
  ),
  equationTemplates: (
    <>
      <circle cx={8} cy={8} r={5} stroke={B} strokeWidth={1.6} />
      {cross}
    </>
  ),
  parametric: (
    <>
      {cross}
      <path d="M5 13c-2-6 6-11 8-5" stroke={B} strokeWidth={1.5} />
      <path d="M12 6l1 2 1.5-1.5" stroke={B} />
    </>
  ),
  polar: <>{[0, 72, 144, 216, 288].map((a) => <circle key={a} cx={8 + 4 * Math.cos((a * Math.PI) / 180)} cy={8 + 4 * Math.sin((a * Math.PI) / 180)} r={1.8} stroke={B} />)}</>,
  scatter: (
    <>
      {axes}
      {scatterDots}
    </>
  ),
  sequence: (
    <>
      {axes}
      <path d="M5 11h3v-3h3v-3h3" stroke={B} />
      {[dot(5, 11, B), dot(8, 8, B), dot(11, 5, B)]}
    </>
  ),
  diffEq: (
    <>
      {axes}
      <rect x={7} y={3} width={6.5} height={6} stroke={B} />
      <path d="M8.5 6h3.5" stroke={B} />
    </>
  ),
  line: (
    <>
      {cross}
      <path d="M2.5 13.5 13.5 2.5" stroke={B} strokeWidth={1.5} />
    </>
  ),
  parabola: (
    <>
      {cross}
      <path d="M4 2c1 9 7 9 8 0" stroke={B} strokeWidth={1.5} />
    </>
  ),
  circle: (
    <>
      <circle cx={8} cy={8} r={6} />
      {dot(8, 8, B, 1.3)}
    </>
  ),
  ellipse: (
    <>
      {ellipse}
      {[dot(5, 8, B), dot(11, 8, B)]}
    </>
  ),
  hyperbola: (
    <>
      <path d="M2 2c4 3 4 9 0 12M14 2c-4 3-4 9 0 12" stroke={B} strokeWidth={1.5} />
      {cross}
    </>
  ),
  conic: (
    <>
      <ellipse cx={8} cy={8} rx={6.3} ry={3.8} stroke={B} strokeWidth={1.5} />
      {cross}
    </>
  ),
  // Window / Zoom.
  windowSettings: (
    <>
      <rect x={1.5} y={3.5} width={11} height={11} />
      <path d="M1.5 6.5h11" />
      <path d="M4 10.5l2.5 2.5L14 3" stroke={B} strokeWidth={1.8} />
    </>
  ),
  zoomBox: (
    <>
      <rect x={1.5} y={1.5} width={10} height={10} strokeDasharray="1.4 1.4" />
      {lens(9, 9, 2.6)}
    </>
  ),
  zoomIn: (
    <>
      {lens()}
      <path d="M4.5 6.5h4M6.5 4.5v4" stroke={B} strokeWidth={1.5} />
    </>
  ),
  zoomOut: (
    <>
      {lens()}
      <path d="M4.5 6.5h4" stroke={B} strokeWidth={1.5} />
    </>
  ),
  zoomStandard: zoomed(<path d="M9 2v2.5M9 11.5V14M2.5 8H5M13 8h1.5" stroke={B} />),
  zoomQuadrant: zoomed(<path d="M2 14.5h12.5" />),
  zoomUser: zoomed(<path d="M12 1.5l1 2 1-2" stroke={B} />),
  zoomTrig: zoomed(<path d="M10 1.5c1 2 2 2 3 0" stroke={B} />),
  zoomData: (
    <>
      <rect x={1.5} y={1.5} width={13} height={13} />
      {lens(8, 8, 3.2)}
      {[dot(4, 4, B), dot(12, 4, B)]}
    </>
  ),
  zoomFit: (
    <>
      <rect x={1.5} y={1.5} width={13} height={13} />
      <path d="M3 4c2 8 4 8 5 4s3-4 5 4" stroke={B} />
      <path d="M11 2.5l1.5 2 1.5-2" />
    </>
  ),
  zoomSquare: zoomed(<rect x={6.5} y={5.5} width={5} height={5} stroke={B} />),
  zoomDecimal: zoomed(<T x={5} y={5} s={4.5}>.1</T>),
  // Trace.
  graphTrace: (
    <>
      <path d="M2 14c2-13 8-13 10-3" stroke={B} />
      <path d="M7 3.5v11" strokeDasharray="1.4 1.4" />
      <path d="M5.5 14.5h3" />
    </>
  ),
  traceAll: (
    <>
      <path d="M2 13c3-10 6-10 9-2M2 6c4 2 7 6 12 6" stroke={B} />
      <path d="M8 2v12.5" strokeDasharray="1.4 1.4" />
    </>
  ),
  traceStep: <path d="M2 3l4 4M6 3 2 7M10 9l4 4M14 9l-4 4M8 4.5h5m-1.5-1.5L13 4.5 11.5 6M8 11.5H3m1.5-1.5L3 11.5 4.5 13" stroke={B} />,
  pathPlot: <path d="M2 4h12M2 8h12M2 12h12M5 2v12M9 2v12M13 2l-5 12" stroke={B} />,
  geometryTrace: (
    <>
      <circle cx={6} cy={10} r={4} />
      <circle cx={8} cy={8} r={4} />
      <circle cx={10} cy={6} r={4} stroke={B} />
    </>
  ),
  eraseGeometryTrace: (
    <>
      <circle cx={6} cy={10} r={4} strokeDasharray="1.2 1.2" />
      <circle cx={10} cy={6} r={4} />
    </>
  ),
  // Analyze Graph and Analyze Conics.
  zero: arch("zero"),
  minimum: arch("min"),
  maximum: arch("max"),
  inflection: arch("inf"),
  derivative: arch("dy/dx"),
  intersection: <path d="M2 4c4 2 8 6 12 9M2 13c4-2 8-6 12-9" stroke={B} strokeWidth={1.5} />,
  integral: (
    <>
      <path d="M2 4c3 0 6 5 12 7v3H2z" fill={B} fillOpacity={0.35} stroke="none" />
      <path d="M2 4c3 0 6 5 12 7M1.5 14h13" />
    </>
  ),
  boundedArea: (
    <>
      <path d="M2 3c4 2 8 7 12 10M2 13c4-2 8-7 12-10" stroke={B} />
      <path d="M2 3c3 3 3 7 0 10M14 3c-3 3-3 7 0 10" />
      <path d="M4 6v4M6 7v2M10 7v2M12 6v4" />
    </>
  ),
  analyzeConics: (
    <>
      <circle cx={8} cy={8} r={6} />
      {dot(8, 8, B, 1.4)}
    </>
  ),
  center: (
    <>
      <circle cx={8} cy={8} r={6} />
      {dot(8, 8, B, 1.4)}
    </>
  ),
  vertices: (
    <>
      {ellipse}
      {[dot(1.7, 8, B, 1.4), dot(14.3, 8, B, 1.4)]}
    </>
  ),
  foci: (
    <>
      {ellipse}
      {[dot(5, 8, B, 1.3), dot(11, 8, B, 1.3)]}
    </>
  ),
  axesOfSymmetry: (
    <>
      <path d="M3 2c0 8 10 8 10 0" />
      <path d="M8 1.5v13" stroke={B} />
    </>
  ),
  directrix: (
    <>
      <path d="M3 2c0 8 10 8 10 0" />
      <path d="M1.5 13h13" stroke={B} />
    </>
  ),
  asymptotes: (
    <>
      <path d="M2 2v12h12" />
      <path d="M4 3c0 7 3 9 10 9" stroke={B} />
    </>
  ),
  radius: (
    <>
      <circle cx={8} cy={8} r={6} />
      <path d="M8 8 12.2 3.8" stroke={B} strokeWidth={1.5} />
    </>
  ),
  eccentricity: <T y={11} s={7} c={B} i>e=</T>,
  latusRectum: (
    <>
      <path d="M3 2c0 8 10 8 10 0" />
      <path d="M3.5 6.5h9" stroke={B} />
    </>
  ),
  // Geometry tools.
  point: <rect x={6.5} y={6.5} width={3} height={3} fill={K} stroke="none" />,
  pointOn: (
    <>
      <path d="M1.5 11 14.5 6" stroke={B} />
      <rect x={6.5} y={7} width={3} height={3} fill={K} stroke="none" />
    </>
  ),
  pointByCoordinates: <T y={11} s={7}>( , )</T>,
  intersectionPoints: (
    <>
      <path d="M2 4c4 2 8 6 12 9M2 13c4-2 8-6 12-9" stroke={B} />
      <rect x={6.5} y={6.8} width={3} height={3} fill={K} stroke="none" />
    </>
  ),
  geoLine: <path d="M1.5 12 14.5 4" stroke={B} strokeWidth={1.5} />,
  segment: (
    <>
      <path d="M2.5 11.5 13.5 4.5" stroke={B} strokeWidth={1.5} />
      <rect x={1} y={10} width={3} height={3} fill={K} stroke="none" />
      <rect x={12} y={3} width={3} height={3} fill={K} stroke="none" />
    </>
  ),
  ray: (
    <>
      <path d="M2.5 11.5 14.5 4" stroke={B} strokeWidth={1.5} />
      <rect x={1} y={10} width={3} height={3} fill={K} stroke="none" />
    </>
  ),
  tangent: (
    <>
      <path d="M2 14c1-8 4-11 6-11s5 3 6 11" />
      <path d="M1.5 4h13" stroke={B} strokeWidth={1.5} />
    </>
  ),
  vector: (
    <>
      <path d="M2.5 12 13 5" stroke={B} strokeWidth={1.5} />
      <path d="M9.5 4.5 13.5 4.6 11.6 8.2z" fill={B} stroke="none" />
      <rect x={1} y={10.5} width={3} height={3} fill={K} stroke="none" />
    </>
  ),
  circleArc: <path d="M2 12A6.5 6.5 0 0 1 14 12" stroke={B} strokeWidth={1.5} />,
  triangle: <path d="M2 13.5 7 3l7 10.5z" stroke={B} />,
  rectangle: <path d="M2 5l9-3 3 9-9 3z" stroke={B} />,
  polygon: <path d="M2 4l4 1 3-3 5 4-2 8H4z" stroke={B} />,
  regularPolygon: <path d="M8 1.5 14.2 6l-2.4 7.3H4.2L1.8 6z" stroke={B} />,
  geoEllipse: <ellipse cx={8} cy={8} rx={6.3} ry={3.8} stroke={B} />,
  geoParabola: (
    <>
      <path d="M13 2C3 2 3 14 13 14" stroke={B} />
      <path d="M14.5 2v12" />
    </>
  ),
  geoHyperbola: <path d="M2 2c4 3 4 9 0 12M14 2c-4 3-4 9 0 12" stroke={B} />,
  conicFivePoints: <ellipse cx={8} cy={8} rx={6.3} ry={4.5} stroke={B} strokeDasharray="3 1.5" />,
  length: (
    <>
      <path d="M1.5 11.5 11.5 1.5l3 3-10 10z" stroke={B} />
      <path d="M4 9l1.3 1.3M6 7l1.8 1.8M8 5l1.3 1.3M10 3l1.8 1.8" />
    </>
  ),
  area: (
    <>
      <T x={6} y={13} s={8}>cm</T>
      <T x={13.5} y={7} s={5}>2</T>
    </>
  ),
  slope: (
    <>
      <path d="M2 13 14 3" stroke={B} />
      <path d="M5 10.5h6V5.5" strokeDasharray="1.2 1.2" />
    </>
  ),
  angle: (
    <>
      <path d="M14 13.5H2L10 3" />
      <path d="M7 13.5A5 5 0 0 0 5.2 9.6" stroke={B} />
    </>
  ),
  directedAngle: (
    <>
      <path d="M14 13.5H2L10 3" />
      <path d="M7 13.5A5 5 0 0 0 5.2 9.6" stroke={B} />
      <path d="M4.2 10.2l1-.6.4 1.1" stroke={B} />
    </>
  ),
  perpendicular: (
    <>
      <path d="M1.5 13.5h13M8 13.5V2" />
      {dot(8, 3, B, 1.4)}
      <path d="M8 11h2.5v2.5" stroke={B} />
    </>
  ),
  parallel: (
    <>
      <path d="M1.5 9 14.5 4" />
      <path d="M1.5 13 14.5 8" stroke={B} />
      {dot(6, 11.3, B, 1.3)}
    </>
  ),
  perpendicularBisector: (
    <>
      <path d="M2 8h12" />
      <path d="M8 2v12" stroke={B} />
      {[dot(2, 8, K, 1.3), dot(14, 8, K, 1.3)]}
    </>
  ),
  angleBisector: (
    <>
      <path d="M14 13.5H2L10 3" />
      <path d="M2 13.5 14 7" stroke={B} />
    </>
  ),
  midpoint: (
    <>
      <path d="M2 11 14 5" strokeDasharray="1.2 1.4" />
      {[dot(2, 11), dot(14, 5)]}
      <rect x={6.5} y={6.5} width={3} height={3} fill={B} stroke="none" />
    </>
  ),
  locus: (
    <>
      <path d="M2 3c1 9 11 9 12 0" stroke={B} />
      <path d="M3 13l4-6M7 13l3-6M11 13l1-4" />
    </>
  ),
  compass: (
    <>
      <circle cx={9} cy={9} r={5} stroke={B} />
      {dot(9, 9, B, 1.2)}
      <path d="M2 2l4 4" />
    </>
  ),
  measurementTransfer: (
    <>
      <T x={5} y={6} s={5}>2.0</T>
      <path d="M2 13 14 7" stroke={B} />
      <path d="M8 8l2-1" />
    </>
  ),
  symmetry: (
    <>
      {[dot(2.5, 12.5), dot(5, 10.5)]}
      {dot(8, 8, B, 1.4)}
      {[dot(11, 5.5), dot(13.5, 3.5)]}
    </>
  ),
  reflection: (
    <>
      <path d="M8 1.5v13" stroke={B} />
      <rect x={2.5} y={6.5} width={3} height={3} fill={K} stroke="none" />
      <rect x={10.5} y={6.5} width={3} height={3} fill={B} stroke="none" />
    </>
  ),
  translation: pointsArrow(<path d="M9 7 14 3.5m-3 0h3v3" stroke={B} strokeWidth={1.4} />),
  rotation: (
    <>
      {[dot(3, 13), dot(8, 13, K, 1.3)]}
      <path d="M13 12A5 5 0 0 0 5 6" strokeDasharray="1.2 1.4" />
      <rect x={3.5} y={4} width={3} height={3} fill={B} stroke="none" />
    </>
  ),
  dilation: (
    <>
      {dot(2.5, 13)}
      <path d="M2.5 13 13 3" strokeDasharray="1.2 1.4" />
      <rect x={5.5} y={8.5} width={2.5} height={2.5} fill={K} stroke="none" />
      <rect x={10} y={2} width={4.5} height={4.5} fill={B} stroke="none" />
    </>
  ),
  hideScale: (
    <>
      <path d="M2 3.5h12M2 2v3M14 2v3" />
      <T y={13} s={6} c={B}>1cm</T>
    </>
  ),
  // Data & Statistics.
  dotPlot: <>{[[3, 13], [3, 10], [3, 7], [6, 13], [6, 10], [9, 13], [12, 13], [12, 10], [12, 7], [12, 4]].map(([x, y]) => dot(x!, y!, B, 1))}</>,
  boxPlot: (
    <>
      <path d="M1.5 8h3M11.5 8h3M1.5 6v4M14.5 6v4" />
      <rect x={4.5} y={4.5} width={7} height={7} stroke={B} />
      <path d="M8 4.5v7" stroke={B} />
    </>
  ),
  histogram: <path d="M2 14.5V8h3V4h3v5h3v-3h3v8.5z" fill={B} stroke="none" />,
  normalProbability: (
    <>
      {axes}
      <path d="M4 13 14 3" strokeDasharray="1.2 1.4" />
      {[dot(5, 11, B), dot(8, 8.5, B), dot(10.5, 5, B), dot(13, 3.5, B)]}
    </>
  ),
  xyLine: (
    <>
      {axes}
      <path d="M4 11l3-5 3 3 4-6" stroke={B} />
    </>
  ),
  dotChart: <>{[[3, 3], [3, 6.5], [3, 10], [3, 13.5], [7, 3], [7, 6.5], [11, 3], [11, 10], [11, 13.5]].map(([x, y]) => dot(x!, y!, B, 1.1))}</>,
  barChart: <path d="M2 2.5h9v2.5H2zM2 6.75h12v2.5H2zM2 11h6v2.5H2z" fill={B} stroke="none" />,
  pieChart: (
    <>
      <circle cx={8} cy={8} r={6.5} fill={K} stroke="none" />
      <path d="M8 8V1.5A6.5 6.5 0 0 1 14.5 8z" fill={B} stroke="none" />
    </>
  ),
  connect: <path d="M2 13l4-6 4 3 4-8" stroke={B} strokeWidth={1.5} />,
  histogramProperties: <path d="M2 14.5V8h3V4h3v5h3v-3h3v8.5z" fill={B} stroke="none" />,
  extendWhiskers: (
    <>
      <path d="M1 8h4M11 8h4M1 6v4M15 6v4" stroke={B} />
      <rect x={5} y={4.5} width={6} height={7} />
    </>
  ),
  showAllLabels: (
    <>
      {eye}
      {[dot(3, 13.5), dot(13, 13.5), dot(8, 14.5)]}
    </>
  ),
  addVariable: (
    <>
      {axes}
      {[dot(5, 10.5, B), dot(8, 10.5, B), dot(11, 10.5, B)]}
      <path d="M10 2v5M7.5 4.5h5" stroke={B} strokeWidth={1.5} />
    </>
  ),
  addSummaryList: (
    <>
      <rect x={4} y={3} width={10} height={10} />
      <path d="M4 6.5h10M4 9.8h10M7.5 3v10" />
      <path d="M2 2v12.5h12.5" />
    </>
  ),
  removeVariable: (
    <>
      {axes}
      {[dot(5, 10.5, B), dot(8, 10.5, B), dot(11, 10.5, B)]}
      <path d="M7.5 4.5h5" stroke={B} strokeWidth={1.5} />
    </>
  ),
  forceNumeric: <T y={11} s={6.5} c={B}>1.2</T>,
  splitCategories: (
    <>
      {axes}
      <path d="M8.5 1.5v12" strokeDasharray="1.2 1.4" stroke={B} />
    </>
  ),
  remove: xMark,
  hideText: eye,
  insertText: abI,
  selectAllPoints: dashed(<>{[dot(5, 5), dot(8, 8), dot(11, 5), dot(5, 11), dot(11, 11)]}</>),
  selectImage: (
    <>
      <rect x={1.5} y={2.5} width={13} height={11} fill={K} stroke="none" />
      <path d="M2.5 12.5 6.5 7l3 3.5 2-2 2.5 4z" fill="var(--color-casScreen)" stroke="none" />
    </>
  ),
  sort: (
    <>
      <rect x={5} y={1.5} width={9} height={10} />
      <path d="M2 4.5v10h9" />
    </>
  ),
  movableLine: <path d="M2 14 14 2" stroke={B} strokeWidth={1.6} />,
  lockIntercept: lock(false),
  plotFunction: <path d="M3 2c0 14 10 14 10 0" stroke={B} strokeWidth={1.5} />,
  shadeUnder: (
    <>
      <path d="M1.5 14C5 14 5 3 8 3s3 11 6.5 11z" fill={B} fillOpacity={0.35} stroke={B} />
      <path d="M6 14V7M10 14V7" />
    </>
  ),
  regression: (
    <>
      {axes}
      <path d="M4 12 13 3" stroke={B} />
      {[dot(6, 8), dot(9, 8.5), dot(11, 4.5), dot(7.5, 11)]}
      <path d="M12 9.5l2 1-1 2" stroke={B} />
    </>
  ),
  residuals: (
    <>
      {axes}
      <path d="M4 12 13 3" stroke={B} />
      <path d="M6 10v-3M9.5 6.5v3M12 4V1.5" strokeDasharray="1 1" />
    </>
  ),
  plotValue: (
    <>
      <path d="M8 13V5" stroke={B} />
      <T x={8} y={5} s={6} f="serif">x̄</T>
      <path d="M2 13.5h12" />
    </>
  ),
  normalPdf: (
    <>
      <path d="M1.5 14C5 14 5 3 8 3s3 11 6.5 11" />
      <path d="M4.5 14v-3h2v3M7 14V4h2v10M9.5 14v-3h2v3" fill={B} stroke="none" />
    </>
  ),
  dataWindowSettings: (
    <>
      <rect x={1.5} y={3.5} width={11} height={11} />
      <path d="M1.5 6.5h11" />
      <path d="M4 10.5l2.5 2.5L14 3" stroke={B} strokeWidth={1.8} />
    </>
  ),
  // Notes.
  evaluate: <T y={10.5} s={5.5}>1+1=</T>,
  approximate: <T y={12} s={12} c={B}>≈</T>,
  evaluateReplace: <path d="M3 6a5 5 0 0 1 9.5-1.5M12.5 2v2.8H9.8M13 10a5 5 0 0 1-9.5 1.5M3.5 14v-2.8h2.7" stroke={B} strokeWidth={1.4} />,
  deactivate: (
    <>
      <rect x={1.5} y={6} width={4} height={4} stroke={B} />
      <path d="M6 8h3" />
      <rect x={10} y={6} width={4} height={4} fill={K} stroke="none" opacity={0.5} />
    </>
  ),
  deactivateAll: (
    <>
      <rect x={1.5} y={2.5} width={4} height={4} stroke={B} />
      <rect x={1.5} y={9.5} width={4} height={4} stroke={B} />
      <rect x={10} y={2.5} width={4} height={4} fill={K} stroke="none" opacity={0.5} />
      <rect x={10} y={9.5} width={4} height={4} fill={K} stroke="none" opacity={0.5} />
      <path d="M6.5 4.5h2.5M6.5 11.5h2.5" />
    </>
  ),
  activate: (
    <>
      <rect x={1.5} y={6} width={4} height={4} fill={K} stroke="none" opacity={0.5} />
      <path d="M6 8h3" />
      <rect x={10} y={6} width={4} height={4} stroke={B} />
    </>
  ),
  activateAll: (
    <>
      <rect x={1.5} y={2.5} width={4} height={4} fill={K} stroke="none" opacity={0.5} />
      <rect x={1.5} y={9.5} width={4} height={4} fill={K} stroke="none" opacity={0.5} />
      <rect x={10} y={2.5} width={4} height={4} stroke={B} />
      <rect x={10} y={9.5} width={4} height={4} stroke={B} />
      <path d="M6.5 4.5h2.5M6.5 11.5h2.5" />
    </>
  ),
  questionAnswer: dashed(<T y={12} s={10} c={B} w={700}>?</T>),
  proof: dashed(<T y={11.5} s={8} c={B} i>//</T>),
  defaultTemplate: dashed(),
  mathBox: dashed(<path d="M5 8h6M6.5 4.5h3M6.5 11.5h3" stroke={B} />),
  chemBox: dashed(<T y={11} s={6.5} c={B}>H₂</T>),
  comment: <path d="M2 3h12v8H7l-3.5 3V11H2z" stroke={B} />,
  mathBoxAttributes: (
    <>
      <rect x={1.5} y={3.5} width={11} height={11} />
      <path d="M4 8.5l3 3L14 2.5" stroke={B} strokeWidth={1.8} />
    </>
  ),
  warning: (
    <>
      <path d="M8 1.8 14.8 14H1.2z" />
      <path d="M8 6v4" strokeWidth={1.5} />
      {dot(8, 12, K, 0.8)}
    </>
  ),
  error: (
    <>
      <circle cx={8} cy={8} r={6.3} />
      <path d="M5.3 5.3l5.4 5.4M10.7 5.3l-5.4 5.4" />
    </>
  ),
};

/**
 * Every icon once, as symbols in a hidden sprite the open menu carries, so
 * a row holds only a reference: the pictures' letters ("a+b") aren't part
 * of the row's text, which screen readers and tests read.
 */
export const GlyphSprite = memo(function GlyphSprite() {
  return (
    <svg aria-hidden style={{ display: "none" }}>
      {Object.entries(GLYPHS).map(([name, g]) => (
        <symbol key={name} id={`mg-${name}`} viewBox="0 0 16 16">
          <g fill="none" stroke={K} strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round">
            {g}
          </g>
        </symbol>
      ))}
    </svg>
  );
});

/** One menu item's icon, from the sprite. */
export function MenuGlyph({ name, className }: { name: string; className?: string }) {
  if (!(name in GLYPHS)) return null;
  return (
    <svg aria-hidden viewBox="0 0 16 16" className={className}>
      <use href={`#mg-${name}`} />
    </svg>
  );
}

export const hasGlyph = (name: string) => name in GLYPHS;

/** Which icon a label gets wherever the handheld draws one. */
const BY_LABEL: Record<string, string> = {
  Actions: "actions",
  Number: "number",
  Algebra: "algebra",
  Calculus: "calculus",
  Probability: "probability",
  Statistics: "statistics",
  "Matrix & Vector": "matrix",
  Finance: "finance",
  "Functions & Programs": "functions",
  View: "graphsView",
  "Graph Entry/Edit": "graphEntry",
  "Window / Zoom": "windowZoom",
  "Window/Zoom": "windowZoom",
  Trace: "trace",
  "Analyze Graph": "analyzeGraph",
  Table: "table",
  Geometry: "geometry",
  "Settings...": "settings",
  "Settings & Status": "settings",
  "Points & Lines": "pointsLines",
  Shapes: "shapes",
  Measurement: "measurement",
  Construction: "construction",
  Transformation: "transformation",
  Insert: "insert",
  Data: "listsData",
  "Plot Type": "plotType",
  "Plot Properties": "listPage",
  Analyze: "analyzeData",
  Templates: "templates",
  Format: "format",
  "Math Box Options": "listPage",
  Calculations: "calculations",
  "Check Syntax & Store": "checkSyntax",
  "Define Variables": "defineVars",
  Control: "control",
  Transfers: "transfers",
  "I/O": "io",
  Mode: "mode",
  Hub: "hub",
  Draw: "draw",
  Run: "run",
  "Built-ins": "control",
  Math: "math",
  Random: "probability",
  "TI PlotLib": "plotlib",
  "TI Hub": "tiHub",
  "TI Rover": "rover",
  "More Modules": "modules",
  "TI Draw": "modules",
  File: "file",
  "Page Layout": "pageLayout",
  "Refresh Libraries": "refresh",
  "Login...": "login",
  "Press-to-Test": "pressToTest",
  "New Folder": "newFolder",
  Rename: "rename",
  "Save As...": "saveAs",
  Open: "open",
  Expand: "expand",
  Collapse: "expand",
  Close: "close",
  Send: "send",
  "Expand All": "expandAll",
  "Collapse All": "collapseAll",
  "Send OS": "sendOS",
  "Delete All": "trash",
  "Upload...": "upload",
  Download: "download",
  "Export All (zip)": "download",
  "Back Up Everything (zip)": "saveAs",
  Problem: "problem",
  // Graphs and Geometry.
  Pointer: "pointer",
  Select: "select",
  "Hide/Show": "hideShow",
  Attributes: "attributes",
  "Set Conditions": "setConditions",
  "Delete all": "trash",
  Text: "text",
  "Coordinates and Equations": "coordinates",
  Calculate: "calculate",
  Redefine: "redefine",
  "Insert Slider": "insertSlider",
  MathDraw: "mathDraw",
  Region: "region",
  Image: "image",
  Grid: "linedGrid",
  Graphing: "graphing",
  "Plane Geometry": "planeGeometry",
  "3D Graphing": "graphing3d",
  "Hide Analytic Window": "analyticWindow",
  "Show Analytic Window": "analyticWindow",
  "Hide Axes": "axes",
  "Show Axes": "axes",
  "No Grid": "axes",
  "Dot Grid": "dotGrid",
  "Lined Grid": "linedGrid",
  "Show Entry Line": "entryLine",
  "Hide Entry Line": "entryLine",
  "Hide Axes End Values": "axesEnds",
  "Show Axes End Values": "axesEnds",
  "Hide Object Selection Guides": "selectionGuides",
  "Show Object Selection Guides": "selectionGuides",
  "Hide Scale": "hideScale",
  "Show Scale": "hideScale",
  Function: "function",
  Relation: "relation",
  "Equation Templates": "equationTemplates",
  Parametric: "parametric",
  Polar: "polar",
  "Scatter Plot": "scatter",
  Sequence: "sequence",
  "Diff Eq": "diffEq",
  Line: "line",
  Parabola: "parabola",
  Circle: "circle",
  Ellipse: "ellipse",
  Hyperbola: "hyperbola",
  Conic: "conic",
  "Window Settings...": "windowSettings",
  "Zoom – Box": "zoomBox",
  "Zoom – In": "zoomIn",
  "Zoom – Out": "zoomOut",
  "Zoom – Standard": "zoomStandard",
  "Zoom – Quadrant 1": "zoomQuadrant",
  "Zoom – User": "zoomUser",
  "Zoom – Trig": "zoomTrig",
  "Zoom – Data": "zoomData",
  "Zoom – Fit": "zoomFit",
  "Zoom – Square": "zoomSquare",
  "Zoom – Decimal": "zoomDecimal",
  "Graph Trace": "graphTrace",
  "Trace All": "traceAll",
  "Trace Step...": "traceStep",
  "Path Plot": "pathPlot",
  "Path Setup...": "traceStep",
  "Geometry Trace": "geometryTrace",
  "Erase Geometry Trace": "eraseGeometryTrace",
  Zero: "zero",
  Minimum: "minimum",
  Maximum: "maximum",
  Intersection: "intersection",
  Inflection: "inflection",
  "dy/dx": "derivative",
  Integral: "integral",
  "Bounded Area": "boundedArea",
  "Analyze Conics": "analyzeConics",
  Center: "center",
  Vertices: "vertices",
  Foci: "foci",
  "Axes of Symmetry": "axesOfSymmetry",
  Directrix: "directrix",
  Asymptotes: "asymptotes",
  Radius: "radius",
  Eccentricity: "eccentricity",
  "Latus Rectum": "latusRectum",
  Point: "point",
  "Point On": "pointOn",
  "Point by Coordinates": "pointByCoordinates",
  "Intersection Point(s)": "intersectionPoints",
  Segment: "segment",
  Ray: "ray",
  Tangent: "tangent",
  Vector: "vector",
  "Circle arc": "circleArc",
  Triangle: "triangle",
  Rectangle: "rectangle",
  Polygon: "polygon",
  "Regular Polygon": "regularPolygon",
  "Conic by Five Points": "conicFivePoints",
  Length: "length",
  Area: "area",
  Slope: "slope",
  Angle: "angle",
  "Directed Angle": "directedAngle",
  Perpendicular: "perpendicular",
  Parallel: "parallel",
  "Perpendicular Bisector": "perpendicularBisector",
  "Angle Bisector": "angleBisector",
  Midpoint: "midpoint",
  Locus: "locus",
  Compass: "compass",
  "Measurement transfer": "measurementTransfer",
  Symmetry: "symmetry",
  Reflection: "reflection",
  Translation: "translation",
  Rotation: "rotation",
  Dilation: "dilation",
  // Data & Statistics.
  "Dot Plot": "dotPlot",
  "Box Plot": "boxPlot",
  Histogram: "histogram",
  "Normal Probability Plot": "normalProbability",
  "XY Line Plot": "xyLine",
  "Dot Chart": "dotChart",
  "Bar Chart": "barChart",
  "Pie Chart": "pieChart",
  "Connect Data Points": "connect",
  "Histogram Properties": "histogramProperties",
  "Extend Box Plot Whiskers": "extendWhiskers",
  "Show All Labels": "showAllLabels",
  "Add X Variable": "addVariable",
  "Add X Summary List": "addSummaryList",
  "Remove X Variable": "removeVariable",
  "Add Y Variable": "addVariable",
  "Add Y Summary List": "addSummaryList",
  "Remove Y Variable": "removeVariable",
  "Force Numeric X": "forceNumeric",
  "Force Numeric Y": "forceNumeric",
  "Force Categorical X": "forceNumeric",
  "Force Categorical Y": "forceNumeric",
  "Split Categories by Variable": "splitCategories",
  "Remove Split Variable": "splitCategories",
  "Clear All": "remove",
  Remove: "remove",
  "Hide Text": "hideText",
  "Show Text": "hideText",
  "Insert Text": "insertText",
  "Select All Points": "selectAllPoints",
  "Select Image": "selectImage",
  Sort: "sort",
  "Add Movable Line": "movableLine",
  "Lock Intercept at Zero": "lockIntercept",
  "Plot Function...": "plotFunction",
  "Plot Function": "plotFunction",
  "Shade Under Function": "shadeUnder",
  Regression: "regression",
  Residuals: "residuals",
  "Plot Value...": "plotValue",
  "Plot Value": "plotValue",
  "Show Normal PDF": "normalPdf",
  // Notes.
  Evaluate: "evaluate",
  Approximate: "approximate",
  "Evaluate & Replace": "evaluateReplace",
  Deactivate: "deactivate",
  "Deactivate All": "deactivateAll",
  Activate: "activate",
  "Activate All": "activateAll",
  "Q&A": "questionAnswer",
  Proof: "proof",
  Default: "defaultTemplate",
  "Hide Answer (Q&A)": "hideShow",
  "Show Answer (Q&A)": "hideShow",
  "Math Box": "mathBox",
  "Chem Box": "chemBox",
  Shape: "shapes",
  Comment: "comment",
  Slider: "insertSlider",
  "Math Box Attributes...": "mathBoxAttributes",
  "Show Warning Info...": "warning",
  "Show Error...": "error",
};

/**
 * Where an app's menu has icons, as the handheld draws them: `depth` levels
 * deep (1, the top level only), skipping the lists under the labels in
 * `bare` and using `own` for a label whose picture differs in this menu.
 */
export type IconPlan = { depth: number; bare?: string[]; own?: Record<string, string> };

export const ICON_PLANS = {
  calculator: { depth: 1 },
  lists: { depth: 1 },
  program: { depth: 1 },
  python: { depth: 1, own: { Edit: "pyEdit" } },
  graphs: { depth: 4, bare: ["Table", "Sequence"], own: { Line: "line", Circle: "circle", Ellipse: "ellipse", Hyperbola: "hyperbola", Parabola: "parabola" } },
  geometry: { depth: 3, own: { Line: "geoLine", Circle: "circle", Ellipse: "geoEllipse", Parabola: "geoParabola", Hyperbola: "geoHyperbola" } },
  datastats: { depth: 2, own: { "Window Settings...": "dataWindowSettings" } },
  notes: { depth: 2, bare: ["Format", "Calculations"] },
  doc: { depth: 1, own: { Edit: "pencil", View: "docView" } },
  browse: { depth: 1 },
} satisfies Record<string, IconPlan>;

/** The menu with each item's `glyph` set where the plan gives it one. */
export function withIcons(menu: Menu, plan: IconPlan, depth = 1): Menu {
  return menu.map((item) => {
    // A ticked item ("✓ Connect Data Points") has the same picture as unticked.
    const label = item.label.replace(/^✓ /, "");
    const name = depth <= plan.depth ? (plan.own?.[label] ?? BY_LABEL[label] ?? changingGlyph(label)) : undefined;
    const items = item.items && depth < plan.depth && !plan.bare?.includes(item.label) ? withIcons(item.items, plan, depth + 1) : item.items;
    return name || items !== item.items ? { ...item, ...(name && { glyph: name }), items } : item;
  });
}

/** Labels that change with the page: Layout 1–8, and Data's Remove named for what it takes away ("Hide Linear (mx+b)"). */
const changingGlyph = (label: string) =>
  /^Layout [1-8]$/.test(label) ? `layout${label.slice(7)}` : /^Hide .+\)$|^Remove Movable Line$/.test(label) ? "remove" : undefined;
