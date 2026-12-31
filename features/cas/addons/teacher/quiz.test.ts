// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { angleOf, CODE, encodeReport, fingerprint, hasAngles, isMathsAnswer, LINK, migrateQuiz, optionText, quizLink, readQuizLink, readReport, type Item, type Quiz } from "./quiz";

const quiz: Quiz = {
  title: "Quadratics",
  live: true,
  limit: 20,
  lock: true,
  items: [
    { id: 1, kind: "answer", q: "Solve x² − 5x + 6 = 0.", a: "2,3", working: true },
    { id: 2, kind: "choice", q: "Which is a root?", options: ["1", "2", "4"], correct: 1 },
    { id: 3, kind: "bool", q: "3 is a root.", correct: 1 },
    { id: 4, kind: "work", q: "Show your working." },
  ],
};

describe("a quiz link", () => {
  it("reads back what was sent", () => {
    expect(readQuizLink(quizLink(quiz))).toEqual({ ...quiz, live: undefined });
  });

  it("is shorter than the quiz as JSON", () => {
    expect(quizLink(quiz).length).toBeLessThan(JSON.stringify(quiz).length);
  });

  it("is refused when damaged", () => {
    expect(readQuizLink(LINK + "not-base64")).toBeNull();
    expect(readQuizLink("#L=whatever")).toBeNull();
  });
});

describe("the fingerprint", () => {
  it("stays the same for the same questions and changes with them", () => {
    expect(fingerprint(quiz)).toBe(fingerprint({ ...quiz }));
    expect(fingerprint(quiz)).not.toBe(fingerprint({ ...quiz, items: [{ ...quiz.items[0]!, q: "Other" }] }));
  });

  it("ignores the settings, so a time limit can change after sending", () => {
    expect(fingerprint({ ...quiz, limit: undefined, lock: false, live: false })).toBe(fingerprint(quiz));
  });
});

describe("an answer code", () => {
  it("reads back the answers and the working", () => {
    const report = {
      fp: fingerprint(quiz),
      name: "Sam",
      answers: [
        { id: 1, v: "x=2 or x=3", work: [{ i: "solve(x^2-5x+6=0,x)", o: "x=2 or x=3" }, { i: "1.2 Lists", o: "A (x): 1, 2, 3", p: true as const }] },
        { id: 2, v: "1" },
        { id: 4, v: "3", work: [{ i: "2+1", o: "3" }] },
      ],
    };
    const back = readReport(encodeReport(report));
    expect(back).toEqual(report);
    expect(encodeReport(report).startsWith(CODE)).toBe(true);
  });

  it("is refused when damaged", () => {
    expect(readReport("A1.hello")).toBeNull();
    expect(readReport("nope")).toBeNull();
  });
});

describe("an old quiz", () => {
  it("becomes answer questions", () => {
    const old = migrateQuiz({ title: "Old", items: [{ id: 1, q: "2+2", a: "4" }] });
    expect(old.items[0]).toMatchObject({ id: 1, kind: "answer", q: "2+2", a: "4" });
  });
});

describe("a question's angles", () => {
  const ask = (q: string, a: string, unit?: "rad" | "deg"): Item => ({ id: 1, kind: "answer", q, a, ...(unit ? { unit } : {}) });

  it("are in what the teacher chose, or what the question says itself", () => {
    expect(angleOf(ask("Find sin(30°).", "1/2", "rad"))).toBe("rad");
    for (const [q, a] of [["Solve sin(x)=1/2 for 0°<x<90°.", "30"], ["Find the angle in degrees.", "30"], ["tan(x)=1", "45°"]]) expect(angleOf(ask(q!, a!)), q).toBe("deg");
    for (const [q, a] of [["Find sin(π/6).", "1/2"], ["Evaluate cos(2pi/3).", "-1/2"], ["Give x in radians: sin(x)=1.", "π/2"]]) expect(angleOf(ask(q!, a!)), q).toBe("rad");
    for (const [q, a] of [["Find sin(30).", "1/2"], ["Convert 30° to radians.", "π/6"], ["Find the area.", "9π"]]) expect(angleOf(ask(q!, a!)), q).toBeUndefined();
  });

  it("are asked about only where there are some", () => {
    for (const q of ["Find sin(30).", "Simplify 2sin x cos x", "Find arctan(1).", "Find sec(60)", "Find the angle ABC."]) expect(hasAngles(ask(q, "1")), q).toBe(true);
    for (const q of ["Solve using the formula.", "It takes 5 sec. How far?", "A single ticket costs $4."]) expect(hasAngles(ask(q, "1")), q).toBe(false);
  });

  it("travel in the link, and change the quiz's fingerprint once they're chosen", () => {
    const chosen: Quiz = { title: "Trig", items: [ask("Find sin(30).", "1/2", "deg")] };
    expect(readQuizLink(quizLink(chosen))).toEqual(chosen);
    expect(migrateQuiz(chosen).items).toEqual(chosen.items);
    expect(fingerprint(chosen)).not.toBe(fingerprint({ ...chosen, items: [ask("Find sin(30).", "1/2")] }));
  });
});

// Made by Axiom 0.5.0, before a question had a unit: links and codes already sent.
describe("what's already been sent", () => {
  const LINK_050 = "#Q=izYEmZOZrqRjAITRQK4RxIUKxZl5GsYGmnogGSVDfaBZuoY6hrE60UY6QD3J-cUKmcUKqWWpeRAVYANiY2MB";
  const CODE_050 = "A1.izYEShmaGBgZlQFFgxNzlXSiQWLFmXkaxgaaIB6CrWSoDzTSIDY2VifaCGwsiA0A";
  const sent: Quiz = {
    title: "Trig",
    items: [
      { id: 1, kind: "answer", q: "Find sin(30).", a: "1/2", working: true },
      { id: 2, kind: "bool", q: "cos is even.", correct: 0 },
    ],
  };

  it("still reads, still matches its codes, and is still written the same", () => {
    expect(readQuizLink(LINK_050)).toEqual(sent);
    expect(quizLink(sent)).toBe(LINK_050);
    expect(readReport(CODE_050)).toMatchObject({ fp: fingerprint(sent), name: "Sam", answers: [{ id: 1, v: "sin(30)" }, { id: 2, v: "0" }] });
  });
});

describe("option text", () => {
  it("names true and false, and a choice's option", () => {
    expect(optionText(quiz.items[2]!, 1)).toBe("False");
    expect(optionText(quiz.items[1]!, 2)).toBe("4");
    expect(optionText(quiz.items[1]!, 9)).toBe("—");
  });
});

describe("what the engine can mark", () => {
  it("takes maths, and leaves prose for the teacher", () => {
    for (const maths of ["4", "2,3", "x=2 or x=3", "2(x+1)", "1/2", "sin(x)"]) expect(isMathsAnswer(maths), maths).toBe(true);
    for (const prose of ["the answer is four", "because 2+2", "", "it depends"]) expect(isMathsAnswer(prose), prose).toBe(false);
  });
});
