// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The real Giac build loaded in Node, set up as the page's worker sets it up:
 * what probe-engine.ts and oracle/compare.ts run evaluate() against.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { DEFAULT_SETTINGS, setupCommands, type Settings } from "../features/cas/engine/evaluate";

export async function nodeEngine() {
  const file = join(__dirname, "../public/cas/giac/1.9.0/giacwasm.js");
  const mod = { exports: {} as Record<string, unknown> };
  new Function("module", "exports", "require", "__dirname", "__filename", readFileSync(file, "utf8"))(mod, mod.exports, createRequire(import.meta.url), join(file, ".."), file);
  const M = mod.exports as { calledRun?: boolean; onRuntimeInitialized?: () => void; cwrap: (...a: unknown[]) => unknown };
  await new Promise<void>((res) => (M.calledRun ? res() : (M.onRuntimeInitialized = () => res())));
  const caseval = M.cwrap("caseval", "string", ["string"]) as (s: string) => string;
  // Giac prints warnings to the console; keep the output readable.
  const quiet = <T>(fn: () => T): T => {
    const keep = [console.log, console.error, console.warn];
    console.log = console.error = console.warn = () => {};
    try {
      return fn();
    } finally {
      [console.log, console.error, console.warn] = keep;
    }
  };
  const giac = async (cmd: string) => quiet(() => caseval(cmd));
  const settings: Settings = { ...DEFAULT_SETTINGS, ...JSON.parse(process.env.AXIOM_SETTINGS ?? "{}") };
  /** A fresh Giac in the handheld's defaults, as after a worker restart. */
  const restart = async () => {
    quiet(() => caseval("restart"));
    for (const c of setupCommands(settings)) await giac(c);
  };
  for (const c of setupCommands(settings)) await giac(c);
  return { giac, settings, restart };
}
