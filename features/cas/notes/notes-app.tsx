// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Notes: a text page with maths boxes. The text is a real editable element
 * (typing, selecting, copying and undo are the browser's own); the keypad and
 * the menu work on it through the same commands. A maths box is worked out
 * with Enter (Ctrl+Enter for a decimal), with the problem's variables, and
 * what it defines (a:=5) is defined for the problem.
 */
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import { SliderMenu } from "../graphs/graphs-app";
import { SliderView } from "../graphs/sliders";
import { keyFromEvent, type Key } from "../keys";
import type { Cursor } from "../math/cursor";
import { editorKey, insertRow, insertTemplate, insertText, keyOnSelection, moveLeft, moveVertical, selectBetween, selection, selectionText, type EditState } from "../math/editor";
import { MATH_FAMILIES } from "../math/font";
import { MathView } from "../math/render";
import { rowToLinear } from "../math/tree";
import type { TemplateId } from "../menus/types";
import type { NotesMath, NotesPage, NotesRun, Slider, UnsupportedPage } from "../state/document";
import { BUTTONS, FormatPanel, formatPanelKey, openFormatPanel, type FormatButton, type FormatChoice, type FormatPanelState } from "./format-panel";
import { shownInput, shownOutput, templateOf, typedRow } from "./math-row";
import { chemBoxHtml, chemHtml, commentHtml, mathBoxHtml, notesHtml, readNotes, sliderHtml } from "./model";

export type NotesApi = {
  /** A key from the keypad (the keyboard types straight into the page). */
  key(k: Key): void;
  /** A Notes menu item (notes:…). */
  action(id: string): void;
  /** Text into the current maths box, or a new one: the Calculations menu, a wizard's command. */
  insertMath(text: string): void;
  /** A template from the palette into the current maths box, or a new one, the caret in its first slot. */
  template(id: TemplateId): void;
  /** Insert ▸ Slider: the slider's place at the caret (after the box the caret is in), or `old`'s place renamed. */
  placeSlider(name: string, old?: string): void;
  /** A deleted slider's place taken out of the text. */
  removeSlider(name: string): void;
  /** Format text…'s panel is open: Esc closes it rather than leaving the page. */
  panelOpen(): boolean;
  /** Where the caret is, for the ctrl menu: in a maths box (and what it holds), and whether text is selected. */
  context(): { inBox: boolean; selection: boolean; warning: boolean; inactive: boolean; error: boolean; selected: string; math: string };
  /** ctrl menu ▸ Math Actions: the command in place of the box's input (or of the selected part of it), not yet evaluated, as the handheld writes it. */
  replaceMath(command: string): void;
  /** The assistant's pointing: the caret into maths box `box` (from 1), or `text` selected; an error, or null. */
  select(where: { box?: number; text?: string }): string | null;
  /** The current maths box's attributes, for the Math Box Attributes dialog (null outside a box). */
  attrs(): NotesMath | null;
  setAttrs(a: { hideIn: boolean; hideOut: boolean }): void;
  /** Edit ▸ Cut or Copy (and the ctrl menu's): the selected text to the clipboard, taken out of the page for a cut. */
  clip(op: "cut" | "copy"): void;
};

type Evaluate = (text: string, approx: boolean) => Promise<{ ok: boolean; text: string; warn?: string }>;

const ZW = /\u200b/g;

export function NotesApp({
  page,
  onChange,
  evaluate,
  apiRef,
  onReport,
  onSlider,
  onSliderTyped,
  onSliderAction,
}: {
  page: NotesPage;
  onChange: (paras: NotesRun[][]) => void;
  evaluate: Evaluate;
  apiRef: MutableRefObject<NotesApi | null>;
  /** Show Error… and Show Warning Info…: a message for the shell to show. */
  onReport?: (text: string) => void;
  /** Insert ▸ Slider's sliders: a value dragged or stepped to (final once it's let go), or typed. */
  onSlider?: (name: string, value: number, final: boolean) => void;
  onSliderTyped?: (name: string, text: string) => void;
  onSliderAction?: (name: string, action: "move" | "settings" | "animate" | "minimize" | "delete") => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const outer = useRef<HTMLDivElement>(null);
  const [fs, setFs] = useState(16);
  const [sliderMenu, setSliderMenu] = useState<{ name: string; x: number; y: number } | null>(null);
  /** Format text…'s panel, and what the selection has (shown in its lists and buttons). */
  const [panel, setPanel] = useState<FormatPanelState | null>(null);
  const [choice, setChoice] = useState<FormatChoice>({ font: "TI-Nspire Sans", size: "11", on: Object.fromEntries(BUTTONS.map((b) => [b, false])) as FormatChoice["on"] });
  /** The places in the text the sliders are drawn into, found again whenever the text's elements change. */
  const [holes, setHoles] = useState<HTMLElement[]>([]);
  /** The maths boxes, each drawn in 2D into its own places; `drawn` counts changes to their text, to draw them again. */
  const [boxes, setBoxes] = useState<HTMLElement[]>([]);
  const [, setDrawn] = useState(0);
  const redraw = () => setDrawn((n) => n + 1);
  /** The maths box the caret is in, edited in 2D, and its row and cursor while it is (the Calculator's entry line editor). */
  const [active, setActive] = useState<HTMLElement | null>(null);
  const activeRef = useRef<HTMLElement | null>(null);
  const edits = useRef(new Map<HTMLElement, EditState>());
  const goTo = (box: HTMLElement | null) => {
    if (activeRef.current && activeRef.current !== box) edits.current.delete(activeRef.current);
    activeRef.current = box;
    setActive(box);
  };
  /** A key for each box's drawing that stays with the box as others come and go. */
  const ids = useRef(new WeakMap<HTMLElement, number>());
  const lastId = useRef(0);
  const keyOf = (b: HTMLElement) => {
    let k = ids.current.get(b);
    if (k === undefined) ids.current.set(b, (k = ++lastId.current));
    return k;
  };
  const scan = useRef(() => {});
  scan.current = () => {
    const root = el.current;
    if (!root) return;
    const same = (was: HTMLElement[], found: HTMLElement[]) => (was.length === found.length && was.every((h, i) => h === found[i]) ? was : found);
    const sliders = Array.from(root.querySelectorAll<HTMLElement>("[data-slider]"));
    const maths = Array.from(root.querySelectorAll<HTMLElement>("[data-math]"));
    setHoles((was) => same(was, sliders));
    setBoxes((was) => same(was, maths));
  };
  useEffect(() => {
    const root = el.current;
    if (!root) return;
    scan.current();
    const mo = new MutationObserver((records) => {
      // What the page itself draws into a box doesn't count; a box's text, results and settings do.
      const mine = (n: Node) => (n instanceof Element ? n : n.parentElement)?.closest("[data-view],[data-view-out]");
      if (records.every((r) => mine(r.target))) return;
      scan.current();
      redraw();
    });
    mo.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["data-slider", "data-error", "data-hide-in", "data-hide-out"] });
    return () => mo.disconnect();
  }, []);
  useEffect(() => {
    const box = el.current;
    if (!box) return;
    const ro = new ResizeObserver(() => setFs(parseFloat(getComputedStyle(box).fontSize) || 16));
    ro.observe(box);
    return () => ro.disconnect();
  }, []);
  /** The paragraphs this editor last reported: anything else arriving is a change from outside, drawn afresh. */
  const emitted = useRef<NotesRun[][] | null>(null);
  /** Where the caret was, so the keypad and menus (which take focus) act there. */
  const range = useRef<Range | null>(null);
  const lastBox = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!el.current || page.paras === emitted.current) return;
    el.current.innerHTML = notesHtml(page.paras);
    emitted.current = page.paras;
    range.current = null;
    edits.current.clear();
    goTo(null);
    // The boxes are drawn before the page is painted, so new text never shows without its maths.
    scan.current();
  }, [page.paras, page.id]);

  // The box being edited has the handheld's dotted frame.
  useLayoutEffect(() => {
    for (const b of boxes) b.toggleAttribute("data-editing", b === active);
  }, [boxes, active]);

  // Hide Answer (Q&A): each paragraph that starts with a bold "Answer:" is an answer, hidden after its label while the page asks.
  useLayoutEffect(() => {
    const root = el.current;
    if (!root) return;
    root.toggleAttribute("data-hide-answer", Boolean(page.hideAnswer));
    for (const p of Array.from(root.querySelectorAll<HTMLElement>("[data-p]"))) {
      const first = p.firstElementChild;
      p.toggleAttribute("data-answer", first?.tagName === "B" && first.textContent?.trim() === "Answer:");
    }
  });

  useEffect(() => {
    document.execCommand("defaultParagraphSeparator", false, "div");
    const keep = () => {
      const sel = document.getSelection();
      if (sel?.rangeCount && el.current?.contains(sel.anchorNode)) {
        range.current = sel.getRangeAt(0).cloneRange();
        // The caret into a maths box starts editing it; out of one, the box is drawn as it shows and starts afresh next time.
        const n = sel.anchorNode;
        goTo((n instanceof HTMLElement ? n : n?.parentElement)?.closest<HTMLElement>("[data-math]") ?? null);
      }
    };
    document.addEventListener("selectionchange", keep);
    return () => document.removeEventListener("selectionchange", keep);
  }, []);

  /** What the text at the caret is set to, for Format Text's lists and buttons. */
  const readChoice = () => {
    const r = range.current;
    const n = r?.startContainer;
    const at = n instanceof HTMLElement ? n : n?.parentElement;
    if (!at || !el.current?.contains(at)) return;
    const cs = getComputedStyle(at);
    const page = parseFloat(getComputedStyle(el.current).fontSize) || 16;
    const pt = Math.round((parseFloat(cs.fontSize) / page) * 11);
    setChoice({
      font: MATH_FAMILIES.some((f) => cs.fontFamily.includes(f)) ? "TI-Nspire" : "TI-Nspire Sans",
      size: String(pt),
      on: Object.fromEntries(BUTTONS.map((b) => [b, document.queryCommandState(b)])) as FormatChoice["on"],
    });
  };
  useEffect(() => {
    if (!panel) return;
    readChoice();
    document.addEventListener("selectionchange", readChoice);
    return () => document.removeEventListener("selectionchange", readChoice);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- readChoice only reads the page and the kept range
  }, [Boolean(panel)]);

  /** Font or size on the selected text: wrapped in a span that sets it, the same setting inside it cleared. */
  const wrapSelection = (css: { fontSize?: string; fontFamily?: string }) => {
    restore();
    const sel = document.getSelection();
    if (!sel?.rangeCount) return;
    const r = sel.getRangeAt(0);
    if (r.collapsed) return;
    const frag = r.extractContents();
    for (const e of Array.from(frag.querySelectorAll<HTMLElement>("[style]"))) {
      if (css.fontSize !== undefined) e.style.fontSize = "";
      if (css.fontFamily !== undefined) e.style.fontFamily = "";
    }
    const span = document.createElement("span");
    if (css.fontSize) span.style.fontSize = css.fontSize;
    if (css.fontFamily) span.style.fontFamily = css.fontFamily;
    span.appendChild(frag);
    r.insertNode(span);
    const next = document.createRange();
    next.selectNodeContents(span);
    sel.removeAllRanges();
    sel.addRange(next);
    range.current = next.cloneRange();
    emit();
    readChoice();
  };
  const panelFont = (font: string) => wrapSelection({ fontFamily: font === "TI-Nspire" ? "var(--font-casmath)" : "" });
  const panelSize = (size: number) => wrapSelection({ fontSize: size === 11 ? "" : `${size / 11}em` });
  const panelPress = (b: FormatButton) => {
    exec(b);
    readChoice();
  };
  /** A key while the panel is open (from the keypad, or typed while the page has focus). */
  const panelKey = (k: Key) => {
    if (!panel) return;
    const r = formatPanelKey(panel, k, choice);
    setPanel(r.state);
    if (r.font) panelFont(r.font);
    if (r.size) panelSize(r.size);
    if (r.press) panelPress(r.press);
  };

  const emit = () => {
    if (!el.current) return;
    const paras = readNotes(el.current);
    emitted.current = paras;
    onChange(paras);
  };

  /** Focus the page with the caret back where it was (or at the end). */
  const restore = () => {
    const root = el.current;
    if (!root) return;
    const r = range.current && root.contains(range.current.startContainer) ? range.current : null;
    const target = r ? (r.startContainer instanceof HTMLElement ? r.startContainer : r.startContainer.parentElement)?.closest<HTMLElement>("[contenteditable='true']") : null;
    (target ?? root).focus({ preventScroll: true });
    const sel = document.getSelection();
    if (!sel) return;
    if (r) {
      sel.removeAllRanges();
      sel.addRange(r);
    } else if (!root.contains(sel.anchorNode)) {
      const end = document.createRange();
      end.selectNodeContents(root.lastElementChild ?? root);
      end.collapse(false);
      sel.removeAllRanges();
      sel.addRange(end);
    }
  };

  const boxAtCaret = (kind: "math" | "any" = "math") => {
    const n = document.getSelection()?.anchorNode;
    const e = n instanceof HTMLElement ? n : n?.parentElement;
    return e && el.current?.contains(e) ? e.closest<HTMLElement>(kind === "math" ? "[data-math]" : "[data-math],[data-chem],[data-comment]") : null;
  };

  /** Put the caret just after a box (on the zero-width space that follows it). */
  const after = (box: HTMLElement) => {
    const next = box.nextSibling ?? box.parentElement!.appendChild(document.createTextNode("​"));
    el.current?.focus({ preventScroll: true });
    const r = document.createRange();
    r.setStart(next, next.nodeType === Node.TEXT_NODE ? Math.min(1, next.textContent?.length ?? 0) : 0);
    r.collapse(true);
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
  };

  /** The selected text as plain text: a maths box as its input, as typed (the page's drawing of it left out). */
  const selectedText = () => {
    const sel = document.getSelection();
    if (!sel?.rangeCount || !el.current?.contains(sel.anchorNode)) return "";
    const holder = document.createElement("div");
    holder.appendChild(sel.getRangeAt(0).cloneContents());
    for (const b of Array.from(holder.querySelectorAll("[data-math]"))) b.replaceWith(b.querySelector("[data-in]")?.textContent ?? "");
    const paras = Array.from(holder.querySelectorAll("[data-p]"));
    return (paras.length ? paras.map((p) => p.textContent ?? "").join("\n") : (holder.textContent ?? "")).replace(ZW, "");
  };

  /** A box's input text, where the caret sits (unseen) while the box is edited. */
  const inputOf = (box: HTMLElement) => box.querySelector<HTMLElement>(":scope > [data-in]");
  const evaluated = (box: HTMLElement) => {
    const out = box.querySelector<HTMLElement>(":scope > [data-out]");
    return Boolean(out?.textContent?.replace(ZW, "")) && out?.dataset.error === undefined;
  };

  /** A box's row and cursor: as it's being edited, or as it shows, with the cursor at its end. */
  const editOf = (box: HTMLElement): EditState => {
    const kept = edits.current.get(box);
    if (kept) return kept;
    const row = shownInput((inputOf(box)?.textContent ?? "").replace(ZW, ""), evaluated(box));
    return { row, cursor: { path: [], index: row.length } };
  };

  /** The caret into the box's input text, so typing, the keypad and the menus act on the box. */
  const caretIn = (box: HTMLElement) => {
    const input = inputOf(box);
    if (!input) return;
    input.focus({ preventScroll: true });
    const r = document.createRange();
    r.selectNodeContents(input);
    r.collapse(false);
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
    range.current = r.cloneRange();
  };

  /** A box edited: its text written back (what's saved and evaluated) when it changed, and drawn again. */
  const setEdit = (box: HTMLElement, s: EditState) => {
    const was = rowToLinear(editOf(box).row);
    const now = rowToLinear(s.row);
    edits.current.set(box, s);
    const input = inputOf(box);
    if (input && now !== was) input.textContent = now;
    caretIn(box);
    goTo(box);
    if (now !== was) emit();
    redraw();
  };

  /** Into a box, as the handheld goes in: at its start or end (the arrows), or where it was clicked. */
  const enterBox = (box: HTMLElement, where: "start" | "end" | Cursor) => {
    edits.current.delete(box);
    const s = editOf(box);
    setEdit(box, { row: s.row, cursor: where === "start" ? { path: [], index: 0 } : where === "end" ? { path: [], index: s.row.length } : where });
  };

  /** Out of a box into the text either side of it. */
  const leaveBox = (box: HTMLElement, side: "before" | "after") => {
    edits.current.delete(box);
    if (side === "after") return after(box);
    el.current?.focus({ preventScroll: true });
    const r = document.createRange();
    r.setStartBefore(box);
    r.collapse(true);
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
  };

  /** The maths box right beside the caret in the text, the way an arrow goes, if there's one. */
  const boxBeside = (dir: "forward" | "backward"): HTMLElement | null => {
    const sel = document.getSelection();
    if (!sel?.rangeCount || !sel.isCollapsed || !sel.anchorNode || !el.current?.contains(sel.anchorNode)) return null;
    const n = sel.anchorNode;
    const o = sel.anchorOffset;
    let c: Node | null | undefined;
    if (n.nodeType === Node.TEXT_NODE) {
      const t = n.textContent ?? "";
      if ((dir === "forward" ? t.slice(o) : t.slice(0, o)).replace(ZW, "")) return null;
      c = dir === "forward" ? n.nextSibling : n.previousSibling;
    } else c = dir === "forward" ? n.childNodes[o] : n.childNodes[o - 1];
    return c instanceof HTMLElement && c.dataset.math !== undefined ? c : null;
  };

  /**
   * A key in the box being edited, worked by the Calculator's entry line
   * editor: templates, slots and brackets as on the handheld. The arrows step
   * out at either end, and del in an empty box takes it away. False when it
   * isn't an editing key (enter, esc, the menus …).
   */
  const boxKey = (box: HTMLElement, k: Key): boolean => {
    const s = editOf(box);
    const top = !s.cursor.path.length && s.anchor === undefined;
    switch (k.k) {
      case "left":
        if (top && s.cursor.index === 0) {
          leaveBox(box, "before");
          return true;
        }
        break;
      case "right":
        if (top && s.cursor.index === s.row.length) {
          leaveBox(box, "after");
          return true;
        }
        break;
      case "up":
      case "down": {
        const next = moveVertical(s, k.k);
        if (next) setEdit(box, next);
        else {
          leaveBox(box, k.k === "up" ? "before" : "after");
          document.getSelection()?.modify("move", k.k === "up" ? "backward" : "forward", "line");
        }
        return true;
      }
      case "selectUp":
      case "selectDown":
        return true;
      case "backspace":
        if (!s.row.length) {
          leaveBox(box, "before");
          removeBox(box);
          emit();
          return true;
        }
        break;
      default:
        break;
    }
    const next = editorKey(s, k);
    if (!next) return false;
    setEdit(box, next);
    return true;
  };

  /**
   * Insert HTML at the caret; a box marked data-new gets the caret inside it.
   * Through the Range API: Chrome's insertHTML puts a non-editable box after the paragraph, not in it.
   */
  const insertHtml = (html: string) => {
    restore();
    const sel = document.getSelection();
    const root = el.current;
    if (!sel?.rangeCount || !root) return;
    const r = sel.getRangeAt(0);
    r.deleteContents();
    // Outside every paragraph (an empty page): into the first one.
    if (r.startContainer === root) {
      const para = root.querySelector("[data-p]") ?? root.appendChild(Object.assign(document.createElement("div"), { innerHTML: "<br>" }));
      if (para instanceof HTMLElement) para.dataset.p = "";
      r.selectNodeContents(para);
      r.collapse(false);
    }
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const last = tpl.content.lastChild;
    // A paragraph holding only its placeholder <br> loses it.
    const host = r.startContainer instanceof HTMLElement ? r.startContainer : r.startContainer.parentElement;
    if (host?.matches("[data-p]") && host.childNodes.length === 1 && host.firstChild?.nodeName === "BR") host.firstChild.remove();
    r.insertNode(tpl.content);
    if (last) {
      r.setStartAfter(last);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    const box = root.querySelector<HTMLElement>("[data-new]");
    if (box) {
      box.removeAttribute("data-new");
      const input = box.querySelector<HTMLElement>("[data-in]") ?? box;
      input.focus({ preventScroll: true });
      const r = document.createRange();
      r.selectNodeContents(input);
      r.collapse(false);
      const sel = document.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(r);
    }
    emit();
  };

  const turn = useRef<ReturnType<Evaluate>>(Promise.resolve({ ok: true, text: "" }));
  const work = async (box: HTMLElement, approx: boolean) => {
    const input = (box.querySelector("[data-in]")?.textContent ?? "").replace(/​/g, "").trim();
    const out = box.querySelector<HTMLElement>("[data-out]");
    if (!out) return;
    if (!input) {
      out.textContent = "";
      emit();
      return;
    }
    // One box at a time: the next may use what this one stores.
    const r = await (turn.current = turn.current.then(() => evaluate(input, approx)));
    out.textContent = r.text;
    out.toggleAttribute("data-error", !r.ok);
    // The warning that came with the result, for Show Warning Info.
    if (r.ok && r.warn) box.dataset.warn = r.warn;
    else delete box.dataset.warn;
    box.toggleAttribute("data-approx", approx);
    emit();
  };

  /*
   * A slider moved: every maths box with an answer is worked out again with
   * the new value, as the handheld updates them. One pass at a time; a
   * value that arrives mid-pass waits for the next one, so dragging doesn't
   * pile work up in the engine.
   */
  const sliderKey = (page.sliders ?? []).map((sl) => `${sl.name}=${sl.value}`).join(",");
  const seenKey = useRef(sliderKey);
  const pass = useRef<{ busy: boolean; again: boolean }>({ busy: false, again: false });
  useEffect(() => {
    if (sliderKey === seenKey.current) return;
    seenKey.current = sliderKey;
    const run = async () => {
      if (pass.current.busy) {
        pass.current.again = true;
        return;
      }
      pass.current.busy = true;
      do {
        pass.current.again = false;
        const boxes = [...(el.current?.querySelectorAll<HTMLElement>("[data-math]") ?? [])].filter((b) => b.querySelector("[data-out]")?.textContent);
        for (const b of boxes) if (b.isConnected) await work(b, b.hasAttribute("data-approx"));
      } while (pass.current.again);
      pass.current.busy = false;
    };
    void run();
    // work is recreated each render; the slider values are what this follows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sliderKey]);

  /**
   * Out of a box once it's worked out: just after it, or, when nothing follows it on its line,
   * into a new maths box on a new line, as the handheld goes on (checked on a real CX II CAS).
   */
  const stepOut = (box: HTMLElement) => {
    after(box);
    for (let n = box.nextSibling; n; n = n.nextSibling) if (n.nodeName !== "BR" && (n.textContent ?? "").replace(ZW, "")) return;
    document.execCommand("insertParagraph");
    const sel = document.getSelection();
    if (sel?.rangeCount) range.current = sel.getRangeAt(0).cloneRange();
    insertHtml(mathBoxHtml({ math: "" }, true));
  };

  /** Enter in a box: worked out, and left at once, since what's typed meanwhile is no part of it. */
  const workOut = (box: HTMLElement, approx: boolean) => {
    void work(box, approx);
    stepOut(box);
  };

  const evaluateHere = (approx: boolean) => {
    restore();
    const box = boxAtCaret();
    if (box) {
      workOut(box, approx);
      return true;
    }
    return false;
  };

  const exec = (cmd: string, value?: string) => {
    restore();
    document.execCommand(cmd, false, value);
    emit();
  };

  const move = (dir: "backward" | "forward", by: "character" | "line" | "lineboundary", how: "move" | "extend" = "move") => {
    restore();
    document.getSelection()?.modify(how, dir, by);
  };

  /** The current maths box, or a new one at the caret. */
  const mathHere = () => {
    restore();
    if (!boxAtCaret()) insertHtml(mathBoxHtml({ math: "" }, true));
    return boxAtCaret();
  };

  /** Into the current maths box (or a new one), with the caret in the first empty slot: d(▮,x). */
  const insertMath = (text: string) => {
    const id = templateOf(text);
    if (id) return template(id);
    const box = mathHere();
    if (!box) return;
    let s = insertText(editOf(box), text);
    const slot = /\((?=[,)])/.exec(text);
    if (slot) for (let i = [...text].length - [...text.slice(0, slot.index)].length - 1; i > 0; i--) s = moveLeft(s);
    setEdit(box, s);
  };

  /** A template into the current maths box (or a new one), the caret in its first slot. */
  const template = (id: TemplateId) => {
    const box = mathHere();
    if (box) setEdit(box, insertTemplate(editOf(box), id));
  };

  apiRef.current = {
    clip(op) {
      restore();
      // Part of a box selected (shift+arrows in it): that part, as text.
      const box = boxAtCaret();
      const s = box ? edits.current.get(box) : undefined;
      if (box && s && selection(s)) {
        void navigator.clipboard?.writeText(selectionText(s)).catch(() => undefined);
        if (op === "cut") setEdit(box, keyOnSelection(s, { k: "backspace" }).edit);
        return;
      }
      const text = selectedText();
      if (!text) return;
      void navigator.clipboard?.writeText(text).catch(() => undefined);
      if (op === "cut") exec("delete");
    },
    key(k) {
      if (panel) return panelKey(k);
      // In a maths box, the 2D editor takes the editing keys; beside one, an arrow goes in.
      if (k.k !== "enter" && k.k !== "approx") {
        restore();
        const box = boxAtCaret();
        if (box && boxKey(box, k)) return;
        const beside = !box && (k.k === "left" || k.k === "right") ? boxBeside(k.k === "right" ? "forward" : "backward") : null;
        if (beside) return enterBox(beside, k.k === "right" ? "start" : "end");
      }
      switch (k.k) {
        case "char":
          return exec("insertText", k.c);
        case "text":
        case "paste":
          return exec("insertText", k.text);
        case "template":
          return template(k.id);
        case "enter":
          if (!evaluateHere(false)) exec("insertParagraph");
          return;
        case "approx":
          evaluateHere(true);
          return;
        case "backspace":
          return exec("delete");
        case "delete":
          return exec("forwardDelete");
        case "left":
          return move("backward", "character");
        case "right":
          return move("forward", "character");
        // shift+arrows select, as on the handheld (ctrl menu's Cut, Copy and Convert to Math Box act on it).
        case "selectLeft":
          return move("backward", "character", "extend");
        case "selectRight":
          return move("forward", "character", "extend");
        case "up":
          return move("backward", "line");
        case "down":
          return move("forward", "line");
        case "home":
          return move("backward", "lineboundary");
        case "end":
          return move("forward", "lineboundary");
        case "selectAll":
          return exec("selectAll");
        case "tab":
          return exec("insertText", "    ");
        default:
          return;
      }
    },
    action(id) {
      const [, what, arg] = id.split(":");
      switch (what) {
        case "formatPanel":
          setPanel(openFormatPanel());
          return;
        case "deleteBox": {
          // The ctrl menu's Delete in a maths box with nothing selected: the box goes.
          restore();
          const box = boxAtCaret();
          if (!box) return;
          removeBox(box);
          emit();
          return;
        }
        case "math":
          return insertHtml(mathBoxHtml({ math: "" }, true));
        case "convert":
          // ctrl menu ▸ Convert to Math Box: the selected text becomes a maths box's input, as on the handheld.
          return insertHtml(mathBoxHtml({ math: (range.current?.toString() ?? "").replace(/​/g, "").trim() }, true));
        case "chem":
          return insertHtml(chemBoxHtml("", true));
        case "comment":
          return insertHtml(commentHtml("", arg === "Reviewer" ? "Reviewer" : "Teacher", true));
        case "shape":
          return exec("insertText", arg ?? "");
        case "fmt":
          return exec(arg ?? "bold");
        case "eval":
        case "approx":
          evaluateHere(what === "approx");
          return;
        case "evalAll":
          // An inactive box keeps the result it had.
          void (async () => {
            for (const box of Array.from(el.current?.querySelectorAll<HTMLElement>("[data-math]:not([data-inactive])") ?? [])) await work(box, box.dataset.approx !== undefined);
          })();
          return;
        case "evalReplace": {
          // Evaluate & Replace: the result takes the expression's place in the box.
          restore();
          const box = boxAtCaret();
          if (!box) return;
          void work(box, false).then(() => {
            const input = box.querySelector<HTMLElement>("[data-in]");
            const out = box.querySelector<HTMLElement>("[data-out]");
            if (!input || !out || out.dataset.error !== undefined || !out.textContent) return;
            input.textContent = out.textContent;
            out.textContent = "";
            edits.current.delete(box);
            emit();
            after(box);
          });
          return;
        }
        case "active": {
          // Deactivate and Activate, here or in every box: an inactive box keeps its result as the problem changes.
          restore();
          const boxes = arg === "all-on" || arg === "all-off" ? Array.from(el.current?.querySelectorAll<HTMLElement>("[data-math]") ?? []) : [boxAtCaret()].filter((b): b is HTMLElement => Boolean(b));
          for (const box of boxes) box.toggleAttribute("data-inactive", arg === "off" || arg === "all-off");
          emit();
          return;
        }
        case "colour": {
          // Text color and Fill color on the selected text, a colour or none.
          const [, , kind, colour = ""] = id.split(":");
          document.execCommand("styleWithCSS", false, "true");
          exec(kind === "fill" ? "hiliteColor" : "foreColor", colour || (kind === "fill" ? "transparent" : "inherit"));
          return;
        }
        case "report": {
          // Show Error… and Show Warning Info…: what the box at the caret's result came with.
          restore();
          const box = boxAtCaret();
          const out = box?.querySelector<HTMLElement>("[data-out]");
          const text = arg === "warn" ? box?.dataset.warn : out?.dataset.error !== undefined ? out.textContent : undefined;
          onReport?.(text || (arg === "warn" ? "Warning: This result came with no warning" : "Error: This box has no error"));
          return;
        }
        case "toMath": {
          restore();
          const text = document.getSelection()?.toString().replace(/​/g, "") ?? "";
          insertHtml(mathBoxHtml({ math: text }, true));
          const box = boxAtCaret();
          if (box && text.trim()) void work(box, false);
          return;
        }
        case "toText": {
          restore();
          const box = boxAtCaret("any");
          if (!box) return;
          box.replaceWith(document.createTextNode((box.querySelector("[data-in]")?.textContent ?? "").replace(/​/g, "")));
          emit();
          return;
        }
        case "tpl":
          if (arg === "qa") return insertHtml("<div data-p><b>Question:</b> </div><div data-p data-answer><b>Answer:</b> </div>");
          if (arg === "proof") return insertHtml("<div data-p><b>Statements</b> | <b>Reasons</b></div><div data-p>1. </div>");
          return;
        default:
          return;
      }
    },
    insertMath,
    template,
    placeSlider(name, old) {
      const root = el.current;
      if (!root) return;
      if (old) {
        // Settings: the place keeps up with a new name (a slider from before places were kept has none).
        const was = root.querySelector<HTMLElement>(`[data-slider="${CSS.escape(old)}"]`);
        if (!was) return;
        was.dataset.slider = name;
      } else {
        restore();
        // Never inside a maths box: just after it.
        const box = boxAtCaret("any");
        if (box) after(box);
        insertHtml(sliderHtml(name));
      }
      emit();
    },
    select({ box, text }) {
      const root = el.current;
      if (!root) return "The Notes page isn't showing.";
      const r = document.createRange();
      if (box !== undefined) {
        const boxes = root.querySelectorAll<HTMLElement>("[data-math]");
        const input = boxes[box - 1]?.querySelector<HTMLElement>("[data-in]");
        if (!input) return `There's no maths box ${box}; the page has ${boxes.length}.`;
        r.selectNodeContents(input);
        r.collapse(false);
      } else if (text) {
        // The text may run across formatting (bold, colour), so it's found in the page's text as a whole.
        const nodes: Text[] = [];
        const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        // Not the maths the page draws in a box (its text is the box's own).
        while (walk.nextNode()) if (!walk.currentNode.parentElement?.closest("[data-view],[data-view-out]")) nodes.push(walk.currentNode as Text);
        const all = nodes.map((n) => n.data).join("");
        const at = all.indexOf(text);
        if (at < 0) return `"${text}" isn't on the page.`;
        // Where an offset into the whole text falls: its node and the offset in it.
        const spot = (k: number, end: boolean): [Text, number] => {
          let from = 0;
          for (const n of nodes) {
            if (k < from + n.data.length || (end && k === from + n.data.length)) return [n, k - from];
            from += n.data.length;
          }
          return [nodes.at(-1)!, nodes.at(-1)!.data.length];
        };
        r.setStart(...spot(at, false));
        r.setEnd(...spot(at + text.length, true));
      } else return "Say a maths box or some text.";
      range.current = r;
      restore();
      return null;
    },
    panelOpen: () => panel !== null,
    context() {
      // The caret as it was before the keypad or menu took focus.
      const r = range.current && el.current?.contains(range.current.startContainer) ? range.current : null;
      const n = r?.startContainer;
      const at = n instanceof HTMLElement ? n : n?.parentElement;
      const box = at?.closest<HTMLElement>("[data-math]") ?? null;
      const error = box?.querySelector<HTMLElement>("[data-out]")?.dataset.error !== undefined;
      const selected = r && !r.collapsed ? r.toString().replace(/​/g, "") : "";
      return { inBox: Boolean(box), selection: Boolean(r && !r.collapsed), warning: Boolean(box?.dataset.warn), inactive: box?.dataset.inactive !== undefined, error: Boolean(box) && error, selected, math: box ? rowToLinear(editOf(box).row) : "" };
    },
    replaceMath(command) {
      restore();
      const box = boxAtCaret();
      if (!box) return;
      const s = editOf(box);
      const row = shownInput(command, false);
      setEdit(box, selection(s) ? insertRow(keyOnSelection(s, { k: "backspace" }).edit, row) : { row, cursor: { path: [], index: row.length } });
    },
    removeSlider(name) {
      const hole = el.current?.querySelector<HTMLElement>(`[data-slider="${CSS.escape(name)}"]`);
      if (!hole) return;
      removeBox(hole);
      emit();
    },
    attrs() {
      restore();
      const box = boxAtCaret();
      lastBox.current = box;
      if (!box) return null;
      return {
        math: box.querySelector("[data-in]")?.textContent ?? "",
        hideIn: box.dataset.hideIn !== undefined,
        hideOut: box.dataset.hideOut !== undefined,
        inactive: box.dataset.inactive !== undefined,
      };
    },
    setAttrs({ hideIn, hideOut }) {
      const box = lastBox.current;
      if (!box?.isConnected) return;
      box.toggleAttribute("data-hide-in", hideIn);
      box.toggleAttribute("data-hide-out", hideOut);
      emit();
    },
  };

  /** One of the page's sliders, drawn in the text where it was put (or across the top). */
  const slider = (sl: Slider, i: number) => (
    <SliderView
      key={sl.name}
      inline
      slider={sl}
      index={i}
      fs={fs}
      size={{ w: 0, h: 0 }}
      active={false}
      onValue={(v, final) => onSlider?.(sl.name, v, final)}
      onTyped={(text) => onSliderTyped?.(sl.name, text)}
      onMenu={(x, y) => {
        const r = outer.current!.getBoundingClientRect();
        setSliderMenu({ name: sl.name, x: x - r.left, y: y - r.top + outer.current!.scrollTop });
      }}
    />
  );

  return (
    <div ref={outer} className="absolute inset-0 overflow-y-auto bg-casScreen scrollbar-thin">
      {/* Sliders with no place in the text (from before they had one) stay across the top of the page. */}
      {page.sliders?.some((sl) => !holes.some((h) => h.dataset.slider === sl.name)) ? (
        <div className="flex flex-wrap items-start gap-x-[6cqw] gap-y-[1.5cqw] px-[5cqw] pt-[2cqw]">
          {page.sliders.filter((sl) => !holes.some((h) => h.dataset.slider === sl.name)).map((sl, i) => slider(sl, i))}
        </div>
      ) : null}
      <div
        ref={el}
        data-notes-editor
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Notes"
        spellCheck={false}
        className="nb-editor min-h-full px-[3cqw] py-[2cqw] font-casui text-[calc(4cqw*var(--axiom-text,1))] leading-normal break-words whitespace-pre-wrap text-casInk outline-hidden"
        onInput={() => {
          // Typed into a box some other way (a phone's keyboard, an input method): the box holds its text as it is now.
          const box = boxAtCaret();
          if (box) {
            const row = typedRow((inputOf(box)?.textContent ?? "").replace(ZW, ""));
            edits.current.set(box, { row, cursor: { path: [], index: row.length } });
            redraw();
          }
          emit();
        }}
        onKeyDown={(e) => {
          // While Format Text is open, its controls take the arrows, Tab, Enter and Esc.
          if (panel) {
            const map: Record<string, Key> = { Escape: { k: "esc" }, Tab: { k: "tab" }, Enter: { k: "enter" }, ArrowLeft: { k: "left" }, ArrowRight: { k: "right" }, ArrowUp: { k: "up" }, ArrowDown: { k: "down" } };
            const k = map[e.key];
            if (k) {
              e.preventDefault();
              e.stopPropagation();
              panelKey(k);
              return;
            }
          }
          const inMath = e.key !== "Enter" ? boxAtCaret() : null;
          if (inMath) {
            // The box takes the editing keys; the shell keeps its own (the menus, Esc, the pages).
            const k = keyFromEvent(e);
            const ctrl = e.ctrlKey || e.metaKey;
            if (k && !e.altKey && (!ctrl || k.k === "template" || k.k === "selectAll") && boxKey(inMath, k)) {
              e.preventDefault();
              e.stopPropagation();
            }
            return;
          }
          // A template key in the text (Ctrl+/, Ctrl+R) starts a maths box with it, as the keypad's does.
          const tk = (e.ctrlKey || e.metaKey) && !e.altKey ? keyFromEvent(e) : null;
          if (tk?.k === "template" && !boxAtCaret("any")) {
            e.preventDefault();
            e.stopPropagation();
            template(tk.id);
            return;
          }
          if (!e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
            const beside = boxBeside(e.key === "ArrowRight" ? "forward" : "backward");
            if (beside) {
              e.preventDefault();
              e.stopPropagation();
              enterBox(beside, e.key === "ArrowRight" ? "start" : "end");
              return;
            }
          }
          if (e.key !== "Enter") return;
          const box = boxAtCaret("any");
          if (!box) return;
          // Enter in a box works it out (Ctrl+Enter for a decimal) and steps out of it; it never splits the box.
          e.preventDefault();
          e.stopPropagation();
          if (box.dataset.math !== undefined) workOut(box, e.ctrlKey || e.metaKey);
          else after(box);
        }}
        onBlur={(e) => {
          // A chem box shows its digits as subscripts once it's left.
          const chem = (e.target as HTMLElement).closest?.("[data-chem]");
          const input = chem?.querySelector("[data-in]");
          if (input) input.innerHTML = chemHtml((input.textContent ?? "").replace(/​/g, ""));
        }}
        onCopy={(e) => {
          // Copied text has each maths box as its input, as typed.
          const text = selectedText();
          if (!text) return;
          e.preventDefault();
          e.clipboardData.setData("text/plain", text);
        }}
        onCut={(e) => {
          const text = selectedText();
          if (!text) return;
          e.preventDefault();
          e.clipboardData.setData("text/plain", text);
          exec("delete");
        }}
        onPaste={(e) => {
          // Pasted text arrives as text, not someone else's formatting; into a box, as typed maths.
          e.preventDefault();
          e.stopPropagation();
          const text = e.clipboardData.getData("text");
          const box = boxAtCaret();
          if (box) setEdit(box, insertText(editOf(box), text.replace(/\s*\n\s*/g, " ")));
          else document.execCommand("insertText", false, text);
        }}
      />
      {/*
        Each maths box drawn in 2D, as the handheld draws it: its input as typed (laid out again once it's
        evaluated, in blue) and its result after a small ▸ (in green); the box the caret is in with the
        entry line's caret, and a click puts the caret where it lands.
      */}
      {boxes.map((box) => {
        const view = box.querySelector<HTMLElement>(":scope > [data-view]");
        const viewOut = box.querySelector<HTMLElement>(":scope > [data-view-out]");
        if (!view || !viewOut) return null;
        const outEl = box.querySelector<HTMLElement>(":scope > [data-out]");
        const out = (outEl?.textContent ?? "").replace(ZW, "");
        const error = outEl?.dataset.error !== undefined;
        const done = Boolean(out) && !error;
        const editing = box === active ? editOf(box) : undefined;
        const row = editing?.row ?? shownInput((inputOf(box)?.textContent ?? "").replace(ZW, ""), done);
        return (
          <Fragment key={keyOf(box)}>
            {createPortal(
              <>
                <MathView
                  row={row}
                  cursor={editing?.cursor}
                  selection={editing ? selection(editing) : null}
                  speak
                  className={done ? "text-[#0000fe]" : undefined}
                  onPick={(c) => enterBox(box, c)}
                  onSelect={(a, b) => setEdit(box, selectBetween({ row, cursor: a }, a, b))}
                />
                {!row.length && <span aria-hidden className="inline-block h-[0.8em] w-[0.55em] self-center border border-dotted border-casDim" />}
              </>,
              view,
            )}
            {createPortal(out ? error ? <span className="text-[#c62828]">{out}</span> : <MathView row={shownOutput(out)} speak className="text-[#008000]" /> : null, viewOut)}
          </Fragment>
        );
      })}
      {/* Insert ▸ Slider's sliders, each drawn where it was put in the text, as the handheld places them. */}
      {holes.map((hole) => {
        const i = page.sliders?.findIndex((sl) => sl.name === hole.dataset.slider) ?? -1;
        const sl = page.sliders?.[i];
        if (!sl) return null;
        return createPortal(slider(sl, i), hole, sl.name);
      })}
      {panel && (
        <FormatPanel
          state={panel}
          now={choice}
          root={outer.current}
          onState={setPanel}
          onFont={panelFont}
          onSize={panelSize}
          onPress={panelPress}
          onClose={() => setPanel(null)}
        />
      )}
      {sliderMenu && (
        <SliderMenu
          slider={page.sliders?.find((sl) => sl.name === sliderMenu.name)}
          at={sliderMenu}
          fs={fs}
          without={["move", "animate"]}
          onPick={(action) => {
            setSliderMenu(null);
            onSliderAction?.(sliderMenu.name, action);
          }}
          onClose={() => setSliderMenu(null)}
        />
      )}
    </div>
  );
}

/** A page from an app that isn't built yet: it keeps its tab and its data, and says so. */
export function UnsupportedApp({ page }: { page: UnsupportedPage }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-[1.6cqw] bg-casScreen px-[8cqw] text-center font-casui text-casInk">
      <div className="text-[5cqw] font-semibold">{page.app} pages can&apos;t open yet</div>
      <div className="text-[3.6cqw] text-casLabel">The page is kept with the document, so downloading it again keeps it whole.</div>
    </div>
  );
}

/** A box taken out of the text, with the zero-width space that follows it for the caret. */
function removeBox(box: HTMLElement) {
  if (box.nextSibling?.nodeType === Node.TEXT_NODE && box.nextSibling.textContent === "\u200b") box.nextSibling.remove();
  box.remove();
}
