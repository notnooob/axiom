// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * My Documents: files and folders kept in this browser (IndexedDB), never
 * sent anywhere. A record is keyed by its path, "My Documents/Games/Tetris.tns".
 * A document carries `doc` (the editable form) and, when it came from an
 * upload, `bytes` (the original file, downloaded as-is until it's edited).
 */
import { createStore, del, delMany, entries, get, set, setMany } from "idb-keyval";
import { strToU8, zipSync } from "fflate";
import type { Saved } from "../state/persist";
import { PTT } from "../state/ptt";
import { fileAt, freeAt, seenAs, type Seen, type SeenLink } from "../link/seen";
import { backupItems, zipMembers } from "./backup-plan";

export const ROOT = "My Documents";

export type FileRecord = {
  path: string;
  type: "folder" | "file";
  size: number;
  modified: number;
  /** When this document first had the path, kept as it's saved again: a backup tells it from an older one of the same name (backup-plan.ts). */
  made?: number;
  doc?: Saved;
  bytes?: Uint8Array;
  /** The document was changed after upload, so `bytes` no longer matches it. */
  edited?: boolean;
  /**
   * The file on the computer this came from, when the installed app was
   * opened with it (Chromium's file handlers): Save writes back to it too.
   * Kept in IndexedDB, which stores handles; the browser asks again for
   * permission to write after a restart.
   */
  handle?: FileSystemFileHandle;
  /** Whether Save may write a .tns back to `handle` (or the handheld), once the student has said (a file they opened is theirs: Axiom's writing of it isn't a byte-for-byte copy). */
  disk?: "yes" | "no";
  /** The connected handheld's file this was opened from (link/): Save writes it there too. */
  calc?: string;
  /** Saved here while the handheld wasn't connected: the handheld's copy is older. */
  calcPending?: boolean;
  /** The handheld's file when it last matched this copy (link/seen.ts). */
  calcSeen?: Seen;
};

// Press-to-Test keeps its own files, so the student's own are put away for the test (state/ptt.ts).
const store = PTT ? createStore("axiom-ptt-files", "files") : createStore("axiom-files", "files");

/** Press-to-Test's ending: everything made during the test goes. */
export async function clearTestFiles(): Promise<void> {
  const test = createStore("axiom-ptt-files", "files");
  await delMany((await entries<string, FileRecord>(test)).map(([k]) => k), test);
}

/**
 * A quiz's ending: what was made during it is kept, not deleted, by moving it
 * into My Documents (a name already taken gets " 2"). Folders are merged where
 * they exist; files are the only things renamed.
 */
export async function mergeTestFiles(): Promise<void> {
  const test = createStore("axiom-ptt-files", "files");
  const normal = createStore("axiom-files", "files");
  const moved = await entries<string, FileRecord>(test);
  if (!moved.length) return;
  const taken = new Set((await entries<string, FileRecord>(normal)).map(([k]) => k.toLowerCase()));
  const out: [string, FileRecord][] = [];
  for (const [, r] of moved) {
    let path = r.path;
    if (r.type === "file" && taken.has(path.toLowerCase())) {
      const folder = parentOf(path);
      const name = nameOf(path);
      const dot = name.lastIndexOf(".");
      const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
      for (let n = 2; taken.has(path.toLowerCase()); n++) path = join(folder, `${stem} ${n}${ext}`);
    }
    if (taken.has(path.toLowerCase())) {
      if (r.type === "folder") continue;
    }
    taken.add(path.toLowerCase());
    out.push([path, { ...r, path, modified: r.modified || Date.now() }]);
  }
  await setMany(out, normal);
  await delMany(moved.map(([k]) => k), test);
}

export const parentOf = (path: string) => path.slice(0, path.lastIndexOf("/"));
export const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const join = (folder: string, name: string) => `${folder}/${name}`;

const listeners = new Set<() => void>();
/** Told after documents are added, saved or renamed in this tab. */
export function onChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
const changed = () => listeners.forEach((fn) => fn());

let persisted = false;
/** Ask once that the browser keep these files when it's short of space. */
function persist() {
  if (persisted) return;
  persisted = true;
  void navigator.storage?.persist?.().catch(() => undefined);
}

export async function all(): Promise<FileRecord[]> {
  return (await entries<string, FileRecord>(store)).map(([, v]) => v);
}

export async function list(folder: string): Promise<FileRecord[]> {
  return (await all()).filter((r) => parentOf(r.path) === folder);
}

export const getFile = (path: string) => get<FileRecord>(path, store);

/** Make a folder and any missing parents. */
export async function mkdir(path: string): Promise<void> {
  const parts = path.split("/");
  const missing: [string, FileRecord][] = [];
  for (let i = 2; i <= parts.length; i++) {
    const p = parts.slice(0, i).join("/");
    if (!(await getFile(p))) missing.push([p, { path: p, type: "folder", size: 0, modified: Date.now() }]);
  }
  if (missing.length) await setMany(missing, store);
}

export async function put(rec: FileRecord): Promise<void> {
  persist();
  await mkdir(parentOf(rec.path));
  const made = rec.made ?? ((await getFile(rec.path)) ?? { made: Date.now() }).made;
  await set(rec.path, made === undefined ? rec : { ...rec, made }, store);
  changed();
}

/** A file's size as it would download: the original bytes, or the saved document's JSON. */
export const sizeOf = (doc?: Saved, bytes?: Uint8Array) => bytes?.length ?? (doc ? JSON.stringify(doc).length : 0);

export async function saveDoc(path: string, doc: Saved): Promise<void> {
  const old = await getFile(path);
  await put({
    path,
    type: "file",
    doc,
    ...(old?.bytes ? { bytes: old.bytes, edited: true } : {}),
    ...(old?.handle ? { handle: old.handle } : {}),
    ...(old?.calc ? { calc: old.calc, ...(old.calcPending ? { calcPending: true } : {}), ...(old.calcSeen ? { calcSeen: old.calcSeen } : {}) } : {}),
    ...(old?.disk ? { disk: old.disk } : {}),
    size: old?.bytes?.length ?? sizeOf(doc),
    modified: Date.now(),
  });
}

/** Change some of a record's fields (the computer's file it came from), leaving its contents and date as they are. */
export async function patch(path: string, fields: Partial<Pick<FileRecord, "handle" | "disk" | "calc" | "calcPending" | "calcSeen">>): Promise<void> {
  const old = await getFile(path);
  if (old) await set(path, { ...old, ...fields }, store);
}

/**
 * After `bytes`, written from the record as it was at `modified`, went to the computer's file (or the
 * handheld's): they're the file again, as if just uploaded. Saved again meanwhile, the document has moved on
 * from them and still counts as edited; resolves false then.
 */
export async function savedToDisk(path: string, bytes: Uint8Array, modified: number): Promise<boolean> {
  const old = await getFile(path);
  const same = old?.modified === modified;
  if (old) await set(path, { ...old, bytes, edited: !same, size: bytes.length }, store);
  changed();
  return same;
}

/** The same after they went to the record's file on the handheld, which dates it as it lands: what it lists now is what Sync compares with next time. */
export async function savedToHandheld(link: SeenLink, rec: FileRecord, bytes: Uint8Array): Promise<void> {
  const date = (await fileAt(link, rec.calc!).catch(() => undefined))?.date ?? 0;
  const same = await savedToDisk(rec.path, bytes, rec.modified);
  await patch(rec.path, { calcSeen: seenAs(bytes, date), ...(same ? { calcPending: false } : {}) });
}

/** A document sent just as it's saved here: when that was to the very file it came from, the two match again. */
export async function sentToHandheld(link: SeenLink, path: string, target: string, bytes: Uint8Array): Promise<void> {
  const rec = await getFile(path);
  if (rec?.calc?.toLowerCase() === target.toLowerCase()) await savedToHandheld(link, rec, bytes);
}

/** No longer the handheld's: Save keeps it here only, and Sync leaves it out. The copy itself stays as it is. */
const unlinked = ({ calc: _calc, calcPending: _pending, calcSeen: _seen, disk, ...rec }: FileRecord): FileRecord => ({ ...rec, ...(rec.handle && disk ? { disk } : {}) });

/** Where a file on the handheld is once `from`, it or a folder it's in, is at `to`; undefined when it isn't there. */
const followed = (calc: string | undefined, from: string, to: string) =>
  calc && `${calc}/`.toLowerCase().startsWith(`${from}/`.toLowerCase()) ? to + calc.slice(from.length) : undefined;

/** Rename or move a file or folder on the handheld, never onto a name that's taken. The copies here of what's in it follow. */
export async function renameOnHandheld(link: Pick<SeenLink, "list"> & { rename(from: string, to: string): Promise<void> }, from: string, to: string): Promise<void> {
  await freeAt(link, to, from);
  await link.rename(from, to);
  const recs = await all();
  const moved = recs.flatMap((r) => (followed(r.calc, from, to) ? [{ ...r, calc: followed(r.calc, from, to)! }] : []));
  const taken = new Set(moved.map((r) => r.calc.toLowerCase()));
  // A copy whose own file had gone from the new place isn't a copy of the one there now.
  const stale = recs.filter((r) => r.calc && taken.has(r.calc.toLowerCase()) && !followed(r.calc, from, to)).map(unlinked);
  if (moved.length) await setMany([...moved, ...stale].map((r) => [r.path, r]), store);
}

/** Delete a file or folder on the handheld. The copies here are kept, as documents of their own. */
export async function deleteOnHandheld(link: { remove(path: string): Promise<void>; rmdir(path: string): Promise<void> }, path: string, folder: boolean): Promise<void> {
  await (folder ? link.rmdir(path) : link.remove(path));
  const gone = (await all()).filter((r) => followed(r.calc, path, path)).map(unlinked);
  if (gone.length) await setMany(gone.map((r) => [r.path, r]), store);
}

/**
 * The handheld's file `calc` (listed with this date) put at `path`, in place of an older copy of it. What was made from the older bytes
 * (the document, its edits) goes with them, so it opens as the new file; bytes that are the same leave it be.
 */
export async function replaceBytes(path: string, bytes: Uint8Array, calc: string, date = 0): Promise<void> {
  const old = await getFile(path);
  const same = old?.bytes?.length === bytes.length && old.bytes.every((b, i) => b === bytes[i]);
  const { doc, edited: _edited, calcPending: _pending, ...kept } = old ?? {};
  await put({ ...kept, ...(same && doc ? { doc } : {}), path, type: "file", bytes, size: bytes.length, modified: Date.now(), calc, calcSeen: seenAs(bytes, date) });
}

/** Cache the imported form of an uploaded document without marking it edited. */
export async function cacheImport(path: string, doc: Saved): Promise<void> {
  const old = await getFile(path);
  if (old) await set(path, { ...old, doc }, store);
}

export async function remove(path: string): Promise<void> {
  const under = (await all()).filter((r) => r.path === path || r.path.startsWith(`${path}/`)).map((r) => r.path);
  await delMany(under, store);
}

export async function rename(from: string, to: string): Promise<void> {
  if (from === to) return;
  if (await getFile(to)) throw new Error(`"${nameOf(to)}" already exists`);
  const moved = (await all()).filter((r) => r.path === from || r.path.startsWith(`${from}/`));
  await setMany(moved.map((r) => [to + r.path.slice(from.length), { ...r, path: to + r.path.slice(from.length), modified: Date.now() }]), store);
  await delMany(moved.map((r) => r.path), store);
  changed();
}

/** A name in the folder not yet taken: "Untitled", "Untitled 2" … (keeping the extension). */
export async function freeName(folder: string, want: string): Promise<string> {
  return freeIn(new Set((await list(folder)).map((r) => nameOf(r.path).toLowerCase())), want);
}

/** The same among any names, given in lower case. */
export function freeIn(taken: Set<string>, want: string): string {
  const dot = want.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [want.slice(0, dot), want.slice(dot)] : [want, ""];
  let name = want;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${stem} ${n}${ext}`;
  return name;
}

export async function usage(): Promise<{ files: number; bytes: number; quota?: number; used?: number }> {
  const recs = (await all()).filter((r) => r.type === "file");
  const est = await navigator.storage?.estimate?.().catch(() => undefined);
  return { files: recs.length, bytes: recs.reduce((n, r) => n + r.size, 0), quota: est?.quota, used: est?.usage };
}

export async function clearAll(): Promise<void> {
  await delMany((await all()).map((r) => r.path), store);
}

export const removeOne = (path: string) => del(path, store);

/**
 * Everything as one zip: originals as they were uploaded, and documents made
 * here (or edited) as .tns via `toTns`.
 */
export async function exportAll(toTns: (r: FileRecord) => Promise<Uint8Array | null> | null): Promise<Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  for (const r of await all()) {
    if (r.type !== "file") continue;
    const rel = r.path.slice(ROOT.length + 1);
    const bytes = r.bytes && !r.edited ? r.bytes : await toTns(r);
    files[rel] = bytes ?? strToU8(JSON.stringify(r.doc));
  }
  return zipSync(files);
}

/**
 * Everything, with nothing lost, for a backup or a move to another computer:
 * originals as they were uploaded, and documents made or changed here as
 * .axiom files (Axiom's own form, files/share.ts), plus `extra` (the
 * Scratchpad) at the top. `open` is the open document's newest state, saved
 * or not. Dropped back onto Axiom, the zip restores them (files/upload.ts).
 */
export async function backupAll(extra: Record<string, Saved>, open?: { path: string; saved: Saved }): Promise<Uint8Array> {
  return zipSync(zipMembers(backupItems(await all(), extra, open)));
}
