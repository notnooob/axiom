// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What a Data & Statistics page plots by hand, as the variables the handheld makes of it (all checked on
 * a real CX II CAS): Plot Function is f1(x), Plot Value a number v1, and the movable line m1(x), or with
 * one list the number m1 where it stands. Each takes the first name of its letter the problem has free
 * and holds it, on the page's `names`. The variable follows what's plotted (a line dragged, a mean whose
 * list changes), a function or a value stored by hand changes what's plotted, and taking the plotted
 * thing away leaves its variable behind.
 *
 * Pure: cas-app.tsx sends the variables to the engine.
 */
import type { DataStatsPage } from "../state/document";

type Page = Pick<DataStatsPage, "functions" | "values" | "movable" | "names">;

/** One plotted thing: its variable, whether that's a function of x, and what it says. */
export type Plotted = { kind: "functions" | "values" | "movable"; i: number; name: string; fn: boolean; text: string };

const LETTER = { functions: "f", values: "v", movable: "m" } as const;

/** The page with a name for each thing plotted without one, and none for what's gone: the page itself when nothing needs changing. */
export function namePlotted<P extends Page>(p: P, taken: (name: string) => boolean): P {
  const mine = new Set([...(p.names?.functions ?? []), ...(p.names?.values ?? []), p.names?.movable]);
  const fresh = (letter: string) => {
    let k = 1;
    while (mine.has(`${letter}${k}`) || taken(`${letter}${k}`)) k++;
    mine.add(`${letter}${k}`);
    return `${letter}${k}`;
  };
  const list = (kind: "functions" | "values") => p[kind]?.map((_, i) => p.names?.[kind]?.[i] || fresh(LETTER[kind]));
  const names: DataStatsPage["names"] = {};
  const functions = list("functions");
  const values = list("values");
  if (functions?.length) names.functions = functions;
  if (values?.length) names.values = values;
  if (p.movable) names.movable = p.names?.movable ?? fresh(LETTER.movable);
  if (JSON.stringify(names) === JSON.stringify(p.names ?? {})) return p;
  return { ...p, names: Object.keys(names).length ? names : undefined };
}

/** The names of a page's plotted things with one taken away (Remove on one of several). */
export function withoutName(names: DataStatsPage["names"], kind: "functions" | "values", i: number): DataStatsPage["names"] {
  return names && { ...names, [kind]: names[kind]?.filter((_, j) => j !== i) };
}

/** A number as text the engine reads as a decimal, 14 digits of it unless told: 3.0, not 3. */
export function decimalText(v: number, digits = 14): string {
  const t = String(Number(v.toPrecision(digits)));
  return /[.e]/.test(t) ? t : `${t}.0`;
}

/** The movable line's m1(x), its numbers to the 11 digits the handheld keeps. */
function lineText({ m, b, vx }: NonNullable<Page["movable"]>): string {
  if (vx !== undefined) return decimalText(vx);
  const at = decimalText(b, 11);
  return `${decimalText(m, 11)}*x${b < 0 ? at : `+${at}`}`;
}

/** Everything on the page that is a variable, in order. */
export function plotted(p: Page): Plotted[] {
  const of = (kind: "functions" | "values") => (p[kind] ?? []).flatMap((text, i) => (p.names?.[kind]?.[i] ? [{ kind, i, name: p.names[kind]![i]!, fn: kind === "functions", text }] : []));
  return [...of("functions"), ...of("values"), ...(p.movable && p.names?.movable ? [{ kind: "movable" as const, i: 0, name: p.names.movable, fn: p.movable.vx === undefined, text: lineText(p.movable) }] : [])];
}

/** The page plotting what the student has stored in one of its variables (v1:=2 moves the line to 2). The movable line isn't moved by its m1, as on the handheld. */
export function replot<P extends Page>(p: P, name: string, text: string): P {
  for (const kind of ["functions", "values"] as const) {
    const i = p.names?.[kind]?.indexOf(name) ?? -1;
    if (i >= 0 && p[kind]?.[i] !== undefined && p[kind]![i] !== text) return { ...p, [kind]: p[kind]!.map((t, j) => (j === i ? text : t)) };
  }
  return p;
}
