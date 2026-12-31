// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { motion } from "motion/react";
import { cn } from "@/shared/lib/utils";
import { presets } from "@/src/lib/presets";
import { AppIcon } from "../files/home";
import type { Key } from "../keys";
import { GlyphSprite, MenuGlyph } from "./icons";
import { MoreArrow, ScrollBar } from "./scroll";
import { isEnabled, looksOff, menuIndexForKey, menuKey, type Menu, type MenuAction, type MenuItem } from "./types";

/** A list's rows, without the ▲ ▼ marks that share its children. */
const rowsOf = (el: HTMLElement) => el.querySelectorAll<HTMLElement>(":scope > [role=menuitem]");
/** The part of a list that scrolls: the list itself, or the rows beside the var list's scrollbar. */
const rowsIn = (el: HTMLElement) => el.querySelector<HTMLElement>(":scope > [data-rows]") ?? el;

/** Menu motion: lists open in 200ms from their top-left corner, close in 140ms. */
const EASE = [0.16, 1, 0.3, 1] as const;
const OPEN = { initial: { opacity: 0, scale: 0.96 }, animate: { opacity: 1, scale: 1 }, transition: { duration: 0.2, ease: EASE } };
/** The whole menu, there at once. Without it, a menu opened just as the last one finishes fading takes over its element and stays invisible. */
const SHOWN = { opacity: 1, pointerEvents: "auto" as const, transition: { duration: 0 } };
// Clicks go through a closing menu to the page under it (it's still fading for a moment).
const CLOSE = { opacity: 0, pointerEvents: "none" as const, transition: { duration: 0.14, ease: [0.25, 0.46, 0.45, 0.94] as const } };

/**
 * The menu overlay: a numbered list over the top-left of the app, each
 * submenu opening to the right of its parent, the selected row in blue.
 * Keys: arrows to move, right or Enter into a submenu, left or Esc out, and
 * an item's number or letter to pick it directly, as on the handheld.
 */
/** `cols`: a key's panel (trig, π▸ …), laid out as a grid that many cells across. */
export type MenuState = { path: number[]; cols?: number };

export const openMenu = (cols?: number): MenuState => (cols ? { path: [0], cols } : { path: [0] });

/** Where a list opens: its first item that isn't greyed, as on the handheld (0 when all are). */
export const firstOn = (items: MenuItem[]) => Math.max(0, items.findIndex((it) => !looksOff(it)));

/** A menu opened on its first item that isn't greyed. */
export const openMenuOn = (items: Menu): MenuState => ({ path: [firstOn(items)] });

/** The next item from `from` going `step` (±1) that isn't greyed, wrapping; `from` itself when there's none. */
function nextOn(items: MenuItem[], from: number, step: number): number {
  for (let k = 1; k <= items.length; k++) {
    const i = (((from + step * k) % items.length) + items.length) % items.length;
    if (!looksOff(items[i]!)) return i;
  }
  return from;
}

function listAt(menu: Menu, path: number[], depth: number): MenuItem[] {
  let items: MenuItem[] = menu;
  for (let d = 0; d < depth; d++) items = items[path[d]!]?.items ?? [];
  return items;
}

/** A key's effect on the open menu: the next state (null when it closes) and, when an item was picked, its action and where it is. */
export type MenuKeyResult = { state: MenuState | null; action?: MenuAction; path?: number[] };

/** A key while the menu is open. */
export function menuKeyPress(menu: Menu, state: MenuState, key: Key): MenuKeyResult {
  if (state.cols) return gridKeyPress(menu, state, state.cols, key);
  const depth = state.path.length - 1;
  const items = listAt(menu, state.path, depth);
  const sel = state.path[depth] ?? 0;
  const setSel = (i: number) => ({ state: { path: [...state.path.slice(0, depth), i] } });
  const choose = (i: number): MenuKeyResult => {
    const item = items[i];
    if (!item || !isEnabled(item)) return setSel(i);
    if (item.items) return { state: { path: [...state.path.slice(0, depth), i, firstOn(item.items)] } };
    return { state: null, action: item.action, path: [...state.path.slice(0, depth), i] };
  };
  switch (key.k) {
    // The arrows pass over greyed items, as the handheld's do.
    case "up":
      return setSel(nextOn(items, sel, -1));
    case "down":
      return setSel(nextOn(items, sel, 1));
    case "right":
    case "enter":
      return choose(sel);
    case "left":
      return depth > 0 ? { state: { path: state.path.slice(0, -1) } } : { state };
    case "esc":
      return depth > 0 ? { state: { path: state.path.slice(0, -1) } } : { state: null };
    case "menu":
      return { state: null };
    case "char": {
      const i = menuIndexForKey(key.c);
      return i >= 0 && i < items.length && !items[i]!.bare ? choose(i) : { state };
    }
    default:
      return { state };
  }
}

/**
 * The keys that do what a click at path does from state, so a recorded click
 * plays back as keys: up to the submenu both share, then each item's key (in
 * a panel's grid, right arrows across to it, then Enter; in the var key's
 * list, whose rows have no keys, down to it).
 */
export function clickAsKeys(menu: Menu, state: MenuState, path: number[]): Key[] {
  if (state.cols) {
    const n = menu.length;
    const steps = ((path[0]! - (state.path[0] ?? 0)) % n + n) % n;
    return [...Array.from({ length: steps }, (): Key => ({ k: "right" })), { k: "enter" }];
  }
  if (menu[path[0]!]?.bare) {
    const steps = path[0]! - (state.path[0] ?? 0);
    return [...Array.from({ length: Math.abs(steps) }, (): Key => ({ k: steps < 0 ? "up" : "down" })), { k: "enter" }];
  }
  const opened = state.path.slice(0, -1);
  let shared = 0;
  while (shared < opened.length && shared < path.length - 1 && opened[shared] === path[shared]) shared++;
  return [...Array.from({ length: opened.length - shared }, (): Key => ({ k: "left" })), ...path.slice(shared).map((i): Key => ({ k: "char", c: menuKey(i) }))];
}

/** A panel's grid: the arrows move across and down, Enter picks, Esc closes. */
function gridKeyPress(menu: Menu, state: MenuState, cols: number, key: Key): MenuKeyResult {
  const sel = state.path[0] ?? 0;
  const n = menu.length;
  const to = (i: number) => ({ state: { ...state, path: [((i % n) + n) % n] } });
  switch (key.k) {
    case "left":
      return to(sel - 1);
    case "right":
      return to(sel + 1);
    case "up":
      return sel - cols >= 0 ? to(sel - cols) : { state };
    case "down":
      return sel + cols < n ? to(sel + cols) : { state };
    case "enter": {
      const item = menu[sel];
      return item && isEnabled(item) ? { state: null, action: item.action, path: [sel] } : { state };
    }
    case "esc":
    case "menu":
      return { state: null };
    default:
      return { state };
  }
}

export function MenuOverlay({
  menu,
  state,
  onPick,
  onHover,
}: {
  menu: Menu;
  state: MenuState;
  onPick: (path: number[]) => void;
  /** The pointer moved onto a row: select it, and open its submenu if it has one. */
  onHover: (path: number[]) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const lists = useRef<(HTMLDivElement | null)[]>([]);

  // Place each submenu beside its parent row, as the handheld does: just
  // overlapping the parent's right edge, level with the row, moved up to fit
  // the screen and moved left when there's no room on the right. Also keep
  // the selected row of each list in view.
  useLayoutEffect(() => {
    const b = box.current;
    if (!b) return;
    const W = b.clientWidth;
    const H = b.clientHeight;
    state.path.forEach((sel, depth) => {
      const outer = lists.current[depth];
      if (!outer) return;
      const el = rowsIn(outer);
      const row = rowsOf(el)[sel];
      // Keep the row clear of the ▲ ▼ strips (scroll.tsx), which sit over the list's edges.
      const pad = el.querySelector<HTMLElement>("[data-more] > span")?.offsetHeight ?? 0;
      if (row) {
        if (row.offsetTop - pad < el.scrollTop) el.scrollTop = row.offsetTop - pad;
        else if (row.offsetTop + row.offsetHeight + pad > el.scrollTop + el.clientHeight)
          el.scrollTop = row.offsetTop + row.offsetHeight + pad - el.clientHeight;
      }
      if (depth === 0) return;
      const parent = lists.current[depth - 1];
      const prow = parent && rowsOf(parent)[state.path[depth - 1]!];
      if (!parent || !prow) return;
      let left = parent.offsetLeft + parent.offsetWidth - 0.025 * W;
      if (left + el.offsetWidth > W) left = Math.max(0, W - el.offsetWidth);
      let top = parent.offsetTop + prow.offsetTop - parent.scrollTop;
      if (top + el.offsetHeight > H) top = Math.max(0, H - el.offsetHeight);
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
    });
  }, [menu, state]);

  if (state.cols) return <PanelGrid menu={menu} cols={state.cols} sel={state.path[0] ?? 0} onPick={onPick} onHover={onHover} />;
  const deepest = state.path.length - 1;
  return (
    <motion.div ref={box} initial={false} animate={SHOWN} exit={CLOSE} className="absolute inset-0 font-casui text-[3.9cqw]">
      <GlyphSprite />
      {state.path.map((sel, depth) => {
        const items = listAt(menu, state.path, depth);
        const glyphs = items.some((it) => it.glyph);
        if (items[0]?.bare)
          return (
            <VariableList key={depth} lists={lists} depth={depth}>
              {items.map((item, i) => (
                <MenuRow key={i} item={item} index={i} depth={depth} glyphs={glyphs} state={i === sel ? "selected" : "idle"} onClick={() => onPick([i])} onHover={() => onHover([i])} />
              ))}
            </VariableList>
          );
        return (
          <motion.div
            key={depth}
            ref={(el) => {
              lists.current[depth] = el;
            }}
            role="menu"
            {...OPEN}
            className="absolute left-0 top-0 max-h-full w-max min-w-[28cqw] max-w-[75cqw] origin-top-left overflow-y-auto border border-casRule bg-casScreen shadow-[0.6cqw_0.6cqw_0_rgba(0,0,0,0.12)] scrollbar-none"
          >
            <MoreArrow dir="up" />
            {items.map((item, i) => (
              <MenuRow
                key={`${depth}-${i}`}
                item={item}
                index={i}
                depth={depth}
                glyphs={glyphs}
                state={i !== sel ? "idle" : depth === deepest ? "selected" : "parent"}
                onClick={() => onPick([...state.path.slice(0, depth), i])}
                onHover={() => {
                  const here = [...state.path.slice(0, depth), i];
                  if (item.items && isEnabled(item)) onHover([...here, firstOn(item.items)]);
                  else onHover(here);
                }}
              />
            ))}
            <MoreArrow dir="down" />
          </motion.div>
        );
      })}
    </motion.div>
  );
}

/** The var key's list: as wide as its longest name, with a dialog's grey scrollbar once there are more names than fit, as the handheld draws it. */
function VariableList({ lists, depth, children }: { lists: RefObject<(HTMLDivElement | null)[]>; depth: number; children: ReactNode }) {
  const [rows, setRows] = useState<HTMLDivElement | null>(null);
  return (
    <motion.div
      ref={(el) => {
        lists.current[depth] = el;
      }}
      {...OPEN}
      className="absolute left-0 top-0 flex max-h-full w-max min-w-[22cqw] max-w-[75cqw] origin-top-left border border-casRule bg-casScreen shadow-[0.6cqw_0.6cqw_0_rgba(0,0,0,0.12)]"
    >
      <div ref={setRows} data-rows role="menu" aria-label="Variables" className="relative min-w-0 flex-1 overflow-y-auto scrollbar-none">
        {children}
      </div>
      <ScrollBar target={rows} />
    </motion.div>
  );
}

/**
 * A key's panel as the handheld shows it: a grid of equal cells floating
 * just under the entry line, the selected one in blue, a short last row
 * filled out with blanks.
 */
function PanelGrid({
  menu,
  cols,
  sel,
  onPick,
  onHover,
}: {
  menu: Menu;
  cols: number;
  sel: number;
  onPick: (path: number[]) => void;
  onHover: (path: number[]) => void;
}) {
  const blanks = (cols - (menu.length % cols)) % cols;
  return (
    <motion.div initial={false} animate={SHOWN} exit={CLOSE} className="absolute inset-0 font-casui text-[3.9cqw]">
      <motion.div {...OPEN} className="absolute left-[3cqw] top-[40%] origin-top-left">
        <div aria-hidden className="absolute inset-0 translate-x-[0.4cqw] translate-y-[0.4cqw] bg-casRule" />
        <div
          role="menu"
          className="relative grid gap-px border border-casRule bg-casRule"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(8.4cqw, 1fr))` }}
        >
          {menu.map((item, i) => {
            const enabled = isEnabled(item);
            return (
              <button
                key={i}
                type="button"
                tabIndex={-1}
                role="menuitem"
                aria-disabled={!enabled || undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPick([i])}
                onMouseEnter={() => onHover([i])}
                className={cn(
                  "flex h-[6.2cqw] items-center justify-center whitespace-nowrap px-[1.6cqw]",
                  i === sel ? "bg-casSelect text-casScreen" : enabled ? "bg-casScreen text-casInk" : "bg-casScreen text-casDim",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 hover:opacity-90 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}
              >
                {item.label}
              </button>
            );
          })}
          {Array.from({ length: blanks }, (_, i) => (
            <span key={`blank-${i}`} className="bg-casScreen" />
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}

function MenuRow({
  item,
  index,
  depth,
  state,
  glyphs,
  onClick,
  onHover,
}: {
  item: MenuItem;
  index: number;
  depth: number;
  /** The list has the handheld's icons: a column for them, which the blue bar leaves white. */
  glyphs?: boolean;
  state: "idle" | "selected" | "parent";
  onClick: () => void;
  onHover: () => void;
}) {
  const enabled = isEnabled(item);
  const dim = looksOff(item);
  return (
    <button
      type="button"
      tabIndex={-1}
      role="menuitem"
      aria-label={item.said && `${item.bare ? "" : `${menuKey(index)} `}${item.label}, ${item.said}`}
      aria-disabled={!enabled || undefined}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      onMouseEnter={state === "idle" ? onHover : undefined}
      className={cn(
        "relative flex h-[6.2cqw] w-full items-center whitespace-nowrap pr-[1.4cqw] text-left",
        glyphs ? "pl-[1cqw]" : "pl-[2cqw]",
        item.rule && "border-t border-casRule",
        state === "selected" && (dim ? "text-casSelectSoft" : "text-casScreen"),
        state === "parent" && (glyphs ? "text-casInk" : "bg-casSelectParent text-casInk"),
        state === "idle" && (dim ? "text-casDim" : "text-casInk"),
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 hover:opacity-90 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}
    >
      {/* The handheld's blue bar, sliding to the selected row instead of jumping. */}
      {state === "selected" && <motion.span aria-hidden layoutId={`menu-bar-${depth}`} transition={presets.snappy} className={cn("absolute inset-y-0 right-0 bg-casSelect", glyphs ? "left-[5.4cqw]" : "left-0")} />}
      {state === "parent" && glyphs && <span aria-hidden className="absolute inset-y-0 left-[5.4cqw] right-0 bg-casSelectParent" />}
      {glyphs && (
        <span className={cn("relative mr-[1.2cqw] flex h-[4.6cqw] w-[4cqw] shrink-0 items-center justify-center", dim && "opacity-40")}>
          {item.glyph && <MenuGlyph name={item.glyph} className="h-[4.2cqw] w-[4.2cqw]" />}
          {item.locked && <MenuGlyph name="varLocked" className="absolute -bottom-[0.3cqw] -right-[0.3cqw] h-[2.4cqw] w-[2.4cqw]" />}
        </span>
      )}
      {item.icon && (
        <span className="relative">
          <AppIcon app={item.icon} />
        </span>
      )}
      {!item.bare && <span className="relative mr-[1.6cqw] shrink-0">{menuKey(index)}</span>}
      <span className="relative flex-1">{item.label}</span>
      {item.hint && <span className="relative ml-[3cqw] text-[3.3cqw]">({item.hint})</span>}
      {item.items && (
        <svg aria-hidden viewBox="0 0 6 10" className="relative ml-[3cqw] h-[2.2cqw] w-[1.3cqw] shrink-0">
          <path d="M0.5 0.5 L5.5 5 L0.5 9.5 Z" fill="currentColor" />
        </svg>
      )}
    </button>
  );
}
