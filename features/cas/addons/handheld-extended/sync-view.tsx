// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Keeping the documents that live on both sides the same. For every document
 * My Documents has a copy of (one opened from the handheld, or brought across
 * here), which side has changed and what would make them agree. A dry run
 * first; then one button moves them.
 *
 * Only documents that came from the handheld are considered, matched by their
 * own path, so nothing here can write over a document that never came from it.
 */
import { useCallback, useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Check, FileX, GitCompareArrows, RefreshCw } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { Checkbox } from "@/components/motion/checkbox";
import { cn } from "@/lib/utils";
import { cue } from "../../sound";
import { toast } from "../../toast";
import type { HandheldApi, HandheldLink } from "../api";
import { parentPath, size, ticked, type SyncRow } from "./logic";
import { compare, fetchCopy, sendCopy } from "./sync";
import { MovingBar, useMoving } from "./files-view";

const HOW: Record<SyncRow["action"], { label: string; tone: string; icon: typeof Check }> = {
  send: { label: "Newer here: send it", tone: "text-cyan-300", icon: ArrowUpFromLine },
  fetch: { label: "Newer on the handheld: bring it back", tone: "text-emerald-300", icon: ArrowDownToLine },
  same: { label: "The same on both", tone: "text-muted-foreground", icon: Check },
  both: { label: "Changed on both", tone: "text-amber-300", icon: GitCompareArrows },
  gone: { label: "No longer on the handheld", tone: "text-muted-foreground", icon: FileX },
};

/** What a row says: how the two sides differ, or which one hasn't got it. */
const says = (r: SyncRow) => (r.action === "fetch" && !r.local ? "Only on the handheld: bring it here" : HOW[r.action].label);

export function SyncTab({ link, api, setBusy }: { link: HandheldLink; api: HandheldApi; setBusy: (b: boolean) => void }) {
  const [rows, setRows] = useState<SyncRow[] | null>(null);
  /** The documents read to compare them, and how many there are to read. */
  const [reading, setReading] = useState<[number, number] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { moving, run, stop, start, stopped } = useMoving();

  useEffect(() => setBusy(Boolean(moving)), [moving, setBusy]);

  const scan = useCallback(async () => {
    setRows(null);
    setReading(null);
    setError(null);
    try {
      const plan = await compare(link, (done, total) => setReading([done, total]));
      setRows(plan);
      setChosen(ticked(plan));
      if (plan.length && plan.every((r) => r.action === "same")) cue("success", { emphasis: "subtle" });
    } catch (e) {
      setError((e as Error).message);
    }
  }, [link]);

  useEffect(() => {
    void scan();
  }, [scan]);

  const moves = (rows ?? []).filter((r) => r.action !== "same" && r.action !== "both");
  const gone = moves.filter((r) => r.action === "gone").length;

  const agree = async () => {
    const todo = moves.filter((r) => chosen.includes(r.path));
    if (!todo.length) return toast("Nothing chosen to move.");
    start();
    let sent = 0;
    let got = 0;
    for (const r of todo) {
      if (stopped()) break;
      try {
        if (r.action !== "fetch" && r.local) {
          const warn = await run(`Sending ${r.name}`, (p) => sendCopy(link, r, p));
          if (warn) toast(warn);
          sent++;
        } else if (r.remote) {
          await run(`Bringing ${r.name} back`, (p) => fetchCopy(link, r, api.openPaths, p));
          got++;
        }
      } catch (e) {
        toast.error((e as Error).message);
      }
    }
    if (sent || got) toast.success(`${sent ? `${sent} sent` : ""}${sent && got ? ", " : ""}${got ? `${got} brought back` : ""}`);
    await scan();
  };

  if (error) {
    return (
      <div className="grid justify-items-start gap-2 p-4 text-sm">
        <p className="text-destructive">{error}</p>
        <Button size="sm" variant="secondary" onClick={() => void scan()}>
          <RefreshCw size={14} aria-hidden /> Try again
        </Button>
      </div>
    );
  }

  if (!rows) {
    return (
      <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
        <RefreshCw size={14} className="animate-spin" aria-hidden />
        {reading ? `Reading document ${reading[0] + 1} of ${reading[1]} to compare it…` : "Comparing both sides…"}
      </div>
    );
  }

  if (!rows.length) {
    return (
      <div className="grid justify-items-center gap-2 px-6 py-14 text-center">
        <span aria-hidden className="grid size-11 place-items-center rounded-2xl bg-white/[0.05] text-muted-foreground">
          <GitCompareArrows size={20} />
        </span>
        <p className="text-sm font-medium">Nothing lives on both sides yet</p>
        <p className="max-w-[30ch] text-xs leading-relaxed text-muted-foreground">Open a document from the handheld, or copy one to My Documents. From then on, its two copies are compared here.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-3 p-3">
      <div className="flex items-center gap-2">
        <p className="mr-auto text-xs text-muted-foreground">{moves.length > gone ? `${moves.length - gone} to move` : gone ? "Nothing to move" : "Both sides agree"}</p>
        <Button size="sm" variant="ghost" onClick={() => void scan()}>
          <RefreshCw size={14} aria-hidden /> Check again
        </Button>
      </div>

      <ul className="max-h-[46vh] overflow-y-auto rounded-xl border border-white/[0.08]">
        {rows.map((r) => {
          const how = HOW[r.action];
          const on = chosen.includes(r.path);
          const folder = parentPath(r.path).slice(1);
          const movable = moves.includes(r);
          return (
            <li
              key={r.path}
              className={cn("flex items-start gap-2 border-b border-white/[0.05] px-2.5 py-2 last:border-0", movable && "cursor-default hover:bg-white/[0.03]")}
              onClick={() => movable && setChosen((c) => (on ? c.filter((x) => x !== r.path) : [...c, r.path]))}
            >
              <span className="mt-0.5" onClick={(e) => e.stopPropagation()}>
                <Checkbox checked={on} disabled={!movable} onCheckedChange={() => setChosen((c) => (on ? c.filter((x) => x !== r.path) : [...c, r.path]))} aria-label={`Choose ${r.name}${folder && ` in ${folder}`}`} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm">{r.name}</span>
                  <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{size(r.local?.size ?? r.remote?.size ?? 0)}</span>
                </div>
                <div className={cn("flex items-center gap-1 text-[12px]", how.tone)}>
                  <how.icon size={11} className="shrink-0" aria-hidden />
                  <span className="min-w-0 truncate">
                    {says(r)}
                    {folder && <span className="text-muted-foreground"> · in {folder}</span>}
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <MovingBar moving={moving} onStop={stop} />

      <div className="grid gap-1">
        <Button
          size="sm"
          disabled={!moves.some((r) => chosen.includes(r.path)) || Boolean(moving)}
          onClick={() => void agree()}
          className="justify-self-start"
        >
          Make them agree
        </Button>
        {gone > 0 && (
          <p className="text-[12px] leading-relaxed text-muted-foreground">No longer on the handheld? Your copy stays in My Documents. Tick it to send it back there.</p>
        )}
        {rows.some((r) => r.action === "both") && (
          <p className="text-[12px] leading-relaxed text-muted-foreground">
            Changed on both sides? Open your copy and save it to replace the handheld&apos;s, or copy the handheld&apos;s to My Documents from Files to keep both.
          </p>
        )}
        <p className="text-[12px] leading-relaxed text-muted-foreground">
          Only documents that came from the handheld are touched. One open on the calculator can&apos;t be replaced while it&apos;s open there: close it first.
        </p>
      </div>
    </div>
  );
}
