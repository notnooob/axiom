// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The questions waiting in Review: each one answered wrong, or whose answer
 * was shown, kept whole (never as a seed), so a later version of the makers
 * can't change what was asked. The front one is next. Pure but for the pref.
 */
import { pref, setPref } from "../../state/persist";
import { TOPICS, type Check, type Question } from "./questions";

const PREF = "practiceReview";
/** As many as anyone will go back over; past it, the oldest goes. */
export const MOST = 50;

const CHECKS: Record<Check, true> = { expr: true, antiderivative: true, values: true, named: true, decimal: true, matrix: true };
const strings = (x: unknown) => Array.isArray(x) && x.every((s) => typeof s === "string");

/** Whether something read back from storage can still be asked and marked. */
export function isQuestion(x: unknown): x is Question {
  const q = x as Partial<Question> | null;
  return (
    !!q &&
    TOPICS.some((t) => t.id === q.topic) &&
    typeof q.prompt === "string" &&
    typeof q.answer === "string" &&
    typeof q.hint === "string" &&
    typeof q.check === "string" &&
    q.check in CHECKS &&
    (q.math === undefined || typeof q.math === "string") &&
    (q.table === undefined || (Array.isArray(q.table) && q.table.every(strings))) &&
    (!["values", "named", "decimal"].includes(q.check) || strings(q.values)) &&
    (q.check !== "named" || strings(q.names)) &&
    (q.check !== "decimal" || typeof q.places === "number")
  );
}

/** Whether two are the same question, as a student would see them. */
export const sameQuestion = (a: Question, b: Question) => a.prompt === b.prompt && a.math === b.math && JSON.stringify(a.table) === JSON.stringify(b.table);

/** Kept at the back, once: missed again, it goes to the back again. */
export const keep = (list: Question[], q: Question): Question[] => [...drop(list, q), q].slice(-MOST);
export const drop = (list: Question[], q: Question): Question[] => list.filter((k) => !sameQuestion(k, q));

export function loadReview(): Question[] {
  const saved = pref<unknown>(PREF, []);
  return Array.isArray(saved) ? saved.filter(isQuestion).slice(-MOST) : [];
}
export const saveReview = (list: Question[]) => setPref(PREF, list);
