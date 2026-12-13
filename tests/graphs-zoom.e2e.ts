// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, test } from "e2e";
import { openGraphs } from "./helpers";

// Window / Zoom on a Graphs page, against the window the handheld leaves (checked on a real CX II CAS).
describe("graphs zoom", () => {
  test("Zoom – Box zooms to the box drawn with the keys, its corners on whole pixels", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    const keypad = screen.getByRole("group", "Keypad");
    for (const k of ["x", "^", "2", "Enter"]) await calculator.press(k);
    await keypad.getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Window \/ Zoom$/).tap();
    await screen.getByRole("menuitem", /Zoom – Box$/).tap();

    // The 1st corner at the middle (the origin), then the 2nd two presses right and one down.
    for (const k of ["Enter", "ArrowRight", "ArrowRight", "ArrowDown", "Enter", "Escape"]) await calculator.press(k);
    await keypad.getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Window \/ Zoom$/).tap();
    await screen.getByRole("menuitem", /Window Settings\.\.\.$/).tap();

    const dialog = screen.getByRole("dialog", /Window Settings/);
    await expect(dialog.getByRole("button", "1.0062893081761")).toHaveCount(1);
    await expect(dialog.getByRole("button", "-0.314465408805")).toHaveCount(1);
    await expect(dialog.getByRole("button", "0")).toHaveCount(2);
  });

  test("Zoom – Fit takes y = x's top just past XMax, to the handheld's last digit", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    const keypad = screen.getByRole("group", "Keypad");
    for (const k of ["x", "Enter"]) await calculator.press(k);
    await keypad.getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Window \/ Zoom$/).tap();
    await screen.getByRole("menuitem", /Zoom – Fit$/).tap();

    await keypad.getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Window \/ Zoom$/).tap();
    await screen.getByRole("menuitem", /Window Settings\.\.\.$/).tap();

    const dialog = screen.getByRole("dialog", /Window Settings/);
    await expect(dialog.getByRole("button", "-12.0000901234568")).toHaveCount(1);
    await expect(dialog.getByRole("button", "12.0009913580248")).toHaveCount(1);
  });
});
