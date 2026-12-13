// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The menu key on a Notes page, item for item as the handheld's: Actions,
 * Templates, Insert, Format, Math Box Options and Calculations (the
 * Calculator's commands, typed into the current maths box).
 */
import { calculatorMenu, mathActions, mathMenu, selectVariable } from "../menus/calculator-menu";
import { PALETTE } from "../lists/lists-menu";
import { app, na, off, rule, sub, type Menu, type MenuAction, type MenuItem } from "../menus/types";
import type { NotesPage } from "../state/document";

const hinted = (item: MenuItem, hint: string): MenuItem => ({ ...item, hint });

/** Insert ▸ Shape, in the handheld's order: each is typed as its symbol, followed by the points (∠ABC, △ABC, ⊙O). */
export const SHAPES: [string, string][] = [
  ["Angle", "∠"],
  ["Triangle", "△"],
  ["Circle", "⊙"],
  ["Line", "↔"],
  ["Segment", "‾"],
  ["Ray", "→"],
  ["Vector", "⇀"],
];

/**
 * Calculations ▸ Define Variables: the Calculator's Actions without the
 * entries that only make sense on a Calculator page (Recall Definition,
 * Clear a–z, Clear History, Insert Comment, Lock), as the handheld trims it.
 */
const calcActions = calculatorMenu[0]!.items ?? [];
const pick = (label: string) => calcActions.find((i) => i.label === label)!;
const DEFINE_VARIABLES = sub("Define Variables", [pick("Define"), { ...pick("Delete Variable"), rule: false }, { ...pick("Library"), rule: false }]);

/** A colour list for Text color or Fill color, and None. */
const colours = (kind: "text" | "fill") => [...PALETTE.map(([name, hex]) => app(name, `notes:colour:${kind}:${hex}`)), app("None", `notes:colour:${kind}:`)];

/** An item that works on the maths box at the caret: greyed elsewhere. */
const box = (item: MenuItem, inBox: boolean): MenuItem => (inBox ? item : { ...item, action: undefined, unavailable: "put the cursor in a maths box" });

/** Whether the page is a Q&A one: Hide Answer works on its answers. */
const isQA = (p: NotesPage) => p.paras.some((para) => para.some((r) => typeof r === "object" && "text" in r && r.b && r.text.trim() === "Question:"));

/** Where the caret is, for the menu key: in a maths box, and what the box holds. */
export type NotesHere = { inBox: boolean; warning?: boolean; inactive?: boolean; error?: boolean };

/**
 * The menu key on a Notes page. Outside a maths box the handheld greys
 * what works on one box (Evaluate, Deactivate …) and all of Math Box Options.
 * In a box, checked on a real CX II CAS: Activate is greyed while the box
 * is active (Deactivate once it isn't), and Show Warning Info and Show
 * Error until its result came with one. `here` true is a box with nothing
 * to report (the command palette's listing).
 */
export function notesMenu(page: NotesPage, here: NotesHere | boolean = true): Menu {
  const at: NotesHere = typeof here === "boolean" ? { inBox: here } : here;
  const inBox = at.inBox;
  const unless = (item: MenuItem, on: boolean | undefined, why: string): MenuItem => (on || !inBox ? item : { ...item, action: undefined, unavailable: why });
  return [
    sub("Actions", [
      box(hinted(app("Evaluate", "notes:eval"), "Enter"), inBox),
      box(hinted(app("Approximate", "notes:approx"), "Ctrl+Enter"), inBox),
      box(app("Evaluate & Replace", "notes:evalReplace"), inBox),
      rule(unless(box(app("Deactivate", "notes:active:off"), inBox), !at.inactive, "the box is deactivated already")),
      app("Deactivate All", "notes:active:all-off"),
      unless(box(app("Activate", "notes:active:on"), inBox), at.inactive, "the box is active already"),
      app("Activate All", "notes:active:all-on"),
    ]),
    sub("Templates", [
      app("Q&A", "notes:tpl:qa"),
      app("Proof", "notes:tpl:proof"),
      // A new page is the Default template already.
      na("Default", "it's the template in use"),
      isQA(page) ? app(page.hideAnswer ? "Show Answer (Q&A)" : "Hide Answer (Q&A)", "notes:hideAnswer") : na("Hide Answer (Q&A)", "for a page made from the Q&A template"),
    ]),
    sub("Insert", [
      app("Math Box", "notes:math"),
      app("Chem Box", "notes:chem"),
      sub(
        "Shape",
        SHAPES.map(([label, sym]) => app(label, `notes:shape:${sym}`)),
      ),
      sub("Comment", [app("Teacher", "notes:comment:Teacher"), app("Reviewer", "notes:comment:Reviewer")]),
      app("Slider", "notesSlider"),
    ]),
    sub("Format", [
      // The handheld's Format Text panel: font, size and the six style buttons.
      app("Format text...", "notes:formatPanel"),
      // Line color is for shapes; text has none, as the handheld greys it.
      off("Line color"),
      sub("Fill color", colours("fill")),
      sub("Text color", colours("text")),
    ]),
    sub(
      "Math Box Options",
      [
        app("Math Box Attributes...", "notes:attrs"),
        rule(unless(app("Show Warning Info...", "notes:report:warn"), at.warning, "this box's result came with no warning")),
        unless(app("Show Error...", "notes:report:error"), at.error, "this box has no error"),
      ].map((it) => box(it, inBox)),
    ),
    // The Calculator's menu from Number to Finance; Functions & Programs is the Calculator's alone.
    sub("Calculations", [DEFINE_VARIABLES, ...calculatorMenu.slice(1, 8)]),
  ];
}

/** What the ctrl menu on a Notes page depends on: where the caret is, and what the box there holds. */
export type NotesContext = {
  inBox: boolean;
  selection: boolean;
  warning: boolean;
  inactive: boolean;
  variables: string[];
  error?: boolean;
  /** The selected text, for Math Actions on part of a box. */
  selected?: string;
  /** The box's input, for Math Actions on the whole box. */
  math?: string;
  /** Something has been cut or copied: Paste is greyed until then, as on the handheld. */
  clip?: boolean;
};

/** Format text…, which opens the Format Text panel, and Color with Line color greyed. */
const formatText = (): MenuItem => app("Format text...", "notes:formatPanel");
const colour = (): MenuItem => sub("Color", [na("Line color", "text has no lines to colour"), sub("Fill color", colours("fill")), sub("Text color", colours("text"))]);

/**
 * ctrl menu on a Notes page, as the handheld's: in a maths box, its warning,
 * editing, formatting, attributes and Actions; elsewhere in the text,
 * editing, formatting, inserting boxes, Actions and the things to type.
 * Actions' box items are greyed outside a box, as the handheld greys them.
 */
export function notesContextMenu(c: NotesContext): Menu {
  const sel = (label: string, id: string) => (c.selection ? app(label, id) : na(label, "nothing is selected"));
  // Greyed until something's been cut or copied, as checked on a real CX II CAS.
  const paste = (c.clip ?? true) ? app("Paste", "editPaste") : na("Paste", "cut or copy something first");
  const actions = sub("Actions", [
    c.inBox ? app("Evaluate", "notes:eval") : na("Evaluate", "the caret isn't in a maths box"),
    c.inBox ? app("Approximate", "notes:approx") : na("Approximate", "the caret isn't in a maths box"),
    c.inBox ? app("Evaluate & Replace", "notes:evalReplace") : na("Evaluate & Replace", "the caret isn't in a maths box"),
    rule(c.inBox && !c.inactive ? app("Deactivate", "notes:active:off") : na("Deactivate", c.inBox ? "the box is deactivated already" : "the caret isn't in a maths box")),
    app("Deactivate All", "notes:active:all-off"),
    c.inBox && c.inactive ? app("Activate", "notes:active:on") : na("Activate", c.inBox ? "the box is active already" : "the caret isn't in a maths box"),
    app("Activate All", "notes:active:all-on"),
  ]);
  const warning = c.warning ? app("Show Warning Info", "notes:report:warn") : na("Show Warning Info", "this box's result came with no warning");
  // Part of a box selected (checked on a real CX II CAS): Math Actions for what's selected, and Format text and Color after Actions.
  if (c.inBox && c.selection) {
    const math = mathActions(c.selected ?? "");
    return [
      warning,
      ...(math ? [rule(sub("Math Actions", math))] : []),
      rule(app("Cut", "editCut")),
      app("Copy", "editCopy"),
      paste,
      app("Delete", "editDelete"),
      rule(app("Math Box Attributes...", "notes:attrs")),
      rule(actions),
      formatText(),
      colour(),
    ];
  }
  // Text selected (checked on a real CX II CAS): editing, formatting and Convert to Math Box, nothing else.
  if (!c.inBox && c.selection)
    return [app("Cut", "editCut"), app("Copy", "editCopy"), paste, app("Delete", "editDelete"), rule(formatText()), colour(), rule(app("Convert to Math Box", "notes:convert"))];
  if (c.inBox) {
    // Checked on a real CX II CAS: Math Actions for the box's expression after the warning, and Graph before it for a relation in x and y.
    const math = mathMenu(c.math ?? "");
    return [
      warning,
      ...(math ? [...(math.graph ? [app("Graph", "mathGraph")] : []), sub("Math Actions", math.items)] : []),
      rule(sel("Cut", "editCut")),
      sel("Copy", "editCopy"),
      paste,
      // With nothing selected, Delete takes the box away.
      c.selection ? app("Delete", "editDelete") : app("Delete", "notes:deleteBox"),
      rule(formatText()),
      colour(),
      rule(app("Math Box Attributes...", "notes:attrs")),
      rule(actions),
    ];
  }
  return [
    sel("Cut", "editCut"),
    sel("Copy", "editCopy"),
    paste,
    sel("Delete", "editDelete"),
    rule(formatText()),
    colour(),
    rule(app("Insert Math Box", "notes:math")),
    app("Insert Chem Box", "notes:chem"),
    rule(actions),
    selectVariable(c.variables),
    app("Symbols...", "openSymbols"),
    app("Math Templates...", "openTemplates"),
    sub(
      "Shapes",
      SHAPES.map(([label, sym]) => app(label, `notes:shape:${sym}`)),
    ),
  ];
}

/** Math Box Attributes' Input & Output choices, in the handheld's order. */
const IN_OUT = ["Show Input & Output", "Hide Input", "Hide Output", "No Calculation"];

/**
 * Math Box Attributes, laid out as the handheld's (checked on a real CX II
 * CAS): Input & Output, Insert Symbol, Display Digits, Angle and two
 * checkboxes. Only Input & Output is built; the rest show the handheld's
 * defaults, greyed.
 */
export function mathBoxAttributes(a: { hideIn?: boolean; hideOut?: boolean; inactive?: boolean }): Extract<MenuAction, { kind: "wizard" }> {
  const now = a.hideOut && a.inactive ? 3 : a.hideIn ? 1 : a.hideOut ? 2 : 0;
  return {
    kind: "wizard",
    title: "Math Box Attributes (Current)",
    fields: [
      { label: "Input & Output:", value: IN_OUT[now], options: IN_OUT },
      { label: "Insert Symbol:", value: "▸", options: ["None", "▸", "=", "≠", "≈", "≅", "⇒"], disabled: true },
      { label: "Display Digits:", value: "Auto", options: ["Auto", "Float", ...Array.from({ length: 12 }, (_, i) => `Float ${i + 1}`)], disabled: true },
      { label: "Angle:", value: "Auto", options: ["Auto", "Radian", "Degree", "Gradian"], disabled: true },
      { label: "Wrap expressions", value: "Yes", check: true, disabled: true },
      { label: "Show warning indicator", value: "Yes", check: true, disabled: true },
    ],
    build: "notesattrs:{0}",
  };
}

/** What Math Box Attributes' OK asks for: No Calculation hides the result and stops the box working it out. */
export function readMathBoxAttributes(built: string): { hideIn: boolean; hideOut: boolean; noCalc: boolean } {
  const choice = built.slice("notesattrs:".length).split(":")[0] ?? "";
  return { hideIn: choice === "Hide Input", hideOut: choice === "Hide Output" || choice === "No Calculation", noCalc: choice === "No Calculation" };
}
