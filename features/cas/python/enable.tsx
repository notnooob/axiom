// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Python is off until the student turns it on, so a visit that never opens
 * Python never downloads Pyodide (~13.5 MB). The Python icon (Home, the
 * add-page menu) and running a program ask first; turning it on downloads
 * Pyodide once, into the offline cache beside the add-ons (the service
 * worker's "python" entry, scripts/precache.mjs). With no service worker
 * (development, a browser without one) the worker loads it straight away.
 */
import { useState } from "react";
import { Button } from "@/components/motion/button";
import { CenterMorphModal, CenterMorphModalContent } from "@/components/motion/center-morph-modal";
import { cacheAddons } from "@/src/offline";
import { installed } from "../addons/registry";
import { HOME_APPS } from "../files/home";
import { pref, setPref } from "../state/persist";
import { python } from "./runner";

export const pythonOn = () => pref<boolean>("python", false);

/** The size of Pyodide's five files (scripts/copy-pyodide.mjs). shortcut: written by hand, update it with Pyodide. */
const SIZE = "13.5 MB";

/** The worker loading Pyodide itself, when there's no service worker to keep it. */
function load(): Promise<void> {
  const r = python();
  if (r.status === "ready" || r.status === "running") return Promise.resolve();
  if (r.status === "failed") return Promise.reject(new Error("Python didn't load. Reload the page to try again."));
  return new Promise((resolve, reject) => {
    const off = r.on((e) => {
      if (e.type !== "status" || e.status === "loading") return;
      off();
      if (e.status === "failed") reject(new Error("Python didn't load. Reload the page to try again."));
      else resolve();
    });
    r.start();
  });
}

/** Downloads Pyodide and turns Python on. progress: 0 to 1, or null while the size is unknown. Rejects, and stays off, if it fails. */
async function enablePython(progress: (part: number | null) => void): Promise<void> {
  setPref("python", true);
  try {
    if (import.meta.env.PROD && navigator.serviceWorker?.controller) await cacheAddons(installed(), "python", progress);
    else {
      progress(null);
      await load();
    }
  } catch (err) {
    setPref("python", false);
    throw err;
  }
}

const ICON = HOME_APPS.find((a) => a.app === "python")!;

/** Asks to turn Python on; onDone(true) once it's downloaded, onDone(false) if the student says not now. */
export function PythonPrompt({ open, onDone }: { open: boolean; onDone: (on: boolean) => void }) {
  // null: not started; a number: the share downloaded; "busy": downloading, size unknown.
  const [progress, setProgress] = useState<number | "busy" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const downloading = progress !== null;

  const turnOn = async () => {
    setError(null);
    setProgress(0);
    try {
      await enablePython((p) => setProgress(p ?? "busy"));
      setProgress(null);
      onDone(true);
    } catch (err) {
      setProgress(null);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const pct = typeof progress === "number" ? Math.round(progress * 100) : null;
  return (
    <CenterMorphModal open={open} onOpenChange={(o) => !o && !downloading && onDone(false)}>
      <CenterMorphModalContent ariaLabel="Turn on Python" dismissible={!downloading} showCloseButton={!downloading} className="dark max-w-[22rem] font-sans text-foreground">
        <div className="grid gap-4 p-5">
          <div className="flex items-center gap-3 pr-8">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[10px] text-white [&>svg]:size-5" style={{ background: ICON.colour }}>
              {ICON.glyph}
            </span>
            <h2 className="text-base font-semibold text-balance">Turn on Python?</h2>
          </div>
          <p className="text-sm text-pretty text-muted-foreground">
            Python runs on Pyodide, a {SIZE} download Axiom only fetches when you ask. It downloads once, then works offline like the rest of the calculator.
          </p>
          {downloading && (
            <div className="grid gap-1.5">
              <div className="flex justify-between text-[12px] text-muted-foreground tabular-nums">
                <span>Downloading Python…</span>
                {pct !== null && <span>{pct}%</span>}
              </div>
              <div
                role="progressbar"
                aria-label="Downloading Python"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct ?? undefined}
                className="h-1.5 overflow-hidden rounded-full bg-white/10"
              >
                <div
                  className={pct === null ? "h-full w-1/3 animate-pulse rounded-full bg-[#3a77c2]" : "h-full rounded-full bg-[#3a77c2] transition-[width] duration-200 motion-reduce:transition-none"}
                  style={pct === null ? undefined : { width: `${pct}%` }}
                />
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-pretty text-red-300">
              Python didn't download: {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={downloading} onClick={() => onDone(false)}>
              Not now
            </Button>
            <Button autoFocus disabled={downloading} onClick={() => void turnOn()}>
              {error ? "Try again" : "Turn on Python"}
            </Button>
          </div>
        </div>
      </CenterMorphModalContent>
    </CenterMorphModal>
  );
}
