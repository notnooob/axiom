// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { CasDocument, DataStatsPage, Page } from "../state/document";
import { plotStats, regressionCommand } from "./stat-vars";

const plot = (id: number, more: Partial<DataStatsPage> = {}): DataStatsPage => ({ kind: "datastats", id, plot: "scatter", x: "xs", y: "ys", regression: "LinRegBx", ...more });
const doc = (pages: Page[], active: number, more: Partial<CasDocument> = {}): CasDocument => ({ title: "t", pages, active, ...more });
const calculator = (id: number, problem = 1): Page => ({ kind: "calculator", id, problem, history: [], edit: { row: [], cur: { path: [], i: 0 } } as never, sel: null });

describe("a regression's stat. variables", () => {
  it("come from the command the plot shows, and from nothing else on the page", () => {
    expect(regressionCommand(plot(1))).toBe("LinRegBx xs,ys,1");
    expect(regressionCommand(plot(1, { regression: undefined, movable: { m: 1, b: 0 }, functions: ["x"], values: ["mean(xs)"] }))).toBeNull();
    expect(regressionCommand(plot(1, { y: undefined, ySummary: "ys" }))).toBeNull();
  });
  it("are the active problem's: the plots on screen, and all in page order", () => {
    const pages = [calculator(1), plot(2), plot(3, { regression: "QuadReg" }), plot(4, { problem: 2 }), calculator(5, 2)];
    const ids = (d: CasDocument) => {
      const { shown, all } = plotStats(d);
      return [shown.map((p) => p.id), all.map((p) => p.id)];
    };
    expect(ids(doc(pages, 0))).toEqual([[], [2, 3]]);
    expect(ids(doc(pages, 2))).toEqual([[3], [2, 3]]);
    expect(ids(doc(pages, 4))).toEqual([[], [4]]);
  });
  it("count a plot beside the active page as on screen", () => {
    const d = doc([calculator(1), plot(2), plot(3)], 0, { groups: [{ layout: 1, sizes: [], slots: [1, 2] } as never] });
    expect(plotStats(d).shown.map((p) => p.id)).toEqual([2]);
  });
});
