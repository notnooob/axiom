// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
/**
 * Menu data for the CAS apps. Each app's menu is a tree whose order is the
 * point: an item's key (1–9, then A–Z) comes from its position, so a
 * student's keystrokes ("menu 3 1") reach the command they expect. Items
 * we haven't built yet stay in the tree with no action and render greyed,
 * so those keystrokes keep working.
 */

/** 2D templates the editor can insert (see math/tree.ts). */
export type TemplateId =
  | "frac"
  | "pow"
  | "sqrt"
  | "nroot"
  | "abs"
  | "exp"
  | "logbase"
  | "deriv"
  | "nderiv"
  | "integral"
  | "defintegral"
  | "limit"
  | "sum"
  | "product"
  | "piecewise2"
  | "system2"
  | "matrix"
  | "rowmatrix"
  | "colmatrix";

/** A field in a wizard dialog: a label, its starting value, and grey text shown while it's empty. */
export type WizardField = {
  label: string;
  value?: string;
  options?: string[];
  hint?: string;
  /** A dropdown that also takes typing, such as Window Settings' XScale (Auto, or a number). */
  free?: boolean;
  /** A checkbox with its label beside it; the value is "Yes" or "No". */
  check?: boolean;
  /** The label on its own line and the field across the dialog under it, for a label that's a question. */
  stacked?: boolean;
  /** OK refuses an empty field, as the handheld's Input Error does ("Required field is empty!"). */
  required?: boolean;
  /** What each of `options` puts in the command: a worded choice ("Ha: μ > μ0") that builds a code (1). */
  codes?: string[];
  /** Greyed and skipped, as the handheld shows a setting that doesn't apply here (Grid in Plane Geometry). */
  disabled?: boolean;
  /** A dropdown's result for each of `options`, drawn as maths under it for the one chosen (a pack's Choose Form). */
  previews?: string[];
  /** Words on their own row, no box, passed over by Tab: Math Actions' "With respect to" above its checkboxes. */
  heading?: boolean;
};

export type MenuAction =
  /** Type text at the cursor. A trailing "(" gets its ")" auto-paired. */
  | { kind: "insert"; text: string }
  | { kind: "template"; template: TemplateId }
  /**
   * A dialog that builds the call from its fields: `build` has {0}, {1} …
   * for the field values. Fields left blank are dropped from the end.
   */
  | {
      kind: "wizard";
      title: string;
      /** A line of text under the title, before the fields (Conflict Detected's formula). */
      note?: string;
      /** A line under the fields, before the buttons (Solve a System of Equations' "Enter variable names separated by commas"). */
      foot?: string;
      /** More lines under the title, words or maths (a pack's dialog, extend.ts). */
      blocks?: ({ text: string } | { math: string })[];
      fields: WizardField[];
      /** The buttons, the first being Enter's; OK and Cancel when unset. */
      buttons?: string[];
      /** A button at the left, before OK, and the dialog it opens over this one (Conditional Attributes' Colors...). */
      aside?: { label: string; open: Extract<MenuAction, { kind: "wizard" }> };
      /** A chart of numbered colours, only to look at: its OK goes back to the dialog that opened it. */
      chart?: string[];
      /**
       * Set by a pack's dialog (extend.ts): the shell answers here instead of
       * building, with the button pressed and the values, or null when it's
       * cancelled or closed some other way.
       */
      resolve?: (r: { button: number; values: string[] } | null) => void;
      /** The dialog has gone, whatever closed it: OK, Esc, or another dialog. */
      closed?: () => void;
      build: string;
      /** Builds the command from the values instead of `build`: Math Actions' checked variables, a choice that drops an argument. */
      make?: (values: string[]) => string;
      /** OK's own check after the required fields: the error to show, or null ("Select at least one variable."). */
      validate?: (values: string[]) => string | null;
      /** false: the arrow button only on dropdown fields (Window Settings). */
      arrows?: boolean;
      /**
       * A first step (Num of Lists, Data Input Method): OK opens the dialog
       * this returns from its values instead of building, and Esc there
       * comes back to this one, as on the handheld.
       */
      then?: (values: string[]) => Extract<MenuAction, { kind: "wizard" }>;
    }
  /** An app-level action handled by the app, e.g. "clearHistory". */
  | { kind: "app"; id: string };

export type MenuItem = {
  label: string;
  action?: MenuAction;
  items?: MenuItem[];
  /** Set when the label or position is a guess. */
  unverified?: boolean;
  /** A rule drawn above this item, between groups. */
  rule?: boolean;
  /** A keyboard shortcut shown at the right of the row, e.g. "Ctrl+T". */
  hint?: string;
  /** An app's icon before the row (the add-page menu), by app name. */
  icon?: string;
  /** The handheld's small picture before the row (menus/icons.tsx), by name. */
  glyph?: string;
  /** What that picture says, for a screen reader: a variable's "list" or "function" (menus/variables.ts). */
  said?: string;
  /** A locked variable: a padlock over its picture. */
  locked?: boolean;
  /** A row with no number of its own, reached only by the arrows or a click: the var key's list. */
  bare?: boolean;
  /**
   * Why the item is greyed just now ("select an object first"): it's built,
   * but the page isn't in a state to use it. Unset on a greyed item means
   * not built yet. Not shown on screen; the assistant reads it.
   */
  unavailable?: string;
  /**
   * A submenu drawn and reached as enabled even when everything in it is
   * greyed, as the handheld's Select Variable is with only <none> in it.
   */
  live?: boolean;
};

export type Menu = MenuItem[];

const KEYS = "123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The shortcut key for the item at `index` in its list. */
export function menuKey(index: number): string {
  return KEYS[index] ?? "";
}

/** Index of the item a pressed key selects, or -1. */
export function menuIndexForKey(key: string): number {
  return KEYS.indexOf(key.toUpperCase());
}

/** A submenu always opens, as on the handheld, even when everything in it is greyed. */
export function isEnabled(item: MenuItem): boolean {
  return Boolean(item.action) || Boolean(item.items);
}

/** Drawn greyed: an item with nothing to do, or a submenu whose items are all greyed (it still opens, as on the handheld). */
export function looksOff(item: MenuItem): boolean {
  return item.items ? !item.live && item.items.every(looksOff) : !item.action;
}

// Builders keep the data files short.
export const ins = (label: string, text: string): MenuItem => ({
  label,
  action: { kind: "insert", text },
});
export const tpl = (label: string, template: TemplateId): MenuItem => ({
  label,
  action: { kind: "template", template },
});
export const app = (label: string, id: string): MenuItem => ({
  label,
  action: { kind: "app", id },
});
/** A dialog item: plain boxes, with the ▸ only on a list's field, as the handheld draws these dialogs (Sequence, Equal Bin Width Settings; checked on a real CX II CAS). */
export const wiz = (
  label: string,
  title: string,
  fields: WizardField[],
  build: string,
): MenuItem => ({ label, action: { kind: "wizard", title, fields, build, arrows: false } });
/**
 * Create a Matrix: rows and columns, then an empty matrix of that size with
 * the cursor in its first box. Menu > Matrix & Vector > Create > Matrix… and
 * the palette's m by n template both open it, as on the handheld.
 */
export const MATRIX_WIZARD: Extract<MenuAction, { kind: "wizard" }> = {
  kind: "wizard",
  title: "Create a Matrix",
  arrows: false,
  fields: [
    { label: "Number of rows:", value: "2" },
    { label: "Number of columns:", value: "2" },
  ],
  build: "matrix:{0}:{1}",
};
export const sub = (label: string, items: MenuItem[]): MenuItem => ({ label, items });
/** Present on the handheld, not built here yet: shown greyed. */
export const off = (label: string): MenuItem => ({ label });
/** Built, but greyed for now, and why (the handheld greys it the same way). */
export const na = (label: string, why: string): MenuItem => ({ label, unavailable: why });
/** Every item greyed, and why (Data & Statistics with no lists in the problem); submenus still open. */
export const greyAll = (m: Menu, why: string): Menu =>
  m.map(({ action: _action, ...it }) => (it.items ? { ...it, items: greyAll(it.items, why) } : { ...it, unavailable: why }));
/** Starts a new group: a rule above it. */
export const rule = (item: MenuItem): MenuItem => ({ ...item, rule: true });
