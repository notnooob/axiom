// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, test } from "e2e";
import { openGraphs } from "./helpers";

// The Graphs page's ctrl menu follows what the pointer is over, and Pin holds a graph in place
// (each menu checked on a real CX II CAS). The arrows move the pointer once the entry line is hidden:
// a fortieth of the graph a press, from the middle.
describe("graphs pointer context menus", () => {
  test("ctrl menu over the axes is the axes' own: Pin and Color live, Attributes greyed", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    // Close the entry line, then four presses right puts the pointer on the x axis at x = 2.
    for (const k of ["Escape", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "Shift+F10"]) await calculator.press(k);

    await expect(screen.getByRole("menuitem", "5 Pin")).toBeEnabled();
    await expect(screen.getByRole("menuitem", "6 Color")).toBeEnabled();
    await expect(screen.getByRole("menuitem", "2 Attributes")).toBeDisabled();
    await expect(screen.getByRole("menuitem", "3 Hide/Show")).toBeVisible();
  });

  test("Pin on a graph's ctrl menu turns it to Unpin, and undo leaves it pinned", async ({ app, screen }) => {
    await openGraphs(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    for (const k of ["x", "Enter"]) await calculator.press(k);
    await expect(screen.getByRole("status")).toHaveText("Plotted f1(x)=x");
    // Four right and six up: (2, 2), on f1(x) = x.
    for (const k of ["ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "Shift+F10"]) await calculator.press(k);
    await screen.getByRole("menuitem", "A Pin").tap();

    await calculator.press("Control+z");
    await calculator.press("Shift+F10");

    await expect(screen.getByRole("menuitem", "A Unpin")).toBeVisible();
    await expect(screen.getByRole("menuitem", "6 Edit Relation")).toBeVisible();
  });
});
