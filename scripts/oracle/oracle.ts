// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The TI oracle's pure parts: reading cases.txt and the TI script's answers,
 * and writing both sides' answers alike so only real differences show.
 */

export type Case = { input: string; before: string[] };

/** cases.txt: "#before:" lines belong to the next entry; other "#" lines are comments (as oracle.lua reads it). */
export function parseCases(text: string): Case[] {
  const cases: Case[] = [];
  let before: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("#before:")) before.push(line.slice(8).trim());
    else if (line && !line.startsWith("#")) {
      cases.push({ input: line, before });
      before = [];
    }
  }
  return cases;
}

/** oracle.lua's "input<TAB>answer" lines, each input's answers in the order they came. */
export function parseAnswers(text: string): Map<string, string[]> {
  const answers = new Map<string, string[]>();
  for (const line of text.split(/\r?\n/)) {
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    const input = line.slice(0, tab).trim();
    answers.set(input, [...(answers.get(input) ?? []), line.slice(tab + 1).trim()]);
  }
  return answers;
}

/** One answer written the same way whichever side it came from (oracle.lua already maps TI's own symbols). */
export function normalise(answer: string): string {
  if (/^Error\b/.test(answer)) return "Error";
  if (answer === "") return "Done"; // evalStr gives nothing for Define, where the screen says Done
  return answer
    .replace(/\b([nc])\d+\b/g, "$1#") // both number a general solution's n1, c1 … across the session
    .replace(/\s+/g, "")
    .replace(/−/g, "-")
    .replace(/[·×]/g, "*")
    .replace(/<=/g, "≤")
    .replace(/>=/g, "≥")
    .replace(/ᴇ/g, "E")
    // TI's text form writes the same things differently: a row vector as [[1,2]], [√(2),∠π/4], ℯ^-1 without brackets.
    .replace(/(^|[^[\]])\[([^[\]]*)\](?!\])/g, "$1[[$2]]")
    .replace(/,∠/g, "∠")
    .replace(/\^\(-(\d+\.?\d*)\)/g, "^-$1");
}
