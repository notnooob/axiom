// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The extension host: what an add-on with the "extend" permission (Packs,
 * features/cas/addons/packs/) adds to the shell on behalf of third-party packs.
 * Commands, key combinations and dialogs, never changes to the handheld:
 *
 * - commands go in one Packs submenu appended after the last item of the
 *   page's menu (so no handheld key moves) and in the command palette;
 * - key combinations are only ones the handheld, Axiom and the browser
 *   leave free (reservedReason), first come first served;
 * - dialogs are described (DialogSpec) and drawn by the shell as its own
 *   wizard, so every pack looks like the calculator.
 *
 * Pure apart from the listeners, so it's tested without React.
 */
import { app, type Menu, type MenuAction, type MenuItem, type WizardField } from "./menus/types";

/** A command a pack offers. `run` is called by the menu, the palette or a key combination. */
export type ExtCommand = {
  id: string;
  label: string;
  description?: string;
  /** In the Packs submenu at the end of the page's menu. */
  menu?: boolean;
  /** In the command palette (Ctrl+Shift+K). */
  palette?: boolean;
  /** The page kinds it's offered on ("calculator", "graphs" …); every page when unset. */
  apps?: string[];
  run: () => void;
};

/** keys: a combination as normalizeCombo writes it ("Alt+Shift+F"). */
export type ExtKeybind = { keys: string; command: string };

/** Everything one owner (a pack) adds. name: shown as its submenu and in Keyboard shortcuts. */
export type Contribution = { name: string; commands: ExtCommand[]; keybinds: ExtKeybind[] };

/** Why a pack's key combination wasn't bound. */
export type KeyConflict = { keys: string; command: string; reason: string };

export type ExtEvents = {
  /** A Calculator entry was worked out and went into history. */
  evaluated: { input: string; output: string };
  /** Another page (or Home) is showing. */
  pageChanged: { page: number; kind: string | null };
};

// ---- Key combinations

const MODS = ["Ctrl", "Alt", "Shift"] as const;
const MOD_NAMES: Record<string, (typeof MODS)[number]> = {
  ctrl: "Ctrl",
  control: "Ctrl",
  cmd: "Ctrl",
  command: "Ctrl",
  meta: "Ctrl",
  mod: "Ctrl",
  "⌘": "Ctrl",
  alt: "Alt",
  option: "Alt",
  opt: "Alt",
  "⌥": "Alt",
  shift: "Shift",
  "⇧": "Shift",
};
const NAMED: Record<string, string> = {
  enter: "Enter",
  return: "Enter",
  space: "Space",
  " ": "Space",
  tab: "Tab",
  esc: "Escape",
  escape: "Escape",
  backspace: "Backspace",
  delete: "Delete",
  del: "Delete",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
  insert: "Insert",
};
const PUNCT = new Set(["/", "\\", ",", ".", ";", "'", "[", "]", "-", "=", "`"]);

/** "alt+shift+f", "Cmd+Enter" → "Ctrl+Alt+Shift+F" order; null for anything that isn't one key with modifiers. Cmd and Ctrl are one modifier, as in keys.ts. */
export function normalizeCombo(s: string): string | null {
  const parts = s.split("+").map((p) => p.trim());
  // "Ctrl++" (the plus key) splits into an empty last part.
  if (parts.length > 1 && parts.at(-1) === "" && parts.at(-2) === "") parts.splice(-2, 2, "+");
  const mods = new Set<string>();
  let key: string | null = null;
  for (const p of parts) {
    const m = MOD_NAMES[p.toLowerCase()];
    if (m) mods.add(m);
    else if (key !== null || !p) return null;
    else key = keyName(p);
  }
  if (!key) return null;
  return [...MODS.filter((m) => mods.has(m)), key].join("+");
}

function keyName(p: string): string | null {
  const low = p.toLowerCase();
  if (NAMED[low]) return NAMED[low]!;
  if (/^f([1-9]|1[0-2])$/.test(low)) return low.toUpperCase();
  if (/^[a-z0-9]$/.test(low)) return low.toUpperCase();
  if (PUNCT.has(p) || p === "+") return p;
  return null;
}

/**
 * The combination a key press makes, by the physical key (e.code), so Alt+S
 * is still Alt+S on a Mac, where Option+S types ß. null for a bare modifier.
 */
export function comboOf(e: { key: string; code?: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): string | null {
  if (["Control", "Alt", "Shift", "Meta", "AltGraph", "CapsLock"].includes(e.key)) return null;
  const code = e.code ?? "";
  const key = /^Key[A-Z]$/.test(code)
    ? code.slice(3)
    : /^Digit\d$/.test(code)
      ? code.slice(5)
      : e.key === " "
        ? "Space"
        : e.key.length === 1
          ? e.key.toUpperCase()
          : e.key;
  return normalizeCombo([...(e.ctrlKey || e.metaKey ? ["Ctrl"] : []), ...(e.altKey ? ["Alt"] : []), ...(e.shiftKey ? ["Shift"] : []), key].join("+"));
}

/**
 * Taken: the handheld's and Axiom's own shortcuts (keys.ts keyFromEvent, the
 * editors' Ctrl+B/G/U, Settings' list) and what students need from the browser.
 * A combination of one of those with Shift added is free unless listed.
 */
const TAKEN: Record<string, string> = Object.fromEntries(
  [
    ...["Enter", "M", "Shift+M", "K", "Shift+K", "I", "Tab", "ArrowLeft", "ArrowRight", "T", "/", "R", "C", "X", "V", "A", "Z", "Shift+Z", "Y", "H", "S", "."].map((k) => [`Ctrl+${k}`, "Axiom uses it"]),
    ...["B", "G", "U", "F", "Shift+H"].map((k) => [`Ctrl+${k}`, "the Program Editor and Notes use it"]),
    ...["W", "N", "Shift+N", "Shift+T", "Shift+Tab", "Q", "L", "P", "D", "J", "O", "Shift+R", "Shift+I", "Shift+J", "Shift+C", "=", "-", "0", "Shift+="].map((k) => [`Ctrl+${k}`, "the browser keeps it"]),
    ...["F5", "F11", "F12", "Alt+F4", "Alt+Tab", "Alt+ArrowLeft", "Alt+ArrowRight", "Alt+Home", "Shift+F10"].map((k) => [k, "the browser or Axiom keeps it"]),
  ],
);

/** Why a pack can't have this combination, or null when it's free. */
export function reservedReason(keys: string): string | null {
  const combo = normalizeCombo(keys);
  if (!combo) return `"${keys}" isn't a key combination (try Alt+Shift+F)`;
  if (TAKEN[combo]) return `${combo}: ${TAKEN[combo]}`;
  const mods = combo.split("+").slice(0, -1);
  const key = combo.split("+").at(-1)!;
  // Without Ctrl or Alt a key types, moves or closes: the calculator's own (F-keys aside).
  if (!mods.includes("Ctrl") && !mods.includes("Alt") && !/^F\d+$/.test(key)) return `${combo}: typing and the calculator's keys need it; add Alt or Ctrl`;
  return null;
}

// ---- Dialogs

/** A pack's dialog, drawn by the shell in the calculator's own style (menus/wizard.tsx). */
export type DialogSpec = {
  title: string;
  /** Lines under the title: words, or maths (linear text, drawn as on the screen). */
  body?: (string | { text: string } | { math: string })[];
  fields?: DialogField[];
  /** The first is the default (Enter); Esc cancels. ["OK", "Cancel"] when unset. */
  buttons?: string[];
};

export type DialogOption = string | { label: string; value?: string; preview?: string };

export type DialogField =
  | { type?: "text" | "number" | "math"; key: string; label: string; value?: string; placeholder?: string; required?: boolean }
  | { type: "select" | "radio"; key: string; label: string; options: DialogOption[]; value?: string; stacked?: boolean }
  | { type: "checkbox"; key: string; label: string; value?: boolean };

export type DialogResult = { button: string; values: Record<string, string | number | boolean> };

type Wizard = Extract<MenuAction, { kind: "wizard" }>;

/** A thrown message, for the pack's author: what's wrong with the spec. */
export function checkDialog(spec: unknown): string | null {
  const s = spec as DialogSpec;
  if (!s || typeof s !== "object" || typeof s.title !== "string" || !s.title.trim()) return "A dialog needs a title";
  if (s.fields !== undefined && !Array.isArray(s.fields)) return "fields is a list";
  for (const f of s.fields ?? []) {
    if (!f || typeof f.key !== "string" || typeof f.label !== "string") return "Each field needs a key and a label";
    if ((f.type === "select" || f.type === "radio") && (!Array.isArray(f.options) || !f.options.length)) return `${f.key}: a ${f.type} needs options`;
    if (f.type !== undefined && !["text", "number", "math", "select", "radio", "checkbox"].includes(f.type)) return `${f.key}: no field type "${f.type}"`;
  }
  if (s.buttons !== undefined && (!Array.isArray(s.buttons) || !s.buttons.length || s.buttons.some((b) => typeof b !== "string"))) return "buttons is a list of words";
  if ((s.fields?.length ?? 0) > 24 || (s.buttons?.length ?? 0) > 4 || (s.body?.length ?? 0) > 12) return "Too much for one dialog: 24 fields, 4 buttons and 12 lines at most";
  return null;
}

const optLabel = (o: DialogOption) => (typeof o === "string" ? o : o.label);
const optValue = (o: DialogOption) => (typeof o === "string" ? o : (o.value ?? o.label));

/** The spec as a wizard; done gets the button pressed and the values by key, or null for Cancel/Esc. Called once at most. */
export function dialogToWizard(spec: DialogSpec, done: (r: DialogResult | null) => void): Wizard {
  const fields = spec.fields ?? [];
  const buttons = spec.buttons?.length ? spec.buttons : ["OK", "Cancel"];
  let settled = false;
  return {
    kind: "wizard",
    title: spec.title,
    blocks: (spec.body ?? []).map((b) => (typeof b === "string" ? { text: b } : b)),
    buttons,
    arrows: false,
    build: "",
    fields: fields.map((f): WizardField => {
      if (f.type === "checkbox") return { label: f.label, check: true, value: f.value ? "Yes" : "No" };
      if (f.type === "select" || f.type === "radio") {
        const labels = f.options.map(optLabel);
        const at = f.value === undefined ? 0 : Math.max(0, f.options.findIndex((o) => optValue(o) === f.value));
        const previews = f.options.map((o) => (typeof o === "string" ? "" : (o.preview ?? "")));
        return { label: f.label, options: labels, value: labels[at], stacked: f.stacked ?? true, ...(previews.some(Boolean) ? { previews } : {}) };
      }
      const t = f as Extract<DialogField, { placeholder?: string }>;
      return { label: t.label, value: t.value ?? "", ...(t.placeholder ? { hint: t.placeholder } : {}), ...(t.required ? { required: true } : {}) };
    }),
    resolve: (r) => {
      if (settled) return;
      settled = true;
      if (!r) return done(null);
      const values: DialogResult["values"] = {};
      fields.forEach((f, i) => {
        const v = r.values[i] ?? "";
        if (f.type === "checkbox") values[f.key] = v === "Yes";
        else if (f.type === "select" || f.type === "radio") {
          const o = f.options[f.options.map(optLabel).indexOf(v)];
          values[f.key] = o === undefined ? v : optValue(o);
        } else if (f.type === "number") values[f.key] = v.trim() === "" ? Number.NaN : Number(v.replace(/−/g, "-"));
        else values[f.key] = v;
      });
      done({ button: buttons[r.button] ?? buttons[0]!, values });
    },
  };
}

// ---- The registry

type Owned<T> = T & { owner: string };

export class Extensions {
  private owners = new Map<string, Contribution>();
  private listeners = new Set<() => void>();
  private events = new Map<keyof ExtEvents, Set<(p: never) => void>>();
  private v = 0;
  private keys = new Map<string, Owned<{ command: string; label: string; apps?: string[]; run: () => void }>>();

  /** Adds or replaces what owner contributes; returns the combinations it couldn't have. */
  set(owner: string, c: Contribution): KeyConflict[] {
    this.owners.set(owner, c);
    return this.changed(owner);
  }

  clear(owner: string) {
    if (this.owners.delete(owner)) this.changed(owner);
  }

  /** Rebuilds the key map in the order owners were added, so the first to claim a combination keeps it. */
  private changed(owner?: string): KeyConflict[] {
    const conflicts: KeyConflict[] = [];
    this.keys = new Map();
    for (const [o, c] of this.owners)
      for (const b of c.keybinds) {
        const cmd = c.commands.find((x) => x.id === b.command);
        const combo = normalizeCombo(b.keys);
        const why = !cmd ? `no command "${b.command}"` : combo ? (reservedReason(combo) ?? (this.keys.has(combo) ? `${combo}: ${this.owners.get(this.keys.get(combo)!.owner)?.name ?? "another pack"} has it` : null)) : reservedReason(b.keys);
        if (why) {
          if (o === owner) conflicts.push({ keys: b.keys, command: b.command, reason: why });
          continue;
        }
        this.keys.set(combo!, { owner: o, command: b.command, label: cmd!.label, ...(cmd!.apps ? { apps: cmd!.apps } : {}), run: cmd!.run });
      }
    this.v++;
    for (const l of this.listeners) l();
    return conflicts;
  }

  subscribe = (f: () => void) => {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  };

  /** Changes each time anything is added or taken away (useSyncExternalStore). */
  version = () => this.v;

  /** The command a combination runs here, if a pack has it; on a page its command isn't for, the key is the page's own. */
  keyed(combo: string, kind?: string | null) {
    const k = this.keys.get(combo);
    return k && (!k.apps || (kind != null && k.apps.includes(kind))) ? k : undefined;
  }

  /** For Settings ▸ Keyboard shortcuts: each bound combination as its keys and what it does. */
  shortcuts(): [string[], string][] {
    return [...this.keys].map(([combo, k]) => [combo.split("+"), `${k.label} (${this.owners.get(k.owner)?.name ?? k.owner})`]);
  }

  /** "owner:id" → its command. */
  run(ref: string) {
    const at = ref.lastIndexOf(":");
    this.owners.get(ref.slice(0, at))?.commands.find((c) => c.id === ref.slice(at + 1))?.run();
  }

  private offered(kind: string | null | undefined, flag: "menu" | "palette") {
    return [...this.owners].map(([owner, c]) => ({ owner, name: c.name, commands: c.commands.filter((x) => x[flag] && (!x.apps || (kind != null && x.apps.includes(kind)))) })).filter((g) => g.commands.length);
  }

  /** The Packs submenu for a page of this kind: a submenu per pack, or nothing when no pack offers a command here. */
  menu(kind: string | null | undefined): MenuItem | null {
    const groups = this.offered(kind, "menu");
    if (!groups.length) return null;
    return { label: "Packs", items: groups.map((g) => ({ label: g.name, items: g.commands.map((c) => app(c.label, `pack:${g.owner}:${c.id}`)) })) };
  }

  /** Palette-only commands (menu commands reach the palette through the menu). */
  palette(kind: string | null | undefined): { id: string; label: string; pack: string; description?: string; action: MenuAction }[] {
    return this.offered(kind, "palette").flatMap((g) =>
      g.commands.filter((c) => !c.menu).map((c) => ({ id: `pack ${g.owner}:${c.id}`, label: c.label, pack: g.name, ...(c.description ? { description: c.description } : {}), action: { kind: "app" as const, id: `pack:${g.owner}:${c.id}` } })),
    );
  }

  on<E extends keyof ExtEvents>(event: E, fn: (p: ExtEvents[E]) => void): () => void {
    const set = this.events.get(event) ?? new Set();
    this.events.set(event, set);
    set.add(fn as (p: never) => void);
    return () => void set.delete(fn as (p: never) => void);
  }

  emit<E extends keyof ExtEvents>(event: E, p: ExtEvents[E]) {
    for (const fn of this.events.get(event) ?? []) {
      try {
        (fn as (p: ExtEvents[E]) => void)(p);
      } catch (err) {
        console.warn("A pack's event listener failed:", err);
      }
    }
  }
}

/** The page's menu with the Packs submenu after its last item, so every handheld key stays where it is. */
export const withPacks = (menu: Menu, packs: MenuItem | null): Menu => (packs ? [...menu, packs] : menu);
