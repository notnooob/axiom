// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect, type App, type Browser, type Screen } from "e2e";
import { question } from "../features/cas/addons/practice/questions";

/** A question the test knows the answer to: log₅(125), say, by the seed Practice picks for it. */
const SEED = 4 * 7919;
const asked = question("log", SEED);

/** The page's next random numbers, all choosing that seed, or its own again. */
const fixRandom = (seed: number | null) => {
  const w = window as unknown as { random?: () => number };
  w.random ??= Math.random;
  Math.random = seed === null ? w.random : () => seed / 2 ** 31;
};

/** Practice installed from the store and open beside a Calculator document. */
async function openPractice(app: App, screen: Screen) {
  await app.open("/");
  await screen.getByRole("button", "New Calculator document").waitFor();
  await screen.getByRole("button", "Browse add-ons").first().tap();
  const store = screen.getByRole("dialog", "Add-ons");
  await store.getByRole("tablist", "Featured add-ons").getByRole("tab", "Practice").tap();
  await store.getByRole("button", "Install Practice").first().tap();
  await store.getByRole("button", "Open Practice").first().tap();
  return screen.getByRole("complementary", "Practice");
}

/** Logarithms picked, and that question asked. */
async function ask(browser: Browser, screen: Screen) {
  const panel = screen.getByRole("complementary", "Practice");
  await browser.evaluate(fixRandom, SEED);
  await panel.getByRole("button", /^Topic: /).tap();
  await panel.getByRole("option", "Logarithms").tap();
  await panel.getByRole("button", "Topic: Logarithms").waitFor();
  await browser.evaluate(fixRandom, null);
}

describe("Practice", () => {
  test("a missed question waits in Review, over a reload, until it's answered right", async ({ app, screen, browser }) => {
    const panel = await openPractice(app, screen);
    await ask(browser, screen);
    const answer = panel.getByRole("textbox", "Your answer");
    await answer.fill(String(Number(asked.answer) + 1));
    await answer.press("Enter");
    await panel.getByText(/^Not quite\. .*Review/).waitFor({ timeout: 60_000 });

    await app.open("/");
    await screen.getByRole("button", "New Calculator document").waitFor();
    await screen.getByRole("button", "Practice").first().tap();
    await panel.getByRole("button", /^Review 1 waiting/).tap();
    await answer.fill(asked.answer);
    await answer.press("Enter");
    await panel.getByText("Correct. That was the last one.").waitFor({ timeout: 60_000 });
    await panel.getByRole("button", "Done").tap();

    await expect(panel.getByText("Nothing to review")).toBeVisible();
    await expect(panel.getByRole("button", "Review")).toBeVisible();
  });
});
