// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";

// What's new (screen/changelog-panel.tsx), opened with ?whatsnew: a release's
// pictures open full size, over the notes rather than in place of them.
describe("what's new", () => {
  test("opens a release's picture full size and closes back to the notes", async ({ app, screen }) => {
    await app.open("/?whatsnew");
    const notes = screen.getByRole("dialog", "What's new in Axiom");
    await notes.getByRole("navigation", "Releases").getByRole("button", /^v0\.4\.0/).tap();

    await notes.getByRole("button", /^Open Axiom 0\.4:/).tap();
    const picture = screen.getByRole("dialog", "Release picture");
    await picture.waitFor();
    await picture.press("Escape");

    await expect(picture).toBeHidden();
    await expect(notes.getByRole("heading", "v0.4.0")).toBeVisible();
  });

  test("keeps the keyboard in the section bar when the notes scroll back to their top", async ({ app, screen, browser }) => {
    await app.open("/?whatsnew");
    const notes = screen.getByRole("dialog", "What's new in Axiom");
    await notes.getByRole("navigation", "Releases").getByRole("button", /^v0\.4\.0/).tap();
    await notes.getByRole("navigation", "Sections").getByRole("button").last().press("Enter");
    const bar = notes.getByRole("navigation", "Jump to a section");
    const section = bar.getByRole("button").nth(1);
    await bar.getByRole("button").nth(2).press("Shift+Tab");
    await expect(section).toBeFocused();

    // The notes' scroller, back to the top; then as long as the bar takes to go.
    await browser.evaluate(async () => {
      let box = document.activeElement!.closest("nav")!.parentElement!;
      while (getComputedStyle(box).overflowY !== "auto") box = box.parentElement!;
      box.scrollTo({ top: 0, behavior: "instant" });
      await new Promise((r) => setTimeout(r, 600));
    });

    await expect(section).toBeFocused();
    // Out of the bar, it goes as it does for a mouse.
    await bar.getByRole("button").first().press("Shift+Tab");
    await expect(bar).toBeHidden();
  });
});
