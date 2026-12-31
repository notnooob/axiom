// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import { useEffect, useLayoutEffect, useState } from "react";
import { cn } from "@/shared/lib/utils";
import type { Key } from "../keys";
import { DropArrow, DropdownList, listKeyPress, openList, type ListState } from "./dropdown";
import { MathView } from "../math/render";
import { ScrollBar } from "./scroll";
import { parse } from "../math/ast";
import { astToRow, chars } from "../math/tree";
import type { MenuAction } from "./types";

/**
 * Wizard dialogs ("Normal Cdf…", "Solve System of Equations…"): labelled
 * fields, Tab or the arrows between them, Enter for OK. OK pastes the built
 * command into the entry line, as the handheld does. A dropdown field opens
 * its list with ► or a click (dropdown.tsx), as on the handheld. Focus runs
 * on past the fields to the buttons (focus = fields.length + button), and the
 * touchpad's click acts on what has focus: a checkbox toggles, a list opens,
 * a button is pressed.
 */
type Wizard = Extract<MenuAction, { kind: "wizard" }>;
/** `focus`: a field, or past them a button. `fresh`: the focused field's contents are selected, so typing replaces them. `list`: a dropdown's open list. */
export type WizardState = { wizard: Wizard; values: string[]; focus: number; fresh: boolean; list?: ListState | null; back?: WizardState };

export const openWizard = (wizard: Wizard): WizardState => ({
  wizard,
  values: wizard.fields.map((f) => f.value ?? f.options?.[0] ?? ""),
  // A dialog that opens on a heading (Complete the square's "With respect to") starts on the field under it.
  focus: Math.max(0, wizard.fields.findIndex((f) => !f.heading)),
  fresh: true,
});

/** The command text a filled-in wizard builds, empty trailing arguments dropped. */
export function buildWizard(w: WizardState): string {
  if (w.wizard.make) return w.wizard.make(w.values.map((v) => v.trim()));
  // Any number of fields: a long Hide/Show lists every object.
  const value = (i: number) => {
    const f = w.wizard.fields[i];
    const v = w.values[i]?.trim() ?? "";
    // A worded choice puts its code in the command.
    const at = f?.codes && f.options ? f.options.indexOf(v) : -1;
    return at >= 0 ? f!.codes![at]! : v;
  };
  let out = w.wizard.build.replace(/\{(\d+)\}/g, (_, i: string) => value(Number(i)));
  // Blank arguments at the end of a call or a command (before ":" or the end) are dropped.
  out = out.replace(/,+\)/g, ")").replace(/,+(?=\s*(:|$))/g, "");
  return out;
}

/** Choose option i of the open list's field, and close the list. */
export function wizardPick(w: WizardState, i: number): WizardState {
  const l = w.list;
  const v = l ? w.wizard.fields[l.field]?.options?.[i] : undefined;
  if (!l || v === undefined) return { ...w, list: null };
  return { ...w, list: null, focus: l.field, fresh: true, values: w.values.map((x, k) => (k === l.field ? v : x)) };
}

/** The first required field left empty, as the handheld's Input Error names it, or null. */
export function missingField(w: WizardState): string | null {
  const i = w.wizard.fields.findIndex((f, k) => f.required && !w.values[k]?.trim());
  return i < 0 ? null : `Input Error: Required field is empty! Field # ${i + 1}: ${w.wizard.fields[i]!.label}`;
}

/** The dialog's buttons: a pack's own (extend.ts), or OK and Cancel; one of its own at the left comes before them. */
export const wizardButtons = (w: WizardState) => [...(w.wizard.aside ? [w.wizard.aside.label] : []), ...(w.wizard.buttons ?? ["OK", "Cancel"])];
/** Where OK is among them. */
const okAt = (w: WizardState) => (w.wizard.aside ? 1 : 0);
/** The dialog its button at the left opens, over it. */
export const openAside = (w: WizardState): WizardState => ({ ...openWizard(w.wizard.aside!.open), back: { ...w, list: null } });

/** `button`: a pack dialog's button other than the first was pressed (the first is `done`). */
export function wizardKeyPress(w: WizardState, key: Key): { state: WizardState | null; done?: string; error?: string; button?: number } {
  if (w.list) {
    // Click in an open list picks, as Enter does.
    const r = listKeyPress(w.list, w.wizard.fields[w.list.field]?.options ?? [], key.k === "click" ? { k: "enter" } : key);
    if (r.pick !== undefined) return { state: wizardPick(w, r.pick) };
    if (!r.pass) return { state: { ...w, list: r.list } };
    w = { ...w, list: null };
  }
  const field = w.wizard.fields[w.focus];
  const set = (v: string) => ({ state: { ...w, fresh: false, values: w.values.map((x, i) => (i === w.focus ? v : x)) } });
  const current = w.fresh ? "" : (w.values[w.focus] ?? "");
  const n = w.wizard.fields.length;
  const buttons = wizardButtons(w).length;
  const button = w.focus - n;
  // On a button, Enter and click press it; ◄ ► move between them; typing does nothing.
  if (button >= 0) {
    if ((key.k === "left" || key.k === "right") && buttons > 1) {
      const b = Math.min(buttons - 1, Math.max(0, button + (key.k === "left" ? -1 : 1)));
      return { state: { ...w, focus: n + b } };
    }
    if ((key.k === "enter" || key.k === "click") && button < okAt(w)) return { state: openAside(w) };
    if ((key.k === "enter" || key.k === "click") && button > okAt(w)) return { state: null, button: w.wizard.buttons ? button : undefined };
    if (key.k === "click") key = { k: "enter" };
    if (key.k === "backspace" || key.k === "char" || key.k === "text") return { state: w };
  }
  switch (key.k) {
    case "esc":
      return { state: w.back ?? null };
    case "click":
      // A checkbox toggles and a list opens; a field that takes typing just keeps focus.
      if (field?.check || field?.options?.length) return wizardKeyPress(w, { k: "right" });
      return { state: w };
    case "enter": {
      if (w.wizard.chart) return { state: w.back ?? null };
      const missing = missingField(w) ?? w.wizard.validate?.(w.values) ?? null;
      if (missing) return { state: w, error: missing };
      if (w.wizard.then) return { state: { ...openWizard(w.wizard.then(w.values)), back: w } };
      return { state: null, done: buildWizard(w) };
    }
    case "tab":
    case "down":
    case "up": {
      // A greyed field is passed over; after the last field come the buttons.
      const d = key.k === "up" ? -1 : 1;
      const all = n + buttons;
      let f = w.focus;
      for (let i = 0; i < all; i++) {
        f = (f + d + all) % all;
        if (!w.wizard.fields[f]?.disabled && !w.wizard.fields[f]?.heading) break;
      }
      return { state: { ...w, focus: f, fresh: true } };
    }
    case "left":
    case "right":
      if (field?.check) return set(w.values[w.focus] === "Yes" ? "No" : "Yes");
      // ► opens a dropdown's list; ◄ does nothing to it, as on the handheld.
      if (key.k === "right" && field?.options?.length) return { state: { ...w, list: openList(w.focus, field.options, w.values[w.focus] ?? "") } };
      return { state: w };
    case "backspace":
      return field?.check || (field?.options && !field.free) ? { state: w } : set(current.slice(0, -1));
    case "char":
      if (field?.check) return key.c === " " ? set(w.values[w.focus] === "Yes" ? "No" : "Yes") : { state: w };
      return field?.options && !field.free ? { state: w } : set(current + key.c);
    case "text":
      return field?.check || (field?.options && !field.free) ? { state: w } : set(current + key.text);
    default:
      return { state: w };
  }
}

export function WizardDialog({
  state,
  onFocus,
  onOk,
  onCancel,
  onArrow,
  onPick,
  onHighlight,
  onCloseList,
  onButton,
  onAside,
}: {
  state: WizardState;
  onFocus: (i: number) => void;
  onOk: () => void;
  onCancel: () => void;
  /** ► on field i: a dropdown's list opens, a checkbox toggles. */
  onArrow: (i: number) => void;
  /** An option clicked in the open list. */
  onPick: (i: number) => void;
  onHighlight: (i: number) => void;
  onCloseList: () => void;
  /** A button other than the first (which is onOk) of a dialog that names its own (extend.ts). */
  onButton?: (i: number) => void;
  /** The dialog's own button at the left (Colors...). */
  onAside?: () => void;
}) {
  const arrows = state.wizard.arrows ?? true;
  // State, not a ref, so the scrollbar redraws once the box is there.
  const [fields, setFields] = useState<HTMLDivElement | null>(null);
  // The whole screen: the open list is drawn over it, not cut off by the dialog.
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const list = state.list;
  const listField = list ? state.wizard.fields[list.field] : undefined;
  // As on the handheld, a dialog floats over the page while it fits; one too
  // tall for that takes the whole screen (Linear Regression), and one that
  // still has to scroll there gets rules under its title and over its buttons
  // (Document Settings). Checked on a real CX II CAS.
  const [full, setFull] = useState(false);
  const [scrolls, setScrolls] = useState(false);
  useLayoutEffect(() => setFull(false), [state.wizard]);
  useLayoutEffect(() => {
    if (!fields) return;
    const measure = () => {
      const over = fields.scrollHeight > fields.clientHeight;
      if (over && !full) setFull(true);
      else setScrolls(full && over);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(fields);
    for (const c of fields.children) ro.observe(c);
    return () => ro.disconnect();
  }, [fields, full, state.wizard]);
  // A dialog of only lists and checkboxes (the settings) sizes its lists to their longest choice; one that takes typing gives every box the same room.
  const listsOnly = state.wizard.fields.every((f) => f.check || f.heading || (f.options && !f.free));
  // A long dialog (Document Settings) scrolls; keep the focused field in view.
  useEffect(() => {
    const box = fields;
    const el = box?.querySelector<HTMLElement>(`[data-field="${state.focus}"]`);
    if (!box || !el) return;
    if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop - 4;
    else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight + 4;
  }, [state.focus]);
  // Measured on a real CX II CAS (320 px across, so a pixel is 0.3125cqw): the
  // label sits left of its box, right-aligned in a column; a box is 21 px tall
  // (23 with an arrow) and rows are 4 px apart; a typing box is about 148 px
  // wide and fills a dialog made wider by its title or note; OK is 49 by 25 px
  // at the bottom right with Cancel beside it.
  const ruled = full && scrolls;
  return (
    <div ref={setRoot} className={cn("absolute inset-0 flex items-center justify-center font-casui text-[3.9cqw]", !full && "py-[2cqw]")}>
      {/* A floating dialog fits what it holds, between half and 85% of the screen; a full one takes it all. */}
      <div className={cn("flex animate-pop", full ? "h-full w-full" : "max-h-full w-fit min-w-[50%] max-w-[85%]")}>
        <div
          role="dialog"
          aria-label={state.wizard.title}
          data-layout={full ? "full" : "float"}
          className={cn("flex min-h-0 w-full flex-col bg-casScreen", !full && "border border-casRule")}
        >
          {/* The rules stop short of the screen's edges, as the handheld draws them. */}
          <div className={cn("mx-[1.6cqw] px-[0.4cqw] pt-[1.4cqw] text-[4.6cqw] font-bold leading-tight", ruled ? "border-b-[0.3cqw] border-casRule pb-[1.4cqw]" : "pb-[2.2cqw]")}>
            {state.wizard.title}
          </div>
          {state.wizard.note && <div className={cn("px-[2cqw] pb-[1.8cqw] text-casLabel", ruled ? "pt-[1.6cqw]" : "-mt-[1cqw]")}>{state.wizard.note}</div>}
          {state.wizard.blocks?.map((b, i) => (
            <div key={i} className="-mt-[1cqw] px-[2cqw] pb-[1.8cqw] text-casLabel">
              {"math" in b ? <MathLine text={b.math} /> : b.text}
            </div>
          ))}
          <div className="flex min-h-0 flex-1 pr-[1cqw]">
          <div
            ref={setFields}
            data-scroll
            className={cn(
              "relative grid min-h-0 min-w-0 flex-1 content-start items-center gap-x-[2.2cqw] gap-y-[1.25cqw] overflow-y-auto px-[2cqw] pb-[0.4cqw] scrollbar-none",
              // Floating, the boxes fill what the dialog leaves them; full-screen they keep that width, left-aligned, as the handheld does.
              full ? "grid-cols-[auto_auto] justify-start" : "grid-cols-[auto_minmax(0,1fr)]",
              ruled ? "pt-[2.2cqw]" : "pt-[0.4cqw]",
            )}
          >
            {state.wizard.fields.map((f, i) =>
              f.heading ? (
                <div key={f.label} className="col-span-2 whitespace-nowrap text-left text-casLabel">
                  {f.label}
                </div>
              ) : f.check ? (
                <button
                  key={f.label}
                  type="button"
                  tabIndex={-1}
                  role="checkbox"
                  aria-checked={state.values[i] === "Yes"}
                  data-field={i}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onFocus(i);
                    onArrow(i);
                  }}
                  className={cn(
                    "col-span-2 flex h-[7.2cqw] items-center gap-[1.4cqw] justify-self-start whitespace-nowrap border-[0.4cqw] px-[0.6cqw] text-casLabel",
                    f.disabled && "pointer-events-none opacity-45",
                    i === state.focus ? "border-casSelect" : "border-transparent",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 hover:opacity-90 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}
                >
                  <CheckBox on={state.values[i] === "Yes"} />
                  {f.label}
                </button>
              ) : (
              <div key={f.label} className={cn("contents", f.disabled && "[&>*]:pointer-events-none [&>*]:opacity-45")}>
                <label className={cn("whitespace-nowrap text-casLabel", f.stacked ? "col-span-2 text-left" : "text-right")}>{f.label}</label>
                <button
                  type="button"
                  tabIndex={-1}
                  data-field={i}
                  aria-disabled={f.disabled || undefined}
                  {...(f.options ? { "aria-haspopup": "listbox" as const, "aria-expanded": list?.field === i } : {})}
                  onMouseDown={(e) => e.preventDefault()}
                  // A click on a dropdown opens its list, as on the handheld; a field that also takes typing opens it from its arrow.
                  onClick={() => (f.options && !f.free ? onArrow(i) : onFocus(i))}
                  className={cn(
                    "flex items-center justify-between text-left",
                    arrows || f.options ? "h-[7.2cqw]" : "h-[6.6cqw]",
                    // A typing box asks for its 148 px but gives way to the column (the % bounds don't count while the column is sized).
                    !listsOnly && "w-[46cqw] min-w-full max-w-full",
                    f.stacked && "col-span-2",
                    i === state.focus ? "border-[0.4cqw] border-casSelect" : "border-[0.25cqw] border-casInk",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 hover:opacity-90 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}
                >
                  <span className="flex min-w-0 flex-1 items-center px-[1.2cqw]">
                    <span className="grid min-w-0">
                      {/* Selected text marks a field that typing replaces; a dropdown (no typing) shows only its border, as on the handheld. */}
                      <span className={cn("flex min-w-0 items-center [grid-area:1/1]", list?.field === i ? "text-casLabel" : undefined)}>
                        <span className={cn("truncate", list?.field !== i && i === state.focus && state.fresh && state.values[i] && !(f.options && !f.free) && "bg-casSelectSoft")}>
                          {state.values[i] || (f.hint && i !== state.focus && <span className="text-casDim">{f.hint}</span>)}
                        </span>
                        {i === state.focus && !list && !(f.options && !f.free) && (
                          <span className="ml-px h-[4cqw] w-px shrink-0 bg-casInk motion-safe:animate-casblink" />
                        )}
                      </span>
                      {/* The list's longest choice, unseen, so the box is wide enough for any of them. */}
                      {listsOnly &&
                        f.options?.map((o) => (
                          <span key={o} aria-hidden data-size={o} className="invisible h-0 whitespace-nowrap [grid-area:1/1] after:content-[attr(data-size)]" />
                        ))}
                    </span>
                  </span>
                  {(arrows || f.options) && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        onFocus(i);
                        if (f.options) onArrow(i);
                      }}
                      className="flex h-full w-[6.6cqw] shrink-0 items-center justify-center border-l-[0.25cqw] border-casInk"
                    >
                      <DropArrow open={list?.field === i} />
                    </span>
                  )}
                </button>
                {f.previews && (
                  <div className="col-span-2 -mt-[0.6cqw] min-h-[5cqw] px-[1.2cqw] text-casInk" aria-live="polite">
                    <MathLine text={f.previews[f.options?.indexOf(state.values[i] ?? "") ?? -1] ?? ""} />
                  </div>
                )}
              </div>
              ),
            )}
          </div>
          <ScrollBar target={fields} />
          </div>
          {state.wizard.chart && <ColourChart colours={state.wizard.chart} />}
          {state.wizard.foot && <div className="px-[2cqw] pt-[2.4cqw] text-casLabel">{state.wizard.foot}</div>}
          <div className={cn("mx-[1.4cqw] flex gap-[2cqw] pb-[1.6cqw]", ruled ? "mt-[1.2cqw] border-t-[0.3cqw] border-casRule pt-[1.8cqw]" : "pt-[2cqw]", state.wizard.chart ? "justify-center" : "justify-end")}>
            {wizardButtons(state).map((label, k) => [label, k - okAt(state)] as const).map(([label, i]) => (
              <button
                key={i}
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={i < 0 ? onAside : i === 0 ? onOk : state.wizard.buttons && onButton ? () => onButton(i) : onCancel}
                className={cn(
                  "h-[7.8cqw] border-[0.25cqw] px-[2cqw]",
                  i === 0 && "min-w-[15.3cqw]",
                  i < 0 && "mr-auto",
                  // The focused button fills blue, as on the handheld; OK otherwise keeps its outline.
                  state.focus === state.wizard.fields.length + okAt(state) + i
                    ? "border-casSelect bg-casSelect text-casScreen"
                    : i === 0 ? "border-casRule" : "border-transparent",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 hover:opacity-90 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {list && listField?.options && (
        <DropdownList
          root={root}
          anchor={root?.querySelector<HTMLElement>(`[data-field="${list.field}"]`) ?? null}
          options={listField.options}
          sel={list.sel}
          label={listField.label.replace(/:$/, "")}
          onPick={onPick}
          onHighlight={onHighlight}
          onClose={onCloseList}
        />
      )}
    </div>
  );
}

/** The numbered colours of Conditional Color, five to a row as the handheld lays them out: each number in black or white, whichever reads on it. */
function ColourChart({ colours }: { colours: string[] }) {
  const light = (hex: string) => [1, 3, 5].reduce((sum, at, i) => sum + parseInt(hex.slice(at, at + 2), 16) * [0.3, 0.59, 0.11][i]!, 0) > 150;
  return (
    <ol aria-label="Colors" className="mx-auto grid w-fit grid-cols-5 gap-x-[2cqw] gap-y-[1.6cqw] pb-[1.6cqw]">
      {colours.map((c, i) => (
        <li
          key={i}
          className={cn("flex h-[5.6cqw] w-[5.6cqw] items-center justify-center border-[0.25cqw] border-casRule leading-none", light(c) ? "text-black" : "text-white")}
          style={{ background: c }}
        >
          {i + 1}
        </li>
      ))}
    </ol>
  );
}

/** Linear text drawn as the screen draws maths; text that doesn't parse is shown as it is. */
function MathLine({ text }: { text: string }) {
  if (!text) return null;
  let row;
  try {
    row = astToRow(parse(text));
  } catch {
    row = chars(text);
  }
  return <MathView row={row} speak />;
}

/** The handheld's checkbox: a square, with a tick when on. */
export function CheckBox({ on }: { on: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 10 10" className="h-[4cqw] w-[4cqw] shrink-0">
      <rect x="0.5" y="0.5" width="9" height="9" fill="none" stroke="currentColor" strokeWidth={0.8} className="text-casInk" />
      {on && <path d="M2 5.2 L4.2 7.4 L8.2 2.6" fill="none" strokeWidth={1.3} className="stroke-casSelect" />}
    </svg>
  );
}
