// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import { openCalculator, openGraphs } from "./helpers";

/** Where a dialog's first two boxes and the first label sit, and whether its fields scroll, read from the page. */
function layoutOf(title: string) {
  const d = [...document.querySelectorAll("[role=dialog]")].find((x) => x.getAttribute("aria-label") === title);
  const boxes = [...(d?.querySelectorAll<HTMLElement>("[data-field]") ?? [])].map((b) => b.getBoundingClientRect());
  const label = d?.querySelector("label")?.getBoundingClientRect();
  const fields = d?.querySelector<HTMLElement>("[data-scroll]");
  return {
    layout: d?.getAttribute("data-layout") ?? null,
    labelBeside: !!label && !!boxes[0] && label.right <= boxes[0].left && label.bottom > boxes[0].top && label.top < boxes[0].bottom,
    rowsApart: boxes[0] && boxes[1] ? Math.round(boxes[1].top - boxes[0].bottom) : null,
    boxHeight: boxes[0] ? Math.round(boxes[0].height) : null,
    scrolls: !!fields && fields.scrollHeight > fields.clientHeight,
  };
}

// Dialogs are laid out as the handheld lays them out (checked on a real CX II CAS).
describe("dialogs", () => {
  test("Graphs' Window Settings floats with each label beside its box and all six rows in view", async ({ app, screen, browser }) => {
    await openGraphs(app, screen);
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Window \/ Zoom$/).tap();

    await screen.getByRole("menuitem", /Window Settings\.\.\.$/).tap();

    await screen.getByRole("dialog", "Window Settings").waitFor();
    await expect
      .poll(() => browser.evaluate(layoutOf, "Window Settings"))
      .toMatchObject({ layout: "float", labelBeside: true, scrolls: false });
    // Rows packed as the handheld packs them: the gap between boxes is a fraction of a box.
    await expect
      .poll(async () => {
        const l = await browser.evaluate(layoutOf, "Window Settings");
        return l.rowsApart !== null && l.boxHeight !== null && l.rowsApart < l.boxHeight / 3;
      })
      .toBe(true);
  });

  test("Document Settings, too tall to float, takes the whole screen", async ({ app, screen, browser }) => {
    await openCalculator(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("Control+k");
    await screen.getByRole("menuitem", /^7 Settings & Status/).tap();

    await screen.getByRole("menuitem", /^2 Document Settings/).tap();

    await screen.getByRole("dialog", "Document Settings").waitFor();
    await expect
      .poll(() => browser.evaluate(layoutOf, "Document Settings"))
      .toMatchObject({ layout: "full", labelBeside: true });
  });
});
