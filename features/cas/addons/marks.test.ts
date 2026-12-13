// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { MARKS, markInner } from "./marks";

/** WCAG's contrast of white on a colour. */
const onWhite = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
};

describe("add-on icons", () => {
  it("keeps every tile dark enough for its white glyph", () => {
    for (const [id, m] of Object.entries(MARKS)) expect(onWhite(m.hue), id).toBeGreaterThanOrEqual(4);
  });
  it("gives every add-on its own colour", () => {
    const hues = Object.values(MARKS).map((m) => m.hue);
    expect(new Set(hues).size).toBe(hues.length);
  });
  it("keeps two icons' gradients apart on one page", () => {
    expect(markInner("ai", "a1")).toContain('id="a1l"');
    expect(markInner("ai", "a1", 16)).not.toContain("linearGradient");
  });
});
