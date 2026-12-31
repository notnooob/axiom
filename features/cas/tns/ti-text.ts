// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Maths text as TI's files write it, and back: the one place that knows TI's
 * characters, for every page and the problem's variables. TI keeps a few
 * symbols as characters of its own font (private-use code points) where Axiom
 * uses Unicode's: ℯ, 𝑖, the E of scientific notation, ᵀ, ⁻¹, the derivative's
 * d and the n and c of an arbitrary integer and constant (n1, c1); its sum and
 * product are ∑ and ∏, and a negation is "−" while a subtraction is "-". A file
 * written with Axiom's characters opens, but the handheld can't read them: ℯ
 * shows as an empty box (and a graph of it isn't drawn), d(x^3,x) as a
 * function d, and −2 as a subtraction; a variable written with Axiom's 𝑖 or ᴇ
 * is dropped as the file opens. All checked on a real CX II CAS.
 *
 *   toTiChars / fromTiChars  the characters only, every minus sign as it is
 *                            (a variable's value, a cell, a graph's expression,
 *                            a program's text)
 *   toTiText / fromTiText    a Calculator or Notes row: the characters, and
 *                            negation as "−", an answer's i, n1 and c1
 */

import { secondsAs } from "../engine/program";

/** The handheld's E of scientific notation (1E−13), as its files write it. */
export const TI_E = "\uF000";

/** TI's character for each of Axiom's: the same glyph in TI's font, inside a string too. */
const GLYPHS: [axiom: string, ti: string][] = [
  ["ℯ", ""],
  ["𝑖", ""],
  ["ᴇ", ""],
  ["ᵀ", ""],
  // The radian and gradian signs: with Axiom's in it, a program's file doesn't open ("Missing start or end of block syntax").
  ["ʳ", "\uF001"],
  ["ᵍ", "\uF040"],
  ["⁻¹", ""],
  // In statistics results' names: stat.x̄, stat.sₙ₋₁x.
  ["x̄", ""],
  ["ȳ", "\uF004"],
  ["p̂", "\uF044"],
  ["ₙ", ""],
];
/** The n of an arbitrary integer (solve's n1) and the c of an arbitrary constant (deSolve's c1). */
const CONSTS = { n: "", c: "" } as const;
/** The derivative: d( outside a string is always the derivative on the handheld (d can't be a variable's name there). */
const DERIV = "";

/** Not part of a name or a number on that side. */
const EDGE = "(?<![\\p{L}\\p{N}_.\\uF000-\\uF0FF])";
const END = "(?![\\p{L}\\p{N}_(])";

/** Each stretch of text outside double quotes, changed by fn: a string's own characters are left alone. */
export const outsideQuotes = (s: string, fn: (t: string) => string) =>
  s
    .split(/("(?:[^"]|"")*")/)
    .map((part, i) => (i % 2 ? part : fn(part)))
    .join("");

/** What a minus after this character (or word) is: a negation after an operator, a bracket or nothing. */
const BEFORE_NEGATION = new Set([..."([{,=≠<>≤≥+-−*/^→:|∠·×÷&⇒⇔", "and", "or", "xor", "nand", "nor", "not"]);

/** Each "-" that negates rather than subtracts, as "−". */
function negations(t: string): string {
  let out = "";
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (c !== "-") {
      out += c;
      continue;
    }
    const before = out.trimEnd();
    // and/or/xor/not as words (x=2 or −3), not the end of a name (color-1).
    const word = /(?:^|[^\p{L}\p{N}_])([A-Za-z]+)$/u.exec(before)?.[1];
    const last = before.slice(-1);
    out += !before || BEFORE_NEGATION.has(last) || (word !== undefined && BEFORE_NEGATION.has(word) && /\s$/.test(out)) ? "−" : "-";
  }
  return out;
}

/**
 * Axiom's characters the handheld's font hasn't got, as the nearest it has: a
 * prime (A′, an image's name) as the ' its keypad types, and ℓ as a plain l
 * (the handheld writes a name in italic anyway). Both showed as an empty box
 * (checked on a real CX II CAS). One way only: a ' or an l read back stays one.
 */
const NEAREST: [axiom: string, ti: string][] = [
  ["′", "'"],
  ["″", "''"],
  ["ℓ", "l"],
];

/** The glyphs, and an angle's seconds as two ' (85°56'37.2''), where a " would start a string. */
const glyphsToTi = (t: string) => [...GLYPHS, ...NEAREST].reduce((s, [ax, ti]) => s.split(ax).join(ti), secondsAs(t, "''"));

/** Axiom's symbols that mean something (∑, ∏, the derivative, a number's E), outside strings, in TI's characters. */
const symbolsToTi = (t: string) =>
  t
    // The handheld has no ² or ³ character: x² typed or pasted as one is a syntax error there.
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    // Its ⁻¹ is only the end of a function's name (sin⁻¹).
    .replace(/(?<!(?:sin|cos|tan|csc|sec|cot)h?)\uF005/g, "^(-1)")
    .replace(new RegExp(`${EDGE}Σ\\(`, "gu"), "∑(")
    .replace(new RegExp(`${EDGE}Π\\(`, "gu"), "∏(")
    .replace(new RegExp(`${EDGE}d\\(`, "gu"), `${DERIV}(`)
    // 2.E20, as Axiom writes a big answer: TI's own E.
    .replace(new RegExp(`${EDGE}(\\d+\\.?\\d*|\\.\\d+)E(?=[-−]?\\d)`, "gu"), "$1");

/**
 * Axiom's text in TI's characters, every minus sign left as it is: for a
 * variable's value, a cell, a graph's expression and a program's text. The
 * glyphs go across inside strings too (they're the same letter in TI's font);
 * the derivative, ∑, ∏ and a number's E only outside them.
 */
export const toTiChars = (s: string) => outsideQuotes(glyphsToTi(s), symbolsToTi);

/**
 * TI's characters in Axiom's, every minus sign left as it is: the glyphs, the
 * derivative, n1 and c1's letters, the F of an F test, and a no-break space (in
 * statistics names) as a space. Anywhere in the text: TI's private characters are never anything else.
 */
export const fromTiChars = (s: string) =>
  [...GLYPHS.map(([ax, ti]) => [ti, ax] as const), [DERIV, "d"] as const, [CONSTS.n, "n"] as const, [CONSTS.c, "c"] as const, [" ", " "] as const, ["\uF021", "F"] as const].reduce(
    (t, [ti, ax]) => t.split(ti).join(ax),
    s,
  );

/**
 * Axiom's linear text (an entry or an answer) in TI's characters, with each
 * negation as "−". An answer's bare i is the imaginary unit, and its n1, n2 …
 * and c1, c2 … are arbitrary integers and constants, unless the entry itself
 * used that name (`input`). Inside a string only the glyphs change: Axiom's ℯ
 * there is a box on the handheld, and its 𝑖 is dropped (checked on a real CX II CAS).
 */
export function toTiText(s: string, answer?: { input: string }): string {
  return outsideQuotes(glyphsToTi(s), (t) => {
    t = symbolsToTi(t);
    if (answer) {
      const typed = new Set(answer.input.match(/[\p{L}_][\p{L}\p{N}_]*/gu) ?? []);
      t = t
        .replace(new RegExp(`${EDGE}i${END}`, "gu"), "")
        .replace(new RegExp(`${EDGE}([nc])(\\d+)${END}`, "gu"), (m, v: "n" | "c", k: string) => (typed.has(m) ? m : `${CONSTS[v]}${k}`));
    }
    return negations(t);
  });
}

/** The arbitrary constants (c5, n1 …) TI's text holds as its own characters, by the names Axiom reads them as. */
export function tiConstants(s: string): string[] {
  const out = new Set<string>();
  for (const m of s.matchAll(new RegExp(`([${CONSTS.n}${CONSTS.c}])(\\d+)`, "gu"))) out.add(`${m[1] === CONSTS.n ? "n" : "c"}${m[2]}`);
  return [...out];
}

/**
 * Those names (from tiConstants) in Axiom's text as TI's characters again,
 * outside strings: a file's arbitrary constants go back as it wrote them, and
 * a c1 the student typed elsewhere stays a plain name.
 */
export function withTiConstants(s: string, names: readonly string[]): string {
  const ok = names.filter((n) => /^[nc]\d+$/.test(n));
  if (!ok.length) return s;
  const re = new RegExp(`${EDGE}(${ok.join("|")})${END}`, "gu");
  return outsideQuotes(s, (t) => t.replace(re, (m) => CONSTS[m[0] as "n" | "c"] + m.slice(1)));
}

/** TI's text in Axiom's characters: the reverse of toTiText (∑ and ∏ as Σ and Π, "−" as "-" and an angle's seconds as ", outside strings). */
export function fromTiText(s: string): string {
  return outsideQuotes(fromTiChars(s), (t) => t.split("∑(").join("Σ(").split("∏(").join("Π(").split("−").join("-").replace(/(°\s*[\d.]+\s*'\s*[\d.]+\s*)''/g, '$1"'));
}
