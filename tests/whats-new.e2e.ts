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
});
