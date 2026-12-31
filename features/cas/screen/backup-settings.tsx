// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Settings ▸ Backup: the folder on the computer Axiom keeps a copy of My
 * Documents in (files/backup.ts), and what a browser that can't do that gets
 * instead, the zip and a reminder to make one. Also the two notices about it:
 * the folder can't be written to, and there's been no backup for a while.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, FolderSync, TriangleAlert } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { StatefulButton } from "@/components/motion/button/stateful";
import { Checkbox } from "@/components/motion/checkbox";
import { allowFolder, backUpNow, backupState, canBackUpToFolder, chooseFolder, refreshBackup, startFolderBackup, turnOffBackup, watchBackup } from "../files/backup";
import type { Problem } from "../files/backup-folder";
import { reminderDue, WEEK, whenSaid } from "../files/backup-plan";
import { all, onChange } from "../files/store";
import { pref, setPref } from "../state/persist";
import { PTT } from "../state/ptt";
import { toast } from "../toast";

/** Why the backup has stopped, and what to do about it. */
function trouble(problem: Problem, folder: string, failed: string[], refused = false): string {
  if (problem === "ask" && refused) return `Paused: the browser said no. Choosing “${folder}” again with Change folder gives permission too.`;
  if (problem === "ask") return `Paused: the browser needs your permission again to write to “${folder}”. If it offers to allow it on every visit, choose that and it won't ask again.`;
  if (problem === "gone") return `Paused: “${folder}” can't be found. Connect the drive it's on, or choose another folder.`;
  if (problem === "full") return `Paused: there's no room left on the disk “${folder}” is on. Free some space there, or choose another folder.`;
  const [first, ...rest] = failed.map((f) => f.replace(/\.axiom$/, ""));
  return `${first ? `“${first}”` : "A document"}${rest.length ? ` and ${rest.length} more` : ""} couldn't be written. Axiom will try again.`;
}

export function BackupSettings({ onDownload, bringIntoView }: { onDownload: () => void; bringIntoView: boolean }) {
  const s = useSyncExternalStore(watchBackup, backupState);
  const [remind, setRemind] = useState(() => pref("backupReminder", true));
  const [refused, setRefused] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const can = canBackUpToFolder();
  useEffect(() => void refreshBackup(), []);
  useEffect(() => {
    if (bringIntoView) box.current?.scrollIntoView({ block: "center" });
  }, [bringIntoView]);
  // Choosing a folder and turning it off swap the buttons: focus goes to the one for choosing, not to the page.
  const refocus = () => requestAnimationFrame(() => picker.current?.focus());
  const choose = () =>
    void chooseFolder().then(
      (ok) => {
        if (!ok) return;
        setRefused(false);
        refocus();
      },
      (err: unknown) => toast.error(`Couldn't use that folder: ${(err as Error).message || "the browser refused"}`),
    );

  if (can && s.folder)
    return (
      // Keyed, so neither state's buttons are reused as the other's (their refs would stay with the old ones).
      <div key="on" ref={box} className="grid gap-3">
        <div className="flex items-start gap-3">
          <FolderSync size={16} aria-hidden className="mt-0.5 shrink-0 text-muted-foreground" />
          {/* Read out here: the page's own live region is behind this dialog. */}
          <div aria-live="polite" className="grid min-w-0 gap-1 text-sm">
            <span className="font-medium wrap-anywhere">{s.folder}</span>
            {s.problem ? (
              <span className="flex items-start gap-2 text-muted-foreground">
                <TriangleAlert size={14} aria-hidden className="mt-0.5 shrink-0 text-amber-400" />
                <span className="min-w-0 wrap-anywhere">{trouble(s.problem, s.folder, s.failed, refused)}</span>
              </span>
            ) : (
              s.last !== undefined && (
                <span className="flex items-start gap-2 text-muted-foreground">
                  <Check size={14} aria-hidden className="mt-0.5 shrink-0 text-emerald-400" />
                  Backed up {whenSaid(s.last)}
                </span>
              )
            )}
            {s.problem && s.last !== undefined && <span className="text-xs text-muted-foreground">Last backed up {whenSaid(s.last)}.</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatefulButton
            variant="secondary"
            size="sm"
            state={s.working ? "loading" : "idle"}
            loadingText="Backing up"
            onClick={() => (s.problem === "ask" ? void allowFolder().then((ok) => setRefused(!ok), () => setRefused(true)) : void backUpNow())}
          >
            {s.problem === "ask" ? "Allow access" : s.problem ? "Try again" : "Back up now"}
          </StatefulButton>
          <Button ref={picker} variant="ghost" size="sm" onClick={choose}>
            Change folder
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void turnOffBackup().then(refocus)}>
            Turn off
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Axiom never deletes anything there: a document you delete or rename keeps its old copy. To bring documents back, drop the files, or a zip of the folder, onto Axiom.
        </p>
      </div>
    );

  return (
    <div key="off" ref={box} className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        {can
          ? "Keep a copy of every saved document, and the Scratchpad, in a folder on this computer. Axiom updates it a few seconds after you save, and never deletes anything from it."
          : "This browser can't keep a folder backed up for you; Chrome and Edge on a computer can. Here, download a backup now and then: a zip of every document and the Scratchpad. Drop it onto Axiom to bring them back."}
      </p>
      <div className="flex flex-wrap gap-2">
        {can && (
          <Button ref={picker} variant="secondary" size="sm" onClick={choose}>
            Choose a folder
          </Button>
        )}
        <Button variant={can ? "ghost" : "secondary"} size="sm" onClick={onDownload}>
          Download a backup
        </Button>
      </div>
      <Checkbox
        label="Remind me to back up"
        description="At most every two weeks, when there's work that isn't backed up."
        checked={remind}
        onCheckedChange={(v) => {
          setRemind(v);
          setPref("backupReminder", v);
        }}
      />
    </div>
  );
}

const NOTICE = { id: "axiom-backup", duration: 15_000 };

/** Runs the folder backup and puts up its notices. `onShow` opens Settings at Backup; `onDownload` makes the zip. */
export function useBackup({ onShow, onDownload }: { onShow: () => void; onDownload: () => void }) {
  const act = useRef({ onShow, onDownload });
  act.current = { onShow, onDownload };

  useEffect(
    () =>
      startFolderBackup((problem, folder, failed) => {
        if (problem === "ask")
          toast(`Folder backup is paused. The browser needs your permission again to write to “${folder}”.`, {
            ...NOTICE,
            action: {
              label: "Allow access",
              onClick: () =>
                void allowFolder().then(
                  (ok) => (ok ? toast.success("Folder backup is on again", { id: NOTICE.id }) : act.current.onShow()),
                  () => act.current.onShow(),
                ),
            },
          });
        else
          toast(`${problem === "failed" ? (failed.length > 1 ? "Some documents weren't backed up" : "A document wasn't backed up") : "Folder backup is paused"}. ${trouble(problem, folder, failed).replace(/^Paused: ./, (s) => s.slice(-1).toUpperCase())}`, {
            ...NOTICE,
            action: { label: "Open Settings", onClick: () => act.current.onShow() },
          });
      }),
    [],
  );

  // The reminder, a while after the page opens and after a change: never for a student with a folder.
  useEffect(() => {
    if (PTT) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = async () => {
      if (backupState().folder) return;
      const now = Date.now();
      const backedUp = pref<number | undefined>("backedUp", undefined);
      if (!reminderDue(await all(), { now, ...(backedUp ? { backedUp } : {}), reminded: pref("backupReminded", 0), off: !pref("backupReminder", true) })) return;
      setPref("backupReminded", now);
      const ago = backedUp ? `The last one was ${Math.floor((now - backedUp) / WEEK)} weeks ago.` : "They're only in this browser.";
      toast(`Time to back up your documents. ${ago} You can turn this reminder off in Settings.`, {
        ...NOTICE,
        action: canBackUpToFolder() ? { label: "Set up a backup", onClick: () => act.current.onShow() } : { label: "Download a backup", onClick: () => act.current.onDownload() },
      });
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void look().catch(() => undefined), 20_000);
    };
    soon();
    const off = onChange(soon);
    return () => {
      clearTimeout(timer);
      off();
    };
  }, []);
}
