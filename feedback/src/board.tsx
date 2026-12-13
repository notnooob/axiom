// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board: the box to post on (a bug report, a feature request or a general
 * enquiry, one of which must be picked), the filter, sort and search, and the list. The whole board arrives at once and is sorted here (shared/rank.ts),
 * so changing the order or the filter is instant. The choices are kept for the
 * visit, so going back from a post finds the list as it was left.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownUp, ChevronUp, Filter, Inbox, MessageSquare, Plus, Search, SearchX } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/motion/dropdown-menu";
import { Input } from "@/components/motion/input";
import { Loader } from "@/components/motion/loader";
import { toast } from "@/features/cas/toast";
import { cn } from "@/lib/utils";
import { SORTS, countByStatus, plain, rank, similar, type Sort } from "../shared/rank";
import { LIMITS, STATUSES, STATUS_LABEL, TAGS, TAG_LABEL, draftOf, type PostSummary, type Status, type Tag } from "../shared/types";
import { api } from "./api";
import { go, navigate } from "./router";
import { Turnstile } from "./turnstile";
import { Ago, CARD, Dot, SQUARE, DropZone, Empty, FilePicker, MarkdownEditor, Name, PostingAs, StatusBadge, TagBadge, TagPicker, VoteChip, addFiles, useMyName } from "./ui";

const PAGE = 30;
// Kept across visits to a post and back (not across reloads).
const kept = { sort: "trending" as Sort, statuses: [] as Status[], tags: [] as Tag[], query: "" };

export function Board({ admin, siteKey }: { admin: boolean; siteKey: string | null }) {
  const [posts, setPosts] = useState<PostSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState(kept.sort);
  const [statuses, setStatuses] = useState(kept.statuses);
  const [tags, setTags] = useState(kept.tags);
  const [query, setQuery] = useState(kept.query);
  const [shown, setShown] = useState(PAGE);
  Object.assign(kept, { sort, statuses, tags, query });

  useEffect(() => {
    api.posts().then(setPosts, (e: Error) => setError(e.message));
  }, []);

  const list = useMemo(() => (posts ? rank(posts.filter((p) => !tags.length || tags.includes(p.tag)), sort, statuses, query) : []), [posts, sort, statuses, tags, query]);
  const counts = useMemo(() => countByStatus(posts ?? [], query), [posts, query]);
  const replace = (p: PostSummary) => setPosts((ps) => ps && ps.map((x) => (x.id === p.id ? p : x)));
  const toggleStatus = (s: Status) => setStatuses((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));
  const toggleTag = (t: Tag) => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));
  const chosen = statuses.length + tags.length;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-baseline gap-2">
        <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-neutral-50">Feedback</h1>
        {posts && <span className="text-[13px] tabular-nums text-neutral-400">{posts.length}</span>}
      </div>
      <Composer admin={admin} siteKey={siteKey} posts={posts ?? []} />

      <div className="mt-8 flex flex-wrap items-center gap-2">
        <DropdownMenu sound>
          <DropdownMenuTrigger>
            <Button variant="secondary" size="sm" className={SQUARE} aria-label={`Filter by type and status${chosen ? `, ${chosen} chosen` : ""}`}>
              <Filter size={14} aria-hidden />
              {chosen ? `Filter · ${chosen}` : "Filter"}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56">
            <DropdownMenuLabel>Type</DropdownMenuLabel>
            {TAGS.map((t) => (
              <DropdownMenuCheckboxItem key={t} checked={tags.includes(t)} onCheckedChange={() => toggleTag(t)}>
                <span className="flex-1">{TAG_LABEL[t]}</span>
                <span className="mr-2 tabular-nums text-neutral-400">{(posts ?? []).filter((p) => p.tag === t).length}</span>
              </DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Status</DropdownMenuLabel>
            {STATUSES.map((s) => (
              <DropdownMenuCheckboxItem key={s} checked={statuses.includes(s)} onCheckedChange={() => toggleStatus(s)}>
                <span className="flex-1">{STATUS_LABEL[s]}</span>
                <span className="mr-2 tabular-nums text-neutral-400">{counts[s] ?? 0}</span>
              </DropdownMenuCheckboxItem>
            ))}
            {chosen > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem
                  checked={false}
                  onCheckedChange={() => {
                    setStatuses([]);
                    setTags([]);
                  }}
                  closeOnSelect
                >
                  Show everything
                </DropdownMenuCheckboxItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu sound>
          <DropdownMenuTrigger>
            <Button variant="secondary" size="sm" className={SQUARE}>
              <ArrowDownUp size={14} aria-hidden />
              {SORTS[sort]}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-48">
            <DropdownMenuLabel>Sort by</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as Sort)}>
              {(Object.keys(SORTS) as Sort[]).map((s) => (
                <DropdownMenuRadioItem key={s} value={s} closeOnSelect>
                  {SORTS[s]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <Input
          type="search"
          value={query}
          onChange={setQuery}
          placeholder="Search posts"
          aria-label="Search posts"
          leftIcon={<Search size={14} aria-hidden />}
          className="ml-auto w-full sm:w-64"
          classNames={{ field: "h-8 rounded-md" }}
        />
      </div>

      <div className="mt-3">
        {error ? (
          <Empty icon={SearchX} title="The board didn't load">
            {error}
          </Empty>
        ) : !posts ? (
          <div className="grid place-items-center py-16">
            <Loader size={24} label="Loading posts" />
          </div>
        ) : posts.length === 0 ? (
          <Empty icon={Inbox} title="Nothing posted yet">
            Be the first: report a bug, ask for a feature, or ask us anything.
          </Empty>
        ) : list.length === 0 ? (
          <Empty icon={SearchX} title="Nothing matches">
            Try other words, or show everything.
          </Empty>
        ) : (
          <>
            <ul className={cn(CARD, "divide-y divide-border overflow-hidden")}>
              {list.slice(0, shown).map((p) => (
                <PostCard key={p.id} post={p} onChange={replace} />
              ))}
            </ul>
            {list.length > shown && (
              <div className="mt-6 flex justify-center">
                <Button variant="ghost" size="sm" className={SQUARE} onClick={() => setShown((n) => n + PAGE)}>
                  Show more
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function PostCard({ post: p, onChange }: { post: PostSummary; onChange: (p: PostSummary) => void }) {
  return (
    <li className="relative flex gap-4 px-4 py-3.5 transition-colors hover:bg-white/[0.02] has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-focus">
      <div className="relative z-10">
        <VoteChip post={p} onChange={onChange} />
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] leading-snug font-medium text-pretty text-neutral-50">
          {/* The link covers the row, so anywhere but the vote opens it. */}
          <a href={`/posts/${p.id}`} onClick={navigate(`/posts/${p.id}`)} className="outline-none after:absolute after:inset-0">
            {p.title}
          </a>
        </h2>
        {p.excerpt && <p className="mt-0.5 line-clamp-1 max-w-prose text-[13px] leading-relaxed break-words text-neutral-400">{plain(p.excerpt)}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-neutral-400">
          {p.status !== "open" && <StatusBadge status={p.status} />}
          <TagBadge tag={p.tag} />
          <span className="inline-flex items-center gap-1 tabular-nums" aria-label={`${p.comments} comments`}>
            <MessageSquare size={12} aria-hidden />
            {p.comments}
          </span>
          <span className="inline-flex items-center gap-2">
            <Name author={p} />
            <Dot />
            <Ago ms={p.created} />
          </span>
        </div>
      </div>
    </li>
  );
}

const TITLE_HINT: Record<Tag | "none", string> = {
  none: "Report a bug, suggest a feature or ask a question",
  bug: "What went wrong?",
  feature: "What should Axiom do?",
  question: "What would you like to ask?",
};
const BODY_HINT: Record<Tag, string> = {
  bug: "What did you do, what happened, and what did you expect? A screenshot or the file helps.",
  feature: "What would you use it for? What happens now, and what should happen instead?",
  question: "Tell us as much as you can.",
};
const THANKS: Record<Tag, string> = { bug: "Posted. Thanks for the report!", feature: "Posted. Thanks for the idea!", question: "Posted. We'll answer here." };

/** The box to post on: a title line that opens into the whole form once it's used. Anyone but Axiom passes Turnstile before Post works. */
function Composer({ admin, siteKey, posts }: { admin: boolean; siteKey: string | null; posts: PostSummary[] }) {
  // A report Axiom started opens the box with it already written in.
  const [draft] = useState(() => draftOf(location.hash));
  const [title, setTitle] = useState("");
  const [tag, setTag] = useState<Tag | null>(draft?.tag ?? null);
  const [body, setBody] = useState(draft?.body ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [open, setOpen] = useState(!!draft);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  // A new widget (and token) after a post that failed, as the old token may be spent.
  const [attempt, setAttempt] = useState(0);
  const needsCheck = !admin;
  const name = useMyName();
  const titleRef = useRef<HTMLInputElement>(null);
  const alike = useMemo(() => (open ? similar(posts, title) : []), [open, posts, title]);
  const short = title.trim().length < LIMITS.title[0];
  useEffect(() => {
    if (!draft) return;
    // Read once: a reload or a shared address doesn't start the report again.
    history.replaceState(null, "", location.pathname);
    titleRef.current?.focus();
  }, [draft]);
  const attach = (list: FileList) => {
    setOpen(true);
    setFiles(addFiles(files, list));
  };

  const reset = () => {
    setTitle("");
    setTag(null);
    setBody("");
    setFiles([]);
    setOpen(false);
    setToken(null);
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (short || !tag || busy || (needsCheck && !token)) return;
    setBusy(true);
    const form = new FormData();
    form.set("title", title);
    form.set("tag", tag);
    form.set("body", body);
    if (token) form.set("cf-turnstile-response", token);
    for (const f of files) form.append("files", f);
    try {
      const { id } = await api.create(form);
      toast.success(THANKS[tag]);
      reset();
      go(`/posts/${id}`);
    } catch (err) {
      toast.error((err as Error).message);
      setToken(null);
      setAttempt((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <DropZone onFiles={attach} disabled={busy}>
      <form onSubmit={submit} className={cn(CARD, "p-1 transition-colors", open && "border-white/20")} aria-label="New post">
        <label className="flex h-11 items-center gap-3 px-3">
          <Plus size={16} aria-hidden className="shrink-0 text-focus" />
          <span className="sr-only">Title</span>
          <input
            ref={titleRef}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onFocus={() => setOpen(true)}
            maxLength={LIMITS.title[1]}
            placeholder={TITLE_HINT[tag ?? "none"]}
            className="w-full bg-transparent text-[15px] text-neutral-50 outline-none placeholder:text-neutral-400"
          />
        </label>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: [0.25, 0.46, 0.45, 0.94] }}
              className="grid gap-4 px-3 pt-1 pb-3"
            >
              <TagPicker value={tag} onChange={setTag} />
              {alike.length > 0 && (
                <div className="rounded-md border border-border bg-background p-3">
                  <p className="text-[13px] text-neutral-400">Already asked? Vote for it instead:</p>
                  <ul className="mt-2 grid gap-1">
                    {alike.map((p) => (
                      <li key={p.id}>
                        <a href={`/posts/${p.id}`} onClick={navigate(`/posts/${p.id}`)} className="flex items-center gap-2 rounded text-[14px] text-neutral-200 hover:text-neutral-50 hover:underline focus-visible:outline-2 focus-visible:outline-focus">
                          <span className="inline-flex w-10 shrink-0 items-center gap-0.5 tabular-nums text-neutral-400">
                            <ChevronUp size={13} aria-hidden />
                            {p.votes}
                          </span>
                          <span className="truncate">{p.title}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="grid gap-1.5">
                <span className="text-[13px] font-medium text-neutral-300">Description</span>
                <MarkdownEditor
                  value={body}
                  onChange={setBody}
                  label="Description"
                  placeholder={tag ? BODY_HINT[tag] : "Explain it fully: the more we know, the better."}
                  rows={5}
                  maxLength={LIMITS.body}
                  disabled={busy}
                  onSubmit={() => void submit()}
                  onImages={attach}
                />
              </div>
              <FilePicker files={files} onChange={setFiles} disabled={busy} />
              {needsCheck && siteKey && <Turnstile key={attempt} siteKey={siteKey} onToken={setToken} />}
              {needsCheck && !siteKey && <p className="text-[13px] text-neutral-400">Posting is switched off for a moment. Try again later.</p>}
              <div className="-mx-3 flex flex-wrap items-center gap-3 border-t border-border px-3 pt-3">
                <PostingAs name={name} admin={admin} />
                <div className="ml-auto flex gap-2">
                  <Button type="button" variant="ghost" size="sm" className={SQUARE} onClick={reset}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" className={SQUARE} disabled={short || !tag || busy || (needsCheck && !token)}>
                    {busy ? "Posting…" : "Post"}
                  </Button>
                </div>
              </div>
              {(!tag || (short && title.length > 0)) && (
                <p className="-mt-1 text-[13px] text-neutral-400">{!tag ? "Pick what kind of post this is before you post." : "Keep going: add a few more words to the title."}</p>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </form>
    </DropZone>
  );
}
