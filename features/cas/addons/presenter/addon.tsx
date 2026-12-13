// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Presenter: the calculator full screen for a projector. The live screen is
 * moved in (onLiveSlot) as large as the window allows, with the keypad
 * beside it; every key pressed, from the keyboard or the keypad, shows as a
 * keycap along the bottom so a class can follow the key sequence; and a
 * laser pointer can stand in for the mouse. The keyboard drives the
 * calculator while it's open.
 *
 * With a TI-Nspire on the cable, a switch puts its own screen up instead
 * (mirrored only: the link can read its screen but can't press its keys), and
 * back to Axiom at any time.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, MonitorPlay, X } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { Switch } from "@/components/motion/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { Tooltip } from "@/components/motion/tooltip";
import { cn } from "@/lib/utils";
import { keyFromEvent, type Key } from "../../keys";
import { Keypad } from "../../keypad/keypad";
import { pageLabel } from "../../state/document";
import { cue } from "../../sound";
import type { AddonProps } from "../api";
import { ScreenView } from "../handheld-extended/mirror-view";
import { AddonIcon } from "../addon-icon";


const NAMES: Partial<Record<Key["k"], string>> = {
  enter: "enter",
  approx: "≈",
  backspace: "del",
  delete: "del",
  left: "◀",
  right: "▶",
  up: "▲",
  down: "▼",
  home: "home",
  end: "end",
  tab: "tab",
  esc: "esc",
  menu: "menu",
  ctxmenu: "ctrl menu",
  vars: "var",
  doc: "doc",
  clear: "clear",
  insertPage: "ctrl doc",
  prevPage: "ctrl ◀",
  nextPage: "ctrl ▶",
  table: "ctrl T",
  copy: "ctrl C",
  cut: "ctrl X",
  selectAll: "ctrl A",
  undo: "ctrl Z",
  redo: "ctrl Y",
  selectLeft: "shift ◀",
  selectRight: "shift ▶",
  homeScreen: "home",
  scratchpad: "scratchpad",
  save: "ctrl S",
  switchApp: "ctrl tab",
  template: "template",
};

/** A key as its keycap reads. */
export function keyLabel(k: Key): string {
  if (k.k === "char") return k.c === " " ? "space" : k.c;
  if (k.k === "text" || k.k === "paste") return k.text.length > 12 ? `${k.text.slice(0, 11)}…` : k.text;
  return NAMES[k.k] ?? k.k;
}

type Cap = { id: number; label: string };
let capId = 0;

const never = () => () => undefined;

export default function Presenter({ surface, setSurface, host, keypad, onLiveSlot, handheld }: AddonProps) {
  const open = surface === "page";
  const link = useSyncExternalStore(handheld?.subscribe ?? never, () => handheld?.link() ?? null);
  const [source, setSource] = useState<"axiom" | "handheld">("axiom");
  // Unplugged while it's showing: back to Axiom.
  const mirrored = source === "handheld" && link !== null;
  const [caps, setCaps] = useState<Cap[]>([]);
  const [showKeys, setShowKeys] = useState(true);
  const [showPad, setShowPad] = useState(true);
  const [laser, setLaser] = useState(false);
  const [dot, setDot] = useState<{ x: number; y: number } | null>(null);
  const timers = useRef<number[]>([]);

  const shown = (ks: Key[]) => {
    if (!showKeys) return;
    const fresh = ks.map((k) => ({ id: ++capId, label: keyLabel(k) }));
    // The last eight, each fading on its own after a few seconds.
    setCaps((c) => [...c, ...fresh].slice(-8));
    for (const f of fresh) timers.current.push(window.setTimeout(() => setCaps((c) => c.filter((x) => x.id !== f.id)), 2600));
  };
  const press = (k: Key) => {
    keypad!.onKey(k);
    shown([k]);
  };

  // The keyboard drives the calculator here: the shell leaves it to a full-page add-on.
  useEffect(() => {
    // Keys can't reach the handheld, and Axiom shouldn't change unseen behind it.
    if (!open || mirrored) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.defaultPrevented || t?.closest("input, textarea, [contenteditable='true'], [role='switch'], button")) return;
      const k = keyFromEvent(e);
      if (!k) return;
      e.preventDefault();
      press(k);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  // The laser dot follows the pointer anywhere on the stage, hidden again when
  // it leaves. A plain listener rather than React's: the calculator's screen is
  // portalled in from the shell, so its pointer events go up the shell's React
  // tree and never reach the stage's own handlers.
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stage.current;
    if (!open || !laser || !el) return;
    const move = (e: PointerEvent) => setDot({ x: e.clientX, y: e.clientY });
    const off = () => setDot(null);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", off);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", off);
      off();
    };
  }, [open, laser]);

  const snap = host!().snapshot();
  const where = snap.view === "doc" ? `${pageLabel(snap.doc, snap.doc.active)} · ${snap.doc.title}` : "Home";
  const toggle = (set: (v: boolean) => void) => (v: boolean) => {
    cue("toggle", { direction: v ? "forward" : "back" });
    set(v);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="presenter"
          role="region"
          aria-label="Presenter"
          initial={{ opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1, transition: { type: "spring", duration: 0.45, bounce: 0 } }}
          exit={{ opacity: 0, scale: 0.985, transition: { duration: 0.18, ease: [0.23, 1, 0.32, 1] } }}
          className="dark fixed inset-0 z-40 flex flex-col bg-[#0b0b0c] font-sans text-foreground"
        >
          <header
            // A mouse click on a control here shouldn't keep the keyboard: the
            // calculator's keys ignore keys aimed at a button, and the screen and
            // keypad cancel their mousedown, so focus would stay on the switch
            // and typing would go nowhere. A key press (detail 0) keeps its focus.
            onClickCapture={(e) => {
              if (e.detail) (e.target as HTMLElement).closest("button")?.blur();
            }}
            className="flex flex-wrap items-center gap-3 border-b border-white/[0.06] px-4 py-2.5"
          >
            <AddonIcon id="presenter" size={32} />
            <div className="mr-auto min-w-0">
              <h2 className="text-sm font-semibold">Presenter</h2>
              <p className="truncate text-xs text-muted-foreground">{where}</p>
            </div>
            {link && (
              <Tabs
                value={mirrored ? "handheld" : "axiom"}
                onValueChange={(v) => {
                  cue("select");
                  setSource(v);
                }}
                variant="segment"
              >
                <TabsList aria-label="What to show">
                  <TabsTrigger value="axiom">Axiom</TabsTrigger>
                  <TabsTrigger value="handheld">Handheld</TabsTrigger>
                </TabsList>
              </Tabs>
            )}
            <div className={cn("flex items-center gap-1", mirrored && "hidden")}>
              <Tooltip content="Previous page" side="bottom">
                <Button variant="ghost" size="icon" aria-label="Previous page" onClick={() => press({ k: "prevPage" })}>
                  <ChevronLeft size={16} />
                </Button>
              </Tooltip>
              <Tooltip content="Next page" side="bottom">
                <Button variant="ghost" size="icon" aria-label="Next page" onClick={() => press({ k: "nextPage" })}>
                  <ChevronRight size={16} />
                </Button>
              </Tooltip>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              {!mirrored && <Switch label="Keystrokes" checked={showKeys} onCheckedChange={toggle(setShowKeys)} />}
              {/* A phone has no room for a keypad beside the screen; its own keyboard still drives it. */}
              <span className={cn("max-md:hidden", mirrored && "hidden")}>
                <Switch label="Keypad" checked={showPad} onCheckedChange={toggle(setShowPad)} />
              </span>
              <Switch label="Laser" checked={laser} onCheckedChange={toggle(setLaser)} />
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="rounded-full"
              onClick={() => {
                cue("close");
                setSurface("off");
              }}
            >
              <X size={15} aria-hidden /> Exit
            </Button>
          </header>

          <div
            ref={stage}
            className={cn(
              "relative flex min-h-0 flex-1 items-center justify-center gap-6 p-6",
              // The dot is the pointer, so its arrow goes with it: over the screen
              // and the keypad too, whose buttons carry their own cursor and so
              // don't take the stage's.
              laser && "cursor-none [&_*]:cursor-none!",
            )}
          >
            <div
              ref={onLiveSlot}
              className={cn(
                "overflow-hidden rounded-[6px] shadow-2xl ring-1 ring-white/10",
                // Kept, not unmounted, so Axiom's screen stays in its slot for switching back.
                mirrored && "hidden",
                // A phone has no room for both: the screen takes the width and the
                // keypad folds away (the phone's own keyboard still drives it).
                showPad && "[--pad:0px] md:[--pad:calc(min(22rem,30vw)+1.5rem)]",
              )}
              // As big as the window allows at 4:3, leaving room for the header, the
              // keycaps and the keypad (--pad above, 0 when there's no room for it).
              style={{ width: `min(100% - var(--pad, 0px), (100dvh - 10rem) * 4 / 3)` }}
            />
            {mirrored && (
              <div className="w-[min(100%,(100dvh-10rem)*4/3)]">
                <ScreenView link={link} busy={false} />
              </div>
            )}
            {showPad && keypad && !mirrored && (
              <div className="@container hidden w-[min(22rem,30vw)] shrink-0 md:block">
                <Keypad
                  {...keypad}
                  onKey={(k) => {
                    keypad.onKey(k);
                    shown([k]);
                  }}
                  onKeys={(ks) => {
                    keypad.onKeys(ks);
                    shown(ks);
                  }}
                />
              </div>
            )}
            {laser && dot && (
              <span
                aria-hidden
                className="pointer-events-none fixed z-50 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 shadow-[0_0_12px_4px_rgba(239,68,68,0.75),0_0_32px_10px_rgba(239,68,68,0.35)]"
                style={{ left: dot.x, top: dot.y }}
              />
            )}
          </div>

          <div aria-live="off" className="pointer-events-none flex h-16 items-center justify-center gap-2 pb-4">
            <AnimatePresence initial={false}>
              {showKeys &&
                !mirrored &&
                caps.map((c) => (
                  <motion.kbd
                    key={c.id}
                    layout
                    initial={{ opacity: 0, y: 10, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, scale: 1, transition: { type: "spring", duration: 0.3, bounce: 0.2 } }}
                    exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
                    className="rounded-lg border border-white/15 bg-white/[0.08] px-3 py-1.5 font-sans text-lg font-medium shadow-[inset_0_-2px_0_rgba(255,255,255,0.08)]"
                  >
                    {c.label}
                  </motion.kbd>
                ))}
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
