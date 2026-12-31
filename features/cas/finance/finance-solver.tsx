// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import { useEffect, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { formatFloat } from "../engine/format";
import { giacName } from "../engine/translate";
import type { Key } from "../keys";
import { DropArrow, DropdownList, listKeyPress, openList, type ListState } from "../menus/dropdown";
import { ScrollBar } from "../menus/scroll";
import { solveTvm, type TvmField } from "./tvm";

/**
 * Finance Solver: a full-screen form of N,
 * I(%), PV, Pmt, FV, PpY, CpY and PmtAt. Enter on any of the first five
 * works it out from the others and stores all eight in the problem's tvm.
 * variables (tvm.n, tvm.i …), which the form is filled from the next time
 * it's opened: values typed and not solved with are gone, as on the
 * handheld. Changing PpY sets CpY to match.
 */
type Field = { key: TvmField | "ppy" | "cpy" | "at"; label: string; help: string };

const FIELDS: Field[] = [
  { key: "n", label: "N:", help: "N: the number of payments" },
  { key: "i", label: "I(%):", help: "I(%): the yearly interest rate" },
  { key: "pv", label: "PV:", help: "PV: the present value" },
  { key: "pmt", label: "Pmt:", help: "Pmt: the payment each period" },
  { key: "fv", label: "FV:", help: "FV: the future value" },
  { key: "ppy", label: "PpY:", help: "PpY: payments a year" },
  { key: "cpy", label: "CpY:", help: "CpY: compounding periods a year" },
  { key: "at", label: "PmtAt:", help: "PmtAt: payments at the end or the start of each period" },
];

/**
 * `full` keeps a solved value at full precision behind its 14-digit display,
 * so solving back for another field comes out exact. Editing a field drops
 * its full value. `solved` is the field last worked out, until one is edited:
 * the tvm. variables hold what the form shows.
 */
export type FinanceState = { values: string[]; full?: (number | undefined)[]; focus: number; fresh: boolean; list?: ListState | null; solved?: number };

/** The variable each field is stored in, in the fields' order. */
export const TVM_VARS = ["tvm.n", "tvm.i", "tvm.pv", "tvm.pmt", "tvm.fv", "tvm.ppy", "tvm.cpy", "tvm.pmtat"];

/** PmtAt's dropdown. */
const AT = 7;
export const PMT_AT = ["END", "BEGIN"];

/** Choose PmtAt's option i from its open list. */
export function financePick(s: FinanceState, i: number): FinanceState {
  const v = PMT_AT[i];
  if (!s.list || v === undefined) return { ...s, list: null };
  return { ...s, list: null, focus: AT, fresh: true, solved: undefined, values: s.values.map((x, k) => (k === AT ? v : x)) };
}

export const newFinance = (): FinanceState => ({
  values: ["0.", "0.", "0.", "0.", "0.", "1", "1", "END"],
  focus: 0,
  fresh: true,
});

/** Numbers as the handheld fills them in: up to 14 significant digits, with the decimal point. */
const show = (v: number) => formatFloat(v, 14);

/** A field's text as a number. */
const number = (text: string) => Number(text.replace("−", "-"));

/**
 * What a field shows: every digit while it's the one being edited, the document's Display Digits
 * otherwise (checked on a real CX II CAS). A whole number stays as it was typed.
 */
export function financeText(s: FinanceState, i: number, digits: number): string {
  const text = s.values[i] ?? "";
  return i === s.focus || !/[.Eᴇ]/.test(text) || !Number.isFinite(number(text)) ? text : formatFloat(number(text), digits);
}

/** What the form stores as it works a field out: each tvm. variable's name in the engine and its value, a whole number exact as typed and anything else a decimal. */
export function tvmDefinitions(s: FinanceState): string[] {
  return TVM_VARS.map((name, i) => {
    const text = (s.values[i] ?? "").replace("−", "-");
    const v = i === AT ? String(PMT_AT.indexOf(text)) : /^-?\d+$/.test(text) ? text : decimal(s.full?.[i] ?? Number(text));
    return `${giacName(name)}:=${v}`;
  });
}
/** A decimal of 14 digits as Giac reads one: 20.0, not 20. */
const decimal = (v: number) => {
  const t = String(Number(v.toPrecision(14)));
  return /[.e]/.test(t) ? t : `${t}.0`;
};

/**
 * The form as it opens: each field from its tvm. variable (values, each as the engine gives it, a whole
 * number exact), 0. or 1 where there's none. One that isn't a number the form can use puts every
 * field back to its default, and bad names it (checked on a real CX II CAS).
 */
export function financeFrom(values: ReadonlyMap<string, string>): { state: FinanceState; bad?: string } {
  const state = newFinance();
  for (const [i, name] of TVM_VARS.entries()) {
    const text = values.get(name);
    if (text === undefined) continue;
    const v = Number(text);
    if (!text.trim() || !Number.isFinite(v) || ((i === 5 || i === 6) && !(v > 0)) || (i === AT && v !== 0 && v !== 1)) return { state: newFinance(), bad: name };
    state.values[i] = i === AT ? PMT_AT[v]! : /^-?\d+$/.test(text) ? text : show(v);
  }
  return { state };
}

/** define: what to store in the engine, once a field has been worked out. */
export type FinanceResult = { state: FinanceState | null; error?: string; define?: string[] };

export function financeKeyPress(s: FinanceState, key: Key): FinanceResult {
  if (s.list) {
    const r = listKeyPress(s.list, PMT_AT, key);
    if (r.pick !== undefined) return { state: financePick(s, r.pick) };
    if (!r.pass) return { state: { ...s, list: r.list } };
    s = { ...s, list: null };
  }
  const field = FIELDS[s.focus]!;
  const n = FIELDS.length;
  const set = (v: string): FinanceResult => {
    const values = s.values.map((x, i) => (i === s.focus ? v : x));
    const full = (s.full ?? []).map((x, i) => (i === s.focus ? undefined : x));
    // A new PpY brings CpY with it.
    if (field.key === "ppy") {
      values[6] = v;
      full[6] = undefined;
    }
    return { state: { ...s, values, full, fresh: false, solved: undefined } };
  };
  const current = s.fresh ? "" : (s.values[s.focus] ?? "");
  switch (key.k) {
    case "esc":
      return { state: null };
    case "tab":
    case "down":
    case "up": {
      // PpY and CpY are spinners: ▲ and ▼ count them up and down, never below 1, and only tab moves on
      // (checked on a real CX II CAS).
      if ((field.key === "ppy" || field.key === "cpy") && key.k !== "tab") {
        const now = Math.floor(Number((s.values[s.focus] ?? "1").replace("−", "-")));
        const next = Math.max(1, (Number.isFinite(now) ? now : 1) + (key.k === "up" ? 1 : -1));
        return { state: { ...set(String(next)).state!, fresh: true } };
      }
      return { state: { ...s, focus: (s.focus + (key.k === "up" ? n - 1 : 1)) % n, fresh: true } };
    }
    case "right":
      // ► opens PmtAt's list, as on the handheld.
      if (field.key === "at") return { state: { ...s, list: openList(AT, PMT_AT, s.values[AT] ?? "") } };
      return { state: s };
    case "backspace":
      return field.key === "at" ? { state: s } : set(current.slice(0, -1));
    case "char":
      return field.key === "at" ? { state: s } : set(current + key.c);
    case "text":
    case "paste":
      return field.key === "at" ? { state: s } : set(current + key.text);
    case "enter": {
      if (field.key === "ppy" || field.key === "cpy" || field.key === "at") {
        return { state: { ...s, focus: (s.focus + 1) % n, fresh: true } };
      }
      const num = (i: number) => s.full?.[i] ?? number(s.values[i] ?? "");
      const t = {
        n: num(0),
        i: num(1),
        pv: num(2),
        pmt: num(3),
        fv: num(4),
        ppy: num(5),
        cpy: num(6),
        begin: s.values[7] === "BEGIN",
      };
      const others = [0, 1, 2, 3, 4, 5, 6].filter((i) => i !== s.focus).map(num);
      if (others.some((v) => !Number.isFinite(v)) || !(t.ppy > 0) || !(t.cpy > 0)) {
        return { state: s, error: "Error: Invalid value" };
      }
      const v = solveTvm(t, field.key);
      if (!Number.isFinite(v)) return { state: s, error: "Error: No solution found" };
      const full = [...(s.full ?? [])];
      full[s.focus] = v;
      const next = { ...s, values: s.values.map((x, i) => (i === s.focus ? show(v) : x)), full, fresh: true, solved: s.focus };
      return { state: next, define: tvmDefinitions(next) };
    }
    default:
      return { state: s };
  }
}

export function FinanceSolver({
  state,
  digits,
  onFocus,
  onOpenList,
  onPick,
  onHighlight,
  onCloseList,
}: {
  state: FinanceState;
  /** The document's Display Digits. */
  digits: number;
  onFocus: (i: number) => void;
  /** PmtAt clicked: its list opens. */
  onOpenList: () => void;
  onPick: (i: number) => void;
  onHighlight: (i: number) => void;
  onCloseList: () => void;
}) {
  // State, not a ref, so the scrollbar redraws once the box is there.
  const [list, setList] = useState<HTMLDivElement | null>(null);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const box = list;
    const el = box?.querySelector<HTMLElement>(`[data-field="${state.focus}"]`);
    if (!box || !el) return;
    if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop - 4;
    else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight + 4;
  }, [state.focus]);

  const field = FIELDS[state.focus]!;
  const solvable = state.focus < 5;
  return (
    <div
      ref={setRoot}
      role="dialog"
      aria-label="Finance Solver"
      className="absolute inset-0 flex animate-fade flex-col bg-casScreen font-casui text-[3.9cqw]"
    >
      {/* Laid out as the handheld lays it out (checked on a real CX II CAS): the title over an inset rule, each label left of its box, rows 23 of its 240 px tall and 4 apart. */}
      <div className="mx-[1.6cqw] border-b-[0.3cqw] border-casRule px-[0.4cqw] pb-[1.2cqw] pt-[1.4cqw] text-[4.6cqw] font-bold leading-tight">
        Finance Solver
      </div>
      <div className="flex min-h-0 flex-1 pr-[1cqw]">
      <div
        ref={setList}
        data-scroll
        className="relative grid min-h-0 min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] content-start items-center gap-x-[2.6cqw] gap-y-[1.25cqw] overflow-y-auto pb-[1.4cqw] pt-[1.6cqw] pl-[3cqw] pr-[4cqw] scrollbar-none"
      >
        {FIELDS.map((f, i) => {
          const focused = i === state.focus;
          const spinner = f.key === "ppy" || f.key === "cpy";
          const at = f.key === "at";
          return (
            <div key={f.key} className="contents">
              {/* Once a field is worked out the labels are bold and its own is boxed, until one is edited: what's shown is what the tvm. variables hold. */}
              <label className={cn("justify-self-end whitespace-nowrap px-[0.6cqw] text-casLabel", state.solved !== undefined && "font-bold", state.solved === i && "border-[0.4cqw] border-casLabel")}>{f.label}</label>
              <button
                type="button"
                tabIndex={-1}
                data-field={i}
                {...(at ? { "aria-haspopup": "listbox" as const, "aria-expanded": Boolean(state.list) } : {})}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => (at ? onOpenList() : onFocus(i))}
                className={cn(
                  "flex h-[7.2cqw] items-center justify-between text-left",
                  focused ? "border-[0.4cqw] border-casSelect" : "border-[0.25cqw] border-casInk",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 hover:opacity-90 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}
              >
                <span className={cn("flex min-w-0 flex-1 items-center px-[1.2cqw]", spinner && "justify-center")}>
                  <span className={cn(focused && state.fresh && !at && "bg-casSelectSoft", at && "text-casLabel")}>
                    {financeText(state, i, digits)}
                  </span>
                  {focused && !at && (
                    <span className="ml-px h-[4cqw] w-px bg-casInk motion-safe:animate-casblink" />
                  )}
                </span>
                <span className="flex h-full w-[6.6cqw] shrink-0 items-center justify-center border-l-[0.25cqw] border-casInk">
                  {spinner ? (
                    <svg aria-hidden viewBox="0 0 6 10" className="h-[4.6cqw]">
                      <path d="M3 0.5 L5.5 4 L0.5 4 Z" fill="currentColor" />
                      {/* ▼ is greyed at 1, the least it goes to. */}
                      <path d="M3 9.5 L5.5 6 L0.5 6 Z" fill="currentColor" opacity={Number(state.values[i]) <= 1 ? 0.3 : 1} />
                    </svg>
                  ) : (
                    <DropArrow open={at && Boolean(state.list)} />
                  )}
                </span>
              </button>
            </div>
          );
        })}
      </div>
      <ScrollBar target={list} />
      </div>
      <div className="flex h-[16cqw] shrink-0 flex-col items-center justify-center gap-[1.4cqw] mx-[1.6cqw] border-t-[0.5cqw] border-casRule text-casLabel">
        {solvable && state.solved === state.focus ? (
          <>
            <span>Stored for this problem in</span>
            <span>tvm.n, tvm.i, tvm.pv, tvm.pmt, …</span>
          </>
        ) : (
          <>
            {solvable && <span>Enter works this one out from the others</span>}
            <span>{field.help}</span>
          </>
        )}
      </div>
      {state.list && (
        <DropdownList
          root={root}
          anchor={root?.querySelector<HTMLElement>(`[data-field="${AT}"]`) ?? null}
          options={PMT_AT}
          sel={state.list.sel}
          label="PmtAt"
          onPick={onPick}
          onHighlight={onHighlight}
          onClose={onCloseList}
        />
      )}
    </div>
  );
}
