// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * ctrl menu ▸ Math Actions: what the handheld offers to do next with an
 * expression, in the Calculator's entry line, on a history entry or in a
 * Notes maths box. Each action asks its own small question (which variable,
 * real or complex) and writes the command into the entry line in place of
 * what was there, for the student to run.
 *
 * Checked on a real CX II CAS, the offers depend on the expression's shape:
 * - an integer (5, −6, 0): Try to Factor, with no question: factor(5);
 * - a polynomial: Try to Factor when it has two terms or more and degree two
 *   or more (not 2x+4, not x², not x·y); Complete the Square when some
 *   variable is squared (x²+y², a·x²+b, not x³+x²); Find Roots of
 *   Polynomial when it's in one variable (2x+4 and x² too);
 * - anything else with a variable (sin(x), 1/(x−1), ℯ^x): Find Zeros;
 * - an equation: Solve, Complete the Square as above, and Solve Numerically
 *   when it has one variable; an inequality: Solve, and Try to Factor as
 *   above (x²−1>0, not x>2);
 * - a decimal, a fraction, π, a list or a command (solve(…), factor(…)):
 *   nothing, so the ctrl menu has no Math Actions.
 * A relation in x and y that's a polynomial in one of them (y=sin(x),
 * x³+y³=1, x²=4, not sin(x)=0.5 or a=2) also gets Graph, before Math Actions.
 */
import { parse, type Ast } from "../math/ast";
import { BUILTINS } from "../math/builtins";
import { app, type MenuAction, type MenuItem, type WizardField } from "./types";

type Dialog = Extract<MenuAction, { kind: "wizard" }>;

/** What the ctrl menu shows for an expression: Graph (for a relation), and Math Actions' items. */
export type MathMenu = { graph: boolean; items: MenuItem[] };

/** The prefix of a Math Action's result: the command that takes the entry line's place. */
export const MATH_ACTION = "mathact:";
/** Graph's app id prefix, followed by the relation. */
export const MATH_GRAPH = "mathgraph:";

/** Constants an expression can hold that aren't variables to act on. */
const CONSTANTS = new Set(["π", "ℯ", "𝑖", "∞", "e", "i"]);
const RELATIONS = new Set(["=", "≠", "<", ">", "≤", "≥"]);
/** Built-in functions that keep an expression an expression (sin(x) has zeros); any other built-in is a command (solve(…)). */
const FUNCTIONS = new Set(
  (
    "sin cos tan csc sec cot sinh cosh tanh csch sech coth arcsin arccos arctan arcsec arccsc arccot " +
    "sin⁻¹ cos⁻¹ tan⁻¹ csc⁻¹ sec⁻¹ cot⁻¹ sinh⁻¹ cosh⁻¹ tanh⁻¹ asin acos atan asinh acosh atanh " +
    "ln log exp sqrt √ root abs floor ceiling round iPart fPart sign mod real imag conj angle nCr nPr"
  ).split(" "),
);

/** The order the handheld lists variables in, checked on a real CX II CAS: x y z, then r to w, then a to q; ties by the whole name (t before t1). */
const ORDER = "xyzrstuvwabcdefghijklmnopq";
const rank = (v: string) => {
  const i = ORDER.indexOf(v[0] ?? "");
  return i < 0 ? ORDER.length : i;
};
export const byHandheldOrder = (a: string, b: string) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0);

/** The variables an expression names, in the handheld's order. */
export function variablesOf(a: Ast): string[] {
  const out = new Set<string>();
  const walk = (n: Ast) => {
    switch (n.k) {
      case "sym":
        if (!CONSTANTS.has(n.name)) out.add(n.name);
        return;
      case "call":
        return n.args.forEach(walk);
      case "bin":
        walk(n.a);
        return walk(n.b);
      case "neg":
      case "not":
      case "post":
        return walk(n.a);
      case "list":
        return n.items.forEach(walk);
      case "mat":
        return n.rows.forEach((r) => r.forEach(walk));
      default:
        return;
    }
  };
  walk(a);
  return [...out].sort(byHandheldOrder);
}

/** A polynomial: each term's powers ("x^2·y^1", sorted) and its coefficient. Constants (π) count as variables here and are left out of degrees. */
type Poly = Map<string, number>;
type Mono = Record<string, number>;
const key = (m: Mono) =>
  Object.keys(m)
    .filter((v) => m[v])
    .sort()
    .map((v) => `${v}^${m[v]}`)
    .join("·");
const unkey = (k: string): Mono => Object.fromEntries(k ? k.split("·").map((p) => [p.slice(0, p.lastIndexOf("^")), Number(p.slice(p.lastIndexOf("^") + 1))]) : []);
const tidy = (p: Poly): Poly => new Map([...p].filter(([, c]) => Math.abs(c) > 1e-12));
const add = (a: Poly, b: Poly, s = 1): Poly => {
  const out = new Map(a);
  for (const [k, c] of b) out.set(k, (out.get(k) ?? 0) + s * c);
  return tidy(out);
};
const mul = (a: Poly, b: Poly): Poly => {
  const out: Poly = new Map();
  for (const [ka, ca] of a)
    for (const [kb, cb] of b) {
      const m = unkey(ka);
      for (const [v, n] of Object.entries(unkey(kb))) m[v] = (m[v] ?? 0) + n;
      const k = key(m);
      out.set(k, (out.get(k) ?? 0) + ca * cb);
    }
  return tidy(out);
};

/** The expression expanded as a polynomial (numbers as coefficients), or null when it isn't one. */
function polynomial(a: Ast): Poly | null {
  switch (a.k) {
    case "num": {
      const n = Number(a.v.replace("ᴇ", "e").replace("E", "e"));
      return Number.isFinite(n) ? tidy(new Map([["", n]])) : null;
    }
    case "sym":
      return new Map([[`${a.name}^1`, 1]]);
    case "neg": {
      const p = polynomial(a.a);
      return p && add(new Map(), p, -1);
    }
    case "bin": {
      if (a.op === "+" || a.op === "-") {
        const l = polynomial(a.a), r = polynomial(a.b);
        return l && r && add(l, r, a.op === "+" ? 1 : -1);
      }
      if (a.op === "*") {
        const l = polynomial(a.a), r = polynomial(a.b);
        return l && r && mul(l, r);
      }
      if (a.op === "/") {
        const l = polynomial(a.a), r = polynomial(a.b);
        const c = r && r.size === 1 ? r.get("") : undefined;
        return l && c ? new Map([...l].map(([k, v]) => [k, v / c])) : null;
      }
      if (a.op === "^" && a.b.k === "num" && /^\d+$/.test(a.b.v) && Number(a.b.v) <= 40) {
        const base = polynomial(a.a);
        if (!base) return null;
        let out: Poly = new Map([["", 1]]);
        for (let i = 0; i < Number(a.b.v); i++) out = mul(out, base);
        return out;
      }
      return null;
    }
    default:
      return null;
  }
}

/** Each variable's highest power in a polynomial (constants left out), and its highest total degree. */
function degrees(p: Poly): { each: Map<string, number>; total: number } {
  const each = new Map<string, number>();
  let total = 0;
  for (const k of p.keys()) {
    let t = 0;
    for (const [v, n] of Object.entries(unkey(k))) {
      if (CONSTANTS.has(v)) continue;
      each.set(v, Math.max(each.get(v) ?? 0, n));
      t += n;
    }
    total = Math.max(total, t);
  }
  return { each, total };
}

/** Whether `a` is a polynomial in `v` of degree one or more, whatever its coefficients hold (y=sin(x) is one in y). */
function polynomialIn(a: Ast, v: string): boolean {
  const free = (n: Ast): boolean => !variablesOf(n).includes(v);
  // The degree in v, or -1 when v appears some other way.
  const deg = (n: Ast): number => {
    if (free(n)) return 0;
    switch (n.k) {
      case "sym":
        return 1;
      case "neg":
        return deg(n.a);
      case "bin": {
        if (n.op === "+" || n.op === "-" || RELATIONS.has(n.op)) {
          const l = deg(n.a), r = deg(n.b);
          return l < 0 || r < 0 ? -1 : Math.max(l, r);
        }
        if (n.op === "*") {
          const l = deg(n.a), r = deg(n.b);
          return l < 0 || r < 0 ? -1 : l + r;
        }
        if (n.op === "/") return free(n.b) ? deg(n.a) : -1;
        if (n.op === "^" && n.b.k === "num" && /^\d+$/.test(n.b.v)) {
          const b = deg(n.a);
          return b < 0 ? -1 : b * Number(n.b.v);
        }
        return -1;
      }
      default:
        return -1;
    }
  };
  return deg(a) >= 1;
}

/** Whether a polynomial is one Try to Factor takes: two terms or more, and degree two or more. */
const factorable = (p: Poly | null) => Boolean(p && p.size >= 2 && degrees(p).total >= 2);

/** A dropdown field. */
const pick = (label: string, options: string[]): WizardField => ({ label, value: options[0], options });
/** The checkboxes for a list of variables, the first ticked, under a heading. */
const ticks = (heading: string, vars: string[]): WizardField[] => [{ label: heading, heading: true }, ...vars.map((v, i) => ({ label: v, check: true, value: i === 0 ? "Yes" : "No" }))];
/** The ticked variables, from the values of `ticks`' fields starting at `from`. */
const ticked = (values: string[], vars: string[], from: number) => vars.filter((_, i) => values[from + 1 + i] === "Yes");
const atLeastOne = (vars: string[], from: number) => (values: string[]) => (ticked(values, vars, from).length ? null : "Error: Select at least one variable.");

const dialog = (title: string, fields: WizardField[], make: (v: string[]) => string, validate?: (v: string[]) => string | null): Dialog => ({
  kind: "wizard",
  title,
  fields,
  build: "",
  make: (v) => MATH_ACTION + make(v),
  validate,
});
const item = (label: string, d: Dialog): MenuItem => ({ label, action: d });
/** An action with no question: its command straight into the entry line. */
const straight = (label: string, command: string): MenuItem => app(label, MATH_ACTION + command);

/** Try to Factor: real, complex, or over the integers (which takes no variable), with respect to a squared variable. */
function tryToFactor(e: string, vars: string[]): MenuItem {
  return item(
    "Try to Factor ...",
    dialog("Factor", [pick("Factors", ["Real", "Complex", "Integer"]), pick("With respect to", vars)], ([kind, v]) =>
      kind === "Integer" ? `factor(${e})` : `${kind === "Complex" ? "cFactor" : "factor"}(${e},${v})`,
    ),
  );
}

/** Complete the Square: straight in for one squared variable, or ticked from several. */
function completeSquare(e: string, vars: string[]): MenuItem {
  if (vars.length === 1) return straight("Complete the Square ...", `completeSquare(${e},${vars[0]})`);
  return item(
    "Complete the Square ...",
    dialog("Complete the square", ticks("With respect to", vars), (v) => `completeSquare(${e},${ticked(v, vars, 0).join(",")})`, atLeastOne(vars, 0)),
  );
}

/** Solve Numerically: a variable, and a guess and bounds if wanted: nSolve(x²=4,x=1) | 0≤x≤5. */
function solveNumerically(e: string, vars: string[]): MenuItem {
  const free = (label: string): WizardField => ({ label, options: [""], free: true });
  return item(
    "Solve Numerically ...",
    dialog("Solve Numerically", [pick("Solve for", vars), free("Guess"), free("Lower"), free("Upper")], ([v = "", guess, lo, hi]) => {
      const bound = lo && hi ? `|${lo}≤${v}≤${hi}` : lo ? `|${v}≥${lo}` : hi ? `|${v}≤${hi}` : "";
      return `nSolve(${e},${guess ? `${v}=${guess}` : v})${bound}`;
    }),
  );
}

/** Real or complex, then the ticked variables: Solve and Find Zeros. */
function solveLike(label: string, title: string, choice: string, heading: string, real: string, complex: string, e: string, vars: string[]): MenuItem {
  return item(
    label,
    dialog(title, [pick(choice, ["Real", "Complex"]), ...ticks(heading, vars)], (v) => `${v[0] === "Complex" ? complex : real}(${e},${ticked(v, vars, 1).join(",")})`, atLeastOne(vars, 1)),
  );
}

/** Whether a top-level call is a command (solve(…)) rather than a function of the expression (sin(x)). */
const isCommand = (a: Ast) => a.k === "call" && BUILTINS.has(a.f) && !FUNCTIONS.has(a.f);

/**
 * ctrl menu ▸ Math Actions for an expression written as linear text, and
 * whether Graph comes before it; null where the handheld offers none.
 */
export function mathMenu(text: string): MathMenu | null {
  let a: Ast;
  try {
    a = parse(text.trim());
  } catch {
    return null;
  }
  if (!text.trim()) return null;
  const e = text.trim();
  const bare = a.k === "neg" ? a.a : a;
  // An integer: factored into primes, nothing to ask.
  if (bare.k === "num") return /^\d+$/.test(bare.v) ? { graph: false, items: [straight("Try to Factor", `factor(${e})`)] } : null;
  if (a.k === "list" || a.k === "mat" || a.k === "define" || isCommand(a)) return null;
  const vars = variablesOf(a);
  if (!vars.length) return null;
  if (a.k === "bin" && RELATIONS.has(a.op)) {
    const p = polynomial({ k: "bin", op: "-", a: a.a, b: a.b });
    const squared = p ? [...degrees(p).each].filter(([, n]) => n === 2).map(([v]) => v).sort(byHandheldOrder) : [];
    const graph = vars.every((v) => v === "x" || v === "y") && (polynomialIn(a, "x") || polynomialIn(a, "y"));
    const items = [solveLike("Solve ...", "Solve", "Solutions", "Solve for", "solve", "cSolve", e, vars)];
    if (a.op === "=") {
      if (squared.length) items.push(completeSquare(e, squared));
      if (vars.length === 1) items.push(solveNumerically(e, vars));
    } else if (a.op !== "≠" && p && factorable(p)) items.push(tryToFactor(e, [...degrees(p).each].filter(([, n]) => n >= 2).map(([v]) => v).sort(byHandheldOrder)));
    return { graph, items };
  }
  if (a.k === "bin" && !["+", "-", "*", "/", "^"].includes(a.op)) return null;
  const p = polynomial(a);
  const items: MenuItem[] = [];
  if (p) {
    const { each } = degrees(p);
    if (factorable(p)) items.push(tryToFactor(e, [...each].filter(([, n]) => n >= 2).map(([v]) => v).sort(byHandheldOrder)));
    const squared = [...each].filter(([, n]) => n === 2).map(([v]) => v).sort(byHandheldOrder);
    if (squared.length) items.push(completeSquare(e, squared));
    if (each.size === 1 && vars.length === 1)
      items.push(item("Find Roots of Polynomial ...", dialog("Find Roots of Polynomial", [pick("Roots", ["Real", "Complex"]), pick("With respect to", vars)], ([kind, v]) => `${kind === "Complex" ? "cPolyRoots" : "polyRoots"}(${e},${v})`)));
  }
  items.push(solveLike("Find Zeros ...", "Find Zeros", "Zeros", "With respect to", "zeros", "cZeros", e, vars));
  return { graph: false, items };
}

/** Math Actions' items alone (Notes and older callers), or null where it offers none. */
export const mathActions = (text: string): MenuItem[] | null => mathMenu(text)?.items ?? null;
