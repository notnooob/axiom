// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A Notes page and TI's TI.Notepad card, both ways. TI keeps a page as rich
 * text (r2dtotree): paragraphs of words, each word split into runs that point
 * at the card's table of formats, with maths boxes and chem boxes as nodes
 * among the words. A Q&A page keeps its question and its answer in two trees
 * of their own (fmqatq, fmqata), and a Proof page its statements and reasons
 * (fmprfs, fmprfr). Checked against files saved by a real CX II CAS.
 *
 * Pure (a small XML reader of its own, no DOM), so it's tested in Node.
 */
import { parse } from "../math/ast";
import { print } from "../math/print";
import { rowToLinear, type Row } from "../math/tree";
import { fromTiChars, fromTiText, toTiText } from "../tns/ti-text";
import type { NotesMath, NotesPage, NotesRun, NotesStyle } from "../state/document";
import { typedRow } from "./math-row";

const isMath = (r: NotesRun): r is NotesMath => typeof r === "object" && "math" in r;

// ---- A small XML reader: r2dtotree is machine-written, so elements, attributes, text and entities are all it needs

export type XEl = { name: string; attrs: Record<string, string>; kids: (XEl | string)[] };

const ENT: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const unent = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENT[e] ?? m),
  );

/** The document's root element, or null when it isn't XML this reader follows. */
export function parseXml(src: string): XEl | null {
  const root: XEl = { name: "#root", attrs: {}, kids: [] };
  const stack: XEl[] = [root];
  const tag = /<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*"[^"]*")*)\s*(\/?)>|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>/g;
  let at = 0;
  for (let m = tag.exec(src); m; m = tag.exec(src)) {
    const top = stack.at(-1)!;
    if (m.index > at) top.kids.push(unent(src.slice(at, m.index)));
    at = tag.lastIndex;
    if (m[5] !== undefined) top.kids.push(m[5]);
    if (!m[2]) continue;
    if (m[1]) {
      if (stack.length > 1 && top.name === m[2]) stack.pop();
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of m[3]!.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) attrs[a[1]!] = unent(a[2]!);
    const el: XEl = { name: m[2], attrs, kids: [] };
    top.kids.push(el);
    if (!m[4]) stack.push(el);
  }
  return root.kids.find((k): k is XEl => typeof k !== "string") ?? null;
}

const els = (e: XEl) => e.kids.filter((k): k is XEl => typeof k !== "string");
const textOf = (e: XEl): string => e.kids.map((k) => (typeof k === "string" ? k : textOf(k))).join("");
const find = (e: XEl, name: string): XEl | undefined => {
  for (const k of els(e)) {
    if (k.name === name) return k;
    const deep = find(k, name);
    if (deep) return deep;
  }
  return undefined;
};

// ---- Formats

/** TI's colour for "none" (a fill not set): out of the 24-bit range. */
const NO_FILL = 268435199;

/**
 * The Text color and Fill color lists, as Axiom draws them. TI writes its own
 * palette a step off pure (its red text is ff0001, its red fill ff0100), so a
 * colour that close to one of these is read as it.
 */
const SWATCHES = ["#000080", "#0000ff", "#993300", "#ff0000", "#ff00ff", "#008000", "#3399ff", "#ff9933", "#ffff00", "#ffffff", "#e0e0e0", "#c0c0c0", "#808080", "#555555", "#000000"];

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
function swatch(n: number): string {
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  for (const s of SWATCHES) {
    const v = parseInt(s.slice(1), 16);
    if (Math.abs(((v >> 16) & 255) - r) + Math.abs(((v >> 8) & 255) - g) + Math.abs((v & 255) - b) <= 3) return s;
  }
  return hex(n);
}

/** A CSS colour as the browser or the menu wrote it (#rgb, #rrggbb, rgb(…)), as a 24-bit number; null if it isn't one. */
export function colourNumber(css: string | undefined): number | null {
  if (!css) return null;
  const s = css.trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(s);
  if (m) return parseInt([...m[1]!].map((c) => c + c).join(""), 16);
  m = /^#([0-9a-f]{6})$/.exec(s);
  if (m) return parseInt(m[1]!, 16);
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(s);
  if (rgb) return rgb[4] !== undefined && Number(rgb[4]) === 0 ? null : (Number(rgb[1]) << 16) | (Number(rgb[2]) << 8) | Number(rgb[3]);
  return null;
}

/** One entry of a card's format table as the style it gives text. */
function styleOf(e: XEl): NotesStyle {
  const a = e.attrs;
  const st: NotesStyle = {};
  const fst = Number(a.fst ?? 0);
  if (fst & 1) st.b = true;
  if (fst & 2) st.i = true;
  if (a.feun === "1") st.u = true;
  if (a.fest === "1") st.s = true;
  if (a.fesub === "1") st.sub = true;
  if (a.fesup === "1") st.sup = true;
  const fs = Number(a.fs ?? 11);
  if (fs && fs !== 11) st.size = fs;
  if (a.fn0 === "TI-Nspire") st.serif = true;
  // Black text is 1 (0 is "not set"); anything else in range is a colour.
  const tc = Number(a.tc ?? 1);
  if (tc > 1 && tc < 0x1000000 && swatch(tc) !== "#000000") st.color = swatch(tc);
  const fc = Number(a.fc ?? NO_FILL);
  if (fc >= 0 && fc < 0x1000000) st.fill = swatch(fc);
  return st;
}

const STYLE_KEYS: (keyof NotesStyle)[] = ["b", "i", "u", "s", "sub", "sup", "color", "fill", "size", "serif"];
const sameStyle = (a: NotesStyle, b: NotesStyle) => STYLE_KEYS.every((k) => (a[k] || undefined) === (b[k] || undefined));
const plain = (st: NotesStyle) => STYLE_KEYS.every((k) => !st[k]);

// ---- TI → Axiom

/** Shapes (Insert ▸ Shape) are words of their own kind; the symbol TI draws before the letters. */
const SHAPES: Record<string, string> = { "1tri": "△", "1ang": "∠", "1cir": "⊙", "1line": "↔", "1seg": "—", "1ray": "→", "1vec": "→" };

const SUB_DIGITS = "₀₁₂₃₄₅₆₇₈₉";
/** A chem box's text as TI keeps it (subscript digits) and as Axiom keeps it (plain digits, drawn small). */
const chemIn = (s: string) => s.replace(/[₀-₉]/g, (c) => String(SUB_DIGITS.indexOf(c)));
const chemOut = (s: string) => s.replace(/\d/g, (d) => SUB_DIGITS[Number(d)]!);

/** A word's runs: np of them, each a format (idK) up to an end position (ppK, in characters). */
function wordRuns(leaf: XEl, formats: NotesStyle[], prefix = ""): NotesRun[] {
  const chars = [...textOf(leaf)];
  const n = Number(leaf.attrs.np ?? 1);
  const out: NotesRun[] = [];
  let from = 0;
  for (let k = 0; k < n; k++) {
    const to = k === n - 1 ? chars.length : Math.min(chars.length, Number(leaf.attrs[`pp${k}`] ?? chars.length));
    // TI's private characters read as Axiom's (a "d" typed on the keypad can be TI's derivative d), run by run so the ends still count TI's characters.
    const t = (k === 0 ? prefix : "") + fromTiChars(chars.slice(from, to).join(""));
    const st = formats[Number(leaf.attrs[`id${k}`] ?? 0)] ?? {};
    if (t) out.push(plain(st) ? t : { text: t, ...st });
    from = Math.max(from, to);
  }
  return out;
}

/**
 * A box's input as linear text. A 2D input (a fraction, a root …) is a tree whose
 * text has TI's own brackets round every part, ((1)/(3)): read and printed again, 1/3.
 */
function inputText(node: XEl): string {
  const t = textOf(node);
  if (!els(node).some((k) => k.name === "node")) return t;
  try {
    return print(parse(t));
  } catch {
    return t;
  }
}

/**
 * A box not yet evaluated keeps its input as typed: a template's own text,
 * (1)/(2), x^(3), √(8), [[1,2][3,4]], which the page draws as the template
 * again (math-row.ts), and text typed on one line stays as it is.
 */
function typedText(node: XEl): string {
  return node.kids
    .map((k) => {
      if (typeof k === "string") return k;
      if (k.name !== "node" || k.attrs.name !== "0fraction") return typedText(k);
      // TI writes a fraction ((num)/(den)); Axiom's text for the template is (num)/(den).
      const [num, den] = els(k).filter((e) => e.name === "node");
      return `(${num ? typedText(num) : ""})/(${den ? typedText(den) : ""})`;
    })
    .join("");
}

/** A maths box: its input (an evaluated 2D input as its linear text, one not evaluated as typed), its result, and how it shows. */
function mathRun(box: XEl): NotesRun {
  const parts = els(box).filter((k) => k.name === "node");
  const mbox = els(box).find((k) => k.name === "mbox");
  const attr = mbox && els(mbox).find((k) => k.name === "attr");
  const out = mbox && find(mbox, "full");
  const result = out ? textOf(out) : parts[1] ? textOf(parts[1]) : "";
  const err = mbox && find(mbox, "err");
  const io = attr?.attrs.iomode;
  return {
    math: parts[0] ? fromTiText(result || !els(parts[0]).some((k) => k.name === "node") ? inputText(parts[0]) : typedText(parts[0])) : "",
    ...(result ? { out: fromTiText(result) } : err && textOf(err) !== "0" && attr?.attrs.comp === "2" ? { out: `Error: ${textOf(err)}` } : {}),
    ...(io === "2" ? { hideIn: true } : {}),
    ...(io === "3" ? { hideOut: true } : {}),
    ...(attr?.attrs.active === "false" ? { inactive: true } : {}),
  };
}

function walk(el: XEl, formats: NotesStyle[], runs: NotesRun[]) {
  for (const c of els(el)) {
    if (c.name === "leaf" && c.attrs.name?.startsWith("1")) runs.push(...wordRuns(c, formats, SHAPES[c.attrs.name] ?? ""));
    else if (c.name === "node" && c.attrs.name === "0el" && els(c).some((k) => k.name === "mbox")) runs.push(mathRun(c));
    // A chem box: a box (flags 32) holding the formula as text.
    else if (c.name === "node" && c.attrs.name === "0el" && (Number(c.attrs.flags ?? 0) & 32) !== 0) runs.push({ chem: chemIn(textOf(c)) });
    else if (c.name === "node") walk(c, formats, runs);
  }
}

/** Runs of the same style joined (TI splits text a word a leaf), and comments taken back out of their brackets. */
function tidy(runs: NotesRun[]): NotesRun[] {
  const joined: NotesRun[] = [];
  for (const r of runs) {
    const last = joined.at(-1);
    if (typeof r === "string" && typeof last === "string") joined[joined.length - 1] = last + r;
    else if (typeof r === "object" && "text" in r && last && typeof last === "object" && "text" in last && sameStyle(r, last))
      joined[joined.length - 1] = { ...last, text: last.text + r.text };
    else joined.push(r);
  }
  // A comment on the handheld is its label in bold ("[Teacher: "), the text, and a bold "]".
  const out: NotesRun[] = [];
  for (let i = 0; i < joined.length; i++) {
    const r = joined[i]!;
    const label = typeof r === "object" && "text" in r && r.b ? /^\[(Teacher|Reviewer): ?$/.exec(r.text) : null;
    const end = label ? joined.findIndex((x, j) => j > i && typeof x === "object" && "text" in x && x.b && x.text.startsWith("]")) : -1;
    const inside = joined.slice(i + 1, end);
    if (label && end > i && inside.every((x) => typeof x === "string")) {
      out.push({ comment: (inside as string[]).join(""), by: label[1] as "Teacher" | "Reviewer" });
      const rest = (joined[end] as { text: string }).text.slice(1);
      if (rest) out.push({ ...(joined[end] as object), text: rest } as NotesRun);
      i = end;
      continue;
    }
    out.push(r);
  }
  return out;
}

/** One r2dtotree's paragraphs. */
export function readTree(src: string | undefined): NotesRun[][] {
  if (!src) return [];
  const root = parseXml(src);
  if (!root) return [];
  const fm = els(root).find((k) => k.name === "formatManager");
  const formats: NotesStyle[] = [];
  for (const e of fm ? els(fm) : []) if (e.name === "formatEntry") formats[Number(e.attrs.entryIndex ?? formats.length)] = styleOf(e);
  const paras: NotesRun[][] = [];
  const visit = (el: XEl) => {
    for (const c of els(el)) {
      if (c.name === "node" && c.attrs.name === "1para") {
        const runs: NotesRun[] = [];
        walk(c, formats, runs);
        paras.push(tidy(runs));
      } else if (c.name === "node") visit(c);
    }
  };
  visit(root);
  return paras;
}

const B = (text: string): NotesRun => ({ text, b: true });

/** The card's fields (fmtxt, or the Q&A's and Proof's pairs) as a Notes page's text. */
export function readNotesCard(fields: { fmtxt?: string; fmqatq?: string; fmqata?: string; qah?: string; fmprfs?: string; fmprfr?: string }): Pick<NotesPage, "paras" | "hideAnswer"> {
  // Q&A: Axiom's template is a bold "Question:" paragraph and a bold "Answer:" one.
  if (fields.fmqatq !== undefined || fields.fmqata !== undefined) {
    const q = readTree(fields.fmqatq);
    const a = readTree(fields.fmqata);
    const paras = [tidy([B("Question:"), " ", ...(q[0] ?? [])]), ...q.slice(1), tidy([B("Answer:"), " ", ...(a[0] ?? [])]), ...a.slice(1)];
    return { paras, ...(fields.qah === "1" ? { hideAnswer: true } : {}) };
  }
  // Proof: a bold "Statements | Reasons" heading, then a row a line, the two sides either side of " | ".
  if (fields.fmprfs !== undefined || fields.fmprfr !== undefined) {
    const s = readTree(fields.fmprfs);
    const r = readTree(fields.fmprfr);
    const rows = Array.from({ length: Math.max(s.length, r.length) }, (_, i) => [...(s[i] ?? []), " | ", ...(r[i] ?? [])]);
    return { paras: [[B("Statements"), " | ", B("Reasons")], ...rows.map(tidy)] };
  }
  const paras = readTree(fields.fmtxt);
  // TI's empty page is one empty paragraph; Axiom's has none.
  return { paras: paras.length === 1 && !paras[0]!.length ? [] : paras };
}

// ---- Axiom → TI

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const len = (s: string) => [...s].length;

type Fmt = NotesStyle & { tc?: number; font?: "TI-Nspire" };

/** A card's format table, built as the text is written; entry 0 is plain text. */
class Formats {
  list: Fmt[] = [{}];
  uses: number[] = [1];
  /** A style's entry, made the first time it's used; a maths box's own colours are entries too. */
  of(st: Fmt): number {
    const key = (f: Fmt) => JSON.stringify([...STYLE_KEYS.map((k) => f[k] || 0), f.tc ?? 0, f.font ?? ""]);
    let i = this.list.findIndex((x) => key(x) === key(st));
    if (i < 0) {
      i = this.list.push(st) - 1;
      this.uses[i] = 0;
    }
    this.uses[i]!++;
    return i;
  }
  xml(): string {
    const entries = this.list.map((st, i) => {
      // Black is written 1, as TI does (0 isn't a colour there); no fill is TI's out-of-range value.
      const tc = st.tc ?? (colourNumber(st.color) || 1);
      const fc = colourNumber(st.fill) ?? NO_FILL;
      const font = st.font ?? (st.serif ? "TI-Nspire" : "TI-Nspire Sans");
      return (
        `<formatEntry entryIndex="${i}" entryID="${i}" entryRefCnt="${this.uses[i]}" tc="${tc}" fc="${fc}" fs="${st.size ?? 11}" fst="${(st.b ? 1 : 0) | (st.i ? 2 : 0)}" cc="0" ` +
        `fest="${st.s ? 1 : 0}" feun="${st.u ? 1 : 0}" fesub="${st.sub ? 1 : 0}" fesup="${st.sup ? 1 : 0}" fn0="${font}"></formatEntry>`
      );
    });
    return `<formatManager tableSize="${this.list.length}" capacity="${Math.max(10, this.list.length)}">${entries.join("")}</formatManager>`;
  }
}

// The colours TI gives a maths box's input (blue) and result (green), in TI's maths font.
const MATH_IN = 254;
const MATH_OUT = 32769;

function treeXml(paras: NotesRun[][]): string {
  const f = new Formats();
  const word = (t: string, i: number) => (t ? `<leaf name="1word" np="1" id0="${i}" pp0="${len(t)}">${esc(t)}</leaf>` : `<leaf name="1word" np="1" id0="${i}" pp0="0"/>`);
  const gap = () => word("", f.of({}));
  // Text is written a word a leaf (the word and the spaces after it), its formats as runs within
  // the word, as TI does: the handheld wraps a line only between leaves.
  let pending: { c: string; st: Fmt }[] = [];
  const flush = (): string => {
    const words: { c: string; st: Fmt }[][] = [];
    pending.forEach((ch, k) => {
      if (k === 0 || (/\s/.test(pending[k - 1]!.c) && !/\s/.test(ch.c))) words.push([]);
      words.at(-1)!.push(ch);
    });
    pending = [];
    return words
      .map((w) => {
        const runs: { st: Fmt; end: number }[] = [];
        w.forEach((ch, k) => {
          if (runs.length && sameStyle(runs.at(-1)!.st, ch.st)) runs.at(-1)!.end = k + 1;
          else runs.push({ st: ch.st, end: k + 1 });
        });
        const attrs = runs.map((r, k) => `id${k}="${f.of(r.st)}" pp${k}="${r.end}"`).join(" ");
        return `<leaf name="1word" np="${runs.length}" ${attrs}>${esc(w.map((ch) => ch.c).join(""))}</leaf>`;
      })
      .join("");
  };
  const text = (t: string, st: Fmt) => {
    for (const c of t) pending.push({ c, st });
    return "";
  };
  const run = (r: NotesRun): string => {
    if (typeof r === "string") return text(r, {});
    if ("text" in r) return text(r.text, r);
    const boxed = flush();
    return boxed + box(r);
  };
  const box = (r: Exclude<NotesRun, string | ({ text: string } & NotesStyle)>): string => {
    if (isMath(r)) {
      const box = f.of({ font: "TI-Nspire" });
      // The input and result in TI's characters (ti-text.ts), as a Calculator row writes them.
      const math = toTiText(r.math);
      const shown = r.out === undefined ? undefined : toTiText(r.out, { input: r.math });
      const io = r.hideIn ? 2 : r.hideOut ? 3 : 1;
      const done = r.out !== undefined && r.out !== "" && !r.out.startsWith("Error");
      // Evaluated, the input is blue and goes as its text (TI lays it out again as it opens the file); not yet
      // evaluated, it's black and keeps the templates it was typed with, as TI writes one (checked on a real CX II CAS).
      const input = done
        ? `<node name="0el" id0="${f.of({ tc: MATH_IN, font: "TI-Nspire" })}">${leaves(math, () => f.of({ tc: MATH_IN, font: "TI-Nspire" }))}</node>`
        : typedTree(typedRow(r.math), () => f.of({ font: "TI-Nspire" }));
      // A box never worked out (or that failed) is written as TI writes one not yet evaluated: no result, and TI works it out.
      if (!done)
        return `${gap()}<node name="0el" flags="8" id0="${box}"><mbox><attr iomode="${io}" digits="0" angle="0" symbol="1" wrap="true" warn="true" comp="1" active="${r.inactive ? "false" : "true"}" id0="2147483647"/><out><err>0</err></out></mbox>${input}</node>${gap()}`;
      const o = f.of({ tc: MATH_OUT, font: "TI-Nspire" });
      return (
        `${gap()}<node name="0el" flags="8" id0="${box}"><mbox><attr iomode="${io}" digits="0" angle="0" symbol="1" wrap="true" warn="true" comp="2" active="${r.inactive ? "false" : "true"}" id0="${o}"/>` +
        `<out><full>${esc(shown!)}</full><warn>{}</warn><err>0</err></out></mbox>${input}` +
        `<node name="0el" id0="${f.of({ tc: MATH_OUT, font: "TI-Nspire" })}">${leaves(shown!, () => f.of({ tc: MATH_OUT, font: "TI-Nspire" }), ' readonly="1"')}</node></node>${gap()}`
      );
    }
    if ("chem" in r) {
      const t = chemOut(r.chem);
      const c = f.of({ font: "TI-Nspire" });
      return `${gap()}<node name="0el" flags="32" id0="${c}"><node name="0el" id0="${f.of({ font: "TI-Nspire" })}"><leaf name="0text" np="1" id0="${f.of({ font: "TI-Nspire" })}" pp0="${len(t)}">${esc(t)}</leaf></node></node>${gap()}`;
    }
    // A slider has no place in TI's text: its variable is what's kept.
    if ("slider" in r) return "";
    // A comment as the handheld writes one: its label and closing bracket in bold.
    text(`[${r.by}: `, { b: true });
    text(r.comment, {});
    text("]", { b: true });
    return flush();
  };
  const body = (paras.length ? paras : [[]]).map((p) => `<node name="1para"><node name="1rtline">${p.map(run).join("") + flush() || gap()}</node></node>`).join("");
  return `<r2dtotree version="1">${f.xml()}<node name="1doc">${body}</node></r2dtotree>`;
}

/**
 * A box's text in TI's leaves, a string in a template of its own as the handheld
 * writes it: "a"&"b" in one leaf opens there as ""·a·(""&"")·b·"" (checked on a real CX II CAS).
 */
function leaves(ti: string, id: () => number, readonly = ""): string {
  const leaf = (t: string) => (t ? `<leaf name="0text"${readonly} np="1" id0="${id()}" pp0="${len(t)}">${esc(t)}</leaf>` : `<leaf name="0text"${readonly} np="1" id0="${id()}" pp0="0"/>`);
  return ti
    .split(/("(?:[^"]|"")*")/)
    .map((t, i) => (i % 2 ? `<node name="0mline" id0="${id()}">&quot;<node name="0el" id0="${id()}">${leaf(t.slice(1, -1))}</node>&quot;</node>` : leaf(t)))
    .join("");
}

/**
 * A box's input as typed, as TI's tree: text in leaves either side of each
 * fraction, power, square root and matrix template (inside brackets too), as
 * the handheld writes a box typed with them; any other template goes as its
 * linear text, which TI reads when it works the box out.
 */
function typedTree(row: Row, id: () => number): string {
  let out = "";
  let text = "";
  const leaf = (t: string) => {
    // A minus straight after a template subtracts, so the text is read as if it followed a number.
    const ti = out ? [...toTiText(`1${t}`)].slice(1).join("") : toTiText(t);
    return leaves(ti, id);
  };
  const walk = (nodes: Row) => {
    for (const n of nodes) {
      if (n.t === "group" && n.open !== "|") {
        text += n.open;
        walk(n.arg);
        text += n.open === "(" ? ")" : n.open === "[" ? "]" : "}";
        continue;
      }
      if (n.t !== "frac" && n.t !== "sup" && n.t !== "sqrt" && n.t !== "matrix") {
        text += rowToLinear([n]);
        continue;
      }
      out += leaf(text);
      text = "";
      const at = id();
      // A matrix's data is its number of columns (checked on a real CX II CAS: 2 for 2×2, 3 for 2×3).
      out +=
        n.t === "frac"
          ? `<node name="0fraction" id0="${at}">((${typedTree(n.num, id)})/(${typedTree(n.den, id)}))</node>`
          : n.t === "sup"
            ? `<node name="0power" id0="${at}">^(${typedTree(n.exp, id)})</node>`
            : n.t === "sqrt"
              ? `<node name="0sqrt" id0="${at}">√(${typedTree(n.arg, id)})</node>`
              : `<node name="0matrix" id0="${at}" data="${n.cells[0]?.length ?? 0}">[${n.cells.map((r) => `[${r.map((c) => typedTree(c, id)).join(",")}]`).join("")}]</node>`;
    }
  };
  walk(row);
  return `<node name="0el" id0="${id()}">${out}${leaf(text)}</node>`;
}

/** The page's text as one r2dtotree (TI's fmtxt). */
export const notesTree = (paras: NotesRun[][]): string => treeXml(paras);

const isB = (r: NotesRun | undefined, t: string) => typeof r === "object" && r !== null && "text" in r && !!r.b && r.text.trim() === t;
/** A paragraph without its bold label and the space after it. */
function unlabel(p: NotesRun[]): NotesRun[] {
  const rest = p.slice(1);
  if (typeof rest[0] === "string") rest[0] = rest[0].replace(/^ /, "");
  return rest.filter((r) => r !== "");
}

/** The card's fields for a page: a Q&A or Proof page made from Axiom's templates as TI's own, anything else as text. */
export function notesCardFields(page: Pick<NotesPage, "paras" | "hideAnswer">): string {
  const p = page.paras;
  const answer = p.findIndex((para, i) => i > 0 && isB(para[0], "Answer:"));
  if (isB(p[0]?.[0], "Question:") && answer > 0 && !p.some((para, i) => i !== 0 && i !== answer && (isB(para[0], "Question:") || isB(para[0], "Answer:")))) {
    const q = [unlabel(p[0]!), ...p.slice(1, answer)];
    const a = [unlabel(p[answer]!), ...p.slice(answer + 1)];
    return `<np:fmqatq>${esc(treeXml(q))}</np:fmqatq><np:fmqata qah="${page.hideAnswer ? 1 : 0}">${esc(treeXml(a))}</np:fmqata>`;
  }
  const head = p[0];
  if (head && head.length === 3 && isB(head[0], "Statements") && head[1] === " | " && isB(head[2], "Reasons")) {
    const s: NotesRun[][] = [];
    const r: NotesRun[][] = [];
    for (const row of p.slice(1)) {
      // Each row's two sides either side of the first " | ".
      const at = row.findIndex((x) => typeof x === "string" && x.includes(" | "));
      if (at < 0) {
        s.push(row);
        r.push([]);
        continue;
      }
      const [left, ...right] = (row[at] as string).split(" | ");
      s.push([...row.slice(0, at), left!].filter((x) => x !== ""));
      r.push([right.join(" | "), ...row.slice(at + 1)].filter((x) => x !== ""));
    }
    return `<np:fmprfs>${esc(treeXml(s))}</np:fmprfs><np:fmprfr>${esc(treeXml(r))}</np:fmprfr>`;
  }
  return `<np:fmtxt>${esc(treeXml(p))}</np:fmtxt>`;
}

/** A Notes page as TI's whole card. */
export const notesCard = (page: Pick<NotesPage, "paras" | "hideAnswer">): string =>
  `<card clay="0" h1="10000" h2="10000" w1="10000" w2="10000"><isDummyCard>0</isDummyCard><flag>0</flag>` +
  `<wdgt xmlns:np="urn:TI.Notepad" type="TI.Notepad" ver="2.0"><np:mFlags>1024</np:mFlags><np:value>3</np:value>${notesCardFields(page)}</wdgt></card>`;
