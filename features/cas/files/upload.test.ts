// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it, vi } from "vitest";
import { strToU8, zipSync } from "fflate";
import { DEFAULT_SETTINGS } from "../engine/evaluate";
import { newDocument } from "../state/document";
import { axiomFile } from "./share";
import { addFiles, record, zipPaths } from "./upload";

const kept: string[] = [];
vi.mock("./store", async (real) => ({ ...(await real<typeof import("./store")>()), put: async (r: { path: string }) => void kept.push(r.path) }));

describe("zip upload paths", () => {
  it("drops a shared top folder and macOS clutter", () => {
    const m = zipPaths([
      "Documents/",
      "Documents/.DS_Store",
      "__MACOSX/Documents/._.DS_Store",
      "Documents/Games/Tetris.tns",
      "Documents/themes.csv",
    ]);
    expect([...m.values()]).toEqual(["Games/Tetris.tns", "themes.csv"]);
  });
  it("keeps paths when files sit at the top", () => {
    expect([...zipPaths(["a.tns", "Games/b.tns"]).values()]).toEqual(["a.tns", "Games/b.tns"]);
  });
  it("keeps the folder when the top level mixes folders", () => {
    expect([...zipPaths(["A/x.tns", "B/y.tns"]).values()]).toEqual(["A/x.tns", "B/y.tns"]);
  });
});

describe("uploaded .axiom files", () => {
  it("keeps one as a document under its .tns name, and refuses a broken one", () => {
    const saved = { doc: newDocument("calculator", "Quiz"), settings: DEFAULT_SETTINGS, definitions: [] };
    const rec = record("My Documents/Unit 1/Quiz.axiom", strToU8(axiomFile(saved)));
    expect(rec.path).toBe("My Documents/Unit 1/Quiz.tns");
    expect(rec.doc).toEqual(saved);
    expect(rec.bytes).toBeUndefined();
    expect(() => record("My Documents/Bad.axiom", strToU8("{"))).toThrow(/isn't an Axiom document/);
    expect(record("My Documents/a.tns", new Uint8Array([1])).bytes).toEqual(new Uint8Array([1]));
  });
});

describe("adding files", () => {
  it("adds what can be read, in a zip or not, and names what can't", async () => {
    const good = strToU8(axiomFile({ doc: newDocument("calculator", "Quiz"), settings: DEFAULT_SETTINGS, definitions: [] }));
    const bad = strToU8("not Axiom's");
    const file = (name: string, bytes: Uint8Array) => new File([bytes as BlobPart], name);
    const zip = zipSync({ "Unit 1/Bad.axiom": bad, "Unit 1/Limits.axiom": good, "Unit 2/Sums.axiom": good });
    const { added, refused } = await addFiles("My Documents", [file("Broken.axiom", bad), file("Quiz.axiom", good), file("torn.zip", bad), file("School backup.zip", zip)]);
    expect(kept).toEqual(["My Documents/Quiz.tns", "My Documents/Unit 1/Limits.tns", "My Documents/Unit 2/Sums.tns"]);
    expect({ added, refused }).toEqual({ added: 3, refused: ["Broken.axiom", "torn.zip", "Bad.axiom"] });
  });
});
