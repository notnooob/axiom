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
import { definedFunctions } from "../engine/client";
import { inRadiansOnly } from "../engine/eval-limit";
import { keptText } from "../engine/eval-source";
import { statDefinitions, statNames } from "../engine/stat-members";
import { decimalText } from "../engine/stats";
import { giacName, userName } from "../engine/translate";
import { definedSources, readLibraryLine, splitLines, type Definition } from "../engine/program";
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

/**
 * A dotted variable the handheld works out for itself and doesn't give a student to work with: a
 * sequence's first terms (u1.initialterms), what a system of differential equations was drawn from
 * (de1.x_01, and de1.y1_01, which reads them), and the function a set of statistics results keeps itself
 * in (stat.stat). Kept as the file has it, and written back beside what it belongs to.
 */
export const ownWorking = (name: string, f?: string) => Boolean(Number(f) & 0x100) || /^de1\./.test(name) || /\.(stat|initialterms)$/.test(name);

/**
 * Whether two values' text say the same, however each writes its decimals (8. and 8.0): what tells
 * that statistics results are still the ones the file came with.
 */
export function sameValue(a: string, b: string): boolean {
  const plain = (s: string) => s.replace(/−/g, "-").replace(/\s+/g, "").replace(/\d+\.?\d*|\.\d+/g, (n) => String(Number(Number(n).toPrecision(12))));
  return plain(a) === plain(b);
}

/** A variable's name from the file: TI's x̄ in stat.x̄ as Axiom's, the F of an F test a plain f, and the ² of stat.r² left a letter, not a power. */
export const symName = (name: string) => fromTiChars(name.replace(/\uF021/g, "f")).replace(/\^2/g, "²");

/** And back. */
export const tiName = (name: string) => toTiChars(name).replace(/\^2/g, "²");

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
  // A condition is stored unevaluated: '(x=1) and (y=2)' (engine/eval-conditions.ts).
  const s = giac.trim().replace(/^'([\s\S]*)'$/, "$1");
  // A plain decimal keeps every digit it was typed with.
  const num = /^(-?)(\d+\.?\d*|\.\d+)(?:e([-+]?\d+))?$/i.exec(s);
  if (num) return toSymChars(`${num[1] ? "−" : ""}${num[2]}${num[3] ? `ᴇ${num[3].replace(/^\+/, "").replace("-", "−")}` : ""}`);
  try {
    const value = format(s, { hint: "plain", digits: 14, listify: !s.startsWith("[[") });
    // A matrix of one row has its row's brackets too: [[1,2]].
    return tiText(value.k === "mat" && value.rows.length === 1 ? `[${print(value)}]` : print(value));
  } catch {
    return null;
  }
}
/** Axiom's own text of an expression, as the handheld writes it: its letters inside a string too (a result's label "x̄"). */
const tiText = (text: string) => toSymChars(outsideQuotes(text, (t) => t.replace(/(?<![\p{L}\p{N}_.])limit\(/gu, "lim(").replace(/(?<![\p{L}\p{N}_.])i(?![\p{L}\p{N}_(])/gu, "𝑖")));

/** One <sym> entry, before escaping. */
/** c: a graphed curve's colour, 0xRRGGBB (0 for anything else). */
/** x: a sequence's or differential equation's second copy, as the handheld works it out (geographer-write.ts). */
export type SymVar = { t: number; f?: number; params?: string; value: string; c?: number; x?: string };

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

/** A statistics command's results, one line in Axiom, as the variables they stand for, with those the command cleared; any other definition is itself. */
function statisticsApart(d: string): string[] {
  const names = statNames(d);
  if (!names) return [d];
  const digits = (t: string) => t.replace(/\d+\.\d*(?:e[-+]?\d+)?/gi, (n) => decimalText(Number(Number(n).toPrecision(14))).toLowerCase());
  return [`purge(${names.gone.map(giacName).join(",")})`, ...statDefinitions(d).map((v) => outsideQuotes(v, digits))];
}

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
  const typed = definedFunctions(defs);
  // The names that hold a matrix of one row, which the engine keeps as a flat list (evaluate.ts's rowFlag).
  const rows = new Set<string>();
  for (const d of defs) {
    const mark = /^\s*cas_row_(\w+)_:=([01])\s*$/.exec(d);
    if (mark) rows[mark[2] === "1" ? "add" : "delete"](mark[1]!);
  }
  for (const raw of defs.flatMap(statisticsApart)) {
    const d = raw.trim();
    const purge = /^purge\((.*)\)$/.exec(d);
    if (purge) {
      for (const n of purge[1]!.split(",")) out.delete(userName(n.trim()));
      continue;
    }
    const m = /^([^\s(:=]+)\s*(?:\(([^)]*)\))?\s*:=([\s\S]*)$/.exec(d);
    if (!m) continue;
    const name = userName(m[1]!);
    if (name.endsWith("_") || blocks.has(name)) continue;
    // stat.stat, or a copy of it, reads the results by their labels: a function only the handheld can write.
    if (/_46_stat(\(x\):=undef|:=\w+_46_stat)$/.test(d)) continue;
    const body = m[3]!.trim();
    if (m[2] !== undefined) {
      // A compiled Func block ({return(…);}) is written from its source below.
      // Any other as it was typed, which TI keeps, or, in an older document, as the engine worked it out.
      const source = typed.get(name)?.source;
      const v = body.startsWith("{") ? null : source !== undefined ? tiText(source) : tiValue(held(inRadiansOnly(body)).replace(/\bevalf\(/g, "approx("));
      if (v === null) out.delete(name);
      else out.set(name, { t: 6, params: m[2].split(",").map((p) => userName(held(p.trim()))).filter(Boolean).join(","), value: v });
      continue;
    }
    const flat = rows.has(m[1]!) && /^'?\[(?!\[)/.test(body);
    const v = tiValue(flat ? `[${body.replace(/^'|'$/g, "")}]` : body);
    if (v === null) out.delete(name);
    else out.set(name, { t: symType(v), value: v });
  }
  for (const b of blocks.values()) {
    // Define LibPub area(r)=π*r^2 stays the one line it is.
    const line = readLibraryLine(b.source) ? b.lines[0]!.replace(/^Return /, "") : null;
    const value = line === null ? blockText(b, b.source) : tiText(keptText(line));
    out.set(b.name, { t: b.kind === "Prgm" ? 7 : 6, f: accessFlags(b.access), params: b.params.join(","), value });
  }
  return out;
}

/**
 * The list variables a problem's definitions leave, each with its list as Giac's text: what Data &
 * Statistics can plot beside the sheets' columns. Not a matrix of one row, kept as a flat list
 * (cas_row_), nor a list a later definition replaced with something else.
 */
export function listVars(defs: string[]): Map<string, string> {
  const out = new Map<string, string>();
  const rows = new Set<string>();
  for (const raw of defs) {
    const d = raw.trim();
    const purge = /^purge\((.*)\)$/.exec(d);
    const m = /^([A-Za-z]\w*)\s*(\([^)]*\))?\s*:=\s*([\s\S]*)$/.exec(d);
    const mark = m && /^cas_row_(\w+)_$/.exec(m[1]!);
    if (purge) for (const n of purge[1]!.split(",")) out.delete(userName(n.trim()));
    else if (mark) rows[m[3]!.trim() === "1" ? "add" : "delete"](mark[1]!);
    else if (m) {
      const name = userName(m[1]!);
      if (!m[2] && /^\[(?!\s*\[)/.test(m[3]!) && !rows.has(m[1]!) && !name.endsWith("_")) out.set(name, m[3]!);
      else out.delete(name);
    }
  }
  return out;
}

/**
 * A list of numbers with its decimals to the handheld's 14 digits: text is Giac's of the list, which
 * shows 12, and full the same list with every digit the engine holds. Null for a list of anything else.
 */
export function listDigits(text: string, full: string): string | null {
  const items = (s: string) => (/^\[[^[\]"]*\]$/.test(s) ? s.slice(1, -1).split(",") : []);
  const [shown, all] = [items(text), items(full)];
  if (!shown.length || shown.length !== all.length) return null;
  const out = shown.map((v, i) => {
    if (!/\.\d|\d\./.test(v)) return v;
    if (!/^-?\d*\.\d*(e[-+]?\d+)?$/.test(v)) return null;
    const n = Number(Number(all[i]).toPrecision(14));
    // Still a decimal: Giac takes 3 for the exact number.
    return Number.isFinite(n) ? String(n).replace(/^(-?\d+)(?=e|$)/, "$1.0") : null;
  });
  return out.includes(null) ? null : `[${out.join(",")}]`;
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
    if (name.endsWith("_")) return;
    // Names in it, outside its strings and past a number's exponent (2.5e-3).
    // A condition kept unevaluated, '(x=1) and (y=2)', is its own value already.
    const names = !m[2]!.startsWith("'") && /[A-Za-z]/.test(m[2]!.replace(/"(?:[^"]|"")*"/g, "").replace(/\d\.?\d*e[-+]?\d+/gi, ""));
    // So is a list still to be worked out, {1,2.5}*1.5: nothing plots or writes that as it stands.
    const working = /^[^'"]*\[/.test(m[2]!) && /[\d.\])]\s*\.?[-+*/^]/.test(m[2]!.replace(/"(?:[^"]|"")*"/g, "").replace(/\d\.?\d*e[-+]?\d+/gi, ""));
    if (names || working) out.set(m[1]!, i);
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
