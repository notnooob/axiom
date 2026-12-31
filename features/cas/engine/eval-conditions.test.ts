// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Conditions kept in a variable or a function, and values after a | that rest
 * on each other, against answers checked on a real CX II CAS:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-conditions
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { print } from "../math/print";
import { DEFAULT_SETTINGS, evaluate, setupCommands, type Giac } from "./evaluate";

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
let giac: Giac;
let close: () => void;

describe.skipIf(!on)("On the engine, as the handheld answers", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    const engine = await (await import("../../../scripts/node-engine.ts")).nodeEngine();
    giac = engine.giac;
    close = engine.close;
  });
  afterAll(() => close?.());
  beforeEach(async () => {
    await giac("restart");
    for (const c of setupCommands(DEFAULT_SETTINGS)) await giac(c);
  });

  /** The last of some lines' answer, or its error (the lines parted by " ; "). */
  const answer = async (lines: string) => {
    let out = "";
    for (const l of lines.split(" ; ")) {
      const r = await evaluate(l, giac, { settings: DEFAULT_SETTINGS });
      out = r.ok ? print(r.output) : r.error;
    }
    return out;
  };

  // Relations between names joined, and one with a limit after its |.
  it.each([
    ["x+y>3 and x<9", "3-y<x<9"],
    ["x>a and x>b", "x-a>0 and x-b>0"],
    ["2*x>y and z=1", "(2*x-y)/2>0 and z=1"],
    ["2*x>y and y=1", "2*x-1>0 and y=1"],
    ["2*x>y and y=2", "x>1 and y=2"],
    ["x=1 and y>x", "x=1 and y>1"],
    ["x=1 and 2*x>y", "x=1 and y-2<0"],
    ["x=a and x≠a", "false"],
    ["√(x+1)=2 and x>0", "√(x+1)=2 and x>0"],
    ["2*x=4|x>1", "2*x=4 and x>1"],
    ["2*x=4|x>3", "false"],
    ["2*x=4|x≠2", "false"],
    ["2*x≥4|x>2", "x>2"],
    ["2*x=y|y>1", "2*x=y and y>1"],
    ["x+1>4|x<9", "3<x<9"],
    ["x^2=4|x>0 and x<1", "false"],
    ["√(x)=2|x>3", "x>3 and √(x)=2"],
    ["abs(x)=2|x>0", "x=2"],
    ["solve(x=1 nor x=2,x)", "x≠1 and x≠2"],
    ["solve(x>1 nor x=0,x)", "x≠0 and x≤1"],
    ["(x>1)^n", "ℯ^(n*(ln(x)>0))"],
    ["(x+1>3)^n", "ℯ^(n*(ln(x+1)>ln(3)))"],
  ])("%s is %s", async (lines, want) => expect(await answer(lines)).toBe(want));

  // Undefined for its value, whatever it cancels to.
  it.each([
    ["x/x|x=0", "undef"],
    ["x/x|x=2", "1"],
    ["{x/x,1}|x=0", "{undef,1}"],
    ["x^0|x=0", "undef"],
    ["x-x|x=∞", "undef"],
    ["0*x|x=∞", "undef"],
    ["1/(1/x)|x=0", "0"],
    ["when(x=0,1,x/x)|x=0", "1"],
  ])("%s is %s", async (lines, want) => expect(await answer(lines)).toBe(want));

  it.each([
    ["x=1 and y=2→w", "x=1 and y=2"],
    ["x=1 and y=2→w ; x+y|w", "3"],
    ["w:=x=1 and y=2 ; w", "x=1 and y=2"],
    ["Define w=x=1 and y=2 ; w", "x=1 and y=2"],
    ["x=1 or y=2→w ; w", "x=1 or y=2"],
    ["not x=1→w ; w", "x≠1"],
    ["0≤x≤3→w ; w", "0≤x≤3"],
    ["2=2→w ; w", "true"],
    // Worked out again with what its names hold by then.
    ["x=1→w ; 5→x ; w", "false"],
    ["x=1→w ; 5→x ; x^2+1|w", "2"],
    ["x=1→w ; 1→x ; DelVar x ; w", "x=1"],
    ["k*x=2→w ; 3→k ; w", "3*x=2"],
    ["5→x ; x=1→w ; w", "false"],
    ["x=1 and y=2→w ; not w", "x≠1 or y≠2"],
    ["x=1 and y=2→w ; w and z=3", "x=1 and y=2 and z=3"],
    ["x=1 and y=2→w ; w|x=1", "y=2"],
    ["x>1→w ; w|x>3", "x>3"],
    ["x=1 and y=2→w ; {w,3}", "{x=1 and y=2,3}"],
    ["x=1 and y=2→w ; right(w)", "right(x=1 and y=2)"],
    ["x=1→w ; x=2→w ; w", "x=2"],
    ["x=1→w ; 5→w ; w", "5"],
    ["x^2=4→w ; solve(w,x)", "x=-2 or x=2"],
    ["x=1→θ ; x+1|θ", "2"],
    ["when(x=1,2,3)→a ; a", "piecewise(2,x=1,3,x≠1)"],
    ["when(x=1,2,3)→a ; 1→x ; a", "2"],
  ])("a condition kept: %s is %s", async (lines, want) => expect(await answer(lines)).toBe(want));

  it.each([
    ["[solve(x=1,x),2]→m ; m", "[x=1,2]"],
    ["[solve(x=1,x),2]→m ; m[1,1]", "x=1"],
    ["[solve(x=1,x),2]→m ; 5→x ; m", "[false,2]"],
    ["[x=1,2;3,4]→m ; 5→m[1,1] ; m", "[[5,2][3,4]]"],
    ["{solve(x^2=1,x),2}→l ; l[1]", "x=-1 or x=1"],
    ["{x=1 and y=2,3}→l ; l[1]", "x=1 and y=2"],
    ["{x=1,y=2}→l ; 1→x ; l", "{true,y=2}"],
    ["solve(x^2=1,x)→s ; s", "x=-1 or x=1"],
    ["solve(x^2=1,x)→s ; x|s and x>0", "1"],
    ["solve(x^2=1,x)→s ; x|s", "x"],
    ["solve(x=1,x)→s ; 5→x ; x|s", "1"],
    ["solve(x=1,x)→s ; right(s)", "1"],
    ["solve({x+y=3,x-y=1},{x,y})→s ; {x,y}|s", "{2,1}"],
    ["solve(x^2=2. and x>0,x)→s ; x^2-2|s", "0."],
    ["deSolve(y'=y and y(0)=2,x,y)→q ; y|q", "2*ℯ^x"],
  ])("a solve's answer kept: %s is %s", async (lines, want) => expect(await answer(lines)).toBe(want));

  it.each([
    ["Define f(x)=x=2 ; f(k)", "k=2"],
    ["Define f(x)=x=2 ; f(2)", "true"],
    ["Define f(x)=x≥2 ; f(3)", "true"],
    ["Define f(x,y)=x<y and y≤3 ; f(1,k)", "1<k≤3"],
    ["x=1 and y=2→f(x) ; f(1)", "y=2"],
    ["Define f(x)=x=2 ; when(f(k),1,3)", "piecewise(1,k=2,3,k≠2)"],
    ["Define f(x)=x=2 ; solve(f(k),k)", "k=2"],
    ["x=1→w ; Define f(k)=x+k|w ; x=2→w ; f(5)", "7"],
    // The x of w isn't the function's.
    ["x=1→w ; f(x):=w ; f(1)", "x=1"],
    ["Define g(a)=solve(x^2=a,x) ; g(4)", "x=-2 or x=2"],
    ["Define g(x)=solve(x^2-5*x+6=0,x) ; g(k)", "k=2 or k=3"],
    ["Define g(x)=solve(x^2-5*x+6=0,x) ; g(2)", "Error: Expected a variable name"],
    ["Define f(x)=Func:Local a:x=1→a:Return a:EndFunc ; f(3)", "false"],
    ["Define f(x)=Func:Return x=1 and x>0:EndFunc ; f(k)", "k=1"],
    ["Define f(x)=Func:Local s:solve(z^2=x,z)→s:Return z|s and z>0:EndFunc ; f(4)", "2"],
    ["Define f(x)=x^2|x≥0 ; f(2)", "4"],
    ["Define g(x)=log(x)▶ln", "Error: Syntax"],
    ["Define g(x)=domain(1/(x^2-4),x) ; g(k)", "k≠-2 and k≠2"],
    ["Define g(x)=domain(1/x,x) ; g(2)", "Error: Expected a variable name"],
    // What the domain is found with isn't kept: k is any number after it, and so is x.
    ["Define g(x)=domain(tan(x),x) ; g(k) ; solve(k^2=4,k)", "k=-2 or k=2"],
    ["Define g(x)=domain(tan(x),x) ; Define h(x)=zeros(x^2-4,x) ; h(k)", "{-2,2}"],
    // A function's roots are in order, whatever it's given and wherever it's called.
    ["Define h(b)=zeros(x^2-b,x) ; h(4)[1]", "-2"],
    ["Define h(b)=zeros(x^2-b,x) ; seq(h(k)[1],k,1,4)", "{-1,-√(2),-√(3),-2}"],
    ["Define h(b)=zeros(x^2-b,x) ; solve(h(k)[1]=-3,k)", "k=9"],
    ["Define h(b)=zeros(x^2-b,x) ; Define p(b)=h(b)[1] ; p(4)", "-2"],
    ["Define h(b)=polyRoots(x^2-b,x) ; seq(h(k)[1],k,1,4)", "{-1,-√(2),-√(3),-2}"],
    ["Define h(x)=zeros(3*x^3-4*x^2+6*x+5,x) ; h(2)", "{-0.549304}"],
    ["cZeros(x^2-b,x)", "{-√(b),√(b)}"],
  ])("a function of a condition: %s is %s", async (lines, want) => expect(await answer(lines)).toBe(want));

  it.each([
    ["x|x=1 and x>0", "1"],
    ["x*y|x=2 and y=3 and x>0", "6"],
    ["√(x^2)|x>0 and x=k", "k"],
    ["y|y=x^2 and x=3", "9"],
    ["x+y|x=y and y=2", "4"],
    ["a+b|a=b and b=c and c=3", "6"],
    ["x|x=1 and x=2", "Error: Invalid constraint"],
    ["x|x=1 and x<0", "Error: Invalid constraint"],
    ["{x+1=2,x}|x=1", "{true,1}"],
    ["when(x=1,2,3)+1", "piecewise(2,x=1,3,x≠1)+1"],
    ["when(x=1,2,3)|x=1", "2"],
    ["{when(x=1,2,3),1}", "{piecewise(2,x=1,3,x≠1),1}"],
    ["left(x<3)", "x"],
  ])("what comes after a |, and open pieces: %s is %s", async (lines, want) => expect(await answer(lines)).toBe(want));

  it.each([
    ["√(2)→a ; a", "√(2)"],
    ["{√(2),1/3}→l ; l", "{√(2),1/3}"],
    ["[√(2),1/3.]→m ; m[1,1]", "√(2)"],
    ["a^2+1→b ; b", "a^2+1"],
    ['"x=1"→t ; t', '"x=1"'],
    ['{"x=1","y"}→t ; t[1]', '"x=1"'],
  ])("any other value is as it was: %s is %s", async (lines, want) => expect(await answer(lines)).toBe(want));

  it.each([
    ["solve(x^2=9 or x^2=36,x)", "x=-6 or x=-3 or x=3 or x=6"],
    ["solve(x^2=9 or x^2=36,x)|x>1 and x<5", "x=3"],
    ["solve(x+1=3 or 2*x=1,x)", "x=1/2 or x=2"],
    ["solve(x^2=4 or x>5,x)", "x=-2 or x=2 or x>5"],
    ["solve(x^2=-1 or x=2,x)", "x=2"],
    ["solve((x=1 and y=2) or (x=3 and y=4),{x,y})", "x=1 and y=2 or x=3 and y=4"],
    ["solve(sin(x)=0 or cos(x)=0,x)|0≤x≤2*π", "x=0 or x=π/2 or x=π or x=3*π/2 or x=2*π"],
    ["solve(not x=1,x)", "x≠1"],
    ["solve(x=1 xor x=2,x)", "x=1 or x=2"],
    ["solve(x^2=9 or x=x,x)", "true"],
    ["solve(x^2=4 and x^3=8,x)", "x=2"],
  ])("equations joined by or are solved one by one: %s is %s", async (lines, want) => expect(await answer(lines)).toBe(want));

  it("stores a condition so that saving and reopening keeps it", async () => {
    const r = await evaluate("x=1 and y=2→w", giac, { settings: DEFAULT_SETTINGS });
    expect(r.ok && r.definition).toBe("w:='(x=1) and (y=2)'");
  });
});
