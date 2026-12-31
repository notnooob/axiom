// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Maths on conditions, and conditions joined to others, on the real engine:
 * the answers a real CX II CAS gives.
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-relmath
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
describe.skipIf(!on)("conditions", () => {
  let giac: Giac;
  let restart: () => Promise<void>;
  beforeAll(async () => ({ giac, restart } = await (await import("../../../scripts/node-engine")).nodeEngine()), 60_000);
  beforeEach(() => restart());
  const answer = async (lines: string) => {
    let said = "";
    for (const line of lines.split(" ;; ")) {
      const r = await evaluate(line, giac, { settings: DEFAULT_SETTINGS });
      said = r.ok ? r.outputText : r.error;
    }
    return said;
  };
  const joined = "Error: Conditions joined by and or or can't be used in a calculation";

  it.each([
    ["(x>1)^2", "x^2>1"],
    ["(x<1)^2", "(x<1)^2"],
    ["(x<-1)^2", "x^2>1"],
    ["(x>-1)^2", "(x>-1)^2"],
    ["(x>a)^2", "(x>a)^2"],
    ["(x≤1)^3", "x^3≤1"],
    ["(2>x)^3", "8>x^3"],
    ["(x≠2)^3", "x^3≠8"],
    ["√(x>4)", "√(x)>2"],
    ["√(x<4)", "√(x<4)"],
    ["ln(x>-4)", "ln(x>-4)"],
    ["ℯ^(x>a)", "ℯ^x>ℯ^a"],
    ["2^(x=1)", "2^x=2"],
    ["1/(x>2)", "1/x<1/2"],
    ["(x<-2)^(-1)", "1/x>-1/2"],
    ["(x>2)*0", "0=0"],
    ["(1<x<3)+1", joined],
    ["x>1→w ;; w+w", "2*x>2"],
    ["x>1→w ;; w-w", "x-1>1-x"],
    ["x>2→w ;; w+(y<1)", "x+1>y+2"],
    ["x>2→w ;; -2*w", "-2*x<-4"],
    ["x≠1→w ;; w+1", "x+1≠2"],
    ["x=1 and y=2→w ;; w+w", joined],
    ["[x=1,2]→m ;; m+m", "[2*x=2,4]"],
    ["[x=1,2;3,4]→m ;; m*m", "[[x^2+6=7,2*x+8=10][3*x+12=15,22]]"],
    ["{x>1,2}→l ;; -l", "{-x<-1,-2}"],
    ["{x=1,2}→l ;; l+x", "{2*x=x+1,x+2}"],
    ["{x=1 and y=2,2}→l ;; 2*l", joined],
  ])("does the same to both sides where that's sure to hold: %s is %s", async (lines, want) => expect(await answer(lines)).toBe(want));

  it.each([
    ["x^2=4→w ;; w=w", "true"],
    ["x=1 and y=2→w ;; w=w", "true"],
    ["x=1→w ;; w≠w", "false"],
    ["x=1→w ;; w=5", "(x=1)=5"],
    ["(x=1)=(x=2)", "(x=1)=(x=2)"],
    ["{x=1,2}→l ;; l=l", "{true,true}"],
    ["{x=1,y=2}→l ;; l=5", "false"],
    ["x=1→w ;; w=w and x=2", "x=2"],
  ])("compares conditions: %s is %s", async (lines, want) => expect(await answer(lines)).toBe(want));

  it.each([
    ["2*x=4 and x>0", "x=2"],
    ["2*x=4", "2*x=4"],
    ["3-2*x≥1 and x>-5", "-5<x≤1"],
    ["2<2*x+1<5", "1/2<x<2"],
    ["not 2*x>4", "x≤2"],
    ["2*x=4 xor y=1", "x≠2 and y=1 or x=2 and y≠1"],
    ["x^2-4=0 and x>0", "x^2=4 and x>0"],
    ["2^x=8 and x>0", "x=3"],
    ["a*x=4 and x>0", "a*x=4 and x>0"],
    ["2*x+3*y=6 and y>1", "2*x+3*y=6 and y>1"],
    ["2*x+3*y=6 and x=3", "x=3 and y=0"],
    ["2*x=y and x>0", "x=y/2 and y>0"],
    ["y=2*x and y>0", "x>0 and y=2*x"],
    ["x=a and x=b", "x=b and a=b"],
    ["y=x^2 and y=4", "x^2=4 and y=x^2"],
    ["x=1 and y=x or x=2 and y=x", "x=1 and y=1 or x=2 and y=2"],
    ["2*x+1=5 and x=3", "false"],
    ["Define g(k)=k*x=4 and x>0 ;; g(2)", "x=2"],
    ["2*x=4 and x>0→w ;; x|w", "2"],
    ["2*x=4 and undef", "Error: Argument must be true, false or a whole number"],
  ])("solves a relation it joins to another: %s is %s", async (lines, want) => expect(await answer(lines)).toBe(want));
});
