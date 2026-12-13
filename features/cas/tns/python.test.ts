// SPDX-License-Identifier: GPL-3.0-or-later
/** Python pages in .tns files: the program entries (.py and the editor's .pyt) and their names. */
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../engine/evaluate";
import type { CasDocument, Page } from "../state/document";
import { decodeTns } from "./decode";
import { exportTns, pythonFileNames } from "./export";
import { pythonSource, textHash } from "./import";

const enc = new TextEncoder();
const files = (entries: Record<string, string>) => new Map(Object.entries(entries).map(([k, v]) => [k, enc.encode(v)]));
const py = (id: number, file: string, source: string, problem = 1): Page => ({ kind: "python", id, problem, file, source });

describe("a Python editor's text on import", () => {
  it("reads a program that was never stored from its .pyt", () => {
    expect(pythonSource("math1.py", files({ "math1.pyt": "from math import *\nprint(sqrt(2))" }))).toBe("from math import *\nprint(sqrt(2))");
  });

  it("prefers the editor's .pyt over the program as last stored", () => {
    expect(pythonSource("a.py", files({ "a.py": "print(1)", "a.pyt": "y=1\nprint(1)" }))).toBe("y=1\nprint(1)");
  });

  it("reads a stored program from its .py, and a missing one as empty", () => {
    expect(pythonSource("a.py", files({ "a.py": "print(1)\r\nprint(2)" }))).toBe("print(1)\nprint(2)");
    expect(pythonSource("b.py", files({ "a.py": "print(1)" }))).toBe("");
  });
});

describe("Python file names on export", () => {
  it("keeps good names and mends the rest", () => {
    const pages = [py(1, "my_prog2.py", ""), py(2, "_x.py", ""), py(3, "2 bad name.py", ""), py(4, "café.py", ""), py(5, ".py", "")];
    expect([...pythonFileNames(pages).values()]).toEqual(["my_prog2.py", "_x.py", "py2_bad_name.py", "caf.py", "program.py"]);
  });

  it("numbers a name used twice, in any problem and any case", () => {
    const pages = [py(1, "program.py", ""), py(2, "program.py", ""), py(3, "Program.py", "", 2), py(4, "program2.py", "")];
    expect([...pythonFileNames(pages).values()]).toEqual(["program.py", "program2.py", "Program3.py", "program22.py"]);
  });

  it("writes every page's program, even when two shared a name", () => {
    const doc: CasDocument = {
      title: "t",
      active: 0,
      pages: [py(1, "program.py", "print('first')\n"), py(2, "program.py", "print('second')\n"), py(3, "program.py", "print('two')\n", 2)],
    };
    const back = decodeTns(exportTns(doc, DEFAULT_SETTINGS).bytes);
    const named = (n: number) => [...back.xml.get(`Problem${n}.xml`)!.matchAll(/<py:name>([^<]*)<\/py:name>/g)].map((m) => m[1]!);
    expect(named(1)).toEqual(["program.py", "program2.py"]);
    expect(named(2)).toEqual(["program3.py"]);
    expect([...named(1), ...named(2)].map((f) => pythonSource(f, back.files))).toEqual(["print('first')\n", "print('second')\n", "print('two')\n"]);
  });

  it("round-trips the code exactly: tabs, unicode and long programs", () => {
    const long = ["total = 0", ...Array.from({ length: 300 }, (_, i) => `total = total + ${i}  # step ${i}`), "print(total)"].join("\n");
    const sources = ["def g(n):\n\tfor k in range(n):\n\t\tprint(k)\n", '# café π ≤ θ\ns = "héllo wörld π"\nprint(s)', long];
    const doc: CasDocument = { title: "t", active: 0, pages: sources.map((s, i) => py(i + 1, `p${i}.py`, s)) };
    const back = decodeTns(exportTns(doc, DEFAULT_SETTINGS).bytes);
    expect(sources.map((_, i) => pythonSource(`p${i}.py`, back.files))).toEqual(sources);
  });
});

describe("a program whose editor text was never stored", () => {
  const b64 = (t: string) => btoa(String.fromCharCode(...enc.encode(t)));
  const stored = "print(1)\n";
  const editing = "x = 2\nprint(x)\n";
  const doc = (source: string): CasDocument => ({
    title: "t",
    active: 0,
    pages: [{ kind: "python", id: 1, problem: 1, file: "a.py", source, tns: { file: "a.py", dirf: "-10000000", hash: textHash(editing) } }],
    tnsFiles: { "a.py": b64(stored), "a.pyt": b64(editing) },
  });
  const dirf = (xml: string) => /<py:dirf>([^<]*)<\/py:dirf>/.exec(xml)?.[1];

  it("goes back as the file had it while unedited: its .py, its .pyt and its dirf", () => {
    const back = decodeTns(exportTns(doc(editing), DEFAULT_SETTINGS).bytes);
    expect(new TextDecoder().decode(back.files.get("a.py"))).toBe(stored);
    expect(new TextDecoder().decode(back.files.get("a.pyt"))).toBe(editing);
    expect(dirf(back.xml.get("Problem1.xml")!)).toBe("-10000000");
  });

  it("is written as stored once edited here, with no .pyt left to show the old text", () => {
    const back = decodeTns(exportTns(doc("print(3)\n"), DEFAULT_SETTINGS).bytes);
    expect(new TextDecoder().decode(back.files.get("a.py"))).toBe("print(3)\n");
    expect(back.files.has("a.pyt")).toBe(false);
    expect(dirf(back.xml.get("Problem1.xml")!)).toBe("0");
  });
});
