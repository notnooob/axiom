// SPDX-License-Identifier: GPL-3.0-or-later
/** Square roots in an answer, each form checked on a real CX II CAS. */
import { describe, expect, it } from "vitest";
import { parse, type Ast } from "../math/ast";
import { print } from "../math/print";
import { canonical } from "./canonical";

const written = (s: string) => print(canonical(parse(s)));

describe("Square roots", () => {
  it.each([
    // Whole squares out, no fraction left under the root.
    ["√(8*x)", "2*√(2*x)"],
    ["√(4*x)", "2*√(x)"],
    ["√(4*x^2+4)", "2*√(x^2+1)"],
    ["√(2*x+2)", "√(2*(x+1))"],
    ["√(9-3*x)", "√(-3*(x-3))"],
    ["√(4-8*x)", "2*√(1-2*x)"],
    ["√(x/2)", "√(2*x)/2"],
    ["√(x+1/2)", "√(2*(2*x+1))/2"],
    ["√(1-x^2/9)", "√(9-x^2)/3"],
    ["√(4*a/b)", "2*√(a/b)"],
    ["√(2*√(3)+2)", "√(2*(√(3)+1))"],
    ["√(-√(2)+2)", "√(2-√(2))"],
    // A number's root joins the letters' one.
    ["√(2)*√(a)", "√(2*a)"],
    ["√(6)*√(x)/3", "√(6*x)/3"],
    ["√(2)*√(a)*√(b)", "√(a)*√(2*b)"],
    ["√(2)*√(x)*√(x+1)", "√(2*x)*√(x+1)"],
    ["√(2*x)*√(3*y)", "√(x)*√(6*y)"],
    ["√(2)*√(5-2*x)", "√(-2*(2*x-5))"],
    ["√(π)*√(x)", "√(π*x)"],
    ["√(2)*√(4*n*π+π)/2", "√(2*(4*n+1)*π)/2"],
    ["√(2)*√(-3*x-2)", "√(-2*(3*x+2))"],
    ["-√(a)*2^(1/2)", "-√(2*a)"],
    // Beside its own power it's a power.
    ["√(2)*√(x)*x", "√(2)*x^(3/2)"],
    ["√(2*x)*√(3*x)", "√(6)*x"],
    // Under the bar.
    ["1/√(2*x)", "√(2)/(2*√(x))"],
    ["√(x)/(√(2)*x)", "√(2)/(2*√(x))"],
    ["(√(2)*√(x))^(-1)", "√(2)/(2*√(x))"],
    ["√(x)/√(2)", "√(2*x)/2"],
    ["√(6*x)/√(2)", "√(3*x)"],
    ["√(x/π)", "√(x)/(√(π))"],
    ["-3/(√(2)*√(-3*x-2))", "-3*√(2)/(2*√(-3*x-2))"],
    // Left as they are.
    ["√(x)*√(y)", "√(x)*√(y)"],
    ["√(2.5*x)", "√(2.5*x)"],
    ["√(1-x)", "√(1-x)"],
  ])("%s is written %s", (typed, want) => expect(written(typed)).toBe(want));
});

type C = [number, number];
const mul = ([a, b]: C, [c, d]: C): C => [a * c - b * d, a * d + b * c];
const inv = ([a, b]: C): C => [a / (a * a + b * b), -b / (a * a + b * b)];
const power = (z: C, k: number): C => {
  const [r, t] = [Math.hypot(...z) ** k, Math.atan2(z[1] === 0 ? 0 : z[1], z[0]) * k];
  return [r * Math.cos(t), r * Math.sin(t)];
};
function value(a: Ast, x: number): C {
  switch (a.k) {
    case "num":
      return [Number(a.v), 0];
    case "sym":
      return [a.name === "π" ? Math.PI : a.name === "x" ? x : 1.7 - x, 0];
    case "neg":
      return mul([-1, 0], value(a.a, x));
    case "call":
      return power(value(a.args[0]!, x), 0.5);
    case "bin": {
      const [p, q] = [value(a.a, x), value(a.b, x)];
      if (a.op === "*") return mul(p, q);
      if (a.op === "/") return mul(p, inv(q));
      if (a.op === "^") return power(p, q[0]);
      return a.op === "+" ? [p[0] + q[0], p[1] + q[1]] : [p[0] - q[0], p[1] - q[1]];
    }
    default:
      throw new Error(a.k);
  }
}

it("Rewriting a root never changes what it's worth, on either side of zero", () => {
  // A small fixed generator: the same products every run.
  let seed = 7;
  const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const inside = ["x", "2*x", "-3*x", "x+1", "2-6*x", "-2*x-4", "8*y", "x*y", "x/2", "12", "2", "π", "x/3+1/2", "3*x^2+3", "4*x/9"];
  const beside = ["x", "x^2", "y", "3", "x+1", "2/3"];
  for (let i = 0; i < 1500; i++) {
    const factors = Array.from({ length: 1 + next(3) }, () => `√(${inside[next(inside.length)]})`);
    if (next(2)) factors.push(`(${beside[next(beside.length)]})`);
    const text = factors.reduce((s, f) => `${s}${next(3) ? "*" : "/"}${f}`, next(2) ? "1" : "-5");
    const out = written(text);
    for (const x of [0.37, 5.1, -0.83, -6.2]) {
      const [p, q] = [value(parse(text), x), value(parse(out), x)];
      expect(Math.hypot(p[0] - q[0], p[1] - q[1]), `${text} at ${x} was written ${out}`).toBeLessThan(1e-9 * (1 + Math.hypot(...p)));
    }
  }
});
