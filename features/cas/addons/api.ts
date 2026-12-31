// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The add-on contract: what the shell (cas-app.tsx) lends an add-on, and
 * nothing more. An add-on is code beyond the handheld (the Assistant, say)
 * that a student chooses to download from Add-ons (addons-panel.tsx).
 *
 * The shell hands each add-on only the props its declared permissions grant
 * (propsFor in cas-app.tsx): without "calculator" there is no `host`.
 * "network" and "webmcp" are declarations the store shows the student and code
 * review checks; add-ons are first-party and run in the page, so nothing stops
 * them yet. A sandboxed tier (an iframe talking postMessage) would enforce the
 * same contract with CSP.
 *
 * Never allowed, whatever an add-on declares:
 * - adding, reordering or changing the handheld's menu items, keys or screen layout
 *   ("extend" adds only a Packs submenu after a menu's last item, and key
 *   combinations the handheld and Axiom leave free: extend.ts);
 * - changing the engine's answers;
 * - reading another add-on's data (each declares its own keys in the registry);
 * - running in Press-to-Test unless its entry allows it;
 * - sending anything anywhere but its declared hosts; no analytics.
 */
import type { ComponentType } from "react";
import type { HighlightInput } from "../screen/highlights";
import type { Saved } from "../state/persist";
import type { PressToTest } from "../state/ptt";
import type { AgentHost } from "./ai/tools";
import type { Key } from "../keys";
import type { KeypadLayout, Opener } from "../keypad/keypad";
import type { Panel } from "../menus/panels";
import type { Menu } from "../menus/types";
import type { DeviceInfo, Entry } from "../link/navnet";
import type { Shot } from "../link/screenshot";
import type { LinkState } from "../link/manager";
import type { LinkStats } from "../link/transport";
import type { Contribution, DialogResult, DialogSpec, ExtEvents, KeyConflict } from "../extend";

export type { AgentHost };

export type Permission =
  /** Read the screen and document, and work the calculator as a student would (AgentHost). */
  | "calculator"
  /** Open, replace, checkpoint and roll back the open document (DocBinding, DocActions, DocInfo). */
  | "documents"
  /** A side panel beside the calculator. */
  | "panel"
  /** A small floating bar over the page, beside the calculator rather than on its screen (a player's controls). */
  | "bar"
  /** A full-page view, with the live calculator screen inside it. */
  | "page"
  /** Offer tools to browser agents (document.modelContext). */
  | "webmcp"
  /** Talk to the hosts the entry lists. */
  | "network"
  /** A TI-Nspire on the USB cable: its files, its screen and what it is (HandheldLink). */
  | "handheld"
  /** Add commands (a Packs submenu, the palette), free key combinations, dialogs and event listeners (ExtendApi). */
  | "extend";

export type Surface = "off" | "panel" | "page";

/**
 * The calculator as it was when a turn began, so the student can take back
 * what that reply did (Undo changes). owner: the session whose document was
 * open then; view: where the calculator was; cached: Home → Current's document.
 */
export type Checkpoint = {
  saved: Saved;
  path: string | null;
  scratch: boolean;
  dirty: boolean;
  owner: string | null;
  view: "home" | "browse" | "doc";
  cached: unknown;
};

/**
 * Which of an add-on's sessions (a chat thread) owns the calculator's open
 * document. There's one calculator, so a session's document is put back on it
 * when the session is opened again, and set aside (snapshotted) when it's left.
 */
export type DocBinding = {
  /** The open document and its file, if it's this session's own. */
  snapshot(session: string): { doc: Saved; docPath: string | null } | null;
  /** The open document is no longer this session's. kept: its snapshot is safe in the session, so its changes needn't be saved here. */
  release(session: string, kept: boolean): void;
  /** Put the session's document back on the calculator, if it has one. */
  restore(session: { id: string; doc?: Saved; docPath?: string | null }): Promise<void>;
  /** The add-on changed the calculator in this session: the open document is now its own. */
  claim(session: string): void;
  /** The calculator as it is now, to go back to if the student undoes what comes next. */
  checkpoint(): Checkpoint;
  /** Put the calculator back as it was at cp (files saved since stay in My Documents). */
  rollback(cp: Checkpoint, session: string): Promise<void>;
  /** Take the highlights off the calculator. */
  clearHighlights(): void;
};

/** Things the add-on's own interface can ask the shell to do with the open document. */export type DocActions = {
  /** Show the calculator (the add-on's panel beside it). */
  open: () => void;
  download: () => void;
  save: () => void;
  /** Save As, as the doc menu's does. */
  saveAs: (name: string) => Promise<void>;
  /** A page of the document on the calculator (a page name clicked in a reply). */
  openPage: (i: number) => void;
  /** A citation: its page on the calculator (the panel beside it), with what it cites ringed. */
  cite: (page: number, item?: HighlightInput) => void;
  clearHighlights: () => void;
};

/** The open document as the add-on may see it. owner: the session that owns it; docShown: a document is on screen (not Home). */
export type DocInfo = {
  title: string;
  pages: string[];
  dirty: boolean;
  saved: boolean;
  /** How many highlights are on the calculator now. */
  highlights: number;
  owner: string | null;
  docShown: boolean;
  scratch: boolean;
};

/** A command an add-on puts in the command palette while it's installed (its `commands` prop). */
export type AddonCommand = {
  /** Unique within the add-on. */
  id: string;
  label: string;
  /** A line under the label. */
  description?: string;
  run: () => void;
};

export type AddonProps = {
  surface: Surface;
  setSurface(s: Surface): void;
  /**
   * Add commands to the command palette (Ctrl+Shift+K), listed under the add-on's
   * name: call it again with the new list as its state changes, and call the
   * returned function to take the list away (an effect's cleanup does).
   */
  commands?: (cmds: AddonCommand[]) => () => void;
  ptt: PressToTest | null;
  /** Only with "calculator". */
  host?: () => AgentHost;
  /** Only with "calculator": what the calculator's own keypad is wired to, for an add-on that draws one (sounds and haptics included). */
  keypad?: KeypadProps;
  /** Only with "calculator": each key the student presses on the calculator (keyboard or keypad, and a menu click as the keys that do the same); returns the call that stops them. */
  watchKeys?: (fn: (k: Key) => void) => () => void;
  /** Only with "calculator": the menu's moves and picks as they happen; returns the call that stops them. */
  watchMenu?: (fn: MenuWatcher) => () => void;
  /** Only with "documents". */
  binding?: () => DocBinding;
  doc?: DocActions;
  info?: DocInfo;
  /** Only with "page": put the live calculator screen in this element (null gives it back). */
  onLiveSlot?: (el: HTMLDivElement | null) => void;
  /** Only with "handheld": the cable, its documents, and the shell's own file actions. */
  handheld?: HandheldApi;
  /** Only with "extend". */
  extend?: ExtendApi;
};

/**
 * What packs add to the shell (extend.ts), each under its owner's name so it
 * can all be taken away again.
 */
export type ExtendApi = {
  /** Adds or replaces what owner contributes; returns the key combinations it couldn't have, and why. */
  set(owner: string, c: Contribution): KeyConflict[];
  clear(owner: string): void;
  /** A dialog drawn as the calculator's own; null when it's cancelled or closed. */
  dialog(spec: DialogSpec): Promise<DialogResult | null>;
  on<E extends keyof ExtEvents>(event: E, fn: (p: ExtEvents[E]) => void): () => void;
};

/**
 * The one connected TI-Nspire (link/manager.ts) and what the shell does with
 * it. Every request waits its turn: the calculator answers one at a time, so
 * a screen mirror and a transfer can never overlap.
 */
export type HandheldApi = {
  /** Whether there's a calculator, and what it's doing. */
  state(): LinkState;
  /** Changes to that state: plugged in, connecting, unplugged. */
  subscribe(f: () => void): () => void;
  /** The connected handheld, or null. */
  link(): HandheldLink | null;
  /** Ask the browser for a calculator (needs a click) and open it. */
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  /** Open one of its documents here; Save writes it back there. date: the one the handheld listed for it. */
  openDoc(path: string, bytes: Uint8Array, date?: number): Promise<void>;
  /** The My Documents paths of the documents open here: the one on the calculator, and the one set aside while the Scratchpad is. */
  openPaths(): string[];
  /** Keep a copy in My Documents. */
  copyDoc(path: string, bytes: Uint8Array): Promise<void>;
  /** The document open on the calculator now, as a .tns, to send; null when there's none. path: where it's saved here, when it holds nothing unsaved. */
  outgoing(): Promise<{ name: string; bytes: Uint8Array; warn?: string | null; path?: string } | null>;
};

/** A TI-Nspire on the cable, as an add-on works it. */
export type HandheldLink = {
  info: DeviceInfo;
  /** Counters and a short log of what went over the cable (transport.ts). */
  stats: LinkStats;
  list(path: string): Promise<Entry[]>;
  read(path: string, onProgress?: (done: number, total: number) => void): Promise<Uint8Array>;
  write(path: string, data: Uint8Array, onProgress?: (done: number, total: number) => void): Promise<void>;
  remove(path: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  /** A copy on the handheld, which is also how a file is moved to another folder. */
  copy(from: string, to: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  rmdir(path: string): Promise<void>;
  /** Its screen as it is now (screenshot.ts decodes it). */
  screenshot(): Promise<Shot>;
  refresh(): Promise<DeviceInfo>;
  /** Unplugged, or the link failed. */
  readonly gone: boolean;
  /** A CX II (NNSE framing) rather than the original CX (bare NavNet). */
  readonly cx2: boolean;
};

/** The props the shell gives keypad/keypad.tsx's Keypad. */
export type KeypadProps = {
  onKey: (k: Key) => void;
  onKeys: (ks: Key[]) => void;
  onPanel: (p: Panel) => void;
  onOpen: (o: Opener) => void;
  layout: KeypadLayout;
};

/**
 * The menu as the student works it (keys, keypad or mouse): path is where the
 * highlight is, or the item chosen when picked; null when the menu closes.
 */
export type MenuEvent = { menu: Menu; path: number[]; picked: boolean } | null;
/** Returns true for a pick the add-on took for itself, so the shell doesn't run it. */
export type MenuWatcher = (e: MenuEvent) => boolean | void;

export type AddonModule = { default: ComponentType<AddonProps> };
