// SPDX-License-Identifier: GPL-3.0-or-later
import { beforeAll, describe, expect, it, vi } from "vitest";
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from "quickjs-emscripten-core";
import variant from "@jitl/quickjs-wasmfile-release-sync";
import { PackVm, type HostCall } from "./vm";

let mod: QuickJSWASMModule;
beforeAll(async () => {
  mod = await newQuickJSWASMModuleFromVariant(variant);
});

const info = { id: "test", name: "Test", version: "1.0.0" };

function vmWith(host: HostCall, opts = {}) {
  return new PackVm(mod, info, host, opts);
}

describe("a pack's sandbox", () => {
  it("has the language and axiom, and nothing of the page's", () => {
    const seen: unknown[] = [];
    const vm = vmWith(async (m, a) => void seen.push([m, a]));
    vm.start(`
      const has = (n) => typeof globalThis[n] !== "undefined";
      console.log(["fetch", "XMLHttpRequest", "WebSocket", "indexedDB", "localStorage", "document", "window", "importScripts", "postMessage", "setTimeout", "__host", "__pack"].filter(has).join(",") || "none");
      console.log(typeof axiom.ui.dialog, axiom.pack.id, Object.isFrozen(axiom.ui));
    `);
    expect(seen).toEqual([
      ["log", { level: "log", text: "none" }],
      ["log", { level: "log", text: "function test true" }],
    ]);
    vm.dispose();
  });

  it("can't reach out with import()", async () => {
    const logs: string[] = [];
    const vm = vmWith(async (m, a) => void (m === "log" && logs.push((a as { text: string }).text)));
    vm.start(`import("https://example.com/x.js").then(() => console.log("loaded"), (e) => console.log("refused"));`);
    await new Promise((r) => setTimeout(r, 10));
    expect(logs).toEqual(["refused"]);
    vm.dispose();
  });

  it("calls the host with promises and gets its answers", async () => {
    const host = vi.fn(async (m: string, a: unknown) => (m === "cas.run" ? { ok: true, text: `ran ${(a as { text: string }).text}` } : undefined));
    const vm = vmWith(host);
    vm.start(`
      axiom.commands.handle("go", async () => {
        const r = await axiom.cas.run("factor(x^2-1)");
        await axiom.entry.set(r.text);
      });
    `);
    await vm.invoke("command", "go");
    expect(host).toHaveBeenCalledWith("cas.run", { text: "factor(x^2-1)" });
    expect(host).toHaveBeenCalledWith("entry.set", { text: "ran factor(x^2-1)" });
    vm.dispose();
  });

  it("passes a host refusal back as an error the pack can catch", async () => {
    const logs: string[] = [];
    const vm = vmWith(async (m, a) => {
      if (m === "log") logs.push((a as { text: string }).text);
      else throw new Error("This pack didn't ask for the entry permission");
    });
    vm.start(`axiom.commands.handle("go", async () => { try { await axiom.entry.get(); } catch (e) { console.log(e.message); } });`);
    await vm.invoke("command", "go");
    expect(logs).toEqual(["This pack didn't ask for the entry permission"]);
    vm.dispose();
  });

  it("throws a script error with where it happened", () => {
    const vm = vmWith(async () => {});
    expect(() => vm.start("let x = ;", "main.js")).toThrow(/SyntaxError/);
    vm.dispose();
  });

  it("stops a loop that never ends, and says why", () => {
    const onCrash = vi.fn();
    const vm = vmWith(async () => {}, { timeoutMs: 250, onCrash });
    expect(() => vm.start("while (true) {}")).toThrow(/interrupted/i);
    expect(onCrash).toHaveBeenCalledWith(expect.stringMatching(/more than 0.25 s/));
    expect(vm.alive).toBe(false);
    vm.dispose();
  });

  it("stops a command that loops after an await", async () => {
    const onCrash = vi.fn();
    const vm = vmWith(async () => 1, { timeoutMs: 250, onCrash });
    vm.start(`axiom.commands.handle("spin", async () => { await axiom.sleep(1); for (;;) {} });`);
    void vm.invoke("command", "spin").catch(() => {});
    await new Promise((r) => setTimeout(r, 700));
    expect(onCrash).toHaveBeenCalled();
    vm.dispose();
  });

  it("delivers events to every listener", async () => {
    const host = vi.fn(async () => undefined);
    const vm = vmWith(host);
    vm.start(`globalThis.got = []; axiom.on("evaluated", (e) => got.push(e.output)); axiom.on("evaluated", (e) => got.push(e.input));
      axiom.commands.handle("show", () => console.log(got.join("|")));`);
    expect(host).toHaveBeenCalledWith("events.on", { event: "evaluated" });
    await vm.invoke("event", "evaluated", { input: "1+1", output: "2" });
    await vm.invoke("command", "show");
    expect(host).toHaveBeenCalledWith("log", { level: "log", text: "2|1+1" });
    vm.dispose();
  });

  it("says when a command has no code", async () => {
    const vm = vmWith(async () => {});
    vm.start("");
    await expect(vm.invoke("command", "missing")).rejects.toThrow(/axiom.commands.handle/);
    vm.dispose();
  });
});
