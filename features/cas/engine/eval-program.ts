// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Defining and running functions and programs (program.ts) for one entry:
 * Define f(x)=Func … EndFunc, Define p()=Prgm … EndPrgm, and p(…) to run
 * a program, with what it Disps shown above "Done".
 */
import { isCommand, parse, sym, type Ast } from "../math/ast";
import { print } from "../math/print";
import { eachCall, namesIn, WAITS } from "./eval-parts";
import { lineHolds } from "./eval-conditions";
import { definedPair, parsedSource } from "./eval-source";
import { setupCommands, type EvalResult, type Giac, type Settings } from "./evaluate";
import { unrounded } from "./format";
import {
  compileFunc,
  compileProgram,
  decodeSource,
  definitionText,
  encodeSource,
  ProgramError,
  readDefinition,
  readLibraryLine,
  sourceText,
  runProgram,
  sourceVar,
  splitArgs,
  splitLines,
  type Definition,
} from "./program";
import { giacName, translate } from "./translate";

/** One drawing step for the screen a program draws on (the same steps ti_draw's canvas replays). */
export type DrawStep = { op: string; args: unknown[] };

/** What a program can ask of the student while it runs, and the screen it draws on. */
export type ProgramIO = {
  request?(prompt: string, text: boolean): Promise<string | null>;
  message?(text: string): Promise<void>;
  draw?(step: DrawStep): void;
  /** Whether the entry that ran it has been stopped. */
  stopped?(): boolean;
};

/**
 * The drawing commands, each as the canvas step it makes from its worked-out
 * arguments: pixels from the screen's top left (318 × 212), unless SetWindow
 * set other coordinates. Pen widths 1–3 and styles 1 smooth, 2 dotted,
 * 3 dashed; PlotXY's shapes all draw as a dot here.
 */
const DRAW = /^(DrawLine|DrawRect|FillRect|DrawCircle|FillCircle|DrawText|DrawArc|FillArc|DrawPoly|FillPoly|PlotXY|Clear|SetColor|SetPen|SetWindow|UseBuffer|PaintBuffer)\b\s*([\s\S]*)$/i;
export const isDrawCommand = (line: string) => DRAW.test(line.trim());

/** A drawing command as its canvas step; `value` works out one argument (its result as text). */
export async function drawStep(line: string, value: (arg: string) => Promise<string>): Promise<DrawStep | null> {
  const m = DRAW.exec(line.trim())!;
  const cmd = m[1]!.toLowerCase();
  const texts = await Promise.all(splitArgs(m[2]!).map(value));
  const num = (i: number) => {
    const v = Number((texts[i] ?? "").replace(/−/g, "-").replace(/\.$/, ""));
    if (!Number.isFinite(v)) throw new Error("Error: Argument must be a number");
    return v;
  };
  const list = (i: number) => (texts[i] ?? "").replace(/[{}]/g, "").split(",").map((x) => Number(x.replace(/−/g, "-")));
  const all = (n: number) => Array.from({ length: n }, (_, i) => num(i));
  switch (cmd) {
    case "drawline":
      return { op: "line", args: all(4) };
    case "drawrect":
      return { op: "rect", args: all(4) };
    case "fillrect":
      return { op: "fill_rect", args: all(4) };
    case "drawcircle":
      return { op: "circle", args: all(3) };
    case "fillcircle":
      return { op: "fill_circle", args: all(3) };
    case "drawarc":
      return { op: "arc", args: all(6) };
    case "fillarc":
      return { op: "fill_arc", args: all(6) };
    case "drawtext":
      // Strings as they are, anything else as its result, run together.
      return { op: "text", args: [num(0), num(1), texts.slice(2).map((t) => t.replace(/^"([\s\S]*)"$/, "$1")).join("")] };
    case "drawpoly":
    case "fillpoly": {
      // Two lists, or the points' coordinates one after another.
      const two = texts.length === 2 && texts[0]!.startsWith("{");
      const xs = two ? list(0) : texts.flatMap((_, i) => (i % 2 === 0 ? [num(i)] : []));
      const ys = two ? list(1) : texts.flatMap((_, i) => (i % 2 === 1 ? [num(i)] : []));
      return { op: cmd === "drawpoly" ? "poly" : "fill_poly", args: [xs, ys] };
    }
    case "plotxy":
      return { op: "point", args: [num(0), num(1)] };
    case "clear":
      return texts.length >= 4 ? { op: "clear_rect", args: all(4) } : { op: "clear", args: [] };
    case "setcolor":
      return { op: "color", args: all(3) };
    case "setpen": {
      const [w, style] = [num(0), texts.length > 1 ? num(1) : 1];
      return { op: "pen", args: [w >= 3 ? "thick" : w === 2 ? "medium" : "thin", style === 2 ? "dotted" : style === 3 ? "dashed" : "solid"] };
    }
    case "setwindow":
      // SetWindow 0 (or "ZoomFit") puts pixel coordinates back.
      return texts.length >= 4 ? { op: "window", args: all(4) } : { op: "window", args: [0, 318, 212, 0] };
    default:
      // UseBuffer and PaintBuffer: everything is shown as it's drawn here.
      return null;
  }
}

type Opts = { settings: Settings; ans?: Ast; approx?: boolean; io?: ProgramIO; inner?: boolean };
type Evaluate = (text: string, giac: Giac, opts: Opts) => Promise<EvalResult>;

const fail = (e: unknown, input?: Ast): EvalResult => {
  const message = e instanceof Error ? e.message : String(e);
  return { ok: false, ...(input ? { input } : {}), error: message.startsWith("Error") ? message : "Error: Invalid input" };
};

/** A Define of a function or program, or a call to a program; null for any other entry. */
export async function programEntry(text: string, giac: Giac, opts: Opts, evaluate: Evaluate): Promise<EvalResult | null> {
  let def: Definition | null;
  try {
    def = readDefinition(text);
  } catch (e) {
    return fail(e, sym(text.trim()));
  }
  // A one-line library function (Define LibPub area(r)=…) is a Func returning it, kept as typed.
  const line = def ? null : readLibraryLine(text);
  if (def || line) {
    const locked = await lockedNames(giac);
    if (locked.has((def ?? line)!.name)) return { ok: false, input: sym(text.trim()), error: "Error: Variable is locked" };
    return define((def ?? line)!, giac, opts.settings, line ? text.trim() : undefined, def ? sourceText(def, text) : undefined);
  }
  if (!opts.inner) {
    const guarded = await lockCommand(text, giac, opts, evaluate);
    if (guarded) return guarded;
  }
  const modes = await modeCommand(text, opts.settings, giac, opts, evaluate);
  if (modes) return modes;
  // Disp, Text, Request … typed on their own run as a one-line program, as the handheld allows.
  if (/^\s*(Disp|DispAt|Text|Request|RequestStr|Wait|Send|Get|GetStr|RefreshProbeVars)\b/i.test(text))
    return execute({ kind: "Prgm", params: [], lines: splitLines(text) }, [], sym(text.trim()), giac, opts, evaluate);
  const call = /^\s*([A-Za-zÀ-￿][\w.À-￿]*)\s*\(([\s\S]*)\)\s*$/.exec(text);
  if (!call || isCommand(call[1]!)) return null;
  const name = call[1]!.toLowerCase();
  const source = decodeSource(await giac(sourceVar(name)));
  if (!source) return null;
  const prog = readDefinition(source);
  if (!prog || prog.kind !== "Prgm") return null;
  const input: Ast = (() => {
    try {
      return parse(text);
    } catch {
      return sym(text.trim());
    }
  })();
  return execute(prog, splitArgs(call[2]!), input, giac, opts, evaluate);
}

/** How many programs and functions are running, one called by another, and the most there can be. */
let running = 0;
const MAX_LEVEL = 60;

/** The function a name stands for as lines to run, if it needs to be run line by line: it has a Disp, a setMode, a condition to keep (x=1→a) or a format( or exp▶list( Giac has no word for, or calls one that has. */
async function stepped(name: string, giac: Giac, seen: string[] = []): Promise<Definition | null> {
  if (seen.includes(name)) return null;
  const source = decodeSource(await giac(sourceVar(name)));
  if (!source) return null;
  const line = parsedSource(source);
  const def: Definition | null = line ? { access: "", name, params: line.params, kind: "Func", lines: [`Return ${print(line.body)}`] } : (readDefinition(source) ?? readLibraryLine(source));
  if (def?.kind !== "Func") return null;
  const lines = def.lines.map((l) => l.replace(/"[^"]*"/g, '""'));
  if (lines.some((l) => /(^|:)\s*Disp(At)?\b|\bsetMode\(/i.test(l))) return def;
  if (!line && (def.lines.some((l) => lineHolds(l, def.params)) || lines.some((l) => /(?:\bformat|exp▶list)\(/i.test(l)))) return def;
  for (const [, f] of lines.join("\n").matchAll(/([A-Za-z]\w*)\(/g)) if (!isCommand(f!) && (await stepped(f!.toLowerCase(), giac, [...seen, name]))) return def;
  return null;
}

/**
 * The entry with each call of a function that Disps (or sets a mode) worked
 * out, and what they showed: f(3)+1 with Disp "in",x in f shows in 3 above its answer, as on
 * the handheld. A call whose argument is a command's own variable, seq(f(k),
 * k,1,3), and one in a when(, is left to the engine, which shows nothing. Null
 * when there's none.
 */
export async function shownCalls(entry: Ast, giac: Giac, opts: Opts, evaluate: Evaluate): Promise<EvalResult | null> {
  if (definedPair(entry)?.[0].k === "call") return null;
  const display: string[][] = [];
  let failed: EvalResult | null = null;
  let ran = false;
  const read = await eachCall(entry, async (c, bound) => {
    if (failed || isCommand(c.f) || c.f === "index" || bound.has(WAITS) || namesIn(c).some((n) => bound.has(n))) return c;
    const def = await stepped(c.f, giac);
    if (!def) return c;
    const r = await execute(def, c.args.map((x) => print(x)), entry, giac, opts, evaluate);
    if (!r.ok) {
      failed = r;
      return c;
    }
    if (r.display) display.push(...r.display);
    ran = true;
    return unrounded(r.output);
  });
  if (failed || !ran) return failed;
  const r = await evaluate(print(read), giac, opts);
  if (!r.ok) return { ...r, input: entry };
  const lines = [...display, ...(r.display ?? [])];
  return { ...r, input: entry, ...(lines.length ? { display: lines } : {}) };
}

async function execute(
  prog: Pick<Definition, "params" | "lines" | "kind">,
  args: string[],
  input: Ast,
  giac: Giac,
  opts: Opts,
  evaluate: Evaluate,
): Promise<EvalResult> {
  let temps: string[] = [];
  const func = prog.kind === "Func";
  const level = running++;
  let settings = opts.settings;
  try {
    if (level > MAX_LEVEL) throw new ProgramError("Error: Too many nested calls");
    const compiled = compileProgram(prog.lines);
    const r = await runProgram(compiled, prog.params, args, {
      run: async (line) => {
        if (isDrawCommand(line)) {
          const step = await drawStep(line, async (arg) => {
            const res = await evaluate(arg, giac, { settings, ans: opts.ans, io: opts.io });
            if (!res.ok) throw new ProgramError(res.error);
            return res.outputText;
          });
          if (step) opts.io?.draw?.(step);
          return { output: sym("Done"), outputText: "Done", definitions: [] };
        }
        const res = await evaluate(line, giac, { settings, ans: opts.ans, io: opts.io });
        if (!res.ok) throw new ProgramError(res.error);
        if (res.settings) {
          settings = res.settings;
          for (const c of setupCommands(settings)) await giac(c);
        }
        return { output: res.output, outputText: res.outputText, definitions: [...(res.definitions ?? []), ...(res.definition ? [res.definition] : [])], display: res.display };
      },
      request: opts.io?.request,
      message: opts.io?.message,
      stopped: opts.io?.stopped,
    }, { func, level });
    temps = r.temps;
    return {
      ok: true,
      input,
      ...(func && r.value ? { output: r.value.output, outputText: r.value.outputText } : { output: sym("Done"), outputText: "Done", definitions: r.definitions }),
      ...(r.display.length ? { display: r.display } : {}),
    };
  } catch (e) {
    return fail(e, input);
  } finally {
    running--;
    // What setMode changed is the program's own.
    if (settings !== opts.settings) for (const c of setupCommands(opts.settings)) await giac(c).catch(() => "");
    if (temps.length) await giac(`purge(${temps.join(",")})`).catch(() => "");
  }
}

/**
 * Define …=Func compiles to a Giac function; Define …=Prgm keeps the program's lines. Both keep the
 * source as typed (kept, a block's text with its comments: sourceText).
 */
async function define(def: Definition, giac: Giac, settings: Settings, typed?: string, kept?: string): Promise<EvalResult> {
  const shown = typed ?? definitionText(def);
  const input = sym(shown);
  if (isCommand(def.name)) return { ok: false, input, error: "Error: Reserved name" };
  const source = `${sourceVar(def.name)}:="${encodeSource(kept ?? shown)}"`;
  const definitions: string[] = [];
  try {
    if (def.kind === "Func") {
      const body = compileFunc(def.lines, (a) => translate(a, settings).giac, def.params);
      const code = `${giacName(def.name)}(${def.params.map(giacName).join(",")}):=${body}`;
      const out = await giac(code);
      // Giac shows the function back, with the messages det, mean or dotP answer with in its text: those aren't
      // an error of its own. What it couldn't read comes back as text.
      if (/^\s*"/.test(out) || /\berror\b(?!\()/i.test(out.replace(/"[^"]*"/g, ""))) return { ok: false, input, error: "Error: Invalid in a Func...EndFunc block" };
      definitions.push(code);
    } else {
      compileProgram(def.lines);
      // A program isn't a value: a function of the same name goes.
      const purge = `purge(${giacName(def.name)})`;
      await giac(purge);
      definitions.push(purge);
    }
    await giac(source);
    definitions.push(source);
  } catch (e) {
    return fail(e, input);
  }
  return { ok: true, input, output: sym("Done"), outputText: "Done", definitions };
}

/** The definition of a function or program as typed (for Recall Definition and the Program Editor), or null. */
export async function recallSource(name: string, giac: Giac): Promise<string | null> {
  return decodeSource(await giac(sourceVar(name.toLowerCase())));
}

/**
 * The Mode commands' numbers, as the handheld's setMode and getMode take
 * them: each setting's number, then its values from 1, every one the
 * handheld's Document Settings has.
 */
const MODES: { name: string; values: string[] }[] = [
  { name: "Display Digits", values: ["Float", ...Array.from({ length: 12 }, (_, i) => `Float${i + 1}`), ...Array.from({ length: 13 }, (_, i) => `Fix${i}`)] },
  { name: "Angle", values: ["Radian", "Degree", "Gradian"] },
  { name: "Exponential Format", values: ["Normal", "Scientific", "Engineering"] },
  { name: "Real or Complex", values: ["Real", "Rectangular", "Polar"] },
  { name: "Auto or Approx", values: ["Auto", "Approximate", "Exact"] },
  { name: "Vector Format", values: ["Rectangular", "Cylindrical", "Spherical"] },
  { name: "Base", values: ["Decimal", "Hex", "Binary"] },
  { name: "Unit System", values: ["SI", "Eng/US"] },
];

/** Each setting's values as the settings hold them, in setMode's order (Display Digits is worked out apart). */
const KEYS: Partial<Record<number, { key: keyof Settings; values: readonly string[] }>> = {
  2: { key: "angle", values: ["rad", "deg", "grad"] },
  3: { key: "exp", values: ["normal", "sci", "eng"] },
  4: { key: "complex", values: ["real", "rect", "polar"] },
  5: { key: "mode", values: ["auto", "approx", "exact"] },
  6: { key: "vector", values: ["rect", "cyl", "sph"] },
  7: { key: "base", values: ["dec", "hex", "bin"] },
  8: { key: "units", values: ["si", "us"] },
};

/** Each setting's current value number. */
function modeValue(mode: number, s: Settings): number {
  // Display Digits: 1 Float, 2–13 Float1–Float12, 14–26 Fix0–Fix12.
  if (mode === 1) return s.fix !== undefined ? 14 + s.fix : s.digits >= 12 ? 1 : s.digits + 1;
  const k = KEYS[mode];
  return k ? Math.max(0, k.values.indexOf((s[k.key] as string | undefined) ?? k.values[0]!)) + 1 : 1;
}

/** The settings with one changed, or null for a value that isn't one of the setting's. */
function withMode(mode: number, value: number, s: Settings): Settings | null {
  if (mode === 1) {
    if (value === 1) return { ...s, digits: 12, fix: undefined };
    if (value >= 2 && value <= 13) return { ...s, digits: value - 1, fix: undefined };
    return value >= 14 && value <= 26 ? { ...s, fix: value - 14 } : null;
  }
  const k = KEYS[mode];
  return k && value >= 1 && value <= k.values.length ? { ...s, [k.key]: k.values[value - 1] } : null;
}

const num = (v: number): Ast => ({ k: "num", v: String(v) });
const str = (v: string): Ast => ({ k: "str", v });

/** setMode, getMode, getLangInfo, getPlatform, getKey and warnCodes; null for anything else. */
async function modeCommand(text: string, settings: Settings, giac: Giac, opts: Opts, evaluate: Evaluate): Promise<EvalResult | null> {
  // v:=setMode(…) and setMode(…)→v store the answer too.
  const assign = /^\s*([A-Za-z]\w*)\s*:=\s*(.+)$/s.exec(text);
  const arrow = /^(.+)→\s*([A-Za-z]\w*)\s*$/s.exec(text);
  const stored = assign ? { name: assign[1]!, call: assign[2]! } : arrow ? { name: arrow[2]!, call: arrow[1]! } : null;
  if (stored && /^\s*(setMode|getMode|getLangInfo|getPlatform|getKey)\s*\(/i.test(stored.call)) {
    const r = await modeCommand(stored.call, settings, giac, opts, evaluate);
    if (!r || !r.ok) return r;
    const store = await evaluate(`${stored.name}:=${r.outputText}`, giac, { settings: r.settings ?? settings });
    if (!store.ok) return store;
    return { ...r, input: sym(text.trim()), definitions: [...(store.definitions ?? []), ...(store.definition ? [store.definition] : [])] };
  }
  const m = /^\s*(setMode|getMode|getLangInfo|getPlatform|getKey|warnCodes)\s*\(([\s\S]*)\)\s*$/i.exec(text);
  if (!m) return null;
  const f = m[1]!.toLowerCase();
  const args = splitArgs(m[2]!);
  const input: Ast = (() => {
    try {
      return parse(text);
    } catch {
      return sym(text.trim());
    }
  })();
  const ok = (output: Ast, more: Partial<Extract<EvalResult, { ok: true }>> = {}): EvalResult => ({
    ok: true,
    input,
    output,
    outputText: print(output),
    ...more,
  });
  const numbers = async (): Promise<number[]> => {
    const out: number[] = [];
    for (const a of args) {
      const r = await evaluate(a, giac, { settings, ans: opts.ans });
      if (!r.ok) throw new ProgramError(r.error);
      const v = r.output.k === "list" ? r.output.items.map((x) => Number(x.k === "num" ? x.v : NaN)) : [Number(r.outputText)];
      out.push(...v);
    }
    if (out.some((v) => !Number.isInteger(v))) throw new ProgramError("Error: Argument must be an integer");
    return out;
  };
  try {
    switch (f) {
      case "getlanginfo":
        return ok(str("en"));
      case "getplatform":
        return ok(str("hh"));
      case "getkey":
        // No key is waiting while an entry runs.
        return ok(str(""));
      case "getmode": {
        const [mode] = await numbers();
        if (mode === 0) return ok({ k: "list", items: MODES.flatMap((_, i) => [num(i + 1), num(modeValue(i + 1, settings))]) });
        if (!(mode! >= 1 && mode! <= MODES.length)) throw new ProgramError("Error: Domain error");
        return ok(num(modeValue(mode!, settings)));
      }
      case "setmode": {
        const pairs = await numbers();
        if (!pairs.length || pairs.length % 2) throw new ProgramError("Error: Argument error");
        let next = settings;
        const before: number[] = [];
        for (let i = 0; i < pairs.length; i += 2) {
          const [mode, value] = [pairs[i]!, pairs[i + 1]!];
          if (!(mode >= 1 && mode <= MODES.length) || !(value >= 1 && value <= MODES[mode - 1]!.values.length)) throw new ProgramError("Error: Domain error");
          before.push(mode, modeValue(mode, next));
          const changed = withMode(mode, value, next);
          if (!changed) throw new ProgramError(`Error: ${MODES[mode - 1]!.name} ${MODES[mode - 1]!.values[value - 1]} isn't available here yet`);
          next = changed;
        }
        // One setting gives back its old value; a list gives back the old pairs.
        const output: Ast = before.length === 2 ? num(before[1]!) : { k: "list", items: before.map(num) };
        return ok(output, { settings: next });
      }
      case "warncodes": {
        // warnCodes(expr, var): the answer, with var set to the codes of the warnings it gave ({} or {1}).
        if (args.length !== 2) throw new ProgramError("Error: Argument error");
        const r = await evaluate(args[0]!, giac, { settings, ans: opts.ans });
        if (!r.ok) return { ok: false, input, error: r.error };
        const store = await evaluate(`${args[1]}:=${r.warning ? "{1}" : "{}"}`, giac, { settings });
        if (!store.ok) return { ok: false, input, error: store.error };
        return { ...r, input, definitions: [...(r.definitions ?? []), ...(store.definition ? [store.definition] : [])] };
      }
    }
  } catch (e) {
    return fail(e, input);
  }
  return null;
}

// ─── Lock, unLock, getLockInfo, and DelVar of a program ─────────────────────

/** Locked names are kept in the engine as one string, so a restart keeps them locked. */
const LOCKED = "locked_";

export async function lockedNames(giac: Giac): Promise<Set<string>> {
  const raw = (await giac(LOCKED)).trim();
  const m = /^"(.*)"$/.exec(raw);
  return new Set(m ? m[1]!.split(",").filter(Boolean) : []);
}

/** The names an entry would change: what it stores to, defines or deletes. */
function targets(text: string): string[] {
  const out: string[] = [];
  const del = /^\s*DelVar\s+(.+)$/i.exec(text);
  if (del) return splitArgs(del[1]!).map((n) => n.toLowerCase());
  const define = /^\s*Define\s+(?:Lib(?:Pub|Priv)\s+)?([A-Za-z][\w.]*)/i.exec(text);
  if (define) out.push(define[1]!.toLowerCase());
  const assign = /^\s*([A-Za-z][\w.]*)\s*(?:\([^)]*\))?\s*:=/.exec(text);
  if (assign) out.push(assign[1]!.toLowerCase());
  const arrow = /→\s*([A-Za-z][\w.]*)\s*(?:\([^)]*\))?\s*$/.exec(text);
  if (arrow) out.push(arrow[1]!.toLowerCase());
  return out;
}

/**
 * Lock and unLock (as the handheld spells them), getLockInfo, a change to a
 * locked name (refused), and DelVar, which also forgets a program's source.
 */
async function lockCommand(text: string, giac: Giac, opts: Opts, evaluate: Evaluate): Promise<EvalResult | null> {
  const lock = /^\s*(Lock|unLock)\s+(.+)$/i.exec(text);
  const info = /^\s*getLockInfo\s*\(\s*([A-Za-z][\w.]*)\s*\)\s*$/i.exec(text);
  const changes = targets(text);
  if (!lock && !info && !changes.length) return null;
  const locked = await lockedNames(giac);
  const input: Ast = (() => {
    try {
      return parse(text);
    } catch {
      return sym(text.trim());
    }
  })();
  if (info) {
    const name = info[1]!.toLowerCase();
    return { ok: true, input, output: { k: "num", v: locked.has(name) ? "1" : "0" }, outputText: locked.has(name) ? "1" : "0" };
  }
  if (lock) {
    const names = splitArgs(lock[2]!).map((n) => n.toLowerCase());
    for (const n of names) if (!/^[a-z][\w.]*$/.test(n)) return { ok: false, input, error: "Error: Invalid variable name" };
    // The handheld's own groups, which it goes on writing to.
    if (names.some((n) => /^(stat|tvm|iostr)\./.test(n))) return { ok: false, input, error: "Error: A stat. or tvm. variable can't be locked" };
    const on = lock[1]!.toLowerCase() === "lock";
    for (const n of names) {
      if (!on) locked.delete(n);
      else if ((await giac(giacName(n))).trim() === giacName(n) && !decodeSource(await giac(sourceVar(n))))
        return { ok: false, input, error: "Error: Variable is not defined" };
      else locked.add(n);
    }
    const definition = `${LOCKED}:="${[...locked].join(",")}"`;
    await giac(definition);
    return { ok: true, input, output: sym("Done"), outputText: "Done", definition };
  }
  const blocked = changes.find((n) => locked.has(n));
  if (blocked) return { ok: false, input, error: "Error: Variable is locked" };
  if (!/^\s*DelVar\b/i.test(text)) return null;
  // DelVar of a program or function made with Func also forgets its source.
  const r = await evaluate(text, giac, { ...opts, inner: true });
  if (!r.ok) return r;
  const purges: string[] = [];
  for (const n of changes) if (decodeSource(await giac(sourceVar(n)))) purges.push(sourceVar(n));
  if (!purges.length) return r;
  const purge = `purge(${purges.join(",")})`;
  await giac(purge);
  return { ...r, definition: undefined, definitions: [...(r.definitions ?? []), ...(r.definition ? [r.definition] : []), purge] };
}
