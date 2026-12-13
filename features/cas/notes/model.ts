// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Notes pages: paragraphs of runs (text, formatted text, maths boxes, chem
 * boxes, comments) to and from the editor's HTML, as plain text for the
 * assistant, and as TI's Notes XML (r2dtotree) for .tns export.
 */
import type { NotesMath, NotesRun, NotesStyle } from "../state/document";
import { notesTree } from "./tns";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ZW = /​/g;
const STYLE_TAGS: [keyof NotesStyle, string][] = [
  ["b", "b"],
  ["i", "i"],
  ["u", "u"],
  ["s", "s"],
  ["sub", "sub"],
  ["sup", "sup"],
];

export const isMath = (r: NotesRun): r is NotesMath => typeof r === "object" && "math" in r;

// ---- Model → editor HTML

/**
 * A maths box: its input and result as linear text (data-in, data-out: what's
 * saved and evaluated), and the places the page draws them in 2D (data-view,
 * data-view-out). The input text holds the caret while the box is edited but
 * isn't seen; the page's 2D editor is. The box itself isn't editable text, so
 * the caret steps over it; a zero-width space after it gives the caret
 * somewhere to land at the end of a line.
 */
export function mathBoxHtml(r: NotesMath, mark = false): string {
  const flags = `${r.approx ? " data-approx" : ""}${r.hideIn ? " data-hide-in" : ""}${r.hideOut ? " data-hide-out" : ""}${r.inactive ? " data-inactive" : ""}${r.warn ? ` data-warn="${esc(r.warn)}"` : ""}${mark ? " data-new" : ""}`;
  return (
    `<span data-math${flags} contenteditable="false" class="nb-box nb-math">` +
    `<span data-in contenteditable="true" spellcheck="false">${esc(r.math)}</span><span data-view></span>` +
    `<span data-out${r.out?.startsWith("Error") ? " data-error" : ""}>${r.out !== undefined ? esc(r.out) : ""}</span><span data-view-out></span></span>​`
  );
}

/** A chem box: digits drawn as subscripts (H2O → H₂O); the text is what's typed. */
export const chemHtml = (text: string) => esc(text).replace(/(\d+)/g, "<sub>$1</sub>");
export function chemBoxHtml(text: string, mark = false): string {
  return `<span data-chem${mark ? " data-new" : ""} contenteditable="false" class="nb-box nb-chem"><span data-in contenteditable="true" spellcheck="false">${chemHtml(text)}</span></span>​`;
}

/** A comment: a box too, so typing ends at its edge (Enter steps out), as a maths box does. */
export const commentHtml = (text: string, by: "Teacher" | "Reviewer", mark = false) =>
  `<span data-comment="${by}"${mark ? " data-new" : ""} contenteditable="false" class="nb-comment"><span data-in contenteditable="true" spellcheck="false">${esc(text)}</span></span>​`;

/** A slider's place in the text: an empty box the page draws the slider into, stepped over like a maths box. */
export const sliderHtml = (name: string) => `<span data-slider="${esc(name)}" contenteditable="false" class="nb-slider"></span>​`;

function runHtml(r: NotesRun): string {
  if (typeof r === "string") return esc(r);
  if ("text" in r) {
    let h = esc(r.text);
    for (const [k, tag] of STYLE_TAGS) if (r[k]) h = `<${tag}>${h}</${tag}>`;
    if (r.color || r.fill) h = `<span style="${r.color ? `color:${esc(r.color)};` : ""}${r.fill ? `background-color:${esc(r.fill)};` : ""}">${h}</span>`;
    // Format Text's font and size: the size relative to the page's 11 points.
    if (r.size || r.serif) h = `<span style="${r.size ? `font-size:${r.size / 11}em;` : ""}${r.serif ? "font-family:var(--font-casmath);" : ""}">${h}</span>`;
    return h;
  }
  if ("math" in r) return mathBoxHtml(r);
  if ("chem" in r) return chemBoxHtml(r.chem);
  if ("slider" in r) return sliderHtml(r.slider);
  return commentHtml(r.comment, r.by);
}

export function notesHtml(paras: NotesRun[][]): string {
  return (paras.length ? paras : [[]]).map((p) => `<div data-p>${p.map(runHtml).join("") || "<br>"}</div>`).join("");
}

// ---- Editor HTML → model

type Acc = { paras: NotesRun[][]; fresh: boolean };

/** Every setting a run of text can carry: the tags' flags, colours, size and font. */
const STYLE_KEYS: (keyof NotesStyle)[] = [...STYLE_TAGS.map(([k]) => k), "color", "fill", "size", "serif"];
/** A style with only what's switched on, so false and unset compare alike. */
const settled = (st: NotesStyle): NotesStyle => Object.fromEntries(STYLE_KEYS.filter((k) => st[k]).map((k) => [k, st[k]]));
const same = (a: NotesStyle, b: NotesStyle) => STYLE_KEYS.every((k) => (a[k] || undefined) === (b[k] || undefined));
const plain = (st: NotesStyle) => STYLE_KEYS.every((k) => !st[k]);

function current(a: Acc): NotesRun[] {
  if (a.fresh || !a.paras.length) {
    a.paras.push([]);
    a.fresh = false;
  }
  return a.paras.at(-1)!;
}

function addText(a: Acc, text: string, st: NotesStyle) {
  if (!text) return;
  const para = current(a);
  const last = para.at(-1);
  if (typeof last === "string" && plain(st)) para[para.length - 1] = last + text;
  else if (last && typeof last === "object" && "text" in last && same(last, st)) para[para.length - 1] = { ...last, text: last.text + text };
  else para.push(plain(st) ? text : { text, ...settled(st) });
}

function styleOf(el: HTMLElement, st: NotesStyle): NotesStyle {
  const tag = el.tagName.toLowerCase();
  const next = { ...st };
  if (tag === "b" || tag === "strong" || Number(el.style.fontWeight) >= 600 || el.style.fontWeight === "bold") next.b = true;
  if (tag === "i" || tag === "em" || el.style.fontStyle === "italic") next.i = true;
  if (tag === "u" || el.style.textDecoration.includes("underline")) next.u = true;
  if (tag === "s" || tag === "strike" || tag === "del" || el.style.textDecoration.includes("line-through")) next.s = true;
  if (tag === "sub") next.sub = true;
  if (tag === "sup") next.sup = true;
  // Text color and Fill color, however the browser wrote them (a <font color>, or a span's style).
  const color = el.getAttribute("color") || el.style.color;
  const fill = el.style.backgroundColor;
  if (color) next.color = color;
  if (fill) next.fill = fill;
  // Format Text's size (in em of the page's 11 points) and font.
  const em = /^([\d.]+)em$/.exec(el.style.fontSize);
  if (em) next.size = Math.round(Number(em[1]) * 11);
  if (el.style.fontFamily.includes("casmath")) next.serif = true;
  if (next.size === 11) delete next.size;
  return next;
}

const text = (el: Element | null | undefined) => (el?.textContent ?? "").replace(ZW, "");

function walk(n: Node, st: NotesStyle, a: Acc) {
  for (const c of Array.from(n.childNodes)) {
    if (c.nodeType === Node.TEXT_NODE) {
      addText(a, (c.textContent ?? "").replace(ZW, ""), st);
      continue;
    }
    if (!(c instanceof HTMLElement)) continue;
    if (c.dataset.math !== undefined) {
      const out = c.querySelector("[data-out]");
      current(a).push({
        math: text(c.querySelector("[data-in]")),
        ...(text(out) ? { out: text(out) } : {}),
        ...(c.dataset.approx !== undefined ? { approx: true } : {}),
        ...(c.dataset.hideIn !== undefined ? { hideIn: true } : {}),
        ...(c.dataset.hideOut !== undefined ? { hideOut: true } : {}),
        ...(c.dataset.inactive !== undefined ? { inactive: true } : {}),
        ...(c.dataset.warn ? { warn: c.dataset.warn } : {}),
      });
      continue;
    }
    if (c.dataset.chem !== undefined) {
      current(a).push({ chem: text(c.querySelector("[data-in]")) });
      continue;
    }
    if (c.dataset.slider) {
      current(a).push({ slider: c.dataset.slider });
      continue;
    }
    if (c.dataset.comment) {
      current(a).push({ comment: text(c.querySelector("[data-in]") ?? c), by: c.dataset.comment === "Reviewer" ? "Reviewer" : "Teacher" });
      continue;
    }
    const tag = c.tagName.toLowerCase();
    if (tag === "br") continue;
    if (tag === "div" || tag === "p") {
      // A block is a paragraph of its own; an empty one (just <br>) still counts.
      const before = a.paras.length;
      a.fresh = true;
      walk(c, st, a);
      if (a.paras.length === before) a.paras.push([]);
      a.fresh = true;
      continue;
    }
    walk(c, styleOf(c, st), a);
  }
}

export function readNotes(root: HTMLElement): NotesRun[][] {
  const a: Acc = { paras: [], fresh: false };
  walk(root, {}, a);
  // One empty paragraph is an empty page.
  return a.paras.length === 1 && !a.paras[0]!.length ? [] : a.paras;
}

// ---- Plain text (the assistant reads pages this way)

export function runText(r: NotesRun): string {
  if (typeof r === "string") return r;
  if ("text" in r) return r.text;
  if ("math" in r) return `[${r.math}${r.out !== undefined ? ` → ${r.out}` : ""}]`;
  if ("chem" in r) return `[chem ${r.chem}]`;
  if ("slider" in r) return `[slider ${r.slider}]`;
  return `[${r.by} comment: ${r.comment}]`;
}

// ---- TI's Notes XML

/**
 * The page as TI's r2dtotree (tns.ts writes it): text and its formatting,
 * maths boxes with their results, chem boxes, and comments as the handheld
 * writes them; sliders are left out.
 */
export const notesFmtxt = (paras: NotesRun[][]): string => notesTree(paras);

/** The sliders the text places, by name. */
export const placedSliders = (paras: NotesRun[][]): Set<string> => new Set(paras.flatMap((p) => p.flatMap((r) => (typeof r === "object" && "slider" in r ? [r.slider] : []))));
