// SPDX-License-Identifier: GPL-3.0-or-later
/** Handheld Extended's own logic, without a cable: sizes, sync plans, duplicates and the backup zip. */
import { describe, expect, it } from "vitest";
import {
  backupZip,
  batteryNote,
  biggest,
  crumbs,
  doubtful,
  duplicates,
  eta,
  foldersOf,
  folderUse,
  hashBytes,
  hwName,
  onOneLine,
  osNote,
  planSync,
  ticked,
  readBackup,
  size,
  speed,
  warnRoom,
  type LocalCopy,
} from "./logic";
import { parse } from "../../math/ast";
import { astToRow, chars } from "../../math/tree";

describe("sizes and speeds", () => {
  it("reads sizes the way a person does", () => {
    expect([size(0), size(999), size(2048), size(5 * 1024 ** 2), size(2 * 1024 ** 3)]).toEqual(["0 B", "999 B", "2 KB", "5.0 MB", "2.00 GB"]);
  });

  it("works out a rate and what's left", () => {
    expect(speed(1000, 500)).toBe(2000);
    expect(speed(1000, 0)).toBe(0);
    expect(eta(1000, 4000, 500)).toBe("2s left");
    expect(eta(1000, 130_000, 500)).toBe("1m 5s left");
    expect(eta(4000, 4000, 500)).toBe("");
  });

  it("breaks a path into the folders to click back through", () => {
    expect(crumbs("/a/b/c")).toEqual([
      { name: "a", path: "/a" },
      { name: "b", path: "/a/b" },
      { name: "c", path: "/a/b/c" },
    ]);
    expect(crumbs("/")).toEqual([]);
  });
});

describe("what to send and what to bring back", () => {
  const THEN = 1_700_000_000;
  const seen = { size: 10, date: THEN, hash: "a" };
  const local = (name: string, over: Partial<LocalCopy> = {}): LocalCopy => ({ path: `My Documents/Handheld/${name}`, calc: `/${name}`, size: 10, modified: 0, seen, changed: false, ...over });
  const there = (name: string, size = 10, date = THEN) => ({ path: `/${name}`, size, date });
  const actions = (l: LocalCopy[], r: ReturnType<typeof there>[], read?: Map<string, boolean>) => planSync(l, r, read).map((x) => [x.name, x.action]);

  it("ticks what has changed on one side, but not a document the handheld no longer has", () => {
    const rows = planSync([local("mine.tns", { changed: true }), local("gone.tns"), local("gone too.tns", { changed: true }), local("no.tns", { changed: true, refused: true })], [there("mine.tns"), there("new.tns"), there("no.tns")]);
    expect(ticked(rows)).toEqual(["/mine.tns", "/new.tns"]);
  });

  it("says what the handheld no longer has, brings back what's only there, and leaves what matches", () => {
    expect(actions([local("a.tns"), local("b.tns")], [there("a.tns"), there("c.tns")])).toEqual([
      ["a.tns", "same"],
      ["b.tns", "gone"],
      ["c.tns", "fetch"],
    ]);
  });

  it("moves whichever side has changed since the two last matched, and neither when both have", () => {
    const mine = { changed: true };
    expect(actions([local("mine.tns", mine), local("theirs.tns"), local("two.tns", mine)], [there("mine.tns"), there("theirs.tns", 12), there("two.tns", 12)])).toEqual([
      ["mine.tns", "send"],
      ["theirs.tns", "fetch"],
      ["two.tns", "both"],
    ]);
  });

  it("asks for the bytes of a file its listing can't settle, and only those", () => {
    const here = [local("same.tns"), local("newer.tns"), local("older.tns"), local("bigger.tns"), local("undated.tns"), local("gone.tns")];
    const other = [there("same.tns"), there("newer.tns", 10, THEN + 60), there("older.tns", 10, THEN - 60), there("bigger.tns", 12, THEN + 60), there("undated.tns", 10, 1)];
    // A CX II gives some files a count rather than a date (1 for NspireLogs.zip).
    expect(doubtful(here, other).map((l) => l.calc)).toEqual(["/newer.tns", "/older.tns", "/undated.tns"]);
  });

  it("goes by what the bytes said, and takes one that couldn't be read as changed", () => {
    const mine = { changed: true };
    const read = new Map([
      ["/changed.tns", true],
      ["/not.tns", false],
    ]);
    const older = ["changed.tns", "not.tns", "unread.tns"].map((n) => there(n, 10, THEN - 60));
    expect(actions([local("changed.tns", mine), local("not.tns", mine), local("unread.tns", mine)], older, read)).toEqual([
      ["changed.tns", "both"],
      ["not.tns", "send"],
      ["unread.tns", "both"],
    ]);
  });
});

describe("storage", () => {
  it("finds copies by their bytes", () => {
    const a = hashBytes(Uint8Array.of(1, 2, 3));
    const b = hashBytes(Uint8Array.of(1, 2, 4));
    expect(a).not.toBe(b);
    expect(hashBytes(Uint8Array.of(1, 2, 3))).toBe(a);
    const groups = duplicates([
      { path: "/x.tns", size: 3, hash: a },
      { path: "/y.tns", size: 3, hash: a },
      { path: "/z.tns", size: 3, hash: b },
      { path: "/w.tns", size: 3, hash: b },
      { path: "/v.tns", size: 3, hash: b },
    ]);
    expect(groups.map((g) => g.map((f) => f.path))).toEqual([
      ["/z.tns", "/w.tns", "/v.tns"],
      ["/x.tns", "/y.tns"],
    ]);
  });

  it("adds up each folder's own files and lists the biggest", () => {
    const files = [
      { path: "/a/one.tns", size: 10 },
      { path: "/a/two.tns", size: 5 },
      { path: "/b/three.tns", size: 100 },
    ];
    expect(folderUse(files)).toEqual([
      { path: "/b", bytes: 100, files: 1 },
      { path: "/a", bytes: 15, files: 2 },
    ]);
    expect(biggest(files, 1)).toEqual([{ path: "/b/three.tns", size: 100 }]);
  });
});

describe("backup", () => {
  it("round-trips a whole handheld, folders before what's in them", () => {
    const zip = backupZip([
      { path: "/Examples/Welcome.tns", bytes: Uint8Array.of(1, 2, 3) },
      { path: "/Homework.tns", bytes: Uint8Array.of(9) },
    ]);
    const back = readBackup(zip);
    expect(back.map((f) => f.path)).toEqual(["/Homework.tns", "/Examples/Welcome.tns"]);
    expect([...back[1]!.bytes]).toEqual([1, 2, 3]);
    expect(foldersOf(back.map((f) => f.path))).toEqual(["/Examples"]);
  });
});

describe("the device in words", () => {
  it("names the model", () => {
    expect(hwName(8)).toBe("TI-Nspire CX II CAS");
    expect(hwName(99)).toBe("TI-Nspire (hardware 99)");
  });

  it("only warns about an OS that's too old, and a low battery before a big send", () => {
    expect(osNote("5.3.0.564")).toBeNull();
    expect(osNote("2.1.0.1")).toMatch(/older than 3.0/);
    expect(batteryNote("low", false, 2 * 1024 * 1024)).toMatch(/low/);
    expect(batteryNote("low", true, 2 * 1024 * 1024)).toBeNull();
    expect(batteryNote("low", false, 1024)).toBeNull();
  });

  it("leaves room over what's written", () => {
    expect(warnRoom(200_000, 100_000)).toBeNull();
    expect(warnRoom(100_000, 100_000)).toMatch(/room/);
  });
});

describe("an entry in a look inside", () => {
  it("has only the brackets it needs", () => {
    for (const text of ["factor(x^3-7*x+6)", "expand((2*x-1)^4)", "x^(n+1)/3", "2^(-1)"]) expect(onOneLine(astToRow(parse(text)))).toBe(text);
  });

  it("that can't be read as maths is as it was typed", () => {
    expect(onOneLine(chars("2+("))).toBe("2+(");
  });
});
