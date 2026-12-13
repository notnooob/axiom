// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A Lists & Spreadsheet page's colours in a .tns (<tb:color>), both ways. The
 * layout is the one a real CX II CAS writes (checked on one); the fixtures are
 * built here, never taken from a TI file.
 */
import { describe, expect, it } from "vitest";
import { PALETTE } from "../lists/lists-menu";
import { readTiColour, swatchOfCode, tiColourCode, tiColourXml, type SheetColours } from "./lists-colour";

const RED = "#ff0000";
const BLUE = "#0000ff";
const YELLOW = "#ffff00";
const GREEN = "#008000";
const NAVY = "#000080";

/** The bytes of each block of one kind in a written <tb:color>. */
const blocks = (xml: string, tag: string) =>
  [...xml.matchAll(new RegExp(`<tb:${tag}>([^<]*)</tb:${tag}>`, "g"))].map(([, b]) => Uint8Array.from(atob(b!), (c) => c.charCodeAt(0)));
const columns = (xml: string) => /<tb:columns>([^<]*)<\/tb:columns>/.exec(xml)![1]!;

describe("the handheld's colour numbers", () => {
  it("number the menu's fifteen swatches as the handheld does, Black 1 to Yellow 15", () => {
    const codes = PALETTE.map(([, hex]) => tiColourCode(hex));
    // Navy, Blue, Brown, Red, Magenta, Green, Light Blue, Orange, Yellow, then White, Light Gray, Silver, Gray, Dark Gray, Black.
    expect(codes).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15, 6, 5, 4, 3, 2, 1]);
    expect(PALETTE.map(([, hex]) => swatchOfCode(tiColourCode(hex)))).toEqual(PALETTE.map(([, hex]) => hex));
  });

  it("gives a colour that isn't a swatch the nearest one, and none for no colour", () => {
    expect([tiColourCode("#fe0101"), tiColourCode(undefined), tiColourCode("")]).toEqual([10, 0, 0]);
  });
});

describe("writing a page's colours", () => {
  it("writes the columns as hex, the fill in the high digit, even with nothing coloured", () => {
    expect(columns(tiColourXml({}))).toBe("0".repeat(52));
    expect(tiColourXml({})).toBe(`<tb:color version="2.0"><tb:columns>${"0".repeat(52)}</tb:columns></tb:color>`);
    expect(columns(tiColourXml({ colStyles: { 2: { fill: YELLOW }, 3: { text: "#ff00ff" } } })).slice(0, 8)).toBe("0000F00B");
  });

  it("writes a cell in a block of 40 rows of 26, counting the name and formula rows", () => {
    const [b] = blocks(tiColourXml({ styles: { "0:2": { fill: RED }, "3:5": { text: BLUE } } }), "cells");
    expect(b!.length).toBe(1 + 40 * 26);
    expect([b![0], b![1 + 2 * 26], b![1 + 5 * 26 + 3]]).toEqual([0, 0xa0, 0x08]);
  });

  it("writes only the blocks that hold a colour, each numbered", () => {
    const bs = blocks(tiColourXml({ styles: { "0:51": { fill: BLUE }, "0:101": { fill: "#993300" } } }), "cells");
    expect(bs.map((b) => b[0])).toEqual([1, 2]);
    expect([bs[0]![1 + 11 * 26], bs[1]![1 + 21 * 26]]).toEqual([0x80, 0x90]);
  });

  it("marks a coloured column's name and formula cells, as the handheld does", () => {
    const [b] = blocks(tiColourXml({ colStyles: { 4: { fill: GREEN } } }), "cells");
    expect([b![1 + 4], b![1 + 26 + 4]]).toEqual([0x61, 0x51]);
  });

  it("leaves out the name and formula cells' own colours and columns past Z", () => {
    expect(blocks(tiColourXml({ styles: { "0:0": { fill: RED }, "1:1": { fill: RED }, "30:4": { fill: RED } } }), "cells")).toEqual([]);
  });

  it("writes a row as 8 bytes: its colours, then the columns showing its text and its fill", () => {
    const [b] = blocks(tiColourXml({ rowStyles: { 2: { fill: RED }, 3: { text: BLUE }, 6: { fill: YELLOW, text: NAVY, fillOff: [2] } } }), "rows");
    expect(b!.length).toBe(1 + 139 * 8);
    const rec = (k: number) => Array.from(b!.subarray(1 + k * 8, 9 + k * 8), (x) => x.toString(16).padStart(2, "0")).join(" ");
    expect(rec(0)).toBe("a0 00 00 00 3f ff ff f0");
    expect(rec(1)).toBe("08 ff ff ff c0 00 00 00");
    expect(rec(4)).toBe("f7 ff ff ff f7 ff ff f0");
  });

  it("writes a row past the first 139 in a block of its own", () => {
    const bs = blocks(tiColourXml({ rowStyles: { 151: { fill: GREEN } } }), "rows");
    expect([bs.length, bs[0]![0], bs[0]![1 + 10 * 8]]).toEqual([1, 1, 0xc0]);
  });
});

describe("reading a page's colours", () => {
  it("reads back everything it writes", () => {
    const page: SheetColours = {
      styles: { "0:2": { fill: RED }, "1:4": { fill: BLUE }, "2:5": { fill: "#ffffff" }, "2:6": { text: RED }, "0:51": { fill: BLUE } },
      colStyles: { 2: { fill: YELLOW }, 3: { text: "#ff00ff" } },
      rowStyles: { 4: { fill: RED, fillOff: [2] }, 7: { fill: BLUE, text: GREEN }, 151: { text: NAVY, textOff: [0, 25] } },
    };
    expect(readTiColour(tiColourXml(page))).toEqual(page);
  });

  it("reads the colour block as a browser writes it out, with its namespace", () => {
    const xml = tiColourXml({ colStyles: { 0: { fill: RED } } }).replace("<tb:color ", '<tb:color xmlns:tb="urn:tabulator" ');
    expect(readTiColour(xml)).toEqual({ colStyles: { 0: { fill: RED } } });
  });

  it("keeps whatever else the block holds, to be written back", () => {
    const extra = '<tb:shade xmlns:tb="urn:tabulator">AAEC</tb:shade>';
    const read = readTiColour(tiColourXml({}, extra));
    expect(read.extra).toBe(extra);
    expect(tiColourXml(read, read.extra)).toContain(`</tb:columns>${extra}</tb:color>`);
  });

  it("takes a row whose mask shows none of its colour as uncoloured, and survives a broken block", () => {
    const empty = Uint8Array.from({ length: 1 + 139 * 8 }, (_, i) => (i === 1 ? 0xa0 : 0));
    const rows = `<tb:rows>${btoa(String.fromCharCode(...empty))}</tb:rows>`;
    expect(readTiColour(`<tb:color version="2.0">${rows}<tb:cells>@@</tb:cells></tb:color>`)).toEqual({});
  });
});
