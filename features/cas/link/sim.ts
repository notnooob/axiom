// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A simulated CX II for looking at the handheld's screens in a browser, with
 * no cable: the same link stack, with fake-calc.ts on the other end. Loaded by
 * scripts/make-addon-shots.mjs, which drives the app with Playwright for the
 * store's Handheld Extended pictures.
 */
import { FakeCalc } from "./fake-calc";
import { Handheld } from "./handheld";
import { NnseLink } from "./transport";
import { setSimulated } from "./manager";
import { DEFAULT_SETTINGS } from "../engine/evaluate";
import { newDocument, newPage } from "../state/document";
import { exportTns } from "../tns/export";

/** A screen of horizontal bands, as RGB565: something to look at, and to check the decode against. */
function bands(): Uint8Array {
  const out: number[] = [];
  const colours = [0xffff, 0x001f, 0x07e0, 0xf800, 0x0000, 0x8410, 0xffe0, 0x07ff];
  for (const c of colours) {
    for (let left = 160 * 30; left > 0; left -= 128) out.push(Math.min(128, left) - 1, c & 0xff, (c >> 8) & 0xff, c & 0xff, (c >> 8) & 0xff);
  }
  return Uint8Array.from(out);
}

/** A document Axiom can write, so a look inside has something real to show. */
function sampleDoc(): Uint8Array {
  const doc = newDocument("calculator", "Homework 4");
  const page = doc.pages[0]!;
  if (page.kind === "calculator") {
    const row = (v: string) => ({ t: "num", v }) as never;
    page.history.push({ id: 1, input: row("2+2"), inputText: "2+2", output: row("4"), outputText: "4" });
    page.history.push({ id: 2, input: row("solve(x^2=9,x)"), inputText: "solve(x^2=9,x)", output: row("x=-3 or x=3"), outputText: "x=-3 or x=3" });
  }
  doc.pages.push(newPage("notes", 1));
  return exportTns(doc, DEFAULT_SETTINGS).bytes;
}

const calc = new FakeCalc();
calc.files.set("/Homework 4.tns", sampleDoc());
// The same document twice, so the storage scan has something to find.
calc.files.set("/Examples/Homework 4.tns", calc.files.get("/Homework 4.tns")!);
calc.screen = { width: 320, height: 240, bpp: 16, encoded: bands() };
(globalThis as { __fakeCalc?: FakeCalc }).__fakeCalc = calc;
setSimulated(async () => Handheld.over(new NnseLink(calc.pipe, { clock: () => Date.now() }), true));
