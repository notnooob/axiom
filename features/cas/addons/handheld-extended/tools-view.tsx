// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Everything else the cable can do: the whole handheld as one file (and back
 * again), what's taking the room and what's held twice, and the link itself —
 * its counters, its resyncs and the last things that happened, which is what a
 * bug report needs.
 */
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArchiveRestore, Copy, Database, Download, HardDrive, RefreshCw, ShieldAlert, Waypoints } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { NumberTicker } from "@/components/motion/number-ticker";
import { Tooltip } from "@/components/motion/tooltip";
import { cue } from "../../sound";
import { toast } from "../../toast";
import type { HandheldLink } from "../api";
import { backupZip, baseName, biggest, duplicates, folderUse, foldersOf, hashBytes, hwName, osNote, readBackup, size } from "./logic";
import { MovingBar, useMoving } from "./files-view";
import { compareBackup, type BackupFile } from "./sync";
import { save } from "./mirror";

type Walked = { path: string; size: number; bytes: Uint8Array };

/** Every document on the handheld, its bytes read. */
async function readAll(link: HandheldLink, report?: (done: number, total: number) => void): Promise<Walked[]> {
  const paths: { path: string; size: number }[] = [];
  const collect = async (dir: string, depth: number): Promise<void> => {
    if (depth > 6) return;
    for (const e of await link.list(dir)) {
      const p = `${dir === "/" ? "" : dir}/${e.name}`;
      if (e.dir) await collect(p, depth + 1);
      else paths.push({ path: p, size: e.size });
    }
  };
  await collect("/", 0);
  const out: Walked[] = [];
  for (const [i, f] of paths.entries()) {
    out.push({ ...f, bytes: await link.read(f.path) });
    report?.(i + 1, paths.length);
  }
  return out;
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="grid gap-0.5 rounded-xl bg-white/[0.04] px-2 py-1.5">
      <NumberTicker value={value} startOnView={false} className="text-base font-semibold tabular-nums" />
      <span className="text-[12px] font-medium tracking-[0.08em] text-muted-foreground uppercase">{label}</span>
    </div>
  );
}

function Section({ icon: Icon, title, children }: { icon: typeof HardDrive; title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2 rounded-xl border border-white/[0.07] p-2.5">
      <h3 className="flex items-center gap-1.5 text-[12px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
        <Icon size={12} aria-hidden />
        {title}
      </h3>
      {children}
    </section>
  );
}

/** The whole handheld as one zip, and putting one back. */
function Backup({ link }: { link: HandheldLink }) {
  const { moving, run } = useMoving();
  const [put, setPut] = useState<{ name: string; total: number; missing: BackupFile[]; different: BackupFile[] } | null>(null);
  const input = useCallback(() => document.getElementById("hh-restore") as HTMLInputElement | null, []);

  const backUp = async () => {
    await run("Reading every document", async (p) => {
      const all = await readAll(link, p);
      const zip = backupZip(all);
      save(new Blob([zip as BlobPart], { type: "application/zip" }), `${link.info.name.replace(/[\\/:*?"<>|]+/g, "")} backup.zip`);
    });
    cue("success");
    toast.success("Backed up every document on the handheld");
  };

  const told = (p: Promise<unknown>) => void p.catch((e: unknown) => toast.error((e as Error).message));

  const restore = async (files: BackupFile[]) => {
    let sent = 0;
    await run("Putting documents back", async (p) => {
      for (const folder of foldersOf(files.map((f) => f.path))) await link.mkdir(folder).catch(() => undefined);
      for (const [i, f] of files.entries()) {
        const free = (await link.refresh().catch(() => link.info)).storage.free;
        if (free < f.bytes.length) {
          toast.error(`No room left: ${sent} of ${files.length} went back.`);
          break;
        }
        await link.write(f.path, f.bytes);
        sent++;
        p(i + 1, files.length);
      }
    });
    toast.success(`Put back ${sent} document${sent === 1 ? "" : "s"}`);
    setPut(null);
  };

  return (
    <Section icon={HardDrive} title="The whole handheld">
      <p className="text-[12px] leading-relaxed text-muted-foreground">Every document, as one zip on this computer. Nothing is uploaded.</p>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="secondary" onClick={() => told(backUp())} disabled={Boolean(moving)}>
          <Download size={14} aria-hidden /> Back it up
        </Button>
        <Button size="sm" variant="ghost" onClick={() => input()?.click()} disabled={Boolean(moving)}>
          <ArchiveRestore size={14} aria-hidden /> Put one back…
        </Button>
      </div>
      <MovingBar moving={moving} />
      <input className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none"
        id="hh-restore"
        type="file"
        accept=".zip"
        aria-label="Choose a backup"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          let backup: BackupFile[];
          try {
            backup = readBackup(new Uint8Array(await f.arrayBuffer()));
          } catch (err) {
            return void toast.error(`That isn't a backup Axiom made: ${(err as Error).message}`);
          }
          try {
            const plan = await run("Comparing it with the handheld", (p) => compareBackup(link, backup, p));
            if (!plan.missing.length && !plan.different.length) toast.success("The handheld has all of that backup");
            else setPut({ name: f.name, total: backup.length, ...plan });
          } catch (err) {
            toast.error((err as Error).message);
          }
        }}
      />
      <AnimatePresence>
        {put && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="grid gap-2 rounded-lg bg-amber-400/[0.07] p-2">
              <p className="flex items-start gap-1.5 text-[12px] leading-relaxed text-amber-200/90">
                <ShieldAlert size={13} className="mt-0.5 shrink-0" aria-hidden />
                <span className="min-w-0 break-words">
                  {put.missing.length
                    ? `${put.missing.length} of the ${put.total} documents in ${put.name} ${put.missing.length === 1 ? "isn't" : "aren't"} on the handheld.`
                    : `Every document in ${put.name} is on the handheld.`}
                  {put.different.length > 0 &&
                    ` ${put.different.length} ${put.different.length === 1 ? "is there but different, and would be" : "are there but different, and would be"} replaced: ${put.different.slice(0, 3).map((f) => baseName(f.path)).join(", ")}${put.different.length > 3 ? " and more" : ""}.`}
                </span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {put.missing.length > 0 && (
                  <Button size="sm" onClick={() => told(restore(put.missing))}>
                    Put back the missing {put.missing.length}
                  </Button>
                )}
                {put.different.length > 0 && (
                  <Button size="sm" variant="secondary" onClick={() => told(restore([...put.missing, ...put.different]))}>
                    {put.missing.length ? `Put back all ${put.missing.length + put.different.length}` : `Replace ${put.different.length}`}
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => setPut(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Section>
  );
}

/** What's taking the room, and what's held twice. */
function Storage({ link }: { link: HandheldLink }) {
  const [files, setFiles] = useState<{ path: string; size: number; hash: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { moving, run } = useMoving();

  const scan = async () => {
    setFiles(null);
    setError(null);
    try {
      await run("Reading every document", async (p) => {
        const all = await readAll(link, p);
        setFiles(all.map((f) => ({ path: f.path, size: f.size, hash: hashBytes(f.bytes) })));
      });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const info = link.info;
  const used = info.storage.total ? 1 - info.storage.free / info.storage.total : 0;
  const groups = files ? duplicates(files) : [];
  const waste = groups.reduce((n, g) => n + (g.length - 1) * g[0]!.size, 0);

  return (
    <Section icon={Database} title="What's taking the room">
      <div className="grid gap-1">
        <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden>
          <div className="h-full rounded-full bg-linear-to-r from-cyan-400 to-sky-500" style={{ width: `${Math.round(used * 100)}%` }} />
        </div>
        <span className="text-[12px] text-muted-foreground">
          {size(info.storage.free)} free of {size(info.storage.total)} · {size(info.ram.free)} of {size(info.ram.total)} RAM
        </span>
      </div>

      {!files ? (
        <>
          <Button size="sm" variant="secondary" onClick={() => void scan()} disabled={Boolean(moving)} className="justify-self-start">
            <RefreshCw size={14} aria-hidden /> {moving ? "Reading…" : "Look for copies"}
          </Button>
          <MovingBar moving={moving} />
          {error && <p className="text-[12px] text-destructive">{error}</p>}
        </>
      ) : (
        <div className="grid gap-2">
          {waste > 0 ? (
            <>
              <p className="text-[12px] text-muted-foreground">
                {groups.length} document{groups.length === 1 ? "" : "s"} held more than once · {size(waste)} could go
              </p>
              <ul className="max-h-36 overflow-y-auto rounded-lg bg-white/[0.03]">
                {groups.map((g) => (
                  <li key={g[0]!.hash} className="border-b border-white/[0.05] px-2 py-1.5 last:border-0">
                    <p className="text-[12px] text-muted-foreground">
                      {g.length} copies of {size(g[0]!.size)}
                    </p>
                    {g.map((f) => (
                      <p key={f.path} className="truncate text-xs">
                        {f.path}
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-[12px] text-muted-foreground">No document is held twice.</p>
          )}
          <ul className="grid gap-0.5">
            {folderUse(files).slice(0, 4).map((f) => (
              <li key={f.path} className="flex items-baseline gap-2 text-[12px]">
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{f.path}</span>
                <span className="tabular-nums">{size(f.bytes)}</span>
              </li>
            ))}
          </ul>
          <p className="truncate text-[12px] text-muted-foreground">Biggest: {biggest(files, 1).map((f) => `${f.path} (${size(f.size)})`)}</p>
        </div>
      )}
    </Section>
  );
}

/** The link's own numbers, and the last things that happened. */
function Diagnostics({ link }: { link: HandheldLink }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  void tick;
  const s = link.stats;
  const info = link.info;
  const note = osNote(info.os);

  const copy = async () => {
    const lines = [
      `Axiom handheld diagnostics · ${new Date().toISOString()}`,
      `device: ${info.name} · ${hwName(info.hwType)} · OS ${info.os} · hw ${info.hwType}`,
      `link: ${link.cx2 ? "CX II (NNSE)" : "CX (raw NavNet)"}`,
      `screen: ${info.lcd.width}x${info.lcd.height}`,
      `storage: ${size(info.storage.free)} free of ${size(info.storage.total)}`,
      `ram: ${size(info.ram.free)} free of ${size(info.ram.total)}`,
      `battery: ${info.battery}${info.charging ? ", charging" : ""}`,
      `packets: ${s.sent} sent, ${s.received} received · ${size(s.bytesOut)} out, ${size(s.bytesIn)} in`,
      `resyncs: ${s.resyncs} · retries: ${s.retries}`,
      "",
      "events:",
      ...s.events.map((e) => `  ${new Date(e.at).toISOString()}  ${e.what}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      cue("success", { emphasis: "subtle" });
      toast.success("Copied. Paste it into a bug report.");
    } catch {
      toast.error("The browser wouldn't let me copy.");
    }
  };

  return (
    <Section icon={Waypoints} title="The link">
      <div className="grid grid-cols-3 gap-1.5">
        <Stat label="Sent" value={s.sent} />
        <Stat label="Received" value={s.received} />
        <Stat label="Resyncs" value={s.resyncs} />
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12px]">
        <dt className="text-muted-foreground">Model</dt>
        <dd className="truncate">{hwName(info.hwType)}</dd>
        <dt className="text-muted-foreground">OS</dt>
        <dd>{info.os}</dd>
        <dt className="text-muted-foreground">Link</dt>
        <dd>{link.cx2 ? "CX II (NNSE)" : "CX (NavNet)"}</dd>
        <dt className="text-muted-foreground">Screen</dt>
        <dd>
          {info.lcd.width}×{info.lcd.height}
        </dd>
        <dt className="text-muted-foreground">Moved</dt>
        <dd className="tabular-nums">
          {size(s.bytesOut)} out · {size(s.bytesIn)} in
        </dd>
        <dt className="text-muted-foreground">Retries</dt>
        <dd>{s.retries}</dd>
      </dl>
      {note && <p className="text-[12px] leading-relaxed text-amber-200/90">{note}</p>}
      <Tooltip content="Copy all of this for a bug report" side="top">
        <Button size="sm" variant="secondary" onClick={() => void copy()} className="justify-self-start">
          <Copy size={14} aria-hidden /> Copy diagnostics
        </Button>
      </Tooltip>
      <details className="group">
        <summary className="cursor-pointer text-[12px] text-muted-foreground hover:text-foreground">
          {s.events.length ? `The last ${s.events.length} things that happened` : "Nothing has gone wrong"}
        </summary>
        <ul className="mt-1 max-h-40 overflow-y-auto rounded-lg bg-muted/60 p-1.5 font-mono text-[12px] leading-relaxed">
          {s.events.length ? (
            s.events
              .slice()
              .reverse()
              .map((e, i) => (
                <li key={i} className="flex gap-2">
                  <span className="shrink-0 text-muted-foreground/60">{new Date(e.at).toLocaleTimeString()}</span>
                  <span className="min-w-0 break-words">{e.what}</span>
                </li>
              ))
          ) : (
            <li className="text-muted-foreground">Nothing yet.</li>
          )}
        </ul>
      </details>
    </Section>
  );
}

export function ToolsTab({ link }: { link: HandheldLink }) {
  return (
    <div className="grid gap-2.5 p-3">
      <Backup link={link} />
      <Storage link={link} />
      <Diagnostics link={link} />
    </div>
  );
}
