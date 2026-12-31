// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A picture inside a .tns (a page's background image) as something the browser
 * can draw. TI's software keeps them as 16-bit BMPs whose colour masks sit two
 * bytes after where the BMP format puts them (the third one cut short), so a
 * browser's own BMP decoder draws nothing. Every such picture is RGB565, so a
 * 16-bit BMP is read here as that and written out again as a PNG; any other
 * file is passed through as it is. Going back, a PNG is written as such a BMP,
 * the only kind the handheld draws: a PNG or a JPEG shows nothing there and can
 * freeze it, and a 24-bit BMP comes out as noise (checked on a real CX II CAS).
 * Pure, so it's tested in Node.
 */
import { unzlibSync, zlibSync } from "fflate";
import type { PagePicture } from "../state/document";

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

/**
 * A PNG's pixels as RGBA: what png() writes and what a browser's canvas does
 * (8-bit RGB or RGBA, not interlaced); null for any other file.
 */
export function unpng(b: Uint8Array): { width: number; height: number; rgba: Uint8Array } | null {
  const be = (at: number) => ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
  if (b.length < 45 || be(0) !== 0x89504e47) return null;
  const [width, height, colour] = [be(16), be(20), b[25]];
  if (b[24] !== 8 || (colour !== 2 && colour !== 6) || b[28] !== 0 || !width || !height || width * height > 4096 * 4096) return null;
  const data: Uint8Array[] = [];
  for (let at = 8; at + 12 <= b.length; at += 12 + be(at)) if (be(at + 4) === 0x49444154) data.push(b.subarray(at + 8, at + 8 + be(at)));
  const packed = new Uint8Array(data.reduce((n, d) => n + d.length, 0));
  data.reduce((at, d) => (packed.set(d, at), at + d.length), 0);
  const size = colour === 6 ? 4 : 3;
  const stride = width * size;
  let raw: Uint8Array;
  try {
    raw = unzlibSync(packed);
  } catch {
    return null;
  }
  if (raw.length < (stride + 1) * height) return null;
  const px = new Uint8Array(stride * height);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const at = y * stride + i;
      // left, up and upLeft: the same colour in the pixels before and above it.
      const left = i >= size ? px[at - size]! : 0;
      const up = y ? px[at - stride]! : 0;
      const upLeft = y && i >= size ? px[at - stride - size]! : 0;
      const [dl, du, dc] = [Math.abs(up - upLeft), Math.abs(left - upLeft), Math.abs(left + up - 2 * upLeft)];
      const guess = [0, left, up, (left + up) >> 1, dl <= du && dl <= dc ? left : du <= dc ? up : upLeft][filter] ?? 0;
      px[at] = raw[y * (stride + 1) + 1 + i]! + guess;
    }
    for (let x = 0; x < width; x++) {
      const [from, to] = [y * stride + x * size, (y * width + x) * 4];
      for (let k = 0; k < 3; k++) rgba[to + k] = px[from + k]!;
      rgba[to + 3] = size === 4 ? px[from + 3]! : 255;
    }
  }
  return { width, height, rgba };
}

/** TI's BMP header: the format's 54 bytes and its colour masks. */
const BMP_HEADER = 66;

/** RGBA pixels as TI's 16-bit BMP (bmp565 reads it back), with white under anything see-through. */
export function tiBmp(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const stride = Math.ceil((width * 2) / 4) * 4;
  const b = new Uint8Array(BMP_HEADER + stride * height);
  const dv = new DataView(b.buffer);
  b.set([0x42, 0x4d]);
  dv.setUint32(2, b.length, true);
  dv.setUint32(10, BMP_HEADER, true);
  dv.setUint32(14, 52, true);
  dv.setInt32(18, width, true);
  dv.setInt32(22, height, true);
  dv.setUint16(26, 1, true);
  dv.setUint16(28, 16, true);
  dv.setUint32(30, 3, true);
  dv.setUint32(34, stride * height, true);
  // The masks where TI has them, two bytes past the format's own place.
  dv.setUint32(56, 0xf800, true);
  dv.setUint32(60, 0x07e0, true);
  dv.setUint16(64, 0x001f, true);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const a = rgba[at + 3]! / 255;
      const c = (k: number, top: number) => Math.round(((rgba[at + k]! * a + 255 * (1 - a)) * top) / 255);
      dv.setUint16(BMP_HEADER + (height - 1 - y) * stride + x * 2, (c(0, 31) << 11) | (c(1, 63) << 5) | c(2, 31), true);
    }
  return b;
}

/**
 * The card keeps a picture's box as fractions of its page (318 by 212 of the
 * handheld's pixels, less in a Page Layout), and the handheld draws the picture
 * 5 pixels inside it on every side (checked on a real CX II CAS). So the box the
 * card gives, and the one the picture is seen in, each from the other.
 */
type Region = { w: number; h: number };
type Box = Omit<PagePicture, "src">;
const INSET = 5;
const inset = (b: Box, by: number, r: Region): Box => {
  const [x, y] = [by / (318 * r.w), by / (212 * r.h)];
  return { x: b.x + x, y: b.y + y, w: b.w - 2 * x, h: b.h - 2 * y };
};
export const seenBox = (card: Box, region: Region = { w: 1, h: 1 }): Box => inset(card, INSET, region);
export const cardBox = (seen: Box, region: Region = { w: 1, h: 1 }): Box => inset(seen, -INSET, region);
/** A page's height over its width: a box's h for a picture's own shape (its height over its width) is w · shape / this. */
export const pageShape = (region: Region = { w: 1, h: 1 }) => (212 * region.h) / (318 * region.w);

/**
 * The card's Image widget (Insert ▸ Image in TI's software). A Graphs or Geometry card (gg) has
 * settings beside it, without which the handheld draws it 10 pixels across; a Data & Statistics
 * card (dg) has it in an element of its own, and draws nothing with it anywhere else (each
 * checked on a real CX II CAS).
 */
export function pictureXml(ns: "gg" | "dg", name: string, px: { width: number; height: number }, image: Box, region: Region = { w: 1, h: 1 }): string {
  const b = cardBox(image, region);
  const [w, h] = [318 * region.w, 212 * region.h];
  const n = (v: number) => v.toFixed(6);
  const t = (tag: string, v: string | number) => `<${ns}:${tag}>${v}</${ns}:${tag}>`;
  const widget =
    `<${ns}:wdgt type="Image">${t("path", "")}${t("name", name)}${t("width", px.width)}${t("height", px.height)}` +
    `<${ns}:crop x="0" y="0" w="${px.width}" h="${px.height}"/>${t("scfactorw", n((b.w * w) / px.width))}${t("scfactorh", n((b.h * h) / px.height))}` +
    `${t("ratiox", n(b.x))}${t("ratioy", n(b.y))}${t("ratiow", n(b.w))}${t("ratioh", n(b.h))}` +
    `${t("transp", 0)}${t("appstate", -1)}${t("ispinned", 0)}${t("bg", 1)}</${ns}:wdgt>`;
  if (ns === "dg") return t("Image", widget);
  return `${t("icmode", 1)}${t("isx", 0)}${t("isy", 0)}${t("isw", 0)}${t("ish", 0)}${t("imgx", Math.round(b.x * w))}${t("imgy", Math.round(b.y * h))}${widget}`;
}
