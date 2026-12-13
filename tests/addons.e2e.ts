// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect, type App, type Screen } from "e2e";

/** The store, opened once the page has booted (a click during the loading screen is lost). */
async function openStore(app: App, screen: Screen) {
  await app.open("/");
  await screen.getByRole("button", "New Calculator document").waitFor();
  await screen.getByRole("button", "Browse add-ons").first().tap();
}

// The add-on store (addons/addons-panel.tsx): Featured is a spotlight with a
// tab for each featured add-on, and each add-on has a page of its own.
describe("add-on store", () => {
  test("moves the Featured spotlight with its tabs and the arrow keys", async ({ app, screen }) => {
    await openStore(app, screen);
    const store = screen.getByRole("dialog", "Add-ons");
    const tabs = store.getByRole("tablist", "Featured add-ons");

    await tabs.getByRole("tab", "Practice").tap();
    await store.getByRole("group", "2 of 3: Practice").waitFor();
    await tabs.getByRole("tab", "Practice").press("ArrowRight");

    await expect(store.getByRole("group", "3 of 3: Presenter")).toBeVisible();
    await expect(tabs.getByRole("tab", "Presenter")).toBeFocused();
  });

  test("opens an add-on's page from its card", async ({ app, screen }) => {
    await openStore(app, screen);
    const store = screen.getByRole("dialog", "Add-ons");

    await store.getByRole("button", "Formula Sheets").tap();

    await expect(store.getByRole("heading", "Formula Sheets")).toBeVisible();
    await expect(store.getByRole("button", "Install Formula Sheets")).toBeVisible();
  });
});
