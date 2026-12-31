// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Functions of a whole matrix, and commands that go down its columns, on the
 * engine, against answers checked on a real CX II CAS:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-square
 */
import { beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, evaluate, setupCommands, type Giac, type Settings } from "./evaluate";

const on = import.meta.env.MODE === "bench" || process.env.AXIOM_BENCH === "1";
let giac: Giac;
/** The last of some entries' answers, in a new document. */
async function answer(lines: string, settings: Partial<Settings> = {}): Promise<string> {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  await giac("restart");
  for (const c of setupCommands(s)) await giac(c);
  let out = "";
  for (const line of lines.split(" ; ")) {
    const r = await evaluate(line, giac, { settings: s, typed: true });
    out = r.ok ? r.outputText : r.error;
  }
  return out;
}

describe.skipIf(!on)("matrices on the engine", () => {
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });

  it.each([
    ["√([[2,1][1,2]])", "[[1.36603,0.366025][0.366025,1.36603]]"],
    ["[[2,1][1,2]]^(1/2)", "[[1.36603,0.366025][0.366025,1.36603]]"],
    ["√([[4,0][0,9]])", "[[2.,0.][0.,3.]]"],
    ["2^[[1,2][2,1]]", "[[4.25,3.75][3.75,4.25]]"],
    ["1^[[1,2][2,1]]", "[[1.,0.][0.,1.]]"],
    ["sin([[1,2][3,4]])", "[[-0.465581,-0.148424][-0.222637,-0.688218]]"],
    ["sin([[1,2][3,4]])*x", "[[-0.465581*x,-0.148424*x][-0.222637*x,-0.688218*x]]"],
    ["tan⁻¹([[1,2][2,1]])", "[[0.231824,1.01722][1.01722,0.231824]]"],
    ["log([[2,1][1,2]],2)", "[[0.792481,0.792481][0.792481,0.792481]]"],
    ["sec([[1,2][2,1]])", "[[0.420354,-1.43046][-1.43046,0.420354]]"],
    // Its eigenvalues are ±i, and its functions are real.
    ["2^[[0,-1][1,0]]", "[[0.769239,-0.638961][0.638961,0.769239]]"],
    ["ln([[0,-1][1,0]])", "[[0.,-1.5708][1.5708,0.]]"],
    ["[[2,1][1,2]]^2.", "[[5,4][4,5]]"],
    ["[[2,1][1,2]]→m ; √(m)", "[[1.36603,0.366025][0.366025,1.36603]]"],
    ["Define f(x)=2^x ; f([[2,1][1,2]])", "[[5.,3.][3.,5.]]"],
    ["Define f(x)=2^x ; f({1,2})", "{2,4}"],
    ["√([[1,1][0,1]])", "Error: This matrix has no diagonal form"],
    ["√([[1,2][3,4]])", "Error: The result isn't a real number"],
    ["sin([1,2])", "Error: Needs a square matrix"],
    ["sin([[a,0][0,b]])", "Error: Wrong kind of input"],
  ])("%s is %s", async (lines, want) => {
    expect(await answer(lines)).toBe(want);
  });
  it("has complex ones in Rectangular, and none in degrees", async () => {
    expect(await answer("√([[1,2][3,4]])", { complex: "rect" })).toBe("[[0.553689+0.464394*i,0.806961-0.212426*i][1.21044-0.31864*i,1.76413+0.145754*i]]");
    expect(await answer("sin([[1,2][2,1]])", { angle: "deg" })).toBe("Error: Domain error");
  });

  it.each([
    ["sum([3,8])", "[3,8]"],
    ["[3,8]→v ; max(v)", "[3,8]"],
    ["median([[1,2][3,4]])", "[2,3]"],
    ["mean([[1,x][y,4]])", "[(y+1)/2,(x+4)/2]"],
    ["varSamp([[1,2][3,5]])", "[2,9/2]"],
    ["cumulativeSum([[1,2][3,5]])", "[[1,2][4,7]]"],
    ["sum([[1,2][3,4][5,6]],2,3)", "[8,10]"],
    ["stDevSamp([3,8])", "Error: Dimension error"],
    ["sum({1,2,3},2,5)", "Error: Domain error"],
    ["[3,8][1]", "[3,8]"],
    ["[[1,2][3,4]]→m ; m*m[1]", "Error: Dimension error"],
    ["[[1,2][3,4]]*[[1,2][3,4]][1]", "Error: Dimension error"],
  ])("%s goes down the columns: %s", async (lines, want) => {
    expect(await answer(lines)).toBe(want);
  });

  it.each([
    ["Define f(x)=piecewise(x^2,x<0,2*x,x≥0) ; f({-1,2})", "undef"],
    ["Define f(x)=when(x<0,x^2,2*x) ; f({-1,2})", "{-2,4}"],
    ["Define f(x)=when(x<0,x^2,2*x) ; {-1,2}→l ; f(l)", "{-2,4}"],
  ])("%s asks the whole list: %s", async (lines, want) => {
    expect(await answer(lines)).toBe(want);
  });

  it.each([
    ["constructMat(p*q,p,p,2,3)", "[[q,2*q,3*q][q,2*q,3*q]]"],
    ["exp▶list(x=1 and y=2 or x=3 and y=4,{x,y})", "[[3,4][1,2]]"],
    ["exp▶list(solve({y=x^2,y=x+2},{x,y}),{x,y})", "[[2,4][-1,1]]"],
    ["exp▶list(solve(x^2=4,x),x)", "{-2,2}"],
    ["trace([[1,2,3][4,5,6]])", "Error: Needs a square matrix"],
    ["diag([[1,2][3,4]])", "[1,4]"],
    ["diag([[1,2,3][4,5,6]])", "Error: Needs a square matrix"],
    ["subMat([[1,2][3,4]],1,1,3,3)", "Error: Domain error"],
    ["subMat([[1,2][3,4]],2,1,1,2)", "[[1,2][3,4]]"],
    ["rowDim([1,2,3])", "1"],
    ["[1,2,3]→m ; colDim(m)", "3"],
    ["list▶mat({1,2,3},2)", "[[1,2][3,0]]"],
  ])("%s is %s", async (lines, want) => {
    expect(await answer(lines)).toBe(want);
  });
});
