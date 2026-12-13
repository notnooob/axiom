// SPDX-License-Identifier: GPL-3.0-or-later
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parsePtt } from "../state/ptt";
import { ACTIVE_KEY } from "./ai/threads";
import { MARKS } from "./marks";
import { activeAddons, ADDONS, CATEGORIES, installedFrom, PACKS } from "./registry";
import { PACK_DB, PACK_PREFS } from "./packs/store";

describe("add-on registry", () => {
  it("names each add-on after the folder of its addon.tsx (scripts/precache.mjs splits the build by it)", () => {
    for (const a of ADDONS) expect(existsSync(fileURLToPath(new URL(`./${a.id}/addon.tsx`, import.meta.url))), a.id).toBe(true);
  });
  it("gives every permission a reason, and network a host", () => {
    for (const a of ADDONS) {
      for (const x of a.permissions) expect(x.why.length, `${a.id} ${x.p}`).toBeGreaterThan(10);
      if (a.permissions.some((x) => x.p === "network")) expect(a.hosts?.length, a.id).toBeGreaterThan(0);
    }
  });
  it("gives every add-on what its store page shows", () => {
    for (const a of ADDONS) {
      expect(CATEGORIES[a.category], a.id).toBeDefined();
      expect(a.author && a.tagline && a.about, a.id).toBeTruthy();
      // Its icon and colour (marks.ts), dark enough for the white glyph.
      expect(MARKS[a.id]?.hue, a.id).toMatch(/^#[0-9a-f]{6}$/);
      expect(a.features.length, a.id).toBeGreaterThanOrEqual(3);
      // The overview is short: the Features blocks carry the detail.
      expect(a.about.length, a.id).toBeLessThan(400);
    }
  });
  it("declares the assistant's chats for removal", () => {
    expect(ADDONS.find((a) => a.id === "ai")?.data.local).toContain(ACTIVE_KEY);
  });
  it("declares everything Packs keeps, so removing it with its data leaves nothing", () => {
    const d = PACKS.data;
    expect(d?.idb).toEqual([PACK_DB]);
    expect(d?.prefs).toEqual([...PACK_PREFS]);
  });
  it("keeps Packs off the store's shelves, but installable, and off in a test", () => {
    expect(ADDONS.some((a) => a.id === "packs")).toBe(false);
    expect(activeAddons(["packs"], null)).toEqual([PACKS]);
    expect(activeAddons(["packs"], parsePtt("ptt:Radian:No:No:No:No:No"))).toHaveLength(0);
    // No panel or page: everything about packs is in the store's Packs tab.
    expect(PACKS.permissions.some((x) => x.p === "panel" || x.p === "page")).toBe(false);
  });
  it("keeps the assistant for a student who set it up before Add-ons", () => {
    expect(installedFrom(null, { provider: "anthropic" })).toEqual(["ai"]);
    expect(installedFrom(null, null)).toEqual([]);
    expect(installedFrom([], { provider: "anthropic" })).toEqual([]);
    expect(installedFrom(["ai", "gone"], null)).toEqual(["ai"]);
  });
  it("keeps a calculator off the cable during a test", () => {
    // A document going onto a handheld mid-test is exactly what Press-to-Test is for.
    expect(activeAddons(["handheld-extended"], null).map((a) => a.id)).toEqual(["handheld-extended"]);
    expect(activeAddons(["handheld-extended"], parsePtt("ptt:Radian:No:No:No:No:No"))).toHaveLength(0);
  });
  it("leaves out an add-on Press-to-Test switches off", () => {
    expect(activeAddons(["ai"], null).map((a) => a.id)).toEqual(["ai"]);
    expect(activeAddons(["ai"], parsePtt("ptt:Radian:No:No:No:No:No"))).toHaveLength(1);
    expect(activeAddons(["ai"], parsePtt("ptt:Radian:No:No:No:No:Yes"))).toHaveLength(0);
  });
});
