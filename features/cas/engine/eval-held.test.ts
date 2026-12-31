// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Functions left as they are while a letter in them has no value, and what a
 * product, a factorial, a max or a log of letters comes to, each checked on a
 * real CX II CAS. Through the engine:
 *
 *   AXIOM_BENCH=1 npx vitest run features/cas/engine/eval-held
 */
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { canonical } from "./canonical";
import { DEFAULT_SETTINGS, evaluate, type Giac, type Settings } from "./evaluate";

const shown = (t: string) => print(parse(t));

describe("Factorials, max and logs written the handheld's way", () => {
  it.each([
    ["(n+2)!", "(n+1)*(n+2)*n!"],
    ["(n-1)!", "n!/n"],
    ["(n-2)!", "n!/(n*(n-1))"],
    ["(n-3)!", "(n-3)!"],
    ["(5-x)!", "(5-x)!"],
    ["n!/(n-2)!", "n*(n-1)"],
    ["(n+1)!/n!", "n+1"],
    ["n*(n-1)!", "n!"],
    ["((n+1)!)^2/(n!)^2", "(n+1)^2"],
    ["max(x,2)", "max(2,x)"],
    ["max(x,-3)", "max(-3,x)"],
    ["max(a,b)", "max(b,a)"],
    ["max(x^2,x)", "max(x,x^2)"],
    ["max(x+1,2*x)", "max(2*x,x+1)"],
    ["min(-x,x)", "min(x,-x)"],
    ["log(2)*x", "x*log(2)"],
    ["ln(2)*x", "ln(2)*x"],
    ["log(3)*2^x", "2^x*log(3)"],
  ])("%s is %s", (typed, answer) => {
    expect(print(canonical(parse(typed)))).toBe(shown(answer));
  });
});

describe.runIf(process.env.AXIOM_BENCH)("On the engine, as the handheld answers", () => {
  let giac: Giac;
  beforeAll(async () => {
    // @ts-expect-error a plain script, without types
    giac = (await (await import("../../../scripts/node-engine.ts")).nodeEngine()).giac;
  });

  const run = async (entry: string, settings: Partial<Settings> = {}): Promise<string> => {
    let last = "";
    for (const line of entry.split(" : ")) {
      const r = await evaluate(line, giac, { settings: { ...DEFAULT_SETTINGS, ...settings } });
      last = r.ok ? r.outputText : r.error;
      if (r.ok && r.definition) await giac(r.definition);
    }
    return last;
  };

  it.each([
    ["isPrime(x)", "isPrime(x)"],
    ["isPrime(x)|x=7", "true"],
    ["isPrime({x,2})", "isPrime({x,2})"],
    ["isPrime(7)", "true"],
    ["isPrime(7/2)", "false"],
    ["2*iPart(x)+iPart(x)", "3*iPart(x)"],
    ["round(x,2)", "round(x,2.)"],
    ["round(x,2)|x=1.2345", "1.23"],
    ["round(x,{1,2})", "round(x,{1,2})"],
    ["gcd(x,2)", "gcd(x,2)"],
    ["gcd(x,6)|x=9", "3"],
    ["binomPdf(n,p,3)", "binomPdf(n,p,3)"],
    ["nInt(x^2,x,0,1)", "0.333333"],
    ["nInt(x^2,x,0,a)", "nInt(x^2,x,0,a)"],
    ["log(x)", "log(x)"],
    ["log(2^x)", "x*log(2)"],
    ["log(8,x)", "3*log(2,x)"],
    ["log(8,2)", "3"],
    ["log(2/3)", "-log(3/2)"],
    ["log(x)▶ln", "ln(x)/(ln(10))"],
    ["10^(2*log(x))", "x^2"],
    ["d(log(x),x)", "log(ℯ)/x"],
    ["d(log(x,2),x)", "log(ℯ,2)/x"],
    ["d(x*log(x),x)", "log(x)+log(ℯ)"],
    ["cot⁻¹(-1)", "3*π/4"],
    ["cot⁻¹(-2)", "π-tan⁻¹(1/2)"],
    ["cot⁻¹(-2.)", "2.67795"],
    ["cot⁻¹({1,-1})", "{π/4,3*π/4}"],
    ["cot⁻¹(x)|x=-1", "3*π/4"],
    ["Define f(x)=cot⁻¹(x) : f(-1)", "3*π/4"],
    ["nCr(5,x)", "120/(x!*(5-x)!)"],
    ["nCr(n,n-1)", "n"],
    ["(n+1)!-n!", "n*n!"],
    ["Σ(nCr(5,k),k,0,5)", "32"],
    ["iPart(x^2)", "floor(x^2)"],
    ["iPart(√(x))", "iPart(√(x))"],
    ["isPrime(±3)", "Error: Domain error"],
    ["inString(x)", "Error: Argument error"],
    ["sinh⁻¹(2)", "sinh⁻¹(2)"],
    ["sinh⁻¹(-1/2)", "-sinh⁻¹(1/2)"],
    ["cosh⁻¹(x)|x=3", "cosh⁻¹(3)"],
    ["cosh⁻¹(1/2)", "Error: The result isn't a real number"],
    ["csch⁻¹(x)", "sinh⁻¹(1/x)"],
    ["sech⁻¹(1/2)", "cosh⁻¹(2)"],
    ["csch⁻¹({1,2})", "{sinh⁻¹(1),sinh⁻¹(1/2)}"],
    ["sinh⁻¹(0)", "0"],
    ["sinh⁻¹(2.)", "1.44364"],
    ["sinh(sinh⁻¹(2))", "2"],
    ["max(1,2,3)", "Error: Too many arguments"],
    ["max({1,2,3})", "3"],
  ])("%s is %s", async (entry, answer) => {
    expect(await run(entry)).toBe(answer);
  });

  it("works cot⁻¹ in the document's angle", async () => {
    await giac("angle_radian:=0");
    expect(await run("cot⁻¹(-1)", { angle: "deg" })).toBe("135");
    await giac("angle_radian:=1");
  });

  it.each([
    ["p or false", "p"],
    ["p and not p", "false"],
    ["not x>3", "x≤3"],
    ["not(x>1 and x<3)", "x≤1 or x≥3"],
    ["x>1 and x<3", "1<x<3"],
    ["x>1 and x>3", "x>3"],
    ["x>1 xor x<3", "x≤1 or x≥3"],
    ["x>3 or x<5", "true"],
    ["x≥2 and x≤2", "x=2"],
    ["x=1 and x>3", "false"],
    ["not(x=1 or x=2)", "x≠1 and x≠2"],
    ["x>1 and y>2", "x>1 and y>2"],
    ["6 and 3", "2"],
  ])("%s is %s", async (entry, answer) => {
    expect(await run(entry)).toBe(answer);
  });
});
