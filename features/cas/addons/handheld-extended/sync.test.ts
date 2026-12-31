// SPDX-License-Identifier: GPL-3.0-or-later
/** Sync's moves between My Documents and a simulated CX II (link/fake-calc.ts), over the real link. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../engine/evaluate";
import * as files from "../../files/store";
import { FakeCalc } from "../../link/fake-calc";
import { Handheld } from "../../link/handheld";
import { NnseLink } from "../../link/transport";
import { newDocument, type CasDocument } from "../../state/document";
import type { Saved } from "../../state/persist";
import { decodeTns } from "../../tns/decode";
import { exportTns } from "../../tns/export";
import type { HandheldLink } from "../api";
import { changedThere, replaceQuestion } from "../../link/seen";
import { compare, compareBackup, fetchCopy, sendCopy } from "./sync";

const idb = vi.hoisted(() => new Map<string, unknown>());
vi.mock("idb-keyval", () => ({
  createStore: () => undefined,
  get: async (k: string) => structuredClone(idb.get(k)),
  set: async (k: string, v: unknown) => void idb.set(k, structuredClone(v)),
  setMany: async (all: [string, unknown][]) => all.forEach(([k, v]) => idb.set(k, structuredClone(v))),
  del: async (k: string) => void idb.delete(k),
  delMany: async (ks: string[]) => ks.forEach((k) => idb.delete(k)),
  entries: async () => [...idb].map(([k, v]) => [k, structuredClone(v)]),
}));

const CALC = "/Homework.tns";
const PATH = "My Documents/Handheld/Homework.tns";
/** The day the simulated handheld dates every file. */
const DATED = 1_700_000_000_000;
const DAY = 86_400_000;

/** A document of one Notes page saying this, as Axiom keeps it. */
const saying = (text: string): Saved => {
  const doc: CasDocument = newDocument("notes", "Homework");
  const page = doc.pages[0]!;
  if (page.kind === "notes") page.paras = [[text]];
  return { doc, settings: DEFAULT_SETTINGS, definitions: [] };
};
const tns = (s: Saved) => exportTns(s.doc, s.settings, s.definitions).bytes;
const WORDS = ["monday", "tuesday", "changes", "theirs"];
/** Which of the tests' words a .tns holds (reading it as a document needs a browser). */
const says = (bytes: Uint8Array) => WORDS.find((w) => [...decodeTns(bytes).xml.values()].join("").includes(w));

let calc: FakeCalc;
let link: HandheldLink;
beforeEach(async () => {
  idb.clear();
  calc = new FakeCalc();
  calc.files.clear();
  link = await Handheld.over(new NnseLink(calc.pipe, () => DATED), true);
});

/** The copy here, as opening the handheld's document left it that long after its date. */
async function opened(text: string, after = 0) {
  const bytes = tns(saying(text));
  calc.files.set(CALC, bytes);
  await files.put({ path: PATH, type: "file", bytes, size: bytes.length, modified: DATED + after, calc: CALC });
  await files.cacheImport(PATH, saying(text));
}
/** Sync's one row, both sides read as they are. */
const row = async () => (await compare(link))[0]!;
/** A document saved on the handheld itself: other words, as many bytes, dated whenever its clock says. */
function savedThere(date = DATED / 1000 + 600) {
  const was = calc.files.get(CALC)!;
  const now = Uint8Array.from(was);
  now[now.length - 1]! ^= 1;
  calc.files.set(CALC, now);
  calc.dates.set(CALC, date);
  return now;
}
/** The paths read from the handheld from now on. */
function reads() {
  const paths: string[] = [];
  const read = link.read.bind(link);
  link.read = (p, ...a) => (paths.push(p), read(p, ...a));
  return paths;
}
/** The document changed and saved here. */
async function edited(text = "changes") {
  await files.saveDoc(PATH, saying(text));
}
const closed = () => [];

describe("bringing the handheld's copy back", () => {
  it("opens as the handheld's, with nothing kept from the old one", async () => {
    await opened("monday", -DAY);
    calc.files.set(CALC, tns(saying("tuesday")));

    await fetchCopy(link, await row(), closed);

    const rec = (await files.getFile(PATH))!;
    expect(says(rec.bytes!)).toBe("tuesday");
    expect([rec.doc, rec.edited ?? false, rec.calc]).toEqual([undefined, false, CALC]);
    expect((await row()).action).toBe("same");
  });

  it("isn't offered over changes made here, whichever side is newer", async () => {
    await opened("monday", -2 * DAY);
    await files.saveDoc(PATH, saying("my own work"));
    idb.set(PATH, { ...(idb.get(PATH) as object), modified: DATED - DAY });
    calc.files.set(CALC, tns(saying("changed on the handheld as well")));

    expect((await row()).action).toBe("both");
  });

  it("stops when the copy here is saved after the two were compared", async () => {
    await opened("monday", -DAY);
    calc.files.set(CALC, tns(saying("tuesday")));
    const compared = await row();
    await files.saveDoc(PATH, saying("my own work"));

    await expect(fetchCopy(link, compared, closed)).rejects.toThrow(/has changed here/);
    expect((await files.getFile(PATH))!.edited).toBe(true);
  });

  it("stops while the document is open here", async () => {
    await opened("monday", -DAY);
    calc.files.set(CALC, tns(saying("tuesday")));

    await expect(fetchCopy(link, await row(), () => [PATH])).rejects.toThrow(/is open here/);
    expect(says((await files.getFile(PATH))!.bytes!)).toBe("monday");
  });

  it("goes beside a document of the student's own with its name", async () => {
    const own = saying("my own, never on the handheld");
    await files.saveDoc(PATH, own);
    calc.files.set(CALC, tns(saying("theirs")));

    await fetchCopy(link, await row(), closed);

    expect((await files.getFile(PATH))!.doc).toEqual(own);
    expect(says((await files.getFile("My Documents/Handheld/Homework 2.tns"))!.bytes!)).toBe("theirs");
  });
});

describe("sending the copy here", () => {
  it("sends the document as it is now, not the file it came from", async () => {
    await opened("monday");
    await files.saveDoc(PATH, saying("changes"));
    await files.patch(PATH, { calcPending: true });
    const r = await row();
    expect(r.action).toBe("send");

    await sendCopy(link, r);

    expect(says(calc.files.get(CALC)!)).toBe("changes");
    const rec = (await files.getFile(PATH))!;
    expect([says(rec.bytes!), rec.edited, rec.calcPending]).toEqual(["changes", false, false]);
  });

  it("still counts as changed when it's saved again during the transfer", async () => {
    await opened("monday");
    await files.saveDoc(PATH, saying("first"));
    const write = link.write.bind(link);
    link.write = async (...a) => {
      await write(...a);
      await new Promise((r) => setTimeout(r, 5));
      await files.saveDoc(PATH, saying("second"));
    };

    await sendCopy(link, await row());

    expect((await files.getFile(PATH))!.edited).toBe(true);
  });

  it("isn't offered for a copy that hasn't changed since it was opened", async () => {
    await opened("monday", DAY);
    expect((await row()).action).toBe("same");
  });

  it("reads as the same afterwards, though the handheld dates the file later, without reading it back", async () => {
    await opened("monday");
    await edited();
    calc.now = DATED / 1000 + 9;
    await sendCopy(link, await row());

    const read = reads();
    expect((await row()).action).toBe("same");
    expect(read).toEqual([]);
  });

  it("is refused when the handheld's file changed to one of the same size with an older date", async () => {
    await opened("monday");
    await edited();
    expect((await row()).action).toBe("send");
    const theirs = savedThere(DATED / 1000 - 86_400);

    expect((await row()).action).toBe("both");
    expect(calc.files.get(CALC)).toEqual(theirs);
  });

  it("stops when the handheld's file is changed after the two were compared, whatever its listing says", async () => {
    await opened("monday");
    await row();
    await edited();
    const compared = await row();
    const theirs = savedThere(DATED / 1000);

    await expect(sendCopy(link, compared)).rejects.toThrow(/changed on both sides/);
    expect(calc.files.get(CALC)).toEqual(theirs);
    expect((await row()).action).toBe("both");
  });

  it("puts a document deleted on the handheld back, once it's chosen", async () => {
    await opened("monday");
    calc.files.delete(CALC);
    await sendCopy(link, await row());
    expect(says(calc.files.get(CALC)!)).toBe("monday");
    expect((await row()).action).toBe("same");
  });

  it("stops when a file of that name turned up on the handheld after the two were compared", async () => {
    await opened("monday");
    const was = calc.files.get(CALC)!;
    calc.files.delete(CALC);
    const compared = await row();
    expect(compared.action).toBe("gone");
    calc.files.set(CALC, was);
    const theirs = savedThere();

    await expect(sendCopy(link, compared)).rejects.toThrow(/changed on both sides/);
    expect(calc.files.get(CALC)).toEqual(theirs);
  });
});

describe("comparing", () => {
  it("reads a file whose date is new once, and believes its listing from then on", async () => {
    await opened("monday");
    calc.dates.set(CALC, DATED / 1000 + 5);
    const read = reads();

    expect([(await row()).action, (await row()).action]).toEqual(["same", "same"]);
    expect(read).toEqual([CALC]);
  });

  it("finds the handheld's copy changed when it's the same size", async () => {
    await opened("monday");
    savedThere();
    expect((await row()).action).toBe("fetch");
  });
});

describe("before anything goes over a file on the handheld", () => {
  it("says whether it has changed since the copy here was made", async () => {
    await opened("monday");
    const rec = (await files.getFile(PATH))!;
    expect(await changedThere(link, rec)).toBe(false);
    savedThere();
    expect(await changedThere(link, rec)).toBe(true);
    calc.files.delete(CALC);
    expect(await changedThere(link, rec)).toBe(false);
  });

  it("asks nothing when the name is free, and says when changes would be lost", async () => {
    await opened("monday");
    const copies = await files.all();
    expect(await replaceQuestion(link, "/Other.tns", copies)).toBeNull();
    expect(await replaceQuestion(link, "/homework.tns", copies)).toMatch(/already on the handheld/);
    savedThere();
    expect(await replaceQuestion(link, CALC, copies)).toMatch(/has changed on the handheld/);
  });

  it("sending the document as it's saved here makes the two match", async () => {
    await opened("monday");
    await edited();
    const bytes = tns(saying("changes"));
    await link.write(CALC, bytes);
    await files.sentToHandheld(link, PATH, CALC, bytes);
    expect((await row()).action).toBe("same");
  });

  it("a backup leaves the files that are the same, and names the ones that aren't", async () => {
    await opened("monday");
    const was = calc.files.get(CALC)!;
    const other = Uint8Array.of(1, 2, 3);
    calc.files.set("/Same.tns", other);
    savedThere();
    const backup = [
      { path: CALC, bytes: was },
      { path: "/Same.tns", bytes: other },
      { path: "/Gone.tns", bytes: other },
    ];
    const plan = await compareBackup(link, backup);
    expect([plan.missing.map((f) => f.path), plan.different.map((f) => f.path)]).toEqual([["/Gone.tns"], [CALC]]);
  });
});

describe("a document renamed, moved or deleted on the handheld from Axiom", () => {
  const rec = () => files.getFile(PATH);

  it("is still the copy here's file after a rename, and Sync lists it once", async () => {
    await opened("monday");
    await files.renameOnHandheld(link, CALC, "/Term 1.tns");
    expect((await rec())!.calc).toBe("/Term 1.tns");
    expect((await compare(link)).map((r) => [r.path, r.action])).toEqual([["/Term 1.tns", "same"]]);
  });

  it("is followed when a folder it's in, at any depth, is renamed", async () => {
    await opened("monday");
    calc.dirs.add("/Maths");
    calc.dirs.add("/Maths/Term 1");
    await files.renameOnHandheld(link, CALC, "/Maths/Term 1/Homework.tns");
    await files.renameOnHandheld(link, "/Maths", "/Methods");
    expect((await rec())!.calc).toBe("/Methods/Term 1/Homework.tns");
    expect((await compare(link)).map((r) => r.action)).toEqual(["same"]);
  });

  it("doesn't take a folder whose name only starts the same", async () => {
    await opened("monday");
    calc.dirs.add("/Home");
    await files.renameOnHandheld(link, "/Home", "/House");
    expect((await rec())!.calc).toBe(CALC);
  });

  it("keeps a change waiting to be sent, and sends it to the new name", async () => {
    await opened("monday");
    await files.saveDoc(PATH, saying("tuesday"));
    await files.patch(PATH, { calcPending: true });
    await files.renameOnHandheld(link, CALC, "/Term 1.tns");
    await sendCopy(link, await row());
    expect([...calc.files.keys()]).toEqual(["/Term 1.tns"]);
    expect(says(calc.files.get("/Term 1.tns")!)).toBe("tuesday");
  });

  it("isn't renamed onto a name that's taken, and stays linked", async () => {
    await opened("monday");
    calc.files.set("/Other.tns", tns(saying("theirs")));
    await expect(files.renameOnHandheld(link, CALC, "/Other.tns")).rejects.toThrow(/already there/);
    expect((await rec())!.calc).toBe(CALC);
  });

  it("takes the place of a copy whose own file had gone from there", async () => {
    await opened("monday");
    const old = tns(saying("theirs"));
    await files.put({ path: "My Documents/Old.tns", type: "file", bytes: old, size: old.length, modified: DATED, calc: "/Old.tns" });
    await files.renameOnHandheld(link, CALC, "/Old.tns");
    expect((await files.getFile("My Documents/Old.tns"))!.calc).toBeUndefined();
    expect((await rec())!.calc).toBe("/Old.tns");
  });

  it("leaves the copy here, no longer linked, once it's deleted", async () => {
    await opened("monday");
    await files.deleteOnHandheld(link, CALC, false);
    expect(calc.files.has(CALC)).toBe(false);
    expect(await rec()).toMatchObject({ path: PATH, type: "file" });
    expect(await rec()).not.toHaveProperty("calc");
    expect(await rec()).not.toHaveProperty("calcSeen");
    expect(await compare(link)).toEqual([]);
  });

  it("stays linked when the handheld won't delete it", async () => {
    await opened("monday");
    calc.dirs.add("/Maths");
    await files.renameOnHandheld(link, CALC, "/Maths/Homework.tns");
    await expect(files.deleteOnHandheld(link, "/Maths", true)).rejects.toThrow(/couldn't delete/);
    expect((await rec())!.calc).toBe("/Maths/Homework.tns");
  });
});
