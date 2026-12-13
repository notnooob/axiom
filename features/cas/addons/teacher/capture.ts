// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A page, or the whole document, written as lines a teacher can read. A
 * Calculator page gives its history (input and output, several lines); the
 * other apps give what they hold — a spreadsheet's columns, a plot, a
 * construction's objects, a Note's text, a graph's functions — so a student's
 * work in any of them travels in the same answer code, with no picture to
 * send. Long pages are cut, since the code has to stay pasteable.
 */
import type { CasDocument, NotesRun, Page } from "../../state/document";
import { pageLabel } from "../../state/document";
import type { Work } from "./quiz";

const ONE = 3000;
const MANY = 80;
const clip = (s: string, n = ONE) => (s.length > n ? `${s.slice(0, n)}…` : s);
const line = (k: string, v: unknown) => (v === undefined || v === null || v === "" ? null : `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
const join = (xs: (string | null)[]) => xs.filter((x): x is string => Boolean(x)).join("\n");

/** A Notes run as words: its text, a maths box with its result, a chem box, or a comment. */
function runText(r: NotesRun): string {
  if (typeof r === "string") return r;
  if ("text" in r) return r.text;
  if ("math" in r) return `${r.hideIn ? "" : r.math}${r.out && !r.hideOut ? ` = ${r.out}` : ""}`;
  if ("chem" in r) return r.chem;
  if ("comment" in r) return `[${r.comment}]`;
  if ("slider" in r) return `slider ${r.slider}`;
  return "";
}

/** The page's own content, or its history for a Calculator page. */
export function capturePage(doc: CasDocument, i = doc.active): Work[] {
  const page = doc.pages[i];
  if (!page) return [];
  const label = pageLabel(doc, i);
  if (page.kind === "calculator")
    return page.history
      .map((e) => ({ i: e.inputText, o: e.error ? `Error: ${e.error}` : e.outputText }))
      .filter((w) => w.i || w.o)
      .slice(-MANY);
  const text = pageText(page);
  return text.trim() ? [{ i: label, o: clip(text), p: true }] : [];
}

/** Every page, in order; a Calculator entry names the page it came from. */
export function captureDocument(doc: CasDocument): Work[] {
  const out: Work[] = [];
  doc.pages.forEach((page, i) => {
    const label = pageLabel(doc, i);
    for (const w of capturePage(doc, i)) out.push(page.kind === "calculator" ? { ...w, i: `${label} · ${w.i}` } : w);
  });
  return out.slice(0, MANY);
}

function pageText(page: Page): string {
  switch (page.kind) {
    case "graphs":
      return join([
        ...page.functions.map((f) => `f${f.n}(x) = ${f.text}${f.hidden ? " (hidden)" : ""}`),
        ...(page.relations ?? []).map((r) => `relation ${r.n}: ${r.text}`),
        ...(page.parametrics ?? []).map((q) => (q.polar ? `r${q.n}(θ) = ${q.x}` : `x${q.n}(t) = ${q.x}, y${q.n}(t) = ${q.y}`)),
        ...(page.des ?? []).map((d) => `differential equation ${d.n}: ${d.rhs}`),
        ...(page.sliders ?? []).map((s) => `${s.name} = ${s.value}`),
      ]);
    case "lists":
      return page.cols
        .map((col, n) => {
          const vals = (col.cells ?? col.values ?? []).slice(0, 200).join(", ");
          return `${String.fromCharCode(65 + n)}${col.name ? ` (${col.name})` : ""}: ${vals}${col.formula ? `\n  formula: ${col.formula}` : ""}`;
        })
        .join("\n");
    case "datastats":
      return join([
        line("Plot", page.plot),
        line("x", page.x),
        line("y", page.y),
        line("Regression", page.regression),
        page.bins ? `Bins: ${JSON.stringify(page.bins)}` : null,
        line("Histogram scale", page.histScale),
      ]);
    case "geometry":
      return [
        ...page.objects.map((o) => {
          const { id, kind, hidden, ...rest } = o;
          const facts = Object.entries(rest)
            .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
            .join(", ");
          return `${kind} ${id}${hidden ? " (hidden)" : ""}${facts ? `: ${facts}` : ""}`;
        }),
        ...(page.texts ?? []).map((t) => `text: ${t.text}`),
      ].join("\n");
    case "notes":
      return page.paras.map((runs) => runs.map(runText).join("")).join("\n");
    case "python":
    case "program":
      return page.source;
    case "pyshell":
      return page.lines.map((l) => (l.kind === "in" ? `>>> ${l.text}` : l.kind === "err" ? `! ${l.text}` : l.text)).join("\n");
    default:
      return "";
  }
}
