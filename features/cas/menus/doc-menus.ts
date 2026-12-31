// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
import { app, na, off, rule, sub, type Menu, type MenuItem } from "./types";
import { LAYOUTS } from "../state/layout";
import { PTT } from "../state/ptt";

/** Ctrl+I's list of apps; the ones not built yet are greyed, as the handheld lists them. */
export const ADD_PAGE: Menu = (
  [
    [app("Add Calculator", "addCalculator"), "calculator"],
    [app("Add Graphs", "addGraphs"), "graphs"],
    [app("Add Geometry", "addGeometry"), "geometry"],
    [app("Add Lists & Spreadsheet", "addLists"), "lists"],
    [app("Add Data & Statistics", "addData"), "data"],
    [app("Add Notes", "addNotes"), "notes"],
    [off("Add Vernier DataQuest™"), "vernier"],
    [off("Add Widget"), "widget"],
    [sub("Add Program Editor", [app("New...", "prgmNew"), app("Open...", "prgmOpen"), app("Import...", "prgmImport"), app("View...", "prgmView")]), "program"],
    // Greyed while Press-to-Test switches Python off.
    // Open... is greyed with no Python file to open, as on the handheld, so Shell stays third.
    [PTT?.noPython ? off("Add Python") : sub("Add Python", [app("New...", "addPython"), off("Open..."), app("Shell", "addShell")]), "python"],
  ] as const
).map(([item, icon]) => ({ ...item, icon }));

/** What greys items in the doc menu: the handheld greys Redo with nothing to redo, the page's own layout, and Swap and Ungroup on a page with one app. */
/** prev/next: a page before or after this one (Back, Forward and Group grey without one, as on the handheld); unset counts as there. */
/**
 * cut/copy/paste: whether Edit's Cut, Copy and Paste can act just now (unset counts as yes). The handheld greys
 * Cut and Copy with nothing selected, Cut on a history item (it can only be copied), and Paste until something
 * has been cut or copied, or where nothing can be pasted (a history item). color: the page's own Color submenu
 * while something there can be coloured (a cell, Notes text, a selected object); unset greys Edit ▸ Color.
 */
export type DocMenuState = {
  redo: boolean;
  layout: number;
  prev?: boolean;
  next?: boolean;
  /** An item in place of a boolean: the page's own Cut, Copy or Paste (a spreadsheet's cells), used as it is. */
  cut?: boolean | MenuItem;
  copy?: boolean | MenuItem;
  paste?: boolean | MenuItem;
  color?: MenuItem;
  /** A next page in the same problem to Group with (unset: as next); Forward still goes on into the next problem. */
  group?: boolean;
  /** How many apps the page shows: Select Layout greys the layouts with fewer regions, as the handheld does. */
  apps?: number;
};

/** Edit's Cut, Copy or Paste: the page's own item, the doc menu's, or greyed. */
const clipItem = (v: boolean | MenuItem | undefined, label: string, id: string, why: string, hint: string): MenuItem =>
  typeof v === "object" ? { ...v, label, hint } : { ...(v === false ? na(label, why) : app(label, id)), hint };

/** Edit ▸ Color from a page's Color submenu (found anywhere in its ctrl menu), named the way the doc menu names its three items. */
export function colorFrom(menu: Menu): MenuItem | undefined {
  for (const it of menu) {
    if (it.items && /^colou?r$/i.test(it.label)) {
      const names = ["Line Color", "Fill Color", "Text Color"];
      return { ...it, label: "Color", items: it.items.map((x, i) => ({ ...x, label: names[i] ?? x.label })) };
    }
    const inner = it.items ? colorFrom(it.items) : undefined;
    if (inner) return inner;
  }
  return undefined;
}

/** Settings & Status, in the doc menu and My Documents. */
const SETTINGS_STATUS: Menu = [
  off("Change Language..."),
  app("Document Settings...", "docSettings"),
  app("Handheld Setup...", "handheldSetup"),
  app("Status...", "status"),
  off("Login..."),
  app("Restore Factory Defaults...", "factoryReset"),
];

/**
 * The doc key's menu, titled Documents, as the handheld lists it. Axiom's
 * own items come after the handheld's in each list, so its keys stay put.
 */
export function docMenu(s: DocMenuState = { redo: true, layout: 1 }): Menu {
  const grouped = s.layout > 1;
  return [
    sub("File", [
      { ...app("New Document", "fileNew"), hint: "Ctrl+N" },
      { ...app("Open Document", "fileOpen"), hint: "Ctrl+O" },
      { ...app("Close", "fileClose"), hint: "Ctrl+W" },
      rule({ ...app("Save", "fileSave"), hint: "Ctrl+S" }),
      app("Save As...", "fileSaveAs"),
      // Send is to a handheld on the cable: My Documents' Send does that here.
      rule(off("Send")),
      // Greyed on the handheld for a document that carries no copyright notice, which none made here does
      // (checked on a real CX II CAS). Axiom's own notice is in the page's Settings.
      na("View copyright information", "the document has no copyright information"),
      rule(app("Download .tns", "fileDownload")),
    ]),
    sub("Edit", [
      { ...app("Undo", "editUndo"), hint: "Ctrl+Z" },
      { ...(s.redo ? app("Redo", "editRedo") : na("Redo", "there's nothing to redo")), hint: "Ctrl+Y" },
      // Greyed by what's selected and what's been copied, as on the handheld (checked on a real CX II CAS).
      rule(clipItem(s.cut, "Cut", "editCut", "select something to cut", "Ctrl+X")),
      clipItem(s.copy, "Copy", "editCopy", "select something to copy", "Ctrl+C"),
      clipItem(s.paste, "Paste", "editPaste", "nothing has been cut or copied to paste here", "Ctrl+V"),
      app("Delete", "editDelete"),
      // A submenu on the handheld: the page's own colours while something can be coloured, else greyed.
      rule(s.color ?? sub("Color", [na("Line Color", "select something to colour"), na("Fill Color", "select something to colour"), na("Text Color", "select something to colour")])),
      // Not on the handheld: maths for homework write-ups and word processors, after its own items.
      rule(app("Copy as LaTeX", "editCopyLatex")),
      app("Copy as MathML", "editCopyMathml"),
    ]),
    sub("View", [
      // Greyed with nowhere to go, as on the handheld (checked on a real CX II CAS).
      { ...(s.prev === false ? na("Back", "this is the first page") : app("Back", "viewBack")), hint: "Ctrl+◀" },
      { ...(s.next === false ? na("Forward", "this is the last page") : app("Forward", "viewForward")), hint: "Ctrl+▶" },
      { ...app("Page Sorter", "pageSorter"), hint: "Ctrl+▲" },
    ]),
    sub("Insert", [
      app("Problem", "insertProblem"),
      { ...app("Page", "insertPageMenu"), hint: "Ctrl+I" },
      rule(app("Calculator", "addCalculator")),
      app("Graphs", "addGraphs"),
      app("Geometry", "addGeometry"),
      app("Lists & Spreadsheet", "addLists"),
      app("Data & Statistics", "addData"),
      app("Notes", "addNotes"),
      off("Vernier DataQuest™"),
      off("Widget"),
      rule(sub("Program Editor", [app("New...", "prgmNew"), app("Open...", "prgmOpen"), app("Import...", "prgmImport"), app("View...", "prgmView")])),
      // Greyed while Press-to-Test switches Python off.
      PTT?.noPython ? off("Add Python") : sub("Add Python", [app("New...", "addPython"), off("Open..."), app("Shell", "addShell")]),
      // A picture behind a Graphs, Geometry or Data & Statistics page (data/image.ts).
      rule(app("Image...", "insertImage")),
    ]),
    sub("Page Layout", [
      app("Custom Split", "layoutCustom"),
      sub(
        "Select Layout",
        // The page's own layout is greyed, and so is any with too few regions for its apps (checked on a real CX II CAS).
        Array.from({ length: 8 }, (_, i) => ({
          ...(i + 1 === s.layout
            ? na(`Layout ${i + 1}`, "the page is laid out this way")
            : (LAYOUTS[i + 1]?.regions ?? 1) < (s.apps ?? 1)
              ? na(`Layout ${i + 1}`, "it has too few regions for the page's apps")
              : app(`Layout ${i + 1}`, `layout${i + 1}`)),
          glyph: `layout${i + 1}`,
        })),
      ),
      { ...app("Select App", "layoutSelectApp"), hint: "Ctrl+K" },
      grouped ? app("Swap Applications", "layoutSwap") : na("Swap Applications", "the page has one app"),
      app("Delete Application", "layoutDelete"),
      app("Delete Page", "pageDelete"),
      // Group joins the next page to this one: greyed on a problem's last page, as on the handheld.
      rule({ ...((s.group ?? s.next) === false ? na("Group", "there's no next page in this problem to group with") : app("Group", "layoutGroup")), hint: "Ctrl+4" }),
      { ...(grouped ? app("Ungroup", "layoutUngroup") : na("Ungroup", "the page has one app")), hint: "Ctrl+6" },
    ]),
    rule(app("Refresh Libraries", "refreshLibs")),
    sub("Settings & Status", SETTINGS_STATUS),
    off("Login..."),
    sub("Press-to-Test", [
      // A quiz's own test offers no way out: the quiz ends it (state/ptt.ts).
      PTT && !PTT.quiz ? app("Exit Press-to-Test", "pressToTest") : off("Exit Press-to-Test"),
      off("Transfer Press-to-Test"),
      app("Help", "pttHelp"),
      // The handheld starts a test from a key combination as it turns on; here it's after its own items.
      ...(PTT ? [] : [rule(app("Start Press-to-Test...", "pressToTest"))]),
    ]),
    // The handheld renames and deletes problems in the Page Sorter; Axiom keeps them here too, after its items.
    rule(sub("Problem", [app("Rename...", "problemRename"), app("Delete", "problemDelete")])),
  ];
}

/** The doc menu for lists of every command (the palette); nothing greyed by state. */
export const DOC_MENU: Menu = docMenu();

/** Home → 5 Settings: as the handheld lists it. */
export const SETTINGS_MENU: Menu = [
  off("Change Language..."),
  app("Document Settings...", "docSettings"),
  app("Handheld Setup...", "handheldSetup"),
  app("Status...", "status"),
  off("Login..."),
  off("Network..."),
  off("TI-Innovator Hub..."),
  app("Restore Factory Defaults...", "factoryReset"),
  // The handheld starts Press-to-Test from a key combination as it turns on; here it's after its Settings items.
  // A quiz's own test offers no way out: the quiz ends it (state/ptt.ts).
  ...(PTT?.quiz ? [] : [app(PTT ? "Exit Press-to-Test..." : "Press-to-Test...", "pressToTest")]),
];

/** What My Documents' menus depend on: the row selected, whether a folder is open, and whether a file is on the clipboard. */
export type BrowseMenuState = { row: "root" | "folder" | "file" | "unsaved"; open?: boolean; clip?: boolean };

/**
 * The menu key in My Documents, as the handheld lists it: Open becomes
 * Expand or Collapse on a folder, and Rename, Save As and Send grey where
 * they can't apply. Axiom's own items follow the handheld's.
 */
export function browseMenu(s: BrowseMenuState = { row: "file" }): Menu {
  return [
    app("New Folder", "browseNewFolder"),
    s.row === "root" || s.row === "unsaved" ? na("Rename", "save the document first") : app("Rename", "browseRename"),
    s.row === "file" || s.row === "unsaved" ? app("Save As...", "fileSaveAs") : na("Save As...", "select a file"),
    s.row === "file" || s.row === "unsaved" ? app("Open", "browseOpen") : app(s.open ? "Collapse" : "Expand", "browseOpen"),
    { ...app("Close", "fileClose"), hint: "Ctrl+W" },
    // Send goes to a handheld on the USB cable (link/).
    s.row === "file" ? app("Send", "browseSendHandheld") : na("Send", "select a file"),
    rule(app("Expand All", "browseExpandAll")),
    app("Collapse All", "browseCollapseAll"),
    rule(sub("Settings & Status", SETTINGS_STATUS)),
    rule(off("Send OS")),
    app("Refresh Libraries", "refreshLibs"),
    rule(app("Delete All", "browseDeleteAll")),
    // Axiom's own, after the handheld's so its keys stay put.
    rule(app("Upload...", "browseUpload")),
    app("Download", "browseDownload"),
    app("Export All (zip)", "browseExportAll"),
    sub("Sort", [app("By Name", "browseSortName"), app("By Size", "browseSortSize")]),
    // Everything, nothing lost (.axiom inside), to restore by dropping the zip back on Axiom.
    app("Back Up Everything (zip)", "browseBackup"),
  ];
}

/** ctrl menu in My Documents, as the handheld lists it (no icons). */
export function browseContextMenu(s: BrowseMenuState): Menu {
  const file = s.row === "file";
  return [
    s.row === "root" ? na("Open", "select a file or folder") : app("Open", "browseOpen"),
    file ? app("Send", "browseSendHandheld") : na("Send", "select a file"),
    rule(file ? app("Cut", "browseCut") : na("Cut", "select a file")),
    file ? app("Copy", "browseCopy") : na("Copy", "select a file"),
    s.clip && s.row !== "unsaved" ? app("Paste", "browsePaste") : na("Paste", "copy a file first"),
    s.row === "root" ? na("Delete", "select a file or folder") : app("Delete", "browseDelete"),
    rule(s.row === "root" || s.row === "unsaved" ? na("Rename", "save the document first") : app("Rename", "browseRename")),
    app("New Document", "fileNew"),
    app("New Folder", "browseNewFolder"),
  ];
}
