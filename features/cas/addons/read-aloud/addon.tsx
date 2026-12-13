// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Read Aloud: the calculator in words. Pick something to hear (the entry
 * line, the history, or a Notes page) and the browser's own voice reads it a
 * sentence at a time, marking the sentence it's on so you can follow.
 *
 * Voices are Web Speech's: the browser's and the device's, not Axiom's. Most
 * are local; one the browser lists as online uses its speech service. Axiom
 * fetches no audio and sends nothing itself. speak.ts turns the calculator's
 * linear maths into words a voice reads properly; the rate and the voice are
 * kept in this browser.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AudioLines, Headphones, ListMusic, Pause, Play, RefreshCw, Square, Volume2 } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { InlineSlider } from "@/components/motion/range-slider-inline";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/motion/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { rowToLinear } from "../../math/tree";
import { runText } from "../../notes/model";
import { pref, setPref } from "../../state/persist";
import { pageLabel, type Page } from "../../state/document";
import { cue } from "../../sound";
import { toast } from "../../toast";
import { useWebHaptics } from "@/src/hooks/use-web-haptics";
import type { AddonProps } from "../api";
import { LinearMath } from "../kit/math";
import { AddonPanel, PanelHint, PanelNotice } from "../kit/panel";
import { said } from "./speak";


type Source = "entry" | "history" | "page";
type Prefs = { rate: number; voice: string };

const SOURCES: { id: Source; name: string }[] = [
  { id: "entry", name: "Entry" },
  { id: "history", name: "History" },
  { id: "page", name: "Page" },
];

/** What there is to read on the page: the entry line, the history, or a Notes page's text. */
function textOf(page: Page | undefined, source: Source): string {
  if (!page) return "";
  if (source === "page" && page.kind === "notes") return page.paras.map((runs) => runs.map(runText).join("")).join("\n");
  if (page.kind !== "calculator") return "";
  if (source === "entry") return rowToLinear(page.edit.row);
  // A full stop between lines, so each answer is a sentence of its own.
  return page.history.map((e) => `${e.inputText}${e.error ? `. ${e.error}` : ` equals ${e.outputText}`}.`).join("\n");
}

export default function ReadAloud({ surface, setSurface, host }: AddonProps) {
  const [source, setSource] = useState<Source>("history");
  const [prefs, setPrefs] = useState<Prefs>(() => pref<Prefs>("readAloud", { rate: 1, voice: "" }));
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [at, setAt] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const { trigger } = useWebHaptics();
  const reduce = useReducedMotion();
  const open = surface === "panel";
  const alive = useRef(true);
  const speakable = typeof window !== "undefined" && "speechSynthesis" in window;

  const snap = host!().snapshot();
  const onDoc = snap.view === "doc";
  const page = snap.doc.pages[snap.doc.active];
  const linear = onDoc ? textOf(page, source) : "";
  const lines = useMemo(() => said(linear), [linear]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (speakable) window.speechSynthesis.cancel();
    };
  }, [speakable]);

  // Most browsers hand the voices over a moment after the first call, and
  // Chromium may not look for them at all until speech is first asked for.
  useEffect(() => {
    if (!speakable) return;
    const synth = window.speechSynthesis;
    const load = () => setVoices(synth.getVoices());
    load();
    const timers = [setTimeout(load, 250), setTimeout(load, 1200)];
    synth.addEventListener("voiceschanged", load);
    return () => {
      timers.forEach(clearTimeout);
      synth.removeEventListener("voiceschanged", load);
    };
  }, [speakable]);

  /** Ask again, nudging Chromium into looking for its voices (a silent word does it). */
  const lookAgain = () => {
    cue("tap");
    const synth = window.speechSynthesis;
    setVoices(synth.getVoices());
    if (!synth.getVoices().length) {
      const nudge = new SpeechSynthesisUtterance(" ");
      nudge.volume = 0;
      synth.speak(nudge);
    }
    setTimeout(() => setVoices(synth.getVoices()), 400);
  };

  const save = (p: Prefs) => {
    setPrefs(p);
    setPref("readAloud", p);
  };

  const stop = useCallback(() => {
    if (speakable) window.speechSynthesis.cancel();
    setAt(null);
    setPaused(false);
  }, [speakable]);

  // Closed, or reading something else: silence.
  useEffect(() => {
    if (!open) stop();
  }, [open, stop]);
  useEffect(() => {
    stop();
  }, [source, page?.id, stop]);

  const voice =
    voices.find((v) => v.voiceURI === prefs.voice) ??
    voices.find((v) => v.default && v.localService) ??
    voices.find((v) => v.localService) ??
    voices.find((v) => v.default) ??
    voices[0];

  const say = useCallback(
    (n: number) => {
      if (!speakable || n >= lines.length) {
        setAt(null);
        setPaused(false);
        return;
      }
      const u = new SpeechSynthesisUtterance(lines[n]!);
      u.rate = prefs.rate;
      if (voice) u.voice = voice;
      u.onend = () => {
        if (!alive.current) return;
        if (n + 1 < lines.length) say(n + 1);
        else {
          setAt(null);
          cue("success", { emphasis: "subtle" });
          trigger("success");
        }
      };
      u.onerror = (e) => {
        if (!alive.current || e.error === "interrupted" || e.error === "canceled") return;
        setAt(null);
        setPaused(false);
        cue("error");
        toast(voices.length ? "The voice stopped. Try another voice in the list." : "This device has no voices yet. See the note under Voice.");
      };
      setAt(n);
      window.speechSynthesis.speak(u);
    },
    [lines, prefs.rate, speakable, trigger, voice, voices.length],
  );

  const play = () => {
    if (!speakable || !lines.length) return;
    cue("tap");
    trigger("light");
    if (paused) {
      window.speechSynthesis.resume();
      setPaused(false);
      return;
    }
    window.speechSynthesis.cancel();
    say(at ?? 0);
  };

  const pause = () => {
    cue("tap", { emphasis: "subtle" });
    window.speechSynthesis.pause();
    setPaused(true);
  };

  const reading = at !== null;

  return (
    <AddonPanel open={open} title="Read Aloud" subtitle="The calculator, spoken a sentence at a time" addon="read-aloud" onClose={() => setSurface("off")}>
      <div className="grid gap-3 p-3">
        {!speakable ? (
          <PanelNotice icon={AudioLines} title="No voice in this browser" body="This browser has no speech synthesis. Chrome, Edge, Safari and Firefox all have one." />
        ) : !onDoc ? (
          <PanelNotice icon={AudioLines} title="Open a document" body="There's nothing to read until a page is on screen." />
        ) : (
          <>
            <Tabs
              value={source}
              onValueChange={(v) => {
                cue("select");
                setSource(v as Source);
              }}
              variant="pill"
            >
              <TabsList>
                {SOURCES.map((s) => (
                  <TabsTrigger key={s.id} value={s.id}>
                    {s.name}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>

            <div className="rounded-2xl border border-white/[0.08] bg-muted/30 p-3">
              <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
                <ListMusic size={13} aria-hidden />
                <span className="truncate">Page {pageLabel(snap.doc, snap.doc.active)}</span>
                <span className="ml-auto shrink-0 tabular-nums">
                  {lines.length} {lines.length === 1 ? "sentence" : "sentences"}
                </span>
              </div>

              {source === "entry" && linear && (
                <div className="mb-2 overflow-x-auto rounded-xl bg-muted/50 px-3 py-2 text-lg">
                  <LinearMath text={linear} />
                </div>
              )}

              {lines.length ? (
                <ol className="grid max-h-64 gap-1 overflow-y-auto pr-1" aria-label="What will be read">
                  {lines.map((line, i) => (
                    <li key={`${i}:${line}`} className="relative">
                      {i === at && (
                        <motion.span
                          layoutId={reduce ? undefined : "ra-speaking"}
                          className="absolute inset-0 rounded-lg bg-sky-400/15"
                          transition={{ type: "spring", stiffness: 500, damping: 40 }}
                        />
                      )}
                      <span className={`relative block rounded-lg px-2 py-1 text-sm leading-relaxed ${i === at ? "text-foreground" : i < (at ?? 0) ? "text-muted-foreground/55" : "text-muted-foreground"}`}>{line}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <PanelNotice
                  icon={ListMusic}
                  title="Nothing to read yet"
                  body={source === "entry" ? "Type on the entry line, then come back." : source === "history" ? "Work something out, and its answer is read here." : "This page has no Notes text to read."}
                />
              )}
            </div>

            <div className="grid grid-cols-[auto_auto_1fr] items-center gap-2">
              <Button
                variant="primary"
                size="icon"
                className="size-11 rounded-full"
                aria-label={paused ? "Resume reading" : reading ? "Pause reading" : "Read it aloud"}
                onClick={paused || !reading ? play : pause}
                disabled={!lines.length}
              >
                {paused ? <Play size={18} aria-hidden /> : reading ? <Pause size={18} aria-hidden /> : <Volume2 size={18} aria-hidden />}
              </Button>
              <Button variant="ghost" size="md" className="rounded-full" onClick={() => (cue("close"), stop())} disabled={!reading}>
                <Square size={13} aria-hidden fill="currentColor" strokeWidth={0} /> Stop
              </Button>
              <span role="status" aria-live="polite" className="justify-self-end text-xs text-muted-foreground">
                {paused ? "Paused" : reading ? `Reading ${(at ?? 0) + 1} of ${lines.length}` : "Ready"}
              </span>
            </div>

            <InlineSlider
              label="Speed"
              min={0.6}
              max={1.8}
              step={0.1}
              value={prefs.rate}
              format={(v) => `${v.toFixed(1)}×`}
              onValueChange={(rate) => save({ ...prefs, rate })}
            />

            <div className="grid gap-1.5">
              <span className="text-sm font-medium">Voice</span>
              {voices.length ? (
                <Select
                  value={prefs.voice || voice?.voiceURI || ""}
                  onValueChange={(v) => {
                    cue("select");
                    save({ ...prefs, voice: v });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a voice" />
                  </SelectTrigger>
                  <SelectContent>
                    {voices.map((v) => (
                      <SelectItem key={v.voiceURI} value={v.voiceURI}>
                        {v.name}
                        {v.lang ? ` (${v.lang})` : ""}
                        {v.localService ? "" : " · online"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <div className="grid gap-2 rounded-xl border border-white/[0.08] bg-muted/30 p-3">
                  <p className="max-w-prose text-xs leading-relaxed text-muted-foreground max-w-prose">
                    No voices yet. They come from this browser and its operating system, not from Axiom: Windows, macOS, Android and ChromeOS have them
                    built in. On Linux, Chromium reads through speech-dispatcher and needs an engine such as espeak-ng, then a restart; Firefox uses the
                    system's own. A voice installed while this page is open can show up here.
                  </p>
                  <Button variant="secondary" size="sm" className="justify-self-start rounded-full" onClick={lookAgain}>
                    <RefreshCw size={14} aria-hidden /> Look again
                  </Button>
                </div>
              )}
              <PanelHint id="read-aloud.voice" icon={Headphones}>
                Voices are the browser's own. One marked online is its speech service, so the words go there; the rest stay on this device. One that
                reads maths well is worth a minute's hunting.
              </PanelHint>
            </div>

            <AnimatePresence>
              {reading && (
                <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="rounded-xl bg-sky-400/10 px-3 py-2 text-xs leading-relaxed text-sky-200">
                  Reading now: “{lines[at ?? 0]}”
                </motion.p>
              )}
            </AnimatePresence>
          </>
        )}
      </div>
    </AddonPanel>
  );
}
