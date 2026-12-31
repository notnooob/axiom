// SPDX-License-Identifier: GPL-3.0-or-later
/** Linear maths ("x^2/2") drawn as the calculator draws it, for add-on panels. */
import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { parse } from "../../math/ast";
import { MathView } from "../../math/render";
import { astToRow, chars, type Row } from "../../math/tree";
import { rowToLatex, rowToMathML } from "../../math/latex";

/**
 * The row for linear text; text the parser can't read is shown as typed.
 * keepCase: names as written (Δ, A, F), for reference maths; otherwise they
 * fold to lower case, as the handheld shows what a student typed.
 */
export function rowOf(text: string, keepCase = false): Row {
  try {
    return astToRow(parse(text, { asTyped: keepCase }));
  } catch {
    return chars(text);
  }
}

export const latexOf = (text: string) => rowToLatex(rowOf(text));
export const mathmlOf = (text: string, display = false) => rowToMathML(rowOf(text), display);

/** Screen readers hear it as MathML (speak), so fractions and powers read as such. */
export function LinearMath({ text, className, keepCase = false }: { text: string; className?: string; keepCase?: boolean }) {
  const row = useMemo(() => rowOf(text, keepCase), [text, keepCase]);
  // Fraction bars and roots in the text's own colour: the screen's ink is black, unseen on a dark panel.
  return <MathView row={row} className={cn("[&_.bg-casInk]:bg-current [&_.border-casInk]:border-current", className)} speak />;
}
