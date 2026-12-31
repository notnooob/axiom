// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The assistant's chat, built from beUI's agent components (Message,
 * MessageScroller, AgentActivity, ToolResult, StreamingResponse, ApprovalCard,
 * PromptInput): one conversation shared by the side panel and AI mode. In AI mode the calculator's own
 * screen is lent to the reply while the agent works (LiveView), then kept as
 * a picture on the document card.
 */
import * as React from "react";
import { Chat, useChat } from "@ai-sdk/react";
import { getToolName, isToolUIPart, lastAssistantMessageIsCompleteWithToolCalls, type FileUIPart } from "ai";
import { AnimatePresence, motion } from "motion/react";
import {
  MousePointerClickIcon,
  SlidersHorizontalIcon,
  NotebookPenIcon,
  TriangleIcon,
  BrainIcon,
  CalculatorIcon,
  ChartScatterIcon,
  ChartSplineIcon,
  ChevronDownIcon,
  CheckIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleStopIcon,
  CodeIcon,
  CompassIcon,
  CrosshairIcon,
  DownloadIcon,
  EraserIcon,
  EyeIcon,
  FilePlusIcon,
  FolderIcon,
  FolderOpenIcon,
  GraduationCapIcon,
  HighlighterIcon,
  KeyboardIcon,
  KeyRoundIcon,
  LayersIcon,
  ListChecksIcon,
  MenuIcon,
  MessageSquareIcon,
  MessageCircleQuestionIcon,
  PauseIcon,
  PenLineIcon,
  RefreshCcwIcon,
  SaveIcon,
  ScanIcon,
  SheetIcon,
  SigmaIcon,
  SparklesIcon,
  SquarePlusIcon,
  Undo2Icon,
  ImagePlusIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { toast } from "@/features/cas/toast";

// The reply renderer (Streamdown, KaTeX, shiki) loads when the chat opens, not with the page;
// until it's there a reply shows as plain text.
const loadMarkdown = () => import("@/components/markdown");
const LazyMarkdown = React.lazy(() => loadMarkdown().then((m) => ({ default: m.Markdown })));
function Markdown(props: React.ComponentProps<typeof LazyMarkdown>) {
  return (
    <React.Suspense fallback={<p className={cn("whitespace-pre-wrap", props.className)}>{props.children}</p>}>
      <LazyMarkdown {...props} />
    </React.Suspense>
  );
}
import { AgentActivity } from "@/components/agents/agent-activity";
import type { AgentActivityItem } from "@/components/agents/agent-activity/types";
import { ApprovalCard } from "@/components/agents/approval-card";
import { Citations } from "@/components/agents/citations";
import { IconSwap } from "@/components/agents/icon-swap";
import { ReasoningText } from "@/components/agents/loading-states/reasoning-text";
import { AgentDisclosure } from "@/components/agents/agent-disclosure";
import { Message, MessageBubble, MessageBubbleContent, MessageContent, MessageFooter, MessageScroller } from "@/components/agents/message";
import { PromptInput, type PromptAction, type PromptCommand, type PromptModel } from "@/components/agents/prompt-input";
import { ResponseAction, StreamingResponse } from "@/components/agents/streaming-response";
import { ToolResult, ToolResultOutput } from "@/components/agents/tool-result";
import { Alert, AlertAction, AlertClose, AlertContent, AlertDescription, AlertIcon, AlertTitle } from "@/components/motion/alert";
import { Button } from "@/components/motion/button/base";
import { StatefulButton, type ButtonState } from "@/components/motion/button/stateful";
import { CenterMorphModal, CenterMorphModalContent } from "@/components/motion/center-morph-modal";
import { CopyButton } from "@/components/motion/copy-button";
import { DeleteButton } from "@/components/motion/delete-button";
import { Loader } from "@/components/motion/loader";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/motion/dropdown-menu";
import { Input } from "@/components/motion/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/motion/select";
import { TextShimmer } from "@/components/motion/text-shimmer";
import { Tooltip } from "@/components/motion/tooltip";
import { cn } from "@/lib/utils";
import { pref, setPref, type Saved } from "../../state/persist";
import type { CasDocument } from "../../state/document";
import {
  CalcTransport,
  configured,
  DEFAULT_CONFIG,
  listModels,
  MAX_STEPS,
  modelName,
  modelOf,
  modelsFor,
  ABOUT_MAX,
  preferencesOf,
  STEP_LIMITS,
  stepsOf,
  PROVIDERS,
  titleFor,
  usable,
  type AiConfig,
  type AskUserInput,
  type CalcMessage,
  type Effort,
  type ProviderId,
  type ReplyLength,
  type StepLimit,
} from "./agent";
import { isScreenOutput } from "./history";
import { MODE_IDS, MODE_REMINDERS, MODES, modeOf, type Mode } from "./modes";
import { linkPages } from "./page-links";
import { citeReply, type Cited } from "./citations";
import type { HighlightInput } from "../../screen/highlights";
import { contextBlock } from "./prompt";
import { pageContent, stateOf, TOOLS, type AgentHost } from "./tools";
import { docCards, groups, moves, MOVES, type Group, type Move, type Part, type StepItem, type ToolPart } from "./steps";
import { visionKey } from "./vision";
import { modelContext } from "./webmcp";
import { ACTIVE_KEY, cleanTitle, deleteThread, fallbackTitle, listThreads, newestFirst, newThread, putThread, type Thread } from "./threads";
import type { Checkpoint, DocActions, DocBinding } from "../api";

// ---- State shared by the panel and AI mode

export type Assistant = {
  chat: Chat<CalcMessage>;
  config: AiConfig;
  setConfig: (c: AiConfig) => void;
  host: () => AgentHost;
  /** The open thread (in threads only once it has a message). */
  thread: Thread;
  /** Saved threads, newest first. */
  threads: Thread[];
  newChat: () => void;
  switchTo: (id: string) => Promise<void>;
  rename: (id: string, title: string) => void;
  remove: (id: string) => Promise<void>;
  /** Settings ▸ Delete all chats. False while a reply is running. */
  removeAll: () => Promise<boolean>;
  /** Undo what the open thread's latest reply did to the calculator. False if there was nothing to undo. */
  undoLast: () => Promise<boolean>;
  /** Whether the student undid a reply since the last message (said once, in the next message's context). */
  takeNote: () => boolean;
};

export const chatBusy = (c: Chat<CalcMessage>) => c.status === "streaming" || c.status === "submitted";

/** Send on by itself once the student has answered ask_user (not, say, after a turn cut off between tools). */
const answeredAsk = ({ messages }: { messages: CalcMessage[] }) =>
  lastAssistantMessageIsCompleteWithToolCalls({ messages }) && Boolean(messages.at(-1)?.parts.some((p) => isToolUIPart(p) && getToolName(p) === "ask_user"));

/** The threads and the one Chat open now, kept outside React so every chat's callbacks see the same state. */
function threadStore(config: () => AiConfig, host: () => AgentHost, binding: () => DocBinding, render: () => void, textOnly: () => void) {
  const records = new Map<string, Thread>();
  const titling = new Set<string>();
  /** Each thread's checkpoint from the start of its turn, kept on the thread only once the turn changes something. */
  const pending = new Map<string, NonNullable<Thread["checkpoint"]>>();
  /** Threads whose latest reply the student undid, to tell the model with their next message. */
  const undone = new Set<string>();
  let list: Thread[] = [];
  let cur: { thread: Thread; chat: Chat<CalcMessage> };

  /** A thread's record, with the open chat's messages if it's the open one. */
  const fresh = (id: string): Thread | undefined => {
    const t = records.get(id) ?? (cur.thread.id === id ? cur.thread : undefined);
    return t && cur.thread.id === id ? { ...t, messages: cur.chat.messages } : t;
  };
  const publish = () => {
    list = newestFirst([...records.values()].filter((r) => r.messages.length > 0));
    render();
  };
  const commit = (t: Thread) => {
    records.set(t.id, t);
    if (cur.thread.id === t.id) cur = { ...cur, thread: t };
    if (t.messages.length) void putThread(t).catch(() => undefined);
    publish();
  };
  /** Save the open thread's messages (and, at the end of a turn, its document). */
  const keep = (chat: Chat<CalcMessage>, withDoc: boolean) => {
    if (cur.chat !== chat || !chat.messages.length) return;
    const moved = records.get(cur.thread.id)?.messages !== chat.messages;
    const t = fresh(cur.thread.id)!;
    commit({ ...t, updated: moved ? Date.now() : t.updated, ...(withDoc ? (binding().snapshot(t.id) ?? {}) : {}) });
  };
  /** After the first message: its text as the title at once, then the model's title, silently, if it gives one. */
  const name = (chat: Chat<CalcMessage>) => {
    const t = cur.chat === chat ? fresh(cur.thread.id) : undefined;
    if (!t || t.titled || titling.has(t.id)) return;
    const first = t.messages.find((m) => m.role === "user");
    const text = first ? textOf(first) : "";
    if (!text) return;
    titling.add(t.id);
    commit({ ...t, title: fallbackTitle(text) });
    void titleFor(config(), text)
      .then((raw) => {
        const title = cleanTitle(raw);
        const now = fresh(t.id);
        // Renamed (or deleted) meanwhile: the student's choice wins.
        if (title && now && !now.titled && records.has(t.id)) commit({ ...now, title, titled: true });
      })
      .catch(() => undefined);
  };
  /** A turn's first change: the calculator as it was before the turn goes on the thread, for Undo changes. */
  const keepCheckpoint = (id: string) => {
    const cp = pending.get(id);
    const t = fresh(id);
    if (!cp || !t) return;
    pending.delete(id);
    commit({ ...t, checkpoint: cp });
  };
  const make = (t: Thread): Chat<CalcMessage> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const chat: Chat<CalcMessage> = new Chat<CalcMessage>({
      id: t.id,
      messages: t.messages,
      transport: new CalcTransport(() => ({
        config: config(),
        host,
        claim: () => {
          binding().claim(t.id);
          keepCheckpoint(t.id);
        },
        turnStart: (after) => {
          // Highlights belong to the reply that made them: a new message starts without them.
          binding().clearHighlights();
          // Retrying a message keeps the checkpoint from before its first try, so undo goes back past both.
          if (fresh(t.id)?.checkpoint?.after === after) return;
          pending.set(t.id, { ...binding().checkpoint(), after });
        },
        onTextOnly: textOnly,
      })),
      sendAutomaticallyWhen: answeredAsk,
      onFinish: ({ message, isAbort }) => {
        clearTimeout(timer);
        // Stopped by the student: the reply says so, and the next message's context tells the model.
        if (isAbort) chat.messages = chat.messages.map((m) => (m.id === message.id ? { ...m, metadata: { ...m.metadata, stopped: true } } : m));
        keep(chat, true);
        // A reply that changed the calculator keeps a picture of the screen as it left it, for its card in AI mode
        // once the calculator shows another document. It stays in the message's metadata, which the model never sees.
        if (!message.parts.some((p) => isToolUIPart(p) && p.state === "output-available" && !LOOKING.has(getToolName(p)))) return;
        void host()
          .screenshot()
          .then((data) => {
            if (!data || cur.chat !== chat) return;
            chat.messages = chat.messages.map((m) => (m.id === message.id ? { ...m, metadata: { ...m.metadata, screen: `data:image/png;base64,${data}` } } : m));
            keep(chat, false);
          })
          .catch(() => undefined);
      },
    });
    // While it streams it's saved a second after the last change, so a reload picks up where it was.
    chat["~registerMessagesCallback"](() => {
      clearTimeout(timer);
      timer = setTimeout(() => keep(chat, false), 1000);
      name(chat);
    });
    return chat;
  };
  const select = (t: Thread) => {
    cur = { thread: t, chat: make(t) };
    try {
      window.localStorage.setItem(ACTIVE_KEY, t.id);
    } catch {
      // Storage unavailable: the next visit starts a new chat.
    }
    render();
  };
  /** Set the open thread aside, its document with it. */
  const leave = () => {
    const b = binding();
    const t = fresh(cur.thread.id)!;
    if (t.messages.length) commit({ ...t, ...(b.snapshot(t.id) ?? {}) });
    b.release(t.id, t.messages.length > 0);
  };

  let active: string | null = null;
  try {
    active = window.localStorage.getItem(ACTIVE_KEY);
  } catch {
    // As above.
  }
  const first = { ...newThread(), ...(active ? { id: active } : {}) };
  cur = { thread: first, chat: make(first) };
  // Remembered from the start, not only on a switch: otherwise a reload after the first chat opens an empty one.
  try {
    window.localStorage.setItem(ACTIVE_KEY, first.id);
  } catch {
    // As above.
  }

  return {
    get cur() {
      return cur;
    },
    get list() {
      return list;
    },
    load: () => {
      let live = true;
      void listThreads()
        .then((ts) => {
          if (!live) return;
          for (const t of ts) if (!records.has(t.id)) records.set(t.id, t);
          const open = records.get(cur.thread.id);
          if (open && !cur.chat.messages.length) select(open);
          publish();
        })
        .catch(() => undefined);
      return () => {
        live = false;
      };
    },
    keepNow: () => keep(cur.chat, true),
    newChat: () => {
      if (chatBusy(cur.chat) || !cur.chat.messages.length) return;
      leave();
      select(newThread());
    },
    switchTo: async (id: string) => {
      const to = records.get(id);
      if (!to || id === cur.thread.id || chatBusy(cur.chat)) return;
      leave();
      select(to);
      await binding().restore(to);
    },
    rename: (id: string, title: string) => {
      const t = fresh(id);
      if (t && title.trim() && title.trim() !== t.title) commit({ ...t, title: title.trim(), titled: true });
    },
    remove: async (id: string) => {
      const open = id === cur.thread.id;
      if (open && chatBusy(cur.chat)) return;
      records.delete(id);
      await deleteThread(id).catch(() => undefined);
      if (open) {
        // Its document stays on the calculator, its changes still to save there.
        binding().release(id, false);
        select(newThread());
      }
      publish();
    },
    removeAll: async () => {
      if (chatBusy(cur.chat)) return false;
      const saved = await listThreads().catch(() => [] as Thread[]);
      const ids = new Set([...records.keys(), ...saved.map((t) => t.id), cur.thread.id]);
      records.clear();
      pending.clear();
      undone.clear();
      await Promise.all([...ids].map((id) => deleteThread(id).catch(() => undefined)));
      // As remove: the open document stays on the calculator, its changes still to save there.
      binding().release(cur.thread.id, false);
      select(newThread());
      publish();
      return true;
    },
    undoLast: async () => {
      const id = cur.thread.id;
      const cp = fresh(id)?.checkpoint;
      if (!cp || chatBusy(cur.chat)) return false;
      const b = binding();
      await b.rollback(cp, id);
      undone.add(id);
      // The thread's document is now what it was before that reply (none, if the reply made the first one).
      const s = b.snapshot(id);
      const t = fresh(id);
      if (t) commit({ ...t, checkpoint: undefined, doc: s?.doc, docPath: s?.docPath });
      return true;
    },
    takeNote: () => undone.delete(cur.thread.id),
  };
}

export function useAssistant(host: () => AgentHost, binding: () => DocBinding): Assistant {
  const [config, setConfigState] = React.useState<AiConfig>(() => {
    const saved = { ...DEFAULT_CONFIG, ...pref<Partial<AiConfig>>("ai", {}) };
    // Tutor mode was a switch before there were modes: it's Guide now.
    const { tutor: _old, ...rest } = saved;
    return { ...rest, mode: modeOf(saved) };
  });
  const latest = React.useRef(config);
  latest.current = config;
  const [, render] = React.useReducer((n: number) => n + 1, 0);
  const setRef = React.useRef<(c: AiConfig) => void>(() => undefined);
  // A model that refused a picture: remembered (Settings ▸ Images shows it), and said once.
  const textOnly = () => {
    const c = latest.current;
    const key = visionKey(c.provider, modelOf(c));
    if (c.vision?.[key] === false) return;
    setRef.current({ ...c, vision: { ...c.vision, [key]: false } });
    toast(`${modelName(modelOf(c))} can't read images, so it'll get the screen described in words instead.`);
  };
  const [store] = React.useState(() => threadStore(() => latest.current, host, binding, render, textOnly));
  React.useEffect(() => store.load(), [store]);
  React.useEffect(() => {
    // The tab is hidden (or closed): the open thread's document is kept with it.
    const hide = () => document.visibilityState === "hidden" && store.keepNow();
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [store]);
  const setConfig = React.useCallback((c: AiConfig) => {
    latest.current = c;
    setConfigState(c);
    setPref("ai", c);
  }, []);
  setRef.current = setConfig;
  // Stable between the calculator's renders, so the memoised chat doesn't redraw on every keypress.
  const { cur, list } = store;
  return React.useMemo(
    () => ({
      chat: cur.chat,
      thread: cur.thread,
      threads: list,
      config,
      setConfig,
      host,
      newChat: store.newChat,
      switchTo: store.switchTo,
      rename: store.rename,
      remove: store.remove,
      removeAll: store.removeAll,
      undoLast: store.undoLast,
      takeNote: store.takeNote,
    }),
    [cur, list, config, setConfig, host, store],
  );
}

// ---- Tool and thinking steps (the Tool and Reasoning patterns, on Trace)

const TOOL_ICONS: Record<string, LucideIcon> = {
  get_state: EyeIcon,
  read_page: EyeIcon,
  evaluate: SigmaIcon,
  calculate: CalculatorIcon,
  plot_function: ChartSplineIcon,
  set_window: ScanIcon,
  set_list: SheetIcon,
  configure_data_stats: ChartScatterIcon,
  python: CodeIcon,
  add_page: SquarePlusIcon,
  select_page: LayersIcon,
  new_document: FilePlusIcon,
  save_document: SaveIcon,
  list_documents: FolderIcon,
  open_document: FolderOpenIcon,
  close_document: XIcon,
  navigate: CompassIcon,
  list_menu: MenuIcon,
  run_menu: MenuIcon,
  respond_to_dialog: MessageSquareIcon,
  type_keys: KeyboardIcon,
  write_notes: NotebookPenIcon,
  construct_geometry: TriangleIcon,
  highlight: HighlighterIcon,
  ask_user: MessageCircleQuestionIcon,
  look_at_screen: EyeIcon,
  analyze_graph: CrosshairIcon,
  select: MousePointerClickIcon,
  set_slider: SlidersHorizontalIcon,
};

/** Running and done, as a student reads them: "Typing solve(…)", "Typed solve(…)". */
const TOOL_VERBS: Record<string, [string, string]> = {
  get_state: ["Looking at the calculator", "Looked at the calculator"],
  read_page: ["Reading the page", "Read the page"],
  evaluate: ["Checking", "Checked"],
  calculate: ["Typing", "Typed"],
  plot_function: ["Graphing", "Graphed"],
  set_window: ["Setting the window", "Set the window"],
  set_list: ["Filling column", "Filled column"],
  configure_data_stats: ["Plotting", "Plotted"],
  python: ["Running Python", "Ran Python"],
  add_page: ["Adding a page", "Added a page"],
  select_page: ["Going to page", "Went to page"],
  new_document: ["Starting a document", "Started a document"],
  save_document: ["Saving", "Saved"],
  list_documents: ["Looking in My Documents", "Looked in My Documents"],
  open_document: ["Opening", "Opened"],
  close_document: ["Closing the document", "Closed the document"],
  navigate: ["Going to", "Went to"],
  list_menu: ["Reading the menu", "Read the menu"],
  run_menu: ["Choosing", "Chose"],
  respond_to_dialog: ["Answering the dialog", "Answered the dialog"],
  type_keys: ["Pressing", "Pressed"],
  ask_user: ["Asking you", "Asked you"],
  write_notes: ["Writing notes", "Wrote notes"],
  construct_geometry: ["Constructing", "Constructed"],
  look_at_screen: ["Looking at the screen", "Looked at the screen"],
  highlight: ["Highlighting", "Highlighted"],
  analyze_graph: ["Analysing", "Analysed"],
  select: ["Selecting", "Selected"],
  set_slider: ["Setting slider", "Set slider"],
};

/** Tools that only look (and asking the student): the rest change what's on screen, so AI mode shows them live. */
const LOOKING = new Set([...TOOLS.filter((t) => t.readOnly).map((t) => t.name), "ask_user"]);

/** A cited page's app, as its source row's icon. */
const CITE_ICONS: Partial<Record<CasDocument["pages"][number]["kind"], React.ComponentType>> = {
  calculator: CalculatorIcon,
  graphs: ChartSplineIcon,
  lists: SheetIcon,
  datastats: ChartScatterIcon,
  notes: NotebookPenIcon,
  geometry: TriangleIcon,
  python: CodeIcon,
  pyshell: CodeIcon,
  program: CodeIcon,
};

const APP_NAMES: Record<string, string> = { calculator: "Calculator", graphs: "Graphs", geometry: "Geometry", lists: "Lists & Spreadsheet", datastats: "Data & Statistics", notes: "Notes", python: "Python", pyshell: "Python Shell" };

function toolSubject(name: string, input: Record<string, unknown> | undefined): string {
  const a = (input ?? {}) as Record<string, unknown>;
  switch (name) {
    case "calculate":
      return ((a.entries as string[]) ?? []).join(", ");
    case "plot_function":
      return `f${a.n ?? ""}(x) = ${a.expression ?? ""}`;
    case "evaluate":
      return String(a.expression ?? "");
    case "set_list":
      return [a.column, a.name].filter(Boolean).join(" ");
    case "configure_data_stats":
      return [a.x, a.y].filter(Boolean).join(" against ");
    case "add_page":
      return APP_NAMES[String(a.app)] ?? String(a.app ?? "");
    case "new_document":
      return APP_NAMES[String(a.first_page)] ? `with ${APP_NAMES[String(a.first_page)]}` : "";
    case "select_page":
      return String(Number(a.index ?? 0) + 1);
    case "save_document":
      return a.name ? `as ${a.name}` : "";
    case "open_document":
      return String(a.path ?? "").replace(/^.*\//, "");
    case "navigate":
      return { home: "Home", browse: "My Documents", scratchCalc: "the Scratchpad", scratchGraph: "the Scratchpad graph", current: "the document" }[String(a.to)] ?? "";
    case "run_menu":
    case "list_menu":
      return ((a.path as string[]) ?? []).join(" ▸ ");
    case "type_keys":
      return String(a.keys ?? "");
    case "select":
      return a.clear ? "nothing" : ((a.objects as string[] | undefined)?.join(", ") ?? (a.graph !== undefined ? `f${a.graph}` : a.cell !== undefined ? String(a.cell) : a.entry !== undefined ? `entry ${a.entry}` : a.box !== undefined ? `maths box ${a.box}` : a.text !== undefined ? `"${a.text}"` : ""));
    case "set_slider":
      return `${a.name ?? ""} = ${a.value ?? ""}`;
    case "highlight": {
      // "entry 3 on 1.1, cell B4": what it marked (pages by index, as the tool takes them).
      if (a.clear && !Array.isArray(a.items)) return "nothing (cleared)";
      const items = (a.items as { page?: number; entry?: number; cell?: string; fn?: number; point?: { x: number; y: number }; object?: string }[] | undefined) ?? [];
      const said = items.map((it) =>
        it.entry !== undefined
          ? `entry ${it.entry}`
          : it.cell
            ? `cell ${it.cell}`
            : it.fn !== undefined
              ? `f${it.fn}`
              : it.point
                ? `point (${it.point.x}, ${it.point.y})`
                : it.object
                  ? `object ${it.object}`
                  : "",
      );
      return said.filter(Boolean).slice(0, 3).join(", ") + (said.length > 3 ? "…" : "");
    }
    case "analyze_graph": {
      // "minimum of f1 on [0, 3]", "intersection of f1 and f2 on [−1, 2]", "dy/dx of f1 at x = 2".
      const of = (n: unknown, member: unknown) => `f${n ?? ""}${member !== undefined ? `_${member}` : ""}`;
      const f = of(a.fn, a.member);
      if (a.type === "dydx") return `dy/dx of ${f}${a.x !== undefined ? ` at x = ${a.x}` : ""}`;
      const what = a.type === "intersection" ? `intersection of ${f}${a.other !== undefined ? ` and ${of(a.other, a.otherMember)}` : ""}` : `${a.type ?? ""} of ${f}`;
      return a.lower !== undefined && a.upper !== undefined ? `${what} on [${a.lower}, ${a.upper}]` : what;
    }
    case "construct_geometry": {
      // "triangle ABC, length BC": what it built, as the student would say it.
      const objs = (a.objects as { type?: string; name?: string; points?: string[]; of?: string[] }[] | undefined) ?? [];
      const said = objs.filter((o) => o.type !== "point").map((o) => [String(o.type ?? "").replace(/_/g, " "), (o.points ?? o.of)?.join("") ?? o.name].filter(Boolean).join(" "));
      return said.length ? said.slice(0, 3).join(", ") + (said.length > 3 ? "…" : "") : objs.length ? `${objs.length} point${objs.length === 1 ? "" : "s"}` : "";
    }
    default:
      return "";
  }
}

/** A tool's result, readable: Calculator entries as "input → output", everything else as JSON. */
function toolOutput(name: string, output: unknown): string {
  const text = typeof output === "string" ? output : JSON.stringify(output);
  try {
    const j = JSON.parse(text) as unknown;
    if (name === "calculate" && Array.isArray(j))
      return (j as { input: string; output?: string; error?: string }[]).map((e) => `${e.input}  →  ${e.output ?? e.error}`).join("\n");
    return JSON.stringify(j, null, 2);
  } catch {
    return text;
  }
}


/** One tool call in beUI's ToolResult: what it did, then its output (or the picture it saw). */
function ToolCall({ part, running }: { part: ToolPart; running: boolean }) {
  const name = getToolName(part);
  const Icon = TOOL_ICONS[name] ?? CircleCheckIcon;
  const [doing, did] = TOOL_VERBS[name] ?? [name, name];
  const subject = toolSubject(name, part.input as Record<string, unknown>);
  const finished = part.state === "output-available" || part.state === "output-error";
  const failed = part.state === "output-error";
  const screen = part.state === "output-available" && isScreenOutput(part.output) ? part.output : null;
  const output = part.state === "output-available" && !screen ? toolOutput(name, part.output) : undefined;
  return (
    <ToolResult
      tool={name}
      icon={<Icon className="size-4" />}
      title={
        <>
          {running && !finished ? doing : finished ? did : `Stopped: ${did}`}
          {subject && <span className="ml-1 font-casmath text-[1.02em] text-foreground/80">{subject}</span>}
        </>
      }
      status={failed || (!running && !finished) ? "error" : finished ? "success" : "running"}
      copyText={failed ? part.errorText : output}
      // One line while it runs, as the steps always were; its result opens on a click.
      defaultOpen={false}
      className="w-full"
    >
      {failed ? (
        <ToolResultOutput language="text">{part.errorText ?? ""}</ToolResultOutput>
      ) : screen ? (
        // What the agent saw, as a picture, not its base64.
        <img src={`data:${screen.image.mediaType};base64,${screen.image.data}`} alt={screen.text} className="max-h-56 w-auto max-w-full rounded-lg border" />
      ) : output !== undefined ? (
        <ToolResultOutput language={/^[[{]/.test(output) ? "json" : "text"}>{output}</ToolResultOutput>
      ) : (
        <span className="text-muted-foreground">No result yet.</span>
      )}
    </ToolResult>
  );
}

// ---- The live view and the document card (AI mode)

/** What the agent is doing now, for the live view's status line. */
function activity(parts: Part[]): string {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]!;
    if (isToolUIPart(p) && (p.state === "input-streaming" || p.state === "input-available")) {
      const name = getToolName(p);
      const subject = toolSubject(name, p.input as Record<string, unknown>);
      return `${(TOOL_VERBS[name] ?? [name])[0]}${subject ? ` ${subject}` : ""}`;
    }
    if (p.type === "reasoning" && p.state === "streaming") return "Thinking";
    if (p.type === "text" && p.state === "streaming") return "Writing the answer";
  }
  // Between steps: what it last did, which is what the screen shows.
  const done = [...parts].reverse().find(isToolUIPart);
  if (done) {
    const name = getToolName(done);
    const subject = toolSubject(name, done.input as Record<string, unknown>);
    return `${(TOOL_VERBS[name] ?? [name, name])[1]}${subject ? ` ${subject}` : ""}`;
  }
  return "Working";
}

/** A card from earlier in the chat, for a document no longer on the calculator: its screen as its reply left it. */
function PastCard({ name, screen }: { name?: string; screen: string }) {
  return (
    // The live card's frame, bar for bar, so a live card turning into its picture doesn't change the chat's height.
    <figure className="relative w-full max-w-xl overflow-hidden rounded-2xl bg-border p-px">
      <div className="overflow-hidden rounded-[15px] bg-card">
        <figcaption className="flex h-9 items-center gap-2 border-b border-border/60 px-3 text-xs">
          <CalculatorIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="truncate font-medium">{name ?? "Earlier document"}</span>
        </figcaption>
        <img src={screen} alt={`The calculator screen for ${name ?? "an earlier document"}, as this reply left it`} className="block aspect-4/3 w-full" />
        <div className="flex h-11 items-center border-t px-3 text-xs text-muted-foreground">As this reply left it. The calculator has moved on to another document.</div>
      </div>
    </figure>
  );
}

/** highlights: how many of the assistant's highlights are on the calculator now. */
export type DocInfo = { open: boolean; title: string; pages: string[]; dirty: boolean; saved: boolean; highlights?: number };

/**
 * AI mode's calculator: the real screen (moved in through onSlot), seen but
 * never touched, always at the end of the conversation. While the agent
 * works it's live, under a turning light and a sweep; otherwise it's the
 * document as it stands, with Save, .tns and Open.
 */
function CalculatorCard({
  onSlot,
  live,
  status,
  info,
  doc,
}: {
  onSlot: (el: HTMLDivElement | null) => void;
  live: boolean;
  status: string;
  info: DocInfo;
  doc: DocActions;
}) {
  // Seen arriving (the agent made or opened it just now): it settles in; one already there is simply shown.
  const [enter] = React.useState(live);
  // The bars keep their height in both states, so going live and back never moves the chat: only what's in them crossfades.
  const bar = "absolute inset-0 flex items-center gap-2 px-3 transition-opacity duration-300 ease-out";
  return (
    <motion.div
      key="card"
      // A fade only: it may be moving on from an earlier reply, and anything that travels would nudge the chat.
      initial={enter ? { opacity: 0 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.18, ease: [0.23, 1, 0.32, 1] } }}
      transition={{ type: "spring", duration: 0.5, bounce: 0 }}
      data-live={live}
      className="relative w-full max-w-xl overflow-hidden rounded-2xl bg-border p-px shadow-[0_12px_40px_-16px_rgba(0,0,0,0.7)]"
      aria-label={live ? `Live view: ${status}` : `${info.title}, as it stands`}
      role={live ? "status" : "group"}
    >
      <div aria-hidden className="live-border absolute -inset-1/2" />
      <div className="relative overflow-hidden rounded-[15px] bg-card">
        <div className="relative h-9 border-b border-border/60 text-xs">
          <div className={cn(bar, !live && "pointer-events-none opacity-0")} aria-hidden={!live}>
            <span className="relative flex size-2 shrink-0">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-sky-400 opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-sky-400" />
            </span>
            <TextShimmer className="truncate font-medium">{status}</TextShimmer>
            <span className="ml-auto shrink-0 rounded-full bg-sky-400/10 px-2 py-0.5 text-[12px] font-semibold tracking-wide text-sky-300 uppercase">Live</span>
          </div>
          <div className={cn(bar, live && "pointer-events-none opacity-0")} aria-hidden={live}>
            <CalculatorIcon className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate font-medium">
              {info.dirty ? "*" : ""}
              {info.title}
            </span>
            <span className="truncate text-muted-foreground">{info.pages.join(" · ")}</span>
          </div>
        </div>
        <div className="relative">
          {/* The calculator's own screen is put in here: seen, never touched. */}
          {/* The screen's shape before the screen is moved in (a frame later), so the card is never briefly short. */}
          <div ref={onSlot} inert className="pointer-events-none aspect-4/3 select-none" />
          <div aria-hidden className="live-sweep pointer-events-none absolute inset-0" />
        </div>
        <div inert={live} className={cn("flex h-11 items-center justify-end gap-1 border-t px-2 transition-opacity duration-300 ease-out", live && "opacity-40")}>
            {info.open && !info.saved && (
              <Button variant="ghost" size="sm" onClick={doc.save}>
                <SaveIcon className="size-4" />
                Save
              </Button>
            )}
            {info.open && (
              <Button variant="ghost" size="sm" onClick={doc.download}>
                <DownloadIcon className="size-4" />
                .tns
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={doc.open}>
              Open in the calculator
            </Button>
        </div>
      </div>
    </motion.div>
  );
}

// ---- Messages

const textOf = (m: CalcMessage) => m.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n\n");

/** Before the first step, while the model reads the question: beUI's reasoning text cycles through these. */
const WAITING = ["Reading the question", "Looking at the calculator", "Working out the steps"];

/**
 * What the agent is doing now: beUI's spinner and reasoning text, each new
 * step's line cascading in letter by letter over the last ("Plotting f1(x)…").
 * phrases: the line now; several cycle (the wait before the first step).
 */
function WorkingStatus({ phrases }: { phrases: string[] }) {
  // A long subject (a whole calculate list) is cut, as the line has one row.
  const lines = phrases.map((p) => (p.length > 56 ? `${p.slice(0, 55).trimEnd()}` : p));
  return (
    <span className="flex min-w-0 items-center overflow-hidden">
      {/* The letters are for the eye: the line is read once, plainly, by the status row around it (beUI's own live region would repeat every phrase). */}
      <span aria-hidden className="flex min-w-0">
        <ReasoningText phrases={lines} variant="cascade" interval={2200} indicator={<Loader size={12} speed={0.8} label="" className="text-current" />} className="min-w-0 gap-2" />
      </span>
      <span className="sr-only">{lines[0]}</span>
    </span>
  );
}

/** One step of a turn: what it said, a question, its thinking, or a tool run (a ToolResult you can open). */
function StepContent({ it, running }: { it: StepItem; running: boolean }) {
  if (it.kind === "text") return <Markdown streaming={running && it.streaming} className="text-muted-foreground">{it.text}</Markdown>;
  if (it.kind === "ask") return <AskUser part={it.part} />;
  if (it.part.type === "reasoning") return it.part.text.trim() ? <p className="whitespace-pre-wrap text-muted-foreground">{it.part.text.trim()}</p> : null;
  if (isToolUIPart(it.part)) return <ToolCall part={it.part} running={running} />;
  return null;
}

/** A thought's first sentence, for its one-line row. */
const gist = (text: string) => text.trim().split(/(?<=[.!?])\s|\n/)[0]!.slice(0, 140);

const stepItem = (it: StepItem, running: boolean): AgentActivityItem => ({ id: it.key, type: "text", content: <StepContent it={it} running={running} /> });

/**
 * One move: its steps open while it's the one under way, folded to a line
 * ("Added a page Graphs · 3 steps") once it's done.
 */
function MoveFold({ move, running, current }: { move: Move; running: boolean; current: boolean }) {
  const [open, setOpen] = React.useState<boolean>();
  const shown = open ?? current;
  const tools = move.items.flatMap((it) => (it.kind === "part" && isToolUIPart(it.part) ? [it.part] : []));
  const failed = tools.some((p) => p.state === "output-error");
  const lead = [...tools].reverse().find((p) => MOVES.has(getToolName(p))) ?? tools[0];
  const name = lead ? getToolName(lead) : "";
  const Icon = lead ? (TOOL_ICONS[name] ?? CircleCheckIcon) : BrainIcon;
  const subject = lead ? toolSubject(name, lead.input as Record<string, unknown>) : "";
  const verb = lead ? (TOOL_VERBS[name] ?? [name, name])[1] : current ? "Thinking" : "Thought it through";
  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-expanded={shown}
        onClick={() => setOpen(!shown)}
        className={cn(
          "group flex min-h-7 w-full min-w-0 items-center gap-2 rounded-md px-1.5 text-left outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          failed ? "text-destructive" : "text-muted-foreground",
        "disabled:opacity-50 disabled:pointer-events-none")}
      >
        <span aria-hidden className="grid size-4 shrink-0 place-items-center">
          {current ? <Loader size={14} speed={0.8} label="Working" className="text-current" /> : <Icon className="size-4" />}
        </span>
        <span className="min-w-0 truncate">
          {verb}
          {subject && <span className="ml-1 font-casmath text-[1.02em] text-foreground/80">{subject}</span>}
          {tools.length > 1 && <span className="ml-1.5 text-muted-foreground/70">· {tools.length} steps</span>}
        </span>
        <ChevronDownIcon aria-hidden className={cn("size-3.5 shrink-0 transition-transform duration-200", shown && "rotate-180")} />
      </button>
      <AgentDisclosure open={shown}>
        <div className="mt-1 ml-[calc(0.375rem+0.5rem-1px)] flex flex-col gap-1 border-l border-border pl-3">
          {move.items.map((it) => (
            <StepContent key={it.key} it={it} running={running} />
          ))}
        </div>
      </AgentDisclosure>
    </div>
  );
}

/**
 * A turn's working, in beUI's AgentActivity: its thinking, each tool run and
 * what it said between them. Live while the agent works, what it's doing now
 * spinning and shimmering at the top, and kept as moves, so an earlier move
 * folds away (rather than jumping) when the next starts; folded to a summary
 * once it's done, so the answer stands on its own.
 */
function TurnActivity({ steps, running, last, parts }: { steps: Group[]; running: boolean; last: boolean; parts: Part[] }) {
  // Open while it works and after, while it's the latest reply: folding it then would move the chat as the answer lands.
  // It folds once the student sends their next message (the chat moves on to that anyway), unless they opened or shut it.
  const [open, setOpen] = React.useState<boolean>();
  // A question to the student isn't work on the calculator: a turn that only asked doesn't count it as a step.
  const tools = parts.filter(isToolUIPart).filter((p) => getToolName(p) !== "ask_user");
  const failed = tools.filter((p) => p.state === "output-error").length;
  const thought = parts.some((p) => p.type === "reasoning");
  const changed = tools.some((p) => !LOOKING.has(getToolName(p)));
  const summary = tools.length
    ? `${changed ? "Worked on the calculator" : "Looked at the calculator"} in ${tools.length} step${tools.length === 1 ? "" : "s"}${failed ? `, ${failed} failed` : ""}`
    : "Thought";
  const list = moves(steps);
  const items: AgentActivityItem[] =
    list.length === 1 && !running
      ? // A thought stays folded to a line even here: written out in full, it reads like part of the reply.
        list[0]!.items.flatMap((it): AgentActivityItem[] =>
          // A turn that only thought has the one fold ("Thought") around its thinking, not a second inside it.
          // Between tools, a thought is beUI's one-line trace: "Thought", and its gist.
          it.kind === "part" && it.part.type === "reasoning" && tools.length
            ? it.part.text.trim()
              ? [{ id: it.key, type: "trace", kind: "thinking", label: "Thought", detail: gist(it.part.text) }]
              : []
            : [stepItem(it, running)],
        )
      : // While it works only the latest move is in view; done, every move is a fold.
        list.flatMap((m, i): AgentActivityItem[] =>
          !running || i === list.length - 1
            ? [{ id: m.key, type: "text", content: <MoveFold move={m} running={running} current={running && i === list.length - 1} /> }]
            : [],
        );
  const DoneIcon = failed ? CircleAlertIcon : thought && !tools.length ? BrainIcon : CircleCheckIcon;
  return (
    <AgentActivity
      items={items}
      status={running ? "working" : "complete"}
      activeLabel={activity(parts)}
      summary={summary}
      // A turn that only thought starts folded: its thinking isn't work the student needs to see.
      open={running || (open ?? (last && tools.length > 0))}
      onOpenChange={setOpen}
      collapseOnComplete={false}
      renderWorkingStatus={({ label }) => <WorkingStatus phrases={[String(label)]} />}
      renderCompletedStatus={({ summary: s }) => (
        <span className={cn("flex min-w-0 items-center gap-2", failed > 0 && "text-destructive")}>
          <DoneIcon aria-hidden className="size-4 shrink-0" />
          <span className="truncate">{s}</span>
        </span>
      )}
      // Tool results open inside it, so it gets more room than beUI's default.
      maxHeight={360}
    />
  );
}

/** ask_user, as beUI's ApprovalCard: the question, its options and (if allowed) their own answer; once answered, what they said. */
function AskUser({ part, onAnswer }: { part: ToolPart; onAnswer?: (answer: string) => void }) {
  if (part.state === "input-streaming") return null;
  const input = (part.input ?? {}) as AskUserInput;
  const options = (input.options ?? []).slice(0, 4);
  const answered = part.state === "output-available" ? String(part.output) : null;
  return (
    <ApprovalCard
      title="The assistant asks"
      questions={[
        {
          id: "q",
          title: input.question,
          options: options.map((o) => ({ value: o, label: o })),
          allowCustom: input.allowFreeText || !options.length,
          customPlaceholder: options.length ? "Or type your own answer" : "Type your answer",
        },
      ]}
      status={answered !== null ? "answered" : onAnswer ? "pending" : "rejected"}
      result={answered !== null ? <>You answered: <span className="text-foreground">{answered}</span></> : "Not answered."}
      submitLabel="Send"
      onSubmit={(answers) => {
        const a = answers.q;
        const answer = a?.custom?.trim() || a?.selected[0];
        if (answer) onAnswer?.(answer);
      }}
      className="w-full"
    />
  );
}

/** Under a student's message: the mode it was sent in, when it wasn't Solve. */
function ModeChip({ mode }: { mode: Mode }) {
  const Icon = MODE_ICONS[mode];
  return (
    <span className="flex items-center gap-1 self-end text-xs text-sky-300/90">
      <Icon className="size-3" aria-hidden />
      {MODES[mode].label} mode
    </span>
  );
}

/** beUI's copy button, as a quiet icon under a student's message. */
function CopyAction({ text }: { text: string }) {
  return (
    <Tooltip content="Copy" side="top">
      <CopyButton value={text} className="size-7 justify-center border-transparent px-0" />
    </Tooltip>
  );
}

/**
 * Undo changes: the first click asks (the action lights up and its label
 * says so), the second puts the calculator back, as the screen's Clear all
 * does. It answers in itself, so there's no toast.
 */
function UndoAction({ onUndo }: { onUndo: () => Promise<boolean> }) {
  const [confirming, setConfirming] = React.useState(false);
  React.useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(t);
  }, [confirming]);
  return (
    <ResponseAction
      label={confirming ? "Click again to undo this reply's changes" : "Undo changes"}
      active={confirming}
      onClick={() => {
        if (!confirming) return setConfirming(true);
        setConfirming(false);
        void onUndo();
      }}
    >
      <IconSwap id={confirming ? "ask" : "undo"}>
        {confirming ? <CheckIcon className="size-3.5 text-destructive" /> : <Undo2Icon className="size-3.5" />}
      </IconSwap>
    </ResponseAction>
  );
}

function AssistantTurn({
  message,
  busy,
  last,
  latest,
  fresh,
  onRetry,
  onAnswer,
  onUndo,
  onContinue,
  onClearHighlights,
  pages,
  onPageLink,
  citeDoc,
  onCite,
}: {
  message: CalcMessage;
  busy: boolean;
  last: boolean;
  /** The last message of the chat: its working stays open; it folds as the student sends the next (in that same frame). */
  latest: boolean;
  /** Sent while this view was open: it rises in. */
  fresh: boolean;
  onRetry: () => void;
  /** Answers this turn's open question; only while it's the last message. */
  onAnswer?: (toolCallId: string, answer: string) => void;
  /** Only on the latest reply, when it changed the calculator and the chat's document is open. */
  onUndo?: () => Promise<boolean>;
  /** Only on the latest reply, when it stopped at the step limit. */
  onContinue?: () => void;
  /** Only on the latest reply, while the assistant's highlights are on the calculator. */
  onClearHighlights?: () => void;
  /** The chat's open document's pages, which page names in the reply link to. */
  pages?: string[];
  onPageLink?: (i: number) => void;
  /** The chat's open document, which the reply's citations point into, and what opening one does. */
  citeDoc?: CasDocument;
  onCite?: (c: Cited) => void;
}) {
  const running = busy && last;
  const citeId = React.useId();
  // Copied without its citation markers, which only mean something on screen.
  const reply = citeReply(textOf(message), undefined).text.trim();
  const all = groups(message.parts);
  // The answer is what follows the last step; everything before it is working.
  const lastStep = all.map((g) => g.kind).lastIndexOf("steps");
  const steps = all.slice(0, lastStep + 1);
  const answer = all.slice(lastStep + 1).filter((g) => g.kind !== "steps");
  const paused = Boolean(message.metadata?.limit) && !running;
  const stopped = Boolean(message.metadata?.stopped) && !running;
  // Citations ([cite: 1.1 entry 3]) as numbered markers, numbered across the answer's paragraphs, and their sources.
  let cited: Cited[] = [];
  const texts = answer.map((g) => {
    if (g.kind !== "text") return "";
    const r = citeReply(g.text, onCite ? citeDoc : undefined, cited);
    cited = r.cited;
    return r.text;
  });
  const citePrefix = `cite-${citeId.replace(/:/g, "")}`;
  const cites = onCite ? { prefix: citePrefix, titles: cited.map((c) => c.title), open: (k: number) => cited[k] && onCite(cited[k]) } : undefined;
  const extra =
    onUndo || onClearHighlights ? (
      <>
        {onUndo && <UndoAction onUndo={onUndo} />}
        {onClearHighlights && (
          <ResponseAction label="Clear highlights" onClick={onClearHighlights}>
            <EraserIcon className="size-3.5" />
          </ResponseAction>
        )}
      </>
    ) : undefined;
  return (
    <Message from="assistant" animateIn={fresh}>
      <MessageContent className="gap-3">
        {/* Open until the whole turn ends, answer and all, so the chat settles once rather than when the answer starts. */}
        {steps.length > 0 && <TurnActivity steps={steps} running={running} last={latest} parts={message.parts} />}
        <StreamingResponse
          status={running ? "streaming" : "complete"}
          copyText={reply || undefined}
          // As before: the actions only under a reply (or with Undo or Clear highlights), Retry on the latest.
          onRetry={last && (reply || extra || stopped) ? onRetry : undefined}
          actions={extra}
          // Code is beUI's CodeBlock (Markdown), so StreamingResponse's own box for <pre> stands down.
          contentClassName="flex flex-col gap-3 [&_pre]:my-0 [&_pre]:rounded-none [&_pre]:border-0 [&_pre]:bg-transparent [&_pre]:p-0"
          actionsClassName="-ml-1.5"
        >
          {answer.map((g, i) =>
            g.kind === "ask" ? (
              <AskUser key={g.part.toolCallId} part={g.part} onAnswer={onAnswer && !busy ? (a) => onAnswer(g.part.toolCallId, a) : undefined} />
            ) : (
              <Markdown key={i} streaming={running && g.streaming} onPageLink={pages?.length ? onPageLink : undefined} cites={cites}>
                {pages?.length ? linkPages(texts[i]!, pages) : texts[i]!}
              </Markdown>
            ),
          )}
          {cited.length > 0 && onCite && (
            <Citations
              idPrefix={citePrefix}
              title="On the calculator"
              citations={cited.map((c, k) => ({
                id: `c${k}`,
                title: c.title,
                domain: c.detail,
                icon: React.createElement(CITE_ICONS[c.kind] ?? LayersIcon),
                onSelect: () => onCite(c),
              }))}
            />
          )}
          {stopped && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <CircleStopIcon className="size-3.5 shrink-0" aria-hidden />
              Stopped. What it did so far is on the calculator.
            </div>
          )}
          {paused && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-muted-foreground">
              <PauseIcon className="size-3.5 shrink-0" aria-hidden />
              Paused after {typeof message.metadata?.limit === "number" ? message.metadata.limit : MAX_STEPS} steps.
              {onContinue && (
                <Button size="sm" variant="outline" onClick={onContinue}>
                  Continue
                </Button>
              )}
            </div>
          )}
        </StreamingResponse>
      </MessageContent>
    </Message>
  );
}

// ---- The composer's menus: the mode, the model (beUI's PromptInput draws it) and how hard it thinks

const EFFORTS: { id: Effort; name: string }[] = [
  { id: "off", name: "Off" },
  { id: "low", name: "Low" },
  { id: "medium", name: "Medium" },
  { id: "high", name: "High" },
];

/** The look of PromptInput's own model button, for the menus beside it. */
const MENU_TRIGGER =
  "inline-flex h-8 min-w-0 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground outline-none transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-foreground/[0.06] data-[state=open]:text-foreground [&_svg]:size-3.5 [&_svg]:shrink-0";

/** Every model the student's keys can use, for PromptInput's model menu; the service is named when there's more than one. */
function modelOptions(config: AiConfig): PromptModel[] {
  const providers = (Object.keys(PROVIDERS) as ProviderId[]).filter((p) => usable(config, p));
  return providers.flatMap((p) =>
    modelsFor(config, p).map((id) => ({
      value: `${p}::${id}`,
      label: providers.length > 1 ? `${modelName(id)} · ${PROVIDERS[p].label}` : modelName(id),
    })),
  );
}

/** compact: the side panel, where the thinking menu shows only its icon (its name stays in its label). */
function EffortMenu({ config, setConfig, compact = false }: { config: AiConfig; setConfig: (c: AiConfig) => void; compact?: boolean }) {
  const effort = EFFORTS.find((e) => e.id === (config.effort ?? "low")) ?? EFFORTS[1]!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        <button type="button" aria-label={`Thinking: ${effort.name}`} className={cn(MENU_TRIGGER, "disabled:opacity-50 disabled:pointer-events-none")}>
          <BrainIcon />
          {!compact && effort.name}
          <ChevronDownIcon />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-40">
        <DropdownMenuLabel>Thinking</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={effort.id} onValueChange={(v) => setConfig({ ...config, effort: v as Effort })}>
          {EFFORTS.map((e) => (
            <DropdownMenuRadioItem key={e.id} value={e.id} closeOnSelect>
              {e.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const MODE_ICONS: Record<Mode, LucideIcon> = { solve: SparklesIcon, exam: PenLineIcon, guide: GraduationCapIcon, check: ListChecksIcon };

/** The modes as slash commands too: /exam and so on switch the mode from the keyboard. */
const MODE_COMMANDS: PromptCommand[] = MODE_IDS.map((id) => {
  const I = MODE_ICONS[id];
  return { value: id, label: MODES[id].label, description: MODES[id].blurb, icon: <I /> };
});

/** The mode menu: how much the assistant does (modes.ts). Anything but Solve shows its name in colour, so it's never forgotten. */
function ModeMenu({ config, setConfig, compact = false }: { config: AiConfig; setConfig: (c: AiConfig) => void; compact?: boolean }) {
  const mode = modeOf(config);
  const Icon = MODE_ICONS[mode];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        <button type="button" aria-label={`Mode: ${MODES[mode].label}`} className={cn(MENU_TRIGGER, mode !== "solve" && "text-sky-300", "disabled:opacity-50 disabled:pointer-events-none")}>
          <Icon />
          {/* In the narrow panel only Solve hides its name: another mode is named, so it's never forgotten. */}
          {(!compact || mode !== "solve") && MODES[mode].label}
          <ChevronDownIcon />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-72">
        <DropdownMenuLabel>Mode</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={mode} onValueChange={(v) => setConfig({ ...config, mode: v as Mode, tutor: undefined })}>
          {MODE_IDS.map((id) => {
            const I = MODE_ICONS[id];
            return (
              <DropdownMenuRadioItem key={id} value={id} closeOnSelect textValue={MODES[id].label} className="items-start">
                <I className="mt-0.5 size-4 shrink-0" />
                <span className="flex flex-col">
                  {MODES[id].label}
                  <span className="text-xs text-muted-foreground">{MODES[id].blurb}</span>
                </span>
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ---- Settings: one service at a time

const SERVICE_NAMES: Record<ProviderId, string> = { ...Object.fromEntries((Object.keys(PROVIDERS) as ProviderId[]).map((p) => [p, PROVIDERS[p].label])), custom: "Custom (OpenAI-compatible)" } as Record<ProviderId, string>;

/**
 * The model ID: typed in beUI's Input, and once the service has listed its
 * models, those that match what's typed drop down under it to pick from (an
 * ID the list doesn't have is used as typed). ▲▼ move, Enter picks, Esc closes.
 * beUI's Combobox can't do this: it searches a list but can't keep text the
 * list doesn't have, and it clears what was typed when it closes.
 */
function ModelField({ id, value, list, placeholder, onChange }: { id: string; value: string; list: string[]; placeholder: string; onChange: (v: string) => void }) {
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const q = value.trim().toLowerCase();
  const matches = list.filter((m) => m.toLowerCase().includes(q));
  const show = open && matches.length > 0 && !(matches.length === 1 && matches[0] === value);
  const pick = (m: string) => {
    onChange(m);
    setOpen(false);
  };
  return (
    <div className="relative">
      <Input
        id={id}
        role="combobox"
        aria-expanded={show}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={show ? `${id}-${active}` : undefined}
        aria-label="Model"
        spellCheck={false}
        autoComplete="off"
        placeholder={list.length ? `Search ${list.length} listed models, or type an ID` : placeholder}
        value={value}
        onChange={(v) => {
          onChange(v);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (!show) {
            if (e.key === "ArrowDown" && list.length) {
              e.preventDefault();
              setOpen(true);
            }
            return;
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(matches[Math.min(active, matches.length - 1)]!);
          } else if (e.key === "Escape") {
            // Closes the list only, not the dialog.
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {show && (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label="Listed models"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-y-auto overscroll-contain rounded-2xl border border-border bg-popover p-1 shadow-lg"
        >
          {matches.map((m, i) => (
            <li
              key={m}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              ref={i === active ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
              onPointerDown={(e) => e.preventDefault()}
              onPointerMove={() => setActive(i)}
              onClick={() => pick(m)}
              className={cn("cursor-default truncate rounded-xl px-3 py-1.5 text-sm text-foreground", i === active && "bg-foreground/[0.06]")}
            >
              {m}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const IMAGE_CHOICES = { auto: "Detect automatically", yes: "Yes", no: "No (describe the screen in words)" };

/**
 * Whether this model reads images (OpenAI-compatible services, where some
 * don't). Detect tries a picture and, if it's refused, remembers No; the
 * screen then goes to the model in words. The student can set it either way.
 */
function ImagesField({ value, onChange }: { value: boolean | undefined; onChange: (v: boolean | undefined) => void }) {
  return (
    <ChoiceField
      label="This model reads images"
      hint="Screenshots and pictures you attach go only to models that read them; others get the screen described in words."
      value={value === undefined ? "auto" : value ? "yes" : "no"}
      choices={IMAGE_CHOICES}
      onChange={(v) => onChange(v === "auto" ? undefined : v === "yes")}
    />
  );
}

/** A labelled choice in beUI's Select: the service, the Behaviour settings' lengths, limits and on/off switches. */
function ChoiceField<T extends string>({ label, hint, value, choices, onChange }: { label: string; hint?: string; value: T; choices: Record<T, string>; onChange: (v: T) => void }) {
  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <Select value={value} onValueChange={(v) => onChange(v as T)}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder={label} />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(choices) as T[]).map((id) => (
            <SelectItem key={id} value={id}>
              {choices[id]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const LENGTHS: Record<ReplyLength, string> = { brief: "Brief", normal: "Normal", detailed: "Detailed" };
const STEP_CHOICES = Object.fromEntries(STEP_LIMITS.map((n) => [String(n), `${n} steps`])) as Record<`${StepLimit}`, string>;
const ON_OFF = { on: "On", off: "Off" };
/** Unset is on: these settings only ever turn something off. */
const onOff = (v: boolean | undefined) => (v === false ? "off" : "on");

/** Whether two configs use the same service, key and model: Behaviour can be saved without a working service. */
const sameService = (a: AiConfig, b: AiConfig) =>
  a.provider === b.provider && a.baseUrl === b.baseUrl && a.keys[a.provider] === b.keys[b.provider] && (a.models[a.provider] ?? "") === (b.models[b.provider] ?? "");

/** A section's small heading in the settings. */
const HEADING = "text-xs font-medium tracking-wide text-muted-foreground uppercase";

export function AssistantSettings({
  open,
  onOpenChange,
  config,
  setConfig,
  onDeleteAll,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  config: AiConfig;
  setConfig: (c: AiConfig) => void;
  /** Delete every chat; false if a reply is running. */
  onDeleteAll?: () => Promise<boolean>;
}) {
  const [draft, setDraft] = React.useState(config);
  const [fetching, setFetching] = React.useState<ButtonState>("idle");
  const [fetched, setFetched] = React.useState<string | null>(null);
  const [waitForReply, setWaitForReply] = React.useState(false);
  React.useEffect(() => {
    if (open) {
      setDraft(config);
      setWaitForReply(false);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    setFetched(null);
    setFetching("idle");
  }, [draft.provider]);
  const p = draft.provider;
  const list = draft.lists?.[p] ?? [];
  const fetchModels = async () => {
    setFetching("loading");
    const ids = await listModels(draft, p);
    setDraft((d) => ({ ...d, lists: { ...(d.lists ?? {}), [p]: ids } }));
    setFetched(ids.length ? null : "Couldn't list the models. Check the key (and URL), or type the model ID.");
    setFetching(ids.length ? "success" : "error");
  };
  const keyUrl = PROVIDERS[p].keyUrl;
  const canSave = (usable(draft, p) && Boolean(modelOf(draft))) || sameService(draft, config);
  return (
    <CenterMorphModal open={open} onOpenChange={onOpenChange}>
      <CenterMorphModalContent ariaLabel="Assistant settings" showCloseButton className="dark max-w-md font-sans text-foreground">
        <form
          className="flex max-h-[85vh] flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            if (!canSave) return;
            setConfig(draft);
            onOpenChange(false);
          }}
        >
          <div className="px-5 pt-5 pr-12 pb-3">
            <h2 className="text-base font-semibold">Assistant settings</h2>
            <p className="mt-1 text-sm text-muted-foreground">Bring your own key. It stays in this browser and goes only to this service, with the calculator&apos;s state for each message.</p>
          </div>
          <div className="grid gap-4 overflow-y-auto px-5 pb-4">
            <h3 className={HEADING}>Service</h3>
            <ChoiceField label="Service" value={p} choices={SERVICE_NAMES} onChange={(v) => setDraft({ ...draft, provider: v })} />
            {p === "custom" && (
              <Input
                label="Base URL"
                placeholder="https://…/v1 or http://localhost:11434/v1"
                spellCheck={false}
                value={draft.baseUrl}
                onChange={(v) => setDraft({ ...draft, baseUrl: v.trim() })}
              />
            )}
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="ai-key" className="text-sm font-medium">
                  API key{p === "custom" ? " (if it needs one)" : ""}
                </label>
                {keyUrl && (
                  <a href={keyUrl} target="_blank" rel="noreferrer" className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline aria-disabled:opacity-50 aria-disabled:pointer-events-none">
                    Get a key
                  </a>
                )}
              </div>
              <Input
                id="ai-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="Paste your key"
                value={draft.keys[p] ?? ""}
                onChange={(v) => setDraft({ ...draft, keys: { ...draft.keys, [p]: v.trim() } })}
              />
            </div>
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="ai-model" className="text-sm font-medium">
                  Model
                </label>
                <StatefulButton
                  type="button"
                  variant="ghost"
                  size="sm"
                  state={fetching}
                  icon={<RefreshCcwIcon className="size-3.5" />}
                  loadingText="Fetching"
                  successText={`${list.length} models`}
                  errorText="Try again"
                  disabled={!(p === "custom" ? draft.baseUrl : draft.keys[p])}
                  onClick={() => void fetchModels()}
                >
                  Fetch models
                </StatefulButton>
              </div>
              <ModelField
                id="ai-model"
                placeholder={PROVIDERS[p].model || "model ID"}
                value={draft.models[p] ?? ""}
                list={list}
                onChange={(v) => setDraft((d) => ({ ...d, models: { ...d.models, [p]: v.trim() } }))}
              />
              {fetched && <p className="text-xs text-destructive">{fetched}</p>}
            </div>
            {(p === "custom" || p === "openrouter") && modelOf(draft, p) && (
              <ImagesField
                value={draft.vision?.[visionKey(p, modelOf(draft, p))]}
                onChange={(v) => {
                  const key = visionKey(p, modelOf(draft, p));
                  const { [key]: _was, ...rest } = draft.vision ?? {};
                  setDraft({ ...draft, vision: v === undefined ? rest : { ...rest, [key]: v } });
                }}
              />
            )}

            <h3 className={cn(HEADING, "mt-2 border-t pt-4")}>Behaviour</h3>
            <Input label="Reply language" placeholder="Same as my messages" value={draft.language ?? ""} onChange={(v) => setDraft({ ...draft, language: v })} />
            <ChoiceField label="Reply length" value={draft.length ?? "normal"} choices={LENGTHS} onChange={(v) => setDraft({ ...draft, length: v })} />
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="ai-about" className="text-sm font-medium">
                  About me
                </label>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {(draft.about ?? "").length}/{ABOUT_MAX}
                </span>
              </div>
              {/* beUI has no multi-line field; this one takes its Input's look. */}
              <textarea
                id="ai-about"
                rows={3}
                maxLength={ABOUT_MAX}
                placeholder="e.g. Year 12 Methods; show working like an exam answer"
                value={draft.about ?? ""}
                onChange={(e) => setDraft({ ...draft, about: e.target.value.slice(0, ABOUT_MAX) })}
                className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus-visible:border-foreground/25 focus-visible:ring-2 focus-visible:ring-ring/40"
              />
              <p className="text-xs text-muted-foreground">Sent with every message. It shapes replies but doesn&apos;t change what a mode allows.</p>
            </div>
            <ChoiceField
              label="Let the assistant change the calculator"
              hint="Off: it only reads your pages and tells you what to enter."
              value={onOff(draft.canEdit)}
              choices={ON_OFF}
              onChange={(v) => setDraft({ ...draft, canEdit: v === "on" })}
            />
            <ChoiceField
              label="Send pictures of the screen"
              hint="Off: the model gets the screen described in words only."
              value={onOff(draft.pictures)}
              choices={ON_OFF}
              onChange={(v) => setDraft({ ...draft, pictures: v === "on" })}
            />
            <ChoiceField
              label="Steps per reply"
              hint="How far it goes before pausing to ask whether to continue."
              value={String(stepsOf(draft)) as `${StepLimit}`}
              choices={STEP_CHOICES}
              onChange={(v) => setDraft({ ...draft, steps: Number(v) as StepLimit })}
            />
            <ChoiceField
              label="Share tools with browser agents (WebMCP)"
              value={onOff(draft.webmcp)}
              choices={ON_OFF}
              onChange={(v) => setDraft({ ...draft, webmcp: v === "on" })}
            />
            {onDeleteAll && (
              <div className="grid gap-1.5">
                <span className="text-sm font-medium">Delete all chats</span>
                <div className="flex flex-wrap items-center gap-2">
                  {/* beUI's delete button asks for the tick itself, so there's no separate confirm. */}
                  <DeleteButton
                    labels={{ delete: "Delete all chats", confirm: "Delete every chat; this can't be undone", cancel: "Keep them", deleting: "Deleting", deleted: "Deleted every chat" }}
                    onDelete={async () => {
                      const done = await onDeleteAll();
                      setWaitForReply(!done);
                      if (!done) throw new Error("A reply is running");
                    }}
                  />
                  {waitForReply && <span className="text-xs text-muted-foreground">Wait for the reply to finish first.</span>}
                </div>
              </div>
            )}
            <p className="max-w-prose text-xs text-muted-foreground max-w-prose">
              WebMCP:{" "}
              {!modelContext()
                ? "not in this browser, so only this chat uses the calculator's tools."
                : draft.webmcp === false
                  ? "this browser has it, but sharing is off, so only this chat uses the calculator's tools."
                  : `this browser has it, so its agents can use the calculator's ${TOOLS.length} tools too.`}
            </p>
          </div>
          <div className="flex justify-end gap-2 border-t px-5 py-3">
            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!canSave}>
              Save
            </Button>
          </div>
        </form>
      </CenterMorphModalContent>
    </CenterMorphModal>
  );
}

// ---- The chat

/**
 * A message's box, widened by what hangs outside it: the actions sit 8 px out
 * (-ml-2, -mr-2) and their focus rings 3 px more, and the item's
 * content-visibility: auto clips its painting to its own box.
 */
const ITEM = "-mx-3 -mb-1 px-3 pb-1";


/** A big screenshot is scaled to 1568 px on its long side (what vision models read at), as JPEG. */
async function imageFile(file: File): Promise<FileUIPart | null> {
  if (!file.type.startsWith("image/")) return null;
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return { type: "file", mediaType: "image/jpeg", filename: file.name, url: c.toDataURL("image/jpeg", 0.9) };
}

// Memoised: the shell re-renders on every calculator key, and redrawing every reply (Markdown, KaTeX) each time lagged it.
export const AssistantChat = React.memo(function AssistantChat({
  assistant,
  immersive = false,
  onSettings,
  onLiveSlot,
  info,
  doc,
  className,
}: {
  assistant: Assistant;
  /** AI mode: the reply shows the calculator's screen live while the agent works on it. */
  immersive?: boolean;
  onSettings: () => void;
  onLiveSlot?: (el: HTMLDivElement | null) => void;
  /** The open document, for AI mode's calculator card. */
  info?: DocInfo;
  doc: DocActions;
  className?: string;
}) {
  const { chat, config, setConfig, host } = assistant;
  const { messages, sendMessage, status, stop, regenerate, error, clearError, addToolOutput } = useChat({ chat });
  React.useEffect(() => void loadMarkdown(), []);
  const [draft, setDraft] = React.useState("");
  const [files, setFiles] = React.useState<FileUIPart[]>([]);
  const picker = React.useRef<HTMLInputElement>(null);
  const viewport = React.useRef<HTMLElement>(null);
  const busy = status === "submitted" || status === "streaming";
  const ready = configured(config);
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  const working = Boolean(lastAssistant?.parts.some((p) => isToolUIPart(p) && !LOOKING.has(getToolName(p))));
  // Undo changes: on the latest reply, if its turn changed the calculator and the chat's document is still the one open.
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const undoable =
    !busy && Boolean(info?.open) && Boolean(lastUser) && assistant.thread.checkpoint?.after === lastUser!.id && messages.indexOf(lastAssistant!) > messages.indexOf(lastUser!);
  // Page names in replies link to the chat's document, while it's open.
  const pages = info?.open ? info.pages : undefined;
  // Citations point into the same document, so they resolve only while it's the one open.
  const citeDoc = info?.open ? host().snapshot().doc : undefined;
  // The messages a chat already had when it was opened are just shown; only ones sent since rise in.
  const shown = React.useRef<{ chat: Chat<CalcMessage>; ids: Set<string> } | null>(null);
  if (shown.current?.chat !== chat) shown.current = { chat, ids: new Set(messages.map((m) => m.id)) };
  const opened = shown.current.ids;

  // AI mode's calculator cards (docCards): one per document the agent changed, under the latest reply that changed it,
  // so a card stays with its reply as the chat goes on. The document on the calculator now is the live one (the real
  // screen, lent through onLiveSlot) while it's this chat's own; the others show the picture kept when their reply ended.
  const places = immersive ? docCards(messages, LOOKING) : null;
  const liveDoc = info?.open && onLiveSlot ? places?.current : undefined;
  const live = () =>
    info && onLiveSlot ? <CalculatorCard key="live" onSlot={onLiveSlot} live={busy && working} status={lastAssistant ? activity(lastAssistant.parts) : "Working"} info={info} doc={doc} /> : null;
  // A reply that changed two documents has a picture of the second only.
  const lastAt = new Map(places?.cards.map((c) => [c.at, c.doc]));
  const cardsAt = (m: CalcMessage) =>
    places?.cards
      .filter((c) => c.at === m.id)
      .map((c) => (c.doc === liveDoc ? live() : lastAt.get(m.id) === c.doc && m.metadata?.screen ? <PastCard key={c.doc} name={c.name} screen={m.metadata.screen} /> : null));
  // This chat's document with no reply that changed it (a chat from before cards were placed): its card goes last.
  const card = liveDoc !== undefined && !places?.cards.some((c) => c.doc === liveDoc) ? live() : null;

  const send = (text: string) => {
    if (busy || !ready || (!text.trim() && !files.length)) return;
    const s = host().snapshot();
    const mode = modeOf(config);
    const undone = assistant.takeNote()
      ? "The student undid your last reply's changes: the calculator is back as it was before that reply (files it saved stay in My Documents)."
      : undefined;
    const stoppedNote =
      messages.at(-1)?.role === "assistant" && messages.at(-1)?.metadata?.stopped
        ? "The student pressed Stop during your last reply, so it ended partway: what it did is on the calculator. Do only what this message asks."
        : undefined;
    const note = [undone, stoppedNote].filter(Boolean).join(" ") || undefined;
    const prefs = preferencesOf(config);
    const base = stateOf(s);
    const state = {
      ...base,
      // Whose the open document is, as the message starts (tools' own results leave it out: a document they just made
      // only becomes the chat's once they return).
      ...(base.document ? { document: { ...base.document, thisChats: Boolean(s.ownDoc) } } : {}),
      ...(immersive ? { studentView: "AI mode: they see this chat and a live view of the screen while you work, not the calculator itself" } : {}),
      ...(mode !== "solve" ? { mode, ...(MODE_REMINDERS[mode] ? { modeRule: MODE_REMINDERS[mode] } : {}) } : {}),
      ...(note ? { note } : {}),
      ...(prefs ? { preferences: prefs } : {}),
    };
    const context = contextBlock(state, s.view === "doc" ? pageContent(s.doc, s.doc.active, s.geoValues, s.settings) : null);
    clearError();
    void sendMessage({ text: text.trim(), files, metadata: { context, ...(mode !== "solve" ? { mode } : {}) } });
    // Their message comes into view, and the chat follows the reply from there, even if they'd scrolled up.
    requestAnimationFrame(() => requestAnimationFrame(() => viewport.current?.scrollTo({ top: viewport.current.scrollHeight })));
    setDraft("");
    setFiles([]);
  };
  const addFiles = async (list: File[]) => {
    const parts = (await Promise.all(list.map(imageFile))).filter((p): p is FileUIPart => p !== null);
    if (parts.length) setFiles((f) => [...f, ...parts].slice(0, 4));
  };

  const models = modelOptions(config);
  const providers = (Object.keys(PROVIDERS) as ProviderId[]).filter((p) => usable(config, p));
  const actions: PromptAction[] = [
    { value: "image", label: "Attach an image", description: "A screenshot or a photo of your working", icon: <ImagePlusIcon /> },
    { value: "keys", label: providers.length ? "Keys and services…" : "Add an API key…", description: "Your own key, kept in this browser", icon: <KeyRoundIcon /> },
  ];

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="relative min-h-0 flex-1">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 overflow-y-auto px-6 py-8 text-center">
            <span className="grid size-10 place-items-center rounded-2xl border border-border bg-card text-muted-foreground" aria-hidden>
              <SigmaIcon className="size-5" />
            </span>
            <div className="grid max-w-sm gap-1.5">
              <h2 className="text-base font-medium">{modeOf(config) !== "solve" || immersive ? MODES[modeOf(config)].title : "Ask about your maths"}</h2>
              <p className="text-sm text-muted-foreground">{ready ? MODES[modeOf(config)].description : "Add an API key to start. It stays in this browser."}</p>
            </div>
            {ready ? (
              <div className="flex max-w-md flex-wrap justify-center gap-2">
                {MODES[modeOf(config)].suggestions.map((s) => (
                  <Button key={s} variant="outline" size="sm" className="font-normal" onClick={() => send(s)}>
                    {s}
                  </Button>
                ))}
              </div>
            ) : (
              <Button size="sm" onClick={onSettings}>
                <KeyRoundIcon className="size-4" />
                Add an API key
              </Button>
            )}
            {card && <div className="mt-4 flex w-full justify-center">{card}</div>}
          </div>
        ) : (
          <MessageScroller
            label="Conversation"
            busy={busy}
            // AI mode has room for beUI's rail of message previews down the side.
            navigation={immersive ? "rail" : undefined}
            // Kept at the newest line without a glide: a glide restarted on every change made the chat chase and wobble.
            smooth={false}
            viewportRef={viewport}
            // The scroller keeps the newest line in view itself. The browser's own scroll anchoring would shift the view
            // when a card moves on from an earlier reply, which reads as the student scrolling away, and following stops.
            viewportClassName="[overflow-anchor:none]"
            className="h-full"
            contentClassName={cn("flex flex-col gap-6 py-4", immersive ? "mx-auto w-full max-w-3xl px-6 pb-8" : "px-4")}
          >
            {messages.map((m) =>
              m.role === "user" ? (
                <Message key={m.id} from="user" animateIn={!opened.has(m.id)}>
                  <MessageContent>
                    {m.parts.map((p, i) =>
                      p.type === "file" && p.mediaType.startsWith("image/") ? (
                        <img key={i} src={p.url} alt={p.filename ?? "Attached image"} className="max-h-48 rounded-2xl border" />
                      ) : null,
                    )}
                    {textOf(m) && (
                      <MessageBubble align="end" variant="soft">
                        <MessageBubbleContent className="whitespace-pre-wrap">{textOf(m)}</MessageBubbleContent>
                      </MessageBubble>
                    )}
                    {m.metadata?.mode && m.metadata.mode !== "solve" && <ModeChip mode={m.metadata.mode} />}
                    {textOf(m) && (
                      <MessageFooter className="opacity-0 transition-opacity motion-reduce:transition-none group-hover/message:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
                        <CopyAction text={textOf(m)} />
                      </MessageFooter>
                    )}
                  </MessageContent>
                </Message>
              ) : (
                <React.Fragment key={m.id}>
                <AssistantTurn
                  message={m}
                  busy={busy}
                  last={m === lastAssistant}
                  latest={m === messages.at(-1)}
                  fresh={!opened.has(m.id)}
                  onRetry={() => void regenerate({ messageId: m.id })}
                  onAnswer={m === messages.at(-1) ? (toolCallId, output) => void addToolOutput({ tool: "ask_user", toolCallId, output }) : undefined}
                  onUndo={undoable && m === lastAssistant ? assistant.undoLast : undefined}
                  onClearHighlights={m === lastAssistant && !busy && info?.highlights ? doc.clearHighlights : undefined}
                  onContinue={m === messages.at(-1) && !busy ? () => send("Continue.") : undefined}
                  pages={pages}
                  onPageLink={doc.openPage}
                  citeDoc={citeDoc}
                  onCite={citeDoc ? (c) => doc.cite(c.page, c.item) : undefined}
                />
                {/* No exit fade: a card moving on, or turning into its picture, swaps in one frame, so the chat never holds both. */}
                {cardsAt(m)}
                </React.Fragment>
              ),
            )}
            <AnimatePresence initial={false}>{card}</AnimatePresence>
            {status === "submitted" && (
              <Message from="assistant" animateIn>
                <MessageContent>
                  <div className="flex h-7 items-center text-sm text-muted-foreground">
                    <WorkingStatus phrases={WAITING} />
                  </div>
                </MessageContent>
              </Message>
            )}
            {error && (
              <Alert variant="destructive" open onOpenChange={(o) => !o && clearError()}>
                <AlertIcon />
                <AlertContent>
                  <AlertTitle>The assistant couldn&apos;t answer</AlertTitle>
                  <AlertDescription>{error.message}</AlertDescription>
                  <AlertAction>
                    <Button size="sm" variant="outline" onClick={() => void regenerate()}>
                      Try again
                    </Button>
                    <Button size="sm" variant="ghost" onClick={onSettings}>
                      Keys and services
                    </Button>
                  </AlertAction>
                </AlertContent>
                <AlertClose />
              </Alert>
            )}
          </MessageScroller>
        )}
      </div>
      <div className={cn("shrink-0 pb-4", immersive ? "mx-auto w-full max-w-3xl px-6" : "px-3 pt-1")}>
        {files.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2 px-1" aria-label="Attached images" role="group">
            {files.map((f, i) => (
              <span key={i} className="relative">
                <img src={f.url} alt={f.filename ?? "Attached image"} className="size-12 rounded-lg border object-cover" />
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label="Remove image"
                  onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))}
                  className="absolute -top-1.5 -right-1.5 size-5"
                >
                  <XIcon className="size-3" />
                </Button>
              </span>
            ))}
          </div>
        )}
        <PromptInput
          value={draft}
          onValueChange={setDraft}
          placeholder={ready ? "Ask about your maths…" : "Add an API key to start"}
          aria-label="Message the assistant"
          labels={{ addToPrompt: "Add", chooseModel: "Choose a model", send: "Send", stop: "Stop" }}
          minRows={immersive ? 2 : 1}
          models={models}
          model={ready ? `${config.provider}::${modelOf(config)}` : undefined}
          onModelChange={(v) => {
            const [p, id] = v.split("::") as [ProviderId, string];
            setConfig({ ...config, provider: p, models: { ...config.models, [p]: id } });
          }}
          actions={actions}
          onAction={(a) => (a === "image" ? picker.current?.click() : onSettings())}
          commands={MODE_COMMANDS}
          // A mode picked as /exam switches the mode; the command itself isn't sent.
          onCommand={(c) => {
            setConfig({ ...config, mode: c as Mode, tutor: undefined });
            setDraft((d) => d.replace(new RegExp(`(^|\\s)/${c} `), "$1"));
          }}
          leadingAction={<ModeMenu config={config} setConfig={setConfig} compact={!immersive} />}
          trailingAction={ready && <EffortMenu config={config} setConfig={setConfig} compact={!immersive} />}
          loading={busy}
          onStop={() => void stop()}
          onSubmit={(text) => (ready ? send(text) : onSettings())}
          onPaste={(e) => {
            const imgs = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
            if (imgs.length) {
              e.preventDefault();
              void addFiles(imgs);
            }
          }}
          className="bg-card shadow-[0_1px_0_0_rgba(255,255,255,0.04)_inset,0_10px_32px_-14px_rgba(0,0,0,0.7)]"
        />
        <input
          ref={picker}
          type="file"
          accept="image/*"
          aria-label="Attach images"
          multiple
          className="hidden disabled:opacity-50 disabled:pointer-events-none"
          onChange={(e) => {
            void addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
});
