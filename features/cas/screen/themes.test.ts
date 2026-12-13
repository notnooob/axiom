// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { THEMES, THEME_IDS } from "./themes";

describe("themes", () => {
  it("lists every theme once, each with a name, a blurb and a complete preview", () => {
    expect(THEME_IDS.length).toBe(Object.keys(THEMES).length);
    for (const id of THEME_IDS) {
      const t = THEMES[id];
      expect(t.name.length).toBeGreaterThan(0);
      expect(t.blurb.length).toBeGreaterThan(0);
      expect(["under", "above", "dock", "island", "rail", "header"]).toContain(t.preview.bar);
      expect(["beside", "under"]).toContain(t.preview.keys);
      for (const colour of [t.preview.page, t.preview.key, t.preview.accent]) expect(colour).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("keeps Studio in the page's own colours, its controls in the header", () => {
    expect(THEMES.studio.vars).toBeUndefined();
    expect(THEMES.studio.body).toBeUndefined();
    expect(THEMES.studio.preview).toMatchObject({ bar: "header", keys: "beside" });
  });

  it("lays Deck's keypad under the screen and every other theme's beside it", () => {
    for (const id of THEME_IDS) expect(THEMES[id].preview.keys).toBe(id === "deck" ? "under" : "beside");
  });
});
