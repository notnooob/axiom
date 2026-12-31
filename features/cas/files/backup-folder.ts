// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Bringing a folder on the computer up to date with My Documents. Nothing in
 * the folder is ever deleted, and only a file Axiom wrote itself, and that
 * nobody has changed since, is replaced: anything else in the way gets the
 * document a new name beside it. A file is written whole or not at all (the
 * browser writes to one side and swaps it in as it closes).
 */
import { bodyBytes, diskPath, isOurs, numbered, upToDate, type BackupItem, type Copy } from "./backup-plan";
import { writeBytes } from "./disk";

/** ask: the browser wants permission again; gone: no such folder; full: no room; failed: some files couldn't be written. */
export type Problem = "ask" | "gone" | "full" | "failed";

export type Ledger = { copies: Map<string, Copy>; keep(key: string, c: Copy): Promise<void> };

const isError = (err: unknown, ...names: string[]) => names.includes((err as Error | undefined)?.name ?? "");

export async function digest(bytes: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The folder a path is in. A file already using a folder's name gets the folder a new one. */
async function dirOf(root: FileSystemDirectoryHandle, path: string, create: boolean): Promise<FileSystemDirectoryHandle> {
  let dir = root;
  for (const part of path.split("/").slice(0, -1)) {
    for (let n = 1; ; n++) {
      try {
        dir = await dir.getDirectoryHandle(numbered(part, n), { create });
        break;
      } catch (err) {
        if (!isError(err, "TypeMismatchError")) throw err;
      }
    }
  }
  return dir;
}

const leaf = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** The file at a path: undefined when there's none, "folder" when a folder has the name. */
async function look(root: FileSystemDirectoryHandle, path: string): Promise<File | "folder" | undefined> {
  try {
    return await (await (await dirOf(root, path, false)).getFileHandle(leaf(path))).getFile();
  } catch (err) {
    if (isError(err, "NotFoundError")) return undefined;
    if (isError(err, "TypeMismatchError")) return "folder";
    throw err;
  }
}

const shaOf = async (f: File) => digest(new Uint8Array(await f.arrayBuffer()));

async function exists(root: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    for await (const _ of root as unknown as AsyncIterable<unknown>) break;
    return true;
  } catch (err) {
    if (isError(err, "NotAllowedError", "SecurityError")) throw err;
    return false;
  }
}

async function copyOne(root: FileSystemDirectoryHandle, i: BackupItem, book: Ledger): Promise<void> {
  const bytes = bodyBytes(i);
  const sha = await digest(bytes);
  const old = book.copies.get(i.key);
  const mine = old?.made === i.made ? old : undefined;
  const base = { made: i.made, sig: i.sig, sha };

  const write = async (to: string, replaces?: string) => {
    // Noted before it's done: if the page closes in the middle, what's left there is known to be Axiom's.
    await book.keep(i.key, { made: i.made, sig: "", to, sha: replaces ?? "", size: 0, at: 0, next: sha });
    const dir = await dirOf(root, to, true);
    const h = await dir.getFileHandle(leaf(to), { create: true });
    try {
      await writeBytes(h, bytes);
    } catch (err) {
      // The empty file made for a new copy goes; an older copy is still whole.
      if (!replaces && (await h.getFile().catch(() => null))?.size === 0) await dir.removeEntry(leaf(to)).catch(() => undefined);
      throw err;
    }
    const f = await h.getFile();
    await book.keep(i.key, { ...base, to, size: f.size, at: f.lastModified });
  };

  if (mine) {
    const there = await look(root, mine.to);
    if (!there && !mine.theirs) return write(mine.to);
    if (there && there !== "folder") {
      const has = { sha: await shaOf(there), size: there.size };
      if (has.sha === sha) return book.keep(i.key, { ...base, to: mine.to, size: there.size, at: there.lastModified, ...(mine.theirs ? { theirs: true } : {}) });
      if (isOurs(mine, has)) return write(mine.to, has.sha);
    }
  }
  // Names other documents' copies have; a computer's names often ignore capitals.
  const taken = new Set([...book.copies].filter(([k]) => k !== i.key).map(([, c]) => c.to.toLowerCase()));
  const want = diskPath(i.want);
  for (let n = 1; ; n++) {
    const to = numbered(want, n);
    if (taken.has(to.toLowerCase())) continue;
    const there = await look(root, to);
    if (!there) return write(to);
    if (there !== "folder" && there.size === bytes.length && (await shaOf(there)) === sha) return book.keep(i.key, { ...base, to, size: there.size, at: there.lastModified, theirs: true });
  }
}

/** Whether the copy that should be in the folder is there as it was left. */
async function intact(root: FileSystemDirectoryHandle, c: Copy): Promise<boolean> {
  const there = await look(root, c.to);
  if (!there || there === "folder") return false;
  return there.size === c.size && (there.lastModified === c.at || (await shaOf(there)) === c.sha);
}

/** The items whose copy isn't up to date, as far as the record knows. */
export async function pending(items: BackupItem[], copies: Map<string, Copy>): Promise<BackupItem[]> {
  const out: BackupItem[] = [];
  for (const i of items) if (!upToDate(i, copies.get(i.key), i.sig ? undefined : await digest(bodyBytes(i)))) out.push(i);
  return out;
}

/**
 * Write what's out of date, one file at a time. `verify` also looks for
 * copies someone has moved or changed. `go` is asked before each file: false
 * stops (the backup was turned off, or another folder chosen).
 */
export async function copyInto(
  root: FileSystemDirectoryHandle,
  items: BackupItem[],
  book: Ledger,
  o: { verify?: boolean; go?: () => Promise<boolean> } = {},
): Promise<{ problem: Problem | null; failed: string[] }> {
  const failed: string[] = [];
  try {
    if (!(await exists(root))) return { problem: "gone", failed };
    const due = new Set(await pending(items, book.copies));
    for (const i of items) {
      if (!due.has(i) && !o.verify) continue;
      if (o.go && !(await o.go())) break;
      try {
        const c = book.copies.get(i.key);
        if (due.has(i) || !c || !(await intact(root, c))) await copyOne(root, i, book);
      } catch (err) {
        if (isError(err, "NotAllowedError", "SecurityError", "QuotaExceededError")) throw err;
        if (!(await exists(root))) return { problem: "gone", failed };
        console.warn(`Backup: ${i.want} couldn't be written`, err);
        failed.push(leaf(i.want));
      }
    }
  } catch (err) {
    return { problem: isError(err, "QuotaExceededError") ? "full" : "ask", failed };
  }
  return { problem: failed.length ? "failed" : null, failed };
}
