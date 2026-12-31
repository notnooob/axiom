// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The var key's list, and a variable's row wherever a menu names one (Select
 * Variable, Link To:): the handheld's order, a picture of what each holds, a
 * padlock on a locked one, and what picking it types (each checked on a real
 * CX II CAS). A dotted variable of any group (stat., tvm., mine.) is listed
 * like the rest.
 */
import type { Page } from "../state/document";
import { app, type Menu, type MenuItem } from "./types";

/** What a variable holds, in getType's words. */
export type VarKind = "NUM" | "EXPR" | "LIST" | "MAT" | "FUNC" | "PRGM" | "STR";
export type VarKinds = ReadonlyMap<string, { kind: VarKind; locked: boolean }>;

const KINDS: Record<VarKind, { glyph: string; said: string }> = {
  NUM: { glyph: "varNumber", said: "number" },
  EXPR: { glyph: "varExpression", said: "expression" },
  LIST: { glyph: "varList", said: "list" },
  MAT: { glyph: "varMatrix", said: "matrix" },
  FUNC: { glyph: "varFunction", said: "function" },
  PRGM: { glyph: "varProgram", said: "program" },
  STR: { glyph: "varString", said: "text" },
};

const order = new Intl.Collator("en");
/** The handheld's order: a dictionary's, accents and capitals only settling a tie (stat.x̄ before stat.x̄list, stat.σx before stat.Σx). */
export const byName = (a: string, b: string) => order.compare(a, b);

/** Its name as the list shows it: all lower case, but for the F of a statistic, which has no letter of its own to type. */
const shown = (name: string) => name.replace(/^(stat\d*)\.f(?=$|block$|col$|row$|interact$)/, "$1.F");

/** The kinds a page's own var list leaves out: a graph or a construction can't use a matrix, text or a program; a cell can hold text. */
const LEFT_OUT: Partial<Record<Page["kind"], VarKind[]>> = {
  graphs: ["MAT", "STR", "PRGM"],
  geometry: ["MAT", "STR", "PRGM"],
  lists: ["MAT", "PRGM"],
};

/** The var key's list on a page: no numbers beside the names, unlike a menu's. */
export function variablesMenu(names: string[], kinds: VarKinds, page?: Page["kind"]): Menu {
  const out = page && LEFT_OUT[page];
  const list = names.filter((n) => !out?.includes(kinds.get(n)?.kind ?? "NUM")).sort(byName);
  if (!list.length) return [{ label: "(no variables)", unavailable: "the problem has no variables yet" }];
  return withKinds(list.map((n) => ({ ...app(n, `varpick:${n}`), bare: true })), kinds);
}

const ROW = /^(varpick|listsCellLink|geoLink|recalldef):(.+)$/;
/** A menu with each variable's row given its picture, and a function's or a program's pick its bracket: f types f( ). */
export function withKinds(menu: Menu, kinds: VarKinds): Menu {
  return menu.map((item): MenuItem => {
    if (item.items) return { ...item, items: withKinds(item.items, kinds) };
    const [, act, name] = (item.action?.kind === "app" && ROW.exec(item.action.id)) || [];
    if (!act || !name || item.label !== name) return item;
    const it = kinds.get(name);
    const named = { ...item, label: shown(name) };
    if (!it) return named;
    const called = act === "varpick" && (it.kind === "FUNC" || it.kind === "PRGM");
    const { glyph, said } = KINDS[it.kind];
    return { ...named, glyph, said: it.locked ? `${said}, locked` : said, ...(it.locked && { locked: true }), ...(called && { action: { kind: "app" as const, id: `varpick:${name}(` } }) };
  });
}
