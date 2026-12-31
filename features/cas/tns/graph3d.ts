// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * 3D Graphing in the handheld's TI.GeoGrapher card, both ways: a Graphs
 * page's surfaces (z1 …), parametric surfaces (xp1, yp1, zp1 …), their looks
 * and how the view is turned (graphs/view3d.ts), written for
 * geographer-write.ts and read for geographer.ts.
 *
 * What the card holds (checked on a real CX II CAS, which opens these files):
 *   - The figure's mode is 3 while the page shows 3D Graphing. Its 2D graphs
 *     are in the same card, and come back with View ▸ Graphing.
 *   - axes_3d: the ranges, scales (xtmo 1 with a typed xsca), Aspect Ratio and
 *     the View toggles: asho the axes, asbx the box, aslg the legend, aalh 1
 *     with the box's end values hidden, prsp 1 for Orthographic View.
 *   - camera3d: the eye. hang and vang are eye θ and eye φ in radians, dist its
 *     distance, lns where that puts it and lok back from there. Shrink Box and
 *     Magnify Box change dist.
 *   - ztrace3d: z Trace's height, and Trace Setup.
 *   - A surface is an expression in x and y, the graph3d drawn from it (its
 *     look with it) and the label shown when it's pointed at; a parametric one
 *     is three expressions in t and u, joined, and a graph3dp with their ranges.
 *     Set Conditions' Show When is the graph's lhf, as typed, and its Mesh, Top and
 *     Bottom Color dlc, dfc and dbc. The handheld asks them once, not at each
 *     point, and so does graph3d.tsx. One that's hidden has no Show When there.
 */
import { defaultFill, EYE, LOOK, RANGE3D, refused3d, resolve3d, tickStep, TRACE, type Look3D, type View3D } from "../graphs/view3d";
import { PALETTE } from "../lists/lists-menu";
import type { GraphsPage } from "../state/document";
import type { RawObj } from "./geographer";
import { ggColour, ggNum, tiExpression, type GgObjects, type UnwrittenKind } from "./geographer-write";
import type { SymVar } from "./sym";
import { fromTiChars } from "./ti-text";

/** Whether a page has anything of 3D Graphing's to write. */
export const has3d = (p: GraphsPage) => Boolean(p.view === "3d" || p.surfaces?.length || p.psurfaces?.length || p.view3d);

/** The palette's colours that are a shade off on the handheld (read off a real CX II CAS, swatch by swatch). */
const SHADES: Record<string, string> = { "#993300": "#9b3300", "#3399ff": "#1e90ff", "#808080": "#888888", "#555555": "#575555" };
/** A colour as the handheld's own, and the palette's back from one read from a file. */
export const shaded = (hex: string) => SHADES[hex.toLowerCase()] ?? hex;
export const unshaded = (hex: string) => Object.keys(SHADES).find((k) => SHADES[k] === hex) ?? hex;
const colour = (hex: string) => ggColour(shaded(hex));
/** The palette's nearest colour: a wire in any other is drawn black there. */
const swatch = (hex: string) => {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const off = (h: string) => rgb(h).reduce((t, v, i) => t + (v - rgb(hex)[i]!) ** 2, 0);
  return PALETTE.map(([, h]) => h).reduce((a, b) => (off(b) < off(a) ? b : a), "#000000");
};
/** z Trace's own light blue, as the handheld writes it. */
const TRACE_FILL = 2003455;

/**
 * The surfaces in the file that the handheld draws nothing for: those with a
 * condition or a function it doesn't take in their definition (view3d.ts's
 * refused3d), as a document made before Axiom refused them may hold. `functions`: the problem's own.
 */
export function unwritten3d(p: GraphsPage, functions?: ReadonlyMap<string, { body: string; given?: true }>): UnwrittenKind[] {
  const all = [...(p.surfaces ?? []).map((s) => [s.text]), ...(p.psurfaces ?? []).map((s) => s.texts)];
  return all.flatMap((texts): UnwrittenKind[] => (texts.some((t) => refused3d(t, functions)) ? ["surface"] : []));
}

const rad = (d: number) => (d * Math.PI) / 180;
const STYLE = { surface: 1, wire: 2 } as const;
const VARY = { height: 1, steepness: 2 } as const;

/** The page's 3D view and surfaces, after its axes. */
export function objects3d(objs: GgObjects, p: GraphsPage): void {
  if (!has3d(p)) return;
  const v = resolve3d(p.view3d);
  const on = (b: boolean) => (b ? 1 : 0);
  const [x0, x1, y0, y1, z0, z1] = v.range;
  const scale = (i: number, lo: number, hi: number) => {
    const typed = Number(v.scale[i]);
    return typed > 0 ? { value: typed, typed: 1 } : { value: tickStep("Auto", lo, hi), typed: 0 };
  };
  const scales = [scale(0, x0, x1), scale(1, y0, y1), scale(2, z0, z1)];
  const each = (name: (axis: string) => string, value: (i: number) => string | number) => ["x", "y", "z"].map((a, i): [string, string | number] => [name(a), value(i)]);
  objs.add("axes_3d", "axes3d", [], [
    ...["xmin", "xmax", "ymin", "ymax", "zmin", "zmax"].map((k, i): [string, string] => [k, ggNum(v.range[i]!)]),
    ...each((a) => `${a}sca`, (i) => ggNum(scales[i]!.value)),
    ...each((a) => `${a}tmo`, (i) => scales[i]!.typed),
    ["alco", 65536],
    ["afco", 16776959],
    ["asho", on(v.axes)],
    ["asbx", on(v.box)],
    ["aslg", on(v.legend)],
    ["aahd", 0],
    ["arst", 0],
    ["aalh", on(!v.ends)],
    ["atlh", 0],
    ["prsp", on(!v.perspective)],
    ...["xmns", "xmxs", "ymns", "ymxs", "zmns", "zmxs"].map((k): [string, number] => [k, on(v.ends)]),
    ...each((a) => `${a}tcs`, () => 1),
    ...each((a) => `${a}als`, () => 1),
    ...each((a) => `${a}bls`, () => 1),
    ...each((a) => `${a}lls`, () => on(v.legend)),
    ...each((a) => `${a}asp`, (i) => ggNum(v.aspect[i]!)),
    ["lbl", ""],
    ["stat", 0],
  ]);
  const [theta, up] = [rad(v.theta), rad(180 - v.phi)];
  const eye = [Math.sin(theta) * Math.cos(up), Math.sin(up), Math.cos(theta) * Math.cos(up)].map((c) => c * v.dist);
  objs.add("camera3d", ["camera3d_e", "<gg:cidx>0</gg:cidx>"], [], [
    ["hang", ggNum(theta)],
    ["vang", ggNum(rad(v.phi))],
    ["dist", ggNum(v.dist)],
    ...each((a) => `lns${a}`, (i) => ggNum(eye[i]!)),
    ...each((a) => `lok${a}`, (i) => ggNum(-eye[i]!)),
    ...each((a) => `up${a}`, (i) => (i === 1 ? ggNum(-1) : 0)),
    ["lbl", ""],
    ["stat", 16],
  ]);
  const plane = v.trace.colour === TRACE.colour ? TRACE_FILL : colour(v.trace.colour);
  objs.add("ztrace3d", "ztrace3d_e", [], [
    ["zpos", ggNum(v.traceZ)],
    ["alco", 65536],
    ["afco", plane],
    ["abco", plane],
    ["adcp", v.trace.steps],
    ["atns", v.trace.transparency],
    ["ashd", 0],
    ["adft", 1],
    ["arex", v.trace.res],
    ["arey", v.trace.res],
    ["asho", 0],
    ["lbl", ""],
    ["stat", 16],
  ]);

  const expression = (text: string, prms: string, lbl: string) =>
    objs.add("expression", "r_expr", [], [
      ["expr", text],
      ["prms", prms],
      ["xtpe", 0],
      ["acol", 65536],
      ["relv", text],
      ["lbl", lbl],
      ["stat", 8208],
    ]);
  const look = (l: Look3D | undefined, fill: string, res: [string, string], hidden?: boolean): [string, string | number][] => {
    const top = l?.fill ?? fill;
    return [
      ["alco", colour(l?.line ?? LOOK.line)],
      ["afco", colour(top)],
      ["abco", colour(l?.bottom ?? top)],
      ["atns", l?.transparency ?? LOOK.transparency],
      ["ashd", l?.shading ?? LOOK.shading],
      ["acmo", l?.vary ? VARY[l.vary] : 0],
      ["adft", l?.style ? STYLE[l.style] : 0],
      [res[0], l?.xres ?? LOOK.xres],
      [res[1], l?.yres ?? LOOK.yres],
      ["alas", 2],
      ["asho", hidden ? 0 : 1],
      ["lbl", ""],
      ["stat", 0],
      ...(l?.when || l?.by ? ([["lhf", hidden ? "" : l.when?.text], ["dlc", l.by?.line?.text], ["dfc", l.by?.fill?.text], ["dbc", l.by?.bottom?.text]] as const).map(([k, t]): [string, string] => [k, t ? tiExpression(t) : ""]) : []),
    ];
  };
  /**
   * A surface's definition, which the handheld shows when it's pointed at. Its atco is the colour the
   * wire is drawn in, whatever the graph's alco says; stat 16 is its Hide Label.
   */
  const label = (how: string, graph: number, text: string, l: Look3D | undefined) =>
    objs.add("label", [how, "<gg:t>0</gg:t><gg:dx>0</gg:dx><gg:dy>0</gg:dy>"], [graph], [
      ["chrs", `1 1 3 0 0 0 ${text}\n`],
      ["deta", 1],
      ["atta", 1],
      ["x", 0],
      ["y", 0],
      ["w", 0],
      ["h", 0],
      ["atco", colour(swatch(l?.line ?? LOOK.line))],
      ["afon", 0],
      ["asho", 1],
      ["ldis", 1],
      ["lbl", ""],
      ["stat", l?.noLabel ? 16 : 0],
    ]);
  for (const s of [...(p.surfaces ?? [])].sort((a, b) => a.n - b.n)) {
    const text = tiExpression(s.text);
    const graph = objs.add("graph3d", "graph3d_e", [expression(text, "x,y", `z${s.n}`)], look(s.look, defaultFill(`z${s.n}`), ["arex", "arey"], s.hidden));
    label("lbl_g3d", graph, `z${s.n}(x,y)=${text}`, s.look);
  }
  for (const s of [...(p.psurfaces ?? [])].sort((a, b) => a.n - b.n)) {
    const names = [`xp${s.n}`, `yp${s.n}`, `zp${s.n}`];
    const texts = names.map((_, i) => tiExpression(s.texts[i] ?? "0"));
    const three = objs.add("systexpression", "r_systexpr", texts.map((t, i) => expression(t, "t,u", names[i]!)), [["lbl", ""], ["stat", 16]]);
    const range = ["tmin", "tmax", "umin", "umax"].map((k, i) => `<gg:${k}>${ggNum(s.range[i] ?? 0)}</gg:${k}>`).join("");
    const graph = objs.add("graph3dp", ["graph3dp_e", range], [three], look(s.look, defaultFill(`xp${s.n}`), ["aret", "areu"], s.hidden));
    label("lbl_g3dp", graph, `system(${names.map((n, i) => `${n}(t,u)=${texts[i]}`).join(",")})`, s.look);
  }
}

/** The page's surfaces as the problem's variables: z1(x,y), and xp1(t,u), yp1(t,u) and zp1(t,u). */
export function sym3d(p: GraphsPage): (SymVar & { name: string })[] {
  return [
    ...(p.surfaces ?? []).map((s) => ({ t: 6, name: `z${s.n}`, params: "x,y", value: tiExpression(s.text) })),
    ...(p.psurfaces ?? []).flatMap((s) => ["xp", "yp", "zp"].map((k, i) => ({ t: 6, name: `${k}${s.n}`, params: "t,u", value: tiExpression(s.texts[i] ?? "0") }))),
  ];
}

/** A card's 3D Graphing: its surfaces (their looks' Show When still only as typed), the view, and whether that's what the page shows. */
export type Read3d = {
  surfaces: { n: number; text: string; hidden?: boolean; look?: Look3D }[];
  psurfaces: { n: number; texts: string[]; range: number[]; hidden?: boolean; look?: Look3D }[];
  view3d?: View3D;
  shown3d?: boolean;
};

const minus = (s: string) => s.replace(/−/g, "-");
const num = (s: string | undefined) => (s === undefined || !s.trim() ? NaN : Number(minus(s).replace(/[\uF000ᴇ]/g, "e")));
const hex = (c: string | undefined) => {
  const v = Number(c);
  const h = `#${((v ^ 0x010000) & 0xffffff).toString(16).padStart(6, "0")}`;
  return c && Number.isInteger(v) ? unshaded(h) : undefined;
};
const whole = (s: string | undefined) => (s && Number.isInteger(Number(s)) ? Number(s) : undefined);
/** An object with only the values that are set. */
const set = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/**
 * An eye angle in degrees. The handheld keeps radians to four places once it
 * has saved the page (35° is 0.6109, 35.002°), so one that short is taken to
 * the hundredth of a degree it stands for.
 */
const degrees = (s: string | undefined) => {
  const d = (num(s) * 180) / Math.PI;
  return Number(d.toFixed(/\.\d{5}/.test(s ?? "") ? 6 : 2));
};

/** Reads what objects3d writes, and the handheld's own. Told of each surface it can't read. */
export function read3d(raw: RawObj[], mode: string | undefined, lose: (o: RawObj) => void): Read3d {
  const byId = new Map(raw.flatMap((o) => (o.fields.id ? [[o.fields.id, o] as const] : [])));
  const parents = (o: RawObj | undefined) => (o?.fields.par ?? "").split(/\s+/).filter(Boolean).map((id) => byId.get(id));
  const text = (e: RawObj | undefined) => fromTiChars(minus(e?.fields.expr ?? "")).trim();
  const out: Read3d = { surfaces: [], psurfaces: [] };

  const look = (o: RawObj, fill: string, res: [string, string]): { look?: Look3D } => {
    const f = o.fields;
    const [line, top, bottom] = [hex(f.alco), hex(f.afco), hex(f.abco)];
    const other = (v: number | undefined, usual: number) => (v === usual ? undefined : v);
    const label = raw.find((l) => l.type === "label" && (l.fields.par ?? "").trim() === f.id);
    const [when, line_, fill_, bottom_] = [f.lhf, f.dlc, f.dfc, f.dbc].map((t) => fromTiChars(minus(t ?? "")).trim());
    const by = set({ line: line_ ? { text: line_, giac: "" } : undefined, fill: fill_ ? { text: fill_, giac: "" } : undefined, bottom: bottom_ ? { text: bottom_, giac: "" } : undefined });
    const l = set<Look3D>({
      style: f.adft === "1" ? "surface" : f.adft === "2" ? "wire" : undefined,
      xres: other(whole(f[res[0]]), LOOK.xres),
      yres: other(whole(f[res[1]]), LOOK.yres),
      transparency: other(whole(f.atns), LOOK.transparency),
      shading: other(whole(f.ashd), LOOK.shading),
      line: line === LOOK.line ? undefined : line,
      fill: top === fill ? undefined : top,
      bottom: bottom === top ? undefined : bottom,
      vary: f.acmo === "1" ? "height" : f.acmo === "2" ? "steepness" : undefined,
      noLabel: (Number(label?.fields.stat) & 16) !== 0 || undefined,
      when: when ? { text: when, giac: "" } : undefined,
      by: Object.keys(by).length ? by : undefined,
    });
    return Object.keys(l).length ? { look: l } : {};
  };
  // Show When writes the surface as hidden while it's false.
  const hidden = (o: RawObj) => (o.fields.asho === "0" && !o.fields.lhf?.trim() ? { hidden: true } : {});

  for (const o of raw) {
    if (o.type === "graph3d") {
      const [e] = parents(o);
      const n = Number(/^z(\d+)$/.exec(e?.fields.lbl?.trim() ?? "")?.[1] ?? out.surfaces.length + 1);
      if (!text(e)) lose(o);
      else out.surfaces.push({ n, text: text(e), ...hidden(o), ...look(o, defaultFill(`z${n}`), ["arex", "arey"]) });
    } else if (o.type === "graph3dp") {
      const es = parents(parents(o)[0]);
      const n = Number(/^xp(\d+)$/.exec(es[0]?.fields.lbl?.trim() ?? "")?.[1] ?? out.psurfaces.length + 1);
      const range = ["tmin", "tmax", "umin", "umax"].map((k) => num(o.fields[`graph3dp_e.${k}`]));
      if (es.length !== 3 || !es.every(text) || !range.every(Number.isFinite)) lose(o);
      else out.psurfaces.push({ n, texts: es.map(text), range, ...hidden(o), ...look(o, defaultFill(`xp${n}`), ["aret", "areu"]) });
    }
  }
  if (mode === "3") out.shown3d = true;

  const [axes, camera, trace] = ["axes_3d", "camera3d", "ztrace3d"].map((t) => raw.find((o) => o.type === t)?.fields);
  const v: View3D = {};
  if (axes) {
    const range = ["xmin", "xmax", "ymin", "ymax", "zmin", "zmax"].map((k) => num(axes[k]));
    if (range.every(Number.isFinite) && range.some((x, i) => x !== RANGE3D[i])) v.range = range;
    const scale = ["x", "y", "z"].map((a) => (axes[`${a}tmo`] === "1" && num(axes[`${a}sca`]) > 0 ? String(num(axes[`${a}sca`])) : "Auto"));
    if (scale.some((s) => s !== "Auto")) v.scale = scale;
    const aspect = ["x", "y", "z"].map((a) => num(axes[`${a}asp`]));
    if (aspect.every((a) => a > 0) && aspect.some((a) => a !== aspect[0])) v.aspect = aspect;
    Object.assign(v, set<View3D>({ hideBox: axes.asbx === "0" || undefined, hideAxes: axes.asho === "0" || undefined, hideLegend: axes.aslg === "0" || undefined, hideEnds: axes.aalh === "1" || undefined, perspective: axes.prsp === "0" || undefined }));
  }
  if (camera) {
    const [theta, phi, dist] = [degrees(camera.hang), degrees(camera.vang), num(camera.dist)];
    if (Number.isFinite(theta) && theta !== EYE.theta) v.theta = theta;
    if (Number.isFinite(phi) && phi !== EYE.phi) v.phi = phi;
    if (dist > 0 && dist !== EYE.dist) v.dist = dist;
  }
  if (trace) {
    const z = num(trace.zpos);
    if (Number.isFinite(z) && z !== 0) v.traceZ = z;
    const t = {
      colour: Number(trace.afco) === TRACE_FILL ? TRACE.colour : (hex(trace.afco) ?? TRACE.colour),
      steps: whole(trace.adcp) || TRACE.steps,
      res: whole(trace.arex) || TRACE.res,
      transparency: whole(trace.atns) ?? TRACE.transparency,
    };
    if ((Object.keys(TRACE) as (keyof typeof TRACE)[]).some((k) => t[k] !== TRACE[k])) v.trace = t;
  }
  if (Object.keys(v).length) out.view3d = v;
  return out;
}
