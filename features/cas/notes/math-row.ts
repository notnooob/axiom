// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A Notes maths box's input is kept as linear text (what's evaluated, saved
 * and written to a .tns); this reads it back as the 2D row it was typed as,
 * so the box can be drawn and edited in 2D like the Calculator's entry line.
 *
 * Checked on a real CX II CAS: a box shows its input as it was typed until
 * it's evaluated (1/2 typed with ÷ stays on one line; the fraction template
 * is stacked), and once evaluated the input is laid out again the way
 * history prints it (2/6 becomes a stacked fraction) beside a stacked result.
 *
 * The reading is the inverse of rowToLinear: a template is written as text
 * with its own brackets ((1)/(2), x^(2), √(8), root(8,3), [[1,2][3,4]] …),
 * and those come back as the template; text typed on one line stays on one
 * line. Pure, tested.
 */
import { parse } from "../math/ast";
import { templateNode } from "../math/editor";
import { astToRow, chars, rowToLinear, type Node, type Row } from "../math/tree";
import type { TemplateId } from "../menus/types";

const OPEN = "([{";
const CLOSE = ")]}";
const isLetter = (c: string | undefined) => c !== undefined && /[\p{L}_]/u.test(c) && c !== "π" && c !== "ℯ" && c !== "∞";
const isWord = (c: string | undefined) => c !== undefined && (isLetter(c) || /\p{N}/u.test(c));

/** Where the bracket at i closes, or -1; brackets inside a string don't count. */
function closing(s: string[], i: number): number {
  let depth = 0;
  let quoted = false;
  for (let j = i; j < s.length; j++) {
    const c = s[j]!;
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c) && --depth === 0) return j;
  }
  return -1;
}

/** The text between a call's brackets split at its top-level commas. */
function args(s: string[]): string[][] {
  const out: string[][] = [[]];
  let depth = 0;
  let quoted = false;
  for (const c of s) {
    if (c === '"') quoted = !quoted;
    if (!quoted && OPEN.includes(c)) depth++;
    if (!quoted && CLOSE.includes(c)) depth--;
    if (c === "," && depth === 0 && !quoted) out.push([]);
    else out.at(-1)!.push(c);
  }
  return out;
}

/** A template written as a call (root(8,3), d(x^2,x) …), or null when the call is just a call. */
function call(name: string, inner: string[]): Node | null {
  const a = args(inner).map(read);
  const [a0, a1, a2, a3] = a;
  switch (name) {
    case "√":
      return a.length === 1 ? { t: "sqrt", arg: a0! } : null;
    case "root":
      return a.length === 2 ? { t: "root", idx: a1!, arg: a0! } : null;
    case "abs":
      return a.length === 1 ? { t: "group", open: "|", arg: a0! } : null;
    case "log":
      return a.length === 2 ? { t: "logbase", base: a1!, arg: a0! } : null;
    case "d":
      return a.length === 2 || a.length === 3 ? { t: "deriv", body: a0!, v: a1!, ...(a2 ? { n: a2 } : {}) } : null;
    case "∫":
      return a.length === 2 || a.length === 4 ? { t: "integral", body: a0!, v: a1!, ...(a2 && a3 ? { lo: a2, hi: a3 } : {}) } : null;
    case "Σ":
    case "Π":
      return a.length === 4 ? { t: "bigop", op: name, body: a0!, v: a1!, lo: a2!, hi: a3! } : null;
    case "limit":
      return a.length === 3 || a.length === 4 ? { t: "limit", body: a0!, v: a1!, to: a2!, ...(a3 ? { dir: a3 } : {}) } : null;
    case "piecewise": {
      if (a.length < 2) return null;
      const rows: [Row, Row][] = [];
      for (let i = 0; i < a.length; i += 2) rows.push([a[i]!, a[i + 1] ?? []]);
      return { t: "piecewise", rows };
    }
    default:
      return null;
  }
}

/** [[1,2][3,4]]: the rows of a matrix written out, or null when the brackets hold anything else. */
function matrix(inner: string[]): Node | null {
  const cells: Row[][] = [];
  let j = 0;
  while (j < inner.length) {
    if (inner[j] !== "[") return null;
    const k = closing(inner, j);
    if (k < 0) return null;
    cells.push(args(inner.slice(j + 1, k)).map(read));
    j = k + 1;
  }
  return cells.length && cells.every((r) => r.length === cells[0]!.length) ? { t: "matrix", cells } : null;
}

/** A number or a name, for a power or a root typed without brackets (x^2, √2). */
function atom(s: string[], i: number): number {
  let j = i;
  if (s[j] === "-") j++;
  while (j < s.length && (isWord(s[j]) || s[j] === ".")) j++;
  return j > i && s[j - 1] !== "-" ? j : i;
}

function read(s: string[]): Row {
  const out: Row = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    // A string is text, whatever it holds.
    if (c === '"') {
      let j = i + 1;
      while (j < s.length && !(s[j] === '"' && s[j + 1] !== '"')) j += s[j] === '"' ? 2 : 1;
      out.push(...chars(s.slice(i, j + 1).join("")));
      i = j + 1;
      continue;
    }
    // A name: a template when it's one written as a call.
    if (isLetter(c) && !isWord(s[i - 1])) {
      let j = i;
      while (isWord(s[j])) j++;
      const name = s.slice(i, j).join("");
      const k = s[j] === "(" ? closing(s, j) : -1;
      const node = k > 0 ? call(name, s.slice(j + 1, k)) : null;
      if (node) {
        out.push(node);
        i = k + 1;
      } else {
        out.push(...chars(name));
        i = j;
      }
      continue;
    }
    if (c === "√" || c === "∫" || c === "Σ" || c === "Π") {
      const k = s[i + 1] === "(" ? closing(s, i + 1) : -1;
      const node = k > 0 ? call(c, s.slice(i + 2, k)) : null;
      if (node) {
        out.push(node);
        i = k + 1;
        continue;
      }
      const j = c === "√" ? atom(s, i + 1) : i + 1;
      if (j > i + 1) {
        out.push({ t: "sqrt", arg: chars(s.slice(i + 1, j).join("")) });
        i = j;
        continue;
      }
    }
    if (c === "ℯ" && s[i + 1] === "^" && s[i + 2] === "(") {
      const k = closing(s, i + 2);
      if (k > 0) {
        out.push({ t: "exp", exp: read(s.slice(i + 3, k)) });
        i = k + 1;
        continue;
      }
    }
    if (c === "^") {
      const k = s[i + 1] === "(" ? closing(s, i + 1) : -1;
      if (k > 0) {
        out.push({ t: "sup", exp: read(s.slice(i + 2, k)) });
        i = k + 1;
        continue;
      }
      const j = atom(s, i + 1);
      if (j > i + 1) {
        out.push({ t: "sup", exp: chars(s.slice(i + 1, j).join("")) });
        i = j;
        continue;
      }
    }
    if (OPEN.includes(c)) {
      const k = closing(s, i);
      if (k > 0) {
        const inner = s.slice(i + 1, k);
        const m = c === "[" && inner[0] === "[" ? matrix(inner) : null;
        if (m) {
          out.push(m);
          i = k + 1;
          continue;
        }
        // (a)/(b) is the fraction template's text; after a name it's a call divided by something, so it stays as typed.
        const prev = out.at(-1);
        const k2 = c === "(" && s[k + 1] === "/" && s[k + 2] === "(" ? closing(s, k + 2) : -1;
        if (k2 > 0 && !(prev?.t === "ch" && isLetter(prev.c))) {
          out.push({ t: "frac", num: read(inner), den: read(s.slice(k + 3, k2)) });
          i = k2 + 1;
          continue;
        }
        out.push({ t: "group", open: c as "(" | "[" | "{", arg: read(inner) });
        i = k + 1;
        continue;
      }
    }
    out.push({ t: "ch", c });
    i++;
  }
  return out;
}

/** A box's input text as the row it was typed as. */
export const typedRow = (text: string): Row => read([...text]);

/** What a box shows for its input: as typed, or laid out again once it's been evaluated, as on the handheld. */
export function shownInput(text: string, evaluated: boolean): Row {
  if (evaluated) {
    try {
      return astToRow(parse(text));
    } catch {
      // Not something the parser reads: as typed.
    }
  }
  return typedRow(text);
}

/** A box's result in 2D, as Calculator history draws one. */
export function shownOutput(text: string): Row {
  try {
    return astToRow(parse(text));
  } catch {
    return chars(text);
  }
}

const TEMPLATES: TemplateId[] = ["frac", "pow", "sqrt", "nroot", "abs", "exp", "logbase", "deriv", "nderiv", "integral", "defintegral", "limit", "sum", "product", "piecewise2", "system2", "matrix", "rowmatrix", "colmatrix"];
const BY_TEXT = new Map<string, TemplateId>();
for (const id of TEMPLATES) {
  const t = rowToLinear([templateNode(id)]);
  if (!BY_TEXT.has(t)) BY_TEXT.set(t, id);
}

/** The template an empty template's text stands for (the palette and menus send it as text), or null. */
export const templateOf = (text: string): TemplateId | null => BY_TEXT.get(text) ?? null;
