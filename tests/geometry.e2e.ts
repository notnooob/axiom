// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import { expect } from "e2e";
import type { App, Screen } from "e2e";

/** A new Geometry document: page 1.1, nothing on it yet. */
async function openGeometry(app: App, screen: Screen) {
  await app.open("/");
  await screen.getByRole("button", "New Geometry document").tap({ timeout: 120_000 });
  await screen.getByRole("img", /^Geometry: 0 objects/).waitFor();
}

// The ctrl menu is for what the pointer is over, as on the handheld (checked on a real CX II CAS).
describe("geometry ctrl menu", () => {
  test("a right-click on a point opens the point's own menu, with Redefine and Pin", async ({ app, screen }) => {
    await openGeometry(app, screen);
    const calculator = screen.getByRole("application", "CAS calculator");
    await calculator.press("p");
    await screen.getByRole("img", /^Geometry: 0 objects/).tap();
    await calculator.press("Escape");
    const plane = screen.getByRole("img", /^Geometry: 1 objects/);

    await plane.secondaryTap();

    await expect(screen.getByRole("menuitem", /Redefine$/)).not.toHaveAttribute("aria-disabled", "true");
    await expect(screen.getByRole("menuitem", /Pin$/)).toHaveCount(1);
    await expect(screen.getByRole("menuitem", /Delete all$/)).toHaveCount(0);
  });
});

/** Clicks on a new Geometry page at (x, y) cm from its middle (it's 32 cm across). */
function clickPage([x, y]: number[]) {
  const plane = document.querySelector('svg[aria-label^="Geometry:"]')!;
  const box = plane.getBoundingClientRect();
  const cm = box.width / 32;
  const at = { clientX: box.left + box.width / 2 + x! * cm, clientY: box.top + box.height / 2 - y! * cm };
  Element.prototype.setPointerCapture = () => undefined;
  for (const type of ["pointerdown", "pointerup"]) document.elementFromPoint(at.clientX, at.clientY)!.dispatchEvent(new PointerEvent(type, { ...at, pointerId: 1, buttons: 1, bubbles: true, cancelable: true }));
}

/** The names on the page, each with how far its middle is to the right of and under (x, y), in cm. */
function namesFrom([x, y]: number[]) {
  const box = document.querySelector('svg[aria-label^="Geometry:"]')!.getBoundingClientRect();
  const cm = box.width / 32;
  return [...document.querySelectorAll('svg[aria-label^="Geometry:"] text[font-style="italic"]')].flatMap((e) => {
    const b = e.getBoundingClientRect();
    const [dx, dy] = [(b.left + b.width / 2 - box.left - box.width / 2) / cm - x!, (b.top + b.height / 2 - box.top - box.height / 2) / cm + y!];
    return /^[A-Z]/.test(e.textContent!) ? [{ name: e.textContent!, near: Math.hypot(dx, dy) < 1.6, right: dx > 0, under: dy > 0 }] : [];
  });
}

// Checked on a real CX II CAS: of two points the first is the centre, and an image has its own points, named after the ones they're of.
test("Symmetry turns the second of two points about the first, and a triangle's image has its corners named", async ({ app, screen, browser }) => {
  await openGeometry(app, screen);
  const calculator = screen.getByRole("application", "CAS calculator");
  const menu = async (...items: RegExp[]) => {
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    for (const item of items) await screen.getByRole("menuitem", item).tap();
  };
  await menu(/Settings\.\.\.$/);
  const settings = screen.getByRole("dialog", "Graphs & Geometry Settings");
  await settings.getByRole("checkbox", "Automatically label points").tap();
  await settings.getByRole("button", "OK").tap();
  await menu(/Shapes$/, /Triangle$/);
  for (const at of [[-8, 1], [-4, 1], [-6, 5]]) await browser.evaluate(clickPage, at);
  await menu(/Transformation$/, /Symmetry$/);

  for (const at of [[0, 0], [-8, 1], [-6, 1], [0, 0]]) await browser.evaluate(clickPage, at);
  await calculator.press("Escape");

  const names = () => browser.evaluate(namesFrom, [8, -1]);
  await expect.poll(async () => (await names()).filter((n) => n.near).map((n) => n.name)).toEqual(["A′"]);
  await expect.poll(async () => (await names()).map((n) => n.name)).toEqual(["A", "B", "C", "D", "A′", "B′", "C′"]);
});

test("a point's name is under it to its right, and over a triangle's top corner", async ({ app, screen, browser }) => {
  await openGeometry(app, screen);
  await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
  await screen.getByRole("menuitem", /Settings\.\.\.$/).tap();
  const settings = screen.getByRole("dialog", "Graphs & Geometry Settings");
  await settings.getByRole("checkbox", "Automatically label points").tap();
  await settings.getByRole("button", "OK").tap();
  await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
  await screen.getByRole("menuitem", /Shapes$/).tap();
  await screen.getByRole("menuitem", /Triangle$/).tap();

  for (const at of [[-3, 1], [3, 1], [0, 6]]) await browser.evaluate(clickPage, at);

  const beside = async (at: number[]) => (await browser.evaluate(namesFrom, at)).filter((n) => n.near);
  await expect.poll(() => beside([0, 6])).toEqual([{ name: "C", near: true, right: true, under: false }]);
  await expect.poll(() => beside([-3, 1])).toEqual([{ name: "A", near: true, right: true, under: true }]);
});

/** A press on the page at (x, y) cm from its middle: the right button for its ctrl menu, or the left dragged to (u, v). */
function pressPage([x, y, u, v]: number[]) {
  const box = document.querySelector('svg[aria-label^="Geometry:"]')!.getBoundingClientRect();
  const cm = box.width / 32;
  const at = (a: number, b: number) => ({ clientX: box.left + box.width / 2 + a * cm, clientY: box.top + box.height / 2 - b * cm, pointerId: 1, bubbles: true, cancelable: true });
  Element.prototype.setPointerCapture = () => undefined;
  const from = at(x!, y!);
  const target = document.elementFromPoint(from.clientX, from.clientY)!;
  if (u === undefined) {
    target.dispatchEvent(new PointerEvent("pointermove", from));
    target.dispatchEvent(new MouseEvent("contextmenu", { ...from, button: 2 }));
    return;
  }
  const send = (type: string, p: object) => target.dispatchEvent(new PointerEvent(type, { ...from, ...p, buttons: 1 }));
  send("pointerdown", from);
  for (let i = 1; i <= 4; i++) send("pointermove", at(x! + ((u - x!) * i) / 4, y! + ((v! - y!) * i) / 4));
  send("pointerup", at(u, v!));
}

/** Where a label's box starts and its middle is, in cm from the page's middle. */
function labelPlace(words: string) {
  const box = document.querySelector('svg[aria-label^="Geometry:"]')!.getBoundingClientRect();
  const cm = box.width / 32;
  const b = [...document.querySelectorAll('svg[aria-label^="Geometry:"] text[font-style="italic"]')].find((e) => e.textContent === words)!.getBoundingClientRect();
  return { left: (b.left - box.left - box.width / 2) / cm, middle: (box.top + box.height / 2 - b.top - b.height / 2) / cm };
}

// Checked on a real CX II CAS: a new label's box has its corner at the pointer, and a label dragged stays within about 2 cm of its figure.
test("Label puts a circle's name where the pointer was, and it moves by dragging", async ({ app, screen, browser }) => {
  await openGeometry(app, screen);
  const calculator = screen.getByRole("application", "CAS calculator");
  await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
  await screen.getByRole("menuitem", /Shapes$/).tap();
  await screen.getByRole("menuitem", /Circle$/).tap();
  for (const at of [[0, 0], [5, 0]]) await browser.evaluate(clickPage, at);
  await calculator.press("Escape");

  await browser.evaluate(pressPage, [-3, -4]);
  await screen.getByRole("menuitem", /Label$/).tap();
  await calculator.press("k");
  await calculator.press("Enter");
  await screen.getByText("k", { exact: true }).waitFor();
  const placed = await browser.evaluate(labelPlace, "k");
  await browser.evaluate(pressPage, [placed.left + 0.2, placed.middle, placed.left + 1.2, placed.middle - 0.5]);
  const dragged = await browser.evaluate(labelPlace, "k");
  await browser.evaluate(pressPage, [dragged.left + 0.2, dragged.middle, dragged.left + 0.2, dragged.middle - 6]);
  const leashed = await browser.evaluate(labelPlace, "k");

  expect(Math.abs(placed.left + 3)).toBeLessThan(0.1);
  expect(Math.abs(placed.middle + 5.1)).toBeLessThan(0.4);
  expect([dragged.left - placed.left, dragged.middle - placed.middle].map((v) => Math.round(v * 10) / 10)).toEqual([1, -0.5]);
  expect(Math.hypot(leashed.left + 0.3, leashed.middle)).toBeLessThan(7.6);
});
