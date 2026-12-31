// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import { angleCommand, setupCommands, type Giac, type Settings } from "./evaluate";
import { inRadiansOnly } from "./eval-limit";
import { readSource } from "./eval-source";
import { noteIn } from "./program";
import { statCommands, statNames } from "./stat-members";
import { giacName, lettersInGiac, userName } from "./translate";

/**
 * The page's handle on the Giac worker (public/cas/worker.js). One command at
 * a time, in order. A command that runs past the timeout restarts the worker
 * and replays every definition made so far, so variables survive.
 */
export type EngineStatus = "loading" | "ready" | "busy" | "failed";
/** Bytes of Giac downloaded so far, for the loading screen. */
export type EngineProgress = { loaded: number; total: number };

const TIMEOUT_MS = 20000;
/** What an entry says when it's stopped (Esc), as a program does, and when it has run out of time. */
const BREAK = "Error: Break";
const TOO_LONG = "Error: This took too long to work out and was stopped";

type Pending = { resolve: (out: string) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout>; timedOut?: boolean };

export class CasEngine {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  /** Resolves once the worker has loaded and the settings and definitions are replayed: what commands wait for. */
  private ready!: Promise<void>;
  /** Bumped on each start, so a replay that a restart overtook stops posting to the new worker. */
  private generation = 0;
  private replaying = false;
  private definitions: string[] = [];
  private settings: Settings;
  private listeners = new Set<(s: EngineStatus) => void>();
  private progressListeners = new Set<(p: EngineProgress) => void>();
  status: EngineStatus = "loading";
  /** Why the worker stopped, when it did: shown with "didn't load". */
  lastError = "";

  constructor(settings: Settings) {
    this.settings = settings;
    this.start();
  }

  onStatus(fn: (s: EngineStatus) => void): () => void {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  onProgress(fn: (p: EngineProgress) => void): () => void {
    this.progressListeners.add(fn);
    return () => this.progressListeners.delete(fn);
  }

  private setStatus(s: EngineStatus) {
    this.status = s;
    for (const fn of this.listeners) fn(s);
  }

  private start() {
    this.setStatus("loading");
    const gen = ++this.generation;
    const worker = new Worker(`${import.meta.env.BASE_URL}cas/worker.js`);
    this.worker = worker;
    const loaded = new Promise<void>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent) => {
        const d = e.data as { type?: string; id?: number; out?: string; error?: string; loaded?: number; total?: number };
        if (d.type === "progress") {
          for (const fn of this.progressListeners) fn({ loaded: d.loaded!, total: d.total! });
          return;
        }
        if (d.type === "ready") {
          resolve();
          return;
        }
        const p = d.id !== undefined ? this.pending.get(d.id) : undefined;
        if (!p) return;
        clearTimeout(p.timer);
        this.pending.delete(d.id!);
        if (!this.pending.size && !this.replaying) this.setStatus("ready");
        if (d.error !== undefined) {
          p.resolve(`Error: ${d.error}`);
          // A Giac exception leaves the wasm runtime broken (every later call
          // aborts), so the engine is restarted with the user's definitions.
          queueMicrotask(() => {
            if (gen === this.generation) this.restart();
          });
        } else p.resolve(d.out ?? "");
      };
      worker.onerror = (ev: ErrorEvent) => {
        this.lastError = ev.message || "its worker stopped";
        this.setStatus("failed");
        reject(new Error("engine failed to load"));
      };
    });
    // Commands wait for the replay too, so none runs before the variables it uses are back.
    this.ready = loaded.then(() => this.replay(gen));
    this.ready.catch(() => this.setStatus("failed"));
  }

  /**
   * Put the settings and every definition back in a fresh worker. A definition
   * that fails or times out here would fail on every restart, so it's dropped.
   */
  private async replay(gen: number) {
    this.replaying = true;
    try {
      for (const c of setupCommands(this.settings)) {
        if (gen !== this.generation) return;
        await this.raw(c);
      }
      for (const c of this.definitions.slice()) {
        if (gen !== this.generation) return;
        const { out, timedOut } = await this.send(c);
        if (gen !== this.generation && !timedOut) return;
        if (timedOut || out.startsWith("Error:")) {
          this.definitions = this.definitions.filter((d) => d !== c);
          // A Giac error leaves the worker broken, so start again without c (a timeout has already restarted).
          if (gen === this.generation) this.restart();
          return;
        }
      }
    } finally {
      if (gen === this.generation) {
        this.replaying = false;
        this.setStatus("ready");
      }
    }
  }

  private raw(cmd: string): Promise<string> {
    return this.send(cmd).then((r) => r.out);
  }

  private send(cmd: string): Promise<{ out: string; timedOut: boolean }> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const p = this.pending.get(id);
        if (p) p.timedOut = true;
        this.restart();
      }, TIMEOUT_MS);
      const entry: Pending = { resolve: (out) => resolve({ out, timedOut: Boolean(entry.timedOut) }), reject, timer };
      this.pending.set(id, entry);
      this.worker?.postMessage({ id, cmd: statCommands(cmd) });
    });
  }

  /** Kill a stuck computation and bring the engine back with its variables. */
  restart() {
    this.worker?.terminate();
    this.replaying = false;
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.resolve("Error: Interrupted");
    }
    this.pending.clear();
    this.start();
  }

  /** Wait for the engine, through any restarts that happen meanwhile. */
  private async whenReady() {
    let r: Promise<void>;
    do {
      r = this.ready;
      await r;
    } while (r !== this.ready);
  }

  /** Evaluate one Giac command. */
  giac = async (cmd: string): Promise<string> => {
    await this.whenReady();
    this.setStatus("busy");
    return this.raw(cmd);
  };

  private entries = new Set<(why: string) => void>();
  /**
   * An entry worked out with a giac of its own, so it can be ended as a whole, whatever it's in
   * the middle of: by stop(), or once a second of its commands has run out of time. (After the
   * first it goes on: it may well have another way.) What's left of it then runs nothing more.
   */
  async entry<T>(run: (giac: Giac, stopped: () => boolean) => Promise<T>): Promise<T> {
    let over: Error | null = null;
    let timeouts = 0;
    let end: (why: string) => void = () => undefined;
    const ended = new Promise<never>((_, reject) => {
      end = (why) => reject((over ??= new Error(why)));
    });
    const stopped = () => over !== null;
    const giac: Giac = async (cmd) => {
      if (stopped()) throw over;
      await this.whenReady();
      if (stopped()) throw over;
      this.setStatus("busy");
      const { out, timedOut } = await this.send(cmd);
      if (timedOut && ++timeouts > 1) end(TOO_LONG);
      if (stopped()) throw over;
      return out;
    };
    this.entries.add(end);
    try {
      return await Promise.race([run(giac, stopped), ended]);
    } finally {
      this.entries.delete(end);
    }
  }

  /** End the entries being worked out, at once: the engine starts again with its variables. */
  stop() {
    if (!this.entries.size) return;
    for (const end of this.entries) end(BREAK);
    this.restart();
  }

  private inAngle: { [angle in Settings["angle"]]?: Giac } = {};
  /**
   * giac, for a page with an angle of its own: a graph is in its Graphing Angle, whatever functions its curves use,
   * and the rest of the document in the document's. The angle is set and put back in the same breath as the
   * command, so nothing else runs in between. The same function each time it's asked for an angle.
   */
  giacIn(angle: Settings["angle"]): Giac {
    return (this.inAngle[angle] ??= async (cmd) => {
      await this.whenReady();
      this.setStatus("busy");
      const own = this.settings.angle;
      if (angle === own) return this.raw(cmd);
      void this.raw(angleCommand(angle));
      const out = this.raw(cmd);
      void this.raw(angleCommand(own));
      return out;
    });
  }

  /** Remember a definition so a restart can replay it. */
  remember(cmd: string) {
    this.definitions = addDefinition(this.definitions, cmd);
  }

  /** Definitions so far, for saving; restore() replays a saved list. */
  get saved(): string[] {
    return this.definitions.slice();
  }

  async restore(defs: string[]) {
    this.definitions = defs.map(lettersInGiac);
    await this.whenReady();
    for (const c of this.definitions.slice()) await this.raw(c);
  }

  async applySettings(s: Settings) {
    this.settings = s;
    await this.whenReady();
    // All in one go: a graph or a table worked out again for the new angle asks before the first of them has answered.
    await Promise.all(setupCommands(s).map((c) => this.raw(c)));
  }

  async clearAll() {
    this.definitions = [];
    await this.whenReady();
    await this.raw("restart");
    for (const c of setupCommands(this.settings)) await this.raw(c);
  }

  dispose() {
    this.worker?.terminate();
    this.worker = null;
  }
}

/** name:=a value with no names in it (a number, a list of numbers): nothing it says depends on anything else. */
const LITERAL_DEF = /^([A-Za-z]\w*)\s*:=\s*[\d\s.,[\]+\-*/^()]*$/;

/**
 * A definition added to the list to replay, dropping an earlier one it makes
 * pointless: a Lists column stores its list again on every cell typed, which
 * would otherwise pile up in every saved document and share link. Only a
 * literal value replaces, and only past other literal values, so nothing
 * replayed in between could have read the dropped one. A Graphs page's own
 * working on its sequences (g1SqR_, graphs/sequence.ts) is replaced too, as
 * each comes again whenever one of them is entered. So are the statistics
 * results (stat.r …, engine/stat-members.ts), which a plot's regression stores
 * again each time it's shown, unless something since could have read them.
 */
export function addDefinition(defs: string[], cmd: string): string[] {
  const own = /^g\d+Sq\w*_\(/.exec(cmd)?.[0];
  if (own) return [...defs.filter((d) => !d.startsWith(own)), cmd];
  const stats = statNames(cmd);
  if (stats) {
    // Only for all it left: a copy to stat1. keeps what stat1. had besides.
    const j = defs.findLastIndex((d) => new RegExp(`\\b${giacName(stats.group)}_`).test(d));
    const old = j >= 0 && statNames(defs[j]!);
    return old && old.own.every((n) => stats.own.includes(n) || stats.gone.includes(n)) ? [...defs.slice(0, j), ...defs.slice(j + 1), cmd] : [...defs, cmd];
  }
  const name = LITERAL_DEF.exec(cmd.trim())?.[1];
  if (!name) return [...defs, cmd];
  for (let j = defs.length - 1; j >= 0; j--) {
    const d = defs[j]!.trim();
    if (new RegExp(`^${name}\\s*(\\([^)]*\\))?\\s*:=`).test(d)) return [...defs.slice(0, j), ...defs.slice(j + 1), cmd];
    if (!LITERAL_DEF.test(d)) break;
  }
  return [...defs, cmd];
}

/**
 * The names a list of definitions leaves defined, in order: f(x):=… and
 * a:=… add a name, purge(…) (DelVar, Clear a–z) removes it. Engine-internal
 * names (ending in _) are left out.
 */
export function definedNames(defs: string[]): Set<string> {
  const out = new Set<string>();
  for (const raw of defs) {
    const stats = statNames(raw);
    if (stats) {
      for (const n of stats.gone) out.delete(n);
      for (const n of stats.own) out.add(n);
      continue;
    }
    const d = lettersInGiac(raw.trim());
    const purge = /^purge\((.*)\)$/.exec(d);
    if (purge) {
      for (const n of purge[1]!.split(",")) out.delete(userName(n.trim()));
      continue;
    }
    const m = /^([A-Za-z]\w*)\s*(?:\([^)]*\))?\s*:=/.exec(d);
    // Names ending _ are the engine's own (g12f1_), but only once a reserved name the student used (len → len_) is given back.
    const name = m ? userName(m[1]!) : "";
    if (name && !name.endsWith("_")) out.add(name);
  }
  return out;
}

/** The definitions a name's value now rests on, in order: none once it's been purged, or never set. */
export function definitionsFor(defs: string[], name: string): string[] {
  let out: string[] = [];
  for (const raw of defs) {
    const d = raw.trim();
    const stats = name.includes(".") ? statNames(d) : null;
    if (stats) {
      if (stats.own.includes(name)) out = [d];
      else if (stats.gone.includes(name)) out = [];
      continue;
    }
    const purge = /^purge\((.*)\)$/.exec(d);
    if (purge) {
      if (purge[1]!.split(",").some((n) => userName(n.trim()) === name)) out = [];
      continue;
    }
    // name:=…, name(x):=…, or one item, name[2]:=….
    const m = /^([A-Za-z]\w*)\s*(\[[^\]]*\])?(?:\([^)]*\))?\s*:=/.exec(d);
    if (m && userName(m[1]!) === name) out = m[2] ? [...out, d] : [d];
  }
  return out;
}

/** Noted, in documents from before a definition was kept as typed, after a function typed with a | whose value has gone into it. */
const GIVEN = /^given_([A-Za-z]\w*)_:=1$/;

/** A problem's function: its parameters, its stored body (Giac text), and its right side as typed (none in a document from before it was kept; given: that one had a |). */
export type OwnFunction = { params: string[]; body: string; source?: string; given?: true };

/** User functions from the saved definitions: the latest of each, purged ones gone. */
export function definedFunctions(defs: string[]): Map<string, OwnFunction> {
  const out = new Map<string, OwnFunction>();
  // A definition as typed comes before the function itself (sourceNote in eval-source.ts).
  const typed = new Map<string, string>();
  for (const raw of defs) {
    const d = raw.trim();
    const given = out.get(userName(GIVEN.exec(d)?.[1] ?? ""));
    if (given) {
      given.given = true;
      continue;
    }
    const note = noteIn(d);
    if (note) {
      const source = readSource(note);
      if (source) typed.set(source.name, source.body);
      continue;
    }
    const purge = /^purge\((.*)\)$/.exec(d);
    if (purge) {
      for (const n of purge[1]!.split(",")) out.delete(userName(n.trim()));
      continue;
    }
    const m = /^([A-Za-z]\w*)\s*\(([^)]*)\)\s*:=([\s\S]*)$/.exec(d);
    const name = m ? userName(m[1]!) : "";
    // Names ending _ are the engine's own, but for a reserved name the student used (sq → sq_).
    if (!m || name.endsWith("_")) continue;
    // A Graphs page's recursive sequence (seqCalls) is the working behind it, nothing to read back.
    if (m[2] === "A_") continue;
    // Parameters are stored held (f(x_p_):=x_p_^2, see defineParts): given back as typed.
    const held = (t: string) => t.replace(/\b([A-Za-z]\w*?)_p_\b/g, "$1");
    const params = m[2]!.split(",").map((x) => userName(held(x.trim())));
    const source = typed.get(name);
    typed.delete(name);
    // So is a lone x°, as sin(x°) has it (HALF_TURN in translate.ts).
    const body = held(inRadiansOnly(m[3]!)).replace(/(?<=^|[(,*+-])(\w+|\(\w+\))\*acos\(-1\)\/180(?!\d)/g, "$1°");
    out.set(name, { params, body, ...(source === undefined ? {} : { source }) });
  }
  return out;
}
