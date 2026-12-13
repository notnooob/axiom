// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { ADMIN_NAME, WORDS, hashId, nameOf } from "./names";
import { countByStatus, column, plain, posBetween, rank, similar } from "./rank";
import { draftOf, type PostSummary } from "./types";

const H = 3_600_000;
const NOW = 1_000 * H;
const post = (id: number, o: Partial<PostSummary> = {}): PostSummary => ({
  id, title: `Post ${id}`, tag: "feature", excerpt: "", mine: false, name: "Calm Otter", admin: false, status: "open", statusAt: null, dupOf: null,
  pos: 0, created: NOW - H, votes: 0, comments: 0, voted: false, ...o,
});

describe("names", () => {
  it("gives the same id the same two-word name, and different ids (usually) different ones", async () => {
    const a = nameOf(await hashId("browser-one-1234567"));
    expect(a).toBe(nameOf(await hashId("browser-one-1234567")));
    expect(a.split(" ")).toHaveLength(2);
    const names = new Set(await Promise.all(Array.from({ length: 50 }, async (_, i) => nameOf(await hashId(`id-${i}-abcdefghijkl`)))));
    expect(names.size).toBeGreaterThan(45);
  });
  it("can never come out as Axiom", () => {
    expect([...WORDS.ADJECTIVES, ...WORDS.ANIMALS].some((w) => w.toLowerCase() === ADMIN_NAME.toLowerCase())).toBe(false);
    expect(new Set(WORDS.ADJECTIVES).size).toBe(WORDS.ADJECTIVES.length);
    expect(new Set(WORDS.ANIMALS).size).toBe(WORDS.ANIMALS.length);
  });
});

describe("rank", () => {
  it("sinks locked requests below open ones whatever the sort", () => {
    const list = rank([post(1, { status: "completed", votes: 99 }), post(2, { votes: 1 })], "top", [], "", NOW);
    expect(list.map((p) => p.id)).toEqual([2, 1]);
  });
  it("lets a fresh idea trend above an old one with more votes", () => {
    const list = rank([post(1, { votes: 10, created: NOW - 2000 * H }), post(2, { votes: 3, created: NOW - 2 * H })], "trending", [], "", NOW);
    expect(list[0]!.id).toBe(2);
  });
  it("filters by status and search, and counts what the search leaves", () => {
    const posts = [post(1, { title: "Dark mode" }), post(2, { title: "Graph dark theme", status: "planned" }), post(3, { title: "Matrices" })];
    expect(rank(posts, "recent", ["planned"], "", NOW).map((p) => p.id)).toEqual([2]);
    expect(rank(posts, "recent", [], "DARK", NOW)).toHaveLength(2);
    expect(countByStatus(posts, "dark")).toEqual({ open: 1, planned: 1 });
  });
  it("finds open requests with titles like one being typed", () => {
    const posts = [post(1, { title: "Dark mode for graphs" }), post(2, { title: "Dark mode", status: "rejected" }), post(3, { title: "Matrices" })];
    expect(similar(posts, "a dark theme").map((p) => p.id)).toEqual([1]);
    expect(similar(posts, "ab")).toEqual([]);
  });
});

describe("roadmap order", () => {
  it("orders a column by place and drops between neighbours", () => {
    const posts = [post(1, { status: "planned", pos: 2 }), post(2, { status: "planned", pos: -1 }), post(3, { status: "started" })];
    expect(column(posts, "planned").map((p) => p.id)).toEqual([2, 1]);
    expect(posBetween(-1, 2)).toBe(0.5);
    expect(posBetween(undefined, -1)).toBe(-2);
    expect(posBetween(2, undefined)).toBe(3);
    expect(posBetween(undefined, undefined)).toBe(0);
  });
});

describe("excerpts", () => {
  it("shows Markdown as plain words", () => {
    expect(plain("## Graphs\n\n- **Bold** and _snake_case_ with `code`\n> a [link](https://x.y) ![pic](/a.png)\n```\nskip()\n```\n1. done")).toBe("Graphs Bold and _snake_case_ with code a link pic done");
  });
});

describe("a report Axiom started", () => {
  it("reads its tag and description from the fragment", () => {
    const hash = `#${new URLSearchParams({ tag: "bug", body: "**What happened:**\n\n- Axiom: v0.4.1" })}`;
    expect(draftOf(hash)).toEqual({ tag: "bug", body: "**What happened:**\n\n- Axiom: v0.4.1" });
  });

  it("ignores a fragment that isn't one", () => {
    expect(draftOf("")).toBeNull();
    expect(draftOf("#tag=spam&body=x")).toBeNull();
  });
});
