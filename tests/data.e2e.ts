// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import type { App, Screen } from "e2e";
import { openCalculator } from "./helpers";

/** Lists defined on the Calculator page, then a Data & Statistics page added after it. */
async function dataPage(app: App, screen: Screen, lines: string[]) {
  await openCalculator(app, screen);
  const calculator = screen.getByRole("application", "CAS calculator");
  for (const line of lines) {
    for (const k of line) await calculator.press(k);
    await calculator.press("Enter");
  }
  await calculator.press("Control+i");
  await screen.getByRole("menuitem", /Add Data & Statistics$/).tap();
  await screen.getByRole("status").filter({ hasText: "Data & Statistics" }).waitFor();
  return calculator;
}

/** menu ▸ Plot Properties ▸ Add X (or Y) Variable ▸ a list. */
async function addVariable(screen: Screen, axis: "X" | "Y", list: string) {
  await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
  await screen.getByRole("menuitem", /Plot Properties$/).tap();
  await screen.getByRole("menuitem", new RegExp(`Add ${axis} Variable$`)).tap();
  await screen.getByRole("menuitem", new RegExp(`${list}$`)).tap();
}

// What the handheld offers for each kind of data, and the window it fits (each checked on a real CX II CAS).
describe("data & statistics", () => {
  test("a dot plot's Window Settings asks only for its own axis, a tenth of the range either side", async ({ app, screen }) => {
    await dataPage(app, screen, ["xs:={1,2,4,7,8,8,9,12}"]);
    await addVariable(screen, "X", "xs");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Window\/Zoom$/).tap();

    await screen.getByRole("menuitem", /Window Settings\.\.\.$/).tap();

    const dialog = screen.getByRole("dialog", /Window Settings/);
    await expect(dialog).toContainText("XMin");
    await expect(dialog).not.toContainText("YMin");
    await expect(dialog).toContainText("XMax");
    await expect(dialog.getByRole("button", "-0.1")).toHaveCount(1);
    await expect(dialog.getByRole("button", "13.1")).toHaveCount(1);
  });

  test("numbers against a list of categories are split by it: Box Plot is offered, Add X Variable isn't", async ({ app, screen }) => {
    await dataPage(app, screen, ["xs:={1,2,4,7,8,8,9,12}", 'cs:={"a","b","a","c","b","a","a","c"}']);
    await addVariable(screen, "X", "cs");
    await addVariable(screen, "Y", "xs");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();

    await screen.getByRole("menuitem", /Plot Type$/).tap();

    await expect(screen.getByRole("menuitem", /Box Plot$/)).not.toHaveAttribute("aria-disabled", "true");
    await expect(screen.getByRole("menuitem", /Scatter Plot$/)).toHaveAttribute("aria-disabled", "true");
  });

  test("a histogram given a list of categories on the other axis stays a histogram, a band for each category", async ({ app, screen }) => {
    await dataPage(app, screen, ["hs:={1,2,2,3,3,3,4,4,5,7}", 'gs:={"a","b","a","b","a","b","a","b","a","b"}']);
    await addVariable(screen, "X", "hs");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Plot Type$/).tap();
    await screen.getByRole("menuitem", /Histogram$/).tap();

    await addVariable(screen, "Y", "gs");
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Window\/Zoom$/).tap();
    await screen.getByRole("menuitem", /Window Settings\.\.\.$/).tap();

    const dialog = screen.getByRole("dialog", /Window Settings/);
    await expect(screen.getByRole("img", /histogram of hs, split by gs/)).toHaveCount(1);
    await expect(dialog).toContainText("YMax");
    await expect(dialog.getByRole("button", "0.5")).toHaveCount(1);
    await expect(dialog.getByRole("button", "9.5")).toHaveCount(1);
    await expect(dialog.getByRole("button", "2.3")).toHaveCount(1);
  });

  test("a page with lists but no variable scatters the first list's values under its caption", async ({ app, screen }) => {
    await dataPage(app, screen, ['cs:={"a","b","a","c","b","a","a","c"}']);

    await screen.getByRole("group", "Keypad").getByRole("button", /^ctrl/).tap();
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();

    await expect(screen.getByRole("menuitem", /Add X Variable with Summary List$/)).toHaveCount(1);
    await expect(screen.getByRole("menuitem", /Set Caption$/)).toHaveCount(1);
  });

  test("a right-click on the x-axis's list opens that variable's menu, not the plot's", async ({ app, screen }) => {
    await dataPage(app, screen, ["xs:={1,2,4,7,8,8,9,12}"]);
    await addVariable(screen, "X", "xs");

    await screen.getByRole("button", /^x variable xs/).secondaryTap();

    await expect(screen.getByRole("menuitem", /Force Categorical X$/)).toHaveCount(1);
    await expect(screen.getByRole("menuitem", /Remove X Variable$/)).toHaveCount(1);
    await expect(screen.getByRole("menuitem", /Box Plot$/)).toHaveCount(0);
  });
});
