// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { strFromU8, strToU8 } from "fflate";
import { DEFAULT_SETTINGS } from "../engine/evaluate";
import { newDocument } from "../state/document";
import type { Saved } from "../state/persist";
import { copyInto, type Ledger } from "./backup-folder";
import { backupItems, diskPath, isBlank, noticeDue, numbered, REMIND_EVERY, reminderDue, WEEK, whenSaid, zipMembers, type Copy } from "./backup-plan";
import { axiomName, readAxiom } from "./share";
import type { FileRecord } from "./store";

const saved = (title: string): Saved => ({ doc: { ...newDocument("calculator"), title }, settings: DEFAULT_SETTINGS, definitions: ["a:=1"] });
const doc = (path: string, title: string, o: Partial<FileRecord> = {}): FileRecord => ({ path: `My Documents/${path}`, type: "file", size: 1, modified: 1, made: 1, doc: saved(title), ...o });
const upload = (path: string, text: string, o: Partial<FileRecord> = {}): FileRecord => ({ path: `My Documents/${path}`, type: "file", size: text.length, modified: 1, made: 1, bytes: strToU8(text), ...o });

const fail = (name: string) => Object.assign(new Error(name), { name });

/** A folder in memory, with the browser's rules: a file changes only when its writer closes. */
class Dir {
  kind = "directory" as const;
  dirs = new Map<string, Dir>();
  files = new Map<string, { text: string; at: number }>();
  /** What goes wrong next: every write, or everything. */
  broken: { write?: string; all?: string } = {};
  static clock = 1;
  constructor(public name = "Backup", public top?: Dir) {}
  get trouble() {
    return (this.top ?? this).broken;
  }
  async *[Symbol.asyncIterator]() {
    if (this.trouble.all) throw fail(this.trouble.all);
    yield* [...this.dirs.keys(), ...this.files.keys()];
  }
  async getDirectoryHandle(name: string, o?: { create?: boolean }) {
    if (this.trouble.all) throw fail(this.trouble.all);
    if (this.files.has(name)) throw fail("TypeMismatchError");
    if (!this.dirs.has(name)) {
      if (!o?.create) throw fail("NotFoundError");
      this.dirs.set(name, new Dir(name, this.top ?? this));
    }
    return this.dirs.get(name)!;
  }
  async getFileHandle(name: string, o?: { create?: boolean }) {
    if (this.dirs.has(name)) throw fail("TypeMismatchError");
    if (!this.files.has(name)) {
      if (!o?.create) throw fail("NotFoundError");
      this.files.set(name, { text: "", at: Dir.clock++ });
    }
    return {
      getFile: async () => {
        const f = this.files.get(name)!;
        return Object.assign(new Blob([f.text]), { lastModified: f.at, name });
      },
      createWritable: async () => {
        let text = "";
        return {
          write: async (b: Uint8Array) => {
            if (this.trouble.write) throw fail(this.trouble.write);
            text = strFromU8(b);
          },
          close: async () => void this.files.set(name, { text, at: Dir.clock++ }),
          abort: async () => undefined,
        };
      },
    };
  }
  async removeEntry(name: string) {
    this.files.delete(name);
  }
  put(name: string, text: string) {
    this.files.set(name, { text, at: Dir.clock++ });
  }
  /** Every file, by path. */
  tree(at = ""): Record<string, string> {
    return Object.assign(Object.fromEntries([...this.files].map(([n, f]) => [at + n, f.text])), ...[...this.dirs].map(([n, d]) => d.tree(`${at}${n}/`)));
  }
}

const ledger = (): Ledger => {
  const copies = new Map<string, Copy>();
  return { copies, keep: async (k, c) => void copies.set(k, c) };
};
const run = (dir: Dir, recs: FileRecord[], book: Ledger, o: Parameters<typeof copyInto>[3] = {}, extra: Record<string, Saved> = {}) =>
  copyInto(dir as unknown as FileSystemDirectoryHandle, backupItems(recs, extra), book, o);
const titleOf = (text: string | undefined) => readAxiom(text ?? "")?.doc.title;

describe("what a backup holds", () => {
  it("keeps an upload's bytes until it's edited, and the rest as .axiom files", () => {
    const items = backupItems([{ path: "My Documents/Maths", type: "folder", size: 0, modified: 1 }, upload("Maths/a.tns", "TI"), upload("b.tns", "TI", { edited: true, doc: saved("b") }), doc("Game.py", "g")], { "Scratchpad.axiom": saved("Scratchpad") });
    expect(items.map((i) => i.want)).toEqual(["Maths/a.tns", "b.axiom", "Game.py.axiom", "Scratchpad.axiom"]);
  });
  it("takes the open document as it is now", () => {
    const [i] = backupItems([upload("a.tns", "TI", { doc: saved("old") })], {}, { path: "My Documents/a.tns", saved: saved("new") });
    expect(i!.want).toBe("a.axiom");
    expect((i!.body as Saved).doc.title).toBe("new");
  });
  it("drops nothing from the zip when two want one name", () => {
    const zip = zipMembers(backupItems([doc("Scratchpad.tns", "mine"), doc("Quiz.tns", "one"), doc("Quiz", "two")], { "Scratchpad.axiom": saved("Scratchpad") }));
    expect(Object.keys(zip)).toEqual(["Scratchpad.axiom", "Quiz.axiom", "Quiz (2).axiom", "Scratchpad (2).axiom"]);
  });
  it("numbers a name so it still restores as what it was", () => {
    expect(numbered("Quiz.axiom", 1)).toBe("Quiz.axiom");
    expect(axiomName(numbered("Game.py.axiom", 2))).toBe("Game (2).py");
    expect(numbered("No ext", 3)).toBe("No ext (3)");
  });
  it("makes names every computer takes", () => {
    expect(diskPath("Unit 1: limits?/a<b. /con.tns")).toBe("Unit 1_ limits_/a_b/_con.tns");
    expect(diskPath("Année 2/Übung √2.tns")).toBe("Année 2/Übung √2.tns");
  });
  it("knows an empty Scratchpad", () => {
    expect(isBlank({ ...saved("s"), definitions: [] })).toBe(true);
    expect(isBlank(saved("s"))).toBe(false);
  });
});

describe("the folder", () => {
  it("copies the folders and writes only what changed after that", async () => {
    const dir = new Dir();
    const book = ledger();
    const recs = [doc("Maths/Quiz.tns", "v1"), upload("b.tns", "TI")];
    const pad = { "Scratchpad.axiom": saved("Scratchpad") };
    expect(await run(dir, recs, book, {}, pad)).toEqual({ problem: null, failed: [] });
    expect(Object.keys(dir.tree()).sort()).toEqual(["Maths/Quiz.axiom", "Scratchpad.axiom", "b.tns"]);
    const at = [...dir.files.values()].map((f) => f.at);
    await run(dir, [doc("Maths/Quiz.tns", "v2", { modified: 2 }), recs[1]!], book, {}, pad);
    expect(titleOf(dir.tree()["Maths/Quiz.axiom"])).toBe("v2");
    expect([...dir.files.values()].map((f) => f.at)).toEqual(at);
  });
  it("leaves a file it didn't put there, and stays with its own name after", async () => {
    const dir = new Dir();
    dir.put("Quiz.axiom", "someone else's");
    const book = ledger();
    await run(dir, [doc("Quiz.tns", "v1")], book);
    await run(dir, [doc("Quiz.tns", "v2", { modified: 2 })], book);
    expect(dir.tree()["Quiz.axiom"]).toBe("someone else's");
    expect(titleOf(dir.tree()["Quiz (2).axiom"])).toBe("v2");
    expect(Object.keys(dir.tree())).toHaveLength(2);
  });
  it("leaves its own copy once someone has changed it", async () => {
    const dir = new Dir();
    const book = ledger();
    await run(dir, [doc("Quiz.tns", "v1")], book);
    dir.put("Quiz.axiom", "edited elsewhere");
    await run(dir, [doc("Quiz.tns", "v2", { modified: 2 })], book);
    expect(dir.tree()["Quiz.axiom"]).toBe("edited elsewhere");
    expect(titleOf(dir.tree()["Quiz (2).axiom"])).toBe("v2");
  });
  it("keeps the copies of deleted and renamed documents, even when the name is used again", async () => {
    const dir = new Dir();
    const book = ledger();
    await run(dir, [doc("A.tns", "first"), doc("B.tns", "b")], book);
    await run(dir, [doc("C.tns", "first", { modified: 2 }), doc("A.tns", "second", { made: 9, modified: 9 })], book);
    const t = dir.tree();
    expect(Object.fromEntries(Object.entries(t).map(([k, v]) => [k, titleOf(v)]))).toEqual({ "A.axiom": "first", "B.axiom": "b", "C.axiom": "first", "A (2).axiom": "second" });
  });
  it("doesn't write a fresh browser's work over an older backup", async () => {
    const dir = new Dir();
    await run(dir, [doc("Quiz.tns", "a year's work")], ledger(), {}, { "Scratchpad.axiom": saved("old") });
    await run(dir, [doc("Quiz.tns", "new", { made: 5 })], ledger(), {}, { "Scratchpad.axiom": saved("new") });
    const t = dir.tree();
    expect([titleOf(t["Quiz.axiom"]), titleOf(t["Quiz (2).axiom"]), titleOf(t["Scratchpad.axiom"]), titleOf(t["Scratchpad (2).axiom"])]).toEqual(["a year's work", "new", "old", "new"]);
  });
  it("counts a file with the same contents as the copy, but never writes over it", async () => {
    const dir = new Dir();
    dir.put("a.tns", "TI");
    const book = ledger();
    await run(dir, [upload("a.tns", "TI")], book);
    expect(Object.keys(dir.tree())).toEqual(["a.tns"]);
    await run(dir, [upload("a.tns", "TI 2", { modified: 2 })], book);
    expect(dir.tree()).toEqual({ "a.tns": "TI", "a (2).tns": "TI 2" });
  });
  it("puts back a copy that has gone, when it looks", async () => {
    const dir = new Dir();
    const book = ledger();
    await run(dir, [upload("a.tns", "TI")], book);
    dir.files.delete("a.tns");
    await run(dir, [upload("a.tns", "TI")], book);
    expect(dir.tree()).toEqual({});
    await run(dir, [upload("a.tns", "TI")], book, { verify: true });
    expect(dir.tree()).toEqual({ "a.tns": "TI" });
  });
  it("goes on with a copy the page closed on", async () => {
    const dir = new Dir();
    const book = ledger();
    const [i] = backupItems([upload("a.tns", "TI")], {});
    dir.put("a.tns", "");
    await book.keep(i!.key, { made: 1, sig: "", to: "a.tns", sha: "", size: 0, at: 0, next: "whatever it was going to be" });
    await run(dir, [upload("a.tns", "TI")], book);
    expect(dir.tree()).toEqual({ "a.tns": "TI" });
  });
  it("gives a document another place when a file has its folder's name", async () => {
    const dir = new Dir();
    dir.put("Maths", "a file");
    await run(dir, [upload("Maths/a.tns", "TI")], ledger());
    expect(dir.tree()).toEqual({ Maths: "a file", "Maths (2)/a.tns": "TI" });
  });
  it("keeps the old copy whole when the disk is full, and leaves no empty file", async () => {
    const dir = new Dir();
    const book = ledger();
    await run(dir, [upload("a.tns", "TI")], book);
    dir.broken.write = "QuotaExceededError";
    expect((await run(dir, [upload("a.tns", "TI 2", { modified: 2 }), upload("b.tns", "B")], book)).problem).toBe("full");
    expect((await run(dir, [upload("b.tns", "B")], book)).problem).toBe("full");
    expect(dir.tree()).toEqual({ "a.tns": "TI" });
    dir.broken = {};
    expect((await run(dir, [upload("a.tns", "TI 2", { modified: 2 }), upload("b.tns", "B")], book)).problem).toBeNull();
    expect(dir.tree()).toEqual({ "a.tns": "TI 2", "b.tns": "B" });
  });
  it("says why it stopped, and names what it couldn't write", async () => {
    const dir = new Dir();
    const recs = [upload("a.tns", "TI")];
    dir.broken = { all: "NotFoundError" };
    expect((await run(dir, recs, ledger())).problem).toBe("gone");
    dir.broken = { all: "NotAllowedError" };
    expect((await run(dir, recs, ledger())).problem).toBe("ask");
    dir.broken = { write: "NoModificationAllowedError" };
    expect(await run(dir, recs, ledger())).toEqual({ problem: "failed", failed: ["a.tns"] });
  });
  it("stops between files when it's turned off", async () => {
    const dir = new Dir();
    let asked = 0;
    await run(dir, [upload("a.tns", "A"), upload("b.tns", "B")], ledger(), { go: async () => ++asked < 2 });
    expect(dir.tree()).toEqual({ "a.tns": "A" });
  });
});

describe("reminders", () => {
  const now = 100 * WEEK;
  const made = (weeksAgo: number, o: Partial<FileRecord> = {}) => doc("a.tns", "a", { modified: now - weeksAgo * WEEK, ...o });
  it("waits two weeks from the last backup, or from the first work without one", () => {
    expect(reminderDue([made(1)], { now })).toBe(false);
    expect(reminderDue([made(3), made(0)], { now })).toBe(true);
    expect(reminderDue([made(0)], { now, backedUp: now - WEEK })).toBe(false);
    expect(reminderDue([made(0)], { now, backedUp: now - REMIND_EVERY })).toBe(true);
  });
  it("says nothing with nothing to lose", () => {
    expect(reminderDue([], { now })).toBe(false);
    expect(reminderDue([made(5)], { now, backedUp: now - 4 * WEEK })).toBe(false);
    expect(reminderDue([made(5, { bytes: strToU8("TI") })], { now })).toBe(false);
    expect(reminderDue([made(5, { bytes: strToU8("TI"), edited: true })], { now })).toBe(true);
  });
  it("comes once a period, and not at all when it's off", () => {
    expect(reminderDue([made(5)], { now, reminded: now - WEEK })).toBe(false);
    expect(reminderDue([made(5)], { now, reminded: now - REMIND_EVERY })).toBe(true);
    expect(reminderDue([made(5)], { now, off: true })).toBe(false);
  });
  it("tells of a stopped backup once, then weekly", () => {
    expect(noticeDue(undefined, "ask", now)).toBe(true);
    expect(noticeDue({ problem: "ask", at: now - 1 }, "ask", now)).toBe(false);
    expect(noticeDue({ problem: "ask", at: now - 1 }, "gone", now)).toBe(true);
    expect(noticeDue({ problem: "ask", at: now - WEEK }, "ask", now)).toBe(true);
  });
  it("says when", () => {
    const at = new Date(2026, 11, 27, 14, 2).getTime();
    expect(whenSaid(at, at + 1000)).toMatch(/^today at /);
    expect(whenSaid(new Date(2026, 11, 26, 23, 0).getTime(), at)).toMatch(/^yesterday at /);
    expect(whenSaid(new Date(2026, 11, 1).getTime(), at)).not.toMatch(/2026/);
  });
});
