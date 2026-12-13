// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The function table's menus, the same in Graphs' Split-screen Table and a
 * Lists & Spreadsheet page switched to Table (checked on a real CX II CAS):
 * the page menu's Actions ▸ Resize and Table, and the ctrl menu, which
 * changes with the cell under the cursor (an x, a function's value, the
 * empty column, a column's name).
 */
import { app, greyAll, na, off, sub, type Menu, type MenuItem } from "../menus/types";
import { columnIds, settingsFields, type FnTableState, type TableFn } from "./fn-table";

/** Actions ▸ Resize: Maximize isn't offered on the x column, and Auto-size is greyed everywhere, as on the handheld. */
function resizeItems(t: FnTableState): Menu {
  const x = (t.col ?? 0) === -1;
  return [
    app("Resize Column Width", "fnTableResize"),
    x ? na("Maximize Column Width", "the x column can't be widened that far") : app("Maximize Column Width", "fnTableMax"),
    app("Minimize Column Width", "fnTableMin"),
    na("Auto-size", "the columns already fit"),
  ];
}

/** Edit Table Settings…: the handheld's Table dialog. */
export function tableSettingsItem(t: FnTableState): MenuItem {
  const f = settingsFields(t);
  return {
    label: "Edit Table Settings...",
    action: {
      kind: "wizard",
      title: "Table",
      // Table Start and Step are plain boxes; only Independent and Dependent drop down.
      arrows: false,
      fields: [
        { label: "Table Start:", value: f.start },
        { label: "Table Step:", value: f.step },
        { label: "Independent:", value: f.indep, options: ["Auto", "Ask"] },
        { label: "Dependent:", value: f.dep, options: ["Auto", "Ask"] },
      ],
      build: "fntable:set:{0}:{1}:{2}:{3}",
    },
  };
}

/**
 * The page menu while the table has the keys. The handheld greys none of
 * Table's items: one that can't act on the cursor's column does nothing
 * there, or says so (Delete Column on x).
 */
export function tableMenu(t: FnTableState, where: "graphs" | "lists"): Menu {
  return [
    sub("Actions", [sub("Resize", resizeItems(t))]),
    sub("Table", [
      where === "graphs" ? { ...app("Remove Table", "tableSplit"), hint: "Ctrl+T" } : { ...app("Switch to Lists & Spreadsheet", "listsTable"), hint: "Ctrl+T" },
      app("Delete Column", "fnTableDelete"),
      app("Choose...", "fnTableChoose"),
      app("Edit Expression", "fnTableEdit"),
      tableSettingsItem(t),
    ]),
  ];
}

/**
 * ctrl menu on the table: on a column's name, the column's own menu (as
 * enter there opens it); on the x column, Copy and Resize; on a function's
 * values, what works on its column; on the empty column, only Copy and
 * Choose…, and nothing at all with no functions to choose. null on the
 * formula row, where the handheld opens no menu.
 */
export function tableContextMenu(t: FnTableState, fns: TableFn[]): Menu | null {
  const col = t.col ?? 0;
  const count = columnIds(t, fns).length;
  const onFn = col >= 0 && col < count;
  if (t.head === "formula") return null;
  if (t.head === "name" && onFn) return columnMenu(t);
  if (col === -1) return [app("Copy", "fnTableCopy"), sub("Resize", resizeItems(t))];
  if (onFn) return [app("Copy", "fnTableCopy"), app("Delete Column", "fnTableDelete"), app("Choose...", "fnTableChoose"), app("Edit Expression", "fnTableEdit"), sub("Resize", resizeItems(t))];
  const why = "pick a function for this column first";
  const menu: Menu = [
    app("Copy", "fnTableCopy"),
    na("Delete Column", why),
    app("Choose...", "fnTableChoose"),
    na("Edit Expression", why),
    sub("Resize", greyAll(resizeItems(t), why)),
  ];
  return fns.length ? menu : greyAll(menu, "there are no functions in this problem to show");
}

/** A function column's own menu (enter on its name, or ctrl menu there). */
export function columnMenu(t: FnTableState): Menu {
  return [
    app("Delete Column", "fnTableDelete"),
    app("Choose...", "fnTableChoose"),
    app("Edit Expression", "fnTableEdit"),
    sub("Resize", resizeItems(t)),
    // A column's text colour isn't built yet; lines and fills don't apply to a column.
    sub("Color", [na("Line Color", "a column has no line"), na("Fill Color", "a column has no fill"), off("Text Color")]),
  ];
}
