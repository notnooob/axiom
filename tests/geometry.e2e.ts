// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import type { App, Screen } from "e2e";

/** A new Geometry document: page 1.1, nothing on it yet. */
async function openGeometry(app: App, screen: Screen) {
  await app.open("/");
  await screen.getByRole("button", "New Geometry document").tap({ timeout: 120_000 });
  await screen.getByRole("img", /^Geometry: 0 objects/).waitFor();
}

// The ctrl menu is for what the pointer is over, as on the handheld (checked on a real CX II CAS).
describe("geometry ctrl menu", () => {
  test("a right-click on a point opens the point's own menu, with Redefine and Pin", async ({ app, screen }) => {
    await openGeometry(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("p");
    await screen.getByRole("img", /^Geometry: 0 objects/).tap();
    await calculator.press("Escape");
    const plane = screen.getByRole("img", /^Geometry: 1 objects/);

    await plane.secondaryTap();

    await expect(screen.getByRole("menuitem", /Redefine$/)).not.toHaveAttribute("aria-disabled", "true");
    await expect(screen.getByRole("menuitem", /Pin$/)).toHaveCount(1);
    await expect(screen.getByRole("menuitem", /Delete all$/)).toHaveCount(0);
  });
});
