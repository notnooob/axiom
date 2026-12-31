// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What's on the handheld: folders, documents, and several at a time. Files
 * dropped on it are sent; chosen ones are copied, moved, saved or deleted;
 * a look inside a document comes before opening it; and every transfer says
 * how fast it is and how long is left.
 *
 * A write can't be cut off half way (the handheld is waiting for the rest of
 * the file, and a half-written document would be worse than a slow one), so
 * Stop empties the queue and lets the file in hand finish. Sends check the
 * room first, so a full calculator is a word rather than a failure at 90%.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, ChevronRight, ClipboardPaste, Copy, Eye, File as FileIcon, FolderClosed, FolderPlus, FolderSymlink, RefreshCw, Scissors, Send, Upload } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { Checkbox } from "@/components/motion/checkbox";
import { DeleteButton } from "@/components/motion/delete-button";
import { Input } from "@/components/motion/input";
import { Tooltip } from "@/components/motion/tooltip";
import { cn } from "@/lib/utils";
import { cue } from "../../sound";
import { toast } from "../../toast";
import * as files from "../../files/store";
import type { Entry } from "../../link/navnet";
import { replaceQuestion } from "../../link/seen";
import type { HandheldApi, HandheldLink } from "../api";
import { baseName, batteryNote, crumbs, eta, isDoc, joinPath, parentPath, size, speed, warnRoom } from "./logic";
import { Preview } from "./preview";

/** A transfer as it runs. */
export type Moving = { label: string; done: number; total: number; rate: number; started: number };

/** One thing at a time, with a progress line and a queue that can be stopped. */
export function useMoving() {
  const [moving, setMoving] = useState<Moving | null>(null);
  const stopped = useRef(false);
  const run = useCallback(async <T,>(label: string, work: (report: (done: number, total: number) => void) => Promise<T>): Promise<T> => {
    const started = Date.now();
    setMoving({ label, done: 0, total: 0, rate: 0, started });
    try {
      return await work((done, total) => setMoving({ label, done, total, rate: speed(done, Date.now() - started), started }));
    } finally {
      setMoving(null);
    }
  }, []);
  return {
    moving,
    run,
    stop: () => {
      stopped.current = true;
      cue("close", { emphasis: "subtle" });
    },
    start: () => (stopped.current = false),
    stopped: () => stopped.current,
  };
}

/** The progress line: what, how far, how fast, and what's left. */
export function MovingBar({ moving, onStop }: { moving: Moving | null; onStop?: () => void }) {
  return (
    <AnimatePresence>
      {moving && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
          <div className="grid gap-1.5 rounded-xl bg-white/[0.04] p-2.5">
            <div className="flex items-baseline gap-2 text-[12px]">
              <span className="min-w-0 flex-1 truncate">{moving.label}</span>
              <span className="tabular-nums text-muted-foreground">{moving.total ? `${Math.round((moving.done / moving.total) * 100)}%` : ""}</span>
              {onStop && (
                <button onClick={onStop} className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline active:opacity-80 disabled:opacity-50 disabled:pointer-events-none">
                  Stop
                </button>
              )}
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden>
              <motion.div
                className="h-full rounded-full bg-linear-to-r from-cyan-400 to-sky-500"
                animate={{ width: `${moving.total ? Math.max(3, (moving.done / moving.total) * 100) : 6}%` }}
                transition={{ type: "spring", duration: 0.35, bounce: 0 }}
              />
            </div>
            <div className="flex justify-between text-[12px] tabular-nums text-muted-foreground">
              <span>
                {size(moving.done)}
                {moving.total ? ` of ${size(moving.total)}` : ""}
              </span>
              <span>{moving.rate ? `${size(moving.rate)}/s · ${eta(moving.done, moving.total, Date.now() - moving.started)}` : ""}</span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Icon({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip content={label} side="bottom">
      <Button variant="ghost" size="icon" aria-label={label} onClick={onClick} disabled={disabled} className="[&_svg]:size-4">
        {children}
      </Button>
    </Tooltip>
  );
}

export function FilesTab({ api, link, setBusy }: { api: HandheldApi; link: HandheldLink; setBusy: (b: boolean) => void }) {
  const [dir, setDir] = useState("/");
  const [items, setItems] = useState<Entry[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [clip, setClip] = useState<{ cut: boolean; paths: string[] } | null>(null);
  const [ask, setAsk] = useState<{ kind: "rename" | "mkdir"; value: string } | null>(null);
  const [peek, setPeek] = useState<Entry | null>(null);
  const [over, setOver] = useState(false);
  const { moving, run, stop, start, stopped } = useMoving();
  const bin = useRef<HTMLSpanElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => setBusy(Boolean(moving)), [moving, setBusy]);

  const load = useCallback(
    async (folder: string) => {
      try {
        const got = await link.list(folder);
        got.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
        setItems(got);
        setChosen((c) => c.filter((n) => got.some((e) => e.name === n)));
      } catch (e) {
        setItems([]);
        toast.error((e as Error).message);
      }
    },
    [link],
  );

  useEffect(() => {
    setItems(null);
    setChosen([]);
    void load(dir);
  }, [dir, load]);

  const picked = useMemo(() => (items ?? []).filter((e) => chosen.includes(e.name)), [items, chosen]);
  const one = picked.length === 1 ? picked[0]! : null;
  const paths = picked.map((e) => joinPath(dir, e.name));

  const choose = (e: Entry, shift: boolean) => {
    if (shift && anchor) {
      const names = (items ?? []).map((x) => x.name);
      const [a = 0, b = 0] = [names.indexOf(anchor), names.indexOf(e.name)].sort((x, y) => x - y);
      setChosen(names.slice(a, b + 1));
      return;
    }
    setAnchor(e.name);
    setChosen([e.name]);
    cue("select", { emphasis: "subtle" });
  };

  const toggle = (e: Entry) =>
    setChosen((c) => {
      const on = c.includes(e.name);
      cue(on ? "close" : "select", { emphasis: "subtle" });
      return on ? c.filter((x) => x !== e.name) : [...c, e.name];
    });

  /** Everything a send should know before a byte goes: room, what's there already, a low battery. */
  const ready = async (target: string, bytes: number) => {
    const info = await link.refresh().catch(() => link.info);
    const why = warnRoom(info.storage.free, bytes);
    if (why) {
      toast.error(why);
      return false;
    }
    const ask = await replaceQuestion(link, target, await files.all());
    if (ask && !window.confirm(ask)) return false;
    const note = batteryNote(info.battery, info.charging, bytes);
    if (note) toast(note);
    return true;
  };

  const send = async (name: string, bytes: Uint8Array, warn?: string | null, from?: string) => {
    const ext = link.info.ext.file || "tns";
    const target = joinPath(dir, /\.\w+$/.test(name) ? name : `${name}.${ext}`);
    if (!(await ready(target, bytes.length))) return false;
    await run(`Sending ${baseName(target)}`, (p) => link.write(target, bytes, p));
    if (from && !warn) await files.sentToHandheld(link, from, target, bytes);
    toast.success(`Sent ${baseName(target)}`);
    if (warn) toast(warn);
    await load(dir);
    return true;
  };

  const sendOpen = async () => {
    const out = await api.outgoing();
    if (!out) return toast("Open a document first.");
    await send(out.name, out.bytes, out.warn, out.path);
  };

  const sendFiles = async (list: File[]) => {
    start();
    let done = 0;
    for (const f of list) {
      if (stopped()) break;
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (await send(f.name, bytes)) done++;
    }
    if (done && done < list.length) toast(`${done} of ${list.length} sent`);
  };

  const open = async (e: Entry) => {
    if (e.dir) {
      setDir(joinPath(dir, e.name));
      cue("open");
      return;
    }
    if (!isDoc(e)) return toast(`${e.name} isn't a document Axiom can open.`);
    const p = joinPath(dir, e.name);
    const bytes = await run(`Opening ${e.name}`, (pr) => link.read(p, pr));
    await api.openDoc(p, bytes, e.date);
  };

  const keep = async () => {
    start();
    let n = 0;
    for (const e of picked.filter(isDoc)) {
      if (stopped()) break;
      const p = joinPath(dir, e.name);
      const bytes = await run(`Copying ${e.name}`, (pr) => link.read(p, pr));
      await api.copyDoc(p, bytes);
      n++;
    }
    if (n) toast.success(`Copied ${n} document${n === 1 ? "" : "s"} to My Documents`);
  };

  const download = async () => {
    start();
    let n = 0;
    for (const e of picked.filter((x) => !x.dir)) {
      if (stopped()) break;
      const p = joinPath(dir, e.name);
      const bytes = await run(`Saving ${e.name}`, (pr) => link.read(p, pr));
      const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
      Object.assign(document.createElement("a"), { href: url, download: e.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      n++;
    }
    if (n) toast.success(n === 1 ? `Saved ${picked[0]!.name}` : `Saved ${n} files`);
  };

  const erase = async () => {
    const was = picked;
    for (const e of was) {
      if (stopped()) break;
      const p = joinPath(dir, e.name);
      await run(`Deleting ${e.name}`, () => files.deleteOnHandheld(link, p, e.dir));
    }
    cue("close");
    toast.success(was.length === 1 ? `Deleted ${was[0]!.name}` : `Deleted ${was.length} items`);
    setChosen([]);
    await load(dir);
  };

  const paste = async () => {
    if (!clip) return;
    start();
    // A name already taken gets a number, as in My Documents, so nothing there is ever replaced.
    const taken = new Set((await link.list(dir)).map((e) => e.name.toLowerCase()));
    for (const from of clip.paths) {
      if (stopped()) break;
      if (clip.cut && parentPath(from) === dir) continue;
      const name = files.freeIn(taken, baseName(from));
      taken.add(name.toLowerCase());
      const to = joinPath(dir, name);
      await run(`${clip.cut ? "Moving" : "Copying"} ${baseName(from)}`, () => (clip.cut ? files.renameOnHandheld(link, from, to) : link.copy(from, to)));
    }
    if (clip.cut) setClip(null);
    toast.success(`${clip.cut ? "Moved" : "Copied"} into ${dir === "/" ? "Documents" : baseName(dir)}`);
    await load(dir);
  };

  /** Says why something didn't work, and shows the folder as it is now. */
  const told = (p: Promise<unknown>) => void p.catch((e: unknown) => (toast.error((e as Error).message), load(dir)));

  const keys = (ev: React.KeyboardEvent) => {
    if (ask || !items) return;
    const at = items.findIndex((e) => e.name === chosen[chosen.length - 1]);
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      const next = items[Math.max(0, Math.min(items.length - 1, at + (ev.key === "ArrowDown" ? 1 : -1)))];
      if (next) {
        setAnchor(next.name);
        setChosen([next.name]);
      }
    } else if (ev.key === "a" && (ev.ctrlKey || ev.metaKey)) setChosen(items.map((e) => e.name));
    else if (ev.key === "Enter" && one) told(open(one));
    else if (ev.key === "Backspace" && dir !== "/") setDir(parentPath(dir));
    else if (ev.key === "Delete" && picked.length) bin.current?.querySelector("button")?.click();
    else if (ev.key === "F2" && one) setAsk({ kind: "rename", value: one.name.replace(/\.\w+$/, "") });
    else return;
    ev.preventDefault();
  };

  return (
    <div className="grid gap-2.5 p-3">
      <div className="flex items-center gap-0.5">
        <Icon label="Up a folder" onClick={() => setDir(parentPath(dir))} disabled={dir === "/"}>
          <ArrowUp />
        </Icon>
        <nav aria-label="Folder" className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto text-xs">
          <button onClick={() => setDir("/")} className={cn("shrink-0 rounded px-1 py-0.5 hover:bg-white/[0.06]", dir === "/" && "font-medium text-foreground", "active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}>
            Documents
          </button>
          {crumbs(dir).map((c) => (
            <span key={c.path} className="flex shrink-0 items-center">
              <ChevronRight size={11} className="text-muted-foreground/50" aria-hidden />
              <button onClick={() => setDir(c.path)} className={cn("rounded px-1 py-0.5 hover:bg-white/[0.06]", c.path === dir ? "font-medium text-foreground" : "text-muted-foreground", "active:opacity-80 disabled:opacity-50 disabled:pointer-events-none")}>
                {c.name}
              </button>
            </span>
          ))}
        </nav>
        <Icon label="Refresh" onClick={() => void load(dir)}>
          <RefreshCw />
        </Icon>
        <Icon label="New folder" onClick={() => setAsk({ kind: "mkdir", value: "" })}>
          <FolderPlus />
        </Icon>
      </div>

      <div
        role="listbox"
        aria-multiselectable
        aria-label={`Files in ${dir}`}
        tabIndex={0}
        onKeyDown={keys}
        onDragOver={(ev) => {
          ev.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(ev) => {
          ev.preventDefault();
          setOver(false);
          const dropped = [...ev.dataTransfer.files].filter((f) => /\.(tns|py)$/i.test(f.name));
          if (dropped.length) told(sendFiles(dropped));
          else toast("Drop .tns or .py files here to send them.");
        }}
        className={cn(
          "max-h-[38vh] min-h-36 overflow-y-auto rounded-xl border outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/30",
          over ? "border-cyan-400/60 bg-cyan-400/[0.06]" : "border-white/[0.08]",
        )}
      >
        {items === null ? (
          <p className="p-3 text-sm text-muted-foreground">Reading the handheld…</p>
        ) : !items.length ? (
          <p className="p-3 text-sm text-muted-foreground">{over ? "Drop to send here." : "This folder is empty."}</p>
        ) : (
          items.map((e) => {
            const on = chosen.includes(e.name);
            return (
              <div
                key={e.name}
                role="option"
                aria-selected={on}
                onClick={(ev) => choose(e, ev.shiftKey)}
                onDoubleClick={() => told(open(e))}
                className={cn("group flex cursor-default items-center gap-2 px-2.5 py-1.5 text-sm", on ? "bg-white/[0.07]" : "hover:bg-white/[0.03]")}
              >
                <span onClick={(ev) => ev.stopPropagation()}>
                  <Checkbox checked={on} onCheckedChange={() => toggle(e)} aria-label={`Choose ${e.name}`} />
                </span>
                {e.dir ? <FolderClosed size={15} className="shrink-0 text-cyan-300/80" aria-hidden /> : <FileIcon size={15} className="shrink-0 text-muted-foreground" aria-hidden />}
                <span className="min-w-0 flex-1 truncate">{e.name}</span>
                {!e.dir && isDoc(e) && (
                  <button
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setPeek(e);
                    }}
                    aria-label={`Look inside ${e.name}`}
                    className="rounded p-0.5 text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-foreground active:opacity-80 disabled:opacity-50 disabled:pointer-events-none"
                  >
                    <Eye size={13} />
                  </button>
                )}
                {!e.dir && <span className="text-[12px] tabular-nums text-muted-foreground">{size(e.size)}</span>}
                {/* A CX II gives some files a count rather than a date (1 for NspireLogs.zip): show real dates only. */}
                {e.date > 946_684_800 && <span className="hidden w-16 text-right text-[12px] text-muted-foreground sm:inline">{new Date(e.date * 1000).toLocaleDateString()}</span>}
              </div>
            );
          })
        )}
      </div>

      {ask && (
        <form
          className="flex items-center gap-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            const name = ask.value.trim();
            setAsk(null);
            if (!name || /[/\\]/.test(name)) return;
            if (ask.kind === "mkdir") told(run(`Making ${name}`, () => link.mkdir(joinPath(dir, name))).then(() => load(dir)));
            else if (one) {
              const ext = !one.dir && !/\.\w+$/.test(name) ? (one.name.match(/\.\w+$/) ?? [""])[0]! : "";
              told(
                run(`Renaming ${one.name}`, () => files.renameOnHandheld(link, joinPath(dir, one.name), joinPath(dir, name + ext))).then(() => load(dir)),
              );
            }
          }}
        >
          <Input
            autoFocus
            aria-label={ask.kind === "mkdir" ? "New folder's name" : "New name"}
            placeholder={ask.kind === "mkdir" ? "Folder name" : "New name"}
            value={ask.value}
            onChange={(v) => setAsk({ ...ask, value: v })}
            onKeyDown={(ev) => ev.key === "Escape" && (ev.stopPropagation(), setAsk(null))}
          />
          <Button size="sm" type="submit">
            {ask.kind === "mkdir" ? "Make" : "Rename"}
          </Button>
        </form>
      )}

      <MovingBar moving={moving} onStop={stop} />

      <div className="flex flex-wrap items-center gap-0.5">
        <Button size="sm" disabled={!one} onClick={() => one && told(open(one))}>
          Open
        </Button>
        <Icon label="Copy to My Documents" onClick={() => told(keep())} disabled={!picked.some(isDoc)}>
          <FolderSymlink />
        </Icon>
        <Icon label="Save to the computer" onClick={() => told(download())} disabled={!picked.some((e) => !e.dir)}>
          <Send className="rotate-90" />
        </Icon>
        <span className="mx-1 h-4 w-px bg-white/10" aria-hidden />
        <Icon
          label="Copy"
          onClick={() => {
            setClip({ cut: false, paths });
            toast(`${paths.length} copied`);
          }}
          disabled={!paths.length}
        >
          <Copy />
        </Icon>
        <Icon
          label="Cut"
          onClick={() => {
            setClip({ cut: true, paths });
            toast(`${paths.length} to move`);
          }}
          disabled={!paths.length}
        >
          <Scissors />
        </Icon>
        <Icon label={clip ? `Paste ${clip.paths.length} here` : "Paste"} onClick={() => told(paste())} disabled={!clip}>
          <ClipboardPaste />
        </Icon>
        <span className="flex-1" />
        <span ref={bin}>
          <DeleteButton
            disabled={!picked.length}
            labels={{
              delete: picked.length > 1 ? `Delete ${picked.length} items` : picked.length ? `Delete ${picked[0]!.name}` : "Delete",
              confirm: "Delete from the handheld",
              cancel: "Keep them",
              deleting: "Deleting",
              deleted: "Deleted",
            }}
            onDelete={() => erase()}
          />
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2.5">
        <Button size="sm" variant="secondary" onClick={() => told(sendOpen())} disabled={Boolean(moving)}>
          <Upload size={14} aria-hidden />
          Send open document
        </Button>
        <Button size="sm" variant="secondary" onClick={() => picker.current?.click()} disabled={Boolean(moving)}>
          <Upload size={14} aria-hidden />
          Send files…
        </Button>
        <span className="flex-1" />
        <span className="text-[12px] text-muted-foreground">{chosen.length ? `${chosen.length} chosen` : "Drop files to send"}</span>
      </div>

      <input className="active:opacity-80 disabled:opacity-50 disabled:pointer-events-none"
        ref={picker}
        type="file"
        accept=".tns,.py"
        aria-label="Choose files"
        multiple
        hidden
        onChange={(ev) => {
          const picks = [...(ev.target.files ?? [])];
          ev.target.value = "";
          told(sendFiles(picks));
        }}
      />

      <Preview entry={peek} path={peek ? joinPath(dir, peek.name) : null} link={link} onClose={() => setPeek(null)} onOpen={(p, bytes, date) => void api.openDoc(p, bytes, date)} />
    </div>
  );
}
