// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Libraries, as on the handheld: a document in My Documents/MyLib whose
 * first problem defines functions or programs with Define LibPub (listed in
 * the catalog there) or Define LibPriv (usable, not listed). Refresh
 * Libraries brings them into the open document as lib\obj, kept here as
 * the group name lib.obj, which the engine already knows.
 */
import { definedSources, readDefinition, readLibraryLine, type Definition } from "../engine/program";
import { decodeTns } from "../tns/decode";
import { importTns } from "../tns/import";
import { problemOf } from "../state/document";
import { join, list, mkdir, ROOT } from "./store";

export const LIB_FOLDER = join(ROOT, "MyLib");

export type LibObject = { lib: string; def: Definition & { source: string } };

/** A library's name as it's typed before the \\: the file's name, lower case, letters and digits only. */
export const libName = (fileName: string) => fileName.replace(/\.tns$/i, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Every LibPub and LibPriv object in MyLib's documents. */
export async function loadLibraries(): Promise<LibObject[]> {
  await mkdir(LIB_FOLDER).catch(() => undefined);
  const out: LibObject[] = [];
  for (const rec of await list(LIB_FOLDER)) {
    if (rec.type !== "file") continue;
    const lib = libName(rec.path.slice(rec.path.lastIndexOf("/") + 1));
    if (!lib) continue;
    if (rec.doc) {
      const saved = rec.doc;
      const active = problemOf(saved.doc.pages[saved.doc.active]);
      const defs = active === 1 ? saved.definitions : (saved.doc.problems?.["1"] ?? []);
      for (const def of definedSources(defs).values()) if (def.access) out.push({ lib, def });
    } else if (rec.bytes && /\.tns$/i.test(rec.path)) {
      // A .tns put in MyLib and never opened here is a library too, as on the handheld: read as it opens.
      try {
        const { doc } = importTns(decodeTns(rec.bytes), lib);
        for (const def of statementLibrary(doc.pendingSym?.["1"] ?? [])) out.push({ lib, def });
      } catch {
        // A file that doesn't read isn't a library.
      }
    }
  }
  return out;
}

/** The library objects among a problem's statements as a file brings them (Define LibPub …=Func, or on one line), each with its text as source. */
export function statementLibrary(statements: string[]): (Definition & { source: string })[] {
  const out = new Map<string, Definition & { source: string }>();
  for (const source of statements) {
    try {
      const def = readDefinition(source) ?? readLibraryLine(source);
      if (def?.access) out.set(def.name, { ...def, source });
    } catch {
      // A block that doesn't read is left out, as when it's opened.
    }
  }
  return [...out.values()];
}

/**
 * A library object's definition in the open document, under lib.obj: its
 * calls to the library's other objects renamed to match.
 */
export function libraryDefinition(o: LibObject, siblings: string[], prefix = o.lib): string {
  const rename = (line: string) =>
    siblings.reduce((l, s) => l.replace(new RegExp(`(^|[^\\w.])${s}\\s*\\(`, "gi"), (_, pre: string) => `${pre}${prefix}.${s}(`), line);
  const lines = o.def.lines.map(rename);
  return `Define ${prefix}.${o.def.name}(${o.def.params.join(",")})=${o.def.kind}:${lines.map((l) => `${l}:`).join("")}End${o.def.kind}`;
}
