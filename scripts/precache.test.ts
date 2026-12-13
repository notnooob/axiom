// SPDX-License-Identifier: GPL-3.0-or-later
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { finishPrecache, precacheManifest, splitAddons } from "./precache.mjs";

function dist() {
  const d = mkdtempSync(join(tmpdir(), "axiom-dist-"));
  mkdirSync(join(d, "assets"));
  writeFileSync(join(d, "index.html"), "<html>");
  writeFileSync(join(d, "assets", "app.js"), "1");
  writeFileSync(join(d, "sw.js"), 'const VERSION = "__AXIOM_VERSION__";');
  writeFileSync(join(d, "_headers"), "/*");
  return d;
}

describe("precache manifest", () => {
  it("lists every file but the worker, its list and host config", () => {
    expect(precacheManifest(dist()).files).toEqual(["assets/app.js", "index.html"]);
  });
  it("changes version when a file changes", () => {
    const d = dist();
    const a = precacheManifest(d).version;
    expect(precacheManifest(d).version).toBe(a);
    writeFileSync(join(d, "assets", "app.js"), "2");
    expect(precacheManifest(d).version).not.toBe(a);
  });
  it("stamps the version into sw.js", () => {
    const d = dist();
    const m = finishPrecache(d);
    expect(readFileSync(join(d, "sw.js"), "utf8")).toBe(`const VERSION = "${m.version}";`);
    expect(JSON.parse(readFileSync(join(d, "precache.json"), "utf8"))).toEqual(m);
  });
});

describe("add-ons in the precache", () => {
  const manifest = {
    "index.html": { file: "assets/index.js", isEntry: true, imports: ["_shared.js"], dynamicImports: ["_addon.js", "lazy.ts"], css: ["assets/index.css"] },
    "_shared.js": { file: "assets/shared.js" },
    "lazy.ts": { file: "assets/lazy.js", isDynamicEntry: true },
    "_addon.js": { file: "assets/addon.js", isDynamicEntry: true, imports: ["_shared.js", "_sdk.js"], dynamicImports: ["markdown.tsx"] },
    "_sdk.js": { file: "assets/sdk.js", css: ["assets/sdk.css"] },
    "markdown.tsx": { file: "assets/markdown.js", isDynamicEntry: true, imports: ["_shared.js"] },
  };
  const files = ["assets/addon.js", "assets/index.css", "assets/index.js", "assets/lazy.js", "assets/markdown.js", "assets/sdk.css", "assets/sdk.js", "assets/shared.js", "index.html"];
  it("gives an add-on what only it reaches, and keeps shared chunks in the core", () => {
    const s = splitAddons(manifest, files, { ai: "assets/addon.js" });
    expect(s.addons).toEqual({ ai: ["assets/addon.js", "assets/markdown.js", "assets/sdk.css", "assets/sdk.js"] });
    expect(s.files).toEqual(["assets/index.css", "assets/index.js", "assets/lazy.js", "assets/shared.js", "index.html"]);
  });
  it("gives an add-on the worker its code names, and what the worker names, which the manifest doesn't list", () => {
    // The core names the add-on's chunk (its dynamic import): that one goes by the manifest.
    const refs = (f: string) => ({ "assets/index.js": ["assets/addon.js"], "assets/sdk.js": ["assets/worker.js"], "assets/worker.js": ["assets/engine.wasm"] })[f] ?? [];
    const s = splitAddons(manifest, [...files, "assets/engine.wasm", "assets/worker.js"], { ai: "assets/addon.js" }, refs);
    expect(s.addons.ai).toEqual(["assets/addon.js", "assets/engine.wasm", "assets/markdown.js", "assets/sdk.css", "assets/sdk.js", "assets/worker.js"]);
    expect(s.files).not.toContain("assets/worker.js");
  });
  it("skips Vite's manifest and lists add-ons apart in precache.json", () => {
    const d = dist();
    mkdirSync(join(d, ".vite"));
    writeFileSync(join(d, "assets", "addon.js"), "12345");
    writeFileSync(join(d, ".vite", "manifest.json"), JSON.stringify({ "index.html": { file: "index.html", isEntry: true, imports: ["a"] }, a: { file: "assets/app.js" }, "features/cas/addons/ai/addon.tsx": { file: "assets/addon.js" } }));
    const m = finishPrecache(d, { ai: "assets/addon.js" });
    expect(m.files).toEqual(["assets/app.js", "index.html"]);
    expect(m.addons).toEqual({ ai: { files: ["assets/addon.js"], size: 5 } });
  });
  it("keeps Pyodide out of the core, as the python entry", () => {
    const d = dist();
    mkdirSync(join(d, "pyodide"));
    writeFileSync(join(d, "pyodide", "pyodide.asm.wasm"), "123");
    const m = finishPrecache(d);
    expect(m.files).not.toContain("pyodide/pyodide.asm.wasm");
    expect(m.addons).toEqual({ python: { files: ["pyodide/pyodide.asm.wasm"], size: 3 } });
  });
});
