// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What Sync compares, and what it does with one document once it's chosen: its
 * copy here sent as it is now, or the handheld's brought back in its place.
 * Either stops, saying why, rather than lose changes the other side doesn't have.
 */
import * as files from "../../files/store";
import { changedThere, hashBytes } from "../../link/seen";
import { droppedMessage, exportDocument, leftOut } from "../../tns/export";
import type { HandheldLink } from "../api";
import { doubtful, localCopy, planSync, type RemoteCopy, type SyncRow } from "./logic";

type Progress = (done: number, total: number) => void;

/** Every file on the handheld, by path, however deep. */
async function everything(link: HandheldLink, dir = "/", out: RemoteCopy[] = [], depth = 0) {
  if (depth > 6) return out;
  for (const e of await link.list(dir)) {
    const p = `${dir === "/" ? "" : dir}/${e.name}`;
    if (e.dir) await everything(link, p, out, depth + 1);
    else out.push({ path: p, size: e.size, date: e.date });
  }
  return out;
}

/**
 * Both sides compared. A listing settles almost every document; one whose date
 * isn't the one last seen is read (the handheld dates a file it's sent later than
 * the sending, and its clock can be set back), and noted when it's the same after
 * all, so it isn't read again.
 */
export async function compare(link: HandheldLink, progress?: Progress): Promise<SyncRow[]> {
  const [all, there] = await Promise.all([files.all(), everything(link)]);
  const remote = there.filter((r) => /\.tns$/i.test(r.path));
  const local = all.filter((r) => r.type === "file" && r.calc && /\.tns$/i.test(r.calc)).map(localCopy);
  const read = new Map<string, boolean>();
  const ask = doubtful(local, remote);
  for (const [i, l] of ask.entries()) {
    progress?.(i, ask.length);
    const bytes = await link.read(l.calc).catch((e: unknown) => {
      if (link.gone) throw e;
      return null; // One it won't give up counts as changed; the rest are still compared.
    });
    const same = bytes !== null && hashBytes(bytes) === l.seen!.hash;
    read.set(l.calc, !same);
    if (same) await files.patch(l.path, { calcSeen: { ...l.seen!, date: remote.find((r) => r.path === l.calc)!.date } });
  }
  return planSync(local, remote, read);
}

export type BackupFile = { path: string; bytes: Uint8Array };

/** A backup's files against the handheld's: the ones it hasn't got, and the ones it has another version of. A file that's the same is in neither, and isn't written again. */
export async function compareBackup(link: HandheldLink, backup: BackupFile[], progress?: Progress): Promise<{ missing: BackupFile[]; different: BackupFile[] }> {
  const there = new Map((await everything(link)).map((r) => [r.path.toLowerCase(), r]));
  const missing: BackupFile[] = [];
  const different: BackupFile[] = [];
  for (const [i, f] of backup.entries()) {
    progress?.(i, backup.length);
    const r = there.get(f.path.toLowerCase());
    if (!r) missing.push(f);
    else if (r.size !== f.bytes.length || hashBytes(await link.read(r.path)) !== hashBytes(f.bytes)) different.push(f);
  }
  return { missing, different };
}

/** The copy here, sent. A document changed here is written afresh, under Save's rule: not when something would be left out. Resolves with a warning to show, if any. */
export async function sendCopy(link: HandheldLink, row: SyncRow, progress?: Progress): Promise<string | null> {
  const rec = row.local && (await files.getFile(row.local.path));
  if (!rec) throw new Error(`${row.name} isn't in My Documents any more. Check again.`);
  let bytes = rec.edited ? undefined : rec.bytes;
  let warn: string | null = null;
  if (!bytes && rec.doc) {
    const r = await exportDocument(rec.doc.doc, rec.doc.settings, rec.doc.definitions);
    if (r.dropped || leftOut(r)) throw new Error(`${row.name} on the handheld wasn't changed: ${droppedMessage(r, { rest: false })}`);
    bytes = r.bytes;
    warn = droppedMessage(r);
  }
  if (!bytes) throw new Error(`${row.name} has no file to send. Open and save it first.`);
  if (await changedThere(link, rec)) {
    // Its date goes, so the next comparison reads the file rather than believe a listing that looked the same.
    if (rec.calcSeen) await files.patch(rec.path, { calcSeen: { ...rec.calcSeen, date: 0 } });
    throw new Error(`Not sent: ${row.name} has changed on both sides.`);
  }
  await link.write(row.path, bytes, progress);
  await files.savedToHandheld(link, rec, bytes);
  return warn;
}

/** The handheld's copy, in place of the one here, or beside My Documents' others when there's none. open: the documents open here, whose old version a save would put back. */
export async function fetchCopy(link: HandheldLink, row: SyncRow, open: () => string[], progress?: Progress): Promise<void> {
  const local = row.local;
  /** Asked before the transfer, which can be slow, and again after it. */
  const check = async () => {
    if (!local) return;
    if (open().includes(local.path)) throw new Error(`${row.name} is open here. Close it, then bring it back.`);
    const rec = await files.getFile(local.path);
    if (rec && (rec.edited || rec.calcPending || rec.modified !== local.modified)) throw new Error(`${row.name} has changed here since it was compared. Check again.`);
  };
  await check();
  const bytes = await link.read(row.path, progress);
  await check();
  if (local) return files.replaceBytes(local.path, bytes, row.path, row.remote?.date);
  // Nothing here yet: it goes in My Documents/Handheld, as a document opened from the handheld would.
  const path = files.join(files.join(files.ROOT, "Handheld"), row.path.replace(/^\/+/, ""));
  await files.replaceBytes((await files.getFile(path)) ? files.join(files.parentOf(path), await files.freeName(files.parentOf(path), files.nameOf(path))) : path, bytes, row.path, row.remote?.date);
}
