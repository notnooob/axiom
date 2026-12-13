// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Live pieces a release's notes can hold, beside its markdown:
 *
 *   [Lessons](#addon:lessons)   an inline link to the store's listing, with a
 *                               preview card on hover (AddonLink, below)
 *   :::keys Ctrl+Shift+K        the keys as keycaps
 *   :::release v0.3.0           a chip that turns to that release's notes
 *   :::file src/main.tsx        a file in the repo on main, opened on GitHub
 *   :::board 12                 "Asked for on the board", opening that post on the
 *                               feedback board (under the note it answers)
 *
 * A `:::type` line draws nothing when it names something Axiom hasn't got, as a
 * citation that points at nothing does.
 *
 * Pictures (`Pictures`, below) are the notes' `![alt](src "caption")` lines: a
 * release's hero, a figure, a gallery or a feature card's picture, each opening
 * full size on a click (beUI's image viewer, with arrows across a gallery).
 */
import { ChevronRight, ExternalLink, FileCode2, Maximize2, MessageSquarePlus, Sparkles } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { ImageViewer, ImageViewerContent, ImageViewerThumbnail } from "@/components/motion/morphing-lightbox";
import { Tooltip } from "@/components/motion/tooltip";
import { cn } from "@/lib/utils";
import { cue } from "../sound";
import { ADDONS } from "../addons/registry";
import { AddonIcon } from "../addons/addon-icon";
import { PTT } from "../state/ptt";
import { SOURCE_URL, type Picture } from "./changelog";
import { FEEDBACK_URL } from "./footer";

/** `#addon:<id>`, which a release's markdown links to (see the file comment). */
const ADDON = /^#addon:(.+)$/;

/**
 * An add-on's name as a link: the theme's underline, the header's hover wash,
 * and a preview on hover — its icon, name, author and what it does — which is
 * itself a button, so either the name or the preview opens the store's listing.
 */
export function AddonLink({ href, onOpen, children }: { href: string; onOpen: (id: string) => void; children: ReactNode }) {
  const id = ADDON.exec(href)?.[1];
  const a = id ? ADDONS.find((x) => x.id === id) : undefined;
  if (!a) return <>{children}</>;
  return (
    <Tooltip
      side="top"
      align="start"
      sideOffset={8}
      className="rounded-2xl border-white/12 bg-[#181818] px-3 py-2.5 shadow-[0_12px_32px_-12px_rgb(0_0_0/0.75)]"
      content={
        <button
          type="button"
          onClick={() => onOpen(a.id)}
          data-cuelume-navigate
          className="block w-60 cursor-pointer text-left active:opacity-80 disabled:opacity-50 disabled:pointer-events-none"
        >
          <span className="flex items-center gap-2.5">
            <AddonIcon id={a.id} size={32} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold text-foreground">{a.name}</span>
              <span className="block truncate text-[12px] text-neutral-500">by {a.author}</span>
            </span>
            <ChevronRight size={14} aria-hidden className="shrink-0 text-neutral-500" />
          </span>
          <span className="mt-2 block text-[12px] leading-relaxed whitespace-normal text-neutral-400">{a.tagline}</span>
        </button>
      }
    >
      <a
        href={href}
        onClick={(e) => {
          e.preventDefault();
          onOpen(a.id);
        }}
        data-cuelume-navigate
        className="-mx-1 rounded-md px-1 py-0.5 underline-offset-2 transition-colors hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:opacity-80 aria-disabled:opacity-50 aria-disabled:pointer-events-none"
      >
        {children}
      </a>
    </Tooltip>
  );
}

export function Embed({
  type,
  arg,
  onShow,
}: {
  type: string;
  arg: string;
  /** Turn to this release's notes; without it the line is plain, as in the update notice. */
  onShow?: (version: string) => void;
}) {
  if (type === "keys") {
    const caps = arg.split(/[+\s]+/).filter(Boolean);
    if (!caps.length) return null;
    return (
      <p className="my-3 flex flex-wrap items-center gap-1">
        {caps.map((cap, i) => (
          <kbd
            key={i}
            className="rounded-md border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-sans text-[12px] font-medium text-neutral-200 shadow-[inset_0_-1px_0_rgba(255,255,255,0.08)]"
          >
            {cap}
          </kbd>
        ))}
      </p>
    );
  }

  if (type === "release") {
    if (!arg) return null;
    const pill = "my-2 inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-neutral-300";
    const label = (
      <>
        <Sparkles size={12} aria-hidden /> What changed in {arg}
      </>
    );
    // Nowhere to go in the update notice, which shows one release.
    if (!onShow) return <span className={pill}>{label}</span>;
    return (
      <button
        type="button"
        onClick={() => onShow(arg)}
        data-cuelume-navigate
        className={`${pill} cursor-pointer transition-colors hover:bg-white/[0.09] hover:text-foreground active:opacity-80 disabled:opacity-50 disabled:pointer-events-none`}
      >
        {label}
      </button>
    );
  }

  if (type === "file") {
    if (!arg) return null;
    return (
      <a
        href={SOURCE_URL + arg}
        target="_blank"
        rel="noreferrer"
        data-cuelume-navigate
        className="my-2 inline-flex max-w-full items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 font-mono text-[12px] text-neutral-400 transition-colors hover:bg-white/[0.08] hover:text-neutral-200 active:opacity-80 aria-disabled:opacity-50 aria-disabled:pointer-events-none motion-reduce:transition-none"
      >
        <FileCode2 size={13} aria-hidden className="shrink-0" />
        <span className="truncate">{arg}</span>
        <ExternalLink size={11} aria-hidden className="shrink-0" />
      </a>
    );
  }

  if (type === "board") {
    const id = /^#?(\d+)$/.exec(arg)?.[1];
    if (!id) return null;
    // self-start: a card lays its embeds out in a column, which would stretch it.
    const pill = "my-2 inline-flex self-start items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-neutral-300";
    const label = (
      <>
        <MessageSquarePlus size={12} aria-hidden /> Asked for on the board
      </>
    );
    // Press-to-Test hides the board (screen/footer.tsx), so the note only says so.
    if (PTT) return <span className={pill}>{label}</span>;
    return (
      <a
        href={`${FEEDBACK_URL}/posts/${id}`}
        target="_blank"
        rel="noopener"
        data-cuelume-navigate
        className={`${pill} transition-colors hover:bg-white/[0.09] hover:text-foreground active:opacity-80 aria-disabled:opacity-50 aria-disabled:pointer-events-none motion-reduce:transition-none`}
      >
        {label}
        <ExternalLink size={11} aria-hidden />
        <span className="sr-only"> (post {id}, opens in a new tab)</span>
      </a>
    );
  }

  return null;
}

/** Each picture's size once it has loaded (the viewer needs it to morph), or null until then. */
function useSizes(srcs: string[]): ({ w: number; h: number } | null)[] {
  const key = srcs.join("\n");
  const [sizes, setSizes] = useState<Record<string, { w: number; h: number }>>({});
  useEffect(() => {
    const imgs = srcs.map((src) => {
      const img = new Image();
      img.onload = () => setSizes((s) => (s[src] ? s : { ...s, [src]: { w: img.naturalWidth, h: img.naturalHeight } }));
      img.src = src;
      return img;
    });
    return () => imgs.forEach((img) => (img.onload = null));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the sources, by value
  }, [key]);
  return srcs.map((src) => sizes[src] ?? null);
}

/** The corner chip that says a picture opens larger, shown as the pointer or focus reaches it. */
function Enlarge({ more, small }: { more?: number; small?: boolean }) {
  // A count of the pictures past the last one shown is always up, so none goes unseen.
  if (more)
    return (
      <span aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center bg-black/65 text-[13px] font-semibold tabular-nums text-neutral-100">
        +{more}
      </span>
    );
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md border border-white/12 bg-black/75 px-1.5 py-1 text-[12px] font-medium text-neutral-200 opacity-0 transition-opacity duration-150 group-hover/pic:opacity-100 group-focus-visible/pic:opacity-100 motion-reduce:transition-none"
    >
      <Maximize2 size={11} />
      {!small && "Enlarge"}
    </span>
  );
}

/**
 * Pictures from the notes, each opening full size on a click.
 *
 *   hero     a release's picture, whole at its own shape (it's a grid of tiles: cropping hides some)
 *   figure   one picture across the column, its caption under it
 *   gallery  several in a grid of even tiles, the viewer's arrows going through them all
 *   media    a feature card's: the first across the card's top, cropped to a band, and the
 *            rest in a row of small ones under it (the fifth on counts any beyond it)
 *
 * Until a picture has loaded it's a plain image (the viewer needs its size); one that fails stays one.
 */
export function Pictures({ id, items, variant, label = "Picture" }: { id: string; items: Picture[]; variant: "hero" | "figure" | "gallery" | "media"; label?: string }) {
  const sizes = useSizes(items.map((p) => p.src));
  if (!items.length) return null;
  const ready = sizes.every(Boolean);
  const images = items.map((p, i) => ({ id: `${id}-${i}`, src: p.src, alt: p.alt, caption: p.caption ?? p.alt, width: sizes[i]?.w ?? 1, height: sizes[i]?.h ?? 1 }));
  const frame = "group/pic relative block w-full cursor-zoom-in overflow-hidden bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 focus-visible:ring-offset-0";
  const crop = variant === "gallery" || variant === "media";
  const shape = variant === "media" ? "aspect-[16/9]" : variant === "gallery" ? "aspect-[4/3]" : "";
  const STRIP = 5;
  const imgClass = crop ? "h-full w-full object-cover object-top" : "block h-auto w-full";

  const thumb = (i: number, className: string, more?: number, small?: boolean) =>
    ready ? (
      <ImageViewerThumbnail key={i} imageId={images[i]!.id} onClick={() => cue("open")} className={cn(frame, shape, className)} imageClassName={imgClass}>
        <Enlarge {...(more ? { more } : {})} {...(small ? { small } : {})} />
      </ImageViewerThumbnail>
    ) : (
      <div key={i} className={cn("overflow-hidden bg-white/[0.03]", shape, className)}>
        <img src={items[i]!.src} alt={items[i]!.alt} loading="lazy" className={imgClass} />
      </div>
    );

  const caption = (p: Picture) => (p.caption ? <figcaption className="mt-2 text-[12px] leading-snug text-neutral-500">{p.caption}</figcaption> : null);

  const body =
    variant === "hero" ? (
      thumb(0, "rounded-xl")
    ) : variant === "media" ? (
      <div className="border-b border-border">
        {thumb(0, "max-h-72 rounded-none")}
        {items.length > 1 && (
          <div className="grid gap-px border-t border-border bg-border" style={{ gridTemplateColumns: `repeat(${Math.min(items.length - 1, STRIP)}, minmax(0, 1fr))` }}>
            {items.slice(1, STRIP + 1).map((_, j) => thumb(j + 1, "aspect-[16/10] rounded-none", j === STRIP - 1 ? items.length - 1 - STRIP : undefined, true))}
          </div>
        )}
      </div>
    ) : variant === "figure" ? (
      <figure className="my-4">
        {thumb(0, "rounded-lg border border-border")}
        {caption(items[0]!)}
      </figure>
    ) : (
      <div className={cn("my-4 grid gap-3", items.length === 2 || items.length === 4 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3")}>
        {items.map((p, i) => (
          <figure key={i} className="min-w-0">
            {thumb(i, "rounded-lg border border-border")}
            {caption(p)}
          </figure>
        ))}
      </div>
    );

  if (!ready) return body;
  return (
    <ImageViewer images={images} label={label} onValueChange={(open) => (open ? undefined : cue("close"))}>
      {body}
      <ImageViewerContent />
    </ImageViewer>
  );
}
