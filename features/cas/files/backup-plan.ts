// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What a backup of My Documents holds, for both kinds: Back Up Everything's
 * zip (store.ts) and the folder on the computer Axiom keeps up to date
 * (backup.ts). Also when the folder's copies are out of date, whose file is
 * whose, and when to remind a student who has no backup. Pure.
 */
import { strToU8 } from "fflate";
import type { Saved } from "../state/persist";
import { axiomFile, axiomMember } from "./share";
import type { FileRecord } from "./store";

/** One file of a backup. */
export type BackupItem = {
  /** The document's path in My Documents; an extra's is its name after a colon. */
  key: string;
  /** Which document has the path (FileRecord.made): one deleted and another saved under its name are two. */
  made: number;
  /** Changes whenever the record does; empty for the Scratchpad, whose contents are compared instead. */
  sig: string;
  /** Where it goes, from the backup's top. */
  want: string;
  body: Uint8Array | Saved;
};

/**
 * Every document as a backup keeps it, with nothing lost: an upload's own
 * bytes until it's edited, the rest as .axiom files (files/share.ts), then
 * `extra` (the Scratchpad). `open` is the open document's newest state.
 */
export function backupItems(recs: FileRecord[], extra: Record<string, Saved>, open?: { path: string; saved: Saved }): BackupItem[] {
  const out: BackupItem[] = [];
  for (const r of recs) {
    if (r.type !== "file") continue;
    const rel = r.path.slice(r.path.indexOf("/") + 1);
    const doc = open?.path === r.path ? open.saved : r.doc;
    const asIs = r.bytes && ((!r.edited && open?.path !== r.path) || !doc) ? r.bytes : undefined;
    const body = asIs ?? doc;
    if (!body) continue;
    out.push({ key: r.path, made: r.made ?? 0, sig: `${r.modified}:${r.size}:${asIs ? "file" : "doc"}`, want: asIs ? rel : axiomMember(rel), body });
  }
  for (const [name, saved] of Object.entries(extra)) out.push({ key: `:${name}`, made: 0, sig: "", want: name, body: saved });
  return out;
}

export const bodyBytes = (i: BackupItem) => (i.body instanceof Uint8Array ? i.body : strToU8(axiomFile(i.body)));

/** The n-th name to try: Quiz.axiom, Quiz (2).axiom …, and Game (2).py.axiom, which restores as a .py. */
export function numbered(name: string, n: number): string {
  if (n < 2) return name;
  const ext = /(?:\.(?:py|tns))?\.[^./ ]+$/i.exec(name)?.[0] ?? "";
  return `${name.slice(0, name.length - ext.length)} (${n})${ext}`;
}

/** A backup as a zip's members. Two that want one name (a document called Scratchpad) are both kept. */
export function zipMembers(items: BackupItem[]): Record<string, Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  for (const i of items) {
    let n = 1;
    while (numbered(i.want, n) in files) n++;
    files[numbered(i.want, n)] = bodyBytes(i);
  }
  return files;
}

/** A path as a computer will take it: Windows refuses more in a name than My Documents does. */
export function diskPath(path: string): string {
  return path
    .split("/")
    .map((part) => {
      const p = part
        .replace(/[\\:*?"<>|\u0000-\u001f\u007f]/g, "_")
        .replace(/^\s+/, "")
        .replace(/[. ]+$/, "");
      return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p) ? `_${p}` : p || "_";
    })
    .join("/");
}

/** A document's copy in the folder: what Axiom put there, so it can tell its own file from anyone else's. */
export type Copy = {
  made: number;
  sig: string;
  /** Its path in the folder. */
  to: string;
  /** SHA-256 of what was written, and the file's size and date just after. */
  sha: string;
  size: number;
  at: number;
  /** What's being written now; still here on the next visit if the page closed in the middle. */
  next?: string;
  /** The file was there already with these very contents: as good as a copy, but not Axiom's to change. */
  theirs?: boolean;
};

/** Whether the copy is of this document as it is now, by the record alone. The Scratchpad can't be told that way (`sha`). */
export const upToDate = (i: BackupItem, c: Copy | undefined, sha?: string) =>
  Boolean(c && c.made === i.made && c.next === undefined && (i.sig ? c.sig === i.sig : c.sha === sha));

/** Whether the file in the folder is still the one Axiom put there, so it may be replaced. */
export const isOurs = (c: Copy, there: { sha: string; size: number }) =>
  !c.theirs && (there.sha === c.sha || there.sha === c.next || (there.size === 0 && c.next !== undefined));

/** A Scratchpad with nothing worked in it: never written over a copy that has something. */
export const isBlank = (s: Saved) =>
  !s.definitions.length &&
  s.doc.pages.every((p) =>
    p.kind === "calculator" ? !p.history.length : p.kind === "graphs" && !p.geo && !p.image && Object.values(p).every((v) => !Array.isArray(v) || !v.length),
  );

export const WEEK = 7 * 86_400_000;
/** How long without a backup before a reminder, and between two of them. */
export const REMIND_EVERY = 2 * WEEK;

/**
 * Whether to remind the student to back up: something they made or changed
 * here isn't in a backup, and there's been none for two weeks (or none ever,
 * and the oldest such work is two weeks old). An upload that was never
 * edited is still a file somewhere else, so it doesn't count.
 */
export function reminderDue(recs: Pick<FileRecord, "type" | "modified" | "bytes" | "edited">[], o: { now: number; backedUp?: number; reminded?: number; off?: boolean }): boolean {
  if (o.off || o.now - (o.reminded ?? 0) < REMIND_EVERY) return false;
  const changed = recs.filter((r) => r.type === "file" && (!r.bytes || r.edited) && r.modified > (o.backedUp ?? 0)).map((r) => r.modified);
  if (!changed.length) return false;
  return o.now - (o.backedUp ?? Math.min(...changed)) >= REMIND_EVERY;
}

export type Told = { problem: string; at: number };
/** A stopped folder backup is told once, and again only if it's still stopped a week later. */
export const noticeDue = (told: Told | undefined, problem: string, now: number) => !told || told.problem !== problem || now - told.at >= WEEK;

/** "today at 14:02", "yesterday at 09:15", "3 December at 17:40". */
export function whenSaid(at: number, now = Date.now()): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const day = (t: number) => new Date(t).toDateString();
  if (day(at) === day(now)) return `today at ${time}`;
  if (day(at) === day(new Date(now).setDate(new Date(now).getDate() - 1))) return `yesterday at ${time}`;
  const year = d.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" as const };
  return `${d.toLocaleDateString([], { day: "numeric", month: "long", ...year })} at ${time}`;
}
