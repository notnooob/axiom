// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Marking one of Practice's answers: first whether it's an answer at all, in
 * the form the question asks for (formProblem, which costs the student
 * nothing), then whether it's right (mark), by the engine. The document's
 * Angle Mode, its variables and what's stored in them never change a mark, and
 * marking never stores anything.
 */
import { call, mapAst, num, type Ast } from "../../math/ast";
import { print } from "../../math/print";
import { pinAngles, read, readMatrix, sameAntiderivative, sameExpression, sameMatrix, sameValues, splitValues, variables, type Evaluate, type Verdict } from "../kit/check";
import { gcd, type Question } from "./questions";

const TRIG = new Set(["sin", "cos", "tan", "csc", "sec", "cot"]);
const INVERSE = new Set([...TRIG].flatMap((f) => [`${f}⁻¹`, `arc${f}`]));
const LOGS = new Set(["ln", "log"]);
const ROOTS = new Set(["√", "sqrt", "root"]);
/** All an answer may call. Nothing else reaches the engine: solve( would answer the question itself. */
const FUNCTIONS = new Set([...TRIG, ...INVERSE, ...LOGS, ...ROOTS, "exp", "abs", "sinh", "cosh", "tanh"]);
const OPS = new Set(["+", "-", "*", "/", "^"]);

/** log₂(8), log_2(8) and log2(8), as many write it, are the calculator's log(8,2). */
const named = (a: Ast) =>
  mapAst(a, (x) => {
    const base = x.k === "call" && x.args.length === 1 ? /^log_?(\d+)$/.exec(x.f) : null;
    return base && x.k === "call" ? call("log", x.args[0]!, num(base[1]!)) : x;
  });

const plain = (text: string) => text.replace(/−/g, "-").replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080)).trim();

/** One piece of an answer, read: [1,2;3,4] as a matrix, log₂(8) as log(8,2). */
const readPart = (text: string): Ast | null => {
  const a = readMatrix(text) ?? read(text);
  return a && named(a);
};

/** Every part of an answer, as it's marked: the values of a list of them, or the whole of anything else. */
function parts(q: Question, answer: string): string[] {
  const a = plain(answer);
  if (q.check === "values") return splitValues(a);
  if (q.check === "named") return q.names!.map((n) => namedValues(q, a)?.[n] ?? "");
  // y=2x+1 is 2x+1; the engine side of a check drops it too, but the form is asked of what's left.
  return [q.check === "matrix" || q.check === "antiderivative" ? a : a.replace(/^[a-zA-Zθ]\s*=/, "").trim()];
}

/**
 * Each name's value: "2, -3" in the question's order, or labelled in any
 * ("y=-3 and x=2"), or the column [2;-3] the calculator would give. Null when
 * it isn't one value for each.
 */
function namedValues(q: Question, answer: string): Record<string, string> | null {
  const names = q.names!;
  const m = readMatrix(answer);
  if (m) return m.rows.length === names.length && m.rows.every((r) => r.length === 1) ? Object.fromEntries(names.map((n, i) => [n, print(m.rows[i]![0]!)])) : null;
  const given = answer
    .replace(/[{}]/g, "")
    .split(/[,;]|\s(?:and|or)\s/i)
    .map((s) => s.trim())
    .filter(Boolean);
  if (given.length !== names.length) return null;
  const labels = given.map((s) => /^([a-zA-Z])\s*=\s*(.*)$/.exec(s));
  if (labels.every((l) => !l)) return Object.fromEntries(names.map((n, i) => [n, given[i]!]));
  const by = Object.fromEntries(labels.flatMap((l) => (l ? [[l[1]!.toLowerCase(), l[2]!]] : [])));
  return names.every((n) => by[n]) ? by : null;
}

/** An answer as it was read, for drawing under the field: pi as π, sqrt( as a root, several values as a list. The text itself when it isn't maths yet. */
export function preview(q: Question, answer: string): string {
  const several = q.check === "values" || q.check === "named" ? splitValues(plain(answer)) : [];
  const read = several.length > 1 ? several.map(readPart) : [readPart(plain(answer))];
  if (!read.every((a) => a !== null)) return answer;
  const shown = read.map((a) => print(mapAst(a, (x) => (x.k === "call" && x.f === "sqrt" ? { ...x, f: "√" } : x))));
  return several.length > 1 ? `{${shown.join(",")}}` : shown[0]!;
}

/** Why part of an answer can't be marked, or null: only numbers, letters, the operations and the functions above. */
function unmarkable(q: Question, a: Ast): string | null {
  let why: string | null = null;
  const say = (s: string) => void (why ??= s);
  mapAst(a, (x) => {
    if (x.k === "sym") {
      if (FUNCTIONS.has(x.name)) say(`Put brackets straight after ${x.name}: ${x.name}(x), and ${x.name}(x)^2 for its square.`);
      else if (x.name.length > 1) say(`The calculator reads “${x.name}” as one name. Put * between letters, and brackets after a function, as in sqrt(3).`);
      else if (x.name === "∞" || x.name === "i") say("The answer is an ordinary number or expression, without ∞ or i.");
    } else if (x.k === "call") {
      const stuck = [...FUNCTIONS].find((f) => x.f !== f && x.f.endsWith(f));
      if (FUNCTIONS.has(x.f)) return x;
      if (stuck) say(`The calculator reads “${x.f}” as one name. Put * before ${stuck}.`);
      else if (x.f.length === 1) say(`Put * between ${x.f} and the bracket: ${x.f}*( … ).`);
      else say(x.f === "index" ? "Give the answer itself, not a part of something." : `Give the answer itself: ${x.f}( ) isn't one Practice marks.`);
    } else if (x.k === "post" && x.op === "°") {
      if (q.unit !== "deg") say("Give it in radians, without a degree sign.");
    } else if (x.k === "post" && x.op === "ʳ") {
      if (q.unit === "deg") say("Give it in degrees.");
    } else if (x.k === "bin" ? !OPS.has(x.op) : x.k !== "num" && x.k !== "neg") say("Give just the answer: a number or an expression.");
    return x;
  });
  return why;
}

const has = (a: Ast, names: Set<string>) => {
  let n = 0;
  mapAst(a, (x) => (x.k === "call" && names.has(x.f) && n++, x));
  return n;
};
/** What a number or a sign multiplies or divides: −3·f(x)/2 is f(x). */
function core(a: Ast): Ast {
  const number = (x: Ast) => !variables(x).length && !has(x, FUNCTIONS);
  if (a.k === "neg") return core(a.a);
  if (a.k === "bin" && a.op === "*") return number(a.a) ? core(a.b) : number(a.b) ? core(a.a) : a;
  if (a.k === "bin" && a.op === "/" && number(a.b)) return core(a.a);
  return a;
}
const NUMBER = /^-?(\d+\.?\d*|\.\d+)(\/\d+)?$/;

/** How to type an answer to this question, for the empty field: always an example, never this one's shape given away. */
export function example(q: Question): string {
  if (q.check === "matrix") return "e.g. [1,2;3,4]";
  if (q.check === "named") return "e.g. 2, -3";
  if (q.check === "decimal") return `e.g. ${(12.34567).toFixed(q.places)}`;
  if (q.unit === "deg" && q.form === "number") return q.check === "values" ? "e.g. 20, 200" : "e.g. 75";
  switch (q.form) {
    case "exact":
      return q.topic !== "trig" ? "e.g. 7/3" : q.check === "values" ? "e.g. pi/5, 9pi/5" : /radians/.test(q.prompt) && !q.prompt.startsWith("Give the exact") ? "e.g. 5pi/7" : "e.g. sqrt(3)/2";
    case "logs":
      return "e.g. ln(5)/2, or log(5,2)";
    case "single log":
      return "e.g. ln(6), or log(6,2)";
    case "log of x":
      return "e.g. 2log(x,7)+3";
    case "single trig":
      return "e.g. sin(7x)";
    case "fraction":
      return "e.g. 7/12";
    case "number":
      return "e.g. 4.5";
  }
  return q.check === "values" ? "e.g. 2, -3" : "e.g. 3x^2+2";
}

/** What an exact answer looks like for this question. */
const EXACT_LIKE = (q: Question) => (q.topic === "trig" ? "1/2, sqrt(3)/2 or 5pi/6" : "2 or 7/3");

/** Whether an answer has the form its question asks for, before it's checked for being right: what to change, or null. */
export function formProblem(q: Question, answer: string): string | null {
  const text = plain(answer).replace(/\s+/g, "");
  if (!text) return "Type an answer first.";
  const unreadable = "That isn't maths the calculator reads. Check your brackets and symbols.";
  if (q.check === "matrix") {
    const m = readMatrix(plain(answer));
    if (!m) return "Give one matrix, worked out: rows between [ and ], split by ; as in [1,2;3,4].";
    if (m.rows.some((r) => r.length !== m.rows[0]!.length)) return "Every row of the matrix needs the same number of entries.";
    for (const x of m.rows.flat()) {
      const why = unmarkable(q, x) ?? (variables(x).length || has(x, FUNCTIONS) ? "Every entry of the matrix should be a number." : null);
      if (why) return why;
    }
    return null;
  }
  if (q.check === "named" && !namedValues(q, plain(answer))) return `Give a value for each of ${q.names!.join(" and ")}, in that order, as in 2, -3.`;
  if (q.form === "expanded" && /[()]/.test(text)) return "Expand it fully: no brackets in the answer.";
  const ps = parts(q, answer);
  if (!ps.length) return unreadable;
  for (const p of ps) {
    if (q.form === "fraction") {
      if (!/^-?\d+(\/\d+)?$/.test(p.replace(/\s+/g, ""))) return "Give one fraction, like 7/12 (or a whole number).";
      const m = /^-?(\d+)\/(\d+)$/.exec(p.replace(/\s+/g, ""));
      if (m && gcd(Number(m[1]), Number(m[2])) > 1) return "Nearly: simplify the fraction to lowest terms.";
    }
    const a = readPart(p);
    if (!a) return q.check !== "values" && splitValues(p).length > 1 ? "This one has a single answer." : unreadable;
    const why = unmarkable(q, a);
    if (why) return why;
    // An answer that's a value has no letters: one the student has stored would pass for its value.
    const value = q.check === "values" || q.check === "named" || q.check === "decimal" || q.form === "fraction" || q.form === "number" || q.form === "exact" || q.form === "logs";
    if (value && variables(a).length) return `Give a number: there's a letter, ${variables(a)[0]}, in that answer.`;
    if (q.check === "decimal") {
      const d = /^-?\d*\.?(\d*)$/.exec(p);
      if (!d || !/\d/.test(p)) return `Work it out as a decimal, to ${q.places} decimal places.`;
      if (d[1]!.length < q.places!) return `Give it to ${q.places} decimal places.`;
    }
    if (q.form === "number" && !NUMBER.test(p.replace(q.unit === "deg" ? /\s+|°\s*$/g : /\s+/g, ""))) return "Work it out to one number, like 4.5 or 9/2.";
    if (q.form === "exact" || q.form === "logs") {
      if (has(a, q.form === "logs" ? new Set([...FUNCTIONS].filter((f) => !LOGS.has(f) && !ROOTS.has(f))) : new Set([...FUNCTIONS].filter((f) => !ROOTS.has(f)))))
        return q.form === "logs" ? "Give it exactly, with ln( or log( but no other function, as in ln(5)/2." : `Work it out exactly, with no function but a root: like ${EXACT_LIKE(q)}.`;
      if (/\./.test(p)) return `Give it exactly, not as a decimal: like ${q.form === "logs" ? "ln(5)/2" : EXACT_LIKE(q)}.`;
    }
    if (q.form === "single log" && !(a.k === "call" && LOGS.has(a.f) && !has(a.args[0]!, LOGS))) return "Write it as one logarithm with nothing in front or after, like ln(6) or log(6,2).";
    if (q.form === "log of x") {
      let bad = false;
      mapAst(a, (x) => (x.k === "call" && LOGS.has(x.f) && x.args[0]!.k !== "sym" && (bad = true), x));
      if (bad) return "Keep going: the only logarithm left should be the one of x.";
    }
    if (q.form === "single trig") {
      const f = core(a);
      if (!(f.k === "call" && TRIG.has(f.f) && !has(f.args[0]!, TRIG))) return "Write it as one of sin( ), cos( ) or tan( ), once and not squared.";
    }
  }
  return null;
}

/** Whether the answer is right. */
async function right(ev: Evaluate, q: Question, answer: string): Promise<Verdict> {
  const pin = (text: string) => {
    const a = readPart(plain(text));
    return a ? print(pinAngles(a, q.unit ?? "rad")) : text;
  };
  const given = parts(q, answer);
  switch (q.check) {
    case "matrix":
      return sameMatrix(ev, given[0]!, q.answer);
    case "decimal":
      // The rounded value, or any longer one that rounds to it. A tie goes either way.
      return Math.abs(Number(given[0]) - Number(q.values![0])) <= 0.5 * 10 ** -q.places! + 1e-9;
    case "values":
      return sameValues(ev, given.map(pin).join(";"), q.values!.map(pin));
    case "named":
      for (const [i, v] of q.values!.entries()) if (!(await sameExpression(ev, pin(given[i]!), pin(v)))) return false;
      return true;
    case "antiderivative": {
      // Any letter but x is a constant: a number here, so one the student has stored can't stand for its value.
      const constant = (text: string) => {
        const a = readPart(text);
        return a ? print(pinAngles(mapAst(a, (x) => (x.k === "sym" && variables(x).length && x.name !== "x" ? num(0.83) : x)), "rad")) : text;
      };
      return sameAntiderivative(ev, constant(given[0]!), pin(q.answer));
    }
    default:
      return sameExpression(ev, pin(given[0]!), pin(q.answer));
  }
}

/**
 * The mark, for an answer formProblem has nothing against. "unsure" is the
 * engine failing, not the student: the question's own answer doesn't pass
 * either, so it's never held against them.
 */
export async function mark(ev: Evaluate, q: Question, answer: string): Promise<"right" | "wrong" | "unsure"> {
  if (await right(ev, q, answer)) return "right";
  return (await right(ev, q, q.answer)) ? "wrong" : "unsure";
}
