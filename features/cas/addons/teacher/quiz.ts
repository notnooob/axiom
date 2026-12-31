// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A quiz as a link and an answer as a code, both compressed into the text
 * itself: there's no server, so the whole quiz travels in `#Q=` and a
 * student's answers come back as a short `A1.` code the teacher pastes in.
 * Neither carries the other's copy: the quiz is sent once, and each answer
 * code names it by its fingerprint and holds only the answers, so a class is
 * many small codes against one quiz. Pure, so it's tested without a browser.
 *
 * Four kinds of question, each with a verifier that is exact or absent:
 * a choice (an index, true/false included), an answer the engine decides is
 * equivalent (addons/kit/check.ts), or work the teacher reads.
 */
import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";
import { fromBase64Url, toBase64Url } from "../../files/share";
import { read, splitValues, type AngleUnit } from "../kit/check";

export type Kind = "choice" | "bool" | "answer" | "work";
export type Item = {
  id: number;
  kind: Kind;
  q: string;
  /** A choice's options. */
  options?: string[];
  /** An answer's key, as the teacher wrote it. */
  a?: string;
  /** A choice's or true/false answer. */
  correct?: number;
  /** An answer question that must come with working. */
  working?: boolean;
  /** What an answer question's angles are in, where the teacher has said (angleOf). */
  unit?: AngleUnit;
};
export type Quiz = {
  title: string;
  items: Item[];
  /** Show the link (the teacher's own setting; it isn't sent, since a link is the online quiz). */
  live?: boolean;
  /** Minutes, or none. */
  limit?: number;
  /** Lock the calculator in Press-to-Test until the quiz is finished. */
  lock?: boolean;
};
/** A line of working: a calculator entry (input and output), or a page's content (p). */
export type Work = { i: string; o: string; p?: true };
export type Answer = { id: number; v: string; work?: Work[] };
export type Report = { fp: string; name: string; answers: Answer[] };

export const LINK = "#Q=";
export const CODE = "A1.";

const KINDS: Kind[] = ["choice", "bool", "answer", "work"];
/** As a link counts them: a question with no unit ends before it, as every one did before there were units. */
const UNITS: AngleUnit[] = ["rad", "deg"];
const MAX_ITEMS = 100;
const MAX_TEXT = 4000;
const MAX_OPTIONS = 26;
const MAX_WORK = 80;

/**
 * Deflate's preset dictionary: what a quiz keeps saying, so it costs a few
 * bytes rather than its length. FROZEN: links and codes already sent read it,
 * so a new one needs a new prefix.
 */
const DICT = strToU8(
  '"Solve","solve","Find","find","Calculate","calculate","the","value of","answer","Answer","True","False","x","y","=","x^2","2","3","0","1","?","Quiz","Working"',
);

/** A quiz's identity: its title and questions, not its settings, so a time limit can change after sending. */
export function fingerprint(q: Quiz): string {
  const s = JSON.stringify([q.title, q.items.map((i) => [i.id, i.kind, i.q, i.options ?? [], i.a ?? "", i.correct ?? -1, i.working ? 1 : 0, ...(i.unit ? [i.unit] : [])])]);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

const packQuiz = (q: Quiz) => [1, q.title, q.limit ?? 0, q.lock ? 1 : 0, q.items.map((i) => [i.id, KINDS.indexOf(i.kind), i.q, i.options ?? 0, i.a ?? "", i.correct ?? -1, i.working ? 1 : 0, ...(i.unit ? [UNITS.indexOf(i.unit)] : [])])];

/** The fragment for a quiz: #Q=<packed JSON deflated, base64url>. */
export function quizLink(q: Quiz): string {
  return LINK + toBase64Url(deflateSync(strToU8(JSON.stringify(packQuiz(q))), { level: 9, dictionary: DICT }));
}

const str = (v: unknown, max = MAX_TEXT): v is string => typeof v === "string" && v.length <= max;
const int = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** A quiz from a link, or null when it isn't one or can't be read (cut short, say). */
export function readQuizLink(hash: string): Quiz | null {
  if (!hash.startsWith(LINK)) return null;
  try {
    const bytes = fromBase64Url(decodeURIComponent(hash.slice(LINK.length)));
    if (bytes.length > 200_000) return null;
    const v = JSON.parse(strFromU8(inflateSync(bytes, { dictionary: DICT }))) as unknown;
    if (!Array.isArray(v)) return null;
    const [version, title, rawLimit, rawLock, rawItems] = v as unknown[];
    if (version !== 1 || !str(title, 200) || !Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > MAX_ITEMS) return null;
    const limit = int(rawLimit, 0, 600) ? rawLimit : 0;
    const lock = rawLock === 1;
    const items: Item[] = [];
    for (const raw of rawItems as unknown[]) {
      if (!Array.isArray(raw) || raw.length < 6 || raw.length > 8) return null;
      const [id, kind, q, options, a, correct, working, unit] = raw;
      if (!int(id, 0, 1e9) || !int(kind, 0, KINDS.length - 1) || !str(q, MAX_TEXT) || !str(a, 2000) || !int(correct, -1, MAX_OPTIONS - 1)) return null;
      if (options !== 0 && (!Array.isArray(options) || options.length > MAX_OPTIONS || !options.every((o) => str(o, 200)))) return null;
      const k = KINDS[kind]!;
      items.push({
        id,
        kind: k,
        q,
        ...(k === "choice" && Array.isArray(options) ? { options } : {}),
        ...(k === "answer" ? { a } : {}),
        ...(k === "choice" || k === "bool" ? { correct: Math.max(0, correct) } : {}),
        ...(k === "answer" && working === 1 ? { working: true } : {}),
        ...(k === "answer" && int(unit, 0, 1) ? { unit: UNITS[unit]! } : {}),
      });
    }
    return { title, items, ...(limit ? { limit } : {}), ...(lock ? { lock } : {}) };
  } catch {
    return null;
  }
}

/** A quiz saved before questions had kinds (the old pref): each becomes an answer question. */
export function migrateQuiz(raw: unknown): Quiz {
  const q = raw as Partial<Quiz> | null;
  const items = Array.isArray(q?.items) ? q.items : [];
  return {
    title: str(q?.title, 200) ? q.title : "Quiz",
    live: Boolean(q?.live),
    ...(typeof q?.limit === "number" && q.limit > 0 ? { limit: q.limit } : {}),
    ...(q?.lock ? { lock: true } : {}),
    items: items.map((r, n) => {
      const i = r as Partial<Item>;
      return {
        id: int(i.id, 0, 1e9) ? i.id : n + 1,
        kind: i.kind && KINDS.includes(i.kind) ? i.kind : "answer",
        q: typeof i.q === "string" ? i.q : "",
        ...(typeof i.a === "string" ? { a: i.a } : {}),
        ...(Array.isArray(i.options) ? { options: i.options.map(String) } : {}),
        ...(typeof i.correct === "number" ? { correct: i.correct } : {}),
        ...(i.working ? { working: true } : {}),
        ...(i.unit && UNITS.includes(i.unit) ? { unit: i.unit } : {}),
      };
    }),
  };
}

const packReport = (r: Report) => [1, r.fp, r.name, r.answers.map((a) => [a.id, a.v, a.work ? a.work.map((w) => [w.i, w.o, w.p ? 1 : 0]) : 0])];

/** A student's answers as one code for the teacher to paste in. */
export function encodeReport(r: Report): string {
  return CODE + toBase64Url(deflateSync(strToU8(JSON.stringify(packReport(r))), { level: 9, dictionary: DICT }));
}

/** A student's answers from their code, or null when it isn't one. */
export function readReport(code: string): Report | null {
  const body = code.trim();
  if (!body.startsWith(CODE)) return null;
  try {
    const bytes = fromBase64Url(decodeURIComponent(body.slice(CODE.length)));
    if (bytes.length > 400_000) return null;
    const v = JSON.parse(strFromU8(inflateSync(bytes, { dictionary: DICT }))) as unknown;
    if (!Array.isArray(v)) return null;
    const [version, fp, name, rawAnswers] = v as unknown[];
    if (version !== 1 || !str(fp, 32) || !str(name, 80) || !Array.isArray(rawAnswers) || rawAnswers.length > MAX_ITEMS) return null;
    const answers: Answer[] = [];
    for (const raw of rawAnswers as unknown[]) {
      if (!Array.isArray(raw) || raw.length !== 3) return null;
      const [id, value, work] = raw as unknown[];
      if (!int(id, 0, 1e9) || !str(value, MAX_TEXT)) return null;
      if (work !== 0 && (!Array.isArray(work) || work.length > MAX_WORK)) return null;
      const w: Work[] = [];
      if (Array.isArray(work))
        for (const e of work) {
          if (!Array.isArray(e) || (e.length !== 2 && e.length !== 3) || !str(e[0], MAX_TEXT) || !str(e[1], MAX_TEXT)) return null;
          w.push({ i: e[0], o: e[1], ...(e[2] === 1 ? { p: true as const } : {}) });
        }
      answers.push({ id, v: value, ...(w.length ? { work: w } : {}) });
    }
    return { fp, name, answers };
  } catch {
    return null;
  }
}

/** A choice's or true/false answer, as the student picked it. */
export const optionText = (i: Item, n: number | undefined) => (i.kind === "bool" ? ["True", "False"][n ?? -1] ?? "—" : i.options?.[n ?? -1] ?? "—");

/**
 * An answer the engine can compare: every value parses as maths and has a
 * digit or an operator, so "4", "2,3" and "x=2 or x=3" do, and prose ("the
 * answer is four") doesn't — that is the teacher's to mark. A word longer than
 * one letter has to be a name the calculator knows, or "because 2+2" would
 * read as a product.
 */
const NAMES = /^(sin|cos|tan|csc|sec|cot|asin|acos|atan|sinh|cosh|tanh|ln|log|log10|sqrt|abs|exp|floor|ceil|round|sign|min|max|mod|gcd|lcm|ncr|npr|solve|zeros|factor|expand|approx|deg|rad|pi|e)$/i;
export function isMathsAnswer(text: string): boolean {
  const parts = splitValues(text);
  if (!parts.length) return false;
  const words = parts.flatMap((p) => p.match(/[a-zA-Z]+/g) ?? []);
  if (words.some((w) => w.length > 1 && !NAMES.test(w))) return false;
  return parts.every((p) => read(p) !== null && /[0-9=+\-*/^<>()[\],.]/.test(p));
}

/** How a question says it, printed and to the student. */
export const ANGLES: Record<AngleUnit, string> = { rad: "angles in radians", deg: "angles in degrees" };

const TRIG = /\b(?:arc|a)?(?:(?:sin|cos|tan)(?![a-z])|(?:sec|csc|cot)(?=\s*[(^⁻]))/i;
/** Whether a question's angles are worth asking about: it says degrees or radians, or has a sine in it. */
export const hasAngles = (i: Item) => i.kind === "answer" && (Boolean(i.unit) || TRIG.test(`${i.q} ${i.a ?? ""}`) || /°|ʳ|degree|radian|\bangle\b/i.test(`${i.q} ${i.a ?? ""}`));

/**
 * What a question's angles are in: what the teacher chose, or what it says
 * itself (a ° or "radians", or π in a sine). Undefined when neither settles it:
 * marking then leaves an answer it would change to the teacher.
 */
export function angleOf(i: Item): AngleUnit | undefined {
  if (i.unit) return i.unit;
  const text = `${i.q} ${i.a ?? ""}`;
  const deg = /°|\bdegrees?\b/i.test(text);
  const rad = /ʳ|\bradians?\b/i.test(text) || new RegExp(`${TRIG.source}(?:⁻¹)?\\s*\\(?[^()]*(?:π|\\bpi\\b|\\dpi\\b)`, "i").test(text);
  return deg === rad ? undefined : deg ? "deg" : "rad";
}
