// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import type { App, Screen } from "e2e";
import { openGraphs } from "./helpers";

// 3D Graphing's tools: the view's dialogs, its View toggles and z Trace, as
// the handheld's menus reach them.

/** A Graphs page in 3D Graphing with z1(x,y)=x·y plotted. */
async function open3d(app: App, screen: Screen) {
  await openGraphs(app, screen);
  const calculator = screen.getByRole("application", "CAS calculator");
  await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
  await screen.getByRole("menuitem", /View$/).tap();
  await screen.getByRole("menuitem", /3D Graphing$/).tap();
  for (const k of ["Enter", "x", "*", "y", "Enter"]) await calculator.press(k);
  await expect(screen.getByRole("status")).toHaveText(/Plotted z1\(x,y\)/);
  return calculator;
}

describe("3D Graphing", () => {
  test("a condition in z2(x,y) is refused as a syntax error, and stays in the entry line to mend", async ({ app, screen }) => {
    const calculator = await open3d(app, screen);
    for (const k of ["Enter", "x", "|", "x", ">", "y", "Enter"]) await calculator.press(k);
    const error = screen.getByRole("alertdialog");
    await expect(error).toContainText("Syntax");
    await calculator.press("Enter");

    for (const k of ["Backspace", "Backspace", "Backspace", "Backspace", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("status")).toHaveText(/Plotted z2\(x,y\)=x$/);
  });

  test("max(x,y) is refused as a syntax error in 3D", async ({ app, screen }) => {
    const calculator = await open3d(app, screen);

    for (const k of ["Enter", "m", "a", "x", "(", "x", ",", "y", "Enter"]) await calculator.press(k);

    await expect(screen.getByRole("alertdialog")).toContainText("Syntax");
    await expect(screen.getByRole("status")).not.toHaveText(/Plotted z2/);
  });

  test("Set Conditions keeps a Top Color as typed, and hiding a surface with a Show When offers its conditions", async ({ app, screen, browser }) => {
    const calculator = await open3d(app, screen);
    const menu = screen.getByRole("group", "Keypad").getByRole("button", "menu");
    const dialog = screen.getByRole("dialog", "Conditional Attributes");
    await menu.tap();
    await calculator.press("1");
    await screen.getByRole("menuitem", /Set Conditions$/).tap();
    await dialog.waitFor();
    await calculator.pressSequentially("1=1");
    for (const k of ["Tab", "Tab"]) await calculator.press(k);
    await calculator.pressSequentially("3+4.5");
    await calculator.press("Enter");
    // The surface's definition is written in its Top Color.
    const red = () => [...document.querySelectorAll("span")].some((s) => s.textContent?.includes("z1") && getComputedStyle(s).color === "rgb(255, 0, 0)");
    await expect.poll(() => browser.evaluate(red)).toBe(true);

    await calculator.press("Shift+F10");
    await screen.getByRole("menuitem", /Hide$/).tap();
    await screen.getByRole("dialog", "Object Has Conditions").waitFor();
    await calculator.press("Enter");

    await expect(dialog).toContainText("3+4.5");
  });

  test("true·x is taken in 3D but not drawn, and says why beside it", async ({ app, screen }) => {
    const calculator = await open3d(app, screen);

    for (const k of ["Enter", "t", "r", "u", "e", "*", "x", "Enter"]) await calculator.press(k);

    await expect(screen.getByText("Not drawn: a 3D graph can't use true")).toBeVisible();
    await expect(screen.getByRole("status")).toHaveText(/z2\(x,y\)=true.*isn't drawn/);
  });

  test("Range/Zoom ▸ Range Settings shows the handheld's ranges and eye, and keeps what's typed", async ({ app, screen }) => {
    await open3d(app, screen);
    const menu = screen.getByRole("group", "Keypad").getByRole("button", "menu");
    const dialog = screen.getByRole("dialog", /3D Range Settings/);
    await menu.tap();
    await screen.getByRole("menuitem", /Range\/Zoom$/).tap();
    await screen.getByRole("menuitem", /Range Settings\.\.\.$/).tap();
    await expect(dialog).toContainText("eye distance");
    await screen.getByRole("button", "OK").tap();
    await menu.tap();
    await screen.getByRole("menuitem", /Range\/Zoom$/).tap();
    await screen.getByRole("menuitem", /x-y Orientation/).tap();

    await menu.tap();
    await screen.getByRole("menuitem", /Range\/Zoom$/).tap();
    await screen.getByRole("menuitem", /Range Settings\.\.\.$/).tap();

    await expect(dialog).toContainText(/eye θ°:\s*0\s*eye φ°:\s*90\s*eye distance:\s*1\.9/);
  });

  test("View ▸ Hide Box turns into Show Box, and Perspective View greys itself", async ({ app, screen }) => {
    await open3d(app, screen);
    const menu = screen.getByRole("group", "Keypad").getByRole("button", "menu");
    await menu.tap();
    await screen.getByRole("menuitem", /View$/).tap();
    await screen.getByRole("menuitem", /Hide Box$/).tap();
    await menu.tap();
    await screen.getByRole("menuitem", /View$/).tap();
    await screen.getByRole("menuitem", /Perspective View$/).tap();

    await menu.tap();
    await screen.getByRole("menuitem", /View$/).tap();

    await expect(screen.getByRole("menuitem", /Show Box$/)).toHaveCount(1);
    await expect(screen.getByRole("menuitem", /Perspective View$/)).toBeDisabled();
    await expect(screen.getByRole("menuitem", /Orthographic Projection$/)).toBeEnabled();
  });

  test("Trace ▸ z Trace starts at z=0 and shift ▲ moves the plane a step up", async ({ app, screen }) => {
    const calculator = await open3d(app, screen);
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Trace$/).tap();
    await screen.getByRole("menuitem", /z Trace$/).tap();
    await expect(screen.getByText("z=0")).toBeVisible();

    await calculator.press("Shift+ArrowUp");
    await calculator.press("Shift+ArrowUp");

    await expect(screen.getByText("z=1")).toBeVisible();
  });
});
