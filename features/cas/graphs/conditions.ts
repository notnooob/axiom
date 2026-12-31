// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Set Conditions (Conditional Attributes) on a Graphs page's relations,
 * parametric and polar curves, sequences, Custom plots, texts, labels and axes:
 * where each keeps its three expressions, and the page as they have it drawn.
 * A function's own are worked out by the engine as it's plotted
 * (graphs-app.tsx), a drawing's by geometry-app.tsx.
 *
 * As on the handheld (all checked on a real CX II CAS): Line Color colours a
 * curve or a region's edge, and its label; Fill Color a region. A text's
 * words take its Line Color. A label's Show When hides the label alone, but
 * its Line Color colours its graph too, over the graph's own, while the label
 * shows. The axes' Line Color colours them and their names, one of whose own
 * does the same over it, and a number's only itself; numbers and the grid stay
 * while the axes' Show When hides them.
 */
import { evalNumber, freeNames, type AngleUnit } from "../geometry/numeric";
import type { GeoCond } from "../geometry/model";
import type { GraphFunction, GraphsPage } from "../state/document";
import { conditionColour } from "./colours";
import { isAxisPart, objOf } from "./targets";

/** What an object's conditions make of it now: hidden, and the colours its numbers pick. */
export type Look = { hide: boolean; line?: string; fill?: string };

/** Hidden only while Show When is false: one with no value shows (checked on a real CX II CAS). */
export function lookOf(cond: GeoCond, vars: Record<string, number>, angle: AngleUnit): Look {
  const val = (src?: string) => (src?.trim() ? evalNumber(src, vars, angle) : NaN);
  return { hide: val(cond.show) === 0, line: conditionColour(val(cond.line)), fill: conditionColour(val(cond.fill)) };
}

/** The names a page's graphs', labels' and texts' conditions use, for the shell to read their values. */
export const conditionNames = (p: Partial<Pick<GraphsPage, "relations" | "parametrics" | "sequences" | "customPlots" | "texts" | "labelConds" | "axisConds">>): string[] =>
  [...(p.relations ?? []), ...(p.parametrics ?? []), ...(p.sequences ?? []), ...(p.customPlots ?? []), ...(p.texts ?? [])]
    .map((o) => o.cond)
    .concat(Object.values(p.labelConds ?? {}), Object.values(p.axisConds ?? {}))
    .flatMap((c) => (c ? [c.show, c.line, c.fill] : []))
    .flatMap((src) => (src ? freeNames(src) : []));

/** A sequence's or a Custom plot's key (u1, p1), which isn't an object of its own to the pointer (targets.ts). */
const PLOTTED = /^([up])(\d+)$/;

/** Change one object's conditions, by its key (targets.ts's, with u1 and p1 for a sequence and a Custom plot, and an AxisPart). */
export function setConditions(p: GraphsPage, key: string, cond: GeoCond | undefined): GraphsPage {
  // One with a Show When isn't hidden any other way: setting it shows the object (checked on a real CX II CAS).
  const put = <T extends { cond?: GeoCond; hidden?: boolean }>(o: T): T => ({ ...o, cond, ...(cond?.show ? { hidden: undefined } : {}) });
  const plotted = PLOTTED.exec(key);
  if (plotted) {
    const n = Number(plotted[2]);
    return plotted[1] === "u" ? { ...p, sequences: p.sequences?.map((s) => (s.n === n ? put(s) : s)) } : { ...p, customPlots: p.customPlots?.map((c) => (c.n === n ? put(c) : c)) };
  }
  if (isAxisPart(key)) {
    const { [key]: _was, ...rest } = p.axisConds ?? {};
    const axisConds: GraphsPage["axisConds"] = cond ? { ...rest, [key]: cond } : rest;
    return { ...p, axisConds: Object.keys(axisConds).length ? axisConds : undefined, ...(key === "axes" && cond?.show ? { axes: true } : {}) };
  }
  const o = objOf(key);
  if (o?.kind === "rel") return { ...p, relations: p.relations?.map((r) => (r.n === o.n ? put(r) : r)) };
  if (o?.kind === "par") return { ...p, parametrics: p.parametrics?.map((c) => (c.n === o.n && !c.polar === !o.polar ? put(c) : c)) };
  if (o?.kind === "text") return { ...p, texts: p.texts?.map((t, i) => (i === o.i ? { ...t, cond } : t)) };
  if (o?.kind !== "label") return p;
  const { [key]: _was, ...rest } = p.labelConds ?? {};
  const labelConds = cond ? { ...rest, [key]: cond } : rest;
  const hiddenLabels = cond?.show ? p.hiddenLabels?.filter((k) => k !== key) : p.hiddenLabels;
  return { ...p, labelConds: Object.keys(labelConds).length ? labelConds : undefined, hiddenLabels: hiddenLabels?.length ? hiddenLabels : undefined };
}

/** One object's conditions, by its key; a function's too. */
export function conditionsOf(p: GraphsPage, key: string): GeoCond | undefined {
  const plotted = PLOTTED.exec(key);
  if (plotted) return (plotted[1] === "u" ? p.sequences : p.customPlots)?.find((s) => s.n === Number(plotted[2]))?.cond;
  if (isAxisPart(key)) return p.axisConds?.[key];
  const o = objOf(key);
  if (o?.kind === "fn") {
    const f = p.functions.find((q) => q.n === o.n);
    return f && { show: f.condition?.text, line: f.line?.text, fill: f.fill?.text };
  }
  if (o?.kind === "rel") return p.relations?.find((r) => r.n === o.n)?.cond;
  if (o?.kind === "par") return p.parametrics?.find((c) => c.n === o.n && !c.polar === !o.polar)?.cond;
  if (o?.kind === "text") return p.texts?.[o.i]?.cond;
  return p.labelConds?.[key];
}

/** The page as these conditions have it drawn: what they hide hidden, and the rest in the colours they pick. Only for drawing, never to keep. */
export function conditioned(p: GraphsPage, vars: Record<string, number>, angle: AngleUnit): GraphsPage {
  if (!p.labelConds && !p.axisConds && ![p.relations, p.parametrics, p.sequences, p.customPlots, p.texts].some((l) => l?.some((o) => o.cond))) return p;
  const axisLooks = p.axisConds && (Object.fromEntries(Object.entries(p.axisConds).map(([k, c]) => [k, lookOf(c, vars, angle)])) as GraphsPage["axisLooks"]);
  const labels = new Map(Object.entries(p.labelConds ?? {}).map(([k, c]) => [k, lookOf(c, vars, angle)]));
  /** The colour a graph's label gives it, while that's shown. */
  const byLabel = (name: string) => {
    const l = labels.get(`label:${name}`);
    return l && !l.hide && !p.hiddenLabels?.includes(`label:${name}`) ? l.line : undefined;
  };
  const draw = <T extends { cond?: GeoCond; hidden?: boolean; colour?: string }>(list: T[] | undefined, name: (o: T) => string) =>
    list?.map((o) => {
      const look = o.cond && lookOf(o.cond, vars, angle);
      const line = byLabel(name(o)) ?? look?.line;
      if (!look && !line) return o;
      return { ...o, ...(look?.hide ? { hidden: true } : {}), ...(line ? { colour: line } : {}), ...(look?.fill ? { inside: look.fill } : {}) };
    });
  const functions = p.functions.map((f): GraphFunction => {
    const line = byLabel(`f${f.n}`);
    return line ? { ...f, line: undefined, attrs: { ...f.attrs, colour: line } } : f;
  });
  const away = [...labels].filter(([, l]) => l.hide).map(([k]) => k);
  return {
    ...p,
    functions,
    relations: draw(p.relations, (r) => `rel${r.n}`),
    parametrics: draw(p.parametrics, (c) => `${c.polar ? "r" : "x"}${c.n}`),
    sequences: draw(p.sequences, (s) => `u${s.n}`),
    customPlots: draw(p.customPlots, (c) => `p${c.n}`),
    texts: draw(p.texts, () => ""),
    ...(axisLooks ? { axisLooks } : {}),
    ...(away.length ? { hiddenLabels: [...(p.hiddenLabels ?? []), ...away] } : {}),
  };
}

/** The colour the axes, and their names, are drawn in: a shown name's Line Color, the axes' own, or their Color. */
export const axesColour = (p: GraphsPage): string | undefined => {
  const of = (part: "axis:x" | "axis:y") => (p.axisLooks?.[part]?.hide ? undefined : p.axisLooks?.[part]?.line);
  return of("axis:x") ?? of("axis:y") ?? p.axisLooks?.axes?.line ?? p.axesColour;
};
