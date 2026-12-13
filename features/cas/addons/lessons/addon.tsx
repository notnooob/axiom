// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Lessons: a teacher records the keys once and a student plays them back on
 * their own calculator. Keys come from the shell as they're pressed
 * (watchKeys, and watchMenu for menu picks) and are tidied as they come
 * (lesson.ts: typos taken back, menus wandered through, steps split at each
 * entry worked out, captions written). Stop opens the steps to edit: drag
 * or move them, merge two, take keys out, rewrite captions. Lessons stay in
 * this browser; one travels as a #L= link.
 *
 * Playing (player.ts) happens in a bar at the bottom of the window rather than
 * the panel, so a lesson someone sent opens straight into it with the
 * calculator in full view, and the window's edge glows while it presses keys.
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, Reorder, useDragControls, useReducedMotion } from "motion/react";
import { AddonIcon } from "../addon-icon";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Clapperboard,
  Combine,
  GripVertical,
  ListPlus,
  Loader2,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { Card } from "@/components/motion/card";
import { CopyButton } from "@/components/motion/copy-button";
import { DeleteButton } from "@/components/motion/delete-button";
import { Input } from "@/components/motion/input";
import { Tooltip } from "@/components/motion/tooltip";
import { cn } from "@/lib/utils";
import { pref, setPref } from "../../state/persist";
import { cue } from "../../sound";
import { toast } from "../../toast";
import type { AddonProps, AgentHost } from "../api";
import { AddonPanel, PanelHint } from "../kit/panel";
import { AddonBar, AddonGlow } from "../kit/bar";
import { capName, LINK, lessonLink, menuClosed, menuPicked, migrate, newStep, PAGE_NAMES, readLessonLink, record, startRec, tidy, writeCaption, type Lesson, type Rec, type Step, type Where } from "./lesson";
import { startText, usePlayer, type Player } from "./player";


/** Where the next key will land, read just before the calculator takes it. */
function whereNow(h: AgentHost): Where {
  const s = h.snapshot();
  const page = s.doc.pages[s.doc.active];
  return {
    nav: s.view !== "doc",
    menu: s.menu !== null,
    dialog: s.dialog !== null && s.dialog.kind !== "menu",
    kind: page?.kind,
    page: page ? `${page.kind}:${page.id}` : undefined,
  };
}

/** A step in the editor, with a name that stays with it as it's moved. */
type Draft = { lesson: Lesson; uids: number[] };
type View = { kind: "list" } | { kind: "record"; rec: Rec } | { kind: "edit"; draft: Draft; fresh: boolean };

let uid = 0;
const draftOf = (l: Lesson): Draft => ({ lesson: l, uids: l.steps.map(() => ++uid) });

const Chip = ({ text, on, onRemove }: { text: string; on?: boolean; onRemove?: () => void }) => (
  <kbd
    className={cn(
      "group/chip inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[13px] whitespace-pre-wrap transition-colors",
      on && "border-sky-300/60 bg-sky-400/20",
    )}
  >
    {text}
    {onRemove && (
      <button type="button" aria-label={`Take out ${text}`} onClick={onRemove} className="-mr-0.5 rounded text-muted-foreground hover:text-foreground focus-visible:text-foreground">
        <X size={11} aria-hidden />
      </button>
    )}
  </kbd>
);

const Act = ({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) => (
  <Tooltip content={label} side="bottom">
    <Button type="button" variant="ghost" size="icon" aria-label={label} onClick={onClick} disabled={disabled} className="size-7 [&_svg]:size-3.5">
      {children}
    </Button>
  </Tooltip>
);

export default function Lessons({ surface, setSurface, host, watchKeys, watchMenu, commands }: AddonProps) {
  const [lessons, setLessons] = useState<Lesson[]>(() => pref<Lesson[]>("lessons", []).map(migrate));
  const [view, setView] = useState<View>({ kind: "list" });
  const player = usePlayer(host, watchKeys);

  const keep = (fn: (ls: Lesson[]) => Lesson[]) =>
    setLessons((ls) => {
      const next = fn(ls);
      // Saved outside the updater: StrictMode runs updaters twice.
      setTimeout(() => setPref("lessons", next));
      return next;
    });

  // Recording: each key, and each menu pick or close, goes to the recorder.
  const recording = view.kind === "record";
  useEffect(() => {
    if (!recording || !watchKeys || !host) return;
    const rec = (fn: (r: Rec) => Rec) => setView((v) => (v.kind === "record" ? { ...v, rec: fn(v.rec) } : v));
    const offKeys = watchKeys((k) => {
      const at = whereNow(host());
      rec((r) => record(r, k, at));
    });
    const offMenu = watchMenu?.((e) => {
      if (e?.picked) rec((r) => menuPicked(r, e.menu, e.path));
      else if (!e) rec(menuClosed);
    });
    return () => {
      offKeys();
      offMenu?.();
    };
  }, [recording, watchKeys, watchMenu, host]);

  // A lesson link (#L=…) opens in the player bar, kept with the others.
  useEffect(() => {
    const take = () => {
      if (!location.hash.startsWith(LINK)) return;
      const l = readLessonLink(location.hash);
      // Off the address bar, so a reload doesn't open it again.
      history.replaceState(null, "", location.pathname + location.search);
      if (!l) {
        toast.error("That lesson link couldn't be read. It may have been cut short when it was sent.");
        return;
      }
      keep((ls) => [l, ...ls.filter((x) => x.id !== l.id)]);
      player.open(l, true);
      cue("open");
    };
    take();
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const startRecording = () => {
    if (!host) return;
    cue("open");
    player.close();
    setView({ kind: "record", rec: startRec(crypto.randomUUID(), whereNow(host())) });
    // Keys from the keyboard go to the calculator, not this panel's button.
    host().focus?.();
  };
  const stop = (rec: Rec) => {
    const l = tidy(rec.lesson);
    if (!l.steps.length) {
      toast("Nothing was recorded.");
      return setView({ kind: "list" });
    }
    // The title stays as typed (empty shows its placeholder); Save fills an empty one in.
    setView({ kind: "edit", draft: draftOf({ ...l, title: rec.lesson.title }), fresh: true });
  };
  // The command palette starts a recording from anywhere, opening this panel with it.
  const startCommand = useRef(startRecording);
  startCommand.current = startRecording;
  useEffect(() => {
    if (!commands || recording) return;
    return commands([
      {
        id: "record",
        label: "Record a lesson",
        description: "Lessons: your keys become one",
        run: () => {
          setSurface("panel");
          startCommand.current();
        },
      },
    ]);
  }, [commands, recording]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (d: Draft) => {
    const l = tidy(d.lesson);
    keep((ls) => [l, ...ls.filter((x) => x.id !== l.id)]);
    cue("success");
    setView({ kind: "list" });
  };

  const subtitle =
    view.kind === "record" ? "Recording" : view.kind === "edit" ? (view.fresh ? "Check the steps, then save" : "Editing") : `${lessons.length} ${lessons.length === 1 ? "lesson" : "lessons"}`;

  return (
    <>
      <AddonPanel open={surface === "panel"} title="Lessons" subtitle={subtitle} addon="lessons" onClose={() => setSurface("off")}>
        <div className="grid grid-cols-1 gap-3 p-3">
          {view.kind === "list" && (
            <>
              <Button type="button" variant="primary" size="md" className="w-full rounded-full" onClick={startRecording}>
                <CircleDot size={15} aria-hidden /> Record a lesson
              </Button>
              <PanelHint id="lessons-what" icon={Clapperboard}>
                Start where the lesson starts: on a page, or on Home to have it open a new document. Typos you fix and menus you close unused are left out, and each answer worked out starts a new step. You can tidy the steps before saving.
              </PanelHint>
              {lessons.length === 0 && <p className="text-center text-sm text-muted-foreground">No lessons yet. Record one, or open a lesson link from your teacher.</p>}
              {lessons.map((l) => (
                <Card key={l.id} size="compact" className="gap-2 px-3">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{l.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {l.steps.length} {l.steps.length === 1 ? "step" : "steps"}
                        {l.start && PAGE_NAMES[l.start] ? ` · ${PAGE_NAMES[l.start]}` : l.start === "home" ? " · from Home" : ""}
                      </p>
                    </div>
                    <Button type="button" variant="secondary" size="sm" className="rounded-full" onClick={() => player.open(l)}>
                      <Play size={14} aria-hidden /> Play
                    </Button>
                  </div>
                  <div className="flex items-center gap-2">
                    <CopyButton
                      value={() => `${location.origin}${location.pathname}${lessonLink(l)}`}
                      showLabel
                      labels={{ copy: "Copy link", copied: "Copied" }}
                      onCopy={() => toast.success("Lesson link copied. Anyone with Lessons installed opens it.")}
                      className="gap-1.5 px-3"
                    />
                    <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={() => setView({ kind: "edit", draft: draftOf(l), fresh: false })}>
                      <Pencil size={13} aria-hidden /> Edit
                    </Button>
                    <DeleteButton onDelete={() => keep((ls) => ls.filter((x) => x.id !== l.id))} labels={{ delete: "Delete" }} />
                  </div>
                </Card>
              ))}
            </>
          )}

          {view.kind === "record" && <Recording rec={view.rec} onChange={(rec) => setView({ kind: "record", rec })} onStop={() => stop(view.rec)} host={host} />}

          {view.kind === "edit" && (
            <Editor
              draft={view.draft}
              onChange={(draft) => setView({ ...view, draft })}
              onSave={() => save(view.draft)}
              onDiscard={() => setView({ kind: "list" })}
              onPreview={() => player.open(tidy(view.draft.lesson))}
              fresh={view.fresh}
            />
          )}
        </div>
      </AddonPanel>
      <LessonBar player={player} />
      <AddonGlow on={Boolean(player.st && (player.st.playing || player.st.busy))} />
    </>
  );
}

function Recording({ rec, onChange, onStop, host }: { rec: Rec; onChange: (r: Rec) => void; onStop: () => void; host?: () => AgentHost }) {
  const end = useRef<HTMLDivElement>(null);
  const steps = rec.lesson.steps;
  // The newest step in view as keys come in.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [steps.length]);
  return (
    <>
      <Input label="Lesson title" placeholder="e.g. Solving a quadratic" value={rec.lesson.title} onChange={(v) => onChange({ ...rec, lesson: { ...rec.lesson, title: v } })} />
      <p className="flex items-center gap-2 text-sm text-rose-300" role="status">
        <span className="size-2 animate-pulse rounded-full bg-rose-400" aria-hidden />
        {rec.started ? `Recording${rec.lesson.start && PAGE_NAMES[rec.lesson.start] ? ` · starts on a new ${PAGE_NAMES[rec.lesson.start]} page` : ""}` : "Recording: open the page the lesson starts on"}
      </p>
      {steps.map((s, i) => (
        <Card key={i} size="compact" className="gap-2 px-3">
          <Input label={`Step ${i + 1}`} placeholder="What this step does" value={s.caption} onChange={(v) => onChange(writeCaption(rec, i, v))} />
          <div className="flex min-h-7 flex-wrap gap-1">
            {s.items.length ? s.items.map((it, j) => <Chip key={j} text={capName(it)} />) : <span className="text-xs text-muted-foreground">Press keys on the calculator…</span>}
          </div>
        </Card>
      ))}
      <div ref={end} className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="secondary"
          size="md"
          className="rounded-full"
          onClick={() => {
            onChange(newStep(rec));
            host?.().focus?.();
          }}
        >
          <ListPlus size={15} aria-hidden /> New step
        </Button>
        <Button type="button" variant="primary" size="md" className="rounded-full" onClick={onStop}>
          <Square size={13} aria-hidden /> Stop
        </Button>
      </div>
    </>
  );
}

function Editor({ draft, onChange, onSave, onDiscard, onPreview, fresh }: { draft: Draft; onChange: (d: Draft) => void; onSave: () => void; onDiscard: () => void; onPreview: () => void; fresh: boolean }) {
  const { lesson, uids } = draft;
  const set = (steps: Step[], ids = uids) => onChange({ lesson: { ...lesson, steps }, uids: ids });
  const swap = (i: number, j: number) => {
    const steps = [...lesson.steps];
    const ids = [...uids];
    [steps[i], steps[j]] = [steps[j]!, steps[i]!];
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    set(steps, ids);
  };
  const byUid = new Map(uids.map((u, i) => [u, lesson.steps[i]!]));
  return (
    <>
      <Input label="Lesson title" placeholder="e.g. Solving a quadratic" value={lesson.title} onChange={(v) => onChange({ ...draft, lesson: { ...lesson, title: v } })} />
      {startText(lesson) && <p className="text-xs text-muted-foreground">{startText(lesson)} Steps play in the order below: drag them, or use the arrows.</p>}
      <Reorder.Group axis="y" values={uids} onReorder={(ids: number[]) => set(ids.map((u) => byUid.get(u)!), ids)} className="grid gap-2">
        {uids.map((u, i) => (
          <EditStep
            key={u}
            uid={u}
            n={i}
            count={uids.length}
            step={lesson.steps[i]!}
            onStep={(s) => set(lesson.steps.map((x, j) => (j === i ? s : x)))}
            onUp={() => swap(i, i - 1)}
            onDown={() => swap(i, i + 1)}
            onMerge={() => {
              const prev = lesson.steps[i - 1]!;
              const cur = lesson.steps[i]!;
              const merged = { caption: [prev.caption, cur.caption].filter(Boolean).join(". "), items: [...prev.items, ...cur.items] };
              set(
                lesson.steps.flatMap((x, j) => (j === i - 1 ? [merged] : j === i ? [] : [x])),
                uids.filter((_, j) => j !== i),
              );
            }}
            onDelete={() =>
              set(
                lesson.steps.filter((_, j) => j !== i),
                uids.filter((_, j) => j !== i),
              )
            }
          />
        ))}
      </Reorder.Group>
      {!lesson.steps.some((s) => s.items.length) && <p className="text-center text-sm text-muted-foreground">No steps left.</p>}
      <div className="grid grid-cols-3 gap-2">
        <Button type="button" variant="ghost" size="md" className="rounded-full" onClick={onDiscard}>
          {fresh ? "Discard" : "Cancel"}
        </Button>
        <Button type="button" variant="secondary" size="md" className="rounded-full" onClick={onPreview} disabled={!lesson.steps.some((s) => s.items.length)}>
          <Play size={14} aria-hidden /> Preview
        </Button>
        <Button type="button" variant="primary" size="md" className="rounded-full" onClick={onSave} disabled={!lesson.steps.some((s) => s.items.length)}>
          Save
        </Button>
      </div>
    </>
  );
}

function EditStep({
  uid,
  n,
  count,
  step,
  onStep,
  onUp,
  onDown,
  onMerge,
  onDelete,
}: {
  uid: number;
  n: number;
  count: number;
  step: Step;
  onStep: (s: Step) => void;
  onUp: () => void;
  onDown: () => void;
  onMerge: () => void;
  onDelete: () => void;
}) {
  const drag = useDragControls();
  return (
    <Reorder.Item value={uid} dragListener={false} dragControls={drag} className="list-none">
      <Card size="compact" className="gap-2 px-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={`Drag step ${n + 1}`}
            onPointerDown={(e) => drag.start(e)}
            className="cursor-grab touch-none rounded p-0.5 text-muted-foreground hover:text-foreground active:cursor-grabbing"
          >
            <GripVertical size={15} aria-hidden />
          </button>
          <span className="mr-auto text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase">Step {n + 1}</span>
          <Act label="Move up" onClick={onUp} disabled={n === 0}>
            <ArrowUp />
          </Act>
          <Act label="Move down" onClick={onDown} disabled={n === count - 1}>
            <ArrowDown />
          </Act>
          <Act label="Join with the step above" onClick={onMerge} disabled={n === 0}>
            <Combine />
          </Act>
          <Act label="Delete step" onClick={onDelete}>
            <Trash2 />
          </Act>
        </div>
        <Input placeholder="What this step does" aria-label={`Step ${n + 1} caption`} value={step.caption} onChange={(v) => onStep({ ...step, caption: v })} />
        <div className="flex min-h-7 flex-wrap gap-1">
          {step.items.length ? (
            step.items.map((it, j) => <Chip key={j} text={capName(it)} onRemove={() => onStep({ ...step, items: step.items.filter((_, x) => x !== j) })} />)
          ) : (
            <span className="text-xs text-muted-foreground">No keys: it's left out when saved.</span>
          )}
        </div>
      </Card>
    </Reorder.Item>
  );
}

/** The player: the step, its keys lit as they go in, and the controls. */
function LessonBar({ player }: { player: Player }) {
  const still = useReducedMotion();
  const st = player.st;
  const l = st?.lesson;
  const done = st && l ? st.pos.step >= l.steps.length : false;
  const step = st && l && !done ? l.steps[st.pos.step] : null;
  const fresh = st ? !st.ready && st.pos.step === 0 : false;
  return (
    <AddonBar open={Boolean(st)} label="Lesson player">
      {st && l && (
        <div className="flex flex-col gap-2.5 p-3">
          <div className="flex items-center gap-2.5">
            <AddonIcon id="lessons" size={32} />
            <div className="mr-auto min-w-0">
              {st.shared && fresh && <p className="text-[12px] font-medium text-sky-300">You've been sent a lesson</p>}
              <p className="truncate text-sm font-semibold tracking-[-0.01em]">{l.title}</p>
              <p className="line-clamp-2 text-xs text-muted-foreground" aria-live="polite">
                {done ? "Finished. Play to watch it again." : fresh ? `${l.steps.length} ${l.steps.length === 1 ? "step" : "steps"}. ${startText(l)}` : `Step ${st.pos.step + 1} of ${l.steps.length}${step?.caption ? `: ${step.caption}` : ""}`}
              </p>
            </div>
            {/* The key going in, popped up beside the controls. */}
            <div className="hidden h-8 min-w-14 items-center justify-center sm:flex" aria-hidden>
              <AnimatePresence mode="popLayout">
                {st.playing && st.pressed && (
                  <motion.kbd
                    key={st.pressed.n}
                    initial={still ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.8 }}
                    animate={{ opacity: 1, y: 0, scale: 1, transition: { type: "spring", duration: 0.25, bounce: 0.35 } }}
                    exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }}
                    className="rounded-md border border-sky-300/50 bg-sky-400/20 px-2 py-1 font-mono text-xs"
                  >
                    {st.pressed.name}
                  </motion.kbd>
                )}
              </AnimatePresence>
            </div>
            <Act label="Previous step" onClick={player.prev} disabled={st.busy || (st.pos.step === 0 && st.pos.at === 0)}>
              <ChevronLeft />
            </Act>
            {st.playing ? (
              <Button type="button" variant="primary" size="sm" className="rounded-full" onClick={player.pause} aria-label="Pause">
                <Pause size={14} aria-hidden /> Pause
              </Button>
            ) : (
              <Button type="button" variant="primary" size="sm" className="rounded-full" onClick={player.play} disabled={st.busy} aria-label={done ? "Play again" : "Play"}>
                {st.busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : done ? <RotateCcw size={14} aria-hidden /> : <Play size={14} aria-hidden />} {done ? "Again" : "Play"}
              </Button>
            )}
            <Act label="Next step" onClick={player.next} disabled={st.busy || done}>
              <ChevronRight />
            </Act>
            <Act label="Close the lesson" onClick={player.close}>
              <X />
            </Act>
          </div>
          {step && st.ready && (
            <div className="flex flex-wrap gap-1" aria-label={`Keys: ${step.items.map(capName).join(", ")}`}>
              {step.items.map((it, i) => (
                <Chip key={i} text={capName(it)} on={st.cap === i} />
              ))}
            </div>
          )}
          {/* One segment per step: done, this one (filling as its keys go in), still to come. Click one to go there. */}
          <div className="flex gap-1">
            {l.steps.map((s, i) => {
              const total = s.items.length ? Math.max(1, s.items.reduce((n, it) => n + (typeof it === "string" ? Array.from(it).length : 1), 0)) : 1;
              const fill = i < st.pos.step ? 1 : i === st.pos.step ? st.pos.at / total : 0;
              return (
                <button
                  key={i}
                  type="button"
                  aria-label={`Go to step ${i + 1}${s.caption ? `: ${s.caption}` : ""}`}
                  disabled={st.busy}
                  onClick={() => player.jump(i)}
                  className="group h-3 flex-1 py-1 disabled:cursor-wait"
                >
                  <span className="block h-1 overflow-hidden rounded-full bg-white/10 group-hover:bg-white/20">
                    <span className="block h-full rounded-full bg-linear-to-r from-sky-400 to-blue-500 transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${fill * 100}%` }} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </AddonBar>
  );
}
