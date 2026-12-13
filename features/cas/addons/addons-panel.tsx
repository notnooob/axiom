// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Add-ons, laid out like an app store and built from beUI throughout:
 * shelves down the side (Discover, Installed, Liked and the categories), a
 * Featured spotlight (each add-on's banner whole, its name and button on a
 * strip under it, a tab per featured add-on), cards led by each add-on's key
 * (marks.ts) with a button that answers in place (Install fills with the
 * download's real progress and folds into a tick, then becomes Open; Remove
 * asks inside itself; Like pops), and a page for each add-on: its banner,
 * the facts a student weighs, its captioned screenshots, overview, features
 * (in its own colour) and permissions. Banners and screenshots are drawn by
 * scripts/make-banners.mjs and scripts/make-addon-shots.mjs on the same graph
 * paper. Every press sounds through cuelume, then its outcome (a toast's
 * success or error). Everything shown comes from addons/registry.ts. The
 * Packs tab is apart from the shelves: a switch, off until the student turns
 * it on and accepts a warning, which then downloads Packs and shows its own
 * view.
 */
import { useEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Bot,
  Calculator,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileText,
  Globe,
  Heart,
  Maximize2,
  PackageCheck,
  GalleryHorizontalEnd,
  PanelRight,
  Puzzle,
  Search,
  ShieldAlert,
  ShieldCheck,
  Usb,
  Blocks,
  type LucideIcon,
} from "lucide-react";
import { Alert, AlertContent, AlertDescription, AlertIcon, AlertTitle } from "@/components/motion/alert";
import { AnimatedBadge } from "@/components/motion/animated-badge";
import { Button } from "@/components/motion/button/base";
import { CARD_TARGET_CLASS, Card } from "@/components/motion/card";
import { CenterMorphModal, CenterMorphModalContent } from "@/components/motion/center-morph-modal";
import { Checkbox } from "@/components/motion/checkbox";
import { DeleteButton } from "@/components/motion/delete-button";
import { DownloadButton } from "@/components/motion/download-button";
import { ImageViewer, ImageViewerContent, ImageViewerGallery, ImageViewerThumbnail } from "@/components/motion/morphing-lightbox";
import { Input } from "@/components/motion/input";
import { Loader } from "@/components/motion/loader";
import { Switch } from "@/components/motion/switch";
import { LikeButton } from "@/components/motion/like-button";
import { NumberTicker } from "@/components/motion/number-ticker";
import { SharedLayoutBg } from "@/components/motion/shared-layout-bg";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { cn } from "@/lib/utils";
import { EASE_OUT } from "@/lib/ease";
import { cue } from "../sound";
import { AddonIcon } from "./addon-icon";
import { toast } from "../toast";
import type { AddonModule, Permission } from "./api";
import { hueOf } from "./marks";
import { ADDONS, bannerOf, CATEGORIES, install, likedAddons, offInTests, opensAs, PACKS, screenshotsOf, setLiked, uninstall, type AddonEntry, type Category } from "./registry";

type Shelf = "discover" | "installed" | "liked" | "packs" | Category;

/** How each permission reads on an add-on's page. */
const PERMISSIONS: Record<Permission, { title: string; icon: LucideIcon }> = {
  calculator: { title: "Uses the calculator", icon: Calculator },
  documents: { title: "Works with your documents", icon: FileText },
  panel: { title: "Side panel", icon: PanelRight },
  bar: { title: "A bar over the page", icon: GalleryHorizontalEnd },
  page: { title: "Full-page view", icon: Maximize2 },
  webmcp: { title: "Browser AI agents", icon: Bot },
  network: { title: "Uses the internet", icon: Globe },
  handheld: { title: "Talks to a calculator", icon: Usb },
  extend: { title: "Adds commands, keys and dialogs", icon: Blocks },
};

/** The overview's own little Markdown: **bold**, *italic* and `code`, nothing else. */
export function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/).map((t, i) => {
    if (/^\*\*[^*]+\*\*$/.test(t)) return <strong key={i} className="font-semibold text-foreground">{t.slice(2, -2)}</strong>;
    if (/^\*[^*]+\*$/.test(t)) return <em key={i}>{t.slice(1, -1)}</em>;
    if (/^`[^`]+`$/.test(t)) return <code key={i} className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground">{t.slice(1, -1)}</code>;
    return t;
  });
}

/** Each add-on's download size, from the build's precache.json (none in development). */
function useSizes(open: boolean) {
  const [sizes, setSizes] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!open || !import.meta.env.PROD) return;
    fetch("precache.json")
      .then((r) => r.json() as Promise<{ addons?: Record<string, { size: number }> }>)
      .then((m) => setSizes(Object.fromEntries(Object.entries(m.addons ?? {}).map(([id, a]) => [id, a.size]))))
      .catch(() => undefined);
  }, [open]);
  return sizes;
}

/** A size as a person reads it: bytes, KB or MB (an add-on is usually well under 1 MB). */
const sizeText = (bytes: number) =>
  bytes < 1000 ? `${bytes} B` : bytes < 1e6 ? `${(bytes / 1000).toFixed(bytes < 1e4 ? 1 : 0)} KB` : `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`;
const matches = (a: AddonEntry, q: string) =>
  [a.name, a.tagline, a.author, CATEGORIES[a.category].name, a.about, ...a.features.map((f) => `${f.title} ${f.body}`)].some((t) => t.toLowerCase().includes(q));

/** The add-on's colour deepened, under a Graphs page's grid: what its banner stands on (scripts/make-banners.mjs). */
const paper = (id: string) => ({
  backgroundColor: `color-mix(in oklab, ${hueOf(id)} 42%, #0c0d10)`,
  backgroundImage:
    "linear-gradient(rgb(255 255 255 / 0.09) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.09) 1px, transparent 1px), linear-gradient(rgb(255 255 255 / 0.05) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.05) 1px, transparent 1px)",
  backgroundSize: "90px 90px, 90px 90px, 18px 18px, 18px 18px",
});

/**
 * An add-on's banner, as art only (its name and button are drawn beside it,
 * never over it). Without a banner, its key on the same graph paper stands in.
 */
function BannerArt({ a, className }: { a: AddonEntry; className?: string }) {
  const src = bannerOf(a.id);
  if (src) return <img src={src} alt="" draggable={false} className={cn("size-full object-cover", className)} />;
  return (
    <div aria-hidden className={cn("grid size-full place-items-center", className)} style={paper(a.id)}>
      <AddonIcon id={a.id} size={96} className="drop-shadow-[0_18px_28px_rgb(0_0_0/0.45)]" />
    </div>
  );
}

/** A soft chip in the add-on's own colour, for a feature's icon. */
const chip = (id: string) => ({ backgroundColor: `color-mix(in oklab, ${hueOf(id)} 26%, transparent)`, color: `color-mix(in oklab, ${hueOf(id)} 40%, white)` });

type Shared = {
  installed: string[];
  onChange: (ids: string[]) => void;
  onOpen?: (id: string) => void;
  onShow: (id: string) => void;
  /** The add-on a link is waiting for: installing it closes the store and starts the link. */
  wanted?: string;
};

/**
 * Install, answering in place: the pill fills with the download's progress,
 * folds into a tick, and opens back out as Open. An installed add-on with
 * nothing to open just says so.
 */
function GetButton({ a, installed, onChange, onOpen, className, width = 108, listing, wanted }: Shared & { a: AddonEntry; className?: string; width?: number; listing?: boolean }) {
  const on = installed.includes(a.id);
  // In a list, an add-on not installed has no button: the card opens its page, which has Install.
  if (listing && !on) return null;
  if (on)
    return opensAs(a) && onOpen ? (
      <Button size="sm" variant="secondary" className={cn("h-10 rounded-full px-5 font-semibold", className)} onClick={() => onOpen(a.id)} aria-label={`Open ${a.name}`} data-cuelume-open>
        Open
      </Button>
    ) : (
      <AnimatedBadge status="success" size="md" className={className}>
        Installed
      </AnimatedBadge>
    );
  return (
    <DownloadButton
      width={width}
      className={className}
      aria-label={`Install ${a.name}`}
      labels={{ download: "Install", downloading: "Installing", downloaded: "Installed", progress: `${a.name} download` }}
      onDownload={async (report) => {
        cue("tap");
        try {
          const ids = await install(a.id, report);
          toast.success(`${a.name} is installed.`);
          // A link is waiting on this one: close the store now so the link starts.
          // Otherwise the pill folds into its tick first, then opens out as Open.
          if (a.id === wanted) onChange(ids);
          else setTimeout(() => onChange(ids), 1450);
        } catch (err) {
          toast.error(`${a.name} couldn't download. Check your connection and try again.`);
          throw err;
        }
      }}
    />
  );
}

/** A card in a shelf: the whole card opens its page; an installed one also has Open. */
function AddonCard({ a, ...shared }: Shared & { a: AddonEntry }) {
  return (
    <li>
      <Card size="compact" interactive className="h-full flex-row items-center gap-4 px-4 py-4">
        <AddonIcon id={a.id} size={56} />
        <div className="grid min-w-0 flex-1 gap-0.5">
          <button type="button" onClick={() => shared.onShow(a.id)} data-cuelume-navigate className={cn("block max-w-full truncate text-left text-[0.95rem] font-semibold tracking-[-0.01em] focus-visible:outline-none", CARD_TARGET_CLASS, "active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}>
            {a.name}
          </button>
          {/* Two lines: the tagline is what the card is for, so it doesn't truncate to nothing. */}
          <p className="line-clamp-2 text-sm leading-snug text-muted-foreground">{a.tagline}</p>
          <p className="truncate text-xs text-muted-foreground/70">by {a.author}</p>
        </div>
        <GetButton a={a} {...shared} listing className="relative z-10" width={96} />
      </Card>
    </li>
  );
}

/** A shelf: its name and count on one line, what's on it under, then the cards. */
function Section({ title, children, aside, blurb }: { title: string; children: ReactNode; aside?: ReactNode; blurb?: string }) {
  return (
    <section className="grid grid-cols-1 gap-4">
      <div className="grid gap-0.5">
        <div className="flex items-baseline gap-2">
          <h3 className="text-xl font-semibold tracking-[-0.02em] text-balance">{title}</h3>
          {aside && <span className="text-sm tabular-nums text-muted-foreground">{aside}</span>}
        </div>
        {blurb && <p className="text-sm text-muted-foreground">{blurb}</p>}
      </div>
      {children}
    </section>
  );
}

function Cards({ list, ...props }: Shared & { list: AddonEntry[] }) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))]">
      {list.map((a) => (
        <AddonCard key={a.id} a={a} {...props} />
      ))}
    </ul>
  );
}

function Empty({ icon: Icon, title, body, action }: { icon: LucideIcon; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 py-16 text-center">
      <Icon size={28} aria-hidden className="text-muted-foreground" />
      <p className="font-medium">{title}</p>
      <p className="max-w-xs text-sm text-muted-foreground">{body}</p>
      {action}
    </div>
  );
}

/** The motion contract's spring (DESIGN.md): a slide that can be caught mid-way. */
const SPRING = { type: "spring", mass: 0.8, stiffness: 320, damping: 28 } as const;

/**
 * Featured: one add-on at a time, its banner whole (its key is on it) with
 * its name, words and button on a strip under it, and a tab for each featured add-on below
 * (←/→ move between them). Nothing turns by itself.
 */
function Spotlight({ list, ...shared }: Shared & { list: AddonEntry[] }) {
  const [[i, dir], setAt] = useState<[number, number]>([0, 1]);
  const reduce = useReducedMotion();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const a = list[i];
  if (!a) return null;
  const go = (n: number, focus = false) => {
    const to = (n + list.length) % list.length;
    if (to === i) return;
    cue("navigate", { direction: to < i ? "back" : "forward" });
    setAt([to, to < i ? -1 : 1]);
    if (focus) tabs.current[to]?.focus();
  };
  return (
    <section aria-roledescription="carousel" aria-label="Featured add-ons" className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="relative">
        <div className="relative aspect-[10/3] overflow-hidden bg-black">
          <AnimatePresence initial={false} custom={dir}>
            <motion.div
              key={a.id}
              initial={reduce ? { opacity: 0 } : { x: `${dir * 100}%` }}
              animate={reduce ? { opacity: 1 } : { x: 0 }}
              exit={reduce ? { opacity: 0 } : { x: `${dir * -100}%` }}
              transition={reduce ? { duration: 0.14 } : SPRING}
              className="absolute inset-0"
            >
              <BannerArt a={a} />
            </motion.div>
          </AnimatePresence>
        </div>
        <div
          role="group"
          aria-roledescription="slide"
          aria-label={`${i + 1} of ${list.length}: ${a.name}`}
          className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border px-5 py-4"
        >
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">Featured in {CATEGORIES[a.category].name}</p>
            <button
              type="button"
              onClick={() => shared.onShow(a.id)}
              data-cuelume-navigate
              className="block max-w-full truncate text-left text-lg font-semibold tracking-[-0.02em] after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-t-2xl focus-visible:after:ring-2 focus-visible:after:ring-focus focus-visible:after:ring-inset active:opacity-80"
            >
              {a.name}
            </button>
            <p className="line-clamp-2 text-sm text-muted-foreground">{a.tagline}</p>
          </div>
          <GetButton a={a} {...shared} className="relative z-10" width={120} />
        </div>
      </div>
      {list.length > 1 && (
        <div role="tablist" aria-label="Featured add-ons" className="flex gap-1 overflow-x-auto border-t border-border p-1.5">
          {list.map((f, n) => (
            <button
              key={f.id}
              ref={(el) => {
                tabs.current[n] = el;
              }}
              type="button"
              role="tab"
              aria-selected={n === i}
              tabIndex={n === i ? 0 : -1}
              onClick={() => go(n)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  go(n + (e.key === "ArrowRight" ? 1 : -1), true);
                }
              }}
              className={cn(
                "relative flex min-w-0 flex-1 items-center justify-center gap-2.5 rounded-xl sm:justify-start px-2.5 py-2 text-left text-sm outline-none transition-colors duration-140 focus-visible:ring-2 focus-visible:ring-focus",
                n === i ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {n === i && <motion.span layoutId="spotlight-tab" transition={reduce ? { duration: 0 } : SPRING} className="absolute inset-0 rounded-xl bg-white/[0.06]" />}
              <AddonIcon id={f.id} size={24} className="relative" />
              <span className="relative truncate font-medium max-sm:sr-only">{f.name}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** One fact about an add-on, in the row under its name. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-0.5 py-1 sm:px-4 sm:first:pl-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="m-0 text-sm font-medium tabular-nums">{children}</dd>
    </div>
  );
}

/**
 * Screenshots in a row; each opens large. The row has more to the left or
 * right: an arrow fades in over that end of it while the pointer is there,
 * so nothing sits over the pictures until it's wanted. Sizes are read first,
 * for the morph into the viewer.
 */
function Screenshots({ a }: { a: AddonEntry }) {
  const urls = screenshotsOf(a.id);
  const reduce = useReducedMotion();
  const row = useRef<HTMLElement>(null);
  const [sizes, setSizes] = useState<Record<string, { w: number; h: number }>>({});
  // Whether the row is scrolled to an end, so an arrow only shows where there's more.
  const [ends, setEnds] = useState({ start: true, end: true });
  /** The end of the row the pointer (or a focused arrow) is at, whose arrow is showing. */
  const [edge, setEdge] = useState<"start" | "end" | null>(null);
  const measure = () => {
    const el = row.current;
    if (el) setEnds({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
  };
  // The band at each end that counts as "the pointer is asking for more". A finger has no hover, and swipes the row instead.
  const atEdge = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    const band = Math.min(120, r.width * 0.25);
    const x = e.clientX - r.left;
    setEdge(x < band ? "start" : x > r.width - band ? "end" : null);
  };
  const page = (dir: -1 | 1) => {
    const el = row.current;
    if (!el) return;
    cue("navigate", { direction: dir > 0 ? "forward" : "back" });
    // One screenshot at a time, leaving the next one in view as a hint.
    const shot = el.firstElementChild?.getBoundingClientRect().width ?? el.clientWidth * 0.8;
    el.scrollBy({ left: dir * (shot + 12), behavior: reduce ? "auto" : "smooth" });
  };
  useEffect(() => {
    for (const src of urls) {
      const img = new Image();
      img.onload = () => setSizes((s) => ({ ...s, [src]: { w: img.naturalWidth, h: img.naturalHeight } }));
      img.src = src;
    }
  }, [urls.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  const images = urls.flatMap((src, n) => {
    const s = sizes[src];
    return s ? [{ id: `${a.id}-${n + 1}`, src, width: s.w, height: s.h, alt: `${a.name}, screenshot ${n + 1} of ${urls.length}` }] : [];
  });
  // Re-measure as the screenshots arrive (their widths decide whether there's more to scroll).
  useEffect(() => {
    measure();
    const el = row.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [images.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!urls.length) return null;
  const more = urls.length > 1;
  return (
    <div
      className="relative grid grid-cols-1"
      onPointerMove={atEdge}
      onPointerLeave={() => setEdge(null)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEdge(null);
      }}
    >
      <ImageViewer images={images} label={`${a.name} screenshots`} onValueChange={(id) => cue(id ? "open" : "close")}>
        <ImageViewerGallery ref={row} onScroll={measure} className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2">
          {images.map((img) => (
            <ImageViewerThumbnail key={img.id} imageId={img.id} className="h-56 w-auto shrink-0 snap-start overflow-hidden rounded-xl border border-border sm:h-64" imageClassName="h-full w-auto object-cover" />
          ))}
        </ImageViewerGallery>
        <ImageViewerContent />
      </ImageViewer>
      {(["start", "end"] as const).map((dir) => {
        if (!more || (dir === "start" ? ends.start : ends.end)) return null;
        const shown = edge === dir;
        return (
          <motion.div
            key={dir}
            initial={false}
            animate={{ opacity: shown ? 1 : 0, x: shown || reduce ? 0 : dir === "start" ? -8 : 8 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            // Out of the way of a click on the picture until it's showing.
            style={{ pointerEvents: shown ? "auto" : "none" }}
            className={cn("absolute inset-y-0 z-10 flex w-24 items-center", dir === "start" ? "left-0 justify-start pl-2" : "right-0 justify-end pr-2")}
          >
            {/* Over a bright screenshot, so the arrow keeps its edge. */}
            <div aria-hidden className={cn("pointer-events-none absolute inset-y-0 w-24", dir === "start" ? "left-0 bg-linear-to-r from-black/65 to-transparent" : "right-0 bg-linear-to-l from-black/65 to-transparent")} />
            <Button
              variant="secondary"
              size="icon"
              aria-label={dir === "start" ? "Previous screenshot" : "Next screenshot"}
              onFocus={() => setEdge(dir)}
              onClick={() => page(dir === "start" ? -1 : 1)}
              className="relative size-9 border-white/15 bg-black/60 text-white shadow-lg backdrop-blur-md hover:bg-black/75"
            >
              {dir === "start" ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
            </Button>
          </motion.div>
        );
      })}
    </div>
  );
}

/** An add-on's page: everything about it, its button, and how to remove it. */
function Detail({ a, size, liked, onLike, ...shared }: Shared & { a: AddonEntry; size?: number; liked: boolean; onLike: (v: boolean) => void }) {
  const on = shared.installed.includes(a.id);
  const heading = useRef<HTMLHeadingElement>(null);
  const [forget, setForget] = useState(true);
  // The keep-or-delete-data choice shows only while Remove is asking, and choosing it doesn't cancel the question.
  const [asking, setAsking] = useState(false);
  const removeArea = useRef<HTMLDivElement>(null);
  // A page opened from a list: screen readers start at its name.
  useEffect(() => {
    heading.current?.focus();
  }, [a.id]);
  const more = ADDONS.filter((x) => x.id !== a.id && x.category === a.category);
  const network = a.permissions.some((x) => x.p === "network");
  const wantedHere = shared.wanted === a.id && !on;
  return (
    <article className="grid grid-cols-1 gap-7">
      {wantedHere && (
        <Alert variant="info" className="border border-sky-400/25 bg-sky-400/10 p-3 text-sky-100">
          <AlertIcon className="text-sky-300" />
          <AlertContent>
            <AlertTitle>A link is waiting for this add-on</AlertTitle>
            <AlertDescription className="text-sky-200/70">Install it and the link opens by itself.</AlertDescription>
          </AlertContent>
        </Alert>
      )}
      <header className="grid gap-4">
        {/* The banner whole: it carries the add-on's key, so the name needn't repeat it. */}
        <div className="aspect-[10/3] overflow-hidden rounded-2xl border border-border bg-black">
          <BannerArt a={a} />
        </div>
        <div ref={removeArea} className="grid min-w-0 gap-1 px-1">
          <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
            <div className="grid min-w-0 flex-1 basis-64 gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 ref={heading} tabIndex={-1} className="text-[1.75rem] leading-tight font-semibold tracking-[-0.03em] text-balance focus:outline-none">
                  {a.name}
                </h2>
                {on && (
                  <AnimatedBadge status="success" size="sm">
                    Installed
                  </AnimatedBadge>
                )}
              </div>
              <p className="text-pretty text-muted-foreground">{a.tagline}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <LikeButton
                liked={liked}
                {...(a.stats?.likes !== undefined ? { count: a.stats.likes } : {})}
                labels={{ like: `Like ${a.name}` }}
                onLikedChange={(v) => {
                  cue("toggle", { direction: v ? "forward" : "back" });
                  onLike(v);
                }}
              />
              {on && (
                <DeleteButton
                  labels={{ delete: `Remove ${a.name}`, confirm: `Confirm removing ${a.name}`, deleting: "Removing", deleted: "Removed" }}
                  onPhaseChange={(p) => setAsking(p === "confirm")}
                  keepWithin={removeArea}
                  onDelete={async () => {
                    cue("tap");
                    const ids = await uninstall(a.id, forget);
                    toast.success(`${a.name} is removed.`);
                    // Removed holds a beat on the button before it goes.
                    setTimeout(() => shared.onChange(ids), 1300);
                  }}
                />
              )}
              <GetButton a={a} {...shared} width={150} />
            </div>
          </div>
          {on && asking && a.data.what && (
            // A click mustn't take focus out of Remove's question (Safari leaves it nowhere, which cancels it).
            <div className="mt-2 justify-self-end" onMouseDown={(e) => e.preventDefault()}>
              <Checkbox label={`Removing also deletes ${a.data.what}`} checked={forget} onCheckedChange={(v) => (cue("toggle", { direction: v ? "forward" : "back", emphasis: "subtle" }), setForget(v))} />
            </div>
          )}
        </div>
      </header>

      {/* The facts a student weighs before installing, left to right. */}
      <dl className="m-0 grid grid-cols-2 gap-y-3 border-y border-border px-1 py-3.5 sm:flex sm:flex-wrap sm:[&>*+*]:border-l sm:[&>*+*]:border-border">
        <Fact label="Developer">{a.author}</Fact>
        <Fact label="Category">{CATEGORIES[a.category].name}</Fact>
        <Fact label="Size">{size !== undefined ? sizeText(size) : "—"}</Fact>
        {a.stats?.installs !== undefined && (
          <Fact label="Installs">
            <NumberTicker value={a.stats.installs} locale startOnView={false} />
          </Fact>
        )}
        <Fact label="Internet">{network ? "Needed" : "Never"}</Fact>
        <Fact label="In a test">{offInTests(a) ? "Switched off" : a.blocked ? "Can be switched off" : "Allowed"}</Fact>
      </dl>

      <Screenshots a={a} />

      <section className="grid grid-cols-1 gap-2.5">
        <h3 className="text-lg font-semibold tracking-[-0.02em]">About</h3>
        {a.about.split(/\n\n+/).map((p) => (
          <p key={p} className="max-w-prose text-[0.95rem] leading-relaxed text-muted-foreground">
            {inline(p)}
          </p>
        ))}
      </section>

      <section className="grid grid-cols-1 gap-3">
        <h3 className="text-lg font-semibold tracking-[-0.02em]">Features</h3>
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {a.features.map((f) => (
            <li key={f.title}>
              <Card size="compact" variant="muted" className="h-full gap-2 px-4">
                <span aria-hidden className="grid size-8 place-items-center rounded-lg" style={chip(a.id)}>
                  <f.icon size={16} strokeWidth={2} />
                </span>
                <p className="text-sm font-semibold">{f.title}</p>
                <p className="text-sm leading-relaxed text-muted-foreground">{inline(f.body)}</p>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid grid-cols-1 gap-3">
        <h3 className="text-lg font-semibold tracking-[-0.02em]">What it can do</h3>
        <Card size="compact" className="gap-3 px-4">
          <ul className="grid gap-3.5 sm:grid-cols-2">
            {a.permissions.map(({ p, why }) => {
              const { title, icon: Icon } = PERMISSIONS[p];
              return (
                <li key={p} className="flex gap-3">
                  <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
                    <Icon size={17} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{title}</p>
                    <p className="text-sm text-muted-foreground">{why}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      </section>

      <section className="grid grid-cols-1 gap-2">
        <h3 className="flex items-center gap-2 text-lg font-semibold tracking-[-0.02em]">
          <ShieldCheck size={18} aria-hidden className="text-emerald-400" /> Good to know
        </h3>
        <ul className="grid list-disc gap-1 pl-5 text-sm text-muted-foreground">
          <li>Downloads {size !== undefined ? `${sizeText(size)} ` : ""}only when you install it, then works offline like the rest of Axiom.</li>
          {a.hosts?.map((h) => <li key={h}>Talks to: {h}.</li>)}
          {!network && <li>Never uses the internet: everything happens on this computer.</li>}
          {a.data.what && <li>Keeps {a.data.what} in this browser only.</li>}
        </ul>
      </section>

      {more.length > 0 && (
        <Section title={`More in ${CATEGORIES[a.category].name}`}>
          <Cards list={more} {...shared} />
        </Section>
      )}
    </article>
  );
}

/** Shown before Packs is switched on: short on what packs are, mostly on staying safe with them. */
function PacksWarning({ open, size, onCancel, onAccept }: { open: boolean; size?: number; onCancel: () => void; onAccept: () => void }) {
  return (
    <CenterMorphModal open={open} onOpenChange={(o) => !o && onCancel()}>
      <CenterMorphModalContent ariaLabel="Before you turn on Packs" ariaDescribedBy="packs-warning" showCloseButton={false} className="dark max-w-md font-sans text-foreground">
        <div className="grid gap-4 p-6">
          <div className="flex items-center gap-3">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-500/15 text-amber-300">
              <ShieldAlert size={20} />
            </span>
            <h2 className="text-lg font-bold tracking-tight">Before you turn on Packs</h2>
          </div>
          <div id="packs-warning" className="grid gap-3 text-sm leading-relaxed text-muted-foreground">
            <p>
              Packs add commands, keys and dialogs to the calculator. <strong className="text-foreground">Other people make them, not Axiom</strong>, and Axiom hasn't checked most of them.
            </p>
            <ul className="grid list-disc gap-1.5 pl-5">
              <li>Only add repos from people you trust, such as your teacher.</li>
              <li>Read what each pack asks to do before you install it.</li>
              <li>Packs can't use the internet or open your documents. If one asks for your password or personal details, it isn't safe: remove it.</li>
              <li>Packs are switched off in Press-to-Test, and they aren't allowed in exams.</li>
            </ul>
            <p className="text-xs">Turning Packs on downloads {size !== undefined ? `${sizeText(size)} ` : ""}to run them. You can turn it off again at any time.</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={onCancel} data-cuelume-close>
              Cancel
            </Button>
            <Button size="sm" onClick={onAccept}>
              I understand, turn on
            </Button>
          </div>
        </div>
      </CenterMorphModalContent>
    </CenterMorphModal>
  );
}

/**
 * The Packs tab: off until switched on. Turning it on asks first (the
 * warning), then installs Packs like any add-on, so nothing of it downloads
 * before then; its own view (PacksTab, from its chunk) is drawn here, never in
 * a side panel. Turning it off stops every pack and keeps them for next time.
 */
function PacksShelf({ installed, onChange, size }: Pick<Shared, "installed" | "onChange"> & { size?: number }) {
  const on = installed.includes(PACKS.id);
  const [warn, setWarn] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [Tab, setTab] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (!on) return setTab(null);
    let live = true;
    void PACKS.load().then((m) => live && setTab(() => (m as AddonModule & { PacksTab: ComponentType }).PacksTab));
    return () => {
      live = false;
    };
  }, [on]);
  const turnOn = async () => {
    setWarn(false);
    cue("tap");
    setProgress(0);
    try {
      onChange(await install(PACKS.id, setProgress));
      toast.success("Packs is on.");
    } catch {
      toast.error("Packs couldn't download. Check your connection and try again.");
    } finally {
      setProgress(null);
    }
  };
  const turnOff = async () => {
    onChange(await uninstall(PACKS.id, false));
    toast("Packs is off. Your packs are kept for when you turn it back on.");
  };
  return (
    <Section title="Packs" blurb="Commands, keys and forms made by other people, from GitHub repos.">
      <Card size="compact" className="gap-3 px-4">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">Use packs</p>
            <p className="text-sm text-muted-foreground">{on ? "On: your packs' commands are under Packs at the end of each menu." : "Off. Nothing is downloaded until you turn it on."}</p>
          </div>
          {progress !== null ? (
            <Loader variant="spinner" size={18} label="Downloading Packs" />
          ) : (
            <Switch
              ariaLabel="Use packs"
              checked={on || warn}
              onCheckedChange={(v) => {
                cue("toggle", { direction: v ? "forward" : "back" });
                if (v) setWarn(true);
                else void turnOff();
              }}
            />
          )}
        </div>
        {progress !== null && (
          <div role="progressbar" aria-label="Downloading Packs" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-emerald-400 transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
      </Card>
      {on ? (
        Tab ? <Tab /> : <Loader variant="dots" size={22} label="Loading Packs" className="mx-auto my-10" />
      ) : (
        <ul className="grid list-disc gap-1.5 pl-5 text-sm text-muted-foreground">
          <li>A pack can add commands to the menu and the command palette, its own key combinations, and dialogs, like <strong className="text-foreground">Alt+Enter</strong> to choose the form of an answer.</li>
          <li>Packs come from GitHub repos you add. Each one runs sandboxed: no internet, and only what it asks for.</li>
          <li>They never change the calculator's answers, its own menus or its own keys.</li>
        </ul>
      )}
      <PacksWarning open={warn} {...(size !== undefined ? { size } : {})} onCancel={() => setWarn(false)} onAccept={() => void turnOn()} />
    </Section>
  );
}

export function AddonsPanel({ open, onOpenChange, at, wanted, installed, onChange, onOpen }: { open: boolean; onOpenChange: (o: boolean) => void; at?: string; wanted?: string } & Omit<Shared, "onShow">) {
  const sizes = useSizes(open);
  const [shelf, setShelf] = useState<Shelf>("discover");
  const [shown, setShown] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [liked, setLikedIds] = useState(likedAddons);
  const scroller = useRef<HTMLDivElement>(null);
  const q = query.trim().toLowerCase();
  const detail = shown ? ADDONS.find((a) => a.id === shown) : undefined;
  const categories = useMemo(() => (Object.keys(CATEGORIES) as Category[]).filter((c) => ADDONS.some((a) => a.category === c)), []);
  // Each new view starts at its top.
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [shelf, shown, q]);
  // Opened from a changelog embed: its add-on's page, not the shelves.
  useEffect(() => {
    if (open && at) setShown(at);
  }, [open, at]);
  const go = (s: Shelf) => {
    setShelf(s);
    setShown(null);
    setQuery("");
  };
  const shared: Shared = { installed, onChange, onShow: setShown, ...(wanted ? { wanted } : {}), ...(onOpen ? { onOpen } : {}) };
  const nav: { id: Shelf; label: string; icon: LucideIcon; n?: number }[] = [
    { id: "discover", label: "Discover", icon: Compass },
    { id: "installed", label: "Installed", icon: PackageCheck, n: installed.filter((id) => ADDONS.some((a) => a.id === id)).length },
    { id: "liked", label: "Liked", icon: Heart, n: liked.length },
    { id: "packs", label: "Packs", icon: Blocks },
  ];
  const cats = categories.map((c) => ({ id: c as Shelf, label: CATEGORIES[c].name, icon: CATEGORIES[c].icon, n: ADDONS.filter((a) => a.category === c).length }));
  const here = (id: Shelf) => shelf === id && !shown && !q;
  const navItem = (it: { id: Shelf; label: string; icon: LucideIcon; n?: number }) => (
    <button
      key={it.id}
      type="button"
      aria-current={here(it.id) ? "page" : undefined}
      onClick={() => go(it.id)}
      data-cuelume-select
      className={cn(
        "block w-full rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors",
        here(it.id) ? "bg-white/[0.08] font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
      "active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}
    >
      {/* One child: SharedLayoutBg wraps a row's content in a block of its own. */}
      <span className="flex items-center gap-2.5">
        <it.icon size={16} aria-hidden />
        <span className="flex-1">{it.label}</span>
        {it.n ? <span className="text-xs tabular-nums text-muted-foreground">{it.n}</span> : null}
      </span>
    </button>
  );

  const body = (() => {
    if (detail)
      return (
        <Detail
          a={detail}
          {...shared}
          {...(sizes[detail.id] !== undefined ? { size: sizes[detail.id] } : {})}
          liked={liked.includes(detail.id)}
          onLike={(v) => setLikedIds(setLiked(detail.id, v))}
        />
      );
    if (q) {
      const found = ADDONS.filter((a) => matches(a, q));
      return found.length ? (
        <Section title="Results" aside={`${found.length}`}>
          <Cards list={found} {...shared} />
        </Section>
      ) : (
        <Empty icon={Search} title="No add-ons found" body={`Nothing matches “${query.trim()}”. Try a shorter word, or browse the shelves.`} />
      );
    }
    if (shelf === "packs") return <PacksShelf installed={installed} onChange={onChange} {...(sizes[PACKS.id] !== undefined ? { size: sizes[PACKS.id] } : {})} />;
    if (shelf === "installed") {
      const list = ADDONS.filter((a) => installed.includes(a.id));
      return list.length ? (
        <Section title="Installed">
          <Cards list={list} {...shared} />
        </Section>
      ) : (
        <Empty
          icon={PackageCheck}
          title="Nothing installed yet"
          body="Add-ons you install appear here, ready to open or remove."
          action={
            <Button size="sm" variant="secondary" className="mt-2 rounded-full" onClick={() => go("discover")} data-cuelume-navigate>
              Discover add-ons
            </Button>
          }
        />
      );
    }
    if (shelf === "liked") {
      const list = ADDONS.filter((a) => liked.includes(a.id));
      return list.length ? (
        <Section title="Liked">
          <Cards list={list} {...shared} />
        </Section>
      ) : (
        <Empty icon={Heart} title="No likes yet" body="Like an add-on on its page to keep it here. Likes stay in this browser." />
      );
    }
    if (shelf !== "discover") {
      const c = CATEGORIES[shelf];
      return (
        <Section title={c.name} aside={`${ADDONS.filter((a) => a.category === shelf).length}`} blurb={c.blurb}>
          <Cards list={ADDONS.filter((a) => a.category === shelf)} {...shared} />
        </Section>
      );
    }
    // The sidebar already has Installed, so Discover is the catalogue by
    // category; each card says whether it's installed (Open, or Installed).
    return (
      <div className="grid grid-cols-1 gap-9">
        <Spotlight list={ADDONS.filter((a) => a.featured)} {...shared} />
        {categories.map((c) => (
          <Section key={c} title={CATEGORIES[c].name} aside={`${ADDONS.filter((a) => a.category === c).length}`} blurb={CATEGORIES[c].blurb}>
            <Cards list={ADDONS.filter((a) => a.category === c)} {...shared} />
          </Section>
        ))}
      </div>
    );
  })();

  return (
    <CenterMorphModal
      open={open}
      onOpenChange={(o) => {
        cue(o ? "open" : "close");
        onOpenChange(o);
        if (!o) go("discover");
      }}
    >
      <CenterMorphModalContent ariaLabel="Add-ons" showCloseButton className="dark max-w-5xl font-sans text-foreground">
        <div className="flex h-[min(46rem,calc(100dvh-6rem))]">
          <nav aria-label="Add-on shelves" className="hidden w-52 shrink-0 flex-col gap-1 border-r border-border bg-muted/20 p-3 md:flex">
            <p className="flex items-center gap-2 px-2.5 pt-1 pb-3 text-base font-semibold">
              <Puzzle size={18} aria-hidden /> Add-ons
            </p>
            <SharedLayoutBg inset={0} className="grid gap-0.5" pillClassName="rounded-lg bg-white/[0.05]">
              {nav.map(navItem)}
            </SharedLayoutBg>
            <p className="px-2.5 pt-5 pb-1 text-xs font-medium text-muted-foreground">Categories</p>
            <SharedLayoutBg inset={0} className="grid gap-0.5" pillClassName="rounded-lg bg-white/[0.05]">
              {cats.map(navItem)}
            </SharedLayoutBg>
            <p className="mt-auto px-2.5 text-xs leading-relaxed text-muted-foreground">Add-ons run in your browser. Nothing is sent anywhere unless an add-on says so.</p>
          </nav>

          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-2 border-b border-border p-3 pr-14">
              {detail ? (
                <Button size="sm" variant="ghost" className="rounded-full pl-2" onClick={() => setShown(null)} data-cuelume-navigate>
                  <ChevronLeft size={16} aria-hidden /> Back
                </Button>
              ) : (
                <p className="flex shrink-0 items-center gap-2 pl-1 text-base font-semibold whitespace-nowrap md:hidden">
                  <Puzzle size={18} aria-hidden /> Add-ons
                </p>
              )}
              <Input
                type="search"
                aria-label="Search add-ons"
                placeholder="Search add-ons"
                value={query}
                onChange={(v) => {
                  setQuery(v);
                  setShown(null);
                }}
                data-cuelume-type
                leftIcon={<Search size={15} aria-hidden />}
                className="ml-auto w-full max-w-64"
              />
            </div>
            {/* No room for the side shelves on a phone: the three shelves are tabs
                along the top. Categories are sections of Discover, so they needn't repeat here. */}
            {!detail && (
              <div className="border-b border-border px-3 py-2 md:hidden">
                <Tabs
                  value={q ? "" : shelf}
                  onValueChange={(v) => {
                    cue("select");
                    go(v as Shelf);
                  }}
                  variant="pill"
                >
                  <TabsList>
                    {nav.map((it) => (
                      <TabsTrigger key={it.id} value={it.id}>
                        {it.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              </div>
            )}
            <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={detail ? `addon:${detail.id}` : q ? "search" : shelf}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: [0.23, 1, 0.32, 1] } }}
                  exit={{ opacity: 0, transition: { duration: 0.1 } }}
                >
                  {body}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </CenterMorphModalContent>
    </CenterMorphModal>
  );
}

