// SPDX-License-Identifier: GPL-3.0-or-later
/** Where the names on a figure go: a point's beside it, a line's, circle's or shape's on it. Pure. */

import type { Pt, Shape } from "./model";

/** How far a label's baseline is under the top of its box, in cm of a page that isn't zoomed (1.6 of the text's size): words hang from what they're about by the box's corner. */
export const LABEL_DROP = 1.64;

export type Box = { x: number; y: number; w: number; h: number };

/** Whether the segment from p to q goes through a box (x, y its middle). */
function crosses(p: Pt, q: Pt, b: Box): boolean {
  let [from, to] = [0, 1];
  for (const [at, d, mid, half] of [[p.x, q.x - p.x, b.x, b.w / 2], [p.y, q.y - p.y, b.y, b.h / 2]] as const) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(at - mid) >= half) return false;
      continue;
    }
    const [a, z] = [(mid - half - at) / d, (mid + half - at) / d];
    from = Math.max(from, Math.min(a, z));
    to = Math.min(to, Math.max(a, z));
  }
  return from < to;
}

/**
 * The middle of a point's name, on the screen (y down): under the point to its right, where the handheld puts it
 * (checked on a real CX II CAS), or if that covers the figure, the first place round the point that doesn't.
 * w: how wide the name is; em: how big its letters are; room: the screen's size; lines and boxes: what's drawn.
 */
export function nameSpot(p: Pt, w: number, em: number, room: { w: number; h: number }, lines: Pt[][], boxes: Box[]): Pt {
  const side = w / 2 + em * 0.16;
  const spots: [number, number][] = [
    [side, em * 1.05],
    [side, -em * 0.75],
    [-side, -em * 0.75],
    [-side, em * 0.85],
    [side + em * 0.3, 0],
    [-side - em * 0.3, 0],
    [0, -em * 0.9],
    [0, em],
  ];
  const clear = ([dx, dy]: [number, number]) => {
    const b = { x: p.x + dx, y: p.y + dy, w: w * 0.9, h: em * 0.7 };
    if (b.x - b.w / 2 < 0 || b.x + b.w / 2 > room.w || b.y - b.h / 2 < 0 || b.y + b.h / 2 > room.h) return false;
    if (boxes.some((o) => Math.abs(o.x - b.x) < (o.w + b.w) / 2 && Math.abs(o.y - b.y) < (o.h + b.h) / 2)) return false;
    return !lines.some((l) => l.some((q, i) => i > 0 && crosses(l[i - 1]!, q, b)));
  };
  const [dx, dy] = spots.find(clear) ?? spots[0]!;
  return { x: p.x + dx, y: p.y + dy };
}

/** Where a label nobody has moved starts, on its baseline: under a line's middle, at a circle's top right, by a shape's first corner. aspect: how tall a unit up is on the screen for one across. */
export function labelSpot(s: Shape, aspect: number): Pt {
  switch (s.t) {
    case "pt":
      return s.p;
    case "line": {
      const d = Math.hypot(s.q.x - s.p.x, (s.q.y - s.p.y) * aspect) || 1;
      // Under the line (a measurement goes over it), as the handheld puts s1.
      const n = { x: ((s.q.y - s.p.y) * aspect) / d, y: -(s.q.x - s.p.x) / d };
      const down = n.y > 0 || (Math.abs(n.y) < 1e-9 && n.x > 0) ? -1 : 1;
      return { x: (s.p.x + s.q.x) / 2 + n.x * down * 0.5, y: (s.p.y + s.q.y) / 2 + (n.y * down * 0.9) / aspect };
    }
    case "circle":
      return { x: s.c.x + s.r * 0.75, y: s.c.y + (s.ry ?? s.r) * 0.75 };
    case "poly":
      return { x: s.pts[0]!.x + 0.3, y: s.pts[0]!.y + 0.4 / aspect };
    case "curve":
      return s.pieces[0]?.[0] ?? { x: 0, y: 0 };
    case "value":
      return s.at;
  }
}
