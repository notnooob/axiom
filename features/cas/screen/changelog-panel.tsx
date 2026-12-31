// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What's new: the changelog (CHANGELOG.md) in a modal, opened from the version
 * beside Axiom's name or by itself once after an update.
 *
 * Down the left is a timeline of every release, newest first, so an earlier one
 * is one click away; a phone gets the same list as a row of chips instead. The
 * notice that opens by itself after an update (`single`) shows that release
 * alone: nothing to browse to, since only the one it updated to is news.
 *
 * A release reads like a page of a magazine: its hero picture, a masthead (the
 * day it shipped, the version, the welcome, how many changes), a contents list
 * of its sections, then each section drawn for what it holds: features as
 * cards (with their pictures across the top), Fixed as a checklist, Good to
 * know as a callout, Under the hood folded away. Once the contents list has
 * scrolled away a slim bar takes its place, marking the section in view. Every
 * picture opens full size on a click (`Pictures` in `changelog-embeds.tsx`).
 *
 * The copy comes from the release branch when the modal opens (so a release's notes are right
 * without a new build) and from the copy this build shipped with until then,
 * which is also what opens offline. "Uncommitted" never reaches the screen.
 */
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Calculator, Check, ChevronDown, ChevronLeft, ChevronRight, Code2, ExternalLink, Info, ListPlus, Minus, Palette, Plus, Puzzle, Share2, ShieldCheck, Sparkles, Usb, Wand2, Wrench, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import * as React from "react";
import { AnimatedBadge } from "@/components/motion/animated-badge";
import { Button } from "@/components/motion/button/base";
import { CenterMorphModal, CenterMorphModalContent } from "@/components/motion/center-morph-modal";
import { Checkbox } from "@/components/motion/checkbox";
import { EASE_OUT } from "@/lib/ease";
import { PresenceGate } from "@/lib/presence-gate";
import { cn } from "@/lib/utils";
import { cue } from "../sound";
import { PTT } from "../state/ptt";
import { APP_VERSION, CHANGELOG_URL, blocks, bundledDraft, bundledReleases, cardsOf, changesIn, dateOf, parseChangelog, releaseOf, type Block, type Card, type Release } from "./changelog";
import { AddonLink, Embed, Pictures } from "./changelog-embeds";
import { ADDONS } from "../addons/registry";
import { AddonIcon } from "../addons/addon-icon";

// The reply renderer (Streamdown, KaTeX, shiki) is heavy: it arrives when the
// modal first opens, and until then a release shows as plain text.
const loadMarkdown = () => import("@/components/markdown");
const LazyMarkdown = React.lazy(() => loadMarkdown().then((m) => ({ default: m.Markdown })));
function Markdown(props: React.ComponentProps<typeof LazyMarkdown>) {
  return (
    <React.Suspense fallback={<p className={cn("whitespace-pre-wrap", props.className)}>{props.children}</p>}>
      <LazyMarkdown {...props} />
    </React.Suspense>
  );
}

/**
 * A section's icon and tint, from its heading: the technical kinds (Added, Changed, Fixed, …) in
 * their own colours, and a release's own headings ("Your handheld, on a cable") in Axiom's blue.
 */
const FEATURE = "bg-sky-500/10 text-sky-300";
const KINDS: [RegExp, LucideIcon, string][] = [
  [/^added/i, Plus, "bg-emerald-500/10 text-emerald-400"],
  [/closer|calculator/i, Calculator, FEATURE],
  [/handheld|cable/i, Usb, FEATURE],
  [/share|save/i, Share2, FEATURE],
  [/add-?on/i, Puzzle, FEATURE],
  [/make it yours|theme/i, Palette, FEATURE],
  [/^(changed|improved)/i, Wand2, "bg-sky-500/10 text-sky-400"],
  [/^fixed/i, Wrench, "bg-amber-500/10 text-amber-400"],
  [/^(removed|deprecated)/i, Minus, "bg-rose-500/10 text-rose-400"],
  [/^security/i, ShieldCheck, "bg-violet-500/10 text-violet-400"],
  [/^(under the hood|internals)/i, Code2, "bg-white/[0.06] text-neutral-300"],
  [/^(also|more)/i, ListPlus, "bg-white/[0.06] text-neutral-300"],
  [/^(good to know|notes)/i, Info, "bg-white/[0.06] text-neutral-300"],
];
const kindOf = (title: string) => KINDS.find(([re]) => re.test(title)) ?? [null, Sparkles, FEATURE];
const HOOD = /^(under the hood|internals)/i;
const FIXED = /^fixed/i;
const NOTICE = /^(good to know|notes)/i;

/** The day a release shipped, as a person writes it; a draft or N/A hasn't. */
function when(r: Release, short = false): string {
  if (r.draft) return "Not released yet";
  if (!r.date || /^n\/?a$/i.test(r.date)) return "Unreleased";
  return dateOf(r.date, short);
}

const NOTES =
  "text-[13px] leading-relaxed text-neutral-300 [&_p]:my-0 [&_p+p]:mt-2.5 [&_ul]:my-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1 [&_li]:marker:text-neutral-600 [&_strong]:font-semibold [&_strong]:text-neutral-100 [&_code]:rounded [&_code]:bg-white/[0.07] [&_code]:px-1 [&_code]:py-px [&_code]:text-[0.92em] [&_a]:text-sky-300 [&_a]:underline [&_a]:decoration-sky-300/40 [&_a]:underline-offset-2 hover:[&_a]:decoration-sky-300 [&_blockquote]:my-4 [&_blockquote]:border-l-2 [&_blockquote]:border-white/15 [&_blockquote]:pl-3 [&_blockquote]:text-neutral-400 [&_h4]:mt-4 [&_h4]:text-[12px] [&_h4]:font-semibold [&_h4]:text-neutral-200 [&_img]:rounded-lg [&_img]:border [&_img]:border-white/10 [&_hr]:my-4 [&_hr]:border-white/10";
/** A release's welcome: the first thing read, so a step larger than the notes and kept to a readable measure. */
const LEDE = "max-w-[65ch] text-[15px] leading-relaxed text-neutral-300 [&_p]:my-0 [&_p+p]:mt-3 [&_strong]:font-semibold [&_strong]:text-neutral-100 [&_a]:text-sky-300 [&_a]:underline [&_a]:decoration-sky-300/40 [&_a]:underline-offset-2";
/** A release's markdown sits on a narrow column: a table fills it evenly and its cells wrap (Streamdown's own cells never do). */
const WIDE = `${NOTES} [&_table]:w-full [&_table]:table-fixed [&_table]:text-[12px] sm:[&_table]:text-[12px] [&_table_th]:whitespace-normal [&_table_td]:whitespace-normal [&_table_th]:px-2 [&_table_td]:px-2 [&_table_th]:[overflow-wrap:anywhere] [&_table_td]:[overflow-wrap:anywhere]`;
/** Small caps over a heading: the masthead's date, the contents list's title. */
const EYEBROW = "text-[11px] font-medium tracking-[0.08em] text-neutral-500 uppercase";
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 disabled:pointer-events-none disabled:opacity-50";

type Links = { onShow?: (version: string) => void; onAddon?: (id: string) => void };
const linksOf = ({ onShow, onAddon }: Links): Links => ({ ...(onShow ? { onShow } : {}), ...(onAddon ? { onAddon } : {}) });

/**
 * A release's body in order: its markdown, its `- [x]` task lines (beUI's
 * checkbox, read-only because the notes are a record, not a to-do list), its
 * `:::type` embeds and its pictures (a figure, or a gallery for several).
 */
function Body({ md, className, id, onShow, onAddon }: { md: string; className: string; id: string } & Links) {
  // `[Lessons](#addon:lessons)` is the add-on link; every other link stays as it is.
  const addonLinks = onAddon
    ? (href: string, children: React.ReactNode) => (href.startsWith("#addon:") ? <AddonLink href={href} onOpen={onAddon}>{children}</AddonLink> : undefined)
    : undefined;
  const bs = blocks(md);
  return bs.map((b, i) => {
    if (b.kind === "task") return <Checkbox key={i} checked={b.done} onCheckedChange={() => undefined} disabled label={b.text} className="my-1.5" />;
    // An embed or a picture under a list line belongs to it, so it sits where the item's text does.
    const under = afterList(bs[i - 1]) ? "pl-5" : undefined;
    if (b.kind === "pictures")
      return (
        <div key={i} className={under}>
          <Pictures id={`${id}-${i}`} items={b.items} variant={b.items.length > 1 ? "gallery" : "figure"} />
        </div>
      );
    if (b.kind === "embed")
      return (
        <div key={i} className={under}>
          <Embed type={b.type} arg={b.arg} {...(onShow ? { onShow } : {})} />
        </div>
      );
    return (
      <Markdown key={i} className={cn(className, bs[i - 1]?.kind === "task" && "mt-4")} {...(addonLinks ? { renderLink: addonLinks } : {})}>
        {b.text}
      </Markdown>
    );
  });
}

/** Whether a block ends on a list line: an embed after it belongs to that item. */
function afterList(block: Block | undefined): boolean {
  if (!block || block.kind !== "md") return false;
  const last = block.text.trimEnd().split("\n").pop() ?? "";
  return /^\s*(?:[-*+]|\d+[.)])\s/.test(last);
}

export function ChangelogPanel({
  open,
  onOpenChange,
  /** The release to open on: the running version's, or the newest. */
  at = APP_VERSION,
  /** An add-on embed's card opens its listing in Add-ons. */
  onOpenAddon,
  /** The notice after an update: that release alone, with nothing to flick through. */
  single = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  at?: string;
  onOpenAddon?: (id: string) => void;
  single?: boolean;
}) {
  const [releases, setReleases] = useState(bundledReleases);
  const [picked, setPicked] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const contents = useRef<HTMLElement>(null);
  const sections = useRef<(HTMLElement | null)[]>([]);
  /** The slim bar is up (the contents list has scrolled away), and the section in view under it. */
  const [bar, setBar] = useState(false);
  const [inView, setInView] = useState(0);
  const barRow = useRef<HTMLDivElement>(null);
  /** The keyboard is in the bar: it stays up until that moves on, or the focus would go with it. */
  const barHeld = () => Boolean(barRow.current?.querySelector(":focus-visible"));
  const reduce = useReducedMotionConfig();

  // The release branch's copy, when the modal is asked for: a release writes its notes as it
  // ships, so they're right without waiting for a new build. Press-to-Test
  // reads nothing from the network; this build's copy is enough there. Nor does a dev build:
  // its working tree's CHANGELOG.md is newer, and its pictures are read from the working tree,
  // where the release branch's paths may no longer be.
  useEffect(() => {
    if (!open || PTT || import.meta.env.DEV) return;
    let live = true;
    fetch(CHANGELOG_URL, { cache: "no-store" })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((md) => {
        const next = parseChangelog(md);
        if (live && next.length) setReleases(next);
      })
      .catch(() => undefined); // Offline, or the release branch has no changelog yet: this build's copy stands.
    return () => {
      live = false;
    };
  }, [open]);

  // Each open starts again on the version this build is on.
  useEffect(() => {
    if (open) setPicked(null);
  }, [open]);

  // A cue stacks on the one that opened the modal: the unfold's open, then the
  // release landing, so the pair reads as one gesture with an arrival.
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => cue("ready", { emphasis: "subtle", volume: 0.5 }), 420);
    return () => clearTimeout(t);
  }, [open]);

  // A dev build opens on the next release's notes, so CHANGELOG.md reads as it's
  // written; a release build never has them at all.
  const all = import.meta.env.DEV && bundledDraft ? [bundledDraft, ...releases] : releases;
  const start = import.meta.env.DEV && bundledDraft ? bundledDraft.version : at;

  const release = picked ? releaseOf(all, picked) : releaseOf(all, start);
  const index = release ? all.indexOf(release) : 0;
  const parts = release?.sections ?? [];

  useEffect(() => {
    if (release) scroller.current?.scrollTo({ top: 0 });
    setBar(false);
    setInView(0);
    // Only a change of release scrolls: the release branch's copy may replace the build's
    // while the same release is being read.
  }, [release?.version]);

  // Where the reader is: the bar comes up once the contents list's foot has gone under the top
  // edge, and marks the last section whose heading has reached the bar.
  const onScroll = () => {
    const box = scroller.current;
    if (!box) return;
    const top = box.getBoundingClientRect().top;
    const list = contents.current?.getBoundingClientRect();
    setBar(Boolean(list && list.bottom < top) || barHeld());
    let at = 0;
    sections.current.forEach((el, i) => {
      if (el && i < parts.length && el.getBoundingClientRect().top - top < 96) at = i;
    });
    // The last section may be too short to reach the bar: at the very end, it's the one being read.
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 4) at = parts.length - 1;
    setInView(at);
  };
  // The bar's row scrolls sideways on a long release: keep the marked section in it.
  useEffect(() => {
    const row = barRow.current;
    const here = row?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!row || !here) return;
    const left = here.offsetLeft; // The row is the pill's offset parent.
    if (left < row.scrollLeft) row.scrollTo({ left: left - 8, behavior: reduce ? "auto" : "smooth" });
    else if (left + here.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollTo({ left: left + here.offsetWidth - row.clientWidth + 8, behavior: reduce ? "auto" : "smooth" });
  }, [inView, bar, reduce]);
  const goTo = (i: number) => sections.current[i]?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });

  const show = (next: Release | undefined) => {
    if (!next || next.version === release?.version) return;
    setPicked(next.version);
  };
  const step = (by: 1 | -1) => show(all[index + by]);
  const jump = (version: string) => show(all.find((r) => r.version === version));
  const links = linksOf({ ...(single ? {} : { onShow: jump }), ...(onOpenAddon ? { onAddon: onOpenAddon } : {}) });
  const older = all[index + 1];
  const newer = all[index - 1];
  const changes = release ? changesIn(release) : 0;

  return (
    <CenterMorphModal
      open={open}
      onOpenChange={(o) => {
        if (!o) cue("close");
        onOpenChange(o);
      }}
    >
      <CenterMorphModalContent
        ariaLabel="What's new in Axiom"
        showCloseButton
        // A title bar (the notice's, or a phone's row of chips) is thin, so the close button is too, seated in
        // it rather than over its edge; on a desktop the rail has none, and the button keeps its corner.
        closeClassName={single ? "top-1 right-3 h-7 w-7" : "top-2 right-3 h-7 w-7 md:top-4 md:right-4 md:h-8 md:w-8"}
        className="dark max-w-5xl font-sans text-foreground"
      >
        <div className="flex h-[min(52rem,calc(100dvh-3rem))] flex-col md:flex-row">
          {/* Every release, newest first, on a timeline: the flick through earlier ones. */}
          <nav aria-label="Releases" className={cn("w-56 shrink-0 flex-col border-r border-border bg-white/[0.015]", single ? "hidden" : "hidden md:flex")}>
            <p className="flex items-center gap-2 px-5 pt-5 pb-4 text-[15px] font-semibold tracking-[-0.011em]">
              <span className="grid size-7 place-items-center rounded-lg bg-focus/15 text-focus">
                <Sparkles size={15} aria-hidden />
              </span>
              What's new
            </p>
            {/* pt-1: the list scrolls, so it clips; a focused release's ring sits 2px outside its button. */}
            <ol className="relative min-h-0 flex-1 overflow-y-auto px-3 pt-1 pb-3">
              {all.map((r, i) => {
                const current = r.version === release?.version;
                return (
                  <li key={r.version} className="relative">
                    {/* The thread between releases: from this dot down to the next. */}
                    {i < all.length - 1 && <span aria-hidden className="absolute top-[1.375rem] bottom-[-0.875rem] left-[1.0625rem] w-px bg-white/10" />}
                    <button
                      type="button"
                      data-cuelume-select
                      aria-current={current ? "true" : undefined}
                      onClick={() => show(r)}
                      className={cn(
                        "group/release relative grid w-full grid-cols-[1.25rem_1fr] gap-x-2.5 rounded-lg px-2 py-2 text-left transition-colors duration-150 motion-reduce:transition-none",
                        current ? "bg-white/[0.06]" : "hover:bg-white/[0.03]",
                        FOCUS,
                        "active:opacity-80",
                      )}
                    >
                      <span aria-hidden className="grid h-5 place-items-center">
                        <span
                          className={cn(
                            "size-2.5 rounded-full border transition-colors duration-150 motion-reduce:transition-none",
                            current ? "border-focus bg-focus ring-4 ring-focus/15" : r.draft ? "border-dashed border-amber-400/70 bg-transparent" : "border-white/25 bg-background group-hover/release:border-white/45",
                          )}
                        />
                      </span>
                      <span className="min-w-0">
                        <span className={cn("flex items-center gap-1.5 text-sm font-medium tabular-nums", current ? "text-foreground" : "text-neutral-300 group-hover/release:text-foreground")}>
                          {r.version}
                          {r.version === APP_VERSION && <span className="size-1.5 rounded-full bg-emerald-400" title="You're on this" />}
                        </span>
                        <span className="block text-[12px] tabular-nums text-neutral-500">
                          {r.draft ? "Draft · dev only" : when(r, true)}
                        </span>
                        {current && (
                          <span className="mt-1 block text-[12px] tabular-nums text-neutral-400">
                            {changesIn(r)} changes · {r.sections.length} sections
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <a
              href="https://github.com/notnooob/axiom/blob/release/CHANGELOG.md"
              target="_blank"
              rel="noreferrer"
              data-cuelume-navigate
              className={cn("mx-3 mb-3 flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs text-neutral-500 transition-colors hover:bg-white/[0.04] hover:text-neutral-300 active:opacity-80 motion-reduce:transition-none", FOCUS)}
            >
              Every release on GitHub <ExternalLink size={12} aria-hidden />
            </a>
          </nav>

          {/* min-h-0: on a phone the column stacks, and without it the notes grow past the modal instead of scrolling. */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {/* A phone has no room for the rail: the same list as a row of chips. The update notice keeps the title and no list. */}
            <div className={cn("flex items-center gap-2 border-b border-border p-2 pr-14", !single && "md:hidden")}>
              <p className="flex shrink-0 items-center gap-1.5 pl-1 text-sm font-semibold">
                <Sparkles size={15} aria-hidden className="text-focus" /> What's new
              </p>
              {!single && (
                <div className="flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {all.map((r) => (
                    <button
                      key={r.version}
                      type="button"
                      data-cuelume-select
                      aria-current={r.version === release?.version ? "true" : undefined}
                      onClick={() => show(r)}
                      className={cn(
                        "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap tabular-nums transition-colors",
                        r.version === release?.version ? "bg-white/[0.1] text-foreground" : "text-neutral-400 hover:bg-white/[0.05]",
                        FOCUS,
                        "active:opacity-80",
                      )}
                    >
                      {r.version}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div ref={scroller} onScroll={onScroll} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {/* The slim bar: the version and the section in view, once the contents list is out of sight. */}
              {release && parts.length > 2 && (
                <div className="sticky top-0 z-10 h-0">
                  <AnimatePresence>
                    {bar && (
                      <PresenceGate>
                        {({ gate }) => (
                          <motion.nav
                            {...gate}
                            onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onScroll()}
                            aria-label="Jump to a section"
                            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
                            transition={{ duration: 0.14, ease: EASE_OUT }}
                            className={cn("flex items-center gap-3 border-b border-border bg-background py-2 pl-6", single ? "pr-6" : "pr-6 md:pr-16")}
                          >
                            <span className="shrink-0 text-[13px] font-semibold tabular-nums">{release.version}</span>
                            <span aria-hidden className="h-4 w-px shrink-0 bg-border" />
                            <div ref={barRow} className="relative flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                              {parts.map((section, i) => {
                                const [, Icon] = kindOf(section.title);
                                const here = i === inView;
                                return (
                                  <button
                                    key={section.title}
                                    type="button"
                                    data-cuelume-navigate
                                    aria-current={here ? "location" : undefined}
                                    onClick={() => goTo(i)}
                                    className={cn(
                                      "relative inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-medium whitespace-nowrap transition-colors duration-150 motion-reduce:transition-none",
                                      here ? "text-foreground" : "text-neutral-500 hover:text-neutral-200",
                                      FOCUS,
                                      "active:opacity-80",
                                    )}
                                  >
                                    {here && <motion.span layoutId="changelog-here" transition={reduce ? { duration: 0 } : { type: "spring", mass: 0.8, stiffness: 320, damping: 28 }} className="absolute inset-0 rounded-md bg-white/[0.08]" />}
                                    <Icon size={12} aria-hidden className="relative" />
                                    <span className="relative">{section.title}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </motion.nav>
                        )}
                      </PresenceGate>
                    )}
                  </AnimatePresence>
                </div>
              )}

              <AnimatePresence mode="wait" initial={false}>
                {release && (
                  <motion.article
                    key={release.version}
                    initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
                    transition={{ duration: reduce ? 0.12 : 0.24, ease: EASE_OUT }}
                  >
                    {release.hero && (
                      // Under a desktop's bare corner the hero starts below the close button, so it's never covered.
                      <div className={cn("px-6 pt-6", !single && "md:pt-16")}>
                        <Pictures key={release.version} id={`hero-${release.version}`} items={[{ src: release.hero.src, alt: release.hero.alt, caption: `What's new in ${release.version}` }]} variant="hero" label="Release picture" />
                      </div>
                    )}

                    {/* The masthead: when, which, and the welcome. */}
                    <header className={cn("px-6 pt-8", !release.hero && !single && "md:pt-16")}>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <p className={cn(EYEBROW, "tabular-nums")}>{release.draft ? "Draft · the next release" : `Released ${when(release)}`}</p>
                        {release.draft && (
                          <AnimatedBadge status="warning" size="sm">
                            Draft
                          </AnimatedBadge>
                        )}
                        {release.version === APP_VERSION && (
                          <AnimatedBadge status="success" size="sm">
                            You're on this
                          </AnimatedBadge>
                        )}
                      </div>
                      <h2 className="mt-2 text-[2.5rem] leading-none font-semibold tracking-[-0.045em] tabular-nums">{release.version}</h2>
                      {release.lede && (
                        <div className="mt-4">
                          <Body id={`${release.version}-lede`} md={release.lede} className={LEDE} {...links} />
                        </div>
                      )}
                      <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] tabular-nums text-neutral-500">
                        {changes > 0 && <span>{changes} changes</span>}
                        {changes > 0 && parts.length > 0 && <span aria-hidden className="size-[3px] rounded-full bg-neutral-600" />}
                        {parts.length > 0 && <span>{parts.length === 1 ? "1 section" : `${parts.length} sections`}</span>}
                        {release.url && (
                          <a
                            href={release.url}
                            target="_blank"
                            rel="noreferrer"
                            data-cuelume-navigate
                            className={cn("ml-auto inline-flex items-center gap-1 rounded-md font-medium text-neutral-400 transition-colors hover:text-neutral-200 active:opacity-80 motion-reduce:transition-none", FOCUS)}
                          >
                            Every change on GitHub <ExternalLink size={12} aria-hidden />
                          </a>
                        )}
                      </p>

                      {/* A long release's contents: its shape before the first scroll, and a jump to any part. */}
                      {parts.length > 2 && (
                        <nav ref={contents} aria-label="Sections" className="mt-6">
                          <p className={cn(EYEBROW, "mb-2")}>In this release</p>
                          <ul className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2">
                            {parts.map((section, i) => {
                              const [, Icon, tint] = kindOf(section.title);
                              const count = HOOD.test(section.title) ? 0 : section.body.split("\n").filter((l) => /^[-*+]\s/.test(l)).length;
                              return (
                                <li key={section.title} className={cn("flex bg-background", parts.length % 2 === 1 && i === parts.length - 1 && "sm:col-span-2")}>
                                  <button
                                    type="button"
                                    data-cuelume-navigate
                                    onClick={() => goTo(i)}
                                    className={cn("group/jump flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors duration-150 hover:bg-white/[0.03] active:opacity-80 motion-reduce:transition-none", FOCUS, "focus-visible:ring-inset")}
                                  >
                                    <span className={cn("grid size-7 shrink-0 place-items-center rounded-md", tint)}>
                                      <Icon size={14} aria-hidden />
                                    </span>
                                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-neutral-200 group-hover/jump:text-foreground">{section.title}</span>
                                    {count > 0 && <span className="text-[12px] tabular-nums text-neutral-500">{count}</span>}
                                    <ChevronRight size={14} aria-hidden className="shrink-0 text-neutral-600 transition-transform duration-150 group-hover/jump:translate-x-0.5 group-hover/jump:text-neutral-400 motion-reduce:transition-none" />
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </nav>
                      )}
                    </header>

                    <div className="px-6 pt-2 pb-12">
                      {parts.map((section, i) => (
                        <Section
                          key={section.title}
                          ref={(el) => {
                            sections.current[i] = el;
                          }}
                          id={`${release.version}-${i}`}
                          title={section.title}
                          body={section.body}
                          beat={i}
                          reduce={Boolean(reduce)}
                          {...links}
                        />
                      ))}
                    </div>
                  </motion.article>
                )}
              </AnimatePresence>
            </div>

            {/* Flick to the release either side of this one, named so it's clear where each goes. */}
            {!single && all.length > 0 && (
              <div className="flex items-center justify-between gap-2 border-t border-border p-2">
                <Button variant="ghost" size="sm" disabled={!older} onClick={() => step(1)} data-cuelume-navigate className="rounded-lg pl-2">
                  <ChevronLeft size={16} aria-hidden />
                  <span className="text-neutral-500">Older</span>
                  {older && <span className="tabular-nums">{older.version}</span>}
                </Button>
                <span className="text-[12px] tabular-nums text-neutral-500">
                  {index + 1} of {all.length}
                </span>
                <Button variant="ghost" size="sm" disabled={!newer} onClick={() => step(-1)} data-cuelume-navigate className="rounded-lg pr-2">
                  {newer && <span className="tabular-nums">{newer.version}</span>}
                  <span className="text-neutral-500">Newer</span>
                  <ChevronRight size={16} aria-hidden />
                </Button>
              </div>
            )}
          </div>
        </div>
      </CenterMorphModalContent>
    </CenterMorphModal>
  );
}

type SectionProps = { id: string; title: string; body: string; beat: number; reduce: boolean } & Links;

/**
 * One section of a release, drawn for what it holds: a list of features as cards (each lead a
 * title), Fixed as a checklist, Good to know as a callout, Under the hood folded away for whoever
 * wants it, and anything else as written. The section and its cards come in on their own beat as
 * a release opens.
 */
const Section = React.forwardRef<HTMLElement, SectionProps>(function Section({ id, title, body, beat, reduce, ...rest }, ref) {
  const [, Icon, tint] = kindOf(title);
  const links = linksOf(rest);
  const enter = {
    initial: reduce ? false : ({ opacity: 0, y: 8 } as const),
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.24, ease: EASE_OUT, delay: reduce ? 0 : Math.min(beat, 6) * 0.045 },
  };

  if (HOOD.test(title))
    return (
      <motion.section ref={ref} {...enter} className="mt-12 scroll-mt-14">
        <details className="group rounded-lg border border-border bg-white/[0.015]">
          <summary className={cn("flex cursor-pointer list-none items-center gap-3 rounded-lg px-4 py-3 text-[13px] font-semibold text-neutral-300 transition-colors hover:text-neutral-100 motion-reduce:transition-none [&::-webkit-details-marker]:hidden", FOCUS)}>
            <span className={cn("grid size-7 shrink-0 place-items-center rounded-md", tint)}>
              <Icon size={14} aria-hidden />
            </span>
            {title}
            <span className="font-normal text-neutral-500">for the curious</span>
            <ChevronDown size={15} aria-hidden className="ml-auto text-neutral-500 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <div className="border-t border-border px-4 py-3">
            <Body id={id} md={body} className={WIDE} {...links} />
          </div>
        </details>
      </motion.section>
    );

  const fixed = FIXED.test(title);
  const notice = NOTICE.test(title);
  const set = notice ? null : cardsOf(body);
  // Fixes read as a checklist whatever their shape; features are cards when most have a title.
  const cards = !fixed && set && set.cards.filter((c) => c.title).length * 2 >= set.cards.length ? set : null;
  const checklist = fixed && set && !set.cards.some((c) => c.pictures.length) ? set : null;
  const count = (cards ?? checklist)?.cards.length;

  return (
    <motion.section ref={ref} {...enter} className="mt-12 scroll-mt-14">
      <h3 className="mb-4 flex items-center gap-3 text-lg font-semibold tracking-[-0.015em] text-neutral-100">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", tint)}>
          <Icon size={16} aria-hidden />
        </span>
        <span className="min-w-0">{title}</span>
        {count ? <span className="text-[12px] font-medium tabular-nums text-neutral-500">{count}</span> : null}
        <span aria-hidden className="h-px min-w-6 flex-1 bg-border" />
      </h3>

      {cards ? (
        <>
          {cards.intro && (
            <div className="mb-4">
              <Body id={`${id}-intro`} md={cards.intro} className={cn(NOTES, "max-w-[65ch] text-[14px]")} {...links} />
            </div>
          )}
          <ul className="grid gap-3 sm:grid-cols-2">
            {cards.cards.map((card, i) => (
              <FeatureCard key={i} id={`${id}-${i}`} card={card} order={i} beat={beat} reduce={reduce} wide={wideAt(cards.cards, i)} {...links} />
            ))}
          </ul>
        </>
      ) : checklist ? (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border">
          {checklist.cards.map((card, i) => (
            <li key={i} className="flex gap-3 px-4 py-3">
              <span aria-hidden className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-amber-500/10 text-amber-400">
                <Check size={12} strokeWidth={2.5} />
              </span>
              <div className="min-w-0 flex-1">
                <Body id={`${id}-${i}`} md={card.title ? `**${card.title}.** ${card.body}` : card.body} className={NOTES} {...links} />
                {card.embeds.map((e, j) => (
                  <Embed key={j} type={e.type} arg={e.arg} {...(links.onShow ? { onShow: links.onShow } : {})} />
                ))}
              </div>
            </li>
          ))}
        </ul>
      ) : notice ? (
        <div className="rounded-lg border border-border bg-white/[0.02] px-4 py-3 [&_blockquote]:mb-0">
          <Body id={id} md={body} className={WIDE} {...links} />
        </div>
      ) : (
        <Body id={id} md={body} className={cn(WIDE, fixed && "[&_li]:marker:text-amber-400/70")} {...links} />
      )}
    </motion.section>
  );
});

/**
 * Which cards span both columns, so none is left alone at the end of a row: a card with a
 * picture takes the row for it, and of the rest an odd one out (the first of its run) does too.
 */
function wideAt(cards: Card[], i: number): boolean {
  if (cards[i]!.pictures.length) return true;
  // The run of picture-less cards this one is in, between two cards that span the row.
  let from = i;
  while (from > 0 && !cards[from - 1]!.pictures.length) from--;
  let to = i;
  while (to < cards.length - 1 && !cards[to + 1]!.pictures.length) to++;
  return i === from && (to - from + 1) % 2 === 1;
}

/** A feature as a card: its picture across the top, its title, what it does, and the keycaps or link that go with it. */
function FeatureCard({ id, card, order, beat, reduce, wide, ...rest }: { id: string; card: Card; order: number; beat: number; reduce: boolean; wide: boolean } & Links) {
  const links = linksOf(rest);
  // An add-on's card wears its store tile, so the section reads as the store does.
  const addonId = /\(#addon:([\w-]+)\)/.exec(card.title ?? "")?.[1];
  const addon = addonId ? ADDONS.find((a) => a.id === addonId) : undefined;
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: EASE_OUT, delay: reduce ? 0 : Math.min(beat, 6) * 0.045 + Math.min(order, 8) * 0.03 }}
      className={cn("flex flex-col overflow-hidden rounded-lg border border-border bg-white/[0.025] shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]", wide && "sm:col-span-2")}
    >
      {card.pictures.length > 0 && <Pictures id={`${id}-pic`} items={card.pictures} variant="media" label={card.title?.replace(/[*[\]]|\(#addon:[^)]+\)/g, "") || "Picture"} />}
      <div className="flex gap-3 p-4">
        {addon && <AddonIcon id={addon.id} size={36} />}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {card.title && <Body id={`${id}-t`} md={card.title} className={cn(NOTES, "text-[14px] font-semibold leading-snug text-neutral-100", wide && "text-[15px]")} {...links} />}
          <Body id={`${id}-b`} md={card.body} className={cn(NOTES, "text-neutral-400", wide && "max-w-[70ch]")} {...links} />
          {card.embeds.map((e, i) => (
            <Embed key={i} type={e.type} arg={e.arg} {...(links.onShow ? { onShow: links.onShow } : {})} />
          ))}
        </div>
      </div>
    </motion.li>
  );
}
