// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Every add-on's icon, drawn for Axiom: a flat key in the add-on's own colour
 * with a white glyph on it, the way the handheld's Home screen draws its apps
 * (solid tiles, one plain white picture each), plus a little of a real key's
 * light from above.
 *
 * Plain data and string building, no React, so the store (addon-icon.tsx), the
 * banners (scripts/make-banners.mjs) and the screenshots
 * (scripts/make-addon-shots.mjs) all draw the same picture: Node runs this file
 * directly.
 *
 * Each glyph is on a 24-unit grid, centred in the 32-unit tile: `back` is the
 * object in a softer white, `line` its 2-unit strokes, `solid` the one part
 * that's filled in full white. Keep a glyph to a few shapes, so it still
 * reads at 16 px in a tab.
 */

export type Mark = {
  /** The tile's colour, dark enough for a white glyph (at least 4:1). */
  hue: string;
  /** Filled, soft: the object the glyph is of. */
  back?: string;
  /** Stroked, 2 units, round. */
  line?: string;
  /** Filled, full white: the detail that names it. */
  solid?: string;
};

export const MARKS: Record<string, Mark> = {
  // A speech bubble with a spark in it.
  ai: {
    hue: "#6650e0",
    back: `<path d="M6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11.2l-3.9 3.3c-.4.3-.9 0-.9-.4V16A2.5 2.5 0 0 1 4 13.5v-7A2.5 2.5 0 0 1 6.5 4z"/>`,
    solid: `<path d="M12 5.6c.4 2.4 1.6 3.6 4 4-2.4.4-3.6 1.6-4 4-.4-2.4-1.6-3.6-4-4 2.4-.4 3.6-1.6 4-4z"/>`,
  },
  // A question card, marked right.
  practice: {
    hue: "#11805b",
    back: `<rect x="3.5" y="3.5" width="13" height="17" rx="2.5"/>`,
    line: `<path d="M7 8h6"/><path d="M9.5 14.5l3 3 8-9"/>`,
  },
  // The root template: a radical over an empty box, as the templates palette shows one.
  formulas: {
    hue: "#b9560f",
    back: `<rect x="13" y="9" width="6.5" height="8.5" rx="1.4"/>`,
    line: `<path d="M3.5 13.5h2.3l3 6.5L13 5.5h7.5"/>`,
  },
  // A menu with one item picked, and the pointer picking it.
  keycoach: {
    hue: "#3b7a26",
    back: `<rect x="3" y="3.5" width="15" height="14.5" rx="2.5"/>`,
    line: `<path d="M6.5 7.3h8"/><path d="M6.5 14.3h4.5"/>`,
    solid: `<rect x="5" y="9.55" width="11" height="2.5" rx="1.25"/><path d="M13.6 12.4v8.4c0 .4.5.6.8.3l2-1.9 1.4 2.9c.1.3.4.4.7.3l.9-.4c.3-.1.4-.4.3-.7l-1.4-2.9 2.8-.2c.4 0 .6-.5.3-.8l-6.9-5.4c-.3-.2-.7 0-.7.4z" stroke="{hue}" stroke-width="1.4" stroke-linejoin="round" paint-order="stroke"/>`,
  },
  // A handout: a page with its corner turned and questions down it.
  worksheet: {
    hue: "#41608c",
    back: `<path d="M6.5 3H14l5 5v11.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3z"/>`,
    line: `<path d="M14 3.5V8h4.5"/><path d="M8.5 12h7"/><path d="M8.5 15.5h7"/><path d="M8.5 19h3.5"/>`,
  },
  // A clipboard with a quiz on it.
  teacher: {
    hue: "#b8264b",
    back: `<rect x="4.5" y="4.5" width="15" height="17" rx="2.5"/>`,
    line: `<path d="M8 11.5l1.4 1.4L12 10.3"/><path d="M8 16.5l1.4 1.4 2.6-2.6"/><path d="M14 11.8h2.5"/><path d="M14 16.8h2.5"/>`,
    solid: `<rect x="8.5" y="2.5" width="7" height="4" rx="1.4"/>`,
  },
  // A projector screen on its stand, with the laser pointer's dot.
  presenter: {
    hue: "#c7431f",
    back: `<rect x="4.5" y="4.5" width="15" height="10.5" rx="1.2"/>`,
    line: `<path d="M3 4.5h18"/><path d="M12 15v3.2"/><path d="M8.5 21l3.5-2.8 3.5 2.8"/>`,
    solid: `<circle cx="14.6" cy="9.4" r="1.9"/>`,
  },
  // Play, and the steps a lesson moves through.
  lessons: {
    hue: "#215cd0",
    back: `<circle cx="12" cy="10" r="7"/>`,
    line: `<path d="M4.5 20.5h3"/><path d="M10.5 20.5h3"/><path d="M16.5 20.5h3"/>`,
    solid: `<path d="M10.2 7.4v5.2c0 .5.5.8.9.5l4-2.6c.4-.2.4-.8 0-1l-4-2.6c-.4-.3-.9 0-.9.5z"/>`,
  },
  // A screen inside a camera's crop marks.
  snapshot: {
    hue: "#0a7590",
    back: `<rect x="7.5" y="8" width="9" height="8" rx="1.5"/>`,
    line: `<path d="M3.5 8.5V6A2.5 2.5 0 0 1 6 3.5h2.5"/><path d="M15.5 3.5H18A2.5 2.5 0 0 1 20.5 6v2.5"/><path d="M20.5 15.5V18a2.5 2.5 0 0 1-2.5 2.5h-2.5"/><path d="M8.5 20.5H6A2.5 2.5 0 0 1 3.5 18v-2.5"/>`,
  },
  // A speaker and its sound.
  "read-aloud": {
    hue: "#9c368f",
    back: `<path d="M3.5 10a1 1 0 0 1 1-1h2.8l4.1-3.6c.6-.5 1.6-.1 1.6.8v11.6c0 .9-1 1.3-1.6.8L7.3 15H4.5a1 1 0 0 1-1-1z"/>`,
    line: `<path d="M16 9.2a4 4 0 0 1 0 5.6"/><path d="M18.8 6.4a8 8 0 0 1 0 11.2"/>`,
  },
  // The handheld, on its cable.
  "handheld-extended": {
    hue: "#3a4452",
    back: `<rect x="4" y="2.5" width="10.5" height="17" rx="2.8"/>`,
    line: `<path d="M9.25 19.5v.5a1.5 1.5 0 0 0 1.5 1.5h6.75a2.5 2.5 0 0 0 2.5-2.5V11"/>`,
    solid: `<rect x="6.2" y="4.7" width="6.1" height="5.3" rx="1"/><circle cx="7" cy="13" r=".95"/><circle cx="9.25" cy="13" r=".95"/><circle cx="11.5" cy="13" r=".95"/><circle cx="7" cy="16" r=".95"/><circle cx="9.25" cy="16" r=".95"/><circle cx="11.5" cy="16" r=".95"/><rect x="18.25" y="6.5" width="3.5" height="4.5" rx=".8"/>`,
  },
  // Building blocks, one more on top.
  packs: {
    hue: "#6f5a2c",
    back: `<rect x="3.5" y="12.5" width="8" height="8" rx="1.6"/><rect x="12.5" y="12.5" width="8" height="8" rx="1.6"/>`,
    solid: `<rect x="8" y="3.5" width="8" height="8" rx="1.6"/>`,
  },
};

/** The colour of an add-on, for things drawn in it (a feature's chip, a banner's light). */
export const hueOf = (id: string): string => MARKS[id]?.hue ?? "#4a4a4a";

/**
 * An add-on's icon as SVG markup: the 32-unit tile and its glyph. uid keeps
 * the gradients of two icons on one page apart. Under 20 px the key's light
 * is left out: it would only blur the edge.
 */
export function markInner(id: string, uid: string, size = 48): string {
  const m = MARKS[id] ?? { hue: "#4a4a4a" };
  const lit = size >= 20;
  return [
    lit
      ? `<defs><linearGradient id="${uid}l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".14"/></linearGradient></defs>`
      : "",
    `<rect width="32" height="32" rx="8.5" fill="${m.hue}"/>`,
    lit ? `<rect width="32" height="32" rx="8.5" fill="url(#${uid}l)"/><rect x=".5" y=".5" width="31" height="31" rx="8" fill="none" stroke="#fff" stroke-opacity=".14"/>` : "",
    `<g transform="translate(4 4)">`,
    m.back ? `<g fill="#fff" fill-opacity=".38">${m.back}</g>` : "",
    m.line ? `<g fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${m.line}</g>` : "",
    m.solid ? `<g fill="#fff">${m.solid.replaceAll("{hue}", m.hue)}</g>` : "",
    `</g>`,
  ].join("");
}

/** The whole icon as an SVG file's text, size pixels square. */
export const markSvg = (id: string, size: number, uid = `m-${id}`): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">${markInner(id, uid, size)}</svg>`;

/** Just the glyph, in one colour, for a banner or a watermark: 24 units square. */
export function glyphSvg(id: string, color = "#fff", back = 0.38): string {
  const m = MARKS[id];
  if (!m) return "";
  return [
    m.back ? `<g fill="${color}" fill-opacity="${back}">${m.back}</g>` : "",
    m.line ? `<g fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${m.line}</g>` : "",
    m.solid ? `<g fill="${color}">${m.solid.replaceAll("{hue}", "transparent")}</g>` : "",
  ].join("");
}
