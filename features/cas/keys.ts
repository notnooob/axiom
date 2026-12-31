// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { TemplateId } from "./menus/types";

/**
 * One key press, from the keyboard or the on-screen keypad. Apps handle
 * these rather than raw DOM events, so the keypad and the keyboard can't
 * drift apart.
 */
export type Key =
  /** neg: the keypad's negation key (−), which types the same minus as subtraction but never brings in ans. */
  | { k: "char"; c: string; neg?: true }
  | { k: "text"; text: string }
  | { k: "template"; id: TemplateId }
  | { k: "enter" }
  /** The touchpad's centre: acts on the focused control (a dialog's checkbox, list or button); elsewhere it is Enter. */
  | { k: "click" }
  | { k: "approx" }
  | { k: "backspace" }
  | { k: "delete" }
  | { k: "left" }
  | { k: "right" }
  | { k: "up" }
  | { k: "down" }
  | { k: "home" }
  | { k: "end" }
  | { k: "tab" }
  | { k: "esc" }
  | { k: "menu" }
  /** ctrl then menu: the context menu for what's selected, where the page has one. */
  | { k: "ctxmenu" }
  /** The var key: the problem's variables to pick from. */
  | { k: "vars" }
  /** ctrl then the decimal point: capture, which gives each Manual Data Capture column its variable's value now (Ctrl+.). */
  | { k: "capture" }
  | { k: "doc" }
  | { k: "clear" }
  | { k: "insertPage" }
  | { k: "prevPage" }
  | { k: "nextPage" }
  | { k: "table" }
  | { k: "copy" }
  | { k: "cut" }
  | { k: "selectAll" }
  | { k: "undo" }
  | { k: "redo" }
  | { k: "selectLeft" }
  | { k: "selectRight" }
  /** Shift ▲ ▼: a block of cells in Lists & Spreadsheet grows up or down, as shift ◀ ▶ grow it across. */
  | { k: "selectUp" }
  | { k: "selectDown" }
  /** Text from the system clipboard. `grid` is the same text cut into rows and cells when it holds several
   *  lines or tabs (a column copied from a spreadsheet or a page), which Lists & Spreadsheet pastes cell by cell. */
  | { k: "paste"; text: string; grid?: string[][] }
  /** The handheld's home key (Ctrl+H), the scratchpad key, and ctrl+scratchpad: save (Ctrl+S). */
  | { k: "homeScreen" }
  | { k: "scratchpad" }
  | { k: "save" }
  /** Ctrl+Tab: the next app on a page laid out with several. */
  | { k: "switchApp" };

/** Keyboard → Key, following the handheld's computer software where it has a shortcut. */
export function keyFromEvent(e: KeyboardEvent | ReactKeyboardEvent): Key | null {
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl) {
    switch (e.key.toLowerCase()) {
      case "enter":
        return { k: "approx" };
      case "m":
        return e.shiftKey ? { k: "ctxmenu" } : { k: "menu" };
      case "k":
        // Ctrl+Shift+K is the command palette's (cas-app.tsx), not the doc menu's.
        return e.shiftKey ? null : { k: "doc" };
      case "i":
        return { k: "insertPage" };
      case "tab":
        return { k: "switchApp" };
      case "arrowleft":
        return { k: "prevPage" };
      case "arrowright":
        return { k: "nextPage" };
      case "t":
        return { k: "table" };
      case "/":
        return { k: "template", id: "frac" };
      case "r":
        return { k: "template", id: "sqrt" };
      case "c":
        return { k: "copy" };
      case "x":
        return { k: "cut" };
      case "a":
        return { k: "selectAll" };
      case "z":
        return e.shiftKey ? { k: "redo" } : { k: "undo" };
      case "y":
        return { k: "redo" };
      case "h":
        return { k: "homeScreen" };
      case "s":
        return { k: "save" };
      case ".":
        return { k: "capture" };
      default:
        return null;
    }
  }
  switch (e.key) {
    case "Enter":
      return { k: "enter" };
    case "Backspace":
      return { k: "backspace" };
    case "Delete":
      return { k: "delete" };
    case "ArrowLeft":
      return e.shiftKey ? { k: "selectLeft" } : { k: "left" };
    case "ArrowRight":
      return e.shiftKey ? { k: "selectRight" } : { k: "right" };
    case "ArrowUp":
      return e.shiftKey ? { k: "selectUp" } : { k: "up" };
    case "ArrowDown":
      return e.shiftKey ? { k: "selectDown" } : { k: "down" };
    case "Home":
      return { k: "home" };
    case "End":
      return { k: "end" };
    case "Tab":
      return { k: "tab" };
    case "Escape":
      return { k: "esc" };
    case "ContextMenu":
      return { k: "ctxmenu" };
    // Shift+F10: the context menu key on keyboards without one. Chromium keeps Ctrl+Shift+M for its profile menu.
    case "F10":
      if (e.shiftKey) return { k: "ctxmenu" };
  }
  if (e.key.length === 1 && !e.altKey) return { k: "char", c: e.key };
  return null;
}

/**
 * What a phone's or tablet's own keyboard typed, from its hidden text box
 * going from `was` to `now`. Android's keyboards often send no key events,
 * only the box's new text (a word grows as it's composed, or is swapped for
 * a suggestion), so the change is replayed as dels, then the new characters.
 */
export function typedKeys(was: string, now: string): Key[] {
  const a = [...was];
  const b = [...now];
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  const dels: Key[] = a.slice(same).map(() => ({ k: "backspace" }));
  return [...dels, ...b.slice(same).map((c): Key => (c === "\n" ? { k: "enter" } : { k: "char", c }))];
}
