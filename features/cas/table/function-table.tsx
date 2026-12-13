// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The function table on screen: an x column, a column per function with its
 * name (and the picker's ▾) and its formula at the top, the empty column at
 * the end, and the line under it showing the cursor's cell, laid out as the
 * handheld draws its table (checked on a real CX II CAS). Graphs splits the
 * screen with it; Lists & Spreadsheet can switch to it. The model is
 * fn-table.ts; this only draws it and works the values out.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/shared/lib/utils";
import type { Giac } from "../engine/evaluate";
import { formatFloat } from "../engine/format";
import { parseNumbers } from "../graphs/analyze";
import { cellLine, columnFns, columnIds, columnWidth, isShown, TABLE_ROWS, visibleXs, type FnTableState, type TableFn } from "./fn-table";

/** A typed x as the engine reads it: the handheld's π and minus signs. */
const giacX = (x: string) => x.replace(/π/g, "pi").replace(/[−–]/g, "-").replace(/ℯ/g, "e");

/** A definition as the header writes it: x^2, not x^(2). */
const formulaText = (s: string) => s.replace(/\^\((\w+)\)/g, "^$1").replace(/²/g, "^2").replace(/³/g, "^3");

export function FunctionTable({
  state: t,
  fns,
  giac,
  ready,
  focused = true,
  className,
  onLine,
}: {
  state: FnTableState;
  /** The problem's functions, as sortFns lists them (the picker's list). */
  fns: TableFn[];
  giac: Giac | null;
  ready: boolean;
  /** The table has the keys: the cursor shows. */
  focused?: boolean;
  className?: string;
  /** The cursor's cell as the line under the table shows it (Copy copies it). */
  onLine?: (text: string) => void;
}) {
  const ids = columnIds(t, fns);
  const cols = columnFns(t, fns);
  const xs = visibleXs(t, TABLE_ROWS);
  const [values, setValues] = useState<Record<string, number>>({});
  const vkey = (name: string, text: string, x: string) => `${name}|${text}|${x}`;
  const want = cols.flatMap((f) => (f ? xs.filter(Boolean).map((x) => ({ f, x })) : []));
  const sig = want.map((w) => vkey(w.f.name, w.f.text, w.x)).join("\n");
  useEffect(() => {
    if (!giac || !ready) return;
    let cancelled = false;
    void (async () => {
      const out: Record<string, number> = {};
      const auto = t.indep !== "ask";
      for (const f of new Map(cols.filter((c): c is TableFn => Boolean(c)).map((c) => [c.name, c])).values()) {
        if (auto) {
          // A run of x values in one call, as the rows are evenly spaced.
          const ys = parseNumbers(await giac(`evalf(seq(${f.name}(${t.start}+k_*${t.step}),k_,0,${TABLE_ROWS - 1}))`).catch(() => ""));
          xs.forEach((x, i) => (out[vkey(f.name, f.text, x)] = ys[i] ?? NaN));
        } else
          for (const x of xs.filter(Boolean)) out[vkey(f.name, f.text, x)] = parseNumbers(await giac(`evalf(${f.name}(${giacX(x)}))`).catch(() => ""))[0] ?? NaN;
      }
      if (!cancelled) setValues(out);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sig stands for the columns and the x values
  }, [giac, ready, sig]);

  const col = t.col ?? 0;
  const row = t.row ?? 0;
  const valueText = (c: number, x: string): string => {
    const f = cols[c];
    if (!f || !x || !isShown(t, c, x)) return "";
    const v = values[vkey(f.name, f.text, x)];
    return v === undefined ? "" : formatFloat(v, 6);
  };
  const line = t.edit || t.head || col === -1 ? cellLine(t, fns) : valueText(col, xs[row] ?? "");
  useEffect(() => {
    onLine?.(line);
  }, [line, onLine]);

  // The columns that show: the x column always, then function columns from `first` on, moved along so the
  // cursor's column is in view, as the handheld's table scrolls a column at a time.
  const root = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(100);
  useLayoutEffect(() => {
    const el = root.current;
    const unit = probe.current;
    if (!el || !unit) return;
    const measure = () => setRoom(unit.offsetWidth ? (el.clientWidth / unit.offsetWidth) * 100 : 100);
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  const xw = columnWidth(t, -1);
  const [first, setFirst] = useState(0);
  let from = Math.min(first, ids.length);
  if (col >= 0 && col < from) from = col;
  const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => columnWidth(t, a + i)).reduce((x, y) => x + y, 0);
  while (col > from && xw + span(from, col) > room + 0.5) from++;
  if (from !== first) setFirst(from);
  const shownCols = Array.from({ length: ids.length - from + 1 }, (_, i) => from + i);

  const ask = t.indep === "ask";
  const template = [`${xw}cqw`, ...shownCols.map((c) => (c === ids.length ? `minmax(${columnWidth(t, c)}cqw, 1fr)` : `${columnWidth(t, c)}cqw`))].join(" ");
  const at = (c: number, r: number | "name" | "formula") => focused && col === c && (typeof r === "number" ? !t.head && row === r : t.head === r);
  const cursor = "outline-solid outline-[0.6cqw] outline-offset-[-0.6cqw] outline-casSelect";
  const cell = "flex min-w-0 items-center overflow-hidden whitespace-nowrap border-b border-r border-casRule px-[1.2cqw]";
  const editing = (text: string, caret: number, all?: boolean) => (
    <span className="bg-casScreen">
      {all ? (
        <span className="bg-casSelectSoft">{text}</span>
      ) : (
        <>
          {text.slice(0, caret)}
          <span className="inline-block h-[1.1em] w-[0.3cqw] translate-y-[0.15em] bg-casInk" />
          {text.slice(caret)}
        </>
      )}
    </span>
  );
  const picking = (c: number) => t.pick !== undefined && col === c;

  return (
    <div ref={root} className={cn("relative flex flex-col overflow-hidden bg-casScreen font-casui text-[3.6cqw] text-casInk", className)}>
      <div ref={probe} aria-hidden className="pointer-events-none invisible absolute h-0 w-[100cqw]" />
      <div role="grid" aria-label="Function table" className="grid min-h-0 w-full flex-1 overflow-hidden" style={{ gridTemplateColumns: template, gridTemplateRows: `repeat(2, 7.6cqw) repeat(${TABLE_ROWS}, minmax(0, 1fr))` }}>
        {/* The name row: x (once there's a function to go with it), each function's name and ▾, the empty column's ▾. */}
        <div role="row" className="contents">
        <div role="columnheader" className={cn(cell, "justify-center bg-casRowAlt")}>{ids.length ? "x" : ""}</div>
        {shownCols.map((c) => {
          const f = cols[c];
          return (
            <div key={`n${c}`} role="columnheader" aria-selected={at(c, "name")} className={cn(cell, "justify-between bg-casRowAlt", at(c, "name") && cursor)} style={{ color: f?.colour }}>
              <span className="truncate">{c < ids.length ? (f ? `${f.label}(x):=` : ids[c]) : ""}</span>
              <Drop />
            </div>
          );
        })}

        </div>

        {/* The formula row; the picker drops down from the name over it. */}
        <div role="row" className="contents">
        <div role="gridcell" className={cn(cell, "border-b-[0.3cqw] bg-casRowAlt")} />
        {shownCols.map((c) => {
          const f = cols[c];
          const ed = at(c, "formula") && t.edit;
          return (
            <div key={`f${c}`} role="gridcell" aria-selected={at(c, "formula")} className={cn(cell, "border-b-[0.3cqw] bg-casRowAlt", at(c, "formula") && cursor, ed && "bg-casScreen", picking(c) && "relative overflow-visible")} style={{ color: ed ? undefined : f?.colour }}>
              {ed && t.edit ? editing(t.edit.text, t.edit.caret, t.edit.all) : <span className="truncate">{f ? formulaText(f.text) : ""}</span>}
              {picking(c) && <Picker fns={fns} at={t.pick!} />}
            </div>
          );
        })}

        </div>

        {/* The rows of values. */}
        {xs.map((x, r) => (
          <div key={`r${r}`} role="row" className="contents">
            <div role="rowheader" aria-selected={at(-1, r)} className={cn(cell, "justify-end", ask ? "bg-casScreen" : "bg-casRule/60", at(-1, r) && cursor, at(-1, r) && t.edit && "justify-start")}>
              {at(-1, r) && t.edit ? editing(t.edit.text, t.edit.caret, t.edit.all) : x}
            </div>
            {shownCols.map((c) => (
              <div key={c} role="gridcell" aria-selected={at(c, r)} className={cn(cell, "justify-end", ask && "bg-casRowAlt", at(c, r) && cursor)}>
                {valueText(c, x)}
              </div>
            ))}
          </div>
        ))}
      </div>
      {/* The table dims while the picker is open, as on the handheld. */}
      {t.pick !== undefined && <div aria-hidden className="pointer-events-none absolute inset-0 bg-casInk/10" />}
      {/* The line under the table: the cursor's cell, as the handheld shows it, and its ◄ ► box. */}
      <div className="flex h-[7.6cqw] shrink-0 items-stretch border-t-[0.3cqw] border-casRule bg-casScreen">
        <div className="flex min-w-0 flex-1 items-center overflow-hidden whitespace-nowrap px-[1.2cqw]">{t.edit ? editing(t.edit.text, t.edit.caret, t.edit.all) : line}</div>
        <div className="flex w-[12cqw] items-center justify-around border-l border-casRule text-[2.6cqw] text-casLabel" aria-hidden>
          <span>◀</span>
          <span>▶</span>
        </div>
      </div>
    </div>
  );
}

/** The ▾ in a column's name: its picker drops down from there. */
function Drop() {
  return <span aria-hidden className="ml-[0.6cqw] shrink-0 text-[2.4cqw] text-casInk">▼</span>;
}

/** The function picker: the problem's functions, the highlighted one in blue, under the column's name. */
function Picker({ fns, at }: { fns: TableFn[]; at: number }) {
  return (
    <div role="listbox" aria-label="Functions" className="absolute left-[0.6cqw] top-[0.4cqw] z-[1] min-w-[18cqw] border border-casRule bg-casScreen text-casInk shadow-md">
      {fns.map((f, i) => (
        <div key={f.label} role="option" aria-label={f.label} aria-selected={i === at} className={cn("flex h-[6.6cqw] items-center gap-[1.2cqw] pr-[2cqw]", i === at && "bg-casSelect text-white")}>
          <span aria-hidden className={cn("pl-[1cqw] font-casmath text-[2.6cqw] italic", i === at ? "text-white" : "text-casSelect")}>f(x)</span>
          <span>{f.label}</span>
        </div>
      ))}
    </div>
  );
}
