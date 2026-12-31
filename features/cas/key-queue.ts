// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What's typed while the calculator is still working on an entry, kept to be
 * done in order once it's free: x:=5 Enter x+y Enter is two entries however
 * fast it's typed. (The handheld drops every key while it works.) Once it's
 * full it takes nothing more until it has emptied: a line that lost its middle
 * would run together with the next one.
 */
export const MOST_WAITING = 500;

export class KeyQueue {
  private waiting: (() => void)[] = [];
  private full = false;

  get size(): number {
    return this.waiting.length;
  }

  /** Something to do later; false when there's no room, and it's dropped. */
  push(run: () => void): boolean {
    if (this.waiting.length >= MOST_WAITING) this.full = true;
    if (this.full) return false;
    this.waiting.push(run);
    return true;
  }

  /** The next thing to do. */
  take(): (() => void) | undefined {
    const next = this.waiting.shift();
    if (!this.waiting.length) this.full = false;
    return next;
  }

  clear() {
    this.waiting = [];
    this.full = false;
  }
}
