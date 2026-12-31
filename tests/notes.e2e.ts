// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import type { Screen } from "e2e";
import { expect } from "e2e";
import { slowEngine } from "./helpers";

/** The first maths box on the page: its typed text, and the stacked fractions drawn for its input and its result. */
function firstBox() {
  const box = document.querySelector("[data-math]");
  return {
    text: box?.querySelector("[data-in]")?.textContent ?? null,
    stackedIn: box?.querySelectorAll("[data-view] mfrac").length ?? 0,
    stackedOut: box?.querySelectorAll("[data-view-out] mfrac").length ?? 0,
  };
}

/** Each maths box with an answer: its typed text and the answer. */
function boxes() {
  return [...document.querySelectorAll("[data-math]")].map((b) => `${b.querySelector("[data-in]")?.textContent} ${b.querySelector("[data-out]")?.textContent}`).filter((t) => !t.endsWith(" "));
}

/** A new Notes document with a maths box at the start of its text (menu ▸ Insert ▸ Math Box); keys then go to the box. */
async function openMathBox(screen: Screen) {
  await screen.getByRole("button", "New Notes document").tap();
  await screen.getByRole("textbox", "Notes").tap();
  await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
  await screen.getByRole("menuitem", /Insert$/).tap();
  await screen.getByRole("menuitem", /Math Box$/).tap();
  return screen.getByRole("application", "CAS calculator");
}

// Notes maths boxes draw their maths in 2D and are edited with the Calculator's 2D entry line,
// as the handheld does (checked on a real CX II CAS).
describe("notes maths boxes", () => {
  test("the fraction template in a maths box is drawn stacked", async ({ app, screen, browser }) => {
    await app.open("/");
    const notes = await openMathBox(screen);

    await notes.press("Control+/");
    await notes.press("1");
    await notes.press("ArrowDown");
    await notes.press("2");

    await expect.poll(() => browser.evaluate(firstBox)).toMatchObject({ text: "(1)/(2)", stackedIn: 1 });
  });

  test("a fraction typed with ÷ stays on one line until it's evaluated", async ({ app, screen, browser }) => {
    await app.open("/");
    const notes = await openMathBox(screen);

    await notes.press("2");
    await notes.press("/");
    await notes.press("6");

    await expect.poll(() => browser.evaluate(firstBox)).toMatchObject({ text: "2/6", stackedIn: 0 });
  });

  test("what's typed while a box is worked out goes in the next box", async ({ app, screen, browser }) => {
    await app.open("/");
    const notes = await openMathBox(screen);
    await browser.evaluate(slowEngine, 60);

    for (const line of ["x:=5", "x+1"]) {
      await notes.pressSequentially(line);
      await notes.press("Enter");
    }

    await expect.poll(() => browser.evaluate(boxes)).toEqual(["x:=5 5", "x+1 6"]);
  });

  test("an evaluated box stacks its input and its result", async ({ app, screen, browser }) => {
    await app.open("/");
    const notes = await openMathBox(screen);
    await notes.press("2");
    await notes.press("/");
    await notes.press("6");

    await notes.press("Enter");

    await expect.poll(() => browser.evaluate(firstBox), { timeout: 20000 }).toMatchObject({ text: "2/6", stackedIn: 1, stackedOut: 1 });
  });

  test("Math Actions ▸ Try to Factor puts factor(12) in place of a box's 12, from the keys", async ({ app, screen, browser }) => {
    await app.open("/");
    const notes = await openMathBox(screen);
    await notes.press("1");
    await notes.press("2");

    await notes.press("Shift+F10");
    await screen.getByRole("menuitem", /Math Actions$/).waitFor();
    await notes.press("ArrowRight");
    await screen.getByRole("menuitem", /Try to Factor$/).waitFor();
    await notes.press("Enter");

    await expect.poll(() => browser.evaluate(firstBox)).toMatchObject({ text: "factor(12)" });
  });
});
