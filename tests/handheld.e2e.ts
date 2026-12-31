// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect, type App, type Browser, type Screen } from "e2e";

// ?simcalc puts a simulated CX II on the cable (link/sim.ts), its files on the page as __fakeCalc.
type Sim = { __fakeCalc: { files: Map<string, Uint8Array>; dates: Map<string, number> } };
const DOC = "/Homework 4.tns";

/** The document's bytes on the handheld. */
const onHandheld = (doc: string) => [...(globalThis as unknown as Sim).__fakeCalc.files.get(doc)!].join();
/** The handheld's own save: other bytes, as many of them, and an earlier date, its clock having been set back. */
const saveOnHandheld = (doc: string) => {
  const calc = (globalThis as unknown as Sim).__fakeCalc;
  const theirs = Uint8Array.from(calc.files.get(doc)!);
  theirs[theirs.length - 1]! ^= 1;
  calc.files.set(doc, theirs);
  calc.dates.set(doc, 1_600_000_000);
  return [...theirs].join();
};

/** The handheld's Homework 4, opened, added to and saved back to it once. */
async function savedBack(app: App, screen: Screen) {
  await app.open("/?simcalc");
  await screen.getByRole("button", "More").tap();
  await screen.getByRole("menuitem", /^Handheld/).tap();
  const dialog = screen.getByRole("dialog", "Handheld");
  await dialog.getByRole("button", "Connect handheld").tap();
  await dialog.getByRole("option", /^Homework 4/).tap();
  await dialog.getByRole("button", "Open", { exact: true }).tap();
  await dialog.waitFor({ state: "hidden" });
  const calculator = screen.getByRole("application", "CAS calculator");
  await add(screen, "2+3", "5");
  await calculator.press("Control+s");
  await screen.getByRole("alertdialog", "Save to Handheld").getByRole("button", "Yes").tap();
  await screen.getByText(/^Saved Homework 4.tns on the handheld/).first().waitFor();
  return calculator;
}

async function add(screen: Screen, sum: string, answer: string) {
  const calculator = screen.getByRole("application", "CAS calculator");
  for (const k of [...sum, "Enter"]) await calculator.press(k);
  await screen.getByRole("status").filter({ hasText: `${sum}. Result: ${answer}` }).waitFor({ timeout: 60_000 });
}

/** Saved again here after the handheld changed its copy, up to the question. */
async function saveOverTheirs(app: App, screen: Screen, browser: Browser) {
  const calculator = await savedBack(app, screen);
  const theirs = await browser.evaluate(saveOnHandheld, DOC);
  await add(screen, "4+5", "9");
  await calculator.press("Control+s");
  const question = screen.getByRole("alertdialog", "Save to Handheld");
  await question.getByText(/has changed on the handheld since/).waitFor();
  return { theirs, question };
}

describe("saving to the handheld", () => {
  test("a copy changed on the handheld is kept when the student doesn't replace it", async ({ app, screen, browser }) => {
    const { theirs, question } = await saveOverTheirs(app, screen, browser);

    await question.getByRole("button", "Don't Replace").tap();

    await expect(screen.getByText(/Homework 4.tns on the handheld wasn't changed/).first()).toBeVisible();
    expect(await browser.evaluate(onHandheld, DOC)).toBe(theirs);
  });

  test("Escape keeps a copy changed on the handheld", async ({ app, screen, browser }) => {
    const { theirs } = await saveOverTheirs(app, screen, browser);

    await screen.getByRole("application", "CAS calculator").press("Escape");

    await expect(screen.getByText(/Homework 4.tns on the handheld wasn't changed/).first()).toBeVisible();
    expect(await browser.evaluate(onHandheld, DOC)).toBe(theirs);
  });

  test("Escape at the first save's question sends nothing, and it's asked again next time", async ({ app, screen, browser }) => {
    await app.open("/?simcalc");
    await screen.getByRole("button", "More").tap();
    await screen.getByRole("menuitem", /^Handheld/).tap();
    const dialog = screen.getByRole("dialog", "Handheld");
    await dialog.getByRole("button", "Connect handheld").tap();
    await dialog.getByRole("option", /^Homework 4/).tap();
    await dialog.getByRole("button", "Open", { exact: true }).tap();
    await dialog.waitFor({ state: "hidden" });
    const was = await browser.evaluate(onHandheld, DOC);
    const calculator = screen.getByRole("application", "CAS calculator");
    const question = screen.getByRole("alertdialog", "Save to Handheld");
    await add(screen, "2+3", "5");
    await calculator.press("Control+s");
    await question.waitFor();
    await calculator.press("Escape");
    await question.waitFor({ state: "hidden" });
    await calculator.press("Control+s");

    await expect(question).toBeVisible();
    expect(await browser.evaluate(onHandheld, DOC)).toBe(was);
  });

  test("a copy changed on the handheld is replaced once the student says so", async ({ app, screen, browser }) => {
    const { theirs, question } = await saveOverTheirs(app, screen, browser);

    await question.getByRole("button", "Replace", { exact: true }).tap();

    await expect.poll(async () => (await browser.evaluate(onHandheld, DOC)) === theirs, { timeout: 20_000 }).toBe(false);
  });

  test("a document renamed on the handheld is saved under its new name", async ({ app, screen, browser }) => {
    const calculator = await savedBack(app, screen);
    await screen.getByRole("button", "More").tap();
    await screen.getByRole("menuitem", /^Handheld/).tap();
    const dialog = screen.getByRole("dialog", "Handheld");
    await dialog.getByRole("option", /^Homework 4/).tap();
    await dialog.getByRole("button", "Rename").tap();
    await dialog.getByRole("textbox", "New name").fill("Term 1");
    await dialog.getByRole("textbox", "New name").press("Enter");
    await dialog.getByRole("option", /^Term 1/).waitFor();
    await dialog.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await add(screen, "4+5", "9");
    await calculator.press("Control+s");

    await expect(screen.getByText(/^Saved Term 1.tns on the handheld/).first()).toBeVisible();
    const names = () => browser.evaluate(() => [...(globalThis as unknown as Sim).__fakeCalc.files.keys()].filter((f) => f.lastIndexOf("/") === 0));
    expect(await names()).not.toContain(DOC);
  });
});

describe("Handheld Extended's Sync", () => {
  test("a document deleted on the handheld isn't ticked to be sent back", async ({ app, screen, browser }) => {
    await browser.addInitScript(() => localStorage.setItem("axiom.addons", JSON.stringify(["handheld-extended"])));
    await savedBack(app, screen);
    await browser.evaluate((doc: string) => (globalThis as unknown as Sim).__fakeCalc.files.delete(doc), DOC);
    await screen.getByRole("button", /^Handheld Extended/).first().tap();
    await screen.getByRole("tab", "Sync").tap();

    await expect(screen.getByText("No longer on the handheld", { exact: true })).toBeVisible();
    await expect(screen.getByRole("checkbox", "Choose Homework 4.tns", { exact: true })).not.toBeChecked();
  });

  test("a document in a folder is named with it, so two of the same name can be told apart", async ({ app, screen, browser }) => {
    await browser.addInitScript(() => localStorage.setItem("axiom.addons", JSON.stringify(["handheld-extended"])));
    await app.open("/?simcalc");
    await screen.getByRole("button", /^Handheld Extended/).first().tap();
    await screen.getByRole("button", "Connect handheld").tap();
    await screen.getByRole("tab", "Sync").tap();

    await expect(screen.getByRole("checkbox", "Choose Homework 4.tns", { exact: true })).toBeVisible();
    await expect(screen.getByRole("checkbox", "Choose Homework 4.tns in Examples", { exact: true })).toBeVisible();
  });
});

describe("Handheld Extended's projected screen", () => {
  test("Space pauses and resumes it without leaving full screen, and leaving full screen puts it away", async ({ app, screen, browser }) => {
    await browser.addInitScript(() => {
      localStorage.setItem("axiom.addons", JSON.stringify(["handheld-extended"]));
      // Each time the page asks to enter or leave full screen.
      const asked: string[] = [];
      Object.assign(window, { __asked: asked });
      const enter = Element.prototype.requestFullscreen;
      Element.prototype.requestFullscreen = function (o) {
        asked.push("enter");
        return enter.call(this, o);
      };
      const leave = Document.prototype.exitFullscreen;
      Document.prototype.exitFullscreen = function () {
        asked.push("leave");
        return leave.call(this);
      };
    });
    const asked = () => browser.evaluate(() => (window as unknown as { __asked: string[] }).__asked.join());
    await app.open("/?simcalc");
    await screen.getByRole("button", /^Handheld Extended/).first().tap();
    await screen.getByRole("button", "Connect handheld").tap();
    await screen.getByRole("button", "Project the handheld's screen").tap();
    const projected = screen.getByRole("dialog", "The handheld's screen, projected");
    await expect.poll(() => browser.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
    const before = await asked();

    await browser.keyboard.press("Space");
    await projected.getByRole("button", "Resume").waitFor();
    await browser.keyboard.press("Space");
    await projected.getByRole("button", "Pause").waitFor();
    const during = await asked();
    // As the browser's own Escape does, which the page never sees.
    await browser.evaluate(() => document.exitFullscreen().then(() => true));

    await expect(projected).toHaveCount(0);
    expect(during).toBe(before);
  });
});

describe("Handheld Extended's look inside a document", () => {
  test("a short window still shows its name and its buttons", async ({ app, screen, browser }) => {
    await browser.addInitScript(() => localStorage.setItem("axiom.addons", JSON.stringify(["handheld-extended"])));
    await browser.setViewport({ width: 1280, height: 340 });
    // A document whose pages fill the list, longer than the window with its entries.
    const { newDocument, newPage } = await import("../features/cas/state/document");
    const { exportTns } = await import("../features/cas/tns/export");
    const { DEFAULT_SETTINGS } = await import("../features/cas/engine/evaluate");
    const doc = newDocument("notes", "Revision");
    for (let i = 0; i < 11; i++) doc.pages.push(newPage("notes", 1));
    const bytes = [...exportTns(doc, DEFAULT_SETTINGS).bytes];
    await app.open("/?simcalc");
    await screen.getByRole("button", "New Calculator document").waitFor();
    await browser.evaluate(async (b: number[]) => {
      while (!("__fakeCalc" in globalThis)) await new Promise((r) => setTimeout(r, 50));
      (globalThis as unknown as Sim).__fakeCalc.files.set("/Revision.tns", Uint8Array.from(b));
    }, bytes);
    await screen.getByRole("button", /^Handheld Extended/).first().tap();
    await screen.getByRole("button", "Connect handheld").tap();
    await screen.getByRole("option", /Revision/).hover();
    await screen.getByRole("button", "Look inside Revision.tns").tap();
    const look = screen.getByRole("dialog", "Look inside");
    await look.getByText("12 pages").waitFor();

    await expect(look.getByRole("heading", "Revision")).toBeInViewport({ ratio: 1 });
    await expect(look.getByRole("button", "Open it")).toBeInViewport({ ratio: 1 });
  });
});
