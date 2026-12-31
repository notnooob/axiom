// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What a Graphs page graphs, as the functions the handheld makes of it for the whole
 * problem (listed by var and called on the Calculator, checked on a real CX II CAS): f1(x), r1(θ), x1(t) and
 * y1(t), rel1(x,y), and in 3D z1(x,y) and xp1(t,u), yp1, zp1. Sequences are sequence.ts's.
 */
import type { GraphsPage } from "../state/document";

export type CurveVariable = { name: string; params: string; text: string };

export function curveVariables(p: GraphsPage): CurveVariable[] {
  const v = (name: string, params: string, text: string): CurveVariable => ({ name, params, text });
  return [
    ...p.functions.map((f) => v(`f${f.n}`, "x", f.text)),
    ...(p.relations ?? []).map((r) => v(`rel${r.n}`, "x,y", r.text)),
    ...(p.parametrics ?? []).flatMap((c) => (c.polar ? [v(`r${c.n}`, "θ", c.x)] : [v(`x${c.n}`, "t", c.x), v(`y${c.n}`, "t", c.y)])),
    ...(p.surfaces ?? []).map((s) => v(`z${s.n}`, "x,y", s.text)),
    ...(p.psurfaces ?? []).flatMap((s) => ["xp", "yp", "zp"].map((k, i) => v(`${k}${s.n}`, "t,u", s.texts[i] ?? ""))),
  ].filter((c) => c.text.trim() !== "");
}
