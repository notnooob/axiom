// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What Practice takes for an answer, and what it marks right. The marking runs
 * on the real Giac, so it isn't part of npm test (as the benchmark isn't):
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/addons/practice/mark
 */
import { beforeAll, describe, expect, it } from "vitest";
import { nodeEngine } from "../../../../scripts/node-engine";
import { evaluate, setupCommands, type Settings } from "../../engine/evaluate";
import { formProblem, mark, preview } from "./mark";
import { question, TOPICS, type Question } from "./questions";

const q = (o: Partial<Question>): Question => ({ topic: "trig", prompt: "", check: "expr", answer: "0", hint: "", ...o });
const EXACT = q({ form: "exact", answer: "√(3)/2" });
const RADIANS = q({ check: "values", form: "exact", answer: "{π/6,5*π/6}", values: ["π/6", "5*π/6"] });
const DEGREES = q({ check: "values", form: "number", unit: "deg", answer: "{30,150}", values: ["30", "150"] });
const HALVES = q({ check: "values", form: "number", unit: "deg", answer: "{112.5,157.5}", values: ["112.5", "157.5"] });
const TRIG = q({ form: "single trig", answer: "sin(2*x)" });
const LOG = q({ topic: "log", form: "single log", answer: "log(10,2)" });
const LN = q({ topic: "log", form: "single log", answer: "ln(18)" });
const EXPAND = q({ topic: "log", form: "log of x", answer: "3*log(x,2)-3" });
const LOGS = q({ topic: "log", check: "values", form: "logs", answer: "log(7,2)", values: ["log(7,2)"] });
const DECIMAL = q({ topic: "probability", check: "decimal", places: 4, answer: "0.9772", values: ["0.9772498680518208"] });
const NUMBER = q({ topic: "statistics", form: "number", answer: "4.5" });
const FRACTION = q({ topic: "probability", form: "fraction", answer: "2/5" });
const MATRIX = q({ topic: "matrix", check: "matrix", answer: "[[1/2,2][-3,4]]" });
const COLUMN = q({ topic: "matrix", check: "matrix", answer: "[[1][2]]" });
const XY = q({ topic: "matrix", check: "named", names: ["x", "y"], answer: "x=2 and y=-3", values: ["2", "-3"] });
const DERIVATIVE = q({ topic: "derivative", answer: "6*x*cos(3*x^2)" });
const INTEGRAL = q({ topic: "integral", check: "antiderivative", answer: "1/3*sin(3*x)" });
const EQUATION = q({ topic: "equation", check: "values", answer: "{2,-3}", values: ["2", "-3"] });

/** What each kind of question takes: [right, wrong, not an answer yet]. */
const ANSWERS: [string, Question, string[], string[], string[]][] = [
  ["an exact value", EXACT, ["√(3)/2", "sqrt(3)/2", "3/(2sqrt(3))", "1/2*sqrt(3)", "y=√(3)/2"], ["1/2", "-√(3)/2", "√(3)", "pi/6"], ["sin(π/3)", "cos(30°)", "0.8660254038", "√(3.0)/2", "x", "solve(x=1,x)", "∞"]],
  ["solutions in radians", RADIANS, ["π/6, 5π/6", "5pi/6, pi/6", "x=π/6 or x=5π/6", "{pi/6,5pi/6}", "x = pi/6 and x = pi-pi/6"], ["π/6", "π/6, 5π/6, 13π/6", "π/6, π/6", "30, 150", "π/6, 7π/6"], ["30°, 150°", "0.5236, 2.618", "sin⁻¹(1/2)", "x"]],
  ["solutions in degrees", DEGREES, ["30, 150", "150°, 30°", "x=30° or x=150°"], ["30", "0.5236, 2.618", "30, 210"], ["30ʳ, 150", "π/6, 5π/6", "sin⁻¹(1/2), 150"]],
  ["solutions at half degrees", HALVES, ["112.5, 157.5", "225/2, 315/2", "157.5° , 112.5°"], ["112, 157"], []],
  ["one trig function", TRIG, ["sin(2x)", "-sin(-2x)", "cos(π/2-2x)", "y=sin(2x)", "-1*sin(-2x)"], ["sin(x)", "cos(2x)", "2sin(x)", "sin(2y)"], ["2sin(x)cos(x)", "sin(x)^2", "sin^2(x)", "1-sin(x)", "sinx"]],
  ["one logarithm", LOG, ["log(10,2)", "log_2(10)", "log₂(10)", "log2(20/2)"], ["log(10)", "ln(10)", "log(9,2)"], ["log(5,2)+1", "2log(5,2)", "3.3219", "log(6,2)+log(5,2)-log(3,2)"]],
  ["one natural logarithm", LN, ["ln(18)", "ln(2*9)"], ["log(18)", "ln(17)", "ln(x)"], ["ln(2)+2ln(3)", "ln 18"]],
  ["a logarithm of x", EXPAND, ["3log_2(x)-3", "3*log(x,2)-3", "3(log(x,2)-1)", "3ln(x)/log(x)*log(x,2)*log(x)/ln(x)-3"], ["log(x,2)-3", "3log(x)-3", "3log(y,2)-3"], ["log(x^3/8,2)", "3log(x,2)-log(8,2)"]],
  ["an exact solution with logarithms", LOGS, ["log(7,2)", "ln(7)/ln(2)", "x=log_2(7)", "log(7)/log(2)"], ["ln(7)", "log(7)", "7/2", "ln(7)/ln(2), 1"], ["2.807", "solve(2^x=7,x)", "e^x"]],
  ["a decimal", DECIMAL, ["0.9772", ".9772", "0.97725", "0.977249868"], ["0.9773", "0.9771", "0.0228", "-0.9772"], ["0.977", "1", "normCdf(-∞,80,70,5)", "977/1000", "."]],
  ["a number", NUMBER, ["4.5", "9/2", "4.50", "x=4.5"], ["4", "-4.5", "5/2"], ["mean({3,6})", "(3+6)/2", "x", "{4.5}"]],
  ["a fraction", FRACTION, ["2/5"], ["3/5", "-2/5", "1"], ["4/10", "0.4", "1/5+1/5"]],
  ["a matrix", MATRIX, ["[1/2,2;-3,4]", "[[1/2,2][-3,4]]", "[[0.5,2],[-3,4]]", " [ .5 , 4/2 ; -3 , 2^2 ] ", "[1/2,2;−3,4]"], ["[1/2,2;3,4]", "[1/2,-3;2,4]", "[1/2,2]", "[1/2;2;-3;4]"], ["1/2,2,-3,4", "[1,2;3]", "[1,2;3,4]*[1,0;0,1]", "[1/2,2;-3,x]", "{1/2,2,-3,4}", "[[1,2][3,4]]^(-1)"]],
  ["a column", COLUMN, ["[1;2]", "[[1][2]]"], ["[1,2]", "[2;1]"], ["1,2"]],
  ["x and y", XY, ["2, -3", "x=2, y=-3", "y=-3 and x=2", "{2,-3}", "[2;-3]", "x = 4/2 or y = -3"], ["-3, 2", "x=-3, y=2", "2, 3"], ["2", "x=2", "x=2, 3", "x=2, x=3", "2, -3, 1", "x, y"]],
  ["a derivative", DERIVATIVE, ["6x*cos(3x^2)", "3x*2cos(3x^2)", "6x*sin(π/2-3x^2)", "6x/sec(3x^2)"], ["6x*cos(3x)", "cos(3x^2)", "6*cos(3x^2)", "6a*cos(3x^2)"], ["x(6cos(3x^2))", "6xcos(3x^2)", "6x cos 3x", "x:=6", "6→x", "DelVar x", "Define f(x)=x"]],
  ["an antiderivative", INTEGRAL, ["sin(3x)/3", "sin(3x)/3+c", "1/3sin(3x)+C", "sin(3x)/3+7", "k+sin(3x)/3"], ["sin(3x)", "cos(3x)/3", "a*sin(3x)", "sin(3x)/3+x"], ["x:=3"]],
  ["roots", EQUATION, ["2, -3", "x=-3 or x=2", "{-3,2}", "4/2; -3"], ["2", "2, 3", "2, -3, 0"], ["a, -3", "zeros(x^2+x-6,x)", "x:=2", "2, -3, x→a"]],
];

describe("what counts as an answer", () => {
  it.each(ANSWERS)("%s", (_, item, ok, wrong, not) => {
    for (const a of [...ok, ...wrong]) expect(formProblem(item, a), a).toBeNull();
    for (const a of not) expect(formProblem(item, a), a).toMatch(/\w/);
    expect(formProblem(item, " ")).toMatch(/Type an answer/);
  });
  it("takes every question's own answer, and never the question typed back", () => {
    for (const { id } of TOPICS)
      for (let seed = 1; seed <= 300; seed++) {
        const item = question(id, seed);
        expect(formProblem(item, item.answer), `${id} ${seed}: ${item.answer}`).toBeNull();
      }
    // Where the question is itself worth its answer, the form is all that tells them apart.
    for (const id of ["trig", "log", "matrix"] as const)
      for (let seed = 1; seed <= 300; seed++) {
        const item = question(id, seed);
        // An equation, a graph, or the matrix to invert isn't equal to its answer, whatever its form.
        if (item.math && !item.math.includes("=") && !/^(This angle|Find the inverse|This matrix)/.test(item.prompt))
          expect(formProblem(item, item.math), `${id} ${seed}: ${item.math}`).not.toBeNull();
      }
  });
  it("says what to change", () => {
    expect(formProblem(DERIVATIVE, "xcos(x)")).toBe("The calculator reads “xcos” as one name. Put * before cos.");
    expect(formProblem(DERIVATIVE, "x(x+1)")).toMatch(/Put \* between x and the bracket/);
    expect(formProblem(TRIG, "sin^2(x)")).toMatch(/sin\(x\)\^2/);
    expect(formProblem(RADIANS, "30°, 150°")).toMatch(/radians/);
    expect(formProblem(DECIMAL, "0.98")).toBe("Give it to 4 decimal places.");
    expect(formProblem(EXACT, "1/2, 1")).toMatch(/single answer/);
    expect(formProblem(MATRIX, "1,2,3,4")).toMatch(/\[1,2;3,4\]/);
  });
  it("draws an answer as the calculator read it", () => {
    expect(preview(RADIANS, "pi/6, 5pi/6")).toBe("{π/6,5*π/6}");
    expect(preview(EXACT, "sqrt(3)/2")).toBe("√(3)/2");
    expect(preview(MATRIX, "[1,2;3,4]")).toBe("[[1,2][3,4]]");
    expect(preview(LOG, "log_2(10)")).toBe("log(10,2)");
    expect(preview(EXACT, "sqrt(3")).toBe("sqrt(3");
  });
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
describe.skipIf(!on)("marking, on the real engine", () => {
  let engine: Awaited<ReturnType<typeof nodeEngine>>;
  beforeAll(async () => {
    engine = await nodeEngine();
  }, 60_000);
  /** The page's evaluate in a document with these settings, where the student has stored things under the letters an answer uses. */
  const document = async (o: Partial<Settings>) => {
    const settings: Settings = { ...engine.settings, ...o };
    await engine.restart();
    for (const c of setupCommands(settings)) await engine.giac(c);
    const run = async (text: string) => {
      const r = await evaluate(text, engine.giac, { settings });
      return { ok: r.ok, text: r.ok ? r.outputText : r.error };
    };
    for (const line of ["x:=2", "a:=2", "c:=5", "k:=7", "y:=-3"]) await run(line);
    return run;
  };
  const stored = async (run: Awaited<ReturnType<typeof document>>) => (await Promise.all(["x", "a", "c", "k", "y"].map(run))).map((r) => r.text).join();

  const DOCUMENTS: Partial<Settings>[] = [
    { angle: "rad" },
    { angle: "deg" },
    { angle: "grad", mode: "approx" },
    { angle: "deg", mode: "exact", complex: "polar" },
    { angle: "rad", digits: 2, mode: "approx" },
  ];
  it.each(DOCUMENTS)("marks right, equivalent and wrong answers in %o", async (o) => {
    const run = await document(o);
    const before = await stored(run);
    for (const [name, item, ok, wrong] of ANSWERS) {
      for (const a of ok) expect(await mark(run, item, a), `${name}: ${a}`).toBe("right");
      for (const a of wrong) expect(await mark(run, item, a), `${name}: ${a}`).toBe("wrong");
    }
    expect(await stored(run)).toBe(before);
  }, 120_000);

  it.each([{ angle: "rad" }, { angle: "deg" }] as Partial<Settings>[])("marks every maker's own answer right in %o, and another question's wrong", async (o) => {
    const run = await document(o);
    for (const { id } of TOPICS)
      for (let seed = 1; seed <= 60; seed++) {
        const item = question(id, seed);
        expect(await mark(run, item, item.answer), `${id} ${seed}: ${item.math ?? item.prompt} → ${item.answer}`).toBe("right");
        // A near miss, in the same form.
        const off = item.answer.replace(/\d+(?!.*\d)/, (n) => String(Number(n) + 1).padStart(n.length, "0"));
        if (off !== item.answer && !formProblem(item, off)) expect(await mark(run, item, off), `${id} ${seed}: ${item.answer} is not ${off}`).toBe("wrong");
      }
  }, 240_000);

  it("holds nothing against a student when the engine fails", async () => {
    expect(await mark(async () => ({ ok: false, text: "Interrupted" }), EXACT, "1/2")).toBe("unsure");
  });
});
