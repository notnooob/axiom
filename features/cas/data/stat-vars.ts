// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The stat. variables a Data & Statistics page makes: a regression shown on a
 * scatter plot is worked out by the Calculator's own command, so stat.r,
 * stat.RegEqn … are there as if the student had run it. All checked on a real
 * CX II CAS: the plot runs its command each time it's drawn (its page is
 * shown, or its data change while it is), so the plot looked at last is the
 * one stat. is of, and a command in the Calculator has stat. until a plot is
 * looked at again. Hiding the regression, or a plot it can't be worked out
 * for, leaves stat. as it was. Nothing else on the page (a movable line, a
 * plotted function or value, a normal curve, a one-list plot) makes any.
 */
import { problemOf, type CasDocument, type DataStatsPage } from "../state/document";
import { unitOf, units } from "../state/layout";

/** A page's plot and the command behind its regression. */
export type PlotStats = { id: number; command: string; lists: [string, string] };

/** The command a page's regression is worked out by, or null when it shows none. */
export function regressionCommand(p: Pick<DataStatsPage, "regression" | "x" | "y">): string | null {
  return p.regression && p.x && p.y ? `${p.regression} ${p.x},${p.y},1` : null;
}

/**
 * The regressions a document's active problem has: those on screen (the active
 * page, and the others of its layout, which are drawn with it), and all of
 * them in page order.
 */
export function plotStats(doc: CasDocument): { shown: PlotStats[]; all: PlotStats[] } {
  const problem = problemOf(doc.pages[doc.active]);
  const onScreen = new Set(units(doc)[unitOf(doc, doc.active)]?.pages ?? []);
  const [shown, all]: [PlotStats[], PlotStats[]] = [[], []];
  doc.pages.forEach((p, i) => {
    if (p.kind !== "datastats" || problemOf(p) !== problem) return;
    const command = regressionCommand(p);
    if (!command) return;
    const plot: PlotStats = { id: p.id, command, lists: [p.x!, p.y!] };
    all.push(plot);
    if (onScreen.has(i)) shown.push(plot);
  });
  return { shown, all };
}
