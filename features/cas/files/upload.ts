// SPDX-License-Identifier: GPL-3.0-or-later
import { strFromU8, unzipSync } from "fflate";
import { axiomName, readAxiom } from "./share";
import { join, nameOf, parentOf, put, type FileRecord } from "./store";

/**
 * Where each member of an uploaded zip goes: macOS's __MACOSX and .DS_Store
 * are dropped, and when every member shares one top folder (a zipped
 * "Documents" folder) that folder is dropped too, so its subfolders land
 * straight in the target folder.
 */
export function zipPaths(names: string[]): Map<string, string> {
  const keep = names.filter((n) => !n.endsWith("/") && !n.startsWith("__MACOSX/") && !/(^|\/)\.DS_Store$/.test(n));
  const tops = new Set(keep.map((n) => (n.includes("/") ? n.slice(0, n.indexOf("/")) : "")));
  const strip = tops.size === 1 && !tops.has("") ? [...tops][0]!.length + 1 : 0;
  return new Map(keep.map((n) => [n, n.slice(strip)]));
}

/**
 * Add uploaded files to a folder; a .zip is unpacked. Returns how many files were
 * added, and the names of those that couldn't be read: one of them, in a backup
 * folder say, doesn't keep the rest out. One that takes the place of a document here is a new document (`made`), so a
 * folder backup keeps the old one's copy.
 */
export async function addFiles(folder: string, files: File[]): Promise<{ added: number; refused: string[] }> {
  let added = 0;
  const refused: string[] = [];
  const add = async (path: string, bytes: Uint8Array) => {
    let r: FileRecord;
    try {
      r = record(path, bytes);
    } catch {
      refused.push(nameOf(path));
      return;
    }
    await put({ ...r, made: Date.now() });
    added++;
  };
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (f.name.toLowerCase().endsWith(".zip")) {
      let zip: Record<string, Uint8Array>;
      try {
        zip = unzipSync(bytes);
      } catch {
        refused.push(f.name);
        continue;
      }
      for (const [member, rel] of zipPaths(Object.keys(zip))) await add(join(folder, rel), zip[member]!);
    } else await add(join(folder, f.name), bytes);
  }
  return { added, refused };
}

/**
 * A file's record. An .axiom file (a share or a backup, files/share.ts) is a
 * document already in Axiom's own form, so it's kept as one, under its .tns
 * name; one that can't be read is refused rather than kept as a broken file.
 */
export function record(path: string, bytes: Uint8Array): FileRecord {
  if (!/\.axiom$/i.test(path)) return { path, type: "file", bytes, size: bytes.length, modified: Date.now() };
  const doc = readAxiom(strFromU8(bytes));
  if (!doc) throw new Error(`${nameOf(path)} isn't an Axiom document`);
  return { path: join(parentOf(path), axiomName(nameOf(path))), type: "file", doc, size: bytes.length, modified: Date.now() };
}
