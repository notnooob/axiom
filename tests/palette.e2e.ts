// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import { openCalculator } from "./helpers";

// The command palette (Ctrl+Shift+K) beyond the menus: the pages it can go to,
// and the problem's variables it can insert.
describe("command palette", () => {
  test("goes back to a page from the palette", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    await calculator.press("Control+i");
    await screen.getByRole("menuitem", "2 Add Graphs").tap();
    await screen.getByRole("button", "Page 1.2").waitFor();

    await calculator.press("Control+Shift+K");
    const palette = screen.getByRole("dialog", "Command palette");
    await palette.getByRole("combobox", "Search commands").fill("1.1");
    await palette.getByRole("option", /1\.1 Calculator/).tap();

    await expect(screen.getByRole("status")).toContainText("Page 1.1, Calculator");
  });

  test("inserts a variable the problem defined", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    await calculator.press("a");
    await calculator.press(":");
    await calculator.press("=");
    await calculator.press("5");
    await calculator.press("Enter");
    await expect(screen.getByRole("status")).toHaveText("a:=5. Result: 5");

    await calculator.press("Control+Shift+K");
    const palette = screen.getByRole("dialog", "Command palette");
    const search = palette.getByRole("combobox", "Search commands");
    await search.fill("a");
    await search.press("Enter");
    await calculator.press("Enter");

    await expect(screen.getByRole("status")).toHaveText("a. Result: 5");
  });

  test("opens a template's dialog from the palette", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");

    await calculator.press("Control+Shift+K");
    const search = screen.getByRole("dialog", "Command palette").getByRole("combobox", "Search commands");
    await search.fill("matrix, m by n");
    await search.press("Enter");

    await expect(screen.getByRole("dialog", "Create a Matrix")).toBeVisible();
  });

  test("gives a command an alias from the palette, and finds it by it", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("Control+Shift+K");
    const palette = screen.getByRole("dialog", "Command palette");

    await palette.getByRole("combobox", "Search commands").fill("fraction");
    await palette.getByRole("combobox", "Search commands").press("ArrowRight");
    await palette.getByRole("menuitem", /Add alias/).press("Enter");
    await palette.getByRole("textbox", "Alias").fill("half");
    await palette.getByRole("textbox", "Alias").press("Enter");

    // Back at the list it came from, with that command highlighted.
    const search = palette.getByRole("combobox", "Search commands");
    await expect(search).toHaveValue("fraction");
    await expect(palette.getByRole("option", "Fraction half Template")).toHaveAttribute("aria-selected", "true");

    await search.fill("half");
    await expect(palette.getByRole("option", "Fraction half Template")).toBeVisible();
  });

  test("records a shortcut from the palette, and the shortcut runs the command", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("Control+Shift+K");
    const palette = screen.getByRole("dialog", "Command palette");

    await palette.getByRole("combobox", "Search commands").fill("matrix, m by n");
    await palette.getByRole("combobox", "Search commands").press("ArrowRight");
    await palette.getByRole("menuitem", /Record shortcut/).press("Enter");
    await palette.getByRole("textbox", "Shortcut").press("Alt+Shift+M");
    await palette.getByRole("textbox", "Shortcut").press("Enter");

    // Back at the list, the row now shows the keys it answers to.
    await expect(palette.getByRole("option", /Matrix, m by n/)).toContainText("Alt+Shift+M");

    // And the settings list shows it too, beside the command it belongs to.
    await palette.getByRole("combobox", "Search commands").fill("manage");
    await palette.getByRole("combobox", "Search commands").press("Enter");
    await palette.getByRole("combobox", "Search every command").fill("matrix, m by n");
    await expect(palette.getByRole("option", /Matrix, m by n/)).toContainText("Alt+Shift+M");
    await palette.getByRole("combobox", "Search every command").press("Escape");
    await palette.getByRole("combobox", "Search commands").press("Escape");

    await calculator.press("Alt+Shift+M");

    await expect(screen.getByRole("dialog", "Create a Matrix")).toBeVisible();
  });

  test("refuses a shortcut the calculator already uses", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("Control+Shift+K");
    const palette = screen.getByRole("dialog", "Command palette");

    await palette.getByRole("combobox", "Search commands").fill("square root");
    await palette.getByRole("combobox", "Search commands").press("ArrowRight");
    await palette.getByRole("menuitem", /Record shortcut/).press("Enter");
    const field = palette.getByRole("textbox", "Shortcut");
    await field.press("Control+Z");
    await expect(palette.getByText(/Axiom uses it/)).toBeVisible();

    await field.press("Enter");
    await field.press("Escape");
    await expect(palette.getByRole("menuitem", /Record shortcut/)).toBeVisible();
  });

  test("hides a command, manages it, and shows it again", async ({ app, screen }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("Control+Shift+K");
    const palette = screen.getByRole("dialog", "Command palette");

    await palette.getByRole("combobox", "Search commands").fill("nth root");
    await palette.getByRole("combobox", "Search commands").press("ArrowRight");
    await palette.getByRole("menuitem", /Hide from the palette/).press("Enter");

    await expect(palette.getByRole("option", /Nth root/)).toHaveCount(0);

    await palette.getByRole("combobox", "Search commands").fill("manage");
    await palette.getByRole("combobox", "Search commands").press("Enter");
    await palette.getByRole("combobox", "Search every command").fill("nth root");
    await expect(palette.getByRole("option", /Nth root/)).toContainText("Hidden");

    await palette.getByRole("combobox", "Search every command").press("ArrowRight");
    await palette.getByRole("menuitem", /Show in the palette/).press("Enter");

    // The settings list keeps it in place, highlighted, now shown.
    await expect(palette.getByRole("option", /Nth root/)).toHaveAttribute("aria-selected", "true");
    await palette.getByRole("combobox", "Search every command").press("Escape");

    await palette.getByRole("combobox", "Search commands").fill("nth root");
    await expect(palette.getByRole("option", /Nth root/)).toBeVisible();
  });

  test("settings works from Home, and Enter never runs a command there", async ({ app, screen }) => {
    await app.open("/");
    await screen.getByRole("button", "New Calculator document").waitFor();
    // The engine compiling Giac blocks the main thread, which can leave the
    // palette's key listener to be attached after the Home screen has painted.
    await screen.getByText("Engine ready").first().waitFor();
    const calculator = screen.getByRole("application", "CAS calculator");

    await calculator.press("Control+Shift+K");
    const palette = screen.getByRole("dialog", "Command palette");
    await palette.getByRole("combobox", "Search commands").fill("manage");
    await palette.getByRole("combobox", "Search commands").press("Enter");

    const settings = palette.getByRole("combobox", "Search every command");
    await settings.fill("solve");
    await expect(palette.getByRole("option", /^solve\(\) Algebra/)).toBeVisible();
    await settings.press("Enter");

    // It opens the command's settings instead of inserting "solve(" on the page.
    await expect(palette.getByRole("menuitem", /Add alias/)).toBeVisible();
  });
});
