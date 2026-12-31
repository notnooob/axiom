// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { print } from "../math/print";
import { compileFunc, compileProgram, definedSources, definitionText, encodeSource, errorCode, parseBlock, readDefinition, readLibraryLine, runProgram, sourceText, splitLines } from "./program";

describe("lines and blocks", () => {
  it("split at : but not :=, quotes or brackets", () => {
    expect(splitLines('a:=1:Disp "x:y",f(1,2):b:=a')).toEqual(["a:=1", 'Disp "x:y",f(1,2)', "b:=a"]);
  });
  it("end a comment at its line's end, colons and all, in text of several lines", () => {
    // As a library from a real CX II CAS keeps it: ©gcd(a,b): u,v is one comment.
    expect(splitLines("©gcd(a,b): u,v\nLocal a\n  a:=1")).toEqual(["Local a", "a:=1"]);
    // Typed on one line, a colon still ends it.
    expect(splitLines("©note:Return 1")).toEqual(["Return 1"]);
    expect(splitLines("©gcd(a,b): u,v\n  a:=1", true)).toEqual(["©gcd(a,b): u,v", "  a:=1"]);
  });
  it("read an angle's seconds as part of it, not as the start of a string", () => {
    expect(splitLines('Disp 30°15\'20":Disp "a:b"')).toEqual(["Disp 30°15'20″", 'Disp "a:b"']);
    expect(readDefinition('Define p()=Prgm:Disp 30°15\'20":EndPrgm')).toBeTruthy();
    // In a string, all of it is the string's.
    expect(splitLines("Disp \"1°2'3\":a:=1")).toEqual(["Disp \"1°2'3\"", "a:=1"]);
  });
  it("read If…ElseIf…Else, For and a one-line If", () => {
    const b = parseBlock(splitLines("If x>1 Then:a:=1:ElseIf x=1 Then:a:=2:Else:a:=3:EndIf:For k,1,3:If k=2:Cycle:EndFor"));
    expect(b[0]).toMatchObject({ k: "if", branches: [{ cond: "x>1" }, { cond: "x=1" }], otherwise: [{ k: "expr", text: "a:=3" }] });
    expect(b[1]).toMatchObject({ k: "for", v: "k", from: "1", to: "3", body: [{ k: "if", branches: [{ body: [{ k: "cycle" }] }] }] });
  });
  it("needs its End", () => {
    expect(() => readDefinition("Define f(x)=Func:x+1")).toThrow("Missing EndFunc");
    expect(() => parseBlock(splitLines("While x<3:x:=x+1"))).toThrow("Missing End");
  });
});

describe("Define", () => {
  it("reads and writes back a definition", () => {
    const d = readDefinition("Define LibPub sq(x)=Func:Return x^2:EndFunc")!;
    expect(d).toMatchObject({ access: "LibPub", name: "sq", params: ["x"], kind: "Func", lines: ["Return x^2"] });
    expect(definitionText(d)).toBe("Define LibPub sq(x)=Func:Return x^2:EndFunc");
  });
  it("lists the problem's sources, without the deleted ones", () => {
    const src = (t: string) => `src_${readDefinition(t)!.name}_:="${encodeSource(t)}"`;
    const defs = [src("Define a()=Prgm:Disp 1:EndPrgm"), src("Define b(x)=Func:x:EndFunc"), "purge(src_a_)"];
    expect([...definedSources(defs).keys()]).toEqual(["b"]);
  });
  it("keeps a block's comments and indents in its source, on one line as Recall Definition writes it", () => {
    const typed = "Define LibPub roots(a,b,c)=\nFunc\n©roots of a*x^2+b*x+c\nLocal k\n  k:=b^2-4*a*c\n\nReturn k\nEndFunc";
    const kept = sourceText(readDefinition(typed)!, typed);
    expect(kept).toBe("Define LibPub roots(a,b,c)=Func:©roots of a*x^2+b*x+c:Local k:  k:=b^2-4*a*c:Return k:EndFunc");
    expect(readDefinition(kept)!.lines).toEqual(readDefinition(typed)!.lines);
    const one = "Define f(x)=Func:©twice x:Return 2*x:EndFunc";
    expect(sourceText(readDefinition(one)!, one)).toBe(one);
  });
  it("keeps the text as typed when one line would read differently", () => {
    const typed = "Define g(a,b)=Func\n©gcd(a,b): u,v\nIf a=0:Return b\nReturn a\nEndFunc";
    expect(sourceText(readDefinition(typed)!, typed)).toBe(typed);
  });
});

describe("functions compile to Giac", () => {
  const tr = (a: Parameters<Parameters<typeof compileFunc>[1]>[0]) => print(a);
  it("If, ElseIf and equality", () => {
    expect(compileFunc(splitLines("If x=1 Then:Return 1:Else:Return 0:EndIf"), tr)).toBe("{if ((x)==(1)) {return(1);} else {return(0);};}");
  });
  it("Local, For and While", () => {
    expect(compileFunc(splitLines("Local t,k:t:=0:For k,1,n,2:t:=t+k:EndFor:While t>9:t:=t-1:EndWhile:t"), tr)).toBe(
      "{local t,k; t:=0; for k from 1 to n step 2 do t:=t+k; od; while (t>9) {t:=t-1;}; t;}",
    );
  });
  it("leaves a Disp out, and refuses what would ask, wait or change the problem's variables", () => {
    expect(compileFunc(splitLines("Disp x:Return x"), tr)).toBe("{return(x);}");
    for (const line of ['Text "a"', 'Request "a",x', "Wait 1", "Stop", "DelVar x", "ClearAZ", "Lock x", "SortA l", "CopyVar x,y", "LU m,l,u,p", "OneVar {1,2}", 'DrawText 1,1,"a"'])
      expect(() => compileFunc([line, "Return x"], tr), line).toThrow("Invalid in a Func");
    expect(() => compileFunc(splitLines("Try:x:Else:2:EndTry"), tr)).toThrow("Invalid in a Func");
    expect(() => compileFunc(["Disp"], tr)).toThrow("Argument error");
    expect(() => compileFunc(["Return x→a"], tr)).toThrow("Syntax");
  });
  it("makes a store outside its parameters and Locals an error once it's reached", () => {
    const outside = 'error("A function can only store in its parameters and Local variables");';
    expect(compileFunc(splitLines("If x>5:x→a:Return x"), tr, ["x"])).toBe(`{if (x>5) {${outside}}; return(x);}`);
    for (const line of ["a:=1", "5→l[1]", "g(t):=t^2", "Define g(t)=t^2"]) expect(compileFunc([line], tr, ["x"]), line).toBe(`{${outside}}`);
    expect(compileFunc(splitLines("For k,1,3:x:EndFor"), tr, ["x"])).toBe(`{${outside}}`);
    expect(compileFunc(splitLines("Local a:x→a:x+1→x"), tr, ["x"])).toBe("{local a; x→a; x+1→x;}");
  });
});

describe("programs run step by step", () => {
  // A toy calculator: numbers and assignments to single letters, tests with < and =.
  const fake = () => {
    const vars = new Map<string, number>();
    const value = (t: string): number => {
      const s = t.trim();
      for (const op of ["+", "-", "*"]) {
        const i = s.lastIndexOf(op);
        if (i > 0) {
          const [a, b] = [value(s.slice(0, i)), value(s.slice(i + 1))];
          return op === "+" ? a + b : op === "-" ? a - b : a * b;
        }
      }
      return /^[\d.]+$/.test(s) ? Number(s) : (vars.get(s) ?? NaN);
    };
    return {
      vars,
      run: async (text: string) => {
        const set = /^(\w+):=(.+)$/.exec(text);
        if (set) vars.set(set[1]!, value(set[2]!));
        const cmp = /^(.+)(<|=|>)(.+)$/.exec(text);
        const out = set ? String(vars.get(set[1]!)) : cmp && !set ? String(cmp[2] === "<" ? value(cmp[1]!) < value(cmp[3]!) : cmp[2] === ">" ? value(cmp[1]!) > value(cmp[3]!) : value(cmp[1]!) === value(cmp[3]!)) : String(value(text));
        return { output: out === "true" || out === "false" ? { k: "sym" as const, name: out } : { k: "num" as const, v: out }, outputText: out, definitions: [] };
      },
    };
  };
  it("For, Disp, Goto and Exit", async () => {
    const host = fake();
    const prog = compileProgram(splitLines("Local i:For i,1,3:Disp i*i:EndFor:i:=0:Lbl a:i:=i+1:If i<4:Goto a:Disp i:Loop:i:=i+1:If i>6:Exit:EndLoop:Disp i"));
    const r = await runProgram(prog, [], [], host);
    expect(r.display).toEqual([["1"], ["4"], ["9"], ["4"], ["7"]]);
    expect(r.temps).toEqual(["i_prgm_"]);
  });
  it("ends once its entry is stopped, whatever its Try would catch", async () => {
    let n = 0;
    const host = { ...fake(), stopped: () => ++n > 20 };
    await expect(runProgram(compileProgram(splitLines("Lbl a:Try:boom:Else:ClrErr:EndTry:Goto a")), [], [], host)).rejects.toThrow("Error: Break");
  });

  it("Try catches an error", async () => {
    const host = fake();
    const run = host.run;
    host.run = async (t: string) => {
      if (t === "boom") throw new Error("Error: Domain error");
      return run(t);
    };
    const r = await runProgram(compileProgram(splitLines("Try:boom:Disp 1:Else:Disp 2:EndTry")), [], [], host);
    expect(r.display).toEqual([["2"]]);
  });

  it("errCode is the number of the error Try caught, and 0 before one and after ClrErr", async () => {
    const host = fake();
    const run = host.run;
    host.run = async (t: string) => {
      if (t === "boom") throw new Error("Error: Sizes do not match");
      return run(t);
    };
    const r = await runProgram(compileProgram(splitLines("Disp errCode:Try:boom:Else:Disp errCode:ClrErr:EndTry:Disp errcode")), [], [], host);
    expect(r.display).toEqual([["0"], ["240"], ["0"]]);
    expect(["Error: Too few arguments", "Error: A test did not resolve to TRUE or FALSE", "Error: anything else"].map(errorCode)).toEqual([930, 20, 40]);
  });
});

describe("a one-line library function (Define LibPub area(r)=…)", () => {
  it("is a Func returning the expression, with its access", () => {
    expect(readLibraryLine("Define LibPub area(r)=π*r^2")).toEqual({ access: "LibPub", name: "area", params: ["r"], kind: "Func", lines: ["Return π*r^2"] });
    expect(readLibraryLine("Define libpriv Half(X)=X/2")).toMatchObject({ access: "LibPriv", name: "half", params: ["x"] });
  });

  it("leaves ordinary Defines and blocks to the usual paths", () => {
    expect(readLibraryLine("Define f(x)=x^2")).toBeNull();
    expect(readLibraryLine("Define LibPub f(x)=Func\nReturn x\nEndFunc")).toBeNull();
  });

  it("is found again from its source, so its access reaches the file", () => {
    const defs = [`src_area_:="${encodeSource("Define LibPub area(r)=π*r^2")}"`];
    expect(definedSources(defs).get("area")).toMatchObject({ access: "LibPub", kind: "Func", source: "Define LibPub area(r)=π*r^2" });
  });
});
