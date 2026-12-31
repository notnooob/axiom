// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect, type App, type Browser, type Screen } from "e2e";

const PHONE = { width: 390, height: 844 };
const ADDONS = ["practice", "formulas", "keycoach", "worksheet", "teacher", "lessons", "snapshot", "read-aloud"];

/** How far the page can scroll sideways. */
const over = () => document.documentElement.scrollWidth - innerWidth;

/** How light the wash behind Practice's Hint and Answer is, 0 to 255: white shows on a dark panel, a dark one on cream. */
const wash = () => {
  const row = document.querySelector("form [aria-pressed]")!.parentElement!;
  const pen = document.createElement("canvas").getContext("2d")!;
  pen.fillStyle = getComputedStyle(row).backgroundColor;
  pen.fillRect(0, 0, 1, 1);
  const [r, g, b] = pen.getImageData(0, 0, 1, 1).data;
  return Math.max(r!, g!, b!);
};

/** The page in a theme, at a phone's width unless `size` says otherwise, with these add-ons installed. */
async function openIn(app: App, screen: Screen, browser: Browser, theme: string, addons: string[] = [], size = PHONE) {
  await browser.setViewport(size);
  await app.open("/");
  await browser.evaluate(
    ([t, a]: [string, string[]]) => {
      localStorage.setItem("axiom.theme", JSON.stringify(t));
      localStorage.setItem("axiom.addons", JSON.stringify(a));
      localStorage.setItem("axiom.keypadAsked", "true");
    },
    [theme, addons] as [string, string[]],
  );
  await app.open("/");
  await screen.getByRole("button", "New Calculator document").waitFor();
}

// Every theme's own controls (screen/layouts.tsx) at the width where its bar, dock or toolbar gives way.
describe("themes on a phone", () => {
  for (const theme of ["studio", "graphite", "paper", "desk", "dock", "deck", "split"])
    test(`opens Settings in ${theme}`, async ({ app, screen, browser }) => {
      await openIn(app, screen, browser, theme);

      await screen.getByRole("button", "Settings").tap();

      await expect(screen.getByRole("dialog", "Settings")).toBeVisible();
    });

  test("opens the add-on store in Paper", async ({ app, screen, browser }) => {
    await openIn(app, screen, browser, "paper", ["practice"]);

    await screen.getByRole("button", "Browse add-ons").tap();

    await expect(screen.getByRole("dialog", "Add-ons")).toBeVisible();
  });

  test("keeps the header on the page however many add-ons there are", async ({ app, screen, browser }) => {
    await openIn(app, screen, browser, "studio", ADDONS);
    await screen.getByRole("button", "Read Aloud").waitFor();

    expect(await browser.evaluate(over)).toBeLessThanOrEqual(0);
    await expect(screen.getByRole("button", "More")).toBeInViewport();
  });
});

/** How much of Formula Sheets' sheet is in the window, and whether the calculator's screen is all in view beside it. */
const sideBySide = () => {
  const sheet = document.querySelector('aside[aria-label="Formula Sheets"]')!.getBoundingClientRect();
  const screen = document.querySelector("[data-cas-screen]")!.getBoundingClientRect();
  return { tall: Math.min(sheet.bottom, innerHeight) - sheet.top, wide: sheet.width, clear: sheet.right <= screen.left, screenIn: screen.top >= 0 && screen.bottom <= innerHeight && screen.right <= innerWidth };
};

// Each theme puts its add-ons in a different place, and the header, tabs or toolbar over the calculator are of different heights.
describe("themes on a phone held sideways", () => {
  for (const [theme, width, height] of [["studio", 844, 390], ["graphite", 667, 375], ["paper", 932, 430], ["deck", 667, 375]] as const)
    test(`an add-on opens beside the calculator's screen in ${theme} at ${width} × ${height}`, async ({ app, screen, browser }) => {
      await openIn(app, screen, browser, theme, ADDONS, { width, height });
      await screen.getByRole("button", "Formula Sheets").tap();
      await screen.getByRole("button", "Close Formula Sheets").waitFor();

      const at = await browser.evaluate(sideBySide);
      expect(at.tall).toBeGreaterThan(300);
      expect(at.wide).toBeGreaterThan(300);
      expect(at.clear).toBe(true);
      expect(at.screenIn).toBe(true);
      await screen.getByRole("button", "Close Formula Sheets").tap();
      await expect(screen.getByRole("group", "Keypad").getByRole("button", "menu")).toBeInViewport({ ratio: 1 });
    });
});

describe("themes on a computer", () => {
  test("an add-on's sheet isn't squeezed to its header in a short, narrow window", async ({ app, screen, browser }) => {
    await openIn(app, screen, browser, "studio", ["formulas"], { width: 900, height: 600 });
    await screen.getByRole("button", "Formula Sheets").tap();

    await expect(screen.getByRole("searchbox", "Search formulas")).toBeInViewport({ ratio: 1 });
  });

  test("Paper keeps the page it hasn't pulled out from making the window scroll sideways", async ({ app, screen, browser }) => {
    await openIn(app, screen, browser, "paper", ["practice"], { width: 1100, height: 700 });
    await screen.getByRole("button", "Practice").waitFor();

    expect(await browser.evaluate(over)).toBeLessThanOrEqual(0);
  });

  for (const [theme, shows] of [["paper", "darker"], ["studio", "lighter"]] as const)
    test(`an add-on's panel draws its fills ${shows} than itself in ${theme}`, async ({ app, screen, browser }) => {
      await openIn(app, screen, browser, theme, ["practice"], { width: 1440, height: 900 });
      await screen.getByRole("button", "Practice").tap();
      await screen.getByRole("button", "Hint", { exact: true }).waitFor();

      const light = await browser.evaluate(wash);
      if (theme === "paper") expect(light).toBeLessThan(80);
      else expect(light).toBeGreaterThan(200);
    });
});
