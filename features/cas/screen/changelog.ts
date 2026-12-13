// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What's new: CHANGELOG.md read from the release branch (the release writes its notes as it
 * ships) and cut into releases. A release is one `## ` heading, its version
 * linked to the changes since the release before it and followed by the day it
 * shipped. "Uncommitted" holds the next release's notes and is never shown:
 * those lines belong to the release that ships them.
 *
 * A release's first picture is its hero, drawn above the title; the rest is
 * ordinary markdown, split at its `### ` headings so the panel can bring each
 * one in on its own. Relative pictures and links point at the repo on the release branch, so
 * the file can name `assets/readme/calculator.png` and mean the one that's there.
 *
 * A body is read in `blocks`: markdown, a task line (`- [x] …`, drawn with
 * beUI's checkbox), an embed (`:::keys Ctrl+K`, `changelog-embeds.tsx`) and a
 * line of pictures (`![alt](src "caption")`, one or more), drawn as a figure or
 * a gallery that opens full size on a click. A feature card's pictures (after
 * its text, or on their own line under it) sit at the top of the card. The
 * uncommitted notes are a draft the panel shows in a dev build only.
 */
import bundled from "../../../CHANGELOG.md?raw";

const REPO = "https://raw.githubusercontent.com/notnooob/axiom/release/";
/** The changelog on the release branch, which a release keeps current. */
export const CHANGELOG_URL = `${REPO}CHANGELOG.md`;
/** A file in the repo on the release branch, for `:::file` to link to. */
export const SOURCE_URL = "https://github.com/notnooob/axiom/blob/release/";
/** The version this page is running, as the changelog writes it. */
export const APP_VERSION = `v${__APP_VERSION__}`;

export type ReleaseSection = { title: string; body: string };

export type Release = {
  /** "v0.4.0", as its heading writes it. */
  version: string;
  /** The day it shipped, or "N/A" while it hasn't. */
  date: string;
  /** The version's comparison link, when the heading has one. */
  url?: string;
  /** The first picture in the release, drawn above its title. */
  hero?: { src: string; alt: string };
  /** What comes before the first `### ` heading. */
  lede: string;
  sections: ReleaseSection[];
  /** The uncommitted notes: a draft, shown in a dev build only. */
  draft?: boolean;
};

/** A relative path in the markdown, read from the repo on the release branch. */
// A dev build reads the repo's own files, so a draft's pictures show before they're released; tests keep the release branch's address.
const absolute = (url: string) => (/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(url) ? url : (import.meta.env.MODE === "development" ? "/" : REPO) + url);
/** `](path)` and `![alt](path)` in one pass: both name a file the same way. */
const links = (md: string) => md.replace(/(!?\[[^\]]*\]\()([^)\s]+)((?:\s+"[^"]*")?\))/g, (_, open: string, url: string, close: string) => open + absolute(url) + close);

/**
 * A markdown text cut at its `## ` (or `### `) headings, each block's heading
 * text and the rest of it. What comes before the first heading is the first
 * block, with no heading of its own; a `#` in a fenced block is code, not a
 * section.
 */
function sections(md: string, level: 2 | 3): { head: string; body: string }[] {
  const marker = "#".repeat(level) + " ";
  const out: { head: string; body: string }[] = [{ head: "", body: "" }];
  let fence = false;
  for (const line of md.split("\n")) {
    if (/^\s*(?:```|~~~)/.test(line)) fence = !fence;
    if (!fence && line.startsWith(marker)) out.push({ head: line.slice(marker.length).trim(), body: "" });
    else out[out.length - 1]!.body += line + "\n";
  }
  return out;
}

/** One `## ` heading: `[v0.4.0](compare) — 2026-12-01`, or `v0.4.0 — N/A`. */
function build(head: string, body: string): Release {
  const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(head);
  const version = (link?.[1] ?? head.split(/[—–]/)[0] ?? "").replace(/^-+|-+$/g, "").trim();
  const date = head.slice(link?.[0]?.length ?? version.length).replace(/^[\s—–-]+/, "").trim();
  // The hero is the welcome's picture: one further down belongs to its section.
  const welcome = body.split(/^### /m)[0] ?? "";
  const hero = /^!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/m.exec(welcome);
  const text = (hero ? body.replace(hero[0], "") : body).trim();
  const [lede = { body: "" }, ...parts] = sections(links(text), 3);
  /** The `---` that separates one release from the next isn't part of the last section. */
  const clean = (s: string) => s.replace(/(\n\s*-{3,}\s*)+$/, "").trim();
  return {
    version,
    date,
    ...(link?.[2] ? { url: link[2] } : {}),
    ...(hero?.[2] ? { hero: { src: absolute(hero[2]), alt: hero[1] ?? "" } } : {}),
    lede: clean(lede.body),
    sections: parts.map(({ head: title, body: rest }) => ({ title, body: clean(rest) })),
  };
}

function release(head: string, body: string): Release | null {
  if (/^uncommitted\b/i.test(head)) return null;
  const r = build(head, body);
  return r.version ? r : null;
}

/** The releases in a changelog, newest first, without the uncommitted notes. */
export function parseChangelog(md: string): Release[] {
  return sections(md, 2).flatMap(({ head, body }) => {
    const r = head ? release(head, body) : null;
    return r ? [r] : [];
  });
}

/**
 * The uncommitted notes as a draft release, or nothing when the file has none.
 * A dev build opens on it, so CHANGELOG.md's next entry reads as it's written.
 */
export function uncommittedOf(md: string): Release | undefined {
  const block = sections(md, 2).find(({ head }) => /^uncommitted\b/i.test(head));
  return block?.body.trim() ? { ...build(block.head, block.body), version: "Uncommitted", date: "N/A", draft: true } : undefined;
}

/** A picture in the notes: `![alt](src "caption")`. */
export type Picture = { src: string; alt: string; caption?: string };

/** What a release's body is made of. */
export type Block =
  | { kind: "md"; text: string }
  | { kind: "task"; done: boolean; text: string }
  | { kind: "embed"; type: string; arg: string }
  | { kind: "pictures"; items: Picture[] };

const PICTURE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g;
/** A line that is pictures and nothing else. */
const PICTURES_ONLY = /^(?:!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\)\s*)+$/;

/** The pictures in a stretch of markdown, in order. */
export function picturesIn(md: string): Picture[] {
  return [...md.matchAll(PICTURE)].map(([, alt = "", src = "", caption]) => ({ src, alt, ...(caption ? { caption } : {}) }));
}

/**
 * A body cut into the markdown to draw, its `- [x] …` task lines (each its own
 * beUI checkbox), its `:::type arg` embeds and its lines of pictures (lines in a
 * row make one gallery). Any of these inside a fenced block is code.
 */
export function blocks(md: string): Block[] {
  const out: Block[] = [];
  let text: string[] = [];
  let fence = false;
  const flush = () => {
    const t = text.join("\n").trim();
    if (t) out.push({ kind: "md", text: t });
    text = [];
  };
  for (const line of md.split("\n")) {
    if (/^\s*(?:```|~~~)/.test(line)) fence = !fence;
    const embed = fence ? null : /^:::(\w+)\s*(.*)$/.exec(line.trim());
    const task = fence ? null : /^[-*]\s+\[([ xX])\]\s+(.*)$/.exec(line.trim());
    const pictures = !fence && PICTURES_ONLY.test(line.trim());
    if (pictures) {
      const last = out.at(-1);
      // A picture line straight after another (blank lines between are fine) adds to its gallery.
      if (last?.kind === "pictures" && !text.join("").trim()) last.items.push(...picturesIn(line));
      else {
        flush();
        out.push({ kind: "pictures", items: picturesIn(line) });
      }
      text = [];
    } else if (embed) {
      flush();
      out.push({ kind: "embed", type: embed[1]!.toLowerCase(), arg: embed[2]!.trim() });
    } else if (task) {
      flush();
      out.push({ kind: "task", done: task[1]!.toLowerCase() === "x", text: task[2]! });
    } else text.push(line);
  }
  flush();
  return out;
}

/** One feature of a section drawn as a card: its lead as a title, the rest as its text, and any embed or picture under it. */
export type Card = { title?: string; body: string; embeds: { type: string; arg: string }[]; pictures: Picture[] };

/**
 * A section whose body is a list, as cards: an item's bold lead (`**Graphs:** …`) or add-on link
 * (`[Practice](#addon:practice): …`) is its title, an embed or a line of pictures after an item
 * belongs to that item (as do pictures ending its text), and a paragraph before the list is the
 * section's intro. Anything else (a paragraph after the list, a
 * task line, a list of one) isn't a set of features, so it's drawn as written: null.
 */
export function cardsOf(body: string): { intro: string; cards: Card[] } | null {
  const intro: string[] = [];
  const cards: Card[] = [];
  for (const b of blocks(body)) {
    if (b.kind === "task") return null;
    if (b.kind === "embed" || b.kind === "pictures") {
      const last = cards.at(-1);
      if (!last) return null;
      if (b.kind === "embed") last.embeds.push({ type: b.type, arg: b.arg });
      else last.pictures.push(...b.items);
      continue;
    }
    let item: string[] | null = null;
    const items: string[][] = [];
    for (const line of b.text.split("\n")) {
      if (/^[-*+]\s/.test(line)) items.push((item = [line.replace(/^[-*+]\s+/, "")]));
      else if (item && /^\s+\S/.test(line)) item.push(line.trim());
      else if (!line.trim()) continue;
      else if (!items.length && !cards.length) intro.push(line);
      else return null;
    }
    for (const lines of items) cards.push(cardOf(lines.join(" ")));
  }
  return cards.length > 1 ? { intro: intro.join("\n").trim(), cards } : null;
}

function cardOf(item: string): Card {
  // Pictures ending an item are the card's; one mid-sentence stays in its text.
  const tail = /(?:\s*!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\))+\s*$/.exec(item);
  const pictures = tail ? picturesIn(tail[0]) : [];
  const text = tail ? item.slice(0, tail.index).trim() : item;
  const lead = /^\*\*(.+?)\*\*\s*(.*)$/s.exec(text) ?? /^(\[[^\]]+\]\(#addon:[^)]+\))\s*[:—–-]\s*(.*)$/s.exec(text);
  if (!lead) return { body: text, embeds: [], pictures };
  const title = lead[1]!.trim().replace(/[:,.]$/, "");
  const rest = lead[2]!.replace(/^[:,.—–-]\s*/, "");
  return { title, body: rest.charAt(0).toUpperCase() + rest.slice(1), embeds: [], pictures };
}

/**
 * How many changes a release lists: every top-level list item and task line in its sections,
 * Under the hood aside (that's for the curious, not a change a student meets).
 */
export function changesIn(release: Release): number {
  return release.sections
    .filter((s) => !/^(under the hood|internals)/i.test(s.title))
    .reduce((n, s) => n + s.body.split("\n").filter((line) => /^[-*+]\s/.test(line)).length, 0);
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-12-05" as "5 December 2026" (or "5 Dec 2026", short); anything else as it's written. */
export function dateOf(date: string, short = false): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  if (!m || !month) return date;
  return `${Number(m[3])} ${short ? month.slice(0, 3) : month} ${m[1]}`;
}

/** What this build ships with, so What's new opens before the network answers (and offline). */
export const bundledReleases = parseChangelog(bundled);

/** The next release's notes as this build knows them; a dev build's What's new opens here. */
export const bundledDraft = uncommittedOf(bundled);

/** The release a version's notes are in, or the newest. */
export function releaseOf(releases: Release[], version: string): Release | undefined {
  return releases.find((r) => r.version === version) ?? releases[0];
}
