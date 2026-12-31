// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { KeyQueue, MOST_WAITING } from "./key-queue";

const drain = (q: KeyQueue) => {
  for (let run = q.take(); run; run = q.take()) run();
};

describe("The keys waiting for the calculator", () => {
  it("are done in the order they came, and what one of them adds goes last", () => {
    const q = new KeyQueue();
    const did: string[] = [];
    q.push(() => did.push("x"));
    q.push(() => {
      did.push("enter");
      q.push(() => did.push("later"));
    });
    q.push(() => did.push("y"));
    expect(q.size).toBe(3);
    drain(q);
    expect(did).toEqual(["x", "enter", "y", "later"]);
  });

  it("are gone once they're cleared", () => {
    const q = new KeyQueue();
    q.push(() => expect.unreachable());
    q.clear();
    expect(q.take()).toBeUndefined();
  });

  it("stop at the most there's room for, with none taken again until all are done", () => {
    const q = new KeyQueue();
    for (let i = 0; i < MOST_WAITING; i++) expect(q.push(() => undefined)).toBe(true);
    expect(q.push(() => undefined)).toBe(false);
    q.take();
    // Room for one now, but the key before it was lost.
    expect(q.push(() => undefined)).toBe(false);
    drain(q);
    expect(q.push(() => undefined)).toBe(true);
  });

  it("start afresh once a full queue is cleared", () => {
    const q = new KeyQueue();
    for (let i = 0; i <= MOST_WAITING; i++) q.push(() => undefined);
    q.clear();
    expect(q.push(() => undefined)).toBe(true);
  });
});
