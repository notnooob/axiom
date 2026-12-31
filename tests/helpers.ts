// SPDX-License-Identifier: GPL-3.0-or-later
import type { App, Screen } from "e2e";

/** A new Calculator document, as the Home screen makes one: page 1.1, empty entry. */
export async function openCalculator(app: App, screen: Screen) {
  await app.open("/");
  await screen.getByRole("button", "New Calculator document").tap();
  await screen.getByRole("group", "Keypad").getByRole("button", "2").waitFor();
}

/** A new Graphs document, with its empty f1 entry and graph. */
export async function openGraphs(app: App, screen: Screen) {
  await app.open("/");
  await screen.getByRole("button", "New Graphs document").tap();
  await screen.getByRole("img", /^Graph of no functions/).waitFor();
}

/** Run in the page: each command to the engine takes this many ms longer, so keys surely arrive while it works. */
export function slowEngine(ms: number) {
  const post = Worker.prototype.postMessage as (this: Worker, m: unknown) => void;
  let last = 0;
  Worker.prototype.postMessage = function (this: Worker, m: unknown) {
    const at = (last = Math.max(performance.now(), last) + ms);
    setTimeout(() => post.call(this, m), at - performance.now());
  };
}

/** Run in the page: at "count" it counts the engine's answers, and at "press" it presses a key with the last of as many; at "each", with every one. */
export function keyWithAnswer(key: string) {
  const w = window as { engineAnswers?: string };
  const post = Worker.prototype.postMessage as (this: Worker, m: unknown) => void;
  const heard = new WeakSet<Worker>();
  let [seen, count] = [0, 0];
  Worker.prototype.postMessage = function (this: Worker, m: unknown) {
    if (!heard.has(this)) {
      heard.add(this);
      this.addEventListener("message", () => {
        if (w.engineAnswers === "count") seen++;
        else if (w.engineAnswers === "each" || (w.engineAnswers === "press" && ++count === seen)) document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      });
    }
    post.call(this, m);
  };
}

export type Tools = Record<string, { execute(args: object): Promise<unknown> }>;
/** A stand-in for the browser's WebMCP, which the Assistant offers its tools to as it's installed. */
function takeTools() {
  const tools: Tools = {};
  Object.assign(window, { tools });
  Object.assign(document, { modelContext: { registerTool: (t: { name: string } & Tools[string]) => void (tools[t.name] = t) } });
}

/** Install the Assistant from the add-on store, its tools left in window.tools. */
export async function installAssistant(browser: { evaluate(fn: () => void): Promise<unknown> }, screen: Screen) {
  await browser.evaluate(takeTools);
  await screen.getByRole("button", "Browse add-ons").first().tap();
  const store = screen.getByRole("dialog", "Add-ons");
  await store.getByRole("button", "Install Assistant").first().tap();
  await store.getByRole("button", "Open Assistant").first().waitFor();
  await store.getByRole("button", "Close modal").tap();
}
