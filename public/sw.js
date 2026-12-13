// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Axiom's service worker: keeps the core of the build (Giac included), the
 * add-ons the student installed and, once it's turned on, Python (Pyodide, kept
 * as the "python" add-on), so the calculator works offline, and adds the cross-origin
 * isolation headers Python's shared memory needs on hosts that can't send
 * them (GitHub Pages). Only same-origin GETs are touched: the assistant's
 * calls to the student's AI provider go straight to the network.
 *
 * First visit: it takes over at once (as coi-serviceworker did) and the page
 * asks it to fill the cache in the background ("precache" message), so
 * nothing waits on 19 MB. An update: the new version fills its own cache
 * while installing, then waits until the page says "skip-waiting".
 *
 * Add-ons (features/cas/addons/): precache.json lists each one's own files
 * apart from the core's. The page names the installed ones in its "precache"
 * message; they're kept in ADDONS for an update's fill, and a removed one's
 * files are deleted.
 */
const VERSION = "__AXIOM_VERSION__"; // stamped by scripts/precache.mjs at build
const CACHE = `axiom-${VERSION}`;
const scope = () => self.registration.scope;
// Hosts send Vary: Origin; a module script's request has an Origin the cached fetch didn't.
const ANY = { ignoreVary: true };

/** Where the installed add-ons' ids wait for an update's fill (not "axiom-…", which activate clears). */
const ADDONS = "addons-installed";
const ADDONS_KEY = () => new URL("addons-installed", scope()).href;

async function installedAddons(ids) {
  const store = await caches.open(ADDONS);
  if (ids) await store.put(ADDONS_KEY(), new Response(JSON.stringify(ids)));
  else ids = await (await store.match(ADDONS_KEY()))?.json().catch(() => null);
  return Array.isArray(ids) ? ids : [];
}

/** ids: the installed add-ons, from the page; the last ones it named otherwise. progress(done, total) as files arrive. only: the one add-on whose install or removal asked. */
async function precache(ids, progress, only) {
  const list = await (await fetch(new URL("precache.json", scope()), { cache: "no-cache" })).json();
  const addons = list.addons ?? {};
  const keep = await installedAddons(ids);
  const cache = await caches.open(CACHE);
  // An add-on's own fill touches only its files, so it never waits on the core's,
  // which a new version fills in the background (the page can install meanwhile).
  const wanted = !only
    ? [...list.files, ...keep.flatMap((id) => addons[id]?.files ?? [])]
    : keep.includes(only)
      ? (addons[only]?.files ?? [])
      : [];
  // A removed add-on's files go, unless an installed one shares them.
  if (only) {
    const needed = new Set(keep.flatMap((id) => addons[id]?.files ?? []));
    for (const a of Object.values(addons)) for (const f of a.files) if (!needed.has(f)) await cache.delete(new URL(f, scope()).href, ANY);
  }
  // Only what's missing, so an interrupted fill carries on where it stopped.
  const missing = [];
  for (const f of wanted) if (!(await cache.match(new URL(f, scope()).href, ANY))) missing.push(f);
  let added = 0;
  // An add-on's fill counts bytes against its size, so one big file (Pyodide's wasm) doesn't stall the bar.
  const size = only ? addons[only]?.size : 0;
  let bytes = 0;
  for (const f of missing) {
    const url = new URL(f, scope()).href;
    let res = await fetch(url, { cache: "reload" });
    if (!res.ok) throw new Error(`${f}: ${res.status}`);
    if (progress && size && res.body) {
      const count = new TransformStream({
        transform(chunk, out) {
          bytes += chunk.byteLength;
          progress(Math.min(bytes, size), size);
          out.enqueue(chunk);
        },
      });
      res = new Response(res.body.pipeThrough(count), res);
    }
    await cache.put(url, res);
    added++;
    if (!size) progress?.(added, missing.length);
  }
  return added;
}

/** The core's fills run one at a time: a second ask waits for the first, then fills with its own list. */
let filling = Promise.resolve();
const fill = (ids, progress) => (filling = filling.catch(() => undefined).then(() => precache(ids, progress)));

self.addEventListener("install", (e) => {
  if (self.registration.active) e.waitUntil(fill());
  else self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith("axiom-") && k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (e) => {
  if (e.data === "skip-waiting") self.skipWaiting();
  // "precache" alone: a page from before Add-ons.
  const ask = e.data === "precache" ? {} : e.data?.type === "precache" ? e.data : null;
  if (ask) {
    const reason = ask.reason;
    // An add-on's install (reason) hears how far its files have got.
    const progress = reason ? (done, total) => e.source?.postMessage({ type: "progress", done, total, reason }) : undefined;
    e.waitUntil(
      // An add-on's install or removal goes straight through: the core's fill can
      // take minutes after a new version, and it must not hold the button at 30%.
      (ask.reason
        ? precache(Array.isArray(ask.addons) ? ask.addons : undefined, progress, ask.reason)
        : fill(Array.isArray(ask.addons) ? ask.addons : undefined, progress)
      ).then(
        (added) => e.source?.postMessage({ type: "cached", added, reason }),
        (err) => e.source?.postMessage({ type: "cache-failed", error: String(err), reason }),
      ),
    );
  }
});

/** The response again, with the headers that make the page cross-origin isolated. */
function isolated(res) {
  if (res.status === 0) return res;
  const headers = new Headers(res.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/** Where shared files wait for the page (not "axiom-…", which activate clears). */
const INBOX = "share-inbox";

/**
 * The manifest's share_target: on Android, a .tns shared from Drive or email
 * arrives here as a POST. The files wait in a cache for the page, which
 * opens them as the installed app opens a double-clicked file (?shared).
 */
async function receiveShare(req) {
  const form = await req.formData();
  const files = form.getAll("files").filter((f) => typeof f === "object" && f !== null && "name" in f);
  const inbox = await caches.open(INBOX);
  for (const k of await inbox.keys()) await inbox.delete(k);
  let n = 0;
  for (const f of files)
    await inbox.put(
      new URL(`share-inbox/${n++}`, scope()).href,
      new Response(f, { headers: { "content-type": f.type || "application/octet-stream", "x-name": encodeURIComponent(f.name) } }),
    );
  return Response.redirect(new URL(`./?shared=${n}`, scope()).href, 303);
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method === "POST" && url.href === new URL("share", scope()).href) {
    e.respondWith(receiveShare(req));
    return;
  }
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // The app is one page: a navigation to anything that isn't a kept file
      // (the start URL, a query) gets index.html. Kept files such as Giac's
      // COPYING, which the GPL line links to, open as themselves.
      let hit = await cache.match(req, ANY);
      if (!hit && req.mode === "navigate") hit = await cache.match(new URL("index.html", scope()).href, ANY);
      return isolated(hit ?? (await fetch(req)));
    })(),
  );
});
