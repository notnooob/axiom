// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What Analyze Graph left on a graph, worked out again as the graph changes,
 * through the real engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/graphs/follow
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Giac } from "../engine/evaluate";
import { analyze, conicOf, followMarks, sample, slopeMark } from "./analyze";
import { feature } from "./conics";
import { fnBody, listDefinition } from "./definitions";
import { fnName, relName, STANDARD, type Mark } from "./model";

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
describe.runIf(on)("marks on a graph that changes", () => {
  let giac: Giac;
  let restart: () => Promise<void>;
  beforeAll(async () => ({ giac, restart } = await (await import("../../../scripts/node-engine")).nodeEngine()), 60_000);
  afterAll(() => restart?.());
  const follow = async (marks: Mark[], text = "x") => {
    const now = await followMarks(giac, { id: 5, window: STANDARD, marks, functions: [{ n: 1, text, row: [] }] }, false, String);
    return marks.map((m) => now.get(m) ?? m);
  };

  it("a zero, a slope and an integral move with their function, go with nothing to show, and come back", async () => {
    await giac(`${fnName(5, 1)}(x):=x^2-3`);
    const marks: Mark[] = [
      { kind: "point", fn: 1, x: Math.sqrt(3), y: 0, title: "zero", within: [1, 3] },
      (await slopeMark(giac, 1, fnName(5, 1), 1.5))!,
      { kind: "area", fn: 1, a: 0, b: 3, value: 0 },
    ];
    expect(marks[1]).toMatchObject({ x: 1.5, y: -0.75, value: 3 });
    await giac(`${fnName(5, 1)}(x):=x^2-4`);
    const moved = await follow(marks);
    expect(moved).toMatchObject([{ x: 2, y: 0 }, { x: 1.5, y: -1.75, value: 3 }, { value: -3 }]);
    // Nothing has changed since: every mark is the one it was.
    expect((await follow(moved)).every((m, i) => m === moved[i])).toBe(true);
    await giac(`${fnName(5, 1)}(x):=x^2+1`);
    const none = await follow(moved);
    expect(none.map((m) => !!m.gone)).toEqual([true, false, false]);
    await giac(`${fnName(5, 1)}(x):=x^2-1`);
    const back = await follow(none);
    expect(back[0]).toEqual({ kind: "point", fn: 1, x: 1, y: 0, title: "zero", within: [1, 3] });
  });

  it("each graph of a family is drawn and marked on its own", async () => {
    await giac(`${fnName(5, 1)}(x):=[1,2,3] .* x .- 2`);
    const drawn = await sample(giac, fnName(5, 1), 1, STANDARD, 2);
    expect(drawn.map((s) => [s.n, s.ys])).toEqual([[1.001, [-12, -2, 8]], [1.002, [-22, -2, 18]], [1.003, [-32, -2, 28]]]);
    const zero = await analyze(giac, "zero", 1.002, fnName(5, 1.002), undefined, -1, 3);
    expect(zero).toMatchObject({ fn: 1.002, x: expect.closeTo(1, 12), y: expect.closeTo(0, 12) });
    const slope = (await slopeMark(giac, 1.003, fnName(5, 1.003), 1))!;
    expect(slope).toMatchObject({ y: 1, value: 3 });
    await giac(`${fnName(5, 1)}(x):=[1,4] .* x .- 2`);
    // One whose graph is no longer there is gone.
    expect(await follow([zero!, slope], "{1,4}*x-2")).toMatchObject([{ x: expect.closeTo(0.5, 12) }, { gone: true }]);
    // The parts of the plot a condition leaves out are gaps.
    await giac(`${fnName(5, 1)}(x):=piecewise(x>0,[x,2*x],undef)`);
    expect((await sample(giac, fnName(5, 1), 1, STANDARD, 2)).map((s) => s.ys)).toEqual([[NaN, NaN, 10], [NaN, NaN, 20]]);
  });

  it("a family whose list is in a variable is drawn, marked and followed as the list changes", async () => {
    const f = { n: 1, text: "a*x-2", row: [] };
    const saved: string[] = [];
    const define = async (d: string) => (await giac(d), saved.push(d));
    const relist = async () => {
      const d = await listDefinition(giac, saved, 5, f, DEFAULT_SETTINGS);
      if (d) await define(d);
      return !!d;
    };
    const ends = async () => (await sample(giac, fnName(5, 1), 1, STANDARD, 2)).map((s) => [s.n, s.ys[2]]);
    await define("a:=2");
    await define(`${fnName(5, 1)}(x):=${fnBody(f.text, DEFAULT_SETTINGS)}`);
    expect(await relist()).toBe(false);
    await define("a:=[1,2,3]");
    expect([await relist(), await relist()]).toEqual([true, false]);
    expect(await ends()).toEqual([[1.001, 8], [1.002, 18], [1.003, 28]]);
    const zero = (await analyze(giac, "zero", 1.002, fnName(5, 1.002), undefined, 0, 3))!;
    expect(zero).toMatchObject({ x: expect.closeTo(1, 12) });
    await define("a:=[1,4]");
    expect(await follow([zero], f.text)).toMatchObject([{ x: expect.closeTo(0.5, 12) }]);
    await define("a:=[1]");
    expect(await follow([zero], f.text)).toMatchObject([{ gone: true }]);
    await define("a:=2");
    expect(await relist()).toBe(true);
    expect(await ends()).toEqual([[1, 18]]);
  });

  it("a conic's foci and axes follow its relation, and are gone from a line and a circle", async () => {
    const rel = relName(5, 1);
    await giac(`${rel}(x,y):=x^2/16+y^2/9-1`);
    const k = (await conicOf(giac, rel, false))!;
    const marks: Mark[] = feature(k, "foci")!.points.map((q, i) => ({ kind: "point", fn: 0, rel: 1, ...q, i }));
    await giac(`${rel}(x,y):=x^2-y^2-4`);
    const moved = await follow(marks);
    expect(moved).toMatchObject([{ text: ["2*√(2)", "0"] }, { text: ["-2*√(2)", "0"] }]);
    for (const line of ["x+y-4", "x^2+y^2-4"]) {
      await giac(`${rel}(x,y):=${line}`);
      expect((await follow(moved)).every((m) => m.gone)).toBe(true);
    }
  });

  it("a corner has no slope", async () => {
    await giac(`${fnName(5, 2)}(x):=abs(x)`);
    expect(await slopeMark(giac, 2, fnName(5, 2), 0)).toBeNull();
  });
});
