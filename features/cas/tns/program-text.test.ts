// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A program's text in the handheld's form (program-text.ts) and the Program
 * Editor card export.ts writes with it. The programs are our own; the form
 * they're written in is the one the handheld writes after storing them
 * (checked on a real CX II CAS).
 */
import { describe, expect, it } from "vitest";
import { axiomLine, tiLine, tiText, tiTree } from "./program-text";
import { exportTns } from "./export";
import { decodeTns } from "./decode";
import { fromTiChars } from "./ti-text";
import { DEFAULT_SETTINGS } from "../engine/evaluate";
import type { CasDocument } from "../state/document";

const ti = (line: string) => fromTiChars(tiText(tiLine(line)));
const back = (line: string) => axiomLine(fromTiChars(tiText(tiLine(line))));

/** The text of each line node of a Program Editor's block (what import.ts reads as a node's textContent). */
function editorLines(tree: string): string[] {
  const inner = tree.slice(tree.search(/<node name="0(?:func|prgm)"[^>]*>/));
  const lines: string[] = [];
  let depth = 0;
  let cur = "";
  for (const m of inner.matchAll(/<(\/?)(node|leaf)\b[^>]*?(\/?)>|([^<]+)/g)) {
    if (m[4] !== undefined) {
      if (depth >= 2) cur += m[4];
      continue;
    }
    if (m[2] !== "node" || m[3]) continue;
    if (m[1]) {
      depth--;
      if (depth === 1) {
        lines.push(cur);
        cur = "";
      }
      if (depth === 0) break;
    } else depth++;
  }
  const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  return lines.map(unesc);
}

const ROOTS = [
  "Define LibPub roots(a,b,c)=",
  "Func",
  "©roots of a*x^2+b*x+c",
  "Local k",
  "  k:=b^2-4*a*c",
  "  Return {(-b+√(k))/(2*a),(-b-√(k))/(2*a)}",
  "EndFunc",
].join("\n");

const TALLY = [
  "Define tally(n)=",
  "Prgm",
  "©squares added up: then sorted",
  "Local i,s",
  "0→s",
  "For i,1,n",
  "  s+i^2→s",
  "EndFor",
  "If s>10 Then",
  '  Disp "big: ",s/2',
  "Else",
  '  Disp "small",-s',
  "EndIf",
  "For i,3,1,-1",
  "  Disp i",
  "EndFor",
  "EndPrgm",
].join("\n");

describe("a program's text in the handheld's form", () => {
  it("writes each power, fraction and negation as the handheld stores them", () => {
    expect(ti("  k:=b^2-4*a*c")).toBe("  k:=b^(2)-4*a*c");
    expect(ti("Return {(-b+√(k))/(2*a),(-b-√(k))/(2*a)}")).toBe("Return {((−b+√(k))/(2*a)),((−b-√(k))/(2*a))}");
    expect(ti("m:=(a+b)^(c+1)+a^-1+(-a)^2-a^2+2^a^2")).toBe("m:=(a+b)^(c+1)+a^(−1)+(−a)^(2)-a^(2)+2^(a^(2))");
    expect(ti("m:=a/b/c+1/2*a+a/2")).toBe("m:=((((a)/(b)))/(c))+((1)/(2))*a+((a)/(2))");
    expect(ti("m:=log(a)+log(a,2)+sin(a)^2+a*-1")).toBe("m:=log(a,10)+log(a,2)+(sin(a))^(2)+a*−1");
    expect(ti("y:=ℯ^x+d(x^2,x)+Σ(i^2,i,1,3)")).toBe("y:=ℯ^(x)+d(x^(2),x)+∑(i^(2),i,1,3)");
    // Every product with its sign, as the handheld stores 2a typed on it.
    expect(ti("Return 2x^2+3(x-1)")).toBe("Return 2*x^(2)+3*(x-1)");
    expect(ti("m:=2a+(a)b")).toBe("m:=2*a+a*b");
    expect(ti("z:=(1+2𝑖)^2")).toBe("z:=(1+2*𝑖)^(2)");
    expect(ti("f2(x):=x1")).toBe("f2(x):=x1");
  });

  it("keeps keywords, indents, strings and statements on one line as typed", () => {
    expect(ti("For i,3,1,-1")).toBe("For i,3,1,−1");
    expect(ti("If a≠0 and b≥-1 Then")).toBe("If a≠0 and b≥−1 Then");
    expect(ti('  Disp "big: ",s/2')).toBe('  Disp "big: ",((s)/(2))');
    expect(ti('Disp "x^2/2-1",-x')).toBe('Disp "x^2/2-1",−x');
    expect(ti('Disp "r="&string(a/b)')).toBe('Disp "r="&string(((a)/(b)))');
    expect(ti("If s>10:Return s^2")).toBe("If s>10:Return s^(2)");
    expect(ti("Local k,m")).toBe("Local k,m");
    expect(ti("Define LibPub area(r)=π*r^2")).toBe("Define LibPub area(r)=π*r^(2)");
  });

  it("lays a comment's maths out as the handheld does, its minus signs as typed", () => {
    expect(ti("©roots of a*x^2+b*x+c")).toBe("©roots of a*x^(2)+b*x+c");
    expect(ti("©x^2/2-3 -a")).toBe("©((x^(2))/(2))-3 -a");
    expect(ti("©1/(2a)")).toBe("©((1)/(2a))");
    expect(ti("  ©a note: no maths")).toBe("  ©a note: no maths");
    expect(ti("Return x ©x^2 here")).toBe("Return x ©x^(2) here");
  });

  it("reads the handheld's form back as the text it was written from", () => {
    for (const line of [...ROOTS.split("\n").slice(2, -1), ...TALLY.split("\n").slice(2, -1)]) expect(back(line)).toBe(line);
    for (const line of ["m:=a/b/c+1/2*a+a/2+(a+b)/(2*a)", "Return 2*x^2+3*(x-1)", "y:=ℯ^x+log(x)", 'Disp "r="&string(a/b)', "©x^2/2-3 -a", "m:=a*-1+b"]) expect(back(line)).toBe(line);
    // Written again by Axiom's printer, its brackets as the handheld writes them.
    expect(back("m:=sin(a)^2")).toBe("m:=(sin(a))^2");
    expect(back("Return 2x^2+3(x-1)")).toBe("Return 2*x^2+3*(x-1)");
    // What the handheld writes for maths typed on it: its templates' brackets go where they aren't needed.
    expect(axiomLine("Return {((−b+√(k))/(2*a)),((−b-√(k))/(2*a))}")).toBe("Return {(-b+√(k))/(2*a),(-b-√(k))/(2*a)}");
    expect(axiomLine("b-a*int(((b[3])/(a[3])))→a")).toBe("b-a*int(b[3]/a[3])→a");
  });

  it("writes an editor line with its templates as nodes, a string and a comment as nodes of their own", () => {
    const line = tiTree(tiLine('  Disp "s: ",s/2 ©x^2'));
    expect(line).toBe(
      '<node name="0el" id0="0"><leaf name="0text" np="1" id0="0" pp0="7">  Disp </leaf>' +
        '<node name="0mline" id0="0">"<node name="0el" id0="0"><leaf name="0text" np="1" id0="0" pp0="3">s: </leaf></node>"</node>' +
        '<leaf name="0text" np="1" id0="0" pp0="1">,</leaf>' +
        '<node name="0fraction" id0="0">((<node name="0el" id0="0"><leaf name="0text" np="1" id0="0" pp0="1">s</leaf></node>)/(<node name="0el" id0="0"><leaf name="0text" np="1" id0="0" pp0="1">2</leaf></node>))</node>' +
        '<leaf name="0text" np="1" id0="0" pp0="1"> </leaf><leaf name="0text">©</leaf>' +
        '<node name="0el" flags="0" id0="0"><leaf name="0text" np="1" id0="0" pp0="1">x</leaf><node name="0power" id0="0">^(<node name="0el" id0="0"><leaf name="0text" np="1" id0="0" pp0="1">2</leaf></node>)</node><leaf name="0text" np="1" id0="0" pp0="0"/></node>' +
        '<leaf name="0text" hide="1" np="1" id0="0" pp0="0"/></node>',
    );
  });
});

describe("a Program Editor page in a .tns", () => {
  const card = (source: string) => {
    const doc: CasDocument = { title: "t", active: 0, pages: [{ kind: "program", id: 1, problem: 1, name: "p", source, stored: source }] };
    const p1 = decodeTns(exportTns(doc, DEFAULT_SETTINGS).bytes).xml.get("Problem1.xml")!;
    const raw = /<pe:laststoredexpr>([\s\S]*?)<\/pe:laststoredexpr>/.exec(p1)![1]!;
    const last = raw.replace(/&#13;/g, "\r").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    const tree = /<pe:editor>([\s\S]*?)<\/pe:editor>/.exec(p1)![1]!.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    return { last: fromTiChars(last), tree };
  };

  it("writes the text as last stored in the handheld's form, so the handheld keeps the program's name", () => {
    expect(card(ROOTS).last).toBe(
      "Define LibPub roots(a,b,c)=\nFunc\r:©roots of a*x^(2)+b*x+c\r:Local k\r:  k:=b^(2)-4*a*c\r:  Return {((−b+√(k))/(2*a)),((−b-√(k))/(2*a))}\r:EndFunc",
    );
    expect(card(TALLY).last).toBe(
      "Define tally(n)=\nPrgm\r:©squares added up: then sorted\r:Local i,s\r:0→s\r:For i,1,n\r:  s+i^(2)→s\r:EndFor\r:If s>10 Then\r:" +
        '  Disp "big: ",((s)/(2))\r:Else\r:  Disp "small",−s\r:EndIf\r:For i,3,1,−1\r:  Disp i\r:EndFor\r:EndPrgm',
    );
  });

  it("writes the editor's lines with templates, and reads them back as they were typed", () => {
    for (const source of [ROOTS, TALLY]) {
      const { tree } = card(source);
      expect(tree).toContain('<node name="0power" id0="0">^(');
      const lines = editorLines(tree).map((l) => axiomLine(fromTiChars(l)));
      expect(lines).toEqual(source.split("\n").slice(2, -1));
    }
    expect(card(ROOTS).tree).toContain('<node name="0fraction" id0="0">((<node name="0el" id0="0"><leaf name="0text" np="1" id0="0" pp0="3">−b+</leaf><node name="0sqrt" id0="0">√(');
    expect(card(TALLY).tree).toContain('<node name="0mline" id0="0">"<node name="0el" id0="0"><leaf name="0text" np="1" id0="0" pp0="5">big: </leaf></node>"</node>');
  });
});
