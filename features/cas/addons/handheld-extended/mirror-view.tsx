// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The handheld's screen, live: what it's showing now, saved as a picture,
 * recorded as a clip, or put on a projector for a room. A teacher demos the
 * real calculator this way, not the browser's copy of it.
 *
 * The calculator answers one request at a time, so the poll is slow (a few a
 * second), pauses while anything else uses the cable, and stops when the view
 * is closed.
 */
import { useCallback, useRef, useState } from "react";
import { Camera, Circle, Expand, Pause, Play, Square } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { Tooltip } from "@/components/motion/tooltip";
import { cn } from "@/lib/utils";
import { cue } from "../../sound";
import { toast } from "../../toast";
import type { HandheldLink } from "../api";
import { pngOf, save, stamp, useMirror, useRecording } from "./mirror";

function Action({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip content={label} side="bottom">
      <Button variant="ghost" size="icon" aria-label={label} onClick={onClick} disabled={disabled} className="[&_svg]:size-4">
        {children}
      </Button>
    </Tooltip>
  );
}

/**
 * The screen itself, in its bezel. `busy` holds the poll back while the link
 * is doing something else, which is what keeps a transfer from stuttering.
 */
export function ScreenView({
  link,
  busy,
  live = true,
  onCanvas,
  className,
}: {
  link: HandheldLink | null;
  busy: boolean;
  live?: boolean;
  onCanvas?: (el: HTMLCanvasElement | null) => void;
  className?: string;
}) {
  const { canvas, frame, error, hz } = useMirror(link, Boolean(link) && live, busy);

  return (
    <div className={cn("relative", className)}>
      <div className="overflow-hidden rounded-[0.6rem] bg-[#0a0f0d] p-[3%] shadow-[inset_0_2px_6px_rgba(0,0,0,0.8),0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-white/[0.08]">
        <div className="relative overflow-hidden rounded-[2px] bg-[#c8d6c0]" style={{ aspectRatio: "4 / 3" }}>
          <canvas
            ref={(el) => {
              canvas.current = el;
              onCanvas?.(el);
            }}
            className="absolute inset-0 size-full"
            role="img"
            aria-label="The handheld's screen"
          />
          {!frame && !error && (
            <div className="absolute inset-0 grid place-items-center">
              <span className="animate-pulse text-[12px] font-medium tracking-[0.18em] text-[#3a4a38] uppercase">Waiting for the screen</span>
            </div>
          )}
          {error && (
            <div className="absolute inset-0 grid place-items-center bg-[#0a0f0d]/85 p-4 text-center">
              <p className="text-[12px] leading-relaxed text-white/70">{error}</p>
            </div>
          )}
        </div>
      </div>
      {frame && (
        <div className="pointer-events-none absolute right-1.5 bottom-1.5 flex items-center gap-1.5 rounded-full bg-black/75 px-2 py-0.5 text-[12px] font-medium text-white backdrop-blur-sm">
          <span aria-hidden className={cn("size-1.5 rounded-full", busy || !live ? "bg-amber-400" : "bg-emerald-400")} />
          {!live ? "paused" : busy ? "held" : `${hz.toFixed(1)}/s`}
        </div>
      )}
    </div>
  );
}

/** The Screen tab: the live view, its actions, and the projector. */
export function MirrorTab({ link, busy, onProject }: { link: HandheldLink | null; busy: boolean; onProject: () => void }) {
  const [paused, setPaused] = useState(false);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const get = useCallback(() => canvas.current, []);
  const rec = useRecording(get);

  if (!link) return null;

  const grab = async () => {
    if (!canvas.current) return toast("The screen hasn't arrived yet.");
    try {
      save(await pngOf(canvas.current), stamp(link.info.name, "png"));
      cue("success", { emphasis: "subtle" });
      toast.success("Saved the handheld's screen");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const toggleRecord = async () => {
    if (rec.running) {
      const blob = await rec.stop();
      cue("close");
      if (blob) {
        save(blob, stamp(link.info.name, "webm"));
        toast.success(`Saved ${rec.seconds}s of the screen`);
      }
    } else {
      rec.start();
      cue("open", { emphasis: "subtle" });
    }
  };

  return (
    <div className="grid gap-3 p-3">
      <ScreenView link={link} busy={busy} live={!paused} />

      <div className="flex flex-wrap items-center gap-1">
        <Action
          label={paused ? "Resume the live screen" : "Pause the live screen"}
          onClick={() => {
            setPaused((p) => !p);
            cue("toggle", { direction: paused ? "forward" : "back" });
          }}
        >
          {paused ? <Play /> : <Pause />}
        </Action>
        <Action label="Save this screen as a picture" onClick={() => void grab()} disabled={paused}>
          <Camera />
        </Action>
        <Action label={rec.running ? "Stop recording" : "Record the screen"} onClick={() => void toggleRecord()} disabled={paused}>
          {rec.running ? <Square className="fill-current" /> : <Circle />}
        </Action>
        <Action
          label="Project it full screen"
          onClick={() => {
            cue("open");
            onProject();
          }}
        >
          <Expand />
        </Action>
        <span className="flex-1" />
        {rec.running && (
          <span className="flex items-center gap-1.5 text-[12px] font-medium tabular-nums text-red-400">
            <span aria-hidden className="size-2 animate-pulse rounded-full bg-red-500" />
            {Math.floor(rec.seconds / 60)}:{String(rec.seconds % 60).padStart(2, "0")}
          </span>
        )}
      </div>

      <p className="text-[12px] leading-relaxed text-muted-foreground">
        {paused
          ? "Paused. The calculator is free for other work."
          : "The calculator's own screen, about three times a second, one frame at a time. A transfer pauses it rather than fighting it for the cable."}
      </p>
    </div>
  );
}
