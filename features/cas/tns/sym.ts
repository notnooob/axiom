// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A problem's variables as TI keeps them, in ProblemN.xml's <sym>: one
 *   <e t="type" f="flags" c="0"><n>name</n><p>parameters</p><v>value</v></e>
 * per variable, as checked on a real CX II CAS. The types: 1 a list, 2 a
 * matrix, 3 a number (2/3 and 3.25 too), 4 any other expression (π+√(2),
 * t^2+1, true), 5 a string, 6 a function, 7 a program; <p> only for 6 and 7.
 * A Func or Prgm block's lines are joined by a carriage return and ":". The
 * flags mark a library object: 65536 LibPub, 196608 LibPriv. The handheld
 * sorts the entries by name when it saves.
 *
 * import.ts turns the entries into statements to replay; export.ts writes
 * them from the engine's definitions (definedVars), the pages and those
 * statements. This file is the part both share, and has no DOM in it.
 */
import { format } from "../engine/format";
import { print } from "../math/print";
import { userName } from "../engine/translate";
import { definedSources, splitLines, type Definition } from "../engine/program";
import { fromTiChars, outsideQuotes, toTiChars } from "./ti-text";

/**
 * TI's own characters (its font's private ones) in a variable's text, and
 * Axiom's for the same (ti-text.ts has them all): the imaginary unit, ℯ, the
 * transpose, the exponent's ᴇ, ⁻¹ and the derivative, and on reading the c
 * and n of deSolve's and solve's arbitrary constants. A variable written with
 * Axiom's 𝑖 or ᴇ instead is refused by the handheld, which drops it as the
 * file opens (checked on a real CX II CAS). A minus sign is left as it is.
 */
export const fromSymChars = fromTiChars;
export const toSymChars = toTiChars;

/** Library access from an entry's flags. */
export function symAccess(f: string | undefined): "" | "LibPub" | "LibPriv" {
  const n = Number(f) || 0;
  return n & 0x20000 ? "LibPriv" : n & 0x10000 ? "LibPub" : "";
}
/** An entry's flags for a library access. */
export const accessFlags = (access: string) => (access === "LibPub" ? 65536 : access === "LibPriv" ? 196608 : 0);

/** TI's type for a value as text: 1 a list, 2 a matrix, 3 a number, 4 any other expression, 5 a string. */
export function symType(v: string): 1 | 2 | 3 | 4 | 5 {
  const s = v.trim();
  if (s.startsWith('"')) return 5;
  if (s.startsWith("{")) return 1;
  if (s.startsWith("[")) return 2;
  if (/^[−-]?(\d+\.?\d*|\.\d+)([ᴇ\uf000][−-]?\d+)?(\/\d+)?$/.test(s)) return 3;
  return 4;
}

/**
 * A value from the engine's definitions (Giac's text) as the handheld writes
 * it, or null when it can't be written. Giac's imaginary unit is a bare i.
 */
export function tiValue(giac: string): string | null {
  const s = giac.trim();
  // A plain decimal keeps every digit it was typed with.
  const num = /^(-?)(\d+\.?\d*|\.\d+)(?:e([-+]?\d+))?$/i.exec(s);
  if (num) return toSymChars(`${num[1] ? "−" : ""}${num[2]}${num[3] ? `ᴇ${num[3].replace(/^\+/, "").replace("-", "−")}` : ""}`);
  try {
    const text = print(format(s, { hint: "plain", digits: 14, listify: !s.startsWith("[[") }));
    return outsideQuotes(text, (t) => toSymChars(t.replace(/(?<![\p{L}\p{N}_.])i(?![\p{L}\p{N}_(])/gu, "𝑖")));
  } catch {
    return null;
  }
}

/** One <sym> entry, before escaping. */
/** c: a graphed curve's colour, 0xRRGGBB (0 for anything else). */
export type SymVar = { t: number; f?: number; params?: string; value: string; c?: number };

/**
 * A block's lines as they were typed, comments and indents kept (a
 * definition's own lines drop both), or null when the text isn't a block.
 */
export function typedLines(source: string): string[] | null {
  const m = /^\s*Define\s[^=]*=\s*(Func|Prgm)\b([\s\S]*)$/i.exec(source);
  if (!m) return null;
  const lines = splitLines(m[2]!, true);
  if (lines.at(-1)?.trim().toLowerCase() !== `end${m[1]!.toLowerCase()}`) return null;
  return lines.slice(0, -1);
}

/**
 * A function's or program's block as TI keeps its value: the lines joined by
 * a carriage return and ":". source, the block as typed, keeps its comments
 * and indents.
 */
export const blockText = (d: Pick<Definition, "kind" | "lines">, source?: string) =>
  toSymChars([d.kind, ...((source !== undefined && typedLines(source)) || d.lines), `End${d.kind}`].join("\r:"));

/**
 * The variables a problem's engine definitions leave, by name, as <sym>
 * entries: numbers, expressions, lists, matrices, strings and one-line
 * functions from their Giac text, and Func and Prgm blocks as they were typed
 * (with their library access). The latest of each; none that DelVar removed,
 * and none of the engine's own (their names end in _).
 */
export function definedVars(defs: string[]): Map<string, SymVar> {
  const out = new Map<string, SymVar>();
  const blocks = definedSources(defs);
  // Parameters are held (f(x_p_):=x_p_^2): back as typed.
  const held = (t: string) => t.replace(/\b([A-Za-z]\w*?)_p_\b/g, "$1");
  for (const raw of defs) {
    const d = raw.trim();
    const purge = /^purge\((.*)\)$/.exec(d);
    if (purge) {
      for (const n of purge[1]!.split(",")) out.delete(userName(n.trim()));
      continue;
    }
    const m = /^([^\s(:=]+)\s*(?:\(([^)]*)\))?\s*:=([\s\S]*)$/.exec(d);
    if (!m) continue;
    const name = userName(m[1]!);
    if (name.endsWith("_") || name.includes(".") || blocks.has(name)) continue;
    const body = m[3]!.trim();
    if (m[2] !== undefined) {
      // A compiled Func block ({return(…);}) is written from its source below.
      const v = body.startsWith("{") ? null : tiValue(held(body));
      if (v === null) out.delete(name);
      else out.set(name, { t: 6, params: m[2].split(",").map((p) => userName(held(p.trim()))).filter(Boolean).join(","), value: v });
      continue;
    }
    const v = tiValue(body);
    if (v === null) out.delete(name);
    else out.set(name, { t: symType(v), value: v });
  }
  for (const b of blocks.values()) out.set(b.name, { t: b.kind === "Prgm" ? 7 : 6, f: accessFlags(b.access), params: b.params.join(","), value: blockText(b, b.source) });
  return out;
}

/**
 * The plain variables whose definition names something else (b:=a^2, not
 * a:=5 or f(x):=…), the latest of each: its index in defs, by its name in the
 * engine. TI keeps such a variable's value, not how it was worked out: a:=5,
 * b:=a^2 leaves b as 25 in the file, so 7→a on the handheld still gives 25
 * for b (checked on a real CX II CAS). An expression that is its own value
 * (c:=x^2+q with q unset) is kept as it is either way.
 */
export function storesToValue(defs: string[]): Map<string, number> {
  const out = new Map<string, number>();
  defs.forEach((raw, i) => {
    const d = raw.trim();
    const purge = /^purge\((.*)\)$/.exec(d);
    if (purge) {
      for (const n of purge[1]!.split(",")) out.delete(n.trim());
      return;
    }
    const m = /^([A-Za-z]\w*)\s*:=([\s\S]*)$/.exec(d);
    if (!m) return;
    const name = userName(m[1]!);
    if (name.endsWith("_") || name.includes(".")) return;
    // Names in it, outside its strings and past a number's exponent (2.5e-3).
    const names = /[A-Za-z]/.test(m[2]!.replace(/"(?:[^"]|"")*"/g, "").replace(/\d\.?\d*e[-+]?\d+/gi, ""));
    if (names) out.set(m[1]!, i);
    else out.delete(m[1]!);
  });
  return out;
}

/** What a value is kept under: every definition up to and including its own (replaying those leaves the same value). */
export const storedValueKey = (defs: string[], i: number) => defs.slice(0, i + 1).join("\n");

/**
 * The definitions with each variable storesToValue names written as the value
 * the engine holds for it (values, by storedValueKey, as Giac's text), where
 * that's known. Giac's := works its right side out as it stores, so
 * replaying these leaves the engine exactly as replaying the originals did.
 */
export function withStoredValues(defs: string[], values: ReadonlyMap<string, string>): string[] {
  let out: string[] | null = null;
  for (const [name, i] of storesToValue(defs)) {
    const v = values.get(storedValueKey(defs, i));
    if (v === undefined) continue;
    out ??= defs.slice();
    out[i] = `${name}:=${v}`;
  }
  return out ?? defs;
}
