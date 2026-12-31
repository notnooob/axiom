// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * ±, read, written and worked with as a real CX II CAS does. Through the
 * engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/plus-minus
 */
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { rowToLatex, rowToMathML } from "../math/latex";
import { print } from "../math/print";
import { astToRow } from "../math/tree";
import { DEFAULT_SETTINGS, evaluate, type Giac, type Settings } from "./evaluate";
import { settled } from "./plus-minus";

describe("± in an entry", () => {
  it.each(["±1", "x±1", "±x+y", "x±y±z", "±(x+1)", "±2*x", "x^(±1)", "(±x)^2", "x=±√(2)", "3-±x", "{±1,2}", "±√(b^2-4*a*c)-b"])("%s reads back the same", (s) => {
    expect(print(parse(s))).toBe(s);
    expect(print(parse(print(parse(s))))).toBe(s);
  });
  it.each(["±", "1±", "±)"])("%s isn't an entry", (s) => expect(() => parse(s)).toThrow());
  it("copies as LaTeX and MathML", () => {
    const row = astToRow(parse("x=3±√(5)"));
    expect(rowToLatex(row)).toBe("x=3\\pm\\sqrt{5}");
    expect(rowToMathML(row)).toContain("<mo>±</mo>");
  });
  it.each([
    ["-(±1)", "±1"],
    ["x-±1", "x±1"],
    ["(±2)^2", "2^2"],
    ["cos(±x)", "cos(x)"],
    ["sin(±x)", "±sin(x)"],
    ["±(1-x)", "±(x-1)"],
    ["±1+±1", "undef"],
    ["±x-±x", "undef"],
    ["1/±x", "±1/x"],
  ])("%s settles to %s", (s, want) => expect(print(settled(parse(s)))).toBe(want));
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
let giac: Giac;
describe.skipIf(!on)("On the engine", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });
  const answer = async (line: string, set: Partial<Settings> = {}) => {
    let out = "";
    for (const entry of line.split(" : ")) {
      const r = await evaluate(entry, giac, { settings: { ...DEFAULT_SETTINGS, ...set } });
      out = r.ok ? print(r.output) : r.error;
    }
    return out;
  };
  it.each([
    ["sign(0)", "±1"],
    ["sign({-2,0,3})", "{-1,±1,1}"],
    ["sign(x-1)|x=1", "±1"],
    ["d(abs(x),x)|x=0", "±1"],
    ["sign(0)+1", "±1+1"],
    ["2*sign(0)+3", "±2+3"],
    ["sign(0)^2", "1"],
    ["sign(0)-sign(0)", "undef"],
    ["√(±4)", "2*√(±1)"],
    ["±√(8)", "±2*√(2)"],
    ["±1/2+1/3", "±1/2+1/3"],
    ["approx(±√(2))", "±1.41421"],
    ["sin(±π/2)", "±1"],
    ["±1=1", "false"],
    ["±true", "Error: Argument error"],
    ["solve(x=±2,x)", "x=-2 or x=2"],
    ["(-b±√(b^2-4*a*c))/(2*a)", "(±√(b^2-4*a*c)-b)/(2*a)"],
    ["±2→k : k^2", "4"],
    ["±2→k : 2*k+1", "±4+1"],
    ["Define p(x)=x^2+1 : p(±2)", "5"],
    ["Define q(x)=2*sign(x-3) : q(3)", "±2"],
    ["x^2|x=±2", "4"],
    ["sum({±1,2})", "±1+2"],
    ["string(3±x)", '"±x+3"'],
  ])("%s is %s", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
    await answer("DelVar k,p,q");
  });
  it("Rectangular and Polar write it as sign(0)", async () => {
    expect(await answer("sign(0)", { complex: "rect" })).toBe("sign(0)");
    expect(await answer("±x+1", { complex: "rect" })).toBe("sign(0)*x+1");
    expect(await answer("sign(0)", { complex: "polar" })).toBe("sign(0)");
  });
});
