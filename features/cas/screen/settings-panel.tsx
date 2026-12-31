// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The page's Settings (the header's gear): the same per-browser setup as
 * Handheld Setup, reachable without the calculator, plus what only the page
 * has: the sounds' volume, keeping My Documents safe from the browser's
 * clean-ups, the keyboard shortcuts, and the GPL's notices (Legal). Every
 * change is saved at once.
 */
import { InlineSlider } from "@/components/motion/range-slider-inline";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { StatefulButton, type ButtonState } from "@/components/motion/button/stateful";
import { CenterMorphModal, CenterMorphModalContent } from "@/components/motion/center-morph-modal";
import { Checkbox } from "@/components/motion/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/motion/radio";
import { cue } from "../sound";
import { BackupSettings } from "./backup-settings";
import { Legal } from "./dialogs";
import { THEMES, THEME_IDS, type Preview, type ThemeId } from "./themes";
import { MATH_FONTS, MATH_FONT_IDS, type MathFont } from "../math/font";
import { PTT } from "../state/ptt";
import { SETUP_OPTIONS, type Setup } from "../state/setup";

const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);
const CTRL = MAC ? "⌘" : "Ctrl";

/** keys.ts → keyFromEvent, in words. Ctrl+T and Ctrl+Tab are left out: browsers keep those for their tabs. */
const SHORTCUTS: [string[], string][] = [
  [["Enter"], "Evaluate"],
  [[CTRL, "Enter"], "Evaluate as a decimal"],
  [[CTRL, "M"], "Menu"],
  [["Shift", "F10"], "Context menu"],
  [[CTRL, "K"], "Document menu"],
  [[CTRL, "Shift", "K"], "Command palette"],
  [[CTRL, "I"], "Add a page"],
  [[CTRL, "←"], "Previous page"],
  [[CTRL, "→"], "Next page"],
  [[CTRL, "H"], "Home"],
  [[CTRL, "S"], "Save"],
  [[CTRL, "Z"], "Undo"],
  [[CTRL, "Y"], "Redo"],
  [[CTRL, "/"], "Fraction"],
  [[CTRL, "R"], "Square root"],
  [["Shift", "←"], "Select"],
  [["↑"], "Earlier entries"],
  [["Tab"], "Next field"],
  [["Esc"], "Close or go back"],
];

function Section({ title, children }: { title: string; children: (labelId: string) => ReactNode }) {
  const id = useId();
  return (
    <section className="grid gap-2">
      <h3 id={id} className="text-sm font-medium">
        {title}
      </h3>
      {children(id)}
    </section>
  );
}

function Choice<T extends string>({ labelId, value, options, onChange }: { labelId: string; value: T; options: readonly T[]; onChange: (v: T) => void }) {
  return (
    <RadioGroup orientation="horizontal" aria-labelledby={labelId} value={value} onValueChange={(v) => onChange(v as T)}>
      {options.map((o) => (
        <RadioGroupItem key={o} value={o} label={o} />
      ))}
    </RadioGroup>
  );
}

/** A theme's layout at a glance: the page, the screen and keys, and where its bar sits. */
function Diagram({ p }: { p: Preview }) {
  const beside = p.keys === "beside";
  return (
    <div aria-hidden className="relative h-12 w-16 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/10 ring-inset" style={{ background: p.page }}>
      {/* The screen, and the keys beside it or under it. */}
      <div className="absolute rounded-[2px] bg-white/85" style={{ left: 6, right: beside ? 16 : 6, top: 8, bottom: beside ? 8 : 18 }} />
      <div className="absolute flex gap-[2px] rounded-[2px] p-[2px]" style={{ background: p.key, ...(beside ? { left: 48, right: 6, top: 8, bottom: 8, flexDirection: "column" } : { left: 6, right: 6, top: 30, bottom: 10, flexDirection: "row" }) }}>
        {[0, 1, 2, 3].map((n) => (
          <span key={n} className="flex-1 rounded-[1px] bg-black/25" />
        ))}
      </div>
      {/* The bar: the theme's own accent, where that theme puts it. */}
      {p.bar === "under" && <span className="absolute right-2 bottom-[3px] left-2 h-[3px] rounded-[1px]" style={{ background: p.accent }} />}
      {p.bar === "above" && <span className="absolute top-[3px] right-2 left-2 h-[3px] rounded-[1px]" style={{ background: p.accent }} />}
      {p.bar === "dock" && <span className="absolute bottom-[3px] left-1/2 h-[5px] w-7 -translate-x-1/2 rounded-full" style={{ background: p.accent }} />}
      {p.bar === "island" && <span className="absolute top-[2px] left-1/2 h-[5px] w-6 -translate-x-1/2 rounded-full" style={{ background: p.accent }} />}
      {p.bar === "header" && <span className="absolute inset-x-0 top-0 h-[6px] rounded-none" style={{ background: p.accent }} />}
      {p.bar === "rail" && <span className="absolute top-1/2 left-[2px] h-6 w-[4px] -translate-y-1/2 rounded-full" style={{ background: p.accent }} />}
    </div>
  );
}

/**
 * The themes and the maths faces, as two rows of tiles. Picking one redraws the
 * page behind this dialog, so the student sees the real thing rather than a picture.
 */
function Look({ theme, onPickTheme, mathFont, onPickMathFont }: { theme: ThemeId; onPickTheme: (id: ThemeId) => void; mathFont: MathFont; onPickMathFont: (f: MathFont) => void }) {
  return (
    <>
      <Section title="Theme">
        {() => (
          <>
            <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
              {THEME_IDS.map((id) => {
                const t = THEMES[id];
                const on = id === theme;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      if (on) return;
                      cue("select");
                      onPickTheme(id);
                    }}
                    className={`flex flex-col items-center gap-1.5 rounded-xl border p-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-focus/60 ${
                      on ? "border-white/25 bg-white/[0.07]" : "border-white/[0.07] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.05]"
                    } active:opacity-80 disabled:opacity-50 disabled:pointer-events-none`}
                  >
                    <Diagram p={t.preview} />
                    <span className="flex items-center gap-1 text-xs">
                      {t.name}
                      {on && <Check size={11} aria-hidden className="text-emerald-400" />}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">{THEMES[theme].blurb}</p>
          </>
        )}
      </Section>

      <Section title="Maths font">
        {() => (
          <>
            <div role="radiogroup" aria-label="Maths font" className="grid gap-2">
              {MATH_FONT_IDS.map((f) => {
                const on = f === mathFont;
                return (
                  <button
                    key={f}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      if (on) return;
                      cue("select");
                      onPickMathFont(f);
                    }}
                    className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-focus/60 ${
                      on ? "border-white/25 bg-white/[0.07]" : "border-white/[0.07] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.05]"
                    } active:opacity-80 disabled:opacity-50 disabled:pointer-events-none`}
                  >
                    {/* The face itself: a variable in italic (the part that differs most), a symbol only the maths companion has. */}
                    <span aria-hidden className="min-w-0 flex-1 truncate text-[19px] leading-tight" style={{ fontFamily: MATH_FONTS[f] }}>
                      <i>x</i>² + √2 ≤ α
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="text-sm font-medium">{f}</span>
                      {on && <Check size={13} aria-hidden className="text-emerald-400" />}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">Libertinus is drawn for maths: its italic is a true italic, and its maths symbols share its shapes.</p>
          </>
        )}
      </Section>
    </>
  );
}

/** Asks the browser to keep this site's storage (My Documents in IndexedDB) when the disk runs low. */
function KeepDocuments() {
  const storage = typeof navigator === "undefined" ? undefined : navigator.storage;
  const [kept, setKept] = useState(false);
  const [state, setState] = useState<ButtonState>("idle");
  useEffect(() => {
    void storage?.persisted?.().then(setKept, () => undefined);
  }, [storage]);
  if (!storage?.persist) return null;
  return (
    <Section title="Documents">
      {() =>
        kept ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Check size={14} aria-hidden className="text-emerald-400" />
            This browser keeps your documents, even when the disk is nearly full.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Browsers can delete a site's saved files when the disk is nearly full. Ask this one to keep My Documents.
            </p>
            <StatefulButton
              variant="secondary"
              size="sm"
              state={state}
              loadingText="Asking"
              errorText="The browser said no"
              className="justify-self-start"
              onClick={() => {
                setState("loading");
                void storage.persist().then(
                  (ok) => (ok ? setKept(true) : setState("error")),
                  () => setState("error"),
                );
              }}
            >
              Keep documents
            </StatefulButton>
            {state === "error" && (
              <p className="text-xs text-muted-foreground">Some browsers decide by themselves. Installing the app, or bookmarking the page, usually changes their mind.</p>
            )}
          </>
        )
      }
    </Section>
  );
}

export function SettingsPanel({
  open,
  onOpenChange,
  setup,
  onChange,
  extraShortcuts = [],
  theme,
  onPickTheme,
  onDownloadBackup,
  atBackup = false,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  setup: Setup;
  onChange: (next: Setup) => void;
  /** The packs' key combinations (extend.ts), after Axiom's own. */
  extraShortcuts?: [string[], string][];
  /** The page's theme, and what picks a new one (screen/themes.ts). */
  theme: ThemeId;
  onPickTheme: (id: ThemeId) => void;
  /** Back Up Everything: the zip, for Backup. */
  onDownloadBackup: () => void;
  /** Open with Backup in view: a notice about it brought the student here. */
  atBackup?: boolean;
}) {
  const set = <K extends keyof Setup>(k: K, v: Setup[K]) => onChange({ ...setup, [k]: v });
  return (
    <CenterMorphModal open={open} onOpenChange={onOpenChange}>
      <CenterMorphModalContent ariaLabel="Settings" showCloseButton className="dark max-w-md font-sans text-foreground">
        <div className="grid max-h-[85vh] gap-5 overflow-y-auto p-5">
          <div className="pr-8">
            <h2 className="text-base font-semibold">Settings</h2>
            <p className="mt-1 text-sm text-muted-foreground">Saved in this browser. Handheld Setup (Home, 5 Settings) has the same ones.</p>
          </div>

          <Look theme={theme} onPickTheme={onPickTheme} mathFont={setup.mathFont} onPickMathFont={(f) => set("mathFont", f)} />

          <Section title="Sound">
            {() => (
              <>
                <Checkbox label="Sounds" checked={setup.sounds} onCheckedChange={(v) => set("sounds", v)} />
                {/* A sample at the new level once it's let go. */}
                <div onPointerUp={() => cue("select")} onKeyUp={() => cue("select")} className={setup.sounds ? undefined : "opacity-40"}>
                  <InlineSlider
                    label="Volume"
                    aria-label="Volume"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(setup.volume * 100)}
                    disabled={!setup.sounds}
                    format={(v) => `${v}%`}
                    formatValueText={(v) => `${v}%`}
                    onValueChange={(v) => set("volume", v / 100)}
                  />
                </div>
              </>
            )}
          </Section>

          <Section title="Haptics">
            {() => <Checkbox label="Vibrate on key presses" description="On phones that can." checked={setup.haptics} onCheckedChange={(v) => set("haptics", v)} />}
          </Section>

          <Section title="Animations">
            {(id) => <Choice labelId={id} value={setup.motion} options={SETUP_OPTIONS.motion} onChange={(v) => set("motion", v)} />}
          </Section>

          <Section title="Text size">{(id) => <Choice labelId={id} value={setup.text} options={SETUP_OPTIONS.text} onChange={(v) => set("text", v)} />}</Section>

          <Section title="Keypad">
            {(id) => (
              <>
                <Checkbox label="Show the keypad" description="On large screens; a phone always shows it." checked={setup.showKeypad} onCheckedChange={(v) => set("showKeypad", v)} />
                <Choice labelId={id} value={setup.keypad} options={SETUP_OPTIONS.keypad} onChange={(v) => set("keypad", v)} />
              </>
            )}
          </Section>

          {/* Compact or the handheld's own, where the keypad goes under the screen. */}
          <Section title="Keypad style on a phone">
            {(id) => <Choice labelId={id} value={setup.keypadStyle} options={SETUP_OPTIONS.keypadStyle} onChange={(v) => set("keypadStyle", v)} />}
          </Section>

          <KeepDocuments />

          {!PTT && <Section title="Backup">{() => <BackupSettings onDownload={onDownloadBackup} bringIntoView={atBackup} />}</Section>}

          <details className="group">
            <summary className="cursor-pointer text-sm font-medium">Keyboard shortcuts</summary>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              {[...SHORTCUTS, ...extraShortcuts.map(([keys, what]): [string[], string] => [keys.map((k) => (k === "Ctrl" ? CTRL : k)), what])].map(([keys, what]) => (
                <div key={what} className="contents">
                  <dt className="flex gap-1">
                    {keys.map((k) => (
                      <kbd key={k} className="rounded border border-border bg-muted/60 px-1.5 font-sans text-xs leading-5">
                        {k}
                      </kbd>
                    ))}
                  </dt>
                  <dd className="m-0 text-muted-foreground">{what}</dd>
                </div>
              ))}
            </dl>
          </details>

          <Legal />
        </div>
      </CenterMorphModalContent>
    </CenterMorphModal>
  );
}
