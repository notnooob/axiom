// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Themes: how the calculator page is arranged and dressed. A theme is a layout
 * (where the controls sit and how an add-on opens: a window, a pane, a column,
 * the keypad's place, a page pulled out beside it) and the colours the
 * calculator draws itself from. Nothing about what the page does changes.
 *
 * The student picks one in Settings (settings-panel.tsx), beside the maths face,
 * so the calculator redraws behind the dialog as it's picked; it's kept in this
 * browser, and "studio" is the page as it ships.
 */
import { pref, setPref } from "../state/persist";

export type ThemeId = Layout;

/**
 * Where a theme puts the page's controls and how an add-on opens (screen/layouts.tsx); cas-app.tsx arranges
 * the page from it. Studio, Desk and Island open add-ons as windows; the rest give them a place of their own.
 */
export type Layout = "studio" | "graphite" | "paper" | "desk" | "dock" | "deck" | "island" | "rail" | "split";

/** The theme's little diagram in Settings: where the bar and the keys sit, in the theme's own colours. */
export type Preview = {
  bar: "under" | "above" | "dock" | "island" | "rail" | "header";
  keys: "beside" | "under";
  page: string;
  key: string;
  accent: string;
};

export type Theme = {
  name: string;
  blurb: string;
  preview: Preview;
  /** A fixed layer behind the page: its colour and its light. */
  backdrop?: string;
  /** The cas* colours the calculator's screen, keys and pads are drawn from. */
  vars?: Record<string, string>;
  /** The device body. */
  body?: string;
  /** The screen's frame. */
  screen?: string;
};

export const THEMES: Record<ThemeId, Theme> = {
  studio: {
    name: "Studio",
    blurb: "Your add-ons one click away in the header, Share under the screen, and add-ons docked beside a calculator that shrinks to fit.",
    preview: { bar: "header", keys: "beside", page: "#101112", key: "#f6f6f4", accent: "#5aaee6" },
  },

  graphite: {
    name: "Graphite",
    blurb: "An activity bar down the left, and add-ons opening as an inspector beside it, pushing the calculator right.",
    preview: { bar: "rail", keys: "beside", page: "#0b0c0e", key: "#2b3138", accent: "#8cc4e2" },
    backdrop: "bg-[#0b0c0e] bg-[radial-gradient(ellipse_70%_55%_at_50%_0%,#1b2a35,transparent)]",
    vars: {
      "--color-casBody": "#171a1e",
      "--color-casBodyLow": "#121417",
      "--color-casKeyFn": "#2b3138",
      "--color-casKeyFnText": "#eef3f7",
      "--color-casKeyNum": "#3a444d",
      "--color-casKeyNumText": "#ffffff",
      "--color-casKeyLight": "#3a444d",
      "--color-casKeyLightText": "#ffffff",
      "--color-casKeyLip": "#0b0c0e",
      "--color-casKeyAlt": "#8cc4e2",
      "--color-casPad": "#232a31",
      "--color-casPadRim": "#39434c",
      "--color-casPadText": "#eef3f7",
    },
    body: "rounded-[34px] border-white/15 bg-[#191c20] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9),inset_0_1px_0_0_rgba(255,255,255,0.16),inset_0_-1px_0_0_rgba(0,0,0,0.6)]",
    screen: "rounded-[10px] ring-white/20 shadow-[0_0_70px_-12px_rgba(90,174,230,0.55)]",
  },

  paper: {
    name: "Paper",
    blurb: "Warm and light: add-ons are index tabs on the calculator's edge, and pull out beside it like a page.",
    preview: { bar: "header", keys: "beside", page: "#efe9dd", key: "#f8f4ea", accent: "#9d622b" },
    backdrop: "bg-[#efe9dd] bg-[radial-gradient(ellipse_80%_60%_at_50%_0%,#faf6ec,transparent)]",
    vars: {
      "--color-bg": "#efe9dd",
      "--color-ink": "#241f19",
      "--color-foreground": "#241f19",
      "--color-muted-foreground": "#6f6455",
      "--color-border": "#d8cdb9",
      "--color-card": "#fffdf8",
      "--color-muted": "#efe8da",
      "--color-focus": "#9d622b",
      "--color-casBody": "#ffffff",
      "--color-casBodyLow": "#f5efe2",
      "--color-casKeyFn": "#f8f4ea",
      "--color-casKeyFnText": "#2a2622",
      "--color-casKeyNum": "#e9e0cd",
      "--color-casKeyNumText": "#241f19",
      "--color-casKeyLight": "#e9e0cd",
      "--color-casKeyLightText": "#241f19",
      "--color-casKeyLip": "#cdc2ab",
      "--color-casKeyAlt": "#8d7f66",
      "--color-casPad": "#fbf7ee",
      "--color-casPadRim": "#ded4c1",
      "--color-casPadText": "#3a342b",
      "--color-casCtrl": "#9d622b",
      "--color-casCtrlText": "#ffffff",
    },
    body: "border-black/10 bg-white shadow-[0_30px_70px_-35px_rgba(70,52,24,0.55)]",
    screen: "rounded-[6px] ring-black/20",
  },

  desk: {
    name: "Desk",
    blurb: "One labelled toolbar over the calculator, every action named, and add-ons as windows.",
    preview: { bar: "above", keys: "beside", page: "#101112", key: "#f6f6f4", accent: "#5aaee6" },
  },

  dock: {
    name: "Dock",
    blurb: "No header controls: one dock at the foot of the window, and add-ons rising out of their icons.",
    preview: { bar: "dock", keys: "beside", page: "#101114", key: "#f6f6f4", accent: "#5aaee6" },
    screen: "rounded-[12px] ring-white/10 shadow-[0_30px_90px_-30px_rgba(90,174,230,0.55)]",
  },

  deck: {
    name: "Deck",
    blurb: "The keypad under the screen, a strip between them, and an add-on that opens in the keypad's place.",
    preview: { bar: "under", keys: "under", page: "#101112", key: "#f6f6f4", accent: "#5aaee6" },
  },

  island: {
    name: "Island",
    blurb: "One island at the top that says what's happening, and opens into every control.",
    preview: { bar: "island", keys: "beside", page: "#0c0e11", key: "#2b3844", accent: "#6fd3ff" },
    backdrop: "bg-[#0c0e11] bg-[radial-gradient(ellipse_60%_45%_at_50%_20%,#1c2a35,transparent)]",
    vars: {
      "--color-casBody": "#121619",
      "--color-casBodyLow": "#0c1013",
      "--color-casKeyFn": "#1e262e",
      "--color-casKeyFnText": "#e8f1f7",
      "--color-casKeyNum": "#2b3844",
      "--color-casKeyNumText": "#ffffff",
      "--color-casKeyLight": "#2b3844",
      "--color-casKeyLightText": "#ffffff",
      "--color-casKeyLip": "#070a0d",
      "--color-casKeyAlt": "#6fd3ff",
      "--color-casPad": "#161d24",
      "--color-casPadRim": "#2a353f",
      "--color-casPadText": "#e8f1f7",
      "--color-casCtrl": "#2f8fbf",
      "--color-casCtrlText": "#ffffff",
    },
    body: "rounded-[30px] border-white/10 bg-[#121619] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.95),inset_0_1px_0_0_rgba(255,255,255,0.08)]",
    screen: "rounded-[10px] ring-white/15 shadow-[0_0_70px_-12px_rgba(111,211,255,0.45)]",
  },

  rail: {
    name: "Rail",
    blurb: "A labelled sidebar (the document, your add-ons, the machine), and add-ons as a column beside it.",
    preview: { bar: "rail", keys: "beside", page: "#12100e", key: "#3b342b", accent: "#e0a86a" },
    backdrop: "bg-[#12100e] bg-[radial-gradient(ellipse_55%_45%_at_50%_50%,#241d16,transparent)]",
    vars: {
      "--color-casBody": "#1a1714",
      "--color-casBodyLow": "#14110f",
      "--color-casKeyFn": "#2b2620",
      "--color-casKeyFnText": "#f3ece1",
      "--color-casKeyNum": "#3b342b",
      "--color-casKeyNumText": "#fdf8ef",
      "--color-casKeyLight": "#3b342b",
      "--color-casKeyLightText": "#fdf8ef",
      "--color-casKeyLip": "#0d0b09",
      "--color-casKeyAlt": "#e0a86a",
      "--color-casPad": "#221e19",
      "--color-casPadRim": "#3a332b",
      "--color-casPadText": "#f3ece1",
      "--color-casCtrl": "#b9762f",
      "--color-casCtrlText": "#ffffff",
    },
    body: "rounded-[26px] border-white/10 bg-[#1a1714] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9),inset_0_1px_0_0_rgba(255,255,255,0.07)]",
    screen: "rounded-[8px] ring-white/15 shadow-[0_0_60px_-14px_rgba(224,168,106,0.4)]",
  },

  split: {
    name: "Split",
    blurb: "A bar across the top, and the window split between the calculator and a pane of add-on tabs.",
    preview: { bar: "header", keys: "beside", page: "#101214", key: "#3a4046", accent: "#8fd1a8" },
    backdrop: "bg-[#101214]",
    vars: {
      "--color-casBody": "#1b1d20",
      "--color-casBodyLow": "#16181a",
      "--color-casKeyFn": "#2a2e33",
      "--color-casKeyFnText": "#eef1f3",
      "--color-casKeyNum": "#3a4046",
      "--color-casKeyNumText": "#ffffff",
      "--color-casKeyLight": "#3a4046",
      "--color-casKeyLightText": "#ffffff",
      "--color-casKeyLip": "#0a0b0c",
      "--color-casKeyAlt": "#8fd1a8",
      "--color-casPad": "#1f2226",
      "--color-casPadRim": "#33383e",
      "--color-casPadText": "#eef1f3",
      "--color-casCtrl": "#3f8f5f",
      "--color-casCtrlText": "#ffffff",
    },
  },
};

export const THEME_IDS = Object.keys(THEMES) as ThemeId[];

/** The theme this browser chose, "studio" for one it doesn't know (a draft's, "draft-paper", is its theme now). */
export function loadTheme(): ThemeId {
  const id = pref<string>("theme", "studio").replace(/^draft-/, "");
  return (THEME_IDS as string[]).includes(id) ? (id as ThemeId) : "studio";
}

export function saveTheme(id: ThemeId) {
  setPref("theme", id);
}
