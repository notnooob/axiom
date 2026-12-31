// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A page's background picture: a 16-bit BMP laid out the way TI's software
 * writes one (a 52-byte header with its colour masks two bytes late), built
 * here byte by byte, read as RGB565 and drawn as a PNG.
 */
import { unzlibSync, zlibSync } from "fflate";
import { describe, expect, it } from "vitest";
import { bmp565, cardBox, drawable, png, seenBox, tiBmp, unpng } from "./picture";
import { graphsImage } from "./import";
import { exportTns } from "./export";
import { decodeTns, toBase64 } from "./decode";
import { DEFAULT_SETTINGS } from "../engine/evaluate";
import { newPage, type CasDocument, type DataStatsPage, type Page } from "../state/document";
import { onPage } from "../data/image";

/** A 2 × 2 16-bit BMP (rows of 4 bytes, no padding): red, green over blue, white. */
function twoByTwo(): Uint8Array {
  const w = 2, h = 2, stride = 4, offset = 66;
  const b = new Uint8Array(offset + stride * h);
  const dv = new DataView(b.buffer);
  b.set([0x42, 0x4d]);
  dv.setUint32(2, b.length, true);
  dv.setUint32(10, offset, true);
  dv.setUint32(14, 52, true);
  dv.setInt32(18, w, true);
  dv.setInt32(22, h, true);
  dv.setUint16(26, 1, true);
  dv.setUint16(28, 16, true);
  dv.setUint32(30, 3, true);
  // The masks where TI puts them, two bytes past the format's place.
  dv.setUint32(56, 0xf800, true);
  dv.setUint32(60, 0x07e0, true);
  dv.setUint16(64, 0x001f, true);
  // Bottom row (written first): blue, white; top row: red, green.
  [0x001f, 0xffff, 0xf800, 0x07e0].forEach((v, i) => dv.setUint16(offset + i * 2, v, true));
  return b;
}

describe("a picture from a .tns", () => {
  it("reads TI's 16-bit BMP as RGB565, top row first", () => {
    const px = bmp565(twoByTwo())!;
    expect([px.width, px.height]).toEqual([2, 2]);
    expect([...px.rgba]).toEqual([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
  });

  it("writes it again as a PNG the browser can draw", () => {
    const out = drawable("7F90.BMP", twoByTwo());
    expect(out.mime).toBe("image/png");
    expect([...out.bytes.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    // The pixel rows, each after its filter byte.
    const idat = out.bytes.indexOf(0x49, 33);
    expect(String.fromCharCode(...out.bytes.slice(idat, idat + 4))).toBe("IDAT");
    const len = new DataView(out.bytes.buffer, out.bytes.byteOffset).getUint32(idat - 4);
    expect([...unzlibSync(out.bytes.slice(idat + 4, idat + 4 + len))].slice(0, 9)).toEqual([0, 255, 0, 0, 255, 0, 255, 0, 255]);
    expect(png(1, 1, new Uint8Array([1, 2, 3, 4])).length).toBeGreaterThan(50);
  });

  it("passes other pictures through", () => {
    const jpg = new Uint8Array([0xff, 0xd8, 0xff]);
    expect(drawable("a.jpg", jpg)).toEqual({ mime: "image/jpeg", bytes: jpg });
  });

  it("places a Graphs page's picture in its box, and leaves it out without its file", () => {
    const files = new Map([["P.BMP", twoByTwo()]]);
    const img = graphsImage({ name: "P.BMP", ratiox: "0.050000", ratioy: "0.000000", ratiow: "0.890000", ratioh: "1.000000" }, files)!;
    expect(img.src.startsWith("data:image/png;base64,")).toBe(true);
    // The handheld draws it 5 of its pixels inside the box the card gives (checked on a real CX II CAS).
    expect([img.x * 318, img.y * 212, img.w * 318, img.h * 212].map((v) => Math.round(v * 100) / 100)).toEqual([20.9, 5, 273.02, 202]);
    expect(graphsImage({ name: "Q.BMP", ratiow: "1", ratioh: "1" }, files)).toBeNull();
  });
});

describe("a picture going into a .tns", () => {
  /** Every 5-bit red and blue and 6-bit green, as bmp565 gives them. */
  const shades = () => {
    const rgba = new Uint8Array(64 * 3 * 4).fill(255);
    for (let x = 0; x < 64; x++) for (let y = 0; y < 3; y++) rgba.set([((x >> 1) * 255 + 15) / 31, (x * 255 + 31) / 63, ((63 - x) >> 1) * (255 / 31)].map(Math.floor), (y * 64 + x) * 4);
    return rgba;
  };

  it("is the BMP TI's software writes, byte for byte", () => {
    const px = bmp565(twoByTwo())!;
    const [a, b] = [tiBmp(2, 2, px.rgba), twoByTwo()];
    // The image size, which TI's own may leave at 0.
    a.fill(0, 34, 38);
    expect([...a]).toEqual([...b]);
  });

  it("loses nothing on the way through a PNG and back", () => {
    const first = tiBmp(64, 3, shades());
    const seen = unpng(drawable("A.BMP", first).bytes)!;
    expect([seen.width, seen.height]).toEqual([64, 3]);
    expect([...tiBmp(64, 3, seen.rgba)]).toEqual([...first]);
  });

  it("reads each of a PNG's filters, and RGB without alpha", () => {
    // 2 × 5 RGB, one row for each filter; every pixel comes out as below.
    const rows = [[10, 20, 30, 40, 50, 60], [1, 2, 3, 200, 100, 50], [9, 9, 9, 8, 8, 8], [100, 0, 255, 3, 4, 5], [7, 70, 170, 90, 1, 250]];
    const paeth = (a: number, b: number, c: number) => {
      const [p, q, r] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
      return p <= q && p <= r ? a : q <= r ? b : c;
    };
    const raw = rows.flatMap((r, f) => [f, ...r.map((v, i) => {
      const [left, up, corner] = [i >= 3 ? r[i - 3]! : 0, f ? rows[f - 1]![i]! : 0, f && i >= 3 ? rows[f - 1]![i - 3]! : 0];
      return (v - [0, left, up, (left + up) >> 1, paeth(left, up, corner)][f]!) & 255;
    })]);
    const file = png(2, 5, new Uint8Array(40));
    const at = file.indexOf(0x49, 33) - 4;
    const idat = zlibSync(Uint8Array.from(raw));
    const out = new Uint8Array([...file.slice(0, at), 0, 0, 0, idat.length, 0x49, 0x44, 0x41, 0x54, ...idat, 0, 0, 0, 0, ...file.slice(-12)]);
    out[25] = 2;
    const px = unpng(out)!;
    expect(rows.map((_, y) => [0, 1].flatMap((x) => [...px.rgba.slice((y * 2 + x) * 4, (y * 2 + x) * 4 + 3)]))).toEqual(rows);
    expect(unpng(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
  });

  it("puts white under what's see-through", () => {
    expect([...bmp565(tiBmp(1, 1, new Uint8Array([0, 0, 0, 0])))!.rgba]).toEqual([255, 255, 255, 255]);
  });

  it("keeps its box through the card's, in a Page Layout too", () => {
    const box = { x: 0.1, y: 0.2, w: 0.5, h: 0.4 };
    for (const r of [undefined, { w: 0.5, h: 1 }]) {
      const back = seenBox(cardBox(box, r), r);
      for (const k of ["x", "y", "w", "h"] as const) expect(back[k]).toBeCloseTo(box[k], 10);
    }
  });

  const src = `data:image/png;base64,${toBase64(png(64, 3, shades()))}`;
  const image = { src, x: 0.1, y: 0.2, w: 0.5, h: 0.4 };
  const written = (pages: Page[], more: Partial<CasDocument> = {}) => {
    const r = exportTns({ title: "p", active: 0, pages, ...more }, DEFAULT_SETTINGS);
    return { r, back: decodeTns(r.bytes) };
  };

  it("is written behind a Graphs and a Geometry page, one file for the same picture", () => {
    const { r, back } = written([{ ...newPage("graphs"), image } as Page, { ...newPage("geometry"), image } as Page]);
    expect(r.unwritten).toEqual({});
    expect([...back.files.keys()]).toEqual(["IMAGE1.BMP"]);
    const xml = back.xml.get("Problem1.xml")!;
    expect(xml.match(/<gg:wdgt type="Image">/g)).toHaveLength(2);
    // The figure first, the picture after it, and the settings without which the handheld draws it tiny.
    expect(xml).toMatch(/<\/gg:fig>.*<gg:icmode>1<\/gg:icmode>.*<gg:name>IMAGE1.BMP<\/gg:name><gg:width>64<\/gg:width><gg:height>3<\/gg:height>/);
    const box = cardBox(image);
    expect(xml).toContain(`<gg:ratiox>${box.x.toFixed(6)}</gg:ratiox><gg:ratioy>${box.y.toFixed(6)}</gg:ratioy><gg:ratiow>${box.w.toFixed(6)}</gg:ratiow><gg:ratioh>${box.h.toFixed(6)}</gg:ratioh>`);
  });

  it("uses the opened file's own entry while it's still that picture", () => {
    const own = tiBmp(64, 3, shades());
    const { back } = written([{ ...newPage("graphs"), image } as Page], { tnsFiles: { "7F90.BMP": toBase64(own) } });
    expect([...back.files.keys()]).toEqual(["7F90.BMP"]);
    expect(back.xml.get("Problem1.xml")).toContain("<gg:name>7F90.BMP</gg:name>");
    // Another picture gets a name of its own.
    const other = written([{ ...newPage("graphs"), image } as Page], { tnsFiles: { "IMAGE1.BMP": toBase64(twoByTwo()) } });
    expect([...other.back.files.keys()].sort()).toEqual(["IMAGE1.BMP", "IMAGE2.BMP"]);
  });

  it("is written behind a Data & Statistics page, in its own element, by its shape", () => {
    const data = { ...newPage("datastats"), image: { src, x: 0.1, y: 0.2, w: 0.5, aspect: 0.25, page: true } } as Page;
    const xml = written([data]).back.xml.get("Problem1.xml")!;
    expect(xml).toMatch(/<\/dg:DG_GRAPH><dg:Image><dg:wdgt type="Image">.*<\/dg:wdgt><\/dg:Image><\/dg:DG_WIDGET>/);
    const at = (r?: { w: number; h: number }) => cardBox({ x: 0.1, y: 0.2, w: 0.5, h: (0.5 * 0.25 * 318 * (r?.w ?? 1)) / (212 * (r?.h ?? 1)) }, r);
    expect(xml).toContain(`<dg:ratioh>${at().h.toFixed(6)}</dg:ratioh>`);
    // Half as wide a page beside another: half the picture's height too.
    const beside = { ...newPage("calculator") } as Page;
    const { back } = written([data, beside], { groups: [{ layout: 2, slots: [data.id, beside.id] }] });
    expect(back.xml.get("Problem1.xml")).toContain(`<dg:ratioh>${at({ w: 0.5, h: 1 }).h.toFixed(6)}</dg:ratioh>`);
    // One from before, measured on the plot: the page's box takes in the room its axes have.
    const old = onPage({ ...newPage("datastats"), x: "xs", y: "ys", image: { src, x: 0, y: 1, w: 1, aspect: 1 } } as DataStatsPage)!;
    expect([old.x * 318, old.y * 212, old.w * 318].map(Math.round)).toEqual([53, 170, 265]);
  });

  it("says when it can't be written: one that's no PNG, which the browser couldn't draw", () => {
    const { r, back } = written([{ ...newPage("graphs"), image: { ...image, src: "data:image/jpeg;base64,/9j/" } } as Page]);
    expect(r.unwritten).toEqual({ picture: 1 });
    expect(back.xml.get("Problem1.xml")).not.toContain("Image");
  });
});
