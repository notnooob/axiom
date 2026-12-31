// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What's kept of a function as it was typed, for Recall Definition, the .tns
 * export and expr( on its parameters, against a real CX II CAS. The last part
 * needs the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-source
 */
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { definedVars } from "../tns/sym";
import { definedFunctions } from "./client";
import { keptText, sourceNote } from "./eval-source";
import { DEFAULT_SETTINGS, evaluate, setupCommands, type Giac } from "./evaluate";
import { definedSources, encodeSource } from "./program";

describe("A right side as the handheld keeps it", () => {
  it.each([
    ["x+x+(x+1)^2*1", "x+x+(x+1)^2*1"],
    ["2x+3(x+1)", "2*x+3*(x+1)"],
    ["1/3*x+2/4", "1/3*x+2/4"],
    ["derivative(sin(x),x)", "d(sin(x),x)"],
    ["integral(t*x,t,0,1)", "∫(t*x,t,0,1)"],
    ["exp(x)", "ℯ^x"],
    ["1.50*x+.5+1E3+2.0+0.00100", "1.5*x+0.5+1000.+2.+0.001"],
    ["12345678901234567", "12345678901234567"],
    ["x*k|k=2", "x*k|k=2"],
    ["x^2|x=3", "x^2|x=3"],
    ["0.50*x|x≥0", "piecewise(0.5*x,x≥0)"],
    ["x*k|k>0 and k=2", "piecewise(x*k,k>0)|k=2"],
    ["x|x>0 and x<5 and k=1", "piecewise(x,x>0 and x<5)|k=1"],
    ["x*k|x>0 or x=5", "x*k|x>0 or x=5"],
    ["5±2", "5±2"],
    ["±x+1", "±x+1"],
    ["x±√(x)", "x±√(x)"],
  ])("%s is %s", (typed, kept) => expect(keptText(typed)).toBe(kept));
});

describe("The definition kept beside a function", () => {
  const note = (text: string) => sourceNote(parse(text))!;
  const q = [note("q(x):=x*k|k=2"), "q(x_p_):=x_p_*2"];

  it("is read back with the function, however it was defined", () => {
    expect(definedFunctions(q).get("q")).toEqual({ params: ["x"], body: "x*2", source: "x*k|k=2" });
    expect(note("x*k|k=2→q(x)")).toBe(q[0]);
    expect(note("Define q(x)=x*k|k=2")).toBe(q[0]);
    expect(sourceNote(parse("a:=k|k=2"))).toBeNull();
  });

  it("goes with it: a definition without one, or none, has no source", () => {
    expect(definedFunctions([...q, "q(x_p_):=x_p_"]).get("q")).toEqual({ params: ["x"], body: "x" });
    expect(definedFunctions([...q, "purge(q)"]).size).toBe(0);
  });

  it("is for a name the engine calls something else, too", () => {
    expect(definedFunctions([note("Define sq(x)=x+x"), "sq_(x_p_):=2*x_p_"]).get("sq")!.source).toBe("x+x");
  });

  it("takes the name of a Func or Prgm block defined before it", () => {
    const block = `src_p_:="${encodeSource("Define p()=Prgm:Disp 1:EndPrgm")}"`;
    expect([...definedSources([block]).keys()]).toEqual(["p"]);
    expect(definedSources([block, note("Define p(x)=x"), "p(x_p_):=x_p_"]).size).toBe(0);
  });

  it("is what goes in the .tns, one worked out for each angle by its radians where there's none", () => {
    expect(definedVars(q).get("q")).toEqual({ t: 6, params: "x", value: "x*k|k=2" });
    const g = "g(x_p_):=ifte(angle_radian==1,cos(x_p_),ifte(angle_radian==0,1/180*pi*cos(x_p_),1/200*pi*cos(x_p_)))";
    expect(definedVars([note("Define g(x)=limit(x*h,h,0)"), g]).get("g")!.value).toBe("lim(x*h,h,0)");
    expect(definedVars([g]).get("g")!.value).toBe("cos(x)");
  });

  it("notes older documents' functions typed with a | as before", () => {
    expect(definedFunctions(["q(x_p_):=x_p_*2", "given_q_:=1"]).get("q")).toEqual({ params: ["x"], body: "x*2", given: true });
  });
});

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
describe.skipIf(!on)("On the engine", () => {
  let giac: Giac;
  beforeAll(async () => {
    giac = (await (await import("../../../scripts/node-engine")).nodeEngine()).giac;
  }, 60_000);

  /** The last line's answer, each from a new problem, and everything there is to replay. */
  const run = async (...lines: string[]) => {
    await giac("restart");
    for (const c of setupCommands(DEFAULT_SETTINGS)) await giac(c);
    const defs: string[] = [];
    let said = "";
    for (const l of lines) {
      const r = await evaluate(l, giac, { settings: DEFAULT_SETTINGS });
      said = r.ok ? print(r.output) : r.error;
      if (r.ok) defs.push(...(r.definitions ?? []), ...(r.definition ? [r.definition] : []));
    }
    return { said, defs };
  };

  it("keeps a function's that calls one defined again", async () => {
    const { defs } = await run("Define f(x)=x^2", "Define g(x)=f(x)+x+x", "Define f(x)=x^3+x+x");
    const fns = definedFunctions(defs);
    expect([fns.get("f")!.source, fns.get("g")!.source, fns.get("g")!.body]).toEqual(["x^3+x+x", "f(x)+x+x", "x^3+x+x+x+x"]);
  });

  it.each([
    [["nSolve(-x^3+8*x^2+4*x+2=0,x=0)"], "8.49837"],
    [["Define r(a)=nSolve(-x^3+8*x^2+4*x+a=0,x=0)", "r(2)"], "8.49837"],
    [["nSolve(ℯ^x=0,x=1)"], '"No solution found"'],
    [["nSolve(ℯ^x=0,x)"], '"No solution found"'],
    [["solve(sin(x)=x,x)"], "x=0."],
    [["solve(sin(x-3)=x-3,x)"], "x=3."],
  ])("%j is %s, whatever random numbers Giac starts from", async (lines, want) => {
    await run(...lines);
    const found: string[] = [];
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      await giac(`srand(${seed})`);
      const r = await evaluate(lines.at(-1)!, giac, { settings: DEFAULT_SETTINGS });
      found.push(r.ok ? r.outputText : r.error);
    }
    expect([...new Set(found)]).toEqual([want]);
  });

  // As on a real CX II CAS, but where its own numbers run out it gives that place: −3321.93 for 2^x=0, 2302.59 for ℯ^(−x)=0.
  it.each([
    ["nSolve(2^x=0,x)", '"No solution found"'],
    ["nSolve(2^x=0,x=1)", '"No solution found"'],
    ["nSolve(ℯ^x=0,x,-100,100)", '"No solution found"'],
    ["nSolve(ℯ^x=0,x,-50)", '"No solution found"'],
    ["nSolve(ℯ^x*(x+3)=0,x,-50,10)", "-3."],
    ["nSolve(2^x=0,x,-1000,100)", '"No solution found"'],
    ["nSolve(ℯ^(-x)=0,x,1)", '"No solution found"'],
    ["nSolve(0.5^x=0,x,0,2000)", '"No solution found"'],
    ["nSolve(abs(x)-x=0,x,1,5)", "1."],
    ["nSolve(√(x)=0,x,-3,5)", "0."],
  ])("%s is %s, not where the function has died away", async (line, want) => {
    expect((await run(line)).said).toBe(want);
  }, 20_000);

  it("leaves the student's own random numbers random, and what RandSeed starts the same", async () => {
    const draws = async () => {
      const out: string[] = [];
      for (const l of ["RandSeed 7", "nSolve(x^3=2,x)", "rand()", "nSolve(x^3=2,x)", "rand()"]) {
        const r = await evaluate(l, giac, { settings: DEFAULT_SETTINGS });
        out.push(r.ok ? r.outputText : r.error);
      }
      return [out[2], out[4]];
    };
    const first = await draws();
    expect(first[0]).not.toBe(first[1]);
    expect(await draws()).toEqual(first);
  });

  it("answers the same once it's replayed", async () => {
    const { defs } = await run("Define h(s,x)=expr(s&\"+1\")", "Define q(x)=x*k|k=2");
    await giac("restart");
    for (const c of [...setupCommands(DEFAULT_SETTINGS), ...defs]) await giac(c);
    const answer = async (l: string) => ((r) => (r.ok ? r.outputText : r.error))(await evaluate(l, giac, { settings: DEFAULT_SETTINGS }));
    expect([await answer('h("x",3)'), await answer("q(5)")]).toEqual(["4", "10"]);
  });

  it.each([
    [["Define h(s,x)=expr(s&\"+1\")", 'h("x",3)'], "4"],
    [["Define h(s,x)=expr(s&\"+1\")", 'h("x^2",3)'], "10"],
    [["Define h(s,x)=expr(s&\"+1\")", 'h("y",3)'], "y+1"],
    [["Define h(s,x)=expr(s&\"+1\")", '"x"→t', "2*h(t,3)"], "8"],
    [["Define h(s,x)=expr(string(x)&s)", 'h("+1",3)'], "4"],
    [["Define h(x)=expr(\"x+1\")", "7→x", "h(3)"], "4"],
    [["Define h(s,x)=derivative(expr(s),x)", 'h("x^2",y)'], "2*y"],
    [["Define f(x)=x^2|x=3", "f(2)"], "9"],
    [["Define f(x)=derivative(x^3,x)|x=2", "f(5)"], "12"],
    [["Define f(x)=x*k|x=3 and k>0", "4→k", "f(2)"], "12"],
  ])("%j is %s", async (lines, want) => expect((await run(...lines)).said).toBe(want));

  it.each([
    [["Define g(x)=ℯ^(i*x)", "g(2)"], "ℯ^(2*i)"],
    [["Define g(x)=ℯ^(i*x)", "g(π/3)"], "1/2+√(3)/2*i"],
    [["Define g(x)=x+i", "Define h(x)=2*g(x)", "h(2)"], "4+2*i"],
    [["Define g(x)=Func:Local z:x+2i→z:Return z:EndFunc", "g(3)"], "3+2*i"],
    [["Define g(x)=cZeros(x^2+1,x)", "g(2)"], "{i,-i}"],
    [["cZeros(x^2+1,x)[1]"], "i"],
    // √n·i with no number before it comes after its opposite.
    [["cZeros(x^2+2*x+3,x)"], "{-1-√(2)*i,-1+√(2)*i}"],
    [["cZeros(x^2+x+1,x)"], "{-1/2+√(3)/2*i,-1/2-√(3)/2*i}"],
    [["cZeros(x^4+3*x^2+2,x)"], "{-√(2)*i,√(2)*i,i,-i}"],
    [["cZeros(x^2+2.*x+2,x)"], "{-1.+i,-1.-i}"],
    [["cZeros(-x^2+2.25*x-5,x)"], "{1.125+1.93245*i,1.125-1.93245*i}"],
    // Eigenvalues and eigenvectors, in one order wherever they're used.
    [["eigVc([[2,1][1,2]])"], "[[0.707107,-0.707107][0.707107,0.707107]]"],
    [["eigVl([[3,8][1,2]])→l", "l"], "{5.37228,-0.372281}"],
    [["eigVl([[3,8][1,2]])*2"], "{10.7446,-0.744563}"],
    [["[[3,8][1,2]]→m", "eigVc(m)→p", "p^(-1)*m*p"], "[[5.37228,0.][0.,-0.372281]]"],
    // Pairs from the highest real part down, 2·i in its place among them; a binomial's i last; z⁴=−16 from the lowest.
    [["cZeros(x^4+4,x)"], "{1+i,1-i,-1+i,-1-i}"],
    [["cZeros((x^2+4)*(x^2+2*x+5)*(x-1),x)"], "{2*i,-2*i,-1+2*i,-1-2*i,1}"],
    [["cZeros((x^2+x+2)*(x^2+x+1),x)"], "{-1/2+√(7)/2*i,-1/2-√(7)/2*i,-1/2+√(3)/2*i,-1/2-√(3)/2*i}"],
    [["cZeros(x^6+1,x)"], "{√(3)/2+1/2*i,√(3)/2-1/2*i,-√(3)/2+1/2*i,-√(3)/2-1/2*i,i,-i}"],
    [["cZeros(x^4+16,x)"], "{-√(2)-√(2)*i,-√(2)+√(2)*i,√(2)-√(2)*i,√(2)+√(2)*i}"],
    [["cSolve(x^3+8=0,x)"], "x=1-√(3)*i or x=1+√(3)*i or x=-2"],
    [["cSolve(x^2=b,x)"], "x=-√(b) or x=√(b)"],
    [["cPolyRoots(x^2+2,x)[1]"], "-√(2)*i"],
    [["cZeros(x^2+2,x)*2"], "{-2*√(2)*i,2*√(2)*i}"],
    [["cZeros(x^2+2,x)→z", "z[1]"], "-√(2)*i"],
    [["cZeros(x^2+2,x)→z", "z*2"], "{-2*√(2)*i,2*√(2)*i}"],
    [["{√(-4),1}"], "Error: The result isn't a real number"],
    [["Define m(x)=√(x)", "m(-1)"], "Error: The result isn't a real number"],
    [["Define m(x2i)=√(x2i)", "m(-1)"], "Error: The result isn't a real number"],
  ])("answers with i in Real mode only where the function has it: %j is %s", async (lines, want) => expect((await run(...lines)).said).toBe(want));

  it.each([
    [["Define g(x)=cSolve(x^2+1=0,x)", "g(2)"], "false"],
    [["Define g(x)=cSolve(x^2+1=0,x)", "g(π)"], "false"],
    [["Define g(x)=cSolve(x^2=4,x)", "g(2)"], "true"],
    [["Define g(x)=not cSolve(x^2=1,x)", "g(2)"], "true"],
    [["Define g(x)=cSolve(k*x=1,x)", "g(3)"], "3=1/k"],
    [["Define g(x)=cSolve(x^2+1=0 and y=x,{x,y})", "g(2)"], "false"],
    [["Define g(x)=cSolve(y^2=x,y)", "g(-4)"], "y=2*i or y=-2*i"],
    [["Define g(x)=solve(x^2=4,x)", "g(2)"], "Error: Expected a variable name"],
    [["cSolve(4=4,2)"], "Error: Expected a variable name"],
  ])("asks whether a number is a solution of a cSolve for the parameter: %j is %s", async (lines, want) => expect((await run(...lines)).said).toBe(want));

  it("forgets a program's lines with Clear a–z", async () => {
    const { said, defs } = await run("Define p()=Prgm:Disp 1:EndPrgm", "ClearAZ", "p()");
    expect(said).toBe("p");
    expect(definedSources(defs).size).toBe(0);
  });
});
