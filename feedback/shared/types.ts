// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the feedback board's Worker and page agree on: the statuses a request
 * can have, which of them lock it, which make the roadmap, and the shapes the
 * API sends. One file, so a new status can't reach one side and not the other.
 */

export const STATUSES = ["open", "review", "planned", "started", "completed", "rejected", "duplicate"] as const;
export type Status = (typeof STATUSES)[number];

export const isStatus = (s: unknown): s is Status => typeof s === "string" && (STATUSES as readonly string[]).includes(s);

export const STATUS_LABEL: Record<Status, string> = {
  open: "Open",
  review: "Under review",
  planned: "Planned",
  started: "In progress",
  completed: "Completed",
  rejected: "Rejected",
  duplicate: "Duplicate",
};

/** Closed for good: no more votes or replies, and they sink below the open ones. */
export const LOCKED: readonly Status[] = ["completed", "rejected", "duplicate"];
export const isLocked = (s: Status) => LOCKED.includes(s);

/** The roadmap's columns, left to right. */
export const ROADMAP: readonly Status[] = ["planned", "started", "completed"];

/** What kind of post it is; every post has one, picked when it's made. */
export const TAGS = ["bug", "feature", "question"] as const;
export type Tag = (typeof TAGS)[number];
export const isTag = (t: unknown): t is Tag => typeof t === "string" && (TAGS as readonly string[]).includes(t);
export const TAG_LABEL: Record<Tag, string> = { bug: "Bug report", feature: "Feature request", question: "General enquiry" };

/** Who wrote a post or comment as the API shows it: a generated name, or the maintainer as Axiom. */
export type Author = { name: string; admin: boolean };

export type PostSummary = Author & {
  id: number;
  title: string;
  tag: Tag;
  /** The body's opening, for the list and its search. */
  excerpt: string;
  status: Status;
  /** When the status last changed (ms), for "completed 3 days ago". */
  statusAt: number | null;
  dupOf: number | null;
  /** Order inside a roadmap column, lowest first. */
  pos: number;
  created: number;
  votes: number;
  comments: number;
  voted: boolean;
  /** Whether this browser wrote it (or Axiom, signed in), so it can edit or delete it. */
  mine: boolean;
};

export type FileInfo = { key: string; name: string; type: string; size: number; commentId: number | null };

export type Post = PostSummary & { body: string; files: FileInfo[] };

export type Comment = Author & { id: number; parentId: number | null; body: string; created: number };

/** A change to a post, shown in its discussion: the status, title or tag from `old` to `new`, or the description edited (neither kept). */
export type PostEvent = Author & { id: number; kind: "status" | "title" | "body" | "tag"; old: string | null; new: string | null; created: number };

export type PostPage = { post: Post; comments: Comment[]; events: PostEvent[]; dupTitle: string | null };

export const LIMITS = {
  title: [4, 120],
  body: 6000,
  comment: 3000,
  files: 4,
  fileBytes: 8 * 1024 * 1024,
} as const;

/**
 * A post Axiom started for the student (Report a bug, features/cas/screen/footer.tsx): its tag and
 * description, from the address's fragment (`#tag=bug&body=…`), which never reaches a server.
 */
export function draftOf(hash: string): { tag: Tag; body: string } | null {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const tag = q.get("tag");
  return isTag(tag) ? { tag, body: (q.get("body") ?? "").slice(0, LIMITS.body) } : null;
}

/** What can be attached, by extension, with the type it's served as. SVG and HTML never: they can run script. */
export const FILE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain; charset=utf-8",
  py: "text/plain; charset=utf-8",
  tns: "application/octet-stream",
  axiom: "application/json",
};

export const fileType = (name: string): string | undefined => FILE_TYPES[name.split(".").pop()?.toLowerCase() ?? ""];
export const isImage = (type: string) => type.startsWith("image/");
