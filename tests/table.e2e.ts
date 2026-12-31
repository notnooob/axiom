// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect, type Screen } from "e2e";
import { openGraphs } from "./helpers";

// The function table: Graphs' Split-screen Table (Ctrl+T) and a Lists &
// Spreadsheet page switched to Table, laid out and driven as on the handheld.
describe("function table", () => {
  /** Keys pressed on the calculator, one after another. */
  const keys = async (screen: Screen, ...ks: string[]) => {
    const calculator = screen.getByRole("application", "CAS calculator");
    for (const k of ks) await calculator.press(k);
  };
  /** A Graphs page with f1(x)=x^2 graphed. */
  const graphSquare = async (screen: Screen) => {
    await keys(screen, "x", "^", "2", "Enter");
    await expect(screen.getByRole("status")).toHaveText("Plotted f1(x)=x^(2)");
  };
  const table = (screen: Screen) => screen.getByRole("grid", "Function table");

  test("Ctrl+T on a Graphs page opens a column for each function, and the empty column drops down the picker", async ({ app, screen }) => {
    await openGraphs(app, screen);
    await graphSquare(screen);
    await keys(screen, "Control+t");
    await expect(table(screen).getByRole("columnheader", "f1(x):=")).toBeVisible();
    await expect(table(screen).getByRole("gridcell", "4.")).toBeVisible();

    await keys(screen, "ArrowRight");

    await expect(screen.getByRole("listbox", "Functions").getByRole("option", "f1")).toBeVisible();
  });

  test("Lists ▸ Switch to Table opens with only the picker, and picking a function fills its column", async ({ app, screen }) => {
    await openGraphs(app, screen);
    await keys(screen, "2", "x", "+", "1", "Enter");
    await keys(screen, "Control+i");
    await screen.getByRole("menuitem", /^4 Add Lists & Spreadsheet/).tap();
    await keys(screen, "Control+t");
    await expect(screen.getByRole("listbox", "Functions").getByRole("option", "f1")).toBeVisible();

    await keys(screen, "Enter");

    await expect(table(screen).getByRole("columnheader", "f1(x):=")).toBeVisible();
    await expect(table(screen).getByRole("gridcell", "3.")).toBeVisible();
  });

  test("Edit Table Settings with Independent: Ask takes typed x values and works out each", async ({ app, screen }) => {
    await openGraphs(app, screen);
    await graphSquare(screen);
    await keys(screen, "Control+t");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /^2 Table/).tap();
    await screen.getByRole("menuitem", /^5 Edit Table Settings/).tap();
    const dialog = screen.getByRole("dialog", "Table");
    await keys(screen, "Tab", "Tab", "ArrowRight");
    await screen.getByRole("listbox", "Independent").getByRole("option", "Ask").tap();
    await dialog.getByRole("button", "OK").tap();
    await expect(table(screen).getByRole("gridcell", "0.")).toHaveCount(0);

    await keys(screen, "ArrowLeft", "3", "Enter");

    await expect(table(screen).getByRole("rowheader", "3")).toBeVisible();
    await expect(table(screen).getByRole("gridcell", "9.")).toBeVisible();
  });

  test("Edit Expression in the split-screen table changes the graph's label too", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    await graphSquare(screen);
    await keys(screen, "Control+t");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /^2 Table/).tap();
    await screen.getByRole("menuitem", /^4 Edit Expression/).tap();

    await keys(screen, "x", "+", "7", "Enter");

    await expect(table(screen).getByRole("gridcell", "11.")).toBeVisible();
    await expect.poll(() => browser.evaluate(() => document.querySelector('[data-gobj="label:f1"]')?.textContent ?? "")).toMatch(/^f1\(x\)=x\+7/);
  });

  test("Delete Column on the x column is refused, and on a function's column takes it away", async ({ app, screen }) => {
    await openGraphs(app, screen);
    await graphSquare(screen);
    await keys(screen, "Control+t", "ArrowLeft");
    const menu = screen.getByRole("group", "Keypad").getByRole("button", "menu");
    await menu.tap();
    await screen.getByRole("menuitem", /^2 Table/).tap();
    await screen.getByRole("menuitem", /^2 Delete Column/).tap();
    await expect(screen.getByRole("alertdialog", "Selection Error")).toBeVisible();
    await keys(screen, "Enter", "ArrowRight");

    await menu.tap();
    await screen.getByRole("menuitem", /^2 Table/).tap();
    await screen.getByRole("menuitem", /^2 Delete Column/).tap();

    await expect(table(screen).getByRole("columnheader", "f1(x):=")).toHaveCount(0);
  });
});
