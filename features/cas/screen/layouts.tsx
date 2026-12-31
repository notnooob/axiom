// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The themes' layouts' own chrome (screen/themes.ts, Layout). cas-app.tsx
 * arranges the page and passes these pieces what they show; they hold no
 * state of the calculator's.
 *
 * Each layout gathers the page's controls into the same groups, placed its own way:
 *   - who: Axiom, the version (What's new) and the engine, a dot until it has something to say;
 *   - add-ons: the installed ones as icons, a tap to open or put away, a dot under the open ones;
 *   - the screen: its page's name and one Share menu (a picture, a link, a file) on a strip under it;
 *   - the rest: Profiles, Settings and ⋯ (Handheld, What's new, Clear all).
 * The calculator moves aside by one transform on the panels' spring, so opening an add-on never jolts the page;
 * the Island grows by its real size (see there).
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { Cable, Copy, Keyboard, MoreHorizontal, Plus, Settings2, Sparkles, Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { StatefulButton } from "@/components/motion/button/stateful";
import { DownloadButton } from "@/components/motion/download-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/motion/dropdown-menu";
import { Tooltip } from "@/components/motion/tooltip";
import { AddonIcon } from "../addons/addon-icon";
import { hueOf } from "../addons/marks";
import { cn } from "@/shared/lib/utils";
import { cue } from "../sound";
import { opensAs, type AddonEntry } from "../addons/registry";
import { useScreenPicture } from "./dialogs";
import type { Layout } from "./themes";

/** The spring a docked panel moves on (addons/kit/panel.tsx), so the calculator and the panel move as one. */
export const LAYOUT_SPRING = { type: "spring", duration: 0.5, bounce: 0 } as const;

const ICON_BUTTON =
  "inline-grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none transition-[background-color,color,transform] duration-140 ease-out hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus active:scale-[0.96] aria-expanded:bg-foreground/[0.08] aria-expanded:text-foreground disabled:pointer-events-none disabled:opacity-50 max-lg:size-11";

/** An icon button with its name written beside it. */
const LABELLED = "inline-flex w-auto justify-start gap-2.5 px-2.5 text-[13px] max-lg:w-auto";

/** The installed add-ons that open as a panel or a page, as tiles. */
export function AddonIcons({
  addons,
  isOpen,
  onToggle,
  onBrowse,
  size = 26,
  column = false,
  labels = false,
  side = "bottom",
  tile,
  className,
}: {
  addons: AddonEntry[];
  isOpen: (id: string) => boolean;
  onToggle: (id: string) => void;
  onBrowse: () => void;
  size?: number;
  /** Stacked (an activity bar, a sidebar) rather than in a row. */
  column?: boolean;
  /** Each add-on's name beside its icon (Desk's toolbar, Rail's sidebar); the tooltip goes. */
  labels?: boolean;
  side?: "top" | "bottom" | "left" | "right";
  /** Classes for each button, as a layout dresses them (Dock's lift, Paper's tabs). */
  tile?: string;
  className?: string;
}) {
  const openable = addons.filter((a) => opensAs(a));
  const button = cn(
    "group relative inline-flex shrink-0 items-center gap-2.5 rounded-lg outline-none transition-[background-color,transform] duration-140 ease-out hover:bg-foreground/[0.06] focus-visible:ring-2 focus-visible:ring-focus active:scale-[0.96]",
    labels ? "h-9 px-1.5 pr-3 text-[13px] text-foreground/80 hover:text-foreground max-lg:h-11" : "size-9 justify-center max-lg:size-11",
    column && labels && "w-full",
    tile,
  );
  const wrap = (name: string, el: ReactNode) =>
    labels ? (
      <span key={name} className={cn(column && "w-full")}>
        {el}
      </span>
    ) : (
      <Tooltip key={name} content={name} side={side}>
        {el}
      </Tooltip>
    );
  return (
    // More add-ons than the row has room for scroll along it, so what's beside them stays on the page.
    <div className={cn("flex items-center gap-0.5", column ? "flex-col items-stretch" : !labels && "min-w-0 overflow-x-auto [scrollbar-width:none] *:shrink-0", className)}>
      {openable.map((a) => {
        const on = isOpen(a.id);
        return wrap(
          a.name,
            <button
              type="button"
              aria-label={a.name}
              aria-pressed={on}
              data-addon-icon={a.id}
              onClick={() => (cue(on ? "close" : "open"), onToggle(a.id))}
              className={cn(button, labels && on && "bg-foreground/[0.06] text-foreground")}
            >
              <AddonIcon id={a.id} size={size} />
              {labels && <span className="truncate">{a.name}</span>}
              {/* Open: a dot under it, as a dock shows a running app (beside it, in a column). */}
              <span
                aria-hidden
                className={cn(
                  "absolute size-1 rounded-full bg-foreground transition-opacity duration-140",
                  column ? "top-1/2 -left-1 -translate-y-1/2" : labels ? "top-1/2 right-1.5 -translate-y-1/2" : "bottom-0.5 left-1/2 -translate-x-1/2",
                  on ? "opacity-100" : "opacity-0",
                )}
              />
            </button>,
        );
      })}
      {wrap(
        "Browse add-ons",
        <button type="button" aria-label="Browse add-ons" aria-haspopup="dialog" onClick={() => (cue("open"), onBrowse())} className={cn(button, "text-muted-foreground")}>
          <span aria-hidden className="grid shrink-0 place-items-center border border-dashed border-current/30" style={{ width: size, height: size, borderRadius: Math.round(size * 0.28) }}>
            <Plus size={14} />
          </span>
          {labels && <span>Browse</span>}
        </button>,
      )}
    </div>
  );
}

/** An icon button in the chrome, with its name in a tooltip, or written beside it (`label`). */
export function ChromeButton({
  name,
  icon: Icon,
  onClick,
  label = false,
  side = "bottom",
  className,
  ...rest
}: {
  name: string;
  icon: LucideIcon;
  onClick: () => void;
  label?: boolean;
  side?: "top" | "bottom" | "left" | "right";
  className?: string;
  "aria-haspopup"?: "dialog";
  "aria-expanded"?: boolean;
}) {
  const el = (
    <button
      type="button"
      aria-label={label ? undefined : name}
      data-cuelume-open
      onClick={onClick}
      className={cn(ICON_BUTTON, label && LABELLED, className)}
      {...rest}
    >
      <Icon size={16} aria-hidden className="shrink-0" />
      {label && <span className="truncate">{name}</span>}
    </button>
  );
  return label ? el : (
    <Tooltip content={name} side={side}>
      {el}
    </Tooltip>
  );
}

export function SettingsButton({ onClick, label, side }: { onClick: () => void; label?: boolean; side?: "top" | "bottom" | "left" | "right" }) {
  return <ChromeButton name="Settings" icon={Settings2} onClick={onClick} label={label} side={side} aria-haspopup="dialog" />;
}

/** ⋯: what the header no longer shows, and Clear all, which asks once more before it clears. */
export function MoreMenu({
  onHandheld,
  onWhatsNew,
  onClear,
  ptt,
  label,
  side = "bottom",
  align = "end",
}: {
  /** Left out where the layout shows Handheld itself. */
  onHandheld?: () => void;
  onWhatsNew: () => void;
  onClear: () => void;
  ptt: boolean;
  label?: boolean;
  side?: "top" | "bottom";
  align?: "start" | "end";
}) {
  const [sure, setSure] = useState(false);
  return (
    <DropdownMenu onOpenChange={(o) => !o && setSure(false)}>
      <DropdownMenuTrigger>
        <button type="button" aria-label="More" className={cn(ICON_BUTTON, label && LABELLED)}>
          <MoreHorizontal size={16} aria-hidden className="shrink-0" />
          {label && <span aria-hidden>More</span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={side} align={align} sideOffset={8} className="dark w-64 font-sans">
        {!ptt && onHandheld && (
          <DropdownMenuItem onSelect={onHandheld}>
            <Cable className="size-4" aria-hidden />
            Handheld
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onWhatsNew}>
          <Sparkles className="size-4" aria-hidden />
          What's new
          <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">v{__APP_VERSION__}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {/* The first choice only asks: the document is saved and undo doesn't reach it. */}
        <DropdownMenuItem
          tone="destructive"
          closeOnSelect={sure}
          onSelect={() => {
            if (!sure) return setSure(true);
            cue("close", { emphasis: "strong" });
            onClear();
          }}
        >
          <Trash2 className="size-4" aria-hidden />
          {sure ? "Clear every page and variable" : "Clear all…"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Copy image and Download PNG, for the Share menu's first section. */
export function PictureButtons({ screen, label, haptics }: { screen: () => HTMLElement | null; label: string; haptics: boolean }) {
  const { copied, copy, save } = useScreenPicture(screen, label, haptics);
  return (
    <div className="grid grid-cols-2 gap-2">
      <StatefulButton
        variant="secondary"
        state={copied}
        icon={<Copy aria-hidden="true" className="size-4" />}
        loadingText="Copying"
        successText="Copied"
        errorText="Couldn't copy"
        className="px-3 text-[13px]"
        data-cuelume-tap
        data-cuelume-emphasis="subtle"
        onClick={() => void copy()}
      >
        Copy image
      </StatefulButton>
      <DownloadButton onDownload={save} labels={{ download: "Download PNG", downloading: "Saving", downloaded: "Saved" }} width={152} className="px-3 text-[13px]" data-cuelume-tap data-cuelume-emphasis="subtle" />
    </div>
  );
}

/** The strip under the screen: the page's name, then whatever the layout puts there, Share last. */
export function ScreenStrip({ label, share, children, className }: { label: string; share: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-11 items-center gap-1", className)}>
      <span className="inline-flex shrink-0 items-center gap-2 px-2 text-[12px] text-muted-foreground tabular-nums">
        <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-casStrip" />
        <span className="truncate">{label}</span>
      </span>
      {children}
      <span className="ml-auto" />
      {share}
    </div>
  );
}

/** Deck's Keys: brings the keypad back over an add-on in its place. */
export function KeysButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="ghost" size="sm" onClick={onClick} className="gap-1.5 text-muted-foreground">
      <Keyboard className="size-4" aria-hidden />
      Keys
    </Button>
  );
}

/**
 * Split's pane: a tab for each open add-on along its top, the front one's
 * panel in the slot under them (addons/kit/panel.tsx portals it there), and,
 * with none open, the installed add-ons to open, so it's never an empty box.
 */
export function SplitPane({
  addons,
  open,
  shown,
  onPick,
  onOpen,
  onBrowse,
  slotRef,
  className,
}: {
  addons: AddonEntry[];
  /** The add-ons with a panel open or put away, in the order they were opened. */
  open: string[];
  shown: string | null;
  onPick: (id: string) => void;
  onOpen: (id: string) => void;
  onBrowse: () => void;
  slotRef: (el: HTMLDivElement | null) => void;
  className?: string;
}) {
  const byId = (id: string) => addons.find((a) => a.id === id);
  const openable = addons.filter((a) => opensAs(a) === "panel");
  return (
    <aside aria-label="Add-ons" className={cn("dark flex flex-col border-l border-white/[0.08] bg-[#14161a] font-sans text-foreground", className)}>
      <div role="tablist" aria-label="Open add-ons" className="flex h-11 shrink-0 items-end gap-0.5 overflow-x-auto border-b border-white/[0.08] px-2">
        {open.map((id) => {
          const a = byId(id);
          if (!a) return null;
          const on = id === shown;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => (cue("select"), onPick(id))}
              className={cn(
                "relative flex h-9 shrink-0 items-center gap-2 rounded-t-lg px-3 text-[12px] outline-none transition-colors duration-140 focus-visible:ring-2 focus-visible:ring-focus",
                on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {on && <motion.span layoutId="split-tab" transition={LAYOUT_SPRING} className="absolute inset-0 rounded-t-lg bg-[#1b1d20]" />}
              <AddonIcon id={a.id} size={16} className="relative" />
              <span className="relative">{a.name}</span>
            </button>
          );
        })}
        <Tooltip content="Browse add-ons" side="bottom">
          <button type="button" aria-label="Browse add-ons" onClick={() => (cue("open"), onBrowse())} className="mb-1 inline-grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-white/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-focus">
            <Plus size={14} aria-hidden />
          </button>
        </Tooltip>
      </div>
      <div className="relative min-h-0 flex-1 bg-[#1b1d20]">
        {!shown && (
          <ul className="p-3">
            <li className="px-2 pb-2 text-[12px] text-muted-foreground">Open an add-on beside the calculator</li>
            {openable.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => (cue("open"), onOpen(a.id))}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left outline-none transition-colors duration-140 hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <AddonIcon id={a.id} size={32} />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium">{a.name}</span>
                    <span className="block truncate text-[12px] text-muted-foreground">{a.tagline}</span>
                  </span>
                </button>
              </li>
            ))}
            {!openable.length && (
              <li className="px-2 py-6 text-[13px] text-muted-foreground">
                No add-ons yet.{" "}
                <button type="button" onClick={onBrowse} className="text-foreground underline underline-offset-4">
                  Browse add-ons
                </button>
              </li>
            )}
          </ul>
        )}
        {/* The panels go here; it lets clicks through to the list when none is shown. */}
        <div ref={slotRef} className="pointer-events-none absolute inset-0" />
      </div>
    </aside>
  );
}

/** Split on a phone: Calculator and each open add-on as tabs under the header, one filling the page at a time. */
export function PhoneTabs({ addons, open, shown, onPick, onCalculator }: { addons: AddonEntry[]; open: string[]; shown: string | null; onPick: (id: string) => void; onCalculator: () => void }) {
  const tab = (on: boolean) =>
    cn("relative flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-focus", on ? "text-foreground" : "text-muted-foreground");
  const pill = <motion.span layoutId="phone-tab" transition={LAYOUT_SPRING} className="absolute inset-0 rounded-full bg-white/[0.1]" />;
  return (
    <div role="tablist" aria-label="Calculator and add-ons" className="flex h-12 items-center gap-1 overflow-x-auto px-1">
      <button type="button" role="tab" aria-selected={!shown} onClick={onCalculator} className={tab(!shown)}>
        {!shown && pill}
        <span className="relative">Calculator</span>
      </button>
      {open.map((id) => {
        const a = addons.find((x) => x.id === id);
        if (!a) return null;
        return (
          <button key={id} type="button" role="tab" aria-selected={id === shown} onClick={() => onPick(id)} className={tab(id === shown)}>
            {id === shown && pill}
            <AddonIcon id={a.id} size={16} className="relative" />
            <span className="relative">{a.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Which slot an add-on's panel goes in, for a layout at this width; null is a window, as today. */
export function slotKind(layout: Layout | undefined, narrow: boolean): "fill" | "sheet" | null {
  if (!layout) return null;
  if (layout === "split") return "fill";
  if (narrow) return "sheet";
  // Studio, Desk and Island keep today's windows; the rest give a panel a place of its own.
  return layout === "studio" || layout === "desk" || layout === "island" ? null : "fill";
}

/** How a fill slot's panel comes in: Graphite's and Rail's column and Paper's page slide out from the left, Dock's rises out of its icon. */
export function slotEnter(layout: Layout | undefined): "up" | "left" | "anchor" {
  return layout === "graphite" || layout === "rail" || layout === "paper" ? "left" : layout === "dock" ? "anchor" : "up";
}

/**
 * Paper's index tabs: each add-on a tab in its own colour, its name down it, standing out from the device's
 * right edge (a phone's run along the top of the screen, like a folder's). The open one stands further out.
 */
export function PaperTabs({
  addons,
  isOpen,
  onToggle,
  onBrowse,
  row = false,
}: {
  addons: AddonEntry[];
  isOpen: (id: string) => boolean;
  onToggle: (id: string) => void;
  onBrowse?: () => void;
  row?: boolean;
}) {
  const shown = addons.filter((a) => opensAs(a));
  // Past what the edge has room to name, each tab shows its add-on's icon instead, its name in the tooltip.
  const named = shown.length <= (row ? 4 : 6);
  const tab = cn(
    "shrink-0 font-sans text-[11px] font-semibold outline-none transition-[translate,opacity] duration-140 ease-out focus-visible:ring-2 focus-visible:ring-focus",
    row ? "h-[34px] rounded-t-lg" : "flex w-9 items-center justify-center rounded-r-lg [writing-mode:vertical-rl]",
  );
  return (
    <div aria-label="Add-ons" role="group" className={cn(row ? "flex items-end gap-1 px-4" : named ? "flex flex-col gap-1.5" : "flex flex-col gap-1")}>
      {shown.map((a) => {
        const on = isOpen(a.id);
        const el = (
          <button
            key={a.id}
            type="button"
            aria-label={named ? undefined : a.name}
            aria-pressed={on}
            data-addon-icon={a.id}
            onClick={() => (cue(on ? "close" : "open"), onToggle(a.id))}
            style={{ backgroundColor: hueOf(a.id) }}
            className={cn(
              tab,
              "text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]",
              row ? (named ? "min-w-0 flex-1 truncate px-2" : "grid min-w-0 flex-1 place-items-center") : named ? "h-24" : "h-9",
              row ? !on && "translate-y-1.5 opacity-80" : on ? "translate-x-1" : "opacity-85 hover:translate-x-0.5",
            )}
          >
            {named ? a.name : <AddonIcon id={a.id} size={row ? 24 : 28} />}
          </button>
        );
        return named ? el : (
          <Tooltip key={a.id} content={a.name} side={row ? "bottom" : "right"}>
            {el}
          </Tooltip>
        );
      })}
      {onBrowse && (
        <Tooltip content="Browse add-ons" side={row ? "bottom" : "right"}>
          <button
            type="button"
            aria-label="Browse add-ons"
            aria-haspopup="dialog"
            onClick={() => (cue("open"), onBrowse())}
            className={cn(tab, "border border-dashed border-black/20 text-muted-foreground", row ? "grid w-9 translate-y-1.5 place-items-center" : named ? "h-10 hover:translate-x-0.5" : "h-9 hover:translate-x-0.5")}
          >
            <Plus size={14} aria-hidden className={cn(!row && "rotate-90")} />
          </button>
        </Tooltip>
      )}
    </div>
  );
}

/**
 * Island: the page's only chrome, one black island at the top. Small, it says what's happening (the engine's
 * dot, the page, the add-ons open); a click grows it into the controls: every add-on as a tile with its name,
 * then the rest (`controls`). It folds again on a pick, a click outside it or Escape.
 *
 * It grows by its real width, height and corner radius, never by a scale: a scaled box shows its corners
 * square for a frame as the correction catches up, and squeezes what's inside. The controls are drawn all
 * the time (inert while folded), so their height is known before it opens and nothing reflows as it grows.
 */
export function Island({
  addons,
  isOpen,
  onToggle,
  onBrowse,
  label,
  engine,
  ptt,
  controls,
}: {
  addons: AddonEntry[];
  isOpen: (id: string) => boolean;
  onToggle: (id: string) => void;
  onBrowse: () => void;
  label: string;
  engine: ReactNode;
  ptt: ReactNode;
  controls: ReactNode;
}) {
  const [big, setBig] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ small: 200, body: 0, wide: 576 });
  useLayoutEffect(() => {
    const measure = () =>
      setSize((s) => {
        const next = { small: Math.ceil(row.current?.offsetWidth ?? s.small), body: Math.ceil(body.current?.offsetHeight ?? s.body), wide: Math.min(576, innerWidth - 24) };
        return next.small === s.small && next.body === s.body && next.wide === s.wide ? s : next;
      });
    measure();
    const watch = new ResizeObserver(measure);
    if (row.current) watch.observe(row.current);
    if (body.current) watch.observe(body.current);
    addEventListener("resize", measure);
    return () => {
      watch.disconnect();
      removeEventListener("resize", measure);
    };
  }, []);
  useEffect(() => {
    if (!big) return;
    // A menu or popover opened from inside the island lives elsewhere in the page: a click in one isn't outside.
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      if (box.current?.contains(t) || t.closest?.("[data-menu-root], [data-popover-portal], [role=dialog], [role=menu]")) return;
      setBig(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBig(false);
    };
    addEventListener("pointerdown", down, true);
    addEventListener("keydown", key);
    return () => {
      removeEventListener("pointerdown", down, true);
      removeEventListener("keydown", key);
    };
  }, [big]);
  const openable = addons.filter((a) => opensAs(a));
  const open = openable.filter((a) => isOpen(a.id));
  const ROW = 44;
  return (
    <div className="absolute top-0 left-1/2 -translate-x-1/2">
      <motion.div
        ref={box}
        initial={false}
        animate={{ width: big ? size.wide : size.small, height: big ? ROW + size.body : ROW, borderRadius: big ? 24 : ROW / 2 }}
        transition={LAYOUT_SPRING}
        className="dark relative overflow-hidden border border-white/[0.1] bg-black font-sans text-foreground shadow-[0_10px_40px_-10px_rgba(0,0,0,0.9)]"
      >
        {/* The folded island's own width: what it says, at its natural size. */}
        <div ref={row} className="absolute top-0 left-0 flex h-[42px] w-max items-center gap-2.5 pr-2 pl-4">
          {engine}
          <button
            type="button"
            onClick={() => (cue(big ? "close" : "open"), setBig(!big))}
            aria-expanded={big}
            aria-label={`${label}: controls`}
            className="flex h-full items-center gap-3 rounded-full pr-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <span className="max-w-48 truncate font-medium tabular-nums">{label}</span>
            {open.length > 0 && (
              <span className="flex items-center gap-2">
                <span className="flex -space-x-1.5">
                  {open.map((a) => (
                    <span key={a.id} className="rounded-[6px] ring-2 ring-black"><AddonIcon id={a.id} size={20} /></span>
                  ))}
                </span>
                <span className="text-[12px] text-muted-foreground">{open.at(-1)!.name}</span>
              </span>
            )}
          </button>
          {ptt}
        </div>
        {/* The controls, at the opened island's width from the start, so they never reflow as it grows. */}
        <motion.div
          ref={body}
          inert={!big}
          initial={false}
          animate={{ opacity: big ? 1 : 0, transition: big ? { duration: 0.2, delay: 0.08 } : { duration: 0.1 } }}
          className="absolute left-0 space-y-2 px-2 pb-2"
          style={{ top: ROW - 2, width: size.wide - 2 }}
        >
          <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-1">
            {openable.map((a) => {
              const on = isOpen(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={on}
                  data-addon-icon={a.id}
                  onClick={() => {
                    cue(on ? "close" : "open");
                    onToggle(a.id);
                    setBig(false);
                  }}
                  className="flex flex-col items-center gap-1.5 rounded-xl py-2.5 text-[11px] text-foreground/80 outline-none transition-colors duration-140 hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <AddonIcon id={a.id} size={40} />
                  <span className="max-w-full truncate px-1">{a.name}</span>
                  <span aria-hidden className={cn("size-1 rounded-full bg-foreground", on ? "opacity-100" : "opacity-0")} />
                </button>
              );
            })}
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                cue("open");
                onBrowse();
                setBig(false);
              }}
              className="flex flex-col items-center gap-1.5 rounded-xl py-2.5 text-[11px] text-muted-foreground outline-none transition-colors duration-140 hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-focus"
            >
              <span aria-hidden className="grid size-10 place-items-center rounded-[11px] border border-dashed border-white/20">
                <Plus size={16} />
              </span>
              Browse
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1 border-t border-white/[0.08] pt-2">{controls}</div>
        </motion.div>
      </motion.div>
    </div>
  );
}
