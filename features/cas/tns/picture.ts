// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A picture inside a .tns (a page's background image) as something the browser
 * can draw. TI's software keeps them as 16-bit BMPs whose colour masks sit two
 * bytes after where the BMP format puts them (the third one cut short), so a
 * browser's own BMP decoder draws nothing. Every such picture is RGB565, so a
 * 16-bit BMP is read here as that and written out again as a PNG; any other
 * file is passed through as it is. Pure, so it's tested in Node.
 */
import { zlibSync } from "fflate";

const u16 = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8);
const u32 = (b: Uint8Array, at: number) => (b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16) | (b[at + 3]! << 24)) >>> 0;
const i32 = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16) | (b[at + 3]! << 24);

/** A 16-bit BMP's pixels as RGBA, read as RGB565 (rows bottom-up unless the height is negative); null if it isn't one. */
export function bmp565(b: Uint8Array): { width: number; height: number; rgba: Uint8Array } | null {
  if (b.length < 54 || b[0] !== 0x42 || b[1] !== 0x4d) return null;
  const offset = u32(b, 10);
  const width = i32(b, 18);
  const signed = i32(b, 22);
  const height = Math.abs(signed);
  if (u16(b, 28) !== 16 || width <= 0 || height <= 0 || width * height > 4096 * 4096) return null;
  const stride = Math.ceil((width * 2) / 4) * 4;
  if (offset + stride * height > b.length) return null;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = offset + stride * (signed > 0 ? height - 1 - y : y);
    for (let x = 0; x < width; x++) {
      const v = u16(b, row + x * 2);
      const o = (y * width + x) * 4;
      rgba[o] = (((v >> 11) & 31) * 255 + 15) / 31;
      rgba[o + 1] = (((v >> 5) & 63) * 255 + 31) / 63;
      rgba[o + 2] = ((v & 31) * 255 + 15) / 31;
      rgba[o + 3] = 255;
    }
  }
  return { width, height, rgba };
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(parts: Uint8Array[]): number {
  let c = 0xffffffff;
  for (const p of parts) for (const x of p) c = CRC[(c ^ x) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** RGBA pixels as a PNG file (8-bit RGBA, no filtering). */
export function png(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const be = (n: number) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
  const chunk = (type: string, data: Uint8Array) => {
    const t = new TextEncoder().encode(type);
    return [be(data.length), t, data, be(crc32([t, data]))];
  };
  const ihdr = new Uint8Array([...be(width), ...be(height), 8, 6, 0, 0, 0]);
  const raw = new Uint8Array((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...chunk("IHDR", ihdr), ...chunk("IDAT", zlibSync(raw)), ...chunk("IEND", new Uint8Array())];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** A picture file's bytes and type as the browser can draw them: a 16-bit BMP becomes a PNG. */
export function drawable(name: string, bytes: Uint8Array): { mime: string; bytes: Uint8Array } {
  const ext = /\.([a-z]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "bmp";
  if (ext === "jpg" || ext === "jpeg") return { mime: "image/jpeg", bytes };
  if (ext === "png") return { mime: "image/png", bytes };
  if (ext === "gif") return { mime: "image/gif", bytes };
  const px = bmp565(bytes);
  return px ? { mime: "image/png", bytes: png(px.width, px.height, px.rgba) } : { mime: "image/bmp", bytes };
}
