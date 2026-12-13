// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A program's text as the handheld's Program Editor keeps it in a file, and
 * back: the text as last stored (<pe:laststoredexpr>) and the editor's lines
 * (<pe:editor>) are the editor's maths written out, each template with its
 * own brackets: a power is x^(2), a fraction ((a+b)/(2*a)), a square root
 * √(k), and a negation is "−" while a subtraction is "-". The handheld writes
 * that form, even in a © comment (©roots of a*x^(2)+b*x+c), and a file whose
 * stored text it would write differently (b^2, or (−b+√(k))/(2*a) without the
 * fraction's own brackets) opens with the program renamed (roots1), as if it
 * were another program than the problem's; all checked on a real CX II CAS.
 *
 *   tiLine     a line of Axiom's program text → its pieces in the handheld's form
 *   tiText     those pieces as the handheld's text (the text as last stored)
 *   tiTree     those pieces as an editor line (r2dtotree): templates as nodes,
 *              so the handheld shows them stacked and raised, as its own
 *   axiomLine  a line of the handheld's text → Axiom's (x^2, (a+b)/(2*a), -b)
 *
 * Statement-aware: keywords (If … Then, For, Disp, Return …), strings and
 * comments keep their place and their text; only the maths between them is
 * read (math/ast.ts) and written again. Maths that doesn't read stays as typed,
 * its minus signs aside.
 */
import { parse, type Ast } from "../math/ast";
import { ampOperandBracketed, precOf, postPrec, print } from "../math/print";
import { fromTiChars, outsideQuotes, toTiChars, toTiText } from "./ti-text";

/** One stretch of a line: text, or a template holding its own pieces. */
export type Piece =
  | string
  | { t: "frac"; num: Piece[]; den: Piece[] }
  | { t: "pow"; exp: Piece[] }
  | { t: "sqrt"; arg: Piece[] }
  | { t: "str"; text: string }
  | { t: "comment"; body: Piece[] };

/** Statements whose arguments are maths, written after the word and a space. */
const ARG_WORDS = /^(Return|Disp|DispAt|Text|Request|RequestStr|Wait|Local|DelVar|CopyVar|Lbl|Goto|Send|Get|GetStr|SetMode|SortA|SortD|Fill|RandSeed)$/i;
/** Words that only name things: what follows them is kept as typed. */
const NAME_WORDS = /^(Local|DelVar|Lbl|Goto)$/i;
/**
 * What the parser reads as something else (a degree's minutes, 0hFF as a
 * number, a conversion's units …), and TI characters Axiom has no name for:
 * maths holding one stays as typed, so nothing changes meaning on the way.
 */
const UNSAFE = /[°′″▶►\uE000-\uF8FF]|0[hb][0-9A-Fa-f]/u;
/**
 * 𝑖 stands in as a name while the maths is read and written (the parser reads
 * it as i, a variable's name on the way back): it goes back as 𝑖 after.
 */
const I_NAME = "ⅈ";
const readMaths = (s: string) => parse(s.split("𝑖").join(I_NAME), { asTyped: true });
const withI = (s: string) => s.split(I_NAME).join("𝑖");

/** Each stretch outside strings, at depth 0 of the brackets, split where `at` says. */
function splitTop(s: string, at: (s: string, i: number) => number): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === '"') quoted = !quoted;
    else if (!quoted && "([{".includes(c)) depth++;
    else if (!quoted && ")]}".includes(c)) depth--;
    const n = !quoted && depth === 0 ? at(s, i) : 0;
    if (n) {
      out.push(cur);
      cur = "";
      i += n - 1;
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return out;
}

/** Where a © comment starts outside strings, or -1. */
function commentAt(s: string): number {
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '"') quoted = !quoted;
    else if (!quoted && s[i] === "©") return i;
  }
  return -1;
}

const join = (parts: Piece[][], sep = ","): Piece[] => parts.flatMap((p, i) => (i ? [sep, ...p] : p));

/**
 * An expression in the handheld's form, with print()'s brackets (math/print.ts)
 * but each fraction, power and square root a template, and minus the sign a
 * negation takes (−, or - in a comment, which the handheld keeps as typed);
 * a product typed without its sign (2a) as typed only when `implicit` (a comment).
 */
function pieces(a: Ast, minus: string, implicit = false): Piece[] {
  const p = (x: Ast) => pieces(x, minus, implicit);
  const wrap = (x: Ast, need: boolean): Piece[] => (need ? ["(", ...p(x), ")"] : p(x));
  switch (a.k) {
    case "num":
      return [a.v.startsWith("-") ? minus + a.v.slice(1) : a.v];
    case "sym":
      return [a.name];
    case "str":
      return [{ t: "str", text: a.v.replace(/"/g, '""') }];
    case "call": {
      const [a0] = a.args;
      if (a.f === "index" && a0) return [...p(a0), "[", ...join(a.args.slice(1).map(p)), "]"];
      if (a.f === "√" && a.args.length === 1 && a0) return [{ t: "sqrt", arg: p(a0) }];
      // log(x) is base 10, and the handheld writes the base: log(x,10).
      if (a.f === "log" && a.args.length === 1 && a0) return ["log(", ...p(a0), ",10)"];
      return [`${a.f}(`, ...join(a.args.map(p)), ")"];
    }
    case "list":
      return ["{", ...join(a.items.map(p)), "}"];
    case "mat":
      if (a.rows.length === 1) return ["[", ...join(a.rows[0]!.map(p)), "]"];
      return ["[", ...a.rows.flatMap((r) => ["[", ...join(r.map(p)), "]"]), "]"];
    case "neg":
      return [minus, ...wrap(a.a, precOf(a.a) < 8 || a.a.k === "neg" || (a.a.k === "num" && a.a.v.startsWith("-")))];
    case "not":
      return ["not ", ...wrap(a.a, precOf(a.a) < 5)];
    case "post":
      // x² is the power template too, as the handheld's x² key types it.
      if (a.op === "²" || a.op === "³") return [...wrap(a.a, precOf(a.a) <= 10 || (a.a.k === "call" && a.a.f !== "index")), { t: "pow", exp: [a.op === "²" ? "2" : "3"] }];
      return [...wrap(a.a, precOf(a.a) < postPrec(a.op)), a.op];
    case "define":
      return ["Define ", ...p(a.lhs), "=", ...p(a.rhs)];
    case "bin": {
      if (a.op === "/") return [{ t: "frac", num: p(a.a), den: p(a.b) }];
      const lp = precOf(a.a);
      // The base as print() brackets it ((x+1)^2, (sin(x))^2, ((a)/(b)) too); the exponent is the template's.
      if (a.op === "^") return [...wrap(a.a, lp <= 10 || (a.a.k === "call" && a.a.f !== "index" && a.a.f !== "√")), { t: "pow", exp: p(a.b) }];
      if (a.op === "&") return [...wrap(a.a, ampOperandBracketed(a.a)), "&", ...wrap(a.b, ampOperandBracketed(a.b))];
      const prec = precOf(a);
      const rp = precOf(a.b);
      const startsMinus = (x: Ast): boolean => x.k === "neg" || (x.k === "num" && x.v.startsWith("-")) || (x.k === "bin" && x.op !== "^" && x.op !== "/" && startsMinus(x.a));
      const rightTight = a.op === "-" || prec === 6;
      const l = wrap(a.a, lp < prec);
      // A sum or difference brackets a right side that starts with a minus (a-(−b)); a product doesn't, as the handheld writes a*−1.
      const r = wrap(a.b, rp < prec || (rightTight && rp === prec) || ((a.op === "+" || a.op === "-") && startsMinus(a.b)));
      // The handheld writes every product with its sign (checked on a real CX II CAS: 2a typed in a program is stored as 2*a), but a comment as typed.
      if (a.op === "*" && a.implicit && implicit) return [...l, ...r];
      if (a.op === "and" || a.op === "or" || a.op === "xor") return [...l, ` ${a.op} `, ...r];
      if (a.op === "∠") return ["(", ...l, "∠", ...r, ")"];
      return [...l, a.op, ...r];
    }
  }
}

/** Text as it is, a string a piece of its own, the rest in TI's characters (with negations as − when `neg`). */
function asTyped(s: string, neg: boolean): Piece[] {
  return s
    .split(/("(?:[^"]|"")*")/)
    .filter((t) => t !== "")
    .map((t): Piece => (t.startsWith('"') && t.endsWith('"') && t.length > 1 ? { t: "str", text: t.slice(1, -1) } : neg ? toTiText(t) : toTiChars(t)));
}

/** Maths in the handheld's form: read and written again, or as typed when it doesn't read. */
function expr(s: string, minus = "−"): Piece[] {
  const lead = /^\s*/.exec(s)![0];
  const tail = /\s*$/.exec(s.slice(lead.length))![0];
  const body = s.slice(lead.length, s.length - tail.length);
  const wrapIn = (p: Piece[]) => [...(lead ? [lead] : []), ...p, ...(tail ? [tail] : [])];
  if (!body) return wrapIn([]);
  // Nothing a template, a negation or an implicit product (2a, 3(a-1), (a)b) would change: as typed.
  const bare = body.replace(/"(?:[^"]|"")*"/g, "");
  if (!/[\^/√²³\-−]/.test(bare) && !/(?:\d|\))\s*[\p{L}(]/u.test(bare)) return wrapIn(asTyped(body, false));
  if (!UNSAFE.test(body)) {
    try {
      return wrapIn(pieces(readMaths(body), minus).map((p) => (typeof p === "string" ? toTiChars(withI(p)) : p)));
    } catch {
      // Not maths the parser reads: string joins (a&b) are read a part at a time below.
    }
    const parts = splitTop(body, (t, i) => (t[i] === "&" ? 1 : 0));
    if (parts.length > 1) return wrapIn(join(parts.map((x) => expr(x, minus)), "&"));
  }
  return wrapIn(asTyped(body, minus === "−"));
}

/**
 * A comment's text as the handheld's editor lays it out: each word that is
 * maths with a power or a fraction in it as templates (©x^2/2-3 is
 * ©((x^(2))/(2))-3), its minus signs as typed; the rest as it is.
 */
function comment(s: string): Piece[] {
  return s
    .split(/(\s+)/)
    .filter((w) => w !== "")
    .flatMap((w): Piece[] => (/[\^/]/.test(w) && !w.includes('"') && !UNSAFE.test(w) ? tryExpr(w) : [toTiChars(w)]));
}
function tryExpr(w: string): Piece[] {
  try {
    return pieces(readMaths(w), "-", true).map((p) => (typeof p === "string" ? toTiChars(withI(p)) : p));
  } catch {
    return [toTiChars(w)];
  }
}

/** One statement (no ":" between statements): its keyword as typed, its maths in the handheld's form. */
function statement(s: string): Piece[] {
  const lead = /^\s*/.exec(s)![0];
  const body = s.slice(lead.length);
  const out: Piece[] = lead ? [lead] : [];
  let m: RegExpExecArray | null;
  // If c Then, ElseIf c Then, If c, While c.
  if ((m = /^(If|ElseIf|While)(\s+)([\s\S]*?)(\s+Then\s*)?$/i.exec(body))) return [...out, m[1]! + m[2]!, ...expr(m[3]!), ...(m[4] ? [m[4]] : [])];
  // Define LibPub f(x)=…: the access is a word of the Define, not a name times f(x).
  if ((m = /^(Define\s+(?:(?:LibPub|LibPriv)\s+)?)([\s\S]*)$/i.exec(body))) return [...out, m[1]!, ...expr(m[2]!)];
  // For v,from,to[,step]; a statement's word and its arguments.
  if ((m = /^(For|[A-Za-z]+)(\s+)([\s\S]*)$/.exec(body)) && (/^For$/i.test(m[1]!) || ARG_WORDS.test(m[1]!))) {
    if (NAME_WORDS.test(m[1]!)) return [...out, toTiChars(body)];
    if (/^Return$/i.test(m[1]!)) return [...out, m[1]! + m[2]!, ...expr(m[3]!)];
    return [...out, m[1]! + m[2]!, ...join(splitTop(m[3]!, (t, i) => (t[i] === "," ? 1 : 0)).map((x) => expr(x)))];
  }
  return [...out, ...expr(body)];
}

/** A line of Axiom's program text as the handheld writes it, in pieces (tiText and tiTree write them out). */
export function tiLine(line: string): Piece[] {
  const at = commentAt(line);
  const code = at < 0 ? line : line.slice(0, at);
  // Statements on one line joined by ":" (If c:Return s), never the := of a store.
  const stmts = code.trim() ? join(splitTop(code, (t, i) => (t[i] === ":" && t[i + 1] !== "=" ? 1 : 0)).map(statement), ":") : code ? [code] : [];
  return at < 0 ? stmts : [...stmts, { t: "comment", body: comment(line.slice(at + 1)) }];
}

/** The pieces as the handheld's text: each template with its brackets. */
export function tiText(ps: Piece[]): string {
  return ps
    .map((p) => {
      if (typeof p === "string") return p;
      switch (p.t) {
        case "frac":
          return `((${tiText(p.num)})/(${tiText(p.den)}))`;
        case "pow":
          return `^(${tiText(p.exp)})`;
        case "sqrt":
          return `√(${tiText(p.arg)})`;
        case "str":
          return toTiChars(`"${p.text}"`);
        case "comment":
          return `©${tiText(p.body)}`;
      }
    })
    .join("");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const leaf = (s: string) => (s ? `<leaf name="0text" np="1" id0="0" pp0="${[...s].length}">${esc(s)}</leaf>` : '<leaf name="0text" np="1" id0="0" pp0="0"/>');

/**
 * The pieces as one of the editor's lines (an r2dtotree 0el node), as the
 * handheld writes them: text in leaves either side of each template node
 * (0fraction, 0power, 0sqrt), a string's text inside quotes as typed, and a
 * comment as a © leaf and a node of its own.
 */
export function tiTree(ps: Piece[], flags = ""): string {
  let out = "";
  let text = "";
  const flush = () => {
    out += leaf(text);
    text = "";
  };
  for (const p of ps) {
    if (typeof p === "string") {
      text += p;
      continue;
    }
    flush();
    if (p.t === "str") out += `<node name="0mline" id0="0">"${tiTree([toTiChars(p.text)])}"</node>`;
    else if (p.t === "frac") out += `<node name="0fraction" id0="0">((${tiTree(p.num)})/(${tiTree(p.den)}))</node>`;
    else if (p.t === "pow") out += `<node name="0power" id0="0">^(${tiTree(p.exp)})</node>`;
    else if (p.t === "sqrt") out += `<node name="0sqrt" id0="0">√(${tiTree(p.arg)})</node>`;
    else out += `<leaf name="0text">©</leaf>${tiTree(p.body, ' flags="0"')}`;
  }
  // After a comment's node the handheld ends the line with a hidden leaf.
  out += typeof ps.at(-1) === "object" && (ps.at(-1) as { t: string }).t === "comment" ? '<leaf name="0text" hide="1" np="1" id0="0" pp0="0"/>' : leaf(text);
  return `<node name="0el"${flags} id0="0">${out}</node>`;
}

// ─── Back: the handheld's text in Axiom's ──────────────────────────────────

/** print() for Axiom's text, log(x,10) back as the log(x) it was typed as. */
function printBack(a: Ast): string {
  const un = (x: Ast): Ast => {
    switch (x.k) {
      case "call": {
        const args = x.args.map(un);
        const [a0, a1] = args;
        if (x.f === "log" && args.length === 2 && a0 && a1?.k === "num" && a1.v === "10") return { k: "call", f: "log", args: [a0] };
        return { ...x, args };
      }
      case "bin":
        return { ...x, a: un(x.a), b: un(x.b) };
      case "neg":
      case "not":
      case "post":
        return { ...x, a: un(x.a) };
      case "list":
        return { ...x, items: x.items.map(un) };
      case "mat":
        return { ...x, rows: x.rows.map((r) => r.map(un)) };
      case "define":
        return { ...x, lhs: un(x.lhs), rhs: un(x.rhs) };
      default:
        return x;
    }
  };
  return print(un(a), { implicit: true });
}

/** Templates written out (x^(2), ((a)/(b)), log(x,10)) in a stretch outside strings. */
const TEMPLATED = /\^\(|\)\/\(|,10\)/;

/** Maths in the handheld's form back in Axiom's: templates' brackets gone where they aren't needed, − as -. */
function exprBack(s: string, comment = false): string {
  const bare = s.replace(/"(?:[^"]|"")*"/g, "");
  if (TEMPLATED.test(bare) && !UNSAFE.test(s.replace(/−/g, "-"))) {
    const lead = /^\s*/.exec(s)![0];
    const tail = /\s*$/.exec(s.slice(lead.length))![0];
    try {
      return lead + withI(printBack(readMaths(s.trim().replace(/−/g, "-")))) + tail;
    } catch {
      // Not maths the parser reads: as it is, below.
    }
    const parts = splitTop(s, (t, i) => (t[i] === "&" ? 1 : 0));
    if (parts.length > 1) return parts.map((x) => exprBack(x, comment)).join("&");
  }
  return comment ? s : outsideQuotes(s, (t) => t.split("−").join("-"));
}

function statementBack(s: string): string {
  const lead = /^\s*/.exec(s)![0];
  const body = s.slice(lead.length);
  let m: RegExpExecArray | null;
  if ((m = /^(If|ElseIf|While)(\s+)([\s\S]*?)(\s+Then\s*)?$/i.exec(body))) return lead + m[1]! + m[2]! + exprBack(m[3]!) + (m[4] ?? "");
  if ((m = /^(Define\s+(?:(?:LibPub|LibPriv)\s+)?)([\s\S]*)$/i.exec(body))) return lead + m[1]! + exprBack(m[2]!);
  if ((m = /^(For|[A-Za-z]+)(\s+)([\s\S]*)$/.exec(body)) && (/^For$/i.test(m[1]!) || ARG_WORDS.test(m[1]!))) {
    if (NAME_WORDS.test(m[1]!)) return s;
    if (/^Return$/i.test(m[1]!)) return lead + m[1]! + m[2]! + exprBack(m[3]!);
    return lead + m[1]! + m[2]! + splitTop(m[3]!, (t, i) => (t[i] === "," ? 1 : 0)).map((x) => exprBack(x)).join(",");
  }
  return lead + exprBack(body);
}

/** A line of the handheld's program text (TI's characters already read: fromTiChars) in Axiom's. */
export function axiomLine(line: string): string {
  // The handheld's ∑ and ∏ are Axiom's Σ and Π (outside strings, as fromTiText reads them).
  line = outsideQuotes(line, (t) => t.split("∑(").join("Σ(").split("∏(").join("Π("));
  const at = commentAt(line);
  const code = at < 0 ? line : line.slice(0, at);
  const stmts = code.trim() ? splitTop(code, (t, i) => (t[i] === ":" && t[i + 1] !== "=" ? 1 : 0)).map(statementBack).join(":") : code;
  if (at < 0) return stmts;
  const words = line
    .slice(at + 1)
    .split(/(\s+)/)
    .map((w) => (TEMPLATED.test(w) && !w.includes('"') ? exprBack(w, true) : w))
    .join("");
  return `${stmts}©${words}`;
}

/** Axiom's program text (a Define line, the block's lines) in the handheld's form, line for line. */
export const tiProgram = (source: string) => source.split("\n").map((l) => tiText(tiLine(l)));

/** The handheld's program text in Axiom's characters and form, line for line. */
export const axiomProgram = (text: string) => fromTiChars(text).split("\n").map(axiomLine).join("\n");
