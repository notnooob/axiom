// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * 3D Graphing (Graphs ▸ View ▸ 3D Graphing): surfaces z1(x, y), z2 … over
 * the x and y range, and parametric ones xp1, yp1, zp1 of (t, u), drawn as
 * the handheld draws them (checked on a real CX II CAS): shaded patches with
 * their wire, cut off at the box, inside a box with ticks and end values on
 * three of its edges, the axes through the origin, and the x-y-z legend at
 * the top right. The view's numbers and the menus' actions are view3d.ts's;
 * this only works out the surfaces' points and draws them back to front.
 * A drag turns the view, a click picks the surface under it for the
 * context menu, and Auto Rotation spins it here until it stops.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { palette } from "@/shared/lib/tokens";
import type { Giac } from "../engine/evaluate";
import type { Cursor } from "../math/cursor";
import { selection } from "../math/editor";
import { MathView } from "../math/render";
import { chars } from "../math/tree";
import type { GraphsPage } from "../state/document";
import { SliderView } from "./sliders";
import { basis, clipToRange, clipWhere, defaultFill, eyeAway, lit, LOOK, NEAR, num3, projector, rampColour, refused3d, resolve3d, STEP_DEG, tickStep, tinted, type Look3D } from "./view3d";

/** The engine's name for a page's surface. */
export const surfaceName = (page: number, n: number) => `g${page}z${n}_`;
/** The engine's names for a parametric surface's xp, yp and zp. */
export const psurfaceNames = (page: number, n: number) => [`g${page}px${n}_`, `g${page}py${n}_`, `g${page}pz${n}_`];

/** A surface as a grid of points [x, y, z], with its name and look. */
type Surface = { name: string; look: Look3D; pts: number[][][] };
type Vec = [number, number, number];

/** Auto Rotation's speed, in arrow steps a second (about 12° a second, as the handheld turns). */
const SPIN = 4.2;

function rgb(hex: string): [number, number, number] {
  const v = Number.parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

const cells = (n: number | undefined, fallback: number) => Math.max(1, Math.min(60, Math.round((n ?? fallback) - 1)));

export function Graph3D({
  page,
  giac,
  functions,
  ready,
  onTurn,
  onView,
  onCursor,
  onSelect,
  onParams,
  onSlider,
  onSliderTyped,
  onSliderAction,
}: {
  page: GraphsPage;
  giac: Giac | null;
  /** The problem's own functions, which a surface may call (engine/client.ts's definedFunctions). */
  functions: ReadonlyMap<string, { body: string }>;
  ready: boolean;
  /** A drag (or Auto Rotation, when it stops) turned the view by these many arrow steps across and up. */
  onTurn: (across: number, up: number) => void;
  /** One of view3d.ts's view actions: a click's `pick:z1`. */
  onView: (id: string) => void;
  onCursor: (c: Cursor) => void;
  onSelect: (from: Cursor, to: Cursor) => void;
  /** The parametric entry's … button was clicked. */
  onParams: () => void;
  /** Insert Slider's sliders: dragged, typed, and right-clicked for Slider Settings. */
  onSlider: (name: string, value: number, final: boolean) => void;
  onSliderTyped: (name: string, text: string) => void;
  onSliderAction: (name: string, action: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [surfaces, setSurfaces] = useState<Surface[]>([]);
  /** The surfaces whose Show When is false now. */
  const [off, setOff] = useState<string[]>([]);
  const v = resolve3d(page.view3d);
  const list = page.surfaces ?? [];
  const plist = page.psurfaces ?? [];
  const [x0, x1, y0, y1] = v.range;
  const sliders = page.sliders ?? [];
  const key =
    [...list.map((s) => `${s.n}:${s.text}:${s.hidden ? 1 : 0}:${s.look?.xres}:${s.look?.yres}:${s.look?.when?.giac}`), ...plist.map((s) => `p${s.n}:${s.texts.join()}:${s.range.join()}:${s.hidden ? 1 : 0}:${s.look?.xres}:${s.look?.yres}:${s.look?.when?.giac}`)].join("|") +
    `:${x0}:${x1}:${y0}:${y1}:${sliders.map((sl) => sl.value).join()}`;
  /** The surfaces 3D Graphing doesn't draw, with what in their definition it doesn't take. */
  const refused = new Map<string, string>([...list.map((s) => [`z${s.n}`, [s.text]] as const), ...plist.map((s) => [`xp${s.n}`, s.texts] as const)].flatMap(([name, texts]) => {
    const what = texts.map((t) => refused3d(t, functions)).find((r) => r !== null);
    return what ? [[name, what] as const] : [];
  }));
  const refusedKey = [...refused.keys()].join();
  const looks = JSON.stringify([...list.map((s) => s.look), ...plist.map((s) => s.look)]);

  /** What each surface's colour expressions come to now, and its look with those colours. */
  const [tints, setTints] = useState<Record<string, { line?: number; fill?: number; bottom?: number }>>({});
  const lookNow = (name: string, look: Look3D | undefined): Look3D => (look?.by && tints[name] ? tinted(name, look, tints[name]) : (look ?? {}));
  const named = new Map<string, Look3D | undefined>([...list.map((s) => [`z${s.n}`, s.look] as const), ...plist.map((s) => [`xp${s.n}`, s.look] as const)]);
  const byKey = JSON.stringify([...named].filter(([, l]) => l?.by).map(([n, l]) => [n, l!.by])) + sliders.map((sl) => sl.value).join();
  useEffect(() => {
    if (!giac || !ready) return;
    let cancelled = false;
    void (async () => {
      const out: typeof tints = {};
      for (const [name, l] of named) {
        if (!l?.by) continue;
        out[name] = {};
        for (const k of ["line", "fill", "bottom"] as const) {
          const e = l.by[k];
          if (e) out[name][k] = Number((await giac(`evalf(${e.giac})`)).trim() || NaN);
        }
      }
      if (!cancelled) setTints((was) => (JSON.stringify(was) === JSON.stringify(out) ? was : out));
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- byKey stands for the surfaces' expressions
  }, [giac, ready, byKey]);

  // Auto Rotation turns the view here, frame by frame, and hands the turn to the page when it stops.
  const [spin, setSpin] = useState(0);
  const spinRef = useRef(0);
  useEffect(() => {
    if (v.mode !== "auto") {
      if (spinRef.current) {
        onTurn(spinRef.current, 0);
        spinRef.current = 0;
        setSpin(0);
      }
      return;
    }
    let last = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      spinRef.current += ((now - last) / 1000) * SPIN;
      last = now;
      setSpin(spinRef.current);
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onTurn is the shell's and changes every render
  }, [v.mode]);
  const theta = v.theta - spin * STEP_DEG;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!giac || !ready) return;
    let cancelled = false;
    void (async () => {
      const out: Surface[] = [];
      const hiddenNow: string[] = [];
      // Show When is asked once, with the problem's variables: x and y in it aren't the surface's own, and
      // it's drawn whole unless the answer is false (checked on a real CX II CAS).
      const shows = async (name: string, look: Look3D | undefined) => {
        if (!look?.when || !/^(false|0)$/.test((await giac(look.when.giac)).trim())) return true;
        hiddenNow.push(name);
        return false;
      };
      // fn over an nx × ny grid of a ≤ first ≤ b, c ≤ second ≤ d.
      const grid = async (fn: string, a: number, b: number, c: number, d: number, nx: number, ny: number) => {
        const raw = await giac(`evalf(seq(seq(${fn}(${a}+Ii_*${(b - a) / nx},${c}+J_*${(d - c) / ny}),J_,0,${ny}),Ii_,0,${nx}))`);
        return raw
          .trim()
          .replace(/^\[\[|\]\]$/g, "")
          .split(/\]\s*,\s*\[/)
          .map((r) => r.split(",").map((t) => (/^[-+0-9.eE]+$/.test(t.trim()) ? Number(t) : NaN)));
      };
      for (const s of list) {
        if (s.hidden || refused.has(`z${s.n}`) || !(await shows(`z${s.n}`, s.look))) continue;
        const [nx, ny] = [cells(s.look?.xres, LOOK.xres), cells(s.look?.yres, LOOK.yres)];
        const z = await grid(surfaceName(page.id, s.n), x0, x1, y0, y1, nx, ny);
        out.push({ name: `z${s.n}`, look: s.look ?? {}, pts: z.map((row, i) => row.map((h, j) => [x0 + (i * (x1 - x0)) / nx, y0 + (j * (y1 - y0)) / ny, h])) });
      }
      for (const s of plist) {
        if (s.hidden || refused.has(`xp${s.n}`) || !(await shows(`xp${s.n}`, s.look))) continue;
        const [tmin, tmax, umin, umax] = s.range as [number, number, number, number];
        const [nx, ny] = [cells(s.look?.xres, LOOK.xres), cells(s.look?.yres, LOOK.yres)];
        const xyz: number[][][] = [];
        for (const name of psurfaceNames(page.id, s.n)) xyz.push(await grid(name, tmin, tmax, umin, umax, nx, ny));
        out.push({ name: `xp${s.n}`, look: s.look ?? {}, pts: xyz[0]!.map((row, i) => row.map((h, j) => [h, xyz[1]![i]?.[j] ?? NaN, xyz[2]![i]?.[j] ?? NaN])) });
      }
      if (cancelled) return;
      setSurfaces(out);
      setOff(hiddenNow);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key and refusedKey stand for the surfaces
  }, [giac, ready, key, refusedKey, page.id]);

  // What was drawn where, back to front, so a click can find the surface on top.
  const hits = useRef<{ name: string; pts: [number, number][] }[]>([]);
  const viewKey = JSON.stringify(page.view3d ?? {});

  useEffect(() => {
    const c = canvas.current;
    if (!c || !size.w) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = size.w * dpr;
    c.height = size.h * dpr;
    const g = c.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = palette.casScreen;
    g.fillRect(0, 0, size.w, size.h);

    const view = { ...v, theta };
    const project = projector(view);
    const { eye } = basis(view.theta, view.phi);
    const scale = 0.25 * Math.min(size.w, size.h) * view.zoom;
    const [cx, cy] = [size.w / 2, size.h * 0.41];
    const screen = (q: Vec): [number, number, number] => {
      const [sx, sy, d] = project(q[0], q[1], q[2]);
      return [cx + sx * scale, cy - sy * scale, d];
    };
    const [rx0, rx1, ry0, ry1, rz0, rz1] = view.range;
    /** How far in front of the eye a point is; in Perspective View nothing nearer than NEAR is drawn. */
    const ahead = (q: Vec) => (view.perspective ? eyeAway(view) - project(q[0], q[1], q[2])[2] - NEAR : 1);

    type Item = { depth: number; draw: () => void; name?: string; pts?: [number, number][] };
    const items: Item[] = [];
    const segment = (a: Vec, b: Vec, colour: string, width: number, pieces = 6) => {
      for (let k = 0; k < pieces; k++) {
        const p = a.map((av, i) => av + ((b[i]! - av) * k) / pieces) as Vec;
        const q = a.map((av, i) => av + ((b[i]! - av) * (k + 1)) / pieces) as Vec;
        if (ahead(p) < 0 || ahead(q) < 0) continue;
        const [sp, sq] = [screen(p), screen(q)];
        items.push({
          depth: (sp[2] + sq[2]) / 2 + 1e-4,
          draw: () => {
            g.strokeStyle = colour;
            g.lineWidth = width;
            g.beginPath();
            g.moveTo(sp[0], sp[1]);
            g.lineTo(sq[0], sq[1]);
            g.stroke();
          },
        });
      }
    };
    // A flat patch: filled (rgba) and outlined (or not), cut at the box first.
    const patch = (corners: Vec[], fill: string | null, stroke: string | null, name?: string) => {
      const inBox = clipToRange(corners, view.range);
      const poly = view.perspective ? clipWhere(inBox, ahead) : inBox;
      if (poly.length < 3) return;
      const p = poly.map(screen);
      const pts = p.map((q) => [q[0], q[1]] as [number, number]);
      items.push({
        depth: p.reduce((t, q) => t + q[2], 0) / p.length,
        name,
        pts,
        draw: () => {
          g.beginPath();
          pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
          g.closePath();
          if (fill) {
            g.fillStyle = fill;
            g.fill();
          }
          if (stroke) {
            g.strokeStyle = stroke;
            g.lineWidth = 0.7;
            g.stroke();
          }
        },
      });
    };

    for (const s of surfaces) {
      const l = lookNow(s.name, named.get(s.name) ?? s.look);
      const top = rgb(l.fill ?? defaultFill(s.name));
      const bottom = l.bottom ? rgb(l.bottom) : top;
      const alpha = 1 - (l.transparency ?? LOOK.transparency) / 100;
      const wire = l.style === "surface" ? null : (l.line ?? LOOK.line);
      const zs = s.pts.flatMap((row) => row.map((q) => q[2]!)).filter(Number.isFinite);
      const [zlo, zhi] = zs.length ? [Math.max(rz0, Math.min(...zs)), Math.min(rz1, Math.max(...zs))] : [rz0, rz1];
      for (let i = 0; i + 1 < s.pts.length; i++)
        for (let j = 0; j + 1 < (s.pts[i]?.length ?? 0); j++) {
          const corners = [
            [i, j],
            [i + 1, j],
            [i + 1, j + 1],
            [i, j + 1],
          ].map(([a, b]) => (s.pts[a!]?.[b!] ?? [NaN, NaN, NaN]) as Vec);
          if (corners.some((q) => !q.every(Number.isFinite))) continue;
          if (l.style === "wire") {
            patch(corners, null, wire, s.name);
            continue;
          }
          // The patch's normal, for the light and for which side faces the eye: in the graph's own units
          // stretched by Aspect Ratio, whatever the ranges are, as the handheld works it out.
          const u = [0, 1, 2].map((k) => (corners[1]![k]! - corners[0]![k]!) * view.aspect[k]!) as Vec;
          const w = [0, 1, 2].map((k) => (corners[3]![k]! - corners[0]![k]!) * view.aspect[k]!) as Vec;
          const n: Vec = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
          const len = Math.hypot(...n) || 1;
          const facing = n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2];
          let base = facing >= 0 ? top : bottom;
          if (l.vary === "height") base = rampColour((corners.reduce((t, q) => t + q[2], 0) / 4 - zlo) / (zhi - zlo || 1));
          if (l.vary === "steepness") base = rampColour(1 - Math.abs(n[2] / len));
          const [r, gg, b] = lit(base, n, view.theta, view.phi, l.shading ?? LOOK.shading);
          patch(corners, `rgba(${r},${gg},${b},${alpha})`, wire, s.name);
        }
    }

    // z Trace: the trace plane across the box at its height.
    if (view.mode === "ztrace") {
      const t = view.trace;
      const [r, gg, b] = rgb(t.colour);
      const a = 0.6 * (1 - t.transparency / 100);
      const n = Math.max(1, t.res - 1);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const xa = rx0 + (i * (rx1 - rx0)) / n;
          const xb = rx0 + ((i + 1) * (rx1 - rx0)) / n;
          const ya = ry0 + (j * (ry1 - ry0)) / n;
          const yb = ry0 + ((j + 1) * (ry1 - ry0)) / n;
          patch(
            [
              [xa, ya, view.traceZ],
              [xb, ya, view.traceZ],
              [xb, yb, view.traceZ],
              [xa, yb, view.traceZ],
            ],
            `rgba(${r},${gg},${b},${a})`,
            null,
          );
        }
    }

    // The box, its ticks and end values on three edges, and their names.
    const font = Math.max(9, size.w * 0.034);
    const texts: { x: number; y: number; s: string; colour: string }[] = [];
    if (view.box) {
      const xs = [rx0, rx1];
      const ys = [ry0, ry1];
      const zz = [rz0, rz1];
      for (const yv of ys) for (const zv of zz) segment([rx0, yv, zv], [rx1, yv, zv], palette.casInk, 1);
      for (const xv of xs) for (const zv of zz) segment([xv, ry0, zv], [xv, ry1, zv], palette.casInk, 1);
      for (const xv of xs) for (const yv of ys) segment([xv, yv, rz0], [xv, yv, rz1], palette.casInk, 1);
      // x along the bottom edge nearer the eye, y likewise, z up the edge furthest right on screen.
      const near = (a: Vec, b: Vec) => (screen(a)[2] >= screen(b)[2] ? a : b);
      const yEdge = near([rx0, ry0, rz0], [rx0, ry1, rz0])[1];
      const xEdge = near([rx0, ry0, rz0], [rx1, ry0, rz0])[0];
      const verticals = xs.flatMap((xv) => ys.map((yv) => [xv, yv] as const));
      const [zx, zy] = verticals.reduce((best, c) => (screen([c[0], c[1], rz0])[0] > screen([best[0], best[1], rz0])[0] ? c : best));
      const centre = screen([(rx0 + rx1) / 2, (ry0 + ry1) / 2, (rz0 + rz1) / 2]);
      const edges: { axis: number; at: (t: number) => Vec; lo: number; hi: number; name: string }[] = [
        { axis: 0, at: (t) => [t, yEdge, rz0], lo: rx0, hi: rx1, name: "x" },
        { axis: 1, at: (t) => [xEdge, t, rz0], lo: ry0, hi: ry1, name: "y" },
        { axis: 2, at: (t) => [zx, zy, t], lo: rz0, hi: rz1, name: "z" },
      ];
      for (const e of edges) {
        const step = tickStep(view.scale[e.axis], e.lo, e.hi);
        const a = screen(e.at(e.lo));
        const b = screen(e.at(e.hi));
        // Outward from the box's middle, across the edge.
        let [ox, oy] = [(a[0] + b[0]) / 2 - centre[0], (a[1] + b[1]) / 2 - centre[1]];
        const ol = Math.hypot(ox, oy) || 1;
        [ox, oy] = [ox / ol, oy / ol];
        const tick = size.w * 0.012;
        const count = Math.floor((e.hi - e.lo) / step + 1e-9);
        if (count <= 200) {
          for (let k = Math.ceil(e.lo / step - 1e-9); k * step <= e.hi + 1e-9; k++) {
            const p = screen(e.at(k * step));
            items.push({
              depth: p[2] + 2e-4,
              draw: () => {
                g.strokeStyle = palette.casInk;
                g.lineWidth = 1;
                g.beginPath();
                g.moveTo(p[0], p[1]);
                g.lineTo(p[0] + ox * tick, p[1] + oy * tick);
                g.stroke();
              },
            });
          }
          const first = step <= e.hi && step >= e.lo ? screen(e.at(step)) : null;
          // The scale's value sits just inside the box, by its tick; the name and end values outside it.
          if (first) texts.push({ x: first[0] - ox * font * 0.7, y: first[1] - oy * font * 0.7, s: num3(step), colour: palette.casInk });
        }
        const mid = screen(e.at((e.lo + e.hi) / 2));
        texts.push({ x: mid[0] + ox * font * 1.4, y: mid[1] + oy * font * 1.4, s: e.name, colour: palette.casInk });
        if (view.ends) {
          texts.push({ x: a[0] + ox * font * 1.1, y: a[1] + oy * font * 1.1, s: num3(e.lo), colour: palette.casInk });
          texts.push({ x: b[0] + ox * font * 1.1, y: b[1] + oy * font * 1.1, s: num3(e.hi), colour: palette.casInk });
        }
      }
    }
    // The axes through the origin, each with its name at the positive end.
    if (view.axes && rx0 <= 0 && rx1 >= 0 && ry0 <= 0 && ry1 >= 0 && rz0 <= 0 && rz1 >= 0) {
      const ends: [string, Vec, Vec][] = [
        ["x", [rx0, 0, 0], [rx1, 0, 0]],
        ["y", [0, ry0, 0], [0, ry1, 0]],
        ["z", [0, 0, rz0], [0, 0, rz1]],
      ];
      for (const [name, a, b] of ends) {
        segment(a, b, palette.casInk, 1, 10);
        const e = screen(b);
        texts.push({ x: e[0] + font * 0.5, y: e[1], s: name, colour: palette.casDim });
      }
    }

    items.sort((a, b) => a.depth - b.depth);
    for (const it of items) it.draw();
    hits.current = items.filter((it) => it.name && it.pts).map((it) => ({ name: it.name!, pts: it.pts! }));

    g.font = `${font}px Arial, Helvetica, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const t of texts) {
      g.fillStyle = t.colour;
      g.fillText(t.s, t.x, t.y);
    }

    // The legend: which way x, y and z point, at the top right.
    if (view.legend) {
      const b = basis(view.theta, view.phi);
      const L = size.w * 0.045;
      const [lx, ly] = [size.w - size.w * 0.08, size.h * 0.13];
      g.lineWidth = 1;
      ([["x", [1, 0, 0]], ["y", [0, 1, 0]], ["z", [0, 0, 1]]] as [string, Vec][]).forEach(([name, d]) => {
        const sx = d[0] * b.right[0] + d[1] * b.right[1] + d[2] * b.right[2];
        const sy = d[0] * b.up[0] + d[1] * b.up[1] + d[2] * b.up[2];
        g.strokeStyle = palette.casInk;
        g.beginPath();
        g.moveTo(lx, ly);
        g.lineTo(lx + sx * L, ly - sy * L);
        g.stroke();
        g.fillStyle = palette.casInk;
        g.fillText(name, lx + sx * L * 1.45, ly - sy * L * 1.45);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- viewKey and looks stand for the view and the surfaces' looks
  }, [size, surfaces, viewKey, looks, tints, theta]);

  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const pointer = {
    onPointerDown: (e: ReactPointerEvent) => {
      drag.current = { x: e.clientX, y: e.clientY, moved: false };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const d = drag.current;
      if (!d || !size.w) return;
      const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
      if (!d.moved && Math.hypot(dx, dy) < 3) return;
      onTurn((dx / size.w) * 60, (-dy / size.h) * 45);
      drag.current = { x: e.clientX, y: e.clientY, moved: true };
    },
    onPointerUp: (e: ReactPointerEvent) => {
      const d = drag.current;
      drag.current = null;
      if (!d || d.moved) return;
      // A click picks the surface drawn on top under it, for the context menu.
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const [px, py] = [e.clientX - r.left, e.clientY - r.top];
      const inside = (pts: [number, number][]) => {
        let c = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, yi] = pts[i]!;
          const [xj, yj] = pts[j]!;
          if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
        }
        return c;
      };
      const hit = [...hits.current].reverse().find((h) => inside(h.pts));
      if (hit) onView(`pick:${hit.name}`);
    },
  };

  const label = (name: string, look?: Look3D) => !look?.noLabel && !off.includes(name);
  /** Beside a definition that isn't drawn, why not. */
  const why = (name: string) => {
    const what = refused.get(name);
    return what && <span className="pl-[1.2cqw] font-casui text-[2.8cqw] text-casDim">Not drawn: a 3D graph can't {what === "condition" ? "have a condition" : `use ${what}`}</span>;
  };
  const badge = v.mode === "auto" ? "AUTO" : v.mode === "rotate" ? "⟲" : v.mode === "ztrace" ? "z" : null;

  return (
    <div className="absolute inset-0">
      <div ref={box} className="absolute inset-0 touch-none" {...pointer}>
        <canvas ref={canvas} role="img" aria-label="3D graph" className="absolute inset-0 h-full w-full" />
        {page.editing === null && (
          <div className={`pointer-events-none absolute left-[1.6cqw] flex flex-col font-casmath text-[3.6cqw] ${v.mode ? "top-[6cqw]" : "top-[1.2cqw]"}`}>
            {list
              .filter((s) => !s.hidden && label(`z${s.n}`, s.look))
              .map((s) => (
                <span key={s.n} className="inline-flex items-center" style={{ color: lookNow(`z${s.n}`, s.look).fill ?? defaultFill(`z${s.n}`) }}>
                  <b>z{s.n}</b>
                  <MathView row={[...chars("(x,y)="), ...s.row]} />
                  {why(`z${s.n}`)}
                </span>
              ))}
            {plist
              .filter((s) => !s.hidden && label(`xp${s.n}`, s.look))
              .map((s) => (
                <span key={`p${s.n}`} className="inline-flex flex-col" style={{ color: lookNow(`xp${s.n}`, s.look).fill ?? defaultFill(`xp${s.n}`) }}>
                  {["x", "y", "z"].map((c, i) => (
                    <span key={c} className="inline-flex items-center">
                      <b>
                        {c}p{s.n}
                      </b>
                      <MathView row={[...chars("(t,u)="), ...s.rows[i]!]} />
                    </span>
                  ))}
                  {why(`xp${s.n}`)}
                </span>
              ))}
          </div>
        )}
        {badge && (
          // The running tool's mark at the top left, as the handheld shows it; Esc ends the tool.
          <div aria-label={v.mode === "auto" ? "Auto Rotation" : v.mode === "rotate" ? "Rotate" : "z Trace"} className="pointer-events-none absolute left-0 top-0 rounded-br-[0.6cqw] border-[0.3cqw] border-casInk bg-casScreen px-[0.8cqw] font-casui text-[2.8cqw] font-bold text-casSelect">
            {badge}
          </div>
        )}
        {v.mode === "ztrace" && (
          <div className="pointer-events-none absolute bottom-[1.4cqw] right-[4cqw] font-casui text-[3.6cqw] text-casInk">
            z={num3(v.traceZ)}
          </div>
        )}
        {sliders.length > 0 && size.w > 0 && (
          // Sliders take their own pointer: a drag on one doesn't turn the view.
          <div onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()}>
            {sliders.map((sl, k) => (
              <SliderView
                key={sl.name}
                slider={sl}
                index={k}
                fs={Math.max(10, size.w * 0.04)}
                size={size}
                active={k === sliders.length - 1}
                onValue={(val, final) => onSlider(sl.name, val, final)}
                onTyped={(text) => onSliderTyped(sl.name, text)}
                onMenu={() => onSliderAction(sl.name, "settings")}
              />
            ))}
          </div>
        )}
        {!list.length && !plist.length && page.editing === null && (
          <div className="pointer-events-none absolute inset-x-0 bottom-[2cqw] text-center font-casui text-[3.4cqw] text-casDim">Press enter to type z(x,y); the arrows turn the view</div>
        )}
      </div>
      {page.editing !== null && page.entryKind === "z" && (
        <div className="absolute inset-x-0 top-0 flex min-h-[9cqw] items-center gap-[0.4em] border-b-[0.3cqw] border-casStrip bg-casScreen py-[1cqw] pl-[4.4cqw] pr-[2cqw] text-[4.4cqw]">
          <MathView row={chars(`z${page.editing}(x,y)=`)} />
          <MathView row={page.edit.row} cursor={page.edit.cursor} selection={selection(page.edit)} onPick={onCursor} onSelect={onSelect} />
        </div>
      )}
      {page.editing !== null && page.entryKind === "zp" && page.parDraft && (
        // xp, yp and zp of (t, u) on three lines, and the … button for 3D Plot Parameters, as on the handheld; Tab and the arrows move between them.
        <div className="absolute inset-x-0 top-0 flex items-center gap-[1cqw] border-b-[0.3cqw] border-casStrip bg-casScreen py-[1cqw] pl-[4.4cqw] pr-[2cqw] text-[4.4cqw]">
          <div className="flex min-w-0 flex-1 flex-col gap-[0.6cqw]">
            {["x", "y", "z"].map((c, i) => (
              <span key={c} className="inline-flex items-center">
                <MathView row={chars(`${c}p${page.editing}(t,u)=`)} />
                {i === page.parDraft!.field ? (
                  <MathView
                    row={page.edit.row}
                    cursor={page.edit.cursor}
                    selection={selection(page.edit)}
                    onPick={onCursor}
                    onSelect={onSelect}
                    className={page.parDraft!.fresh && page.edit.row.length ? "bg-casSelectSoft" : undefined}
                  />
                ) : (
                  <MathView row={page.parDraft!.rows[i]!} />
                )}
              </span>
            ))}
          </div>
          <button
            type="button"
            aria-label="3D Plot Parameters"
            onClick={onParams}
            className={`rounded-[0.6cqw] border-[0.3cqw] px-[1.2cqw] font-casui text-[3.6cqw] leading-none text-casInk ${page.parDraft.field === 3 ? "border-casSelect" : "border-transparent"}`}
          >
            …
          </button>
        </div>
      )}
    </div>
  );
}
