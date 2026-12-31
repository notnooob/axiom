// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The folder backup: a folder on the student's computer that Axiom keeps a
 * copy of My Documents and the Scratchpad in (Settings ▸ Backup). This half
 * remembers the folder, decides when to write, and holds the state Settings
 * shows; backup-folder.ts does the writing. Chromium on a computer only.
 *
 * Every tab runs it, one at a time under a lock, each reading what's on
 * record afresh: a tab that finds another has done the work does nothing.
 * None of it runs during Press-to-Test.
 */
import { createStore, del, delMany, entries, get, set, update } from "idb-keyval";
import { load, setPref } from "../state/persist";
import { PTT } from "../state/ptt";
import { backupItems, isBlank, noticeDue, type Copy, type Told } from "./backup-plan";
import { copyInto, pending, type Problem } from "./backup-folder";
import { all, onChange } from "./store";

type Folder = {
  id: string;
  handle: FileSystemDirectoryHandle;
  on: boolean;
  /** When everything was last in the folder. */
  last?: number;
  problem?: Problem | null;
  /** The documents that couldn't be written. */
  failed?: string[];
  told?: Told;
};

export type BackupState = {
  /** The folder's name while the backup is on. */
  folder: string | null;
  working: boolean;
  problem: Problem | null;
  failed: string[];
  last?: number;
};

/** After the last change; and the longest a change waits while more keep coming. */
const IDLE = 4_000;
const LONGEST = 60_000;
const LOCK = "axiom-folder-backup";
const SCRATCHPAD = "Scratchpad.axiom";

const db = createStore("axiom-backup", "backup");
const FOLDER = "folder";
const copyKey = (id: string, key: string) => `copy:${id}:${key}`;

type Permissioned = FileSystemDirectoryHandle & {
  queryPermission?: (o: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (o: { mode: "readwrite" }) => Promise<PermissionState>;
};
type Picker = { showDirectoryPicker?: (o: { id: string; mode: "readwrite"; startIn: "documents" }) => Promise<FileSystemDirectoryHandle> };

/** Android's Chrome has the picker too, but its files aren't swapped in whole, so it gets the zip. */
export const canBackUpToFolder = () =>
  !PTT && typeof (window as Picker).showDirectoryPicker === "function" && "locks" in navigator && !/Android/i.test(navigator.userAgent);

let state: BackupState = { folder: null, working: false, problem: null, failed: [] };
const watchers = new Set<() => void>();
export const backupState = () => state;
export function watchBackup(fn: () => void): () => void {
  watchers.add(fn);
  return () => void watchers.delete(fn);
}
function show(next: Partial<BackupState>) {
  state = { ...state, ...next };
  watchers.forEach((fn) => fn());
}

const folder = () => get<Folder>(FOLDER, db);
/** Change the folder's record, unless it's another folder's by now. */
const note = (id: string, fields: Partial<Folder>) => update<Folder>(FOLDER, (f) => (f?.id === id ? { ...f, ...fields } : f)!, db);

const allowed = async (h: Permissioned) => (await h.queryPermission?.({ mode: "readwrite" })) === "granted";

let channel: BroadcastChannel | null = null;
let notice: ((problem: Problem, folder: string, failed: string[]) => void) | null = null;
/** What has changed since it was last written. A visit starts by checking everything. */
const due = { docs: true, scratch: true, verify: true };
let timer: ReturnType<typeof setTimeout> | undefined;
let waitingSince = 0;
let running = false;
let again = false;

/** Read the folder's record again: another tab may have changed it, and permission can go at any time. */
export async function refreshBackup(): Promise<void> {
  if (!canBackUpToFolder()) return;
  const f = await folder().catch(() => undefined);
  if (!f?.on) return show({ folder: null, problem: null, failed: [], last: undefined });
  const ok = await allowed(f.handle);
  show({ folder: f.handle.name, last: f.last, failed: f.failed ?? [], problem: ok ? (f.problem === "ask" ? null : (f.problem ?? null)) : "ask" });
}

function later(ms: number) {
  clearTimeout(timer);
  timer = setTimeout(() => void run(), ms);
}

function touched(what: "docs" | "scratch") {
  due[what] = true;
  if (!state.folder) return;
  const now = Date.now();
  waitingSince ||= now;
  later(Math.max(0, Math.min(IDLE, waitingSince + LONGEST - now)));
}
/** The Scratchpad was kept in this browser's storage. */
export const scratchpadKept = () => touched("scratch");

async function run(): Promise<void> {
  if (!canBackUpToFolder()) return;
  clearTimeout(timer);
  timer = undefined;
  waitingSince = 0;
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    await navigator.locks.request(LOCK, backUp);
  } catch (err) {
    console.warn("Folder backup:", err);
    show({ working: false });
  } finally {
    running = false;
  }
  if (again) {
    again = false;
    await run();
  }
}

async function backUp(): Promise<void> {
  const f = await folder();
  if (!f?.on) return show({ folder: null, problem: null, failed: [], last: undefined, working: false });
  const now = { ...due };
  due.docs = due.scratch = due.verify = false;
  let problem: Problem | null = null;
  let failed: string[] = [];
  let stopped = false;
  let done = false;
  try {
    const scratch = now.scratch ? load() : null;
    const items = backupItems(now.docs ? await all() : [], scratch && !isBlank(scratch) ? { [SCRATCHPAD]: scratch } : {});
    const prefix = copyKey(f.id, "");
    const copies = new Map((await entries<string, Copy>(db)).filter(([k]) => k.startsWith(prefix)).map(([k, c]) => [k.slice(prefix.length), c]));
    if (await allowed(f.handle)) {
      show({ working: true });
      const book = { copies, keep: (key: string, c: Copy) => (copies.set(key, c), set(copyKey(f.id, key), c, db)) };
      const go = async () => {
        const cur = await folder();
        stopped = !cur?.on || cur.id !== f.id;
        return !stopped;
      };
      ({ problem, failed } = await copyInto(f.handle, items, book, { verify: now.verify, go }));
    } else problem = "ask";
    if (stopped) return;
    if (problem) {
      const unsafe = (await pending(items, copies)).length > 0;
      const tell = unsafe && noticeDue(f.told, problem, Date.now());
      await note(f.id, { problem, failed, ...(tell ? { told: { problem, at: Date.now() } } : {}) });
      if (tell) notice?.(problem, f.handle.name, failed);
    } else {
      const last = Date.now();
      await note(f.id, { problem: null, failed: [], last, told: undefined });
      setPref("backedUp", last);
      done = true;
    }
  } finally {
    // Anything not written is still to do.
    if (!done) for (const k of ["docs", "scratch", "verify"] as const) due[k] ||= now[k];
    show({ working: false });
    await refreshBackup();
    channel?.postMessage("changed");
  }
}

/** Start keeping the folder up to date, if there is one. `tell` puts up the one quiet notice when it can't be. */
export function startFolderBackup(tell: (problem: Problem, folder: string, failed: string[]) => void): () => void {
  if (!canBackUpToFolder()) return () => undefined;
  notice = tell;
  channel = new BroadcastChannel("axiom-backup");
  channel.onmessage = () => void refreshBackup();
  const off = onChange(() => touched("docs"));
  const seen = () => {
    // Leaving: write now what's waiting. Coming back: a drive may be connected again.
    if (document.visibilityState === "hidden") {
      if (timer !== undefined && waitingSince) void run();
    } else if (state.folder && state.problem) later(IDLE);
  };
  document.addEventListener("visibilitychange", seen);
  // After the page has settled: the changes the last visit closed on, and copies that have gone missing.
  void refreshBackup().then(() => {
    if (state.folder && notice === tell) later(IDLE);
  });
  return () => {
    clearTimeout(timer);
    off();
    document.removeEventListener("visibilitychange", seen);
    channel?.close();
    channel = null;
    notice = null;
  };
}

/** Everything now, looking at each copy in the folder. */
export function backUpNow(): Promise<void> {
  due.docs = due.scratch = due.verify = true;
  return run();
}

/** Ask for a folder and start (or go on) backing up to it. False when the student closed the picker. */
export async function chooseFolder(): Promise<boolean> {
  let handle: FileSystemDirectoryHandle;
  try {
    handle = await (window as unknown as Required<Picker>).showDirectoryPicker({ id: "axiom-backup", mode: "readwrite", startIn: "documents" });
  } catch (err) {
    if ((err as Error).name === "AbortError") return false;
    throw err;
  }
  const old = await folder();
  // The same folder again: what's already there is still known to be Axiom's.
  if (old && (await old.handle.isSameEntry(handle).catch(() => false))) await set(FOLDER, { ...old, handle, on: true, problem: null, told: undefined } satisfies Folder, db);
  else {
    await set(FOLDER, { id: crypto.randomUUID(), handle, on: true } satisfies Folder, db);
    if (old) await forgetCopies(old.id);
  }
  await refreshBackup();
  void backUpNow();
  return true;
}

async function forgetCopies(id: string) {
  await delMany((await entries<string, unknown>(db)).map(([k]) => k).filter((k) => k.startsWith(copyKey(id, ""))), db);
}

/** Ask the browser for permission again, from a click. */
export async function allowFolder(): Promise<boolean> {
  const f = await folder();
  if (!f) return false;
  const ok = (await (f.handle as Permissioned).requestPermission?.({ mode: "readwrite" })) === "granted";
  await refreshBackup();
  if (ok) void backUpNow();
  return ok;
}

/** Stop. The folder keeps what's in it, and choosing it again carries on where this left off. */
export async function turnOffBackup(): Promise<void> {
  const f = await folder();
  if (f) await set(FOLDER, { ...f, on: false } satisfies Folder, db);
  await refreshBackup();
  channel?.postMessage("changed");
}

/** Restore Factory Defaults: the folder is forgotten, not touched. */
export async function forgetFolder(): Promise<void> {
  if (PTT) return;
  await del(FOLDER, db);
  await delMany((await entries<string, unknown>(db)).map(([k]) => k), db);
}
