// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A student's variable against the names the page's own Giac programs use:
 * y′ = k·y with a stored k (or a slider's) was solved with the program's loop
 * counter in place of k. The second half asks the real engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/graphs/names
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "../engine/evaluate";
import { rootsIn, sample, sampleField, sampleGrid, sampleParametric, solveDE, traceStops } from "./analyze";
import { deDefinition, pageDefinitions } from "./definitions";
import { parNames, STANDARD } from "./model";
import { newPage, type GraphsPage } from "../state/document";
import { giacName } from "../engine/translate";

const DE = { iterations: 2, start: -1, end: 2, step: 0.5 } as const;

describe("Names in the engine programs behind a graph", () => {
  it("has a capital in every one, which nothing typed can", async () => {
    const sent: string[] = [];
    const giac: Giac = async (c) => (sent.push(c), "[0.1,-0.2]");
    await solveDE(giac, "FN", 0, 1, { method: "Euler", ...DE });
    await solveDE(giac, "FN", 0, 1, { method: "Runge-Kutta", ...DE });
    await sampleField(giac, "FN", STANDARD, 4);
    await sample(giac, "FN", 1, STANDARD, 4);
    await sampleGrid(giac, "FN", 1, STANDARD, 4, 4);
    await sampleParametric(giac, ["FN", "GN"], { n: 1, tmin: 0, tmax: 1, tstep: 0.5 });
    await rootsIn(giac, "FN(X_)=0", -1, 1);
    await traceStops(giac, "FN", STANDARD);
    const words = new Set(sent.flatMap((c) => c.replace(/\d\.?\d*e[-+]?\d+/gi, "0").match(/[A-Za-z_]\w*/g) ?? []));
    const giacs = new Set("evalf seq subst diff fsolve local for if type abs break append return".split(" "));
    expect([...words].filter((w) => !/[A-Z]/.test(w) && !giacs.has(w))).toEqual([]);
  });

  it("leaves t in a polar curve to the student: r1 = t·θ", async () => {
    const page = { ...(newPage("graphs", 1) as GraphsPage), parametrics: [{ n: 1, polar: true, x: "t*θ", y: "", xRow: [], yRow: [], tmin: 0, tmax: 6, tstep: 1 }] };
    expect(await pageDefinitions(page, DEFAULT_SETTINGS, async () => "0")).toEqual([expect.stringMatching(/^g\d+px1_\(theta\):=.*\bt\*theta/), expect.stringMatching(/^g\d+py1_\(theta\):=.*\bt\*theta/)]);
  });
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
describe.skipIf(!on)("…on the real engine", () => {
  let giac: Giac;
  let restart: () => Promise<void>;
  beforeAll(async () => ({ giac, restart } = await (await import("../../../scripts/node-engine")).nodeEngine()), 60_000);
  afterAll(() => restart?.());

  // The program's names before, in both cases, and those it has now.
  const NAMES = "k m l n f hh xx yy x0 y0 k1 k2 k3 k4 K M L N F HH h_ k_ k1_ x_ y_ f_ n_ e".split(" ");
  const near = (got: [number, number][], want: number[]) => got.map((p) => p[1]).every((v, i) => Math.abs(v - want[i]!) < 1e-9) && got.length === want.length;

  it("solves y′ = k·y + x the same whatever k is called", async () => {
    const wrong: string[] = [];
    for (const method of ["Euler", "Runge-Kutta"] as const) {
      // Worked here in plain numbers.
      const [h, slope] = [0.25, (x: number, y: number) => 0.5 * y + x];
      const run = (sign: number, steps: number) => {
        let [x, y] = [0, 1];
        const out = [1];
        for (let i = 0; i < steps * 2; i++) {
          const s = sign * h;
          const [a, b] = [slope(x, y), slope(x + s / 2, y + (s / 2) * slope(x, y))];
          const c = slope(x + s / 2, y + (s / 2) * b);
          y += method === "Euler" ? s * a : (s * (a + 2 * b + 2 * c + slope(x + s, y + s * c))) / 6;
          x += s;
          if (i % 2) out.push(y);
        }
        return out;
      };
      const want = [...run(-1, 2).slice(1).reverse(), ...run(1, 4)];
      for (const name of NAMES) {
        await restart();
        // Stored as a Calculator page stores it, then as a slider sets it.
        await evaluate(`${name}:=7`, giac, { settings: DEFAULT_SETTINGS });
        await giac(`${giacName(name.toLowerCase())}:=0.5`);
        await giac(deDefinition(1, 1, 1, `${name}*y1+x`, DEFAULT_SETTINGS));
        if (!near(await solveDE(giac, "g1d1_", 0, 1, { method, ...DE }), want)) wrong.push(`${method}: ${name}`);
      }
    }
    expect(wrong).toEqual([]);
  }, 60_000);

  it("draws r = t·θ with a stored t", async () => {
    await restart();
    await evaluate("t:=2", giac, { settings: DEFAULT_SETTINGS });
    const page = { ...(newPage("graphs", 1) as GraphsPage), parametrics: [{ n: 1, polar: true, x: "t*θ", y: "", xRow: [], yRow: [], tmin: 0, tmax: 1, tstep: 1 }] };
    for (const d of await pageDefinitions(page, DEFAULT_SETTINGS, giac)) await giac(d);
    const { pts } = await sampleParametric(giac, parNames(page.id, 1, true), page.parametrics[0]!);
    expect(pts[1]![0]).toBeCloseTo(2 * Math.cos(1), 9);
  });

  it("keeps a student's names in LU, seqGen, countIf and a power of a list", async () => {
    const answer = async (...lines: string[]) => {
      await restart();
      let said = "";
      for (const l of lines) {
        const r = await evaluate(l, giac, { settings: DEFAULT_SETTINGS });
        said = r.ok ? r.outputText : r.error;
      }
      return said;
    };
    // The pivots checked on a real CX II CAS: a number before a name, a name before 0.
    expect(await answer("LU [k,1;2,3],l1,u1,p1", "u1")).toBe("[[2,3][0,1-3*k/2]]");
    expect(await answer("LU [2,j;t,3],l1,u1,p1", "u1")).toBe("[[2,j][0,3-j*t/2]]");
    expect(await answer("LU [0,1;t,3],l1,u1,p1", "u1")).toBe("[[t,3][0,1]]");
    expect(await answer("k_:=2", "seqGen(k_*n,n,u,{1,4},{})")).toBe("{2,4,6,8}");
    expect(await answer("q_:=3", "countIf({1,2,3,4},?>q_)")).toBe("1");
    expect(await answer("e:=3", "{1,2}^e")).toBe("{1,8}");
  }, 30_000);
});
