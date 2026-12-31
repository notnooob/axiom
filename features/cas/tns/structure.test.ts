// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What's in a .tns besides one app's content: Document Settings, Page Layouts
 * and problem names, both ways. The numbers are the ones a real CX II CAS
 * writes and reads (checked on one); the fixtures are Axiom's own export or
 * minimal XML written here.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "../engine/evaluate";
import type { GeoObj } from "../geometry/model";
import { insertProblem, newPage, type CasDocument, type GeoSettings, type Page } from "../state/document";
import { decodeTns, fromBase64, toBase64 } from "./decode";
import { droppedMessage, exportTns, leftOut } from "./export";
import { layoutGroup, pageGgSettings, readSettings } from "./import";

const settingsXml = (tags: Record<string, number>) =>
  `<?xml version="1.0" encoding="UTF-8" ?><doc ver="1.0"><settings>${Object.entries(tags)
    .map(([k, v]) => `<${k}>${v}</${k}>`)
    .join("")}<gg_ddig>5</gg_ddig></settings><nps>1</nps></doc>`;

const calc = (problem = 1, input = "1+1"): Page => {
  const p = newPage("calculator", problem);
  if (p.kind === "calculator") p.history.push({ id: p.id + 1000, input: [], inputText: input, output: [], outputText: "2" });
  return p;
};

const written = (doc: CasDocument, settings: Settings = DEFAULT_SETTINGS) => decodeTns(exportTns(doc, settings).bytes).xml;

describe("Document Settings", () => {
  it("reads every field as the handheld numbers it", () => {
    // Fix 2, Degree, Scientific, Rectangular, Approximate, Exact Arithmetic, Cylindrical, Hex, Eng/US.
    const s = readSettings(settingsXml({ expf: 2, ddig: 16, angf: 2, exapp: 3, cplxf: 2, unit: 2, casAndExactMode: 2, vectf: 2, base: 2 }));
    expect(s).toMatchObject({ fix: 2, angle: "deg", exp: "sci", complex: "rect", mode: "approx", cas: "exact", vector: "cyl", base: "hex", units: "us" });
  });

  it("reads Display Digits: Float, Float n and Fix n", () => {
    const digits = (n: number) => {
      const s = readSettings(settingsXml({ ddig: n }));
      return s.fix !== undefined ? `Fix ${s.fix}` : `Float ${s.digits}`;
    };
    expect([1, 2, 4, 7, 13, 14, 19, 26].map(digits)).toEqual(["Float 12", "Float 1", "Float 3", "Float 6", "Float 12", "Fix 0", "Fix 5", "Fix 12"]);
  });

  it("keeps the defaults for a file without settings or with a value out of range", () => {
    expect(readSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(readSettings(`<doc ver="1.0"><nps>1</nps></doc>`)).toEqual(DEFAULT_SETTINGS);
    expect(readSettings(settingsXml({ angf: 9, ddig: 0 }))).toMatchObject({ angle: "rad", digits: 6 });
  });

  it("writes the settings so they read back the same", () => {
    const doc: CasDocument = { title: "t", active: 0, pages: [calc()] };
    const all: Settings[] = [
      DEFAULT_SETTINGS,
      { digits: 12, fix: 5, angle: "deg", exp: "eng", complex: "polar", mode: "exact", vector: "sph", base: "bin" },
      { digits: 3, angle: "grad", complex: "rect", mode: "approx", cas: "off", vector: "cyl", base: "hex", units: "us" },
      { digits: 12, angle: "rad", complex: "real", mode: "auto", cas: "exact" },
    ];
    for (const s of all) expect(readSettings(written(doc, s).get("Document.xml"))).toEqual(s);
  });

  it("writes the numbers the handheld writes for the same choices", () => {
    const doc: CasDocument = { title: "t", active: 0, pages: [calc()] };
    const xml = written(doc, { digits: 12, fix: 2, angle: "deg", exp: "sci", complex: "rect", mode: "approx", cas: "exact", vector: "cyl", base: "hex", units: "us" }).get("Document.xml")!;
    expect(xml).toContain("<expf>2</expf><ddig>16</ddig><angf>2</angf><exapp>3</exapp><cplxf>2</cplxf><unit>2</unit><casAndExactMode>2</casAndExactMode><vectf>2</vectf><base>2</base>");
    // The default document: Float 6 and the first value of every other field.
    expect(written(doc).get("Document.xml")).toContain("<expf>1</expf><ddig>7</ddig><angf>1</angf><exapp>1</exapp>");
  });
});

/** The card attributes a real CX II CAS writes for each layout, 2 to 8. */
const TI_CARDS: Record<number, string> = {
  2: 'clay="1" h1="10000" h2="10000" w1="5000" w2="5000"',
  3: 'clay="2" h1="5000" h2="5000" w1="10000" w2="10000"',
  4: 'clay="3" h1="5000" h2="5000" w1="10000" w2="5000"',
  5: 'clay="4" h1="5000" h2="5000" w1="5000" w2="10000"',
  6: 'clay="5" h1="5000" h2="10000" w1="5000" w2="5000"',
  7: 'clay="6" h1="10000" h2="5000" w1="5000" w2="5000"',
  8: 'clay="7" h1="5000" h2="5000" w1="5000" w2="5000"',
};
const attrsOf = (card: string) => (name: string) => new RegExp(`${name}="([^"]*)"`).exec(card)?.[1] ?? null;

describe("Page Layouts", () => {
  it("reads each layout's number and its apps in region order", () => {
    for (const [n, card] of Object.entries(TI_CARDS)) {
      const regions = Number(n) === 8 ? 4 : Number(n) <= 3 ? 2 : 3;
      const ids = Array.from({ length: regions }, (_, i) => i + 1);
      expect(layoutGroup(attrsOf(card), ids)).toEqual({ slots: ids, layout: Number(n) });
    }
  });

  it("reads a moved divider, and leaves regions without an app empty", () => {
    expect(layoutGroup(attrsOf('clay="1" h1="10000" h2="10000" w1="3000" w2="3000"'), [1, 2])).toEqual({ slots: [1, 2], layout: 2, split: 0.3 });
    expect(layoutGroup(attrsOf('clay="3" h1="7000" h2="7000" w1="10000" w2="5000"'), [1, 2])).toEqual({ slots: [1, 2, null], layout: 4, split: 0.7 });
    // More apps than the layout has regions: the layout that fits them.
    expect(layoutGroup(attrsOf('clay="1"'), [1, 2, 3])).toEqual({ slots: [1, 2, 3], layout: 4 });
  });

  it("writes each layout as one card, as the handheld writes it, its apps in region order", () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8]) {
      const regions = n === 8 ? 4 : n <= 3 ? 2 : 3;
      const first = calc(1, "first");
      const apps = Array.from({ length: regions }, (_, i) => calc(1, `app${i}`));
      const last = calc(1, "last");
      // The group's pages in another order than its regions: the card follows the regions.
      const doc: CasDocument = { title: "t", active: 0, pages: [first, ...apps.slice().reverse(), last], groups: [{ slots: apps.map((p) => p.id), layout: n }] };
      const xml = written(doc).get("Problem1.xml")!;
      const cards = xml.match(/<card [^>]*>/g)!;
      expect(cards).toHaveLength(3);
      expect(cards[1]).toBe(`<card ${TI_CARDS[n]}>`);
      const middle = xml.split("<card ")[2]!;
      expect([...middle.matchAll(/<sp:entr>([^<]*)/g)].map((m) => m[1])).toEqual(apps.map((_, i) => `app${i}`));
      expect([...xml.matchAll(/<sp:entr>([^<]*)/g)].map((m) => m[1])).toEqual(["first", ...apps.map((_, i) => `app${i}`), "last"]);
    }
  });

  it("writes a moved divider, and a layout with an app missing as the layout for the apps there are", () => {
    const [a, b] = [calc(), calc()];
    const split = written({ title: "t", active: 0, pages: [a, b], groups: [{ slots: [a.id, b.id], layout: 2, split: 0.3 }] }).get("Problem1.xml")!;
    expect(split).toContain('<card clay="1" h1="10000" h2="10000" w1="3000" w2="3000">');
    const [c, d] = [calc(), calc()];
    const gap = written({ title: "t", active: 0, pages: [c, d], groups: [{ slots: [c.id, null, d.id], layout: 4 }] }).get("Problem1.xml")!;
    expect(gap).toContain('<card clay="2" ');
    expect(gap.match(/<card /g)).toHaveLength(1);
  });
});

describe("problems", () => {
  it("writes each problem's pages to its own file with its name", () => {
    const doc: CasDocument = {
      title: "t",
      active: 0,
      pages: [calc(1, "p1"), calc(2, "p2a"), calc(2, "p2b"), calc(3, "p3")],
      problemNames: { "2": "Part <two> & more" },
    };
    const xml = written(doc);
    expect(xml.get("Problem2.xml")).toContain('pbname="Part &lt;two&gt; &amp; more"');
    expect(xml.get("Problem1.xml")).toContain('pbname=""');
    expect([...xml.get("Problem2.xml")!.matchAll(/<sp:entr>([^<]*)/g)].map((m) => m[1])).toEqual(["p2a", "p2b"]);
    expect(xml.get("Document.xml")).toContain("<nps>3</nps>");
  });
});

describe("entries no page reads", () => {
  it("writes a kept picture or module back as it came, and a Python page's own file over a kept one", () => {
    const picture = Uint8Array.from({ length: 3000 }, (_, i) => (i * 7) % 256);
    const py: Page = { kind: "python", id: 9001, problem: 1, file: "a.py", source: "print(2)" };
    const doc: CasDocument = {
      title: "t",
      active: 0,
      pages: [calc(), py],
      tnsFiles: { "ABC.BMP": toBase64(picture), "a.py": toBase64(new TextEncoder().encode("print(1)")) },
    };
    const back = decodeTns(exportTns(doc, DEFAULT_SETTINGS).bytes);
    expect(back.files.get("ABC.BMP")).toEqual(picture);
    expect(new TextDecoder().decode(back.files.get("a.py"))).toBe("print(2)");
    expect(fromBase64(toBase64(picture))).toEqual(picture);
  });
});

describe("what an opened file holds that no page reads", () => {
  it("writes a problem's kept variables and extra parts back, after its variables and before its pages", () => {
    const doc: CasDocument = {
      title: "t",
      active: 0,
      pages: [calc(1), calc(2)],
      tnsProblems: { "2": { sym: '<e t="3" f="0" c="0"><n>stat.n</n><v>4</v></e>', extra: "<controller><x>1</x></controller>" } },
    };
    const p2 = written(doc).get("Problem2.xml")!;
    expect(p2).toMatch(/<sym>.*<e t="3" f="0" c="0"><n>stat\.n<\/n><v>4<\/v><\/e><\/sym><controller><x>1<\/x><\/controller><card /);
    expect(written(doc).get("Problem1.xml")).not.toContain("controller");
  });

  it("keeps the file's other settings and rights, with this document's Document Settings", () => {
    const original =
      '<?xml version="1.0" encoding="UTF-8" ?><doc ver="1.0"><settings><assessmentMode>0</assessmentMode><readOnlyMode>1</readOnlyMode>' +
      "<expf>1</expf><ddig>7</ddig><angf>1</angf><exapp>1</exapp><cplxf>4</cplxf><unit>1</unit><vectf>1</vectf><base>1</base><gg_ddig>4</gg_ddig></settings>" +
      "<rights><publicdomain><author>Someone</author></publicdomain></rights><nps>1</nps></doc>";
    const doc: CasDocument = { title: "t", active: 0, pages: [calc()], tnsDocument: original };
    const xml = written(doc, { ...DEFAULT_SETTINGS, angle: "deg" }).get("Document.xml")!;
    expect(xml).toContain("<readOnlyMode>1</readOnlyMode><expf>1</expf><ddig>7</ddig><angf>2</angf>");
    expect(xml).toContain("<base>1</base><gg_ddig>4</gg_ddig></settings>");
    expect(xml).toContain("<rights><publicdomain><author>Someone</author></publicdomain></rights>");
    expect(xml.match(/<cplxf>/g)).toHaveLength(1);
    expect(readSettings(xml)).toEqual({ ...DEFAULT_SETTINGS, angle: "deg" });
  });

  it("keeps a setting's number from older software that reads as the same setting, and the file's imgsize", () => {
    // cplxf 4 isn't one of today's three choices: it reads as Real, and goes back as 4 while Real is kept.
    const original = '<?xml version="1.0" encoding="UTF-8" ?><doc ver="1.0"><settings><cplxf>4</cplxf><exapp>1</exapp></settings><rights></rights><nps>1</nps><imgsize>224866</imgsize></doc>';
    const doc: CasDocument = { title: "t", active: 0, pages: [calc()], tnsDocument: original };
    const kept = written(doc).get("Document.xml")!;
    expect(kept).toContain("<cplxf>4</cplxf>");
    expect(kept).toContain("<imgsize>224866</imgsize>");
    expect(written(doc, { ...DEFAULT_SETTINGS, complex: "rect" }).get("Document.xml")).toContain("<cplxf>2</cplxf>");
  });

  it("numbers the problems in the order their pages come", () => {
    // A problem inserted after the first gets the next free number, but it's the second.
    const doc: CasDocument = { title: "t", active: 0, pages: [calc(1, "one"), calc(3, "inserted"), calc(2, "two")], problemNames: { "3": "Mid" } };
    const xml = written(doc);
    expect(xml.get("Problem2.xml")).toContain("<sp:entr>inserted");
    expect(xml.get("Problem2.xml")).toContain('pbname="Mid"');
    expect(xml.get("Problem3.xml")).toContain("<sp:entr>two");
  });
});

describe("Insert ▸ Problem", () => {
  it("numbers the new problem after the active one and moves the later ones up, as the handheld does", () => {
    const doc: CasDocument = {
      title: "t",
      active: 0,
      pages: [calc(1, "one"), calc(2, "two")],
      problemNames: { "2": "Part two" },
      problems: { "2": ["a:=2"] },
      pendingSym: { "2": ["b:=1"] },
    };
    const d = insertProblem(doc);
    expect(d.pages.map((p) => p.problem)).toEqual([1, 2, 3]);
    expect(d.active).toBe(1);
    expect(d.problemNames).toEqual({ "3": "Part two" });
    expect(d.problems).toEqual({ "3": ["a:=2"] });
    expect(d.pendingSym).toEqual({ "3": ["b:=1"] });
    expect(written(d).get("Problem3.xml")).toContain('pbname="Part two"');
  });
});

describe("Graphs & Geometry Settings", () => {
  const geometry = (gsettings?: GeoSettings, objects: GeoObj[] = [
    { id: "A", kind: "point", x: 0, y: 0 },
    { id: "B", kind: "point", x: 3, y: 0 },
    { id: "R", kind: "transform", op: "rotation", of: "B", by: ["A"], amount: 90 },
    { id: "m1", kind: "measure", what: "angle", of: ["B", "A", "R"] },
  ]): Page => ({ ...newPage("geometry"), objects, ...(gsettings ? { gsettings } : {}) }) as Page;
  const graphs = (gsettings?: GeoSettings): Page => ({ ...newPage("graphs"), ...(gsettings ? { gsettings } : {}) }) as Page;
  const doc = (pages: Page[], more: Partial<CasDocument> = {}): CasDocument => ({ title: "t", active: 0, pages, ...more });
  const tags = (d: CasDocument) => [...written(d).get("Document.xml")!.matchAll(/<gg_(ddig|graphang|geomang)>(\d+)</g)].map((m) => Number(m[2]));

  it("go into the document as the handheld numbers them, and back onto its pages", () => {
    expect(tags(doc([geometry()]))).toEqual([5, 0, 2]);
    const own = { digits: "Fix 2", graphAngle: "Degree", geoAngle: "Radian" };
    const d = doc([geometry(own), graphs({ digits: "Fix 2", graphAngle: "Degree" })]);
    expect(tags(d)).toEqual([16, 2, 1]);
    const r = exportTns(d, DEFAULT_SETTINGS);
    expect(r.unwritten).toEqual({});
    // Typed in degrees, whatever the page's angle: 90 alone would turn 90 radians there.
    const xml = decodeTns(r.bytes).xml;
    const problem = xml.get("Problem1.xml")!;
    expect(problem).toContain("<gg:tge>90°</gg:tge>");
    expect(problem).toContain("<gg:num>1.5707963267949</gg:num>");
    expect(pageGgSettings(xml.get("Document.xml"))).toEqual(own);
  });

  it("are the ones most pages have, and the others are named", () => {
    const r = exportTns(doc([graphs(), graphs({ graphAngle: "Degree" }), graphs()]), DEFAULT_SETTINGS);
    expect(r.unwritten).toEqual({ settings: 1 });
    expect(leftOut(r)).toBe(0);
    expect(droppedMessage(r)).toBe(
      "One page has a Display Digits, Graphing Angle or Geometry Angle of its own: the handheld keeps one for all a document's Graphs and Geometry pages, so that page uses the others' there.",
    );
    // Not over a setting that shows nowhere on the page.
    expect(exportTns(doc([geometry({ graphAngle: "Degree" }), graphs()]), DEFAULT_SETTINGS).unwritten).toEqual({});
  });

  it("stay the opened file's while its pages keep them, Display Digits Auto too", () => {
    const original = '<?xml version="1.0" encoding="UTF-8" ?><doc ver="1.0"><settings><ddig>4</ddig><gg_ddig>0</gg_ddig><gg_graphang>3</gg_graphang><gg_geomang>0</gg_geomang></settings><rights></rights><nps>1</nps></doc>';
    const settings = readSettings(original);
    const own = pageGgSettings(original);
    expect(own).toEqual({ digits: "Auto", graphAngle: "Gradian", geoAngle: "Auto" });
    const xml = (pages: Page[]) => written(doc(pages, { tnsDocument: original }), settings).get("Document.xml");
    expect(xml([geometry(own), graphs(own)])).toContain("<gg_ddig>0</gg_ddig><gg_graphang>3</gg_graphang><gg_geomang>0</gg_geomang>");
    expect(xml([geometry({ ...own, digits: "Float 6" })])).toContain("<gg_ddig>7</gg_ddig>");
  });
});
