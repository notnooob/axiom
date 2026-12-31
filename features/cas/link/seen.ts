// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The handheld's file as it was when it last matched the copy in My Documents:
 * its size, the date the handheld gave it, and a fingerprint of its bytes. It's
 * what tells a file changed on the handheld since from one that wasn't, before
 * anything goes over it. Pure apart from the link it's handed.
 */
import type { Entry } from "./navnet";

export type Seen = {
  size: number;
  /** The date the handheld listed, in seconds; 0 when it wasn't seen. */
  date: number;
  hash: string;
};

/** What a check needs of the handheld. */
export type SeenLink = { list(path: string): Promise<Entry[]>; read(path: string): Promise<Uint8Array> };

/** A document in My Documents that came from the handheld (FileRecord). `bytes` is the handheld's file as last read or written, so it stands in where nothing was kept yet. */
export type Copy = { calc?: string; calcSeen?: Seen; bytes?: Uint8Array };

/** A CX II gives some files a count where a date belongs (1 for NspireLogs.zip): a real one is after 2000. */
export const isDate = (date: number) => date > 946_684_800;

/** A cheap fingerprint: enough to tell a document from a changed one, or spot two copies of the same. */
export function hashBytes(b: Uint8Array): string {
  let a = 0x811c9dc5;
  let c = 0x01000193;
  for (let i = 0; i < b.length; i++) {
    a = Math.imul(a ^ b[i]!, 0x01000193) >>> 0;
    c = (Math.imul(c + b[i]!, 0x85ebca6b) ^ (b.length - i)) >>> 0;
  }
  return `${a.toString(16)}-${c.toString(16)}`;
}

export const seenAs = (bytes: Uint8Array, date = 0): Seen => ({ size: bytes.length, date, hash: hashBytes(bytes) });

export const lastSeen = (copy: Copy): Seen | undefined => copy.calcSeen ?? (copy.bytes && seenAs(copy.bytes));

/**
 * Whether a listed file is still the one last seen, going by its size and date
 * alone; null when only its bytes can tell. The handheld's clock can be set back,
 * so an older date says no more than a newer one.
 */
export function listedAsSeen(seen: Seen | undefined, e: { size: number; date: number }): boolean | null {
  if (seen && seen.size !== e.size) return false;
  return seen && isDate(e.date) && seen.date === e.date ? true : null;
}

/** The file listed at a path now, whatever case its name is in; undefined when there's none. */
export async function fileAt(link: Pick<SeenLink, "list">, path: string): Promise<Entry | undefined> {
  const at = path.lastIndexOf("/");
  const name = path.slice(at + 1);
  const files = (await link.list(path.slice(0, at) || "/")).filter((e) => !e.dir);
  return files.find((e) => e.name === name) ?? files.find((e) => e.name.toLowerCase() === name.toLowerCase());
}

/**
 * Whether writing this copy's file on the handheld would go over something the
 * copy never had. Its bytes are read back rather than its listing believed: it's
 * about to be replaced. False when there's no file there.
 */
export async function changedThere(link: SeenLink, copy: Copy): Promise<boolean> {
  const e = copy.calc ? await fileAt(link, copy.calc) : undefined;
  if (!e) return false;
  const seen = lastSeen(copy);
  const at = copy.calc!.slice(0, copy.calc!.lastIndexOf("/") + 1) + e.name;
  return listedAsSeen(seen, e) === false || !seen || hashBytes(await link.read(at)) !== seen.hash;
}

/** What to ask before a file goes to `path` on the handheld: null when nothing is there. copies: My Documents, for the one this path belongs to. */
export async function replaceQuestion(link: SeenLink, path: string, copies: Copy[]): Promise<string | null> {
  if (!(await fileAt(link, path))) return null;
  const name = path.slice(path.lastIndexOf("/") + 1);
  const copy = copies.find((c) => c.calc?.toLowerCase() === path.toLowerCase());
  return copy && (await changedThere(link, copy))
    ? `${name} has changed on the handheld since your copy in My Documents was made. Replace it and lose those changes?`
    : `${name} is already on the handheld. Replace it?`;
}

/** Stops a rename or a move onto a name that's taken, whatever the handheld would do about it. from: the file itself, which may change its name's case. */
export async function freeAt(link: Pick<SeenLink, "list">, to: string, from?: string): Promise<void> {
  if (from?.toLowerCase() !== to.toLowerCase() && (await fileAt(link, to))) throw new Error(`${to.slice(to.lastIndexOf("/") + 1)} is already there. Nothing was replaced.`);
}
