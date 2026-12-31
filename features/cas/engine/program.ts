// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * User functions and programs: Define f(x)=Func … EndFunc and Define
 * p(x)=Prgm … EndPrgm, with their lines joined by ":" as the handheld also
 * accepts them. A function compiles to Giac's own language, so it works
 * anywhere an expression does (f(3)+1, in a graph). A program runs here,
 * line by line, because it talks to the student: Disp, Request, Text.
 */
import { mapAst, parse, type Ast } from "../math/ast";
import { print } from "../math/print";
import { plainJoins } from "./conditions";
import { STAT_COMMANDS } from "./stats";
import { TEST_COMMANDS } from "./stats-tests";

// ─── Lines and blocks ───────────────────────────────────────────────────────

/**
 * Text with the " of an angle's seconds (85°56'37.2") as another mark, so it
 * can't be taken for the start of a string. Strings themselves stay as they are.
 */
export const secondsAs = (s: string, mark: string): string =>
  s.replace(/"(?:[^"]|"")*"|(°\s*[\d.]+\s*['′]\s*[\d.]+\s*)["″]/g, (m, angle?: string) => (angle === undefined ? m : angle + mark));

/**
 * The lines of a block: split at ":" and newlines, but not inside quotes or
 * brackets, nor ":=". A © comment in text of several lines runs to the end of
 * its line, colons and all, as the handheld keeps it (©gcd(a,b): u,v); on one
 * line, typed with colons, a colon still ends it. typed keeps each line as
 * written, comments, indents and spaces included, for writing the block back out.
 */
export function splitLines(src: string, typed = false): string[] {
  const out: string[] = [];
  const lines = src.includes("\n");
  // Text of several lines is kept line for line, a colon inside one (If c:Return s) and blank lines included.
  if (typed && lines) {
    const kept = src.split("\n").map((l) => l.replace(/\r$/, ""));
    while (kept.length && !kept[0]!.trim()) kept.shift();
    while (kept.length && !kept.at(-1)!.trim()) kept.pop();
    return kept;
  }
  src = secondsAs(src, "″");
  let depth = 0;
  let quoted = false;
  let comment = false;
  let cur = "";
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (comment) {
      if (c === "\n" || (!lines && c === ":")) {
        comment = false;
        out.push(cur);
        cur = "";
      } else cur += c;
      continue;
    }
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === "©") comment = true;
    else if (!quoted && "([{".includes(c)) depth++;
    else if (!quoted && ")]}".includes(c)) depth--;
    if (!quoted && depth === 0 && (c === "\n" || (c === ":" && src[i + 1] !== "="))) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += c;
  }
  out.push(cur);
  if (typed) return out.filter((l) => l.trim());
  return out.map((l) => l.trim()).filter((l) => l && !l.startsWith("©"));
}

/** Split at the commas that aren't inside quotes or brackets. */
export function splitArgs(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let cur = "";
  for (const c of s) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && "([{".includes(c)) depth++;
    else if (!quoted && ")]}".includes(c)) depth--;
    if (!quoted && depth === 0 && c === ",") {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export type Stmt =
  | { k: "expr"; text: string }
  | { k: "local"; names: string[] }
  | { k: "if"; branches: { cond: string; body: Stmt[] }[]; otherwise?: Stmt[] }
  | { k: "for"; v: string; from: string; to: string; step?: string; body: Stmt[] }
  | { k: "while"; cond: string; body: Stmt[] }
  | { k: "loop"; body: Stmt[] }
  | { k: "try"; body: Stmt[]; handler: Stmt[] }
  | { k: "return"; value?: string }
  | { k: "exit" | "cycle" | "stop" | "clrErr" | "passErr" }
  | { k: "lbl" | "goto"; name: string }
  | { k: "io"; cmd: IoCmd; args: string[] };

type IoCmd = "Disp" | "DispAt" | "Request" | "RequestStr" | "Text" | "Wait" | "Hub" | "Refresh";

export class ProgramError extends Error {}

const syntax = (what: string) => new ProgramError(`Error: ${what}`);

/** The block structure of a function's or program's lines. */
export function parseBlock(lines: string[]): Stmt[] {
  let i = 0;
  const kw = (re: RegExp) => re.exec(lines[i] ?? "");
  // Read statements until one of the given closing words (returned, not consumed).
  const block = (ends: RegExp | null): { body: Stmt[]; end?: string } => {
    const body: Stmt[] = [];
    while (i < lines.length) {
      const line = lines[i]!;
      if (ends && ends.test(line)) return { body, end: line };
      body.push(statement());
    }
    if (ends) throw syntax("Missing End");
    return { body };
  };
  const statement = (): Stmt => {
    const line = lines[i]!;
    let m: RegExpExecArray | null;
    if ((m = kw(/^Local\s+(.+)$/i))) {
      i++;
      return { k: "local", names: splitArgs(m[1]!) };
    }
    if ((m = kw(/^If\s+(.+?)\s+Then$/i))) {
      i++;
      const branches = [{ cond: m[1]!, body: [] as Stmt[] }];
      let otherwise: Stmt[] | undefined;
      for (;;) {
        const r = block(/^(ElseIf\s+.+\s+Then|Else|EndIf)$/i);
        if (otherwise) otherwise = r.body;
        else branches[branches.length - 1]!.body = r.body;
        const end = r.end!;
        i++;
        if (/^EndIf$/i.test(end)) break;
        if (otherwise) throw syntax("Missing EndIf");
        const elseIf = /^ElseIf\s+(.+?)\s+Then$/i.exec(end);
        if (elseIf) branches.push({ cond: elseIf[1]!, body: [] });
        else otherwise = [];
      }
      return { k: "if", branches, otherwise };
    }
    if ((m = kw(/^If\s+(.+)$/i))) {
      // If without Then governs the one line after it.
      i++;
      if (i >= lines.length) throw syntax("Missing statement after If");
      return { k: "if", branches: [{ cond: m[1]!, body: [statement()] }] };
    }
    if ((m = kw(/^For\s+(.+)$/i))) {
      i++;
      const a = splitArgs(m[1]!);
      if (a.length < 3 || a.length > 4) throw syntax("Argument error");
      const r = block(/^EndFor$/i);
      i++;
      return { k: "for", v: a[0]!, from: a[1]!, to: a[2]!, step: a[3], body: r.body };
    }
    if ((m = kw(/^While\s+(.+)$/i))) {
      i++;
      const r = block(/^EndWhile$/i);
      i++;
      return { k: "while", cond: m[1]!, body: r.body };
    }
    if (kw(/^Loop$/i)) {
      i++;
      const r = block(/^EndLoop$/i);
      i++;
      return { k: "loop", body: r.body };
    }
    if (kw(/^Try$/i)) {
      i++;
      const r = block(/^(Else|EndTry)$/i);
      i++;
      let handler: Stmt[] = [];
      if (/^Else$/i.test(r.end!)) {
        handler = block(/^EndTry$/i).body;
        i++;
      }
      return { k: "try", body: r.body, handler };
    }
    if ((m = kw(/^Return(?:\s+(.+))?$/i))) {
      i++;
      return { k: "return", value: m[1] };
    }
    for (const [re, k] of [
      [/^Exit$/i, "exit"],
      [/^Cycle$/i, "cycle"],
      [/^Stop$/i, "stop"],
      [/^ClrErr$/i, "clrErr"],
      [/^PassErr$/i, "passErr"],
    ] as const) {
      if (re.test(line)) {
        i++;
        return { k };
      }
    }
    if ((m = kw(/^(Lbl|Goto)\s+([A-Za-z]\w*)$/i))) {
      i++;
      return { k: m[1]!.toLowerCase() === "lbl" ? "lbl" : "goto", name: m[2]!.toLowerCase() };
    }
    if ((m = kw(/^(Send|GetStr|Get)(?:\s+(.*))?$/i))) {
      // These talk to a TI-Innovator Hub or a sensor over the cable; none can be connected here.
      i++;
      return { k: "io", cmd: "Hub", args: [] };
    }
    if (kw(/^RefreshProbeVars$/i)) {
      i++;
      return { k: "io", cmd: "Refresh", args: [] };
    }
    if ((m = kw(/^(Disp|DispAt|RequestStr|Request|Text|Wait)(?:\s+(.*))?$/i))) {
      i++;
      const cmd = (["Disp", "DispAt", "RequestStr", "Request", "Text", "Wait"] as const).find((c) => c.toLowerCase() === m![1]!.toLowerCase())!;
      return { k: "io", cmd, args: m[2] ? splitArgs(m[2]) : [] };
    }
    if (/^(Else|ElseIf\b.*|EndIf|EndFor|EndWhile|EndLoop|EndTry|EndFunc|EndPrgm|Then)$/i.test(line)) throw syntax(`Unexpected ${line.split(/\s/)[0]}`);
    i++;
    return { k: "expr", text: line };
  };
  return block(null).body;
}

// ─── Define …=Func / Prgm ───────────────────────────────────────────────────

export type Definition = {
  /** "Define", "Define LibPub" or "Define LibPriv", as typed. */
  access: "" | "LibPub" | "LibPriv";
  name: string;
  params: string[];
  kind: "Func" | "Prgm";
  /** The lines between Func and EndFunc (or Prgm and EndPrgm). */
  lines: string[];
};

/** A Define of a Func or Prgm block, or null for anything else. */
export function readDefinition(text: string): Definition | null {
  const m = /^\s*Define\s+(?:(LibPub|LibPriv)\s+)?([A-Za-zÀ-￿][\w.À-￿]*)\s*\(([^)]*)\)\s*=\s*(Func|Prgm)\b([\s\S]*)$/i.exec(text);
  if (!m) return null;
  const kind = m[4]!.toLowerCase() === "func" ? "Func" : "Prgm";
  const lines = splitLines(m[5]!);
  const end = lines.pop();
  if (!end || end.toLowerCase() !== (kind === "Func" ? "endfunc" : "endprgm")) throw syntax(`Missing ${kind === "Func" ? "EndFunc" : "EndPrgm"}`);
  const access = !m[1] ? "" : m[1].toLowerCase() === "libpub" ? "LibPub" : "LibPriv";
  return { access, name: m[2]!.toLowerCase(), params: splitArgs(m[3]!).map((p) => p.toLowerCase()), kind, lines };
}

/**
 * A library function defined on one line, Define LibPub area(r)=π*r^2 (or
 * LibPriv), as the Func block it stands for: one Return of the expression,
 * its access kept. The handheld takes these and keeps them as library
 * functions (checked on a real CX II CAS); a one-line Define without an access
 * is null here, as it's an ordinary function.
 */
export function readLibraryLine(text: string): Definition | null {
  const m = /^\s*Define\s+(LibPub|LibPriv)\s+([A-Za-zÀ-￿][\w.À-￿]*)\s*\(([^)]*)\)\s*=\s*([\s\S]*\S)\s*$/i.exec(text);
  if (!m || /^(Func|Prgm)\b/i.test(m[4]!) || /[\r\n]/.test(m[4]!)) return null;
  const access = m[1]!.toLowerCase() === "libpub" ? "LibPub" : "LibPriv";
  return { access, name: m[2]!.toLowerCase(), params: splitArgs(m[3]!).map((p) => p.toLowerCase()), kind: "Func", lines: [`Return ${m[4]!}`] };
}

/** The definition written back out as one line, as Recall Definition and the history show it. */
export function definitionText(d: Definition): string {
  const access = d.access ? `${d.access} ` : "";
  return `Define ${access}${d.name}(${d.params.join(",")})=${d.kind}:${d.lines.map((l) => `${l}:`).join("")}End${d.kind}`;
}

/**
 * A Func or Prgm block's source as kept in the engine, its © comments and
 * indents as typed: the handheld keeps them in the problem's variables, and a
 * file whose variable has lost the comment its Program Editor still shows
 * opens with the program renamed (roots1; checked on a real CX II CAS). One
 * line, joined by ":" as Recall Definition writes it, unless that would read
 * back differently (a comment holding a colon, If c:Return s on one line):
 * then the text as typed, line for line.
 */
export function sourceText(d: Definition, typed: string): string {
  const m = /^\s*Define\s[^=]*=\s*(?:Func|Prgm)\b([\s\S]*)$/i.exec(typed);
  if (!m) return definitionText(d);
  const lines = splitLines(m[1]!, true).filter((l) => l.trim());
  lines.pop();
  const access = d.access ? `${d.access} ` : "";
  const flat = `Define ${access}${d.name}(${d.params.join(",")})=${d.kind}:${lines.map((l) => `${l}:`).join("")}End${d.kind}`;
  const again = splitLines(flat.slice(flat.indexOf("=") + 1 + d.kind.length), true);
  again.pop();
  return again.length === lines.length && again.every((l, i) => l === lines[i]) ? flat : typed.trim();
}

/**
 * The functions and programs a problem's engine definitions hold, by name,
 * each as typed: the latest of each, and none that DelVar removed.
 */
export function definedSources(defs: string[]): Map<string, Definition & { source: string }> {
  const out = new Map<string, Definition & { source: string }>();
  for (const raw of defs) {
    const d = raw.trim();
    const source = noteIn(d);
    if (source !== null) {
      try {
        const def = readDefinition(source) ?? readLibraryLine(source);
        if (def) out.set(def.name, { ...def, source });
        // An ordinary one-line function takes the name of a block defined before it.
        else for (const [name] of out) if (d.startsWith(`${sourceVar(name)}:=`)) out.delete(name);
      } catch {
        // A source that no longer reads is left out.
      }
      continue;
    }
    const purge = /^purge\((.*)\)$/.exec(d);
    if (purge) for (const n of purge[1]!.split(",")) for (const [name] of out) if (sourceVar(name) === n.trim()) out.delete(name);
  }
  return out;
}

/** Where a definition's source is kept in the engine, so a restart (or a reload) brings it back. */
export const sourceVar = (name: string) => `src_${name.replace(/[^A-Za-z0-9]/g, (c) => `u${c.codePointAt(0)}`)}_`;

/** The definition a line of the engine's keeps, as typed, or null for any other line. */
export const noteIn = (def: string): string | null => decodeSource(/^src_\w+_:=("[A-Za-z0-9+/=]*")$/.exec(def)?.[1] ?? "");

export function encodeSource(text: string): string {
  let bytes = "";
  for (const b of new TextEncoder().encode(text)) bytes += String.fromCharCode(b);
  return btoa(bytes);
}

export function decodeSource(raw: string): string | null {
  const m = /^"([A-Za-z0-9+/=]*)"$/.exec(raw.trim());
  if (!m) return null;
  return new TextDecoder().decode(Uint8Array.from(atob(m[1]!), (c) => c.charCodeAt(0)));
}

// ─── Functions: compiled to Giac ────────────────────────────────────────────

/** How one expression's text becomes Giac (translate, with the settings in force). */
export type Translator = (a: Ast) => string;

/** A condition as Giac tests it: = between values is ==. */
function condition(text: string, tr: Translator): string {
  const go = (a: Ast): string => {
    if (a.k === "bin" && (a.op === "and" || a.op === "or" || a.op === "xor")) return `(${go(a.a)}) ${a.op} (${go(a.b)})`;
    if (a.k === "not") return `not(${go(a.a)})`;
    if (a.k === "bin" && a.op === "=") return `(${tr(a.a)})==(${tr(a.b)})`;
    return tr(a);
  };
  return go(plainJoins(parse(text)));
}

/**
 * What a function can't hold, refused as it's defined (each checked on a real
 * CX II CAS): it returns a value, so it can't ask, wait, draw, or change the
 * problem's variables with a command. Disp is allowed.
 */
const NOT_IN_FUNC = new Set(
  [
    ..."DelVar ClearAZ Lock unLock CopyVar SortA SortD LU QR Clear UseBuffer PaintBuffer PlotXY SetColor SetPen SetWindow".split(" "),
    ..."DrawLine DrawRect DrawCircle DrawText DrawArc DrawPoly FillRect FillCircle FillArc FillPoly".split(" "),
    ...STAT_COMMANDS,
    ...TEST_COMMANDS,
  ].map((c) => c.toLowerCase()),
);
const REFUSED = "Error: Invalid in a Func...EndFunc block";
/** A function storing in a variable that's neither its parameter nor its Local: an error once the line is reached, as on the handheld. */
export const STORES_OUTSIDE = "A function can only store in its parameters and Local variables";
/** A function that ends with nothing worked out. */
export const NO_VALUE = "The function gave no value";

/** The variable a line stores in or defines (x→a, a:=x, 5→a[1], g(t):=t^2), or null. */
function storedName(a: Ast): string | null {
  const to = a.k === "define" ? a.lhs : a.k === "bin" && a.op === "→" ? a.b : a.k === "bin" && a.op === ":=" ? a.a : null;
  if (to?.k === "call") return to.f !== "index" ? to.f : to.args[0]?.k === "sym" ? to.args[0].name : null;
  return to?.k === "sym" ? to.name : null;
}

/** A block's Local names, wherever they're declared in it. */
const localNames = (list: Stmt[]): string[] =>
  list.flatMap((s) => {
    if (s.k === "local") return s.names.map((n) => n.toLowerCase());
    if (s.k === "if") return [...s.branches.map((b) => b.body), s.otherwise ?? []].flatMap(localNames);
    return s.k === "for" || s.k === "while" || s.k === "loop" ? localNames(s.body) : [];
  });

/**
 * A Func block as the body of a Giac function. Its Disps are left out here: a
 * call on a page that can show them runs the block line by line instead
 * (shownCalls in eval-program.ts).
 */
export function compileFunc(lines: string[], tr: Translator, params: string[] = []): string {
  const stmts = parseBlock(lines);
  const locals: string[] = [];
  const own = new Set([...params, ...localNames(stmts)]);
  const expr = (text: string) => tr(parse(text));
  const outside = `error("${STORES_OUTSIDE}");`;
  const body = (list: Stmt[]): string =>
    list
      .map((s): string => {
        switch (s.k) {
          case "expr": {
            if (NOT_IN_FUNC.has(/^[^\s(]*/.exec(s.text)![0].toLowerCase())) throw new ProgramError(REFUSED);
            const line = parse(s.text);
            const to = storedName(line);
            return to !== null && !own.has(to) ? outside : `${tr(line)};`;
          }
          case "local":
            for (const n of s.names) locals.push(expr(n));
            return "";
          case "if": {
            const [first, ...rest] = s.branches;
            let out = `if (${condition(first!.cond, tr)}) {${body(first!.body)}}`;
            let tail = s.otherwise ? `{${body(s.otherwise)}}` : "";
            for (const b of rest.reverse()) tail = `{if (${condition(b.cond, tr)}) {${body(b.body)}}${tail ? ` else ${tail}` : ""}}`;
            if (tail) out += ` else ${tail}`;
            return `${out};`;
          }
          case "for":
            if (!own.has(s.v.toLowerCase())) return outside;
            return `for ${expr(s.v)} from ${expr(s.from)} to ${expr(s.to)} step ${s.step ? expr(s.step) : "1"} do ${body(s.body)} od;`;
          case "while":
            return `while (${condition(s.cond, tr)}) {${body(s.body)}};`;
          case "loop":
            return `while (true) {${body(s.body)}};`;
          case "return":
            if (s.value && storedName(parse(s.value)) !== null) throw new ProgramError("Error: Syntax");
            return s.value ? `return(${expr(s.value)});` : `error("${NO_VALUE}");`;
          case "exit":
            return "break;";
          case "cycle":
            return "continue;";
          case "lbl":
            return `label ${s.name}_l;`;
          case "goto":
            return `goto ${s.name}_l;`;
          case "io":
            if (s.cmd !== "Disp" && s.cmd !== "DispAt") throw new ProgramError(REFUSED);
            if (!s.args.length) throw new ProgramError("Error: Argument error");
            return "";
          case "try":
          case "clrErr":
          case "passErr":
          case "stop":
            throw new ProgramError(REFUSED);
        }
      })
      .filter(Boolean)
      .join(" ");
  const code = body(stmts);
  return `{${locals.length ? `local ${locals.join(",")}; ` : ""}${code}}`;
}

// ─── Programs: run here ─────────────────────────────────────────────────────

type Op =
  | { op: "eval"; text: string }
  | { op: "jf"; cond: string; to: number }
  | { op: "jmp"; to: number }
  | { op: "forInit"; v: string; from: string; to: string; step?: string; id: number; exit: number }
  | { op: "forNext"; v: string; id: number; body: number }
  | { op: "tryPush"; handler: number }
  | { op: "tryPop" }
  | { op: "ret" | "stop" | "clrErr" | "passErr" | "nop" }
  | { op: "io"; cmd: IoCmd; args: string[] };

/** A program's lines as a flat list of steps with jumps, so Goto can reach any Lbl. */
export function compileProgram(lines: string[]): { ops: Op[]; locals: string[] } {
  const ops: Op[] = [];
  const locals: string[] = [];
  const labels = new Map<string, number>();
  const gotos: { at: number; name: string }[] = [];
  const loops: { breaks: number[]; cont: number[] }[] = [];
  let forId = 0;
  const emit = (o: Op) => ops.push(o) - 1;
  const gen = (list: Stmt[]) => {
    for (const s of list) {
      switch (s.k) {
        case "expr":
          emit({ op: "eval", text: s.text });
          break;
        case "local":
          locals.push(...s.names.map((n) => n.toLowerCase()));
          break;
        case "if": {
          const ends: number[] = [];
          for (const b of s.branches) {
            const jf = emit({ op: "jf", cond: b.cond, to: -1 });
            gen(b.body);
            ends.push(emit({ op: "jmp", to: -1 }));
            (ops[jf] as { to: number }).to = ops.length;
          }
          if (s.otherwise) gen(s.otherwise);
          for (const e of ends) (ops[e] as { to: number }).to = ops.length;
          break;
        }
        case "for": {
          const id = forId++;
          const init = emit({ op: "forInit", v: s.v, from: s.from, to: s.to, step: s.step, id, exit: -1 });
          loops.push({ breaks: [], cont: [] });
          gen(s.body);
          const loop = loops.pop()!;
          const next = emit({ op: "forNext", v: s.v, id, body: init + 1 });
          for (const c of loop.cont) (ops[c] as { to: number }).to = next;
          (ops[init] as { exit: number }).exit = ops.length;
          for (const b of loop.breaks) (ops[b] as { to: number }).to = ops.length;
          break;
        }
        case "while":
        case "loop": {
          const top = ops.length;
          const jf = s.k === "while" ? emit({ op: "jf", cond: s.cond, to: -1 }) : -1;
          loops.push({ breaks: [], cont: [] });
          gen(s.body);
          const loop = loops.pop()!;
          emit({ op: "jmp", to: top });
          if (jf >= 0) (ops[jf] as { to: number }).to = ops.length;
          for (const c of loop.cont) (ops[c] as { to: number }).to = top;
          for (const b of loop.breaks) (ops[b] as { to: number }).to = ops.length;
          break;
        }
        case "try": {
          const push = emit({ op: "tryPush", handler: -1 });
          gen(s.body);
          emit({ op: "tryPop" });
          const skip = emit({ op: "jmp", to: -1 });
          (ops[push] as { handler: number }).handler = ops.length;
          gen(s.handler);
          (ops[skip] as { to: number }).to = ops.length;
          break;
        }
        case "exit":
        case "cycle": {
          const loop = loops[loops.length - 1];
          if (!loop) throw syntax(`${s.k === "exit" ? "Exit" : "Cycle"} outside a loop`);
          (s.k === "exit" ? loop.breaks : loop.cont).push(emit({ op: "jmp", to: -1 }));
          break;
        }
        case "lbl":
          labels.set(s.name, emit({ op: "nop" }));
          break;
        case "goto":
          gotos.push({ at: emit({ op: "jmp", to: -1 }), name: s.name });
          break;
        case "return":
          if (s.value) emit({ op: "eval", text: s.value });
          emit({ op: "ret" });
          break;
        case "stop":
        case "clrErr":
        case "passErr":
          emit({ op: s.k });
          break;
        case "io":
          emit({ op: "io", cmd: s.cmd, args: s.args });
          break;
      }
    }
  };
  gen(parseBlock(lines));
  for (const g of gotos) {
    const at = labels.get(g.name);
    if (at === undefined) throw syntax(`Label not found: ${g.name}`);
    (ops[g.at] as { to: number }).to = at;
  }
  return { ops, locals };
}

/** What a running program needs from the calculator. */
/** An entry's answer, what it defined, and what a program or function it called showed. */
type Ran = { output: Ast; outputText: string; definitions: string[]; display?: string[][] };
export type ProgramHost = {
  /** Evaluate one entry as the Calculator would; throws with the handheld's message on an error. */
  run(text: string): Promise<Ran>;
  /** Ask for a value (Request) or text (RequestStr); null when cancelled. */
  request?(prompt: string, text: boolean): Promise<string | null>;
  /** Show a message and wait for OK (Text). */
  message?(text: string): Promise<void>;
  /** Whether the entry that ran it has been stopped: no Try catches that. */
  stopped?(): boolean;
};

/**
 * errCode's number for an error, by the words Axiom says it in (each number read off a real CX II CAS for an
 * entry Axiom answers so), and 40, an argument error, for any other.
 */
const ERROR_CODES: [message: RegExp, code: number][] = [
  [/did not resolve/, 20],
  [/Wrong kind of input|must be a number/, 210],
  [/Sizes do not match/, 240],
  [/Dimension/, 230],
  [/Domain error|Invalid date/, 260],
  [/vectors of/, 300],
  [/needs an equation/, 320],
  [/Inconsistent units/, 345],
  [/name can't be used/, 620],
  [/isn't a real number/, 800],
  [/Singular matrix/, 890],
  [/Syntax/, 910],
  [/Too few arguments/, 930],
  [/Too many arguments/, 940],
];
export const errorCode = (message: string) => ERROR_CODES.find(([m]) => m.test(message))?.[1] ?? 40;

const MAX_STEPS = 200_000;
const MAX_MS = 60_000;

/**
 * Run a program's steps. Parameters and Local names are renamed for the
 * run (n becomes n_prgm_, and n_prgm1_ in one it calls), so the problem's own
 * variables are untouched; what the program stores in other names stays, as on
 * the handheld. A function (func) stores in no others, and gives back value,
 * the last line it worked out.
 */
export async function runProgram(
  prog: { ops: Op[]; locals: string[] },
  params: string[],
  args: string[],
  host: ProgramHost,
  { func = false, level = 0 } = {},
): Promise<{ display: string[][]; definitions: string[]; temps: string[]; value?: Ran }> {
  const local = new Map<string, string>();
  for (const n of [...params, ...prog.locals]) local.set(n.toLowerCase(), `${n.toLowerCase()}_prgm${level || ""}_`);
  /** errCode: the number of the last error Try caught, 0 before one and after ClrErr. */
  let code = 0;
  const rename = (text: string): string => {
    if (!local.size && !/errcode/i.test(text)) return text;
    const a = mapAst(parse(text), (x) =>
      x.k === "sym" && x.name === "errCode" ? { k: "num", v: String(code) } : x.k === "sym" && local.has(x.name) ? { ...x, name: local.get(x.name)! } : x.k === "call" && local.has(x.f) ? { ...x, f: local.get(x.f)! } : x,
    );
    return print(a);
  };
  const display: string[][] = [];
  const definitions: string[] = [];
  const temps = [...local.values()];
  const send = async (text: string) => {
    const r = await host.run(text);
    for (const d of r.definitions) if (!temps.some((t) => d.startsWith(`${t}:=`) || d.startsWith(`${t}(`) || d.startsWith(`${sourceVar(t)}:=`))) definitions.push(d);
    if (r.display) display.push(...r.display);
    return r;
  };
  const run = (text: string) => send(rename(text));
  /** A function's stores stay in it. */
  const own = (name: string | null) => {
    if (func && name !== null && !local.has(name.toLowerCase())) throw new ProgramError(`Error: ${STORES_OUTSIDE}`);
  };
  const truth = async (cond: string) => {
    const r = await run(cond);
    const v = r.output.k === "sym" ? r.output.name : r.outputText;
    if (v === "true") return true;
    if (v === "false") return false;
    throw new ProgramError("Error: A test did not resolve to TRUE or FALSE");
  };
  const number = async (text: string) => {
    const r = await run(text);
    const v = Number(r.outputText.replace(/ᴇ|E/, "e").replace(/−/g, "-"));
    if (!Number.isFinite(v)) throw new ProgramError("Error: Argument must be a number");
    return { v, text: r.outputText };
  };
  // A string keeps its quotes here; the history shows it as plain text.
  const shown = (r: { output: Ast; outputText: string }) => r.outputText;
  const plain = (r: { output: Ast; outputText: string }) => (r.output.k === "str" ? r.output.v : r.outputText);

  for (let i = 0; i < params.length; i++) {
    if (args[i] === undefined) throw new ProgramError("Error: Too few arguments");
    // The argument is the caller's: p(n+1) with a parameter n is the caller's n.
    await send(`${local.get(params[i]!.toLowerCase())}:=${args[i]}`);
  }
  if (args.length > params.length) throw new ProgramError("Error: Too many arguments");

  const forState = new Map<number, { to: number; step: number }>();
  const handlers: number[] = [];
  let error: string | null = null;
  let value: Ran | undefined;
  let pc = 0;
  let steps = 0;
  const start = Date.now();
  while (pc < prog.ops.length) {
    if (++steps > MAX_STEPS || Date.now() - start > MAX_MS) throw new ProgramError("Error: The program ran too long and was stopped");
    if (host.stopped?.()) throw new ProgramError("Error: Break");
    const o = prog.ops[pc]!;
    try {
      switch (o.op) {
        case "eval":
          if (func) own(storedName(parse(o.text)));
          value = await run(o.text);
          pc++;
          break;
        case "jf":
          pc = (await truth(o.cond)) ? pc + 1 : o.to;
          break;
        case "jmp":
          pc = o.to;
          break;
        case "forInit": {
          const from = await number(o.from);
          const to = (await number(o.to)).v;
          const step = o.step ? (await number(o.step)).v : 1;
          if (step === 0) throw new ProgramError("Error: Domain error");
          own(o.v);
          await run(`${o.v}:=${from.text}`);
          forState.set(o.id, { to, step });
          pc = (step > 0 ? from.v <= to : from.v >= to) ? pc + 1 : o.exit;
          break;
        }
        case "forNext": {
          const st = forState.get(o.id)!;
          const v = await number(`${o.v}+${st.step}`);
          await run(`${o.v}:=${v.text}`);
          pc = (st.step > 0 ? v.v <= st.to + 1e-12 : v.v >= st.to - 1e-12) ? o.body : pc + 1;
          break;
        }
        case "tryPush":
          handlers.push(o.handler);
          pc++;
          break;
        case "tryPop":
          handlers.pop();
          pc++;
          break;
        case "clrErr":
          error = null;
          code = 0;
          pc++;
          break;
        case "passErr":
          if (error) throw new ProgramError(error);
          pc++;
          break;
        case "ret":
        case "stop":
          pc = prog.ops.length;
          break;
        case "nop":
          pc++;
          break;
        case "io":
          await io(o.cmd, o.args);
          pc++;
          break;
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const handler = handlers.pop();
      if (handler === undefined) throw e instanceof ProgramError ? e : new ProgramError(message.startsWith("Error") ? message : `Error: ${message}`);
      error = message;
      code = errorCode(message);
      pc = handler;
    }
  }
  if (func && !value) throw new ProgramError(`Error: ${NO_VALUE}`);
  return { display, definitions, temps, value };

  async function io(cmd: Extract<Op, { op: "io" }>["cmd"], args: string[]) {
    switch (cmd) {
      case "Disp":
      case "DispAt": {
        const parts: string[] = [];
        for (const a of cmd === "DispAt" ? args.slice(1) : args) parts.push(shown(await run(a)));
        display.push(parts);
        return;
      }
      case "Text": {
        const parts: string[] = [];
        for (const a of args) parts.push(plain(await run(a)));
        if (host.message) await host.message(parts.join(" "));
        else display.push(parts.map((t) => JSON.stringify(t)));
        return;
      }
      case "Wait": {
        const s = (await number(args[0] ?? "0")).v;
        await new Promise((res) => setTimeout(res, Math.max(0, Math.min(s, 100)) * 1000));
        return;
      }
      case "Hub":
        throw new ProgramError("Error: No hub or sensor is connected");
      case "Refresh":
        return;
      case "Request":
      case "RequestStr": {
        if (args.length < 2) throw new ProgramError("Error: Argument error");
        const prompt = plain(await run(args[0]!));
        if (!host.request) throw new ProgramError("Error: The program asks for input, which isn't possible here");
        const answer = await host.request(prompt, cmd === "RequestStr");
        if (answer === null) throw new ProgramError("Error: Break");
        const value = cmd === "RequestStr" ? `"${answer.replace(/"/g, "")}"` : answer;
        await run(`${args[1]}:=${value}`);
        return;
      }
    }
  }
}
