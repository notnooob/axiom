// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The offline cache's file list, made after `vite build` (vite.config.ts):
 * every file in dist/ the service worker should keep, and a version that
 * changes whenever any of them does. finishPrecache writes dist/precache.json
 * and stamps the version into dist/sw.js, so each deploy installs as an update.
 * Add-ons' own files (features/cas/addons/<id>/addon.tsx and what only it reaches,
 * read from Vite's manifest) are listed apart, kept only once installed, and so
 * is Pyodide (pyodide/), as "python", kept only once Python is turned on.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

/** Not cached: the worker itself, its list, and host config. */
const SKIP = new Set(["sw.js", "precache.json", "_headers", "_redirects"]);

/** @param {string} dir @returns {{ version: string, files: string[] }} */
export function precacheManifest(dir) {
  const files = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      // .vite/: Vite's manifest, read at build only.
      if (e.isDirectory()) e.name.startsWith(".") || walk(p);
      else {
        const rel = relative(dir, p).split(sep).join("/");
        // .woff/.ttf are KaTeX's fallbacks: every browser with service workers takes the .woff2.
        // assets/shots/: the store's screenshots, seen online only.
        if (!SKIP.has(rel) && !/\.(woff|ttf)$/.test(rel) && !rel.startsWith("assets/shots/")) files.push(rel);
      }
    }
  };
  walk(dir);
  files.sort();
  const hash = createHash("sha256");
  for (const f of files) hash.update(f).update("\0").update(readFileSync(join(dir, f))).update("\0");
  return { version: hash.digest("hex").slice(0, 12), files };
}

/** An add-on's entry module, and its id (the folder it's in under addons/). */
export const ADDON_ENTRY = /\/features\/cas\/addons\/([^/]+)\/addon\.tsx$/;

/**
 * Splits the build's files into the core and each add-on's own, from Vite's
 * manifest: an add-on has what its entry reaches (imports, dynamic imports,
 * CSS, assets) that the app's entries don't reach without going through an
 * add-on. A chunk both use stays in the core. Files a chunk names in its
 * code (a worker's URL, the worker's wasm), which the manifest doesn't list,
 * are followed through `refs`.
 * @param {Record<string, { file: string, isEntry?: boolean, imports?: string[], dynamicImports?: string[], css?: string[], assets?: string[] }>} manifest
 * @param {string[]} files
 * @param {Record<string, string>} chunks each add-on's entry chunk file (the build's generateBundle finds them; Vite's manifest may key them by file, not source)
 * @param {(file: string) => string[]} [refs] the other built files a file names in its code
 */
export function splitAddons(manifest, files, chunks, refs = () => []) {
  /** @type {Record<string, string>} manifest key → add-on id */
  const keys = {};
  for (const [k, c] of Object.entries(manifest)) for (const [id, f] of Object.entries(chunks)) if (c.file === f) keys[k] = id;
  const isAddon = (k) => k in keys;
  const known = new Set(Object.values(manifest).flatMap((c) => [c.file, ...(c.css ?? []), ...(c.assets ?? [])]));
  /** @param {string[]} roots @param {Set<string>} out */
  const reach = (roots, out) => {
    const seen = new Set();
    const add = (f) => {
      if (out.has(f)) return;
      out.add(f);
      // Only files the manifest doesn't know: the rest (an add-on's chunk named for a dynamic import) go by its graph.
      refs(f).filter((x) => !known.has(x)).forEach(add);
    };
    const go = (k) => {
      const c = manifest[k];
      if (!c || seen.has(k)) return;
      seen.add(k);
      [c.file, ...(c.css ?? []), ...(c.assets ?? [])].forEach(add);
      for (const i of c.imports ?? []) go(i);
      for (const i of c.dynamicImports ?? []) if (!isAddon(i)) go(i);
    };
    roots.forEach(go);
    return out;
  };
  const core = reach(Object.keys(manifest).filter((k) => manifest[k].isEntry && !isAddon(k)), new Set());
  /** @type {Record<string, string[]>} */
  const addons = {};
  for (const [k, id] of Object.entries(keys)) {
    addons[id] = [...reach([k], new Set())].filter((f) => !core.has(f) && files.includes(f)).sort();
  }
  const taken = new Set(Object.values(addons).flat());
  return { files: files.filter((f) => !taken.has(f)), addons };
}

/** @param {string} dir @param {Record<string, string>} [chunks] each add-on's entry chunk file, by id */
export function finishPrecache(dir, chunks = {}) {
  const m = precacheManifest(dir);
  const vite = join(dir, ".vite", "manifest.json");
  if (existsSync(vite) && Object.keys(chunks).length) {
    const named = (f) => {
      if (!f.endsWith(".js")) return [];
      const code = readFileSync(join(dir, f), "utf8");
      return m.files.filter((x) => x !== f && x.startsWith("assets/") && code.includes(x.slice("assets/".length)));
    };
    const split = splitAddons(JSON.parse(readFileSync(vite, "utf8")), m.files, chunks, named);
    m.files = split.files;
    m.addons = Object.fromEntries(
      Object.entries(split.addons).map(([id, files]) => [id, { files, size: files.reduce((n, f) => n + statSync(join(dir, f)).size, 0) }]),
    );
  }
  // Python (Pyodide, ~13 MB) is kept like an add-on: only once the student turns it on (python/enable.ts).
  const py = m.files.filter((f) => f.startsWith("pyodide/"));
  if (py.length) {
    m.files = m.files.filter((f) => !f.startsWith("pyodide/"));
    m.addons = { ...m.addons, python: { files: py, size: py.reduce((n, f) => n + statSync(join(dir, f)).size, 0) } };
  }
  writeFileSync(join(dir, "precache.json"), JSON.stringify(m));
  const sw = join(dir, "sw.js");
  writeFileSync(sw, readFileSync(sw, "utf8").replace("__AXIOM_VERSION__", m.version));
  return m;
}
