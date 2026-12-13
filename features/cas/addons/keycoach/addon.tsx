// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Key Coach: where each Calculator command lives in the menu, drilled on the
 * calculator itself. The student opens the Calculator page's menu (the menu
 * key, Ctrl+M or a click) and goes through it however they like, backing out
 * of a wrong submenu included; only the item they finally pick is marked
 * (watchMenu). While a card waits, that pick is Key Coach's and isn't run, so
 * the document is left alone. Cards come back on a spaced schedule (deck.ts);
 * progress stays in this browser.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Keyboard } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { Card } from "@/components/motion/card";
import { NumberTicker } from "@/components/motion/number-ticker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/motion/select";
import { cn } from "@/lib/utils";
import { calculatorMenu } from "../../menus/calculator-menu";
import type { Menu } from "../../menus/types";
import { commandOf, itemAt, menuCommands } from "../../menus/menu-paths";
import { pref, setPref } from "../../state/persist";
import { cue } from "../../sound";
import type { AddonProps, MenuEvent } from "../api";
import { AddonPanel } from "../kit/panel";
import { grade, next, nextDue, onTrack, pathKeys, TOP_BOX, type Deck } from "./deck";

/** Whether a menu the shell shows is the Calculator's: its items in its order (anything after them is Packs). */
const isCalculatorMenu = (menu: Menu) => calculatorMenu.every((item, i) => menu[i]?.label === item.label);

const ALL = "All";
type Saved = { deck: Deck; topic: string };

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card size="compact" variant="muted" className="items-center gap-0.5 px-2 py-2.5">
      <NumberTicker value={value} startOnView={false} className="text-xl font-semibold tabular-nums" />
      <span className="text-[12px] font-medium tracking-[0.08em] text-muted-foreground uppercase">{label}</span>
    </Card>
  );
}

/** A key. off: a step away from the answer; faint: highlighted, not pressed yet. */
const Cap = ({ k, off, faint }: { k: string; off?: boolean; faint?: boolean }) => (
  <kbd className={cn("rounded-md border border-white/10 bg-white/[0.06] px-1.5 py-0.5 font-mono text-sm", off && "border-rose-400/50 text-rose-300", faint && "border-dashed opacity-60")}>{k}</kbd>
);

/** Back to the calculator, so the next menu key reaches it rather than the panel. */
const toCalculator = () => document.querySelector<HTMLElement>('[aria-roledescription="calculator"]')?.focus({ preventScroll: true });

export default function KeyCoach({ surface, setSurface, watchMenu }: AddonProps) {
  const cards = useMemo(() => menuCommands(), []);
  const topics = useMemo(() => [ALL, ...new Set(cards.map((c) => c.top))], [cards]);
  const [saved, setSaved] = useState<Saved>(() => pref<Saved>("keycoach", { deck: {}, topic: ALL }));
  const inTopic = useMemo(() => cards.filter((c) => saved.topic === ALL || c.top === saved.topic), [cards, saved.topic]);
  const names = inTopic.map((c) => c.command);
  const [now, setNow] = useState(Date.now);
  const [current, setCurrent] = useState(() => next(saved.deck, names, now));
  /** Where the student is in the Calculator menu: the submenus opened, and the item highlighted. */
  const [at, setAt] = useState<number[] | null>(null);
  /** The keys of the item picked, once marked. */
  const [picked, setPicked] = useState<string[] | null>(null);
  const [result, setResult] = useState<"right" | "wrong" | null>(null);
  const [said, setSaid] = useState("");
  const card = cards.find((c) => c.command === current);
  const expected = card ? card.keys.split(" ") : [];

  const save = (s: Saved) => {
    setSaved(s);
    setPref("keycoach", s);
  };
  const ask = (deck: Deck, topic: string) => {
    const t = Date.now();
    setNow(t);
    setCurrent(next(deck, cards.filter((c) => topic === ALL || c.top === topic).map((c) => c.command), t));
    setPicked(null);
    setResult(null);
    setSaid("");
  };

  /** A move or pick in the calculator's menu; true takes the pick, so it isn't run. */
  const onMenu = (e: MenuEvent): boolean => {
    // Installed but put away: the calculator's menu is the student's own again.
    if (surface !== "panel") return false;
    if (!e) {
      setAt(null);
      return false;
    }
    // The shell shows a copy (with the handheld's menu icons, and Packs after the last item), so it's
    // the Calculator menu when its items are the same, not when it's the same array.
    if (!isCalculatorMenu(e.menu)) {
      if (e.picked && card && !result) setSaid("That's another menu. Key Coach drills the menu of a Calculator page.");
      return false;
    }
    if (!e.picked) {
      // Opening the menu again after an answer moves on to the next card.
      if (result) ask(saved.deck, saved.topic);
      setAt(e.path);
      return false;
    }
    if (!card || result) return false;
    const keys = pathKeys(e.path);
    const item = itemAt(e.menu, e.path);
    // The same command under another submenu counts too.
    const right = keys.join(" ") === card.keys || Boolean(item && commandOf(item)?.toLowerCase() === card.command.toLowerCase());
    cue(right ? "success" : "error");
    setPicked(keys);
    setResult(right ? "right" : "wrong");
    setSaid(right ? `Right: ${card.keys}. Open the menu again for the next one.` : `Not quite: that was ${item?.label ?? keys.join(" ")}. It's ${card.keys}, ${card.path}.`);
    save({ ...saved, deck: grade(saved.deck, card.command, right, Date.now()) });
    return true;
  };
  // The shell keeps one watcher; it calls whatever this render's onMenu is.
  const latest = useRef(onMenu);
  latest.current = onMenu;
  useEffect(() => watchMenu?.((e) => latest.current(e)), [watchMenu]);

  const due = names.filter((c) => saved.deck[c] && saved.deck[c].due <= now).length;
  const seen = names.filter((c) => saved.deck[c]).length;
  const mastered = names.filter((c) => saved.deck[c]?.box === TOP_BOX).length;
  const back = nextDue(saved.deck, names);
  const leaf = card?.path.split(" ▸ ").at(-1) ?? "";
  /** The keys shown: the pick once marked, else the submenus open now and the item highlighted. */
  const trail = picked ? { opened: picked, at: null } : at ? { opened: pathKeys(at.slice(0, -1)), at: pathKeys(at).at(-1)! } : null;

  return (
    <AddonPanel open={surface === "panel"} title="Key Coach" subtitle={`${saved.topic === ALL ? "Every menu" : saved.topic} · ${inTopic.length} commands`} addon="keycoach" maxWidth={560} onClose={() => setSurface("off")}>
      <div className="grid grid-cols-1 gap-3 p-3">
        <Select
          value={saved.topic}
          onValueChange={(v) => {
            cue("select");
            save({ ...saved, topic: v });
            ask(saved.deck, v);
          }}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {topics.map((t) => (
              <SelectItem key={t} value={t}>
                {t === ALL ? "Every menu" : t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="grid grid-cols-3 gap-2">
          <Stat label="Due" value={due} />
          <Stat label="Seen" value={seen} />
          <Stat label="Mastered" value={mastered} />
        </div>

        {card ? (
          <Card size="compact" className="gap-3 px-4">
            <p className="text-sm text-muted-foreground">Where in the menu is…</p>
            <div className="text-center">
              <p className="text-2xl font-semibold">{leaf}</p>
              {leaf.toLowerCase() !== card.command.toLowerCase() && <p className="font-mono text-sm text-muted-foreground">{card.command}</p>}
            </div>
            {/* Where the student is in the real menu, followed as they go in and back out. */}
            <div
              aria-hidden
              className={cn(
                "flex min-h-11 flex-wrap items-center justify-center gap-1.5 rounded-xl bg-muted/40 px-3 py-2",
                result === "right" && "bg-emerald-500/15",
                result === "wrong" && "bg-rose-500/15",
              )}
            >
              {trail ? (
                <>
                  {trail.opened.map((k, i) => (
                    <Cap key={i} k={k} off={!onTrack(expected, trail.opened.slice(0, i + 1))} />
                  ))}
                  {trail.at && <Cap k={trail.at} faint />}
                </>
              ) : (
                <span className="text-center text-sm text-muted-foreground">Open the menu on a Calculator page (menu, Ctrl+M or a click) and pick it there</span>
              )}
            </div>
            {result && (
              <div className="grid gap-2">
                <p className="text-center text-sm">
                  {/* A wrong answer shows the right keys; a right one already shows them above. */}
                  {result === "wrong" &&
                    expected.map((k, i) => (
                      <span key={i} className="mx-0.5">
                        <Cap k={k} />
                      </span>
                    ))}
                  <span className="mt-1 block text-muted-foreground">{card.path}</span>
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  className="w-full rounded-full"
                  onClick={() => {
                    ask(saved.deck, saved.topic);
                    toCalculator();
                  }}
                >
                  Next <ArrowRight size={15} aria-hidden />
                </Button>
              </div>
            )}
          </Card>
        ) : (
          <Card size="compact" className="gap-1 px-4 text-center">
            <p className="text-base font-semibold">All done for now</p>
            <p className="text-sm text-muted-foreground">{back ? `The next card comes back ${new Date(back).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}.` : "Pick another menu to keep going."}</p>
          </Card>
        )}

        <p role="status" aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
          {said}
        </p>

      </div>
    </AddonPanel>
  );
}
