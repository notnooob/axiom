// SPDX-License-Identifier: GPL-3.0-or-later
/** What's refused as it's typed, on the entries a real CX II CAS refuses; the engine still works them out for a document saved with one. */
import { describe, expect, it } from "vitest";
import { typedRefusal } from "./eval-typed";
import { evaluate, DEFAULT_SETTINGS } from "./evaluate";

const said = (text: string) => typedRefusal(text, { Σ: [1], seq: [1], solve: [1], limit: [1] });
const ITEM = "Error: An item of a list or matrix can't be the condition after |. Store it in a variable first";
const SYNTAX = "Error: Syntax";
const NAME = "Error: That name can't be used";
const VARIABLE = "Error: Expected a variable name";
const CONDITION = "Error: Invalid constraint";

describe("an entry as it's typed", () => {
  it.each([
    ["x|l[1]", ITEM],
    ["x|m[1,1]", ITEM],
    ["x+y|l[1] and l[2]", ITEM],
    ["(x|l[1])+1→a", ITEM],
    ["x|x=l[1]", null],
    ["x+l[1]|x=2", null],
    ["x|w", null],
    ["Define g(x)=x|l[1]", null],
    ["x|5", CONDITION],
    ["x|{1,2}", CONDITION],
    ["x|5=5", CONDITION],
    ["x|g(2)", CONDITION],
    ["Σ(i,i,1,3)", VARIABLE],
    ["1+sum(seq(i^2,i,1,3))", VARIABLE],
    ["seq(k*i,k,1,3)", null],
    ["Σ(x^2,2,1,3)", VARIABLE],
    ["limit(x^2,2,2)", VARIABLE],
    ["limit(x^2,x,2)", null],
    ["DelVar i", VARIABLE],
    ["5→i", NAME],
    ["i:=5", NAME],
    ["Define i(x)=x", NAME],
    ["Define g(i)=i+1", NAME],
    ["Define g(n)=Σ(i,i,1,n)", null],
    ["Define g(n)=Func:Local i,s:0→s:Return s:EndFunc", NAME],
    ["Define g(n)=Prgm:Local i:5→i:EndPrgm", NAME],
    ["Define g(n)=Func:Local s:5→i:Return s:EndFunc", NAME],
    ["Define g(n)=Func:Local xi:3→xi:Return xi:EndFunc", null],
    ["Define g(n)=Func:Local sin:Return 1:EndFunc", NAME],
    ["Define g(n)=Prgm:Local s,abs:EndPrgm", NAME],
    ["Define g(sin)=1", NAME],
    ["5→sin", NAME],
    ["Mean:=5", NAME],
    ["5→d", null],
    ["Define g(n)=Func:Local d:n→d:Return d:EndFunc", null],
    // Taken as it's defined; the handheld refuses the call.
    ["Define g(n)=Func:Local s:0→s:For i,1,n:s+1→s:EndFor:Return s:EndFunc", null],
    ["x|", null],
    // A store is the whole entry or the whole line; a program with one inside something else doesn't open on the handheld.
    ["2→b", null],
    ["l[1]:=2", null],
    ["1→a:b:=2:a+b", null],
    ["a:=b:=2", SYNTAX],
    ["1+(2→b)", SYNTAX],
    ["2→b|x=1", SYNTAX],
    ["Define g(x)=sin(x→b)", SYNTAX],
    ["Define g()=Prgm:Disp x→b:EndPrgm", SYNTAX],
    ["Define g()=Prgm:Return b:=2:EndPrgm", SYNTAX],
    ["Define g()=Prgm:a:=b:=2:EndPrgm", SYNTAX],
    ['Define g(x)=Prgm:If x>0:x→b:Disp "→ :=":Define h(x)=x^2:EndPrgm', null],
  ])("%s: %s", (text, want) => expect(said(text)).toBe(want));

  it("is refused before the engine is asked, and only there", async () => {
    const sent: string[] = [];
    const giac = async (c: string) => (sent.push(c), "0");
    expect(await evaluate("x|l[1]", giac, { settings: DEFAULT_SETTINGS, typed: true })).toEqual({ ok: false, error: ITEM });
    expect(sent).toEqual([]);
    await evaluate("x|l[1]", giac, { settings: DEFAULT_SETTINGS });
    expect(sent.length).toBeGreaterThan(0);
  });
});
