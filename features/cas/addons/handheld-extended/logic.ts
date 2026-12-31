// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The parts of Handheld Extended that don't need a browser: sizes and speeds,
 * what to send and what to bring back, duplicates and storage, and the backup
 * zip. Pure, so all of it is tested without a cable.
 */
import { unzipSync, zipSync } from "fflate";
import type { FileRecord } from "../../files/store";
import type { Entry } from "../../link/navnet";
import { lastSeen, listedAsSeen, type Seen } from "../../link/seen";
import { parse } from "../../math/ast";
import { print } from "../../math/print";
import { rowToLinear, type Row } from "../../math/tree";

export { hashBytes } from "../../link/seen";

/** A size as a person reads it. */
export function size(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${n} B`;
}

/** Bytes a second. */
export const speed = (done: number, ms: number) => (ms > 0 ? (done * 1000) / ms : 0);

/** How long the rest takes at the rate so far; empty when there's nothing left or no rate yet. */
export function eta(done: number, total: number, ms: number): string {
  const rate = speed(done, ms);
  if (!rate || done >= total) return "";
  const s = Math.ceil((total - done) / rate);
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s left` : `${s}s left`;
}

export const joinPath = (folder: string, name: string) => `${folder.replace(/\/+$/, "")}/${name}`;
export const parentPath = (path: string) => path.replace(/\/[^/]*$/, "") || "/";
export const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** A document Axiom can open, by its extension. */
export const isDoc = (e: Pick<Entry, "name" | "dir">) => !e.dir && /\.(tns|py)$/i.test(e.name);

/** The folders above a path, for breadcrumbs: /a/b → ["a" at /a, "b" at /a/b]. */
export function crumbs(path: string): { name: string; path: string }[] {
  const parts = path.split("/").filter(Boolean);
  return parts.map((p, i) => ({ name: p, path: `/${parts.slice(0, i + 1).join("/")}` }));
}

// ---------------------------------------------------------------- what to move

/** changed: it holds changes the handheld's file doesn't have. seen: that file when the two last matched. refused: the student said not to save it to the handheld. */
export type LocalCopy = { path: string; calc: string; size: number; modified: number; seen?: Seen; changed?: boolean; refused?: boolean };
export type RemoteCopy = { path: string; size: number; date: number };

/** One document as each side has it, and what would make them agree. gone: it came from the handheld, which hasn't got it any more. */
export type SyncRow = {
  path: string;
  name: string;
  local?: LocalCopy;
  remote?: RemoteCopy;
  action: "send" | "fetch" | "same" | "both" | "gone";
};

/** A document in My Documents that came from the handheld, as Sync compares it. */
export const localCopy = (r: Pick<FileRecord, "path" | "calc" | "calcSeen" | "bytes" | "size" | "modified" | "edited" | "calcPending" | "disk">): LocalCopy => ({
  path: r.path,
  calc: r.calc!,
  size: r.size,
  modified: r.modified,
  seen: lastSeen(r),
  // With nothing to show it was ever the handheld's file, it's the student's own.
  changed: Boolean(r.edited || r.calcPending || !lastSeen(r)),
  refused: r.disk === "no",
});

/** The handheld's files whose size and date don't say whether they've changed since they last matched the copy here: sync.ts reads these. */
export function doubtful(local: LocalCopy[], remote: RemoteCopy[]): LocalCopy[] {
  const there = new Map(remote.map((r) => [r.path, r]));
  return local.filter((l) => there.has(l.calc) && l.seen && listedAsSeen(l.seen, there.get(l.calc)!) === null);
}

/**
 * Match My Documents' copies (records that came from the handheld) with what's
 * on it now. Each side has either changed since the two last matched or it
 * hasn't, and only a side that hasn't is ever replaced. read: whether the
 * doubtful files turned out to have changed; one that couldn't be read counts
 * as changed.
 */
export function planSync(local: LocalCopy[], remote: RemoteCopy[], read: Map<string, boolean> = new Map()): SyncRow[] {
  const here = new Map(local.map((l) => [l.calc, l]));
  const there = new Map(remote.map((r) => [r.path, r]));
  const paths = [...new Set([...here.keys(), ...there.keys()])].sort((a, b) => a.localeCompare(b));
  return paths.map((path) => {
    const l = here.get(path);
    const r = there.get(path);
    const name = baseName(path);
    if (l && !r) return { path, name, local: l, action: "gone" as const };
    if (!l && r) return { path, name, remote: r, action: "fetch" as const };
    const asSeen = listedAsSeen(l!.seen, r!);
    const theirs = asSeen === null ? (read.get(path) ?? true) : !asSeen;
    return { path, name, local: l, remote: r, action: l!.changed ? (theirs ? ("both" as const) : ("send" as const)) : theirs ? ("fetch" as const) : ("same" as const) };
  });
}

/** What's ticked to begin with. Not one gone from the handheld: it was most likely deleted there, and would only come back. */
export const ticked = (rows: SyncRow[]): string[] => rows.filter((r) => (r.action === "send" && !r.local?.refused) || r.action === "fetch").map((r) => r.path);

// ---------------------------------------------------------------- storage

export type Hashed = { path: string; size: number; hash: string };

/** Groups of files holding the same bytes, the biggest waste of space first. */
export function duplicates(files: Hashed[]): Hashed[][] {
  const by = new Map<string, Hashed[]>();
  for (const f of files) {
    const k = `${f.size}:${f.hash}`;
    by.set(k, [...(by.get(k) ?? []), f]);
  }
  return [...by.values()].filter((g) => g.length > 1).sort((a, b) => b.length * b[0]!.size - a.length * a[0]!.size);
}

/** Each folder's own files, biggest first; a folder isn't counted into its parent. */
export function folderUse(files: { path: string; size: number }[]): { path: string; bytes: number; files: number }[] {
  const by = new Map<string, { path: string; bytes: number; files: number }>();
  for (const f of files) {
    const dir = parentPath(f.path);
    const u = by.get(dir) ?? { path: dir, bytes: 0, files: 0 };
    u.bytes += f.size;
    u.files++;
    by.set(dir, u);
  }
  return [...by.values()].sort((a, b) => b.bytes - a.bytes);
}

/** The biggest files first. */
export const biggest = <T extends { size: number }>(files: T[], n = 10) => [...files].sort((a, b) => b.size - a.size).slice(0, n);

// ---------------------------------------------------------------- backup

/** A whole handheld as one zip, plus a note saying what it is. */
export function backupZip(files: { path: string; bytes: Uint8Array }[]): Uint8Array {
  const out: Record<string, Uint8Array> = {};
  for (const f of files) out[f.path.replace(/^\/+/, "")] = f.bytes;
  const note = { app: "Axiom", kind: "handheld-backup", at: new Date().toISOString(), files: files.length };
  out["axiom-handheld-backup.json"] = new TextEncoder().encode(JSON.stringify(note, null, 2));
  return zipSync(out);
}

/** What a backup holds, in the order it should be written (its folders first). */
export function readBackup(zip: Uint8Array): { path: string; bytes: Uint8Array }[] {
  const entries = unzipSync(zip);
  return Object.entries(entries)
    .filter(([name]) => !name.endsWith("/") && name !== "axiom-handheld-backup.json")
    .map(([name, bytes]) => ({ path: `/${name}`, bytes }))
    .sort((a, b) => a.path.split("/").length - b.path.split("/").length || a.path.localeCompare(b.path));
}

/** The folders those paths need, shallowest first. */
export function foldersOf(paths: string[]): string[] {
  const out = new Set<string>();
  for (const p of paths) {
    const parts = p.split("/").filter(Boolean);
    for (let i = 1; i < parts.length; i++) out.add(`/${parts.slice(0, i).join("/")}`);
  }
  return [...out].sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
}

// ---------------------------------------------------------------- the device

/** The model the calculator says it is (libnspire's nspire_type). */
export function hwName(hwType: number): string {
  const names: Record<number, string> = {
    1: "TI-Nspire",
    2: "TI-Nspire CAS",
    3: "TI-Nspire CX",
    4: "TI-Nspire CX CAS",
    5: "TI-Nspire CM",
    6: "TI-Nspire CM CAS",
    7: "TI-Nspire CX II",
    8: "TI-Nspire CX II CAS",
    9: "TI-Nspire CX II-T",
    10: "TI-Nspire CX II-T CAS",
  };
  return names[hwType] ?? `TI-Nspire (hardware ${hwType})`;
}

/** A note when an old OS can't do part of this; null when it can. */
export function osNote(os: string): string | null {
  const major = Number(os.split(".")[0]);
  if (!Number.isFinite(major) || major >= 3) return null;
  return "This handheld's OS is older than 3.0: files work, but its screen may not be sent.";
}

/** A long transfer on a low battery is worth a word first. */
export function batteryNote(battery: string, charging: boolean, bytes: number): string | null {
  if (battery === "low" && !charging && bytes > 512 * 1024) return "The battery is low. A transfer this big may not finish; plug the handheld in first if you can.";
  return null;
}

/** What a write needs: the room it takes, and a little over for the handheld's own bookkeeping. */
export const roomFor = (bytes: number) => bytes + 64 * 1024;

/** Why a file won't fit, or null when it will. */
export function warnRoom(free: number, bytes: number): string | null {
  if (free >= roomFor(bytes)) return null;
  return `There isn't room on the handheld for this: it needs ${size(roomFor(bytes))} and ${size(Math.max(0, free))} is free.`;
}

/** An entry on one line with only the brackets it needs (x^3), or as its file has it if it can't be read as maths. */
export function onOneLine(input: Row): string {
  const text = rowToLinear(input);
  try {
    return print(parse(text), { implicit: true });
  } catch {
    return text;
  }
}
