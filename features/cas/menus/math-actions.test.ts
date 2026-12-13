// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { byHandheldOrder, MATH_ACTION, mathMenu } from "./math-actions";
import { buildWizard, openWizard, wizardKeyPress } from "./wizard";
import type { MenuItem } from "./types";

const labels = (t: string) => mathMenu(t)?.items.map((i) => i.label) ?? null;
const find = (t: string, label: string) => mathMenu(t)?.items.find((i) => i.label === label);

/** OK on an action's dialog after `keys`, or the command a straight action writes. */
function run(it: MenuItem | undefined, keys: Parameters<typeof wizardKeyPress>[1][] = []) {
  const a = it?.action;
  if (a?.kind === "app") return a.id.slice(MATH_ACTION.length);
  if (a?.kind !== "wizard") throw new Error("no action");
  let w = openWizard(a);
  for (const k of keys) {
    const r = wizardKeyPress(w, k);
    if (r.error) return r.error;
    w = r.state!;
  }
  const r = wizardKeyPress(w, { k: "enter" });
  if (r.error) return r.error;
  return r.done!.slice(MATH_ACTION.length);
}

describe("which Math Actions fit an expression, as checked on a real CX II CAS", () => {
  it("offers Try to Factor alone on an integer, and nothing on a decimal, a fraction, π or a list", () => {
    expect(labels("5")).toEqual(["Try to Factor"]);
    expect(labels("-6")).toEqual(["Try to Factor"]);
    expect(labels("0")).toEqual(["Try to Factor"]);
    expect(labels("1.5")).toBeNull();
    expect(labels("3/4")).toBeNull();
    expect(labels("π")).toBeNull();
    expect(labels("{1,2,3}")).toBeNull();
    expect(labels("")).toBeNull();
  });

  it("offers each polynomial what its terms and degrees allow", () => {
    const all = ["Try to Factor ...", "Complete the Square ...", "Find Roots of Polynomial ...", "Find Zeros ..."];
    expect(labels("x^2-1")).toEqual(all);
    expect(labels("x^2+x")).toEqual(all);
    expect(labels("1.5*x^2-1")).toEqual(all);
    expect(labels("x^3-x")).toEqual(["Try to Factor ...", "Find Roots of Polynomial ...", "Find Zeros ..."]);
    expect(labels("x^4-1")).toEqual(["Try to Factor ...", "Find Roots of Polynomial ...", "Find Zeros ..."]);
    expect(labels("x^2+y^2")).toEqual(["Try to Factor ...", "Complete the Square ...", "Find Zeros ..."]);
    expect(labels("x^2*y+x")).toEqual(["Try to Factor ...", "Complete the Square ...", "Find Zeros ..."]);
    expect(labels("a*x^2+b")).toEqual(["Try to Factor ...", "Complete the Square ...", "Find Zeros ..."]);
    expect(labels("2*x+4")).toEqual(["Find Roots of Polynomial ...", "Find Zeros ..."]);
    expect(labels("x^2")).toEqual(["Complete the Square ...", "Find Roots of Polynomial ...", "Find Zeros ..."]);
    expect(labels("x+y")).toEqual(["Find Zeros ..."]);
    expect(labels("x*y")).toEqual(["Find Zeros ..."]);
  });

  it("offers Find Zeros alone on anything else with a variable, and nothing on a command", () => {
    for (const t of ["sin(x)", "1/(x-1)", "e^x", "ln(x)", "√(x)", "abs(x)"]) expect(labels(t)).toEqual(["Find Zeros ..."]);
    expect(labels("solve(x^2=4,x)")).toBeNull();
    expect(labels("factor(x^2-1,x)")).toBeNull();
  });

  it("offers Solve on a relation, with Complete the Square and Solve Numerically on an equation and Try to Factor on an inequality", () => {
    expect(labels("x^2=4")).toEqual(["Solve ...", "Complete the Square ...", "Solve Numerically ..."]);
    expect(labels("2*x+3=7")).toEqual(["Solve ...", "Solve Numerically ..."]);
    expect(labels("sin(x)=0.5")).toEqual(["Solve ...", "Solve Numerically ..."]);
    expect(labels("a=2")).toEqual(["Solve ...", "Solve Numerically ..."]);
    expect(labels("y=x^2+1")).toEqual(["Solve ...", "Complete the Square ..."]);
    expect(labels("x^2+y^2=4")).toEqual(["Solve ...", "Complete the Square ..."]);
    expect(labels("y=sin(x)")).toEqual(["Solve ..."]);
    expect(labels("x*y=1")).toEqual(["Solve ..."]);
    expect(labels("x^3+y^3=1")).toEqual(["Solve ..."]);
    expect(labels("sin(x)+sin(y)=1")).toEqual(["Solve ..."]);
    expect(labels("x>2")).toEqual(["Solve ..."]);
    expect(labels("x^2-1>0")).toEqual(["Solve ...", "Try to Factor ..."]);
  });

  it("offers Graph on a relation in x and y that's a polynomial in one of them", () => {
    for (const t of ["x^2=4", "2*x+3=7", "y=sin(x)", "x*y=1", "y^3=x", "x^3+y^3=1", "sin(y)=x", "x^2-1>0", "x^2+y^2=4"]) expect(mathMenu(t)?.graph).toBe(true);
    for (const t of ["sin(x)=0.5", "a=2", "sin(x)+sin(y)=1", "x^2-1"]) expect(mathMenu(t)?.graph).toBe(false);
  });

  it("lists variables x y z, then r to w, then a to q", () => {
    expect(["b", "w", "y", "z"].sort(byHandheldOrder)).toEqual(["y", "z", "w", "b"]);
    expect(["s", "r", "q", "w"].sort(byHandheldOrder)).toEqual(["r", "s", "w", "q"]);
    expect(["t", "r", "s", "z"].sort(byHandheldOrder)).toEqual(["z", "r", "s", "t"]);
    expect(["ab", "t1", "t", "x1"].sort(byHandheldOrder)).toEqual(["x1", "t", "t1", "ab"]);
  });
});

describe("what each Math Action writes, as checked on a real CX II CAS", () => {
  it("factors over the reals, the complex numbers or the integers", () => {
    const f = find("x^2-1", "Try to Factor ...");
    expect(f?.action?.kind === "wizard" && f.action.title).toBe("Factor");
    expect(run(f)).toBe("factor(x^2-1,x)");
    expect(run(f, [{ k: "right" }, { k: "down" }, { k: "enter" }])).toBe("cFactor(x^2-1,x)");
    expect(run(f, [{ k: "right" }, { k: "down" }, { k: "down" }, { k: "enter" }])).toBe("factor(x^2-1)");
    expect(run(find("12", "Try to Factor"))).toBe("factor(12)");
    expect(run(find("x^2-1>0", "Try to Factor ..."))).toBe("factor(x^2-1>0,x)");
  });

  it("offers only squared variables to factor and to complete the square", () => {
    const f = find("b*y^2+a*y^2", "Try to Factor ...");
    expect(f?.action?.kind === "wizard" && f.action.fields[1]?.options).toEqual(["y"]);
    expect(run(find("x^2+4*x+1", "Complete the Square ..."))).toBe("completeSquare(x^2+4*x+1,x)");
    expect(run(find("a*x^2+b", "Complete the Square ..."))).toBe("completeSquare(a*x^2+b,x)");
    expect(run(find("x^2+2*x=4", "Complete the Square ..."))).toBe("completeSquare(x^2+2*x=4,x)");
  });

  it("asks which variables to complete the square in when several are squared", () => {
    const cs = find("x^2+y^2+2*x", "Complete the Square ...");
    expect(cs?.action?.kind === "wizard" && cs.action.title).toBe("Complete the square");
    expect(run(cs)).toBe("completeSquare(x^2+y^2+2*x,x)");
    expect(run(cs, [{ k: "tab" }, { k: "right" }])).toBe("completeSquare(x^2+y^2+2*x,x,y)");
    expect(run(cs, [{ k: "right" }])).toBe("Error: Select at least one variable.");
  });

  it("finds roots and zeros, real or complex, in the ticked variables", () => {
    expect(run(find("x^2+4*x+1", "Find Roots of Polynomial ..."))).toBe("polyRoots(x^2+4*x+1,x)");
    expect(run(find("x^2+4*x+5", "Find Roots of Polynomial ..."), [{ k: "right" }, { k: "down" }, { k: "enter" }])).toBe("cPolyRoots(x^2+4*x+5,x)");
    const z = find("x+y", "Find Zeros ...");
    expect(run(z)).toBe("zeros(x+y,x)");
    expect(run(z, [{ k: "tab" }, { k: "tab" }, { k: "right" }])).toBe("zeros(x+y,x,y)");
    expect(run(find("x^2+4", "Find Zeros ..."), [{ k: "right" }, { k: "down" }, { k: "enter" }])).toBe("cZeros(x^2+4,x)");
    expect(run(z, [{ k: "tab" }, { k: "right" }])).toBe("Error: Select at least one variable.");
  });

  it("ticks the first variable in the handheld's order", () => {
    const z = find("a*x^2+b", "Find Zeros ...");
    expect(z?.action?.kind === "wizard" && z.action.fields.map((f) => `${f.label}${f.check ? `:${f.value}` : ""}`)).toEqual(["Zeros", "With respect to", "x:Yes", "a:No", "b:No"]);
  });

  it("solves, real or complex", () => {
    expect(run(find("x>2", "Solve ..."))).toBe("solve(x>2,x)");
    expect(run(find("x^2=-4", "Solve ..."), [{ k: "right" }, { k: "down" }, { k: "enter" }])).toBe("cSolve(x^2=-4,x)");
    expect(run(find("y=sin(x)", "Solve ..."), [{ k: "tab" }, { k: "tab" }, { k: "right" }])).toBe("solve(y=sin(x),x,y)");
  });

  it("solves numerically from a guess and between bounds", () => {
    const n = find("x^2=4", "Solve Numerically ...");
    const type = (s: string) => [...s].map((c) => ({ k: "char" as const, c }));
    expect(run(n)).toBe("nSolve(x^2=4,x)");
    expect(run(n, [{ k: "tab" }, ...type("1"), { k: "tab" }, ...type("0"), { k: "tab" }, ...type("5")])).toBe("nSolve(x^2=4,x=1)|0≤x≤5");
    expect(run(n, [{ k: "tab" }, { k: "tab" }, ...type("0")])).toBe("nSolve(x^2=4,x)|x≥0");
    expect(run(n, [{ k: "tab" }, { k: "tab" }, { k: "tab" }, ...type("5")])).toBe("nSolve(x^2=4,x)|x≤5");
  });

  it("passes over a heading with Tab", () => {
    const z = find("x+y", "Find Zeros ...");
    if (z?.action?.kind !== "wizard") throw new Error("no dialog");
    const w = wizardKeyPress(openWizard(z.action), { k: "tab" }).state!;
    expect(w.focus).toBe(2);
    expect(buildWizard(w)).toBe(`${MATH_ACTION}zeros(x+y,x)`);
  });
});
