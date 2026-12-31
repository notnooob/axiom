// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 VCE Hub. Part of the /cas calculator: https://github.com/vcehub/cas
"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ClipboardEvent,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { EASE_OUT } from "@/lib/ease";
import { Cable, ChevronRight, FilePlus2, Menu as MenuIcon } from "lucide-react";
import { toast } from "@/features/cas/toast";
import { Tooltip } from "@/components/motion/tooltip";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { useWebHaptics } from "@/src/hooks/use-web-haptics";
import { useInstall } from "@/src/install";
import { cue, setSounds, setVolume, unlockSounds } from "./sound";
import { cn } from "@/shared/lib/utils";
import { textBoxKey } from "./text-box";
import { historySaid, markSaid, menuSaid, pageSaid, toolSaid, wizardSaid } from "./a11y";
import { calcKey, isTemplateWizard, mathActionEdit, wizardInsert, wizardLinear } from "./calculator/calc-keys";
import { CalculatorApp } from "./calculator/calculator-app";
import { CasEngine, definedFunctions, definedNames, definitionsFor, type EngineProgress, type EngineStatus } from "./engine/client";
import { definedSources, readDefinition } from "./engine/program";
import { fillRegion, groupIndex, groupWithNext, LAYOUTS, moveSplit, nextRegion, selectLayout, splitWith, swapApp, ungroup, unitOf, units } from "./state/layout";
import { deletePage, deleteProblem, movePage, renameProblem } from "./state/pages";
import { changesContent } from "./state/dirty";
import { listDigits, listVars, storedValueKey, storesToValue, withStoredValues } from "./tns/sym";
import { LayoutFrame } from "./screen/layout-frame";
import { PageSorter } from "./screen/page-sorter";
import { libraryDefinition, loadLibraries } from "./files/library";
import { DEFAULT_SETTINGS, evaluate, withAnswer, type Giac, type Settings } from "./engine/evaluate";
import type { ProgramIO } from "./engine/eval-program";
import { formatFloat, unrounded } from "./engine/format";
import { analyze, conicOf, followMarks, slopeMark, valueAt } from "./graphs/analyze";
import {
  graphKey,
  nextFree,
  deY,
  openDE,
  openScatter,
  openEntry,
  openParametric,
  openPolar,
  openSequence,
  openSurface,
  openPSurface,
  editPicked3d,
  rowOf,
  startZoomAt,
  startZoomBox,
  placeValue,
  zoomBoxAt,
  openRelation,
  startTool,
  graphTableKey,
  pageTableFns,
  type GraphEffect,
} from "./graphs/graph-keys";
import { GraphsApp, graphFunctions } from "./graphs/graphs-app";
import { FunctionTable } from "./table/function-table";
import * as fnt from "./table/fn-table";
import type { FnTableState, TableFn } from "./table/fn-table";
import { columnMenu, tableContextMenu } from "./table/table-menu";
import { undrawnTruth } from "./engine/truth";
import { curveVariables } from "./graphs/variables";
import { curveDefinition, curveSettings, deBody, deDefinition, fnBody, listDefinition, pageDefinitions, polarXY, sequenceCalls, sequenceDefinition } from "./graphs/definitions";
import { graphName, graphsOf } from "./graphs/family";
import { recognise } from "./graphs/mathdraw";
import { Graph3D, psurfaceNames, surfaceName } from "./graphs/graph3d";
import { graph3dDone, graph3dView, graph3dWizard, picked3d, refused3d, surfaceList, turn3d, undrawn3d } from "./graphs/view3d";
import { feature as conicFeature, type ConicFeature } from "./graphs/conics";
import { seqFaulty } from "./graphs/sequence";
import { autoScale, fitLastX, fitWindow, framedWindow, fnName, functionMarks, isPar, pageNumber, parNames, sameMark, relName, STANDARD, dataWindow as zoomDataWindow, windowInput, windowNumber, windowText, windowValue, wheelZoom, withAutoScales, zoomed, type Mark, type Samples, type TraceStop } from "./graphs/model";
import { Keypad } from "./keypad/keypad";
import { keyFromEvent, typedKeys, type Key } from "./keys";
import { KeyQueue } from "./key-queue";
import { comboOf, dialogToWizard, Extensions, reservedReason, withPacks } from "./extend";
import { bin, isReservedName, parse, type Ast } from "./math/ast";
import { print } from "./math/print";
import { giacName, RENAME_IN, translate } from "./engine/translate";
import { DE_DEFAULTS, graphMeasures, PLANE_FRAME, PLANE_VIEW, shownWindow, showsPlane, withPlanes, type PlaneFrame, type RelationOp, type Slider } from "./state/document";
import { CARET, emptyEdit, insertText, selectBetween, selectedNodes, selection, selectionText, setRow } from "./math/editor";
import { fromPaste as pasted, rowToLatex, rowToMathML } from "./math/latex";
import { DefinedNames } from "./math/render";
import { astToRow, chars, rowToLinear, type Row } from "./math/tree";
import { calculatorContextMenu, calculatorMenu, mathMenu } from "./menus/calculator-menu";
import { MATH_ACTION } from "./menus/math-actions";
import { graph3dContextMenu, graphsContextMenu, graphsMenu, graphsObjectContextMenu } from "./menus/graphs-menu";
import { graphsPointerMenu, menuObjs } from "./menus/graphs-context";
import { conditioned, conditionNames, conditionsOf, setConditions } from "./graphs/conditions";
import { AXIS_PARTS, clickObj, colourObjs, deleteObjs, hideObj, menuFor, objKey, PAGE, pickedObjs, showLabel, togglePins, traceOn, type GraphMenuFor, type GraphTarget } from "./graphs/targets";
import { clickAsKeys, MenuOverlay, menuKeyPress, openMenu, openMenuOn, type MenuState } from "./menus/menu";
import { type Menu, type MenuAction, type MenuItem, type WizardField } from "./menus/types";
import { paletteCommands, templateCommands, type Command } from "./menus/command-list";
import { commandForCombo, loadPalettePrefs, withAlias, withHidden, withHotkey, type PalettePrefs } from "./menus/palette-prefs";
import { CommandPalette, type CommandItem } from "@/components/motion/command-palette";
import {
  CatalogOverlay,
  catalogKeyPress,
  catalogSaid,
  openCatalog,
  type CatalogResult,
  type CatalogState,
} from "./catalog/catalog";
import { PALETTE, paletteKeyPress, pickCell, TemplatePalette } from "./menus/palette";
import { FinanceSolver, financeKeyPress, financeFrom, financePick, PMT_AT, TVM_VARS, type FinanceState } from "./finance/finance-solver";
import { openAside, openWizard, WizardDialog, wizardKeyPress, wizardPick, type WizardState } from "./menus/wizard";
import { download, screenPng } from "./screen/capture";
import { ADD_PAGE, browseContextMenu, browseMenu, colorFrom, DOC_MENU, docMenu, SETTINGS_MENU, type BrowseMenuState, type DocMenuState } from "./menus/doc-menus";
import { ICON_PLANS, withIcons } from "./menus/icons";
import { byName, variablesMenu, withKinds, type VarKind, type VarKinds } from "./menus/variables";
import { app as menuApp, off as menuOff, rule as menuRule, sub as menuSub } from "./menus/types";
import { BROWSE_START, BrowseScreen, browseKeyPress, targetFolder, UNSAVED, UNSAVED_ROW, visibleRows, type BrowseState } from "./files/browse";
import { HOME_START, HomeScreen, homeKeyPress, type HomeAction, type HomeSel } from "./files/home";
import * as files from "./files/store";
import { addFiles, record } from "./files/upload";
import { classify, decodeTns } from "./tns/decode";
import { addLoss, droppedMessage, exportDocument, leftOut, type ExportLoss } from "./tns/export";
import { writeToDisk } from "./files/disk";
import { canBackUpToFolder, forgetFolder, scratchpadKept } from "./files/backup";
import { isShareFragment, readShareFragment, AXIOM_EXT, axiomFile, shareFragment } from "./files/share";
import { ShareMenu } from "./screen/share-menu";
import { AddonIcons, ChromeButton, Island, KeysButton, LAYOUT_SPRING, MoreMenu, PaperTabs, PhoneTabs, PictureButtons, ScreenStrip, SettingsButton, SplitPane, slotEnter, slotKind } from "./screen/layouts";
import { importTns, pageGgSettings } from "./tns/import";
import { ListsApp } from "./lists/lists-app";
import { listsContextMenu, listsMenu, listsVarMenu, PALETTE as COLOUR_PALETTE, type ListsMenuInfo } from "./lists/lists-menu";
import * as sheet from "./lists/sheet";
import { NotesApp, UnsupportedApp, type NotesApi } from "./notes/notes-app";
import { placedSliders } from "./notes/model";
import { mathBoxAttributes, notesContextMenu, notesMenu, readMathBoxAttributes } from "./notes/notes-menu";
import { DataStatsApp } from "./data/data-app";
import { dataContextMenu, dataMenu, type DataUnder } from "./data/data-menu";
import { dataKey, dataTakesEsc } from "./data/keys";
import { GeometryApp, geometryKey, selectionAction, SELECTION_ACTION, squared, unlabelled, VIEW as GEO_VIEW, withAnalyticWindow, withWindow, writtenOn, zoomed as zoomedGeo } from "./geometry/geometry-app";
import { COLOUR_OPTIONS, COLOURS_ASIDE, numberColour } from "./graphs/colours";
import { geometryContextMenu, onGraphsPage, geometryMenu, type GeoUnder, type RecentItem } from "./geometry/geometry-menu";
import { freeNames } from "./geometry/numeric";
import { ASKS, coordsFrom, geoAngleOf, graphAngleOf, letterNewPoints, planeFigures, windowUnits, nextId as nextGeoId, nextLabel as nextGeoLabel, offPlane, remove as removeGeo, resolve as resolveGeo, transformWith, TOOL_NAMES as GEO_TOOLS, VAR_NAME, type GeoTool, type GeoCond, type Hang } from "./geometry/model";
import { decimalText, namePlotted, plotted, replot, withoutName } from "./data/plotted";
import { effectivePlot, logicalPage, NO_INFO, ONE_VAR, type DataInfo } from "./data/plot";
import type { GraphWindow } from "./graphs/model";
import { PythonCanvas, PythonEditor, PythonShell, type DrawOp } from "./python/python-app";
import { python, type PyStatus } from "./python/runner";
import { answerPython, type VarRequest } from "./python/variables";
import type { StatResult } from "./engine/stats";
import { kindsOf } from "./engine/eval-catalog";
import { lockedNames } from "./engine/eval-program";
import { loadStats } from "./engine/eval-stats";
import { statNames } from "./engine/stat-members";
import { freeVariables, SLIDER_DIGITS, sliderStep, snap } from "./graphs/sliders";
import { Screen } from "./screen/screen";
import { EnginePill, ErrorDialog, LoadingScreen, MessageDialog, Notice, SliderPrompt, type Choice, type SliderAsk } from "./screen/dialogs";
import { loadTheme, saveTheme, THEMES, THEME_IDS, type Layout, type ThemeId } from "./screen/themes";
import { applyMathFont, MATH_FONT_IDS } from "./math/font";
import { highlightsSaid, liveHighlights, resolveHighlights, type Highlight } from "./screen/highlights";
import type { AgentDialog } from "./addons/ai/tools";
import type { AddonCommand, AddonModule, AddonProps, AgentHost, DocActions, DocBinding, DocInfo, ExtendApi, KeypadProps, MenuWatcher, Surface } from "./addons/api";
import { activeAddons, ADDONS, installed, opensAs, type AddonEntry } from "./addons/registry";
import { AddonsPanel } from "./addons/addons-panel";
import { AddonIcon } from "./addons/addon-icon";
import { AddonLinkBanner } from "./addons/link-banner";
import { LIGHT, PanelWindow } from "./addons/kit/panel";
import { clearPrefs, clearTestPrefs, load, pref, restoreOf, save, setPref, type Saved } from "./state/persist";
import { captureProfile, loadProfiles, sameAsProfile, saveProfiles, type Profile } from "./state/profiles";
import { blockedCommands, parsePtt, PTT, PTT_OPTIONS, pttLines, setPtt, type PressToTest } from "./state/ptt";
import { digitsOf, settingsFields, settingsFrom } from "./state/doc-settings";
import { setBlocked } from "./engine/restrict";
import { PttPill } from "./screen/ptt-pill";
import { PictureFrame } from "./screen/page-picture";
import { geometryRegion } from "./tns/geometry-write";
import { pageShape } from "./tns/picture";
import { imageKey, PAGE_SIDE, placeImage, shrinkImage } from "./data/image";
import { plotStats, type PlotStats } from "./data/stat-vars";
import { HandheldPanel, HEADER_PILL, type Outgoing } from "./link/handheld-panel";
import { SettingsPanel } from "./screen/settings-panel";
import { useBackup } from "./screen/backup-settings";
import { ProfilesMenu } from "./screen/profiles-menu";
import { ChangelogPanel } from "./screen/changelog-panel";
import { bugReportUrl, Footer } from "./screen/footer";
import { APP_VERSION, bundledReleases } from "./screen/changelog";
import { connected as connectedHandheld, disconnect as disconnectHandheld, linkState, pickHandheld, subscribe as subscribeLink } from "./link/manager";
import { baseName as handheldName } from "./link/handheld";
import { changedThere, replaceQuestion } from "./link/seen";
import { docDefaults, isPhone, loadSetup, parseSetup, SETUP_OPTIONS, TEXT_SCALE, type Setup } from "./state/setup";
import { KeypadChoice } from "./screen/keypad-choice";
import { PythonPrompt, pythonOn } from "./python/enable";
import { carrySheet, joinSteps, recordDrag, recordStep, sameCells, undoStep, type ListItem, type Settle, type UndoStacks } from "./state/undo";
import {
  bumpIds,
  editsContent,
  insertProblem,
  newDocument,
  newId,
  newPage,
  pageLabel,
  problemOf,
  type CalculatorPage,
  type CasDocument,
  type GraphsPage,
  type DataStatsPage,
  type GeometryPage,
  type GeoSettings,
  type ListsPage,
  type NotesPage,
  type NotesRun,
  type Page,
  type PyShellPage,
  type ProgramPage,
  type PythonPage,
  type ShellLine,
} from "./state/document";
import { ProgramEditor } from "./program/program-app";
import { programMenu } from "./program/program-menu";
import * as prg from "./program/model";

/**
 * The last answer on the page, for ans when this visit has none yet (after a
 * reload, or on coming back to a problem). The handheld keeps ans with the
 * document, as it does its other system variables.
 */
function shownAnswer(page: CalculatorPage): Ast | undefined {
  const last = page.history.at(-1);
  // At full precision, as the handheld keeps it, when the shown answer is rounded.
  const text = last?.ansText ?? last?.outputText;
  if (!text) return undefined;
  try {
    return parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Slider Settings; Insert Slider
 * opens it for a new slider (v1, v2 …). OK builds "slider:<old name>:<fields>",
 * handled in wizardDone.
 */
/** Everything an evaluation defined, for the engine to replay. A recursive function's helper (in definitions) comes before the function itself. */
const definitionsOf = (r: { definitions?: string[]; definition?: string }) => [...(r.definitions ?? []), ...(r.definition ? [r.definition] : [])];

/** A page's sliders with `name`'s changed, or taken out when `change` gives null. */
const changeSlider = (list: Slider[] | undefined, name: string, change: (sl: Slider) => Slider | null) =>
  (list ?? []).flatMap((sl) => {
    if (sl.name !== name) return [sl];
    const next = change(sl);
    return next ? [next] : [];
  });

/** Slider Settings' result where the slider it replaces (`old`) was, else last. */
function placeSlider<T extends Slider>(list: T[] | undefined, old: string | undefined, sl: T): T[] {
  const at = (list ?? []).findIndex((x) => x.name === old);
  const rest = (list ?? []).filter((x) => x.name !== old && x.name !== sl.name);
  rest.splice(at < 0 ? rest.length : at, 0, sl);
  return rest;
}

/** A menu item's label by its action id, for the context menus' Recent ▸ (a tick dropped). */
function labelIn(menu: Menu, id: string): string | undefined {
  for (const it of menu) {
    if (it.action?.kind === "app" && it.action.id === id) return it.label.replace(/^✓ /, "");
    if (it.items) {
      const l = labelIn(it.items, id);
      if (l) return l;
    }
  }
  return undefined;
}

/** The Graphs & Geometry Settings dialog, one for both apps as on the handheld; Grid is greyed in Plane Geometry. */
function geoSettingsWizard(s: GeoSettings, grid: { value: string; enabled: boolean }, endValues: boolean, build: string) {
  const yn = (v: boolean | undefined, d: boolean) => ((v ?? d) ? "Yes" : "No");
  return openWizard({
    kind: "wizard",
    title: "Graphs & Geometry Settings",
    arrows: false,
    fields: [
      { label: "Display Digits:", value: (s.digits ?? "Float 4").replace(/^Float(\d)/, "Float $1"), options: GEO_DIGITS },
      { label: "Graphing Angle:", value: s.graphAngle ?? "Auto", options: ["Auto", "Radian", "Degree", "Gradian"] },
      { label: "Geometry Angle:", value: s.geoAngle ?? "Degree", options: ["Auto", "Radian", "Degree"] },
      { label: "Grid:", value: grid.value, options: ["No Grid", "Dot Grid", "Lined Grid"], disabled: !grid.enabled },
      { label: "Automatically hide plot labels", value: yn(s.hideLabels, false), check: true },
      { label: "Show axes end values", value: endValues ? "Yes" : "No", check: true },
      { label: "Show tool tips for function manipulation", value: yn(s.tooltips, false), check: true },
      { label: "Automatically find points of interest", value: yn(s.poi, true), check: true },
      { label: "Force geometric triangle angles to integers", value: yn(s.intAngles, false), check: true },
      { label: "Automatically label points", value: yn(s.labelPoints, false), check: true },
    ],
    build,
  });
}
/** A Geometry page's height for its width, as Window Settings gives it (−10 to 10 across is −6.67 to 6.67 up). */
const GEO_ASPECT = 2 / 3;
/** Grid's choices in the settings, by the page's grid. */
const GRID_NAMES = { none: "No Grid", dot: "Dot Grid", line: "Lined Grid" } as const;
/** Display Digits' choices, as the settings list them. */
const GEO_DIGITS = ["Auto", "Float", ...Array.from({ length: 12 }, (_, i) => `Float ${i + 1}`), ...Array.from({ length: 13 }, (_, i) => `Fix ${i}`)];
/** The settings back from the dialog's values (Display Digits … Automatically label points). */
function geoSettingsFrom(v: string[]): GeoSettings {
  const yes = (x: string | undefined) => x?.trim() === "Yes";
  return { digits: v[0]?.trim(), graphAngle: v[1]?.trim(), geoAngle: v[2]?.trim(), hideLabels: yes(v[4]), tooltips: yes(v[6]), poi: yes(v[7]), intAngles: yes(v[8]), labelPoints: yes(v[9]) };
}

function sliderSettings(sl: Slider | null, newName = "v1") {
  const s: Slider = sl ?? { name: newName, value: 1, min: -5, max: 5, step: "auto" };
  const yes = (on: boolean) => (on ? "Yes" : "No");
  return openWizard({
    kind: "wizard",
    title: "Slider Settings",
    arrows: false,
    fields: [
      { label: "Variable:", value: s.name },
      { label: "Value:", value: String(s.value) },
      { label: "Minimum:", value: String(s.min) },
      { label: "Maximum:", value: String(s.max) },
      { label: "Step Size:", value: s.step === "auto" ? "Automatic" : String(s.step), options: ["Automatic"], free: true },
      { label: "Style:", value: s.vertical ? "Vertical" : "Horizontal", options: ["Horizontal", "Vertical"] },
      { label: "Display Digits:", value: s.digits ?? "Float 3", options: SLIDER_DIGITS },
      { label: "Minimized", value: yes(Boolean(s.minimized)), check: true },
      { label: "Show Variable", value: yes(!s.hideName), check: true },
      { label: "Show Scale", value: yes(!s.hideScale), check: true },
    ],
    build: `slider:${sl?.name ?? ""}:{0}:{1}:{2}:{3}:{4}:{5}:{6}:{7}:{8}:{9}`,
  });
}

/** Where Insert Slider puts a new slider, as fractions of the graph, as the handheld does. */
const INSERTED_AT = { x: 0.69, y: 0.26 };

const FINANCE_NAMES = ["N", "I(%)", "PV", "Pmt", "FV", "PpY", "CpY", "PmtAt"];


/** "new": a blank document behind the add-page menu, before its first page is chosen. */
type View = "home" | "browse" | "doc" | "new";
/** The open document, kept in this browser between Saves (and while the Scratchpad is shown). */
type Cached = { saved: Saved; path: string | null; dirty: boolean };
const RECENT_MAX = 5;
/** Handheld Setup's Animations, for Motion; index.css does the same for CSS through data-motion. */
const MOTION = { System: "user", On: "never", Off: "always" } as const;
/** Keypad keys whose type sound differs from a character's. */
const KEY_ROLE: Partial<Record<Key["k"], "enter" | "delete" | "space">> = { enter: "enter", backspace: "delete", delete: "delete" };

/** A keypad key's sound: the arrows move a selection, the rest type, and Enter carries more weight than a character. */
function keypadCue(k: Key) {
  if (k.k === "up" || k.k === "down" || k.k === "left" || k.k === "right")
    return cue("select", { direction: k.k === "up" || k.k === "left" ? "back" : "forward", emphasis: "subtle" });
  cue("type", { key: KEY_ROLE[k.k] ?? "printable", emphasis: k.k === "enter" ? "normal" : "subtle" });
}

/** The Scratchpad always has a Calculator page and a Graphs page (A Calculate, B Graph). */
function withScratchPages(doc: CasDocument): CasDocument {
  const pages = doc.pages.slice();
  if (!pages.some((p) => p.kind === "calculator")) pages.unshift(newPage("calculator"));
  if (!pages.some((p) => p.kind === "graphs")) pages.push(newPage("graphs"));
  // The Graph page is the same one for good, so one from before with nothing on it takes a new page's colours.
  const empty = (p: GraphsPage) => [p.functions, p.relations, p.parametrics, p.des, p.sequences, p.customPlots, p.scatters].every((l) => !l?.length);
  pages.forEach((p, i) => p.kind === "graphs" && !p.numbered && empty(p) && (pages[i] = { ...p, numbered: true }));
  return { ...doc, title: "Scratchpad", pages };
}
const freshScratch = (): Saved => ({ doc: withScratchPages(newDocument()), settings: docDefaults(), definitions: [] });

/**
 * Whether what's running is the student's own press or click, whose changes React has on the page before anything
 * else happens. An answer's, a timer's or a drag's get there a moment later.
 */
const pressed = () => window.event !== undefined && !/^(message|pointermove|mousemove|touchmove|wheel)$/.test(window.event.type);

/** What went wrong, for an error dialog. */
const errorText = (err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  return message.startsWith("Error") ? message : `Error: ${message}`;
};
const stem = (name: string) => name.replace(/\.tns$/i, "");

/** A Graphs or Geometry page as it's drawn: with Display Digits Auto as the document's. */
/** A number with no exact form as Analyze Conics writes it: in Approximate mode in the page's Display Digits, not the document's (checked on a real CX II CAS). */
const conicDecimal = (p: GraphsPage, settings: Settings) => (v: number) => (settings.mode === "approx" ? pageNumber(p, v) : formatFloat(v, settings.digits));
const withDigits = <P extends GraphsPage | GeometryPage>(p: P, settings: Settings): P => (p.gsettings?.digits === "Auto" ? { ...p, gsettings: { ...p.gsettings, digits: digitsOf(p, settings) } } : p);

/** A Graphs page's functions defined again where a list they name (a in a·x) has come or gone since. Whether any was. */
async function defineLists(e: CasEngine, page: GraphsPage, settings: Settings): Promise<boolean> {
  let any = false;
  for (const f of page.functions) {
    const d = await listDefinition(e.giac, e.saved, page.id, f, settings).catch(() => null);
    if (!d) continue;
    any = true;
    await e.giac(d);
    e.remember(d);
  }
  return any;
}

/**
 * A problem's Graphs pages' own copies of their curves (graphs/definitions.ts), in the engine
 * holding that problem's variables: on opening, and whenever the problem is shown again (an
 * opened .tns brings no engine definitions for its other problems, so their pages had none).
 * Those already among the engine's definitions came back with them.
 */
async function definePages(e: CasEngine, pages: Page[], problem: number, settings: Settings) {
  for (const pg of pages)
    if (pg.kind === "graphs" && problemOf(pg) === problem)
      for (const d of await pageDefinitions(pg, settings, e.giac)) {
        if (e.saved.includes(d)) continue;
        await e.giac(d);
        e.remember(d);
      }
  for (const pg of pages) if (pg.kind === "graphs" && problemOf(pg) === problem) await defineLists(e, pg, settings);
  // Its u1(n) for the rest of the problem, unless the name is already something (a student's own u1).
  const names = definedNames(e.saved);
  for (const pg of pages) {
    if (pg.kind !== "graphs" || problemOf(pg) !== problem) continue;
    const seqs = (pg.sequences ?? []).filter((s) => !names.has(`u${s.n}`));
    for (const d of await sequenceCalls(pg.id, pg.sequences ?? [], e.giac, settings)) {
      const call = /^u(\d+)\(/.exec(d)?.[1];
      if (!seqs.length || (call && !seqs.some((s) => s.n === Number(call)))) continue;
      await e.giac(d);
      e.remember(d);
    }
    for (const s of seqs) names.add(`u${s.n}`);
  }
}

/**
 * The whole calculator: one document, its pages, the engine, and the key
 * routing that sends every key press (keyboard or keypad) to the active
 * page, or to whichever menu or dialog is open over it.
 */
export function CasApp() {
  // The page's theme (screen/themes.ts), kept in this browser; picked in Settings.
  const [theme, setThemeState] = useState<ThemeId>(loadTheme);
  const look = THEMES[theme];
  /** The theme's layout: its header, the strip under the screen and where add-ons open (screen/layouts.tsx). */
  const layout: Layout = theme;
  const pickTheme = useCallback((id: ThemeId) => {
    setThemeState(id);
    saveTheme(id);
  }, []);
  /** Profiles: named sets of document settings and look (state/profiles.ts). */
  const [profiles, setProfiles] = useState<Profile[]>(loadProfiles);
  const [doc, setDoc] = useState<CasDocument>(newDocument);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [status, setStatus] = useState<EngineStatus>("loading");
  /**
   * A document's definitions are still going into the engine (opening it, or the
   * last visit's at start-up): its pages wait, or a Graphs page would sample its
   * curves before they're defined and stay blank.
   */
  const [definingDoc, setDefiningDoc] = useState(false);
  const engineReady = !definingDoc && (status === "ready" || status === "busy");
  const [progress, setProgress] = useState<EngineProgress | null>(null);
  // The first visit's loading screen stands in for the engine pill until it flies into its place.
  const [splash, setSplash] = useState(false);
  const enginePill = useRef<HTMLSpanElement>(null);
  const [error, setError] = useState<string | null>(null);
  /** The message of the ⚠ last clicked, while its dialog is open. */
  const [warning, setWarning] = useState<string[] | null>(null);
  /** What a program has drawn (DrawLine …), over the page under a bar that says Finished once it's done; any key closes it. */
  const [basicDraw, setBasicDraw] = useState<{ ops: DrawOp[]; done: boolean } | null>(null);
  const [menu, setMenu] = useState<{ items: Menu; state: MenuState } | null>(null);
  /** What each of the problem's variables holds, for the pictures beside them in menus: read again whenever one is defined. */
  const varKinds = useRef<VarKinds>(new Map());
  /** Opens a menu on its first item that isn't greyed, as the handheld does. */
  const showMenu = useCallback((menu: Menu) => {
    const items = withKinds(menu, varKinds.current);
    setMenu({ items, state: openMenuOn(items) });
  }, []);
  const [wizard, setWizard] = useState<WizardState | null>(null);
  // A pack's dialog closed by anything but its own buttons (Esc, Cancel, another dialog) answers null, once.
  const openDialog = wizard?.wizard;
  useEffect(
    () => () => {
      openDialog?.resolve?.(null);
      openDialog?.closed?.();
    },
    [openDialog],
  );
  /** What packs add (extend.ts): commands, key combinations, dialogs and events, lent to the Packs add-on. */
  const ext = useMemo(() => new Extensions(), []);
  const extVersion = useSyncExternalStore(ext.subscribe, ext.version);
  /** The templates palette's selected cell, or null when it's closed. */
  const [palette, setPalette] = useState<number | null>(null);
  /** Names with a definition, shown in bold wherever they appear. */
  const [defined, setDefined] = useState<ReadonlySet<string>>(new Set());
  const [catalog, setCatalog] = useState<CatalogState | null>(null);
  /** Variables in a new graph with no value yet: Create Sliders, a box ticked for each. */
  const [sliderPrompt, setSliderPrompt] = useState<SliderAsk | null>(null);
  /** Finance Solver while it's open; its values stay for the next opening. */
  const [finance, setFinance] = useState<FinanceState | null>(null);
  const engine = useRef<CasEngine | null>(null);
  /** The problem's variables, functions and programs as the var key and the context menus list them (names ending _ are the engine's own). */
  const userVars = useMemo(() => [...new Set([...defined, ...definedSources(engine.current?.saved ?? []).keys()])].filter((n) => !/_$/.test(n)).sort(byName), [defined]);
  const lastAns = useRef<Ast | undefined>(undefined);
  const samples = useRef<Samples[]>([]);
  /** The Graphs page's parametric, polar and scatter points, which Zoom – Fit takes in too. */
  const fitPoints = useRef<[number, number][]>([]);
  /** Entries being worked out, on a Calculator page or in Notes: what's typed meanwhile waits its turn (key-queue.ts). */
  const busy = useRef(0);
  const waiting = useRef(new KeyQueue());
  /** What's running has waited its turn already, or is a key's own doing. */
  const passing = useRef(false);
  /** Bumped when an entry ends and as each waiting key is done, so the next is given the page as that left it. */
  const [turn, setTurn] = useState(0);
  /** Something is done but not on the page yet: a key taken now would work on the page before it, and undo it. */
  const settling = useRef(false);
  const settle = useCallback(() => {
    settling.current = true;
    setTurn((n) => n + 1);
  }, []);
  /** An entry has taken a moment: the screen says so. */
  const [long, setLong] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const screenBox = useRef<HTMLDivElement>(null);
  // Read out through the live region; n changes so a repeat is read again.
  const [said, setSaid] = useState({ text: "", n: 0 });
  const say = useCallback((text: string) => setSaid((s) => ({ text, n: s.n + 1 })), []);
  const { trigger: haptic } = useWebHaptics();
  // A focus ring for keyboard focus only: clicking a key also focuses the calculator.
  const pointerFocus = useRef(false);
  /** Phones and portrait tablets, where the keypad sits under the screen and goes compact. */
  const narrow = useMedia("(max-width: 1023.98px)");
  /** A touch screen, which can have no keyboard but its own on-screen one. */
  const touch = useMedia("(pointer: coarse)");
  /** The hidden text box that brings up a touch screen's own keyboard, and what's in it. */
  const deviceKb = useRef<HTMLInputElement>(null);
  const deviceKbText = useRef("");
  const [deviceKbUp, setDeviceKbUp] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);

  // The handheld around the document: home screen, My Documents, the open file.
  const [view, setView] = useState<View>("home");
  const [homeSel, setHomeSel] = useState<HomeSel>(HOME_START);
  const [browse, setBrowse] = useState<BrowseState>(BROWSE_START);
  const [fileList, setFileList] = useState<files.FileRecord[]>([]);
  /** The Scratchpad is on screen (it saves itself); otherwise a document. */
  const [isScratch, setIsScratch] = useState(true);
  /** The document's path in My Documents; null until it's first saved. */
  const [openPath, setOpenPath] = useState<string | null>(null);
  /** Changed since it was last saved (the * before the title, as on the handheld). */
  const [dirty, setDirty] = useState(false);
  /** The assistant thread whose document is open (it made, opened or worked on it); null for the student's own. */
  const [docOwner, setDocOwner] = useState<string | null>(null);
  /** The assistant's highlights (screen/highlights.ts): shown on their pages, never saved. */
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const docOwnerRef = useRef<string | null>(null);
  const own = useCallback((thread: string | null) => {
    docOwnerRef.current = thread;
    setDocOwner(thread);
  }, []);
  /** Tells whoever asked for a save what came of its Save As: true once it's saved, false when it failed or was cancelled. */
  const saveAsked = useRef<((saved: boolean) => void) | null>(null);
  const scratchWarned = useRef(false);
  const [setup, setSetupState] = useState<Setup>(loadSetup);
  useEffect(() => setSounds(setup.sounds), [setup.sounds]);
  useEffect(() => setVolume(setup.volume), [setup.volume]);
  /** Handheld Setup's answer, or a change in the page's Settings: saved at once. */
  const applySetup = useCallback((next: Setup) => {
    // The Enter or click that made the change is a gesture, which some browsers need before they play anything.
    // Sounds just turned on say so.
    const wasOn = loadSetup().sounds;
    if (next.sounds)
      void unlockSounds().then((ok) => {
        if (!ok || wasOn) return;
        setSounds(true);
        cue("toggle");
      });
    setSetupState(next);
    setPref("setup", next);
  }, []);
  // A first visit on a phone asks which keypad (screen/keypad-choice.tsx), as Compact isn't everyone's: not
  // over a lesson or shared document's link (it asks next time), nor once a setup is saved. ?welcome asks anywhere.
  const [askKeypad, setAskKeypad] = useState(
    () => !PTT && (new URLSearchParams(location.search).has("welcome") || (isPhone() && !location.hash && pref("setup", null) === null && !pref("keypadAsked", false))),
  );
  // Python is off until it's turned on (python/enable.tsx): what needs it waits here while the student is asked.
  const [pyAsk, setPyAsk] = useState<(() => void) | null>(null);
  const pyFirst = useCallback((kind: string, go: () => void) => {
    if ((kind === "python" || kind === "pyshell") && !PTT?.noPython && !pythonOn()) setPyAsk(() => go);
    else go();
  }, []);
  /**
   * Applying a profile: its document settings go into this document and become
   * what new documents start with, and its theme and maths face are picked.
   * Press-to-Test keeps the angle it was entered with.
   */
  const applyProfile = useCallback(
    (id: string) => {
      const p = profiles.find((x) => x.id === id);
      if (!p) return;
      const next: Settings = PTT ? { ...p.settings, angle: PTT.angle } : p.settings;
      setSettings(next);
      void engine.current?.applySettings(next);
      setPref("docDefaults", next);
      pickTheme(p.theme);
      applySetup({ ...setup, mathFont: p.mathFont });
    },
    [profiles, setup, pickTheme, applySetup],
  );
  const addProfile = useCallback(
    (name: string) => {
      const next = [...profiles, captureProfile(name, settings, theme, setup.mathFont)];
      setProfiles(next);
      saveProfiles(next);
    },
    [profiles, settings, theme, setup.mathFont],
  );
  const updateProfile = useCallback(
    (id: string) => {
      const next = profiles.map((p) => (p.id === id ? captureProfile(p.name, settings, theme, setup.mathFont, p.id) : p));
      setProfiles(next);
      saveProfiles(next);
    },
    [profiles, settings, theme, setup.mathFont],
  );
  const removeProfile = useCallback(
    (id: string) => {
      const next = profiles.filter((p) => p.id !== id);
      setProfiles(next);
      saveProfiles(next);
    },
    [profiles],
  );
  const [recent, setRecent] = useState<string[]>(() => pref<string[]>("recent", []));
  /** The Page Sorter's chosen page, while it's open. */
  const [sorter, setSorter] = useState<number | null>(null);
  /** Custom Split is moving a layout's divider. */
  const [splitting, setSplitting] = useState(false);
  /** An empty layout region waiting for the app chosen in the add-page menu. */
  const fillTarget = useRef<{ group: number; slot: number } | null>(null);
  /** Edit ▸ Copy and Cut: the latest render's (they read the selection). */
  const editOps = useRef({ copy: () => {}, cut: () => {} });
  /** Something has been cut or copied here: until then the ctrl menus grey Paste, as the handheld does. */
  const clipUsed = useRef(false);
  /** A Notes page in another region gets its own handle, so the active one's isn't replaced. */
  const otherNotes = useRef<NotesApi | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; lines: string[]; ok: () => void; buttons?: Choice[]; /** Esc, where the last button isn't Cancel. */ cancel?: () => void } | null>(null);

  // Sounds for what the whole shell sees: the engine coming up (once: switching
  // problems restarts it too) or failing, an error box, and menus and dialogs opening and closing.
  const engineUp = useRef(false);
  useEffect(() => {
    if (status === "failed") cue("error", { emphasis: "strong" });
    else if (status !== "loading" && !engineUp.current) {
      engineUp.current = true;
      cue("ready", { emphasis: "strong" });
    }
  }, [status]);
  // A long computation: a soft loading cue once it has taken a moment, then ready when it's done.
  const slow = useRef(false);
  useEffect(() => {
    if (status !== "busy") {
      if (slow.current && status === "ready") cue("ready", { emphasis: "subtle" });
      slow.current = false;
      return;
    }
    const t = setTimeout(() => {
      slow.current = true;
      cue("loading", { emphasis: "subtle" });
    }, 800);
    return () => clearTimeout(t);
  }, [status]);
  useEffect(() => {
    if (error) cue("error");
  }, [error]);
  const overlay = Boolean(menu || wizard || confirm || catalog || palette !== null);
  const overlayWas = useRef(overlay);
  useEffect(() => {
    if (overlay === overlayWas.current) return;
    overlayWas.current = overlay;
    cue(overlay ? "open" : "close", { emphasis: "subtle" });
  }, [overlay]);
  // Moving between pages, the way they're numbered.
  const pageWas = useRef(doc.active);
  useEffect(() => {
    if (doc.active !== pageWas.current) cue("navigate", { direction: doc.active < pageWas.current ? "back" : "forward", emphasis: "subtle" });
    pageWas.current = doc.active;
  }, [doc.active]);
  // Packs listening for page changes (extend.ts).
  const shownKind = view === "doc" ? (doc.pages[doc.active]?.kind ?? null) : null;
  useEffect(() => ext.emit("pageChanged", { page: doc.active, kind: shownKind }), [ext, doc.active, shownKind]);
  const [dragging, setDragging] = useState(false);
  const uploadInput = useRef<HTMLInputElement>(null);
  /** doc ▸ Insert ▸ Image's file picker (data/image.ts). */
  const imageInput = useRef<HTMLInputElement>(null);
  /** The next change to doc is an opening, not an edit: don't write it back. */
  const skipSave = useRef(false);
  /** New Document asked which app to start with: ADD_PAGE's answer makes the document. */
  const creatingNew = useRef(false);
  // A document never saved sits above My Documents, as on the handheld.
  const unsaved = !isScratch && openPath === null;
  const rows = useMemo(() => [...(unsaved ? [UNSAVED_ROW] : []), ...visibleRows(fileList, browse)], [fileList, browse, unsaved]);
  const browseState = (): BrowseMenuState => {
    const r = rows[browse.sel];
    return { row: !r || r.path === files.ROOT ? "root" : r.path === UNSAVED ? "unsaved" : r.folder ? "folder" : "file", open: Boolean(r && browse.open.includes(r.path)), clip: Boolean(browse.clip) };
  };
  /** Opening a row: a file loads, the unsaved document is just shown again. */
  const openRow = (path: string) => (path === UNSAVED ? setView("doc") : void openFile(path));
  const refreshFiles = useCallback(async () => setFileList(await files.all()), []);
  const hap = useCallback((t: Parameters<typeof haptic>[0]) => setup.haptics && haptic(t), [setup.haptics, haptic]);
  useEffect(() => {
    const root = document.documentElement;
    if (setup.motion === "System") delete root.dataset.motion;
    else root.dataset.motion = setup.motion.toLowerCase();
  }, [setup.motion]);
  // The screen's maths face, read by the screen's CSS and by the canvas and SVG that draw maths themselves.
  useEffect(() => applyMathFont(setup.mathFont), [setup.mathFont]);

  // Python: the worker's state, the input() prompt waiting for an answer, and what a program has drawn.
  const [py, setPy] = useState<{ status: PyStatus; prompt: string | null; canvas: DrawOp[] | null }>({
    status: "off",
    prompt: null,
    canvas: null,
  });
  const pyEditor = useRef<HTMLTextAreaElement | null>(null);
  /** The Program Editor's text box, and where Find or Go to Line moved its caret from (Go Back). */
  const prgEditor = useRef<HTMLTextAreaElement | null>(null);
  const prgBack = useRef<number | null>(null);
  /** The Shell page the running program prints to. */
  const pyShell = useRef<number | null>(null);

  const restored = useRef(false);
  /** The Scratchpad's definitions are back in the engine (Start Up In waits for it before opening another document). */
  const startupReady = useRef<Promise<void>>(Promise.resolve());
  /** The problem whose definitions the engine holds now. */
  const shownProblem = useRef(1);
  /** The saved document's problem until that document is on screen (the first render still shows the default one). */
  const opening = useRef<number | null>(null);
  useEffect(() => {
    // Pick up the document from this browser's last visit, if there is one.
    const loaded = load();
    const saved = loaded ? { ...loaded, doc: withScratchPages(loaded.doc) } : null;
    const fresh = saved ? null : freshScratch();
    const e = new CasEngine(saved?.settings ?? fresh!.settings);
    engine.current = e;
    if (saved) {
      // The engine is given the active problem's definitions below: no swap on opening.
      shownProblem.current = problemOf(saved.doc.pages[saved.doc.active]);
      opening.current = shownProblem.current;
      setDefiningDoc(true);
      setDoc(saved.doc);
      setSettings(saved.settings);
      startupReady.current = e
        .restore(saved.definitions)
        .then(async () => {
          // Each Graphs page's own names, for documents saved before pages had them.
          await definePages(e, saved.doc.pages, shownProblem.current, saved.settings);
        })
        .finally(() => setDefiningDoc(false));
      setDefined(definedNames(saved.definitions));
    }
    else {
      setDoc(fresh!.doc);
      setSettings(fresh!.settings);
    }
    restored.current = true;
    skipSave.current = true;
    void refreshFiles();
    const unsubscribe = e.onStatus(setStatus);
    const unsubscribeProgress = e.onProgress(setProgress);
    return () => {
      unsubscribe();
      unsubscribeProgress();
      e.dispose();
    };
  }, []);

  // Every change is kept 400 ms later: the Scratchpad in this browser's
  // storage, a document in the cache (it reaches My Documents on Save).
  // Opening a document isn't a change.
  const current = useRef({ doc, settings, openPath, isScratch, dirty });
  current.current = { doc, settings, openPath, isScratch, dirty };
  /**
   * The values of the variables whose definition names another (b:=a^2), as the engine holds them,
   * by storedValueKey (tns/sym.ts): read once the engine has them, so a saved or exported document
   * keeps b as 25, as the handheld does, and not as a^2 (which would follow a changed later).
   */
  const storedValues = useRef(new Map<string, string>());
  /** The engine's definitions as a document keeps them: each such variable as its value. */
  const engineDefs = useCallback(() => withStoredValues(engine.current?.saved ?? [], storedValues.current), []);
  const snapshot = useCallback((): Saved => {
    const { doc: d, settings: st } = current.current;
    return { doc: d, settings: st, definitions: engineDefs() };
  }, [engineDefs]);
  useEffect(() => {
    const e = engine.current;
    if (!e || !engineReady) return;
    const defs = e.saved;
    const wanted = [...storesToValue(defs)].map(([name, i]) => [name, storedValueKey(defs, i)] as const);
    // Only what the definitions still need is kept (another problem's went into the document as it was left).
    storedValues.current = new Map(wanted.flatMap(([, key]) => (storedValues.current.has(key) ? [[key, storedValues.current.get(key)!]] : [])));
    let gone = false;
    void (async () => {
      for (const [name, key] of wanted) {
        if (gone) return;
        if (storedValues.current.has(key)) continue;
        // The value as stored (eval one level: c:=x^2+q stays x^2+q after q:=2), as text.
        const m = /^"([\s\S]*)"$/.exec((await e.giac(`string(eval(${name},1))`)).trim());
        const value = m?.[1]!.replace(/""/g, '"');
        // A decimal is left as it was worked out: Giac's text has fewer digits than the engine holds. Not in a list
        // (ys:=xs*1.5), which a .tns's plot needs the numbers of: that has the 14 digits the handheld keeps.
        const list = value?.startsWith("[") && /\d\.|\.\d/.test(value) ? listDigits(value, (await e.giac(`evalf(eval(${name},1),17)`)).trim()) : null;
        if (list && !gone) {
          storedValues.current.set(key, list);
          continue;
        }
        if (gone || !value || /error/i.test(value) || /\d\.\d|(^|\D)\.\d/.test(value)) continue;
        storedValues.current.set(key, value);
      }
    })();
    return () => {
      gone = true;
    };
  }, [defined, engineReady]);
  // My Documents ▸ Back Up Everything: every document and the Scratchpad, the open one as it is now, saved or not.
  const backupAll = useCallback(() => {
    const c = current.current;
    const scratch = c.isScratch ? snapshot() : load();
    return files.backupAll(scratch ? { "Scratchpad.axiom": scratch } : {}, !c.isScratch && c.dirty && c.openPath ? { path: c.openPath, saved: snapshot() } : undefined);
  }, [snapshot]);
  const downloadBackup = useCallback(
    () =>
      void backupAll()
        .then((zip) => {
          download(new Blob([zip as BlobPart], { type: "application/zip" }), `Axiom backup ${new Date().toLocaleDateString("en-CA")}.zip`);
          // A test's own files aren't the student's documents.
          if (!PTT) setPref("backedUp", Date.now());
          toast.success("Backup downloaded");
        })
        .catch((err: unknown) => toast.error(`Couldn't make the backup: ${(err as Error).message}`)),
    [backupAll],
  );
  const writeNow = useCallback(async () => {
    const c = current.current;
    if (c.isScratch) {
      // Told once a session: the Scratchpad keeps working, it just isn't kept.
      if (save(snapshot())) scratchpadKept();
      else if (!scratchWarned.current) {
        scratchWarned.current = true;
        toast.error("The Scratchpad couldn't be saved: browser storage is full");
      }
    }
    else setPref("current", { saved: snapshot(), path: c.openPath, dirty: c.dirty } satisfies Cached);
  }, [snapshot]);
  /** The document and settings the last run below saw: a change is only unsaved work if it changes what the file holds. */
  const seen = useRef({ doc, settings });
  useEffect(() => {
    const before = seen.current;
    seen.current = { doc, settings };
    if (!restored.current) return;
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    // Moving between pages, or an opened file's variables going into the engine, is kept but isn't a change (state/dirty.ts).
    if (!current.current.isScratch && (JSON.stringify(settings) !== JSON.stringify(before.settings) || changesContent(before.doc, doc))) {
      setDirty(true);
      current.current.dirty = true;
    }
    const t = setTimeout(() => void writeNow(), 400);
    return () => clearTimeout(t);
  }, [doc, settings, writeNow]);

  const page = doc.pages[doc.active];
  // The kind of page on screen, as a bug report gives it (screen/footer.tsx).
  const pageApp = !page ? "none" : page.kind === "graphs" && page.view === "3d" ? "3D Graphing" : PAGE_APPS[page.kind];
  // The assistant's highlights that still match what they marked, and those on the page on screen.
  const shownHighlights = useMemo(() => liveHighlights(doc, highlights), [doc, highlights]);
  const pageHighlights = useMemo(() => shownHighlights.filter((h) => h.pageId === page?.id), [shownHighlights, page?.id]);
  // Function numbers in use across the problem: every Graphs page's, and
  // f1, f2 … defined anywhere (the Calculator, a regression). The next graph
  // takes the lowest free one.
  const takenFns = useMemo(() => {
    const out = new Set<number>();
    for (const name of defined) {
      const m = /^f(\d+)$/.exec(name);
      if (m) out.add(Number(m[1]));
    }
    const here = problemOf(doc.pages[doc.active]);
    for (const pg of doc.pages) if (pg.kind === "graphs" && problemOf(pg) === here) for (const f of pg.functions) out.add(f.n);
    return out;
  }, [defined, doc.pages, doc.active]);

  // Each problem has its own variables: moving to a page of another problem
  // puts the current problem's definitions in the document, restarts the
  // engine and replays the other problem's.
  const activeProblem = problemOf(doc.pages[doc.active]);
  const latestDoc = useRef(doc);
  latestDoc.current = doc;
  useEffect(() => {
    const e = engine.current;
    // A document just opened: its problem is already in the engine, so no swap. The flag is spent
    // either way: when the opened document's problem was the one already shown this effect doesn't
    // run for it, and a flag left over swallowed the next real switch (a new problem kept the old one's variables).
    if (opening.current !== null) {
      const opened = opening.current;
      opening.current = null;
      if (opened === activeProblem) return;
    }
    const from = shownProblem.current;
    if (!e || from === activeProblem) return;
    // An entry still being worked out is the other problem's.
    e.stop();
    shownProblem.current = activeProblem;
    const leaving = engineDefs();
    const arriving: string[] = latestDoc.current.problems?.[String(activeProblem)] ?? [];
    setDoc((d) => {
      const problems: Record<string, string[]> = { ...(d.problems ?? {}), [String(from)]: leaving };
      delete problems[String(activeProblem)];
      return { ...d, problems };
    });
    lastAns.current = undefined;
    // The problem's pages wait for its variables and curves, as on opening (a Graphs page sampled before would stay blank).
    setDefiningDoc(true);
    void (async () => {
      try {
        await e.clearAll();
        await e.restore(arriving);
        await definePages(e, latestDoc.current.pages, activeProblem, current.current.settings);
        setDefined(definedNames(e.saved));
        await applyPending(activeProblem);
      } finally {
        setDefiningDoc(false);
      }
    })();
  }, [activeProblem]); // eslint-disable-line react-hooks/exhaustive-deps

  // A stored Geometry measurement keeps its variable up to date: name:=value
  // goes to the engine once the figure settles (not on every step of a drag).
  const storedGeo = useMemo(() => {
    const out: [string, string][] = [];
    for (const pg of doc.pages) {
      // What's measured on a graph is in its Graphing Angle, on a Geometry page in its Geometry Angle.
      const objects = pg.kind === "geometry" ? pg.objects : pg.kind === "graphs" ? (pg.geo?.objects ?? []) : [];
      if ((pg.kind !== "geometry" && pg.kind !== "graphs") || problemOf(pg) !== activeProblem || !objects.some((o) => (o.kind === "measure" || o.kind === "calc") && o.store)) continue;
      const angles = pg.kind === "graphs" ? graphMeasures(pg, settings.angle) : { angle: geoAngleOf(pg, settings.angle), graphAngle: graphAngleOf(pg, settings.angle) };
      const shapes = resolveGeo(objects, { vars: Object.fromEntries((pg.sliders ?? []).map((sl) => [sl.name, sl.value])), ...angles });
      for (const o of objects) {
        const s = shapes.get(o.id);
        if ((o.kind === "measure" || o.kind === "calc") && o.store && s?.t === "value" && Number.isFinite(s.value))
          out.push([o.store, String(Math.abs(s.value) < 1e-10 ? 0 : Number(s.value.toPrecision(12)))]);
      }
    }
    return out;
  }, [doc.pages, activeProblem, settings.angle]);
  const sentGeo = useRef(new Map<string, string>());
  useEffect(() => {
    // A document (or a problem) being opened puts its own definitions in the engine: what was sent before is gone, and what's sent now would be too.
    if (!engineReady) sentGeo.current.clear();
    if (!engineReady || !storedGeo.length) return;
    const t = setTimeout(async () => {
      const e = engine.current;
      if (!e) return;
      for (const [name, value] of storedGeo) {
        const key = `${activeProblem}:${name}`;
        if (sentGeo.current.get(key) === value) continue;
        sentGeo.current.set(key, value);
        try {
          const r = await evaluate(`${name}:=${value}`, e.giac, { settings: current.current.settings });
          if (!r.ok) setError(r.error);
          else for (const d of definitionsOf(r)) e.remember(d);
        } catch (err) {
          setError(`Error: ${(err as Error).message}`);
        }
      }
      setDefined(definedNames(e.saved));
    }, 250);
    return () => clearTimeout(t);
  }, [storedGeo, activeProblem, engineReady]);

  /**
   * The problem's polar, parametric, relation and 3D graphs are its functions r1(θ), x1(t), rel1(x,y),
   * z1(x,y) … (graphs/variables.ts): defined as each is graphed, and again as its text changes. One the
   * student has defined since on the Calculator stays theirs until then. A graph taken off its page takes
   * its function with it, f1 too (checked on a real CX II CAS).
   */
  const sentCurves = useRef(new Map<string, string>());
  /** The page each graph's function was last on, by problem and name. */
  const curvePages = useRef(new Map<string, number>());
  useEffect(() => {
    if (!engineReady) sentCurves.current.clear();
    if (!engineReady) return;
    const graphs = doc.pages.filter((pg): pg is GraphsPage => pg.kind === "graphs" && problemOf(pg) === activeProblem);
    // A page as its file has it (xml) brought its variables with it, and what it graphs without a name is none.
    const curves = graphs.flatMap((pg) => (pg.xml ? [] : curveVariables(pg)));
    const held = new Set([...graphs.flatMap((pg) => curveVariables(pg).map((c) => c.name)), ...doc.pages.flatMap((pg) => (pg.kind === "datastats" && problemOf(pg) === activeProblem ? (pg.names?.functions ?? []) : []))]);
    const taken = [...curvePages.current].flatMap(([key, id]) => {
      const name = key.slice(`${activeProblem}:`.length);
      return key.startsWith(`${activeProblem}:`) && !held.has(name) && graphs.some((pg) => pg.id === id) ? [name] : [];
    });
    for (const pg of graphs) for (const c of curveVariables(pg)) curvePages.current.set(`${activeProblem}:${c.name}`, pg.id);
    if (!curves.length && !taken.length) return;
    let gone = false;
    void (async () => {
      const e = engine.current;
      if (!e) return;
      for (const name of taken) {
        const key = `${activeProblem}:${name}`;
        const r = definedFunctions(e.saved).has(name) ? await evaluate(`DelVar ${name}`, e.giac, { settings: current.current.settings }).catch(() => null) : null;
        if (gone) return;
        curvePages.current.delete(key);
        sentCurves.current.delete(key);
        if (r?.ok) for (const d of definitionsOf(r)) e.remember(d);
        setDefined(definedNames(e.saved));
      }
      // Two pages with an r1 each: the first page's is the problem's.
      for (const c of curves.filter((v, i) => curves.findIndex((o) => o.name === v.name) === i)) {
        const key = `${activeProblem}:${c.name}`;
        const was = sentCurves.current.get(key);
        if (was === c.text) continue;
        // There already as the document opens, or a variable of the student's own; an f1 typed on the page is stored as it's entered.
        if (definedNames(e.saved).has(c.name) && (was === undefined || /^f\d/.test(c.name) || !definedFunctions(e.saved).has(c.name))) {
          sentCurves.current.set(key, c.text);
          continue;
        }
        const r = await evaluate(`Define ${c.name}(${c.params})=${c.text}`, e.giac, { settings: current.current.settings }).catch(() => null);
        if (gone) return;
        sentCurves.current.set(key, c.text);
        if (!r?.ok) continue;
        for (const d of definitionsOf(r)) e.remember(d);
        // At once: another change may come before the rest are in.
        setDefined(definedNames(e.saved));
      }
    })();
    return () => {
      gone = true;
    };
  }, [doc.pages, activeProblem, engineReady]);

  /**
   * What the problem's Data & Statistics pages plot by hand is variables of the problem: f1(x), v1 and
   * m1 (data/plotted.ts). A new one is named, then sent; each is sent again when
   * what it stands for changes, and one the student has stored something else in is plotted as that.
   */
  const sentPlotted = useRef(new Map<string, { text: string; def: string }>());
  useEffect(() => {
    if (!engineReady) sentPlotted.current.clear();
    const mine = doc.pages.filter((pg): pg is DataStatsPage => pg.kind === "datastats" && problemOf(pg) === activeProblem && Boolean(pg.names || pg.functions || pg.values || pg.movable));
    if (!engineReady || !mine.length) return;
    let gone = false;
    const t = setTimeout(async () => {
      const e = engine.current;
      if (!e) return;
      const held = new Set(mine.flatMap((pg) => plotted(pg).map((v) => v.name)));
      const unnamed = mine.find((pg) => namePlotted(pg, () => false) !== pg);
      if (unnamed) {
        // One page at a time: the next takes its names once this one has its own.
        const fns = takenFns;
        const have = definedNames(e.saved);
        updatePage(unnamed.id, (q) => (q.kind === "datastats" ? namePlotted(q, (n) => have.has(n) || held.has(n) || (n.startsWith("f") && fns.has(Number(n.slice(1))))) : q));
        return;
      }
      let stored = false;
      for (const pg of mine)
        for (const v of plotted(pg)) {
          const key = `${activeProblem}:${v.name}`;
          const def = () => definitionsFor(e.saved, v.name).join("\n");
          const was = sentPlotted.current.get(key);
          const now = def();
          if (was && was.def !== now && v.kind !== "movable" && was.text === v.text) {
            // Stored by hand since: what it now says is plotted (deleted, the plot stays as it is).
            const own = definedFunctions(e.saved).get(v.name);
            const value = v.fn ? (own?.params.join() === "x" ? (own.source ?? own.body) : undefined) : now && Number((await e.giac(`evalf(${giacName(v.name)},15)`)).trim());
            if (gone) return;
            const text = typeof value === "number" ? (Number.isFinite(value) ? String(value) : undefined) : value || undefined;
            sentPlotted.current.set(key, { text: text ?? v.text, def: now });
            if (text !== undefined && text !== v.text) updatePage(pg.id, (q) => (q.kind === "datastats" ? { ...replot(q, v.name, text), xml: undefined } : q));
            continue;
          }
          let entry: string;
          if (v.fn) {
            if (was ? was.text === v.text : now) {
              if (!was) sentPlotted.current.set(key, { text: v.text, def: now });
              continue;
            }
            entry = `Define ${v.name}(x)=${v.text}`;
          } else {
            const at = v.kind === "movable" ? Number(v.text) : Number((await e.giac(`evalf(${translate(parse(v.text), current.current.settings).giac},15)`).catch(() => "")).trim() || NaN);
            if (gone) return;
            const value = `${giacName(v.name)}:=${decimalText(at)}`;
            // The value it has already: as it came in with the document, or was last sent.
            const same = Number(now.split(":=")[1]?.trim() || NaN);
            // Deleted by hand: it stays so while what's plotted is the same.
            if (!now && was?.text === v.text) continue;
            if (!Number.isFinite(at) || Math.abs(same - at) <= 1e-12 * Math.abs(at)) {
              sentPlotted.current.set(key, { text: v.text, def: now });
              continue;
            }
            void e.giac(value);
            e.remember(value);
            stored = true;
            sentPlotted.current.set(key, { text: v.text, def: def() });
            continue;
          }
          const r = await evaluate(entry, e.giac, { settings: current.current.settings }).catch(() => null);
          if (gone) return;
          if (r?.ok) for (const d of definitionsOf(r)) e.remember(d);
          stored = true;
          sentPlotted.current.set(key, { text: v.text, def: def() });
        }
      if (stored) setDefined(definedNames(e.saved));
      // At once, but for a line being dragged.
    }, press.current.held ? 250 : 0);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [doc.pages, defined, activeProblem, engineReady]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * The problem's variables a Geometry page's Calculate results and
   * conditions use (not its own sliders): read from the engine whenever the
   * problem's variables change, for the page to work them out as it moves.
   */
  const [geoEnv, setGeoEnv] = useState<Record<string, number>>({});
  const geoNeeds = useMemo(() => {
    // Every construction in the problem (a Graphs page's too, whose sliders are the problem's variables), so the assistant can read any page's values.
    const names = new Set<string>();
    for (const pg of doc.pages) {
      if (problemOf(pg) !== activeProblem) continue;
      const objects = pg.kind === "geometry" ? pg.objects : pg.kind === "graphs" ? (pg.geo?.objects ?? []) : [];
      if (pg.kind === "graphs" || pg.kind === "geometry") for (const n of conditionNames(pg)) names.add(n);
      for (const o of objects) {
        for (const src of [o.cond?.show, o.cond?.line, o.cond?.fill, o.kind === "calc" ? o.expr : undefined]) if (src) for (const n of freeNames(src)) names.add(n);
        if (o.kind === "calc") for (const v of Object.values(o.vars)) if (v.startsWith("=")) names.add(v.slice(1));
      }
    }
    // A Geometry page's own sliders win over these where they share a name (GeometryApp lays them over the top).
    return [...names].sort().join(",");
  }, [doc.pages, activeProblem]);
  useEffect(() => {
    // Not status: reading them makes the engine busy then ready again, which would read them again, for ever.
    if (!engineReady || !geoNeeds) return;
    let gone = false;
    void (async () => {
      const e = engine.current;
      if (!e) return;
      const out: Record<string, number> = {};
      for (const n of geoNeeds.split(",")) {
        if (!defined.has(n)) continue;
        try {
          const v = Number((await e.giac(`evalf(${RENAME_IN[n] ?? n})`)).trim());
          if (Number.isFinite(v)) out[n] = v;
        } catch {
          // Not a number: left out, so what uses it is undefined.
        }
      }
      if (!gone) setGeoEnv(out);
    })();
    return () => {
      gone = true;
    };
  }, [geoNeeds, defined, engineReady]);

  /**
   * An imported document's variables (a:=3, Define f1(x)=…) go into the
   * engine the first time their problem is shown, then leave pendingSym.
   */
  const applyPending = useCallback(async (problem: number) => {
    const e = engine.current;
    const stmts = latestDoc.current.pendingSym?.[String(problem)];
    if (!e || !stmts?.length) return;
    // A Graphs page's own sequences are in already, by their terms (definePages): the file's u1 is only how it's worked out.
    const sequences = new Set(latestDoc.current.pages.flatMap((pg) => (pg.kind === "graphs" && problemOf(pg) === problem ? (pg.sequences ?? []).map((s) => `u${s.n}`) : [])));
    for (const stmt of stmts) {
      if (sequences.has(/^Define (u\d+)\(/.exec(stmt)?.[1] ?? "")) continue;
      try {
        const r = await evaluate(stmt, e.giac, { settings: current.current.settings });
        if (r.ok) for (const d of definitionsOf(r)) e.remember(d);
      } catch {
        // A variable the engine can't take is left out; the rest still come across.
      }
    }
    setDefined(definedNames(e.saved));
    setDoc((d) => {
      const pendingSym = { ...(d.pendingSym ?? {}) };
      delete pendingSym[String(problem)];
      return { ...d, pendingSym };
    });
  }, []);

  /** The Finance Solver, filled from the problem's tvm. variables (finance/finance-solver.tsx). */
  const openFinance = async () => {
    const e = engine.current;
    if (!e) return;
    const done = begin();
    try {
      const have = definedNames(e.saved);
      const values = new Map<string, string>();
      for (const name of TVM_VARS) {
        if (!have.has(name)) continue;
        const text = (await e.giac(giacName(name))).trim();
        values.set(name, /^-?\d+$/.test(text) ? text : (await e.giac(`evalf(${giacName(name)},15)`)).trim());
      }
      const { state, bad } = financeFrom(values);
      setFinance(state);
      if (bad) setError(`Error: ${bad} holds something the Finance Solver can't use, so its fields are back to where they start`);
    } finally {
      done();
    }
  };
  /** What the Finance Solver worked out, kept in its tvm. variables, all sent at once so whatever is entered next has them. */
  const storeFinance = (define: string[]) => {
    const e = engine.current;
    if (!e) return;
    for (const d of define) {
      void e.giac(d);
      e.remember(d);
    }
    setDefined(definedNames(e.saved));
    // The variables are the document's, though no page has changed.
    if (!current.current.isScratch) {
      setDirty(true);
      current.current.dirty = true;
    }
    void writeNow();
  };

  /**
   * Undo and redo, per page: the entry line, and history lines removed with
   * del. An evaluated line (or a function entered on a Graphs page) is a
   * wall: what it defined is already in the engine, so undo stops there.
   * A spreadsheet's and a plot's changes undo too, the engine following
   * (settleUndo).
   */
  const undo = useRef(new Map<number, UndoStacks>());
  /** The change being made comes from typing a character: a run of them undoes as one step. */
  const typing = useRef(false);
  /** The press of the pointer being held (0 for none): what one drag changes is one step. */
  const press = useRef({ n: 0, held: 0 });
  useEffect(() => {
    const down = () => (press.current.held = ++press.current.n);
    const up = () => (press.current.held = 0);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);
  const recordUndo = useCallback(
    (p: Page, n: Page) => recordStep(undo.current, p, n, typing.current, { press: press.current.held, definitions: (name) => definitionsFor(engine.current?.saved ?? [], name) }),
    [],
  );

  /** Update the active page, or the one with an id, if it's of the given kind. */
  const update = useCallback(
    <K extends Page["kind"]>(kind: K, fn: (p: Extract<Page, { kind: K }>) => Page, id?: number) => {
      if (!pressed()) settle();
      setDoc((d) => {
        const at = id === undefined ? d.active : d.pages.findIndex((q) => q.id === id);
        const p = d.pages[at];
        if (!p || p.kind !== kind) return d;
        const pages = d.pages.slice();
        let next = fn(p as Extract<Page, { kind: K }>);
        // An imported page's original XML no longer matches once what it holds is edited
        // (not when only its tool, selection or entry line changes).
        if ((next.kind === "graphs" || next.kind === "datastats" || next.kind === "notes" || next.kind === "geometry") && next.xml && editsContent(p, next)) next = { ...next, xml: undefined };
        recordUndo(p, next);
        pages[at] = next;
        return { ...d, pages };
      });
    },
    [recordUndo, settle],
  );

  /** Keeps something the student did for when the entry being worked out is done; false when it can be done now. */
  const hold = useCallback((run: () => void): boolean => {
    if (passing.current || (!busy.current && !waiting.current.size && !settling.current)) return false;
    waiting.current.push(run);
    return true;
  }, []);
  /** An entry begins: keys wait until the function given back is called, at its end. */
  const begin = useCallback(() => {
    busy.current++;
    const t = setTimeout(() => {
      setLong(true);
      say("Working. Esc stops it.");
    }, 800);
    return () => {
      clearTimeout(t);
      if (!--busy.current) setLong(false);
      settle();
    };
  }, [say, settle]);
  /** Another page of the document on screen, after what was typed before it. */
  const showPage = useCallback(
    (active: number) => {
      const show = () => setDoc((d) => ({ ...d, active }));
      if (!hold(show)) show();
    },
    [hold],
  );
  /** Esc, On or another document: the entries being worked out stop, and the keys behind them go. */
  const halt = useCallback(() => {
    waiting.current.clear();
    engine.current?.stop();
  }, []);
  useLayoutEffect(() => {
    settling.current = false;
  }, [turn]);
  // One waiting key at a time, each once the page shows what the one before it did.
  useEffect(() => {
    if (busy.current || definingDoc || !waiting.current.size) return;
    const t = setTimeout(() => {
      // Something came back since: they go on once the page shows it.
      if (settling.current || busy.current) return;
      // An error is shown instead of an answer: keys typed for what came after would only close it, or join the line it left.
      if (latest.current.error) return waiting.current.clear();
      passing.current = true;
      try {
        waiting.current.take()?.();
      } finally {
        passing.current = false;
        settle();
      }
    });
    return () => clearTimeout(t);
  }, [turn, definingDoc, settle]);

  /** Ctrl+Z (back) and Ctrl+Shift+Z or Ctrl+Y (forward) on the active page. */
  const settleUndo = useRef<(s: Settle) => void>(() => undefined);
  const stepUndo = useCallback((back: boolean) => {
    cue("navigate", { direction: back ? "back" : "forward", emphasis: "subtle" });
    let step: { from: CasDocument; to: CasDocument } | null = null;
    setDoc((d) => {
      // React runs this twice in development; the second run must not take a second step.
      if (step?.from === d) return step.to;
      step = { from: d, to: undoStep(d, back, undo.current, (s) => void setTimeout(() => settleUndo.current(s))) };
      return step.to;
    });
  }, []);
  const setCalc = useCallback((fn: (p: CalculatorPage) => CalculatorPage) => update("calculator", fn), [update]);
  const setGraphs = useCallback((fn: (p: GraphsPage) => GraphsPage) => update("graphs", fn), [update]);
  const setLists = useCallback((fn: (p: ListsPage) => ListsPage) => update("lists", fn), [update]);
  const setPython = useCallback((fn: (p: PythonPage) => PythonPage) => update("python", fn), [update]);
  const setData = useCallback((fn: (p: DataStatsPage) => DataStatsPage) => update("datastats", fn), [update]);
  const setGeo = useCallback((fn: (p: GeometryPage) => GeometryPage) => update("geometry", fn), [update]);
  // What the pointer is over on a Geometry page, and on a Data & Statistics page: the ctrl menu is for it, as on the handheld.
  const geoPointer = useRef<GeoUnder | undefined>(undefined);
  // Where the ctrl menu's Label puts a new label: by the pointer, as it was when the menu opened.
  const geoLabelPlace = useRef<Hang | undefined>(undefined);
  const dataPointer = useRef<DataUnder | undefined>(undefined);
  /** A Graphs page's construction (Geometry ▸ tools on the graph), changed as a Geometry page would be. */
  const setGraphGeo = useCallback(
    (fn: (p: GeometryPage) => GeometryPage) =>
      update("graphs", (g) => {
        const geo = geoOfGraph(g);
        const r = fn(geo);
        // Words made in Plane Geometry are the plane's; + and − zoom the plane there.
        const objects = writtenOn(geo.objects, r.objects, showsPlane(g));
        const plane = showsPlane(g) && r.view && r.view !== geo.view ? { plane: { ...g.plane, ...r.view } } : {};
        return { ...g, ...plane, geo: { objects, tool: r.tool ?? null, sel: r.sel ?? null, mode: r.mode ?? null, traced: r.traced, traceErased: r.traceErased, pinned: r.pinned } };
      }),
    [update],
  );
  /** Rotation and Dilation, once their object and centre are picked: the angle or scale factor. */
  const askGeoAmount = useCallback((tool: GeoTool, picked: string[]) => {
    const label = ASKS[tool];
    if (label)
      setWizard(
        openWizard({ kind: "wizard", title: GEO_TOOLS[tool], arrows: false, fields: [{ label, value: tool === "rotation" ? "90" : tool === "regpoly" ? "6" : "2" }], build: `geoamount:${tool}:${picked[0]}:${picked[1]}:{0}` }),
      );
  }, []);
  /** The window a Data & Statistics page is drawn in (its own, or the one fitting the data): what zoom works from. */
  const dataWindow = useRef<GraphWindow | null>(null);
  /** What the Data & Statistics page's lists turned out to be (text or numbers, which one is plotted), for its menu. */
  const dataInfo = useRef<DataInfo>(NO_INFO);
  /** A Lists formula waiting on Conflict Detected: the key that was entering it, and the letters asked about. */
  const listsConflict = useRef<{ key: Key; formula: string; names: string[] } | null>(null);
  /** Cells taken by Cut or Copy on a Lists page, rows of cells as typed, for Paste, and the text they put on the system clipboard. */
  const listsClip = useRef<{ cells: string[][]; text: string } | null>(null);
  /** The Notes editor's commands, for the keypad, its menu and the assistant. */
  const notesApi = useRef<NotesApi | null>(null);
  /** A Notes maths box worked out with the problem's variables; what it defines is defined for the problem. */
  const notesEvaluate = useCallback(async (text: string, approx: boolean) => {
    const e = engine.current;
    if (!e) return { ok: false, text: "Error: The engine isn't loaded" };
    const done = begin();
    try {
      const r = await e.entry((giac) => evaluate(text, giac, { settings: current.current.settings, approx }));
      if (!r.ok) return { ok: false, text: r.error };
      for (const d of definitionsOf(r)) e.remember(d);
      setDefined(definedNames(e.saved));
      return { ok: true, text: r.outputText, warn: r.warning?.text.join(" ") };
    } catch (err) {
      return { ok: false, text: errorText(err) };
    } finally {
      done();
    }
  }, [begin]);
  /** The problem's lists, for Data & Statistics' variable menus: named columns, and list variables in the engine. */
  const listNames = useCallback((): string[] => {
    const d = latestDoc.current;
    const problem = problemOf(d.pages[d.active]);
    const out = new Set<string>();
    for (const p of d.pages) if (p.kind === "lists" && problemOf(p) === problem) for (const c of p.cols) if (c.name) out.add(c.name);
    // With what a list worked out from others holds (seq(…), ys:=xs*2), which its definition doesn't show.
    for (const n of listVars(engineDefs()).keys()) out.add(n);
    return [...out].sort();
  }, [engineDefs]);
  /** Whether a list of the problem holds text (a categorical list), from its Lists & Spreadsheet column or its definition. */
  const listHoldsText = useCallback((name: string): boolean => {
    const d = latestDoc.current;
    const problem = problemOf(d.pages[d.active]);
    for (const p of d.pages)
      if (p.kind === "lists" && problemOf(p) === problem)
        for (const c of p.cols) if (c.name === name) return [...c.cells, ...(c.values ?? [])].some((v) => /"/.test(v ?? ""));
    return /"/.test(listVars(engineDefs()).get(name) ?? "");
  }, [engineDefs]);
  /** Update a page by id, whichever page is active (a Shell printing while another page is shown). */
  const updatePage = useCallback((id: number, fn: (p: Page) => Page) => {
    if (!pressed()) settle();
    setDoc((d) => ({ ...d, pages: d.pages.map((p) => (p.id === id ? fn(p) : p)) }));
  }, [settle]);
  const shellPrint = useCallback(
    (id: number, ...lines: ShellLine[]) =>
      updatePage(id, (p) => (p.kind === "pyshell" ? { ...p, lines: [...p.lines, ...lines].slice(-500) } : p)),
    [updatePage],
  );

  /**
   * A running program's Request and Text: the dialog waits for the student,
   * and closing it any other way than OK is a Break, as on the handheld.
   */
  const asking = useRef<((v: string | null) => void) | null>(null);
  const telling = useRef<(() => void) | null>(null);
  const programIO = useMemo<ProgramIO>(
    () => ({
      request: (prompt, text) =>
        new Promise<string | null>((resolve) => {
          asking.current = resolve;
          setWizard(openWizard({ kind: "wizard", title: text ? "Request String" : "Request", arrows: false, fields: [{ label: prompt || "Value:", value: "" }], build: "request:{0}" }));
        }),
      message: (text) =>
        new Promise<void>((resolve) => {
          telling.current = resolve;
          setWarning([text]);
        }),
      draw: (step) => setBasicDraw((d) => ({ ops: [...(d && !d.done ? d.ops : []), step as DrawOp], done: false })),
    }),
    [],
  );
  useEffect(() => {
    if (wizard || !asking.current) return;
    const answer = asking.current;
    asking.current = null;
    answer(null);
  }, [wizard]);
  useEffect(() => {
    if (warning || !telling.current) return;
    const done = telling.current;
    telling.current = null;
    done();
  }, [warning]);

  /** Put a line in the Calculator's entry line, replacing what's there, with the cursor at CARET if it has one. */
  const setEntry = useCallback((text: string) => setCalc((p) => ({ ...p, edit: insertText(emptyEdit(), text), sel: null })), [setCalc]);

  /** Refresh Libraries: every LibPub and LibPriv object in MyLib, defined here as lib\obj. */
  const refreshLibraries = useCallback(async () => {
    const e = engine.current;
    if (!e) return;
    const objs = await loadLibraries();
    let n = 0;
    for (const o of objs) {
      const siblings = objs.filter((x) => x.lib === o.lib).map((x) => x.def.name);
      const r = await evaluate(libraryDefinition(o, siblings), e.giac, { settings: current.current.settings });
      if (!r.ok) continue;
      for (const d of definitionsOf(r)) e.remember(d);
      n++;
    }
    setDefined(definedNames(e.saved));
    toast(n ? `${n} library object${n === 1 ? "" : "s"} ready to use as library\\name.` : "No library objects found in My Documents/MyLib.");
  }, []);

  /**
   * A Program Editor page for this text: the one already open for the name
   * if there is one; otherwise beside the page, as the handheld opens it (in
   * place of an editor showing a program that's stored as it is).
   */
  const openProgram = useCallback((o: { name: string; source: string; stored?: string; readOnly?: boolean; caret?: number }) => {
    const pageOf = (d: CasDocument) => d.pages.findIndex((p) => p.kind === "program" && p.name === o.name && problemOf(p) === problemOf(d.pages[d.active]));
    const place = { kind: "program" as const, id: newId(), name: o.name, source: o.source, stored: o.stored, readOnly: o.readOnly || undefined };
    setDoc((d) => {
      const at = pageOf(d);
      if (at >= 0) return { ...d, active: at };
      const here = d.pages[d.active];
      if (here?.kind === "program" && (here.readOnly || here.source === here.stored)) {
        const pages = d.pages.slice();
        pages[d.active] = { ...place, id: here.id, problem: here.problem };
        return { ...d, pages };
      }
      return splitWith(d, place);
    });
    prgBack.current = null;
    // The caret where the first statement goes (New), or at the start.
    setTimeout(() => {
      const el = prgEditor.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(o.caret ?? 0, o.caret ?? 0);
    }, 60);
  }, []);

  /** The Program Editor's page, changed (its message goes with any change). */
  const setProgram = useCallback((fn: (p: ProgramPage) => ProgramPage) => update("program", fn), [update]);

  /** Select line `n` (counting every line from 1) in the editor. */
  const selectProgramLine = (n: number) => {
    const el = prgEditor.current;
    if (!el) return;
    const from = prg.lineStart(el.value, n);
    const end = el.value.indexOf("\n", from);
    el.focus({ preventScroll: true });
    el.setSelectionRange(from, end < 0 ? el.value.length : end);
  };

  /**
   * Check Syntax (& Store): the first line that doesn't read is selected and
   * named in an Error; otherwise the definition is stored in the problem and
   * the header says so. True when it was stored.
   */
  const storeProgram = useCallback(
    async (p: ProgramPage, store: boolean): Promise<boolean> => {
      const bad = prg.syntaxError(p.source);
      if (bad) {
        setProgram((q) => ({ ...q, status: bad.message.replace(/^Error: /, "") }));
        setTimeout(() => selectProgramLine(bad.line), 0);
        setError(bad.message);
        return false;
      }
      if (!store) {
        // Check Syntax on its own says so in a dialog, and leaves the header as it was.
        setConfirm({ title: "Check Syntax", lines: ["No syntax errors found"], ok: () => undefined });
        return true;
      }
      const e = engine.current;
      if (!e) return false;
      const r = await evaluate(p.source, e.giac, { settings: current.current.settings, typed: true });
      if (!r.ok) {
        setProgram((q) => ({ ...q, status: r.error.replace(/^Error: /, "") }));
        setError(r.error);
        return false;
      }
      for (const d of definitionsOf(r)) e.remember(d);
      setDefined(definedNames(e.saved));
      const name = prg.nameOf(p.source) ?? p.name;
      setProgram((q) => ({ ...q, name, stored: p.source, status: `"${name}" stored successfully` }));
      cue("success");
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- selectProgramLine only reads the editor's ref
    [setProgram],
  );

  /** The Program Editor's dialogs, Recall Definition and Create Library Shortcut, once filled in. */
  const programWizard = useCallback(
    async (built: string) => {
      const e = engine.current;
      if (!e) return;
      const [kind, ...rest] = built.split(":");
      const arg = rest.join(":").trim();
      if (kind === "prgmnew") {
        const [name = "", type, access] = rest.map((s) => s.trim());
        if (!/^[A-Za-z][\w]*$/.test(name)) return setError("Error: A name is letters, digits and _, starting with a letter");
        if (definedNames(e.saved).has(name.toLowerCase())) return setError("Error: That name is already used in this problem");
        // The editor opens beside the page, with the caret on the empty line for the first statement.
        const source = prg.newSource(name.toLowerCase(), type === "Function" ? "Func" : "Prgm", (access ?? "None") as prg.LibraryAccess);
        // No * until it's changed, as on the handheld: the empty skeleton counts as unchanged.
        openProgram({ name: name.toLowerCase(), source, stored: source, caret: source.lastIndexOf("\n") });
        return;
      }
      if (kind === "prgmopen" || kind === "prgmview") {
        const def = definedSources(e.saved).get(arg);
        if (!def) return setError("Error: Not defined");
        const source = prg.sourceOf(def);
        openProgram({ name: def.name, source, stored: source, readOnly: kind === "prgmview" });
        return;
      }
      if (kind === "recalldef") {
        const def = definedSources(e.saved).get(arg);
        if (def) return setEntry(def.source);
        const fn = definedFunctions(e.saved).get(arg);
        if (fn?.source !== undefined) return setEntry(`Define ${arg}(${fn.params.join(",")})=${fn.source}`);
        const shown = fn ? `${arg}(${fn.params.join(",")})` : arg;
        const r = await evaluate(shown, e.giac, { settings: current.current.settings });
        if (!r.ok) return setError(r.error);
        setEntry(`Define ${shown}=${r.outputText}`);
        return;
      }
      const objs = await loadLibraries();
      if (kind === "libimport") {
        const [lib, name] = arg.split("\\");
        const o = objs.find((x) => x.lib === lib && x.def.name === name);
        if (!o) return setError("Error: Not found in the libraries");
        // A copy of the library's program in the editor, to store in this problem.
        const def = readDefinition(libraryDefinition(o, []).replace(`Define ${o.lib}.`, "Define "));
        if (!def) return setError("Error: Not found in the libraries");
        openProgram({ name: def.name, source: prg.sourceOf(def) });
        return;
      }
      if (kind === "libshortcut") {
        const [lib = "", prefix = "", priv] = rest.map((s) => s.trim().toLowerCase());
        if (!/^[a-z][a-z0-9]*$/.test(prefix)) return setError("Error: A shortcut is letters and digits, starting with a letter");
        const mine = objs.filter((o) => o.lib === lib && (o.def.access === "LibPub" || priv === "yes"));
        const siblings = objs.filter((o) => o.lib === lib).map((o) => o.def.name);
        let n = 0;
        for (const o of mine) {
          const r = await evaluate(libraryDefinition(o, siblings, prefix), e.giac, { settings: current.current.settings });
          if (!r.ok) continue;
          for (const d of definitionsOf(r)) e.remember(d);
          n++;
        }
        setDefined(definedNames(e.saved));
        toast(`${n} shortcut${n === 1 ? "" : "s"}: ${prefix}.name`);
      }
    },
    [setEntry, openProgram],
  );

  /**
   * A regression copied to f1 (CopyVar stat.RegEqn,f1, which defines f1) is
   * plotted on every Graphs page of the problem, as the handheld's shared
   * functions are. `quiet`: from a spreadsheet, whose f1 is in a page's list
   * but not drawn until it's ticked there (checked on a real CX II CAS); one
   * already there is changed as it is.
   */
  const plotRegression = useCallback(
    async (e: CasEngine, { n, text }: { n: number; text: string }, quiet = false) => {
      let row: Row;
      try {
        row = astToRow(parse(text));
      } catch {
        row = chars(text);
      }
      const { pages, active } = latestDoc.current;
      const here = (pg: Page): pg is GraphsPage => pg.kind === "graphs" && problemOf(pg) === problemOf(pages[active]);
      if (!pages.some(here)) return;
      for (const pg of pages)
        if (here(pg)) {
          const own = await curveDefinition(`${fnName(pg.id, n)}(x):=${fnBody(text, settings)}`, text, e.giac, settings);
          await e.giac(own);
          e.remember(own);
        }
      setDoc((d) => ({
        ...d,
        pages: d.pages.map((pg) =>
          here(pg)
            ? {
                ...pg,
                functions: [...pg.functions.filter((f) => f.n !== n), { ...(quiet && (pg.functions.find((f) => f.n === n) ?? { hidden: true })), n, text, row }].sort((a, b) => a.n - b.n),
                ...(quiet ? {} : { selected: undefined }),
              }
            : pg,
        ),
      }));
    },
    [settings],
  );

  const runEvaluate = useCallback(
    async (p: CalculatorPage, approx: boolean) => {
      const e = engine.current;
      if (!e || busy.current) return;
      const done = begin();
      const text = rowToLinear(p.edit.row);
      try {
        const ans = lastAns.current ?? shownAnswer(p);
        const res = await e.entry((giac, stopped) => evaluate(text, giac, { settings, ans, approx, io: { ...programIO, stopped }, typed: true }));
        if (!res.ok) {
          setError(res.error);
          return;
        }
        if (res.settings) {
          setSettings(res.settings);
          void e.applySettings(res.settings);
        }
        const defs = definitionsOf(res);
        if (defs.length) {
          for (const d of defs) e.remember(d);
          setDefined(definedNames(e.saved));
        }
        lastAns.current = res.output;
        const full = print(unrounded(res.output));
        // The history shows the answer where ans was typed, as the handheld does.
        const shown = /\bans\b/i.test(text) ? withAnswer(res.input, ans) : res.input;
        const entry = {
          id: newId(),
          input: astToRow(shown),
          inputText: shown === res.input ? text : print(shown),
          output: astToRow(res.output),
          outputText: res.outputText,
          ...(full !== print(res.output) ? { ansText: full } : {}),
          ...(res.warning && { warning: res.warning.text }),
          ...(res.display && { display: res.display }),
        };
        update("calculator", (cur) => ({ ...cur, edit: emptyEdit(), history: [...cur.history, entry] }), p.id);
        say(historySaid(entry));
        ext.emit("evaluated", { input: text, output: res.outputText });
        if (res.regEqn) await plotRegression(e, res.regEqn);
      } catch (err) {
        // Stopped, or out of time (CasEngine.entry).
        setError(errorText(err));
      } finally {
        done();
        setBasicDraw((d) => (d && !d.done ? { ...d, done: true } : d));
      }
    },
    [settings, update, say, plotRegression, ext, begin],
  );

  /** The trace point or bound moved: x on a function, the position along a relation or parametric curve. */
  const onToolX = useCallback(
    (x: number) =>
      setGraphs((g) => {
        const t = g.tool;
        if (!t) return g;
        if (t.kind === "trace" && t.curve) return { ...g, tool: { ...t, curve: { ...t.curve, at: x } } };
        // A trace moved by hand starts its steps from there.
        return { ...g, tool: t.kind === "trace" ? { ...t, x, off: undefined } : { ...t, x } };
      }),
    [setGraphs],
  );
  const onTraceStops = useCallback(
    (fn: number, stops: TraceStop[]) =>
      setGraphs((g) => (g.tool?.kind === "trace" && g.tool.fn === fn && JSON.stringify(g.tool.stops) !== JSON.stringify(stops) ? { ...g, tool: { ...g.tool, stops } } : g)),
    [setGraphs],
  );

  // A graph using variables with no value (a in a·x) offers sliders for them.
  const offerSliders = useCallback((texts: string[], bound: string[], p: GraphsPage) => {
    const e = engine.current;
    if (!e) return;
    const have = new Set([...definedNames(e.saved), ...(p.sliders ?? []).map((sl) => sl.name)]);
    const names = freeVariables(texts, bound, have, definedFunctions(e.saved));
    if (names.length) setSliderPrompt({ names, on: names.map(() => true), focus: 0 });
  }, []);

  /** Give a variable its slider's value in the engine; kept (replayed after a restart) once final. */
  const assign = useCallback((name: string, value: number, final: boolean) => {
    const e = engine.current;
    if (!e) return;
    const cmd = `${RENAME_IN[name] ?? name}:=${value}`;
    void e.giac(cmd);
    if (final) {
      e.remember(cmd);
      setDefined(definedNames(e.saved));
    }
  }, []);

  const setSlider = useCallback(
    (name: string, change: (sl: Slider) => Slider | null) =>
      setGraphs((g) => ({ ...g, sliders: changeSlider(g.sliders, name, change) })),
    [setGraphs],
  );

  const setDataSlider = useCallback(
    (name: string, change: (sl: Slider) => Slider | null) =>
      setData((p) => ({ ...p, sliders: changeSlider(p.sliders, name, change) })),
    [setData],
  );

  const setNotesSlider = useCallback(
    (name: string, change: (sl: Slider) => Slider | null) =>
      update("notes", (p) => ({ ...p, sliders: changeSlider(p.sliders, name, change) })),
    [update],
  );

  const setGeoSlider = useCallback(
    (name: string, change: (sl: Slider) => Slider | null) => setGeo((p) => ({ ...p, sliders: changeSlider(p.sliders, name, change) })),
    [setGeo],
  );

  /** A slider's value typed in place: a number, or worked out (π/4, 1/3); the range widens to take it. */
  const typedSlider = useCallback(
    async (name: string, text: string, set: (name: string, change: (sl: Slider) => Slider | null) => void) => {
      let value = Number(text.replace(/−/g, "-"));
      if (!Number.isFinite(value) && engine.current) {
        try {
          value = Number((await engine.current.giac(`evalf(${translate(parse(text), settings).giac})`)).trim());
        } catch {
          value = NaN;
        }
      }
      if (!Number.isFinite(value)) {
        setError("Error: Enter a number");
        return;
      }
      set(name, (sl) => ({ ...sl, value, min: Math.min(sl.min, value), max: Math.max(sl.max, value) }));
      assign(name, value, true);
      say(`${name} = ${value}`);
    },
    [settings, assign, say],
  );

  type SliderSetter = (name: string, change: (sl: Slider) => Slider | null) => void;
  /** A page's sliders wired up (Data & Statistics, Geometry, Notes): dragged, typed, and their menu's Settings, Minimize and Delete. */
  const sliderProps = (set: SliderSetter, sliders: Slider[] | undefined, onDelete?: (name: string) => void) => ({
    onSlider: (name: string, value: number, final: boolean) => {
      set(name, (sl) => ({ ...sl, value }));
      assign(name, value, final);
      if (final) say(`${name} = ${value}`);
    },
    onSliderTyped: (name: string, text: string) => void typedSlider(name, text, set),
    onSliderAction: (name: string, action: string) => {
      const sl = sliders?.find((x) => x.name === name);
      if (!sl) return;
      if (action === "settings") setWizard(sliderSettings(sl));
      else if (action === "minimize") set(name, (x) => ({ ...x, minimized: !x.minimized }));
      else if (action === "delete") {
        set(name, () => null);
        onDelete?.(name);
      }
    },
  });

  /** Insert Slider: Slider Settings for the first free name (v1, v2 …), not one the problem or the page already uses. */
  const newSlider = (own: Slider[] | undefined) => {
    const taken = new Set([...defined, ...(own ?? []).map((sl) => sl.name)]);
    let n = 1;
    while (taken.has(`v${n}`)) n++;
    setWizard(sliderSettings(null, `v${n}`));
  };

  const createSliders = useCallback(
    (names: string[]) => {
      const made: Slider[] = names.map((name) => ({ name, value: 1, min: -5, max: 5, step: "auto" }));
      for (const sl of made) assign(sl.name, sl.value, true);
      setGraphs((g) => ({ ...g, sliders: [...(g.sliders ?? []), ...made] }));
      say(`Sliders added for ${names.join(", ")}`);
    },
    [assign, setGraphs, say],
  );

  // Animating sliders step every 150 ms, starting over from the minimum at the end.
  const animating = page?.kind === "graphs" ? (page.sliders ?? []).filter((sl) => sl.animating) : [];
  const animKey = animating.map((sl) => sl.name).join(",");
  useEffect(() => {
    if (!animKey) return;
    const t = setInterval(() => {
      setGraphs((g) => ({
        ...g,
        sliders: (g.sliders ?? []).map((sl) => {
          if (!sl.animating) return sl;
          const next = sl.value + sliderStep(sl) > sl.max + 1e-12 ? sl.min : snap(sl, sl.value + sliderStep(sl));
          assign(sl.name, next, false);
          return { ...sl, value: next };
        }),
      }));
    }, 150);
    return () => clearInterval(t);
  }, [animKey, setGraphs, assign]);

  /** The latest Analyze Graph result, for the assistant's analyze_graph (null: nothing found). */
  const analyzed = useRef<Mark | null>(null);
  const graphEffect = useCallback(
    async (e: CasEngine, giac: Giac, p: GraphsPage, effect: NonNullable<GraphEffect>) => {
      // The page's own copies of its curves are in its Graphing Angle; a range typed with them is in the document's, as the one offered is.
      const asCurve = curveSettings(settings);
      /** Says a graph is plotted, or why there's nothing to see of it; texts: what was typed for it. */
      const sayPlotted = (graph: string, ...texts: string[]) => {
        const functions = definedFunctions(e.saved);
        say(texts.some((t) => undrawnTruth(t, functions)) ? `${graph} isn't drawn: true and false have no value` : `Plotted ${graph}`);
      };
      if ("define" in effect) {
        const { n, text } = effect.define;
        // The label shows the definition laid out afresh, as the handheld does (a*x^2 → a·x²).
        let row = p.edit.row;
        try {
          row = astToRow(parse(text));
        } catch {
          // Evaluating it reports the error.
        }
        const res = await evaluate(`Define f${n}(x)=${text}`, giac, { settings });
        if (!res.ok) {
          setError(res.error);
          setGraphs((g) => ({ ...g, editing: n }));
          return;
        }
        for (const d of definitionsOf(res)) e.remember(d);
        setDefined(definedNames(e.saved));
        // This page's own copy, so other pages' f1 never changes its curve.
        const own = await curveDefinition(`${fnName(p.id, n)}(x):=${fnBody(text, settings)}`, text, giac, settings);
        await giac(own);
        e.remember(own);
        sayPlotted(`f${n}(x)=${text}`, text);
        offerSliders([text], ["x"], p);
        setGraphs((g) => {
          const rest = g.functions.filter((f) => f.n !== n);
          // Entered again, it keeps its look and its conditions, as on the handheld, and shows if it was hidden.
          const { hidden: _hidden, ...was } = g.functions.find((f) => f.n === n) ?? {};
          // A label hidden on its own comes back with its graph entered again.
          return showLabel({ ...g, functions: [...rest, { ...was, n, text, row }].sort((a, b) => a.n - b.n) }, { kind: "fn", n });
        });
      } else if ("relation" in effect) {
        // rel1: x²+y²=4 becomes rel1_(x,y) = left − right, which the graph
        // evaluates over a grid: its zero line is the curve, its sign the shading.
        const { n, text } = effect.relation;
        const reopen = () => setGraphs((g) => ({ ...g, editing: n, entryKind: "rel" }));
        let ast: Ast;
        try {
          ast = parse(text);
        } catch {
          setError("Error: Syntax");
          reopen();
          return;
        }
        const ops: RelationOp[] = ["=", "<", ">", "≤", "≥", "≠"];
        if (!(ast.k === "bin" && (ops as string[]).includes(ast.op))) {
          setError("Error: A relation needs =, <, >, ≤, ≥ or ≠");
          reopen();
          return;
        }
        const op = ast.op as RelationOp;
        // The label shows it laid out afresh, as a function's does (x^2/16 as a fraction).
        const row = astToRow(ast);
        let def: string;
        try {
          def = `${relName(p.id, n)}(x,y):=(${translate(ast.a, asCurve).giac})-(${translate(ast.b, asCurve).giac})`;
        } catch {
          setError("Error: Invalid relation");
          reopen();
          return;
        }
        def = await curveDefinition(def, bin("-", ast.a, ast.b), giac, settings);
        const raw = await giac(def);
        if (/error/i.test(raw)) {
          setError("Error: Invalid relation");
          reopen();
          return;
        }
        e.remember(def);
        setDefined(definedNames(e.saved));
        sayPlotted(`rel${n}: ${text}`, text);
        offerSliders([text], ["x", "y"], p);
        setGraphs((g) => {
          const rest = (g.relations ?? []).filter((r) => r.n !== n);
          const { hidden: _hidden, ...was } = (g.relations ?? []).find((r) => r.n === n) ?? {};
          return { ...g, relations: [...rest, { ...was, n, text, row, op }].sort((a, b) => a.n - b.n) };
        });
      } else if ("parametric" in effect) {
        // x1(t), y1(t) become xp1_(t), yp1_(t); the t range is worked out to numbers.
        const { n, texts, polar } = effect.parametric;
        // A polar curve r(θ) is drawn as x = r·cos θ, y = r·sin θ (polarXY), its θ range in the place of t's.
        const xy = polar ? polarXY(texts[0]!) : null;
        const rowOf = (t: string): Row => {
          try {
            return astToRow(parse(t));
          } catch {
            return chars(t);
          }
        };
        const fail = (msg: string) => {
          setError(msg);
          setGraphs((g) => ({
            ...g,
            editing: n,
            entryKind: "par",
            parDraft: { field: 0, rows: texts.map(rowOf), polar },
            edit: { row: rowOf(texts[0]!), cursor: { path: [], index: rowOf(texts[0]!).length } },
          }));
        };
        let defs: string[];
        let range: number[];
        try {
          const [xText, yText] = xy ?? [texts[0]!, texts[1]!];
          const v = polar ? "theta" : "t";
          defs = [
            await curveDefinition(`${parNames(p.id, n, polar)[0]}(${v}):=${translate(parse(xText), asCurve).giac}`, xText, giac, settings),
            await curveDefinition(`${parNames(p.id, n, polar)[1]}(${v}):=${translate(parse(yText), asCurve).giac}`, yText, giac, settings),
          ];
          range = [];
          for (const t of texts.slice(polar ? 1 : 2))
            range.push(Number((await giac(`evalf(${translate(parse(t), settings).giac})`)).trim()));
        } catch {
          fail("Error: Syntax");
          return;
        }
        const [tmin, tmax, tstep] = range as [number, number, number];
        if (![tmin, tmax, tstep].every(Number.isFinite) || tmax <= tmin || tstep <= 0) {
          fail(polar ? "Error: Invalid θ range" : "Error: Invalid t range");
          return;
        }
        for (const d of defs) {
          if (/error/i.test(await giac(d))) {
            fail("Error: Invalid expression");
            return;
          }
          e.remember(d);
        }
        if (polar) sayPlotted(`r${n}(θ)=${texts[0]}`, texts[0]!);
        else sayPlotted(`x${n}(t)=${texts[0]}, y${n}(t)=${texts[1]}`, texts[0]!, texts[1]!);
        offerSliders(polar ? texts.slice(0, 1) : texts.slice(0, 2), polar ? ["θ"] : ["t"], p);
        setGraphs((g) => {
          // Polar curves are numbered apart from parametric ones: r1 replaces r1, not x1.
          const rest = (g.parametrics ?? []).filter((c) => !isPar(c, n, polar));
          // Entered again, it keeps its look and its conditions, and shows if it was hidden.
          const { hidden: _hidden, polar: _polar, ...was } = (g.parametrics ?? []).find((c) => isPar(c, n, polar)) ?? {};
          const curve = {
            ...was,
            n,
            x: texts[0]!,
            y: polar ? "" : texts[1]!,
            xRow: rowOf(texts[0]!),
            yRow: polar ? [] : rowOf(texts[1]!),
            tmin,
            tmax,
            tstep,
            ...(polar ? { polar } : {}),
          };
          return { ...g, parametrics: [...rest, curve].sort((a, b) => a.n - b.n) };
        });
      } else if ("surface" in effect) {
        // z1(x, y): a function of x and y for the 3D view.
        const { n, text } = effect.surface;
        let def: string;
        const no = refused3d(text, definedFunctions(e.saved));
        try {
          if (no && !undrawn3d(no)) throw new Error("not in 3D");
          def = `${surfaceName(p.id, n)}(x,y):=${translate(parse(text), asCurve).giac}`;
        } catch {
          setError("Error: Syntax");
          setGraphs((g) => ({ ...openSurface(g, n), edit: setRow(rowOf(text)) }));
          return;
        }
        if (/error/i.test(await giac(def))) return setError("Error: Invalid expression");
        e.remember(def);
        say(no ? `z${n}(x,y)=${text} isn't drawn: a 3D graph can't use ${no}` : `Plotted z${n}(x,y)=${text}`);
        const row = (() => {
          try {
            return astToRow(parse(text));
          } catch {
            return chars(text);
          }
        })();
        setGraphs((g) => ({ ...g, surfaces: [...(g.surfaces ?? []).filter((s) => s.n !== n), { ...(g.surfaces ?? []).find((s) => s.n === n), n, text, row }].sort((a, b) => a.n - b.n), view3d: { ...g.view3d, pick: `z${n}` } }));
      } else if ("plotParams" in effect) {
        // The … button: tmin, tmax, umin and umax, as the parametric entry holds them.
        const r = p.parDraft?.range ?? [];
        const fields = ["tmin =", "tmax =", "umin =", "umax ="].map((label, i) => ({ label, value: r[i] ?? "" }));
        setWizard(openWizard({ kind: "wizard", title: "3D Plot Parameters", arrows: false, fields, build: "plotparams:{0}:{1}:{2}:{3}" }));
      } else if ("psurface" in effect) {
        // xp1(t,u), yp1(t,u), zp1(t,u): three engine functions, drawn over the t and u ranges worked out to numbers.
        const { n, texts, range } = effect.psurface;
        const fail = (msg: string) => {
          setError(msg);
          setGraphs((g) => openPSurface(g, n, { texts, range }));
        };
        let defs: string[];
        const nums: number[] = [];
        const own = definedFunctions(e.saved);
        const no = texts.map((t) => refused3d(t, own)).filter((w) => w !== null);
        try {
          if (!no.every(undrawn3d)) throw new Error("not in 3D");
          defs = psurfaceNames(p.id, n).map((name, i) => `${name}(t,u):=${translate(parse(texts[i]!), asCurve).giac}`);
          for (const r of range) nums.push(Number((await giac(`evalf(${translate(parse(r), settings).giac})`)).trim()));
        } catch {
          return fail("Error: Syntax");
        }
        const [tmin, tmax, umin, umax] = nums as [number, number, number, number];
        if (!nums.every(Number.isFinite) || tmax <= tmin || umax <= umin) return fail("Error: Invalid t or u range");
        for (const d of defs) {
          if (/error/i.test(await giac(d))) return fail("Error: Invalid expression");
          e.remember(d);
        }
        say(no.length ? `xp${n}, yp${n} and zp${n} aren't drawn: a 3D graph can't use ${no[0]}` : `Plotted xp${n}(t,u)=${texts[0]}, yp${n}(t,u)=${texts[1]}, zp${n}(t,u)=${texts[2]}`);
        const surface = { ...(p.psurfaces ?? []).find((s) => s.n === n), n, texts, rows: texts.map(rowOf), range: nums };
        setGraphs((g) => ({ ...g, psurfaces: [...(g.psurfaces ?? []).filter((s) => s.n !== n), surface].sort((a, b) => a.n - b.n), view3d: { ...g.view3d, pick: `xp${n}` } }));
      } else if ("scatter" in effect) {
        // s1: the x and y lists as typed, plotted from the problem's lists (graphs-app reads them when it draws).
        const { n, texts } = effect.scatter;
        const [x, y] = texts.map((t) => t.trim().toLowerCase()) as [string, string];
        say(`Plotted s${n}: x ${x}, y ${y}`);
        setGraphs((g) => ({ ...g, scatters: [...(g.scatters ?? []).filter((s) => s.n !== n), { ...(g.scatters ?? []).find((s) => s.n === n), n, x, y }].sort((a, b) => a.n - b.n) }));
      } else if ("sequence" in effect) {
        // u1(n) = f(n, u1(n−1), …), its initial terms, and the n range: an engine function and the page's entry.
        const { n, texts } = effect.sequence;
        const rowOf = (t: string): Row => {
          try {
            return astToRow(parse(t));
          } catch {
            return chars(t);
          }
        };
        const fail = (msg: string) => {
          setError(msg);
          setGraphs((g) => ({ ...g, editing: n, entryKind: "seq", parDraft: { field: 0, rows: texts.map(rowOf) }, edit: { row: rowOf(texts[0]!), cursor: { path: [], index: rowOf(texts[0]!).length } } }));
        };
        const value = async (t: string) => Number((await giac(`evalf(${translate(parse(t), settings).giac})`)).trim());
        let def: { def: string; depth: number };
        const init: number[] = [];
        const range: number[] = [];
        try {
          def = await sequenceDefinition(p.id, n, texts[0]!, giac, settings);
          for (const t of (texts[1] ?? "").split(",").filter((x) => x.trim())) init.push(await value(t));
          for (const t of texts.slice(2, 5)) range.push(await value(t?.trim() ? t : "1"));
        } catch (err) {
          fail(err instanceof Error && err.message.startsWith("Error") ? err.message : "Error: Syntax");
          return;
        }
        const [nmin, nmax, nstep] = range as [number, number, number];
        // n starts at 0 or later on the handheld, whatever the sequence (checked on a real CX II CAS). One saved with an
        // earlier start still draws, and is asked for a new one when it's next entered.
        if (![nmin, nmax, nstep].every(Number.isInteger) || nmin < 0 || nmax < nmin || nstep < 1) return fail("Error: Invalid n range");
        if (init.length < def.depth) return fail(`Error: Needs ${def.depth} initial term${def.depth === 1 ? "" : "s"}`);
        if (init.some((v) => !Number.isFinite(v))) return fail("Error: Initial terms must be numbers");
        if (/error/i.test(await giac(def.def))) return fail("Error: Invalid expression");
        const typed = { n, rhs: texts[0]!, initValues: init, nmin };
        if (init.length && (await seqFaulty(giac, p.id, [...(p.sequences ?? []).filter((s) => s.n !== n), typed], typed))) {
          // The sequence it would have replaced is as it was.
          const kept = (p.sequences ?? []).find((s) => s.n === n);
          if (kept) await giac((await sequenceDefinition(p.id, n, kept.rhs, giac, settings)).def);
          return fail("Error: Uses a term from before a sequence starts");
        }
        e.remember(def.def);
        // u1(5) in the Calculator, and in every app of the problem.
        for (const d of await sequenceCalls(p.id, [...(p.sequences ?? []).filter((s) => s.n !== n), typed], giac, settings)) {
          await giac(d);
          e.remember(d);
        }
        setDefined(definedNames(e.saved));
        sayPlotted(`u${n}(n)=${texts[0]}`, texts[0]!);
        setGraphs((g) => {
          const rest = (g.sequences ?? []).filter((s) => s.n !== n);
          const { hidden: _hidden, ...look } = (g.sequences ?? []).find((s) => s.n === n) ?? { colour: numberColour(n) };
          const s = { ...look, n, rhs: texts[0]!, row: rowOf(texts[0]!), init: texts[1] ?? "", initValues: init, depth: def.depth, nmin, nmax, nstep };
          return showLabel({ ...g, sequences: [...rest, s].sort((a, b) => a.n - b.n) }, { kind: "seq", n });
        });
      } else if ("de" in effect) {
        // d1: y1′ = f(x, y1), with (x0, y10) optional: the field always, the solution through it when given.
        const { n, texts } = effect.de;
        const y = deY(p, n);
        const rowOf = (t: string): Row => {
          try {
            return astToRow(parse(t));
          } catch {
            return chars(t);
          }
        };
        const fail = (msg: string) => {
          setError(msg);
          setGraphs((g) => ({
            ...g,
            editing: n,
            entryKind: "de",
            parDraft: { field: 0, rows: texts.map(rowOf) },
            edit: { row: rowOf(texts[0]!), cursor: { path: [], index: rowOf(texts[0]!).length } },
          }));
        };
        let def: string;
        const start: (number | undefined)[] = [];
        try {
          def = await curveDefinition(deDefinition(p.id, n, y, texts[0]!, asCurve), deBody(y, texts[0]!), giac, settings);
          for (const t of texts.slice(1, 3))
            start.push(t?.trim() ? Number((await giac(`evalf(${translate(parse(t), settings).giac})`)).trim()) : undefined);
        } catch {
          fail("Error: Syntax");
          return;
        }
        const [x0, y0] = start;
        if ((x0 === undefined) !== (y0 === undefined) || [x0, y0].some((v) => v !== undefined && !Number.isFinite(v))) {
          fail("Error: Invalid initial condition");
          return;
        }
        if (/error/i.test(await giac(def))) {
          fail("Error: Invalid expression");
          return;
        }
        e.remember(def);
        sayPlotted(`y${y}'=${texts[0]}`, texts[0]!);
        offerSliders([texts[0]!], ["x", `y${y}`], p);
        setGraphs((g) => {
          const rest = (g.des ?? []).filter((d) => d.n !== n);
          // Its colour, and what a .tns gave it that isn't shown, stay with it.
          const { colour, starts, look } = (g.des ?? []).find((d) => d.n === n) ?? {};
          const de = {
            n,
            y,
            rhs: texts[0]!,
            row: rowOf(texts[0]!),
            ...(x0 !== undefined ? { x0, y0 } : {}),
            ...(colour ? { colour } : {}),
            ...(starts ? { starts } : {}),
            ...(look ? { look } : {}),
          };
          return { ...g, des: [...rest, de].sort((a, b) => a.n - b.n) };
        });
      } else if ("slope" in effect) {
        const { fn, x } = effect.slope;
        const mark = await slopeMark(e.giacIn(graphAngleOf(p, settings.angle)), fn, fnName(p.id, fn), x);
        analyzed.current = mark;
        if (!mark) return setError(`Error: ${graphName(fn)}(x) has no slope at x = ${pageNumber(withDigits(p, settings), x)}`);
        setGraphs((g) => (g.marks.some((m) => sameMark(m, mark)) ? g : { ...g, marks: [...g.marks, mark] }));
        say(markSaid(mark));
      } else {
        const { type, fn, a, b } = effect.analyze;
        const other = effect.analyze.other ?? graphsOf(p).find((n) => n !== fn);
        const mark = await analyze(
          e.giacIn(graphAngleOf(p, settings.angle)),
          type,
          fn,
          fnName(p.id, fn),
          other === undefined ? undefined : fnName(p.id, other),
          a,
          b,
          other,
        );
        analyzed.current = mark;
        if (!mark) setError("Error: Nothing found between the bounds");
        else {
          // The same feature found again isn't marked twice: its label would print a second time beside the first.
          setGraphs((g) => (g.marks.some((m) => sameMark(m, mark)) ? g : { ...g, marks: [...g.marks, mark] }));
          say(markSaid(mark));
        }
      }
    },
    [settings, setGraphs, say, offerSliders],
  );
  /**
   * An entry on a Graphs page is worked out as a Calculator one is: keys wait for it, and Esc ends it, with its line
   * (`was`: the page before Enter) back to edit. What's found on a graph is only added to it, so nothing waits for that.
   */
  const runGraphEffect = useCallback(
    async (p: GraphsPage, effect: GraphEffect, was?: GraphsPage) => {
      const e = engine.current;
      if (!e || !effect) return;
      if ("analyze" in effect || "slope" in effect || "plotParams" in effect) return graphEffect(e, e.giac, p, effect);
      const done = begin();
      try {
        // Once it's ended, what's left of it never goes on, to say something else went wrong.
        await e.entry((giac, stopped) =>
          graphEffect(e, (cmd) => giac(cmd).catch((err) => (stopped() ? new Promise<never>(() => undefined) : Promise.reject(err))), p, effect),
        );
      } catch (err) {
        setError(errorText(err));
        if (was) update("graphs", (g) => ({ ...g, editing: was.editing, entryKind: was.entryKind, parDraft: was.parDraft, edit: was.edit }), p.id);
      } finally {
        done();
      }
    },
    [graphEffect, begin, update],
  );

  /** The definition each named column or linked cell last gave the engine, by name. */
  const sheetDefs = useRef(new Map<string, string>());
  /** Work a Lists page out again, and give the engine its named columns. */
  const recalcNow = useCallback(
    async (p: ListsPage) => {
      const e = engine.current;
      if (!e) return;
      const saved = new Map<number, string>();
      const run: sheet.Evaluate = async (text) => {
        try {
          const r = await evaluate(text, e.giac, { settings });
          if (!r.ok) return { ok: false, text: r.error, definitions: [] };
          if (r.regEqn) saved.set(r.regEqn.n, r.regEqn.text);
          return { ok: true, text: r.outputText, definitions: definitionsOf(r) };
        } catch {
          return { ok: false, text: "Error", definitions: [] };
        }
      };
      // A procedure's column (=OneVar(a[],1)): its results as the latest run left them, each as a cell shows it.
      const statValues = async () => {
        const store = await loadStats(e.giac).catch(() => null);
        if (!store) return null;
        const cell = (v: StatResult["rows"][number][1]): string => {
          if (typeof v === "string") return `"${v}"`;
          if (typeof v === "number") return Number.isFinite(v) ? formatFloat(v, settings.digits) : "undef";
          // A matrix [[1,2],[3,4]], or a list {1,2}.
          return Array.isArray(v[0]) ? `[${(v as number[][]).map((r) => `[${r.map((x) => cell(x)).join(",")}]`).join(",")}]` : `{${(v as number[]).map((x) => cell(x)).join(",")}}`;
        };
        return store.rows.map(([, v]) => cell(v));
      };
      const before = e.saved.findLast((d) => d.startsWith("stat_results_:="));
      const r = await sheet.recalc(p, run, statValues);
      // An edit that changes no procedure's results leaves stat. with what had it: a command, or a plot looked at since.
      const stale = !r.stats.changed && before !== undefined;
      if (stale && r.stats.definitions.length) await e.giac(before);
      for (const d of r.stats.definitions) if (!stale || (/^stat\d+_results_:=/.test(d) && !e.saved.includes(d))) e.remember(d);
      if (r.stats.changed) for (const [n, text] of saved) await plotRegression(e, { n, text }, true);
      for (const d of r.definitions) {
        e.remember(d);
        for (const n of definedNames([d])) sheetDefs.current.set(n, d.trim());
      }
      setDefined(definedNames(e.saved));
      // Only the values, and only on the sheet they were worked out for: one changed meanwhile has its own run coming.
      const { cols } = r.page;
      updatePage(p.id, (q) =>
        q.kind === "lists" && q.cols.length === cols.length && q.cols.every((c, i) => sameCells(c, cols[i]!)) ? { ...q, cols: q.cols.map((c, i) => ({ ...c, values: cols[i]!.values })) } : q,
      );
    },
    [settings, updatePage, plotRegression],
  );
  /** Work on the problem's lists, one job at a time: two at once would leave the engine with some of each. */
  const listsWork = useRef<Promise<unknown>>(Promise.resolve());
  const queueLists = useCallback((job: () => Promise<void>) => {
    const done = listsWork.current.then(job);
    listsWork.current = done.catch(() => undefined);
    return done;
  }, []);
  /** Each page's newest version waiting to be worked out; an older one still queued is passed over. */
  const listsWaiting = useRef(new Map<number, ListsPage>());
  const recalcLists = useCallback(
    (p: ListsPage) => {
      listsWaiting.current.set(p.id, p);
      return queueLists(async () => {
        if (listsWaiting.current.get(p.id) !== p) return;
        listsWaiting.current.delete(p.id);
        // A page closed, or left for another problem, before its turn has nothing to give the engine now.
        const { pages, active } = latestDoc.current;
        const now = pages.find((q) => q.id === p.id);
        if (now && problemOf(now) === problemOf(pages[active])) await recalcNow(p);
      });
    },
    [queueLists, recalcNow],
  );

  /**
   * Linked cells and Data Capture columns follow the problem's variables
   * (sheet.followVariables): after anything defines a variable (a Calculator
   * store, a slider let go, a stored measurement dragged), and with `manual`
   * when the capture key (ctrl .) is pressed. A linked cell worked out by a
   * formula can't be changed from outside: its value goes back, with the
   * handheld's message (checked on a real CX II CAS). One run at a time.
   */
  const followLists = useCallback(
    (manual = false) =>
      queueLists(async () => {
        const e = engine.current;
        if (!e) return;
        const d = latestDoc.current;
        const problem = problemOf(d.pages[d.active]);
        const sheets = d.pages.filter((q): q is ListsPage => q.kind === "lists" && problemOf(q) === problem && sheet.watchedNames(q, manual).length > 0);
        if (!sheets.length) return;
        // A variable's value as a cell shows it; null once DelVar has taken it away, undefined when it can't be told.
        const saved = e.saved;
        const known = definedNames(saved);
        const values = new Map<string, string | null | undefined>();
        for (const n of new Set(sheets.flatMap((q) => sheet.watchedNames(q, manual)))) {
          // A statistics command's results have no definition each, and a group's names aren't spelt as here (stat-members.ts).
          const has = known.has(n);
          const last = [...saved].reverse().find((s) => new RegExp(`^\\s*(${n}\\s*(\\([^)]*\\))?\\s*:=|purge\\((.*,)?\\s*${n}\\s*(,.*)?\\))`).test(s));
          if (!has && (n.includes(".") || /^\s*purge\(/.test(last ?? ""))) values.set(n, null);
          else if (last === undefined && !has) values.set(n, undefined);
          else
            try {
              const r = await evaluate(n, e.giac, { settings: current.current.settings });
              values.set(n, r.ok && r.outputText !== n ? r.outputText : undefined);
            } catch {
              values.set(n, undefined);
            }
        }
        let refused = false;
        for (const q of sheets) {
          const now = latestDoc.current.pages.find((x) => x.id === q.id);
          // A page just changed defines its variables first; this runs again after that.
          if (now?.kind !== "lists" || now.edit || listsWaiting.current.has(q.id)) continue;
          const r = sheet.followVariables(now, (n) => values.get(n), manual);
          if (r.refused.length) refused = true;
          if (r.changed) {
            // What a variable did isn't a step of the page's undo, so it holds in what undoing would put back too.
            carrySheet(undo.current, now, r.page);
            updatePage(q.id, () => r.page);
          }
          if (r.changed || r.refused.length) await recalcNow(r.page);
        }
        if (refused) setError("Error: Cannot accept change: Invalid input.");
      }),
    [queueLists, recalcNow, updatePage],
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void followLists(), [defined]);

  /**
   * The stat. variables of the regressions on Data & Statistics pages
   * (data/stat-vars.ts): a plot's command runs each time the plot comes on
   * screen, and again while it's there when its data change or something else
   * (a Calculator beside it, a sheet) takes stat. from it, as on the handheld
   * (checked on a real CX II CAS). A document that opens with no statistics yet
   * has its plots' from the start, as the last would have left them. `ran` is
   * what each plot on screen was last worked out from, null until the engine
   * has the problem's variables; `mine` is the results a plot left.
   */
  const ran = useRef<Map<number, string> | null>(null);
  const mine = useRef<string | undefined>(undefined);
  const plots = useMemo(() => JSON.stringify(plotStats(doc)), [doc]);
  useEffect(() => {
    if (!engineReady) return void (ran.current = null);
    const { shown, all } = JSON.parse(plots) as { shown: PlotStats[]; all: PlotStats[] };
    const opening = !ran.current;
    const last = (ran.current ??= new Map<number, string>());
    for (const id of [...last.keys()]) if (!shown.some((p) => p.id === id)) last.delete(id);
    const e = engine.current;
    if (!e || !(shown.length || (opening && all.length))) return;
    const run = async ({ command }: PlotStats): Promise<boolean> => {
      const r = await evaluate(command, e.giac, { settings: current.current.settings }).catch(() => null);
      if (!r?.ok) return false;
      // The same results as the engine holds already aren't a change.
      const defs = definitionsOf(r).filter((d) => d !== e.saved.at(-1));
      for (const d of defs) e.remember(d);
      mine.current = held();
      if (defs.length) setDefined(definedNames(e.saved));
      return true;
    };
    const held = () => e.saved.findLast((d) => d.startsWith("stat_results_:="));
    // Keys wait for it, so an entry typed on the page after the plot has its stat.r; after any sheet still being worked out.
    const done = begin();
    void queueLists(async () => {
      // Another problem's variables have come in since.
      if (ran.current !== last) return;
      if (opening && !shown.length && !held()) for (const p of [...all].reverse()) if (await run(p)) return;
      const taken = held() !== mine.current;
      for (const p of shown) {
        const data = await e.giac(`[${p.lists.map((n) => `evalf(${RENAME_IN[n] ?? n})`).join(",")}]`).catch(() => "");
        const was = `${p.command}:${data}`;
        if (last.get(p.id) === was && !taken) continue;
        last.set(p.id, was);
        await run(p);
      }
    }).finally(done);
  }, [plots, defined, engineReady, begin, queueLists]);

  /**
   * Items of the problem's lists set to values, written back where the lists
   * come from, as the handheld does. A spreadsheet column's cell takes the
   * value (not a cell or column worked out by a formula, which stays as it
   * is); any other list has the item set in the engine. `expect`: only a cell
   * still holding that is set (an undo, after the sheet was changed). `done`
   * is told what was changed, before and after, ahead of the lists being
   * worked out.
   */
  const setListItems = useCallback(
    async (changes: ListItem[], done: (from: ListItem[], to: ListItem[]) => void, expect?: ListItem[]) => {
      const e = engine.current;
      if (!e) return;
      const [from, to]: [ListItem[], ListItem[]] = [[], []];
      const d = latestDoc.current;
      const problem = problemOf(d.pages[d.active]);
      const sheets = new Map<number, ListsPage>();
      for (const [i, ch] of changes.entries()) {
        const name = ch.name.toLowerCase();
        const held =
          [...sheets.values()].find((q) => q.cols.some((c) => c.name === name)) ??
          d.pages.find((q): q is ListsPage => q.kind === "lists" && problemOf(q) === problem && q.cols.some((c) => c.name === name));
        if (held) {
          const col = held.cols.findIndex((c) => c.name === name);
          const c = held.cols[col]!;
          const was = c.cells[ch.index] ?? "";
          if (c.formula || was.startsWith("=") || (expect && was !== String(expect[i]!.value))) continue;
          from.push({ ...ch, value: was });
          to.push(ch);
          sheets.set(held.id, sheet.setCellText(held, ch.index + 2, col, String(ch.value)));
          continue;
        }
        const item = `${ch.name}[${ch.index + 1}]`;
        const was = await evaluate(item, e.giac, { settings });
        const r = await evaluate(`${item}:=${ch.value}`, e.giac, { settings });
        if (!r.ok) continue;
        if (r.definition) e.remember(r.definition);
        if (was.ok) {
          from.push({ ...ch, value: was.outputText });
          to.push(ch);
        }
      }
      done(from, to);
      for (const next of sheets.values()) {
        const was = d.pages.find((q) => q.id === next.id);
        if (was?.kind === "lists") carrySheet(undo.current, was, next);
        updatePage(next.id, () => next);
        await recalcLists(next);
      }
      setDefined(definedNames(e.saved));
    },
    [settings, updatePage, recalcLists],
  );
  /** A point dragged in Data & Statistics changes the data: one step of that page's undo, as on the handheld (checked on a real CX II CAS). */
  const dataDragged = useCallback(
    (changes: ListItem[]) => {
      const id = page?.id;
      return setListItems(changes, (from, to) => id !== undefined && to.length && recordDrag(undo.current, id, from, to));
    },
    [page?.id, setListItems],
  );

  /**
   * After an undo or redo on a Lists & Spreadsheet page, the engine brought
   * back in step with the sheet: a name the undone step brought in goes back
   * to what it meant before, or stops being a variable (unless something
   * other than the sheet has set it since), then the sheet is worked out
   * again, so its columns are the problem's lists once more. A drag's step
   * sets the list items back.
   */
  settleUndo.current = (s) => {
    if ("items" in s) return void setListItems(s.items, () => undefined, s.expect);
    const gone = Object.entries(s.gone);
    if (gone.length)
      void queueLists(async () => {
        const e = engine.current;
        if (!e) return;
        const { pages } = latestDoc.current;
        const problem = problemOf(s.sheet);
        for (const [name, was] of gone) {
          if (definitionsFor(e.saved, name).at(-1) !== sheetDefs.current.get(name)) continue;
          const other = pages.find((q): q is ListsPage => q.kind === "lists" && q.id !== s.sheet.id && problemOf(q) === problem && sheet.linkedNames(q).includes(name));
          if (other) await recalcNow(other);
          else if (was.length)
            for (const d of was) {
              await e.giac(d);
              e.remember(d);
            }
          else {
            const r = await evaluate(`DelVar ${name}`, e.giac, { settings });
            if (r.ok) for (const d of definitionsOf(r)) e.remember(d);
          }
        }
        setDefined(definedNames(e.saved));
      });
    void recalcLists(s.sheet);
  };

  /** The handheld's Data Loss question before something overwrites a column. */
  const askDataLoss = (ok: () => void, cancel: () => void = () => undefined) =>
    setConfirm({
      title: "Data Loss",
      lines: ["This operation may overwrite data in the current column(s). Do you wish to proceed?"],
      ok: () => undefined,
      buttons: [
        { label: "OK", run: ok },
        { label: "Cancel", run: cancel },
      ],
    });

  /** What a spreadsheet key asks of the shell: an error, a recalculation, or Data Loss's question first. */
  const listsEffect = useCallback(
    (next: ListsPage, effect: sheet.ListsEffect) => {
      if (!effect) return;
      if ("error" in effect) return setError(effect.error);
      if ("dataLoss" in effect) {
        const { ok, cancel } = effect.dataLoss;
        return askDataLoss(
          () => {
            setLists(() => ok);
            void recalcLists(ok);
          },
          () => setLists(() => cancel),
        );
      }
      void recalcLists(next);
    },
    [recalcLists, setLists],
  );

  /**
   * Run Python in the problem's Shell page (made after the current page if
   * there isn't one), with the problem's programs importable by name.
   */
  const runPython = useCallback(
    (what: { file: string } | { code: string }): void => {
      if (!pythonOn()) return setPyAsk(() => () => runPython(what));
      const d = latestDoc.current;
      const here = d.pages[d.active];
      const problem = problemOf(here);
      const programs = d.pages
        .filter((x): x is PythonPage => x.kind === "python" && problemOf(x) === problem)
        .map((x) => ({ name: x.file, source: x.source }));
      let pages = d.pages;
      let at = pages.findIndex((x) => x.kind === "pyshell" && problemOf(x) === problem);
      if (at < 0) {
        at = d.active + 1;
        pages = [...pages.slice(0, at), newPage("pyshell", problem), ...pages.slice(at)];
      }
      const shell = pages[at] as PyShellPage;
      const line: ShellLine = "file" in what ? { kind: "in", text: `#Run ${what.file.replace(/\.py$/, "")}` } : { kind: "in", text: what.code };
      pages = pages.map((x, i) => (i === at && x.kind === "pyshell" ? { ...x, lines: [...x.lines, line], input: "" } : x));
      setDoc({ ...d, pages, active: at });
      pyShell.current = shell.id;
      setPy((s) => ({ ...s, canvas: null, prompt: null }));
      const r = python();
      if (!r.isolated && "file" in what) toast("Live keys, input() and Break need this page reloaded (it sets itself up on first visit).");
      r.run(programs, what);
    },
    [],
  );

  /** store_value, recall_value and the rest, for the running program: in its own problem's variables only. */
  const pythonVariable = useCallback(async (ask: VarRequest): Promise<string> => {
    const e = engine.current;
    const { pages, active } = latestDoc.current;
    const shell = pages.find((p) => p.id === pyShell.current);
    if (!e || !shell || problemOf(shell) !== problemOf(pages[active])) return JSON.stringify({ error: "Error reading variable", kind: "TypeError" });
    // Every digit a float has here, whatever the document shows.
    const settings: Settings = { ...current.current.settings, digits: 12, fix: undefined, exp: "normal", base: "dec" };
    const done = begin();
    try {
      return await answerPython(ask, {
        evaluate: (line, approx) => e.entry((giac) => evaluate(line, giac, { settings, approx })),
        store: async (line) => {
          const r = await e.entry((giac) => evaluate(line, giac, { settings: { ...settings, mode: "auto" }, typed: true }));
          if (r.ok) {
            for (const d of definitionsOf(r)) e.remember(d);
            setDefined(definedNames(e.saved));
          }
          return r;
        },
        kind: async (name) => (definedNames(e.saved).has(name.toLowerCase()) ? (await kindsOf([name.toLowerCase()], (cmd) => e.giac(cmd))).get(name.toLowerCase()) : undefined),
      });
    } catch {
      return JSON.stringify({ error: "Error reading variable", kind: "TypeError" });
    } finally {
      done();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The Python worker's output lands in the Shell it was started from.
  useEffect(
    () =>
      python().on((ev) => {
        const id = pyShell.current;
        if (ev.type === "status") setPy((s) => ({ ...s, status: ev.status }));
        else if ((ev.type === "out" || ev.type === "err") && id !== null) shellPrint(id, { kind: ev.type, text: ev.text });
        else if (ev.type === "draw") setPy((s) => ({ ...s, canvas: ev.op === "clear" ? [ev] : [...(s.canvas ?? []), ev] }));
        else if (ev.type === "textAt") setPy((s) => ({ ...s, canvas: [...(s.canvas ?? []), { op: "textAt", row: ev.row, text: ev.text, align: ev.align }] }));
        else if (ev.type === "clearText") setPy((s) => ({ ...s, canvas: s.canvas ? [{ op: "clear", args: [] }] : s.canvas }));
        else if (ev.type === "input") setPy((s) => ({ ...s, prompt: ev.prompt }));
        else if (ev.type === "variable") void pythonVariable(ev.ask).then((answer) => python().answer(answer));
        else if (ev.type === "done") {
          setPy((s) => ({ ...s, prompt: null }));
          if (ev.error && id !== null) shellPrint(id, { kind: "err", text: ev.error });
        }
      }),
    [shellPrint, pythonVariable],
  );

  /** The keypad typing into the Python editor: the textarea is edited in place, then its text saved. */
  const pyEdit = useCallback(
    (key: Key) => {
      const el = pyEditor.current;
      if (!el) return;
      const { selectionStart: a, selectionEnd: b, value } = el;
      if (key.k === "text" || key.k === "paste") el.setRangeText(key.text, a, b, "end");
      else if (key.k === "enter") {
        // New lines keep the indent, and go one deeper after a colon.
        const line = value.slice(value.lastIndexOf("\n", a - 1) + 1, a);
        el.setRangeText(`\n${/^\s*/.exec(line)![0]}${/:\s*$/.test(line) ? "    " : ""}`, a, b, "end");
      } else if (key.k === "tab") el.setRangeText("    ", a, b, "end");
      else if (textBoxKey(el, key) !== "edit") return;
      const text = el.value;
      setPython((p) => ({ ...p, source: text }));
    },
    [setPython],
  );

  /** The keypad's keys and the menu's inserts in the Program Editor; the keyboard types in its text box itself. */
  const prgEdit = useCallback(
    (key: Key) => {
      const el = prgEditor.current;
      if (!el || el.readOnly) return;
      const { selectionStart: a, selectionEnd: b } = el;
      if (key.k === "text" || key.k === "paste") {
        // A menu's block (If…Then…EndIf) goes in a line at a time, with the caret where its mark is.
        const t = key.k === "text" ? prg.asLines(key.text) : key.text;
        const mark = t.indexOf(CARET);
        el.setRangeText(t.replaceAll(CARET, ""), a, b, "end");
        if (mark >= 0) el.setSelectionRange(a + mark, a + mark);
      } else if (key.k === "enter") el.setRangeText("\n", a, b, "end");
      else if (textBoxKey(el, key) !== "edit") return;
      const text = el.value;
      setProgram((p) => ({ ...p, source: text, status: undefined }));
    },
    [setProgram],
  );

  const pageKey = useCallback(
    (key: Key) => {
      typing.current = key.k === "char";
      // A panel or the catalog opened over a dialog (∞ into Normal Cdf's
      // bound): its text goes into the focused field, not the page behind.
      if (wizard || finance) {
        if (key.k !== "text" && key.k !== "char") return;
        if (wizard) setWizard((w) => (w ? (wizardKeyPress(w, key).state ?? w) : w));
        else
          setFinance((f) => (f ? (financeKeyPress(f, key).state ?? f) : f));
        return;
      }
      if (hold(() => latest.current.pageKey(key))) return;
      if (page?.kind === "calculator") {
        // The selected history item says how far it can scroll (history.tsx).
        const max = Number(document.querySelector("[data-cas-max-scroll]")?.getAttribute("data-cas-max-scroll") ?? 0);
        const { page: next, effect } = calcKey(page, key, max);
        setCalc(() => next);
        if (effect) void runEvaluate(next, effect.evaluate === "approx");
      } else if (page?.kind === "graphs" && page.imageSel) {
        // Select ▸ Image has the picture behind the page: the arrows and + and − are its own.
        const next = imageKey(page, key);
        if (next) setGraphs(() => next);
      } else if (page?.kind === "geometry" && page.imageSel) {
        const next = imageKey(page, key);
        if (next) setGeo(() => next);
      } else if (page?.kind === "graphs" && key.k === "esc" && page.pick !== undefined && !page.tool && page.editing === null) {
        setGraphs((g) => ({ ...g, pick: undefined }));
      } else if (page?.kind === "graphs" && (page.geo?.tool || page.geo?.sel || page.geo?.mode) && geometryKey(geoOfGraph(page), key)) {
        // A Geometry tool (or a picked object) on the graph takes esc, del and the arrows first.
        const next = geometryKey(geoOfGraph(page), key)!;
        setGraphGeo(() => next);
      } else if (page?.kind === "graphs" && page.table && page.tableFocus && page.view !== "3d" && key.k !== "table") {
        // The split-screen table has the keys (table/fn-table.ts), with the whole problem's functions to pick from.
        const r = graphTableKey(page, key, tableFnsOf(page));
        setGraphs(() => r.page);
        if (r.define) void defineTableFn(page, r.define.label, r.define.text);
        if (r.menu && r.page.tableState) showMenu(columnMenu(r.page.tableState));
      } else if (page?.kind === "graphs") {
        const { page: next, effect } = graphKey(page, key, takenFns);
        setGraphs(() => next);
        if (effect) void runGraphEffect(next, effect, page);
      } else if (page?.kind === "lists" && key.k === "table" && !page.edit) {
        // Ctrl+T: Table ▸ Switch to Table, and back, as on the handheld.
        runAction({ kind: "app", id: "listsTable" });
      } else if (page?.kind === "lists" && page.table) {
        // The function table has the keys; the spreadsheet under it takes none.
        const r = fnt.tableKey(page.table, key, tableFnsOf(page));
        setLists((p) => (p.table ? { ...p, table: r.t } : p));
        if (r.define) void defineTableFn(page, r.define.label, r.define.text);
        if (r.menu) showMenu(columnMenu(r.t));
      } else if (page?.kind === "lists") {
        // A formula about to be entered that uses a letter which is both a column (x is column X) and a
        // variable asks which is meant first, as the handheld's Conflict Detected does.
        const formula = key.k === "enter" || key.k === "up" || key.k === "down" ? sheet.editingFormula(page) : null;
        const conflicts = formula ? sheet.formulaConflicts(formula, (n) => defined.has(n)) : [];
        if (formula && conflicts.length) {
          listsConflict.current = { key, formula, names: conflicts };
          setWizard(
            openWizard({
              kind: "wizard",
              title: "Conflict Detected",
              note: `=${formula}`,
              arrows: false,
              fields: conflicts.map((n) => ({ label: `${n}: Column or Variable?`, value: "Column Reference", options: ["Column Reference", "Variable Reference"], stacked: true })),
              build: `listsconflict:${conflicts.map((_, i) => `{${i}}`).join(":")}`,
            }),
          );
          return;
        }
        const { page: next, effect } = sheet.listsKey(page, key);
        setLists(() => next);
        listsEffect(next, effect);
      } else if (page?.kind === "geometry") {
        const next = geometryKey(page, key);
        if (next) setGeo(() => next);
      } else if (page?.kind === "datastats") {
        const next = dataKey(page, key);
        if (next) setData(() => next);
      } else if (page?.kind === "notes") {
        notesApi.current?.key(key);
      } else if (page?.kind === "program") {
        prgEdit(key);
      } else if (page?.kind === "python") {
        // Ctrl+R (the √ shortcut elsewhere) runs the program, as on the handheld.
        if (key.k === "template" && key.id === "sqrt") runPython({ file: page.file });
        else pyEdit(key);
      } else if (page?.kind === "pyshell") {
        const r = python();
        // A finished drawing stays up until a key is pressed.
        if (py.canvas && py.status !== "running") {
          setPy((s) => ({ ...s, canvas: null }));
          return;
        }
        if (py.status === "running" && py.prompt === null) {
          if (key.k === "esc") r.stop();
          else r.key(key.k === "char" ? key.c : key.k);
          return;
        }
        // From the latest input, not this render's: fast typing lands several keys before a re-render.
        const editInput = (fn: (input: string) => string) => updatePage(page.id, (p) => (p.kind === "pyshell" ? { ...p, input: fn(p.input) } : p));
        const setInput = (input: string) => editInput(() => input);
        if (key.k === "char") editInput((i) => i + key.c);
        else if (key.k === "text" || key.k === "paste") editInput((i) => i + key.text);
        else if (key.k === "backspace") editInput((i) => i.slice(0, -1));
        else if (key.k === "clear" || key.k === "esc") setInput("");
        else if (key.k === "up") setInput([...page.lines].reverse().find((l) => l.kind === "in" && !l.text.startsWith("#Run"))?.text ?? page.input);
        else if (key.k === "enter") {
          if (py.prompt !== null) {
            shellPrint(page.id, { kind: "out", text: py.prompt + page.input });
            setInput("");
            setPy((s) => ({ ...s, prompt: null }));
            r.answer(page.input);
          } else if (page.input.trim()) runPython({ code: page.input });
        }
      }
    },
    [wizard, finance, page, defined, runEvaluate, runGraphEffect, setCalc, setGraphs, setLists, recalcLists, listsEffect, runPython, pyEdit, prgEdit, py, updatePage, shellPrint, takenFns],
  );

  /** Clear all: one empty Calculator page and no variables. The settings stay. */
  const clearAll = useCallback(() => {
    halt();
    shownProblem.current = 1;
    opening.current = null;
    setDoc((d) => (current.current.openPath ? { ...newDocument(), title: d.title } : withScratchPages(newDocument())));
    setMenu(null);
    setWizard(null);
    setPalette(null);
    setCatalog(null);
    setFinance(null);
    setSliderPrompt(null);
    setError(null);
    setDefined(new Set());
    lastAns.current = undefined;
    samples.current = [];
    void engine.current?.clearAll();
    root.current?.focus();
  }, []);

  // A new page is a clean sheet: a new Graphs page has no curves on it.
  const addPage = useCallback(
    (kind: "calculator" | "graphs" | "lists" | "python" | "pyshell" | "datastats" | "notes" | "geometry") => {
      if (PTT?.noPython && (kind === "python" || kind === "pyshell")) {
        setError("Error: Python is disabled in Press-to-Test");
        return;
      }
      const target = fillTarget.current;
      fillTarget.current = null;
      setDoc((d) => {
        const pages = d.pages.slice();
        const page = newPage(kind, problemOf(d.pages[d.active]));
        // Its entry line starts on the problem's next free function number.
        if (page.kind === "graphs") page.editing = nextFree(page, takenFns);
        // An opened .tns's Graphs & Geometry Settings are every page's, as on the handheld.
        if (d.tnsDocument && (page.kind === "graphs" || page.kind === "geometry")) page.gsettings = { ...page.gsettings, ...pageGgSettings(d.tnsDocument) };
        if (target) return fillRegion(d, target.group, target.slot, page);
        // After the whole of a page laid out with several apps, not between them.
        const u = units(d)[unitOf(d, d.active)];
        const at = u ? Math.max(...u.pages) + 1 : d.active + 1;
        pages.splice(at, 0, page);
        return { ...d, pages, active: at };
      });
    },
    [takenFns],
  );

  /** Put a saved document on screen: its pages, settings and the engine's definitions. */
  const openSaved = useCallback(async (kept: Saved, path: string | null, scratch = false, wasDirty = false) => {
    const e = engine.current;
    if (!e) return;
    halt();
    const saved = { ...kept, doc: withPlanes(kept.doc) };
    skipSave.current = true;
    // Another document: no thread's until one claims it (the assistant's tools, or a thread being reopened).
    own(null);
    if (!scratch) setPref("current", { saved, path, dirty: wasDirty } satisfies Cached);
    bumpIds(saved.doc);
    setMenu(null);
    setWizard(null);
    setCatalog(null);
    setPalette(null);
    setFinance(null);
    setError(null);
    undo.current.clear();
    lastAns.current = undefined;
    samples.current = [];
    shownProblem.current = problemOf(saved.doc.pages[saved.doc.active]);
    opening.current = shownProblem.current;
    latestDoc.current = saved.doc;
    // Its pages wait for its definitions (with the doc, in one render: a Graphs page never samples the old engine).
    setDefiningDoc(true);
    setDoc(saved.doc);
    setSettings(saved.settings);
    setIsScratch(scratch);
    setOpenPath(path);
    setDirty(wasDirty);
    current.current = { ...current.current, doc: saved.doc, settings: saved.settings, openPath: path, isScratch: scratch, dirty: wasDirty };
    setView("doc");
    try {
      await e.clearAll();
      await e.applySettings(saved.settings);
      await e.restore(saved.definitions);
      await definePages(e, saved.doc.pages, shownProblem.current, saved.settings);
      setDefined(definedNames(e.saved));
      await applyPending(shownProblem.current);
    } finally {
      setDefiningDoc(false);
    }
  }, [applyPending, own]);

  const remember = useCallback((path: string) => {
    setRecent((r) => {
      const next = [path, ...r.filter((x) => x !== path)].slice(0, RECENT_MAX);
      setPref("recent", next);
      return next;
    });
  }, []);

  /** Open a file from My Documents: a document made here, or an upload (decoded on first open). */
  const openFile = useCallback(
    async (path: string) => {
      const c = current.current;
      if (!c.isScratch && c.openPath === path) {
        setView("doc");
        return;
      }
      const rec = await files.getFile(path);
      if (!rec || rec.type !== "file") return;
      if (!(await leaveOk())) return;
      if (rec.doc) {
        remember(path);
        await openSaved(rec.doc, path);
        return;
      }
      const bytes = rec.bytes ?? new Uint8Array();
      const name = files.nameOf(path);
      if (/\.py$/i.test(name)) {
        const doc: CasDocument = { title: stem(name), pages: [{ kind: "python", id: newId(), problem: 1, file: name, source: new TextDecoder().decode(bytes) }, newPage("pyshell")], active: 0 };
        const saved: Saved = { doc, settings: docDefaults(), definitions: [] };
        await files.cacheImport(path, saved);
        remember(path);
        await openSaved(saved, path);
        return;
      }
      const kind = classify(bytes);
      if (kind === "ndless") {
        setConfirm({ title: name, lines: ["This is an Ndless program.", "", "It's kept here and can be downloaded, but programs for the handheld's processor can't run in a browser."], ok: () => undefined });
        return;
      }
      if (kind !== "document") {
        setConfirm({ title: name, lines: ["This file isn't a document.", "", "It's kept here and can be downloaded (it may be data for an Ndless program)."], ok: () => undefined });
        return;
      }
      try {
        const imported = importTns(decodeTns(bytes), stem(name));
        // The document opens with its own Document Settings, as on the handheld.
        const saved: Saved = { doc: imported.doc, settings: imported.settings, definitions: [] };
        await files.cacheImport(path, saved);
        remember(path);
        await openSaved(saved, path);
        await refreshFiles();
        if (imported.skipped) toast(`${imported.skipped} program${imported.skipped === 1 ? "" : "s"} or function${imported.skipped === 1 ? "" : "s"} in this document can't run here yet.`);
        if (imported.unshown)
          toast(`${imported.unshown} part${imported.unshown === 1 ? "" : "s"} of the differential equations here can't be shown yet: further initial conditions, a direction field, axes other than x and y, or an equation that uses another's y. A .tns downloaded from here still has ${imported.unshown === 1 ? "it" : "them"}.`);
        if (imported.lostObjects)
          toast(`${imported.lostObjects} Graphs & Geometry object${imported.lostObjects === 1 ? " was" : "s were"} built in a way Axiom can't follow yet, so ${imported.lostObjects === 1 ? "it's" : "they're"} left out. Downloading the .tns keeps ${imported.lostObjects === 1 ? "it" : "them"} until the page is edited.`);
      } catch (err) {
        setError(`Error: Couldn't open ${name}: ${(err as Error).message}`);
      }
    },
    [openSaved, refreshFiles, remember], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const openScratchpad = useCallback(
    async (kind: "calculator" | "graphs") => {
      if (!current.current.isScratch) {
        // The document stays in the cache: Home → Current brings it back.
        await writeNow();
        const loaded = load();
        await openSaved(loaded ? { ...loaded, doc: withScratchPages(loaded.doc) } : freshScratch(), null, true);
      }
      setDoc((d) => {
        const at = d.pages.findIndex((p) => p.kind === kind);
        return at < 0 ? d : { ...d, active: at };
      });
      setView("doc");
    },
    [openSaved, writeNow],
  );

  /** A new document, starting with the given app; it's in My Documents once it's saved. title: the assistant names its documents. */
  const newDoc = useCallback(
    async (first: "calculator" | "graphs" | "lists" | "python" | "datastats" | "notes" | "geometry", title = "Untitled") => {
      if (PTT?.noPython && first === "python") {
        setError("Error: Python is disabled in Press-to-Test");
        return;
      }
      const doc = newDocument(first, title);
      if (first === "python") doc.pages.push(newPage("pyshell"));
      await openSaved({ doc, settings: docDefaults(), definitions: [] }, null);
    },
    [openSaved],
  );

  /**
   * Save's second half for a document the installed app was opened with: the
   * file on the computer too (files/disk.ts). A .tns is only written once the
   * student has agreed, and never when pages would be lost from it.
   */
  const saveToComputer = useCallback(async (path: string, saved: Saved): Promise<void> => {
    const rec = await files.getFile(path);
    if (!rec?.handle || rec.disk === "no") return;
    const name = files.nameOf(path);
    let bytes: Uint8Array;
    // What went in changed, or without Analyze Graph's marks: said once it's saved.
    let warn: string | null = null;
    if (/\.py$/i.test(name)) {
      const pys = saved.doc.pages.filter((p) => p.kind === "python");
      const py = pys.find((p) => p.file === name) ?? pys[0];
      if (!py) return;
      bytes = new TextEncoder().encode(py.source);
    } else {
      const r = await exportDocument(saved.doc, saved.settings, saved.definitions);
      if (r.dropped || leftOut(r)) {
        toast(`Saved in My Documents. ${name} on the computer wasn't changed: ${droppedMessage(r, { rest: false })}`);
        return;
      }
      bytes = r.bytes;
      warn = droppedMessage(r);
      if (rec.disk !== "yes") {
        const choice = await new Promise<"yes" | "no" | null>((resolve) =>
          setConfirm({
            title: "Save to Computer",
            lines: [
              `Also save the changes to ${name} on this computer?`,
              "",
              "Axiom's .tns writing is new: keep a copy if the file matters, in case TI's software can't open the result.",
            ],
            ok: () => resolve(null),
            cancel: () => resolve(null),
            buttons: [
              { label: "Yes", run: () => resolve("yes") },
              { label: "No", run: () => resolve("no") },
            ],
          }),
        );
        if (!choice) return;
        await files.patch(path, { disk: choice });
        if (choice === "no") return;
      }
    }
    try {
      if ((await writeToDisk(rec.handle, bytes)) === "denied") {
        toast(`Saved in My Documents. ${name} on the computer wasn't changed: the browser wasn't allowed to write to it.`);
        return;
      }
      await files.savedToDisk(path, bytes, rec.modified);
      toast.success(`Saved ${name} on the computer`);
      if (warn) toast(warn);
    } catch (err) {
      toast.error(`Saved in My Documents, but couldn't write ${name} on the computer: ${(err as Error).message || "the browser refused"}`);
    }
  }, []);

  /**
   * Save's part for a document opened from the connected handheld (link/):
   * written back to it, under the same rules as a computer's file. Without
   * the handheld it's kept here and marked, to go next time.
   */
  const saveToHandheld = useCallback(async (path: string, saved: Saved): Promise<void> => {
    const rec = await files.getFile(path);
    if (!rec?.calc || rec.disk === "no") return;
    const name = handheldName(rec.calc);
    const h = connectedHandheld();
    if (!h) {
      await files.patch(path, { calcPending: true });
      toast(`Saved in My Documents. Connect the handheld and save again to update ${name} on it.`);
      return;
    }
    const r = await exportDocument(saved.doc, saved.settings, saved.definitions);
    if (r.dropped || leftOut(r)) {
      toast(`Saved in My Documents. ${name} on the handheld wasn't changed: ${droppedMessage(r, { rest: false })}`);
      return;
    }
    if (rec.disk !== "yes") {
      const choice = await new Promise<"yes" | "no" | null>((resolve) =>
        setConfirm({
          title: "Save to Handheld",
          lines: [`Also save the changes to ${name} on the handheld?`, "", "Axiom's .tns writing is new: keep a copy if the document matters, in case the handheld can't open the result."],
          ok: () => resolve(null),
          cancel: () => resolve(null),
          buttons: [
            { label: "Yes", run: () => resolve("yes") },
            { label: "No", run: () => resolve("no") },
          ],
        }),
      );
      if (!choice) return;
      await files.patch(path, { disk: choice });
      if (choice === "no") return;
    }
    const id = toast.loading(`Saving ${name} on the handheld…`);
    try {
      if (await changedThere(h, rec)) {
        // Marked before it's asked, so Sync knows whatever closes the question.
        await files.patch(path, { calcPending: true });
        toast(`Changed on the handheld too: ${name}`, { id });
        const replace = await new Promise<boolean>((resolve) =>
          setConfirm({
            title: "Save to Handheld",
            lines: [`${name} has changed on the handheld since this copy was made. Replace it and lose those changes?`, "", "Your own changes are saved in My Documents either way."],
            ok: () => resolve(false),
            cancel: () => resolve(false),
            buttons: [
              { label: "Don't Replace", run: () => resolve(false) },
              { label: "Replace", run: () => resolve(true) },
            ],
          }),
        );
        if (!replace) {
          toast(`Saved in My Documents. ${name} on the handheld wasn't changed.`, { id });
          return;
        }
      }
      await h.write(rec.calc, r.bytes, (done, total) => toast.loading(`Saving ${name} on the handheld… ${Math.round((done / total) * 100)}%`, { id }));
      await files.savedToHandheld(h, rec, r.bytes);
      toast.success(`Saved ${name} on the handheld`, { id });
      const warn = droppedMessage(r);
      if (warn) toast(warn);
    } catch (err) {
      await files.patch(path, { calcPending: true });
      toast.error(`Saved in My Documents, but not on the handheld: ${(err as Error).message}`, { id });
    }
  }, []);

  /** Save: to the document's file, or Save As for one that hasn't been saved (or the Scratchpad). */
  const saveDocument = useCallback(
    /** Resolves true once it's saved; false when that failed, or its Save As was cancelled. */
    async (): Promise<boolean> => {
      const c = current.current;
      if (c.isScratch || !c.openPath) {
        return new Promise((resolve) => {
          saveAsked.current?.(false);
          saveAsked.current = resolve;
          // OK has taken it by now, to answer once the document is in storage; anything else that closed the dialog is a cancel.
          const closed = () => {
            if (saveAsked.current !== resolve) return;
            saveAsked.current = null;
            resolve(false);
          };
          setWizard(openWizard({ kind: "wizard", title: "Save As", arrows: false, fields: [{ label: "File Name:", value: c.isScratch || c.doc.title === "Untitled" ? "" : c.doc.title }], build: "saveas:{0}", closed }));
        });
      }
      const saved = snapshot();
      try {
        await files.saveDoc(c.openPath, saved);
        setDirty(false);
        current.current.dirty = false;
        await writeNow();
        await refreshFiles();
      } catch (err) {
        // Storage full or IndexedDB unavailable: the document stays unsaved (and dirty), and New/Open/Close don't go ahead.
        toast.error(`Couldn't save: ${(err as Error).message || "the browser refused"}`);
        return false;
      }
      toast.success(`Saved ${files.nameOf(c.openPath)}`);
      await saveToComputer(c.openPath, saved);
      await saveToHandheld(c.openPath, saved);
      return true;
    },
    [snapshot, writeNow, refreshFiles, saveToComputer, saveToHandheld],
  );

  /**
   * Before the open document is replaced (New, Open, Close): if it has
   * unsaved changes, ask Save / Don't Save / Cancel, as the handheld does.
   * Resolves true to go ahead.
   */
  const leaveOk = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        const c = current.current;
        if (c.isScratch || !c.dirty) return resolve(true);
        setConfirm({
          title: "Save Document",
          lines: [`Do you want to save changes to "${c.doc.title}"?`],
          ok: () => undefined,
          buttons: [
            { label: "Yes", run: () => void saveDocument().then(resolve) },
            { label: "No", run: () => resolve(true) },
            { label: "Cancel", run: () => resolve(false) },
          ],
        });
      }),
    [saveDocument],
  );

  /** File → New, Home → New: save-or-not first, then a blank document asking for its first page. */
  const startNew = useCallback(async () => {
    if (!(await leaveOk())) return;
    creatingNew.current = true;
    setView("new");
    showMenu(ADD_PAGE);
  }, [leaveOk]);

  /** The open document (Home → Current): on screen, or back from the cache after the Scratchpad. */
  const openCurrent = useCallback(async () => {
    if (!current.current.isScratch) return setView("doc");
    const cached = pref<Cached | null>("current", null);
    if (cached?.saved?.doc?.pages?.length) {
      await writeNow();
      await openSaved(cached.saved, cached.path, false, cached.dirty);
    } else toast("No document is open. Choose New or Browse.");
  }, [openSaved, writeNow]);

  // Handheld Setup's Start Up In: Last Document opens what Home's 4 Current would, once the
  // Scratchpad has finished loading (opening sooner would mix its definitions into the document's).
  // StrictMode mounts twice: the first run is cancelled, and the second waits for the second engine.
  useEffect(() => {
    if (loadSetup().start !== "Last Document") return;
    let live = true;
    const cached = pref<Cached | null>("current", null);
    const go = () => {
      if (!live) return;
      if (cached?.saved?.doc?.pages?.length) void openSaved(cached.saved, cached.path, false, cached.dirty);
      else setView("doc");
    };
    startupReady.current.then(go, go);
    return () => {
      live = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A shared link (#=…, files/share.ts) opens its document as a new, unsaved one:
  // on start-up once the Scratchpad has loaded, and when a link is opened in a tab that's already here.
  const openShared = useCallback(
    async (hash: string) => {
      const saved = readShareFragment(hash);
      // Off the address bar either way, so a reload doesn't open it again over the student's changes.
      history.replaceState(null, "", location.pathname + location.search);
      if (PTT) {
        toast.error(NO_FILES);
        return;
      }
      if (!saved) {
        toast.error("That link's document couldn't be read. It may have been cut short when it was sent.");
        return;
      }
      if (!(await leaveOk())) return;
      await openSaved(saved, null, false, true);
      toast(`Opened "${saved.doc.title}" from a link. Save it to keep it in My Documents.`);
    },
    [leaveOk, openSaved],
  );
  const openSharedRef = useRef(openShared);
  openSharedRef.current = openShared;
  useEffect(() => {
    let live = true;
    const go = () => {
      if (live && isShareFragment(location.hash)) void openSharedRef.current(location.hash);
    };
    startupReady.current.then(go, go);
    const onHash = () => {
      if (isShareFragment(location.hash)) void openSharedRef.current(location.hash);
    };
    window.addEventListener("hashchange", onHash);
    return () => {
      live = false;
      window.removeEventListener("hashchange", onHash);
    };
  }, []);

  /** Where leaving a document goes: the screen it was opened from (Home or My Documents). */
  const backTo = useRef<"home" | "browse">("home");
  useEffect(() => {
    if (view === "home" || view === "browse") backTo.current = view;
  }, [view]);
  const closeDocument = useCallback(async () => {
    if (!(await leaveOk())) return;
    setPref("current", null);
    const loaded = load();
    await openSaved(loaded ? { ...loaded, doc: withScratchPages(loaded.doc) } : freshScratch(), null, true);
    if (backTo.current === "browse") void refreshFiles();
    setView(backTo.current);
  }, [leaveOk, openSaved, refreshFiles]);
  /** X and Esc: close the document (Save / No / Cancel first if it has changes); the Scratchpad just steps back. */
  const leaveDocument = useCallback(() => {
    setMenu(null);
    creatingNew.current = false;
    if (current.current.isScratch) {
      void writeNow();
      setView(backTo.current);
    } else void closeDocument();
  }, [closeDocument, writeNow]);

  /** A saved document as .tns bytes; pages that can't be written are added to `dropped` when it's given. */
  const tnsOf = useCallback(async (saved: Saved, dropped?: ExportLoss): Promise<Uint8Array> => {
    const r = await exportDocument(saved.doc, saved.settings, saved.definitions);
    if (dropped) addLoss(dropped, r);
    return r.bytes;
  }, []);

  const downloadFile = useCallback(
    async (path: string) => {
      const rec = await files.getFile(path);
      if (!rec || rec.type !== "file") return;
      const name = files.nameOf(path);
      const lost: ExportLoss = { dropped: 0, droppedKinds: [] };
      const bytes = rec.bytes && !rec.edited ? rec.bytes : rec.doc ? await tnsOf(rec.doc, lost) : null;
      if (!bytes) return;
      download(new Blob([bytes as BlobPart]), /\.\w+$/.test(name) ? name : `${name}.tns`);
      const warn = droppedMessage(lost);
      if (warn) toast(warn);
    },
    [tnsOf],
  );

  const showStatus = useCallback(async () => {
    const u = await files.usage();
    const kb = (n: number) => `${Math.round(n / 1024).toLocaleString()} KB`;
    setConfirm({
      title: "Status",
      lines: [
        `Axiom v${__APP_VERSION__}, a CAS handheld in the browser`,
        "Maths: Giac 1.9.0",
        "Free software under the GNU GPL v3 or later, with no warranty.",
        "Source: github.com/notnooob/axiom",
        "Not affiliated with Texas Instruments.",
        "",
        `Documents: ${u.files}`,
        `My Documents uses ${kb(u.bytes)}`,
        ...(u.used !== undefined && u.quota ? [`This site's storage: ${kb(u.used)} of ${kb(u.quota)}`] : []),
        `Python: ${python().isolated ? "ready for live keys and input()" : "runs; live keys need a reload"}`,
        ...(PTT ? ["", "Press-to-Test is on", ...pttLines(PTT)] : []),
      ],
      ok: () => undefined,
    });
  }, []);

  const homeAction = useCallback(
    (act: HomeAction | undefined) => {
      if (!act) return;
      if (act === "scratchCalc") void openScratchpad("calculator");
      else if (act === "scratchGraph") void openScratchpad("graphs");
      else if (act === "fileNew") void startNew();
      else if (act === "fileOpen") {
        void refreshFiles();
        setView("browse");
      } else if (act === "recent")
        showMenu(recent.map((r) => menuApp(files.nameOf(r), `recent:${r}`)));
      else if (act === "current") void openCurrent();
      else if (act === "settings") showMenu(SETTINGS_MENU);
      else if (act.startsWith("newWith:")) {
        const app = act.slice(8);
        const first = app === "data" ? "datastats" : app;
        if (first === "calculator" || first === "graphs" || first === "lists" || first === "python" || first === "datastats" || first === "notes" || first === "geometry")
          void leaveOk().then((go) => {
            if (go) pyFirst(first, () => void newDoc(first));
          });
      }
    },
    [newDoc, openScratchpad, recent, refreshFiles, startNew, openCurrent, leaveOk, pyFirst],
  );

  /**
   * Zoom – Data: a window round every scatter plot's points, a tenth of their
   * spread added each side (dataWindow). Sequences aren't data to it, and with
   * no plot the window grows by 1 each way (checked on a real CX II CAS).
   */
  const zoomToData = async () => {
    const e = engine.current;
    const g = page?.kind === "graphs" ? page : null;
    if (!e || !g) return;
    const pts: [number, number][] = [];
    const nums = (raw: string) => raw.trim().replace(/^(list)?\[|\]$/g, "").split(",").map(Number);
    for (const sc of g.scatters ?? []) {
      if (sc.hidden) continue;
      const xs = nums(await e.giac(`evalf(${translate(parse(sc.x), settings).giac})`));
      const ys = nums(await e.giac(`evalf(${translate(parse(sc.y), settings).giac})`));
      xs.forEach((x, i) => pts.push([x, ys[i]!]));
    }
    setGraphs((q) => ({ ...q, window: zoomDataWindow(q.window, pts) }));
  };

  /**
   * Zoom – Fit: the plotted samples, plus each function's value just past
   * XMax, where the handheld takes its last sample (fitLastX).
   */
  const zoomToFit = async () => {
    const e = engine.current;
    const g = page?.kind === "graphs" ? page : null;
    if (!e || !g) return;
    const w = g.window;
    const x = fitLastX(w);
    const plotted = samples.current;
    const past: Samples[] = [];
    for (const s of plotted) past.push({ n: s.n, xs: [x], ys: [await valueAt(e.giacIn(graphAngleOf(g, settings.angle)), fnName(g.id, s.n), x)] });
    const points = fitPoints.current;
    setGraphs((q) => (q.window !== w ? q : { ...q, window: fitWindow(q.window, [...plotted, ...past], points) }));
  };

  /** A Graphs page as its Set Conditions have it drawn now. */
  const conditionedGraph = (g: GraphsPage) => conditioned(g, { ...geoEnv, ...Object.fromEntries((g.sliders ?? []).map((sl) => [sl.name, sl.value])) }, graphAngleOf(g, settings.angle));

  /** The page's graphs by name (f1, rel1, x1 or r1, u1, s1, d1), for the Actions dialogs. */
  const graphList = (g: GraphsPage) => [
    ...g.functions.map((f) => ({ name: `f${f.n}`, kind: "fn" as const, n: f.n, hidden: f.hidden })),
    ...(g.relations ?? []).map((r) => ({ name: `rel${r.n}`, kind: "rel" as const, n: r.n, hidden: r.hidden })),
    ...(g.parametrics ?? []).map((c) => ({ name: `${c.polar ? "r" : "x"}${c.n}`, kind: "par" as const, n: c.n, hidden: c.hidden })),
    ...(g.sequences ?? []).map((s) => ({ name: `u${s.n}`, kind: "seq" as const, n: s.n, hidden: s.hidden })),
    ...(g.scatters ?? []).map((s) => ({ name: `s${s.n}`, kind: "scatter" as const, n: s.n, hidden: s.hidden })),
    ...(g.des ?? []).map((d) => ({ name: `d${d.n}`, kind: "de" as const, n: d.n, hidden: d.hidden })),
  ];

  /**
   * Geometry's Actions dialogs (Hide/Show, Attributes, Text, Coordinates and
   * Equations) on a construction: a Geometry page's, or a Graphs page's
   * when one of its objects is selected. wizardDone applies them to whichever
   * page is active.
   */
  /** The last menu items used on each app's pages, for the context menus' Recent ▸. */
  const recentUsed = useRef<Record<string, RecentItem[]>>({});
  /** What the pointer is over on a Graphs page (null: it isn't on the page), and what the open ctrl menu is for (graphs/targets.ts). */
  const graphHover = useRef<GraphTarget | null>(null);
  const graphCtx = useRef<GraphMenuFor>(PAGE);
  const noteRecent = (p: Page, id: string) => {
    if (/^(geoColour|geoLink|varpick|geoZoom|geoTrace)/.test(id) && !id.startsWith("geoTool:")) return;
    const menu = p.kind === "geometry" ? geometryMenu(p) : p.kind === "graphs" ? graphsMenu({ axes: p.axes, entryLine: p.editing !== null, grid: p.grid, table: p.table, view: p.view }) : [];
    const label = labelIn(menu, id);
    if (!label) return;
    const list = (recentUsed.current[p.kind] ?? []).filter((r) => r.id !== id);
    recentUsed.current[p.kind] = [{ label, id }, ...list].slice(0, 9);
  };

  /** Set Conditions on an object: the Conditional Attributes dialog. */
  const geoConditions = (...ids: string[]) => {
    const o = (page?.kind === "geometry" ? page.objects : page?.kind === "graphs" ? (page.geo?.objects ?? []) : []).find((x) => x.id === ids.at(-1));
    if (o) conditionsDialog(o.cond, `geocond:${ids.join(",")}`);
  };
  /** The same on a Graphs page's own: a graph, a label or a text, by its key (graphs/conditions.ts). Several get what's typed for the last of them, all at once (checked on a real CX II CAS). */
  const graphConditions = (...keys: string[]) => {
    if (page?.kind === "graphs" && keys.length) conditionsDialog(conditionsOf(page, keys.at(-1)!), `condition:${keys.join(",")}`);
  };
  const pickConditions = (key: string) => {
    if (key.startsWith("geo:")) return geoConditions(key.slice(4));
    if (!/^(z|xp)\d+$/.test(key) || page?.kind !== "graphs") return graphConditions(key);
    const w = graph3dWizard(page, "conditions", COLOUR_PALETTE, key);
    if (!("error" in w)) setWizard(openWizard(w));
  };
  /**
   * Hide on these (their keys, a drawing's geo: and its id): one with a Show When is shown and hidden by that
   * alone, so its conditions are offered instead, as on the handheld (checked on a real CX II CAS), and it's true.
   */
  const heldByConditions = (keys: string[]): boolean => {
    const drawn = page?.kind === "geometry" ? page.objects : page?.kind === "graphs" ? (page.geo?.objects ?? []) : [];
    const surfaces = page?.kind === "graphs" ? surfaceList(page) : [];
    const when = (k: string) => surfaces.find((s) => s.name === k)?.look?.when?.text;
    const key = keys.find((k) => when(k) ?? (k.startsWith("geo:") ? drawn.find((o) => o.id === k.slice(4))?.cond : page?.kind === "graphs" ? conditionsOf(page, k) : undefined)?.show?.trim());
    if (key === undefined) return false;
    setWizard(
      openWizard({
        kind: "wizard",
        title: "Object Has Conditions",
        note: "Its Show When decides when it's seen. Change its conditions now?",
        fields: [],
        buttons: ["Modify Conditions", "Cancel"],
        resolve: (r) => void (r?.button === 0 && pickConditions(key)),
        build: "",
      }),
    );
    return true;
  };
  const conditionsDialog = (c: GeoCond = {}, build: string) => {
    setWizard(
      openWizard({
        kind: "wizard",
        title: "Conditional Attributes",
        aside: COLOURS_ASIDE,
        arrows: false,
        fields: [
          { label: "Show When:", value: c.show ?? "", hint: "<Enter condition>" },
          { label: "Line Color:", value: c.line ?? "", hint: "<Enter expression>" },
          { label: "Fill Color:", value: c.fill ?? "", hint: "<Enter expression>" },
        ],
        build: `${build}\u0001{0}\u0001{1}\u0001{2}`,
      }),
    );
  };

  const geoDialog = (which: "hide" | "attrs" | "text" | "label", p: GeometryPage) => {
    const ids = p.objects.map((o) => o.id);
    if (which === "text") {
      const v = p.view ?? GEO_VIEW;
      const at = (n: number) => String(Number(n.toFixed(2)));
      setWizard(openWizard({ kind: "wizard", title: "Text", arrows: false, fields: [{ label: "Text:", value: "" }, { label: "x:", value: at(v.x) }, { label: "y:", value: at(v.y) }], build: "geotext:{1}:{2}:{0}" }));
      return;
    }
    if (!ids.length) return setError("Error: No objects on this page");
    if (which === "hide") {
      setWizard(openWizard({ kind: "wizard", title: "Hide/Show", arrows: false, fields: p.objects.map((o) => ({ label: `Show ${o.id}`, value: o.hidden ? "No" : "Yes", check: true })), build: `geohide:${ids.join(",")}:${ids.map((_, i) => `{${i}}`).join(":")}` }));
      return;
    }
    if (which === "attrs") {
      const o = p.objects.find((x) => x.id === p.sel) ?? p.objects[0]!;
      const a = o.attrs;
      setWizard(
        openWizard({
          kind: "wizard",
          title: "Attributes",
          arrows: false,
          fields: [
            { label: "Object:", value: o.id, options: ids },
            { label: "Line Weight:", value: a?.weight ?? "Medium", options: ["Thin", "Medium", "Thick"] },
            { label: "Line Style:", value: a?.style ?? "Continuous", options: ["Continuous", "Dotted", "Dashed"] },
            { label: "Colour:", value: a?.colour ?? "Auto", options: COLOUR_OPTIONS },
          ],
          build: "geoattrs:{0}:{1}:{2}:{3}",
        }),
      );
      return;
    }
    // Coordinates and Equations: a point's coordinates, a line's or circle's equation. On a Graphs page they're the graph's:
    // the handheld's tool takes nothing drawn in Plane Geometry (checked on a real CX II CAS).
    const shapes = resolveGeo(p.objects);
    const plane = planeFigures(p.objects);
    const labelled = ids.filter((id) => {
      if (plane.has(id)) return false;
      const t = shapes.get(id)?.t;
      return t === "pt" || t === "line" || t === "circle";
    });
    if (!labelled.length) return setError("Error: Coordinates and Equations needs a point, a line or a circle");
    const first = p.sel && labelled.includes(p.sel) ? p.sel : labelled[0]!;
    setWizard(openWizard({ kind: "wizard", title: "Coordinates and Equations", arrows: false, fields: [{ label: "Object:", value: first, options: labelled }], build: "geolabel:{0}" }));
  };

  /** Graphs ▸ Actions: true when the id was one of them. */
  const graphsActions = (id: string): boolean => {
    const g = page?.kind === "graphs" ? page : null;
    if (!g) return false;
    // With one of the page's geometry objects selected, these act on the construction rather than the graphs.
    // In Plane Geometry there are only those.
    if ((g.geo?.sel || showsPlane(g)) && (id === "hideShow" || id === "attributes" || id === "coordinates")) {
      geoDialog(id === "hideShow" ? "hide" : id === "attributes" ? "attrs" : "label", geoShown(g));
      return true;
    }
    const fns = g.functions.map((f) => `f${f.n}`);
    const needFns = () => (fns.length ? false : (setError("Error: No functions on this page"), true));
    // The graph picked for the context menu comes first in the dialogs.
    const picked = g.pick !== undefined && fns.includes(`f${g.pick}`) ? g.functions.find((f) => f.n === g.pick)! : g.functions[0];
    const w = shownWindow(g);
    const centre = (v: number) => String(Number(v.toPrecision(4)));
    // The pointer menus' items (menus/graphs-context.ts): they act on what the menu was opened for.
    if (id.startsWith("gt:")) {
      const objs = menuObjs(graphCtx.current);
      const what = id.slice(3);
      if (what === "pin") setGraphs((q) => togglePins(q, objs.length ? objs : q.pick !== undefined ? [{ kind: "fn", n: q.pick }] : []));
      else if (what === "hide") heldByConditions(objs.map(objKey)) || setGraphs((q) => objs.reduce(hideObj, q));
      else if (what === "delete") setGraphs((q) => deleteObjs(q, objs));
      else if (what === "hideSelection") heldByConditions(pickedObjs(g).map(objKey)) || setGraphs((q) => ({ ...pickedObjs(q).reduce(hideObj, q), picked: undefined }));
      else if (what === "axesPin") setGraphs((q) => ({ ...q, pinAxes: !q.pinAxes || undefined }));
      else if (what.startsWith("axesColour:")) setGraphs((q) => ({ ...q, axesColour: what.slice(11) || undefined }));
      else if (what.startsWith("colour:")) setGraphs((q) => colourObjs(q, objs, what.slice(7)));
      else if (what === "conditions") {
        const on = graphCtx.current;
        graphConditions(...(on.kind === "axes" ? ["axes"] : on.kind === "value" || on.kind === "axisName" ? [on.part] : objs.map(objKey)));
      }
      else {
        const o = objs[0];
        if (what === "edit" && o?.kind === "rel") setGraphs((q) => openRelation(q, o.n));
        else if (what === "edit" && o?.kind === "par") setGraphs((q) => (o.polar ? openPolar(q, settings.angle === "deg", o.n) : openParametric(q, settings.angle === "deg", o.n)));
        else if (what === "trace" && o && (o.kind === "fn" || o.kind === "rel" || o.kind === "par")) setGraphs((q) => traceOn(q, o));
        else if (what === "calc" && o?.kind === "text") {
          // Calculate on a text works it out, as Actions ▸ Calculate does with that expression.
          const text = g.texts?.[o.i]?.text ?? "";
          setWizard(openWizard({ kind: "wizard", title: "Calculate", arrows: false, fields: [{ label: "Expression:", value: text, hint: "f1(2)-f2(2)" }], build: "gcalc:{0}" }));
        }
      }
      return true;
    }
    if (id.startsWith("graphColour:")) {
      const hex = id.slice(12);
      setGraphs((q) => ({ ...q, functions: q.functions.map((f) => (f.n === q.pick ? { ...f, attrs: { ...f.attrs, colour: hex || undefined } } : f)) }));
      return true;
    }
    switch (id) {
      case "pointer":
        setGraphs((q) => ({ ...q, tool: null, zoomBox: undefined, mathDraw: undefined, selected: undefined, pathPlot: undefined }));
        return true;
      case "selectRegion":
        setGraphs((q) => ({ ...startZoomBox(q), zoomBox: { ...startZoomBox(q).zoomBox!, select: true } }));
        return true;
      case "selectImage":
        setGraphs((q) => (q.image ? { ...q, imageSel: true, tool: null, editing: null, zoomBox: undefined, mathDraw: undefined, selected: undefined } : q));
        return true;
      case "selectGrid":
        setWizard(openWizard({ kind: "wizard", title: "Grid", arrows: false, fields: [{ label: "Grid:", value: { none: "No Grid", dot: "Dot Grid", line: "Lined Grid" }[g.grid], options: ["No Grid", "Dot Grid", "Lined Grid"] }], build: "gridtype:{0}" }));
        return true;
      case "hideShow": {
        const all = graphList(g).slice(0, 10);
        if (!all.length) return setError("Error: No graphs on this page"), true;
        setWizard(openWizard({ kind: "wizard", title: "Hide/Show", arrows: false, fields: all.map((x) => ({ label: `Show ${x.name}`, value: x.hidden ? "No" : "Yes", check: true })), build: `hideshow:${all.map((x) => x.name).join(",")}:${all.map((_, i) => `{${i}}`).join(":")}` }));
        return true;
      }
      case "attributes": {
        if (needFns()) return true;
        const a = picked!.attrs;
        setWizard(
          openWizard({
            kind: "wizard",
            title: "Attributes",
            arrows: false,
            fields: [
              { label: "Graph:", value: `f${picked!.n}`, options: fns },
              { label: "Line Weight:", value: a?.weight ?? "Medium", options: ["Thin", "Medium", "Thick"] },
              { label: "Line Style:", value: a?.style ?? "Continuous", options: ["Continuous", "Dotted", "Dashed"] },
              { label: "Colour:", value: a?.colour ?? "Auto", options: COLOUR_OPTIONS },
            ],
            build: "attrs:{0}:{1}:{2}:{3}",
          }),
        );
        return true;
      }
      case "graphCondPick":
        if (picked) graphConditions(`f${picked.n}`);
        return true;
      case "setConditions": {
        // The handheld's tool takes a click on any object; here it's picked from a list where there's more than one.
        if (g.geo?.sel) return geoConditions(g.geo.sel), true;
        const plane = showsPlane(g);
        const texts = (g.texts ?? []).flatMap((t, i) => (!plane || t.plane ? [{ name: `“${t.text}”`, key: `text:${i}` }] : []));
        const all = [
          ...(plane ? geoShown(g).objects.map((o) => ({ name: o.id, key: `geo:${o.id}` })) : graphList(g).flatMap((x) => (x.kind === "scatter" || x.kind === "de" ? [] : [{ name: x.name, key: x.name }]))),
          ...(plane ? [] : (g.customPlots ?? []).map((c) => ({ name: `p${c.n}`, key: `p${c.n}` }))),
          ...texts,
        ];
        // The axes too, but a page's only graph is asked about straight away: theirs are on the ctrl menu over them.
        if (all.length !== 1 && !plane && g.axes && !g.hideAnalytic) all.push(...AXIS_PARTS.filter((x) => !g.hideEndValues || !x.end));
        if (!all.length) return setError("Error: Nothing on this page to set conditions on"), true;
        if (all.length === 1) return pickConditions(all[0]!.key), true;
        const names = all.map((x) => x.name);
        const first = picked && !plane ? `f${picked.n}` : names[0]!;
        setWizard(openWizard({ kind: "wizard", title: "Set Conditions", arrows: false, fields: [{ label: "Object:", value: first, options: names, codes: all.map((x) => x.key) }], build: "condpick:{0}" }));
        return true;
      }
      case "graphHidePick":
        if (picked && heldByConditions([`f${picked.n}`])) return true;
        setGraphs((q) => ({ ...q, functions: q.functions.map((f) => (f.n === q.pick ? { ...f, hidden: true } : f)), pick: undefined }));
        return true;
      case "graphDeletePick":
        setGraphs((q) => (q.pick === undefined ? q : deleteObjs(q, [{ kind: "fn", n: q.pick }])));
        return true;
      case "graphEditPick":
        if (g.pick !== undefined) setGraphs((q) => ({ ...openEntry(q, q.pick!), pick: undefined }));
        return true;
      case "graphPinAll":
        setGraphs((q) => ({ ...q, pinAll: !q.pinAll || undefined }));
        return true;
      case "graphText":
        setWizard(openWizard({ kind: "wizard", title: "Text", arrows: false, fields: [{ label: "Text:", value: "" }, { label: "x:", value: centre((w.xmin + w.xmax) / 2) }, { label: "y:", value: centre((w.ymin + w.ymax) / 2) }], build: "gtext:{1}:{2}:{0}" }));
        return true;
      case "coordinates":
        if (needFns()) return true;
        setWizard(openWizard({ kind: "wizard", title: "Coordinates and Equations", arrows: false, fields: [{ label: "Point on:", value: fns[0], options: fns }, { label: "x:", value: "0" }], build: "coords:{0}:{1}" }));
        return true;
      case "graphCalculate":
        setWizard(openWizard({ kind: "wizard", title: "Calculate", arrows: false, fields: [{ label: "Expression:", value: "", hint: "f1(2)-f2(2)" }], build: "gcalc:{0}" }));
        return true;
      case "redefine": {
        const all = graphList(g).filter((x) => x.kind !== "scatter");
        if (!all.length) return setError("Error: No graphs on this page"), true;
        setWizard(openWizard({ kind: "wizard", title: "Redefine", arrows: false, fields: [{ label: "Graph:", value: all[0]!.name, options: all.map((x) => x.name) }], build: "redefine:{0}" }));
        return true;
      }
      case "viewGraphing":
        // The analytic window is the Graphing view itself, so it's never hidden there.
        // The entry line opens with it (checked on a real CX II CAS).
        setGraphs((q) => ({ ...openEntry(q, nextFree(q, takenFns)), view: undefined, axes: true, hideAnalytic: undefined }));
        return true;
      case "viewPlane":
        // Plane Geometry: no axes and no entry line; the analytic window is hidden unless Settings says to show it, as on the handheld (checked on a real CX II CAS).
        setGraphs((q) => ({ ...q, view: "plane", axes: false, grid: "none", editing: null, hideAnalytic: q.gsettings?.analyticInPlane !== true, plane: q.plane ?? PLANE_VIEW }));
        return true;
      case "view3d":
        if (PTT?.no3d) {
          setError("Error: 3D Graphing is disabled in Press-to-Test");
          return true;
        }
        setGraphs((q) => ({ ...q, view: "3d", tool: null, editing: null }));
        return true;
      case "viewAnalytic":
        // Showing the analytic window in Plane Geometry brings its axes and the entry line back with it; hiding it takes the entry line away (checked on a real CX II CAS).
        setGraphs((q) => (q.hideAnalytic ? { ...openEntry(q, nextFree(q, takenFns)), hideAnalytic: false, axes: true } : { ...q, hideAnalytic: true, editing: null }));
        return true;
      case "viewScale":
        setGraphs((q) => ({ ...q, hideScale: !q.hideScale || undefined }));
        return true;
      case "viewEndValues":
        setGraphs((q) => ({ ...q, hideEndValues: !q.hideEndValues }));
        return true;
      case "viewGuides":
        setGraphs((q) => ({ ...q, hideGuides: !q.hideGuides }));
        return true;
      case "pathFn":
      case "pathPar":
      case "pathPolar": {
        const target =
          id === "pathFn"
            ? g.functions.find((f) => !f.hidden)
            : (g.parametrics ?? []).find((c) => !c.hidden && Boolean(c.polar) === (id === "pathPolar"));
        if (!target) return setError(`Error: No ${id === "pathFn" ? "function" : id === "pathPar" ? "parametric curve" : "polar curve"} to follow`), true;
        setGraphs((q) => ({ ...q, tool: null, pathPlot: { kind: id === "pathFn" ? "fn" : "par", n: target.n, ...("polar" in target && target.polar ? { polar: true } : {}), started: Date.now() } }));
        return true;
      }
      case "pathSetup":
        setWizard(openWizard({ kind: "wizard", title: "Path Setup", arrows: false, fields: [{ label: "Duration (s):", value: String(g.pathSeconds ?? 4) }], build: "pathsetup:{0}" }));
        return true;
      case "geoTrace":
        setGraphs((q) => ({ ...q, geoTrace: !q.geoTrace }));
        say(g.geoTrace ? "Geometry Trace off" : "Geometry Trace on: move a slider and the graphs leave their earlier places drawn");
        return true;
      case "geoTraceErase":
        setGraphs((q) => ({ ...q, traceErased: (q.traceErased ?? 0) + 1 }));
        return true;
      case "graphSettings": {
        const grid = { none: "No Grid", dot: "Dot Grid", line: "Lined Grid" }[g.grid];
        // Plane Geometry shows no grid, so the handheld greys Grid there.
        setWizard(geoSettingsWizard(g.gsettings ?? {}, { value: grid, enabled: g.view !== "plane" }, !g.hideEndValues, "gsettings:{0}:{1}:{2}:{3}:{4}:{5}:{6}:{7}:{8}:{9}"));
        return true;
      }
      case "mathDraw":
        setGraphs((q) => ({ ...q, tool: null, editing: null, zoomBox: undefined, mathDraw: !q.mathDraw }));
        say("MathDraw: draw a line or a circle on the graph. Esc stops.");
        return true;
    }
    return false;
  };

  /** The dialogs Graphs ▸ Actions opened, once filled in. */
  const graphsWizard = async (built: string) => {
    const e = engine.current;
    const [kind, ...rest] = built.split(":");
    const arg = rest.join(":").trim();
    const num = async (t: string) => (e ? Number((await e.giac(`evalf(${translate(parse(t || "0"), settings).giac})`)).trim()) : NaN);
    switch (kind) {
      case "pathsetup": {
        const s = await num(arg);
        if (!(s > 0)) return setError("Error: The duration is a positive number of seconds");
        return setGraphs((g) => ({ ...g, pathSeconds: s }));
      }
      case "gsettings": {
        const v = rest;
        const grid = v[3]?.trim();
        return setGraphs((g) => ({
          ...g,
          hideEndValues: v[5]?.trim() !== "Yes",
          grid: g.view === "plane" ? g.grid : grid === "Dot Grid" ? "dot" : grid === "Lined Grid" ? "line" : "none",
          gsettings: { ...g.gsettings, ...geoSettingsFrom(v) },
        }));
      }
      case "gridtype":
        return setGraphs((g) => ({ ...g, grid: arg === "Dot Grid" ? "dot" : arg === "Lined Grid" ? "line" : "none" }));
      case "hideshow": {
        const [names = "", ...vals] = rest;
        const shown = new Map(names.split(",").map((n, i) => [n, vals[i]?.trim() !== "No"]));
        if (page?.kind === "graphs" && heldByConditions(graphList(page).filter((x) => shown.get(x.name) === false && !x.hidden).map((x) => x.name))) return;
        const hide = (name: string, h: boolean | undefined) => (shown.has(name) ? !shown.get(name) || undefined : h);
        return setGraphs((g) => ({
          ...g,
          functions: g.functions.map((f) => ({ ...f, hidden: hide(`f${f.n}`, f.hidden) })),
          relations: g.relations?.map((r) => ({ ...r, hidden: hide(`rel${r.n}`, r.hidden) })),
          parametrics: g.parametrics?.map((c) => ({ ...c, hidden: hide(`${c.polar ? "r" : "x"}${c.n}`, c.hidden) })),
          sequences: g.sequences?.map((s) => ({ ...s, hidden: hide(`u${s.n}`, s.hidden) })),
          scatters: g.scatters?.map((s) => ({ ...s, hidden: hide(`s${s.n}`, s.hidden) })),
          des: g.des?.map((d) => ({ ...d, hidden: hide(`d${d.n}`, d.hidden) })),
        }));
      }
      case "attrs": {
        const [fn = "", weight, style, colour] = rest.map((s) => s.trim());
        const n = Number(fn.slice(1));
        return setGraphs((g) => ({
          ...g,
          functions: g.functions.map((f) => (f.n !== n ? f : { ...f, attrs: { weight: weight as "Thin", style: style as "Continuous", colour: colour === "Auto" ? undefined : colour } })),
        }));
      }
      case "condition": {
        const [keys = "", show, line, fill] = rest.join(":").split("\u0001").map((s) => s.trim());
        try {
          const [condition, lined, filled] = [show, line, fill].map((src) => (src ? { text: src, giac: translate(parse(src), settings).giac } : undefined));
          const cond = show || line || fill ? { ...(show ? { show } : {}), ...(line ? { line } : {}), ...(fill ? { fill } : {}) } : undefined;
          const of = keys.split(",");
          // A function's are the engine's to work out, as it's plotted; the rest are the page's (graphs/conditions.ts).
          return setGraphs((g) =>
            of.reduce((q, key) => setConditions(q, key, cond), {
              ...g,
              functions: g.functions.map((f) => (of.includes(`f${f.n}`) ? { ...f, condition, line: lined, fill: filled, ...(condition ? { hidden: undefined } : {}) } : f)),
            }),
          );
        } catch {
          return setError("Error: Syntax");
        }
      }
      case "condpick":
        return pickConditions(arg);
      case "gtext": {
        const [xs = "", ys = "", ...text] = rest;
        const [x, y] = [await num(xs), await num(ys)];
        if (![x, y].every(Number.isFinite)) return setError("Error: The place is two numbers, x and y");
        return setGraphs((g) => ({ ...g, texts: [...(g.texts ?? []), { x, y, text: text.join(":"), ...(showsPlane(g) ? { plane: true as const } : {}) }] }));
      }
      case "coords": {
        const [fn = "", xs = ""] = rest.map((s) => s.trim());
        const n = Number(fn.slice(1));
        const x = await num(xs);
        const p = page?.kind === "graphs" ? page : null;
        if (!e || !p || !Number.isFinite(x)) return setError("Error: x is a number");
        const y = await valueAt(e.giacIn(graphAngleOf(p, settings.angle)), fnName(p.id, n), x);
        if (!Number.isFinite(y)) return setError(`Error: f${n} is undefined at x = ${x}`);
        const mark: Mark = { kind: "point", fn: n, x, y, title: "point" };
        setGraphs((g) => ({ ...g, marks: [...g.marks, mark] }));
        return say(markSaid(mark));
      }
      case "gcalc": {
        if (!e) return;
        const r = await evaluate(arg, e.giac, { settings });
        if (!r.ok) return setError(r.error);
        const w = page?.kind === "graphs" ? shownWindow(page) : STANDARD;
        // The result goes near the top left, under any already there.
        setGraphs((g) => ({ ...g, texts: [...(g.texts ?? []), { x: w.xmin + (w.xmax - w.xmin) * 0.05, y: w.ymax - (w.ymax - w.ymin) * (0.2 + 0.07 * (g.texts?.length ?? 0)), text: `${arg} = ${r.outputText}`, ...(showsPlane(g) ? { plane: true as const } : {}) }] }));
        return say(`${arg} = ${r.outputText}`);
      }
      case "redefine": {
        const m = /^(f|rel|x|r|u|s|d)(\d+)$/.exec(arg);
        if (!m) return;
        const n = Number(m[2]);
        return setGraphs((g) =>
          m[1] === "f" ? openEntry(g, n) : m[1] === "rel" ? openRelation(g, n) : m[1] === "x" ? openParametric(g, settings.angle === "deg", n) : m[1] === "r" ? openPolar(g, settings.angle === "deg", n) : m[1] === "u" ? openSequence(g, n) : m[1] === "d" ? openDE(g, n) : m[1] === "s" ? openScatter(g, n) : g,
        );
      }
    }
  };

  /**
   * Analyze Conics on the page's conic: the first shown relation that is one
   * (its coefficients read from the engine), the result added as marks.
   */
  const analyzeConic = async (f: ConicFeature) => {
    const e = engine.current;
    const g = page?.kind === "graphs" ? page : null;
    if (!e || !g) return;
    for (const r of g.relations ?? []) {
      if (r.hidden || r.op !== "=") continue;
      const k = await conicOf(e.giac, relName(g.id, r.n), settings.mode === "approx");
      if (!k) continue;
      const res = conicFeature(k, f, conicDecimal(g, settings));
      // The handheld says nothing at all here (checked on a real CX II CAS), which leaves a student wondering, and one
      // with a screen reader not knowing: a word at the foot of the page, but no error to put away.
      if (!res) return void toast(`No ${{ latus: "latus rectum", axes: "axes of symmetry" }[f as string] ?? f} to mark on ${k.kind === "ellipse" ? "an" : "a"} ${k.kind}`);
      // A value goes where it's clicked, as on the handheld (placing); until then, and for a student with no pointer,
      // it's in from the top left, under any already there.
      const w = g.window;
      const under = g.marks.filter((m) => m.kind === "value" && m.at).length;
      const marks: Mark[] = [
        ...res.points.map((q, i) => ({ kind: "point" as const, fn: 0, rel: r.n, ...q, i })),
        ...res.lines.map((l, i) => ({ kind: "line" as const, rel: r.n, ...l, i })),
        ...res.chords.map((c, i) => ({ kind: "chord" as const, rel: r.n, ...c, i })),
        ...res.values.map((v) => ({ kind: "value" as const, rel: r.n, ...v, at: [w.xmin + (w.xmax - w.xmin) * 0.12, w.ymax - (w.ymax - w.ymin) * (0.1 + 0.12 * under)] as [number, number] })),
      ];
      const fresh = marks.filter((m) => !g.marks.some((o) => sameMark(o, m)));
      const placing = fresh.some((m) => m.kind === "value") || undefined;
      setGraphs((q) => ({ ...q, marks: [...q.marks, ...marks.filter((m) => !q.marks.some((o) => sameMark(o, m)))], placing, ...(placing ? { tool: null, editing: null } : {}) }));
      say(marks.map(markSaid).join(". ") + (placing ? ". Click where it goes, or move it with the arrows and press Enter." : ""));
      return;
    }
    setError("Error: No conic on this page: enter one as a relation, such as x^2+y^2=4");
  };

  const graphAction = useCallback(
    (id: string) => {
      if (id.startsWith("conic:")) return void analyzeConic(id.slice(6) as ConicFeature);
      // 3D Graphing's own (graphs/view3d.ts): g3d: changes the page, g3dw: opens one of its dialogs.
      if (id === "g3d:edit") return setGraphs((g) => editPicked3d(g));
      if (id === "g3d:hide" && page?.kind === "graphs" && heldByConditions([picked3d(page) ?? ""])) return;
      if (id.startsWith("g3d:")) return setGraphs((g) => graph3dView(g, id.slice(4)));
      if (id.startsWith("g3dw:")) {
        const w = page?.kind === "graphs" ? graph3dWizard(page, id.slice(5), COLOUR_PALETTE) : null;
        return void (w && ("error" in w ? setError(w.error) : setWizard(openWizard(w))));
      }
      if (graphsActions(id)) return;
      if (id === "zoomBox") return setGraphs((g) => startZoomBox(g));
      if (id === "zoomIn" || id === "zoomOut") return setGraphs((g) => startZoomAt(g, id === "zoomIn" ? 1 / 2 : 2));
      if (id === "traceAll") return setGraphs((g) => startTool(g, "traceAll"));
      if (id === "traceStep") {
        const step = page?.kind === "graphs" ? page.traceStep : undefined;
        return setWizard(
          openWizard({ kind: "wizard", title: "Trace Step", arrows: false, fields: [{ label: "Trace Step:", value: step === undefined ? "Automatic" : String(step), options: ["Automatic"], free: true }], build: "tracestep:{0}" }),
        );
      }
      // The window last set in Window Settings or by Zoom – In, Out or Box, its scales Auto (checked on a real CX II CAS).
      if (id === "zoomUser") return setGraphs((g) => ({ ...g, window: withAutoScales(g.userWindow ?? STANDARD) }));
      if (id === "zoomData") return void zoomToData();
      if (id === "zoomFit") return void zoomToFit();
      if (id.startsWith("zoom")) {
        // The page's Graphing Angle, or the document's when it's Auto.
        setGraphs((g) => ({ ...g, window: zoomed(id, g.window, samples.current, 1.5, fitPoints.current, graphAngleOf(g, settings.angle)) }));
      } else if (id === "windowSettings" && page?.kind === "graphs") {
        const w = page.window;
        // As the handheld shows them: up to 13 decimal places (−6.6666666666667), or the text an end was set as (2*π).
        const f = windowNumber;
        // A scale is Auto unless one was typed (Zoom – In and Out keep a typed one).
        const scale = (v: number, lo: number, hi: number, axis: "x" | "y") => (w.fixed?.[axis] || v !== autoScale(lo, hi, axis) ? f(v) : "Auto");
        const scaleField = (label: string, value: string) => ({ label, value, options: ["Auto"], free: true });
        setWizard(
          openWizard({
            kind: "wizard",
            title: "Window Settings",
            arrows: false,
            fields: [
              { label: "XMin:", value: windowValue(w, "xmin") },
              { label: "XMax:", value: windowValue(w, "xmax") },
              scaleField("XScale:", scale(w.xscl, w.xmin, w.xmax, "x")),
              { label: "YMin:", value: windowValue(w, "ymin") },
              { label: "YMax:", value: windowValue(w, "ymax") },
              scaleField("YScale:", scale(w.yscl, w.ymin, w.ymax, "y")),
            ],
            build: "window:{0}:{1}:{2}:{3}:{4}:{5}",
          }),
        );
      } else if (id === "graphTrace" || id.startsWith("analyze")) setGraphs((g) => startTool(g, id));
      // Split-screen Table opens with a column for each function shown; Remove Table forgets it, as on the handheld.
      else if (id === "tableSplit")
        setGraphs((g) => (g.table ? { ...g, table: false, tableFocus: false, tableState: undefined } : { ...g, table: true, tableFocus: true, tableState: fnt.openTable(pageTableFns(g).map((f) => f.label), []) }));
      // In 3D Graphing, Delete all takes the surfaces away.
      else if (id === "deleteAll") setGraphs((g) => (g.view === "3d" ? { ...g, surfaces: [], psurfaces: [], editing: null } : { ...g, functions: [], marks: [], tool: null }));
      else if (id === "viewDotGrid") setGraphs((g) => ({ ...g, grid: "dot" }));
      else if (id === "viewLinedGrid") setGraphs((g) => ({ ...g, grid: "line" }));
      else if (id === "viewNoGrid") setGraphs((g) => ({ ...g, grid: "none" }));
      else if (id === "viewHideAxes" && heldByConditions(["axes"])) return;
      else if (id === "viewHideAxes") setGraphs((g) => ({ ...g, axes: !g.axes }));
      else if (id === "viewEntryLine")
        setGraphs((g) => (g.editing !== null ? { ...g, editing: null } : g.view === "3d" ? openSurface(g) : openEntry(g, nextFree(g, takenFns))));
      // In 3D Graphing the entry line takes z(x,y), or xp, yp, zp of (t,u).
      else if (id === "entryFunction") setGraphs((g) => (g.view === "3d" ? openSurface(g) : openEntry(g, nextFree(g, takenFns))));
      else if (id === "entryRelation") setGraphs((g) => openRelation(g));
      else if (id.startsWith("eqtpl:")) {
        const form = astToRow(parse(id.slice(6)));
        setGraphs((g) => {
          const o = openRelation(g);
          return { ...o, edit: { row: form, cursor: { path: [], index: form.length } } };
        });
      }
      else if (id === "insertSlider") {
        newSlider(page?.kind === "graphs" ? page.sliders : undefined);
      }
      else if (id === "entryParametric") setGraphs((g) => (g.view === "3d" ? openPSurface(g) : openParametric(g, settings.angle === "deg")));
      else if (id === "entryPolar") setGraphs((g) => openPolar(g, settings.angle === "deg"));
      else if (id === "entrySequence") setGraphs((g) => openSequence(g));
      else if (id === "entryCustom") {
        const g = page?.kind === "graphs" ? page : null;
        const names = (g?.sequences ?? []).map((s) => `u${s.n}`);
        if (names.length < 2) setError("Error: A custom plot needs two sequences");
        else
          setWizard(
            openWizard({
              kind: "wizard",
              title: "Custom Plot",
              arrows: false,
              fields: [
                { label: "X:", value: names[0], options: names },
                { label: "Y:", value: names[1], options: names },
              ],
              build: "seqcustom:{0}:{1}",
            }),
          );
      }
      else if (id === "entryDiffEq") setGraphs((g) => openDE(g));
      else if (id === "entryScatter") setGraphs((g) => openScatter(g));
      else if (id === "deSettings" && page?.kind === "graphs") {
        const s = page.deSettings ?? DE_DEFAULTS;
        const f = (v: number) => String(Number(v.toPrecision(14)));
        setWizard(
          openWizard({
            kind: "wizard",
            title: "Differential Equation",
            arrows: false,
            fields: [
              { label: "Solution Method:", value: s.method, options: ["Euler", "Runge-Kutta"] },
              { label: "Iterations Between Plot Step:", value: f(s.iterations) },
              { label: "Field:", value: s.field, options: ["Slope", "None"] },
              { label: "Plot Start:", value: f(s.start) },
              { label: "Plot End:", value: f(s.end) },
              { label: "Plot Step:", value: f(s.step) },
              { label: "Field Resolution:", value: f(s.resolution) },
            ],
            build: "deset:{0}:{1}:{2}:{3}:{4}:{5}:{6}",
          }),
        );
      }
    },
    [page, setGraphs, settings.angle, takenFns, defined],
  );

  /**
   * A change to the document's pages or problems (delete, rename, the Page
   * Sorter). When the shown problem is the one deleted, the problem shown
   * next has its variables brought back from the document; when it's only
   * renumbered, the engine already has the right ones.
   */
  const restructure = useCallback(
    (next: CasDocument | null, refused: string) => {
      if (!next) return setError(refused);
      const d = latestDoc.current;
      const e = engine.current;
      const before = problemOf(d.pages[d.active]);
      const shownId = next.pages[next.active]!.id;
      const was = problemOf(d.pages.find((p) => p.id === shownId));
      const now = problemOf(next.pages[next.active]);
      shownProblem.current = now;
      if (was === before) return setDoc(next);
      const arriving = d.problems?.[String(was)] ?? [];
      const problems = { ...(next.problems ?? {}) };
      delete problems[String(now)];
      setDoc({ ...next, problems });
      lastAns.current = undefined;
      if (e) {
        setDefiningDoc(true);
        void (async () => {
          try {
            await e.clearAll();
            await e.restore(arriving);
            await definePages(e, next.pages, now, current.current.settings);
            setDefined(definedNames(e.saved));
            await applyPending(now);
          } finally {
            setDefiningDoc(false);
          }
        })();
      }
    },
    [applyPending],
  );

  /** Ctrl+Tab and a click on another region: the app there takes the keys; an empty region asks which app to put there. */
  const focusRegion = useCallback((dir: 1 | -1) => {
    const r = nextRegion(latestDoc.current, dir);
    if (!r) return;
    if ("active" in r) setDoc((d) => ({ ...d, active: r.active }));
    else askRegion(r.group, r.slot);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function askRegion(group: number, slot: number) {
    fillTarget.current = { group, slot };
    creatingNew.current = false;
    showMenu(ADD_PAGE);
  }

  /** The Page Sorter's keys: choose, open, move or delete a page. */
  const sorterKey = useCallback(
    (key: Key) => {
      const d = latestDoc.current;
      const sel = sorter ?? 0;
      const all = units(d);
      const u = unitOf(d, sel);
      if (key.k === "esc") return setSorter(null);
      if (key.k === "enter") {
        setDoc((x) => ({ ...x, active: sel }));
        return setSorter(null);
      }
      if (key.k === "left" || key.k === "up" || key.k === "right" || key.k === "down") {
        const step = key.k === "left" || key.k === "up" ? -1 : 1;
        return setSorter(all[Math.max(0, Math.min(all.length - 1, u + step))]?.pages[0] ?? sel);
      }
      if (key.k === "selectLeft" || key.k === "selectRight") {
        const r = movePage(d, sel, key.k === "selectLeft" ? -1 : 1);
        setDoc(r.doc);
        return setSorter(r.index);
      }
      if (key.k === "delete" || key.k === "backspace" || key.k === "cut") {
        const next = deletePage(d, sel);
        restructure(next, "Error: A document keeps at least one page");
        if (next) setSorter(Math.min(sel, next.pages.length - 1));
      }
    },
    [sorter, restructure],
  );

  /** A dialog's defaults that depend on the problem: Save RegEqn to the first function not defined yet, as the handheld picks it. */
  const prepWizard = useCallback(
    (w: WizardState): WizardState => {
      const i = w.wizard.fields.findIndex((f) => f.label === "Save RegEqn to:");
      if (i < 0) return w;
      const free = Array.from({ length: 99 }, (_, k) => `f${k + 1}`).find((n) => !defined.has(n)) ?? "f1";
      return { ...w, values: w.values.map((v, k) => (k === i ? free : v)) };
    },
    [defined],
  );

  /** A new Data & Statistics page beside the active one (Quick Graph, Summary Plot, Shade area, Shade P value). */
  const plotBeside = useCallback((problem: number, plot: Partial<DataStatsPage>) => setDoc((d) => splitWith(d, { ...(newPage("datastats", problem) as DataStatsPage), ...plot })), []);

  /**
   * The highest a density (`pdf` of x, as text) reaches across the window,
   * from 41 samples. nudge: x = 0 is sampled at 0.01, where χ² and F can be
   * infinite.
   */
  const densityTop = useCallback(
    async (pdf: (x: string) => string, xmin: number, xmax: number, nudge = false) => {
      const e = engine.current;
      if (!e) return 0;
      const num = async (t: string) => Number((await e.giac(`evalf(${translate(parse(t), settings).giac})`)).trim());
      let top = 0;
      for (let k = 0; k <= 40; k++) {
        const x = xmin + ((xmax - xmin) * k) / 40;
        const y = await num(pdf(String(x === 0 && nudge ? 0.01 : x))).catch(() => 0);
        if (Number.isFinite(y)) top = Math.max(top, y);
      }
      return top;
    },
    [settings],
  );

  /**
   * Draw ▸ Shade area for a Cdf run from the spreadsheet: a Data &
   * Statistics page beside it with the distribution's density plotted, the
   * window fitted to it, and the area between the bounds shaded.
   */
  const drawDistribution = useCallback(
    async (formula: string, problem: number) => {
      const m = /^(normCdf|tCdf|χ²Cdf|FCdf)\((.*)\)$/.exec(formula);
      if (!m) return;
      const [lo = "-∞", hi = "∞", ...p] = sheet.splitList(`{${m[2]}}`).map((a) => a.trim());
      const dist = m[1];
      const pdf = (x: string) => (dist === "normCdf" ? `normPdf(${x},${p[0] ?? 0},${p[1] ?? 1})` : dist === "tCdf" ? `tPdf(${x},${p[0]})` : dist === "χ²Cdf" ? `χ²Pdf(${x},${p[0]})` : `FPdf(${x},${p[0]},${p[1]})`);
      const [mu, sd] = [Number(p[0] ?? 0), Number(p[1] ?? 1)];
      const df = Number(p[0]);
      const [xmin, xmax] = dist === "normCdf" ? [mu - 4 * sd, mu + 4 * sd] : dist === "tCdf" ? [-4.5, 4.5] : [0, dist === "χ²Cdf" ? df + 4 * Math.sqrt(2 * df) : 5];
      if (!Number.isFinite(xmin) || !Number.isFinite(xmax) || xmax <= xmin) return;
      const top = (await densityTop(pdf, xmin, xmax)) || 1;
      const bound = (b: string, edge: number) => (/∞/.test(b) ? String(edge) : b);
      plotBeside(problem, {
        functions: [pdf("x")],
        shade: { fn: 0, from: bound(lo, xmin), to: bound(hi, xmax) },
        window: { xmin, xmax, ymin: -top * 0.08, ymax: top * 1.15, xscl: 1, yscl: 1 },
      });
    },
    [densityTop, plotBeside],
  );

  /**
   * Shade P value for a test run from the spreadsheet: the test statistic's
   * distribution on a Data & Statistics page beside it, with the tail the
   * alternative hypothesis points to shaded (both tails for ≠),
   * and the P value under it.
   */
  const drawPValue = useCallback(
    async (rows: [string, unknown][], problem: number) => {
      const e = engine.current;
      if (!e) return;
      const get = (label: string) => {
        const v = rows.find(([l]) => l === label)?.[1];
        return typeof v === "number" ? v : NaN;
      };
      const hypText = String(rows.find(([l]) => l === "Alternate Hyp")?.[1] ?? "");
      const hyp = hypText.includes("<") ? -1 : hypText.includes(">") ? 1 : 0;
      const p = get("PVal");
      let pdf: (x: string) => string;
      let stat: number;
      let [xmin, xmax] = [-4, 4];
      if (Number.isFinite(get("z"))) {
        stat = get("z");
        pdf = (x) => `normPdf(${x},0,1)`;
      } else if (Number.isFinite(get("t"))) {
        stat = get("t");
        pdf = (x) => `tPdf(${x},${get("df")})`;
        [xmin, xmax] = [-4.5, 4.5];
      } else if (Number.isFinite(get("χ²"))) {
        stat = get("χ²");
        const df = get("df");
        pdf = (x) => `χ²Pdf(${x},${df})`;
        [xmin, xmax] = [0, Math.max(df + 4 * Math.sqrt(2 * df), stat * 1.15)];
      } else if (Number.isFinite(get("F"))) {
        stat = get("F");
        pdf = (x) => `FPdf(${x},${get("dfNumer")},${get("dfDenom")})`;
        [xmin, xmax] = [0, Math.max(5, stat * 1.2)];
      } else return;
      if (!Number.isFinite(stat) || pdf("x").includes("NaN")) return;
      // z and t are symmetric about 0; χ² and F start at 0.
      const symmetric = xmin < 0;
      if (symmetric) [xmin, xmax] = [Math.min(xmin, -Math.abs(stat) - 0.5), Math.max(xmax, Math.abs(stat) + 0.5)];
      const top = Math.min((await densityTop(pdf, xmin, xmax, !symmetric)) || 1, 2);
      const num = async (text: string) => Number((await e.giac(`evalf(${translate(parse(text), settings).giac})`)).trim());
      const f = (v: number) => String(Number(v.toPrecision(12)));
      const label = `PVal = ${Number(p.toPrecision(6))}`;
      let shade: NonNullable<DataStatsPage["shade"]>;
      if (symmetric && hyp === 0) shade = { fn: 0, from: f(Math.abs(stat)), to: f(xmax), also: { from: f(xmin), to: f(-Math.abs(stat)) }, label };
      else if (pdf("x").startsWith("FPdf") && hyp === 0) {
        // F's ≠ isn't symmetric: the statistic's own tail, and the other tail cut
        // where its area is the same half of the P value.
        const [dn, dd] = [get("dfNumer"), get("dfDenom")];
        const upper = (await num(`FCdf(0,${f(stat)},${dn},${dd})`).catch(() => 1)) > 0.5;
        const cut = await num(`invF(${f(upper ? p / 2 : 1 - p / 2)},${dn},${dd})`).catch(() => NaN);
        if (Number.isFinite(cut) && !upper) xmax = Math.max(xmax, cut * 1.1);
        const mirror = Number.isFinite(cut) ? (upper ? { from: f(0), to: f(cut) } : { from: f(cut), to: f(xmax) }) : undefined;
        shade = upper ? { fn: 0, from: f(stat), to: f(xmax), also: mirror, label } : { fn: 0, from: f(0), to: f(stat), also: mirror, label };
      } else {
        // χ² is always its upper tail.
        const right = !symmetric ? hyp >= 0 : hyp > 0;
        shade = right ? { fn: 0, from: f(stat), to: f(xmax), label } : { fn: 0, from: f(xmin), to: f(stat), label };
      }
      plotBeside(problem, { functions: [pdf("x")], values: [f(stat)], shade, window: { xmin, xmax, ymin: -top * 0.08, ymax: top * 1.15, xscl: 1, yscl: 1 } });
    },
    [settings, densityTop, plotBeside],
  );

  // ---- The function table (table/fn-table.ts): Graphs' Split-screen Table and a Lists page's Table.

  /**
   * The functions a table on this page can pick from: the problem's Graphs
   * functions and the one-variable functions defined in Calculator, as the
   * handheld's picker lists them (checked on a real CX II CAS).
   */
  const tableFnsOf = (p: Page): TableFn[] => {
    const graphs = problemFunctions(latestDoc.current, problemOf(p));
    const calc = [...definedFunctions(engine.current?.saved ?? [])]
      .filter(([, f]) => f.params.length === 1)
      .map(([label, f]): TableFn => ({ name: giacName(label), label, text: f.source ?? f.body }));
    return fnt.sortFns([...graphs, ...calc]);
  };
  /** The cursor's cell as the table's line shows it, for Copy. */
  const tableLine = useRef("");
  const onTableLine = useCallback((text: string) => {
    tableLine.current = text;
  }, []);
  /** The active page's table, if it shows one. */
  const currentTable = (): FnTableState | undefined => {
    const p = latestDoc.current.pages[latestDoc.current.active];
    if (p?.kind === "lists") return p.table;
    if (p?.kind === "graphs" && p.table) return p.tableState ?? fnt.openTable(pageTableFns(p).map((f) => f.label), []);
    return undefined;
  };
  /** Change the active page's table. */
  const setTable = (fn: (t: FnTableState) => FnTableState) => {
    if (page?.kind === "graphs") setGraphs((g) => (g.table ? { ...g, tableState: fn(g.tableState ?? fnt.openTable(pageTableFns(g).map((f) => f.label), [])) } : g));
    else if (page?.kind === "lists") setLists((p) => (p.table ? { ...p, table: fn(p.table) } : p));
  };
  /** The table's menu items (Table ▸, Actions ▸ Resize ▸, its ctrl menu and a column's menu). */
  const tableAction = (id: string) => {
    const t = currentTable();
    if (!t || !page) return;
    const fns = tableFnsOf(page);
    const col = t.col ?? 0;
    if (id === "fnTableDelete") {
      const r = fnt.deleteColumn(t, fns);
      // The handheld refuses it on the x column.
      if (r === "invalid") setConfirm({ title: "Selection Error", lines: ["Delete Column works on a function's column."], ok: () => undefined });
      else setTable(() => r);
    } else if (id === "fnTableChoose") setTable((x) => fnt.choose(x, fns));
    else if (id === "fnTableEdit") setTable((x) => fnt.editExpression(x, fns));
    else if (id === "fnTableResize") setTable(fnt.startResize);
    else if (id === "fnTableMax") setTable(fnt.maximizeColumn);
    else if (id === "fnTableMin") {
      // Its widest text: the definition, or numbers as the table writes them (ten characters at most).
      const f = fnt.columnFns(t, fns)[col];
      setTable((x) => fnt.fitColumn(x, col, col === -1 ? 6 : Math.max(10, (f ? `${f.label}(x):=` : "").length, f?.text.length ?? 0)));
    } else if (id === "fnTableCopy") {
      clipUsed.current = true;
      void navigator.clipboard?.writeText(tableLine.current).catch(() => undefined);
    }
  };
  /**
   * Edit Expression's enter: the function is defined again where it lives (a
   * Graphs function on its page and in the engine, a Calculator one in the
   * engine), so the graph, the table and every page using it follow.
   */
  const defineTableFn = async (p: Page, label: string, text: string) => {
    const e = engine.current;
    if (!e) return;
    const n = /^f(\d+)$/.exec(label)?.[1];
    const home = n ? latestDoc.current.pages.find((q): q is GraphsPage => q.kind === "graphs" && problemOf(q) === problemOf(p) && q.functions.some((f) => f.n === Number(n) && f.text.trim() !== "")) : undefined;
    const r = await evaluate(`Define ${label}(x)=${text}`, e.giac, { settings });
    if (!r.ok) return setError("Error: Syntax error");
    for (const d of definitionsOf(r)) e.remember(d);
    if (home) {
      const own = await curveDefinition(`${fnName(home.id, Number(n))}(x):=${fnBody(text, settings)}`, text, e.giac, settings);
      await e.giac(own);
      e.remember(own);
    }
    setDefined(definedNames(e.saved));
    if (home)
      updatePage(home.id, (q) =>
        q.kind === "graphs" ? { ...q, functions: q.functions.map((f) => (f.n === Number(n) ? { ...f, text, row: rowOf(text) } : f)), selected: undefined } : q,
      );
  };

  /** What the Lists menus need beyond the selection: the column's name, the problem's lists, the table's functions. */
  const listsInfo = useCallback(
    (p: ListsPage): ListsMenuInfo => {
      const n = problemOf(p);
      const lists = [...new Set(doc.pages.flatMap((q) => (q.kind === "lists" && problemOf(q) === n ? q.cols.map((c) => c.name).filter((x): x is string => Boolean(x)) : [])))];
      // Link To: also the problem's list variables that aren't columns.
      const all = [...new Set([...lists, ...listNames()])].sort();
      const col = p.cols[p.sel.col];
      return {
        named: col?.name,
        lists: all,
        editing: p.edit !== null,
        formulaEdit: sheet.editingFormula(p) !== null,
        picked: p.pick,
        col: p.sel.col,
        block: p.block && {
          top: Math.min(p.sel.row, p.block.row),
          bottom: Math.max(p.sel.row, p.block.row),
          left: Math.min(p.sel.col, p.block.col),
          right: Math.max(p.sel.col, p.block.col),
        },
        row: p.sel.row,
        colMode: p.colModes?.[p.sel.col],
        colFormula: Boolean(col?.formula),
        // An edit's Select Variable, and a cell's Link To: which has only the variables with one value to show, as on the handheld.
        vars: userVars.filter((v) => !(p.edit ? ["MAT", "PRGM"] : ["MAT", "PRGM", "FUNC", "LIST"]).includes(varKinds.current.get(v)?.kind ?? "NUM")),
      };
    },
    [doc, listNames, userVars],
  );

  /**
   * Paste from a menu on a spreadsheet's cells: whatever the system clipboard
   * holds, a column copied from Excel as well as cells copied here. A browser
   * that won't let it be read (permission refused, no clipboard in it) leaves
   * the cells last copied here, or else says how to paste.
   */
  const pasteCells = useCallback(async () => {
    const id = latestDoc.current.pages[latestDoc.current.active]?.id;
    const raw = navigator.clipboard?.readText ? await navigator.clipboard.readText().catch(() => null) : null;
    const grid = sheet.cellsToPaste(raw, listsClip.current, pasted);
    if (!grid) return setError(raw === null ? "Error: The browser didn't allow reading the clipboard. Use Ctrl+V." : "Error: There's nothing to paste. Copy something first.");
    // The browser may have asked first: the page as it is now, if it's still the one to paste on.
    const d = latestDoc.current;
    const p = d.pages[d.active];
    if (p?.id !== id || p?.kind !== "lists" || p.edit || p.table) return;
    // One value from outside onto a column's name or formula is typed there, as Ctrl+V types it.
    if (grid !== listsClip.current?.cells && grid.length === 1 && grid[0]!.length === 1 && p.sel.row < 2 && !p.pick) return setLists((q) => sheet.listsKey(q, { k: "paste", text: grid[0]![0]! }).page);
    const next = sheet.pasteCells(p, grid);
    setLists(() => next);
    void recalcLists(next);
  }, [setLists, recalcLists]);

  /**
   * ctrl menu ▸ Math Actions: the command takes the place of the expression it
   * acts on, not yet run, as the handheld writes it: the entry line (from a
   * history entry too), or the Notes maths box.
   */
  const mathAction = useCallback(
    (command: string) => {
      if (page?.kind === "notes") return notesApi.current?.replaceMath(command);
      setCalc((p) => ({ ...p, edit: mathActionEdit(command), sel: null }));
    },
    [page?.kind, setCalc],
  );

  /**
   * ctrl menu ▸ Graph on a relation in x and y, as checked on a real CX II
   * CAS: the Calculator defines it as rel1(x,y) (the first relN not taken),
   * and a Graphs page beside it, sharing the screen, draws it.
   */
  const mathGraph = useCallback(async () => {
    const e = engine.current;
    if (!e || !page) return;
    const h = page.kind === "calculator" && page.sel ? page.history[page.sel.entry] : undefined;
    const text =
      page.kind === "calculator" ? (page.sel === null ? rowToLinear(page.edit.row) : ((page.sel.part === "output" ? h?.outputText : h?.inputText) ?? "")) : page.kind === "notes" ? (notesApi.current?.context().math ?? "") : "";
    let ast: Ast;
    try {
      ast = parse(text);
    } catch {
      return;
    }
    const ops: RelationOp[] = ["=", "<", ">", "≤", "≥", "≠"];
    if (ast.k !== "bin" || !(ops as string[]).includes(ast.op)) return;
    const relation = ast;
    if (page.kind === "calculator") {
      let n = 1;
      while (defined.has(`rel${n}`)) n++;
      await runEvaluate({ ...page, edit: mathActionEdit(`rel${n}(x,y):=${text}`), sel: null }, false);
    }
    const g: GraphsPage = { ...(newPage("graphs", problemOf(page)) as GraphsPage), editing: null, relations: [{ n: 1, text, row: astToRow(relation), op: relation.op as RelationOp }] };
    try {
      const def = `${relName(g.id, 1)}(x,y):=(${translate(relation.a, settings).giac})-(${translate(relation.b, settings).giac})`;
      await e.giac(def);
      e.remember(def);
      setDefined(definedNames(e.saved));
    } catch {
      return setError("Error: Invalid relation");
    }
    setDoc((d) => splitWith(d, g));
  }, [page, defined, runEvaluate, settings]);

  const runAction = useCallback(
    (action: MenuAction | undefined) => {
      if (!action || hold(() => latest.current.runAction(action))) return;
      // Recent ▸ in the context menus: the last items used from the page's menu.
      if (action.kind === "app" && (page?.kind === "geometry" || page?.kind === "graphs")) noteRecent(page, action.id);
      // On a Notes page, the Calculations menu types into the current maths box (or a new one).
      if (page?.kind === "notes" && action.kind === "insert") notesApi.current?.insertMath(action.text.replaceAll(CARET, ""));
      else if (page?.kind === "notes" && action.kind === "template") notesApi.current?.template(action.template);
      else if (action.kind === "insert") pageKey({ k: "text", text: action.text });
      else if (action.kind === "template") pageKey({ k: "template", id: action.template });
      else if (action.kind === "wizard") setWizard(prepWizard(openWizard(action)));
      else if (action.id.startsWith("pack:")) ext.run(action.id.slice(5));
      else if (action.id.startsWith("recalldef:")) void programWizard(action.id);
      else if (action.id.startsWith(MATH_ACTION)) mathAction(action.id.slice(MATH_ACTION.length));
      else if (action.id === "mathGraph") void mathGraph();
      else if (action.id.startsWith("varpick:")) {
        const name = action.id.slice(8);
        const m = page?.kind === "geometry" ? page.mode : null;
        const need = m?.kind === "calculate" && m.expr !== undefined ? (m.names ?? []).find((n) => !(m.vars ?? {})[n]) : undefined;
        // Calculate's "or press VAR": the variable's value for the name it's asking about.
        if (need) setGeo((p) => (p.mode?.kind === "calculate" ? { ...p, mode: { ...p.mode, vars: { ...p.mode.vars, [need]: `=${name.replace("(", "")}` } } } : p));
        else pageKey({ k: "text", text: name });
      }
      else if (action.id === "insertProblem") setDoc(insertProblem);
      else if (action.id === "viewBack" || action.id === "viewForward") keyRef.current({ k: action.id === "viewBack" ? "prevPage" : "nextPage" });
      else if (action.id === "insertPageMenu") keyRef.current({ k: "insertPage" });
      else if (action.id === "layoutSelectApp") keyRef.current({ k: "switchApp" });
      else if (action.id === "pageDelete") restructure(deletePage(doc, doc.active), "Error: A document keeps at least one page");
      else if (action.id === "copyright")
        setConfirm({
          title: "Copyright",
          lines: [`Axiom v${__APP_VERSION__}, free software under the GNU GPL version 3 or later, made by the Axiom contributors from VCE Hub's CAS.`, "", "TI-Nspire is a trademark of Texas Instruments. Axiom isn't made, endorsed or supported by Texas Instruments."],
          ok: () => undefined,
        });
      else if (action.id === "pttHelp")
        setConfirm({
          title: "Press-to-Test",
          lines: ["Press-to-Test switches off the commands and files a test doesn't allow, and keeps the documents made during it apart.", "", PTT ? "Exit Press-to-Test ends it." : "Start it from Press-to-Test ▸ Start Press-to-Test..., or Home ▸ Settings."],
          ok: () => undefined,
        });
      else if (action.id === "editUndo" || action.id === "editRedo") stepUndo(action.id === "editUndo");
      else if (action.id === "editCopy") editOps.current.copy();
      else if (action.id === "editCut") editOps.current.cut();
      // Into a spreadsheet's cells it is their own Paste, several lines filling one cell each; into a cell being edited, text.
      else if (action.id === "listsPaste" || (action.id === "editPaste" && page?.kind === "lists" && !page.edit && !page.table)) void pasteCells();
      else if (action.id === "editPaste")
        void navigator.clipboard
          ?.readText()
          .then((t) => t.trim() && pageKey({ k: "paste", text: pasted(t) }))
          .catch(() => setError("Error: The browser didn't allow reading the clipboard. Use Ctrl+V."));
      else if (action.id === "editDelete") pageKey({ k: "delete" });
      else if (action.id === "insertImage") {
        if (page?.kind === "datastats" || page?.kind === "geometry" || (page?.kind === "graphs" && page.view !== "3d")) imageInput.current?.click();
        else setError("Error: An image goes on a Graphs, Geometry or Data & Statistics page");
      }
      else if (action.id === "editCopyLatex" || action.id === "editCopyMathml") copyAs(action.id === "editCopyLatex" ? "latex" : "mathml");
      else if (action.id === "pageSorter") setSorter(doc.active);
      else if (action.id === "problemRename")
        setWizard(openWizard({ kind: "wizard", title: "Rename Problem", arrows: false, fields: [{ label: "Name:", value: doc.problemNames?.[String(problemOf(page))] ?? "" }], build: "problemrename:{0}" }));
      else if (action.id === "problemDelete") {
        const n = problemOf(page);
        setConfirm({
          title: "Delete Problem",
          lines: [`Delete problem ${n} and its pages?`, "", "Its variables go with it."],
          ok: () => restructure(deleteProblem(latestDoc.current, n), "Error: A document keeps at least one problem"),
        });
      } else if (/^layout[1-8]$/.test(action.id)) {
        const next = selectLayout(doc, Number(action.id.slice(6)));
        setDoc(next);
        // A new empty region asks for its app straight away.
        const g = groupIndex(next, next.pages[next.active]!.id);
        const empty = g < 0 ? -1 : next.groups![g]!.slots.indexOf(null);
        if (empty >= 0) askRegion(g, empty);
      } else if (action.id === "layoutCustom") {
        // On a page with one app the handheld splits it in two, the new half empty, and lets the divider be moved
        // (checked on a real CX II CAS).
        if (groupIndex(doc, page?.id ?? -1) < 0) setDoc(selectLayout(doc, 2));
        setSplitting(true);
      } else if (action.id === "layoutSwap") setDoc(swapApp);
      else if (action.id === "layoutDelete") {
        if (groupIndex(doc, page?.id ?? -1) < 0) setError("Error: This page has only one app");
        else restructure(deletePage(doc, doc.active), "Error: A document keeps at least one page");
      } else if (action.id === "layoutGroup") {
        const next = groupWithNext(doc);
        if (next === doc) setError("Error: Group needs a next page in the same problem, and at most four apps");
        else setDoc(next);
      } else if (action.id === "layoutUngroup") setDoc(ungroup);
      else if (/^add(Calculator|Graphs|Lists|Python|Shell|Data|Notes|Geometry)$/.test(action.id)) {
        const kinds = { addCalculator: "calculator", addGraphs: "graphs", addLists: "lists", addPython: "python", addShell: "pyshell", addData: "datastats", addNotes: "notes", addGeometry: "geometry" } as const;
        const kind = kinds[action.id as keyof typeof kinds];
        const fresh = creatingNew.current;
        creatingNew.current = false;
        pyFirst(kind, () => {
          if (fresh) void newDoc(kind === "pyshell" ? "python" : kind);
          else if (kind === "python") {
            setWizard(openWizard({ kind: "wizard", title: "New", arrows: false, fields: [{ label: "Name:", value: "", hint: "program" }], build: "pynew:{0}" }));
          } else addPage(kind);
        });
      } else if (action.id === "fileNew") void startNew();
      else if (action.id === "fileOpen") {
        void writeNow().then(refreshFiles);
        setView("browse");
      } else if (action.id === "fileClose") void closeDocument();
      else if (action.id === "fileSave") void saveDocument();
      else if (action.id === "fileSaveAs") {
        setWizard(openWizard({ kind: "wizard", title: "Save As", arrows: false, fields: [{ label: "File Name:", value: isScratch || doc.title === "Untitled" ? "" : doc.title }], build: "saveas:{0}" }));
      }
      else if (action.id === "fileDownload") {
        void exportDocument(doc, settings, engineDefs()).then((r) => {
          download(new Blob([r.bytes as BlobPart]), `${doc.title}.tns`);
          const warn = droppedMessage(r);
          if (warn) toast(warn);
        });
      } else if (action.id === "handheldSetup")
        setWizard(
          openWizard({
            kind: "wizard",
            title: "Handheld Setup",
            fields: [
              // The handheld's six, in its order (checked on a real CX II CAS): its power, pointer and
              // touchpad settings have nothing to set in a browser, so they're greyed at its defaults.
              { label: "Font Size:", value: setup.text, options: [...SETUP_OPTIONS.text] },
              { label: "Power Standby:", value: "3 Minutes", options: ["3 Minutes"], disabled: true },
              { label: "Hibernate:", value: "2 Days", options: ["2 Days"], disabled: true },
              { label: "Pointer Speed:", value: "Normal", options: ["Normal"], disabled: true },
              { label: "Auto Dim:", value: "90 Seconds", options: ["90 Seconds"], disabled: true },
              { label: "Enable tapping to click", value: "No", check: true, disabled: true },
              // Axiom's own, after the handheld's.
              { label: "Haptics", value: setup.haptics ? "Yes" : "No", check: true },
              { label: "Keypad Layout:", value: setup.keypad, options: [...SETUP_OPTIONS.keypad] },
              { label: "Show Keypad", value: setup.showKeypad ? "Yes" : "No", check: true },
              { label: "Start Up In:", value: setup.start, options: [...SETUP_OPTIONS.start] },
              { label: "Animations:", value: setup.motion, options: [...SETUP_OPTIONS.motion] },
              { label: "Sounds", value: setup.sounds ? "Yes" : "No", check: true },
              { label: "Keypad Style:", value: setup.keypadStyle, options: [...SETUP_OPTIONS.keypadStyle] },
            ],
            build: "setup:{0}:{6}:{7}:{8}:{9}:{10}:{11}:{12}",
          }),
        );
      else if (action.id === "status") void showStatus();
      else if (action.id === "pressToTest") {
        // A quiz's test has no way out of its own: the quiz finishes it.
        if (PTT?.quiz) toast("This test belongs to a quiz. Finish the quiz to end it.");
        else if (PTT)
          setConfirm({
            title: "Exit Press-to-Test",
            lines: ["End the test? Everything made during it is deleted, and your own documents come back."],
            ok: () => undefined,
            buttons: [
              { label: "Exit Test", run: () => void endTest() },
              { label: "Cancel", run: () => undefined },
            ],
          });
        else
          setWizard(
            openWizard({
              kind: "wizard",
              title: "Press-to-Test",
              fields: [
                { label: "Angle Settings:", value: settings.angle === "deg" ? "Degree" : "Radian", options: ["Radian", "Degree"] },
                ...PTT_OPTIONS.map((o) => ({ label: o.label, value: o.on ? "Yes" : "No", check: true })),
              ],
              build: `ptt:${[0, ...PTT_OPTIONS.map((_, i) => i + 1)].map((i) => `{${i}}`).join(":")}`,
            }),
          );
      } else if (action.id === "factoryReset" && PTT) setError("Error: Not available in Press-to-Test");
      else if (action.id === "factoryReset")
        setConfirm({
          title: "Restore Factory Defaults",
          lines: ["Every document in My Documents, the Scratchpad and all settings will be deleted from this browser.", "", "This can't be undone."],
          ok: () => {
            void Promise.all([files.clearAll(), forgetFolder().catch(() => undefined)]).then(() => {
              clearPrefs();
              window.location.reload();
            });
          },
        });
      else if (action.id.startsWith("recent:")) void openFile(action.id.slice(7));
      else if (action.id.startsWith("browse")) {
        const r = rows[browse.sel];
        const folder = targetFolder(rows, browse.sel);
        if (action.id === "browseOpen" && r) {
          if (!r.folder) openRow(r.path);
          else setBrowse((b) => ({ ...b, open: b.open.includes(r.path) && r.path !== files.ROOT ? b.open.filter((p) => p !== r.path && !p.startsWith(`${r.path}/`)) : [...new Set([...b.open, r.path])] }));
        } else if (action.id === "browseExpandAll") setBrowse((b) => ({ ...b, open: [files.ROOT, ...fileList.filter((f) => f.type === "folder").map((f) => f.path)] }));
        else if (action.id === "browseCollapseAll") setBrowse((b) => ({ ...b, open: [files.ROOT], sel: 0 }));
        else if (action.id === "browseCut" && r && !r.folder && r.path !== UNSAVED) {
          setBrowse((b) => ({ ...b, clip: r.path, cut: true }));
          toast(`Cut ${r.name}`);
        } else if (action.id === "browseDeleteAll") askDelete(fileList.filter((f) => files.parentOf(f.path) === files.ROOT).map((f) => f.path));
        else if (action.id === "browseNewFolder")
          setWizard(openWizard({ kind: "wizard", title: "New Folder", arrows: false, fields: [{ label: "Name:", value: "" }], build: "browse:mkdir:{0}" }));
        else if (action.id === "browseRename" && r && r.path !== files.ROOT && r.path !== UNSAVED)
          setWizard(openWizard({ kind: "wizard", title: "Rename", arrows: false, fields: [{ label: "Name:", value: r.name }], build: "browse:rename:{0}" }));
        else if (action.id === "browseDelete" && r && r.path !== files.ROOT) askDelete(r.path);
        else if (action.id === "browseCopy" && r && !r.folder && r.path !== UNSAVED) {
          setBrowse((b) => ({ ...b, clip: r.path, cut: false }));
          toast(`Copied ${r.name}`);
        } else if (action.id === "browsePaste" && browse.clip) {
          const from = browse.clip;
          void (async () => {
            const rec = await files.getFile(from);
            if (!rec) return;
            const name = await files.freeName(folder, files.nameOf(from));
            // A cut file moves, once.
            if (browse.cut) {
              await files.rename(from, files.join(folder, name));
              setBrowse((b) => ({ ...b, clip: null, cut: false }));
              await refreshFiles();
              toast.success(`Moved ${name}`);
              return;
            }
            // A copy is its own file: Save doesn't write it over the computer's file the original came from.
            const { handle: _handle, disk: _disk, calc: _calc, calcPending: _pending, calcSeen: _seen, ...copy } = rec;
            await files.put({ ...copy, path: files.join(folder, name), modified: Date.now() });
            await refreshFiles();
            toast.success(`Pasted ${name}`);
          })().catch((err: unknown) => toast.error(`Couldn't paste: ${(err as Error).message || "the browser refused"}`));
        } else if (action.id === "browseUpload") uploadInput.current?.click();
        else if (action.id === "browseDownload" && r && !r.folder && r.path !== UNSAVED) void downloadFile(r.path);
        else if (action.id === "browseExportAll") {
          const lost: ExportLoss = { dropped: 0, droppedKinds: [] };
          void files
            .exportAll((rec) => (rec.doc ? tnsOf(rec.doc, lost) : null))
            .then((zip) => {
              download(new Blob([zip as BlobPart]), "My Documents.zip");
              const warn = droppedMessage(lost);
              if (warn) toast(warn);
            })
            .catch((err: unknown) => toast.error(`Couldn't export: ${(err as Error).message}`));
        }
        else if (action.id === "browseBackup") downloadBackup();
        else if (action.id === "browseSendHandheld") {
          if (!r || r.folder || r.path === UNSAVED) return;
          const h = connectedHandheld();
          if (!h) {
            toast("Connect the handheld first.");
            setHandheldOpen(true);
            return;
          }
          void (async () => {
            const rec = await files.getFile(r.path);
            if (!rec) return;
            const lost: ExportLoss = { dropped: 0, droppedKinds: [] };
            const bytes = rec.bytes && !rec.edited ? rec.bytes : rec.doc ? await tnsOf(rec.doc, lost) : null;
            if (!bytes) return;
            const name = /\.\w+$/.test(r.name) ? r.name : `${r.name}.${h.info.ext.file || "tns"}`;
            const ask = await replaceQuestion(h, `/${name}`, await files.all());
            const go = async () => {
              const id = toast.loading(`Sending ${name}…`);
              try {
                await h.write(`/${name}`, bytes, (done, total) => toast.loading(`Sending ${name}… ${Math.round((done / total) * 100)}%`, { id }));
                const warn = droppedMessage(lost);
                if (!warn) await files.sentToHandheld(h, r.path, `/${name}`, bytes);
                toast.success(`Sent ${name} to the handheld`, { id });
                if (warn) toast(warn);
              } catch (err) {
                toast.error((err as Error).message, { id });
              }
            };
            if (ask) setConfirm({ title: "Send to Handheld", lines: [ask], ok: () => undefined, buttons: [{ label: "Replace", run: () => void go() }, { label: "Cancel", run: () => undefined }] });
            else await go();
          })().catch((err: unknown) => toast.error((err as Error).message));
        } else if (action.id === "browseSortName") setBrowse((b) => ({ ...b, sort: "name" }));
        else if (action.id === "browseSortSize") setBrowse((b) => ({ ...b, sort: "size" }));
      } else if (action.id.startsWith("fnTable") && (page?.kind === "graphs" || page?.kind === "lists")) {
        tableAction(action.id);
      } else if (action.id.startsWith("lists") && page?.kind === "lists") {
        const fn = {
          listsInsertCell: sheet.insertCell,
          listsInsertRow: sheet.insertRow,
          listsDeleteRow: sheet.deleteRow,
          listsDeleteCell: sheet.deleteCell,
          listsDeleteCells: sheet.deleteBlock,
          listsInsertColumn: sheet.insertColumn,
          listsDeleteColumn: sheet.deleteColumn,
          listsClearColumn: sheet.clearColumn,
          listsSortUp: (p: ListsPage) => sheet.sortColumn(p, false),
          listsSortDown: (p: ListsPage) => sheet.sortColumn(p, true),
        }[action.id];
        if (fn) {
          const next = fn(page);
          setLists(() => next);
          void recalcLists(next);
        } else if (action.id === "listsTable") {
          // Switch to Table, and back: the table is kept while the cells show, so it comes back as it was (checked on
          // a real CX II CAS). A new one starts with only the empty column, its picker dropped down.
          const fns = tableFnsOf(page);
          setLists((p) => (p.table ? { ...p, table: undefined, tableKept: p.table, edit: null } : { ...p, table: p.tableKept ?? fnt.openTable([], fns), tableKept: undefined, edit: null }));
          // The table still opens with nothing to show; the handheld says so.
          if (!page.table && !fns.length)
            setConfirm({ title: "Table", lines: ["This problem has no functions to show yet. Define one on a Graphs or Calculator page first."], ok: () => undefined });
        }
        else if (action.id === "listsRecalc") void recalcLists(page);
        else if (action.id === "listsMove") setLists(sheet.startMove);
        else if (action.id === "listsResize") setLists(sheet.startResize);
        else if (action.id === "listsRowResize") setLists(sheet.startRowResize);
        else if (action.id === "listsRange") {
          const r = sheet.startRange(page);
          if (r.error) setError(r.error);
          else setLists(() => r.page);
        } else if (action.id.startsWith("listsColMode:")) {
          const m = action.id.slice(13) as "" | "auto" | "exact" | "approx";
          const next: ListsPage = { ...page, colModes: { ...page.colModes, [page.sel.col]: m || undefined } as ListsPage["colModes"] };
          if (!m) delete next.colModes![page.sel.col];
          setLists(() => next);
          void recalcLists(next);
        } else if (action.id === "listsUnlink") {
          // Unlink: the column lets go of its list variable and keeps its values as plain data.
          setLists((p) => sheet.patchColumn(p, { name: undefined }));
        } else if (action.id.startsWith("listsCellLink:")) {
          // A cell's Link To: the cell holds the variable, name:=its value now, and follows it from then on.
          const name = action.id.slice(14);
          if (engine.current)
            void (async () => {
              const r = await notesEvaluate(name, false);
              if (!r.ok) return setError(r.text);
              const linked = sheet.linkCell(page, name, r.text);
              if (linked.error) return setError(linked.error);
              setLists(() => linked.page);
              void recalcLists(linked.page);
            })();
        } else if (action.id === "listsStoreVar") setLists(sheet.startStoreVar);
        else if (action.id === "listsCellUnlink") {
          // Unlink on a cell: it keeps its value as plain data, and the variable keeps its value too.
          const next = sheet.unlinkCell(page);
          setLists(() => next);
          void recalcLists(next);
        } else if (action.id.startsWith("listsCapture:")) setLists((p) => sheet.startCapture(p, action.id.endsWith("1")));
        else if (action.id.startsWith("listsLink:")) {
          // Link To: the column takes the list's name and its values.
          const name = action.id.slice(10);
          if (engine.current)
            void (async () => {
              const r = await notesEvaluate(name, false);
              if (!r.ok) return setError(r.text);
              const next = sheet.patchColumn(page, { name, cells: sheet.splitList(r.text), formula: undefined });
              setLists(() => next);
              void recalcLists(next);
            })();
        }
        else if (action.id === "listsMaxWidth") setLists(sheet.maximizeColumn);
        else if (action.id === "listsMinWidth") setLists(sheet.minimizeColumn);
        else if (action.id === "listsFill") setLists(sheet.startFill);
        else if (action.id === "listsCopy" || action.id === "listsCut") {
          const grid = sheet.copyCells(page);
          const text = sheet.gridText(grid);
          listsClip.current = { cells: grid, text };
          void navigator.clipboard?.writeText(text).catch(() => undefined);
          if (action.id === "listsCut") {
            const next = sheet.clearCells(page);
            setLists(() => next);
            void recalcLists(next);
          }
        } else if (action.id.startsWith("listsColour:")) {
          const [, kind, colour = ""] = action.id.split(":");
          setLists((p) => sheet.setCellColour(p, kind === "text" ? "text" : "fill", colour));
        } else if (action.id === "listsQuickGraph") {
          // Quick Graph: a dot plot of the column beside the spreadsheet, as the handheld splits the page for it.
          const name = page.cols[page.sel.col]?.name;
          if (name) plotBeside(problemOf(page), { x: name, plot: "dot" });
        }
        // Select Row needs a row of values; Select Column works from any row of the column.
        else if (action.id === "listsPickRow") setLists((p) => (p.sel.row >= 2 ? { ...p, edit: null, pick: "row" } : p));
        else if (action.id === "listsPickCol") setLists((p) => ({ ...p, edit: null, pick: "col" }));
      } else if (action.id === "geoCoords") {
        setWizard(openWizard({ kind: "wizard", title: "Point by Coordinates", arrows: false, fields: [{ label: "x:", value: "0" }, { label: "y:", value: "0" }], build: "geocoords:{0}:{1}" }));
      } else if (action.id.startsWith("geoTool:") && page?.kind === "graphs") {
        const id = action.id;
        setGraphs((g) => ({ ...g, tool: null, editing: null, mathDraw: undefined, zoomBox: undefined }));
        setGraphGeo((p) => ({ ...p, tool: { name: id.slice(8) as GeoTool, picked: [] }, sel: null }));
      } else if (action.id.startsWith("geo") && page?.kind === "graphs" && page.geo?.sel) {
        // The selected object's context menu on a Graphs page (onGraphsPage): the items it leaves on.
        const id = action.id;
        if (id === "geoAttrs") geoDialog("attrs", geoShown(page));
        else if (id === "geoLabel") geoDialog("label", geoShown(page));
        else if (id === "geoCondSel") geoConditions(page.geo.sel);
        else if (id === "geoHideSel" && heldByConditions([`geo:${page.geo.sel}`])) return;
        else if (SELECTION_ACTION.test(id)) {
          const place = geoLabelPlace.current;
          setGraphGeo((p) => selectionAction(p, id, place));
        }
      } else if (action.id.startsWith("geo") && page?.kind === "geometry") {
        const id = action.id;
        const shapes = () => resolveGeo(page.objects);
        if (id.startsWith("geoTool:")) setGeo((p) => ({ ...p, tool: { name: id.slice(8) as GeoTool, picked: [] }, mode: null, sel: null }));
        else if (id === "geoSelect") setGeo((p) => ({ ...p, tool: null, mode: null }));
        else if (id === "geoImage") setGeo((p) => (p.image ? { ...p, imageSel: true, tool: null, mode: null, sel: null, multi: undefined } : p));
        else if (id.startsWith("geoMode:")) {
          const kind = id.slice(8) as "calculate" | "redefine" | "conditions" | "trace" | "mathdraw" | "region" | "zoombox";
          setGeo((p) => ({ ...p, tool: null, mode: p.mode?.kind === kind && kind === "mathdraw" ? null : { kind }, sel: null, multi: undefined }));
        } else if (id === "geoHideSel" && heldByConditions([...(page.multi ?? []), ...(page.sel ? [page.sel] : [])].map((x) => `geo:${x}`))) return;
        else if (SELECTION_ACTION.test(id)) {
          const place = geoLabelPlace.current;
          setGeo((p) => selectionAction(p, id, place));
        }
        else if (id === "geoCondSel") {
          geoConditions(...((page.multi?.length ?? 0) > 1 ? page.multi! : page.sel ? [page.sel] : []));
        } else if (id === "geoSlider") {
          newSlider(page.sliders);
        } else if (id === "geoSettings") setWizard(geoSettingsWizard(page.gsettings ?? {}, { value: GRID_NAMES[page.gsettings?.grid ?? "none"], enabled: true }, true, "geosettings:{0}:{1}:{2}:{3}:{4}:{5}:{6}:{7}:{8}:{9}"));
        else if (id === "geoPathSetup")
          setWizard(openWizard({ kind: "wizard", title: "Path Setup", arrows: false, fields: [{ label: "Duration (s):", value: String(page.pathSeconds ?? 4) }], build: "geopathsetup:{0}" }));
        else if (id === "geoPinAll") setGeo((p) => ({ ...p, pinAll: !p.pinAll || undefined }));
        else if (id === "geoUnlink") setGeo((p) => ({ ...p, objects: p.objects.map((o) => (o.id === p.sel && (o.kind === "measure" || o.kind === "calc") ? { ...o, store: undefined } : o)) }));
        else if (id.startsWith("geoLink:")) {
          const name = id.slice(8);
          setGeo((p) => ({
            ...p,
            objects: p.objects.map((o) => (o.kind !== "measure" && o.kind !== "calc" ? o : o.id === p.sel ? { ...o, store: name } : o.store === name ? { ...o, store: undefined } : o)),
          }));
        } else if (id.startsWith("geoTextDelete:")) {
          const i = Number(id.slice(14));
          setGeo((p) => ({ ...p, texts: (p.texts ?? []).filter((_, j) => j !== i) }));
        } else if (id.startsWith("geoTextCalc:")) {
          // Calculate on a text: that text's expression, then its variables are picked, as Actions ▸ Calculate after picking it.
          const i = Number(id.slice(12));
          const expr = page.texts?.[i]?.text;
          if (expr !== undefined)
            setGeo((p) => ({ ...p, tool: null, mode: { kind: "calculate", text: i, expr, names: freeNames(expr).filter((n) => !(p.sliders ?? []).some((sl) => sl.name === n)), vars: {} } }));
        } else if (id.startsWith("geoTextCond:")) {
          const i = Number(id.slice(12));
          conditionsDialog(page.texts?.[i]?.cond, `geocond:text:${i}`);
        } else if (id === "geoLabelDelete") setGeo((p) => unlabelled(p, p.sel));
        else if (id === "geoAttach") setGeo((p) => ({ ...p, objects: p.objects.map((o) => (o.id === p.sel && o.kind === "measure" ? { ...o, at: undefined } : o)) }));
        else if (id === "geoDetach") {
          const at = page.sel ? shapes().get(page.sel) : undefined;
          if (at?.t === "value")
            setGeo((p) => {
              // Words that hang go by their box's corner; left somewhere, by the middle of them (geometry-app.tsx's labelAt).
              const em = 0.032 * (p.view?.w ?? 32);
              const to = at.hang ? { x: at.at.x + at.hang.x + at.text.length * 0.275 * em, y: at.at.y + at.hang.y - 2 * em } : at.at;
              return { ...p, objects: p.objects.map((o) => (o.id === p.sel && o.kind === "measure" ? { ...o, at: to } : o)) };
            });
        } else if (id === "geoWindow") {
          // The analytic window's range, as Window Settings shows it in Plane Geometry on the handheld (the plane stays put).
          const w = page.window ?? STANDARD;
          const f = (n: number) => String(Number(n.toPrecision(14)));
          setWizard(
            openWizard({
              kind: "wizard",
              title: "Window Settings",
              arrows: false,
              fields: [
                { label: "XMin:", value: f(w.xmin) },
                { label: "XMax:", value: f(w.xmax) },
                { label: "XScale:", value: "Auto", options: ["Auto"], free: true },
                { label: "YMin:", value: f(w.ymin) },
                { label: "YMax:", value: f(w.ymax) },
                { label: "YScale:", value: "Auto", options: ["Auto"], free: true },
              ],
              build: "geowindow:{0}:{1}:{2}:{3}:{4}:{5}",
            }),
          );
        } else if (id.startsWith("geoZoom:")) {
          const z = id.slice(8);
          setGeo((p) => {
            const v = p.view ?? GEO_VIEW;
            // Quadrant 1: the origin at the bottom left, the zoom kept.
            if (z === "quadrant1") return { ...p, view: { x: v.w / 2, y: (v.w * GEO_ASPECT) / 2, w: v.w } };
            if (z === "user") return { ...p, view: p.userView };
            if (z === "trig") return { ...p, view: { x: 0, y: 0, w: (17 * Math.PI) / 4 } };
            if (z === "decimal") return { ...p, view: { x: 0, y: 0, w: 31.8 } };
            if (z === "square") return squared(p);
            // Zoom – Fit and Zoom – Data: everything on the page in view.
            const pts = [...resolveGeo(p.objects).values()].flatMap((sh) => (sh.t === "pt" ? [sh.p] : sh.t === "line" && sh.bound === "segment" ? [sh.p, sh.q] : sh.t === "circle" ? [{ x: sh.c.x - sh.r, y: sh.c.y - (sh.ry ?? sh.r) }, { x: sh.c.x + sh.r, y: sh.c.y + (sh.ry ?? sh.r) }] : sh.t === "poly" ? sh.pts : sh.t === "value" ? [sh.at] : []));
            if (!pts.length) return { ...p, view: v };
            const [x0, x1] = [Math.min(...pts.map((q) => q.x)), Math.max(...pts.map((q) => q.x))];
            const [y0, y1] = [Math.min(...pts.map((q) => q.y)), Math.max(...pts.map((q) => q.y))];
            const w = Math.max(2, (x1 - x0) * 1.2, ((y1 - y0) * 1.2) / GEO_ASPECT);
            return { ...p, view: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w } };
          });
        } else if (id === "geoScale") setGeo((p) => ({ ...p, hideScale: !p.hideScale }));
        else if (id === "geoGuides") setGeo((p) => ({ ...p, hideGuides: !p.hideGuides }));
        else if (id === "geoTraceErase") setGeo((p) => ({ ...p, traceErased: (p.traceErased ?? 0) + 1 }));
        else if (id === "geoViewGraphing" || id === "geoView3d") {
          // Graphing and 3D Graphing: the page becomes a Graphs page in that view, its construction and texts kept, on its plane.
          const g = withAnalyticWindow(page, newPage("graphs", problemOf(page)) as GraphsPage);
          const next: GraphsPage = { ...(id === "geoView3d" ? { ...g, editing: null, view: "3d" } : { ...openEntry(g, nextFree(g, takenFns)), view: undefined }), hideAnalytic: undefined };
          update("geometry", () => next);
        }
        else if (id === "geoClear")
          // Delete all asks first, as the handheld does (checked on a real CX II CAS), and takes the texts with the objects.
          setConfirm({
            title: "Delete all",
            lines: ["Delete everything on this page?"],
            ok: () => undefined,
            buttons: [
              { label: "Yes", run: () => setGeo((p) => ({ ...p, objects: [], texts: undefined, tool: null, mode: null, sel: null, multi: undefined, traced: undefined, pinned: undefined })) },
              { label: "No", run: () => undefined },
            ],
          });
        else if (id === "geoAxes") setGeo((p) => ({ ...p, axes: !p.axes }));
        else if (id === "geoAnalytic") {
          // An older page with the analytic frame drawn on it: Hide takes it away.
          if (page.analytic) setGeo((p) => ({ ...p, analytic: undefined }));
          // One from a file with figures in it comes back with them.
          else if (windowUnits(page.objects).size) setGeo((p) => ({ ...p, analytic: true }));
          else {
            // Showing the analytic window makes the page Graphs in its Plane Geometry view, entry line open, so the
            // menu is Graphs' from then on, as the handheld's is (checked on a real CX II CAS); the construction stays.
            const next = withAnalyticWindow(page, newPage("graphs", problemOf(page)) as GraphsPage);
            update("geometry", () => next);
          }
        }
        else if (id === "geoGrid") setGeo((p) => ({ ...p, grid: !p.grid }));
        else if (id === "geoZoomIn") setGeo((p) => zoomedGeo(p, 0.8));
        else if (id === "geoZoomOut") setGeo((p) => zoomedGeo(p, 1.25));
        else if (id === "geoZoomReset") setGeo((p) => ({ ...p, view: undefined, ...(p.unit ? {} : { window: undefined }) }));
        else if (id === "geoHideShow") geoDialog("hide", page);
        else if (id === "geoAttrs") geoDialog("attrs", page);
        else if (id === "geoText") geoDialog("text", page);
        else if (id === "geoLabel") geoDialog("label", page);
        else if (id === "geoStore") {
          const m = page.objects.find((o) => o.id === page.sel && (o.kind === "measure" || o.kind === "calc"));
          if (m?.kind === "measure" || m?.kind === "calc")
            setWizard(openWizard({ kind: "wizard", title: "Store Variable", arrows: false, fields: [{ label: "Variable:", value: m.store ?? "" }], build: `geostore:${m.id}:{0}` }));
        }
      } else if (action.id.startsWith("ds") && page?.kind === "datastats") {
        const id = action.id;
        const shownWin = dataWindow.current;
        const fmt = (v: number) => String(Number(v.toPrecision(10)));
        if (id.startsWith("dsFill:")) setData((p) => ({ ...p, fill: id.slice(7) || undefined }));
        else if (id.startsWith("dsPlot:")) {
          const plot = id.slice(7) as DataStatsPage["plot"];
          setData((p) => ({ ...p, plot, window: undefined }));
        } else if (id === "dsConnect")
          // Connecting a scatter plot's points makes it an XY line plot, and hiding the lines makes it a scatter plot again,
          // as on the handheld (checked on a real CX II CAS); a one-list plot keeps its own lines switch.
          setData((p) =>
            p.plot === "xyline" || (p.connect && p.plot === "scatter")
              ? { ...p, plot: "scatter", connect: undefined }
              : p.plot === "scatter"
                ? { ...p, plot: "xyline", connect: undefined }
                : { ...p, connect: !p.connect },
          );
        else if (id === "dsWhiskers") setData((p) => ({ ...p, extendWhiskers: !p.extendWhiskers }));
        else if (id === "dsNormal") setData((p) => ({ ...p, normalPdf: !p.normalPdf }));
        else if (id === "dsResidSquares") setData((p) => ({ ...p, residualSquares: !p.residualSquares }));
        else if (id === "dsResidPlot") setData((p) => ({ ...p, residualPlot: !p.residualPlot }));
        else if (id.startsWith("dsResidSquares:") || id.startsWith("dsResidPlot:")) {
          // From the ctrl menu on a line: the residuals are measured from that line, as on the handheld.
          const [kind, from] = id.split(":") as [string, "regression" | "movable" | "functions"];
          const key = kind === "dsResidSquares" ? "residualSquares" : "residualPlot";
          setData((p) => ({ ...p, lastAdded: from, [key]: !p[key] }));
        }
        else if (id === "dsLabels") setData((p) => ({ ...p, labels: !p.labels }));
        else if (id === "dsLegend") setData((p) => ({ ...p, hideLegend: !p.hideLegend || undefined }));
        else if (id === "dsHideText") setData((p) => ({ ...p, hideText: !p.hideText || undefined }));
        else if (id === "dsSelectImage") setData((p) => (p.image ? { ...p, imageSel: true, trace: undefined, textSel: undefined } : p));
        else if (id === "dsTrace") {
          setData((p) => ({ ...p, trace: p.trace ? undefined : { target: 0, i: 0 }, selected: undefined }));
          if (!page.trace) say("Graph Trace: ◄ ► move along, ▲ ▼ change what's traced, Esc ends");
        } else if (id === "dsSelectAll") setData((p) => ({ ...p, selected: "all", textSel: undefined }));
        else if (id === "dsText")
          setWizard(openWizard({ kind: "wizard", title: "Insert Text", arrows: false, fields: [{ label: "Text:", value: "" }], build: "ds:text:{0}" }));
        else if (id === "dsSlider") {
          newSlider(page.sliders);
        } else if (id === "dsForceX" || id === "dsForceY") {
          // The item forces the list the other way from how it reads (text numeric, numbers categorical), or undoes it.
          const axis = id === "dsForceX" ? "forceX" : "forceY";
          const text = id === "dsForceX" ? dataInfo.current.xText : dataInfo.current.yText;
          setData((p) => ({ ...p, [axis]: p[axis] ? undefined : text ? "num" : "cat", window: undefined, sort: undefined }));
        } else if (id === "dsForceSumX" || id === "dsForceSumY") {
          // A summary list forced numeric, as the handheld offers it: its numbers read as numbers already.
          const axis = id === "dsForceSumX" ? "forceX" : "forceY";
          setData((p) => ({ ...p, [axis]: p[axis] ? undefined : "num" }));
        } else if (id === "dsRemoveSplit") setData((p) => ({ ...p, split: undefined, window: undefined }));
        else if (id.startsWith("dsSort:")) {
          // Alpha order is the default, as the handheld starts (checked on a real CX II CAS), so it's stored as unset.
          const order = id.slice(7) as NonNullable<DataStatsPage["sort"]>;
          setData((p) => ({ ...p, sort: order === "alpha" ? undefined : order }));
        } else if (id === "dsShade") {
          // Which function (when there's more than one) and the bounds to shade between.
          // The plotted functions, then a regression shown on the plot, which can be shaded under as well.
          const fns = [...(page.functions ?? []), ...(page.regression ? ["Regression"] : []), ...(page.normalPdf && page.plot === "histogram" ? ["Normal PDF"] : [])];
          const s = page.shade;
          const bounds = [
            { label: "Lower Bound:", value: s?.from ?? (shownWin ? fmt(shownWin.xmin) : "") },
            { label: "Upper Bound:", value: s?.to ?? (shownWin ? fmt(shownWin.xmax) : "") },
          ];
          setWizard(
            openWizard({
              kind: "wizard",
              title: "Shade Under Function",
              arrows: false,
              fields: fns.length > 1 ? [{ label: "Function:", value: `${(s && s.fn >= 0 ? s.fn : 0) + 1}: ${fns[s && s.fn >= 0 ? s.fn : 0]}`, options: fns.map((f, i) => `${i + 1}: ${f}`) }, ...bounds] : bounds,
              build: fns.length > 1 ? "ds:shade:{0}:{1}:{2}" : "ds:shade:1:{0}:{1}",
            }),
          );
        }
        else if (id.startsWith("dsScale:")) {
          // Count is the default, so it's stored as unset; the window refits to the new heights.
          const scale = id.slice(8) as NonNullable<DataStatsPage["histScale"]>;
          setData((p) => ({ ...p, histScale: scale === "count" ? undefined : scale, window: undefined }));
        }
        else if (id.startsWith("dsAxis:")) {
          const axis = id.slice(7);
          const names = listNames();
          if ((axis === "xws" || axis === "yws") && names.length) {
            // Add X (or Y) Variable with Summary List: the Summary Plot dialog, the list and its frequencies picked
            // from the problem's lists, the first two to start with (checked on a real CX II CAS).
            setWizard(
              openWizard({
                kind: "wizard",
                title: "Summary Plot",
                arrows: false,
                fields: [
                  { label: `${axis === "xws" ? "X" : "Y"} List`, options: names, value: names[0] },
                  { label: "Summary List", options: names, value: names[1] ?? names[0] },
                ],
                build: `ds:sumplot:${axis[0]}:{0}:{1}`,
              }),
            );
          } else
          setMenu({
            items: names.length
              ? names.map((n) =>
                  menuApp(
                    n,
                    axis === "sum"
                      ? `dsSum:${n}`
                      : axis === "xsum"
                        ? `dsXSum:${n}`
                        : axis === "split"
                          ? `dsSplit:${n}`
                          : axis === "caption"
                            ? `dsCaption:${n}`
                            : axis === "xws" || axis === "yws"
                              ? `dsVarSum:${axis[0]}:${n}`
                              : `dsVar:${axis}:${n}`,
                  ),
                )
              : [{ label: "No lists in this problem" }],
            state: openMenu(),
          });
        } else if (id.startsWith("dsSum:")) {
          // A summary list takes the y variable's place; numbers summarised make a histogram, as on the handheld
          // (categories make a bar chart, which the page picks for them).
          const name = id.slice(6);
          setData((p) => ({ ...p, ySummary: name, y: undefined, regression: undefined, movable: undefined, plot: p.plot === "box" || p.plot === "pie" || p.plot === "bar" ? p.plot : "histogram", window: undefined }));
        } else if (id.startsWith("dsXSum:")) {
          // The same, for a list up the y-axis.
          const name = id.slice(7);
          setData((p) => ({ ...p, xSummary: name, x: undefined, regression: undefined, movable: undefined, plot: p.plot === "box" || p.plot === "pie" || p.plot === "bar" ? p.plot : "histogram", window: undefined }));
        } else if (id.startsWith("dsSplit:")) setData((p) => ({ ...p, split: id.slice(8), window: undefined }));
        else if (id.startsWith("dsCaption:")) setData((p) => ({ ...p, caption: id.slice(10), selected: undefined }));
        else if (id.startsWith("dsVarSum:")) {
          // Add X (or Y) Variable with Summary List: the list, then its frequencies, each picked from the problem's lists.
          const [, axis, name] = id.split(":");
          setData((p) => ({ ...p, [axis === "x" ? "x" : "y"]: name, selected: undefined, window: undefined }));
          setMenu({ items: listNames().map((n) => menuApp(n, axis === "x" ? `dsSum:${n}` : `dsXSum:${n}`)), state: openMenu() });
        }
        else if (id.startsWith("dsVar:")) {
          const [, axis, name] = id.split(":");
          setData((p) => {
            const next = { ...p, [axis === "x" ? "x" : "y"]: name, ...(axis === "y" ? { ySummary: undefined } : { xSummary: undefined }), window: undefined };
            // Two lists make a scatter plot, one a dot plot, as on the handheld. Numbers against a categorical list
            // are one list split by the other, so the plot stays as it was: a histogram stays a histogram, split
            // (checked on a real CX II CAS).
            const text = name ? listHoldsText(name) || (axis === "y" ? dataInfo.current.xText : dataInfo.current.yText) : false;
            if (next.x && next.y && ONE_VAR.includes(next.plot) && !text) next.plot = "scatter";
            if (!next.y && !ONE_VAR.includes(next.plot)) next.plot = "dot";
            return next;
          });
        } else if (id === "dsRemoveX")
          setData((p) => ({ ...p, x: undefined, xSummary: undefined, forceX: undefined, plot: ONE_VAR.includes(p.plot) ? p.plot : "dot", regression: undefined, movable: undefined, window: undefined }));
        else if (id === "dsRemoveY")
          setData((p) => ({ ...p, y: undefined, ySummary: undefined, forceY: undefined, plot: ONE_VAR.includes(p.plot) ? p.plot : "dot", regression: undefined, movable: undefined, window: undefined }));
        else if (id === "dsClearAll") setData((p) => ({ kind: "datastats", id: p.id, problem: p.problem, plot: "dot" }));
        else if (id.startsWith("dsRemove:")) {
          // Remove takes away the one thing it names; the residuals go too once nothing is left to measure them from.
          // dsRemove:functions:1 (the ctrl menu on one of them) takes only that one away.
          const [what, nth] = id.slice(9).split(":") as ["regression" | "movable" | "functions" | "values", string | undefined];
          setData((p) => {
            const list = what === "functions" || what === "values" ? p[what] : undefined;
            const left = nth !== undefined && list ? list.filter((_, j) => j !== Number(nth)) : undefined;
            const names = left && (what === "functions" || what === "values") ? withoutName(p.names, what, Number(nth)) : p.names;
            const q = { ...p, [what]: left?.length ? left : undefined, names, lastAdded: undefined };
            return q.regression || q.movable || q.functions?.length ? q : { ...q, residualSquares: undefined, residualPlot: undefined };
          });
        } else if (id === "dsRemoveAnalysis")
          setData((p) => ({
            ...p,
            regression: undefined,
            movable: undefined,
            functions: undefined,
            values: undefined,
            shade: undefined,
            normalPdf: undefined,
            residualSquares: undefined,
            residualPlot: undefined,
          }));
        else if (id.startsWith("dsReg:")) {
          const kind = id.slice(6);
          setData((p) => ({ ...p, regression: p.regression === kind ? undefined : kind, lastAdded: p.regression === kind ? p.lastAdded : "regression" }));
        } else if (id === "dsMovable")
          setData((p) => {
            const w = shownWin ?? { xmin: -10, xmax: 10, ymin: -10, ymax: 10, xscl: 1, yscl: 1 };
            // One list: a vertical line at the middle of the window, showing its x, as the handheld adds it.
            if (!p.y && !p.ySummary) return { ...p, movable: { m: 0, b: 0, vx: Number(((w.xmin + w.xmax) / 2).toPrecision(6)) }, lastAdded: "movable" };
            // A line through the middle of the window, at 1.25 times its diagonal's slope, as the handheld adds it
            // (checked on a real CX II CAS: −0.1…13.1 × 1.8…16.2 gives m1(x):=1.36364·x+0.136364).
            const m = ((w.ymax - w.ymin) / (w.xmax - w.xmin)) * 1.25;
            return { ...p, movable: { m, b: (w.ymin + w.ymax) / 2 - (m * (w.xmin + w.xmax)) / 2 }, lastAdded: "movable" };
          });
        else if (id === "dsLock") setData((p) => (p.movable ? { ...p, movable: { ...p.movable, lock: !p.movable.lock, ...(!p.movable.lock ? { b: 0 } : {}) } } : p));
        else if (id === "dsWindow" && shownWin) {
          // Only the ends that mean something for the plot, as the handheld asks (checked on a real CX II CAS): a dot or
          // box plot (split or not) just its list's axis, a histogram that and the top of its bars, two lists all four.
          const info = dataInfo.current;
          const plot = effectivePlot(logicalPage(page, info), info.categorical);
          const across = info.main === "y";
          type End = "xmin" | "xmax" | "ymin" | "ymax";
          const along: End[] = across ? ["ymin", "ymax"] : ["xmin", "xmax"];
          const keys: End[] =
            plot === "scatter" || plot === "xyline" || plot === "normprob"
              ? ["xmin", "xmax", "ymin", "ymax"]
              : plot === "histogram"
                ? // X's fields before Y's, as the handheld lists them: a histogram up the y-axis asks XMax first.
                  across
                  ? ["xmax", ...along]
                  : [...along, "ymax"]
                : along;
          const LABEL: Record<End, string> = { xmin: "XMin:", xmax: "XMax:", ymin: "YMin:", ymax: "YMax:" };
          setWizard(
            openWizard({
              kind: "wizard",
              title: "Window Settings",
              arrows: false,
              fields: keys.map((k) => ({ label: LABEL[k], value: windowNumber(shownWin[k]) })),
              build: `ds:window:${keys.map((k, i) => `${k}={${i}}`).join(":")}`,
            }),
          );
        }
        else if (id === "dsZoomData") setData((p) => ({ ...p, window: undefined }));
        else if ((id === "dsZoomIn" || id === "dsZoomOut") && shownWin) {
          const k = id === "dsZoomIn" ? 0.5 : 2;
          const cx = (shownWin.xmin + shownWin.xmax) / 2;
          const cy = (shownWin.ymin + shownWin.ymax) / 2;
          const hx = ((shownWin.xmax - shownWin.xmin) / 2) * k;
          const hy = ((shownWin.ymax - shownWin.ymin) / 2) * k;
          setData((p) => ({ ...p, window: { xmin: cx - hx, xmax: cx + hx, ymin: cy - hy, ymax: cy + hy, xscl: 1, yscl: 1 } }));
        } else if (id === "dsSettings")
          setWizard(
            openWizard({
              kind: "wizard",
              title: "Data & Statistics Settings",
              fields: [
                { label: "Display Digits:", value: page.digits ?? "Auto", options: ["Auto", ...Array.from({ length: 8 }, (_, i) => `Float${i + 1}`)] },
                { label: "Diagnostics", value: page.diagnostics ? "Yes" : "No", check: true },
              ],
              build: "ds:settings:{0}:{1}",
            }),
          );
      } else if (action.id === "notes:attrs" && page?.kind === "notes") {
        const a = notesApi.current?.attrs();
        if (!a) setError("Error: Put the cursor in a maths box first");
        else
          setWizard(openWizard(mathBoxAttributes(a)));
      } else if (action.id === "notes:hideAnswer" && page?.kind === "notes") update("notes", (p) => ({ ...p, hideAnswer: !p.hideAnswer }));
      else if (action.id === "notesSlider" && page?.kind === "notes") {
        // Insert ▸ Slider: Slider Settings for a new variable (v1, v2 …), as Graphs and Geometry do.
        newSlider(page.sliders);
      }
      else if (action.id.startsWith("notes:") && page?.kind === "notes") notesApi.current?.action(action.id);
      else if (action.id === "pyRun" && page?.kind === "python") runPython({ file: page.file });
      else if (action.id === "pyClear" && page?.kind === "pyshell") updatePage(page.id, (p) => (p.kind === "pyshell" ? { ...p, lines: [] } : p));
      else if (action.id === "docSettings") {
        setWizard(
          openWizard({
            kind: "wizard",
            title: "Document Settings",
            fields: [
              // Every field and value as the handheld lists them (state/doc-settings.ts).
              ...settingsFields(settings),
              // The handheld's Make Default is a button; the wizard has only OK and Cancel, so it's a box to tick.
              { label: "Make Default", value: "No", check: true },
            ],
            build: "settings:{0}:{1}:{2}:{3}:{4}:{5}:{6}:{7}:{8}:{9}",
          }),
        );
      } else if (action.id.startsWith("prg") && !action.id.startsWith("prgm") && page?.kind === "program") {
        const id = action.id;
        const el = prgEditor.current;
        const ask = (title: string, fields: WizardField[], build: string) => setWizard(openWizard({ kind: "wizard", title, arrows: false, fields, build }));
        if (id === "prgStore" || id === "prgCheck") void storeProgram(page, id === "prgStore");
        else if (id === "prgRun")
          void storeProgram(page, true).then((ok) => {
            if (!ok) return;
            // Run: the problem's Calculator page (the one beside the editor first) gets name() in its entry line, as the handheld pastes it.
            const def = readDefinition(page.source);
            const call = def ? `${def.name}(${def.params.length ? CARET : ""})` : "";
            setDoc((d) => {
              const g = d.groups?.find((x) => x.slots.includes(page.id));
              const beside = g ? d.pages.findIndex((q) => q.kind === "calculator" && g.slots.includes(q.id)) : -1;
              const near = beside >= 0 ? beside : d.pages.findIndex((q) => q.kind === "calculator" && problemOf(q) === problemOf(page));
              const withEntry = (q: CalculatorPage): CalculatorPage => ({ ...q, edit: insertText(emptyEdit(), call), sel: null });
              if (near >= 0) {
                const pages = d.pages.slice();
                pages[near] = withEntry(pages[near] as CalculatorPage);
                return { ...d, pages, active: near };
              }
              // No Calculator in the problem: a new Calculator page after the editor's, as the handheld adds one.
              const after = Math.max(...[page.id, ...(g?.slots ?? [])].map((id) => d.pages.findIndex((q) => q.id === id)));
              const pages = d.pages.slice();
              pages.splice(after + 1, 0, withEntry(newPage("calculator", problemOf(page)) as CalculatorPage));
              return { ...d, pages, active: after + 1 };
            });
          });
        else if (id === "prgComment" && el && !page.readOnly) {
          const t = prg.toggleComment(el.value, el.selectionStart, el.selectionEnd);
          setProgram((q) => ({ ...q, source: t.source, status: undefined }));
          setTimeout(() => el.setSelectionRange(t.from, t.to), 0);
        } else if (id === "prgFind") ask("Find", [{ label: "Find:", value: el ? el.value.slice(el.selectionStart, el.selectionEnd) : "" }], "prgfind:{0}");
        else if (id === "prgReplace")
          ask("Find and Replace", [{ label: "Find:", value: el ? el.value.slice(el.selectionStart, el.selectionEnd) : "" }, { label: "Replace with:", value: "" }], "prgreplace:{0}\u0001{1}");
        else if (id === "prgGoto") ask("Go to Line", [{ label: "Line Number:", value: String(prg.lineStatus(page.source, el?.selectionStart ?? 0).line) }], "prggoto:{0}");
        else if (id === "prgBack" && el && prgBack.current !== null) {
          const at = prgBack.current;
          prgBack.current = null;
          el.focus({ preventScroll: true });
          el.setSelectionRange(at, at);
        } else if (id === "prgCopy") ask("Create Copy", [{ label: "Name:", value: "" }], "prgcopy:{0}");
        else if (id === "prgRename") ask("Rename", [{ label: "Name:", value: prg.nameOf(page.source) ?? page.name }], "prgrename:{0}");
        else if (id === "prgAccess") ask("Change Library Access", [{ label: "Library Access:", value: prg.accessOf(page.source), options: ["None", "LibPriv", "LibPub"] }], "prgaccess:{0}");
        else if (id === "prgClose") {
          const close = () => restructure(deletePage(latestDoc.current, latestDoc.current.active), "Error: A document keeps at least one page");
          if (page.readOnly || page.source === page.stored) close();
          else
            setConfirm({
              title: "Program Editor",
              lines: [`"${prg.nameOf(page.source) ?? page.name}" has changes that aren't stored. Store them before closing?`],
              ok: () => undefined,
              buttons: [
                { label: "Yes", run: () => void storeProgram(page, true).then((ok) => ok && close()) },
                { label: "No", run: close },
                { label: "Cancel", run: () => undefined },
              ],
            });
        }
      } else if (action.id === "prgmNew")
        setWizard(
          openWizard({
            kind: "wizard",
            title: "New",
            arrows: false,
            fields: [
              { label: "Name:", value: "" },
              { label: "Type:", value: "Program", options: ["Program", "Function"] },
              // Worded as the handheld's list words LibPub (checked on a real CX II CAS); the code stays LibPub.
              { label: "Library Access:", value: "None", options: ["None", "LibPriv", "LibPub (Show in Catalog)"], codes: ["None", "LibPriv", "LibPub"] },
            ],
            build: "prgmnew:{0}:{1}:{2}",
          }),
        );
      else if (action.id === "prgmOpen" || action.id === "prgmView" || action.id === "recallDef") {
        const e = engine.current;
        if (!e) return;
        const sources = [...definedSources(e.saved).keys()];
        const names = action.id === "recallDef" ? [...new Set([...definedNames(e.saved), ...sources])].sort(byName) : sources.sort();
        if (!names.length) return setError(action.id === "recallDef" ? "Error: Nothing is defined in this problem" : "Error: No programs or functions are defined in this problem");
        // Recall Definition is a pop-up list of the names, as on the handheld; enter on one puts its Define in the entry line.
        if (action.id === "recallDef") return showMenu(names.map((n) => menuApp(n, `recalldef:${n}`)));
        const title = { prgmOpen: "Open", prgmView: "View" }[action.id];
        setWizard(openWizard({ kind: "wizard", title, arrows: false, fields: [{ label: "Name:", value: names[0], options: names }], build: `${action.id.toLowerCase()}:{0}` }));
      } else if (action.id === "prgmImport" || action.id === "libShortcut") {
        void loadLibraries().then((objs) => {
          if (!objs.length) return setError("Error: No library objects. A document in My Documents/MyLib defines them with Define LibPub or Define LibPriv.");
          if (action.id === "prgmImport") {
            const names = objs.map((o) => `${o.lib}\\${o.def.name}`);
            setWizard(openWizard({ kind: "wizard", title: "Import", arrows: false, fields: [{ label: "Name:", value: names[0], options: names }], build: "libimport:{0}" }));
          } else {
            const libs = [...new Set(objs.map((o) => o.lib))];
            setWizard(
              openWizard({
                kind: "wizard",
                title: "Create Library Shortcut",
                arrows: false,
                fields: [
                  { label: "Library:", value: libs[0], options: libs },
                  { label: "Shortcut:", value: libs[0]!.slice(0, 2) },
                  { label: "Include Private Objects", value: "No", check: true },
                ],
                build: "libshortcut:{0}:{1}:{2}",
              }),
            );
          }
        });
      } else if (action.id === "refreshLibs") void refreshLibraries();
      else if (action.id === "financeSolver") void openFinance();
      else if (action.id === "clearHistory") setCalc((p) => ({ ...p, history: [], sel: null }));
      else if (action.id === "calcShowWarning" && page?.kind === "calculator") setWarning(page.history[page.sel?.entry ?? -1]?.warning ?? null);
      else if (action.id === "calcDeleteEntry")
        // The history entry picked with ▲ goes, input and answer together, as the handheld deletes it.
        setCalc((p) => (p.sel ? { ...p, history: p.history.filter((_, i) => i !== p.sel!.entry), sel: null } : p));
      else if (action.id === "openSymbols") setCatalog(openCatalog(4));
      else if (action.id === "openTemplates") setPalette(0);
      else if (action.id === "clearAZ") {
        const e = engine.current;
        if (e)
          void evaluate("ClearAZ", e.giac, { settings }).then((r) => {
            if (!r.ok) return;
            for (const d of definitionsOf(r)) e.remember(d);
            setDefined(definedNames(e.saved));
          });
      } else graphAction(action.id);
    },
    [prepWizard, addPage, graphAction, pageKey, setCalc, mathAction, mathGraph, settings, doc, setup, rows, browse, page, newDoc, writeNow, refreshFiles, showStatus, openFile, downloadFile, tnsOf, setLists, recalcLists, runPython, updatePage, startNew, closeDocument, saveDocument, isScratch, refreshLibraries, downloadBackup], // eslint-disable-line react-hooks/exhaustive-deps
  );

  function askDelete(target: string | string[]) {
    // Deleting the unsaved document throws it away, as the handheld does: back to the Scratchpad, nothing kept.
    if (target === UNSAVED) {
      setConfirm({
        title: "Delete",
        lines: ["Delete Unsaved Document?", "", "Its pages and changes are lost; this can't be undone."],
        ok: () => {
          setPref("current", null);
          const loaded = load();
          void openSaved(loaded ? { ...loaded, doc: withScratchPages(loaded.doc) } : freshScratch(), null, true).then(() => {
            setView("browse");
            setBrowse((b) => ({ ...b, sel: 0 }));
          });
        },
      });
      return;
    }
    const paths = typeof target === "string" ? [target] : target;
    if (!paths.length) return;
    const gone = (x: string) => paths.some((path) => x === path || x.startsWith(`${path}/`));
    setConfirm({
      title: typeof target === "string" ? "Delete" : "Delete All",
      lines: [typeof target === "string" ? `Delete ${files.nameOf(target)}?` : "Delete every document and folder in My Documents?", "", "It's removed from this browser; this can't be undone."],
      ok: () => {
        void Promise.all(paths.map(files.remove)).then(async () => {
          if (current.current.openPath && gone(current.current.openPath)) {
            setPref("current", null);
            const loaded = load();
            await openSaved(loaded ? { ...loaded, doc: withScratchPages(loaded.doc) } : freshScratch(), null, true);
            setView("browse");
          }
          setRecent((r) => {
            const next = r.filter((x) => !gone(x));
            setPref("recent", next);
            return next;
          });
          setBrowse((b) => ({ ...b, sel: Math.max(0, b.sel - 1) }));
          await refreshFiles();
        });
      },
    });
  }

  /** The folder the next Save As goes to (AgentHost.save's folder); My Documents otherwise. */
  const saveFolder = useRef(files.ROOT);
  const wizardDone = useCallback(
    (built: string) => {
      if (built.startsWith(MATH_ACTION)) return mathAction(built.slice(MATH_ACTION.length));
      const field = (prefix: string) => built.slice(prefix.length).trim();
      const badName = (n: string) => !n || /[/\\:*?"<>|]/.test(n);
      if (/^(prgmnew|prgmopen|prgmview|recalldef|libimport|libshortcut):/.test(built)) {
        void programWizard(built);
        return;
      }
      if (built.startsWith("problemrename:")) {
        const n = problemOf(latestDoc.current.pages[latestDoc.current.active]);
        setDoc((d) => renameProblem(d, n, built.slice(14)));
        return;
      }
      if (/^g3d\w+:/.test(built)) {
        // 3D Graphing's dialogs (graphs/view3d.ts); a value it can't take leaves the page as it was.
        const toGiac = (text: string) => translate(parse(text), settings).giac;
        const r = page?.kind === "graphs" ? graph3dDone(page, built, COLOUR_PALETTE, windowInput, toGiac) : null;
        if (r && "error" in r) return setError(r.error);
        if (built.startsWith("g3dhideshow:") && page?.kind === "graphs" && r) {
          const now = surfaceList(r);
          if (heldByConditions(surfaceList(page).filter((s, i) => !s.hidden && now[i]?.hidden).map((s) => s.name))) return;
        }
        setGraphs((g) => {
          const next = graph3dDone(g, built, COLOUR_PALETTE, windowInput, toGiac);
          return "error" in next ? g : next;
        });
        return;
      }
      if (/^(gridtype|hideshow|attrs|condition|condpick|gtext|coords|gcalc|redefine|pathsetup|gsettings):/.test(built)) {
        void graphsWizard(built);
        return;
      }
      if (built.startsWith("tracestep:")) {
        const v = built.slice(10).trim();
        const step = v === "Automatic" || v === "Auto" || !v ? undefined : Number(v);
        if (step !== undefined && !(step > 0)) return setError("Error: The step is a positive number, or Automatic");
        setGraphs((g) => ({ ...g, traceStep: step }));
        return;
      }
      if (built.startsWith("seqcustom:")) {
        const [x, y] = built.slice(10).split(":").map((v) => Number(v.trim().slice(1)));
        setGraphs((g) => {
          const n = Math.max(0, ...(g.customPlots ?? []).map((c) => c.n)) + 1;
          return { ...g, customPlots: [...(g.customPlots ?? []), { n, x: x!, y: y!, colour: numberColour(n) }] };
        });
        return;
      }
      if (built.startsWith("request:")) {
        const answer = asking.current;
        asking.current = null;
        answer?.(built.slice(8));
        return;
      }
      if (built.startsWith("geocond:")) {
        const [id = "", show = "", line = "", fill = ""] = built.slice(8).split("\u0001").map((v) => v.trim());
        for (const src of [show, line, fill]) {
          if (!src) continue;
          try {
            parse(src);
          } catch {
            return setError("Error: Syntax error in a condition");
          }
        }
        const cond = show || line || fill ? { ...(show ? { show } : {}), ...(line ? { line } : {}), ...(fill ? { fill } : {}) } : undefined;
        const withCond = (p: GeometryPage) => ({ ...p, objects: p.objects.map((o) => (id.split(",").includes(o.id) ? { ...o, cond, ...(show ? { hidden: undefined } : {}) } : o)) });
        // A text on a Geometry page, by its place in the list.
        const text = /^text:(\d+)$/.exec(id);
        if (text) return setGeo((p) => ({ ...p, texts: p.texts?.map((t, i) => (i === Number(text[1]) ? { ...t, cond } : t)) }));
        if (page?.kind === "graphs") setGraphGeo(withCond);
        else setGeo(withCond);
        return;
      }
      if (/^prg(find|replace|goto|copy|rename|access):/.test(built) && page?.kind === "program") {
        const [kind = "", ...restParts] = built.split(":");
        const arg = restParts.join(":");
        const el = prgEditor.current;
        const name = (n: string) => n.trim().toLowerCase();
        if (kind === "prgfind" && el) {
          const what = arg;
          if (!what) return;
          // From just after the caret, round to the top again.
          let at = el.value.indexOf(what, el.selectionEnd);
          if (at < 0) at = el.value.indexOf(what);
          if (at < 0) return setError("Error: Not found");
          prgBack.current = el.selectionStart;
          el.focus({ preventScroll: true });
          el.setSelectionRange(at, at + what.length);
        } else if (kind === "prgreplace") {
          const [what = "", by = ""] = arg.split("\u0001");
          if (!what) return;
          const n = page.source.split(what).length - 1;
          if (!n) return setError("Error: Not found");
          setProgram((q) => ({ ...q, source: q.source.split(what).join(by), status: undefined }));
          toast(`${n} replaced`);
        } else if (kind === "prggoto" && el) {
          const n = Math.round(Number(arg.trim()));
          const { total } = prg.lineStatus(page.source, 0);
          if (!(n >= 1 && n <= total)) return setError(`Error: The line number is 1 to ${total}`);
          prgBack.current = el.selectionStart;
          // Body lines are counted after the Define line and the block's first line.
          const at = prg.lineStart(page.source, n + 2);
          el.focus({ preventScroll: true });
          el.setSelectionRange(at, at);
        } else if (kind === "prgcopy" || kind === "prgrename") {
          const n = name(arg);
          if (!/^[a-z][\w]*$/.test(n)) return setError("Error: A name is letters, digits and _, starting with a letter");
          if (definedNames(engine.current?.saved ?? []).has(n)) return setError("Error: That name is already used in this problem");
          if (kind === "prgcopy") openProgram({ name: n, source: prg.renamed(page.source, n) });
          else {
            // Rename: stored under the new name, and the old name's definition taken away.
            const old = prg.nameOf(page.source) ?? page.name;
            const next = { ...page, name: n, source: prg.renamed(page.source, n) };
            setProgram(() => next);
            void storeProgram(next, true).then(async (ok) => {
              const e = engine.current;
              if (!ok || !e || !page.stored) return;
              const r = await evaluate(`DelVar ${old}`, e.giac, { settings: current.current.settings });
              if (r.ok) for (const d of definitionsOf(r)) e.remember(d);
              setDefined(definedNames(e.saved));
            });
          }
        } else if (kind === "prgaccess") setProgram((q) => ({ ...q, source: prg.withAccess(q.source, arg.trim() as prg.LibraryAccess), status: undefined }));
        return;
      }
      if (built.startsWith("geopathsetup:")) {
        // As Graphs' Path Setup: a positive number of seconds (worked out, so 3/2 is fine).
        const e = engine.current;
        void (async () => {
          let s = NaN;
          try {
            s = e ? Number((await e.giac(`evalf(${translate(parse(field("geopathsetup:") || "0"), settings).giac})`)).trim()) : NaN;
          } catch {
            // A syntax error: refused below.
          }
          if (!(s > 0)) setError("Error: The duration is a positive number of seconds");
          else setGeo((p) => ({ ...p, pathSeconds: s }));
        })();
        return;
      }
      if (built.startsWith("geosettings:")) {
        const v = built.slice(12).split(":");
        // Grid is kept for the analytic window: Plane Geometry itself shows none, as on the handheld.
        const grid = v[3]?.trim() === "Dot Grid" ? "dot" : v[3]?.trim() === "Lined Grid" ? "line" : undefined;
        setGeo((p) => ({ ...p, gsettings: { ...p.gsettings, ...geoSettingsFrom(v), grid } }));
        return;
      }
      if (built.startsWith("geowindow:")) {
        const [xmin, xmax, , ymin, ymax] = built.slice(10).split(":").map((v) => Number(v.trim().replace(/−/g, "-")));
        if (![xmin, xmax, ymin, ymax].every(Number.isFinite) || !(xmax! > xmin!) || !(ymax! > ymin!)) return setError("Error: Invalid window settings");
        // The analytic window's range; the plane isn't moved, as on the handheld.
        setGeo((p) => withWindow(p, { ...(p.window ?? STANDARD), xmin: xmin!, xmax: xmax!, ymin: ymin!, ymax: ymax! }));
        return;
      }
      if (built.startsWith("geostore:")) {
        // geostore:<measurement>:<variable>; an empty name unlinks it.
        const [id, name = ""] = built.slice(9).split(":").map((v) => v.trim());
        if (name && !VAR_NAME.test(name)) return setError("Error: A variable name is letters, digits and _, starting with a letter");
        setGeo((p) => ({
          ...p,
          objects: p.objects.map((o) => (o.kind !== "measure" && o.kind !== "calc" ? o : o.id === id ? { ...o, store: name || undefined } : o.store === name ? { ...o, store: undefined } : o)),
        }));
        return;
      }
      if (built.startsWith("geoamount:")) {
        // geoamount:<tool>:<object>:<centre>:<number> (a fraction a/b is fine too).
        const [tool, obj, centre, text = ""] = built.slice(10).split(":");
        const m = /^\s*(-?[\d.]+)\s*(?:\/\s*([\d.]+))?\s*$/.exec(text.replace("−", "-"));
        const n = m ? Number(m[1]) / (m[2] ? Number(m[2]) : 1) : NaN;
        if (!Number.isFinite(n)) return setError("Error: Type a number");
        (page?.kind === "graphs" ? setGraphGeo : setGeo)((p) => {
          const r = transformWith(p.objects, tool as GeoTool, [obj!, centre!], n);
          if ("error" in r) {
            setTimeout(() => setError(`Error: ${r.error}`));
            return p;
          }
          return { ...p, objects: letterNewPoints(p.objects, r.objs!, p.gsettings?.labelPoints === true) };
        });
        return;
      }
      if (/^geo(hide|attrs|text|label):/.test(built)) {
        const set = page?.kind === "graphs" ? setGraphGeo : setGeo;
        const [kind = "", ...rest] = built.split(":");
        if (kind === "geohide") {
          const [names = "", ...vals] = rest;
          const shown = new Map(names.split(",").map((n, i) => [n, vals[i]?.trim() !== "No"]));
          const objects = page?.kind === "graphs" ? (page.geo?.objects ?? []) : page?.kind === "geometry" ? page.objects : [];
          if (heldByConditions(objects.filter((o) => shown.get(o.id) === false && !o.hidden).map((o) => `geo:${o.id}`))) return;
          set((p) => ({
            ...p,
            objects: p.objects.map((o) => (shown.has(o.id) ? { ...o, hidden: !shown.get(o.id) || undefined } : o)),
            sel: p.sel && shown.get(p.sel) === false ? null : p.sel,
          }));
          const hidden = [...shown].filter(([, v]) => !v).map(([n]) => n);
          return say(hidden.length ? `Hidden: ${hidden.join(", ")}` : "Every object shown");
        }
        if (kind === "geoattrs") {
          const [id = "", weight, style, colour] = rest.map((v) => v.trim());
          set((p) => ({
            ...p,
            objects: p.objects.map((o) =>
              o.id !== id ? o : { ...o, attrs: { weight: weight as "Thin", style: style as "Continuous", colour: colour === "Auto" ? undefined : colour } },
            ),
          }));
          return say(`${id}: ${weight}, ${style}${colour && colour !== "Auto" ? `, ${colour}` : ""}`);
        }
        if (kind === "geotext") {
          const [xs = "", ys = "", ...text] = rest;
          const [x, y] = [Number(xs.trim().replace("−", "-")), Number(ys.trim().replace("−", "-"))];
          if (![x, y].every(Number.isFinite)) return setError("Error: The place is two numbers, x and y");
          if (!text.join(":").trim()) return;
          return setGeo((p) => ({ ...p, texts: [...(p.texts ?? []), { x, y, text: text.join(":") }] }));
        }
        const of = rest.join(":").trim();
        set((p) => {
          // They hang from it as the handheld's do when it's clicked for their place too.
          const from = coordsFrom(p.objects, of, resolveGeo(p.objects));
          return from ? { ...p, objects: [...p.objects, { id: nextGeoId(p.objects, "coords"), kind: "coords", of, hang: { t: from.t, dx: 0, dy: 0 } }] } : p;
        });
        return;
      }
      if (built.startsWith("geocoords:")) {
        const [xs = "", ys = ""] = built.slice(10).split(":");
        const [x, y] = [Number(xs.trim().replace("−", "-")), Number(ys.trim().replace("−", "-"))];
        if (![x, y].every(Number.isFinite)) return setError("Error: Type two numbers");
        (page?.kind === "graphs" ? setGraphGeo : setGeo)((p) => {
          const id = nextGeoLabel(p.objects);
          const objects = [...p.objects, { id, kind: "point" as const, x, y, ...(page?.kind === "graphs" && showsPlane(page) ? { plane: true as const } : {}) }];
          return { ...p, objects: letterNewPoints(p.objects, objects, p.gsettings?.labelPoints === true) };
        });
        return;
      }
      if (built.startsWith("saveas:")) {
        // The assistant keeping its own work saves into its folder; Save As from the student, into My Documents.
        const folder = saveFolder.current;
        saveFolder.current = files.ROOT;
        const name = field("saveas:").replace(/\.tns$/i, "");
        if (badName(name)) return setError("Error: Invalid file name");
        const asked = saveAsked.current;
        saveAsked.current = null;
        void (async () => {
          const path = files.join(folder, await files.freeName(folder, `${name}.tns`));
          const s: Saved = { doc: { ...current.current.doc, title: stem(files.nameOf(path)) }, settings: current.current.settings, definitions: engineDefs() };
          try {
            await files.put({ path, type: "file", doc: s, size: files.sizeOf(s), modified: Date.now() });
          } catch (err) {
            toast.error(`Couldn't save: ${(err as Error).message || "the browser refused"}`);
            asked?.(false);
            return;
          }
          skipSave.current = true;
          setDoc(s.doc);
          setIsScratch(false);
          setOpenPath(path);
          setDirty(false);
          current.current = { ...current.current, doc: s.doc, openPath: path, isScratch: false, dirty: false };
          setPref("current", { saved: s, path, dirty: false } satisfies Cached);
          remember(path);
          await refreshFiles();
          toast.success(`Saved as ${files.nameOf(path)}`);
          asked?.(true);
        })();
        return;
      }
      if (built.startsWith("browse:")) {
        const r = rows[browse.sel];
        const folder = targetFolder(rows, browse.sel);
        if (built.startsWith("browse:mkdir:")) {
          const name = field("browse:mkdir:");
          if (badName(name)) return setError("Error: Invalid folder name");
          void files.mkdir(files.join(folder, name)).then(refreshFiles);
        } else if (built.startsWith("browse:rename:") && r) {
          let name = field("browse:rename:");
          if (badName(name)) return setError("Error: Invalid name");
          if (!r.folder && /\.tns$/i.test(r.name) && !/\.\w+$/.test(name)) name += ".tns";
          const to = files.join(files.parentOf(r.path), name);
          void files
            .rename(r.path, to)
            .then(async () => {
              if (current.current.openPath === r.path) setOpenPath(to);
              await refreshFiles();
            })
            .catch((err: Error) => setError(`Error: ${err.message}`));
        }
        return;
      }
      if (built.startsWith("ptt:")) {
        const p = parsePtt(built);
        setConfirm({
          title: "Press-to-Test",
          lines: ["Start Press-to-Test with:", ...pttLines(p).map((l) => `  ${l}`), "", "Your documents are put away until the test ends. Anything made during the test is deleted then."],
          ok: () => undefined,
          buttons: [
            {
              label: "Start Test",
              run: () =>
                void leaveOk().then(async (go) => {
                  if (!go) return;
                  await writeNow();
                  enterTest(p);
                }),
            },
            { label: "Cancel", run: () => undefined },
          ],
        });
        return;
      }
      if (built.startsWith("setup:")) {
        applySetup(parseSetup(built, loadSetup().volume));
        return;
      }
      if (built.startsWith("pynew:")) {
        let name = field("pynew:") || "program";
        if (!/^[A-Za-z_]\w*(\.py)?$/.test(name)) return setError("Error: A program name is letters, digits and _");
        if (!name.endsWith(".py")) name += ".py";
        setDoc((d) => {
          const p: PythonPage = { kind: "python", id: newId(), problem: problemOf(d.pages[d.active]), file: name, source: "" };
          const pages = d.pages.slice();
          pages.splice(d.active + 1, 0, p);
          return { ...d, pages, active: d.active + 1 };
        });
        return;
      }
      if (built.startsWith("plotparams:")) {
        // 3D Plot Parameters: kept with the parametric entry, worked out when it's plotted.
        const range = built.slice(11).split(":").map((v) => v.trim());
        setGraphs((g) => (g.parDraft ? { ...g, parDraft: { ...g.parDraft, range } } : g));
        return;
      }
      if (built.startsWith("scatter:")) {
        const [x, y] = built.slice(8).split(":").map((v) => v.trim().toLowerCase());
        if (!x || !y) return setError("Error: Choose an x list and a y list");
        setGraphs((g) => {
          const used = new Set((g.scatters ?? []).map((sc) => sc.n));
          let n = 1;
          while (used.has(n)) n++;
          return { ...g, scatters: [...(g.scatters ?? []), { n, x, y }] };
        });
        return;
      }
      if (built.startsWith("ds:") && page?.kind === "datastats") {
        const [, what, ...args] = built.split(":");
        if (what === "sumplot") {
          // Summary Plot: the list on its axis and the summary list in the other's place, as dsVarSum then dsSum do.
          const [axis, list, sum] = args.map((a) => a.trim());
          if (list && sum)
            setData((p) => ({
              ...p,
              ...(axis === "x" ? { x: list, ySummary: sum, y: undefined } : { y: list, xSummary: sum, x: undefined }),
              selected: undefined,
              regression: undefined,
              movable: undefined,
              plot: p.plot === "box" || p.plot === "pie" || p.plot === "bar" ? p.plot : "histogram",
              window: undefined,
            }));
        } else if (what === "bins") {
          const [width, start] = args.map((a) => (a?.trim() ? Number(a) : NaN));
          if (!args[0]?.trim()) setData((p) => ({ ...p, bins: undefined, binEdges: undefined, window: undefined }));
          else if (!(width! > 0)) setError("Error: The bin width must be more than 0");
          else setData((p) => ({ ...p, bins: { width: width!, start: Number.isFinite(start) ? start! : 0 }, binEdges: undefined, window: undefined }));
        } else if (what === "vbins") {
          // Variable Bin Width: the boundaries as a list ({0,10,25,50}) or a list's name; Equal Bin Width undoes it.
          const edges = args.join(":").trim();
          if (!edges) setError("Error: Enter the bin boundaries");
          else setData((p) => ({ ...p, binEdges: edges, bins: undefined, window: undefined }));
        } else if (what === "text") {
          const text = args.join(":").trim();
          if (text)
            setData((p) => {
              const texts = p.texts ?? [];
              // New texts go down the left, under the last one (clear of a selection's readout).
              return { ...p, texts: [...texts, { text, x: 0.04, y: Math.min(0.85, 0.14 + texts.length * 0.08) }] };
            });
        } else if (what === "fn" && args.join(":").trim()) setData((p) => ({ ...p, functions: [...(p.functions ?? []), args.join(":").trim()], lastAdded: "functions" }));
        else if (what === "value" && args.join(":").trim()) setData((p) => ({ ...p, values: [...(p.values ?? []), args.join(":").trim()], lastAdded: "values" }));
        else if (what === "window") {
          // Each field as key=value; the ends the dialog didn't ask about stay as they're shown.
          const shown = dataWindow.current;
          const set: Partial<Record<string, number>> = {};
          for (const a of args) {
            const [k, v] = a.split("=");
            if (k) set[k] = windowInput(v ?? "");
          }
          const [xmin, xmax, ymin, ymax] = (["xmin", "xmax", "ymin", "ymax"] as const).map((k) => set[k] ?? shown?.[k] ?? NaN);
          if (![xmin, xmax, ymin, ymax].every(Number.isFinite) || xmin! >= xmax! || ymin! >= ymax!) setError("Error: Invalid window settings");
          else setData((p) => ({ ...p, window: { xmin: xmin!, xmax: xmax!, ymin: ymin!, ymax: ymax!, xscl: 1, yscl: 1 } }));
        } else if (what === "settings") setData((p) => ({ ...p, digits: args[0], diagnostics: args[1] === "Yes" }));
        else if (what === "shade") {
          const picked = parseInt(args[0] ?? "1", 10) - 1;
          const [from, to] = [args[1]?.trim(), args[2]?.trim()];
          if (!from || !to) setError("Error: Enter both bounds");
          else
            setData((p) => {
              // Past the functions is the regression (stored as -1, so it follows the regression shown).
              const nf = p.functions?.length ?? 0;
              const reg = p.regression ? 1 : 0;
              // Past the regression is a shown normal curve (stored as -2).
              const fn = p.functions?.[picked] ? picked : p.regression && picked === nf ? -1 : p.normalPdf && picked === nf + reg ? -2 : NaN;
              return Number.isNaN(fn) ? p : { ...p, shade: { fn, from, to } };
            });
        }
        return;
      }
      if (built.startsWith("lists:dist:") && page?.kind === "lists") {
        // A distribution from the spreadsheet goes into the selected cell as its formula (=normCdf(-∞,1,0,1)), as on the handheld.
        const rest = built.slice("lists:dist:".length);
        const draw = rest.startsWith("Yes:");
        const formula = rest.replace(/^(Yes|No):/, "");
        // Shade area: the distribution's curve beside the spreadsheet, the area between the bounds shaded.
        if (draw) void drawDistribution(formula, problemOf(page));
        const target = page.sel.row < 2 ? { ...page, sel: { row: 2, col: page.sel.col } } : page;
        const next = { ...target, edit: setRow(chars(`=${formula}`)) };
        const { page: done } = sheet.listsKey(next, { k: "enter" });
        setLists(() => done);
        void recalcLists(done);
        return;
      }
      if ((built.startsWith("lists:stat:") || built.startsWith("lists:statp:")) && page?.kind === "lists") {
        // A procedure from the spreadsheet: its results' names in the 1st Result Column, their values beside it,
        // each value column a formula that runs the procedure again when the data changes, as on the handheld.
        // A test's dialog also has Shade P value (lists:statp:Yes:…).
        const shadeP = built.startsWith("lists:statp:Yes:");
        const rest = built.startsWith("lists:statp:") ? built.replace(/^lists:statp:(Yes|No):/, "") : built.slice("lists:stat:".length);
        const cut = rest.indexOf(":");
        const target = /^\s*([a-z])\s*(\[\s*\])?\s*$/i.exec(rest.slice(0, cut));
        if (!target) return setError("Error: Invalid column reference");
        const col = target[1]!.toLowerCase().charCodeAt(0) - 97;
        // The page as it is when the work comes back: the student may have typed meanwhile.
        const latestLists = () => (latestDoc.current.pages.find((q) => q.id === page.id && q.kind === "lists") as ListsPage | undefined) ?? page;
        const [proc = "", ...after] = rest.slice(cut + 1).split(":").map((x) => x.trim());
        // CopyVar stat.RegEqn,f1 and the like; stat.results is what the columns show.
        const side = after.filter((x) => x && x !== "stat.results");
        const m = /^(\S+)\s*(.*)$/.exec(proc);
        if (!m) return;
        const [, name, args = ""] = m;
        const parts = sheet.splitList(`{${args}}`);
        // OneVar n, List1, …: a value column for each list, as the handheld lays them out.
        const multi = name === "OneVar" && /^\d+$/.test(parts[0]?.trim() ?? "") && Number(parts[0]) > 1;
        // Each result has a group of its own too, stat1., stat2. …, and a regression its function, worked out again with it.
        const saveAs = side.map((c) => /^CopyVar\s+stat\.RegEqn\s*,\s*(\w+)$/i.exec(c)?.[1]).find(Boolean);
        const d = latestDoc.current;
        const group = sheet.nextStatGroup([...definedNames(engine.current?.saved ?? []), ...(engine.current?.saved ?? [])], d.pages.filter((q): q is ListsPage => q.kind === "lists" && problemOf(q) === problemOf(page)));
        const runs = multi ? parts.slice(1).map((l) => `OneVar(${l.trim()},1)`) : [`${name}(${args})`];
        const formulas = runs.map((r, i) => sheet.statFormula(r, group + i, saveAs));
        const go = async () => {
          const first = runs[0]!;
          const r = await notesEvaluate(sheet.columnRefs(first, latestLists().cols), false);
          if (!r.ok) return setError(r.text.startsWith("Error") ? r.text : `Error: ${r.text}`);
          for (const cmd of side) {
            const s2 = await notesEvaluate(cmd, false);
            if (!s2.ok) return setError(s2.text.startsWith("Error") ? s2.text : `Error: ${s2.text}`);
          }
          const e = engine.current;
          const store = e ? await loadStats(e.giac).catch(() => null) : null;
          if (!store) return;
          const next = sheet.setStatColumns(latestLists(), col, store.rows.map(([label]) => label), formulas);
          setLists(() => next);
          void recalcLists(next);
          if (shadeP) void drawPValue(store.rows, problemOf(page));
        };
        if (sheet.columnsUsed(page, col, formulas.length + 1)) askDataLoss(() => void go());
        else void go();
        return;
      }
      if (built.startsWith("listsconflict:") && page?.kind === "lists") {
        // Each letter as the student settled it: a column reference becomes x[], a variable stays x; then the entry goes in.
        const pending = listsConflict.current;
        listsConflict.current = null;
        if (!pending || !page.edit) return;
        const picks = built.slice("listsconflict:".length).split(":");
        const choices = Object.fromEntries(pending.names.map((n, i) => [n, picks[i] === "Variable Reference" ? ("variable" as const) : ("column" as const)]));
        const { page: next, effect } = sheet.listsKey(sheet.withFormula(page, sheet.resolveConflicts(pending.formula, choices)), pending.key);
        setLists(() => next);
        listsEffect(next, effect);
        return;
      }
      if (built.startsWith("fntable:set:") && (page?.kind === "lists" || page?.kind === "graphs")) {
        // Edit Table Settings' OK, on either kind of function table.
        const [start = "", step = "", indep = "Auto", dep = "Auto"] = built.slice("fntable:set:".length).split(":");
        const n = (v: string) => (v.trim() === "" ? NaN : Number(v.trim().replace(/[−–]/g, "-")));
        const cur = currentTable();
        const next = cur && fnt.applySettings(cur, n(start), n(step), indep, dep, tableFnsOf(page));
        if (!next) setError("Error: Invalid input");
        else setTable(() => next);
        return;
      }
      if (built.startsWith("lists:summary:") && page?.kind === "lists") {
        // Summary Plot: the X list's values counted by the summary list, in Data & Statistics beside the spreadsheet or on a new page.
        const [, , x = "", summary = "", where = ""] = built.split(":");
        if (!x || !summary) return setError("Error: Choose the lists");
        const plot = { ...(newPage("datastats", problemOf(page)) as DataStatsPage), x, ySummary: summary, plot: "histogram" as const };
        if (where === "New Page") {
          setDoc((d) => {
            const pages = d.pages.slice();
            const u = units(d)[unitOf(d, d.active)];
            const at = u ? Math.max(...u.pages) + 1 : d.active + 1;
            pages.splice(at, 0, plot);
            return { ...d, pages, active: at };
          });
        } else setDoc((d) => splitWith(d, plot));
        return;
      }
      if (built.startsWith("lists:goto:") && page?.kind === "lists") {
        // A cell reference such as B5 (or b5): its column letter and row number.
        const m = /^\s*([a-z])\s*(\d+)\s*$/i.exec(built.slice("lists:goto:".length));
        if (!m || Number(m[2]) < 1) return setError("Error: Invalid cell reference");
        setLists((p) => ({ ...p, edit: null, sel: { row: Number(m[2]) + 1, col: m[1]!.toUpperCase().charCodeAt(0) - 65 } }));
        return;
      }
      if (built.startsWith("lists:sort:") && page?.kind === "lists") {
        // Sort By names a column of the range by its letter; a block's rows move together.
        const by = (built.split(":")[2] ?? "").trim().toLowerCase().charCodeAt(0) - 97;
        const next = page.block ? sheet.sortBlock(page, by, built.endsWith("Descending")) : sheet.sortColumn(page, built.endsWith("Descending"));
        setLists(() => next);
        void recalcLists(next);
        return;
      }
      if (built.startsWith("lists:") && page?.kind === "lists") {
        const parts = built.split(":");
        if (parts[1] === "seq") {
          // Generate Sequence writes seqGen(u(n), n, u, {n0, nMax}, {initial terms}, nStep[, ceiling]) into the column's formula, as the handheld does.
          const [, , formula, first = "", n0 = "", nMax = "", step = "", ceiling = ""] = parts.map((x) => x.trim());
          if (!formula) return setError("Error: Enter a formula");
          const next = sheet.setColumnFormula(page, `=seqGen(${formula},n,u,{${n0 || "1"},${nMax || "255"}},{${first}},${step || "1"}${ceiling ? `,${ceiling}` : ""})`);
          setLists(() => next);
          void recalcLists(next);
          return;
        }
      }
      if (built.startsWith("settings:")) {
        const values = built.slice(9).split(":");
        const makeDefault = values[9];
        const next = settingsFrom(values);
        setSettings(next);
        void engine.current?.applySettings(next);
        // New documents start with these from now on (state/setup.ts docDefaults).
        if (makeDefault === "Yes") setPref("docDefaults", next);
        return;
      }
      if (built.startsWith("slider:")) {
        const [, old, typed, value, min, max, step, style, digits, minimized, showName, showScale] = built.split(":");
        const name = typed?.toLowerCase();
        const lo = Number(min);
        const hi = Number(max);
        const st = step?.trim() === "Automatic" ? ("auto" as const) : Number(step);
        if (!/^[A-Za-z]\w*$/.test(name ?? "") || !(hi > lo) || (st !== "auto" && !(st > 0))) {
          setError("Error: Invalid slider settings");
          return;
        }
        const sl: Slider = {
          name: name!,
          min: lo,
          max: hi,
          step: st,
          value: 0,
          vertical: style === "Vertical",
          minimized: minimized === "Yes",
          digits,
          hideName: showName === "No",
          hideScale: showScale === "No",
        };
        sl.value = snap(sl, Number.isFinite(Number(value)) ? Number(value) : lo);
        assign(sl.name, sl.value, true);
        if (page?.kind === "geometry") {
          setGeo((p) => ({ ...p, sliders: placeSlider(p.sliders, old, sl) }));
          return;
        }
        if (page?.kind === "notes") {
          update("notes", (p) => ({ ...p, sliders: placeSlider(p.sliders, old, sl) }));
          // A new slider goes in the text at the caret; Settings renaming one renames its place.
          setTimeout(() => notesApi.current?.placeSlider(sl.name, old || undefined), 0);
          return;
        }
        if (page?.kind === "datastats") {
          // Data & Statistics keeps its sliders in a column down the left; Settings keeps one's place in it.
          setData((p) => ({ ...p, sliders: placeSlider(p.sliders, old, sl) }));
          return;
        }
        setGraphs((g) => {
          const at = (g.sliders ?? []).findIndex((x) => x.name === old);
          // Settings keep the slider where Move put it. Insert Slider puts a new
          // one at the right edge, just above the x-axis.
          return { ...g, sliders: placeSlider(g.sliders, old, { ...sl, at: at < 0 && !old ? INSERTED_AT : g.sliders?.[at]?.at }) };
        });
        return;
      }
      if (built.startsWith("deset:")) {
        const [method, iterations, field, start, end, step, resolution] = built.slice(6).split(":");
        const [it, a, b, h, res] = [iterations, start, end, step, resolution].map(Number) as number[];
        const ok = [it, a, b, h, res].every(Number.isFinite) && it! >= 1 && b! > a! && h! > 0 && res! >= 2 && res! <= 60;
        if (!ok) {
          setError("Error: Invalid differential equation settings");
          return;
        }
        setGraphs((g) => ({
          ...g,
          deSettings: {
            // What a .tns set that the dialog doesn't have. (A direction field is None here: choosing Slope takes its place.)
            ...g.deSettings,
            method: method === "Runge-Kutta" ? "Runge-Kutta" : "Euler",
            iterations: Math.round(it!),
            field: field === "None" ? "None" : "Slope",
            start: a!,
            end: b!,
            step: h!,
            resolution: Math.round(res!),
          },
        }));
        return;
      }
      if (built.startsWith("window:")) {
        const parts = built.slice(7).split(":");
        // Each end may be arithmetic on π (2*π), as the handheld takes; kept as typed when it isn't a plain number.
        const [xmin, xmax, , ymin, ymax] = parts.map(windowInput);
        const scl = (s: string | undefined, lo: number, hi: number, axis: "x" | "y") =>
          s?.trim() === "Auto" ? autoScale(lo, hi, axis) : windowInput(s ?? "");
        const xscl = scl(parts[2], xmin!, xmax!, "x");
        const yscl = scl(parts[5], ymin!, ymax!, "y");
        const ok = [xmin, xmax, xscl, ymin, ymax, yscl].every((v) => Number.isFinite(v));
        if (!ok || xmin! >= xmax! || ymin! >= ymax!) {
          // The handheld's words for it (checked on a real CX II CAS).
          setError("Error: Invalid value(s)");
          return;
        }
        const keys = ["xmin", "xmax", "", "ymin", "ymax"] as const;
        const text: NonNullable<GraphWindow["text"]> = {};
        keys.forEach((k, i) => {
          const typed = parts[i]?.trim() ?? "";
          if (k && !/^[-−]?(\d+\.?\d*|\.\d+)(E[-+]?\d+)?$/i.test(typed)) text[k] = { s: windowText(typed), v: [xmin, xmax, 0, ymin, ymax][i]! };
        });
        const fixed = { x: parts[2]?.trim() !== "Auto", y: parts[5]?.trim() !== "Auto" };
        const window: GraphWindow = {
          xmin: xmin!,
          xmax: xmax!,
          xscl: xscl!,
          ymin: ymin!,
          ymax: ymax!,
          yscl: yscl!,
          ...(Object.keys(text).length ? { text } : {}),
          ...(fixed.x || fixed.y ? { fixed } : {}),
        };
        setGraphs((g) => ({ ...g, window, userWindow: window }));
        return;
      }
      if (built.startsWith("notesattrs:")) {
        const { noCalc, ...shown } = readMathBoxAttributes(built);
        notesApi.current?.setAttrs(shown);
        if (noCalc) notesApi.current?.action("notes:active:off");
        return;
      }
      if (page?.kind === "notes") {
        notesApi.current?.insertMath(wizardLinear(built));
        return;
      }
      // A template from the palette's dialogs (Matrix, m by n) goes into the
      // selected cell, starting an edit the way a template key does.
      if (page?.kind === "lists" && isTemplateWizard(built)) {
        setLists((p) => ({ ...p, edit: wizardInsert(p.edit ?? emptyEdit(), built) }));
        return;
      }
      setCalc((p) => ({ ...p, edit: wizardInsert(p.edit, built), sel: null }));
      setGraphs((g) => (g.editing !== null ? { ...g, edit: wizardInsert(g.edit, built) } : g));
    },
    [setCalc, mathAction, setGraphs, assign, rows, browse, page, refreshFiles, remember, setLists, recalcLists, listsEffect, programWizard, notesEvaluate, drawDistribution, drawPValue, settings, updatePage],
  );

  // The catalog's answer to a key or a click: keep it open, or close it and insert.
  const catalogResult = useCallback(
    (r: CatalogResult) => {
      setCatalog(r.state);
      if (r.insert !== undefined) pageKey({ k: "text", text: r.insert });
      if (r.template) pageKey({ k: "template", id: r.template });
      if (r.wizard) setWizard(openWizard(r.wizard));
    },
    [pageKey],
  );

  const readKinds = useCallback(async () => {
    const e = engine.current;
    if (!e) return;
    const [kinds, locked] = [await kindsOf(userVars, e.giac), await lockedNames(e.giac)];
    varKinds.current = new Map([...kinds].map(([n, kind]) => [n, { kind: kind as VarKind, locked: locked.has(n) }]));
  }, [userVars]);
  useEffect(() => {
    if (engineReady) void readKinds().catch(() => undefined);
  }, [readKinds, engineReady]);

  /** What the menu key opens on this page; the command palette lists it too. */
  const handheldMenu = useCallback((): Menu => {
    if (page?.kind === "lists") {
      // The dialogs name the selected column by its letter, a[] for column A, even when it has a
      // name; a Y List starts empty even beside a column of data (checked on a real CX II CAS).
      const name = (i: number) => `${sheet.letter(i).toLowerCase()}[]`;
      // A command Data pastes starts a cell with =; the formula row and an open edit need none.
      const prefix = page.edit || page.sel.row < 2 ? "" : "=";
      // Results go in the column after the selected one, as on the handheld.
      const result = page.sel.col + 1 < sheet.COLS ? name(page.sel.col + 1) : "";
      return listsMenu(name(page.sel.col), "", page.table, prefix, result, listsInfo(page));
    }
    if (page?.kind === "datastats") {
      return dataMenu(page, dataInfo.current, !page.x && !page.y && listNames().length === 0);
    }
    if (page?.kind === "geometry") {
      return geometryMenu(page);
    }
    if (page?.kind === "notes") {
      return notesMenu(page, notesApi.current?.context() ?? true);
    }
    if (page?.kind === "python" || page?.kind === "pyshell") {
      return page.kind === "python" ? PYTHON_MENU : SHELL_MENU;
    }
    if (page?.kind === "program") {
      return programMenu({ readOnly: Boolean(page.readOnly), back: prgBack.current !== null });
    }
    return page?.kind === "graphs"
      ? graphsMenu({ axes: page.axes && !conditionedGraph(page).axisLooks?.axes?.hide, entryLine: page.editing !== null, grid: page.grid, table: page.table, hideAnalytic: page.hideAnalytic, hideEndValues: page.hideEndValues, hideGuides: page.hideGuides, view: page.view, hideScale: page.hideScale, functions: page.functions.some((f) => f.text.trim() !== ""), traced: Boolean(page.geoTrace), tableFocus: page.tableFocus, tableState: page.tableState, view3d: page.view3d, image: Boolean(page.image) })
      : calculatorMenu;
  }, [page, listsInfo, geoEnv]); // eslint-disable-line react-hooks/exhaustive-deps
  // The packs' commands go in a submenu after the handheld's last item, so no handheld key moves (extend.ts).
  // extVersion: a pack added or took away a command.
  const pageMenu = useCallback((): Menu => {
    const k = page?.kind;
    const plan = k === "pyshell" ? ICON_PLANS.python : k && k in ICON_PLANS ? ICON_PLANS[k as keyof typeof ICON_PLANS] : ICON_PLANS.calculator;
    return withPacks(withIcons(handheldMenu(), plan), ext.menu(k));
  }, [handheldMenu, ext, page?.kind, extVersion]);

  // Add-ons watching the menu (Key Coach): told each move and pick, and a pick one takes isn't run.
  const menuWatchers = useRef(new Set<MenuWatcher>());
  /** handleKey, for the menu items that are a key (View ▸ Back is ctrl ◀); set as it runs. */
  const keyRef = useRef<(k: Key) => void>(() => undefined);
  const watchMenu = useCallback((fn: MenuWatcher) => {
    menuWatchers.current.add(fn);
    return () => void menuWatchers.current.delete(fn);
  }, []);
  // Add-ons watching the keys (Key Recorder): told each key from the keyboard and keypad, once, where it comes in.
  const keyWatchers = useRef(new Set<(k: Key) => void>());
  const watchKeys = useCallback((fn: (k: Key) => void) => {
    keyWatchers.current.add(fn);
    return () => void keyWatchers.current.delete(fn);
  }, []);
  const tapped = (ks: Key[]) => {
    for (const w of keyWatchers.current) ks.forEach(w);
  };
  /** Tells the watchers about a pick; true when one of them took it. */
  const menuPicked = (items: Menu, path: number[]) => [...menuWatchers.current].map((w) => w({ menu: items, path, picked: true })).some((taken) => taken === true);
  useEffect(() => {
    for (const w of menuWatchers.current) w(menu ? { menu: menu.items, path: menu.state.path, picked: false } : null);
  }, [menu]);

  /** A key in the open dialog: its next state, and what its OK builds. */
  const wizardKey = useCallback(
    (w: WizardState, key: Key) => {
      const r = wizardKeyPress(w, key);
      // A next step (Num of Lists → the lists) gets its defaults filled in as a dialog opened from the menu does.
      setWizard(r.state && r.state.wizard !== w.wizard && r.state !== w.back ? prepWizard(r.state) : r.state);
      if (r.error) setError(r.error);
      // A pack's dialog (extend.ts) answers the pack with its first button, rather than building a command.
      if (r.button !== undefined) w.wizard.resolve?.({ button: r.button, values: w.values });
      else if (r.done !== undefined && w.wizard.resolve) w.wizard.resolve({ button: 0, values: w.values });
      else if (r.done !== undefined) wizardDone(r.done);
    },
    [prepWizard, wizardDone],
  );

  /** Something open over the page has the keys. */
  const asked = Boolean(confirm || error || warning || sliderPrompt || catalog || palette !== null || menu || wizard || finance || sorter !== null);
  const handleKey = useCallback(
    (key: Key) => {
      keyRef.current = handleKey;
      // While an entry is worked out, only what's open over the page (a program's Request) takes keys; the rest wait.
      if (!passing.current && !asked) {
        if ((key.k === "esc" || key.k === "homeScreen") && (busy.current || waiting.current.size)) return halt();
        if (hold(() => latest.current.handleKey(key))) return;
      }
      // The touchpad's click is Enter everywhere but a dialog's fields and buttons (wizard.tsx).
      const click = key.k === "click";
      if (click) key = { k: "enter" };
      // A program's finished drawing goes at the next key, as the handheld's does.
      if (basicDraw?.done) {
        setBasicDraw(null);
        return;
      }
      if (confirm) {
        if (confirm.buttons) {
          // Enter is the first choice, Esc the last (Cancel); or the choice's first letter.
          const pick =
            key.k === "enter"
              ? confirm.buttons[0]
              : key.k === "esc"
                ? confirm.cancel
                  ? { run: confirm.cancel }
                  : confirm.buttons.at(-1)
                : key.k === "char"
                  ? confirm.buttons.find((b) => b.label[0]!.toLowerCase() === key.c.toLowerCase())
                  : undefined;
          if (pick) {
            setConfirm(null);
            pick.run();
          }
        } else if (key.k === "enter") {
          setConfirm(null);
          confirm.ok();
        } else if (key.k === "esc") setConfirm(null);
        return;
      }
      if (error) {
        if (key.k === "enter" || key.k === "esc") setError(null);
        return;
      }
      if (warning) {
        if (key.k === "enter" || key.k === "esc") setWarning(null);
        return;
      }
      if (sliderPrompt) {
        const { names, on, focus } = sliderPrompt;
        if (key.k === "enter") createSliders(names.filter((_, i) => on[i]));
        if (key.k === "enter" || key.k === "esc") setSliderPrompt(null);
        else if (key.k === "down" || key.k === "tab" || key.k === "up") {
          const by = key.k === "up" ? names.length - 1 : 1;
          setSliderPrompt({ ...sliderPrompt, focus: (focus + by) % names.length });
        } else if ((key.k === "char" && key.c === " ") || key.k === "left" || key.k === "right")
          setSliderPrompt({ ...sliderPrompt, on: on.map((v, i) => (i === focus ? !v : v)) });
        return;
      }
      // The catalog, the palette and the keypad's panels can open over a
      // dialog (they're mouse-opened), so they take keys before it does.
      if (catalog) {
        catalogResult(catalogKeyPress(catalog, key));
        return;
      }
      if (palette !== null) {
        const r = paletteKeyPress(palette, key);
        setPalette(r.index);
        if (r.insert) pageKey({ k: "template", id: r.insert });
        if (r.wizard) setWizard(openWizard(r.wizard));
        return;
      }
      if (menu) {
        const r = menuKeyPress(menu.items, menu.state, key);
        setMenu(r.state ? { items: menu.items, state: r.state } : null);
        // Leaving New's add-page menu without choosing goes back home.
        if (!r.state && !r.action) fillTarget.current = null;
        if (!r.state && !r.action && creatingNew.current) {
          creatingNew.current = false;
          setView(backTo.current);
        }
        if (r.action && r.path && menuPicked(menu.items, r.path)) return;
        runAction(r.action);
        return;
      }
      if (wizard) {
        wizardKey(wizard, click ? { k: "click" } : key);
        return;
      }
      if (finance) {
        const r = financeKeyPress(finance, key);
        setFinance(r.state);
        if (r.define) storeFinance(r.define);
        if (r.error) setError(r.error);
        return;
      }
      if (sorter !== null) {
        sorterKey(key);
        return;
      }
      if (splitting) {
        if (key.k === "left" || key.k === "up") setDoc((d) => moveSplit(d, -0.05));
        else if (key.k === "right" || key.k === "down") setDoc((d) => moveSplit(d, 0.05));
        else if (key.k === "char" && (key.c === "+" || key.c === "-" || key.c === "−"))
          // + and − step through the layouts with room for the page's apps, as the handheld's tip says.
          setDoc((d) => {
            const g = groupIndex(d, d.pages[d.active]?.id ?? -1);
            if (g < 0) return d;
            const now = d.groups![g]!;
            const apps = now.slots.filter((x) => x !== null).length;
            const fits = [2, 3, 4, 5, 6, 7, 8].filter((l) => (LAYOUTS[l]?.regions ?? 0) >= apps);
            const at = fits.indexOf(now.layout);
            const next = fits[(at + (key.c === "+" ? 1 : fits.length - 1)) % fits.length];
            return next === undefined ? d : selectLayout(d, next);
          });
        else if (key.k === "enter" || key.k === "esc") setSplitting(false);
        return;
      }
      if (key.k === "switchApp") {
        // A Graphs page with its table split beside it: Ctrl+Tab moves the keys between graph and table, as on the handheld.
        if (page?.kind === "graphs" && page.table && page.view !== "3d") {
          setGraphs((g) => ({ ...g, tableFocus: !g.tableFocus }));
          return;
        }
        focusRegion(1);
        return;
      }
      // The handheld's own keys, wherever you are.
      if (key.k === "homeScreen") {
        void writeNow();
        setView((v) => (v === "home" ? "doc" : "home"));
        return;
      }
      if (key.k === "scratchpad") {
        void openScratchpad("calculator");
        return;
      }
      if (key.k === "save") {
        void saveDocument();
        return;
      }
      if (view === "new") {
        setView(backTo.current);
        return;
      }
      if (view === "home") {
        if (key.k === "menu") showMenu(SETTINGS_MENU);
        else if (key.k === "esc") void openCurrent();
        // ctrl doc (+page) on Home starts a new document and asks for its first page, as the handheld does.
        else if (key.k === "insertPage") homeAction("fileNew");
        else {
          const r = homeKeyPress(homeSel, key, recent.length > 0, !isScratch || Boolean(pref<Cached | null>("current", null)));
          setHomeSel(r.sel);
          homeAction(r.act);
        }
        return;
      }
      if (view === "browse") {
        if (key.k === "menu") showMenu(withIcons(browseMenu(browseState()), ICON_PLANS.browse));
        else if (key.k === "ctxmenu") showMenu(browseContextMenu(browseState()));
        else if (key.k === "esc") setView("home");
        else {
          const r = browseKeyPress(browse, rows, key);
          setBrowse(r.state);
          if (r.effect && "open" in r.effect && r.effect.open) openRow(r.effect.open);
          if (r.effect && "delete" in r.effect && r.effect.delete) askDelete(r.effect.delete);
        }
        return;
      }
      // A function table's picker takes every key until it's closed, menus too, as on the handheld.
      const openTable = page?.kind === "lists" ? page.table : page?.kind === "graphs" && page.tableFocus ? page.tableState : undefined;
      if (openTable?.pick !== undefined && !["up", "down", "enter", "click", "esc"].includes(key.k)) return;
      if (key.k === "ctxmenu") {
        // ctrl menu: the context menu, where a page has one built; elsewhere the page's menu, as before.
        if (page?.kind === "lists" && page.table) {
          // The function table's ctrl menu follows the cell under the cursor; on a formula there's none.
          const m = tableContextMenu(page.table, tableFnsOf(page));
          if (m) showMenu(m);
          return;
        }
        if (page?.kind === "graphs" && page.table && page.tableFocus && page.view !== "3d") {
          const m = tableContextMenu(page.tableState ?? fnt.openTable(pageTableFns(page).map((f) => f.label), []), tableFnsOf(page));
          if (m) showMenu(m);
          return;
        }
        if (page?.kind === "lists") {
          showMenu(listsContextMenu(page, listsInfo(page)));
          return;
        }
        if (page?.kind === "geometry") {
          // For what's under the pointer, as on the handheld: an object (or a label's object) there becomes the
          // selection, so the menu's items act on it, unless it's one of several selected.
          const under = geoPointer.current;
          const id = under && "obj" in under ? under.obj : under && "label" in under ? under.label : null;
          geoLabelPlace.current = under && "obj" in under ? under.hang : undefined;
          const p = id && !(page.multi && page.multi.length > 1 && page.multi.includes(id)) ? { ...page, sel: id, multi: undefined } : page;
          if (p !== page) setGeo((g) => ({ ...g, sel: id, multi: undefined }));
          showMenu(geometryContextMenu(p, recentUsed.current.geometry ?? [], userVars, under));
          return;
        }
        if (page?.kind === "notes") {
          const here = notesApi.current?.context() ?? { inBox: false, selection: false, warning: false, inactive: false, error: false, selected: "" };
          showMenu(notesContextMenu({ ...here, variables: userVars, clip: clipUsed.current }));
          return;
        }
        if (page?.kind === "datastats") {
          showMenu(dataContextMenu(page, dataInfo.current, COLOUR_PALETTE, !page.x && !page.y && listNames().length === 0, dataPointer.current));
          return;
        }
        if (page?.kind === "calculator") {
          const entry = page.history[page.sel?.entry ?? -1];
          const edit = page.edit;
          showMenu(
            calculatorContextMenu({
              entry: page.sel === null,
              selection: edit.anchor !== undefined && edit.anchor !== edit.cursor.index,
              warning: Boolean(entry?.warning),
              variables: userVars,
              history: page.history.length > 0,
              clip: clipUsed.current,
              // Math Actions on what the menu is on: the entry line, or the selected history entry's input or answer.
              math: mathMenu(page.sel === null ? rowToLinear(edit.row) : (page.sel.part === "output" ? entry?.outputText : entry?.inputText) ?? ""),
            }),
          );
          return;
        }
        if (page?.kind === "graphs" && page.view === "3d") {
          showMenu(graph3dContextMenu(page, recentUsed.current.graphs ?? [], COLOUR_PALETTE));
          return;
        }
        // What's drawn on the graph: the object under the pointer, which becomes the selection as on a Geometry page, or the selected one.
        const onGraph = page?.kind === "graphs" && page.view !== "3d" && page.geo ? page.geo : undefined;
        const underGeo = onGraph?.objects.length ? geoPointer.current : undefined;
        const drawn = (underGeo && "obj" in underGeo ? underGeo.obj : underGeo && "label" in underGeo ? underGeo.label : null) ?? onGraph?.sel;
        geoLabelPlace.current = underGeo && "obj" in underGeo ? underGeo.hang : undefined;
        if (page?.kind === "graphs" && onGraph && drawn && onGraph.objects.some((o) => o.id === drawn)) {
          // A point, line or shape: its own menu, as on a Geometry page (with axes unless the view is Plane Geometry).
          const kind = onGraph.objects.find((o) => o.id === drawn)!.kind;
          if (onGraph.sel !== drawn) setGraphGeo((g) => ({ ...g, sel: drawn }));
          showMenu(graphsObjectContextMenu(onGraphsPage(geometryContextMenu({ ...geoOfGraph(page), sel: drawn, axes: page.view !== "plane" }, recentUsed.current.graphs ?? [], userVars)), kind));
          return;
        }
        if (page?.kind === "graphs" && page.view !== "3d" && !page.geo?.sel) {
          // The menu follows the pointer (checked on a real CX II CAS); with no pointer on the page (the
          // keyboard alone), it's for the graph last clicked.
          const t = menuFor(page, graphHover.current ?? (page.pick !== undefined ? { kind: "fn", n: page.pick } : PAGE));
          graphCtx.current = t;
          if (t.kind === "fn" && page.pick !== t.n) setGraphs((g) => ({ ...g, pick: t.n }));
          const rel = t.kind === "rel" ? page.relations?.find((r) => r.n === t.n) : undefined;
          const state = {
            axes: page.axes,
            entryLine: page.editing !== null,
            grid: page.grid,
            table: page.table,
            view: page.view,
            pinAll: page.pinAll,
            traced: Boolean(page.geoTrace),
            selection: Boolean(page.picked?.length || page.selected),
            image: Boolean(page.image),
            // A second-degree relation may be a conic; a line isn't, and its Analyze Conics is greyed.
            conic: Boolean(rel && /[xy]\s*\^\s*\(?\s*2|x\s*\*?\s*y\b/.test(rel.text)),
          };
          showMenu(graphsPointerMenu(page, t, state, recentUsed.current.graphs ?? [], COLOUR_PALETTE));
          return;
        }
      }
      if (key.k === "menu" || key.k === "ctxmenu") {
        showMenu(pageMenu());
        return;
      }
      if (key.k === "doc") {
        const g = page ? groupIndex(doc, page.id) : -1;
        const stacks = page ? undo.current.get(page.id) : undefined;
        const all = units(doc);
        const at = unitOf(doc, doc.active);
        // Edit's Cut, Copy, Paste and Color follow what's selected and what's been copied (checked on a real
        // CX II CAS): Paste only where text can go, Color the page's own while something there can be coloured.
        const clip = clipUsed.current || listsClip.current !== null;
        const named = (m: Menu, label: string) => m.find((it) => it.label === label);
        let edit: Partial<DocMenuState> = { cut: false, copy: false, paste: false };
        if (page?.kind === "calculator") {
          // A history item can only be copied, and nothing is pasted into it.
          const sel = Boolean(selection(page.edit));
          edit = page.sel ? { cut: false, copy: true, paste: false } : { cut: sel, copy: sel, paste: clip };
        } else if (page?.kind === "graphs") {
          const typing = page.editing !== null;
          const sel = typing && Boolean(selection(page.edit));
          const ctx =
            page.view === "3d"
              ? []
              : page.geo?.sel
                ? geometryContextMenu({ ...geoOfGraph(page), axes: page.view !== "plane" }, [], [])
                : graphsContextMenu({ axes: page.axes, entryLine: typing, grid: page.grid, table: page.table, view: page.view, pick: page.pick, pinAll: page.pinAll, traced: Boolean(page.geoTrace) }, [], COLOUR_PALETTE);
          edit = { cut: sel, copy: sel, paste: typing && clip, color: colorFrom(ctx) };
        } else if (page?.kind === "lists" && !page.table) {
          // Cut and Copy are the spreadsheet's own and always there, even on an empty cell, name or formula
          // (unlike its ctrl menu); so is Paste (listsContextMenu says why). Color only on the cells.
          const ctx = listsContextMenu(page, listsInfo(page));
          const cells = page.pick !== undefined || page.sel.row >= 2;
          edit = {
            cut: menuApp("Cut", "listsCut"),
            copy: menuApp("Copy", "listsCopy"),
            paste: named(ctx, "Paste") ?? true,
            color: cells ? colorFrom(ctx) : undefined,
          };
        } else if (page?.kind === "notes") {
          const here = notesApi.current?.context() ?? { inBox: false, selection: false, warning: false, inactive: false };
          edit = { cut: here.selection, copy: here.selection, paste: clip, color: colorFrom(notesContextMenu({ ...here, variables: userVars })) };
        } else if (page?.kind === "geometry") edit.color = colorFrom(geometryContextMenu(page, [], []));
        else if (page?.kind === "datastats") edit.color = colorFrom(dataContextMenu(page, dataInfo.current, COLOUR_PALETTE, !page.x && !page.y && listNames().length === 0));
        else if (page?.kind === "program") {
          const box = prgEditor.current;
          const sel = Boolean(box && box.selectionStart !== box.selectionEnd);
          edit = { cut: sel, copy: sel, paste: clip };
        } else if (page) edit = {};
        showMenu(withIcons(docMenu({ redo: Boolean(stacks?.future.length), layout: g < 0 ? 1 : (doc.groups![g]!.layout), prev: at > 0, next: at < all.length - 1, group: page !== undefined && all[at + 1] !== undefined && problemOf(doc.pages[all[at + 1]!.pages[0]!]!) === problemOf(page), apps: g < 0 ? 1 : doc.groups![g]!.slots.filter((x) => x !== null).length, ...edit }), ICON_PLANS.doc));
        return;
      }
      if (key.k === "capture") {
        // ctrl . (capture), from any page: each Manual Data Capture column in the problem takes its variable's value now.
        void followLists(true);
        return;
      }
      if (key.k === "vars" && page?.kind === "lists" && !page.edit && !page.table) {
        // var on a spreadsheet's cell, name or formula row: Store Var, Unlink and Link To:, as on the handheld.
        showMenu(listsVarMenu(page, listsInfo(page)));
        return;
      }
      if (key.k === "vars") {
        // var: the problem's variables, to type one where the cursor is (or give Calculate its value).
        const end = begin();
        void (engineReady ? readKinds() : Promise.resolve())
          .catch(() => undefined)
          .then(() => showMenu(variablesMenu(userVars, varKinds.current, page?.kind)))
          .finally(end);
        return;
      }
      if (key.k === "insertPage") {
        creatingNew.current = false;
        showMenu(ADD_PAGE);
        return;
      }
      if (key.k === "prevPage" || key.k === "nextPage") {
        // By page tab: a page laid out with several apps is one step.
        setDoc((d) => {
          const all = units(d);
          const u = Math.max(0, Math.min(all.length - 1, unitOf(d, d.active) + (key.k === "prevPage" ? -1 : 1)));
          return all[u]!.pages.includes(d.active) ? d : { ...d, active: all[u]!.pages[0]! };
        });
        return;
      }
      // Esc steps back: it cancels what's open on the page first, then leaves the document.
      if (key.k === "esc" && !pageTakesEsc(page, py) && !(page?.kind === "notes" && notesApi.current?.panelOpen())) {
        leaveDocument();
        return;
      }
      pageKey(key);
    },
    [
      basicDraw,
      wizardKey,
      listsInfo,
      followLists,
      userVars,
      defined,
      sorter,
      splitting,
      leaveDocument,
      py,
      confirm,
      view,
      homeSel,
      recent,
      browse,
      rows,
      homeAction,
      isScratch,
      openCurrent,
      openFile,
      openScratchpad,
      writeNow,
      saveDocument,
      error,
      warning,
      sliderPrompt,
      createSliders,
      wizard,
      finance,
      catalog,
      catalogResult,
      palette,
      menu,
      page,
      pageKey,
      pageMenu,
      runAction,
      wizardDone,
      engineReady,
      readKinds,
    ],
  );

  // Several keys from one keypad press: fold them over the current state so
  // none is lost (each handleKey call would start from the same render).
  const handleKeys = useCallback(
    (keys: Key[]) => {
      if (!asked && hold(() => latest.current.handleKeys(keys))) return;
      if (menu || catalog || palette !== null) keys.forEach(handleKey);
      else if (finance) {
        let f: FinanceState | null = finance;
        for (const k of keys) if (f) f = financeKeyPress(f, k).state;
        setFinance(f);
      } else if (wizard) {
        let w: WizardState | null = wizard;
        for (const k of keys) if (w) w = wizardKeyPress(w, k).state;
        setWizard(w);
      } else if (!error && !menu && !catalog && palette === null && page?.kind === "calculator") {
        typing.current = false;
        let p = page;
        for (const k of keys) p = calcKey(p, k).page;
        setCalc(() => p);
      } else if (!error && !menu && !catalog && palette === null && page?.kind === "graphs") {
        typing.current = false;
        let p = page;
        for (const k of keys) p = graphKey(p, k, takenFns).page;
        setGraphs(() => p);
      } else if (!error && view === "doc" && page?.kind === "lists") {
        let p = page;
        for (const k of keys) p = sheet.listsKey(p, k).page;
        setLists(() => p);
      } else keys.forEach(handleKey);
    },
    [finance, wizard, error, menu, catalog, palette, page, setCalc, setGraphs, setLists, handleKey, takenFns, view],
  );

  const onKeyDown = (e: KeyboardEvent) => {
    // The Python editor is a real text box: it types, selects, copies and undoes
    // natively. Only the handheld's shortcuts (and Tab, as four spaces) come here.
    // Notes is a real editable page too: it types, formats (Ctrl+B, Ctrl+U) and undoes natively.
    if ((e.target as HTMLElement).closest?.("[data-notes-editor]")) {
      const ctrl = e.ctrlKey || e.metaKey;
      const ours = ctrl ? ["m", "k", "i", "h", "s", "arrowleft", "arrowright"].includes(e.key.toLowerCase()) : ["Escape", "ContextMenu", "F10"].includes(e.key);
      if (!ours) return;
    }
    // The Program Editor is a real text box too; its own shortcuts (Ctrl+B store, Ctrl+R run, Ctrl+T comment,
    // Ctrl+F find, Shift+Ctrl+H replace, Ctrl+G go to line) run its menu's items, as the handheld lists them.
    if ((e.target as HTMLElement).dataset.prgEditor !== undefined) {
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const shortcut = ctrl ? (e.shiftKey ? { h: "prgReplace" } : ({ b: "prgStore", r: "prgRun", t: "prgComment", f: "prgFind", g: "prgGoto" } as Record<string, string>))[k] : undefined;
      if (shortcut) {
        e.preventDefault();
        runAction({ kind: "app", id: shortcut });
        return;
      }
      const ours = ctrl ? ["m", "k", "i", "h", "s", "arrowleft", "arrowright"].includes(k) : ["Escape", "ContextMenu", "F10", "Tab"].includes(e.key);
      if (!ours) return;
    }
    if ((e.target as HTMLElement).dataset.pyEditor !== undefined) {
      const ctrl = e.ctrlKey || e.metaKey;
      // Enter too, so a new line keeps its indent (and indents after a colon), as the handheld's editor does.
      const ours = ctrl
        ? ["r", "m", "k", "i", "h", "s", "arrowleft", "arrowright"].includes(e.key.toLowerCase())
        : ["Escape", "ContextMenu", "F10", "Tab", "Enter"].includes(e.key);
      if (!ours) return;
    }
    // Ctrl+V reaches onPaste below; let the browser deliver it.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") return;
    // A pack's key combination (extend.ts: only ones the handheld and Axiom leave free), while no dialog or menu is open.
    const combo = comboOf(e);
    const packKey = combo ? ext.keyed(combo, view === "doc" ? page?.kind : null) : undefined;
    if (packKey && !error && !warning && !sliderPrompt && !wizard && !finance && !catalog && palette === null && !menu) {
      e.preventDefault();
      if (!hold(packKey.run)) packKey.run();
      return;
    }
    const key = keyFromEvent(e);
    if (!key) return;
    e.preventDefault();
    // A key held down adds nothing to what's waiting: Enter would run the last entry again and again.
    if (e.repeat && (busy.current || waiting.current.size)) return;
    tapped([key]);
    typedKey(key);
  };
  /** A key from the keyboard, with what Ctrl+C, Ctrl+X and Ctrl+Z do here. */
  function typedKey(key: Key) {
    if (["copy", "cut", "undo", "redo"].includes(key.k) && hold(() => latest.current.typedKey(key))) return;
    // Ctrl+C and Ctrl+X on a spreadsheet's cells (a block, a picked row or column, or one cell) do what its Copy and Cut do.
    const onCells = page?.kind === "lists" && !page.edit && !page.table && !error && !warning && !wizard && !menu && palette === null;
    if ((key.k === "copy" || key.k === "cut") && onCells) {
      runAction({ kind: "app", id: key.k === "copy" ? "listsCopy" : "listsCut" });
      return;
    }
    if (key.k === "copy") {
      copySelection();
      return;
    }
    if (key.k === "undo" || key.k === "redo") {
      if (!error && !warning && !sliderPrompt && !wizard && !finance && !catalog && palette === null && !menu)
        stepUndo(key.k === "undo");
      return;
    }
    if (key.k === "cut") {
      // Ctrl+X: copy the selected part of the entry line, then remove it. History can't be cut, only copied.
      if (page?.kind === "calculator" && page.sel) copySelection();
      else if ((page?.kind === "calculator" || page?.kind === "graphs" || page?.kind === "lists") && page.edit && selection(page.edit)) {
        copySelection();
        handleKey({ k: "delete" });
      }
      return;
    }
    handleKey(key);
  }

  /**
   * Ctrl+C on a selected history item copies its text, as on the handheld;
   * with part of the entry line selected it copies that.
   */
  const copySelection = () => {
    clipUsed.current = true;
    if ((page?.kind === "calculator" || page?.kind === "graphs" || page?.kind === "lists") && !(page.kind === "calculator" && page.sel) && page.edit && selection(page.edit)) {
      void navigator.clipboard?.writeText(selectionText(page.edit)).catch(() => undefined);
      return;
    }
    if (page?.kind !== "calculator" || !page.sel) return;
    // Part of a history line selected with the caret: just that part.
    const caret = page.sel.caret;
    if (caret && selection(caret)) {
      void navigator.clipboard?.writeText(selectionText(caret)).catch(() => undefined);
      return;
    }
    const h = page.history[page.sel.entry];
    if (!h) return;
    const text = page.sel.part === "input" ? h.inputText : h.outputText;
    void navigator.clipboard?.writeText(text).catch(() => undefined);
  };

  /**
   * Edit → Copy as LaTeX / MathML: the selected part of the entry line or of a
   * history item, else the selected history item, else the whole entry line,
   * laid out as the screen shows it.
   */
  const copyAs = (format: "latex" | "mathml") => {
    let row: Row | null = null;
    if (page?.kind === "calculator" && page.sel) {
      const h = page.history[page.sel.entry];
      const caret = page.sel.caret;
      if (caret && selection(caret)) row = selectedNodes(caret);
      else if (h) row = page.sel.part === "input" ? h.input : h.output;
    } else if (page?.kind === "calculator" || page?.kind === "graphs") {
      row = selection(page.edit) ? selectedNodes(page.edit) : page.edit.row;
    }
    if (!row?.length) {
      toast("Select an entry first: ▲ picks the last answer.");
      return;
    }
    const text = format === "latex" ? rowToLatex(row) : rowToMathML(row);
    void navigator.clipboard
      ?.writeText(text)
      .then(() => toast.success(format === "latex" ? "Copied as LaTeX" : "Copied as MathML"))
      .catch(() => setError("Error: The browser didn't allow writing to the clipboard."));
  };

  /** The Program Editor's selected text, if any, for Edit ▸ Cut and Copy. */
  const programSelection = () => {
    const box = prgEditor.current;
    return box && box.selectionStart !== box.selectionEnd ? box.value.slice(box.selectionStart, box.selectionEnd) : "";
  };
  editOps.current = {
    copy: () => {
      if (page?.kind === "notes") {
        clipUsed.current = true;
        notesApi.current?.clip("copy");
      } else if (page?.kind === "program") {
        const text = programSelection();
        if (!text) return;
        clipUsed.current = true;
        void navigator.clipboard?.writeText(text).catch(() => undefined);
      } else copySelection();
    },
    cut: () => {
      if (page?.kind === "notes") {
        clipUsed.current = true;
        notesApi.current?.clip("cut");
      } else if (page?.kind === "program") {
        const text = programSelection();
        if (!text) return;
        clipUsed.current = true;
        void navigator.clipboard?.writeText(text).catch(() => undefined);
        handleKey({ k: "delete" });
      } else if (page?.kind === "calculator" && page.sel) copySelection();
      else if ((page?.kind === "calculator" || page?.kind === "graphs" || page?.kind === "lists") && page.edit && selection(page.edit)) {
        copySelection();
        handleKey({ k: "delete" });
      }
    },
  };

  /** Another region's app on a page laid out with several: drawn as it stands, taking no keys. */
  const renderOther = (p: Page): ReactNode => {
    const none = () => undefined;
    const ready = engineReady;
    switch (p.kind) {
      case "calculator":
        return <CalculatorApp page={p} onPick={none} onCaret={none} onWarning={none} onCursor={none} onSelect={none} />;
      case "graphs":
        return (
          <>
          <GraphsApp
            page={{ ...graphShown(conditionedGraph(withDigits(p, settings))), editing: null, tool: null }}
            frame={planeFrame(p)}
            giac={engine.current?.giacIn(graphAngleOf(p, settings.angle)) ?? null}
            tableGiac={engine.current?.giacIn(settings.angle) ?? null}
            ready={ready}
            onSamples={none}
            onWindow={none}
            onToolX={none}
            onConfirm={none}
            onToolFn={none}
            onEditFn={none}
            onEditRel={none}
            onEditPar={none}
            onDESettings={none}
            onSlider={none}
            onSliderTyped={none}
            onSliderAction={none}
            onSliderPlace={none}
            onCursor={none}
            onSelect={none}
          />
          {p.view !== "3d" && !p.table && p.geo?.objects.length ? (
            <GeometryApp
              page={{ ...geoOfGraph(withDigits(p, settings)), tool: null, sel: null }}
              angle={settings.angle}
              env={{ ...geoEnv, ...Object.fromEntries((p.sliders ?? []).map((sl) => [sl.name, sl.value])) }}
              overlay={{ ...graphSurfaces(p), idle: true, onZoom: none, onView: none }}
              onChange={none}
              onError={none}
              onAsk={none}
            />
          ) : null}
          </>
        );
      case "lists":
        return <ListsApp page={p} onSelect={none} />;
      case "notes":
        return <NotesApp page={p} apiRef={otherNotes} onChange={none} evaluate={notesEvaluate} />;
      case "datastats":
        return <DataStatsApp page={p} giac={engine.current?.giac ?? null} ready={ready} defined={defined} toGiac={(text) => translate(parse(text), settings).giac} onAxis={none} onPage={none} onWindow={none} />;
      case "geometry":
        return <GeometryApp page={withDigits(p, settings)} onChange={none} onError={none} onAsk={none} />;
      case "python":
        return <PythonEditor page={p} onChange={none} editorRef={none} />;
      case "pyshell":
        return <PythonShell page={p} prompt={null} status={py.status} />;
      case "program":
        return <ProgramEditor page={p} onChange={none} editorRef={none} />;
      default:
        return <UnsupportedApp page={p} />;
    }
  };

  const onPaste = (e: ClipboardEvent) => {
    if ((e.target as HTMLElement).dataset.pyEditor !== undefined || (e.target as HTMLElement).dataset.prgEditor !== undefined || (e.target as HTMLElement).closest?.("[data-notes-editor]")) return;
    const raw = e.clipboardData.getData("text");
    const text = pasted(raw);
    if (!text) return;
    e.preventDefault();
    // Lines or tabs are kept as cells for Lists & Spreadsheet; everywhere else they're one line of text.
    const grid = sheet.clipboardGrid(raw)?.map((row) => row.map(pasted));
    if (!wizard && hold(() => latest.current.paste(text, grid))) return;
    paste(text, grid);
  };
  function paste(text: string, grid: string[][] | undefined) {
    if (wizard) handleKey({ k: "text", text });
    else handleKey(grid ? { k: "paste", text, grid } : { k: "paste", text });
  }

  const pickMenu = (path: number[]) => {
    if (!menu) return;
    tapped(clickAsKeys(menu.items, menu.state, path));
    let items: MenuItem[] = menu.items;
    let item: MenuItem | undefined;
    for (const i of path) {
      item = items[i];
      items = item?.items ?? [];
    }
    if (item?.items) setMenu({ items: menu.items, state: { path: [...path, 0] } });
    else if (item?.action) {
      setMenu(null);
      if (!menuPicked(menu.items, path)) runAction(item.action);
    }
  };

  // Menus, dialogs, errors, page changes and graph tools, read out as they change.
  useEffect(() => {
    if (menu) say(menuSaid(menu.items, menu.state));
  }, [menu, say]);
  useEffect(() => {
    if (wizard) say(wizardSaid(wizard));
  }, [wizard?.focus, wizard?.wizard, wizard?.list?.sel, Boolean(wizard?.list), say]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (error) {
      say(error);
      hap("error");
    }
  }, [error, say, hap]);
  useEffect(() => {
    if (warning) say(`Warning. ${warning.filter(Boolean).join(" ")}`);
  }, [warning, say]);
  useEffect(() => {
    if (catalog) say(catalogSaid(catalog));
  }, [catalog, say]);
  useEffect(() => {
    if (finance?.list) say(`PmtAt list, ${PMT_AT[finance.list.sel]}, ${finance.list.sel + 1} of ${PMT_AT.length}`);
    else if (finance) say(`Finance Solver. ${FINANCE_NAMES[finance.focus]} ${finance.values[finance.focus]}`);
  }, [finance, say]);
  useEffect(() => {
    const c = palette !== null ? PALETTE[palette] : undefined;
    if (c) say(`${c.label}${c.id || c.wizard ? "" : ", not available"}`);
  }, [palette, say]);
  const seenPage = useRef(false);
  useEffect(() => {
    const p = doc.pages[doc.active];
    if (seenPage.current && p) say(pageSaid(p, pageLabel(doc, doc.active)));
    seenPage.current = true;
  }, [doc.active, doc.pages.length, say]); // eslint-disable-line react-hooks/exhaustive-deps
  const sel = page?.kind === "calculator" ? page.sel : null;
  useEffect(() => {
    if (!sel || page?.kind !== "calculator") return;
    const h = page.history[sel.entry];
    if (h)
      say(
        `${sel.part === "input" ? "Entry" : "Result"} ${sel.entry + 1}: ${sel.part === "input" ? h.inputText : (h.error ?? h.outputText)}${h.warning ? `. Warning: ${h.warning[0]}` : ""}`,
      );
  }, [sel?.entry, sel?.part, say]); // eslint-disable-line react-hooks/exhaustive-deps
  const tool = page?.kind === "graphs" ? page.tool : null;
  useEffect(() => {
    if (tool) say(toolSaid(tool));
  }, [tool, say]);

  const upload = useCallback(
    async (list: File[]) => {
      if (!list.length) return;
      if (PTT) {
        toast.error(NO_FILES);
        return;
      }
      const folder = view === "browse" ? targetFolder(rows, browse.sel) : files.ROOT;
      try {
        const { added: n, refused } = await addFiles(folder, list);
        const [first, ...more] = refused;
        const unread = first && `“${first}”${more.length ? ` and ${more.length} more` : ""} couldn't be read`;
        if (unread && !n) {
          toast.error(`Couldn't add ${more.length ? "those files" : "that file"}: ${unread}`);
          return;
        }
        await refreshFiles();
        setBrowse((b) => ({ ...b, open: [...new Set([...b.open, folder])] }));
        setView("browse");
        const done = `Added ${n} file${n === 1 ? "" : "s"} to ${files.nameOf(folder)}`;
        if (unread) toast(`${done}. ${unread}.`);
        else toast.success(done);
      } catch (err) {
        toast.error(`Couldn't add those files: ${(err as Error).message}`);
      }
    },
    [view, rows, browse.sel, refreshFiles],
  );
  // Files dropped anywhere on the page go into My Documents.
  useEffect(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      void uploadRef.current(Array.from(e.dataTransfer?.files ?? []));
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, []);
  const uploadRef = useRef(upload);
  uploadRef.current = upload;

  // The installed app opening files from the computer (the manifest's
  // file_handlers: double-click a .tns, or Open with). One document goes into
  // My Documents and opens; several, or a zip, are added as an upload is.
  const launch = useCallback(
    async (list: File[], handle?: FileSystemFileHandle) => {
      if (PTT) {
        toast.error(NO_FILES);
        return;
      }
      const f = list[0];
      // A shared .axiom document opens as a copy, under a free name, as a share link does.
      if (list.length === 1 && f && /\.axiom$/i.test(f.name)) {
        const rec = record(files.join(files.ROOT, f.name), new Uint8Array(await f.arrayBuffer()));
        const path = files.join(files.ROOT, await files.freeName(files.ROOT, files.nameOf(rec.path)));
        await files.put({ ...rec, path });
        await refreshFiles();
        return openFile(path);
      }
      if (list.length !== 1 || !f || !/\.(tns|py)$/i.test(f.name)) return upload(list);
      const bytes = new Uint8Array(await f.arrayBuffer());
      let path = files.join(files.ROOT, f.name);
      const there = await files.getFile(path);
      const same = there?.bytes?.length === bytes.length && there.bytes.every((b, i) => b === bytes[i]);
      // The same file again opens the copy here, with the changes made since.
      // A different file by that name gets a new name rather than replace it.
      if (!same) {
        if (there) path = files.join(files.ROOT, await files.freeName(files.ROOT, f.name));
        await addFiles(files.ROOT, [new File([bytes], files.nameOf(path))]);
        await refreshFiles();
      }
      // Save writes back to the computer's file too (saveToComputer).
      if (handle) await files.patch(path, { handle });
      await openFile(path);
    },
    [upload, refreshFiles, openFile],
  );
  const launchRef = useRef(launch);
  launchRef.current = launch;
  useEffect(() => {
    // Chromium only, and only in the installed app; elsewhere there's no launchQueue.
    const queue = (window as { launchQueue?: { setConsumer(fn: (p: { files: readonly FileSystemHandle[] }) => void): void } }).launchQueue;
    queue?.setConsumer(({ files: handles }) => {
      if (!handles.length) return;
      const fileHandles = handles.filter((h): h is FileSystemFileHandle => h.kind === "file");
      void Promise.all(fileHandles.map((h) => h.getFile()))
        .then((list) => launchRef.current(list, fileHandles.length === 1 ? fileHandles[0] : undefined))
        .catch((err: Error) => toast.error(`Couldn't open that file: ${err.message}`));
    });
  }, []);
  // Files shared to the installed app from another (Android's share sheet): the service
  // worker keeps them in a cache and opens ?shared=n (public/sw.js, receiveShare). They
  // open as a double-clicked file does, once the Scratchpad has loaded.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has("shared") || !("caches" in window)) return;
    let live = true;
    const go = async () => {
      if (!live) return;
      history.replaceState(null, "", location.pathname + location.hash);
      const inbox = await caches.open("share-inbox");
      const list: File[] = [];
      for (const req of await inbox.keys()) {
        const res = await inbox.match(req);
        if (res) list.push(new File([await res.blob()], decodeURIComponent(res.headers.get("x-name") ?? "Shared.tns")));
        await inbox.delete(req);
      }
      if (list.length) await launchRef.current(list);
      else toast.error("The shared file didn't arrive. Try sharing it again.");
    };
    const run = () => void go().catch((err: Error) => toast.error(`Couldn't open the shared file: ${err.message}`));
    startupReady.current.then(run, run);
    return () => {
      live = false;
    };
  }, []);

  /** A click with a bound (or dy/dx's point) being set: put where it landed, then confirmed as Enter does. */
  const confirmTool = (x: number) => {
    if (hold(() => latest.current.confirmTool(x))) return;
    if (page?.kind !== "graphs" || (page.tool?.kind !== "bounds" && page.tool?.kind !== "dydx")) return;
    const { page: next, effect } = graphKey({ ...page, tool: { ...page.tool, x } }, { k: "enter" });
    setGraphs(() => next);
    if (effect) void runGraphEffect(next, effect);
  };

  // The window-wide key listener below reads the newest state through a ref.
  const latest = useRef({ doc, page, runAction, handleKey, handleKeys, pageKey, typedKey, paste, addPage, setCalc, tapped, confirmTool, error });
  latest.current = { doc, page, runAction, handleKey, handleKeys, pageKey, typedKey, paste, addPage, setCalc, tapped, confirmTool, error };

  // On a computer the calculator takes the keyboard as the page opens, so
  // typing works without a click first. Counted as pointer focus: no ring.
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    // A /cas?how= link opens a card; leave the keyboard with it.
    if (new URLSearchParams(window.location.search).has("how")) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    pointerFocus.current = true;
    root.current?.focus({ preventScroll: true });
  }, []);
  // A character typed with focus on nothing (after a click on the page's
  // margin, say) goes to the calculator too. / is left for "How do I…", and
  // space for scrolling.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.target !== document.body || e.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]') || immersive.current) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === "/" || e.key === " ") return;
      e.preventDefault();
      pointerFocus.current = true;
      root.current?.focus({ preventScroll: true });
      const k: Key = { k: "char", c: e.key };
      latest.current.tapped([k]);
      latest.current.handleKey(k);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The assistant's (and WebMCP agents') hands on the calculator: this render's
  // state and handlers, rebuilt every render so a tool always gets the newest.
  // Add-ons (addons/): the installed ones this session may run, and their code once it's arrived.
  const [addonIds, setAddonIds] = useState(installed);
  const [addonsOpen, setAddonsOpen] = useState(false);
  /** The store opened from a link or a changelog embed: the listing to show. */
  const [addonsAt, setAddonsAt] = useState<string | null>(null);
  /** The add-on a link needs (#L=, #Q=) that isn't installed: the top banner says so. */
  const [linkWanted, setLinkWanted] = useState<string | null>(null);
  /** The banner put away for this link: the store's page is still a click away. */
  const [linkDismissed, setLinkDismissed] = useState<string | null>(null);
  // A link that opens in an add-on (a Lessons lesson, a quiz) in a browser without
  // it: say so in a banner and open that add-on's page in the store by itself, so
  // installing is the only step. The link stays in the address bar, so the add-on
  // takes it the moment it arrives (Lessons' own take()).
  const linkCued = useRef<string | null>(null);
  useEffect(() => {
    const check = () => {
      const a = ADDONS.find((x) => x.link && location.hash.startsWith(x.link));
      const need = a && !PTT && !installed().includes(a.id) ? a.id : null;
      setLinkWanted(need);
      setLinkDismissed(null);
      if (need) {
        setAddonsAt(need);
        setAddonsOpen(true);
        // Its sound once per link, even though StrictMode runs this twice.
        if (linkCued.current !== location.hash) {
          linkCued.current = location.hash;
          cue("open", { emphasis: "subtle" });
        }
      }
    };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, []);
  const addons = useMemo(() => activeAddons(addonIds, PTT), [addonIds]);
  const [modules, setModules] = useState<Record<string, AddonModule>>({});
  const loading = useRef(new Set<string>());
  useEffect(() => {
    for (const a of addons) {
      if (loading.current.has(a.id)) continue;
      loading.current.add(a.id);
      a.load().then(
        (m) => setModules((ms) => ({ ...ms, [a.id]: m })),
        () => {
          loading.current.delete(a.id);
          toast.error(`${a.name} couldn't load. Check your connection.`);
        },
      );
    }
  }, [addons]);
  // Each open add-on: its panel beside the calculator, minimised to a tab ("min", still "panel" to the add-on),
  // or its page (AI mode) over everything, which hides the others' panels while it's up.
  const [surfaces, setSurfaces] = useState<Record<string, "panel" | "page" | "min">>({});
  const pageAddon = Object.keys(surfaces).find((id) => surfaces[id] === "page");
  // How far in from the right edge the panels still in their place there reach (kit/panel.tsx); one dragged away leaves the calculator be.
  // A panel can dock on either side (dragged against the left edge): each side's widest is the room kept there.
  const [docked, setDocked] = useState<Record<string, { px: number; side: "left" | "right" }>>({});
  const dockOn = (side: "left" | "right") =>
    pageAddon ? 0 : Math.max(0, ...Object.keys(docked).map((id) => (surfaces[id] === "panel" && docked[id]!.side === side ? docked[id]!.px : 0)));
  const dock = dockOn("right");
  const dockLeft = dockOn("left");
  // A layout that gives panels a place of its own puts them in a slot (screen/layouts.tsx) rather than windows, with no tabs for put-away ones.
  const slot = slotKind(layout, narrow);
  const tabs = !pageAddon && !slot && Object.values(surfaces).includes("min");
  const immersive = useRef(false);
  immersive.current = Boolean(pageAddon);
  const surfaceFor = (id: string) => (m: Surface | "min") => setSurfaces(({ [id]: _, ...s }) => (m === "off" ? s : { ...s, [id]: m }));
  /** Where a slot's panels go (a pane, the keypad's place, a phone's sheet), once it's drawn. */
  const [slotEl, setSlotEl] = useState<HTMLElement | null>(null);
  /** The add-on in front of a slot: the one last opened or picked. */
  const [front, setFront] = useState<string | null>(null);
  const wasOpen = useRef<Record<string, string>>({});
  useEffect(() => {
    const newly = Object.keys(surfaces).find((id) => surfaces[id] === "panel" && wasOpen.current[id] !== "panel");
    if (newly) setFront(newly);
    wasOpen.current = surfaces;
  }, [surfaces]);
  const slotShown = slot && front && surfaces[front] === "panel" ? front : null;
  /** The add-ons with a panel open or put away, the latest last. */
  const openPanels = Object.keys(surfaces).filter((id) => surfaces[id] !== "page");
  const wideWindow = useMedia("(min-width: 1100px)");
  // How much of the window a layout keeps clear of the calculator on each side, so it centres and sizes itself
  // in what's left: Split's pane; a docked window (Studio, Desk, Island); Dock's window over the dock; Paper's
  // tabs and the page pulled out beside it; Graphite's activity bar and Rail's sidebar, each with its column.
  const SPLIT_PANE = 416;
  const PANE = 360;
  const railWide = useMedia("(min-width: 1280px)");
  const railWidth = railWide ? 240 : 64;
  const shownBeside = slotShown ? 1 : 0;
  const layoutDock =
    narrow
      ? 0
      : layout === "split"
        ? SPLIT_PANE
        : layout === "studio" || layout === "desk" || layout === "island"
          ? wideWindow ? dock : 0
          : layout === "dock"
            ? shownBeside * 412
            : layout === "paper"
              ? 44 + shownBeside * 324
              : 0;
  const layoutLeft =
    narrow
      ? 0
      : layout === "graphite"
        ? 56 + shownBeside * PANE
        : layout === "rail"
          ? railWidth + shownBeside * PANE
          : (layout === "studio" || layout === "desk" || layout === "island") && wideWindow
            ? dockLeft
            : 0;
  const layoutKey = `${layoutLeft}:${layoutDock}`;
  /** Rail on a phone: its sidebar as a drawer from the left. */
  const [drawer, setDrawer] = useState(false);
  /** A layout's add-on icon: open it in front, or put the front one away (a window's closes, as the header's buttons do). */
  const toggleAddon = (id: string) => {
    const a = addons.find((x) => x.id === id);
    if (!a) return;
    if (opensAs(a) !== "panel") return openAddon(id);
    if (!slot) return surfaceFor(id)(surfaces[id] === "panel" ? "off" : "panel");
    if (slotShown === id) return surfaceFor(id)("min");
    surfaceFor(id)("panel");
    setFront(id);
  };
  const addonOpen = (id: string) => (slot ? id in surfaces : surfaces[id] === "panel");
  // A phone's sheet starts under the strip (Split's add-ons under its tabs), measured as the page scrolls. In a
  // window too short for that it comes up over the screen's foot; on a phone on its side, where the strip is at
  // the window's foot, it takes the keypad's side instead, the window's whole height, and the screen stays in view.
  const strip = useRef<HTMLDivElement>(null);
  const phoneTabs = useRef<HTMLDivElement>(null);
  const sideways = useMedia("(orientation: landscape) and (max-height: 499.98px) and (max-width: 1023.98px)");
  const [slotPlace, setSlotPlace] = useState<{ top: number; left?: number; right?: number }>({ top: 0 });
  useLayoutEffect(() => {
    if (!narrow) return;
    const measure = () => {
      const foot = (el: HTMLElement | null) => Math.round(el?.getBoundingClientRect().bottom ?? 0);
      if (layout === "split") setSlotPlace({ top: foot(phoneTabs.current) });
      else if (sideways && screenBox.current) setSlotPlace({ top: 8, left: 8, right: Math.round(document.documentElement.clientWidth - screenBox.current.getBoundingClientRect().left) + 8 });
      else setSlotPlace({ top: Math.min(foot(strip.current) + 4, innerHeight - SHEET_MIN) });
    };
    measure();
    addEventListener("scroll", measure, { passive: true });
    addEventListener("resize", measure);
    return () => {
      removeEventListener("scroll", measure);
      removeEventListener("resize", measure);
    };
  }, [layout, narrow, sideways, slotShown]);
  /** An add-on's panel, or its page when it has no panel. */
  const openAddon = (id: string) => {
    const a = addons.find((x) => x.id === id);
    if (a) surfaceFor(id)(opensAs(a) ?? "panel");
  };
  // The document's actions open the panel of the add-on on screen, else the one that works on documents.
  const showPanel = () => surfaceFor(pageAddon ?? addons.find((a) => a.permissions.some((x) => x.p === "documents"))?.id ?? "")("panel");
  /** The connected handheld's documents (link/handheld-panel.tsx). */
  const [handheldOpen, setHandheldOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** Settings opened at Backup, from a notice or the command palette. */
  const [atBackup, setAtBackup] = useState(false);
  const showBackup = useCallback(() => {
    setAtBackup(true);
    setSettingsOpen(true);
  }, []);
  useBackup({ onShow: showBackup, onDownload: downloadBackup });
  /** What's new: the release to open on, or null while it's closed (screen/changelog-panel.tsx). */
  const [changelog, setChangelog] = useState<{ at: string; single: boolean } | null>(null);
  const announced = useRef(false);
  // It opens by itself once after an update: the version this browser last ran
  // isn't this one. A first visit only records the version. Adding ?whatsnew to
  // the address replays the update at any time, opening the newest release (which
  // on a dev build is the next one, not the version package.json is still on).
  useEffect(() => {
    if (announced.current || status === "loading") return;
    announced.current = true;
    if (PTT) return;
    const seen = pref<string | null>("seenVersion", null);
    const replay = new URLSearchParams(window.location.search).has("whatsnew");
    if (replay) {
      cue("open");
      setChangelog({ at: bundledReleases[0]?.version ?? APP_VERSION, single: false });
    } else if (seen !== null && seen !== __APP_VERSION__) {
      // The update notice is that release alone: no rail of older ones.
      cue("open");
      setChangelog({ at: APP_VERSION, single: true });
    }
    if (!replay) setPref("seenVersion", __APP_VERSION__);
  }, [status]);

  // The command palette (Ctrl+Shift+K, not on the handheld; Ctrl+K is the doc menu):
  // every menu item and Catalog command, found by typing; then where to go, what to
  // insert, how the page looks, Axiom's own actions, and the add-ons. It teaches the
  // menus too: each menu command says where it lives and the keys that reach it.
  const [commandsOpen, setCommandsOpen] = useState(false);
  /** Commands an add-on puts in the palette (addons/api.ts), replaced as its state changes. */
  const [addonCommands, setAddonCommands] = useState<Record<string, AddonCommand[]>>({});
  // One stable register function per add-on: a new one every render would re-run the
  // add-on's effect, set state, render again, and never stop.
  const registrars = useRef(new Map<string, (cmds: AddonCommand[]) => () => void>());
  const commandRegistrar = (id: string) => {
    let register = registrars.current.get(id);
    if (!register) {
      register = (cmds) => {
        setAddonCommands((m) => ({ ...m, [id]: cmds }));
        return () => setAddonCommands(({ [id]: _, ...rest }) => rest);
      };
      registrars.current.set(id, register);
    }
    return register;
  };
  const install = useInstall();
  /** The palette's own settings: aliases, recorded shortcuts and hidden commands. */
  const [palettePrefs, setPalettePrefs] = useState<PalettePrefs>(loadPalettePrefs);
  const savePalettePrefs = (next: PalettePrefs) => {
    setPalettePrefs(next);
    setPref("palettePrefs", next);
  };
  /** A menu command as a palette row, run as the menu item would. */
  const toItem = (c: Command): CommandItem => ({
    id: c.id,
    label: c.label,
    group: c.group,
    description:
      c.syntax ??
      c.summary ?? (
        <>
          {c.path.map((label, i) => (
            <Fragment key={i}>
              {i > 0 && <ChevronRight aria-hidden className="mx-0.5 inline size-3 align-[-2px]" />}
              {label}
            </Fragment>
          ))}
          <span aria-hidden className="mx-2 inline-block size-[3px] rounded-full bg-current align-middle opacity-50" />
          <span className="opacity-60">{c.keys}</span>
        </>
      ),
    keywords: c.words,
    onSelect: () => {
      setMenu(null);
      runAction(c.action);
    },
  });
  const packItem = (c: { id: string; label: string; pack: string; description?: string; action: MenuAction }): CommandItem => ({
    id: c.id,
    label: c.label,
    group: "Packs",
    description: c.description ?? c.pack,
    keywords: [c.pack],
    onSelect: () => {
      setMenu(null);
      runAction(c.action);
    },
  });
  /** The problem's variables, which type the name at the cursor. */
  const variableRows = (): CommandItem[] =>
    userVars.map((name) => ({
      id: `variable:${name}`,
      label: name,
      group: "Insert",
      description: "This problem's variable",
      keywords: ["variable", "insert"],
      onSelect: () => pageKey({ k: "text", text: name }),
    }));
  /** The commands every page has: the templates, the look, Axiom's own actions, the add-ons. */
  const appCommands = useCallback((): CommandItem[] => {
    const items: CommandItem[] = [];
    for (const c of templateCommands()) items.push(toItem(c));
    // How the page looks: the settings the Settings dialog holds, fired straight from here.
    THEME_IDS.forEach((id) =>
      items.push({
        id: `theme:${id}`,
        label: `Theme: ${THEMES[id].name}`,
        group: "Settings",
        description: THEMES[id].blurb,
        keywords: ["theme", "look", "colour", "color"],
        ...(id === theme ? { badge: "Current" } : {}),
        onSelect: () => pickTheme(id),
      }),
    );
    MATH_FONT_IDS.forEach((f) =>
      items.push({
        id: `mathfont:${f}`,
        label: `Maths face: ${f}`,
        group: "Settings",
        description: "The face the screen's maths is drawn in",
        keywords: ["font", "face", "maths"],
        ...(f === setup.mathFont ? { badge: "Current" } : {}),
        onSelect: () => applySetup({ ...setup, mathFont: f }),
      }),
    );
    SETUP_OPTIONS.text.forEach((t) =>
      items.push({
        id: `text:${t}`,
        label: `Text size: ${t}`,
        group: "Settings",
        description: "How large the screen's text is",
        keywords: ["text", "size"],
        ...(t === setup.text ? { badge: "Current" } : {}),
        onSelect: () => applySetup({ ...setup, text: t }),
      }),
    );
    SETUP_OPTIONS.keypad.forEach((k) =>
      items.push({
        id: `keypad:${k}`,
        label: `Keypad: ${k}`,
        group: "Settings",
        description: "The letters on the on-screen keypad",
        keywords: ["keypad", "keyboard"],
        ...(k === setup.keypad ? { badge: "Current" } : {}),
        onSelect: () => applySetup({ ...setup, keypad: k }),
      }),
    );
    items.push({
      id: "setup:sounds",
      label: "Sounds",
      group: "Settings",
      description: "Interaction sounds",
      keywords: ["sound", "audio", "mute"],
      badge: setup.sounds ? "On" : "Off",
      onSelect: () => applySetup({ ...setup, sounds: !setup.sounds }),
    });
    // Axiom's own: the Share panel and My Documents' backup, and the header's buttons.
    // Press-to-Test lets nothing out, as the Share panel is hidden there.
    const shareLink = () => `${location.origin}${location.pathname}${shareFragment(snapshot())}`;
    if (!PTT)
      items.push(
        {
          id: "axiom:share",
          label: "Copy share link",
          group: "Axiom",
          description: "The document, in a link (nothing is uploaded)",
          keywords: ["share", "link", "copy"],
          onSelect: () => {
            const clipboard = navigator.clipboard;
            if (!clipboard) return void toast.error("Couldn't copy the link. Use Share under the screen.");
            void clipboard.writeText(shareLink()).then(
              () => {
                toast.success("Share link copied");
                say("Share link copied");
              },
              () => toast.error("Couldn't copy the link. Use Share under the screen."),
            );
          },
        },
        {
          id: "axiom:axiom-file",
          label: "Download an .axiom file",
          group: "Axiom",
          description: "The document as a file, keeping everything",
          keywords: ["download", "export", "file", "axiom"],
          onSelect: () => {
            download(new Blob([axiomFile(snapshot())], { type: "application/json" }), `${doc.title}${AXIOM_EXT}`);
            toast.success("Axiom file downloaded");
          },
        },
        {
          id: "axiom:backup",
          label: "Back up everything",
          group: "Axiom",
          description: "Every document in My Documents, as a zip",
          keywords: ["backup", "zip", "everything"],
          onSelect: downloadBackup,
        },
      );
    if (canBackUpToFolder())
      items.push({
        id: "axiom:backup-folder",
        label: "Back up to a folder",
        group: "Axiom",
        description: "A copy of My Documents on this computer, kept up to date",
        keywords: ["backup", "folder", "automatic"],
        onSelect: showBackup,
      });
    items.push(
      {
        id: "axiom:whatsnew",
        label: "What's new",
        group: "Axiom",
        description: "The releases, newest first",
        keywords: ["changelog", "release", "update", "version"],
        onSelect: () => setChangelog({ at: APP_VERSION, single: false }),
      },
      {
        id: "axiom:settings",
        label: "Settings…",
        group: "Axiom",
        description: "Themes, sounds, shortcuts and Legal",
        keywords: ["preferences", "setup"],
        onSelect: () => setSettingsOpen(true),
      },
    );
    // The store isn't drawn during a test, so its command would go nowhere.
    if (!PTT) {
      items.push({
        id: "axiom:addons",
        label: "Add-ons…",
        group: "Axiom",
        description: "The store: the assistant, Lessons, Teacher Kit and more",
        keywords: ["store", "install", "extensions"],
        onSelect: () => setAddonsOpen(true),
      });
      items.push({
        id: "axiom:handheld",
        label: "Handheld…",
        group: "Axiom",
        description: "A TI-Nspire on the USB cable",
        keywords: ["usb", "calculator", "link"],
        onSelect: () => setHandheldOpen(true),
      });
    }
    if (install)
      items.push({
        id: "axiom:install",
        label: "Install Axiom as an app",
        group: "Axiom",
        description: "Puts it on this computer or phone",
        keywords: ["install", "app", "pwa"],
        onSelect: () => void install(),
      });
    // The add-ons: each panel, and whatever commands they add themselves.
    addons.forEach((a) => {
      items.push({
        id: `addon:${a.id}`,
        label: `Open ${a.name}`,
        group: "Add-ons",
        description: a.tagline,
        keywords: [a.name],
        onSelect: () => openAddon(a.id),
      });
      (addonCommands[a.id] ?? []).forEach((c) =>
        items.push({
          id: `command:${a.id}:${c.id}`,
          label: c.label,
          group: "Add-ons",
          description: c.description ?? a.name,
          keywords: [a.name],
          onSelect: c.run,
        }),
      );
    });
    return items;
  }, [runAction, theme, setup, pickTheme, applySetup, install, addons, addonCommands, openAddon, say, snapshot, downloadBackup, showBackup, doc]);
  /**
   * Every app's menu, built from a page of that kind (the current page's own
   * state where it is): Manage lists every command, whichever page is open.
   */
  const menusEverywhere = useCallback((): Menu[] => {
    const kinds: Page["kind"][] = ["calculator", "graphs", "lists", "datastats", "notes", "geometry", "python", "pyshell", "program"];
    return kinds.map((kind) => {
      if (kind === page?.kind) return pageMenu();
      let menu: Menu;
      if (kind === "calculator") menu = calculatorMenu;
      else if (kind === "graphs") {
        const g = newPage("graphs") as GraphsPage;
        menu = graphsMenu({ axes: g.axes, entryLine: false, grid: g.grid, table: false, hideAnalytic: g.hideAnalytic, hideEndValues: g.hideEndValues, hideGuides: g.hideGuides, hideScale: g.hideScale });
      } else if (kind === "lists") {
        const l = newPage("lists") as ListsPage;
        menu = listsMenu("a[]", "", l.table, "=", "b[]", listsInfo(l));
      } else if (kind === "datastats") menu = dataMenu(newPage("datastats") as DataStatsPage, dataInfo.current);
      else if (kind === "geometry") menu = geometryMenu(newPage("geometry") as GeometryPage);
      else if (kind === "notes") menu = notesMenu(newPage("notes") as NotesPage);
      else if (kind === "python") menu = PYTHON_MENU;
      else if (kind === "pyshell") menu = SHELL_MENU;
      else menu = programMenu({ readOnly: false, back: false });
      return withPacks(menu, ext.menu(kind));
    });
  }, [page, pageMenu, listsInfo, ext]);
  /** A command's alias, recorded shortcut and hiding, as the palette draws them. */
  const decorate = (items: CommandItem[]): CommandItem[] => {
    const hidden = new Set(palettePrefs.hidden);
    return items.map((it) => {
      const alias = palettePrefs.aliases[it.id];
      const hotkey = palettePrefs.hotkeys[it.id];
      return {
        ...it,
        ...(alias ? { alias, keywords: [...(it.keywords ?? []), alias] } : {}),
        ...(hotkey ? { hotkey } : {}),
        ...(hidden.has(it.id) ? { hidden: true } : {}),
      };
    });
  };
  const buildCommands = useCallback((): CommandItem[] => {
    if (view !== "doc") return [];
    const items: CommandItem[] = [];
    const go = (i: number) => {
      setSorter(null);
      showPage(i);
    };
    // Where to go: each page (one entry per layout, as the tabs have one), and each
    // problem once the document has more than one.
    units(doc).forEach((u) => {
      const i = u.pages[0]!;
      const p = doc.pages[i];
      if (!p) return;
      items.push({
        id: `go:page:${i}`,
        label: `${pageLabel(doc, i)} ${PAGE_APPS[p.kind]}`,
        group: "Go to",
        description: "Page",
        keywords: ["page", PAGE_APPS[p.kind], pageLabel(doc, i)],
        actions: false,
        ...(u.pages.includes(doc.active) ? { badge: "Now" } : {}),
        onSelect: () => go(i),
      });
    });
    const problems = [...new Set(doc.pages.map(problemOf))].sort((a, b) => a - b);
    if (problems.length > 1)
      problems.forEach((n) =>
        items.push({
          id: `go:problem:${n}`,
          label: `Problem ${n}`,
          group: "Go to",
          description: "Its first page",
          keywords: ["problem"],
          actions: false,
          onSelect: () => go(doc.pages.findIndex((p) => problemOf(p) === n)),
        }),
      );
    // The menus, then the Catalog, then the problem's variables and Axiom's own commands.
    for (const c of paletteCommands(pageMenu(), DOC_MENU, SETTINGS_MENU)) items.push(toItem(c));
    items.push(...variableRows());
    items.push(...appCommands());
    ext.palette(page?.kind).forEach((c) => items.push(packItem(c)));
    return decorate(items);
  }, [view, pageMenu, doc, userVars, pageKey, palettePrefs, appCommands, ext, page?.kind, runAction]);

  /**
   * Manage's list: every command there is, whichever page is open, so it works
   * from Home too. It is a settings list, not a launcher: Enter opens a command's
   * settings, and the palette never runs one from here.
   */
  const buildSettingsCommands = useCallback((): CommandItem[] => {
    const items: CommandItem[] = [];
    for (const c of paletteCommands(calculatorMenu, DOC_MENU, SETTINGS_MENU, menusEverywhere())) items.push(toItem(c));
    if (view === "doc") items.push(...variableRows());
    items.push(...appCommands());
    const kinds: Page["kind"][] = ["calculator", "graphs", "lists", "datastats", "notes", "geometry", "python", "pyshell", "program"];
    const packs = new Set<string>();
    for (const kind of kinds)
      for (const c of ext.palette(kind)) {
        if (packs.has(c.id)) continue;
        packs.add(c.id);
        items.push(packItem(c));
      }
    // Settings is a list to manage, not to run: the current-page ticks and badges are noise here.
    return decorate(items).map((it) => ({ ...it, badge: undefined }));
  }, [view, doc, userVars, pageKey, palettePrefs, appCommands, menusEverywhere, ext, runAction]);
  const commands = useMemo<CommandItem[]>(() => (commandsOpen ? buildCommands() : []), [commandsOpen, buildCommands]);
  const settingsCommands = useMemo<CommandItem[]>(() => (commandsOpen ? buildSettingsCommands() : []), [commandsOpen, buildSettingsCommands]);
  /** Why the palette can't record a combination for this command, or null. */
  const checkHotkey = (combo: string, id: string) => {
    const why = reservedReason(combo);
    if (why) return why;
    const owner = commandForCombo(palettePrefs, combo);
    if (owner && owner !== id) return `${combo} already runs another command`;
    if (ext.keyed(combo, view === "doc" ? page?.kind : null)) return `${combo} is a pack's`;
    return null;
  };
  // A command's recorded shortcut runs whatever has the focus, except in a text
  // field or under a dialog, menu or the palette itself. It runs the row the
  // palette would, so it only works where that command is.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      // The calculator's own handler has already taken it (Ctrl+Z, a menu key…).
      if (e.defaultPrevented) return;
      if (commandsOpen || menu || wizard || finance || catalog || confirm || error || warning || sliderPrompt || palette !== null) return;
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      const combo = comboOf(e);
      const id = combo ? commandForCombo(palettePrefs, combo) : undefined;
      if (!id) return;
      const command = buildCommands().find((c) => c.id === id);
      if (!command) return;
      e.preventDefault();
      command.onSelect();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commandsOpen, menu, wizard, finance, catalog, confirm, error, warning, sliderPrompt, palette, palettePrefs, buildCommands]);

  /** A document from the handheld: into My Documents/Handheld, linked so Save writes it back. */
  const openFromHandheld = async (devPath: string, bytes: Uint8Array, date?: number) => {
    let path = files.join(files.join(files.ROOT, "Handheld"), devPath.replace(/^\/+/, ""));
    // A document of the student's own with that name stays; the handheld's goes beside it, or where its copy already is.
    if ((await files.getFile(path))?.calc !== devPath) {
      const copy = (await files.all()).find((r) => r.calc === devPath);
      path = copy?.path ?? files.join(files.parentOf(path), await files.freeName(files.parentOf(path), files.nameOf(path)));
    }
    if (!current.current.isScratch && current.current.openPath === path) {
      toast("That document is already open.");
      return;
    }
    const there = await files.getFile(path);
    if (there && (there.calcPending || there.edited)) toast(`Opened your copy: it has changes that aren't on the handheld${there.disk === "no" ? "" : " yet. Save to send them"}.`);
    else await files.replaceBytes(path, bytes, devPath, date);
    await refreshFiles();
    await openFile(path);
  };
  const copyFromHandheld = async (devPath: string, bytes: Uint8Array) => {
    const name = await files.freeName(files.ROOT, handheldName(devPath));
    await addFiles(files.ROOT, [new File([bytes as BlobPart], name)]);
    await refreshFiles();
  };
  const currentOutgoing = async (): Promise<Outgoing | null> => {
    if (view !== "doc") return null;
    const r = await exportDocument(doc, settings, engineDefs());
    return { name: isScratch ? "Scratchpad" : doc.title, bytes: r.bytes, warn: droppedMessage(r), ...(!isScratch && openPath && !dirty ? { path: openPath } : {}) };
  };
  const dialogNow = (): AgentDialog | null => {
    if (confirm) return { kind: "message", title: confirm.title, lines: confirm.lines, ...(confirm.buttons ? { buttons: confirm.buttons.map((b) => b.label) } : {}) };
    if (error) return { kind: "error", lines: [error] };
    if (warning) return { kind: "warning", lines: warning };
    if (sliderPrompt) return { kind: "sliders", title: "Create sliders? (OK creates them, Cancel doesn't)", lines: sliderPrompt.names };
    if (catalog) return { kind: "catalog" };
    if (palette !== null) return { kind: "templates" };
    if (menu) return { kind: "menu", lines: menu.items.map((it) => it.label) };
    if (wizard)
      return {
        kind: "dialog",
        title: wizard.wizard.title,
        fields: wizard.wizard.fields.map((f, i) => ({ label: f.label, value: wizard.values[i] ?? "", ...(f.check ? { options: ["Yes", "No"] } : f.options && !f.free ? { options: f.options } : {}) })),
      };
    if (finance) return { kind: "finance", lines: FINANCE_NAMES.map((n, i) => `${n}: ${finance.values[i] ?? ""}`) };
    return null;
  };
  const agentHost = useRef<AgentHost>(null!);
  agentHost.current = {
    snapshot: () => ({
      view,
      doc,
      path: openPath,
      scratch: isScratch,
      dirty,
      settings,
      engine: status,
      busy: busy.current > 0 || waiting.current.size > 0,
      dialog: dialogNow(),
      menu: menu?.items ?? null,
      // The pages' own copies of their curves (g12f1_) are plumbing, not the student's variables.
      variables: [...new Set((engine.current?.saved ?? []).filter((d) => !/^g\d+[frxyd]\d+_/.test(d)).map((d) => statNames(d)?.own.join(", ") ?? d))],
      files: fileList.map((f) => ({ path: f.path, type: f.type, size: f.size })),
      python: { status: py.status, prompt: py.prompt },
      geoValues: geoEnv,
      highlights: liveHighlights(doc, highlights),
      // A chat gives the document up when it's left, so an owner here is the chat the agent is working in.
      ownDoc: docOwnerRef.current !== null,
    }),
    key: handleKey,
    keys: handleKeys,
    focus: () => root.current?.focus({ preventScroll: true }),
    pick: (action) => {
      setMenu(null);
      runAction(action);
    },
    newDoc: async (first, name) => {
      creatingNew.current = false;
      setMenu(null);
      await newDoc(first, name);
    },
    openFile,
    save: async (name, folder) => {
      if (folder) saveFolder.current = files.join(files.ROOT, folder);
      if (name) return wizardDone(`saveas:${name}`);
      // A document never saved asks for its name; that's the student's to answer, not something to wait for here.
      if (!current.current.openPath || current.current.isScratch) return void saveDocument();
      if (!(await saveDocument())) throw new Error("The browser couldn't save the document (its storage may be full); ask the student to free some space or download it instead.");
    },
    discard: () => {
      setDirty(false);
      current.current.dirty = false;
    },
    close: async () => {
      setMenu(null);
      if (isScratch) setView("home");
      else await closeDocument();
    },
    addPage,
    selectPage: (i) => {
      setDoc((d) => ({ ...d, active: Math.max(0, Math.min(d.pages.length - 1, i)) }));
      setView("doc");
    },
    go: async (to) => {
      setMenu(null);
      if (to === "home") {
        await writeNow();
        setView("home");
      } else if (to === "browse") {
        await refreshFiles();
        setView("browse");
      } else if (to === "current") await openCurrent();
      else await openScratchpad(to === "scratchGraph" ? "graphs" : "calculator");
    },
    graphEntry: (n) => {
      const num = n ?? (page?.kind === "graphs" ? nextFree(page, takenFns) : 1);
      setGraphs((g) => openEntry(g, num));
      return num;
    },
    setListColumn: (col, ch) => {
      if (page?.kind !== "lists") return "The active page isn't Lists & Spreadsheet.";
      if (ch.name && !/^[a-zA-Z]\w*$/.test(ch.name)) return "A list name is letters, digits and _, starting with a letter.";
      if (ch.name && isReservedName(ch.name)) return `${ch.name} is the name of a command (Reserved name); choose another list name.`;
      const cols = page.cols.slice();
      while (cols.length <= col) cols.push({ cells: [] });
      const c = { ...cols[col]! };
      if (ch.name !== undefined) {
        if (ch.name) c.name = ch.name.toLowerCase();
        else delete c.name;
      }
      if (ch.values) {
        c.cells = ch.values.map((v) => v.trim());
        delete c.formula;
        delete c.values;
      }
      if (ch.formula !== undefined) {
        if (ch.formula.trim()) c.formula = `=${ch.formula.trim().replace(/^=/, "")}`;
        else delete c.formula;
      }
      cols[col] = c;
      const next = { ...page, cols, edit: null };
      setLists(() => next);
      void recalcLists(next);
      return null;
    },
    asOneStep: async (work) => {
      const id = page?.id ?? -1;
      const top = undo.current.get(id)?.past.at(-1);
      try {
        await work();
      } finally {
        joinSteps(undo.current, id, top);
      }
    },
    setPython: (source) => setPython((p) => ({ ...p, source })),
    setGeometry: page?.kind === "graphs" ? setGraphGeo : setGeo,
    writeNotes: async (paragraphs, replace) => {
      if (page?.kind !== "notes") return "The active page isn't Notes.";
      const paras: NotesRun[][] = [];
      for (const text of paragraphs) {
        const runs: NotesRun[] = [];
        // [[…]] is a maths box, worked out in order (so a box can use what an earlier one defined).
        const bits = text.split(/\[\[([\s\S]*?)\]\]/);
        for (let i = 0; i < bits.length; i++) {
          const bit = bits[i]!;
          if (i % 2) runs.push({ math: bit, out: (await notesEvaluate(bit, false)).text });
          else if (bit) runs.push(bit);
        }
        paras.push(runs);
      }
      update("notes", (p) => ({ ...p, paras: replace ? paras : [...p.paras, ...paras] }));
      return null;
    },
    runPython,
    fillDialog: (values) => {
      if (!wizard) return "No dialog with fields is open.";
      const key = (l: string) => l.toLowerCase().replace(/[:.…]/g, "").trim();
      const out = wizard.values.slice();
      for (const [label, raw] of Object.entries(values)) {
        const i = wizard.wizard.fields.findIndex((f) => key(f.label) === key(label));
        const f = wizard.wizard.fields[i];
        if (!f) return `No field "${label}". Fields: ${wizard.wizard.fields.map((x) => x.label).join(", ")}`;
        let v = String(raw);
        if (f.check) v = /^(yes|true|on|1)$/i.test(v) ? "Yes" : "No";
        else if (f.options && !f.free) {
          const o = f.options.find((x) => x.toLowerCase() === v.toLowerCase());
          if (!o) return `"${f.label}" is one of: ${f.options.join(", ")}`;
          v = o;
        }
        out[i] = v;
      }
      // An open list would take the OK's Enter as a pick: filling the dialog closes it.
      setWizard({ ...wizard, values: out, fresh: false, list: null });
      return null;
    },
    wizardDone,
    evaluate: async (text) => {
      const e = engine.current;
      if (!e) return { ok: false, text: "The engine isn't loaded." };
      try {
        const r = await evaluate(text, e.giac, { settings });
        return r.ok ? { ok: true, text: r.outputText } : { ok: false, text: r.error };
      } catch (err) {
        return { ok: false, text: (err as Error).message };
      }
    },
    screenshot: async () => {
      // The screen wherever it is now: the calculator, or AI mode's live card. Hidden, it has no width.
      const el = screenHost.firstElementChild as HTMLElement | null;
      const w = el?.getBoundingClientRect().width ?? 0;
      if (!el || w < 1) return null;
      // About 960 px wide: enough to read the screen's text, small enough to send each time.
      const blob = await screenPng(el, 960 / w);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(bin);
    },
    setHighlights: (hs) => {
      setHighlights(hs ?? []);
      say(highlightsSaid(latestDoc.current, hs ?? []));
    },
    analyzeGraph: async (spec) => {
      const d = latestDoc.current;
      const p = d.pages[d.active];
      analyzed.current = null;
      if (p?.kind === "graphs") await runGraphEffect(p, spec.type === "dydx" ? { slope: { fn: spec.fn, x: spec.x } } : { analyze: spec });
      return analyzed.current;
    },
    select: (t) => {
      const p = latestDoc.current.pages[latestDoc.current.active];
      if (t.clear) {
        if (p?.kind === "geometry") setGeo((g) => ({ ...g, sel: null, multi: undefined }));
        else if (p?.kind === "graphs") setGraphs((g) => ({ ...g, pick: undefined, ...(g.geo ? { geo: { ...g.geo, sel: null } } : {}) }));
        else if (p?.kind === "lists") setLists((q) => ({ ...q, pick: undefined }));
        else if (p?.kind === "calculator") setCalc((q) => ({ ...q, sel: null }));
        return null;
      }
      if (t.objects) {
        const objs = p?.kind === "geometry" ? p.objects : p?.kind === "graphs" ? (p.geo?.objects ?? []) : null;
        if (!objs) return "Objects are selected on a Geometry page, or in a Graphs page's construction.";
        const missing = t.objects.find((id) => !objs.some((o) => o.id === id));
        if (missing) return `There's no object ${missing}. Objects: ${objs.map((o) => o.id).join(", ") || "none"}.`;
        const hidden = p?.kind === "graphs" && showsPlane(p) ? t.objects.find((id) => offPlane(objs).has(id)) : undefined;
        if (hidden) return `${hidden} is on the graph, which Plane Geometry hides. Go back with View ▸ Graphing to select it.`;
        const ids = t.objects;
        if (p?.kind === "graphs") {
          if (ids.length !== 1) return "A Graphs page selects one object at a time.";
          setGraphs((g) => ({ ...g, pick: undefined }));
          setGraphGeo((g) => ({ ...g, tool: null, mode: null, sel: ids[0]! }));
        } else setGeo((g) => ({ ...g, tool: null, mode: null, sel: ids.length === 1 ? ids[0]! : null, multi: ids.length > 1 ? ids : undefined }));
        return null;
      }
      if (t.graph !== undefined) {
        const n = t.graph;
        if (p?.kind !== "graphs" || !p.functions.some((f) => f.n === n)) return `There's no f${n} on this page.`;
        setGraphs((g) => ({ ...g, pick: n, ...(g.geo ? { geo: { ...g.geo, sel: null } } : {}) }));
        return null;
      }
      if (t.cell !== undefined) {
        if (p?.kind !== "lists") return "Cells are on a Lists & Spreadsheet page.";
        // B3: a cell; B: the whole column (from its name); 3: the whole row, as Actions ▸ Select picks them.
        const m = /^\s*([A-Za-z])?\s*(\d+)?\s*$/.exec(t.cell);
        if (!m || (!m[1] && !m[2]) || (m[2] && Number(m[2]) < 1)) return `"${t.cell}" isn't a cell (B3), a column (B) or a row (3).`;
        const [letterPart, rowPart] = [m[1], m[2]];
        setLists((q) => ({
          ...q,
          edit: null,
          mode: undefined,
          sel: { row: rowPart ? Number(rowPart) + 1 : 0, col: letterPart ? letterPart.toUpperCase().charCodeAt(0) - 65 : q.sel.col },
          pick: !rowPart ? "col" : !letterPart ? "row" : undefined,
        }));
        return null;
      }
      if (t.entry !== undefined) {
        const i = t.entry - 1;
        if (p?.kind !== "calculator" || !p.history[i]) return `There's no history entry ${t.entry} on this page.`;
        setCalc((q) => ({ ...q, sel: { entry: i, part: "input" } }));
        return null;
      }
      if (t.box !== undefined || t.text !== undefined) {
        if (p?.kind !== "notes") return "Maths boxes and text are selected on a Notes page.";
        // select gives null when it worked, so the missing editor is checked apart.
        return notesApi.current ? notesApi.current.select({ box: t.box, text: t.text }) : "The Notes page isn't showing.";
      }
      return "Say what to select: objects, graph, cell, entry, box, text, or clear.";
    },
    setSlider: async (name, value) => {
      const p = latestDoc.current.pages[latestDoc.current.active];
      const set = p?.kind === "graphs" ? setSlider : p?.kind === "datastats" ? setDataSlider : p?.kind === "geometry" ? setGeoSlider : p?.kind === "notes" ? setNotesSlider : null;
      const list = p?.kind === "graphs" || p?.kind === "datastats" || p?.kind === "geometry" || p?.kind === "notes" ? (p.sliders ?? []) : [];
      if (!set) return "Sliders are on Graphs, Data & Statistics, Geometry and Notes pages.";
      if (!list.some((sl) => sl.name === name)) return `There's no slider ${name} on this page${list.length ? ` (sliders: ${list.map((sl) => sl.name).join(", ")})` : "; Insert Slider makes one"}.`;
      await typedSlider(name, value, set);
      return null;
    },
  };
  // A tool holds its host across awaits: each call goes through to the newest render's, never a stale one.
  const agentProxy = useMemo(() => new Proxy({} as AgentHost, { get: (_, k) => agentHost.current[k as keyof AgentHost] }), []);
  const agent = useCallback(() => agentProxy, [agentProxy]);
  // Which thread owns the open document. One calculator, many chats: a thread's document is set aside when it's left and put back when it's opened.
  const docBinding = useRef<DocBinding>(null!);
  const restoring = useRef<string | null>(null);
  docBinding.current = {
    snapshot: (thread) => {
      const c = current.current;
      return docOwnerRef.current === thread ? { doc: snapshot(), docPath: c.isScratch ? null : c.openPath } : null;
    },
    release: (thread, kept) => {
      if (docOwnerRef.current !== thread) return;
      own(null);
      const c = current.current;
      // Its changes are safe in the thread: the next chat can replace the document without asking to save it.
      if (kept && !c.isScratch && c.dirty) {
        setDirty(false);
        c.dirty = false;
        void writeNow();
      }
    },
    restore: async (t) => {
      if (docOwnerRef.current === t.id || restoring.current === t.id || (!t.doc && !t.docPath)) return;
      const c = current.current;
      if (!c.isScratch && c.dirty && docOwnerRef.current === null) {
        // The student's own unsaved document stays; the chat shows no document until it's saved or closed.
        toast(`Save or close "${c.doc.title}" to bring back this chat's document.`);
        return;
      }
      restoring.current = t.id;
      try {
        const file = t.docPath ? await files.getFile(t.docPath) : undefined;
        const r = restoreOf(t, file?.type === "file" ? file.doc : undefined);
        if (!r) return;
        await openSaved(r.saved, r.path, false, r.dirty);
        if (r.path) remember(r.path);
        own(t.id);
      } finally {
        restoring.current = null;
      }
    },
    claim: (thread) => {
      if (docOwnerRef.current !== thread) own(thread);
    },
    checkpoint: () => {
      const c = current.current;
      return {
        saved: snapshot(),
        path: c.isScratch ? null : c.openPath,
        scratch: c.isScratch,
        dirty: c.dirty,
        owner: docOwnerRef.current,
        view: view === "browse" ? "browse" : view === "doc" ? "doc" : "home",
        cached: pref<unknown>("current", null),
      };
    },
    clearHighlights: () => setHighlights([]),
    rollback: async (cp, thread) => {
      setHighlights([]);
      await openSaved(cp.saved, cp.path, cp.scratch, cp.dirty);
      // Home → Current goes back to what it was before the turn, not the document the turn made.
      setPref("current", cp.cached);
      own(cp.owner === thread ? thread : null);
      if (cp.scratch) await writeNow();
      if (cp.view !== "doc") {
        if (cp.view === "browse") await refreshFiles();
        setView(cp.view);
      }
    },
  };
  const binding = useCallback(() => docBinding.current, []);

  // The screen lives in its own element, moved (never remounted) between the
  // calculator and AI mode's live view, where the agent's work is watched.
  const [screenHost] = useState(() => {
    const el = document.createElement("div");
    el.dataset.casScreenHost = "";
    el.className = "w-full";
    return el;
  });
  const [liveSlot, setLiveSlot] = useState<HTMLElement | null>(null);
  const onLiveSlot = useCallback((el: HTMLDivElement | null) => setLiveSlot(el), []);
  useLayoutEffect(() => {
    const to = liveSlot ?? screenBox.current;
    if (to && screenHost.parentElement !== to) to.appendChild(screenHost);
  });
  const pageNames = doc.pages.map((p, i) => `${pageLabel(doc, i)} ${PAGE_APPS[p.kind]}`);
  // Add-ons memoise what they draw (the chat lagged every keypress), so this only changes when its fields do.
  // shortcut: citations are checked against the document when the chat redraws, not on every edit; pass a doc version if one goes stale.
  const infoTitle = isScratch ? "Scratchpad" : doc.title;
  const infoPages = pageNames.join("\n");
  /**
   * The angle the top bar shows: a Graphs page's Graphing Angle and a Geometry page's Geometry
   * Angle (Degree unless changed) when they aren't Auto, else the document's. Checked on a real
   * CX II CAS: a new Geometry page in a Radian document shows DEG, and RAD once its angle is Auto.
   * With an opened file's analytic window showing it's the Graphing Angle, as on a Graphs page, whose
   * Plane Geometry view has the Geometry Angle. A graph's split-screen table is in the document's, and
   * so is the top bar while it has the keys.
   */
  const inPlane = page?.kind === "geometry" ? !(page.unit && page.analytic) : page?.kind === "graphs" && page.view === "plane" && page.hideAnalytic !== false;
  const inTable = page?.kind === "graphs" && page.table && page.tableFocus;
  const ownAngle = (page?.kind === "graphs" || page?.kind === "geometry") && !inTable ? (inPlane ? (page.gsettings?.geoAngle ?? "Degree") : page.gsettings?.graphAngle) : undefined;
  const shownAngle = ({ Radian: "RAD", Degree: "DEG", Gradian: "GRAD" } as const)[ownAngle ?? ""] ?? (settings.angle === "rad" ? "RAD" : settings.angle === "deg" ? "DEG" : "GRAD");
  const infoDirty = !isScratch && dirty;
  const infoSaved = !isScratch && Boolean(openPath);
  const infoHighlights = view === "doc" ? shownHighlights.length : 0;
  const docShown = view === "doc";
  /** Lent to an add-on with "extend" (Packs): what packs add goes through extend.ts. */
  const extendApi = useMemo<ExtendApi>(
    () => ({
      set: (owner, c) => ext.set(owner, c),
      clear: (owner) => ext.clear(owner),
      dialog: (spec) =>
        new Promise((done) => {
          setMenu(null);
          setWizard(openWizard(dialogToWizard(spec, done)));
        }),
      on: (event, fn) => ext.on(event, fn),
    }),
    [ext],
  );
  const docInfo = useMemo<DocInfo>(
    () => ({ title: infoTitle, pages: infoPages ? infoPages.split("\n") : [], dirty: infoDirty, saved: infoSaved, highlights: infoHighlights, owner: docOwner, docShown, scratch: isScratch }),
    [infoTitle, infoPages, infoDirty, infoSaved, infoHighlights, docOwner, docShown, isScratch],
  );
  const docActionsRef = useRef<DocActions>(null!);
  // Each action calls the latest closure, so a chat that hasn't redrawn never runs a stale one.
  const docActions = useMemo<DocActions>(
    () => ({
      open: () => docActionsRef.current.open(),
      download: () => docActionsRef.current.download(),
      save: () => docActionsRef.current.save(),
      saveAs: (name) => docActionsRef.current.saveAs(name),
      clearHighlights: () => docActionsRef.current.clearHighlights(),
      openPage: (i) => docActionsRef.current.openPage(i),
      cite: (i, item) => docActionsRef.current.cite(i, item),
    }),
    [],
  );
  docActionsRef.current = {
    open: () => {
      showPanel();
      if (view !== "doc") void openCurrent();
    },
    download: () => runAction({ kind: "app", id: "fileDownload" }),
    save: () => void saveDocument(),
    saveAs: async (name) => {
      wizardDone(`saveas:${name}`);
      await new Promise((r) => setTimeout(r, 300));
    },
    clearHighlights: () => {
      setHighlights([]);
      say("Highlights cleared.");
    },
    // A page named in a reply ("1.2 Graphs"): that page, on the calculator.
    openPage: (i) => {
      agentHost.current.selectPage(i);
      showPanel();
    },
    cite: (i, item) => {
      // What the reply cites, ringed as the highlight tool would ("look", not a mistake), on its page beside the chat.
      const r = item ? resolveHighlights(latestDoc.current, [{ ...item, page: i, tone: "look", note: "Cited in the reply" }]) : null;
      setHighlights(r && "highlights" in r ? r.highlights : []);
      agentHost.current.selectPage(i);
      showPanel();
    },
  };
  /** The keypad's wiring: the calculator's own keypad, and an add-on's that draws one (Presenter). */
  const keypadProps: KeypadProps = {
    onKey: (k) => {
      hap(k.k === "enter" ? "medium" : "light");
      keypadCue(k);
      tapped([k]);
      handleKey(k);
    },
    onKeys: (ks) => {
      hap("light");
      cue("type", { emphasis: "subtle" });
      tapped(ks);
      handleKeys(ks);
    },
    onPanel: (p) => {
      hap("light");
      const open = () => setMenu({ items: p.items, state: openMenu(p.cols) });
      if (asked || !hold(open)) open();
    },
    onOpen: (o) => {
      hap("light");
      const open = () => (o.open === "templates" ? setPalette(0) : setCatalog(openCatalog(o.tab)));
      if (asked || !hold(open)) open();
    },
    layout: setup.keypad,
  };
  /** What an add-on is lent: only what its permissions grant (addons/api.ts). */
  const propsFor = (a: AddonEntry): AddonProps => {
    const has = (p: string) => a.permissions.some((x) => x.p === p);
    return {
      surface: pageAddon && pageAddon !== a.id ? "off" : surfaces[a.id] === "min" ? "panel" : (surfaces[a.id] as Surface | undefined) ?? "off",
      setSurface: surfaceFor(a.id),
      commands: commandRegistrar(a.id),
      ptt: PTT,
      ...(has("calculator") ? { host: agent, keypad: keypadProps, watchKeys, watchMenu } : {}),
      ...(has("documents") ? { binding, doc: docActions, info: docInfo } : {}),
      ...(has("page") ? { onLiveSlot } : {}),
      ...(has("extend") ? { extend: extendApi } : {}),
      ...(has("handheld")
        ? {
            handheld: {
              state: linkState,
              subscribe: subscribeLink,
              link: connectedHandheld,
              connect: pickHandheld,
              disconnect: disconnectHandheld,
              openDoc: openFromHandheld,
              openPaths: () => [current.current.isScratch ? null : current.current.openPath, pref<Cached | null>("current", null)?.path].filter((p) => p != null),
              copyDoc: copyFromHandheld,
              outgoing: currentOutgoing,
            },
          }
        : {}),
    };
  };
  const linkAddon = linkWanted ? ADDONS.find((x) => x.id === linkWanted) : undefined;
  // The layout's controls (screen/layouts.tsx), each placed where its layout puts it. The engine's dot holds
  // a ref, so a layout shows `who` once.
  const who = (version: boolean) => (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className="text-[17px] font-semibold tracking-[-0.019em] text-ink">Axiom</span>
      {version && (
        <Tooltip content="What's new">
          <button
            type="button"
            onClick={() => setChangelog({ at: APP_VERSION, single: false })}
            aria-haspopup="dialog"
            data-cuelume-open
            className="-mx-1 rounded-md px-1 py-1 text-[12px] text-muted-foreground tabular-nums transition-colors hover:bg-foreground/[0.05] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus max-sm:hidden"
          >
            v{__APP_VERSION__}
          </button>
        </Tooltip>
      )}
      <EnginePill ref={enginePill} status={status} hidden={splash} dot />
    </span>
  );
  const icons = (o: Partial<ComponentProps<typeof AddonIcons>>) =>
    !PTT && <AddonIcons addons={addons} isOpen={addonOpen} onToggle={toggleAddon} onBrowse={() => setAddonsOpen(true)} {...o} />;
  const pictureButtons = <PictureButtons screen={() => screenHost.firstElementChild as HTMLElement | null} label={pageLabel(doc, doc.active)} haptics={setup.haptics} />;
  const share = (o: { side?: "top" | "bottom"; align?: "start" | "end"; iconOnly?: boolean; className?: string }) =>
    !PTT && (
      <ShareMenu
        snapshot={snapshot}
        onDownloadTns={() => runAction({ kind: "app", id: "fileDownload" })}
        say={say}
        haptics={setup.haptics}
        side={o.side ?? "top"}
        align={o.align ?? "end"}
        iconOnly={o.iconOnly}
        className={o.className}
        picture={pictureButtons}
      />
    );
  const profilesEl = (o: { label?: "auto" | "icon" | "full"; side?: "top" | "bottom"; align?: "start" | "end"; className?: string }) => (
    <ProfilesMenu
      className={cn(HEADER_PILL, o.className)}
      label={o.label}
      side={o.side}
      align={o.align}
      profiles={profiles}
      current={profiles.find((p) => sameAsProfile(p, settings)) ?? null}
      onApply={applyProfile}
      onCreate={addProfile}
      onUpdate={updateProfile}
      onRemove={removeProfile}
    />
  );
  const more = (o: { label?: boolean; side?: "top" | "bottom"; align?: "start" | "end"; handheld?: boolean }) => (
    <MoreMenu
      ptt={Boolean(PTT)}
      label={o.label}
      side={o.side}
      align={o.align}
      onHandheld={o.handheld === false ? undefined : () => setHandheldOpen(true)}
      onWhatsNew={() => setChangelog({ at: APP_VERSION, single: false })}
      onClear={clearAll}
    />
  );
  const handheldEl = (label: boolean, side?: "top" | "bottom" | "left" | "right") =>
    !PTT && <ChromeButton name="Handheld" icon={Cable} label={label} side={side} onClick={() => setHandheldOpen(true)} aria-haspopup="dialog" className={label ? "w-full" : undefined} />;
  const GROUP = "px-2 text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase";
  const deskToolbar = (
    <div className="dark flex w-max min-w-full items-center gap-1 rounded-xl border border-white/[0.08] bg-surface px-1.5 py-1 font-sans text-foreground">
      {!PTT && (
        <>
          <span className={GROUP}>Screen</span>
          {share({ side: "bottom", align: "start" })}
          {!narrow && pictureButtons}
          <span aria-hidden className="mx-1 h-5 w-px bg-white/[0.1]" />
          <span className={GROUP}>Add-ons</span>
          {icons({ labels: true, size: 22 })}
        </>
      )}
      <span className="ml-auto" />
      {PTT && <PttPill test={PTT} />}
      {profilesEl({ label: "full" })}
      <SettingsButton label onClick={() => setSettingsOpen(true)} />
      {more({ label: true })}
    </div>
  );
  /** Rail's sidebar: the document, the add-ons, then the machine; folded to its icons on a narrower window. */
  const railNav = (wide: boolean, inDrawer: boolean) => {
    const head = "px-2.5 pt-5 pb-1.5 text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase";
    const row = wide ? "w-full" : undefined;
    return (
      <nav aria-label="Axiom" className={cn("dark flex h-full flex-col overflow-y-auto px-2 py-3 font-sans text-foreground", !wide && "items-center")}>
        <div className={cn("flex min-h-11 items-center", wide ? "px-2 [&>span]:flex-wrap [&>span]:gap-y-1.5" : "flex-col gap-2")}>
          {inDrawer ? (
            <span className="text-[17px] font-semibold tracking-[-0.019em] text-ink">Axiom</span>
          ) : wide ? (
            who(true)
          ) : (
            <>
              <img src="/icon.svg" alt="Axiom" className="size-7 rounded-[8px]" />
              <EnginePill ref={enginePill} status={status} hidden={splash} dot />
            </>
          )}
        </div>
        {wide && <p className={head}>Document</p>}
        {!wide && <span aria-hidden className="my-2 h-px w-6 bg-white/[0.08]" />}
        {share({ side: "bottom", align: "start", iconOnly: !wide, className: wide ? "h-9 w-full justify-start gap-2.5 px-2.5 text-[13px] font-normal text-muted-foreground hover:text-foreground" : undefined })}
        <ChromeButton name="Save as…" icon={FilePlus2} label={wide} side="right" className={row} onClick={() => { if (inDrawer) setDrawer(false); runAction({ kind: "app", id: "fileSaveAs" }); }} />
        {wide && <p className={head}>Add-ons</p>}
        {!wide && <span aria-hidden className="my-2 h-px w-6 bg-white/[0.08]" />}
        {icons({ column: true, labels: wide, size: 22, side: "right", ...(inDrawer ? { onToggle: (id: string) => { setDrawer(false); toggleAddon(id); } } : {}) })}
        <div className={cn("mt-auto flex flex-col gap-0.5 border-t border-white/[0.07] pt-2", wide ? "w-full" : "items-center")}>
          {handheldEl(wide, "right")}
          {profilesEl({ label: wide ? "full" : "icon", side: "top", align: "start", className: wide ? "w-full justify-start border-transparent" : "border-transparent" })}
          <SettingsButton label={wide} side="right" onClick={() => setSettingsOpen(true)} />
          {more({ label: wide, side: "top", align: "start", handheld: false })}
        </div>
      </nav>
    );
  };
  return (
    <MotionConfig reducedMotion={MOTION[setup.motion]}>
    {/* The theme's light behind the page (screen/themes.ts). */}
    {look.backdrop && <div aria-hidden className={cn("fixed inset-0 -z-10", look.backdrop)} />}
    {/* On a wide window the calculator moves aside for the assistant rather than sitting under it; AI mode puts it away. */}
    {/* The minimised panels' tabs get the window's bottom strip to themselves: the screen gives up their height. */}
    <div
      className={cn(
        "w-full",
        // A phone's sizes (layoutSizes gives a wider window its own): the screen as tall as the window leaves.
        "[--cas-h:calc(100dvh-12.5rem)] [--cas-kp:calc(min(24rem,var(--cas-h)/2.1)+1.25rem)] sideways:[--cas-h:calc(100dvh-9.5rem)]",
        !setup.showKeypad && "[--cas-kp:0px]",
        tabs && "pb-10 [--cas-h:calc(100dvh-15rem)]",
        layout === "split" && !narrow && "pt-14",
        // The header stays at the top and the calculator centres in what's left, so a shrinking calculator never pulls the header down.
        !narrow && "flex min-h-[calc(100dvh-2.5rem)] flex-col",
        // Room for Dock's dock under the calculator.
        layout === "dock" && "pb-24",
        immersive.current && "hidden",
      )}
      style={{ ...look.vars, ...layoutSizes(layout, layoutDock + layoutLeft, narrow), ...(!narrow ? { paddingRight: layoutDock, paddingLeft: layoutLeft } : {}), ...(layout === "paper" ? LIGHT : {}) } as CSSProperties}
    >
      <>
        {/* Who: Axiom, the version (What's new) and the engine's dot. Island carries the dot itself; Rail's sidebar the rest. */}
        {layout !== "island" && !(layout === "rail" && !narrow) && (
          <header
            className={cn(
              "mb-4 flex min-h-11 items-center gap-2 px-1",
              layout === "split" && !narrow && "fixed inset-x-0 top-0 z-30 mb-0 h-14 border-b border-white/[0.08] bg-[#101214]/95 px-4 backdrop-blur-xl",
              layout === "dock" && "opacity-80",
            )}
          >
            {layout === "rail" && <ChromeButton name="Menu" icon={MenuIcon} onClick={() => setDrawer(true)} aria-expanded={drawer} />}
            {who(true)}
            {/* Moves aside with the calculator when a panel docks, on the same spring. */}
            <motion.div layout="position" layoutDependency={layoutKey} transition={LAYOUT_SPRING} className="ml-auto flex min-w-0 items-center gap-1">
              {PTT && <PttPill test={PTT} />}
              {(layout === "studio" || layout === "split") && icons({ size: narrow ? 24 : 26 })}
              {layout === "graphite" && !narrow && share({ side: "bottom" })}
              {layout === "paper" && (
                <>
                  {share({ side: "bottom", iconOnly: narrow })}
                  {profilesEl({ label: narrow ? "icon" : "full" })}
                  <SettingsButton label={!narrow} onClick={() => setSettingsOpen(true)} />
                  {more({ label: !narrow })}
                </>
              )}
              {(layout === "studio" || layout === "split" || layout === "deck") && (
                <>
                  <span aria-hidden className="mx-1 h-5 w-px bg-white/[0.1] max-lg:hidden" />
                  {profilesEl({})}
                  <SettingsButton onClick={() => setSettingsOpen(true)} />
                  {more({})}
                </>
              )}
              {/* Below their bar's or dock's width, the header holds what those did; ⋯ is with Share, under the screen. */}
              {narrow && (layout === "graphite" || layout === "dock") && (
                <>
                  {profilesEl({})}
                  <SettingsButton onClick={() => setSettingsOpen(true)} />
                </>
              )}
            </motion.div>
          </header>
        )}
        {/* Island: the page's only chrome, centred over the calculator. */}
        {layout === "island" && (
          <motion.div layout="position" layoutDependency={layoutKey} transition={LAYOUT_SPRING} className="relative z-40 mb-4 h-11">
            <Island
              addons={addons}
              isOpen={addonOpen}
              onToggle={toggleAddon}
              onBrowse={() => setAddonsOpen(true)}
              label={pageLabel(doc, doc.active)}
              engine={<EnginePill ref={enginePill} status={status} hidden={splash} dot />}
              ptt={PTT ? <PttPill test={PTT} /> : null}
              controls={
                <>
                  {share({ side: "bottom", align: "start" })}
                  {profilesEl({ label: "full", align: "start" })}
                  <SettingsButton label onClick={() => setSettingsOpen(true)} />
                  {!PTT && <ChromeButton name="Handheld" icon={Cable} label onClick={() => setHandheldOpen(true)} aria-haspopup="dialog" />}
                  <span className="ml-auto" />
                  {more({ label: true })}
                </>
              }
            />
          </motion.div>
        )}
        {/* Desk: every action in one labelled toolbar, before the work. */}
        {layout === "desk" && narrow && <div className="mb-2 overflow-x-auto">{deskToolbar}</div>}
        {/* Paper on a phone: the add-ons as folder tabs over the screen. */}
        {layout === "paper" && narrow && !PTT && <PaperTabs addons={addons} isOpen={addonOpen} onToggle={toggleAddon} onBrowse={() => setAddonsOpen(true)} row />}
        </>
      {layout === "split" && narrow && (
        <div ref={phoneTabs} className="mb-2">
          <PhoneTabs
            addons={addons}
            open={openPanels}
            shown={slotShown}
            onPick={(id) => {
              if (surfaces[id] !== "panel") surfaceFor(id)("panel");
              setFront(id);
            }}
            onCalculator={() => setFront(null)}
          />
        </div>
      )}
      {/* The calculator settles in once, as the page opens. */}
      {/* The layout sizes the calculator to the room it has, so a docked panel shrinks it whole (no gap under the
          screen); the move is one transform on the docked panel's spring, so nothing inside it reflows on the way. */}
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.28, ease: EASE_OUT, layout: LAYOUT_SPRING }}
        {...(!narrow ? { layout: true, layoutDependency: layoutKey } : {})}
        className={cn(
          "mx-auto w-full max-w-136 sideways:max-w-none",
          !narrow && "my-auto",
          layout !== "deck" && "lg:max-w-[calc(var(--cas-kp)+var(--cas-h)*4/3+2.5rem)]",
          layout === "deck" && "lg:max-w-[calc(var(--cas-h)*4/3+2.5rem)]",
          // Paper's page and tabs stand behind the device, in its own stacking order.
          layout === "paper" && "relative isolate",
        )}
      >
      {layout === "desk" && !narrow && <div className="mb-3 overflow-x-auto rounded-xl">{deskToolbar}</div>}
      <div
        ref={root}
        tabIndex={0}
        role="application"
        aria-roledescription="calculator"
        aria-label="CAS calculator"
        aria-describedby="cas-help"
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onCopy={() => void (clipUsed.current = true)}
        onCut={() => void (clipUsed.current = true)}
        onMouseDown={(e) => {
          // A click in the Python editor keeps its own focus (and caret).
          if ((e.target as HTMLElement).closest("[data-py-editor], [data-prg-editor]")) return;
          // With the device's keyboard up, a tap on the screen leaves it up.
          if (document.activeElement === deviceKb.current) {
            e.preventDefault();
            return;
          }
          pointerFocus.current = true;
          root.current?.focus({ preventScroll: true });
        }}
        // The layouts keep buttons inside the device (the strip under the screen): focus landing on one of them
        // after a click isn't the keyboard arriving, so only the device itself taking focus rings it.
        onFocus={(e) => setKeyboardFocus(!pointerFocus.current && e.target === e.currentTarget)}
        onBlur={() => {
          pointerFocus.current = false;
          setKeyboardFocus(false);
        }}
        className={cn(
          // One device body. Phones and narrow windows: the screen over the
          // keypad, like the handheld. Wide windows and phones on their side: the
          // keypad beside a large screen, both sized to fit the window's height.
          "rounded-[28px] border border-white/[0.07] bg-casBody p-[10px] shadow-[0_4px_24px_-4px_rgba(0,0,0,0.5),0_40px_80px_-32px_rgba(0,0,0,0.8),inset_0_1px_0_0_rgba(255,255,255,0.06)] outline-hidden lg:flex lg:flex-row-reverse lg:items-center lg:gap-5 lg:p-5 sideways:flex sideways:flex-row-reverse sideways:items-start sideways:gap-3",
          look.body,
          layout === "deck" && "lg:flex-col lg:items-stretch lg:gap-3",
          keyboardFocus && "ring-2 ring-focus ring-offset-4 ring-offset-bg",
        )}
        style={{ ["--axiom-text" as string]: TEXT_SCALE[setup.text] }}
      >
        <DefinedNames.Provider value={defined}>
          <p id="cas-help" className="sr-only">
            Type an expression and press Enter for the result, or Ctrl+Enter for a decimal. Up arrow goes back through
            earlier entries. Ctrl+M opens the menu, Ctrl+K the document menu and Ctrl+I adds a page; Ctrl+Left and
            Ctrl+Right change page. Results are read out.
          </p>
          <div role="status" aria-live="polite" className="sr-only">
            {said.text}
            {said.n % 2 ? "\u00a0" : ""}
          </div>
          {/* The screen fills the width, but no taller than the window leaves room for.
              Over the keypad (phones), it stays pinned under the nav while the keys
              scroll beneath it, except on a phone on its side, where it would fill the window. */}
          {/* The screen and its strip as one column (on a phone, just one after the other, so the screen still pins;
              on its side, as wide as the screen, or a long row of add-ons would squeeze the keypad). */}
          <div className={cn("max-lg:contents lg:flex lg:min-w-0 lg:flex-col lg:gap-2 sideways:flex sideways:w-[calc(var(--cas-h)*4/3)] sideways:shrink-0 sideways:flex-col", layout === "deck" ? "lg:w-full" : "lg:max-w-[calc(var(--cas-h)*4/3)] lg:flex-1")}>
          <div
            ref={screenBox}
            data-cas-screen
            className={cn(
              "sticky top-2 z-10 overflow-hidden rounded-[4px] ring-1 ring-black lg:static lg:min-w-0 lg:max-w-[calc(var(--cas-h)*4/3)] lg:flex-1 [@media(max-height:499px)]:static sideways:w-[calc(var(--cas-h)*4/3)] sideways:shrink-0",
              look.screen,
              "lg:w-full lg:max-w-none lg:flex-none",
            )}
          >
            {createPortal(
            <Screen
              locked={Boolean(PTT)}
              variant={view === "new" ? "doc" : view}
              pageLabels={view === "doc" ? units(doc).map((u) => pageLabel(doc, u.pages[0]!)) : []}
              active={unitOf(doc, doc.active)}
              title={view === "home" ? "Axiom" : view === "browse" ? (unsaved ? "*Unsaved Document" : "My Documents") : view === "new" ? "Untitled" : `${dirty ? "*" : ""}${doc.title}`}
              onClose={() => {
                // X closes the document (Save / No / Cancel first when it has changes) and goes back
                // to where it was opened from; My Documents goes Home.
                if (view === "doc") leaveDocument();
                else {
                  // New's page menu was already past the save question: just go back.
                  setMenu(null);
                  creatingNew.current = false;
                  setView(view === "new" ? backTo.current : "home");
                }
              }}
              angle={view === "doc" ? shownAngle : settings.angle === "rad" ? "RAD" : settings.angle === "deg" ? "DEG" : "GRAD"}
              onSelectPage={(u) => showPage(units(doc)[u]?.pages[0] ?? doc.active)}
              // A page with its own angle setting keeps it: the click changes only the document's.
              onToggleAngle={view === "doc" && ownAngle && ownAngle !== "Auto" ? undefined : () => {
                const next: Settings = { ...settings, angle: settings.angle === "rad" ? "deg" : settings.angle === "deg" ? "grad" : "rad" };
                setSettings(next);
                void engine.current?.applySettings(next);
              }}
              overlay={
                <>
                  {/* Dialogs first: a panel, the catalog or the palette opened over one draws on top. */}
                  {wizard && (
                    <WizardDialog
                      state={wizard}
                      onFocus={(i) => setWizard((w) => (w ? { ...w, focus: i, fresh: true, list: null } : w))}
                      // From the first field, so OK isn't taken for the button the keys are on.
                      onOk={() => wizardKey({ ...wizard, focus: 0 }, { k: "enter" })}
                      onAside={() => setWizard((w) => (w ? openAside({ ...w, focus: w.wizard.fields.length }) : w))}
                      onCancel={() => setWizard(null)}
                      onArrow={(i) =>
                        setWizard((w) => (w ? (wizardKeyPress({ ...w, focus: i, list: null }, { k: "right" }).state ?? w) : w))
                      }
                      onPick={(i) => setWizard((w) => (w ? wizardPick(w, i) : w))}
                      onHighlight={(i) => setWizard((w) => (w?.list ? { ...w, list: { ...w.list, sel: i } } : w))}
                      onCloseList={() => setWizard((w) => (w ? { ...w, list: null } : w))}
                      onButton={(i) => {
                        setWizard(null);
                        wizard.wizard.resolve?.({ button: i, values: wizard.values });
                      }}
                    />
                  )}
                  {finance && (
                    <FinanceSolver
                      state={finance}
                      digits={settings.digits}
                      onFocus={(i) => setFinance((f) => (f ? { ...f, focus: i, fresh: true, list: null } : f))}
                      onOpenList={() => setFinance((f) => (f ? (financeKeyPress({ ...f, focus: 7, list: null }, { k: "right" }).state ?? f) : f))}
                      onPick={(i) => setFinance((f) => (f ? financePick(f, i) : f))}
                      onHighlight={(i) => setFinance((f) => (f?.list ? { ...f, list: { ...f.list, sel: i } } : f))}
                      onCloseList={() => setFinance((f) => (f ? { ...f, list: null } : f))}
                    />
                  )}
                  <AnimatePresence>
                  {menu && (
                    <MenuOverlay
                      key="menu"
                      menu={menu.items}
                      state={menu.state}
                      onPick={pickMenu}
                      onHover={(path) => setMenu((m) => (m ? { ...m, state: { ...m.state, path } } : m))}
                    />
                  )}
                  </AnimatePresence>
                  {catalog && (
                    <CatalogOverlay state={catalog} onChange={setCatalog} onKey={handleKey} onResult={catalogResult} />
                  )}
                  {palette !== null && (
                    <TemplatePalette
                      index={palette}
                      onPick={(i) => {
                        const r = pickCell(i);
                        setPalette(r.index);
                        if (r.insert) pageKey({ k: "template", id: r.insert });
                        if (r.wizard) setWizard(openWizard(r.wizard));
                      }}
                    />
                  )}
                  {error && <ErrorDialog message={error} onClose={() => setError(null)} />}
                  {confirm && (
                    <MessageDialog
                      title={confirm.title}
                      lines={confirm.lines}
                      onClose={() => {
                        setConfirm(null);
                        confirm.ok();
                      }}
                      onCancel={confirm.title === "Status" || confirm.lines[0]?.startsWith("This") ? undefined : () => setConfirm(null)}
                      buttons={confirm.buttons?.map((b) => ({
                        label: b.label,
                        run: () => {
                          setConfirm(null);
                          b.run();
                        },
                      }))}
                    />
                  )}
                  {warning && <MessageDialog title="Warning" lines={warning} onClose={() => setWarning(null)} />}
                  {sliderPrompt && (
                    <SliderPrompt
                      ask={sliderPrompt}
                      onToggle={(i) =>
                        setSliderPrompt((a) => a && { ...a, focus: i, on: a.on.map((v, k) => (k === i ? !v : v)) })
                      }
                      onAnswer={(yes) => {
                        if (yes) createSliders(sliderPrompt.names.filter((_, i) => sliderPrompt.on[i]));
                        setSliderPrompt(null);
                      }}
                    />
                  )}
                </>
              }
            >
              {view === "home" && <HomeScreen sel={homeSel} hasRecent={recent.length > 0} hasCurrent={!isScratch || Boolean(pref<Cached | null>("current", null))} onPick={(s, act) => {
                setHomeSel(s);
                homeAction(act);
              }} />}
              {view === "browse" && (
                <BrowseScreen
                  rows={rows}
                  state={browse}
                  onSelect={(i) => setBrowse((b) => ({ ...b, sel: i }))}
                  onOpen={(i) => {
                    const r = rows[i];
                    if (!r) return;
                    setBrowse((b) => ({ ...b, sel: i, ...(r.folder ? { open: b.open.includes(r.path) ? b.open.filter((p) => p !== r.path) : [...b.open, r.path] } : {}) }));
                    if (!r.folder) openRow(r.path);
                  }}
                />
              )}
              {view === "doc" && sorter !== null && (
                <PageSorter doc={doc} sel={sorter} names={PAGE_APPS} onPick={(i, open) => (open ? (showPage(i), setSorter(null)) : setSorter(i))} />
              )}
              {view === "doc" && sorter === null && (
              <LayoutFrame doc={doc} renderOther={renderOther} splitting={splitting} onFocus={(id) => showPage(Math.max(0, doc.pages.findIndex((p) => p.id === id)))} onEmpty={askRegion}>
              {view === "doc" && page?.kind === "lists" && !page.table && (
                <ListsApp
                  page={page}
                  highlights={pageHighlights}
                  onSelect={(sel, block) => setLists((p) => ({ ...p, sel, edit: null, pick: undefined, block }))}
                />
              )}
              {view === "doc" && page?.kind === "lists" && page.table && (
                <FunctionTable
                  state={page.table}
                  fns={tableFnsOf(page)}
                  giac={engine.current?.giacIn(settings.angle) ?? null}
                  ready={engineReady}
                  onLine={onTableLine}
                  className="absolute inset-0"
                />
              )}
              {view === "doc" && page?.kind === "notes" && (
                <NotesApp
                  page={page}
                  apiRef={notesApi}
                  onChange={(paras) =>
                    update("notes", (p) => {
                      // A slider whose place was deleted from the text goes with it.
                      const placed = placedSliders(paras);
                      const was = placedSliders(p.paras);
                      const sliders = p.sliders?.filter((sl) => placed.has(sl.name) || !was.has(sl.name));
                      return { ...p, paras, ...(sliders ? { sliders } : {}) };
                    })
                  }
                  evaluate={notesEvaluate}
                  onReport={(text) => (text.startsWith("Error") ? setError(text) : setWarning([text.replace(/^Warning: /, "")]))}
                  {...sliderProps(setNotesSlider, page.sliders, (name) => notesApi.current?.removeSlider(name))}
                />
              )}
              {view === "doc" && page?.kind === "datastats" && (
                <DataStatsApp
                  page={page}
                  giac={engine.current?.giac ?? null}
                  ready={engineReady}
                  defined={defined}
                  toGiac={(text) => translate(parse(text), settings).giac}
                  onAxis={(axis) => runAction({ kind: "app", id: `dsAxis:${axis}` })}
                  onPage={setData}
                  // The page's own tidying after a change (a list dropped for another) is part of that change, not a step to undo.
                  onTidy={(fn) => updatePage(page.id, (p) => (p.kind === "datastats" ? { ...fn(p), xml: undefined } : p))}
                  onData={(changes) => void dataDragged(changes)}
                  onWindow={(w) => (dataWindow.current = w)}
                  onInfo={(info) => (dataInfo.current = info)}
                  caption={page.caption ?? listNames()[0]}
                  onSay={say}
                  pointer={dataPointer}
                  onCtxMenu={() => handleKey({ k: "ctxmenu" })}
                  {...sliderProps(setDataSlider, page.sliders)}
                />
              )}
              {view === "doc" && page?.kind === "geometry" && (
                <GeometryApp
                  page={withDigits(page, settings)}
                  highlights={pageHighlights}
                  onChange={setGeo}
                  onError={setError}
                  onAsk={askGeoAmount}
                  env={geoEnv}
                  angle={settings.angle}
                  onConditions={geoConditions}
                  pointer={geoPointer}
                  onCtxMenu={() => handleKey({ k: "ctxmenu" })}
                  {...sliderProps(setGeoSlider, page.sliders)}
                />
              )}
              {view === "doc" && (page?.kind === "graphs" || page?.kind === "geometry") && page.image && page.imageSel && (
                <PictureFrame
                  image={page.image}
                  // Under a Graphs page's top rule.
                  top={page.kind === "graphs" ? "top-[0.6cqw]" : "top-0"}
                  onMove={(to) => {
                    const moved = <P extends GraphsPage | GeometryPage>(p: P): P => (to ? { ...p, image: p.image && { ...p.image, ...to } } : { ...p, imageSel: undefined });
                    setGraphs(moved);
                    setGeo(moved);
                  }}
                />
              )}
              {view === "doc" && page?.kind === "unsupported" && <UnsupportedApp page={page} />}
              {view === "doc" && page?.kind === "python" && (
                <PythonEditor
                  page={page}
                  onChange={(source) => setPython((p) => ({ ...p, source }))}
                  editorRef={(el) => {
                    pyEditor.current = el;
                  }}
                />
              )}
              {view === "doc" && page?.kind === "program" && (
                <ProgramEditor
                  page={page}
                  onChange={(source) => setProgram((p) => ({ ...p, source, status: undefined }))}
                  editorRef={(el) => {
                    prgEditor.current = el;
                  }}
                />
              )}
              {view === "doc" && page?.kind === "pyshell" && (
                <>
                  <PythonShell page={page} prompt={py.prompt} status={py.status} />
                  {/* The drawing steps aside while input() waits for an answer in the Shell. */}
                  {py.canvas && py.prompt === null && <PythonCanvas ops={py.canvas} />}
                </>
              )}
              {view === "doc" && basicDraw && (
                <div className="absolute inset-0 z-20 flex flex-col bg-white" onMouseDown={() => basicDraw.done && setBasicDraw(null)}>
                  <div className="shrink-0 bg-[#333] px-[2cqw] py-[1.4cqw] font-casui text-[4.4cqw] text-white">{basicDraw.done ? "Finished" : "Running..."}</div>
                  <div className="relative flex-1">
                    <PythonCanvas ops={basicDraw.ops} label="Program drawing" />
                  </div>
                </div>
              )}
              {view === "doc" && page?.kind === "calculator" && (
                <CalculatorApp
                  page={page}
                  highlights={pageHighlights}
                  onPick={(entry, part, paste) =>
                    setCalc((p) => {
                      const q = { ...p, sel: { entry, part } };
                      return paste ? calcKey(q, { k: "enter" }).page : q;
                    })
                  }
                  onCaret={(entry, part, caret) => setCalc((p) => ({ ...p, sel: { entry, part, caret } }))}
                  onWarning={(entry) => setWarning(page.history[entry]?.warning ?? null)}
                  onCursor={(cursor) => setCalc((p) => ({ ...p, sel: null, edit: { row: p.edit.row, cursor } }))}
                  onSelect={(a, b) => setCalc((p) => ({ ...p, sel: null, edit: selectBetween(p.edit, a, b) }))}
                />
              )}
              {view === "doc" && page?.kind === "graphs" && page.view === "3d" && (
                <Graph3D
                  page={page}
                  giac={engine.current?.giacIn(graphAngleOf(page, settings.angle)) ?? null}
                  functions={definedFunctions(engine.current?.saved ?? [])}
                  ready={engineReady}
                  onTurn={(across, up) => setGraphs((g) => turn3d(g, across, up))}
                  {...sliderProps(setSlider, page.sliders)}
                  onView={(id) => setGraphs((g) => graph3dView(g, id))}
                  onCursor={(cursor) => setGraphs((g) => ({ ...g, edit: { row: g.edit.row, cursor } }))}
                  onSelect={(a, b) => setGraphs((g) => ({ ...g, edit: selectBetween(g.edit, a, b) }))}
                  onParams={() => void runGraphEffect(page, { plotParams: true })}
                />
              )}
              {view === "doc" && page?.kind === "graphs" && page.view !== "3d" && (
                <GraphsApp
                  page={graphShown(conditionedGraph(withDigits(page, settings)))}
                  frame={planeFrame(page)}
                  highlights={pageHighlights}
                  tableFns={page.table ? tableFnsOf(page) : undefined}
                  onTableLine={onTableLine}
                  tableGiac={engine.current?.giacIn(settings.angle) ?? null}
                  giac={engine.current?.giacIn(graphAngleOf(page, settings.angle)) ?? null}
                  ready={engineReady}
                  onSamples={(s) => (samples.current = s)}
                  onPoints={(p) => (fitPoints.current = p)}
                  onLists={() => (engine.current ? defineLists(engine.current, page, settings) : Promise.resolve(false))}
                  onFamilies={(families) => updatePage(page.id, (g) => (g.kind === "graphs" ? { ...g, families } : g))}
                  onFollow={(giac, cancelled) =>
                    void followMarks(giac, page, settings.mode === "approx", conicDecimal(page, settings)).then((now) => {
                      if (!cancelled() && now.size) updatePage(page.id, (g) => (g.kind === "graphs" ? { ...g, marks: g.marks.map((m) => now.get(m) ?? m) } : g));
                    })
                  }
                  onWindow={(window) => setGraphs((g) => withShownWindow(g, window))}
                  onToolX={onToolX}
                  onTraceStops={onTraceStops}
                  // A click off what's drawn lets that go too.
                  onPick={(o) => setGraphs((g) => ({ ...clickObj(g, o), ...(g.geo?.sel ? { geo: { ...g.geo, sel: null } } : {}) }))}
                  onHover={(t) => (graphHover.current = t)}
                  onContext={(t) => {
                    graphHover.current = t;
                    handleKey({ k: "ctxmenu" });
                  }}
                  onTextMove={(i, x, y) => setGraphs((g) => ({ ...g, texts: (g.texts ?? []).map((t, k) => (k === i ? { ...t, x, y } : t)) }))}
                  onShape={(n, text) => void runGraphEffect(page, { define: { n, text } })}
                  degrees={graphAngleOf(page, settings.angle) !== "rad"}
                  onMathDraw={(pts) => {
                    const rel = recognise(pts, page.window.xmax - page.window.xmin);
                    if (!rel) return;
                    const n = Math.max(0, ...(page.relations ?? []).map((r) => r.n)) + 1;
                    const row = astToRow(parse(rel));
                    const next = { ...page, edit: { row, cursor: { path: [], index: row.length } } };
                    void runGraphEffect(next, { relation: { n, text: rel } });
                  }}
                  onBox={(x, y, set) => setGraphs((g) => (!g.zoomBox ? g : set ? zoomBoxAt(g, x, y) : { ...g, zoomBox: { ...g.zoomBox, x, y } }))}
                  onToolFn={(n, pick) =>
                    setGraphs((g) =>
                      g.tool?.kind === "bounds"
                        ? { ...g, tool: { ...g.tool, fn: n, ...(pick ? { stage: "lower" as const, x: pick.x } : {}) } }
                        : g,
                    )
                  }
                  onConfirm={confirmTool}
                  onPlace={(x, y, done) => setGraphs((g) => ({ ...placeValue(g, x, y), ...(done ? { placing: undefined } : {}) }))}
                  onEditFn={(n) => setGraphs((g) => openEntry(g, n))}
                  onEditRel={(n) => setGraphs((g) => openRelation(g, n))}
                  onEditPar={(n, polar) => setGraphs((g) => (polar ? openPolar(g, settings.angle === "deg", n) : openParametric(g, settings.angle === "deg", n)))}
                  onEditSeq={(n) => setGraphs((g) => openSequence(g, n))}
                  onDESettings={() => graphAction("deSettings")}
                  onSlider={(name, value, final) => {
                    setSlider(name, (sl) => ({ ...sl, value }));
                    assign(name, value, final);
                    if (final) say(`${name} = ${value}`);
                  }}
                  onSliderTyped={(name, text) => void typedSlider(name, text, setSlider)}
                  onSliderPlace={(name, at) => setSlider(name, (sl) => ({ ...sl, at }))}
                  onSliderAction={(name, action) => {
                    const sl = page.sliders?.find((x) => x.name === name);
                    if (!sl) return;
                    if (action === "settings") setWizard(sliderSettings(sl));
                    else if (action === "animate") {
                      if (sl.animating) assign(name, sl.value, true);
                      setSlider(name, (x) => ({ ...x, animating: !x.animating }));
                    } else if (action === "minimize") setSlider(name, (x) => ({ ...x, minimized: !x.minimized }));
                    else setSlider(name, () => null);
                  }}
                  onCursor={(cursor) => setGraphs((g) => ({ ...g, edit: { row: g.edit.row, cursor } }))}
                  onSelect={(a, b) => setGraphs((g) => ({ ...g, edit: selectBetween(g.edit, a, b) }))}
                />
              )}
              {view === "doc" && page?.kind === "graphs" && page.view !== "3d" && !page.table && (page.geo?.objects.length || page.geo?.tool || planeFrame(page)) ? (
                <GeometryApp
                  key={`graphgeo${page.id}`}
                  page={geoOfGraph(withDigits(page, settings))}
                  angle={settings.angle}
                  env={{ ...geoEnv, ...Object.fromEntries((page.sliders ?? []).map((sl) => [sl.name, sl.value])) }}
                  overlay={{
                    ...graphSurfaces(page),
                    idle: !page.tool && !page.zoomBox && !page.mathDraw,
                    onZoom: (about, out) => setGraphs((g) => withShownWindow(g, wheelZoom(shownWindow(g), about.x, about.y, out))),
                    onView: (v) =>
                      setGraphs((g) => {
                        if (g.view === "plane") return { ...g, plane: { ...g.plane, ...v } };
                        const dy = v.y - (g.window.ymin + g.window.ymax) / 2;
                        return { ...g, window: { ...g.window, xmin: v.x - v.w / 2, xmax: v.x + v.w / 2, ymin: g.window.ymin + dy, ymax: g.window.ymax + dy } };
                      }),
                  }}
                  onChange={setGraphGeo}
                  pointer={geoPointer}
                  onCtxMenu={() => handleKey({ k: "ctxmenu" })}
                  onError={setError}
                  onAsk={askGeoAmount}
                />
              ) : null}
              </LayoutFrame>
              )}
              {status === "loading" && (
                <Notice>
                  <TextShimmer className="text-casLabel">Loading</TextShimmer>
                </Notice>
              )}
              {long && status !== "loading" && !asked && (
                <Notice>
                  <TextShimmer className="text-casLabel">Working. Esc stops it</TextShimmer>
                </Notice>
              )}
              {status === "failed" && (
                <Notice>
                  The maths engine didn&apos;t load{engine.current?.lastError ? ` (${engine.current.lastError})` : ""}. Reload the page to try again.
                  {!PTT && (
                    <>
                      {" "}
                      <a href={bugReportUrl(pageApp)} target="_blank" rel="noopener" className="pointer-events-auto underline underline-offset-2">
                        Report a bug<span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    </>
                  )}
                </Notice>
              )}
            </Screen>,
            screenHost,
            )}
          </div>
            <div ref={strip} className="max-lg:mt-2">
              <ScreenStrip
                label={pageLabel(doc, doc.active)}
                share={
                  // Share sits under the screen where the layout has no other place for it.
                  (layout === "studio" || layout === "split" || layout === "deck" || (narrow && (layout === "graphite" || layout === "dock"))) && (
                    <>
                      {share({ side: narrow ? "bottom" : "top", iconOnly: narrow && (layout === "graphite" || layout === "dock") })}
                      {narrow && (layout === "graphite" || layout === "dock") && more({ side: "bottom" })}
                    </>
                  )
                }
              >
                {(layout === "deck" || (narrow && (layout === "graphite" || layout === "dock"))) && icons({ size: narrow ? 24 : 22 })}
                {layout === "deck" && !narrow && slotShown && <KeysButton onClick={() => surfaceFor(slotShown)("min")} />}
              </ScreenStrip>
            </div>
          </div>
          {/* Show Keypad off hides it on large screens only: a phone has no other way to type. */}
          {/* A phone on its side: the keypad takes the width the screen leaves, and scrolls within the height of the screen and its strip. */}
          <div
            className={cn(
              "@container lg:w-[min(24rem,calc(var(--cas-h)/2.1))] lg:shrink-0 sideways:max-h-[calc(var(--cas-h)+2.75rem)] sideways:min-w-0 sideways:flex-1 sideways:overflow-y-auto sideways:[&>[role=group]]:mt-0",
              !setup.showKeypad && "lg:hidden",
              layout === "deck" && "relative lg:w-full lg:shrink",
            )}
          >
            {/* Deck: an add-on opens in the keypad's place, the keys dropping away as it rises (addons/kit/panel.tsx). */}
            <motion.div
              animate={layout === "deck" && !narrow && slotShown ? { y: 40, opacity: 0 } : { y: 0, opacity: 1 }}
              transition={{ y: LAYOUT_SPRING, opacity: { duration: 0.2 } }}
              inert={layout === "deck" && !narrow && Boolean(slotShown)}
              className={cn(layout === "deck" && "lg:mx-auto lg:max-w-[30rem]")}
            >
            <Keypad
              {...keypadProps}
              compact={layout === "deck" ? !narrow || setup.keypadStyle === "Compact" : narrow && setup.keypadStyle === "Compact"}
              {...(touch
                ? {
                    deviceKeyboard: deviceKbUp,
                    onDeviceKeyboard: () => {
                      pointerFocus.current = true;
                      if (document.activeElement === deviceKb.current) root.current?.focus({ preventScroll: true });
                      else deviceKb.current?.focus({ preventScroll: true });
                    },
                  }
                : {})}
            />
            </motion.div>
            {layout === "deck" && !narrow && <div ref={setSlotEl} className="pointer-events-none absolute inset-0 z-10" />}
          </div>
          {/* The device keyboard's text box: its keys reach onKeyDown like a real keyboard's; what arrives only as text
              (Android's keyboards) is replayed as keys. 16px so iOS doesn't zoom in on it. */}
          {touch && (
            <input
              ref={deviceKb}
              aria-hidden
              tabIndex={-1}
              type="text"
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="enter"
              className="pointer-events-none fixed left-0 top-0 h-px w-px text-[16px] opacity-0"
              onFocus={() => setDeviceKbUp(true)}
              onBlur={(e) => {
                setDeviceKbUp(false);
                e.currentTarget.value = deviceKbText.current = "";
              }}
              onInput={(e) => {
                const el = e.currentTarget;
                const ks = typedKeys(deviceKbText.current, el.value);
                deviceKbText.current = el.value;
                // A word being composed stays in the box until it's done, so the keyboard can keep changing it.
                if (!(e.nativeEvent as InputEvent).isComposing) el.value = deviceKbText.current = "";
                if (!ks.length) return;
                tapped(ks);
                handleKeys(ks);
              }}
              onCompositionEnd={(e) => {
                e.currentTarget.value = deviceKbText.current = "";
              }}
            />
          )}
        </DefinedNames.Provider>
      </div>
      {/* Paper: the add-ons' index tabs on the device's right edge, and the page an add-on pulls out from behind it. */}
      {layout === "paper" && !narrow && (
        <>
          {/* Put away, the page waits behind the device rather than past the window's edge, where it would scroll sideways. */}
          <motion.div ref={setSlotEl} initial={false} animate={{ x: slotShown ? 0 : -324 }} transition={LAYOUT_SPRING} className="pointer-events-none absolute top-5 bottom-5 left-full -z-10 -ml-4 w-[340px]" />
          {!PTT && (
            <motion.div animate={{ x: slotShown ? 324 : 0 }} transition={LAYOUT_SPRING} className="absolute top-12 left-full -z-20">
              <PaperTabs addons={addons} isOpen={addonOpen} onToggle={toggleAddon} onBrowse={() => setAddonsOpen(true)} />
            </motion.div>
          )}
        </>
      )}
      </motion.div>
      {/* The links sit to the left, so a docked panel never covers them. */}
      <Footer app={pageApp} className="[&>div]:justify-start" />
      {layout === "split" && !narrow && (
        <SplitPane
          className="fixed top-14 right-0 bottom-0 z-20 w-[26rem]"
          addons={addons}
          open={openPanels}
          shown={slotShown}
          onPick={(id) => {
            if (surfaces[id] !== "panel") surfaceFor(id)("panel");
            setFront(id);
          }}
          onOpen={toggleAddon}
          onBrowse={() => setAddonsOpen(true)}
          slotRef={setSlotEl}
        />
      )}
      {/* Graphite: an activity bar down the window's left edge, the add-ons at its top and the machine at its foot. */}
      {layout === "graphite" && !narrow && (
        <nav aria-label="Activity" className="dark fixed inset-y-0 left-0 z-30 flex w-14 flex-col items-center gap-1 border-r border-white/[0.07] bg-[#0f1011] py-3 font-sans text-foreground">
          <img src="/icon.svg" alt="" className="mb-3 size-7 rounded-[8px]" />
          {icons({ column: true, size: 28, side: "right" })}
          <div className="mt-auto flex flex-col items-center gap-1">
            {handheldEl(false, "right")}
            {profilesEl({ label: "icon", side: "top", align: "start", className: "border-transparent" })}
            <SettingsButton side="right" onClick={() => setSettingsOpen(true)} />
            {more({ side: "top", align: "start", handheld: false })}
          </div>
        </nav>
      )}
      {/* Rail: the labelled sidebar, folded to its icons below 1280px. */}
      {layout === "rail" && !narrow && (
        <motion.aside
          animate={{ width: railWidth }}
          transition={LAYOUT_SPRING}
          className="fixed inset-y-0 left-0 z-30 overflow-hidden border-r border-white/[0.07] bg-[#14110f]"
        >
          {railNav(railWide, false)}
        </motion.aside>
      )}
      {/* Graphite's and Rail's column: an add-on opens between the bar and the calculator, pushing it right. */}
      {(layout === "graphite" || layout === "rail") && !narrow && (
        <div ref={setSlotEl} className="pointer-events-none fixed top-2 bottom-2 z-20 w-[352px]" style={{ left: (layout === "graphite" ? 56 : railWidth) + 8 }} />
      )}
      {/* Dock: every control in one dock at the foot of the window; an add-on rises out of its icon into a window over it. */}
      {layout === "dock" && !narrow && (
        <>
          <div ref={setSlotEl} className="pointer-events-none fixed top-6 right-6 bottom-28 z-30 w-[380px]" />
          <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center">
            <div className="dark pointer-events-auto flex items-center gap-1 rounded-2xl border border-white/[0.1] bg-[#161719] px-2 py-1.5 font-sans text-foreground shadow-[0_0_0_1px_rgba(255,255,255,0.04),0_16px_48px_rgba(0,0,0,0.5)]">
              {PTT && <PttPill test={PTT} />}
              {icons({ size: 40, side: "top", tile: "size-12 hover:-translate-y-0.5" })}
              <span aria-hidden className="mx-1 h-8 w-px bg-white/[0.1]" />
              {share({ side: "top", iconOnly: true })}
              {profilesEl({ label: "icon", side: "top", className: "border-transparent" })}
              <SettingsButton side="top" onClick={() => setSettingsOpen(true)} />
              {more({ side: "top" })}
            </div>
          </div>
        </>
      )}
      {/* Rail on a phone: the sidebar as a drawer from the left, over the page. */}
      <AnimatePresence>
        {layout === "rail" && narrow && drawer && (
          <>
            <motion.div key="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="fixed inset-0 z-40 bg-black/50" onClick={() => setDrawer(false)} />
            <motion.aside key="drawer" initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={LAYOUT_SPRING} className="fixed inset-y-0 left-0 z-50 w-[82%] max-w-80 border-r border-white/[0.07] bg-[#14110f]">
              {railNav(true, true)}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
      {/* A phone's add-ons: a sheet over the keypad (Studio, Deck), or Split's page under its tabs. */}
      {narrow && <div ref={setSlotEl} className={cn("pointer-events-none fixed inset-x-0 bottom-0", layout === "split" ? "z-30" : "z-40")} style={slotPlace} />}
      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          const behind = page?.kind === "graphs" || page?.kind === "geometry";
          (behind ? shrinkImage(f, PAGE_SIDE, true) : shrinkImage(f))
            .then(({ src, aspect }) => {
              if (!page) return;
              // As tall as it should be for this page, which a Page Layout makes narrower or lower.
              const pageAspect = pageShape(geometryRegion(doc.groups, page.id));
              if (behind) {
                const { aspect: _, ...at } = placeImage(aspect, pageAspect);
                const image = { src, ...at, h: (at.w * aspect) / pageAspect };
                setGraphs((p) => ({ ...p, image, imageSel: true, tool: null, editing: null }));
                setGeo((p) => ({ ...p, image, imageSel: true, tool: null, mode: null, sel: null }));
              }
              setData((p) => ({ ...p, image: { src, ...placeImage(aspect, pageAspect), page: true }, imageSel: true }));
              say("Image inserted and selected: the arrows move it, plus and minus size it, Esc lets it go.");
            })
            .catch((err: Error) => setError(`Error: Couldn't insert the image: ${err.message}`));
        }}
      />
      <input
        ref={uploadInput}
        type="file"
        multiple
        accept=".tns,.zip,.py,.axiom"
        className="hidden"
        onChange={(e) => {
          void upload(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs">
          <div className="rounded-3xl border border-white/18 bg-[#181818] px-8 py-6 text-center text-[15px] font-medium text-neutral-200 shadow-[0_4px_24px_-4px_rgba(0,0,0,0.5)]">
            Drop files to add them to My Documents
            <div className="mt-1 text-[13px] text-neutral-500">.tns and .axiom documents, .py programs, or a zip of a whole folder or a backup</div>
          </div>
        </div>
      )}
    </div>
    {/* On every screen, so the shortcut never does nothing: off a document it says why the list is empty. */}
    {/* On every screen, so the shortcut never does nothing: off a document it says why the list is empty.
        Its own settings (alias, shortcut, hide) are worked from inside it, with the keyboard. */}
    <CommandPalette
      items={commands}
      open={commandsOpen}
      onOpenChange={setCommandsOpen}
      shortcut="shift+k"
      placeholder="Search commands and menus…"
      emptyMessage={view === "doc" ? undefined : "Open a document to search its commands."}
      recent="axiom-command-palette"
      settingsItems={settingsCommands}
      onAlias={(id, alias) => savePalettePrefs(withAlias(palettePrefs, id, alias))}
      onHotkey={(id, combo) => savePalettePrefs(withHotkey(palettePrefs, id, combo))}
      onHide={(id, hidden) => savePalettePrefs(withHidden(palettePrefs, id, hidden))}
      checkHotkey={checkHotkey}
    />
    <KeypadChoice
      open={askKeypad && status !== "loading" && !splash}
      setup={setup}
      onDone={(choice) => {
        if (choice) applySetup({ ...setup, ...choice });
        setPref("keypadAsked", true);
        setAskKeypad(false);
      }}
    />
    <PythonPrompt
      open={pyAsk !== null}
      onDone={(on) => {
        const go = pyAsk;
        setPyAsk(null);
        if (on) go?.();
      }}
    />
    <SettingsPanel
      open={settingsOpen}
      onOpenChange={(o) => {
        setSettingsOpen(o);
        if (!o) setAtBackup(false);
      }}
      onDownloadBackup={downloadBackup}
      atBackup={atBackup}
      setup={setup}
      onChange={applySetup}
      extraShortcuts={settingsOpen ? ext.shortcuts() : []}
      theme={theme}
      onPickTheme={pickTheme}
    />
    <ChangelogPanel
      open={changelog !== null}
      onOpenChange={(o) => !o && setChangelog(null)}
      {...(changelog ? { at: changelog.at, single: changelog.single } : {})}
      onOpenAddon={(id) => {
        setChangelog(null);
        setAddonsAt(id);
        setAddonsOpen(true);
      }}
    />
    {!PTT && <HandheldPanel open={handheldOpen} onOpenChange={setHandheldOpen} onOpenDoc={openFromHandheld} onCopyDoc={copyFromHandheld} current={currentOutgoing} />}
    {!PTT && linkAddon && (
      <AddonLinkBanner
        a={linkAddon}
        open={linkDismissed !== linkWanted}
        onOpen={() => {
          cue("open");
          setAddonsAt(linkWanted);
          setAddonsOpen(true);
        }}
        onDismiss={() => setLinkDismissed(linkWanted)}
      />
    )}
    {!PTT && (
      <AddonsPanel
        open={addonsOpen}
        onOpenChange={(o) => {
          setAddonsOpen(o);
          if (!o) setAddonsAt(null);
        }}
        {...(addonsAt ? { at: addonsAt } : {})}
        {...(linkWanted ? { wanted: linkWanted } : {})}
        installed={addonIds}
        onChange={(ids) => {
          setAddonIds(ids);
          setSurfaces((s) => Object.fromEntries(Object.entries(s).filter(([id]) => ids.includes(id))));
          // The link's add-on has arrived: off the store, and the add-on takes the link.
          if (linkWanted && ids.includes(linkWanted)) {
            setLinkWanted(null);
            setAddonsOpen(false);
            setAddonsAt(null);
          }
        }}
        onOpen={(id) => {
          setAddonsOpen(false);
          openAddon(id);
        }}
      />
    )}
    {addons.map((a) => {
      const Addon = modules[a.id]?.default;
      return (
        Addon && (
          <PanelWindow.Provider key={a.id} value={{
              minimized: surfaces[a.id] === "min",
              minimize: () => surfaceFor(a.id)("min"),
              dock: (px: number, side: "left" | "right" = "right") =>
                setDocked((d) => (d[a.id]?.px === px && d[a.id]?.side === side ? d : { ...d, [a.id]: { px, side } })),
              slot: slot && slotEl
                ? { el: slotEl, kind: slot, shown: slotShown === a.id, enter: slotEnter(layout), anchor: `[data-addon-icon="${a.id}"]`, tone: layout === "paper" ? "light" : "dark" }
                : null,
            }}>
            <Addon {...propsFor(a)} />
          </PanelWindow.Provider>
        )
      );
    })}
    {/* Minimised panels: a tab each along the bottom edge, out of the calculator's way. */}
    {tabs && (
      <div className="dark pointer-events-none fixed right-3 bottom-0 z-40 flex gap-1.5 font-sans">
        <AnimatePresence>
          {addons
            .filter((a) => surfaces[a.id] === "min")
            .map((a) => (
              <motion.button
                key={a.id}
                layout
                // Rises as the panel shrinks into it (kit/panel.tsx), and drops as the panel grows back out.
                initial={{ y: "100%" }}
                animate={{ y: 0, transition: { type: "spring", duration: 0.35, bounce: 0.2, delay: 0.12 } }}
                exit={{ y: "100%", transition: { type: "spring", duration: 0.25, bounce: 0 } }}
                onClick={() => (cue("open"), surfaceFor(a.id)("panel"))}
                aria-label={`Show ${a.name}`}
                className="pointer-events-auto flex h-8 max-w-44 items-center gap-2 rounded-t-xl border border-b-0 border-white/[0.08] bg-[#141414]/95 pr-3 pl-1.5 text-xs text-foreground backdrop-blur-xl transition-colors hover:bg-[#1f1f1f]"
              >
                <AddonIcon id={a.id} size={20} />
                <span className="truncate">{a.name}</span>
              </motion.button>
            ))}
        </AnimatePresence>
      </div>
    )}
    <LoadingScreen status={status} progress={progress} pill={enginePill} onCover={setSplash} />
    </MotionConfig>
  );
}

/** Whether Esc has something to cancel on the page (a selection, a tool, an entry line, a cell, a running program). */
// Press-to-Test's switched-off commands, for every evaluate() (state/ptt.ts, engine/restrict.ts).
setBlocked(blockedCommands(PTT));
const NO_FILES = "Files can't be brought in during Press-to-Test.";

/** Start Press-to-Test: the page reloads into the test's own storage. */
function enterTest(p: PressToTest) {
  if (setPtt(p)) window.location.reload();
  else toast.error("The browser didn't allow keeping the test's state, so Press-to-Test couldn't start.");
}

/** End Press-to-Test: what was made during it goes, and the page reloads with the student's own documents. */
async function endTest() {
  await files.clearTestFiles().catch(() => undefined);
  clearTestPrefs();
  setPtt(null);
  window.location.reload();
}

/** The functions of a problem's Graphs pages, for a function table. */
function problemFunctions(doc: CasDocument, problem: number): TableFn[] {
  return doc.pages.flatMap((p) => (p.kind === "graphs" && problemOf(p) === problem ? graphFunctions(p) : []));
}

function pageTakesEsc(page: Page | undefined, py: { status: PyStatus; canvas: DrawOp[] | null }): boolean {
  switch (page?.kind) {
    case "calculator":
      return page.sel !== null;
    case "graphs":
      return Boolean(page.table && page.tableFocus) || page.tool !== null || page.editing !== null || page.pick !== undefined || Boolean(page.geo?.tool || page.geo?.sel || page.geo?.mode || page.zoomBox || page.mathDraw || page.pathPlot || page.selected || page.imageSel || page.placing || (page.view === "3d" && page.view3d?.mode));
    case "geometry":
      return Boolean(page.tool || page.sel || page.mode || page.multi?.length || page.imageSel);
    case "datastats":
      return dataTakesEsc(page);
    case "lists":
      return page.edit !== null || Boolean(page.mode || page.pick || page.table?.resize || page.table?.edit || page.table?.pick !== undefined);
    case "pyshell":
      return py.status === "running" || py.canvas !== null || page.input !== "";
    default:
      return false;
  }
}

/** A Graphs page's construction as the Geometry view and keys take it: no grid or axes of its own. Its settings are the page's, and its view, in Plane Geometry, what's shown of the plane. */
const geoOfGraph = (g: GraphsPage): GeometryPage => ({
  kind: "geometry",
  id: g.id,
  gsettings: g.gsettings,
  ...(g.view === "plane" ? { view: g.plane ?? PLANE_VIEW } : {}),
  objects: g.geo?.objects ?? [],
  tool: g.geo?.tool ?? null,
  sel: g.geo?.sel ?? null,
  mode: g.geo?.mode ?? null,
  traced: g.geo?.traced,
  traceErased: g.geo?.traceErased,
  pinned: g.geo?.pinned,
});

/** The same, with only what the page's view shows: in Plane Geometry, its plane's. */
const geoShown = (g: GraphsPage): GeometryPage => {
  const p = geoOfGraph(g);
  const off = showsPlane(g) ? offPlane(p.objects) : null;
  return off ? { ...p, objects: p.objects.filter((o) => !off.has(o.id)) } : p;
};

/** The analytic window's frame, on a Graphs page in Plane Geometry that shows it. */
const planeFrame = (g: GraphsPage): PlaneFrame | undefined => (g.view === "plane" && !showsPlane(g) ? (g.plane?.frame ?? PLANE_FRAME) : undefined);
/** What of its two surfaces a Graphs page shows, for what's drawn on them (GeometryApp's overlay). */
function graphSurfaces(g: GraphsPage) {
  const { xmin, xmax, ymin, ymax } = g.window;
  const plane = g.plane ?? PLANE_VIEW;
  if (g.view !== "plane") return { view: { x: (xmin + xmax) / 2, y: (ymin + ymax) / 2, w: xmax - xmin, h: ymax - ymin }, plane: false, under: plane, pictured: Boolean(g.image) };
  const frame = planeFrame(g);
  return { view: { x: plane.x, y: plane.y, w: plane.w }, plane: true, pictured: Boolean(g.image), ...(frame ? { frame: { ...frame, window: g.window } } : {}) };
}
/** A Graphs page as its view draws the graph: the range it shows, ticked for the frame it's in, and in Plane Geometry alone without what Analyze Graph marked. */
function graphShown(g: GraphsPage): GraphsPage {
  const f = planeFrame(g);
  if (f) return { ...g, window: framedWindow(g.window, { w: f.xmax - f.xmin, h: f.ymax - f.ymin }) };
  return showsPlane(g) ? { ...g, window: shownWindow(g), marks: [] } : g;
}
/** A Graphs page with the range it shows (shownWindow) changed by a drag or a zoom. */
const withShownWindow = (g: GraphsPage, window: GraphWindow): GraphsPage =>
  showsPlane(g) ? { ...g, plane: { ...g.plane, x: (window.xmin + window.xmax) / 2, y: (window.ymin + window.ymax) / 2, w: window.xmax - window.xmin } } : { ...g, window: planeFrame(g) ? withAutoScales(window) : window };

/** Whether a media query matches, kept up to date. */
function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", changed);
      return () => m.removeEventListener("change", changed);
    },
    () => window.matchMedia(query).matches,
  );
}

const PAGE_APPS: Record<Page["kind"], string> = {
  calculator: "Calculator",
  graphs: "Graphs",
  lists: "Lists & Spreadsheet",
  datastats: "Data & Statistics",
  python: "Python",
  pyshell: "Python Shell",
  program: "Program Editor",
  notes: "Notes",
  geometry: "Geometry",
  unsupported: "Unsupported",
};

/** A Python menu item that types its text (its label, unless given). */
const py = (label: string, text = label): MenuItem => ({ label, action: { kind: "insert", text } });

/** The menu key in the Python editor, as the handheld lists it; what Axiom's editor can't do yet is greyed. */
const PYTHON_MENU: Menu = [
  menuSub("Actions", [menuApp("New...", "addPython"), menuOff("Open..."), menuOff("Create Copy..."), menuOff("Rename..."), menuOff("Close"), menuOff("Settings..."), menuOff("Install as Python module")]),
  menuSub("Run", [menuApp("Run (Ctrl+R)", "pyRun"), menuOff("Check Syntax & Save (Ctrl+B)"), menuApp("Go to Shell", "addShell")]),
  menuSub("Edit", [
    menuOff("Indent (TAB)"),
    menuOff("Dedent (Shift +TAB)"),
    menuOff("Comment/Uncomment (Ctrl+T)"),
    py("Insert Multi-line String", '"""\n\n"""'),
    menuRule(menuOff("Find... (Ctrl+F)")),
    menuOff("Replace... (Ctrl+H)"),
    menuRule(menuOff("Go to Line... (Ctrl+G)")),
    menuOff("Insert Line Above"),
    menuOff("Paste Line Below"),
    menuOff("Go to Next Line (Ctrl+Enter)"),
  ]),
  menuSub("Built-ins", [
    menuSub("Functions", [py("def function():", "def f(x):\n    return "), py("return", "return ")]),
    menuSub("Control", [
      py("if..", "if :\n    "),
      py("if..else..", "if :\n    \nelse:\n    "),
      py("if..elif..else..", "if :\n    \nelif :\n    \nelse:\n    "),
      py("for index in range(size):", "for i in range(10):\n    "),
      py("for index in range(start,stop):", "for i in range(0,10):\n    "),
      py("for index in range(start,stop,step):", "for i in range(0,10,1):\n    "),
      py("for index in list:", "for i in :\n    "),
      py("while..", "while :\n    "),
      py("elif:", "elif :\n    "),
      py("else:", "else:\n    "),
    ]),
    menuSub("Ops", [py("x=y", "="), py("x==y", "=="), py("x!=y", "!="), py("x>y", ">"), py("x>=y", ">="), py("x<y", "<"), py("x<=y", "<="), py("and", " and "), py("or", " or "), py("not", "not "), py("True"), py("False")]),
    menuSub("Lists", [
      py("[]"),
      py("list()"),
      py("len()"),
      py("max()"),
      py("min()"),
      py(".append()"),
      py(".remove()"),
      py("range(start,stop,step)", "range(0,10,1)"),
      py("for index in range(start,stop,step)", "for i in range(0,10,1):\n    "),
      py(".insert()"),
      py(".split()"),
      py("sum()"),
      py("sorted()"),
      py(".sort()"),
    ]),
    menuSub("Type", [py("int()"), py("float()"), py("round(x,ndigits)", "round()"), py("str()"), py("complex()"), py("type()")]),
    menuSub("I/O", [py("print()"), py("input()"), py("eval()"), py(".format()")]),
  ]),
  menuRule(
    menuSub("Math", [
      py("from math import *", "from math import *\n"),
      menuSub("Const", [py("e"), py("pi")]),
      menuSub("Trig", [py("radians()"), py("degrees()"), py("sin()"), py("cos()"), py("tan()"), py("asin()"), py("acos()"), py("atan()"), py("atan2(y,x)", "atan2()")]),
      py("fabs()"),
      py("sqrt()"),
      py("exp()"),
      py("pow(x,y)", "pow()"),
      py("log(x,base)", "log()"),
      py("fmod(x,y)", "fmod()"),
      py("ceil()"),
      py("floor()"),
      py("trunc()"),
      py("frexp()"),
    ]),
  ),
  menuSub("Random", [
    py("from random import *", "from random import *\n"),
    menuRule(py("random()")),
    py("uniform(min,max)", "uniform()"),
    py("randint(min,max)", "randint()"),
    py("choice(sequence)", "choice()"),
    py("randrange(start,stop,step)", "randrange()"),
    py("seed()"),
  ]),
  menuRule(menuSub("TI PlotLib", [py("import ti_plotlib as plt", "import ti_plotlib as plt\n"), menuRule(menuOff("Setup")), menuOff("Draw"), menuOff("Properties")])),
  menuOff("TI Hub"),
  menuOff("TI Rover"),
  menuSub("More Modules", [
    menuOff("Complex Math"),
    menuOff("Time"),
    menuSub("TI System", [py("from ti_system import *", "from ti_system import *\n")]),
    menuSub("TI Draw", [py("from ti_draw import *", "from ti_draw import *\n")]),
    menuOff("TI Image"),
  ]),
  menuSub("TI Draw", [py("from ti_draw import *", "from ti_draw import *\n"), menuRule(menuOff("Shape")), menuOff("Control")]),
];
const SHELL_MENU: Menu = [menuApp("Clear History", "pyClear")];

/** The least a phone's sheet of an add-on is given, in px: its header and something under it. */
const SHEET_MIN = 240;

/**
 * A layout's sizes (screen/layouts.tsx): the screen as tall as the window allows, and no wider than the
 * room the layout leaves (`room`, the window less a docked panel or Split's pane), with the keypad beside it
 * shrinking with it, so a narrower room shrinks the whole calculator and never leaves a gap under the screen.
 * Beside: the keypad is min(24rem, h/2.1) wide, so the device is that + 4h/3 + its padding and gap; solved for h.
 */
function layoutSizes(layout: Layout, dock: number, narrow: boolean): Record<string, string> {
  if (narrow) return {};
  const room = `(100vw - ${dock}px - 3rem)`;
  if (layout === "deck")
    // Under: the compact keypad fits its keys to the window's foot but never below 30px a row, which makes it
    // about 26.5rem tall; with the header, the strip and the device's padding (12rem) the screen gets the rest.
    return { "--cas-h": `max(16rem, min(calc(100dvh - 39rem), calc((${room} - 2.5rem) * 0.75), 30rem))` };
  const w = `(${room} - 3.75rem)`;
  // The height the page's chrome takes: the header, the strip and the footer; Desk's toolbar and Dock's dock more.
  const chrome = layout === "dock" ? "20rem" : layout === "desk" ? "18rem" : "15rem";
  return {
    "--cas-h": `min(calc(100dvh - ${chrome}), max(calc(${w} * 0.5526), calc((${w} - 24rem) * 0.75)))`,
    "--cas-kp": "calc(min(24rem, var(--cas-h) / 2.1) + 1.25rem)",
  };
}
