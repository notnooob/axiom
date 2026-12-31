// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What reaches the engine from an answer, and what's marked. The marking itself
 * runs on the real Giac, so that part isn't in npm test (as the benchmark isn't):
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/addons/kit/check
 */
import { beforeAll, describe, expect, it } from "vitest";
import { nodeEngine } from "../../../../scripts/node-engine";
import { evaluate, setupCommands, type Settings } from "../../engine/evaluate";
import { type AngleUnit, engineUp, markable, read, sameAnswer, sameAntiderivative, sameMatrix } from "./check";

describe("engineUp", () => {
  // A quiz with two answers the engine marks: the second check finds it busy with the first.
  it("takes a busy engine as up, so a second check waits its turn", () => {
    expect(engineUp("ready")).toBe(true);
    expect(engineUp("busy")).toBe(true);
  });
  it("refuses while it loads or after it failed", () => {
    expect(engineUp("loading")).toBe(false);
    expect(engineUp("failed")).toBe(false);
  });
});

/** Answers that ask for more than a value: [answer, key]. */
const ACTS: [string, string][] = [
  ["x:=5,3", "2,3"],
  ["5→x,3", "2,3"],
  ["(x:=5)", "5"],
  ["f1(t):=t", "4"],
  ["f1(t):=t,3", "2,3"],
  ["x^2→f(x)", "x^2"],
  ["(a:=7:2),3", "2,3"],
  ["1:2", "2"],
  ["Define g(x)=x", "2"],
  ["DelVar a,3", "2,3"],
  ["OneVar {1,2},1", "2"],
  ["solve(x^2-5x+6=0,x)", "2,3"],
  ["max(zeros(x^2-5x+6,x)),2", "2,3"],
  ["expr(\"x:=5\"),3", "2,3"],
  ["g(3)", "42"],
  ["f1(2)", "4"],
  ["2x|x=1", "2"],
  ["{x:=5}[1]", "5"],
];
/** Answers that would hold the calculator up. */
const HANGS = ["9^9^9^9", "(1/3)^(10^7)", "(10^7)!", "((5!)!)!", "nPr(10^6,5*10^5)", "factor(2^257-1)", "gcd(10^100000,3^100000)", "max(1,(10^7)!)"];

describe("what reaches the engine", () => {
  const asked: string[] = [];
  const engine = async (text: string) => (asked.push(text), { ok: true, text: "true" });

  it("is never an answer that does more than work out a value, which is left unmarked", async () => {
    for (const [answer, key] of ACTS) {
      expect(await sameAnswer(engine, answer, key), answer).toBeNull();
      expect(await sameAnswer(engine, key, answer), `${answer} as the key`).toBeNull();
      expect(await sameAntiderivative(engine, answer, "x"), answer).toBeNull();
    }
    for (const a of ["x:=5", "5→x", "f1(t):=t", "g(3)"]) expect(await sameMatrix(engine, `[[${a}][1]]`, "[[1][1]]"), a).toBeNull();
    for (const a of HANGS) expect(await sameAnswer(engine, a, "2"), a).toBeNull();
    expect(asked).toEqual([]);
  });

  it("is every ordinary answer, however large or small", () => {
    for (const a of ["1000(1+0.05/12)^120", "(1+1/100)^(365*5)", "0.5^(x/5730)", "2^100", "(x+1)^50", "2^(x^2)", "6.02*10^23", "1/365^30", "52!/(5!*47!)", "nCr(52,5)", "1-365!/(335!*365^30)", "9.8_m/_s^2", "sin⁻¹(1/2)", "1/3▶Decimal", "x>-1 and x<3", "[[1,2][3,4]]"])
      expect(markable(read(a)!), a).toBe(true);
  });

  it("never holds a letter, so what the document stores under one can't change a mark", async () => {
    asked.length = 0;
    await sameAnswer(engine, "2a,3b", "3b,2a");
    await sameAnswer(engine, "x>a", "a<x");
    await sameAntiderivative(engine, "a*x+k", "a*x");
    await sameMatrix(engine, "[a,x;1,2]", "[a,b;1,2]");
    expect(asked.length).toBeGreaterThan(3);
    for (const t of asked) expect(t).not.toMatch(/\b[abkx]\b/);
  });

  it("says nothing of an answer when the engine fails", async () => {
    expect(await sameAnswer(async () => ({ ok: false, text: "Interrupted" }), "3", "2")).toBeNull();
    expect(await sameAnswer(async () => ({ ok: true, text: "undef" }), "1/0", "2")).toBeNull();
  });
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
describe.skipIf(!on)("marking, on the real engine", () => {
  let run: (text: string) => Promise<{ ok: boolean; text: string }>;
  beforeAll(async () => {
    const { giac, settings } = await nodeEngine();
    run = async (text) => {
      const r = await evaluate(text, giac, { settings });
      return { ok: r.ok, text: r.ok ? r.outputText : r.error };
    };
    // The teacher's own document, with a letter of the quiz's in it.
    for (const line of ["x:=2", "a:=[1,2]", "f1(x):=x^2", "g(t):=42"]) await run(line);
  }, 60_000);
  const stored = async () => (await Promise.all(["x", "a", "b", "f1(3)", "g(3)", "f(3)"].map((v) => run(v)))).map((r) => r.text).join();

  /** [key, right, wrong, the teacher's to read]. */
  const KEYS: [string, string[], string[], string[]][] = [
    ["4", ["4", "8/2", "x=4", "√(16)", "400%", "4.0000001", "2·2", "approx(4)"], ["5", "-4", "4!", "1/0"], ["√(-1)>0"]],
    ["2,3", ["3,2", "x=2 or x=3", "{2,3}", "2;3", "6/3, √(9)"], ["2", "2,3,4", "2,4"], ["x=2 or y>3"]],
    ["y=2x+1", ["2x+1", "2(x+1/2)", "Y=2X+1", "factor(2x+1)"], ["2x", "2t+1"], ["f(x)=2x+1", "y-2x=1"]],
    ["x*(x+1)", ["x^2+x", "x*(x+1)", "x (x+1)"], ["x^2"], ["x(x+1)"]],
    ["√(3)/2", ["cos(30°)", "sin((π/3)ʳ)", "sqrt(3)/2", "0.8660254038"], ["1/2"], ["sin(π/3)", "cos(30)"]],
    ["2a,3a", ["3a,2a"], ["2b,3b"], []],
    ["x>3", ["x>3", "3<x"], [], ["x>4", "x≥3", "4"]],
    ["-1<x and x<3", ["-1<x and x<3", "x<3 and x>-1"], [], ["-1<x and x<4", "-1<x<3"]],
    ["2x+y=3", ["2x+y=3", "y+2x=3", "3=2x+y"], [], ["y=3-2x", "4x+2y=6"]],
    ["[[1,2][3,4]]", ["[[1,2][3,4]]", "[[2/2,2],[3,4]]"], ["[[1,2][3,5]]"], []],
    ["5_m", ["5_m", "5*_m"], ["6_m", "5"], []],
    ["2+3i", ["2+3i", "3i+2"], ["2-3i"], []],
  ];
  it("marks an answer in any form, whatever the document holds, and changes nothing in it", async () => {
    const before = await stored();
    for (const [answer, key] of ACTS) await sameAnswer(run, answer, key);
    for (const [key, right, wrong, read] of KEYS) {
      for (const a of right) expect(await sameAnswer(run, a, key), `${a} for ${key}`).toBe(true);
      for (const a of wrong) expect(await sameAnswer(run, a, key), `${a} for ${key}`).toBe(false);
      for (const a of read) expect(await sameAnswer(run, a, key), `${a} for ${key}`).toBeNull();
    }
    expect(await stored()).toBe(before);
  }, 60_000);

  /** [the question's unit, key, right, wrong]. */
  const ANGLES: [AngleUnit, string, string[], string[]][] = [
    ["rad", "√(3)/2", ["sin(π/3)", "cos(30°)", "cos(π/6)"], ["sin(60)", "cos(30)"]],
    ["deg", "√(3)/2", ["sin(60)", "cos(30)", "cos(30°)", "sin((π/3)ʳ)"], ["sin(π/3)"]],
    ["deg", "30", ["30", "30°", "sin⁻¹(1/2)", "arcsin(0.5)", "(π/6)ʳ", "30▶DMS"], ["π/6", "30ʳ", "0.5236"]],
    ["rad", "π/6", ["pi/6", "30°", "sin⁻¹(1/2)", "tan⁻¹(1/√(3))"], ["30", "sin⁻¹(1)"]],
    ["deg", "30,150", ["150,30", "x=30° or x=150°", "sin⁻¹(1/2),180-sin⁻¹(1/2)"], ["π/6,5π/6", "30,210"]],
    ["rad", "sin(2x)", ["2sin(x)cos(x)", "cos(π/2-2x)"], ["2sin(x)", "cos(90-2x)"]],
    ["deg", "sin(2x)", ["2sin(x)cos(x)", "cos(90-2x)"], ["2sin(x)", "cos(π/2-2x)"]],
    ["deg", "[2cos(60),0;0,1]", ["[1,0;0,1]", "[tan(45),0;0,1]"], ["[tan(π/4),0;0,1]"]],
  ];
  const DOCUMENTS: Partial<Settings>[] = [{ angle: "rad" }, { angle: "deg" }, { angle: "grad", mode: "approx" }];
  it.each(DOCUMENTS)("marks angles in the question's own unit in a document set to %o", async (o) => {
    const { giac, settings, restart } = await nodeEngine();
    await restart();
    const own = { ...settings, ...o };
    for (const c of setupCommands(own)) await giac(c);
    const here = async (text: string) => {
      const r = await evaluate(text, giac, { settings: own });
      return { ok: r.ok, text: r.ok ? r.outputText : r.error };
    };
    for (const [unit, key, right, wrong] of ANGLES) {
      for (const a of right) expect(await sameAnswer(here, a, key, unit), `${a} for ${key} (${unit})`).toBe(true);
      for (const a of wrong) expect(await sameAnswer(here, a, key, unit), `${a} for ${key} (${unit})`).toBe(false);
    }
    // With no unit, only an answer that's the same either way is marked.
    expect([await sameAnswer(here, "sin(30)", "1/2"), await sameAnswer(here, "sin(30°)", "1/2"), await sameAnswer(here, "sin(30)", "7")]).toEqual([null, true, false]);
  }, 60_000);
});
