// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A page's background picture: a 16-bit BMP laid out the way TI's software
 * writes one (a 52-byte header with its colour masks two bytes late), built
 * here byte by byte, read as RGB565 and drawn as a PNG.
 */
import { unzlibSync } from "fflate";
import { describe, expect, it } from "vitest";
import { bmp565, drawable, png } from "./picture";
import { graphsImage } from "./import";

/** A 2 × 2 16-bit BMP (rows of 4 bytes, no padding): red, green over blue, white. */
function tiBmp(): Uint8Array {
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
    const px = bmp565(tiBmp())!;
    expect([px.width, px.height]).toEqual([2, 2]);
    expect([...px.rgba]).toEqual([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]);
  });

  it("writes it again as a PNG the browser can draw", () => {
    const out = drawable("7F90.BMP", tiBmp());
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
    const files = new Map([["P.BMP", tiBmp()]]);
    const img = graphsImage({ name: "P.BMP", ratiox: "0.050000", ratioy: "0.000000", ratiow: "0.890000", ratioh: "1.000000" }, files)!;
    expect(img.src.startsWith("data:image/png;base64,")).toBe(true);
    expect([img.x, img.y, img.w, img.h]).toEqual([0.05, 0, 0.89, 1]);
    expect(graphsImage({ name: "Q.BMP", ratiow: "1", ratioh: "1" }, files)).toBeNull();
  });
});
