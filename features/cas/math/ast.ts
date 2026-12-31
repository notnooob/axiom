// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
/**
 * Expression AST and a parser for the calculator's linear syntax, the text form a
 * person types on the entry line ("solve(x^2=2,x)", "2x+1|x=3").
 *
 * Everything else meets here: translate.ts turns an AST into a Giac command,
 * format.ts parses Giac's answer back into an AST and rewrites it into the
 * calculator's form, and tree.ts lays an AST out in 2D for display.
 *
 * Precedence follows the handheld: → and := lowest, then "|", or/xor, and,
 * not, relations, + −, × ÷ (implicit multiplication included), negation,
 * & (joining strings), ^ (right-associative, so −2^2 = −4 and 2^3^2 = 512),
 * postfix operators, function application.
 */

import { COMMAND_NAMES } from "../catalog/commands";
import { BUILTINS } from "./builtins";

export type Ast =
  /**
   * A number as written. A decimal in an answer is written to the Display
   * Digits setting; `full` keeps the digits it was worked out to when that
   * rounding loses some, for ans to carry on with.
   */
  | { k: "num"; v: string; full?: string }
  | { k: "sym"; name: string }
  | { k: "str"; v: string }
  /** held: left as it is by the engine, a letter in it having no value yet (eval-held.ts). */
  | { k: "call"; f: string; args: Ast[]; held?: boolean }
  /** boxed: (1∠2), a complex number in brackets of its own, where [1∠2] is a vector. */
  | { k: "bin"; op: BinOp; a: Ast; b: Ast; implicit?: boolean; boxed?: boolean }
  | { k: "neg"; a: Ast }
  | { k: "not"; a: Ast }
  | { k: "post"; op: string; a: Ast }
  | { k: "list"; items: Ast[] }
  | { k: "mat"; rows: Ast[][] }
  | { k: "define"; lhs: Ast; rhs: Ast };

export type BinOp =
  | "+"
  | "-"
  | "*"
  | "/"
  | "^"
  | "="
  | "≠"
  | "<"
  | ">"
  | "≤"
  | "≥"
  | "and"
  | "or"
  | "xor"
  | "nand"
  | "nor"
  | "⇒"
  | "⇔"
  | "|"
  | "→"
  | ":="
  /** Element by element, a list's or matrix's: [1,2].*[3,4] is [3,8]. */
  | ".+"
  | ".-"
  | ".*"
  | "./"
  | ".^"
  /** Several commands on one line, run in turn: 1→a:2→b:a+b. */
  | ":"
  /** Polar form, r∠θ. */
  | "∠"
  /** Two strings joined: "ab"&"cd" is "abcd". */
  | "&"
  /** Side by side, nothing between: an answer's degrees, minutes and seconds, 25°42'(360/7)" (▶DMS). */
  | "";

export class ParseError extends Error {}

/**
 * A string's characters Giac rewrites as its own maths even inside quotes
 * ("cm²" came back as "cmmicro ²", "x≥2" as "x ≥ 2"), as private-use ones it
 * leaves alone, and back again in what it answers.
 */
export const toGiacText = (s: string) => s.replace(/[\u00a0-\u00bf\u00d7\u2192\u2200-\u227f\u25b6\u25ba]/g, (c) => String.fromCharCode(0xe000 + (c.charCodeAt(0) & 0xfff)));
export const fromGiacText = (s: string) => s.replace(/[\ue0a0-\ue0bf\ue0d7\ue192\ue200-\ue27f\ue5b6\ue5ba]/g, (c) => String.fromCharCode(c.charCodeAt(0) - (c < "\ue100" ? 0xe000 : 0xc000)));

// ---------------------------------------------------------------- tokens

type Tok =
  | { t: "num"; v: string }
  | { t: "id"; v: string; space: boolean }
  | { t: "str"; v: string }
  | { t: "op"; v: string; space: boolean }
  | { t: "end" };

/** Characters that are one-character names on their own. */
// ? stands for each element in countIf and sumIf criteria (?<5, 2<?<8).
const SYMBOL_CHARS = new Set(["π", "ℯ", "∞", "𝑖", "?"]);
/** Prefix operators that take a parenthesised argument: √(x), ∫(…), Σ(…). */
const PREFIX_FUNCS = new Set(["√", "∫", "Σ", "Π", "∂"]);
const POSTFIX = new Set(["!", "%", "°", "ʳ", "ᵍ", "'", "ᵀ", "⁻¹", "²", "³"]);
const WORD_OPS = new Set(["and", "or", "xor", "nand", "nor", "not"]);
/** Commands written without parentheses: "DelVar a,b", "Define f(x)=…". */
export const COMMAND_WORDS = new Set([
  "Define",
  "DelVar",
  "CopyVar",
  "ClearAZ",
  "SortA",
  "SortD",
  "Fill",
  "RandSeed",
  "OneVar",
  "FiveNumSummary",
  "TwoVar",
  "LinRegMx",
  "LinRegBx",
  "QuadReg",
  "CubicReg",
  "QuartReg",
  "ExpReg",
  "PowerReg",
  "LnReg",
  "zInterval_1Prop",
  "zInterval",
  "zTest",
  "tInterval",
  "tTest",
  "zTest_1Prop",
  "MedMed",
  "zInterval_2Samp",
  "tInterval_2Samp",
  "zInterval_2Prop",
  "LinRegtIntervals",
  "MultRegIntervals",
  "zTest_2Samp",
  "tTest_2Samp",
  "zTest_2Prop",
  "χ²GOF",
  "χ²2way",
  "FTest_2Samp",
  "LinRegtTest",
  "MultRegTests",
  "ANOVA",
  "ANOVA2way",
  "SinReg",
  "Logistic",
  "LogisticD",
  "MultReg",
  "Disp",
]);

/** Function names that contain ▶ (exp▶list is a function, x▶Decimal is not). */
const INVERTIBLE = new Set(["sin", "cos", "tan", "csc", "sec", "cot", "sinh", "cosh", "tanh", "csch", "sech", "coth"]);
const ARROW_NAMES = new Set(["list▶mat", "mat▶list", "exp▶list", "freqTable▶list", "P▶Rx", "P▶Ry", "R▶Pr", "R▶Pθ"]);

/**
 * Names aren't case-sensitive, as on the handheld: SOLVE( and Solve( are
 * solve(, and A is the variable a. A command keeps its own spelling (nSolve,
 * OneVar); every other name is lowercased.
 */
const COMMANDS = new Map<string, string>();
for (const n of [
  "ans",
  ...BUILTINS,
  ...COMMAND_WORDS,
  ...WORD_OPS,
  ...INVERTIBLE,
  ...[...INVERTIBLE].map((f) => `${f}⁻¹`),
  ...ARROW_NAMES,
  ...COMMAND_NAMES.map((name) => name.replace(/^▶/, "").replace(/\($/, "")),
  // The handheld's, but not in the catalog yet.
  ...(
    "newList seqGen deltaList ifFn isVoid delVoid getVarInfo getLockInfo getKey warnCodes Lock Unlock Func EndFunc Prgm " +
    "EndPrgm Local Return If Then Else ElseIf EndIf For EndFor While EndWhile Loop EndLoop Exit Stop Goto Lbl Send"
  ).split(" "),
])
  if (!COMMANDS.has(n.toLowerCase())) COMMANDS.set(n.toLowerCase(), n);
/**
 * The names that can be typed on a plain keyboard for a function whose own
 * has a symbol in it, which the entry then shows, as on the handheld.
 */
const TYPED_AS: Record<string, string> = {
  ...Object.fromEntries([...INVERTIBLE].map((f) => [`arc${f}`, `${f}⁻¹`])),
  sumSeq: "Σ", prodSeq: "Π", nDeriv: "centralDiff", deltaList: "ΔList", deltaTmpCnv: "ΔtmpCnv",
  chi2Pdf: "χ²Pdf", chi2Cdf: "χ²Cdf", invChi2: "invχ²", chi2GOF: "χ²GOF", chi22way: "χ²2way",
};
for (const [name, f] of Object.entries(TYPED_AS)) COMMANDS.set(name.toLowerCase(), f);
const canonicalName = (v: string) => COMMANDS.get(v.toLowerCase()) ?? v.toLowerCase();
/** One of the handheld's own commands or functions, not a user's name. */
export const isCommand = (name: string) => COMMANDS.get(name.toLowerCase()) === name;
/**
 * A name a variable can't take because one of the handheld's commands has
 * it, in any case (count, Mean, LINREGMX), as the handheld refuses them.
 */
export const isReservedName = (name: string) => COMMANDS.has(name.toLowerCase());

const isDigit = (c: string) => c >= "0" && c <= "9";
const isIdStart = (c: string) =>
  /\p{L}/u.test(c) && !SYMBOL_CHARS.has(c) && !PREFIX_FUNCS.has(c) && c !== "ᵀ" && c !== "ʳ" && c !== "ᵍ" && c !== "ᴇ";
/** x₁ is a name, as on the handheld. */
const isSubscript = (c: string) => c >= "₀" && c <= "₉";
const isIdPart = (c: string) => isIdStart(c) || isDigit(c) || c === "_" || isSubscript(c);

/**
 * The member of a variable group, after the dot in stat.x̄ or aa.b: the
 * handheld's statistics results are named with accents (x̄, p̂), subscripts
 * (Q₁X) and Greek capitals (Σx), so those are part of the name there.
 * U+F003 is TI's own x̄.
 */
const isMemberStart = (c: string) => /\p{L}/u.test(c) || c === "";
const isMemberPart = (c: string) => isMemberStart(c) || isDigit(c) || c === "_" || /\p{M}/u.test(c) || (c >= "₀" && c <= "ₜ");
/** Results whose name ends in a square (stat.r², stat.Σx²): there the ² is part of the name, not a power. */
const SQUARED_MEMBERS = new Set(["r", "adjr", "Σx", "Σy", "χ"]);
/**
 * Group and member names fold A–Z to lower case, as every name does on the
 * handheld (stat.RegEqn is stat.regeqn), but nothing else: stat.Σx (a sum)
 * and stat.σx (a standard deviation) are different results. ȳ typed as y and
 * a combining bar is the one character.
 */
const foldMember = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase()).replace(//g, "x̄").normalize("NFC");

/** The commands that take a whole group of variables, and the command an entry's last part starts with. */
const NAMES_GROUP = new Set(["CopyVar", "DelVar"]);
const commandOf = (toks: Tok[]): string => {
  const first = toks[toks.findLastIndex((t) => "v" in t && t.v === ":") + 1];
  return first?.t === "id" ? first.v : "";
};

/** `asTyped` leaves names' case alone: Giac's answers (Gamma) aren't a person's typing. */
export function tokenize(src: string, asTyped = false): Tok[] {
  const out: Tok[] = [];
  const chars = Array.from(src);
  let i = 0;
  let space = false;
  const peek = (n = 0) => chars[i + n] ?? "";
  const take = () => chars[i++] ?? "";
  while (i < chars.length) {
    const c = peek();
    if (c === " " || c === "\t" || c === "\n") {
      space = true;
      i++;
      continue;
    }
    // © starts a comment, to the end of the line, as on the handheld (Actions ▸ Insert Comment).
    if (c === "©") {
      while (i < chars.length && peek() !== "\n") i++;
      continue;
    }
    // Hex and binary whole numbers, 0hFF and 0b101, read as the handheld's 64-bit two's complement (0hFFFFFFFFFFFFFFFB is −5).
    if (c === "0" && ((peek(1) === "h" && /[0-9A-Fa-f]/.test(peek(2))) || (peek(1) === "b" && /[01]/.test(peek(2))))) {
      const hex = peek(1) === "h";
      i += 2;
      let d = "";
      while (hex ? /[0-9A-Fa-f]/.test(peek()) : /[01]/.test(peek())) d += take();
      const u = BigInt(`${hex ? "0x" : "0b"}${d}`) % (1n << 64n);
      out.push({ t: "num", v: String(u >= 1n << 63n ? u - (1n << 64n) : u) });
      space = false;
      continue;
    }
    // Numbers: 12, 1.5, .5, 1.2E-6 (E or the small-cap ᴇ the handheld uses).
    if (isDigit(c) || (c === "." && isDigit(peek(1)))) {
      let v = "";
      while (isDigit(peek()) || peek() === ".") v += take();
      if ((peek() === "E" || peek() === "ᴇ") && (isDigit(peek(1)) || ((peek(1) === "-" || peek(1) === "−") && isDigit(peek(2))))) {
        i++;
        v += "E";
        if (peek() === "-" || peek() === "−") {
          v += "-";
          i++;
        }
        while (isDigit(peek())) v += take();
      }
      out.push({ t: "num", v });
      space = false;
      continue;
    }
    if (c === '"') {
      // Two quotes inside a string are one quote in it, as the handheld reads
      // "a""b" (checked on a real CX II CAS) and as Giac writes one back.
      let v = "";
      i++;
      while (i < chars.length && (peek() !== '"' || peek(1) === '"')) v += peek() === '"' ? (i++, take()) : take();
      i++;
      out.push({ t: "str", v });
      space = false;
      continue;
    }
    // A unit, _m or _°C: one name, kept as typed (the engine finds units in any case).
    if (c === "_" && /[\p{L}°]/u.test(peek(1))) {
      let v = take() + take();
      while (i < chars.length && isIdPart(peek())) v += take();
      out.push({ t: "id", v, space });
      space = false;
      continue;
    }
    if (isIdStart(c)) {
      let v = "";
      while (i < chars.length && isIdPart(peek())) v += take();
      // list▶mat, P▶Rx …: names with the arrow inside, not a conversion.
      while (peek() === "▶" || peek() === "►") {
        let rest = "";
        let j = i + 1;
        while (j < chars.length && isIdPart(chars[j] ?? "")) rest += chars[j++];
        if (!ARROW_NAMES.has(`${v}▶${rest}`)) break;
        v = `${v}▶${rest}`;
        i = j;
      }
      // χ²Pdf, invχ², χ²GOF …: the square is part of the command's name, not a power.
      if (peek() === "²") {
        let rest = "";
        let j = i + 1;
        while (j < chars.length && isIdPart(chars[j] ?? "")) rest += chars[j++];
        if (isCommand(`${v}²${rest}`)) {
          v = `${v}²${rest}`;
          i = j;
        }
      }
      // sin⁻¹, cosh⁻¹ …: the inverse is part of the name, not a power.
      if (INVERTIBLE.has(v) && peek() === "⁻" && peek(1) === "¹") {
        v += "⁻¹";
        i += 2;
      }
      // stat.x̄, aa.b: a member of a variable group is one name.
      if (!asTyped && peek() === "." && isMemberStart(peek(1))) {
        i++;
        let m = "";
        while (i < chars.length && isMemberPart(peek())) m += take();
        if (peek() === "²" && SQUARED_MEMBERS.has(foldMember(m))) m += take();
        out.push({ t: "id", v: `${foldMember(v)}.${foldMember(m)}`, space });
        space = false;
        continue;
      }
      // stat., mine.: a whole group, named to CopyVar or DelVar.
      if (!asTyped && peek() === "." && !isDigit(peek(1)) && NAMES_GROUP.has(commandOf(out))) {
        i++;
        out.push({ t: "id", v: `${foldMember(v)}.`, space });
        space = false;
        continue;
      }
      if (!asTyped) v = canonicalName(v);
      if (WORD_OPS.has(v)) out.push({ t: "op", v, space });
      else out.push({ t: "id", v, space });
      space = false;
      continue;
    }
    // ΣInt and ΣPrn (amortisation) are names, not Σ of int(…).
    if (c === "Σ" && /^(int|prn)$/i.test(chars.slice(i + 1, i + 4).join("")) && !isIdPart(peek(4))) {
      out.push({ t: "id", v: /^int$/i.test(chars.slice(i + 1, i + 4).join("")) ? "ΣInt" : "ΣPrn", space });
      i += 4;
      space = false;
      continue;
    }
    if (SYMBOL_CHARS.has(c)) {
      out.push({ t: "id", v: c === "𝑖" ? "i" : c, space });
      i++;
      space = false;
      continue;
    }
    // ▶Decimal, ▶Polar …: one postfix token. ► is the same arrow drawn wider.
    if (c === "▶" || c === "►") {
      let v = "▶";
      i++;
      // ▶_ft^2, ▶_m/_s: the units to convert to, all of them.
      if (peek() === "_") while (i < chars.length && /[\p{L}\p{N}_°^*/−-]/u.test(peek())) v += take();
      while (i < chars.length && isIdPart(peek())) v += take();
      // ▶approxFraction() is written with empty brackets.
      if (peek() === "(" && peek(1) === ")") i += 2;
      // ▶approxFraction(0.01) and ▶logbase(10): what's in the brackets is part of the conversion, as a unit's name is.
      else if (peek() === "(" && /^▶(approxFraction|logbase)$/i.test(v)) {
        let depth = 0;
        do {
          if (peek() === "(") depth++;
          if (peek() === ")") depth--;
          v += take();
        } while (depth && i < chars.length);
      }
      out.push({ t: "op", v, space });
      space = false;
      continue;
    }
    // .+ .− .· ./ and .^ (Matrix & Vector ▸ Element Operations): 2.+3 is the number 2. and a +.
    const dotted = c === "." ? /^[-+*/^−–·×÷]/.exec(peek(1))?.[0] : undefined;
    if (dotted) {
      out.push({ t: "op", v: `.${{ "−": "-", "–": "-", "·": "*", "×": "*", "÷": "/" }[dotted] ?? dotted}`, space });
      i += 2;
      space = false;
      continue;
    }
    const two = c + peek(1);
    // 5=:a stores as → does.
    const TWO: Record<string, string> = { "=:": "→", ":=": ":=", "<=": "≤", ">=": "≥", "/=": "≠", "=>": "⇒", "->": "→", "⁻¹": "⁻¹" };
    if (two === "<=" && peek(2) === ">") {
      out.push({ t: "op", v: "⇔", space });
      i += 3;
      space = false;
      continue;
    }
    const twoOp = TWO[two];
    if (twoOp) {
      out.push({ t: "op", v: twoOp, space });
      i += 2;
      space = false;
      continue;
    }
    // Degrees, minutes and seconds, 12°30'15": one angle, (12+30/60+15/3600)°, as on the
    // handheld (12°30' is 25/2 in Degree mode, 5·π/72 in Radian), not 12° times 30's derivative.
    const last = out[out.length - 1];
    if (c === "°" && last?.t === "num") {
      const dms = /^°\s*(\d+(?:\.\d*)?|\.\d+)\s*['′](?:\s*(\d+(?:\.\d*)?|\.\d+)\s*(?:"|″|''|′′))?/.exec(chars.slice(i).join(""));
      if (dms) {
        const op = (v: string): Tok => ({ t: "op", v, space: false });
        out.splice(out.length - 1, 1, op("("), last, op("+"), { t: "num", v: dms[1]! }, op("/"), { t: "num", v: "60" });
        if (dms[2]) out.push(op("+"), { t: "num", v: dms[2] }, op("/"), { t: "num", v: "3600" });
        out.push(op(")"), op("°"));
        i += Array.from(dms[0]).length;
        space = false;
        continue;
      }
    }
    const ONE: Record<string, string> = { "−": "-", "·": "*", "×": "*", "÷": "/", "–": "-" };
    out.push({ t: "op", v: ONE[c] ?? c, space });
    i++;
    space = false;
  }
  out.push({ t: "end" });
  return out;
}

// ---------------------------------------------------------------- parser

const BIN_PREC: Record<string, number> = {
  ":": 0.5,
  "→": 1.5,
  ":=": 1.5,
  "|": 2,
  // and before or, or before xor, nand and nor, then ⇒, then ⇔ (checked on a real CX II CAS).
  "⇔": 2.2,
  "⇒": 2.4,
  xor: 2.6,
  nand: 2.6,
  nor: 2.6,
  or: 3,
  and: 4,
  "=": 6,
  "≠": 6,
  "<": 6,
  ">": 6,
  "≤": 6,
  "≥": 6,
  // (4∠π/3+1): the angle is all that's after it, a sum too (checked on a real CX II CAS).
  "∠": 6.5,
  "+": 7,
  "-": 7,
  "±": 7,
  "*": 8,
  "/": 8,
  // "a"&"b"*2 is 2·"ab" and −"a"&"b" is −"ab", but "a"&"b"^2 is an error: & binds
  // tighter than × and negation, looser than ^ (checked on a real CX II CAS).
  "&": 9.5,
  "^": 10,
  ".+": 7,
  ".-": 7,
  ".*": 8,
  "./": 8,
  ".^": 10,
};
/** Everything binds tighter than the ":" between commands. */
const STATEMENT_PREC = 1;
const PREC_NOT = 5;
const PREC_NEG = 9;
const PREC_MUL = 8;

/**
 * giac: Giac's own answer, whose names keep their case (Gamma). asTyped: names
 * keep the case they're written in, for maths shown as written rather than
 * typed (a formula sheet's A = πr² beside its a and b); the handheld folds a
 * name typed into the entry line to lower case, so typing never uses it.
 */
export function parse(src: string, { giac = false, asTyped = giac }: { giac?: boolean; asTyped?: boolean } = {}): Ast {
  const p = new Parser(tokenize(src, asTyped), !giac);
  const ast = p.statement();
  p.expectEnd();
  return ast;
}

const END: Tok = { t: "end" };
const spaced = (tok: Tok) => "space" in tok && tok.space;

class Parser {
  private i = 0;
  constructor(
    private toks: Tok[],
    /** False for Giac's own answers, which are taken as they come. */
    private typed: boolean,
  ) {}

  private get tok(): Tok {
    return this.toks[this.i] ?? END;
  }
  private next(): Tok {
    return this.toks[this.i++] ?? END;
  }
  private isOp(v: string, tok: Tok = this.tok): boolean {
    return tok.t === "op" && tok.v === v;
  }
  private eat(v: string): void {
    if (!this.isOp(v)) throw new ParseError(`expected ${v}`);
    this.i++;
  }
  expectEnd(): void {
    if (this.tok.t !== "end") throw new ParseError("unexpected input");
  }

  /**
   * One or more commands joined by ":" (OneVar ages,1: stat.results). A
   * command's arguments and a Define's body end at the ":", so a command can
   * be followed by another, as the handheld's wizards write them.
   */
  statement(): Ast {
    let a = this.command();
    while (this.isOp(":")) {
      this.next();
      a = { k: "bin", op: ":", a, b: this.command() };
    }
    return a;
  }

  private command(): Ast {
    const t = this.tok;
    if (t.t === "id" && t.v === "Define") {
      this.next();
      // The first = ends the name, and any after it are the definition's own: Define f(x)=x=2.
      const lhs = this.expr(BIN_PREC["="]! + 1);
      if (!this.isOp("=")) throw new ParseError("Define needs name=expression");
      this.next();
      // A | belongs to the body, but a conversion (▶ln) can't be in one.
      let rhs = this.expr(BIN_PREC["|"]! + 0.1);
      while (this.isOp("|")) {
        this.next();
        rhs = { k: "bin", op: "|", a: rhs, b: this.expr(BIN_PREC["|"]! + 0.1) };
      }
      return { k: "define", lhs, rhs };
    }
    if (t.t === "id" && COMMAND_WORDS.has(t.v) && !this.isOp("(", this.toks[this.i + 1])) {
      this.next();
      const args: Ast[] = [];
      if (this.tok.t !== "end" && !this.isOp(":")) {
        args.push(this.expr(STATEMENT_PREC));
        while (this.isOp(",")) {
          this.next();
          args.push(this.expr(STATEMENT_PREC));
        }
      }
      return { k: "call", f: t.v, args };
    }
    return this.expr(STATEMENT_PREC);
  }

  expr(minPrec: number): Ast {
    let left = this.prefix();
    for (;;) {
      const t = this.tok;
      // ▶Decimal, ▶cos …: applies to everything before it, like →.
      if (t.t === "op" && t.v.startsWith("▶") && minPrec <= 2) {
        this.next();
        left = { k: "post", op: t.v, a: left };
        continue;
      }
      const prec = t.t === "op" ? BIN_PREC[t.v] : undefined;
      if (t.t === "op" && prec !== undefined) {
        if (prec < minPrec) break;
        this.next();
        // 3±x is 3+±x: one sum, with the ± its own sign.
        if (t.v === "±") {
          left = { k: "bin", op: "+", a: left, b: { k: "call", f: "±", args: [this.expr(prec + 1)] } };
          continue;
        }
        // ^ is right-associative; its exponent may carry a sign (2^-3). So is :=,
        // whose right side takes a "|": f(t):=ℯ^(−kt)|k=ln(3).
        // & sits half a step below ^, so its right side still takes a power ("a"&"b"^2), and
        // the words between | and or are closer still.
        const right = t.v === "^" || t.v === ".^" || t.v === ":=" ? this.expr(prec) : this.expr(t.v === "&" ? prec + 0.25 : t.v === "∠" ? prec + 0.5 : prec >= 2 && prec < 3 ? prec + 0.1 : prec + 1);
        left = { k: "bin", op: t.v as BinOp, a: left, b: right };
        continue;
      }
      if (PREC_MUL >= minPrec && this.startsPrimary(t)) {
        // Implicit multiplication: 2x, 3(x+1), (x+1)(x-1), 2π.
        const right = this.expr(PREC_MUL + 1);
        left = { k: "bin", op: "*", a: left, b: right, implicit: true };
        continue;
      }
      break;
    }
    return left;
  }

  private startsPrimary(t: Tok): boolean {
    if (t.t === "num" || t.t === "id" || t.t === "str") return true;
    if (t.t === "op") return t.v === "(" || t.v === "{" || t.v === "[" || PREFIX_FUNCS.has(t.v);
    return false;
  }

  private prefix(): Ast {
    const t = this.tok;
    if (this.isOp("-")) {
      this.next();
      return { k: "neg", a: this.expr(PREC_NEG) };
    }
    if (this.isOp("+")) {
      this.next();
      return this.expr(PREC_NEG);
    }
    if (this.isOp("±")) {
      this.next();
      return { k: "call", f: "±", args: [this.expr(PREC_NEG)] };
    }
    if (this.isOp("not")) {
      this.next();
      return { k: "not", a: this.expr(PREC_NOT) };
    }
    return this.postfix(this.primary(t));
  }

  private postfix(base: Ast): Ast {
    let a = base;
    for (;;) {
      const t = this.tok;
      if (t.t !== "op") break;
      if (POSTFIX.has(t.v)) {
        this.next();
        if (t.v === "²") a = { k: "bin", op: "^", a, b: { k: "num", v: "2" } };
        else if (t.v === "³") a = { k: "bin", op: "^", a, b: { k: "num", v: "3" } };
        else if (t.v === "⁻¹") a = { k: "bin", op: "^", a, b: { k: "neg", a: { k: "num", v: "1" } } };
        else a = { k: "post", op: t.v, a };
        // y'(0), y''(2): a derivative's value, as deSolve's conditions write it.
        const name = primed(a);
        if (name && this.isOp("(") && !spaced(this.tok)) {
          this.next();
          a = { k: "call", f: name, args: this.args(")") };
        }
        continue;
      }
      // Indexing a list or matrix: m[2], m[1,2], and a bracketed one, (am^3)[1,4]
      // (the handheld answers 5 there, so it's an index, not a product with [1,4]).
      const closed = this.i > 0 && this.isOp(")", this.toks[this.i - 1]);
      if (t.v === "[" && !t.space && (a.k === "sym" || a.k === "list" || a.k === "mat" || a.k === "call" || closed)) {
        this.next();
        const args = this.args("]");
        a = { k: "call", f: "index", args: [a, ...args] };
        continue;
      }
      break;
    }
    return a;
  }

  /** Arguments up to `close`, or to `or` where a row may end there too. */
  private args(close: string, or = close): Ast[] {
    const args: Ast[] = [];
    if (this.isOp(close)) {
      this.next();
      return args;
    }
    const ends = () => this.isOp(close) || this.isOp(or);
    // An empty slot (amortTbl(12,60,10,5000,,,12,12)) is an empty name.
    const arg = () => (this.isOp(",") || ends() ? sym("") : this.expr(0));
    args.push(arg());
    while (this.isOp(",")) {
      this.next();
      // [5,∠π/3]: a vector's angle goes with the length before it.
      if (close === "]" && this.isOp("∠")) {
        const length = args.pop()!;
        if (args.length) throw new ParseError("only a vector's first entry has an angle");
        this.next();
        args.push(bin("∠", length, this.expr(7)));
      } else args.push(arg());
    }
    this.eat(this.isOp(or) ? or : close);
    return args;
  }

  private primary(t: Tok): Ast {
    if (t.t === "num") {
      this.next();
      return { k: "num", v: t.v };
    }
    if (t.t === "str") {
      this.next();
      return { k: "str", v: this.typed ? t.v : fromGiacText(t.v) };
    }
    if (t.t === "id") {
      this.next();
      if (this.isOp("(") && !spaced(this.tok)) {
        this.next();
        return { k: "call", f: t.v, args: this.args(")") };
      }
      return { k: "sym", name: t.v };
    }
    if (t.t === "op") {
      if (PREFIX_FUNCS.has(t.v)) {
        this.next();
        if (this.isOp("(")) {
          this.next();
          return { k: "call", f: t.v, args: this.args(")") };
        }
        // √x without brackets: the root of the next primary.
        return { k: "call", f: t.v, args: [this.postfix(this.primary(this.tok))] };
      }
      if (t.v === "(") {
        this.next();
        const e = this.expr(0);
        this.eat(")");
        return e.k === "bin" && e.op === "∠" ? { ...e, boxed: true } : e;
      }
      if (t.v === "{") {
        this.next();
        return { k: "list", items: this.args("}") };
      }
      if (t.v === "[") return this.matrix();
    }
    throw new ParseError(this.tok.t === "end" ? "unexpected end" : "unexpected input");
  }

  /**
   * [[1,2][3,4]] or [1,2;3,4] (matrix), [1,2,3] (row vector). The two ways of
   * writing rows don't mix ([[1,2;3,4]]), there's no comma between rows
   * ([[1,2],[3,4]], as Giac writes them), and typed rows are all as long as
   * each other with nothing left empty: anything else is a Syntax error
   * (checked on a real CX II CAS).
   */
  private matrix(): Ast {
    this.eat("[");
    const rows: Ast[][] = [];
    if (this.isOp("[")) {
      while (this.isOp("[")) {
        this.next();
        rows.push(this.args("]"));
        if (!this.typed && this.isOp(",")) this.next();
      }
      this.eat("]");
    } else {
      rows.push(this.args("]", ";"));
      while (this.isOp(";", this.toks[this.i - 1])) rows.push(this.args("]", ";"));
    }
    if (this.typed && rows.some((r) => !r.length || r.length !== rows[0]!.length || r.some((x) => x.k === "sym" && !x.name)))
      throw new ParseError("rows of a matrix must match");
    return { k: "mat", rows };
  }
}

// ---------------------------------------------------------------- helpers

export const num = (v: string | number): Ast => ({ k: "num", v: String(v) });
export const sym = (name: string): Ast => ({ k: "sym", name });
export const call = (f: string, ...args: Ast[]): Ast => ({ k: "call", f, args });
export const bin = (op: BinOp, a: Ast, b: Ast): Ast => ({ k: "bin", op, a, b });

/** Depth-first rewrite, children first. */
export function mapAst(a: Ast, fn: (a: Ast) => Ast): Ast {
  const m = (x: Ast) => mapAst(x, fn);
  switch (a.k) {
    case "call":
      return fn({ ...a, args: a.args.map(m) });
    case "bin":
      return fn({ ...a, a: m(a.a), b: m(a.b) });
    case "neg":
    case "not":
    case "post":
      return fn({ ...a, a: m(a.a) });
    case "list":
      return fn({ ...a, items: a.items.map(m) });
    case "mat":
      return fn({ ...a, rows: a.rows.map((r) => r.map(m)) });
    case "define":
      return fn({ ...a, lhs: m(a.lhs), rhs: m(a.rhs) });
    default:
      return fn(a);
  }
}

/** y′ or y″ as a name ("y'", "y''"), or null. */
function primed(a: Ast): string | null {
  if (a.k !== "post" || a.op !== "'") return null;
  if (a.a.k === "sym") return `${a.a.name}'`;
  const inner = primed(a.a);
  return inner ? `${inner}'` : null;
}
