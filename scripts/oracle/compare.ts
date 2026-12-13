// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Checks Axiom's Calculator against the real TI-Nspire CX CAS: every entry of
 * cases.txt that oracle.lua answered on the TI is run through evaluate() on
 * the real Giac, both answers are written alike (oracle.ts), and each
 * difference goes in eval-out/oracle-report.md (git-ignored, as is the TI's
 * output it reads).
 *
 *   npx vite-node scripts/oracle/compare.ts [eval-out/ti-answers.txt] [scripts/oracle/cases.txt]
 *
 * Each entry starts from a fresh engine, as oracle.lua runs ClearAZ after each.
 * AXIOM_SETTINGS='{"digits":12}' compares in other document settings (set the
 * TI document's to match).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { evaluate } from "../../features/cas/engine/evaluate";
import { nodeEngine } from "../node-engine";
import { normalise, parseAnswers, parseCases } from "./oracle";

const root = join(__dirname, "../..");
const [answersFile = join(root, "eval-out/ti-answers.txt"), casesFile = join(__dirname, "cases.txt")] = process.argv.slice(2);
const cases = parseCases(readFileSync(casesFile, "utf8"));
const answers = parseAnswers(readFileSync(answersFile, "utf8"));
const { giac, settings, restart } = await nodeEngine();

const out = (r: Awaited<ReturnType<typeof evaluate>>) => (r.ok ? r.outputText : `Error: ${r.error}`);
const entry = (c: (typeof cases)[number], ti: string, axiom: string) =>
  [`### \`${c.input}\``, ...c.before.map((b) => `- before: \`${b}\``), `- TI: \`${ti}\``, `- Axiom: \`${axiom}\``, ""].join("\n");
const mismatches: string[] = [];
// evalStr can't run a program (error 580) and answers a command that only stores results (OneVar …) with nothing.
const unchecked: string[] = [];
let checked = 0;
let notRun = 0;
for (const c of cases) {
  const ti = answers.get(c.input)?.shift();
  if (ti === undefined) {
    notRun++;
    continue;
  }
  await restart();
  let axiom: string | undefined;
  for (const b of c.before) {
    const r = await evaluate(b, giac, { settings });
    if (!r.ok) axiom = `Error in #before ${b}: ${r.error}`;
  }
  axiom ??= out(await evaluate(c.input, giac, { settings }));
  if (ti.startsWith("Error in #before") || (ti === "" && axiom !== "Done")) unchecked.push(entry(c, ti, axiom));
  else if (normalise(ti) !== normalise(axiom)) mismatches.push(entry(c, ti, axiom));
  checked++;
}
// TI answers for inputs that aren't in cases.txt (or ran more often than listed) can't be checked.
const extra = [...answers].flatMap(([input, left]) => left.map(() => `\`${input}\``));

const report = [
  "# TI oracle report",
  "",
  `${checked} entries run on the TI: ${mismatches.length} differ, ${unchecked.length} the TI script can't check; ${notRun} in cases.txt weren't in the TI's answers.`,
  "",
  ...(extra.length ? [`TI answers with no entry in cases.txt: ${extra.join(", ")}`, ""] : []),
  "## Differences",
  "",
  ...(mismatches.length ? mismatches : ["None.", ""]),
  "## Couldn't check on the TI (try these by hand)",
  "",
  ...(unchecked.length ? unchecked : ["None."]),
].join("\n");
mkdirSync(join(root, "eval-out"), { recursive: true });
writeFileSync(join(root, "eval-out/oracle-report.md"), report + "\n");
console.log(`${checked} run, ${mismatches.length} differ, ${unchecked.length} unchecked → eval-out/oracle-report.md`);
