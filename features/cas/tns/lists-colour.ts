// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A Lists & Spreadsheet page's colours (Color ▸ Fill Color and Text Color) as
 * the handheld keeps them in a .tns: the widget's <tb:color version="2.0">
 * after its table. Read from what a real CX II CAS writes (checked on one,
 * colour by colour, for a cell, a picked column and a picked row):
 *
 * - Every colour is a number from 1 to 15 (0 is none): 1 Black, 2 Dark Gray,
 *   3 Gray, 4 Silver, 5 Light Gray, 6 White, 7 Navy, 8 Blue, 9 Brown, 10 Red,
 *   11 Magenta, 12 Green, 13 Light Blue, 14 Orange, 15 Yellow. A cell, row or
 *   column keeps its fill in the high four bits of a byte and its text in the
 *   low four.
 * - <tb:columns>: one byte per column A to Z, written as hex (52 digits). It's
 *   there even when nothing is coloured.
 * - <tb:cells>: base64, one element per block of 40 rows that has ever held a
 *   colour: a byte numbering the block, then 40 rows of 26 bytes. The rows
 *   count as Axiom's selection does: in block 0, row 0 is the name row, row 1
 *   the formula row and row 2 the first cell. A coloured column marks its name
 *   and formula cells 0x61 and 0x51, so they keep the usual look.
 * - <tb:rows>: base64, one element per block of 139 rows that has a coloured
 *   row: a byte numbering the block, then 8 bytes for each row from row 1. Of
 *   its 64 bits (most significant first): the fill and the text (4 bits each),
 *   then which columns show the row's text colour (26 bits, A first), which
 *   show its fill (26 bits), and 4 spare bits.
 *
 * What shows in a cell: its own colour, else its row's where the row's mask
 * has the column, else its column's. Colouring a column takes that colour off
 * its cells and out of every row's mask; colouring a row takes it off the
 * row's cells; None on a cell that would still show a fill makes it White.
 */
import { PALETTE } from "../lists/lists-menu";
import type { ListsCellStyle, ListsRowStyle } from "../state/document";

export type SheetColours = {
  styles?: Record<string, ListsCellStyle>;
  colStyles?: Record<number, ListsCellStyle>;
  rowStyles?: Record<number, ListsRowStyle>;
};

const COLS = 26;
const CELL_ROWS = 40;
const ROW_BLOCK = 139;

/** The handheld's number for each swatch of the menu's palette (Navy … Yellow, then White … Black). */
const codeOfSwatch = (i: number) => (i <= 8 ? i + 7 : 15 - i);
const HEX_OF_CODE: string[] = [];
PALETTE.forEach(([, hex], i) => (HEX_OF_CODE[codeOfSwatch(i)] = hex.toLowerCase()));

const rgb = (hex: string) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  return m ? [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)] : null;
};

/** A colour as the handheld's number: one of its swatches exactly, else the nearest (0 for none). */
export function tiColourCode(hex: string | undefined): number {
  if (!hex) return 0;
  const at = HEX_OF_CODE.indexOf(hex.toLowerCase());
  if (at > 0) return at;
  const c = rgb(hex);
  if (!c) return 0;
  let best = 1;
  let far = Infinity;
  HEX_OF_CODE.forEach((h, code) => {
    const d = rgb(h)!.reduce((s, v, k) => s + (v - c[k]!) ** 2, 0);
    if (d < far) [best, far] = [code, d];
  });
  return best;
}

/** The menu's swatch for one of the handheld's colour numbers. */
export const swatchOfCode = (code: number): string | undefined => HEX_OF_CODE[code];

const fromBase64 = (s: string): Uint8Array => {
  try {
    return Uint8Array.from(atob(s.replace(/\s+/g, "")), (ch) => ch.charCodeAt(0));
  } catch {
    return new Uint8Array();
  }
};
const toBase64 = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(""));

const style = (byte: number): ListsCellStyle | undefined => {
  const fill = swatchOfCode(byte >> 4);
  const text = swatchOfCode(byte & 15);
  return fill || text ? { ...(fill ? { fill } : {}), ...(text ? { text } : {}) } : undefined;
};

/** A 26-bit column mask starting at bit `at` of a row's 8 bytes (most significant bit first). */
const maskAt = (rec: Uint8Array, at: number) =>
  Array.from({ length: COLS }, (_, c) => (rec[(at + c) >> 3]! >> (7 - ((at + c) & 7))) & 1);

/** The parts of a <tb:color> that aren't colours Axiom reads, to be written back as they came. */
const KNOWN = /^(?:columns|cells|rows)$/;
const EXTRA = /^(?:<(\w+:)?(\w+)(?: [\w:.-]+="[^"<>&]*")*>[0-9A-Za-z+/=\s]*<\/\1?\2>|<(?:\w+:)?\w+(?: [\w:.-]+="[^"<>&]*")*\/>)*$/;

/**
 * A page's colours from the file's <tb:color> element (as text), as Axiom's:
 * each cell's own (`styles`, "col:row" in the selection's rows), each column's
 * and each row's (with the columns its mask leaves out), and anything else the
 * element holds, kept to be written back.
 */
export function readTiColour(xml: string): SheetColours & { extra?: string } {
  const out: SheetColours & { extra?: string } = {};
  const body = /^<(?:\w+:)?color\b[^>]*>([\s\S]*)<\/(?:\w+:)?color>\s*$/.exec(xml.trim())?.[1] ?? "";
  const extra: string[] = [];
  for (const m of body.matchAll(/<((?:\w+:)?(\w+))\b[^>]*?(?:\/>|>([^<]*)<\/\1>)/g)) {
    const [whole, , name, text = ""] = m;
    if (!KNOWN.test(name!)) {
      extra.push(whole!);
      continue;
    }
    if (name === "columns") {
      for (let c = 0; c < COLS; c++) {
        const s = style(parseInt(text.slice(c * 2, c * 2 + 2), 16) || 0);
        if (s) (out.colStyles ??= {})[c] = s;
      }
    } else if (name === "cells") {
      const b = fromBase64(text);
      if (b.length < 1) continue;
      for (let i = 1; i < b.length && i <= CELL_ROWS * COLS; i++) {
        const row = b[0]! * CELL_ROWS + Math.floor((i - 1) / COLS);
        const col = (i - 1) % COLS;
        // The name and formula cells hold only the marks a coloured column leaves; the handheld never colours them.
        const s = row >= 2 ? style(b[i]!) : undefined;
        if (s) (out.styles ??= {})[`${col}:${row}`] = s;
      }
    } else {
      const b = fromBase64(text);
      for (let k = 0; 1 + k * 8 + 8 <= b.length && k < ROW_BLOCK; k++) {
        const rec = b.subarray(1 + k * 8, 9 + k * 8);
        const fill = swatchOfCode(rec[0]! >> 4);
        const textColour = swatchOfCode(rec[0]! & 15);
        if (!fill && !textColour) continue;
        const off = (mask: number[]) => mask.flatMap((on, c) => (on ? [] : [c]));
        const fillOff = fill ? off(maskAt(rec, 34)) : [];
        const textOff = textColour ? off(maskAt(rec, 8)) : [];
        // A mask with no columns at all shows nothing of that colour.
        const r: ListsRowStyle = {
          ...(fill && fillOff.length < COLS ? { fill } : {}),
          ...(textColour && textOff.length < COLS ? { text: textColour } : {}),
          ...(fill && fillOff.length && fillOff.length < COLS ? { fillOff } : {}),
          ...(textColour && textOff.length && textOff.length < COLS ? { textOff } : {}),
        };
        if (r.fill || r.text) (out.rowStyles ??= {})[2 + b[0]! * ROW_BLOCK + k] = r;
      }
    }
  }
  const kept = extra.join("");
  if (kept && EXTRA.test(kept)) out.extra = kept;
  return out;
}

const byte = (s: ListsCellStyle | undefined) => (tiColourCode(s?.fill) << 4) | tiColourCode(s?.text);

/**
 * A page's colours as the handheld's <tb:color> element: its columns always
 * (zeros when nothing is coloured, as the handheld writes it), a cells block
 * for each 40 rows that hold a colour and a rows block for each 139 rows that
 * have one, then whatever the file's element held that Axiom doesn't read.
 */
export function tiColourXml(p: SheetColours, extra?: string): string {
  const columns = Array.from({ length: COLS }, (_, c) => byte(p.colStyles?.[c]).toString(16).padStart(2, "0").toUpperCase()).join("");
  const cells = new Map<number, Uint8Array>();
  const cellBlock = (n: number) => {
    let b = cells.get(n);
    if (!b) cells.set(n, (b = new Uint8Array(1 + CELL_ROWS * COLS)));
    b[0] = n;
    return b;
  };
  // A coloured column's name and formula cells keep the usual look, marked as the handheld marks them.
  for (let c = 0; c < COLS; c++)
    if (byte(p.colStyles?.[c])) {
      const b = cellBlock(0);
      b[1 + c] = 0x61;
      b[1 + COLS + c] = 0x51;
    }
  for (const [key, s] of Object.entries(p.styles ?? {})) {
    const [col, row] = key.split(":").map(Number) as [number, number];
    const v = byte(s);
    // The handheld colours no name or formula cell, and has 26 columns.
    if (!v || !(row >= 2) || !(col >= 0 && col < COLS)) continue;
    cellBlock(Math.floor(row / CELL_ROWS))[1 + (row % CELL_ROWS) * COLS + col] = v;
  }
  const rows = new Map<number, Uint8Array>();
  for (const [key, r] of Object.entries(p.rowStyles ?? {})) {
    const k = Number(key) - 2;
    const fill = tiColourCode(r.fill);
    const text = tiColourCode(r.text);
    if (!(k >= 0) || !(fill || text)) continue;
    const n = Math.floor(k / ROW_BLOCK);
    let b = rows.get(n);
    if (!b) rows.set(n, (b = new Uint8Array(1 + ROW_BLOCK * 8)));
    b[0] = n;
    const at = 1 + (k % ROW_BLOCK) * 8;
    b[at] = (fill << 4) | text;
    const mark = (from: number, off: number[] | undefined) => {
      for (let c = 0; c < COLS; c++) if (!off?.includes(c)) b![at + ((from + c) >> 3)]! |= 0x80 >> ((from + c) & 7);
    };
    if (text) mark(8, r.textOff);
    if (fill) mark(34, r.fillOff);
  }
  const blocks = (m: Map<number, Uint8Array>, tag: string) =>
    [...m.keys()].sort((a, b) => a - b).map((n) => `<tb:${tag}>${toBase64(m.get(n)!)}</tb:${tag}>`).join("");
  const kept = extra && EXTRA.test(extra) ? extra : "";
  return `<tb:color version="2.0"><tb:columns>${columns}</tb:columns>${blocks(cells, "cells")}${blocks(rows, "rows")}${kept}</tb:color>`;
}
