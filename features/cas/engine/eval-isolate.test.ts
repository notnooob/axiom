// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * solve for an unknown that's in the equation once, each checked on a real
 * CX II CAS (all but those marked). Through the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-isolate
 */
import { beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
let giac: Giac;
describe.skipIf(!on)("On the engine", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });
  const answer = async (line: string, settings = DEFAULT_SETTINGS) => {
    const r = await evaluate(line, giac, { settings });
    return r.ok ? r.outputText.replace(/\bn\d+/g, "n") : r.error;
  };

  it.each([
    // The condition a root, a power or |u| leaves.
    ["solve(y=(x-0.5)^2+3,x)", "x=-(√(y-3.)-0.5) and y≥3. or x=√(y-3.)+0.5 and y≥3."],
    ["solve(y=(x-1/2)^2+3,x)", "x=(2*√(y-3)+1)/2 and y-3≥0 or x=-(2*√(y-3)-1)/2 and y-3≥0"],
    ["solve(y=0.5/x^2,x)", "x=0.707107/(√(y)) and 1/y≥0. or x=-0.707107/(√(y)) and 1/y≥0."],
    ["solve(y=1/x^2,x)", "x=-1/(√(y)) and 1/y≥0 or x=1/(√(y)) and 1/y≥0"],
    ["solve(y=x^2+3,x)", "x=-√(y-3) and y≥3 or x=√(y-3) and y≥3"],
    ["solve(y=3-x^2,x)", "x=-√(3-y) and y-3≤0 or x=√(3-y) and y-3≤0"],
    ["solve(y=2*x^2+5,x)", "x=√(2*(y-5))/2 and y-5≥0 or x=-√(2*(y-5))/2 and y-5≥0"],
    ["solve(y=√(9-x^2),x)", "x=-√(9-y^2) and y^2-9≤0 and y≥0 or x=√(9-y^2) and y^2-9≤0 and y≥0"],
    ["solve(y=√(x^2+1),x)", "x=-√(y^2-1) and y^2≥1 and y≥0 or x=√(y^2-1) and y^2≥1 and y≥0"],
    ["solve(x^2+y^2=4,y)", "y=-√(4-x^2) and x^2-4≤0 or y=√(4-x^2) and x^2-4≤0"],
    ["solve(x^2=y^2+1,x)", "x=-√(y^2+1) or x=√(y^2+1)"],
    ["solve(y=x^(2/3),x)", "x=-y^(3/2) and y≥0 or x=y^(3/2) and y≥0"],
    ["solve(y=1/√(x),x)", "x=1/y^2 and 1/y≥0"],
    // Formulas in letters.
    ["solve(f=k/r^2,r)", "r=-√(k/f) and k/f≥0 or r=√(k/f) and k/f≥0"],
    ["solve(v=0.5*m*u^2,u)", "u=1.41421*√(v/m) and v/m≥0. or u=-1.41421*√(v/m) and v/m≥0."],
    ["solve(y=a*(x-h)^2+k,x)", "x=h-√((y-k)/a) and (y-k)/a≥0 or x=√((y-k)/a)+h and (y-k)/a≥0"],
    ["solve(c^2=a^2+b^2,b)", "b=-√(c^2-a^2) and a^2-c^2≤0 or b=√(c^2-a^2) and a^2-c^2≤0"],
    ["solve(c^2=a^2+b^2,c)", "c=-√(a^2+b^2) or c=√(a^2+b^2)"],
    ["solve(t=2*π*√(l/g),l)", "l=g*t^2/(4*π^2) and t≥0"],
    ["solve(x^2/a^2+y^2/b^2=1,y)", "y=-b*√(a^2-x^2)/a and b^2*(x^2-a^2)/a^2≤0 or y=b*√(a^2-x^2)/a and b^2*(x^2-a^2)/a^2≤0"],
    // ln(b/p) needs both above 0, or both below.
    ["solve(b=p*ℯ^(r*t),t)", "t=ln(b/p)/r and b>0 and p>0 or t=ln(b/p)/r and b<0 and p<0"],
    ["solve(ℯ^x=y^2-4,x)", "x=ln(y^2-4) and y<-2 or x=ln(y^2-4) and y>2"],
    // |x|, which Giac has no solutions for.
    ["solve(y=abs(x),x)", "x=-y and y≥0 or x=y and y≥0"],
    ["solve(y=0.5*abs(x),x)", "x=2.*y and y≥0. or x=-2.*y and y≥0."],
    ["solve(y=abs(x-0.5)+1,x)", "x=-(y-1.5) and y≥1. or x=y-0.5 and y≥1."],
    ["solve(abs(x-a)=b,x)", "x=a-b and b≥0 or x=a+b and b≥0"],
    // sin, and the angles sin⁻¹ gives.
    ["solve(y=2*sin(x),x)", "x=-sin⁻¹(y/2)+2*n*π+π and -2≤y≤2 or x=sin⁻¹(y/2)+2*n*π and -2≤y≤2"],
    ["solve(y=a*sin(x),x)", "x=-sin⁻¹(y/a)+2*n*π+π and -1≤y/a≤1 or x=sin⁻¹(y/a)+2*n*π and -1≤y/a≤1"],
    ["solve(y=sin⁻¹(x),x)", "x=sin(y) and -π/2≤y≤π/2"],
    // Over one denominator and without a condition.
    ["solve(y=1/(x-1)^2+1,x)", "x=(√(y-1)+1)/(√(y-1)) or x=(√(y-1)-1)/(√(y-1))"],
    // The unknown twice: no condition, and the handheld's order.
    ["solve(y=x^2-3*x+2,x)", "x=(√(4*y+1)+3)/2 or x=-(√(4*y+1)-3)/2"],
    ["solve(x^2-2*b*x+c=0,x)", "x=-(√(b^2-c)-b) or x=√(b^2-c)+b"],
  ])("%s", async (line, want) => expect(await answer(line)).toBe(want));

  // Where the handheld also lists the solution that can't be, beside √(y−3)<0.
  it.each([
    ["solve(y=(x-1)^2+3,x)|x>1", "x=√(y-3)+1 and y>3"],
    ["solve(y=x^2+3,x)|x≥0", "x=√(y-3) and y≥3"],
    ["solve(y=ℯ^x,x)|x>0", "x=ln(y) and y>1"],
    ["solve(y=(x-1)^2+3,x)|y>5", "x=1-√(y-3) and y>5 or x=√(y-3)+1 and y>5"],
    ["solve(y=x^2,x)|y=4", "x=-2 or x=2"],
    ["solve(y=2*x+1,x)|x>0", "x=(y-1)/2 and y>1"],
  ])("%s keeps the solutions that can be", async (line, want) => expect(await answer(line)).toBe(want));

  it("keeps a root of a fraction in a product", async () => {
    expect(await answer("2*π*√(l/g)")).toBe("2*√(l/g)*π");
    expect(await answer("1.5*√(v/m)")).toBe("1.5*√(v/m)");
  });

  it("gives sin⁻¹'s angles in degrees", async () => {
    await giac("angle_radian:=0");
    const got = await answer("solve(y=sin⁻¹(x),x)", { ...DEFAULT_SETTINGS, angle: "deg" });
    await giac("angle_radian:=1");
    expect(got).toBe("x=sin(y) and -90≤y≤90");
  });
});
