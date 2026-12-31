// SPDX-License-Identifier: GPL-3.0-or-later
/** A sum's logarithms put together, each form checked on a real CX II CAS. */
import { describe, expect, it } from "vitest";
import { parse } from "../math/ast";
import { print } from "../math/print";
import { logsTogether } from "./logs";

const written = (s: string) => print(logsTogether(parse(s)));

describe("logarithms put together", () => {
  it.each([
    ["ln(x)+ln(3)", "ln(3*x)"],
    ["ln(x)-ln(3)", "ln(x/3)"],
    ["ln(x+1)-ln(2)", "ln((x+1)/2)"],
    ["ln(x+1)+2*ln(5)", "ln(25*(x+1))"],
    ["ln(2*x+4)-ln(2)", "ln(x+2)"],
    ["ln(x/3)-ln(3)", "ln(x/9)"],
    ["ln(2/x)+ln(3)", "ln(6/x)"],
    ["2*ln(x)-2*ln(5)", "2*ln(x/5)"],
    ["2*ln(x)+4*ln(3)", "2*ln(9*x)"],
    ["ln(x)/2+ln(3)", "ln(9*x)/2"],
    ["ln(x)+ln(3)-ln(5)", "ln(3*x/5)"],
    ["ln(x)+ln(π)", "ln(π*x)"],
    ["x*ln(x)-x*ln(2)", "x*ln(x/2)"],
    ["(ln(x)+ln(3))^2", "(ln(3*x))^2"],
    ["ln(x)-ln(3)=2", "ln(x/3)=2"],
    ["log(x)+2*log(3)", "log(9*x)"],
    ["log(x,3)-2*log(2,3)", "log(x/4,3)"],
    // The last that takes it.
    ["ln(x)+ln(y)+ln(3)", "ln(x)+ln(3*y)"],
    ["2*ln(x)+ln(y)+ln(3)", "2*ln(x)+ln(3*y)"],
    ["ln(x-1)-ln(x+1)+ln(3)", "ln(3*(x-1))-ln(x+1)"],
    // Two numbers' beside a letter.
    ["x+ln(2)-ln(3)", "x+ln(2/3)"],
    ["x+ln(2)/2+ln(3)", "x+ln(18)/2"],
    ["x-ln(2)-ln(3)", "x-ln(6)"],
    ["(ln(2)+ln(3))*x", "ln(6)*x"],
    ["x+log(2)+log(5)", "x+1"],
    // Never negative.
    ["ln(abs(x-1))-ln(abs(x+1))", "ln(abs(x-1)/(abs(x+1)))"],
    ["ln(abs(x))+ln(3)", "ln(3*abs(x))"],
    // One alone.
    ["ln(√(x+1))", "ln(x+1)/2"],
    ["ln(3*√(x))", "ln(9*x)/2"],
    ["ln(2*ℯ^x)", "x+ln(2)"],
    ["ln(ℯ^2*x)", "ln(x)+2"],
    ["ln(√(2)/2)", "-ln(2)/2"],
    ["ln(√(3)/2)", "ln(3/4)/2"],
    ["-ln(√(3)/2)", "ln(4/3)/2"],
    ["ln(2*√(3))", "ln(12)/2"],
    ["ln(√(2)/2)-(x-π/4)-(x-π/4)^2", "-ln(2)/2-(x-π/4)-(x-π/4)^2"],
  ])("%s is %s", (typed, want) => expect(written(typed)).toBe(want));

  it.each(["2*ln(x)+ln(3)", "ln(x)+ln(3)/2", "ln(5)-ln(x)", "-ln(x)-ln(3)", "ln(x)-ln(y)", "ln(x+1)+ln(x)", "a*ln(x)+ln(3)", "ln(2)*x+2*ln(3)", "log(x)+log(ℯ)", "ln(5)/2+ln(3)", "x+2*log(3)", "ln(x^(1/3))", "ln(2*√(√(2)+1))", "ln(π*√(2))"])(
    "%s stays",
    (typed) => expect(written(typed)).toBe(typed),
  );
});
