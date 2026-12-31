// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Functions made of lines (Func … EndFunc) as they're called, against a real
 * CX II CAS. They need the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-program
 */
import { beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, evaluate, setupCommands, type Giac } from "./evaluate";

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
const func = (lines: string, head = "f(x)") => `Define ${head}=Func:${lines}:EndFunc`;

describe.skipIf(!on)("On the engine", () => {
  let giac: Giac;
  beforeAll(async () => {
    giac = (await (await import("../../../scripts/node-engine")).nodeEngine()).giac;
  }, 60_000);

  /** The last line's answer, with what was shown above it, in a new problem. */
  const run = async (...lines: string[]) => {
    await giac("restart");
    for (const c of setupCommands(DEFAULT_SETTINGS)) await giac(c);
    let said = "";
    for (const l of lines) {
      const r = await evaluate(l, giac, { settings: DEFAULT_SETTINGS });
      said = r.ok ? [...(r.display ?? []).map((d) => d.join(" ")), r.outputText].join(" / ") : r.error;
    }
    return said;
  };

  it.each([
    [[func('Disp "in",x:Return x+1'), "f(3)"], '"in" 3 / 4'],
    [[func('Disp "in",x:Return x+1'), "f(3)+1"], '"in" 3 / 5'],
    [[func("Disp x:Return x^2"), "f(f(2))"], "2 / 4 / 16"],
    [[func("Disp x:Return x^2"), "Define g(x)=f(x)+1", "g(3)"], "3 / 10"],
    [[func("Disp x:Return x^2"), func('Disp "g":Return f(x)+1', "g(x)"), "g(3)"], '"g" / 3 / 10'],
    [[func("Disp n:If n=0:Return 1:Return n*f(n-1)", "f(n)"), "f(2)"], "2 / 1 / 0 / 2"],
    [[func("Disp x:Return x^2"), "Define p(x)=Prgm:Disp f(x)+x:EndPrgm", "p(3)"], "3 / 12 / Done"],
    [[func("Disp x:Return x^2"), "seq(f(k),k,1,2)"], "{1,4}"],
    [[func("Disp x:Return x^2"), "5→x", "f(x+1)"], "6 / 36"],
    [[func('If x>5 Then:Disp "big":Else:Disp "small":EndIf:x^2'), "f(3)"], '"small" / 9'],
    [[func("setMode(2,2):Return sin(x)"), "f(90)"], "1"],
    [[func("setMode(2,2):Return sin(x)"), "f(90)", "sin(90)"], "sin(90)"],
  ])("%j shows %s", async (lines, want) => expect(await run(...lines)).toBe(want));

  const outside = "Error: A function can only store in its parameters and Local variables";
  it.each([
    [[func("x→a:Return x"), "f(3)"], outside],
    [[func("Disp x:x→a:Return x"), "f(3)"], outside],
    [[func("x→a:Return x"), "Define g(x)=f(x)+1", "g(1)"], outside],
    [[func("If x>5:x→a:Return x"), "f(3)"], "3"],
    [[func("If x>5:x→a:Return x"), "f(6)"], outside],
    [[func("Local g:Define g(t)=t^2:Return g(x)"), "f(3)"], "9"],
    [[func("Local g:Disp 1:Define g(t)=t^2:Return g(x)"), "f(3)"], "1 / 9"],
    [[func("Local a:{1,2}→a:5→a[1]:Return a"), "f(3)"], "{5,2}"],
    [[func("x+1→x:Return x"), "f(3)"], "4"],
    [[func('Local y:x→y:Return format(y,"f2")'), "f(1.234)"], '"1.23"'],
    [[func("Local y:x→y:Return exp▶list(solve(t^2=y,t),t)"), "sum(f(9)+1)"], "2"],
    [[func("Disp x"), "f(3)"], "Error: The function gave no value"],
    [[func("Return"), "f(3)"], "Error: The function gave no value"],
    [[func("DelVar a:Return x")], "Error: Invalid in a Func...EndFunc block"],
  ])("%j is %s", async (lines, want) => expect(await run(...lines)).toBe(want));

  it("holds a matrix with its parameter in it", async () => {
    expect(await run(func("Return [x,1;2,x]"))).toBe("Done");
    expect(await run(func("Return [x,1;2,x]"), "f(3)")).toBe("[[3,1][2,3]]");
    expect(await run(func("Local m:[x,1;2,x]→m:Return det(m)"), "f(3)")).toBe("7");
  });

  it("waits for its argument where another function calls it", async () => {
    expect(await run(func("If x=0:Return 1:Return 2"), "Define g(x)=f(x)+1", "g(0)")).toBe("2");
    expect(await run(func("If n=0:Return 1:Return n*f(n-1)", "f(n)"), "Define g(n)=f(n)+1", "g(4)")).toBe("25");
  });

  it.each([
    [["Define p(x)=2x", "5→p"], "function"],
    [["Define p(x)=2x", "p:=5"], "function"],
    [["Define p(x)=2x", "Define p=5"], "function"],
    [["Define p()=Prgm:Disp 1:EndPrgm", "5→p"], "program"],
  ])("%j is refused: the name is a %s", async (lines, kind) => expect(await run(...lines)).toBe(`Error: That name is already a ${kind}`));

  it("lets a function take the place of a value, and DelVar free a name", async () => {
    expect(await run("5→p", "Define p(x)=2x", "p(3)")).toBe("6");
    expect(await run("Define p(x)=2x", "DelVar p", "5→p", "p+1")).toBe("6");
    expect(await run("Define p()=Prgm:Disp 1:EndPrgm", "DelVar p", "5→p", "p+1")).toBe("6");
  });

  it("gives a program's condition its own value, not the variable's", async () => {
    expect(await run("3→x", "x+1|x=2")).toBe("3");
    expect(await run("3→x", "(x|x=2)+x")).toBe("5");
  });
});
