// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * tan⁻¹ of a fraction above 1 as a real CX II CAS writes it. The last part
 * needs the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/arctan
 */
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { addsAngles, arctansWritten } from "./arctan";
import { DEFAULT_SETTINGS, evaluate, setupCommands, type Giac } from "./evaluate";

describe("tan⁻¹ of a fraction above 1", () => {
  it.each([
    ["tan⁻¹(2)", "π/2-tan⁻¹(1/2)"],
    ["tan⁻¹(3/2)", "π/2-tan⁻¹(2/3)"],
    ["-tan⁻¹(2)", "(2*tan⁻¹(1/2)-π)/2"],
    ["2*tan⁻¹(2)", "-(2*tan⁻¹(1/2)-π)"],
    ["3*tan⁻¹(2)/4", "-3*(2*tan⁻¹(1/2)-π)/8"],
    ["tan⁻¹(2)+1", "-tan⁻¹(1/2)+π/2+1"],
    ["tan⁻¹(2)+tan⁻¹(3)", "-tan⁻¹(1/2)-tan⁻¹(1/3)+π"],
    ["tan⁻¹(2)-tan⁻¹(1/2)", "π/2-2*tan⁻¹(1/2)"],
    ["tan⁻¹(2)-π/2", "-tan⁻¹(1/2)"],
    ["tan⁻¹(2)+ln(3)", "ln(3)-tan⁻¹(1/2)+π/2"],
    ["π-tan⁻¹(2)", "tan⁻¹(1/2)+π/2"],
    ["x=n1*π+tan⁻¹(2)", "x=n1*π-tan⁻¹(1/2)+π/2"],
    ["x=tan⁻¹(3)/2 or x=(tan⁻¹(3)+π)/2", "x=-(2*tan⁻¹(1/3)-π)/4 or x=-(2*tan⁻¹(1/3)-3*π)/4"],
    ["x=-(tan⁻¹(3)-π)", "x=tan⁻¹(1/3)+π/2"],
    ["x^2+tan⁻¹(3)*x", "x^2+(π/2-tan⁻¹(1/3))*x"],
    ["{tan⁻¹(2),1}", "{π/2-tan⁻¹(1/2),1}"],
  ])("%s is %s", (a, want) => expect(print(arctansWritten(parse(a)))).toBe(want));

  it.each(["tan⁻¹(1/2)", "tan⁻¹(1)", "tan⁻¹(√(2))", "tan⁻¹(x)", "2*x+tan⁻¹(2*x)", "sin(x+tan⁻¹(2))", "tan⁻¹(π)"])("%s stays", (a) => expect(print(arctansWritten(parse(a)))).toBe(a));

  it.each([
    ["tan(tan⁻¹(2)+tan⁻¹(3))", true],
    ["sin(2*tan⁻¹(2))", true],
    ["sin(2*tan⁻¹(1/2))", false],
    ["cos(tan⁻¹(2))", false],
    ["cos(sin⁻¹(x)+π/3)", false],
    ["cos(π/3+1)", false],
  ])("%s adds angles: %s", (a, want) => expect(addsAngles(parse(a))).toBe(want));
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
describe.skipIf(!on)("On the engine", () => {
  let giac: Giac;
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });
  it.each([
    ["angle(1+2*i)", "π/2-tan⁻¹(1/2)"],
    ["solve(tan(x)=2,x)|0<x<π", "x=π/2-tan⁻¹(1/2)"],
    ["tan(tan⁻¹(2)+tan⁻¹(3))", "-1"],
    ["sin(2*tan⁻¹(2))", "4/5"],
    ["cos(2*tan⁻¹(2))", "-3/5"],
    ["cos(tan⁻¹(2)+π/4)", "-√(10)/10"],
    ["cos(tan⁻¹(2))", "√(5)/5"],
    ["tan⁻¹(2.)", "1.10715"],
  ])("%s is %s", async (entry, want) => {
    const r = await evaluate(entry, giac, { settings: DEFAULT_SETTINGS });
    expect(r.ok ? print(r.output) : r.error).toBe(want);
  });
  it("tan⁻¹(2) stays in degrees", async () => {
    const settings = { ...DEFAULT_SETTINGS, angle: "deg" as const };
    for (const c of setupCommands(settings)) await giac(c);
    const r = await evaluate("tan⁻¹(2)", giac, { settings });
    for (const c of setupCommands(DEFAULT_SETTINGS)) await giac(c);
    expect(r.ok && print(r.output)).toBe("tan⁻¹(2)");
  });
});
