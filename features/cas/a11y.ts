// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import { graphName } from "./graphs/family";
import { fmt3, stopAt, type Mark, type Tool } from "./graphs/model";
import { isEnabled, menuKey, type Menu, type MenuItem } from "./menus/types";
import type { MenuState } from "./menus/menu";
import type { WizardState } from "./menus/wizard";
import type { GraphsPage, HistoryEntry, Page } from "./state/document";

/**
 * What a screen reader hears. Focus stays on the calculator while it's in
 * use, so changes on the screen are read out through one live region:
 * results, errors, the menu row under the cursor, the wizard field, page
 * changes and Analyze Graph prompts and results.
 */

export function historySaid(entry: HistoryEntry): string {
  if (entry.error) return `${entry.inputText}. ${entry.error}`;
  return `${entry.inputText}. Result: ${entry.outputText}${entry.warning ? `. Warning: ${entry.warning[0]}` : ""}`;
}

export function menuSaid(menu: Menu, state: MenuState): string {
  let items: MenuItem[] = menu;
  const depth = state.path.length - 1;
  for (let d = 0; d < depth; d++) items = items[state.path[d]!]?.items ?? [];
  const i = state.path[depth] ?? 0;
  const item = items[i];
  if (!item) return "";
  const notes = [item.items ? "submenu" : "", isEnabled(item) ? "" : "not available"].filter(Boolean).join(", ");
  const said = item.said ? `, ${item.said}` : "";
  return `${item.bare ? "" : `${menuKey(i)} `}${item.label}${said}${notes ? `, ${notes}` : ""}. ${i + 1} of ${items.length}`;
}

export function wizardSaid(w: WizardState): string {
  // A dropdown's open list: the highlighted option and where it is in the list.
  const lf = w.list ? w.wizard.fields[w.list.field] : undefined;
  if (w.list && lf?.options) return `${lf.label.replace(/:$/, "")} list, ${lf.options[w.list.sel]}, ${w.list.sel + 1} of ${lf.options.length}`;
  const f = w.wizard.fields[w.focus];
  const title = w.wizard.note ? `${w.wizard.title}. ${w.wizard.note}` : w.wizard.title;
  if (f) return `${title}. ${f.label} ${w.values[w.focus] ?? ""}`;
  const button = (w.wizard.buttons ?? ["OK", "Cancel"])[w.focus - w.wizard.fields.length];
  return button ? `${title}. ${button} button` : title;
}

/** Each app's name, as the page's tab and the add-page menu give it. */
const APP_SAID: Record<Page["kind"], string> = {
  calculator: "Calculator",
  graphs: "Graphs",
  lists: "Lists & Spreadsheet",
  datastats: "Data & Statistics",
  notes: "Notes",
  geometry: "Geometry",
  python: "Python",
  pyshell: "Python Shell",
  program: "Program Editor",
  unsupported: "an app Axiom doesn't have yet",
};

export function pageSaid(page: Page, label: string): string {
  return `Page ${label}, ${page.kind === "unsupported" ? `${page.app}, not built yet` : APP_SAID[page.kind]}`;
}

export function toolSaid(tool: Tool | null): string {
  if (!tool) return "";
  if (tool.kind === "bounds")
    return tool.stage === "graph" ? `which graph? ${graphName(tool.fn)}` : `${graphName(tool.fn)}, ${tool.stage} bound? x ${fmt3(tool.x)}`;
  if (tool.kind === "trace" && tool.curve) return tool.curve.kind === "rel" ? `rel${tool.curve.n}` : `x${tool.curve.n}, y${tool.curve.n}, t ${fmt3(tool.curve.at)}`;
  if (tool.kind === "dydx") return `${graphName(tool.fn)}, position? x ${fmt3(tool.x)}`;
  // Graph Trace at a zero, minimum, maximum or the y-intercept names it, as its label on screen does.
  const stop = tool.kind === "trace" ? stopAt(tool) : undefined;
  return `${graphName(tool.fn)}, x ${fmt3(tool.x)}${stop ? `, ${stop.label}` : ""}`;
}

export function markSaid(mark: Mark): string {
  if (mark.kind === "area" && mark.other !== undefined) return `Area between ${graphName(mark.fn)} and ${graphName(mark.other)} from ${fmt3(mark.a)} to ${fmt3(mark.b)}: ${fmt3(mark.value)}`;
  if (mark.kind === "area") return `Integral of ${graphName(mark.fn)} from ${fmt3(mark.a)} to ${fmt3(mark.b)}: ${fmt3(mark.value)}`;
  if (mark.kind === "slope") return `dy/dx of ${graphName(mark.fn)} at x ${fmt3(mark.x)}: ${fmt3(mark.value)}`;
  if (mark.kind === "chord") return `${mark.title} of rel${mark.rel}: ${mark.text}`;
  if (mark.kind === "line" && mark.text) return `${mark.title} of rel${mark.rel}: ${mark.text}`;
  if (mark.kind === "line") return `${mark.title} of rel${mark.rel}: ${fmt3(mark.a)}x + ${fmt3(mark.b)}y = ${fmt3(mark.c)}`;
  if (mark.kind === "value") return `${mark.title} of rel${mark.rel}: ${mark.text ?? fmt3(mark.value)}`;
  return `${mark.title ? `${mark.title}, ` : ""}${mark.rel !== undefined ? `rel${mark.rel}` : `${graphName(mark.fn)}`}: (${mark.text ? mark.text.join(", ") : `${fmt3(mark.x)}, ${fmt3(mark.y)}`})`;
}

/** The graph canvas's text alternative. */
export function graphSaid(page: GraphsPage): string {
  const shown = page.functions.filter((f) => !f.hidden && f.text.trim());
  const w = page.window;
  const rels = (page.relations ?? []).filter((r) => !r.hidden).map((r) => `rel${r.n}: ${r.text}`);
  const pars = (page.parametrics ?? []).filter((c) => !c.hidden).map((c) => (c.polar ? `r${c.n}(θ)=${c.x}` : `x${c.n}(t)=${c.x}, y${c.n}(t)=${c.y}`));
  const des = (page.des ?? []).filter((d) => !d.hidden).map((d) => `y${d.y}'=${d.rhs}${d.x0 !== undefined ? ` through (${d.x0}, ${d.y0})` : ""}`);
  const all = [...shown.map((f) => `f${f.n}(x)=${f.text}`), ...rels, ...pars, ...des];
  const fns = all.length ? all.join("; ") : "no functions";
  return `Graph of ${fns}. x from ${fmt3(w.xmin)} to ${fmt3(w.xmax)}, y from ${fmt3(w.ymin)} to ${fmt3(w.ymax)}.`;
}
