// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Runs lines through the Calculator's evaluate() on the real Giac build, in
 * one session, and prints each answer: a quick way to see what Axiom says.
 *
 *   npx vite-node scripts/probe-engine.ts "6-2x→f(x)" "solve(f(x)=-4,x)"
 */
import { evaluate } from "../features/cas/engine/evaluate";
import { statCommands } from "../features/cas/engine/stat-members";
import { nodeEngine } from "./node-engine";

const { giac, settings, restart } = await nodeEngine();
// "#restart" restarts Giac and replays the definitions so far, as the worker does after a timeout or a problem switch.
const defs: string[] = [];
for (const line of process.argv.slice(2)) {
  if (line === "#restart") {
    await restart();
    for (const d of defs) await giac(statCommands(d));
    console.log(`(restarted, replayed: ${defs.join(" ; ")})`);
    continue;
  }
  const r = await evaluate(line, giac, { settings });
  if (r.ok) defs.push(...(r.definitions ?? []), ...(r.definition ? [r.definition] : []));
  console.log(`${line}  →  ${r.ok ? r.outputText : r.error}`);
}
