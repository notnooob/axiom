// SPDX-License-Identifier: GPL-3.0-or-later
import type { CasDocument } from "./document";

/**
 * Whether a change to the document is one the student would have to save (the * before the
 * title, and "save changes?" on leaving). Moving to another page isn't one, nor is the engine's
 * bookkeeping: an opened file's variables going into the engine (pendingSym), or a problem's
 * definitions set aside while another problem is shown (problems). Checked on a real CX II CAS:
 * opening a file with variables and paging through it leaves it unchanged, and Close doesn't ask.
 */
// A Lists column's values are worked out again from its cells and formulas whenever the sheet
// recalculates (as an opened file's sheet does at once): a change there alone isn't the student's.
// Nor is moving a Graphs page's pointer with the arrows, what's selected there by clicking, or how many graphs a family turned out to have.
const content = (p: CasDocument["pages"][number]) =>
  JSON.stringify(p.kind === "lists" ? { ...p, cols: p.cols.map(({ values: _v, ...c }) => c) } : p.kind === "graphs" ? { ...p, ptr: undefined, picked: undefined, families: undefined } : p);

export function changesContent(prev: CasDocument, next: CasDocument): boolean {
  if (prev === next) return false;
  const { active: _a, pendingSym: _p, problems: _q, ...a } = prev;
  const { active: _b, pendingSym: _r, problems: _s, ...b } = next;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof typeof a>;
  for (const k of keys) {
    // The pages array is rebuilt on most updates: a page that's the same object hasn't changed.
    if (k === "pages") {
      if (a.pages.length !== b.pages.length || a.pages.some((p, i) => p !== b.pages[i] && content(p) !== content(b.pages[i]!))) return true;
    } else if (a[k] !== b[k] && JSON.stringify(a[k]) !== JSON.stringify(b[k])) return true;
  }
  return false;
}
