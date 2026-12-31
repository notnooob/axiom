// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * expr( and string(, functions of a list, and what a matrix can hold, against
 * answers checked on a real CX II CAS. They need the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-parts
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fromGiacText, parse, toGiacText } from "../math/ast";
import { print } from "../math/print";
import { DEFAULT_SETTINGS, evaluate, type Giac } from "./evaluate";
import { textCalls } from "./eval-parts";

describe("Text sent to the engine", () => {
  it("carries what Giac respells inside a string as other characters, and back", () => {
    const text = "x²≥2 × √(π) → ▶ a±b °";
    const sent = toGiacText(text);
    expect(sent).not.toMatch(/[²≥×√→▶±°]/);
    expect(fromGiacText(sent)).toBe(text);
    expect(toGiacText("abc é ü")).toBe("abc é ü");
  });
});

describe("expr( and string(", () => {
  const never = async (): Promise<never> => {
    throw new Error("asked the engine");
  };
  const read = async (t: string) => {
    const a = await textCalls(parse(t), never, never, async () => null);
    return "typed" in a ? a : print(a);
  };
  it("reads expr's string as it would be typed", async () => {
    expect(await read('expr("[1,2;3,4]")')).toEqual({ typed: "[1,2;3,4]" });
    expect(await read('det(expr("[1,2;3,4]"))+1')).toBe("det([[1,2][3,4]])+1");
    await expect(read('1+expr("2+")')).rejects.toThrow();
  });
  it("leaves one whose variable has its value later", async () => {
    expect(await read("seq(string(k),k,1,3)")).toBe("seq(string(k),k,1,3)");
    expect(await read("string(x)|x=2")).toBe("string(x)|x=2");
  });
});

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

  /** The last line's answer, or its error. */
  const answer = async (...lines: string[]) => {
    let out = "";
    for (const l of lines) {
      const r = await evaluate(l, giac, { settings: DEFAULT_SETTINGS });
      out = r.ok ? print(r.output) : r.error;
    }
    return out;
  };

  it.each([
    ['expr("[1,2;3,4]")', "[[1,2][3,4]]"],
    ['expr("[[1,2][3,4]]")', "[[1,2][3,4]]"],
    ['expr("{1,2}")+1', "{2,3}"],
    ['2*expr("3+4")', "14"],
    ["string([1,2;3,4])", '"[[1,2][3,4]]"'],
    ["string([1,2,3])", '"[[1,2,3]]"'],
    ["string({1,2})", '"{1,2}"'],
    ["string(√(2))", '"√(2)"'],
    ["string(1=1)", '"true"'],
    ["string(1/3.)", '"0.333333"'],
    ['left("x≥2",2)', '"x≥"'],
    ['dim("cm²")', "3"],
    ['"a≈b"', '"a≈b"'],
  ])("%s is %s", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });

  it("has nothing to do for an empty expr, and rounds to a fraction in Exact mode", async () => {
    expect(await answer('expr("")')).toBe("Done");
    const r = await evaluate("round(1/3,2)", giac, { settings: { ...DEFAULT_SETTINGS, mode: "exact" } });
    expect(r.ok && r.outputText).toBe("33/100");
  });

  it("runs what expr's string does", async () => {
    expect(await answer('expr("Define exf(x)=x^2")', "exf(3)")).toBe("9");
  });

  it.each([
    ["nCr({4,5},2)", "{6,10}"],
    ["nCr({1/2,5},2)", "{-1/8,10}"],
    ["nPr({4,5},{2,3})", "{12,60}"],
    ["gcd({12,18},6)", "{6,6}"],
    ["lcm({4,6},{6,9})", "{12,18}"],
    ["log({10,100},10)", "{1,2}"],
    ["nCr([4,5;6,7],2)", "[[6,10][15,21]]"],
    ["{1,2}≤{1,3}", "{true,true}"],
  ])("%s is %s, element by element", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });

  it("keeps a solve's equation in a list or matrix, and takes a side of one", async () => {
    expect(await answer("[solve(x=1,x),2]")).toBe("[x=1,2]");
    expect(await answer("{solve(x^2=1,x),2}")).toBe("{x=-1 or x=1,2}");
    expect(await answer("[1,solve(x^2=2,x);3,4]")).toBe("[[1,x=-√(2) or x=√(2)][3,4]]");
    expect(await answer("[solve(x^2=-1,x),2]")).toBe("[false,2]");
    expect(await answer("right(solve(x=1,x))+2")).toBe("3");
  });

  it("puts in a condition kept in a variable", async () => {
    expect(await answer("x=1→w", "x^2+1|w")).toBe("2");
    expect(await answer("x=1→w", "x*y|y=3 and w")).toBe("3");
    expect(await answer("x>0→w", "solve(x^2=4,x)|w")).toBe("x=2");
    expect(await answer("5→w", "x|w")).toBe("Error: Invalid constraint");
  });

  it("reads a string handed to a function, with the function's own x", async () => {
    expect(await answer("Define h3(s,x)=expr(s)", 'h3("x^2",3)')).toBe("9");
    expect(await answer("Define h3(s,x)=expr(s)", '"x+1"→t', "h3(t,y)")).toBe("y+1");
    expect(await answer("Define h9(s,x)=expr(s)+x", 'h9("x^2",3)')).toBe("12");
    expect(await answer("Define h6(s,x)=Func:Return expr(s):EndFunc", 'h6("x^2",3)')).toBe("9");
  });

  it.each(["completeSquare({x^2+2x,x^2+4x+1},x)", "isPrime({3,4})"])("refuses %s", async (entry) => {
    expect(await answer(entry)).toBe("Error: Wrong kind of input");
  });
  it.each(["log([10,100],10)", "ln([1,2])"])("wants a square matrix for %s", async (entry) => {
    expect(await answer(entry)).toBe("Error: Needs a square matrix");
  });

  it("works a list's logs out as each on its own, and says 3.5 isn't prime", async () => {
    expect(await answer("log(8,{2,4})")).toBe("{3,3/2}");
    expect(await answer("isPrime(3.5)")).toBe("false");
    expect(await answer("string(1,2)")).toBe("Error: Argument error");
  });

  it("reads a list by its name, and refuses two of different sizes", async () => {
    expect(await answer("{4,5}→nl", "nCr(nl,2)")).toBe("{6,10}");
    expect(await answer("nCr({4,5},{1,2,3})")).toBe("Error: Sizes do not match");
    expect(await answer("normPdf({0,0},0,1)")).toBe("{0.398942,0.398942}");
  });

  it.each([
    ["[1=1,2;3,4]", "[[true,2][3,4]]"],
    ["[1,[2,3]]", "Error: Wrong kind of input"],
    ["[{1,2},3]", "Error: Wrong kind of input"],
    ["{{1,2},{3,4}}", "[[1,2][3,4]]"],
  ])("a cell: %s is %s", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });

  it.each([
    ["{1.5,π/6}*180/π", "{85.9437,30}"],
    ["{x}*x^2", "{x^3}"],
    ["{(2*x+2)/(x+1)}", "{2}"],
    ["{1/x,1/(x+1)}+1/x", "{2/x,1/(x+1)+1/x}"],
    ["seq((x^2-n^2)/(x-n),n,1,3)", "{x+1,x+2,x+3}"],
    ["[x,1]*x", "[x^2,x]"],
    ["[1.5,1/3]", "[1.5,1/3]"],
    ["[[1.5,1/3][√(2),x]]", "[[1.5,1/3][√(2),x]]"],
    ["{0.5*x,1}*2", "{x,2}"],
    ["dotP([x,1],[x,2])", "x^2+2"],
    ["crossP([x,1,x],[1,x,2])", "[2-x^2,-x,x^2-1]"],
    ["mean({x,3*x})", "2*x"],
    ["cumulativeSum({x,2*x,x})", "{x,3*x,4*x}"],
    ["abs([[1,-2][x,4]])", "[[1,2][abs(x),4]]"],
  ])("each value worked out: %s is %s", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });

  it.each([
    ["[1,2].*[3,4]", "[3,8]"],
    ["[1,2].+[3,4].*[2,2]", "[7,10]"],
    ["5 .-[1,2]", "[4,3]"],
    ["[1,2]./[0,1]", "[undef,2]"],
    ["[[1,2][3,4]].^2", "[[1,4][9,16]]"],
    ["[[1,2][3,4]].^(-1)", "[[1,1/2][1/3,1/4]]"],
    ["{1,2}.*{3,4}", "{3,8}"],
    ["[x,y].^2|x=3", "[9,y^2]"],
    ["x.*y", "x*y"],
    ["2.+3", "5."],
    ["[1,2].*[3,4,5]", "Error: Sizes do not match"],
    ["[1,2].*{3,4}", "Error: Sizes do not match"],
  ])("element by element: %s is %s", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });

  it.each([
    ["[[1][2]]*[3,4]", "[[3,4][6,8]]"],
    ["[1,2]*[[3][4]]", "[11]"],
    ["[1,2]*[[1,2][3,4]]", "[7,10]"],
    ["[[1,2][3,4]]*[5,6]", "Error: Dimension error"],
    ["[1,2]^2", "Error: Dimension error"],
    ["[[1,2,3][4,5,6]]^2", "Error: Dimension error"],
    ["1/[[1,2][3,4]]", "Error: Wrong kind of input"],
    ["[1,2]*{1,2}", "Error: Wrong kind of input"],
  ])("a product with a row: %s is %s", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });
  it("and one kept in a variable", async () => {
    expect(await answer("[5,6]→rw", "[[1,2][3,4]]*rw")).toBe("Error: Dimension error");
    expect(await answer("[[1][2]]→cl", "cl*[3,4]")).toBe("[[3,4][6,8]]");
    expect(await answer("DelVar rw,cl")).toBe("Done");
  });

  it.each([
    ["{x=1 or x=2,3}", "{x=1 or x=2,3}"],
    ["[x=1 or x=2,3]", "[x=1 or x=2,3]"],
    ["{x=1 or x=2,3}|x=1", "{true,3}"],
    ["{x<1,3}", "{x<1,3}"],
    ["{not x=1,2}", "{x≠1,2}"],
    ["{nSolve(x^2=4,x),3}", "{2.,3}"],
    ["{nSolve(x^2=-1,x),1}", '{"No solution found",1}'],
    ["{deSolve(y'=x and y(0)=1,x,y)}", "{y=(x^2+2)/2}"],
    ["{zeros(x^2-1,x)}", "[-1,1]"],
    ["{factor(12),2}", "{2^2*3,2}"],
    ["{when(x>1,1,2),3}", "{piecewise(1,x>1,2,x≤1),3}"],
    ["{domain(√(x),x)}", "{0≤x<∞}"],
    ["{5→a,2}", "Error: Syntax"],
    ["[a:=5,2]", "Error: Syntax"],
    ["{1,,2}", "Error: Syntax"],
    ["augment({x=1 or x=2},{3})", "{x=1 or x=2,3}"],
    ["augment(zeros(x^2-1,x),{3})", "{-1,1,3}"],
    ["augment([1;2],[3;4])", "[[1,3][2,4]]"],
    ["augment({1,2},[3,4])", "Error: Wrong kind of input"],
    ["augment(1,{2})", "Error: Wrong kind of input"],
    ["augment({1},{2},{3})", "Error: Too many arguments"],
    ["colAugment([1,2],[3,4])", "[[1,2][3,4]]"],
    ["{1,2,3}[x]", "{1,2,3}[x]"],
    ["{1,2,3}[0]", "Error: Dimension error"],
    ["{1,2,3}[1.5]", "Error: Dimension error"],
    ["Σ({1,2,3}[k],k,1,3)", "6"],
    ["round(π,13)", "Error: Domain error"],
    ["round(π,-1)", "Error: Domain error"],
    ["log(8,2,3)", "Error: Too many arguments"],
    // Nothing is left of a number where the condition is false.
    ["x|false", "undef"],
    ["x=1|false", "false"],
    ["{1,2}|false", "{1,2}"],
    ["{2*x=4|x>1,3}", "{2*x=4,3}"],
  ])("each value on its own: %s is %s", async (entry, want) => {
    expect(await answer(entry)).toBe(want);
  });
  it("keeps the values of a list with an nSolve in it", async () => {
    expect(await answer("{nSolve(x^2=4,x),3}→nl", "nl")).toBe("{2.,3}");
    expect(await answer("DelVar nl")).toBe("Done");
  });

  it("defines a function that uses det, mean or dotP, with its parameter in a matrix", async () => {
    // Giac writes the program back, and in it Axiom's own "Error: …" texts.
    expect(await answer("Define mdet(a)=Func:Return det([a,1;2,3]):EndFunc")).toBe("Done");
    expect(await answer("mdet(5)")).toBe("13");
    expect(await answer("Define mavg(a)=Func:Return mean({a,3}):EndFunc", "mavg(5)")).toBe("4");
  });
});
