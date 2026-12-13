// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Share by link: the whole document, compressed, in the link's #fragment
 * (#=…). Browsers never send the fragment to the server, so the document
 * goes from one student's browser to another's without being uploaded
 * anywhere: the link is the file.
 *
 * There's no server to keep the document and hand out a short code for it,
 * so everything goes into making the document itself small: `pack` writes
 * typed maths as text rather than an object per character and drops
 * definitions that later ones replace, and deflate compresses against
 * DICTIONARY, the JSON documents keep repeating, which then costs a few
 * bytes instead of hundreds. Before that, `lean` swaps out what the document
 * holds twice (a row beside its text, a column's values beside its cells, a
 * list's definition beside its column) for a mark, but only where `fatten`
 * gets back exactly what was there.
 */
import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";
import { addDefinition } from "../engine/client";
import { parse } from "../math/ast";
import { astToRow } from "../math/tree";
import type { Saved } from "../state/persist";
import { DICTIONARY } from "./share-dictionary";

/** Also the format's version: a new format takes a new prefix, and the old one is still read. */
const PREFIX = "#=";

/** What marks a string in an array as a string, rather than a run of typed characters. */
const STR = "'";
type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
const isCh = (v: Json): v is { t: "ch"; c: string } =>
  typeof v === "object" && v !== null && !Array.isArray(v) && v.t === "ch" && typeof v.c === "string" && Object.keys(v).length === 2 && Array.from(v.c).length === 1;

/**
 * The document with each run of typed characters ({t:"ch",c:"x"} …) in an
 * array as one string: "solve(" in place of six objects. A string that was
 * already there starts with STR, so `unpack` can tell them apart. A history
 * entry's input and output go altogether when they're just their text typed.
 */
export function pack(v: Json): Json {
  if (Array.isArray(v)) {
    const out: Json[] = [];
    let run = "";
    for (const x of v) {
      // A run can't start with STR, or it would read back as a string: that character stays an object.
      if (isCh(x) && (run || x.c !== STR)) run += x.c;
      else {
        if (run) out.push(run), (run = "");
        out.push(typeof x === "string" ? STR + x : pack(x));
      }
    }
    if (run) out.push(run);
    return out;
  }
  if (v && typeof v === "object") {
    const out = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)]));
    for (const k of TYPED) if (typeof v[`${k}Text`] === "string" && JSON.stringify(out[k]) === JSON.stringify(v[`${k}Text`] ? [v[`${k}Text`]] : [])) delete out[k];
    return out;
  }
  return v;
}
/** A history entry's rows, kept beside their text (inputText …): no other saved object has those names. */
const TYPED = ["input", "output"];

export function unpack(v: Json): Json {
  if (Array.isArray(v))
    return v.flatMap((x) => (typeof x !== "string" ? [unpack(x)] : x.startsWith(STR) ? [x.slice(STR.length)] : Array.from(x, (c) => ({ t: "ch", c }))));
  if (v && typeof v === "object") {
    const out = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x)]));
    for (const k of TYPED) {
      const text = v[`${k}Text`];
      if (typeof text === "string" && !(k in v)) out[k] = Array.from(text, (c) => ({ t: "ch", c }));
    }
    return out;
  }
  return v;
}

/**
 * Where a row sits beside the text it was made from. `true` (never a row)
 * marks one left out because parsing the text gives it back exactly; the
 * history's own entries were made that way (cas-app.tsx), as are many typed rows.
 */
const ROW_TEXT: Record<string, string[]> = { input: ["inputText"], output: ["outputText"], row: ["text", "rhs"], xRow: ["x"], yRow: ["y"] };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const rowOf = (text: string): unknown => {
  try {
    return astToRow(parse(text));
  } catch {
    return undefined;
  }
};
const textFor = (o: Record<string, Json>, k: string) => ROW_TEXT[k]?.map((t) => o[t]).find((t) => typeof t === "string") as string | undefined;
/** A named column as its list's definition reads when the engine took the cells as they are. */
const listDef = (c: { name?: string; values?: string[] }) => c.name && c.values && `${c.name}:=[${c.values.join(",")}]`;
const listCols = (doc: Saved["doc"]) => doc.pages.flatMap((p) => (p.kind === "lists" ? p.cols : []));

function leanTree(v: Json): Json {
  if (Array.isArray(v)) return v.map(leanTree);
  if (!v || typeof v !== "object") return v;
  const out = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, leanTree(x)]));
  for (const k of Object.keys(ROW_TEXT)) {
    const text = textFor(v, k);
    // pack already drops a history row that's just its text typed.
    const typed = TYPED.includes(k) && same(v[k], Array.from(text ?? "", (c) => ({ t: "ch", c })));
    if (Array.isArray(v[k]) && text !== undefined && !typed && same(rowOf(text), v[k])) out[k] = true;
  }
  // A cell that shows what was typed: 0 in place of the copy (values are strings, so 0 can't be one).
  if (Array.isArray(v.cells) && Array.isArray(v.values)) {
    const cells = v.cells;
    out.values = v.values.map((x, i) => (x === cells[i] ? 0 : x));
  }
  return out;
}
function fattenTree(v: Json): Json {
  if (Array.isArray(v)) return v.map(fattenTree);
  if (!v || typeof v !== "object") return v;
  const out = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fattenTree(x)]));
  for (const k of Object.keys(ROW_TEXT)) {
    const text = textFor(v, k);
    if (v[k] === true && text !== undefined) out[k] = (rowOf(text) ?? []) as Json;
  }
  if (Array.isArray(v.cells) && Array.isArray(v.values)) {
    const cells = v.cells;
    out.values = v.values.map((x, i) => (x === 0 ? cells[i]! : x));
  }
  return out;
}

/** The document with what it holds twice left out; a list's definition that matches its column becomes the column's place among the document's lists. */
export function lean(saved: Saved): Json {
  const defs = listCols(saved.doc).map(listDef);
  const ref = (d: string) => (defs.includes(d) ? defs.indexOf(d) : d);
  const problems = saved.doc.problems && Object.fromEntries(Object.entries(saved.doc.problems).map(([k, ds]) => [k, ds.map(ref)]));
  const doc = problems ? { ...saved.doc, problems } : saved.doc;
  return leanTree({ ...saved, doc, definitions: saved.definitions.map(ref) } as unknown as Json);
}
/** The reverse of `lean`. */
export function fatten(v: Json): unknown {
  const s = fattenTree(v) as unknown as { doc?: Saved["doc"]; definitions?: unknown[] };
  if (!s?.doc || !Array.isArray(s.doc.pages)) return s;
  const defs = listCols(s.doc).map(listDef);
  const deref = (d: unknown) => (typeof d === "number" ? defs[d] : d);
  if (Array.isArray(s.definitions)) s.definitions = s.definitions.map(deref);
  if (s.doc.problems) s.doc.problems = Object.fromEntries(Object.entries(s.doc.problems).map(([k, ds]) => [k, Array.isArray(ds) ? ds.map(deref) : ds])) as Record<string, string[]>;
  return s;
}

/** Links longer than this may be cut short by chat apps and email. */
export const LONG_LINK = 8000;

export const toBase64Url = (bytes: Uint8Array) => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const fromBase64Url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

/** The fragment for a document: #=<packed JSON deflated against DICTIONARY, base64url>. */
export function shareFragment(saved: Saved): string {
  const fewer = { ...saved, definitions: saved.definitions.reduce(addDefinition, []) };
  return PREFIX + toBase64Url(deflateSync(strToU8(JSON.stringify(pack(lean(fewer)))), { level: 9, dictionary: DICTIONARY }));
}

/** Whether a URL's hash carries a shared document. */
export const isShareFragment = (hash: string) => hash.startsWith(PREFIX);

/**
 * The document in a share fragment, or null when it isn't one or can't be
 * read (cut short, say).
 */
export function readShareFragment(hash: string): Saved | null {
  if (!isShareFragment(hash)) return null;
  try {
    const bytes = fromBase64Url(decodeURIComponent(hash.slice(PREFIX.length)));
    return checkSaved(fatten(unpack(JSON.parse(strFromU8(inflateSync(bytes, { dictionary: DICTIONARY }))))));
  } catch {
    return null;
  }
}

/**
 * A document from outside (a link, an .axiom file), or null when it isn't one.
 * Only its shape is checked: what's in it is the student's to open, as an
 * uploaded file is.
 */
export function checkSaved(value: unknown): Saved | null {
  const saved = value as Saved | null;
  const doc = saved?.doc;
  if (!doc || !Array.isArray(doc.pages) || !doc.pages.length || typeof doc.active !== "number" || !saved.settings) return null;
  if (doc.active < 0 || doc.active >= doc.pages.length) doc.active = 0;
  if (typeof doc.title !== "string" || !doc.title) doc.title = "Shared";
  return { doc, settings: saved.settings, definitions: Array.isArray(saved.definitions) ? saved.definitions.filter((d) => typeof d === "string") : [] };
}

/**
 * An .axiom file: a document exactly as Axiom keeps it (JSON), so nothing is
 * lost the way it can be in a .tns (what the handheld's pages can't hold, such as 3D graphs).
 */
export const AXIOM_EXT = ".axiom";
export const axiomFile = (saved: Saved) => JSON.stringify(saved);
export const readAxiom = (text: string): Saved | null => {
  try {
    return checkSaved(JSON.parse(text));
  } catch {
    return null;
  }
};
/** What an .axiom file is called in My Documents: Quiz.axiom → Quiz.tns, as a document saved here is; Game.py.axiom → Game.py. */
export const axiomName = (name: string) => {
  const stem = name.replace(/\.axiom$/i, "");
  return /\.(tns|py)$/i.test(stem) ? stem : `${stem}.tns`;
};
/** The reverse, for a backup: Quiz.tns → Quiz.axiom, Game.py → Game.py.axiom. */
export const axiomMember = (name: string) => `${name.replace(/\.tns$/i, "")}${AXIOM_EXT}`;
