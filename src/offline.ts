// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Registers public/sw.js (production builds only; the dev server sends the
 * isolation headers itself) and tells the student what it's doing: once
 * everything is kept for offline use, and when a new version is ready.
 * The cache holds the core and the installed add-ons (cacheAddons), and
 * Python once it's turned on (features/cas/python/enable.ts).
 */
import { toast } from "@/features/cas/toast";
import { pref } from "@/features/cas/state/persist";

const RELOADED = "axiom-isolation-reload";

/** What the cache keeps besides the core: the add-ons, and Pyodide as "python" once it's on (or a fill would drop it). */
const kept = (addons: string[]) => (pref<boolean>("python", false) ? [...addons, "python"] : addons);

/** installed: the add-ons whose files the cache should hold too (addons/registry.ts). */
export function registerOffline(installed: () => string[]) {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;
  const firstVisit = !sw.controller;

  sw.addEventListener("message", (e: MessageEvent<{ type: string; added?: number; error?: string; reason?: string }>) => {
    // An add-on's own fill (cacheAddons) reports through its caller.
    if (e.data?.reason) return;
    if (e.data?.type === "cached" && e.data.added) toast.success("Axiom is ready to use offline.");
    if (e.data?.type === "cache-failed") console.warn("Offline cache incomplete:", e.data.error);
  });

  let updating = false;
  sw.addEventListener("controllerchange", () => {
    // An update the student accepted: load the new version.
    if (updating) return location.reload();
    // The first visit: the worker took over without the isolation headers on
    // this page. Reload once, as coi-serviceworker did, so Python's shared memory works.
    if (firstVisit && !crossOriginIsolated && !sessionStorage.getItem(RELOADED)) {
      sessionStorage.setItem(RELOADED, "1");
      location.reload();
    }
  });

  const offerUpdate = (w: ServiceWorker) =>
    toast("Axiom has been updated.", {
      duration: Infinity,
      action: {
        label: "Reload",
        onClick: () => {
          updating = true;
          w.postMessage("skip-waiting");
        },
      },
    });

  sw.register("./sw.js", { scope: "./" }).then((reg) => {
    if (reg.waiting && sw.controller) offerUpdate(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      w?.addEventListener("statechange", () => {
        if (w.state === "installed" && sw.controller) offerUpdate(w);
      });
    });
    // Fill (or finish filling) the cache; quick when it's already full. Not
    // from a first-visit page about to reload for isolation: the reloaded one asks.
    if (!firstVisit || crossOriginIsolated) sw.ready.then((r) => r.active?.postMessage({ type: "precache", addons: kept(installed()) }));
    void navigator.storage?.persist?.();
  }, (err) => console.warn("Service worker not registered:", err));
}

/**
 * The cache made to hold the core and exactly these add-ons (their files
 * fetched, a removed one's deleted). reason: the add-on that changed, so the
 * reply is matched to this call. At once when no service worker runs the page.
 */
export function cacheAddons(addons: string[], reason: string, progress?: (part: number) => void): Promise<void> {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator) || !navigator.serviceWorker.controller) return Promise.resolve();
  const sw = navigator.serviceWorker;
  return sw.ready.then(
    (r) =>
      new Promise<void>((resolve, reject) => {
        if (!r.active) return resolve();
        const on = (e: MessageEvent<{ type: string; error?: string; reason?: string; done?: number; total?: number }>) => {
          if (e.data?.reason !== reason) return;
          if (e.data.type === "progress" && e.data.total) progress?.(e.data.done! / e.data.total);
          if (e.data.type !== "cached" && e.data.type !== "cache-failed") return;
          sw.removeEventListener("message", on);
          if (e.data.type === "cached") resolve();
          else reject(new Error(e.data.error));
        };
        sw.addEventListener("message", on);
        r.active.postMessage({ type: "precache", addons: kept(addons), reason });
      }),
  );
}
