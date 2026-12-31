// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Notifications: beUI's Animated Toast Stack, one island at the bottom centre,
 * behind a sonner-shaped `toast()` so its ~70 callers stay one-liners. Each
 * toast sounds through cuelume as it arrives or changes status, so a button's
 * tap is followed by its outcome (tap, then success or error).
 */
import { useEffect } from "react";
import { AnimatedToastStack, useAnimatedToastStack } from "@/components/motion/animated-toast-stack";
import type { AnimatedToast, ToastInput, ToastStatus } from "@/components/motion/animated-toast-stack/types";
import { cue } from "./sound";

type Options = { id?: string; duration?: number; action?: { label: string; onClick: () => void } };
type Upsert = (t: ToastInput & { id: string }) => void;

const DURATION = 4200;
let upsert: Upsert | null = null;
let dismiss: ((id: string) => void) | null = null;
// Toasts sent before the stack mounts (the service worker can be quick).
const early: (ToastInput & { id: string })[] = [];
// Only a change of status sounds again, not a loading toast's progress.
const heard = new Map<string, ToastStatus>();
let seq = 0;

const SOUND = {
  neutral: ["attention", "subtle"],
  info: ["attention", "subtle"],
  loading: ["loading", "subtle"],
  success: ["success", "normal"],
  error: ["error", "normal"],
} as const;

/** A long message keeps its first clause as the title and the rest underneath. */
export function splitMessage(message: string): { title: string; description?: string } {
  if (message.length <= 44) return { title: message };
  const m = /^(.{3,56}?)(?:[:.]) +(.+)$/s.exec(message);
  return m ? { title: m[1]!, description: m[2]! } : { title: message.slice(0, 40).replace(/\s+\S*$/, "") + "…", description: message };
}

function show(status: ToastStatus, message: string, o: Options = {}): string {
  const id = o.id ?? `axiom-toast-${++seq}`;
  if (heard.get(id) !== status) {
    const [name, emphasis] = SOUND[status];
    cue(name, { emphasis });
  }
  heard.set(id, status);
  const t = {
    id,
    status,
    ...splitMessage(message),
    // A loading toast stays until it's updated; Infinity is sonner's "stay".
    duration: status === "loading" ? 0 : o.duration === Infinity ? 0 : (o.duration ?? DURATION),
    // Its button pressed, a toast has done its job: it goes, rather than cover what the button opens.
    action: o.action && { label: o.action.label, onClick: () => (dismiss?.(id), o.action!.onClick()) },
  };
  if (upsert) upsert(t);
  else early.push(t);
  return id;
}

export const toast = Object.assign((message: string, o?: Options) => show("neutral", message, o), {
  success: (message: string, o?: Options) => show("success", message, o),
  error: (message: string, o?: Options) => show("error", message, o),
  loading: (message: string, o?: Options) => show("loading", message, o),
});

export function Toaster() {
  const { toasts, setToasts, dismissToast, pause, resume } = useAnimatedToastStack({ defaultDuration: DURATION, limit: 6 });
  useEffect(() => {
    // Upsert in one updater: a loading toast's progress can arrive faster than renders.
    upsert = (t) =>
      setToasts((cur) => {
        const next: AnimatedToast = { dismissible: true, ...t, createdAt: Date.now() };
        return cur.some((x) => x.id === t.id) ? cur.map((x) => (x.id === t.id ? next : x)) : [...cur, next].slice(-6);
      });
    dismiss = dismissToast;
    early.splice(0).forEach(upsert);
    return () => {
      upsert = dismiss = null;
    };
  }, [setToasts, dismissToast]);
  return (
    <AnimatedToastStack
      toasts={toasts}
      onDismiss={dismissToast}
      onPause={pause}
      onResume={resume}
      position="bottom-center"
      placement="fixed"
      classNames={{ description: "line-clamp-none wrap-anywhere" }}
    />
  );
}
