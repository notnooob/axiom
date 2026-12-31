// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { DataStatsPage } from "../state/document";
import { namePlotted, plotted, replot, withoutName } from "./plotted";

const page = (p: Partial<DataStatsPage>): DataStatsPage => ({ kind: "datastats", id: 1, plot: "scatter", ...p });
const vars = (p: DataStatsPage) => plotted(p).map((v) => [v.name, v.fn, v.text]);

// All checked on a real CX II CAS.
describe("what a Data & Statistics page plots by hand, as variables", () => {
  it("names a function f1, a value v1 and the movable line m1, each the first the problem has free", () => {
    const p = namePlotted(page({ functions: ["2*x", "x^2"], values: ["3", "mean(xs)"], movable: { m: 2.9166666666667, b: -1.7916666666667 } }), (n) => ["f1", "v2"].includes(n));
    expect(p.names).toEqual({ functions: ["f2", "f3"], values: ["v1", "v3"], movable: "m1" });
    expect(vars(p)).toEqual([["f2", true, "2*x"], ["f3", true, "x^2"], ["v1", false, "3"], ["v3", false, "mean(xs)"], ["m1", true, "2.9166666667*x-1.7916666667"]]);
    // Named already: the same page, so nothing is stored again.
    expect(namePlotted(p, () => true)).toBe(p);
  });

  it("makes one list's movable line a number, where it stands", () => {
    expect(vars(namePlotted(page({ movable: { m: 0, b: 0, vx: 2.5 } }), () => false))).toEqual([["m1", false, "2.5"]]);
  });

  it("keeps the others' names when one is taken away, and names the next line afresh", () => {
    const p = namePlotted(page({ functions: ["2*x", "x^2"], movable: { m: 1, b: 0 } }), () => false);
    const left = namePlotted({ ...p, functions: ["x^2"], names: withoutName(p.names, "functions", 0), movable: undefined }, () => false);
    expect(left.names).toEqual({ functions: ["f2"] });
    expect(namePlotted({ ...left, movable: { m: 1, b: 0 } }, (n) => n === "m1").names?.movable).toBe("m2");
  });

  it("plots what's stored in f1 or v1 by hand, but leaves the movable line where it is", () => {
    const p = namePlotted(page({ functions: ["2*x"], values: ["mean(xs)"], movable: { m: 1, b: 0 } }), () => false);
    expect(replot(p, "v1", "2").values).toEqual(["2"]);
    expect(replot(p, "f1", "3*x").functions).toEqual(["3*x"]);
    expect(replot(p, "m1", "5*x")).toBe(p);
  });
});
