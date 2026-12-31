// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A document to .tns, mirroring import.ts. The XML follows the structure of real
 * documents, and each kind of page was checked on a real CX II CAS, both ways.
 *   Calculator → TI.Scratchpad rows (typed input, shown result)
 *   Lists      → tabulator columns (name, cells as typed, values)
 *   Python     → TI.PythonEditor + the .py file; Shell → TI.PythonShell
 *   Program Editor → TI.ProgramEditor: the name, its type, its text as last stored, and
 *     the editor's text (r2dtotree, a line a leaf) as it is, stored or not
 *   The problem's functions and programs (Define …=Func/Prgm) → its variables
 *   Apps laid out together (Page Layout 2–8) → one card holding them all, in region order
 *   Problem names → each problem's pbname; Document Settings → Document.xml
 *   Notes → TI.Notepad (r2dtotree): the original card while unedited, else written afresh
 *   Unsupported pages, and imported Graphs and Geometry pages while unedited → their original card XML
 *   Graphs made here, or imported and edited → TI.GeoGrapher (geographer-write.ts): the window,
 *     axes and grid, functions, relations, parametric and polar curves, scatter plots, what's drawn
 *     on it, 3D Graphing's surfaces and view (graph3d.ts), texts and sliders; its curves also go
 *     into the problem's variables (f1, rel1, x1/y1, r1, z1, xp1/yp1/zp1)
 *   Geometry made here, or imported and edited → TI.GeoGrapher (geometry-write.ts): each object as
 *     the handheld's own tool builds it, on its parents, so dragging a free point on the handheld
 *     moves what's built on it; names, Attributes, measurements, Calculate, texts, the analytic
 *     window and the view
 */
import { definedFunctions } from "../engine/client";
import { DEFAULT_SETTINGS, type Settings } from "../engine/evaluate";
import { problemOf, withPlanes, type CasDocument, type GeometryPage, type GraphsPage, type Page, type DataStatsPage } from "../state/document";
import { buildTns } from "./encode";
import { fromBase64 } from "./decode";
import { pageShape, pictureXml, tiBmp, unpng } from "./picture";
import { readDefinition, splitArgs, type Definition } from "../engine/program";
import { accessFlags, blockText, definedVars, fromSymChars, sameValue, symType, tiName, toSymChars, typedLines, type SymVar } from "./sym";
import { tiLine, tiText, tiTree } from "./program-text";
import { notesCardFields } from "../notes/tns";
import { graphsCard, graphsSym, graphsUnwritten, otherSystems, sequenceSym, tiExpression, type UnwrittenKind } from "./geographer-write";
import { geometryCard, geometryRegion, geometrySym, geometryUnwritten, isAngle } from "./geometry-write";
import { dataGrapherCard, type DataLists } from "./datagrapher";
import { evalNumber } from "../geometry/numeric";
import { parseValues } from "../data/plot";
import { onPage, pngPictures } from "../data/image";
import { settingsFields } from "../state/doc-settings";
import { columnList, degreeIn, GG_NAMES, GG_NEW, GG_TAGS, ggSettings, SETTING_TAGS, textHash, TI_WIDTH_CQW, type GgSettings } from "./import";
import { DEFAULT_WIDTH } from "../lists/sheet";
import { readTiColour, tiColourXml } from "./lists-colour";
import { LAYOUTS } from "../state/layout";
import { toTiChars, toTiText, withTiConstants } from "./ti-text";
import { astToRow, chars, rowToLinear, type Row } from "../math/tree";
import { parse } from "../math/ast";
import { WARNINGS, type WarningCode } from "../engine/warnings";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const DECL = '<?xml version="1.0" encoding="UTF-8" ?>';
const CARD = '<card clay="0" h1="10000" h2="10000" w1="10000" w2="10000"><isDummyCard>0</isDummyCard><flag>0</flag>';

/**
 * A Page Layout's card: clay is the layout's number less one; h1/h2 are the
 * first region's height in each column and w1/w2 its width in each row, in
 * ten-thousandths, the first divider's place in w1 and w2 (or h1 and h2 for
 * layouts split across first), as checked on a real CX II CAS. A layout whose
 * regions aren't all filled (an empty one, or an app that can't be written)
 * becomes the plain layout for the apps there are.
 */
function layoutCard(layout: number, apps: number, split = 0.5): string {
  const regions = LAYOUTS[layout]?.regions ?? 0;
  if (regions !== apps) layout = apps === 2 ? (LAYOUTS[layout]?.dir === "rows" ? 3 : 2) : apps === 3 ? 4 : 8;
  const s = Math.round(Math.min(0.95, Math.max(0.05, split)) * 10000);
  const full = 10000;
  const half = 5000;
  const [h1, h2, w1, w2] = (
    {
      2: [full, full, s, s],
      3: [s, s, full, full],
      4: [s, s, full, half],
      5: [s, s, half, full],
      6: [half, full, s, s],
      7: [full, half, s, s],
    } as Record<number, number[]>
  )[layout] ?? [half, half, s, s];
  return `<card clay="${layout - 1}" h1="${h1}" h2="${h2}" w1="${w1}" w2="${w2}"><isDummyCard>0</isDummyCard><flag>0</flag>`;
}

/** Document Settings as TI writes them (import.ts reads them back): each field's value as its place in the dialog's list, from 1. */
function settingsXml(settings: Settings, theirs?: string): string {
  const fields = settingsFields(settings);
  const defaults = settingsFields(DEFAULT_SETTINGS);
  const at = (i: number) => {
    // An opened file's own number while it still reads as this setting: one Axiom reads as the
    // default (cplxf 4, from older software) goes back as the file had it, not renumbered.
    const n = Number(new RegExp(`<${SETTING_TAGS[i]}>\\s*(\\d+)\\s*</${SETTING_TAGS[i]}>`).exec(theirs ?? "")?.[1]);
    if (n > 0 && (defaults[i]!.options?.[n - 1] ?? defaults[i]!.value) === fields[i]!.value) return n;
    return Math.max(0, fields[i]!.options?.indexOf(fields[i]!.value ?? "") ?? 0) + 1;
  };
  // The order TI writes them in.
  const order = [2, 0, 1, 4, 3, 8, 5, 6, 7];
  return order.map((i) => `<${SETTING_TAGS[i]}>${at(i)}</${SETTING_TAGS[i]}>`).join("");
}

/**
 * The Graphs & Geometry Settings to write, and how many pages have others. A page has its own here; the
 * handheld keeps one set for the document (checked on a real CX II CAS), so each setting is the one most
 * of the pages it shows on have, the file's own if that's as many.
 */
function pagesSettings(doc: CasDocument, settings: Settings): { gg: GgSettings; others: number } {
  const theirs = ggSettings(doc.tnsDocument);
  const gg = { ...theirs };
  const others = new Set<number>();
  const pages = doc.pages.filter((p) => p.kind === "graphs" || p.kind === "geometry");
  for (const k of Object.keys(gg) as (keyof GgSettings)[]) {
    const of = (p: (typeof pages)[number]) => {
      const name = p.gsettings?.[k]?.replace(/^Float(\d)/, "Float $1");
      const at = name === undefined ? -1 : (GG_NAMES[k] as readonly string[]).indexOf(name);
      return at < 0 ? theirs[k] : at;
    };
    const shows = (p: (typeof pages)[number]) => {
      if (p.kind === "graphs") return k !== "geoAngle";
      if (k === "digits") return p.objects.some((o) => o.kind === "measure" || o.kind === "calc" || o.kind === "coords");
      return k === "geoAngle" ? p.objects.some((o) => isAngle(o) || o.kind === "calc") : Boolean(p.unit && p.analytic) || p.objects.some((o) => o.kind === "coords");
    };
    const shown = pages.filter(shows);
    const votes = new Map([[theirs[k], 0]]);
    for (const p of shown.length ? shown : pages) votes.set(of(p), (votes.get(of(p)) ?? 0) + 1);
    gg[k] = [...votes].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    for (const p of shown) if (of(p) !== gg[k]) others.add(p.id);
  }
  return { gg, others: others.size };
}

/**
 * Document.xml. An opened file's own settings that Axiom doesn't have (a
 * read-only lock, Graphs & Geometry's Grid …) and its rights (author,
 * licence) stay as they came; the Document Settings and Graphs & Geometry's
 * digits and angles (gg) are this document's.
 */
function documentXml(problems: number, settings: Settings, gg: GgSettings, original?: string): string {
  const d = new Date();
  let block = `<assessmentMode>0</assessmentMode><lastview>1</lastview><readOnlyMode>0</readOnlyMode><lang>en</lang><dfmt>0</dfmt><tfmt>0</tfmt><curr>0</curr>${settingsXml(settings)}`;
  const theirs = original ? /<settings>([\s\S]*?)<\/settings>/.exec(original)?.[1] : undefined;
  if (theirs !== undefined) {
    // Ours go where the file had its first one.
    const tag = new RegExp(`<(${SETTING_TAGS.join("|")})>[^<]*</\\1>`, "g");
    const at = theirs.search(tag);
    const rest = theirs.replace(tag, "");
    const cut = at < 0 ? rest.length : at;
    block = rest.slice(0, cut) + settingsXml(settings, theirs) + rest.slice(cut);
  }
  for (const k of Object.keys(gg) as (keyof GgSettings)[]) {
    const tag = new RegExp(`(<${GG_TAGS[k]}>)[^<]*(?=</)`);
    if (tag.test(block)) block = block.replace(tag, `$1${gg[k]}`);
    // A file with none takes the handheld's own, which its last document may have changed (checked on a real CX II CAS).
    else if (!original || gg[k] !== GG_NEW[k]) block += `<${GG_TAGS[k]}>${gg[k]}</${GG_TAGS[k]}>`;
  }
  const rights = (original && /<rights>[\s\S]*?<\/rights>|<rights\/>/.exec(original)?.[0]) || "<rights></rights>";
  // The file's own imgsize (its pictures' size, as TI counts it), kept as it came.
  const imgsize = (original && /<imgsize>\s*(\d+)\s*<\/imgsize>/.exec(original)?.[1]) || "0";
  return (
    `${DECL}<doc ver="1.0"><properties><product>28</product><platform>1</platform><swver>5.3.0.564 CAS </swver>` +
    `<date>${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}</date></properties><settings>${block}</settings>` +
    `<cardIntendedData><cardIntendedWidth>320</cardIntendedWidth>` +
    `<cardIntendedHeight>217</cardIntendedHeight><cardIntendedDensity>125.000000</cardIntendedDensity></cardIntendedData>` +
    `${rights}<nps>${problems}</nps><imgsize>${imgsize}</imgsize></doc>`
  );
}

/**
 * The handheld's number for each ⚠ message (its warning codes), in <sp:warn2>
 * as {10007}; the message itself is the handheld's own. Checked on a real CX II CAS.
 */
const WARNING_CODES: Record<WarningCode, number> = {
  accuracy: 10003,
  moreSolutions: 10007,
  widerDomain: 10009,
  freeParameter: 10021,
  identityMatrix: 10023,
  conditionIgnored: 10026,
};

/** The code for a history entry's warning, found by its text (an entry keeps the message, not the code). */
function warningCode(text: string[] | undefined): number | undefined {
  if (!text?.length) return undefined;
  const at = (Object.keys(WARNINGS) as WarningCode[]).find((k) => WARNINGS[k].join("\n") === text.join("\n"));
  return at && WARNING_CODES[at];
}

/**
 * A Calculator page as TI's TI.Scratchpad: a row per history entry, its entry
 * and answer in TI's characters (ti-text.ts), and the settings it was worked
 * out in (ang: 1 radian, 2 degree, 3 gradian; cplx: 1 real, 2 rectangular,
 * 3 polar; comp: 1 auto, 2 exact, 3 approximate, as ctrl+enter writes it).
 * TI writes no full-precision answer for Done or an error. A row read from a
 * file goes back as it came (HistoryEntry.tns); the document's settings are
 * only for the entries made here.
 */
function calculatorCard(p: Extract<Page, { kind: "calculator" }>, settings: Settings): string {
  const ang = settings.angle === "deg" ? 2 : settings.angle === "grad" ? 3 : 1;
  const cplx = settings.complex === "rect" ? 2 : settings.complex === "polar" ? 3 : 1;
  const comp = settings.mode === "exact" ? 2 : settings.mode === "approx" ? 3 : 1;
  const rows = p.history
    .map((h) => {
      // A row read from a file goes back as the file wrote it: its own mode, its text as typed, a program's output.
      if (h.tns) return `<sp:erow>${h.tns}</sp:erow>`;
      const entry = esc(toTiText(h.inputText));
      const answer = (t: string) => esc(toTiText(vectorAngles(t), { input: h.inputText }));
      const code = warningCode(h.warning);
      // An error goes where the answer does, in quotes, with no full-precision answer (as TI writes one).
      const shown = h.error ? esc(`"${h.error}"`) : answer(h.outputText);
      const full = h.error || h.outputText === "Done" ? "" : `<sp:full>${answer(h.ansText ?? h.outputText)}</sp:full>`;
      const output = h.display?.length ? `<sp:intr>${esc(programOutputTree(h.display, h.inputText))}</sp:intr><sp:left>0</sp:left>` : "";
      return (
        `<sp:erow><sp:entr>${entry}</sp:entr><sp:exct>${entry}</sp:exct>${output}<sp:rslt><sp:warn2>{${code ?? ""}}</sp:warn2>` +
        `<sp:disp>${shown}</sp:disp>${full}</sp:rslt><sp:ctxt ang="${ang}" cplx="${cplx}" comp="${comp}"/></sp:erow>`
      );
    })
    .join("");
  // mFlags 1024, as TI writes a Calculator page of its own (a file's page keeps its own).
  return `${CARD}<wdgt xmlns:sp="urn:TI.Scratchpad" type="TI.Scratchpad" ver="1.0"><sp:mFlags>${esc(p.tns?.mFlags ?? "1024")}</sp:mFlags><sp:value>0</sp:value>${entryLine(p)}${rows}</wdgt></card>`;
}

/**
 * A polar vector as TI writes it: the angle an element of its own after the
 * length ([√(2)∠π/4] as [√(2),∠π/4], checked on a real CX II CAS), for each
 * ∠ directly inside a vector's brackets (a complex number in polar form sits
 * in brackets of its own, (1∠2), and stays as it is).
 */
export function vectorAngles(t: string): string {
  let out = "";
  const open: string[] = [];
  let quoted = false;
  for (const c of t) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && "([{".includes(c)) open.push(c);
    else if (!quoted && ")]}".includes(c)) open.pop();
    else if (!quoted && c === "∠" && open.at(-1) === "[" && !/[,[]\s*$/.test(out)) out += ",";
    out += c;
  }
  return out;
}

/** The rich text TI keeps a program's output in, as its formatManager starts it. */
const TEXT_FORMAT =
  '<formatManager tableSize="1" capacity="10"><formatEntry entryIndex="0" entryID="0" entryRefCnt="2" tc="1" fc="268435199" fs="11" fst="0" cc="0" fest="0" feun="0" fesub="0" fesup="0" fn0="TI-Nspire"></formatEntry></formatManager>';

/**
 * A program's output (a history entry's display lines) as TI's <sp:intr>: an
 * r2dtotree with a paragraph per line, its text as words and its maths as a
 * box between empty words, as TI writes Disp "big",s (checked on a real CX II CAS).
 */
export function programOutputTree(lines: string[][], input: string): string {
  const word = (t: string) => {
    const ti = toTiText(`"${t}"`).slice(1, -1);
    return ti ? `<leaf name="1word" np="1" id0="0" pp0="${[...ti].length}">${esc(ti)}</leaf>` : '<leaf name="1word" np="1" id0="0" pp0="0"/>';
  };
  const part = (p: string) => {
    if (p.startsWith('"')) {
      try {
        return word(String(JSON.parse(p)));
      } catch {
        return word(p);
      }
    }
    let row: Row;
    try {
      row = astToRow(parse(p));
    } catch {
      row = chars(p);
    }
    const box = entryTree(row).replace('<node name="0el" id0="0">', '<node name="0el" flags="16" id0="0">');
    return `${word("")}${box}${word("")}`;
  };
  // Items of one Disp are a thin space apart, as TI writes them: after a word, or a word of its own after maths.
  const spaced = (l: string[]) =>
    l.map((p, i) => (i === l.length - 1 ? part(p) : p.startsWith('"') ? part(`${p.slice(0, -1)}\u2009"`) : part(p) + word("\u2009"))).join("");
  const paras = lines.map((l) => `<node name="1para"><node name="1rtline">${l.length ? spaced(l) : word("")}</node></node>`);
  return `<r2dtotree version="1">${TEXT_FORMAT}<node name="1doc">${paras.join("")}</node></r2dtotree>`;
}

/**
 * The entry line as it was left, typed but not entered, as TI's <sp:auth>: an
 * r2dtotree (written escaped, as TI keeps it), its text in leaves and the caret
 * at its end. Fractions and powers are TI's own nodes (0fraction, 0power), so
 * they open stacked and raised as typed; any other template goes as its linear
 * text, which TI takes and works out (checked on a real CX II CAS: 5/6+2^3
 * opens stacked and raised and enter gives 53/6; 2^(10+7) as linear text opens
 * as it is and gives 131072). An empty line writes nothing: TI opens the page
 * with an empty entry line then.
 */
function entryLine(p: Extract<Page, { kind: "calculator" }>): string {
  // Older documents and pages made by hand may have no entry line at all.
  const row = p.edit?.row ?? [];
  // A file's entry line left as it came goes back as the file wrote it.
  if (p.tns?.auth !== undefined && rowToLinear(row) === p.tns.typed) return `<sp:auth>${esc(p.tns.auth)}</sp:auth>`;
  if (!rowToLinear(row).trim()) return "";
  const fmt =
    '<formatManager tableSize="1" capacity="10"><formatEntry entryIndex="0" entryID="0" entryRefCnt="3" tc="1" fc="268435199" fs="11" fst="0" cc="0" fest="0" feun="0" fesub="0" fesup="0" fn0="TI-Nspire"></formatEntry></formatManager>';
  return `<sp:auth>${esc(`<r2dtotree version="1">${fmt}${entryTree(row, true)}</r2dtotree>`)}</sp:auth>`;
}

/** One row of the entry line as TI's 0el node: leaves of text either side of each fraction or power node, the caret at the end of the outermost. */
export function entryTree(row: Row, caret = false): string {
  const leaf = (t: string, last: boolean) => {
    const ti = toTiText(t);
    const cur = last && caret ? '<cursor index="0"/>' : "";
    return ti || cur ? `<leaf name="0text" np="1" id0="0" pp0="${[...ti].length}">${esc(ti)}${cur}</leaf>` : '<leaf name="0text" np="1" id0="0" pp0="0"/>';
  };
  let out = "";
  let text = "";
  for (const n of row) {
    if (n.t !== "frac" && n.t !== "sup") {
      text += rowToLinear([n]);
      continue;
    }
    out += leaf(text, false);
    text = "";
    out +=
      n.t === "frac"
        ? `<node name="0fraction" id0="0">((${entryTree(n.num)})/(${entryTree(n.den)}))</node>`
        : `<node name="0power" id0="0">^(${entryTree(n.exp)})</node>`;
  }
  return `<node name="0el" id0="0">${out}${leaf(text, true)}</node>`;
}

const guid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();

/** A cell's value as TI keeps it: a cell in error is the text "#ERR", as TI writes one. */
const cellData = (v: string) => (v === "Error" ? '"#ERR"' : toTiChars(v));

/**
 * A Lists page's colours as TI's <tb:color> (tns/lists-colour.ts), which the handheld writes even
 * with nothing coloured. A page kept from before Axiom read colours holds the file's whole block.
 */
function listsColour(p: Extract<Page, { kind: "lists" }>): string {
  const legacy = p.tiColor && /^<(?:\w+:)?color\b/.test(p.tiColor) ? readTiColour(p.tiColor) : null;
  const own = p.styles || p.colStyles || p.rowStyles;
  return tiColourXml(legacy && !own ? legacy : p, legacy ? legacy.extra : p.tiColor);
}

function listsCard(p: Extract<Page, { kind: "lists" }>): string {
  const cols = p.cols
    .map((c, ci) => {
      const n = Math.max(c.cells.length, c.values?.length ?? 0);
      // A Data Capture column (from a .tns) goes back as one while no column formula has replaced it.
      const capture = !c.formula && c.capture ? c.capture : "";
      const cells = Array.from({ length: n }, (_, i) => {
        // A column formula's cells hold what it worked out, as =value (checked on a real CX II CAS), and so do a capture's.
        const typed = c.formula ? "" : toTiChars(c.cells[i] ?? "");
        // A typed cell's data is what was typed (the handheld shows a number in the document's mode, 1/2 as 0.5, but keeps 1/2).
        const value = typed && !typed.startsWith("=") && !capture ? typed : cellData(c.values?.[i] || typed);
        const formula = c.formula || capture ? (value ? `=${value}` : "") : typed || value;
        return formula ? `<tb:cell><tb:rowId>${i + 1}</tb:rowId><tb:formula>${esc(formula)}</tb:formula><tb:data>${esc(value)}</tb:data></tb:cell>` : "";
      }).join("");
      // TI's widths are pixels of its 320-wide screen (70 the standard).
      const px = Math.round((p.widths?.[ci] ?? DEFAULT_WIDTH) / TI_WIDTH_CQW);
      // The second width as the file had it (TI's computer software writes it 2 px narrower), while the width is the file's.
      const other = c.tiWidth?.[0] === px && Number.isInteger(c.tiWidth[1]) && c.tiWidth[1] > 0 ? c.tiWidth[1] : px;
      const formula = c.formula || capture;
      return (
        `<tb:column type="${c.formula ? "formula-column" : capture ? "capture column" : "cell-column"}">${c.name ? `<tb:globalName>${esc(c.name)}</tb:globalName>` : ""}` +
        `<tb:columnWidthNative>${px}</tb:columnWidthNative><tb:columnWidth>${other}</tb:columnWidth><tb:columnFlags>0</tb:columnFlags>` +
        `${formula ? `<tb:formula>${esc(formula.replace(/^=*/, "="))}</tb:formula>` : ""}<tb:cells>${cells}</tb:cells></tb:column>`
      );
    })
    .join("");
  return (
    `${CARD}<wdgt xmlns:tb="urn:tabulator" type="tabulator" ver="1.0"><tb:mFlags>1024</tb:mFlags><tb:value>2</tb:value><tb:cry>0</tb:cry>` +
    `<tb:legal>none</tb:legal><tb:schk>false</tb:schk><tb:guid>${p.tiGuid && /^[0-9A-F]{32}$/i.test(p.tiGuid) ? p.tiGuid : guid()}</tb:guid><tb:showingLnS>1</tb:showingLnS>` +
    // The cells', columns' and rows' colours after the table, as TI writes them.
    `<tb:table><tb:rowHeights></tb:rowHeights><tb:columns>${cols}</tb:columns></tb:table>${listsColour(p)}</wdgt></card>`
  );
}

/**
 * A Program Editor's text as last stored, as the handheld writes it: the
 * Define line, then the block's lines joined by a carriage return and ":"
 * (written &#13; so the XML keeps it), each in the handheld's own form
 * (program-text.ts: x^(2), ((a)/(b)), −b), comments and indents as typed.
 * Written any other way, the handheld takes the program for another one and
 * opens it renamed (roots1; checked on a real CX II CAS).
 */
function lastStored(d: Definition, source: string): string {
  const lines = typedLines(source) ?? d.lines;
  const block = [d.kind, ...lines.map((l) => tiText(tiLine(l))), `End${d.kind}`].join("\r:");
  return `Define ${d.access ? `${d.access} ` : ""}${esc(d.name)}(${esc(d.params.join(","))})=\n${esc(block).replace(/\r/g, "&#13;")}`;
}

/**
 * The editor's text as TI's r2dtotree: the Define line (read-only, the name in
 * bold, the parameters between its brackets), then the block's body a line
 * per node, as the handheld lays it out (program-text.ts: its powers,
 * fractions and square roots as templates, a comment as a node of its own).
 * The block's first and last lines aren't text there: the block node stands
 * for them.
 */
function editorTree(source: string): string {
  const lines = source.split("\n");
  const head = /^\s*Define\s+(?:(LibPub|LibPriv)\s+)?([^\s(]+)\s*\(([^)]*)\)/i.exec(toTiChars(lines[0] ?? ""));
  const def = `Define${head?.[1] ? ` ${head[1]}` : ""}`;
  const name = head?.[2] ?? "program";
  const kind = /^\s*Func\s*$/i.test(lines[1] ?? "") ? "func" : "prgm";
  const end = lines.map((l) => l.trim()).lastIndexOf(`End${kind === "func" ? "Func" : "Prgm"}`);
  const body = lines.slice(2, end > 1 ? end : lines.length);
  const len = (s: string) => [...s].length;
  const leaf = (s: string) => (s ? `<leaf name="0text" np="1" id0="0" pp0="${len(s)}">${esc(s)}</leaf>` : '<leaf name="0text" np="1" id0="0" pp0="0"/>');
  const hidden = '<leaf name="0text" hide="1" np="1" id0="0" pp0="0"/>';
  const entry = (i: number, style: number, refs: number) =>
    `<formatEntry entryIndex="${i}" entryID="${i}" entryRefCnt="${refs}" tc="0" fc="268435199" fs="11" fst="${style}" cc="0" fest="0" feun="0" fesub="0" fesup="0" fn0="TI-Nspire"></formatEntry>`;
  const rows = (body.length ? body : [""]).map((l) => tiTree(tiLine(l))).join("");
  const defLine =
    `<node name="0el" id0="0"><leaf name="0text" readonly="1" np="2" id0="0" pp0="${len(def)}" id1="1" pp1="${len(def) + 1 + len(name)}">${esc(`${def} ${name}`)}</leaf>` +
    `<leaf name="0paren" id0="0" readonly="1" data="0">(</leaf>${leaf(head?.[3] ?? "")}<leaf name="0paren" id0="0" readonly="1" data="2147483648">)</leaf>` +
    `<leaf name="0text" readonly="1" np="1" id0="0" pp0="1">=</leaf></node>`;
  return (
    `<r2dtotree version="1"><formatManager tableSize="3" capacity="10">${entry(0, 0, body.length + 8)}${entry(1, 1, 1)}${entry(2, 2, 0)}</formatManager>` +
    `<node name="0el" id0="0">${hidden}<node name="0mlstatement">${defLine}\\:<node name="0el" id0="0">${hidden}<node name="0${kind}" readonly="1">${rows}</node>${hidden}</node></node>${hidden}</node></r2dtotree>`
  );
}

/** A Program Editor page as TI's TI.ProgramEditor card: its name, type, the text as last stored, and the editor's text. */
function programCard(p: Extract<Page, { kind: "program" }>): string {
  let def: Definition | null = null;
  try {
    def = readDefinition(p.stored ?? p.source);
  } catch {
    // Not a definition that reads (it was never stored): written as an empty block of its name.
  }
  const kind = def?.kind ?? (/^\s*Func\s*$/im.test(p.source) ? "Func" : "Prgm");
  const access = def?.access ? `${def.access} ` : "";
  const last = def ? lastStored(def, p.stored ?? p.source) : "";
  return (
    `${CARD}<wdgt xmlns:pe="urn:TI.ProgramEditor" type="TI.ProgramEditor" ver="1.0"><pe:data><pe:dirty>${p.stored === p.source ? 0 : 1}</pe:dirty>` +
    // A library program's access, as the handheld writes it beside the Define line's own.
    (access ? `<pe:visibility>${access}</pe:visibility>` : "") +
    `<pe:name>${esc(def?.name ?? p.name)}</pe:name><pe:type>${kind}</pe:type><pe:laststoredexpr>${last}</pe:laststoredexpr>` +
    `<pe:editor>${esc(editorTree(p.source))}</pe:editor></pe:data>` +
    `<pe:mFlags>1024</pe:mFlags><pe:value>6</pe:value></wdgt></card>`
  );
}

/** One <sym> entry; a block's carriage returns written &#13; so the XML keeps them. */
const symEntry = (name: string, v: SymVar) =>
  `<e t="${v.t}" f="${v.f ?? 0}" c="${v.c ?? 0}"><n>${esc(tiName(name))}</n>${v.params === undefined ? "" : `<p>${esc(v.params)}</p>`}<v>${esc(v.value).replace(/\r/g, "&#13;")}</v>${v.x === undefined ? "" : `<x>${esc(v.x)}</x>`}</e>`;

/**
 * The file's own <sym> entries kept to go back (CasDocument.tnsProblems), without those now written
 * afresh (a sequence's u1.initialterms), and without its system of differential equations (de1, and
 * its solutions de1.x_01 …) once that's written afresh or no page has it any more. The
 * function a set of statistics results has of its own (stat.stat) goes back while stat.results is what it came with (results).
 */
const keptEntries = (kept: string, results: Record<string, string>, written: string, pages: Page[]) => {
  const system = !written.includes("<n>de1</n>") && pages.some((p) => p.kind === "graphs" && (p.xml || p.des?.length));
  return kept.replace(/<e [^>]*><n>([^<]*)<\/n>[\s\S]*?<\/e>/g, (e, name: string) => {
    const was = results[/^(.*\.)stat$/.exec(name)?.[1] ?? ""];
    const now = was === undefined ? "" : /<v>([\s\S]*?)<\/v>/.exec(written.split(`<n>${name.slice(0, -4)}results</n>`)[1] ?? "")?.[1];
    return written.includes(`<n>${name}</n>`) || (!system && /^de1(\.|$)/.test(name)) || (was !== undefined && (now === undefined || !sameValue(now, esc(was)))) ? "" : e;
  });
};

/**
 * An imported variable's statement (import.ts's statements: a:=…, Define f(x)=…,
 * Define LibPub f(x)=Func…) back as its <sym> entry, or null for anything else.
 */
export function pendingVar(s: string): [string, SymVar] | null {
  let block: Definition | null = null;
  try {
    block = readDefinition(s);
  } catch {
    block = null;
  }
  // A function or program block goes back as it came (t 6 or 7, its lines joined TI's way, its library access kept).
  if (block) return [block.name, { t: block.kind === "Prgm" ? 7 : 6, f: accessFlags(block.access), params: block.params.join(","), value: blockText(block, s) }];
  const f = /^Define\s+(?:(LibPub|LibPriv)\s+)?([^\s(=]+)\(([^)]*)\)\s*=([\s\S]*)$/.exec(s);
  if (f) return [f[2]!, { t: 6, f: accessFlags(f[1] ?? ""), params: f[3]!, value: toSymChars(f[4]!) }];
  const a = /^([^\s(:=]+):=([\s\S]*)$/.exec(s);
  if (a) return [a[1]!, { t: symType(a[2]!), value: toSymChars(a[2]!) }];
  return null;
}

/**
 * One problem's variables as TI's <sym> entries: what the engine's definitions
 * leave (values, functions and programs), named list columns, graphed
 * functions, and imported variables never opened here. Each name once: a
 * column or a graph over the engine's copy of it, either over an imported one.
 */
function symXml(pages: Page[], pending: string[], definitions: string[] = [], attrs: Record<string, [number, number]> = {}, consts: string[] = [], degree?: number, geo?: number): string {
  const vars = definedVars(definitions);
  const fromPages = new Set<string>();
  for (const p of pages) {
    // A Program Editor page's stored text keeps the comments and indents the engine's copy has lost.
    if (p.kind === "program" && p.stored) {
      let def: Definition | null = null;
      try {
        def = readDefinition(p.stored);
      } catch {
        def = null;
      }
      const v = def && vars.get(def.name);
      if (def && v && v.value === blockText(def)) vars.set(def.name, { ...v, value: blockText(def, p.stored) });
    }
    if (p.kind === "lists")
      for (const c of p.cols)
        if (c.name) {
          fromPages.add(c.name);
          // The list as working the column out defines it: up to its last value, a gap, an error or a #UNDEF as undef.
          vars.set(c.name, { t: 1, value: columnList(c) });
        }
    // A Graphs page's curves are the problem's functions too (f1(x), rel1(x,y), x1(t) and y1(t), r1(θ)),
    // and its sliders' variables; a named column of the same name wins. A page kept as the file had it
    // adds none: the file's own variables are all it had, and an expression graphed without a name
    // (y=2*x, which Axiom calls f1) is no variable on the handheld (checked on a real CX II CAS).
    // Its sequences are always variables of the problem, and need how they're worked out beside them.
    // A system of differential equations a kept page shows is the file's own, with what Axiom doesn't hold of it.
    if (p.kind === "graphs")
      for (const f of p.xml ? sequenceSym(p) : graphsSym(p, degree, geo)) {
        if (fromPages.has(f.name) || (f.name === "de1" && pages.some((q) => q.kind === "graphs" && q.xml && q.des?.length))) continue;
        fromPages.add(f.name);
        const { name, ...v } = f;
        vars.set(name, v);
      }
    // A Geometry page's sliders' and stored values' variables too, for the same reason.
    if (p.kind === "geometry" && !p.xml)
      for (const s of geometrySym(p, geo, degree)) {
        if (fromPages.has(s.name)) continue;
        fromPages.add(s.name);
        vars.set(s.name, { t: 3, value: s.value });
      }
  }
  // Variables imported but never opened here are still TI statements: a:=… and Define f(x)=….
  for (const s of pending) {
    const v = pendingVar(s);
    if (v && !vars.has(v[0])) vars.set(v[0], v[1]);
  }
  // The flags and colour the file gave a variable: a library's LibPriv data keeps its access (a function's or
  // program's comes from its Define), a function its colour, unless Axiom has given it its own.
  for (const [name, v] of vars) {
    const at = Object.hasOwn(attrs, name) ? attrs[name] : undefined;
    if (!at) continue;
    const f = v.t === 6 || v.t === 7 ? v.f : v.f || at[0];
    const c = v.c || (v.t === 6 ? at[1] : 0);
    if (f !== v.f || c !== v.c) vars.set(name, { ...v, ...(f ? { f } : {}), ...(c ? { c } : {}) });
  }
  // The file's arbitrary constants (c5, n1) in TI's own characters again, as it wrote them.
  return `<sym>${[...vars].map(([name, v]) => symEntry(name, consts.length ? { ...v, value: withTiConstants(v.value, consts) } : v)).join("")}</sym>`;
}

/**
 * A problem's list as a Data & Statistics card needs it: whether it holds text
 * (categories, which the card marks on its axis) and its numbers (for the
 * window). From a Lists & Spreadsheet column of that name, else the engine's
 * list (typed on the Calculator, in Notes or by a program: vars, from
 * definedVars), else the list as it came in with the file.
 */
function problemList(doc: CasDocument, problem: number, name: string, vars: Map<string, SymVar>): string | undefined {
  for (const p of doc.pages)
    if (p.kind === "lists" && problemOf(p) === problem)
      for (const c of p.cols) if (c.name === name) return `{${(c.values?.length ? c.values : c.cells).filter((v) => v !== "").join(",")}}`;
  const own = vars.get(name);
  if (own) return own.t === 1 ? fromSymChars(own.value) : undefined;
  const def = (doc.pendingSym?.[String(problem)] ?? []).find((s) => s.startsWith(`${name}:=`));
  return def?.slice(name.length + 2);
}

function dataLists(doc: CasDocument, problem: number, vars: Map<string, SymVar>, angle: Settings["angle"]): DataLists {
  // Every name the problem already uses, so a plotted value's name (v1 …) takes none of them.
  const used = new Set([...vars.keys()].map((n) => n.toLowerCase()));
  const add = (text: string | undefined, re: RegExp) => { for (const m of (text ?? "").matchAll(re)) used.add(m[1]!.toLowerCase()); };
  for (const s of doc.pendingSym?.[String(problem)] ?? []) add(s, /^\s*([\w.]+)\s*(?:\(|:=)/g);
  add(doc.tnsProblems?.[String(problem)]?.sym, /<n>([^<]+)<\/n>/g);
  for (const p of doc.pages)
    if (problemOf(p) === problem) {
      if (p.kind === "lists") for (const c of p.cols) if (c.name) used.add(c.name.toLowerCase());
      if ("xml" in p && typeof p.xml === "string") add(p.xml, /(\w+)(?:\([^)]*\))?\s*:=/g);
    }
  return {
    fresh: (base: string) => {
      let k = 1;
      while (used.has(`${base}${k}`)) k++;
      used.add(`${base}${k}`);
      return `${base}${k}`;
    },
    categorical: (name: string) => /"/.test(problemList(doc, problem, name, vars) ?? ""),
    groups: (name: string) => parseValues((problemList(doc, problem, name, vars) ?? "").trim().replace(/^\{|\}$/g, "")).cats,
    numbers: (name: string) => {
      const v = problemList(doc, problem, name, vars);
      if (!v || /"/.test(v)) return undefined;
      // Exact values too: 1/3, √(2), π.
      const nums = splitArgs(v.trim().replace(/^\{|\}$/g, "")).map((t) => evalNumber(t, {}, angle));
      return nums.length && nums.every(Number.isFinite) ? nums : undefined;
    },
  };
}

/** The apps whose pages can be dropped, as the page names them. */
const APP_LABELS: Partial<Record<Page["kind"], string>> = {
  graphs: "Graphs",
  geometry: "Geometry",
  datastats: "Data & Statistics",
  notes: "Notes",
};

/**
 * dropped: how many pages couldn't be written; droppedKinds: their apps, once
 * each; unwritten: how many of each object on a written Graphs or Geometry page
 * the card can't carry as it is (geographer-write.ts's UnwrittenKind).
 */
export type ExportResult = { bytes: Uint8Array; dropped: number; droppedKinds: string[]; unwritten: Partial<Record<UnwrittenKind, number>> };
/** What an export (or several, added up) couldn't write, for droppedMessage. */
export type ExportLoss = Pick<ExportResult, "dropped" | "droppedKinds"> & { unwritten?: ExportResult["unwritten"] };

/** Each object's name, one and several. */
const UNWRITTEN_NAMES: Record<UnwrittenKind, [one: string, many: string]> = {
  de: ["a differential equation that doesn't start at the first one's x₀", "differential equations that don't start at the first one's x₀"],
  deMany: ["a differential equation past the eight the handheld solves together", "differential equations past the eight the handheld solves together"],
  // Said in words of its own (droppedMessage).
  deAxes: ["", ""],
  system: ["a differential equation of a second Graphs page", "differential equations of a second Graphs page"],
  sequence: ["a recursive sequence starting before n=0", "recursive sequences starting before n=0"],
  customPlot: ["a custom plot of a sequence that isn't in the file", "custom plots of sequences that aren't in the file"],
  surface: ["a 3D graph with a condition or a function 3D Graphing doesn't take", "3D graphs with conditions or functions 3D Graphing doesn't take"],
  coords: ["an object's coordinates or equation", "objects' coordinates and equations"],
  locusImage: ["an image of a locus in something that moves with it", "images of loci in things that move with them"],
  pointon: ["a point on an image of a locus", "points on images of loci"],
  parabola: ["a parabola with a slanting directrix", "parabolas with slanting directrices"],
  arc: ["a circle arc", "circle arcs"],
  cond: ["a hidden object's condition", "hidden objects' conditions"],
  mark: ["a result Analyze Graph marked", "results Analyze Graph marked"],
  picture: ["a picture behind a page", "pictures behind pages"],
  settings: ["a page's own Graphs & Geometry Settings", "pages' own Graphs & Geometry Settings"],
};
/** Left out of the file altogether (the rest are written as they stand). */
const LEFT_OUT: UnwrittenKind[] = ["de", "deMany", "system", "sequence", "customPlot", "coords", "mark", "picture"];

/** "a, b and c". */
const listed = (items: string[]) => (items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * How many objects an export left out of the file (pages aside): a write-back that would lose them is
 * refused, as for a page. Not for what Analyze Graph marked, which takes a menu pick to find again:
 * a document is still saved to its file after finding a zero, with a word about it (droppedMessage).
 */
export function leftOut(r: ExportLoss): number {
  return LEFT_OUT.reduce((n, k) => n + (k === "mark" ? 0 : (r.unwritten?.[k] ?? 0)), 0);
}

/**
 * The warning for what an export couldn't write, or null when it wrote
 * everything: pages left out, objects on a Graphs or Geometry page left out,
 * and objects written as they stand (they don't follow their parents on the
 * handheld, a hidden one has lost its condition, a surface 3D Graphing
 * doesn't take isn't drawn, a parabola is drawn turned, an arc past its ends,
 * differential equations are drawn against x).
 * rest: end by saying the rest is in the file (not when nothing was written).
 */
export function droppedMessage(r: ExportLoss, { rest = true } = {}): string | null {
  const parts: string[] = [];
  if (r.dropped) {
    const kinds = r.droppedKinds.length ? ` (${r.droppedKinds.join(", ")})` : "";
    parts.push(`${r.dropped} page${r.dropped === 1 ? "" : "s"} made here can't be written to .tns yet${kinds}.`);
  }
  const count = (kinds: UnwrittenKind[]) => kinds.reduce((n, k) => n + (r.unwritten?.[k] ?? 0), 0);
  /** The objects of these kinds, named ("a picture and 2 sequences"), or "" for none. */
  const named = (kinds: UnwrittenKind[]) =>
    sentence(
      listed(
        kinds.flatMap((k) => {
          const n = r.unwritten?.[k] ?? 0;
          return n ? [n === 1 ? UNWRITTEN_NAMES[k][0] : `${n} ${UNWRITTEN_NAMES[k][1]}`] : [];
        }),
      ),
    );
  const left = count(LEFT_OUT);
  if (left) parts.push(`${named(LEFT_OUT)} can't be written to .tns yet, so ${left === 1 ? "it's" : "they're"} left out.`);
  // Only in a part of the figure with an angle in it, in a document that graphs in other angles than its geometry's (geometry-write.ts's coordsLeftOut).
  if (count(["coords"])) parts.push("Coordinates on a figure with angles in it are kept when the page's Settings give the same Graphing Angle and Geometry Angle.");
  const loose = count(["pointon"]);
  if (loose)
    parts.push(
      loose === 1
        ? `${named(["pointon"])} is written where it stands: on the handheld it doesn't move with what it's built on.`
        : `${named(["pointon"])} are written where they stand: on the handheld they don't move with what they're built on.`,
    );
  const surface = count(["surface"]);
  if (surface) parts.push(`${named(["surface"])} ${surface === 1 ? "is" : "are"} in the file, but the handheld can't draw ${surface === 1 ? "it" : "them"}.`);
  const images = count(["locusImage"]);
  if (images) parts.push(`${named(["locusImage"])} ${images === 1 ? "is" : "are"} in the file, but the handheld can't draw ${images === 1 ? "it" : "them"}.`);
  const turned = count(["parabola"]);
  if (turned) parts.push(`${named(["parabola"])} ${turned === 1 ? "is" : "are"} drawn turned on the handheld, until you use Zoom – Square, here or there.`);
  const arcs = count(["arc"]);
  if (arcs) parts.push(`${named(["arc"])} ${arcs === 1 ? "is" : "are"} drawn past or short of ${arcs === 1 ? "its" : "their"} ends on the handheld, until you use Zoom – Square, here or there.`);
  if (count(["deAxes"]))
    parts.push("The differential equations were drawn on axes of their own, one of them an equation that isn't in the file, so on the handheld they're drawn against x, with no direction field.");
  const cond = count(["cond"]);
  if (cond)
    parts.push(
      cond === 1
        ? "A hidden object is written without its Show When condition, so it stays hidden on the handheld."
        : `${cond} hidden objects are written without their Show When conditions, so they stay hidden on the handheld.`,
    );
  const own = count(["settings"]);
  if (own)
    parts.push(
      `${own === 1 ? "One page has" : `${own} pages have`} a Display Digits, Graphing Angle or Geometry Angle of ${own === 1 ? "its" : "their"} own: the handheld keeps one for all a document's Graphs and Geometry pages, so ${own === 1 ? "that page uses" : "those pages use"} the others' there.`,
    );
  if (!parts.length) return null;
  if (rest && (r.dropped || left)) parts.push("The rest is in the file.");
  return parts.join(" ");
}

/** Adds one export's loss to a running total (several documents in one download). */
export function addLoss(total: ExportLoss, r: ExportLoss): void {
  total.dropped += r.dropped;
  for (const k of r.droppedKinds) if (!total.droppedKinds.includes(k)) total.droppedKinds.push(k);
  for (const [k, n] of Object.entries(r.unwritten ?? {}) as [UnwrittenKind, number][]) (total.unwritten ??= {})[k] = (total.unwritten[k] ?? 0) + n;
}

/**
 * Each Python page's file name in the .tns, by page id. The programs are entries
 * of the one file, so two pages with the same name (in any problem) would leave
 * only the last one's code, shown on both; and the handheld can't run a program
 * whose name isn't letters, digits and _ starting with a letter or _ (checked on a
 * real CX II CAS). A name that's fine is kept; others are mended, then numbered.
 */
export function pythonFileNames(pages: Page[]): Map<number, string> {
  const names = new Map<number, string>();
  const used = new Set<string>();
  for (const p of pages) {
    if (p.kind !== "python") continue;
    let stem = p.file.replace(/\.py$/i, "");
    if (!/^[A-Za-z_]\w*$/.test(stem)) {
      stem = stem.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "program";
      if (/^\d/.test(stem)) stem = `py${stem}`;
    }
    let name = stem;
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${stem}${k}`;
    used.add(name.toLowerCase());
    names.set(p.id, `${name}.py`);
  }
  return names;
}

/**
 * A problem's Graphs pages renamed where two would write the same curve name
 * with different curves, by page id (pages that need no change aren't in it).
 * The handheld's f1, rel1, x1 and y1, r1, u1, z1, xp1 (yp1, zp1) are the problem's variables, one f1 a
 * problem: a second Graphs page's first function is f2 (checked on a real CX II
 * CAS), and a file whose two pages both graph f1 opens with two different f1s,
 * whichever page last enters it redefining the other's. A page kept as the file
 * had it keeps its names (the handheld wrote them); a page made here whose name
 * another page already takes, with other text, moves to its kind's lowest free
 * number, past `reserved` (the problem's other variables). The same curve on two
 * pages keeps its name: that's one function graphed twice, as on the handheld.
 */
export function problemCurveNames(pages: Page[], reserved: ReadonlySet<string> = new Set()): Map<number, GraphsPage> {
  const graphs = pages.filter((p): p is GraphsPage => p.kind === "graphs");
  const curves = (g: GraphsPage) => [
    ...g.functions.map((f) => ({ kind: "f", n: f.n, value: tiExpression(f.text) })),
    ...(g.relations ?? []).map((r) => ({ kind: "rel", n: r.n, value: r.text })),
    ...(g.parametrics ?? []).map((c) => ({ kind: c.polar ? "r" : "x", n: c.n, value: c.polar ? c.x : `${c.x};${c.y}` })),
    ...(g.sequences ?? []).map((s) => ({ kind: "u", n: s.n, value: `${s.rhs};${s.init};${s.nmin}` })),
    ...(g.surfaces ?? []).map((s) => ({ kind: "z", n: s.n, value: s.text })),
    ...(g.psurfaces ?? []).map((s) => ({ kind: "xp", n: s.n, value: s.texts.join(";") })),
  ];
  /** Each name written so far, and the curve it holds. */
  const claimed = new Map<string, string>();
  const taken = (kind: string, k: number) => claimed.has(kind + k) || reserved.has(kind + k) || (kind === "x" && reserved.has(`y${k}`)) || (kind === "xp" && (reserved.has(`yp${k}`) || reserved.has(`zp${k}`)));
  for (const g of graphs) if (g.xml) for (const c of curves(g)) if (!claimed.has(c.kind + c.n)) claimed.set(c.kind + c.n, c.value);
  const out = new Map<number, GraphsPage>();
  for (const g of graphs) {
    if (g.xml) continue;
    const own = new Set(curves(g).map((c) => c.kind + c.n));
    const moved = new Map<string, number>();
    for (const c of curves(g)) {
      const theirs = claimed.get(c.kind + c.n);
      if (theirs === undefined || theirs === c.value) {
        claimed.set(c.kind + c.n, c.value);
        continue;
      }
      let k = 1;
      while (taken(c.kind, k) || own.has(c.kind + k)) k++;
      moved.set(c.kind + c.n, k);
      own.add(c.kind + k);
      claimed.set(c.kind + k, c.value);
    }
    if (!moved.size) continue;
    const to = (kind: string, n: number) => moved.get(kind + n) ?? n;
    /** A sequence's terms name it, and may name others: u1(n-1) follows u1. */
    const terms = (s: string) => s.replace(/(?<![\p{L}\p{N}_.])u(\d+)(?=\()/gu, (_, n: string) => `u${to("u", Number(n))}`);
    const label = (k: string) => k.replace(/^label:([a-z]+)(\d+)$/, (_, kind: string, n: string) => `label:${kind}${to(kind, Number(n))}`);
    out.set(g.id, {
      ...g,
      functions: g.functions.map((f) => ({ ...f, n: to("f", f.n) })),
      ...(g.relations ? { relations: g.relations.map((r) => ({ ...r, n: to("rel", r.n) })) } : {}),
      ...(g.parametrics ? { parametrics: g.parametrics.map((c) => ({ ...c, n: to(c.polar ? "r" : "x", c.n) })) } : {}),
      ...(g.sequences ? { sequences: g.sequences.map((s) => ({ ...s, n: to("u", s.n), rhs: terms(s.rhs) })) } : {}),
      ...(g.customPlots ? { customPlots: g.customPlots.map((c) => ({ ...c, x: to("u", c.x), y: to("u", c.y) })) } : {}),
      ...(g.hiddenLabels ? { hiddenLabels: g.hiddenLabels.map(label) } : {}),
      ...(g.labelConds ? { labelConds: Object.fromEntries(Object.entries(g.labelConds).map(([k, c]) => [label(k), c])) } : {}),
      ...(g.surfaces ? { surfaces: g.surfaces.map((s) => ({ ...s, n: to("z", s.n) })) } : {}),
      ...(g.psurfaces ? { psurfaces: g.psurfaces.map((s) => ({ ...s, n: to("xp", s.n) })) } : {}),
    });
  }
  return out;
}

/** exportTns with every picture as the PNG it reads: a JPEG (from an opened file, or a photo on a Data & Statistics page) is drawn again as one first. */
export async function exportDocument(doc: CasDocument, settings: Settings, definitions?: string[]): Promise<ExportResult> {
  return exportTns(await pngPictures(doc), settings, definitions);
}

/** definitions: the engine's definitions for the problem on screen (the others' are kept in doc.problems). A picture has to be a PNG (exportDocument). */
export function exportTns(doc: CasDocument, settings: Settings, definitions?: string[]): ExportResult {
  doc = withPlanes(doc);
  const xml = new Map<string, string>();
  const files = new Map<string, Uint8Array>();
  const enc = new TextEncoder();
  // In the order the pages show them, which is the order TI numbers them in.
  const problems = [...new Set(doc.pages.map(problemOf))];
  let dropped = 0;
  const droppedKinds = new Set<string>();
  const unwritten: ExportResult["unwritten"] = {};
  const count = (kinds: UnwrittenKind[]) => {
    for (const k of kinds) unwritten[k] = (unwritten[k] ?? 0) + 1;
  };
  const { gg, others } = pagesSettings(doc, settings);
  const [degree, geo] = [degreeIn(settings, gg.graphAngle), degreeIn(settings, gg.geoAngle)];
  count(Array<UnwrittenKind>(others).fill("settings"));
  const pyNames = pythonFileNames(doc.pages);
  /** The card with the page's picture on it: the opened file's own where it's still that one, else a new entry. One the browser couldn't draw can't be written. */
  const withPicture = (card: string, p: GraphsPage | GeometryPage | DataStatsPage) => {
    if (!p.image) return card;
    const px = unpng(fromBase64(p.image.src.slice(p.image.src.indexOf(",") + 1)));
    if (!px) {
      count(["picture"]);
      return card;
    }
    const bmp = tiBmp(px.width, px.height, px.rgba);
    const same = (b: Uint8Array) => b.length === bmp.length && b[18] === bmp[18] && b[19] === bmp[19] && b.every((v, i) => i < 66 || v === bmp[i]);
    const theirs = Object.keys(doc.tnsFiles ?? {}).filter((k) => /\.bmp$/i.test(k));
    let name = [...files].find(([k, b]) => /\.bmp$/i.test(k) && same(b))?.[0] ?? theirs.find((k) => same(fromBase64(doc.tnsFiles![k]!)));
    if (!name) {
      let k = 1;
      while (files.has(`IMAGE${k}.BMP`) || doc.tnsFiles?.[`IMAGE${k}.BMP`]) k++;
      files.set((name = `IMAGE${k}.BMP`), bmp);
    }
    const region = geometryRegion(doc.groups, p.id);
    if (p.kind !== "datastats") return card.replace(/<\/wdgt><\/card>$/, () => `${pictureXml("gg", esc(name), px, p.image!, region)}</wdgt></card>`);
    const { aspect, ...at } = onPage(p)!;
    return card.replace("</dg:DG_WIDGET>", () => `${pictureXml("dg", esc(name), px, { ...at, h: (at.w * aspect) / pageShape(region) }, region)}</dg:DG_WIDGET>`);
  };
  /** The original file's entries a page written afresh replaces (an edited program's .pyt). */
  const leaveOut = new Set<string>();
  problems.forEach((n, i) => {
    const defs = n === problemOf(doc.pages[doc.active]) ? definitions : doc.problems?.[String(n)];
    // The problem's other variables, which a renamed curve mustn't take (the engine's own copies of the curves among them).
    const reserved = new Set([...definedVars(defs ?? []).keys(), ...(doc.pendingSym?.[String(n)] ?? []).flatMap((s) => pendingVar(s)?.[0] ?? [])]);
    const renamed = problemCurveNames(doc.pages.filter((p) => problemOf(p) === n), reserved);
    const curves = doc.pages.filter((p) => problemOf(p) === n).map((p) => renamed.get(p.id) ?? p);
    // The handheld solves one system of differential equations a problem: another page's go without.
    const others = otherSystems(curves.filter((p) => p.kind === "graphs"));
    const pages = curves.map((p) => {
      if (p.kind !== "graphs" || !others.has(p.id)) return p;
      count((p.des ?? []).map(() => "system"));
      const { des: _des, ...rest } = p;
      return rest;
    });
    const lists = dataLists(doc, n, definedVars(defs ?? []), settings.angle);
    const cards: string[] = [];
    /** Which page each card holds, to put two side-by-side apps back on one card. */
    const owner: number[] = [];
    for (const p of pages) {
      const before = cards.length;
      write(p);
      if (cards.length > before) owner[before] = p.id;
    }
    // A page with several apps (Page Layout) goes back as one card holding them all, in
    // region order, where its first page is, as TI keeps it.
    for (const g of doc.groups ?? []) {
      const at = g.slots.map((id) => (id === null ? -1 : owner.indexOf(id))).filter((k) => k >= 0);
      if (at.length < 2) continue;
      const app = (c: string) => c.slice(c.indexOf("<wdgt"), c.lastIndexOf("</wdgt>") + "</wdgt>".length);
      const apps = at.map((k) => app(cards[k]!)).join("");
      const home = Math.min(...at);
      for (const k of at) cards[k] = "";
      cards[home] = `${layoutCard(g.layout, at.length, g.split)}${apps}</card>`;
    }
    function write(p: Page) {
      if (p.kind === "calculator") cards.push(calculatorCard(p, settings));
      else if (p.kind === "lists") cards.push(listsCard(p));
      else if (p.kind === "python") {
        const file = pyNames.get(p.id) ?? p.file;
        // A .tns's program whose editor text was never stored (its .pyt), unedited here: its .py and
        // .pyt go back as the file had them (from tnsFiles), with its dirf, so the handheld still
        // shows it unsaved. Anything else is written as stored (a .py, dirf 0), and a .pyt of
        // its name left out: the handheld would show that instead.
        const asCame = p.tns && p.tns.file === file && p.tns.hash === textHash(p.source) && /^-?\d+$/.test(p.tns.dirf) ? p.tns : null;
        if (asCame && doc.tnsFiles?.[`${file}t`] === undefined) files.set(file, enc.encode(p.source));
        if (!asCame) {
          files.set(file, enc.encode(p.source));
          leaveOut.add(`${file}t`);
          if (p.tns && p.tns.file !== file) leaveOut.add(p.tns.file).add(`${p.tns.file}t`);
        }
        cards.push(
          `${CARD}<wdgt xmlns:py="urn:TI.PythonEditor" type="TI.PythonEditor" ver="1.0"><py:data><py:name>${esc(file)}</py:name>` +
            `<py:dirf>${asCame?.dirf ?? 0}</py:dirf></py:data><py:mFlags>1024</py:mFlags><py:value>10</py:value></wdgt></card>`,
        );
      } else if (p.kind === "program") cards.push(programCard(p));
      else if (p.kind === "pyshell")
        cards.push(
          `${CARD}<wdgt xmlns:pysh="urn:TI.PythonShell" type="TI.PythonShell" ver="1.0"><pysh:data><pysh:name>Python Shell</pysh:name>` +
            `</pysh:data><pysh:mFlags>0</pysh:mFlags><pysh:value>11</pysh:value></wdgt></card>`,
        );
      else if ((p.kind === "notes" || p.kind === "unsupported" || p.kind === "graphs" || p.kind === "datastats" || p.kind === "geometry") && p.xml) cards.push(p.xml);
      else if (p.kind === "graphs") {
        cards.push(withPicture(graphsCard(p, degree, geo), p));
        count(graphsUnwritten(p, definedFunctions(defs ?? [])));
      } else if (p.kind === "geometry") {
        // In a Page Layout, the view is the region's, so the same part of the plane is in the middle.
        cards.push(withPicture(geometryCard(p, geometryRegion(doc.groups, p.id), degree, geo), p));
        count(geometryUnwritten(p, degree, geo));
      }
      else if (p.kind === "datastats") cards.push(withPicture(dataGrapherCard(p, lists), p));
      else if (p.kind === "notes")
        cards.push(
          `${CARD}<wdgt xmlns:np="urn:TI.Notepad" type="TI.Notepad" ver="2.0"><np:mFlags>1024</np:mFlags><np:value>3</np:value>` +
            `${notesCardFields(p)}</wdgt></card>`,
        );
      else {
        dropped++;
        droppedKinds.add(APP_LABELS[p.kind] ?? p.kind);
      }
    }
    // What the opened file's problem held that no page writes, as it came (CasDocument.tnsProblems).
    const kept = doc.tnsProblems?.[String(n)];
    const vars = symXml(pages, doc.pendingSym?.[String(n)] ?? [], defs, kept?.attrs, kept?.consts, degree, geo);
    xml.set(
      `Problem${i + 1}.xml`,
      `${DECL}<prob xmlns="urn:TI.Problem" ver="1.0" pbname="${esc(doc.problemNames?.[String(n)] ?? "")}">${vars.replace(/<\/sym>$/, () => `${keptEntries(kept?.sym ?? "", kept?.results ?? {}, vars, pages)}</sym>`)}${kept?.extra ?? ""}${cards.join("")}</prob>`,
    );
  });
  // The original file's entries no page wrote (a Notes page's picture, a Python library's module), as they came.
  for (const [name, b64] of Object.entries(doc.tnsFiles ?? {})) if (!files.has(name) && !leaveOut.has(name)) files.set(name, fromBase64(b64));
  xml.set("Document.xml", documentXml(problems.length, settings, gg, doc.tnsDocument));
  return { bytes: buildTns(xml, files), dropped, droppedKinds: [...droppedKinds], unwritten };
}
