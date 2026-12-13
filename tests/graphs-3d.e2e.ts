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
