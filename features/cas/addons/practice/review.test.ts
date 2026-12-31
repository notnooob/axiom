// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { question, TOPICS } from "./questions";
import { drop, isQuestion, keep, MOST } from "./review";

const [a, b, c] = [question("trig", 1), question("matrix", 2), question("probability", 3)];

describe("the review list", () => {
  it("keeps a question once, at the back, and drops it by what it asks", () => {
    expect(keep(keep([], a), b)).toEqual([a, b]);
    expect(keep([a, b], { ...a })).toEqual([b, a]);
    expect(drop([a, b, c], JSON.parse(JSON.stringify(b)))).toEqual([a, c]);
  });
  it("holds no more than its most, letting the oldest go", () => {
    let list = [a];
    for (let i = 0; i < MOST; i++) list = keep(list, { ...b, prompt: `Question ${i}` });
    expect(list).toHaveLength(MOST);
    expect(list).not.toContain(a);
    expect(list.at(-1)!.prompt).toBe(`Question ${MOST - 1}`);
  });
  it("reads every kind of question back as it was, and nothing else", () => {
    for (const { id } of TOPICS)
      for (let seed = 1; seed <= 60; seed++) {
        const q = question(id, seed);
        const back = JSON.parse(JSON.stringify(q));
        expect(isQuestion(back)).toBe(true);
        expect(back).toEqual(q);
      }
    for (const bad of [null, 3, "x", {}, { ...a, check: "later" }, { ...a, topic: "later" }, { ...a, answer: 2 }, { ...a, check: "values", values: undefined }, { ...c, table: "x" }]) expect(isQuestion(bad)).toBe(false);
  });
});
