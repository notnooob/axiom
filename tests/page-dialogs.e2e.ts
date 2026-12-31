// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect, type App, type Browser, type Screen } from "e2e";

/** The focus is in this dialog, or menu. */
const inside = (name: string) => document.activeElement?.closest("[role=dialog], [role=menu]")?.getAttribute("aria-label") === name;

/** Tab from the dialog's last control goes to its first, and Shift+Tab back: how many of the presses left it. */
async function strays(browser: Browser, name: string) {
  let out = 0;
  for (const key of [...Array<string>(4).fill("Shift+Tab"), ...Array<string>(8).fill("Tab")]) {
    await browser.keyboard.press(key);
    if (!(await browser.evaluate(inside, name))) return ++out;
  }
  return out;
}

const open = (app: App, screen: Screen, path = "/") => app.open(path).then(() => screen.getByRole("button", "New Calculator document").waitFor());

describe("a dialog on the page", () => {
  for (const [name, button] of [["Settings", "Settings"], ["Add-ons", "Browse add-ons"], ["What's new in Axiom", /^v\d/]] as const)
    test(`${name} keeps Tab inside it, and gives the focus back to its button`, async ({ app, screen, browser }) => {
      await open(app, screen);
      const opener = screen.getByRole("button", button).first();
      await opener.press("Enter");
      const dialog = screen.getByRole("dialog", name);
      await dialog.waitFor();
      const left = await strays(browser, name);
      await dialog.press("Escape");
      await dialog.waitFor({ state: "hidden" });

      expect(left).toBe(0);
      await expect(opener).toBeFocused();
    });

  test("the Handheld dialog keeps Tab inside it, and gives the focus back to the menu it came from", async ({ app, screen, browser }) => {
    await open(app, screen, "/?simcalc");
    await screen.getByRole("button", "More").tap();
    await screen.getByRole("menuitem", /^Handheld/).tap();
    const dialog = screen.getByRole("dialog", "Handheld");
    await dialog.waitFor();
    const left = await strays(browser, "Handheld");
    await dialog.press("Escape");
    await dialog.waitFor({ state: "hidden" });

    expect(left).toBe(0);
    await expect(screen.getByRole("button", "More")).toBeFocused();
  });

  test("Profiles takes the keyboard when it opens, with animations off too", async ({ app, screen, browser }) => {
    await open(app, screen);
    await browser.evaluate(() => ((document.documentElement.dataset.motion = "off"), true));
    await screen.getByRole("button", "Profiles").press("Enter");
    const panel = screen.getByRole("dialog", "Profiles");
    await panel.press("Tab");

    await expect(panel.getByRole("textbox", "New profile name")).toBeFocused();
  });
});
