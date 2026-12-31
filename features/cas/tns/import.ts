// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A decoded .tns to a document. Each ProblemN.xml is
 *   <prob><sym> variables </sym><card><wdgt type="…">…</wdgt></card>…</prob>
 * with one card per page. The widget types, by app:
 *   TI.Scratchpad  Calculator        <sp:erow> entr (typed), rslt/disp (shown)
 *   tabulator      Lists & Spreadsheet  <tb:column> (cell, formula or capture): globalName, formula, width, cells (rowId, formula, data)
 *   TI.Notepad     Notes             rich text (r2dtotree) with maths boxes
 *   TI.PythonEditor / TI.PythonShell  the program is a separate container entry (.py, or .pyt while unstored)
 *   TI.ProgramEditor Program Editor  the editor's text (r2dtotree) and the text as last stored
 *   TI.DataGrapher Data & Statistics (datagrapher.ts): the plot, its lists and what Analyze added
 *   TI.GeoGrapher  Graphs & Geometry (geographer.ts): a Graphs or a Geometry page
 *   TI.ScriptApp   Lua: not supported
 */
import { parse } from "../math/ast";
import { astToRow, chars, rowToLinear, type Row } from "../math/tree";
import { newId, newPage, type CasDocument, type DataStatsPage, type GeoSettings, type GraphsPage, type HistoryEntry, type ListsColumn, type Page, type PagePicture } from "../state/document";
import { readNotesCard } from "../notes/tns";
import { toBase64, type TnsContents } from "./decode";
import { cardBox, drawable, pageShape, seenBox } from "./picture";
import { pageFunctions, readGeoGrapher, readSliders, regionView, type RawObj } from "./geographer";
import { geometryRegion } from "./geometry-write";
import { familySizes } from "../graphs/family";
import { onItsGraph } from "./marks";
import { readDataGrapher, type RawDataGrapher } from "./datagrapher";
import { readDefinition } from "../engine/program";
import { ownWorking, symAccess, symName, toSymChars } from "./sym";
import { setRow } from "../math/editor";
import { fromTiChars, fromTiText, tiConstants } from "./ti-text";
import { axiomLine } from "./program-text";
import { WARNINGS, type WarningCode } from "../engine/warnings";
import { sourceOf } from "../program/model";
import { LAYOUTS, type PageGroup } from "../state/layout";
import { DEGREE } from "../geometry/numeric";
import { DEFAULT_SETTINGS, type Settings } from "../engine/evaluate";
import { typedNumberShown } from "../lists/sheet";
import { seqDefinition } from "../graphs/sequence";
import type { Look3D } from "../graphs/view3d";
import { translate } from "../engine/translate";
import { readTiColour } from "./lists-colour";
import { settingsFields, settingsFrom } from "../state/doc-settings";

/** TI's block text (lines joined by a carriage return and ":") as lines the editor and engine read. */
const blockLines = (v: string) => v.replace(/\r\n?/g, "\n").replace(/\n:/g, "\n");

const parser = () => new DOMParser();

/** Elements by local name, whatever prefix the file gave the namespace. */
const all = (el: Element | Document, name: string) => Array.from(el.getElementsByTagNameNS("*", name));
const first = (el: Element | Document, name: string) => el.getElementsByTagNameNS("*", name)[0];
const text = (el: Element | Document, name: string) => first(el, name)?.textContent ?? "";
/** Direct children by local name. */
const kids = (el: Element, name: string) => Array.from(el.children).filter((c) => c.localName === name);

function mathRow(t: string): Row {
  try {
    return astToRow(parse(t));
  } catch {
    return chars(t);
  }
}

// ---- Calculator

/**
 * A Calculator row's maths as TI writes it, in Axiom's characters and forms
 * (checked on a real CX II CAS): TI's own characters as ti-text.ts reads
 * them, a limit's lim( as limit( (the template Axiom draws), and a polar
 * vector's angle, which TI writes as an element of its own ([[√(2),∠π/4]]),
 * joined to its length as Axiom writes it ([√(2)∠π/4]).
 */
export const fromTiMath = (s: string) =>
  fromTiText(s)
    .replace(/(?<![\p{L}\p{N}_.])lim\(/gu, "limit(")
    .replace(/,\s*∠/g, "∠");

/**
 * TI's ⚠ codes (<sp:warn2>{10009}</sp:warn2>, several comma-separated) as
 * Axiom's warnings. 10009 and 10023 were checked on a real CX II CAS; the
 * others follow TI's published list of warning codes.
 */
const TI_WARNINGS: Record<string, WarningCode> = {
  "10003": "accuracy",
  "10007": "moreSolutions",
  "10009": "widerDomain",
  "10021": "freeParameter",
  "10023": "identityMatrix",
  "10026": "conditionIgnored",
};
export function tiWarning(codes: string): string[] | undefined {
  const lines = (codes.match(/\d+/g) ?? []).map((c) => (TI_WARNINGS[c] ? WARNINGS[TI_WARNINGS[c]] : ["The handheld marked this answer with a warning."]));
  return lines.length ? lines.flatMap((l, i) => (i ? ["", ...l] : l)) : undefined;
}

/**
 * The text still in the entry line when the file was saved, from its
 * r2dtotree (<sp:auth>): the text outside its tags, since a template's text
 * is already linear there (((5)/(6)) for a fraction).
 */
export function pendingText(raw: string): string {
  const body = raw.replace(/<formatManager[\s\S]*?<\/formatManager>/g, "").replace(/<[^>]*>/g, "");
  const entities: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
  return fromTiMath(body.replace(/&(lt|gt|amp|quot|apos);/g, (_, e: string) => entities[e]!)).trim();
}

const XML_ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const unescapeXml = (s: string) => s.replace(/&(lt|gt|amp|quot|apos);/g, (_, e: string) => XML_ENTITIES[e]!);

/**
 * A program's output in a Calculator row (<sp:intr>: an r2dtotree of rich
 * text) as a history entry's display lines: a line per paragraph, its words
 * as text (in quotes) and its maths boxes (0el, whose text is already linear:
 * [[1,2][3,4]] for a matrix) as maths, in Axiom's characters. Checked on a
 * real CX II CAS: Disp "big",s is the word "big " and a box with 15;
 * Request's prompt and the answer typed are two words on one line.
 */
export function programOutput(tree: string): string[][] {
  const lines: string[][] = [];
  if (!tree.trim()) return lines;
  const body = tree.replace(/<formatManager[\s\S]*?<\/formatManager>/g, "");
  let line: string[] | null = null;
  let words = "";
  let maths = "";
  // Open elements, each the name it was opened with (node or leaf) and its name attribute.
  const open: string[] = [];
  // TI puts a thin space between Disp's items (after "big" in Disp "big",s); Axiom spaces them itself.
  const flushWords = () => {
    const t = fromTiChars(words).replace(/^\u2009+|\u2009+$/g, "");
    if (line && t) line.push(JSON.stringify(t));
    words = "";
  };
  for (const m of body.matchAll(/<(\/?)(\w+)([^>]*?)(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) {
      const t = unescapeXml(m[5]);
      if (open.includes("0el")) maths += t;
      else if (open.at(-1) === "1word") words += t;
      continue;
    }
    const [, close, , attrs = "", self] = m;
    const name = /\bname="([^"]*)"/.exec(attrs)?.[1] ?? "";
    if (close) {
      const was = open.pop();
      if (was === "0el" && !open.includes("0el")) {
        flushWords();
        const t = fromTiMath(maths).trim();
        if (t && line) line.push(t);
        maths = "";
      } else if (was === "1para" && line) {
        flushWords();
        lines.push(line.length ? line : ['""']);
        line = null;
      }
      continue;
    }
    if (self) continue;
    if (name === "1para") line = [];
    open.push(name);
  }
  return lines;
}

/**
 * A row's elements as XML text, as the file wrote them, under the sp prefix
 * export declares: kept on the history entry so export writes the row back
 * unchanged. Text is escaped the way TI escapes it (quotes and apostrophes too).
 */
function rowXml(row: Element): string {
  const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  const xml = (el: Element): string => {
    const attrs = Array.from(el.attributes)
      .filter((a) => !a.name.startsWith("xmlns"))
      .map((a) => ` ${a.name}="${escText(a.value)}"`)
      .join("");
    const tag = `sp:${el.localName}`;
    const inner = el.children.length ? Array.from(el.children).map(xml).join("") : escText(el.textContent ?? "");
    return inner ? `<${tag}${attrs}>${inner}</${tag}>` : `<${tag}${attrs}/>`;
  };
  return Array.from(row.children).map(xml).join("");
}

function calculator(w: Element, problem: number): Page {
  const page = newPage("calculator", problem);
  if (page.kind !== "calculator") throw new Error("unreachable");
  for (const row of all(w, "erow")) {
    // entr is the entry as the history shows it (ans already replaced by its value); exct as it was typed.
    const input = fromTiMath(text(row, "entr"));
    if (!input) continue;
    const shown = fromTiMath(text(row, "disp"));
    // full: the answer to every digit it was worked out to, when disp rounds it to Display Digits.
    const full = fromTiMath(text(row, "full"));
    // TI writes an error as its message in quotes where the answer goes ("Error: Non-real result").
    const err = first(row, "err")?.textContent || (!input.startsWith('"') ? /^"(Error: [^"]*)"$/.exec(shown)?.[1] : undefined);
    const warning = tiWarning(text(row, "warn2"));
    // What a program showed (Disp, and Request's prompt with its answer), above its Done.
    const display = programOutput(text(row, "intr"));
    const entry: HistoryEntry = {
      id: newId(),
      input: mathRow(input),
      inputText: input,
      // Done is a word, not a name to fold to lower case.
      output: shown === "Done" ? chars(shown) : mathRow(shown),
      outputText: shown,
      ...(full && full !== shown ? { ansText: full } : {}),
      ...(err && err !== "0" ? { error: err.startsWith("Error") ? err : `Error: ${err}` } : {}),
      ...(warning ? { warning } : {}),
      ...(display.length ? { display } : {}),
      tns: rowXml(row),
    };
    page.history.push(entry);
  }
  const auth = kids(w, "auth")[0]?.textContent ?? undefined;
  const pending = pendingText(auth ?? "");
  if (pending) page.edit = setRow(mathRow(pending));
  const mFlags = kids(w, "mFlags")[0]?.textContent ?? undefined;
  page.tns = { ...(mFlags !== undefined ? { mFlags } : {}), ...(auth !== undefined ? { auth } : {}), typed: rowToLinear(page.edit.row) };
  return page;
}

// ---- Lists & Spreadsheet

/** A column's width as TI keeps it (pixels of its 320-wide screen, 70 the standard) to Axiom's cqw (21 the standard). */
export const TI_WIDTH_CQW = 21 / 70;

/**
 * Characters of TI's own font in a cell (x̄ and the n of sₙ₋₁x in a statistics
 * result's name, ℯ, 𝑖 …), and its no-break spaces, as Axiom writes them (ti-text.ts).
 */
const tiChars = fromTiChars;

/** A Lists & Spreadsheet column as the file has it (the widget's tb:column), before it's read. */
export type RawColumn = {
  type: string;
  name?: string;
  formula?: string;
  /** TI's columnWidthNative (the width the handheld draws) and columnWidth, which a file made in TI's computer software can have 2 px narrower. */
  native?: number;
  width?: number;
  cells: { row: number; formula: string; data: string }[];
};

/**
 * A sheet's columns, A to Z in order, as Axiom's: the name, the column
 * formula (its cells only hold what it worked out, =1, =4 …), each cell as
 * typed and its value, and widths other than the standard one.
 */
export function readColumns(raw: RawColumn[]): { cols: ListsColumn[]; widths?: Record<number, number> } {
  const cols: ListsColumn[] = [];
  const widths: Record<number, number> = {};
  raw.forEach((col, i) => {
    // Data Capture (type "capture column", =capture(w,0)) needs a sensor or a variable changing over
    // time, which Axiom doesn't have: what it captured comes across as the column's values, typed,
    // and its formula is kept to be written back.
    const capture = col.type === "capture column";
    const captured = capture ? col.formula?.trim().replace(/^=*\s*(?=\S)/, "=") || "" : "";
    // One = in front, as Axiom keeps a column formula (a file that had two still works out).
    const formula = capture ? "" : (col.formula?.trim() ?? "").replace(/^=*\s*(?=\S)/, "=");
    const cells: string[] = [];
    const values: string[] = [];
    for (const cell of col.cells) {
      const row = cell.row - 1;
      if (!(row >= 0)) continue;
      // A formula that failed leaves the text "#ERR" as its value, which is Axiom's
      // Error; the same text typed into a cell (no =) stays text (checked on a real CX II CAS).
      const failed = cell.data.trim() === '"#ERR"' && (Boolean(formula) || cell.formula.trim().startsWith("="));
      values[row] = failed ? "Error" : tiChars(cell.data);
      if (!formula) cells[row] = capture ? values[row]! : tiChars(cell.formula);
    }
    // The handheld draws the native width (checked on a real CX II CAS); the other is kept when it differs.
    const px = col.native || col.width;
    if (px && px > 0 && px !== 70) widths[i] = Math.round(Math.max(6, Math.min(88, px * TI_WIDTH_CQW)) * 10) / 10;
    cols[i] = {
      ...(col.name ? { name: col.name } : {}),
      ...(formula ? { formula } : {}),
      ...(captured ? { capture: captured } : {}),
      ...(col.native && col.width && col.native !== col.width ? { tiWidth: [col.native, col.width] as [number, number] } : {}),
      cells: Array.from(cells, (c) => c ?? ""),
      values: Array.from(values, (v) => v ?? ""),
    };
  });
  // The empty columns after the last one used: TI writes all 26. One with a width of its own stays, to keep it.
  const empty = (c: ListsColumn, i: number) => !c.name && !c.formula && !c.capture && !c.values?.length && widths[i] === undefined;
  while (cols.length && empty(cols.at(-1)!, cols.length - 1)) cols.pop();
  for (const k of Object.keys(widths)) if (Number(k) >= cols.length) delete widths[Number(k)];
  return { cols, ...(Object.keys(widths).length ? { widths } : {}) };
}

function lists(w: Element, problem: number): Page {
  const page = newPage("lists", problem);
  if (page.kind !== "lists") throw new Error("unreachable");
  // The sheet's own columns: the function table inside the widget has a table of its own.
  const table = kids(w, "table")[0];
  const columns = table ? kids(kids(table, "columns")[0] ?? table, "column") : [];
  const { cols, widths } = readColumns(
    columns.map((col) => ({
      type: col.getAttribute("type") ?? "cell-column",
      name: kids(col, "globalName")[0]?.textContent?.trim() || undefined,
      formula: kids(col, "formula")[0]?.textContent ?? undefined,
      native: Number(kids(col, "columnWidthNative")[0]?.textContent) || undefined,
      width: Number(kids(col, "columnWidth")[0]?.textContent) || undefined,
      cells: all(col, "cell").map((c) => ({ row: Number(text(c, "rowId")), formula: text(c, "formula"), data: text(c, "data") })),
    })),
  );
  page.cols = cols;
  if (widths) page.widths = widths;
  // Cell, column and row colours (Color ▸ Fill Color and Text Color), drawn with the menu's swatches;
  // anything else the colour block holds is kept for export.
  const color = kids(w, "color")[0];
  if (color) {
    const { styles, colStyles, rowStyles, extra } = readTiColour(new XMLSerializer().serializeToString(color));
    Object.assign(page, styles && { styles }, colStyles && { colStyles }, rowStyles && { rowStyles }, extra && { tiColor: extra });
  }
  const guid = kids(w, "guid")[0]?.textContent?.trim();
  if (guid && /^[0-9A-F]{32}$/i.test(guid)) page.tiGuid = guid;
  return page;
}

/** Each typed number's value as the handheld shows it in the document's (or its column's) calculation mode; what was typed is kept. */
export function shownInMode(cols: ListsColumn[], settings: Settings, colModes?: Partial<Record<number, Settings["mode"]>>): ListsColumn[] {
  return cols.map((c, i) => {
    if (c.formula || !c.cells.some(Boolean)) return c;
    const values = (c.values ?? []).slice();
    c.cells.forEach((x, k) => {
      const v = x ? typedNumberShown(x, settings, colModes?.[i] ?? settings.mode) : null;
      if (v !== null) values[k] = v;
    });
    return { ...c, values: Array.from(values, (v) => v ?? "") };
  });
}

/**
 * A named column's list, from what its cells show: TI leaves a long list's
 * value out of the problem's variables and keeps it only in the column. A
 * gap is undef, as working the column out here gives it.
 */
export function columnList(c: { formula?: string; values?: string[]; cells: string[] }): string {
  // A formula's cell in error, or worked out as undef (which TI's file keeps as the text "#UNDEF"), is a gap in the list.
  const gap = (v: string, i: number) => v === "Error" || (v === '"#UNDEF"' && Boolean(c.formula || c.cells[i]?.startsWith("=")));
  // A typed cell is in the list as typed (1/2, though Approximate shows 0.5), as the handheld keeps it.
  const typed = (i: number) => (!c.formula && c.cells[i] && !c.cells[i]!.startsWith("=") ? c.cells[i]! : undefined);
  const vals = (c.values?.length ? c.values : c.cells).map((v, i) => (gap(v, i) ? "" : (typed(i) ?? v)));
  while (vals.length && !vals.at(-1)) vals.pop();
  return `{${vals.map((v) => v || "undef").join(",")}}`;
}

// ---- Notes: r2dtotree rich text (notes/tns.ts reads it): fmtxt, or a Q&A's or a Proof's two halves

function notes(w: Element, problem: number): Page {
  const field = (name: string) => first(w, name)?.textContent ?? undefined;
  const { paras, hideAnswer } = readNotesCard({
    fmtxt: field("fmtxt"),
    fmqatq: field("fmqatq"),
    fmqata: field("fmqata"),
    qah: first(w, "fmqata")?.getAttribute("qah") ?? undefined,
    fmprfs: field("fmprfs"),
    fmprfr: field("fmprfr"),
  });
  return { kind: "notes", id: newId(), problem, paras, ...(hideAnswer ? { hideAnswer } : {}), xml: cardXml(w.parentElement) };
}

/** Each card of the file as the file wrote it, so one kept for export goes back byte for byte. */
const RAW_CARDS = new WeakMap<Element, string>();

/**
 * A card as XML text: the file's own text when it's one of the file's cards, else
 * serialized (without the namespace declaration the serializer copies down from
 * <prob>). Serializing changes what TI wrote: an empty element becomes <x/> and a
 * ">" in text becomes "&gt;".
 */
function cardXml(c: Element | null): string | undefined {
  if (!c) return undefined;
  return RAW_CARDS.get(c) ?? new XMLSerializer().serializeToString(c).replace(' xmlns="urn:TI.Problem"', "");
}

/**
 * The text of each <card> directly under <prob>, in order. A Lua script's CDATA
 * or a comment could hold "<card" or "</card>", so those are stepped over.
 */
export function rawCards(xml: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = -1;
  const tags = /<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->|<card(?=[\s/>])[^>]*>|<\/card\s*>/g;
  for (let m = tags.exec(xml); m; m = tags.exec(xml)) {
    const t = m[0];
    if (t.startsWith("<![CDATA[") || t.startsWith("<!--")) continue;
    if (t.startsWith("</")) {
      depth--;
      if (depth === 0 && start >= 0) out.push(xml.slice(start, m.index + t.length));
    } else if (t.endsWith("/>")) {
      if (depth === 0) out.push(t);
    } else if (depth++ === 0) start = m.index;
  }
  return out;
}

// ---- The import

const APP_NAMES: Record<string, string> = {
  "TI.ScriptApp": "Lua program",
  "TI.GeoGrapher": "Geometry",
  "TI.DataGrapher": "Data & Statistics",
  "TI.Widget": "Widget",
  "TI.Vernier": "Vernier DataQuest",
  "TI.vstAppC1W": "Vernier DataQuest",
};

const utf8 = new TextDecoder();

/** A short hash of a text (FNV-1a, with its length), to tell later whether it has changed. */
export function textHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return `${s.length}:${(h >>> 0).toString(16)}`;
}

/**
 * A Python editor's text. The handheld keeps a program as last stored (run or
 * checked) in "name.py", and the editor's text when it differs (never stored, or
 * edited since) in "name.pyt": a program made from a template and never run has
 * only the .pyt. The editor shows the .pyt when there is one, and so does Axiom
 * (checked on a real CX II CAS).
 */
export function pythonSource(file: string, files: Map<string, Uint8Array>): string {
  const src = files.get(`${file}t`) ?? files.get(file);
  return src ? utf8.decode(src).replace(/\r\n?/g, "\n") : "";
}

/** One card's page: an app built here, or an "unsupported" page that keeps its XML. degree and geo: a degree in the file's Graphing and Geometry Angles. */
function card(c: Element, problem: number, files: Map<string, Uint8Array>, sym: Map<string, SymEntry>, lost: { n: number; unshown: number }, degree: number, geo: number): Page {
  const w = kids(c, "wdgt")[0];
  const type = w?.getAttribute("type") ?? "";
  if (!w) return { kind: "unsupported", id: newId(), problem, app: "Unknown" };
  if (type === "TI.Scratchpad") return calculator(w, problem);
  if (type === "tabulator") return lists(w, problem);
  if (type === "TI.Notepad") return notes(w, problem);
  if (type === "TI.PythonEditor") {
    const file = text(w, "name") || "program.py";
    const source = pythonSource(file, files);
    // Editor text never stored (a .pyt; dirf -10000000, the editor's * on the handheld): what the file
    // had is written back while the page is unedited, so the handheld still shows it unsaved.
    const dirf = text(w, "dirf").trim();
    const unstored = files.has(`${file}t`) || (dirf !== "" && dirf !== "0");
    return { kind: "python", id: newId(), problem, file, source, ...(unstored ? { tns: { file, dirf: dirf || "0", hash: textHash(source) } } : {}) };
  }
  if (type === "TI.ProgramEditor") {
    const name = text(w, "name").trim().toLowerCase() || "program";
    const kind = text(w, "type") === "Func" ? "Func" : "Prgm";
    let stored: string | undefined;
    try {
      // In the handheld's form (x^(2), ((a)/(b)), −b): back in Axiom's, line by line (program-text.ts).
      const def = readDefinition(blockLines(fromTiChars(text(w, "laststoredexpr"))));
      if (def) stored = sourceOf({ ...def, lines: def.lines.map(axiomLine) });
    } catch {
      stored = undefined;
    }
    // The editor's text as it was, stored or not: the Define line, then a node per body line.
    let source = stored;
    const raw = text(w, "editor");
    if (raw) {
      const tree = parser().parseFromString(raw, "application/xml");
      const nodes = all(tree, "node");
      const head = nodes.find((n) => n.getAttribute("name") === "0mlstatement");
      const block = nodes.find((n) => n.getAttribute("name") === "0prgm" || n.getAttribute("name") === "0func");
      const define = head ? kids(head, "node")[0]?.textContent?.trim() : undefined;
      // Each line in the handheld's form (its templates' text: x^(2), ((a)/(b))) back in Axiom's.
      if (define && block) source = [fromTiChars(define), kind, ...kids(block, "node").map((n) => axiomLine(fromTiChars(n.textContent ?? ""))), `End${kind}`].join("\n");
    }
    source ??= `Define ${name}()=\n${kind}\n\nEnd${kind}`;
    // pe:dirty 0: the editor holds what was last stored, so the page opens stored, comments and
    // indents and all (the stored definition's own lines have lost them), as the handheld shows it.
    if (stored && text(w, "dirty").trim() === "0") stored = source;
    return { kind: "program", id: newId(), problem, name, source, ...(stored ? { stored } : {}) };
  }
  if (type === "TI.PythonShell") return { kind: "pyshell", id: newId(), problem, lines: [], input: "" };
  if (type === "TI.DataGrapher") {
    const picture = first(w, "Image");
    const image = picture && imageOf(kids(picture, "wdgt")[0], files);
    return { kind: "datastats", id: newId(), problem, ...readDataGrapher(dataGrapherFields(w)), ...(image ? { image: onPlot(image) } : {}), xml: cardXml(c) };
  }
  if (type === "TI.GeoGrapher") return geoGrapher(c, w, problem, sym, lost, files, degree, geo);
  // A Lua program can carry its title (a widget such as the Stopwatch does), which names it better than "Lua program".
  const title = type === "TI.ScriptApp" ? all(w, "mde").find((m) => m.getAttribute("name") === "TITLE")?.textContent?.trim() : undefined;
  const app = title ? `${title} (Lua)` : (APP_NAMES[type] ?? type.replace(/^TI\./, ""));
  return { kind: "unsupported", id: newId(), problem, app, xml: cardXml(c) };
}

/** A Data & Statistics card's fields that datagrapher.ts turns into the page (the plot's own, not its axes'). */
function dataGrapherFields(w: Element): RawDataGrapher {
  const plot = first(w, "DG_PLOT");
  const own = (name: string) => (plot ? kids(plot, name)[0]?.textContent ?? undefined : undefined);
  const line = plot ? kids(plot, "PlotLine").find((l) => /^(Movable|UnivarX)$/.test(l.getAttribute("type") ?? "")) : undefined;
  return {
    x: text(w, "XAttr"),
    y: text(w, "YAttr"),
    galileo: plot ? kids(plot, "PlotType")[0]?.getAttribute("galileoType") ?? undefined : undefined,
    lineBetween: own("LineBetweenPoints"),
    caption: own("Caption"),
    whisker: own("WhiskerType"),
    binWidth: plot ? text(plot, "BinWidth") : undefined,
    binAlignment: plot ? text(plot, "BinAlignment") : undefined,
    ...(line && Number(own("ShowMoveableLine")) > 0 ? { movable: { slope: text(line, "Slope"), intercept: text(line, "Intercept"), lock: text(line, "LockIntercept"), name: text(line, "SymName"), upright: line.getAttribute("type") === "UnivarX" } } : {}),
    elements: plot ? kids(plot, "PlotElement").map((e) => ({ type: text(e, "FunctionType").trim(), expression: text(e, "Expression") })) : [],
  };
}

/** The picture an Image widget holds, or null. */
const imageOf = (w: Element | undefined, files: Map<string, Uint8Array>) => (w ? graphsImage(Object.fromEntries(Array.from(w.children).map((k) => [k.localName, k.textContent?.trim() ?? ""])), files) : null);
/** A picture's box as a Data & Statistics page keeps it: its shape instead of its height. */
const onPlot = ({ h, ...at }: PagePicture, region?: { w: number; h: number }): NonNullable<DataStatsPage["image"]> => ({ ...at, aspect: (h * pageShape(region)) / at.w, page: true });

/**
 * A page's picture from its Image widget's fields: the file it names
 * (a .BMP, as TI's software writes it) as a data URL the browser can draw, and its box from the
 * ratio fields, fractions of the page (seenBox). Null when the file isn't in
 * the document or the box is empty.
 */
export function graphsImage(f: Record<string, string>, files: Map<string, Uint8Array>): PagePicture | null {
  const name = f.name ?? "";
  const bytes = files.get(name);
  const [x, y, w, h] = [f.ratiox, f.ratioy, f.ratiow, f.ratioh].map(Number) as [number, number, number, number];
  if (!bytes || !(w > 0) || !(h > 0)) return null;
  // TI's BMPs aren't ones a browser draws (picture.ts): made drawable here, the file itself kept for export.
  const pic = drawable(name, bytes);
  return { src: `data:${pic.mime};base64,${toBase64(pic.bytes)}`, ...seenBox({ x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0, w, h }) };
}

/**
 * Graphs & Geometry (geographer.ts reads the objects): a Graphs page when it
 * has graphs or shows axes, else a Geometry page. Either keeps the card's XML,
 * written back on export until the page is edited.
 */
function geoGrapher(c: Element, w: Element, problem: number, sym: Map<string, SymEntry>, lost: { n: number; unshown: number }, files: Map<string, Uint8Array>, degree: number, geo: number): Page {
  const objs = first(w, "objs");
  // Each child's text by name; a child with children of its own (graphp_e's tmin, axisval's ty) also gives them as parent.child, after it.
  const raw: RawObj[] = objs
    ? Array.from(objs.children).map((o) => ({
        type: o.localName,
        fields: Object.fromEntries(
          Array.from(o.children).flatMap((k) => [
            [k.localName, k.textContent?.trim() ?? ""],
            ...Array.from(k.children).map((kk) => [`${k.localName}.${kk.localName}`, kk.textContent?.trim() ?? ""]),
          ]),
        ),
      }))
    : [];
  // The card's own settings beside its objects (the view's corner vpx/vpy, its scale, mode), as one more object.
  const fig = objs?.parentElement;
  if (fig) raw.push({ type: "fig", fields: Object.fromEntries(Array.from(fig.children).filter((k) => !k.children.length).map((k) => [k.localName, k.textContent?.trim() ?? ""])) });
  // The problem's system of differential equations, which the card only names: de1, and each y1p, as one more object.
  const de = sym.get("de1");
  if (de?.x) raw.push({ type: "system", fields: { x: de.x, ...Object.fromEntries([...sym].filter(([name, e]) => name.endsWith("p") && e.t === "6").map(([name, e]) => [name, e.v])) } });
  const g = readGeoGrapher(raw, undefined, degree, geo);
  lost.n += g.lost;
  lost.unshown += g.unshown;
  const xml = cardXml(c);
  // Sliders are widgets of their own inside the card, on a Graphs or a Geometry page.
  const sliders = readSliders(
    kids(w, "wdgt")
      .filter((s) => s.getAttribute("type") === "Slider")
      .map((s) => Object.fromEntries(Array.from(s.children).map((k) => [k.localName, k.textContent?.trim() ?? ""]))),
  );
  // A picture behind the page (Insert ▸ Image) is a widget of its own too; its file stays in the document for export.
  const picture = kids(w, "wdgt").find((s) => s.getAttribute("type") === "Image");
  const image = imageOf(picture, files);
  if (g.app === "geometry")
    return {
      kind: "geometry",
      id: newId(),
      problem,
      objects: g.objects,
      // A plane Geometry page's axes are its analytic window.
      ...(g.pageAxes ? { axes: true } : g.axes ? { analytic: true } : {}),
      grid: g.grid,
      // The window as the file has it, its grid inside it; hidden, it keeps what's in it for when it's shown.
      ...(g.unit
        ? { analytic: g.axes, unit: g.unit, window: g.window, grid: false, ...(g.grid ? { gsettings: { grid: g.gridLines ? ("line" as const) : ("dot" as const) } } : {}), ...(g.hideEndValues ? { hideEndValues: true } : {}) }
        : {}),
      view: g.view,
      ...(g.texts.length ? { texts: g.texts } : {}),
      ...(sliders.length ? { sliders } : {}),
      ...(image ? { image } : {}),
      ...(xml ? { xml } : {}),
    };
  const page = newPage("graphs", problem);
  if (page.kind !== "graphs") throw new Error("unreachable");
  // The card's graphs are the page's (pageFunctions), each as the problem's f1, f2 … has it.
  const typed = (name: string) => {
    const e = sym.get(name);
    return e && e.t === "6" && e.p === "x" && e.v.trim() ? e.v : undefined;
  };
  // Set Conditions' expressions, for the engine too.
  const forEngine = (t: string | undefined) => {
    if (!t) return undefined;
    const text = fromTiMath(t);
    try {
      return { text, giac: translate(parse(text), DEFAULT_SETTINGS).giac };
    } catch {
      return undefined;
    }
  };
  for (const { cond, ...f } of pageFunctions(g.functions, typed)) {
    const text = fromTiMath(f.text);
    const [condition, line, fill] = [cond?.show, cond?.line, cond?.fill].map(forEngine);
    page.functions.push({ ...f, text, row: mathRow(text), ...(condition ? { condition } : {}), ...(line ? { line } : {}), ...(fill ? { fill } : {}) });
  }
  if (g.relations.length) page.relations = g.relations.map((r) => ({ ...r, text: fromTiMath(r.text), row: mathRow(fromTiMath(r.text)) }));
  // Parametric and polar curves keep their own numbers (x1 and r1 both), as the handheld numbers them;
  // only a number its kind already used (a damaged file) moves on to the next free one.
  const parNs = new Set<string>();
  if (g.parametrics.length)
    page.parametrics = g.parametrics.map((c) => {
      let n = c.n;
      while (parNs.has(`${c.polar ? "r" : "x"}${n}`)) n++;
      parNs.add(`${c.polar ? "r" : "x"}${n}`);
      const [x, y] = [fromTiMath(c.x), fromTiMath(c.y)];
      return { ...c, n, x, y, xRow: mathRow(x), yRow: mathRow(y) };
    });
  if (g.scatters.length) page.scatters = g.scatters;
  // Surfaces as typed, from the problem's z1 and xp1, yp1, zp1, where it has them.
  const typed3d = (name: string, prms: string, text: string) => {
    const e = sym.get(name);
    return fromTiMath(e?.t === "6" && e.p === prms && e.v.trim() ? e.v : text);
  };
  const look3d = <T extends { look?: Look3D }>(s: T): T => {
    if (!s.look?.when && !s.look?.by) return s;
    const { when: typedWhen, by: typedBy, ...look } = s.look;
    const when = forEngine(typedWhen?.text);
    const by = Object.fromEntries((["line", "fill", "bottom"] as const).flatMap((k) => [[k, forEngine(typedBy?.[k]?.text)] as const]).filter(([, e]) => e));
    return { ...s, look: { ...look, ...(when ? { when } : {}), ...(Object.keys(by).length ? { by } : {}) } };
  };
  if (g.surfaces.length)
    page.surfaces = g.surfaces.map((s) => {
      const text = typed3d(`z${s.n}`, "x,y", s.text);
      return look3d({ ...s, text, row: mathRow(text) });
    });
  if (g.psurfaces.length)
    page.psurfaces = g.psurfaces.map((s) => {
      const texts = s.texts.map((t, i) => typed3d(`${"xyz"[i]}p${s.n}`, "t,u", t));
      return look3d({ ...s, texts, rows: texts.map(mathRow) });
    });
  if (g.view3d) page.view3d = g.view3d;
  if (g.sequences.length)
    page.sequences = g.sequences.map((s) => {
      // As typed, from the problem's u1, where it has one (n^2/4 where the card writes ((n^(2))/(4))).
      const e = sym.get(`u${s.n}`);
      const rhs = fromTiMath(e?.t === "6" && e.p === "n" && e.v.trim() ? e.v : s.rhs);
      let depth = s.initValues.length;
      try {
        depth = seqDefinition(page.id, s.n, rhs, DEFAULT_SETTINGS).depth;
      } catch {
        // A term Axiom can't work out: the page keeps it, undrawn.
      }
      return { ...s, rhs, row: mathRow(rhs), init: fromTiMath(s.init), depth };
    });
  if (g.customPlots.length) page.customPlots = g.customPlots;
  if (g.hiddenLabels.length) page.hiddenLabels = g.hiddenLabels;
  if (Object.keys(g.labelConds).length) page.labelConds = g.labelConds;
  if (Object.keys(g.axisConds).length) page.axisConds = g.axisConds;
  page.families = familySizes({ functions: page.functions, families: g.families }, []);
  page.marks = g.marks.map((m) => (onItsGraph(m, page.functions, degree) ? m : { ...m, gone: true }));
  if (g.des.length) page.des = g.des.map((d) => ({ ...d, rhs: fromTiMath(d.rhs), row: mathRow(fromTiMath(d.rhs)) }));
  if (g.deSettings) page.deSettings = g.deSettings;
  if (sliders.length) page.sliders = sliders;
  if (image) page.image = image;
  page.editing = null;
  page.window = g.window;
  page.axes = g.axes;
  page.grid = g.grid ? (g.gridLines ? "line" : "dot") : "none";
  if (g.hideEndValues) page.hideEndValues = true;
  if (g.objects.length) page.geo = { objects: g.objects };
  if (g.texts.length) page.texts = g.texts;
  if (g.plane) page.plane = g.plane;
  // Plane Geometry, its analytic window showing or hidden, and the axes with it.
  if (g.hideAnalytic !== undefined) Object.assign(page, { view: "plane", hideAnalytic: g.hideAnalytic, ...(g.hideAnalytic ? { axes: false } : {}) });
  if (g.shown3d) page.view = "3d";
  if (xml) page.xml = xml;
  return page;
}

/** One of the problem's variables as TI keeps it (sym.ts has the types): t its type, f its flags, p a function's or program's parameters, v its value, x how a sequence or a system of differential equations is worked out. */
export type SymEntry = { t: string; f?: string; p?: string; v: string; x?: string };

/** Whether a variable's flags mark it as the problem's system of differential equations (de1): the page that shows it reads it, and it's no variable to work with. */
const isSystem = (f: string | null | undefined) => f === "1048576";

/**
 * The variables with each value that names another ahead of it: a value is
 * final in the file, so w holding a=1 (or a+1) stays that, whatever a holds,
 * where storing a first would work a's value into it.
 */
function namesFirst(sym: Map<string, SymEntry>): [string, SymEntry][] {
  const all = [...sym];
  const names = new Map(all.map(([name, e]) => [name, new Set(["1", "2", "4"].includes(e.t) ? (e.v.replace(/"[^"]*"/g, "").match(/\p{L}[\p{L}\p{N}_]*/gu) ?? []) : [])]));
  const uses = (x: string, y: string) => x !== y && names.get(x)!.has(y);
  const left = all.filter(([x]) => all.some(([y]) => uses(x, y)));
  const out = all.filter((e) => !left.includes(e));
  const first: [string, SymEntry][] = [];
  // Among those, one that names another before it.
  while (left.length) first.push(...left.splice(Math.max(0, left.findIndex(([y]) => !left.some(([x]) => uses(x, y)))), 1));
  return [...first, ...out];
}

/**
 * The problem's variables as statements to evaluate. Numbers, expressions,
 * lists, matrices, strings, functions and programs (with their library
 * access) come across, a dotted group's members too (stat.m, stat1.x̄,
 * tvm.n, a data set's run1.time); anything else with line breaks doesn't,
 * and is counted so the user can be told.
 */
export function statements(sym: Map<string, SymEntry>): { run: string[]; skipped: number } {
  const run: string[] = [];
  let skipped = 0;
  for (const [name, e] of namesFirst(sym)) {
    if (ownWorking(name, e.f) || isSystem(e.f)) continue;
    const lib = e.t === "6" || e.t === "7" ? symAccess(e.f) : "";
    const access = lib ? `${lib} ` : "";
    // Functions and programs written as blocks (Func … EndFunc, Prgm … EndPrgm) come across as their Define.
    if (/^\s*(Func|Prgm)\b/i.test(e.v)) {
      run.push(`Define ${access}${name}(${e.p ?? ""})=${blockLines(e.v)}`);
      continue;
    }
    if (/[\r\n]/.test(e.v) || e.t === "7") {
      skipped++;
      continue;
    }
    // A list with no value: a long Lists & Spreadsheet column's, which importTns takes from the column.
    if (e.t === "1" && !e.v.trim()) continue;
    // A one-line library function keeps its access (the engine reads it as a Func returning the expression).
    if (e.t === "6") run.push(`Define ${access}${name}(${e.p ?? ""})=${e.v}`);
    else if (["1", "2", "3", "4", "5"].includes(e.t)) run.push(`${name}:=${e.v}`);
    else skipped++;
  }
  return { run, skipped };
}

/**
 * Document Settings in Document.xml, field by field in the dialog's order:
 * each holds its value's place in the field's list, counted from 1 (Display
 * Digits: 1 Float, 2–13 Float 1–12, 14–26 Fix 0–12), as checked on a real CX II CAS.
 */
export const SETTING_TAGS = ["ddig", "angf", "expf", "cplxf", "exapp", "casAndExactMode", "vectf", "base", "unit"] as const;

/** The document's settings from its Document.xml (plain tags, read without a parser); a field missing or out of range keeps its default. */
export function readSettings(documentXml: string | undefined): Settings {
  const block = /<settings>([\s\S]*?)<\/settings>/.exec(documentXml ?? "")?.[1];
  if (!block) return DEFAULT_SETTINGS;
  const fields = settingsFields(DEFAULT_SETTINGS);
  return settingsFrom(
    SETTING_TAGS.map((tag, i) => {
      const f = fields[i]!;
      const n = Number(new RegExp(`<${tag}>\\s*(\\d+)\\s*</${tag}>`).exec(block)?.[1]);
      return f.options?.[n - 1] ?? f.value ?? "";
    }),
  );
}

/**
 * Graphs & Geometry Settings in Document.xml, one set for every page of the document: each its
 * value's place in the dialog's list, from 0 (Display Digits: Auto, Float, Float 1–12, Fix 0–12;
 * the angles: Auto, Radian, Degree, Gradian). All checked on a real CX II CAS.
 */
export const GG_TAGS = { digits: "gg_ddig", graphAngle: "gg_graphang", geoAngle: "gg_geomang" } as const;
export type GgSettings = Record<keyof typeof GG_TAGS, number>;
/** A new document's: Float 4, Auto and Degree. */
export const GG_NEW: GgSettings = { digits: 5, graphAngle: 0, geoAngle: 2 };
const GG_ANGLES = ["Auto", "Radian", "Degree", "Gradian"];
export const GG_NAMES = { digits: ["Auto", "Float", ...Array.from({ length: 12 }, (_, i) => `Float ${i + 1}`), ...Array.from({ length: 13 }, (_, i) => `Fix ${i}`)], graphAngle: GG_ANGLES, geoAngle: GG_ANGLES.slice(0, 3) } as const;

/** The file's, a new document's where it says nothing. */
export function ggSettings(documentXml: string | undefined): GgSettings {
  const read = (k: keyof GgSettings) => {
    const n = Number(new RegExp(`<${GG_TAGS[k]}>\\s*(\\d+)\\s*</${GG_TAGS[k]}>`).exec(documentXml ?? "")?.[1] ?? NaN);
    return GG_NAMES[k][n] === undefined ? GG_NEW[k] : n;
  };
  return { digits: read("digits"), graphAngle: read("graphAngle"), geoAngle: read("geoAngle") };
}

/** The same as a page of the document has them, where they aren't what a page has anyway. */
export function pageGgSettings(documentXml: string | undefined): GeoSettings {
  const gg = ggSettings(documentXml);
  return Object.fromEntries(
    (Object.keys(GG_TAGS) as (keyof GgSettings)[]).flatMap((k) => (gg[k] === GG_NEW[k] ? [] : [[k, GG_NAMES[k][gg[k]]!]])),
  );
}

/** What a degree is in a Graphing or Geometry Angle (its place in the list), Auto being the document's. */
export function degreeIn(settings: Settings, angleAt: number): number {
  const angle = (["", "rad", "deg", "grad"] as const)[angleAt] || settings.angle;
  return DEGREE[angle];
}

/**
 * A card's Page Layout, from its attributes. TI's clay is the layout's number
 * less one, and its apps fill the regions in the card's order (clockwise from
 * the top left). The first divider's place is w1 (a vertical one) or h1 (a
 * horizontal one), in ten-thousandths of the screen.
 */
export function layoutGroup(attr: (name: string) => string | null, slots: number[]): PageGroup {
  let layout = Number(attr("clay")) + 1;
  if ((LAYOUTS[layout]?.regions ?? 0) < slots.length) layout = slots.length === 2 ? 2 : slots.length === 3 ? 4 : 8;
  const spec = LAYOUTS[layout]!;
  const at = Number(attr(spec.dir === "cols" ? "w1" : "h1")) / 10000;
  const split = at > 0 && at < 1 && at !== 0.5 ? at : undefined;
  return { slots: [...slots, ...Array<null>(spec.regions - slots.length).fill(null)], layout, ...(split ? { split } : {}) };
}

/**
 * skipped: programs and functions that can't run here; lostObjects: Graphs &
 * Geometry objects that couldn't be brought across; unshown: parts of its
 * differential equations that Axiom keeps but doesn't show; settings: the
 * document's Document Settings, which the document opens with.
 */
export type Imported = { doc: CasDocument; skipped: number; lostObjects: number; unshown: number; settings: Settings };

export function importTns(contents: TnsContents, title: string): Imported {
  const pages: Page[] = [];
  const groups: PageGroup[] = [];
  const pendingSym: Record<string, string[]> = {};
  const problemNames: Record<string, string> = {};
  const tnsProblems: NonNullable<CasDocument["tnsProblems"]> = {};
  let skipped = 0;
  const lost = { n: 0, unshown: 0 };
  const settings = readSettings(contents.xml.get("Document.xml"));
  const gg = ggSettings(contents.xml.get("Document.xml"));
  const [degree, geo] = [degreeIn(settings, gg.graphAngle), degreeIn(settings, gg.geoAngle)];
  const problems = [...contents.xml.keys()]
    .map((k) => /^Problem(\d+)\.xml$/.exec(k))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => Number(m[1]))
    .sort((a, b) => a - b);
  for (const n of problems) {
    const xml = parser().parseFromString(contents.xml.get(`Problem${n}.xml`)!, "application/xml");
    const sym = new Map<string, SymEntry>();
    const symEl = first(xml, "sym");
    if (symEl)
      for (const e of kids(symEl, "e")) {
        const name = symName(text(e, "n"));
        if (name) sym.set(name, { t: e.getAttribute("t") ?? "", f: e.getAttribute("f") ?? undefined, p: first(e, "p")?.textContent ?? undefined, v: fromTiChars(text(e, "v")).replace(/\r/g, "\n"), x: first(e, "x")?.textContent ?? undefined });
      }
    const st = statements(sym);
    skipped += st.skipped;
    if (st.run.length) pendingSym[String(n)] = st.run;
    const root = xml.documentElement;
    // Rename (in the page sorter) names a problem; unnamed is "".
    const name = root.getAttribute("pbname")?.trim();
    if (name) problemNames[String(n)] = name;
    // What no page reads is kept to be written back: the handheld's own working (stat.stat, ownWorking), a system of differential equations (de1), and anything the problem holds besides its variables and
    // pages (a Vernier DataQuest page's <controller>: without it TI won't open the file).
    const xmlOf = (el: Element) => new XMLSerializer().serializeToString(el).replaceAll(' xmlns="urn:TI.Problem"', "");
    const keptSym = symEl ? kids(symEl, "e").filter((e) => ownWorking(text(e, "n"), e.getAttribute("f") ?? undefined) || isSystem(e.getAttribute("f"))).map(xmlOf).join("") : "";
    const extra = Array.from(root.children).filter((k) => k.localName !== "sym" && k.localName !== "card").map(xmlOf).join("");
    // Each other variable's flags and colour, where TI set them: a library's LibPriv strings and
    // matrices keep their access, a graphed function its colour (the statements carry neither).
    const attrs: Record<string, [number, number]> = {};
    if (symEl)
      for (const e of kids(symEl, "e")) {
        const at: [number, number] = [Number(e.getAttribute("f")) || 0, Number(e.getAttribute("c")) || 0];
        const name = symName(text(e, "n"));
        if (name && !ownWorking(name, e.getAttribute("f") ?? undefined) && !isSystem(e.getAttribute("f")) && (at[0] || at[1])) attrs[name] = at;
      }
    const hasAttrs = Object.keys(attrs).length > 0;
    // The arbitrary constants the variables hold in TI's own characters (a library's deSolve results), to write back the same.
    const consts = symEl ? tiConstants(kids(symEl, "e").map((e) => text(e, "v")).join("\n")) : [];
    // What says stat.stat is still the results' own: stat.results as it came.
    const results = Object.fromEntries([...sym].flatMap(([name, e]) => { const g = /^(.*\.)results$/.exec(name)?.[1]; return g && sym.has(`${g}stat`) ? [[g, toSymChars(e.v)]] : []; }));
    if (keptSym || extra || hasAttrs || consts.length)
      tnsProblems[String(n)] = { ...(keptSym ? { sym: keptSym } : {}), ...(Object.keys(results).length ? { results } : {}), ...(extra ? { extra } : {}), ...(hasAttrs ? { attrs } : {}), ...(consts.length ? { consts } : {}) };
    // Each card's own text, for the pages that keep it (matched by position, so only when the counts agree).
    const cardEls = kids(root, "card");
    const cardTexts = rawCards(contents.xml.get(`Problem${n}.xml`)!);
    if (cardTexts.length === cardEls.length) cardEls.forEach((c, i) => RAW_CARDS.set(c, cardTexts[i]!));
    for (const c of cardEls) {
      if (text(c, "isDummyCard") === "1") continue;
      const apps = kids(c, "wdgt");
      if (apps.length < 2) {
        pages.push(card(c, n, contents.files, sym, lost, degree, geo));
        continue;
      }
      // A page with several apps (Page Layout): each is a page of its own, grouped as the
      // card lays them out. Each keeps a card of just its own app, so export doesn't repeat them.
      const here = apps.map((w) => {
        const single = c.cloneNode(false) as Element;
        for (const k of Array.from(c.children)) if (k.localName !== "wdgt") single.appendChild(k.cloneNode(true));
        single.appendChild(w.cloneNode(true));
        for (const [a, v] of [["clay", "0"], ["h1", "10000"], ["h2", "10000"], ["w1", "10000"], ["w2", "10000"]]) single.setAttribute(a!, v!);
        return card(single, n, contents.files, sym, lost, degree, geo);
      });
      pages.push(...here);
      const group = layoutGroup((a) => c.getAttribute(a), here.map((p) => p.id));
      groups.push(group);
      // A Geometry page's view is its region's, not the whole screen's.
      for (const p of here) if (p.kind === "geometry" && p.view) p.view = regionView(p.view, geometryRegion([group], p.id));
      // Nor is the edge round a picture, nor the shape of a Data & Statistics page's.
      for (const p of here) if ((p.kind === "geometry" || p.kind === "graphs") && p.image) p.image = { src: p.image.src, ...seenBox(cardBox(p.image), geometryRegion([group], p.id)) };
        else if (p.kind === "datastats" && p.image) {
          const r = geometryRegion([group], p.id);
          const { src, aspect, ...at } = p.image;
          p.image = onPlot({ src, ...seenBox(cardBox({ ...at, h: (at.w * aspect) / pageShape() }), r) }, r);
        }
    }
    // A named column whose list TI left out of <sym> (a long one): defined from the column's cells.
    const fromColumns = pages.flatMap((p) =>
      p.kind === "lists" && p.problem === n ? p.cols.filter((c) => c.name && !sym.get(c.name)?.v.trim()).map((c) => `${c.name}:=${columnList(c)}`) : [],
    );
    if (fromColumns.length) pendingSym[String(n)] = [...(pendingSym[String(n)] ?? []), ...fromColumns];
  }
  if (!pages.length) pages.push(newPage("calculator"));
  // A typed number shows in the document's mode (1/2 as 0.5 in Approximate), as the handheld shows it.
  for (const p of pages) if (p.kind === "lists") p.cols = shownInMode(p.cols, settings, p.colModes);
  const pageSettings = pageGgSettings(contents.xml.get("Document.xml"));
  if (Object.keys(pageSettings).length) for (const p of pages) if (p.kind === "graphs" || p.kind === "geometry") p.gsettings = { ...p.gsettings, ...pageSettings };
  // The entries no page reads (pictures, compiled Python modules), kept for export.
  // A program's .py is the page's text, unless the editor's text was never stored (its .pyt): then the
  // stored .py differs from what the page shows, and stays to be written back as it came.
  const read = new Set(pages.flatMap((p) => (p.kind === "python" && !contents.files.has(`${p.file}t`) ? [p.file] : [])));
  const tnsFiles = Object.fromEntries([...contents.files].filter(([name]) => !read.has(name)).map(([name, bytes]) => [name, toBase64(bytes)]));
  return {
    doc: {
      title,
      pages,
      active: 0,
      ...(Object.keys(pendingSym).length ? { pendingSym } : {}),
      ...(groups.length ? { groups } : {}),
      ...(Object.keys(problemNames).length ? { problemNames } : {}),
      ...(Object.keys(tnsFiles).length ? { tnsFiles } : {}),
      ...(Object.keys(tnsProblems).length ? { tnsProblems } : {}),
      ...(contents.xml.has("Document.xml") ? { tnsDocument: contents.xml.get("Document.xml") } : {}),
    },
    skipped,
    lostObjects: lost.n,
    unshown: lost.unshown,
    settings,
  };
}

