// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The first visit on a phone: which keypad, before the first key is pressed.
 * Compact shrinks the keys to fit under the screen, the touchpad turned into
 * a row of arrows; Classic is the handheld's own keypad, touchpad and all, and the page
 * scrolls to reach its letters. Then the letters: A to Z as the handheld has
 * them, or QWERTY. Each choice shows what it gives: the real keypad, drawn
 * small and inert, so nobody has to try one to see it. Settings and Handheld
 * Setup change either later. `?welcome` opens it on any device.
 */
import { useState, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { CenterMorphModal, CenterMorphModalContent } from "@/components/motion/center-morph-modal";
import { cn } from "@/lib/utils";
import { Keypad } from "../keypad/keypad";
import type { Setup } from "../state/setup";

type Style = Setup["keypadStyle"];
type Layout = Setup["keypad"];

/** A phone's size in CSS px: each preview is drawn at it, then scaled down to its card. */
const W = 390;
const H = 844;
/** How much of the keypad's foot the letters step shows: its letter block, which Compact's bigger keys make taller. */
const LETTERS: Record<Style, number> = { Compact: 176, Classic: 192 };
/** Compact's keys on a phone that size, as `useFitKeys` fits them to its window. */
const KEY_H = 36;

const noop = () => undefined;

/** The keypad as the app draws it, inert: its keys can't be pressed or focused. */
function KeypadAsDrawn({ style, layout }: { style: Style; layout: Layout }) {
  return (
    <div className="@container">
      <Keypad onKey={noop} onKeys={noop} onPanel={noop} onOpen={noop} layout={layout} compact={style === "Compact"} keyHeight={KEY_H} onDeviceKeyboard={noop} />
    </div>
  );
}

/** Something drawn at a phone's width, scaled to `width`, `height` tall at the phone's size. */
function Scaled({ width, height, children, foot }: { width: number; height: number; children: ReactNode; foot?: boolean }) {
  const s = width / W;
  return (
    <div aria-hidden inert className="pointer-events-none relative overflow-hidden rounded-xl bg-bg" style={{ width, height: height * s }}>
      <div className={cn("absolute left-0 flex origin-top-left flex-col", foot ? "justify-end" : "justify-start")} style={{ width: W, height, transform: `scale(${s})` }}>
        {children}
      </div>
    </div>
  );
}

/** A whole phone: the page's header, then the device with its screen over the keypad, as the app lays them out. */
function Phone({ style, layout, width }: { style: Style; layout: Layout; width: number }) {
  return (
    <Scaled width={width} height={H}>
      <div className="flex h-14 shrink-0 items-center px-4 text-[17px] font-semibold text-neutral-100">Axiom</div>
      <div className="mx-2 rounded-[28px] border border-white/[0.07] bg-casBody p-[10px]">
        <div className="aspect-[4/3] overflow-hidden rounded-md bg-casScreen">
          <div className="h-[12%] bg-casBar" />
        </div>
        <KeypadAsDrawn style={style} layout={layout} />
      </div>
      {/* Classic runs past the phone's foot: the fade says the page goes on. */}
      {style === "Classic" && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-bg to-transparent" />}
    </Scaled>
  );
}

/** One of the two: its button's hit area is the whole card, as the picture above its name is a keypad, whose keys are buttons, and a button can't hold others. */
function Option({ name, says, onPick, children, isDefault }: { name: string; says: string; onPick: () => void; children: ReactNode; isDefault?: boolean }) {
  return (
    <div className="relative flex min-w-0 flex-col items-center gap-2.5 rounded-2xl border border-border bg-white/[0.025] p-2.5 text-left transition-colors hover:border-border-strong hover:bg-white/[0.05] has-[>button:focus-visible]:outline-2 has-[>button:focus-visible]:outline-offset-2 has-[>button:focus-visible]:outline-focus has-[>button:active]:opacity-80 motion-reduce:transition-none">
      {children}
      <button
        type="button"
        onClick={onPick}
        // The default is where focus starts, so enter takes it.
        autoFocus={isDefault}
        className="w-full px-1 pb-0.5 text-left outline-none after:absolute after:inset-0 after:rounded-2xl"
      >
        <span className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
          {name}
          {isDefault && <span className="rounded-full bg-white/[0.08] px-2 py-px text-[11px] font-medium text-muted-foreground">Default</span>}
        </span>
        <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{says}</span>
      </button>
    </div>
  );
}

/** The letters the second question starts on, and what closing it keeps. */
const DEFAULT_LETTERS: Layout = "ABC";

/**
 * `onDone` gets the student's two choices: closed on the second question, the
 * keypad picked with the default letters; closed on the first, nothing (the
 * keypad stays as it was).
 */
export function KeypadChoice({ open, setup, onDone }: { open: boolean; setup: Setup; onDone: (choice: { keypadStyle: Style; keypad: Layout } | null) => void }) {
  const [style, setStyle] = useState<Style | null>(null);
  const card = 148;
  return (
    <CenterMorphModal open={open} onOpenChange={(o) => !o && onDone(style ? { keypadStyle: style, keypad: DEFAULT_LETTERS } : null)}>
      <CenterMorphModalContent ariaLabel="Choose your keypad" showCloseButton className="dark max-w-[22rem] font-sans text-foreground">
        <div className="grid max-h-[90dvh] gap-4 overflow-y-auto p-4">
          <div className="pr-8">
            <div className="flex items-center gap-2 text-[12px] font-medium text-muted-foreground tabular-nums">
              {style && (
                <button
                  type="button"
                  onClick={() => setStyle(null)}
                  className="-ml-1 flex items-center gap-0.5 rounded-md px-1 py-0.5 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus active:opacity-80 disabled:opacity-50 disabled:pointer-events-none motion-reduce:transition-none"
                >
                  <ChevronLeft size={14} aria-hidden /> Back
                </button>
              )}
              <span>{style ? "2 of 2" : "1 of 2"}</span>
            </div>
            <h2 className="mt-0.5 text-base font-semibold text-balance">{style ? "Which letters?" : "Which keypad?"}</h2>
            <p className="mt-1 text-sm text-pretty text-muted-foreground">
              {style ? "Where the letters sit on the keypad." : "Pick the one you'd rather use. You can change it any time in Settings."}
            </p>
          </div>
          {!style ? (
            <div className="grid grid-cols-2 gap-2.5">
              <Option name="Classic" says="The TI-Nspire's keypad at full size, touchpad and all. Scroll for the letters." onPick={() => setStyle("Classic")}>
                <Phone style="Classic" layout={setup.keypad} width={card} />
              </Option>
              <Option name="Compact" says="Smaller keys that fit under the screen, the touchpad as arrow keys." onPick={() => setStyle("Compact")}>
                <Phone style="Compact" layout={setup.keypad} width={card} />
              </Option>
            </div>
          ) : (
            <div className="grid gap-2.5">
              {(["ABC", "QWERTY"] as const).map((layout) => (
                <Option
                  key={layout}
                  name={layout}
                  isDefault={layout === DEFAULT_LETTERS}
                  says={layout === "ABC" ? "A to Z, as the handheld has them." : "Where a phone or computer keyboard has them."}
                  onPick={() => onDone({ keypadStyle: style, keypad: layout })}
                >
                  <Scaled width={290} height={LETTERS[style]} foot>
                    <KeypadAsDrawn style={style} layout={layout} />
                  </Scaled>
                </Option>
              ))}
            </div>
          )}
        </div>
      </CenterMorphModalContent>
    </CenterMorphModal>
  );
}
