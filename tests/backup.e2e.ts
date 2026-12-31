// SPDX-License-Identifier: GPL-3.0-or-later
import { test, describe } from "@e2e-dev/web";
import type { Browser } from "@e2e-dev/web";
import { expect } from "e2e";
import type { App, Screen } from "e2e";
import { openCalculator } from "./helpers";

// The browser's folder picker can't be driven, so it hands back a folder in the
// page's private file system: a real directory handle, with someone else's file in it.
// Permission has lapsed while localStorage says so, as after a browser restart.
const pickable = () => {
  const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("School backup", { create: true });
  Object.assign(window, { showDirectoryPicker: folder });
  // Not there on about:blank, which isn't a secure page.
  if (!("FileSystemHandle" in window)) return;
  Object.assign(FileSystemHandle.prototype, {
    queryPermission: async () => (localStorage.getItem("test.lapsed") ? "prompt" : "granted"),
    requestPermission: async () => (localStorage.removeItem("test.lapsed"), "granted"),
  });
  // Writing fails with the error localStorage names, as a full disk or a locked file does.
  const write = FileSystemFileHandle.prototype.createWritable;
  FileSystemFileHandle.prototype.createWritable = async function (o) {
    const error = localStorage.getItem("test.writing");
    if (error) throw new DOMException("test", error);
    return write.call(this, o);
  };
};

const putTheirs = async () => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("School backup", { create: true });
  const w = await (await dir.getFileHandle("Quiz.axiom", { create: true })).createWritable();
  await w.write("not Axiom's");
  await w.close();
  return true;
};

/** The files in the folder: name to contents. */
const inFolder = async () => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("School backup", { create: true });
  const out: Record<string, string> = {};
  for await (const [name, h] of dir as unknown as AsyncIterable<[string, FileSystemFileHandle]>) out[name] = await (await h.getFile()).text();
  return out;
};

/** This browser's documents and settings gone, as when its data is cleared; the folder stays. */
const emptyBrowser = async () => {
  localStorage.clear();
  await new Promise<void>((done) => {
    const open = indexedDB.open("axiom-files");
    open.onsuccess = () => {
      const t = open.result.transaction("files", "readwrite");
      t.objectStore("files").clear();
      t.oncomplete = () => done();
    };
  });
  return true;
};

async function chooseFolder(app: App, screen: Screen, browser: Browser) {
  await browser.addInitScript(pickable);
  await openCalculator(app, screen);
  await browser.evaluate(putTheirs);
  await screen.getByRole("button", "Settings").tap();
  const settings = screen.getByRole("dialog", "Settings");
  await settings.getByRole("button", "Choose a folder").tap();
  await settings.getByText(/^Backed up today/).waitFor();
  await settings.press("Escape");
  await settings.waitFor({ state: "hidden" });
  return screen.getByRole("application", "CAS calculator");
}

/** 2+3 worked out in the open document, saved as Quiz. */
async function saveQuiz(screen: Screen) {
  const calculator = screen.getByRole("application", "CAS calculator");
  for (const k of ["2", "+", "3", "Enter"]) await calculator.press(k);
  await screen.getByRole("status").filter({ hasText: "2+3. Result: 5" }).waitFor();
  await calculator.press("Control+s");
  await screen.getByRole("dialog", "Save As").waitFor();
  await calculator.pressSequentially("Quiz");
  await calculator.press("Enter");
  await screen.getByText(/^Saved as Quiz/).first().waitFor();
}

describe("folder backup", () => {
  test("a saved document is copied beside a file of the same name that isn't Axiom's", async ({ app, screen, browser }) => {
    await chooseFolder(app, screen, browser);
    await saveQuiz(screen);

    await expect.poll(async () => Object.keys(await browser.evaluate(inFolder)).sort(), { timeout: 20_000 }).toEqual(["Quiz (2).axiom", "Quiz.axiom"]);
    expect((await browser.evaluate(inFolder))["Quiz.axiom"]).toBe("not Axiom's");
  });

  test("a copy from the folder brings the document back to an emptied browser", async ({ app, screen, browser }) => {
    const calculator = await chooseFolder(app, screen, browser);
    await saveQuiz(screen);
    const copy = async () => (await browser.evaluate(inFolder))["Quiz (2).axiom"] ?? "";
    await expect.poll(copy, { timeout: 20_000 }).not.toBe("");
    const buffer = Buffer.from(await copy());
    await openCalculator(app, screen);
    await browser.evaluate(emptyBrowser);
    await openCalculator(app, screen);
    await screen.getByRole("group", "Keypad").getByRole("button", "home").tap();
    await calculator.press("2");
    const documents = screen.getByRole("listbox", "My Documents");
    await documents.waitFor();
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Upload/).setInputFiles({ name: "Quiz (2).axiom", mimeType: "application/json", buffer });
    await documents.getByRole("option", /^Quiz/).tap();
    await calculator.press("Enter");
    await documents.waitFor({ state: "hidden" });
    await calculator.press("ArrowUp");

    await expect(screen.getByRole("status")).toHaveText("Result 1: 5");
  });

  test("a file that can't be read doesn't keep the others in the folder from coming back", async ({ app, screen, browser }) => {
    await chooseFolder(app, screen, browser);
    await saveQuiz(screen);
    const copy = async () => (await browser.evaluate(inFolder))["Quiz (2).axiom"] ?? "";
    await expect.poll(copy, { timeout: 20_000 }).not.toBe("");
    const mimeType = "application/json";
    const files = [
      { name: "Broken.axiom", mimeType, buffer: Buffer.from("not Axiom's") },
      { name: "Restored.axiom", mimeType, buffer: Buffer.from(await copy()) },
    ];
    await screen.getByRole("group", "Keypad").getByRole("button", "home").tap();
    await screen.getByRole("application", "CAS calculator").press("2");
    await screen.getByRole("listbox", "My Documents").waitFor();
    await screen.getByRole("group", "Keypad").getByRole("button", "menu").tap();
    await screen.getByRole("menuitem", /Upload/).setInputFiles(files);

    await expect(screen.getByRole("listbox", "My Documents").getByRole("option", /^Restored/)).toBeVisible();
    await expect(screen.getByText(/“Broken.axiom” couldn't be read/).first()).toBeVisible();
  });

  test("after permission lapses, one press of the notice's button backs up again", async ({ app, screen, browser }) => {
    await chooseFolder(app, screen, browser);
    await browser.evaluate(() => (localStorage.setItem("test.lapsed", "1"), true));
    await saveQuiz(screen);
    await screen.getByText("Folder backup is paused").first().waitFor({ timeout: 20_000 });
    await screen.getByRole("button", "Allow access").tap();

    await expect.poll(async () => Object.keys(await browser.evaluate(inFolder)), { timeout: 20_000 }).toContain("Quiz (2).axiom");
  });

  test("a document that couldn't be written is named, and the notice leaves when Settings opens", async ({ app, screen, browser }) => {
    await chooseFolder(app, screen, browser);
    await browser.evaluate(() => (localStorage.setItem("test.writing", "InvalidStateError"), true));
    await saveQuiz(screen);
    const notice = screen.getByText("A document wasn't backed up");
    await notice.first().waitFor({ timeout: 20_000 });
    await screen.getByRole("button", "Open Settings").tap();

    await expect(screen.getByRole("dialog", "Settings").getByText("“Quiz” couldn't be written. Axiom will try again.")).toBeVisible();
    await expect(notice).toHaveCount(0);
  });

  test("a full disk says what to do, and Try again carries on once there's room", async ({ app, screen, browser }) => {
    await chooseFolder(app, screen, browser);
    await browser.evaluate(() => (localStorage.setItem("test.writing", "QuotaExceededError"), true));
    await saveQuiz(screen);
    await screen.getByText("Folder backup is paused").first().waitFor({ timeout: 20_000 });
    await screen.getByRole("button", "Open Settings").tap();
    const settings = screen.getByRole("dialog", "Settings");
    await settings.getByText(/Free some space there, or choose another folder/).waitFor();
    await browser.evaluate(() => (localStorage.removeItem("test.writing"), true));
    await settings.getByRole("button", "Try again").tap();

    await expect(settings.getByRole("button", "Back up now")).toBeVisible();
    expect(Object.keys(await browser.evaluate(inFolder))).toContain("Quiz (2).axiom");
  });

  test("a long folder name wraps, and Settings doesn't scroll sideways", async ({ app, screen, browser }) => {
    await browser.setViewport({ width: 390, height: 844 });
    await browser.addInitScript(pickable);
    await browser.addInitScript(() =>
      Object.assign(window, { showDirectoryPicker: async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Everything_".repeat(8), { create: true }) }),
    );
    await openCalculator(app, screen);
    await screen.getByRole("button", "Settings").tap();
    const settings = screen.getByRole("dialog", "Settings");
    await settings.getByRole("button", "Choose a folder").tap();
    await settings.getByText(/^Backed up today/).waitFor();

    expect(await browser.evaluate(() => [...document.querySelectorAll("[role=dialog] *")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowY === "auto").length)).toBe(0);
  });

  test("Settings has no Backup during Press-to-Test", async ({ app, screen, browser }) => {
    await browser.addInitScript(pickable);
    await browser.addInitScript(() => localStorage.setItem("axiom.ptt", JSON.stringify({ since: Date.now(), angle: "rad" })));
    await openCalculator(app, screen);
    await screen.getByRole("button", "Settings").tap();
    const settings = screen.getByRole("dialog", "Settings");
    await settings.getByRole("heading", "Text size").waitFor();

    await expect(settings.getByRole("heading", "Backup")).toHaveCount(0);
  });
});
