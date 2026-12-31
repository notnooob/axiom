// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Every add-on Axiom offers, in one place: what the store (addons-panel.tsx)
 * shows (name, author, category, words, icon, screenshots), what each may
 * do, and which ones this browser has installed. An add-on's code is a chunk
 * of its own, loaded by `load` only once it's installed; the service worker
 * keeps it for offline use alongside the core (scripts/precache.mjs splits
 * the build by the `features/cas/addons/<id>/addon.tsx` entries, so `id` must name
 * that folder). Its icon and colour are marks.ts's, under the same id.
 * Screenshots are `features/cas/addons/<id>/screenshots/1.webp`, 2.webp …, shown
 * in that order (scripts/make-addon-shots.mjs makes them).
 */
import {
  Accessibility,
  AudioLines,
  Blocks,
  BookOpenText,
  Bot,
  CalendarClock,
  Cable,
  Camera,
  CheckCheck,
  Clapperboard,
  ClipboardCheck,
  Copy,
  CornerDownLeft,
  FileCode2,
  FileDown,
  Files,
  Flame,
  Gauge,
  GitCompareArrows,
  GraduationCap,
  Headphones,
  ImageDown,
  Keyboard,
  Lightbulb,
  ListChecks,
  ListMusic,
  Menu,
  MonitorPlay,
  MonitorSmartphone,
  MousePointer2,
  Palette,
  PanelsLeftBottom,
  Presentation,
  Printer,
  Quote,
  RotateCcw,
  Search,
  Play,
  Share2,
  ShieldCheck,
  Sparkles,
  Target,
  Undo2,
  Usb,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { cacheAddons } from "@/src/offline";
import { pref, setPref } from "../state/persist";
import type { PressToTest } from "../state/ptt";
import type { AddonModule, Permission } from "./api";

/** The store's shelves. One with no add-ons isn't shown. */
export const CATEGORIES = {
  ai: { name: "AI", icon: Sparkles, blurb: "Help from a model you choose, with your own key." },
  study: { name: "Study", icon: GraduationCap, blurb: "Practice, revision and reference beside the calculator." },
  teaching: { name: "Teaching", icon: Presentation, blurb: "Make, show and mark work with a class." },
  access: { name: "Accessibility", icon: Accessibility, blurb: "Other ways to read and enter maths." },
  share: { name: "Export & share", icon: Share2, blurb: "Your documents in other forms and places." },
  hardware: { name: "Hardware", icon: Usb, blurb: "Working with real calculators and devices." },
} as const satisfies Record<string, { name: string; icon: LucideIcon; blurb: string }>;

export type Category = keyof typeof CATEGORIES;

/** A block under Features on an add-on's page. */
export type Feature = { icon: LucideIcon; title: string; body: string };

export type AddonEntry = {
  id: string;
  name: string;
  /** Shown as "by …". */
  author: string;
  category: Category;
  /** One line, under its name in lists. */
  tagline: string;
  /** A short overview for its page: paragraphs split by a blank line, with **bold**, *italic* and `code`. */
  about: string;
  /** What it does, a block each, under Features. */
  features: Feature[];
  /** In the store's Featured banner. */
  featured?: boolean;
  /**
   * Counts shown in the store, only when present. Nothing in Axiom counts
   * installs or likes (no server: AGENTS.md), so these stay empty until a
   * source for them exists; a student's own like is kept in this browser.
   */
  stats?: { installs?: number; likes?: number };
  /** A button of its own in the header (the Add-ons menu opens every installed one). */
  button?: string;
  /** What it may do, each with the reason shown in the store. */
  permissions: { p: Permission; why: string }[];
  /** Who "network" lets it talk to, in words for the student. */
  hosts?: string[];
  /**
   * Everything it keeps in the browser, deleted if the student asks when
   * removing it. what: those things in words ("its chats …"), for that box.
   */
  data: { what?: string; prefs?: string[]; local?: string[]; idb?: string[] };
  /** A link this add-on opens (its #fragment prefix): a student without it is told to install it. */
  link?: string;
  /** Switched off by this Press-to-Test. */
  blocked?: (ptt: PressToTest) => boolean;
  load: () => Promise<AddonModule>;
};

/** Study and teaching aids have no place in a test. */
const inTests = () => true;

export const ADDONS: AddonEntry[] = [
  {
    id: "ai",
    name: "Assistant",
    author: "Axiom",
    category: "ai",
    tagline: "An AI tutor that works the calculator with you",
    about:
      "Ask about your maths and get an answer **beside the calculator**, worked on the calculator itself so you can see how.\n\nIt uses *your own key* from Anthropic, OpenAI, Google or any OpenAI-compatible service. Messages go straight from this browser to that provider, and nowhere else.",
    features: [
      { icon: Bot, title: "Works the calculator", body: "Reads the screen and your document, then presses the keys and menus it explains, so you can follow along." },
      { icon: Target, title: "Four modes", body: "**Solve** works it out, **Guide** hints a step at a time, **Check** marks your working and **Exam** answers as an exam expects." },
      { icon: Quote, title: "Cites its sources", body: "Each result points at the entry or cell it came from; a click rings it on your page." },
      { icon: Undo2, title: "Undo any reply", body: "Take back everything a reply changed in your document with one click." },
      { icon: PanelsLeftBottom, title: "AI mode", body: "The chat takes the whole page, with the live calculator inside the conversation." },
    ],
    featured: true,
    button: "Assistant",
    permissions: [
      { p: "calculator", why: "Reads the screen and your document, and presses keys and runs commands to show you how." },
      { p: "documents", why: "Opens and saves the documents a chat works on, and can undo what a reply changed." },
      { p: "panel", why: "A chat panel beside the calculator." },
      { p: "page", why: "AI mode: the chat takes the page, with the calculator inside it." },
      { p: "webmcp", why: "Can offer the same tools to AI agents built into your browser (you can turn this off in its settings)." },
      { p: "network", why: "Sends your messages, and what's on the calculator, to the AI provider you choose." },
    ],
    hosts: ["The AI provider you choose in its settings, with your own key"],
    data: { what: "its chats and saved settings (including your API key)", prefs: ["ai"], local: ["axiom.chat.active"], idb: ["axiom-chats"] },
    blocked: (p) => p.noAssistant,
    load: () => import("./ai/addon"),
  },
  {
    id: "practice",
    name: "Practice",
    author: "Axiom",
    category: "study",
    tagline: "Endless questions, marked by the calculator",
    about:
      "A fresh question every time, from **derivatives and equations to trigonometry, logarithms, probability, statistics and matrices**. Type your answer the way you'd type it on the calculator, and the engine marks it.\n\nAny *equivalent* answer counts, so `2(x+1)` is as right as `2x+2`. The ones you miss wait in **Review** until you get them right.",
    features: [
      { icon: CheckCheck, title: "Marked by the engine", body: "Answers are compared by value, not by spelling, so any correct form passes." },
      { icon: Lightbulb, title: "Hints when you're stuck", body: "A nudge for each question, and the answer if you need it (it just won't count)." },
      { icon: Flame, title: "Streaks", body: "Your streak, best streak and total correct, kept in this browser." },
      { icon: RotateCcw, title: "Review your mistakes", body: "A question you get wrong, or whose answer you look up, comes back in Review until you get it right." },
      { icon: ListChecks, title: "Ten topics", body: "Derivatives, antiderivatives, equations, expanding, fractions, trigonometry, logarithms, probability, statistics and matrices." },
    ],
    featured: true,
    permissions: [
      { p: "calculator", why: "Uses the calculator's engine to mark your answers. It doesn't change your document." },
      { p: "panel", why: "Questions in a panel beside the calculator." },
    ],
    data: { what: "your streaks, totals and the questions waiting in Review", prefs: ["practice", "practiceReview"] },
    blocked: inTests,
    load: () => import("./practice/addon"),
  },
  {
    id: "formulas",
    name: "Formula Sheets",
    author: "Axiom",
    category: "study",
    tagline: "Reference cards, one tap from the entry line",
    about:
      "The formulas you reach for most, drawn **exactly as the calculator draws them**: algebra, trigonometry, calculus, statistics, finance and measurement.\n\n*Insert* puts one on the entry line, ready for your numbers.",
    features: [
      { icon: BookOpenText, title: "Six sheets", body: "Algebra, trigonometry, calculus, statistics, finance and measurement, with a short note where it helps." },
      { icon: Search, title: "Search", body: "Find a formula by name or by what's in it." },
      { icon: CornerDownLeft, title: "Insert", body: "Types the formula into the entry line of the page you're on." },
      { icon: Copy, title: "Copy", body: "Copies it as text the calculator reads." },
    ],
    permissions: [
      { p: "calculator", why: "Types a formula into the entry line when you choose Insert." },
      { p: "panel", why: "The sheets in a panel beside the calculator." },
    ],
    data: {},
    blocked: inTests,
    load: () => import("./formulas/addon"),
  },
  {
    id: "keycoach",
    name: "Key Coach",
    author: "Axiom",
    category: "study",
    tagline: "Learn where every command lives in the menu",
    about:
      "Get faster on the calculator by learning its menu **by heart**. Key Coach names a command and you find it in the real Calculator menu, by key, keypad or mouse. Only the item you pick is marked, so backing out of a wrong submenu is fine.\n\nCards you get right come back *less often*; ones you miss come back soon.",
    features: [
      { icon: Keyboard, title: "On the real menu", body: "Open the menu on a Calculator page however you like (menu, Ctrl+M or a click) and see your path follow along, in red where it strays." },
      { icon: CalendarClock, title: "Spaced repetition", body: "Each command comes back after a day, three days, a week, then three weeks, as long as you keep getting it right." },
      { icon: Menu, title: "One menu at a time", body: "Drill every menu, or just Algebra, Calculus, Statistics or any other." },
      { icon: Flame, title: "Progress", body: "What's due, what you've seen and what you've mastered, kept in this browser." },
    ],
    permissions: [
      { p: "calculator", why: "Follows the Calculator menu as you work it and marks the item you pick. While a card waits, that pick isn't run." },
      { p: "panel", why: "The drill in a panel beside the calculator." },
    ],
    data: { what: "your progress through the menu", prefs: ["keycoach"] },
    blocked: inTests,
    load: () => import("./keycoach/addon"),
  },
  {
    id: "worksheet",
    name: "Worksheet Export",
    author: "Axiom",
    category: "share",
    tagline: "Turn a document into a printable handout",
    about:
      "Lay out a document as a clean handout: Calculator entries become **numbered questions**, with their answers or with *blank lines* to fill in.\n\nPrint it, save it as a PDF, or download it as Markdown, LaTeX or a Jupyter notebook.",
    features: [
      { icon: Printer, title: "Print or PDF", body: "A tidy page from the browser's print dialog, which also saves as a PDF." },
      { icon: FileCode2, title: "Markdown, LaTeX and Jupyter", body: "The maths as LaTeX, ready for notes apps, Overleaf, a class site or a notebook, with Python pages as cells that run." },
      { icon: ClipboardCheck, title: "Worksheet or answer key", body: "Hide the answers for students, or show them for the key." },
      { icon: ListChecks, title: "Pick the pages", body: "Calculator, Notes, Lists, Graphs, Python and programs, as many as you like." },
    ],
    permissions: [
      { p: "calculator", why: "Reads the open document's pages to lay them out. It doesn't change them." },
      { p: "panel", why: "Its options in a panel beside the calculator." },
    ],
    data: {},
    load: () => import("./worksheet/addon"),
  },
  {
    id: "teacher",
    name: "Teacher Kit",
    author: "Axiom",
    category: "teaching",
    tagline: "Write a quiz, send it, and mark what comes back",
    about:
      "Write the questions once: a **choice**, **true/false**, an **answer** the engine compares, or **working** read from the student's calculator. Print the quiz and its key, or send an online quiz as a link.\n\nA student answers in a bar over their calculator and sends back one short code; paste those in and the choices and equivalent answers are marked at once, with the working there to read.",
    features: [
      { icon: ClipboardCheck, title: "Online quiz", body: "A link holds the whole quiz. Choices are tapped, answers typed or taken from the calculator; no server." },
      { icon: ShieldCheck, title: "Lock the calculator", body: "Optionally Press-to-Test until they finish: their documents are put away and come back, and nothing is deleted." },
      { icon: Printer, title: "Quiz and answer key", body: "Print either, or save them as PDFs, for a room without devices." },
      { icon: Users, title: "Collect and mark", body: "Paste each student's code: choices and equivalent answers are marked, and the working is shown for you to mark." },
    ],
    permissions: [
      { p: "calculator", why: "Uses the calculator's engine to mark an equivalent answer, and reads the result a student sends." },
      { p: "panel", why: "Writing the quiz and collecting the codes, in a panel beside the calculator." },
      { p: "bar", why: "A student answers a quiz link in a bar over the calculator, with no panel." },
    ],
    link: "#Q=",
    data: { what: "the quiz, the codes students send, and the quiz in progress", prefs: ["teacher", "teacherAnswers", "teacherReports", "teacherAttempts"] },
    // Out of a normal test, in a quiz's own (the quiz runs in it).
    blocked: (p) => !p.quiz,
    load: () => import("./teacher/addon"),
  },
  {
    id: "presenter",
    name: "Presenter",
    author: "Axiom",
    category: "teaching",
    tagline: "The calculator, big enough for the back row",
    about:
      "Show the calculator **full screen** on a projector, with the keypad beside it. Every key you press appears as a *keycap* along the bottom, so the class can follow the sequence.\n\nA laser pointer stands in for the mouse. With a TI-Nspire on the cable, switch to its own screen and back at any time.",
    features: [
      { icon: MonitorPlay, title: "Full screen", body: "The live screen as large as the window allows, sharp at any size." },
      { icon: Keyboard, title: "Keystrokes", body: "Each key from the keyboard or keypad shows as a keycap for a few seconds." },
      { icon: MousePointer2, title: "Laser pointer", body: "A glowing dot follows the mouse, so you can point without a cursor." },
      { icon: PanelsLeftBottom, title: "Page by page", body: "Step through a document's pages from the header." },
      { icon: Cable, title: "Your handheld too", body: "A TI-Nspire on the cable can be shown instead, mirrored live. Its keys stay on the calculator." },
    ],
    featured: true,
    permissions: [
      { p: "calculator", why: "Shows the screen and passes your keys and keypad presses to the calculator." },
      { p: "page", why: "A full-page view with the calculator inside it." },
      { p: "handheld", why: "Shows a connected TI-Nspire's own screen when you switch to it. Nothing is changed on it." },
    ],
    data: {},
    blocked: inTests,
    load: () => import("./presenter/addon"),
  },
  {
    id: "lessons",
    name: "Lessons",
    author: "Axiom",
    category: "teaching",
    tagline: "Record the keys once, replay them step by step",
    about:
      "Work a problem on the calculator while Lessons **records the keys**, leaving out the typos you fix. Tidy the steps, then send the lesson as a short link.\n\nA student opens it in a player bar over the calculator: *Play* presses the keys on their own calculator, slowly enough to follow, and they can pause, step back or skip ahead.",
    features: [
      { icon: Clapperboard, title: "Records what you meant", body: "Keys from the keyboard and keypad, menu clicks as the keys that do the same, without the mistakes." },
      { icon: ListChecks, title: "Edit before you save", body: "Drag steps into order, join two, take keys out and rewrite the captions." },
      { icon: Play, title: "A player, not a panel", body: "Play, pause, back and next in a bar over the page, with the calculator in full view." },
      { icon: Share2, title: "Share as a link", body: "The lesson travels inside the link. Nothing is uploaded." },
    ],
    permissions: [
      { p: "calculator", why: "Records the keys you press while recording, and presses a lesson's keys when it plays. A lesson that starts on a page opens a new document for it, saving yours first if it has changes." },
      { p: "panel", why: "Recording, editing and your lessons, in a panel beside the calculator." },
      { p: "bar", why: "The player: a bar at the bottom of the window while a lesson plays." },
    ],
    link: "#L=",
    data: { what: "your lessons", prefs: ["lessons"] },
    blocked: inTests,
    load: () => import("./lessons/addon"),
  },
  {
    id: "snapshot",
    name: "Snapshot",
    author: "Axiom",
    category: "share",
    tagline: "The screen as a card for a slide or a chat",
    about:
      "Takes the calculator screen at its own size and lays it on a **padded card** with the document's title and page number under it. Copy it into a slide or a message, or download it as one PNG.\n\nThree looks, and the caption can go if the picture should speak for itself.",
    features: [
      { icon: Camera, title: "Sharp at any size", body: "Captured from the screen's own rendering, not a scaled-up copy, so it reads in print." },
      { icon: Palette, title: "Three looks", body: "Dark, light or paper, each with a soft shadow and a hairline round the screen." },
      { icon: Copy, title: "Copy or download", body: "Copy puts the PNG straight on the clipboard for a slide or a chat; Download saves it." },
      { icon: ImageDown, title: "Title and page", body: "The document's name and the page number sit under the screen, or leave them off." },
    ],
    permissions: [
      { p: "calculator", why: "Takes a picture of the screen. It doesn't change your document." },
      { p: "panel", why: "The card and its buttons in a panel beside the calculator." },
    ],
    data: {},
    load: () => import("./snapshot/addon"),
  },
  {
    id: "read-aloud",
    name: "Read Aloud",
    author: "Axiom",
    category: "access",
    tagline: "Hear the calculator, a sentence at a time",
    about:
      "Reads the **entry line, the history or a Notes page** aloud with the voice your device already has, marking the sentence it's on so you can follow.\n\nThe maths is turned into words first (`x^2=4` is “x squared equals 4”), so a voice reads it properly. Nothing is sent anywhere.",
    features: [
      { icon: AudioLines, title: "Maths read properly", body: "Powers, fractions, roots, functions and symbols become the words a voice needs." },
      { icon: ListMusic, title: "A sentence at a time", body: "Each sentence is marked as it's spoken, so your eyes can stay with it." },
      { icon: Gauge, title: "Speed and voice", body: "Pick the pace and any voice the device offers; both are remembered." },
      { icon: Headphones, title: "Voices from your device", body: "The browser's own voices, with no key and no account. One marked online is the browser's speech service; Axiom itself sends nothing." },
    ],
    permissions: [
      { p: "calculator", why: "Reads the page's entry line and history to speak them. It doesn't change your document." },
      { p: "panel", why: "What to read and the controls in a panel beside the calculator." },
    ],
    data: { what: "your voice and speed", prefs: ["readAloud"] },
    load: () => import("./read-aloud/addon"),
  },
  {
    id: "handheld-extended",
    name: "Handheld Extended",
    author: "Axiom",
    category: "hardware",
    tagline: "The calculator on the cable, worked harder",
    about:
      "Everything TI's own link software does, and the things it doesn't: the handheld's **own screen**, its documents with a *look inside* before opening them, the copies on both sides **kept in step**, and the whole calculator backed up as one file.\n\nNothing goes anywhere but the USB cable.",
    features: [
      { icon: MonitorSmartphone, title: "Its screen, live", body: "The real calculator's screen, a few frames a second. Save it as a PNG, record it as a clip, or project it full screen for a room." },
      { icon: Files, title: "Files, properly", body: "Breadcrumbs, several at a time, copy and cut between folders, drag and drop from the computer, and a transfer that says its speed and what's left." },
      { icon: GitCompareArrows, title: "Kept in step", body: "A document changed on either side is found and moved, with a dry run first. Only documents that came from the handheld are touched." },
      { icon: Wrench, title: "Backup, storage, diagnostics", body: "The whole handheld as one zip and back again; what's taking the room and what's held twice; and the link's counters and last events, to copy into a bug report." },
    ],
    permissions: [
      { p: "handheld", why: "Reads its documents, sends them, deletes them, and asks for its screen. Nothing leaves the cable." },
      { p: "panel", why: "Files, the screen, sync and its tools in a panel beside the calculator." },
      { p: "page", why: "Projects the handheld's screen full screen." },
      { p: "documents", why: "Opens a document from the handheld here, and reads the open document to send it back." },
    ],
    data: {},
    // A document going onto a calculator during a test is exactly what Press-to-Test is for.
    blocked: inTests,
    load: () => import("./handheld-extended/addon"),
  },
];

/** How an add-on opens: its side panel, or its full page when it has no panel. */
/**
 * Packs: not on the store's shelves but its own tab there (addons-panel.tsx),
 * off until the student switches it on and accepts the warning. Switching on
 * installs this like any add-on, so its code (the packs' runtime, sandbox and
 * the tab's own view) downloads only then; it has no panel of its own.
 */
export const PACKS: AddonEntry = {
  id: "packs",
  name: "Packs",
  author: "Axiom",
  category: "study",
  tagline: "Commands, keys and forms of your own, from pack repos",
  about: "Packs from GitHub repos, run sandboxed.",
  features: [],
  permissions: [
    { p: "extend", why: "Puts the packs' commands in a Packs menu after the page's own, their keys on the keyboard, and their dialogs on the screen." },
    { p: "calculator", why: "Lets a pack read and change the entry line, work things out or press keys, only as far as that pack's own permissions say." },
    { p: "network", why: "Lists and downloads packs from the GitHub repos you add, only when you add, check or install. The packs themselves get no internet." },
  ],
  hosts: ["raw.githubusercontent.com", "api.github.com"],
  data: { what: "the packs you installed, what they keep, your keys and their settings", idb: ["axiom-packs"], prefs: ["packRepos", "packsOff", "packKeys", "packSettings"] },
  // A pack can be anything, so none run in a test.
  blocked: inTests,
  load: () => import("./packs/addon"),
};

/** Everything that can be installed: the store's add-ons and Packs. */
const INSTALLABLE = [...ADDONS, PACKS];

export const opensAs = (a: AddonEntry): "panel" | "page" | null =>
  a.permissions.some((x) => x.p === "panel") ? "panel" : a.permissions.some((x) => x.p === "page") ? "page" : null;

/** Whether this Press-to-Test switches it off whatever its settings (a test with nothing else switched off). */
export const offInTests = (a: AddonEntry) =>
  Boolean(a.blocked?.({ since: 0, angle: "rad", noIsPrime: false, noVectors: false, no3d: false, noPython: false, noAssistant: false }));

const SHOTS = import.meta.glob<string>("./*/screenshots/*.{png,webp}", { eager: true, query: "?url", import: "default" });

/** An add-on's screenshots, 1.png first. */
export const screenshotsOf = (id: string): string[] =>
  Object.entries(SHOTS)
    .map(([path, url]) => ({ n: Number(new RegExp(`^\\./${id}/screenshots/(\\d+)\\.(?:png|webp)$`).exec(path)?.[1]), url }))
    .filter((s) => Number.isFinite(s.n))
    .sort((a, b) => a.n - b.n)
    .map((s) => s.url);

const BANNERS = import.meta.glob<string>("./*/banner.png", { eager: true, query: "?url", import: "default" });

/** An add-on's store banner (`features/cas/addons/<id>/banner.png`), which takes the whole Featured slide when it has one. */
export const bannerOf = (id: string): string | undefined => BANNERS[`./${id}/banner.png`];

/** The add-ons this student liked, kept in this browser only. */
export const likedAddons = (): string[] => pref<string[]>("addonLikes", []);
export const setLiked = (id: string, on: boolean): string[] => {
  const ids = likedAddons().filter((x) => x !== id).concat(on ? [id] : []);
  setPref("addonLikes", ids);
  return ids;
};

export const addonById = (id: string) => INSTALLABLE.find((a) => a.id === id);

/**
 * The installed ids. Before Add-ons existed the assistant came with every
 * copy, so a student who had already set it up (an `ai` pref) keeps it.
 */
export const installedFrom = (addons: string[] | null, aiPref: unknown): string[] =>
  (addons ?? (aiPref != null ? ["ai"] : [])).filter((id) => addonById(id));

export const installed = (): string[] => installedFrom(pref<string[] | null>("addons", null), pref<unknown>("ai", null));

/** The installed add-ons this session may run: Press-to-Test can switch some off. */
export const activeAddons = (ids: string[], ptt: PressToTest | null): AddonEntry[] =>
  INSTALLABLE.filter((a) => ids.includes(a.id) && !(ptt && a.blocked?.(ptt)));

/**
 * Downloads the add-on and keeps it for offline use; rejects if the download
 * fails (it stays uninstalled). progress: 0 to 1, as its code and then its
 * offline copy arrive.
 */
export async function install(id: string, progress?: (part: number) => void): Promise<string[]> {
  const entry = addonById(id);
  if (!entry) throw new Error(`No add-on called ${id}`);
  progress?.(0.05);
  await entry.load();
  progress?.(0.3);
  const ids = [...new Set([...installed(), id])];
  setPref("addons", ids);
  await cacheAddons(ids, id, (p) => progress?.(0.3 + 0.7 * p)).catch((err) => console.warn("Add-on not kept for offline use:", err));
  progress?.(1);
  return ids;
}

/** Removes the add-on's files from the offline cache; forget: its data (chats, settings, key) too. */
export async function uninstall(id: string, forget: boolean): Promise<string[]> {
  const ids = installed().filter((x) => x !== id);
  setPref("addons", ids);
  const data = addonById(id)?.data;
  if (forget && data) {
    try {
      for (const k of data.prefs ?? []) window.localStorage.removeItem(`axiom.${k}`);
      for (const k of data.local ?? []) window.localStorage.removeItem(k);
    } catch {
      // Storage unavailable: nothing was kept.
    }
    // The add-on's code may hold a database open until the page reloads; the browser deletes it then.
    for (const db of data.idb ?? []) indexedDB.deleteDatabase(db);
  }
  await cacheAddons(ids, id).catch((err) => console.warn("Add-on files not removed from the offline cache:", err));
  return ids;
}
