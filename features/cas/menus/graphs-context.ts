// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The Graphs page's ctrl menu for what the pointer is over (graphs/targets.ts):
 * the axes, an axis' number, a function, a relation, a parametric or polar
 * curve, a graph's label, a text, or several selected objects. Each is the
 * handheld's, item for item, with the same items greyed (checked on a real
 * CX II CAS); items Axiom hasn't built are greyed in their places. Over
 * empty graph paper it's the page's own (graphsContextMenu).
 *
 * Ids starting gt: act on the object the menu was opened for, which the
 * shell keeps while the menu is open (cas-app.tsx).
 */
import type { GraphsPage } from "../state/document";
import { canPin, isObj, isPinned, objOf, pinsAll, type GraphMenuFor, type GraphObj } from "../graphs/targets";
import { graphsContextMenu, graphsMenu, type GraphsContextState } from "./graphs-menu";
import { app, na, off, sub, type Menu, type MenuItem } from "./types";

type Recent = { label: string; id: string }[];

/** The objects a menu is for: the one under the pointer, or every one selected. */
export function menuObjs(m: GraphMenuFor): GraphObj[] {
  if (m.kind === "multi") return m.keys.map(objOf).filter((o): o is GraphObj => o !== null);
  return isObj(m) ? [m] : [];
}

const recentSub = (recent: Recent) => sub("Recent", recent.length ? recent.slice(0, 9).map((r) => app(r.label, r.id)) : [na("(none yet)", "no menu items used on this page yet")]);

/** Color ▸, with its Line Color swatches (`id` + hex; Auto, Axiom's, after them): only Line Color has anything to colour here. */
const colourSub = (palette: [string, string][], id: string, what: string) =>
  sub("Color", [sub("Line Color", [...palette.map(([name, hex]) => app(name, `${id}${hex}`)), app("Auto", id)]), na("Fill Color", `${what} has no inside to fill`), na("Text Color", `${what} has no text colour of its own`)]);

/** The Table ▸ submenu of a graph's menu. */
const tableSub = (s: GraphsContextState) =>
  sub("Table", [
    { ...(s.table ? na("Split-screen Table", "the table is already showing") : app("Split-screen Table", "tableSplit")), hint: "Ctrl+T" },
    { ...(s.table ? app("Remove Table", "tableSplit") : na("Remove Table", "no table is showing")), hint: "Ctrl+T" },
  ]);

/**
 * The ctrl menu for `m` on a Graphs page. s: the page's state for the
 * menus; recent: the menu items used lately; palette: Line Color's swatches.
 */
export function graphsPointerMenu(p: GraphsPage, m: GraphMenuFor, s: GraphsContextState, recent: Recent, palette: [string, string][]): Menu {
  const pinLabel = (objs: GraphObj[]) => (pinsAll(p, objs) ? "Unpin" : "Pin");
  switch (m.kind) {
    case "page":
      return graphsContextMenu({ ...s, pick: undefined }, recent, palette);
    case "fn":
      return graphsContextMenu({ ...s, pick: m.n, pinned: isPinned(p, m) }, recent, palette);
    case "axes":
      // The axes' own: their Hide/Show has no Hide Selection or entry line, and Pin pins the axes alone.
      return [
        recentSub(recent),
        off("Attributes"),
        sub("Hide/Show", [
          app("Hide Axes", "viewHideAxes"),
          s.grid === "none" ? na("Hide Grid", "there's no grid showing") : app("Hide Grid", "viewNoGrid"),
          s.grid === "dot" ? na("Show Dot Grid", "it's the grid shown now") : app("Show Dot Grid", "viewDotGrid"),
          s.grid === "line" ? na("Show Lined Grid", "it's the grid shown now") : app("Show Lined Grid", "viewLinedGrid"),
        ]),
        graphsMenu({ axes: true, entryLine: false, grid: "none", table: false }).find((it) => it.label === "Window / Zoom")!,
        app(p.pinAxes ? "Unpin" : "Pin", "gt:axesPin"),
        colourSub(palette, "gt:axesColour:", "an axis"),
        app("Conditions...", "gt:conditions"),
      ];
    case "value":
      // A window end value or the first tick's number: the handheld keeps both with the axes, so it can't
      // be pinned, attached or linked to a variable (greyed there, checked on a real CX II CAS).
      return [
        recentSub(recent),
        off("Attributes"),
        m.end ? app("Hide", "viewEndValues") : off("Hide"),
        off("Delete"),
        off("Store"),
        sub("Variables", [na("Unlink", "it isn't linked to a variable"), na("Link To:", "an axis' number can't be linked to a variable")]),
        na("Pin", "an axis' number moves with the axes"),
        na("Attach", "an axis' number stays with the axes"),
        na("Detach", "an axis' number stays with the axes"),
        app("Conditions...", "gt:conditions"),
      ];
    case "axisName":
      // The x or y at an axis' end is the axis' label (checked on a real CX II CAS).
      return [
        recentSub(recent),
        off("Hide"),
        off("Delete"),
        na("Calculate", "an axis' name isn't an expression to work out"),
        na("Convert to geometric", "an axis' name stays an axis'"),
        na("Pin", "an axis' name moves with the axes"),
        na("Attach", "an axis' name stays with the axes"),
        na("Detach", "an axis' name stays with the axes"),
        colourSub(palette, "gt:axesColour:", "an axis"),
        app("Conditions...", "gt:conditions"),
      ];
    case "rel":
    case "par": {
      const par = m.kind === "par";
      const analyze = graphsMenu(s).find((it) => it.label === "Analyze Graph")?.items ?? [];
      const trace: MenuItem[] = par
        ? [app("Graph Trace", "gt:trace"), na("Trace All", "Trace All follows functions of x"), app("Trace Step...", "traceStep"), app("Path Plot", m.polar ? "pathPolar" : "pathPar"), app("Path Setup...", "pathSetup")]
        : [app("Graph Trace", "gt:trace"), app("Trace All", "traceAll"), app("Trace Step...", "traceStep"), off("Path Plot"), app("Path Setup...", "pathSetup")];
      return [
        recentSub(recent),
        na("Label", "a graph is labelled with its definition"),
        off("Attributes"),
        app("Hide", "gt:hide"),
        app("Delete", "gt:delete"),
        app("Edit Relation", "gt:edit"),
        sub("Trace", trace),
        // A parametric or polar curve can't be analyzed (greyed on the handheld); a relation can, but
        // only Analyze Conics is built for one so far.
        par
          ? na("Analyze Graph", "a parametric or polar graph can't be analyzed")
          : sub(
              "Analyze Graph",
              analyze.map((it) => (it.label === "Analyze Conics" ? (s.conic ? it : na(it.label, "this graph isn't a conic")) : off(it.label))),
            ),
        tableSub(s),
        par ? na("Pin", "a parametric or polar graph can't be dragged, so there's nothing to pin") : app(pinLabel([m]), "gt:pin"),
        colourSub(palette, "gt:colour:", "a graph"),
        app("Conditions...", "gt:conditions"),
      ];
    }
    case "label":
      return [
        recentSub(recent),
        app("Hide", "gt:hide"),
        app("Delete", "gt:delete"),
        na("Calculate", "a graph's label isn't an expression to work out"),
        na("Convert to geometric", "a graph's label stays a graph's"),
        app(pinLabel([m]), "gt:pin"),
        off("Attach"),
        na("Detach", "it isn't attached"),
        colourSub(palette, "gt:colour:", "a label"),
        app("Conditions...", "gt:conditions"),
      ];
    case "text":
      // A text has no Color here, unlike a graph's label (checked on a real CX II CAS).
      return [
        recentSub(recent),
        off("Hide"),
        app("Delete", "gt:delete"),
        app("Calculate", "gt:calc"),
        off("Convert to geometric"),
        app(pinLabel([m]), "gt:pin"),
        off("Attach"),
        na("Detach", "it isn't attached"),
        app("Conditions...", "gt:conditions"),
      ];
    case "multi": {
      const objs = menuObjs(m);
      return [
        off("Group"),
        app("Delete", "gt:delete"),
        objs.some(canPin) ? app(pinLabel(objs), "gt:pin") : na("Pin", "nothing selected can be pinned"),
        colourSub(palette, "gt:colour:", "the selection"),
        app("Conditions...", "gt:conditions"),
      ];
    }
  }
}
