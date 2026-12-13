// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
/**
 * The shell's smaller pieces around and over the screen: a picture of the
 * screen (useScreenPicture, for the Share menu), the engine's pill and dot,
 * notices, the GPL line (shown in Settings), and the dialogs (messages,
 * errors, which sliders to add). Moved out of cas-app.tsx.
 */
import { useEffect, useRef, useState, type ReactNode, type Ref, type RefObject } from "react";
import { motion, useAnimate, useReducedMotionConfig } from "motion/react";
import { toast } from "@/features/cas/toast";
import type { ButtonState } from "@/components/motion/button/stateful";
import { Tooltip } from "@/components/motion/tooltip";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { useWebHaptics } from "@/src/hooks/use-web-haptics";
import { useInstall } from "@/src/install";
import { cn } from "@/shared/lib/utils";
import { EASE_OUT } from "@/lib/ease";
import { cue } from "../sound";
import type { EngineProgress, EngineStatus } from "../engine/client";
import { CheckBox } from "../menus/wizard";
import { download, screenPng } from "./capture";
import { HOME_APPS } from "../files/home";
import { REPO_URL } from "./footer";

/** A dialog's button, in place of OK. */
export type Choice = { label: string; run: () => void };

/** Giac's source; Axiom's is REPO_URL (GPL v3 §5d: an interactive program shows where its source is). */
const GIAC_SOURCE = "https://www-fourier.univ-grenoble-alpes.fr/~parisse/giac.html";

/** The GPL's notices, kept to one quiet line at the foot of Settings, and Install app when the browser offers it. */
export function Legal() {
  const link = "underline decoration-neutral-600 underline-offset-2 transition-colors duration-150 hover:text-neutral-200 hover:decoration-neutral-300";
  const install = useInstall();
  return (
    <p className="max-w-prose m-0 text-[12px] leading-relaxed text-neutral-500 max-w-prose">
      Free software under the{" "}
      {/* A new tab: in the installed app there's no Back button to return from it. */}
      <a href="cas/giac/COPYING" target="_blank" rel="noreferrer" className={cn(link, "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 aria-disabled:opacity-50 aria-disabled:pointer-events-none")}>
        GNU GPL v3
      </a>
      , with no warranty.{" "}
      <a href={REPO_URL} className={cn(link, "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 aria-disabled:opacity-50 aria-disabled:pointer-events-none")}>
        Source
      </a>
      . Maths by{" "}
      <a href={GIAC_SOURCE} className={cn(link, "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 aria-disabled:opacity-50 aria-disabled:pointer-events-none")}>
        Giac
      </a>
      . Not affiliated with Texas Instruments. Axiom v{__APP_VERSION__}.
      {install && (
        <>
          {" "}
          <button type="button" onClick={() => void install()} className={cn(link, "cursor-pointer text-neutral-400", "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}>
            Install app
          </button>
        </>
      )}
    </p>
  );
}

/**
 * A picture of the screen, copied or saved: what Copy image and Download PNG do, wherever they sit
 * (the bar under the screen, or a draft layout's Share menu). copied: Copy's state, which settles
 * back to idle after a moment.
 */
export function useScreenPicture(screen: () => HTMLElement | null, label: string, haptics = true) {
  const [copied, setCopied] = useState<ButtonState>("idle");
  const { trigger } = useWebHaptics();
  // Handheld Setup's Haptics: off means none at all, here too.
  const haptic = (t: Parameters<typeof trigger>[0]) => haptics && trigger(t);
  useEffect(() => {
    if (copied !== "success" && copied !== "error") return;
    const t = setTimeout(() => setCopied("idle"), 1800);
    return () => clearTimeout(t);
  }, [copied]);
  const take = async () => {
    const el = screen();
    if (!el) throw new Error("No screen");
    return screenPng(el, 3);
  };
  const copy = async () => {
    setCopied("loading");
    try {
      const blob = await take();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      haptic("success");
      cue("success");
      setCopied("success");
    } catch {
      haptic("error");
      cue("error");
      setCopied("error");
    }
  };
  const save = async (report: (progress: number) => void) => {
    try {
      const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
      report(0.2);
      const png = await take();
      report(0.9);
      download(png, `cas-${label}-${stamp}.png`);
      haptic("success");
      cue("success");
    } catch (e) {
      // The button only falls back to Download, so the reason is said here.
      haptic("error");
      toast.error("Couldn't make the image.");
      throw e;
    }
  };
  return { copied, copy, save };
}

const ENGINE_TEXT: Record<EngineStatus, string> = {
  loading: "Loading engine",
  busy: "Working",
  ready: "Engine ready",
  failed: "Engine didn't load. Reload to retry",
};

function PillContent({ status }: { status: EngineStatus }) {
  const dot = status === "failed" ? "bg-signalRed" : status === "loading" ? "bg-neutral-500" : "bg-emerald-400";
  const text = ENGINE_TEXT[status];
  return (
    <>
      <span aria-hidden className={cn("size-1.5 rounded-full transition-colors duration-200", dot)} />
      {/* A phone's header is only as wide as the calculator: the dot says it there. */}
      <span className="max-sm:sr-only">{status === "loading" || status === "busy" ? <TextShimmer>{text}</TextShimmer> : text}</span>
    </>
  );
}

/**
 * The engine's state, as a pill: Giac is 19 MB, so the first load takes a moment.
 * When a cached engine comes up under it, a ripple says it's ready (the first
 * visit's loading screen says so by flying into it instead, while it's hidden).
 */
/** dot: a draft layout's engine (screen/layouts.tsx): only its dot while it's ready, the whole pill otherwise. */
export function EnginePill({ status, ref, hidden, dot }: { status: EngineStatus; ref?: Ref<HTMLSpanElement>; hidden?: boolean; dot?: boolean }) {
  const reduce = useReducedMotionConfig();
  const [ripple, setRipple] = useState(false);
  const seen = useRef(false);
  const up = status === "ready" || status === "busy";
  useEffect(() => {
    // The first load only: switching problems restarts the engine too.
    if (!up || seen.current) return;
    seen.current = true;
    if (!hidden && !reduce) setRipple(true);
  }, [up, hidden, reduce]);
  if (dot && up)
    return (
      <Tooltip content={ENGINE_TEXT[status]} side="bottom">
        <span ref={ref} tabIndex={0} className={cn("relative grid size-6 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-focus", hidden && "invisible")}>
          <span aria-hidden className="size-2 rounded-full bg-emerald-400" />
          <span className="sr-only">{ENGINE_TEXT[status]}</span>
          {ripple && (
            <motion.span
              aria-hidden
              className="pointer-events-none absolute inset-1.5 rounded-full"
              initial={{ boxShadow: "0 0 0 0px rgba(52, 211, 153, 0.45)" }}
              animate={{ boxShadow: "0 0 0 10px rgba(52, 211, 153, 0)" }}
              transition={{ duration: 0.9, ease: EASE_OUT }}
              onAnimationComplete={() => setRipple(false)}
            />
          )}
        </span>
      </Tooltip>
    );
  return (
    <span
      ref={ref}
      className={cn(
        "relative inline-flex h-8 items-center gap-2 rounded-full border border-border bg-card px-3 text-[12px] font-medium whitespace-nowrap text-muted-foreground",
        hidden && "invisible",
      )}
    >
      <PillContent status={status} />
      {ripple && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute -inset-px rounded-full"
          // emerald-400, the ready dot's colour
          initial={{ boxShadow: "0 0 0 0px rgba(52, 211, 153, 0.45)" }}
          animate={{ boxShadow: "0 0 0 10px rgba(52, 211, 153, 0)" }}
          transition={{ duration: 0.9, ease: EASE_OUT }}
          onAnimationComplete={() => setRipple(false)}
        />
      )}
    </span>
  );
}

const GIAC_URL = new URL(`${import.meta.env.BASE_URL}cas/giac/1.9.0/giacwasm.js`, location.href).href;
const ICON_URL = `${import.meta.env.BASE_URL}icon.svg`;
const mb = (n: number) => (n / 1e6).toFixed(1);

/**
 * The first visit's loading screen: Giac's 19 MB download, then the screen
 * shrinks into the engine pill and flies to its place in the header. An engine
 * already in the offline cache loads in a moment, so it never comes up; nor
 * does one the browser's own cache hands over at once.
 *
 * The Home screen's seven apps sit under the name, dim, and each lights in its
 * own colour as the download passes its seventh: the colour is the progress, not
 * decoration, and a reader who can't see colour has the bar and the megabytes.
 */
export function LoadingScreen({
  status,
  progress,
  pill,
  onCover,
}: {
  status: EngineStatus;
  progress: EngineProgress | null;
  /** The header's engine pill, which the screen becomes. */
  pill: RefObject<HTMLSpanElement | null>;
  /** Whether the screen stands in for the pill, which hides meanwhile. */
  onCover: (covering: boolean) => void;
}) {
  const [cold, setCold] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [phase, setPhase] = useState<"wait" | "cover" | "leave" | "gone">("wait");
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reduce = useReducedMotionConfig();
  useEffect(() => {
    const hit = typeof caches === "undefined" ? Promise.resolve(undefined) : caches.match(GIAC_URL, { ignoreVary: true });
    hit.then((r) => setCold(!r), () => setCold(true));
  }, []);
  const loading = status === "loading";
  const downloading = progress !== null && progress.loaded < progress.total;
  if (downloading && !downloaded) setDownloaded(true);
  // Switching problems restarts the engine too: only the page's first load gets the screen.
  if (phase === "wait" && !loading) setPhase("gone");
  // Until the first progress report it's unknown whether the download will be quick.
  else if (phase === "wait" && cold && (progress === null || downloaded)) setPhase("cover");
  else if (phase === "cover" && !loading) setPhase("leave");
  // It came from the browser's cache at once after all: no screen, no flight.
  else if (phase === "cover" && progress !== null && !downloaded) setPhase("wait");
  const covering = phase === "cover" || phase === "leave";
  useEffect(() => onCover(covering), [covering, onCover]);

  useEffect(() => {
    if (phase !== "leave") return;
    let stopped = false;
    const done = () => {
      if (!stopped) setPhase("gone");
    };
    const target = pill.current;
    const r = target?.getBoundingClientRect();
    // Reduced motion, or no pill on show (AI mode): a plain fade.
    const controls =
      reduce || !target || !r?.width
        ? animate(scope.current, { opacity: 0 }, { duration: 0.3 })
        : animate([
            ["[data-ls=content]", { opacity: 0, scale: 0.96 }, { duration: 0.15, at: 0 }],
            [
              scope.current,
              {
                top: [0, (innerHeight - r.height) / 2],
                left: [0, (innerWidth - r.width) / 2],
                width: [innerWidth, r.width],
                height: [innerHeight, r.height],
                borderRadius: [0, r.height / 2],
                backgroundColor: getComputedStyle(target).backgroundColor,
                borderColor: getComputedStyle(target).borderTopColor,
              },
              { duration: 0.5, ease: EASE_OUT, at: 0 },
            ],
            ["[data-ls=pill]", { opacity: 1 }, { duration: 0.2, at: 0.3 }],
            [scope.current, { top: r.top, left: r.left }, { type: "spring", duration: 0.6, bounce: 0.15, at: 0.55 }],
          ]);
    controls.then(done);
    return () => {
      stopped = true;
      controls.stop();
    };
  }, [phase, animate, scope, pill, reduce]);

  if (!covering) return null;
  const fetching = progress === null || downloading;
  const loaded = progress?.loaded ?? 0;
  const total = progress?.total ?? 1;
  const share = fetching ? loaded / total : 1;
  return (
    <div ref={scope} className="fixed inset-0 z-50 overflow-hidden border border-transparent bg-background">
      <div data-ls="content" className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
        <img src={ICON_URL} alt="" className="size-16 rounded-2xl shadow-[0_0_0_1px_rgba(255,255,255,0.06),0_16px_48px_rgba(0,0,0,0.36)]" />
        <h1 className="mt-5 text-[28px] font-semibold tracking-[-0.03em] text-ink">Axiom</h1>
        <p className="mt-1 text-[14px] text-muted-foreground">A CAS calculator in your browser</p>

        <ul aria-hidden className="mt-10 flex gap-2.5">
          {HOME_APPS.map((app, i) => {
            const lit = share >= (i + 1) / HOME_APPS.length;
            return (
              <li key={app.app} className="relative grid size-10 place-items-center overflow-hidden rounded-[10px] border border-white/[0.08] bg-white/[0.03] [&_svg]:size-5">
                {/* Unlit: the glyph in outline grey. Lit: the app's own colour fades up over it. */}
                <span className="text-white/25">{app.glyph}</span>
                <motion.span
                  className="absolute inset-0 grid place-items-center text-white"
                  style={{ background: app.colour }}
                  initial={false}
                  animate={{ opacity: lit ? 1 : 0, scale: lit || reduce ? 1 : 0.9 }}
                  transition={{ duration: reduce ? 0 : 0.24, ease: EASE_OUT }}
                >
                  {app.glyph}
                </motion.span>
              </li>
            );
          })}
        </ul>

        <div className="mt-8 w-72 max-w-full">
          <div
            role="progressbar"
            aria-label="Downloading the maths engine"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={loaded}
            aria-valuetext={`${mb(loaded)} of ${mb(total)} MB`}
            className="h-1 overflow-hidden rounded-full bg-white/[0.08]"
          >
            <div
              className="h-full origin-left rounded-full bg-focus transition-transform duration-150 ease-out motion-reduce:transition-none"
              style={{ transform: `scaleX(${share})` }}
            />
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-4 text-[13px]">
            <span className="text-neutral-300">{fetching ? "Downloading the maths engine" : <TextShimmer>Starting the engine</TextShimmer>}</span>
            {fetching && progress && (
              <span className="tabular-nums text-muted-foreground">
                {mb(loaded)} / {mb(total)} MB
              </span>
            )}
          </div>
        </div>

        <p className="mt-10 max-w-xs text-[12px] leading-relaxed text-neutral-400">Just this once. After this, Axiom starts straight from your device, even offline.</p>
      </div>
      {/* What the pill says, faded in as the screen reaches its size. */}
      <div aria-hidden data-ls="pill" className="absolute inset-0 flex items-center justify-center gap-2 whitespace-nowrap text-[12px] font-medium text-muted-foreground opacity-0">
        <PillContent status={status} />
      </div>
    </div>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute bottom-[1.5cqw] right-[3.5cqw] text-[2.8cqw] text-casLabel">
      {children}
    </div>
  );
}

/** The handheld's error box: a centred panel with the message and OK. */
export type SliderAsk = { names: string[]; on: boolean[]; focus: number };

/**
 * Create Sliders, after graphing with variables that have no value: a box
 * for each, all ticked. Space or a click ticks and unticks, the arrows move
 * between boxes, Enter is OK.
 */
export function SliderPrompt({
  ask,
  onToggle,
  onAnswer,
}: {
  ask: SliderAsk;
  onToggle: (i: number) => void;
  onAnswer: (yes: boolean) => void;
}) {
  return (
    <div className="absolute inset-0 flex items-center justify-center font-casui text-[3.9cqw]">
      <div className="animate-pop">
        <div role="dialog" aria-label="Create Sliders" className="border border-casRule bg-casScreen px-[2cqw] py-[1.6cqw]">
          <div className="pb-[2.4cqw] text-[4.3cqw] font-bold">Create Sliders</div>
          <div className="pb-[1.4cqw] text-casLabel">Create a slider for:</div>
          {ask.names.map((n, i) => (
            <button
              key={n}
              type="button"
              tabIndex={-1}
              role="checkbox"
              aria-checked={ask.on[i]}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onToggle(i)}
              className={cn(
                "mb-[1.2cqw] flex items-center gap-[1.4cqw] border-[0.4cqw] p-[0.6cqw] text-casLabel",
                i === ask.focus ? "border-casSelect" : "border-transparent",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}
            >
              <CheckBox on={Boolean(ask.on[i])} />
              {n}
            </button>
          ))}
          <div className="flex justify-end gap-[2cqw] pt-[1cqw]">
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onAnswer(true)}
              className="border-[0.25cqw] border-casRule px-[4.4cqw] py-[1cqw] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none"
            >
              OK
            </button>
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onAnswer(false)}
              className="px-[2cqw] py-[1cqw] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The handheld's Error and Warning boxes: bold title, the message in grey (a
 * blank line between paragraphs), a centred blue OK, the box sized to its
 * text.
 * A long message scrolls between two rules, one under the title and one
 * over the OK.
 */
export function MessageDialog({
  title,
  lines,
  onClose,
  onCancel,
  buttons,
}: {
  title: string;
  lines: string[];
  onClose: () => void;
  onCancel?: () => void;
  /** Choices in place of OK (and Cancel): the first is Enter's. */
  buttons?: Choice[];
}) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-casInk/20">
      <div
        role="alertdialog"
        aria-label={title}
        className="flex max-h-[90%] min-w-[40%] max-w-[92%] animate-pop flex-col border border-casInk bg-casScreen font-casui text-[3.3cqw]"
      >
        <div className="px-[2.4cqw] pt-[1.6cqw] text-[3.8cqw] font-bold text-casInk">{title}</div>
        <div className={cn("overflow-y-auto px-[2.4cqw] py-[2cqw] text-casLabel", lines.length > 3 && "mt-[1cqw] border-y border-casRule")}>
          {lines.map((l, i) => (l ? <p key={i}>{l}</p> : <p key={i} aria-hidden className="h-lh" />))}
        </div>
        <div className="flex justify-center gap-[2cqw] py-[1.6cqw]">
          {buttons?.map((b, i) => (
            <button
              key={b.label}
              type="button"
              onClick={b.run}
              className={cn(i === 0 ? "bg-casSelect px-[4cqw] py-[1cqw] text-casScreen" : "border-[0.25cqw] border-casRule px-[3cqw] py-[1cqw] text-casInk", "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}
            >
              {b.label}
            </button>
          ))}
          {!buttons && (
          <button type="button" onClick={onClose} className="bg-casSelect px-[5cqw] py-[1cqw] text-casScreen focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none">
            OK
          </button>
          )}
          {onCancel && !buttons && (
            <button type="button" onClick={onCancel} className="border-[0.25cqw] border-casRule px-[3cqw] py-[1cqw] text-casInk focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none">
              Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ErrorDialog({ message, onClose }: { message: string; onClose: () => void }) {
  const [title, ...rest] = message.split(": ");
  return <MessageDialog title={title ?? message} lines={[rest.join(": ") || message]} onClose={onClose} />;
}
