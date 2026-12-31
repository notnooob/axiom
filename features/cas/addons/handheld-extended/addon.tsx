// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Handheld Extended: the TI-Nspire on the USB cable, worked harder than a file
 * list. Its own screen, live (saved, recorded, or projected for a room), its
 * documents with a look inside before opening them, several at a time and
 * dropped in from the computer, the copies that live on both sides kept in
 * step, the whole calculator backed up and put back, and the link itself when
 * it misbehaves.
 *
 * Nothing goes anywhere but the cable. The calculator answers one request at a
 * time, so the screen is asked for slowly and pauses while anything else uses
 * the link; a transfer can't be cut off half way, so Stop ends the queue after
 * the file in hand rather than leaving a half-written document behind.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Cable, Expand, Files, GitCompareArrows, MonitorSmartphone, Usb, Wrench } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { cn } from "@/lib/utils";
import { cue } from "../../sound";
import { toast } from "../../toast";
import { AddonPanel, PanelNotice } from "../kit/panel";
import type { AddonProps, HandheldApi, HandheldLink } from "../api";
import { size } from "./logic";
import { FilesTab } from "./files-view";
import { MirrorTab, ScreenView } from "./mirror-view";
import { SyncTab } from "./sync-view";
import { ToolsTab } from "./tools-view";

type Tab = "files" | "screen" | "sync" | "tools";

/** How the device is doing, in one line: battery and the room left. */
function DeviceLine({ link }: { link: HandheldLink }) {
  const info = link.info;
  const used = info.storage.total ? 1 - info.storage.free / info.storage.total : 0;
  return (
    <div className="grid gap-1 border-b border-white/[0.06] px-3 py-2">
      <div className="flex items-center gap-2 text-[12px]">
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {info.lcd.width}×{info.lcd.height} · OS {info.os}
        </span>
        <span className={cn("shrink-0", info.battery === "low" && !info.charging ? "text-amber-300" : "text-muted-foreground")}>
          {info.charging ? "charging" : info.battery === "low" ? "battery low" : info.battery === "ok" ? "battery ok" : "on power"}
        </span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden>
        <motion.div className="h-full rounded-full bg-linear-to-r from-cyan-400 to-sky-500" initial={{ width: 0 }} animate={{ width: `${Math.round(used * 100)}%` }} transition={{ type: "spring", duration: 0.6, bounce: 0 }} />
      </div>
      <span className="text-[12px] tabular-nums text-muted-foreground">
        {size(info.storage.free)} free of {size(info.storage.total)}
      </span>
    </div>
  );
}

/** The projector: the handheld's screen, as large as the screen allows. */
function Projected({ api, onClose }: { api: HandheldApi; onClose: () => void }) {
  const [paused, setPaused] = useState(false);
  const link = api.link();
  const frame = useRef<HTMLDivElement | null>(null);

  const act = useRef({ onClose, toggle: () => {} });
  act.current = {
    onClose,
    toggle: () => {
      setPaused((p) => !p);
      cue("toggle", { direction: paused ? "forward" : "back" });
    },
  };

  // Once, as it opens: run again for a pause, it left full screen and asked for it back.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") act.current.onClose();
      if (e.key === " " && !(e.target as HTMLElement | null)?.closest("button, input, textarea")) {
        e.preventDefault();
        act.current.toggle();
      }
    };
    // The browser keeps the Escape that leaves its full screen to itself.
    const onChange = () => !document.fullscreenElement && act.current.onClose();
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onChange);
    // The browser's own full screen, so nothing of the page shows around it.
    void frame.current?.requestFullscreen?.().catch(() => undefined);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
    };
  }, []);

  return (
    <motion.div
      ref={frame}
      role="dialog"
      aria-label="The handheld's screen, projected"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.3 } }}
      className="dark fixed inset-0 z-50 grid place-items-center bg-[#08090a] p-6 font-sans text-foreground"
    >
      {link ? (
        // 4:3 of the screen's height, less the room the frame's own padding takes.
        <div className="w-[min(100%,calc((100dvh-3rem)*4/3))]">
          <ScreenView link={link} busy={false} live={!paused} />
        </div>
      ) : (
        <div className="grid justify-items-center gap-3 text-center">
          <Usb size={30} className="text-white/60" aria-hidden />
          <p className="text-sm text-white/70">No handheld connected.</p>
        </div>
      )}
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => act.current.toggle()}>
          {paused ? "Resume" : "Pause"}
        </Button>
        <Button variant="ghost" size="sm" onClick={onClose} className="text-white/70">
          Exit
        </Button>
      </div>
      <p className="absolute bottom-2 left-1/2 -translate-x-1/2 text-[12px] text-white/60">Space pauses · Esc leaves</p>
    </motion.div>
  );
}

export default function HandheldExtended({ surface, setSurface, handheld }: AddonProps) {
  const api = handheld!;
  const state = useSyncExternalStore(api.subscribe, api.state, api.state);
  const link = api.link();
  const [tab, setTab] = useState<Tab>("files");
  /** Something else is using the link: the screen stands still meanwhile. */
  const [busy, setBusy] = useState(false);

  const connect = async () => {
    cue("open");
    await api.connect();
    const now = api.state();
    if (now.status === "connected") toast.success("Handheld connected");
    else if (now.status === "error") toast.error(now.error);
  };

  if (surface === "page") return <Projected api={api} onClose={() => setSurface("panel")} />;

  const info = link?.info;

  return (
    <AddonPanel
      open={surface === "panel"}
      title="Handheld Extended"
      subtitle={
        state.status === "connected" && info
          ? `${info.name}${info.charging ? " · charging" : info.battery === "low" ? " · battery low" : ""}`
          : state.status === "connecting"
            ? "Connecting…"
            : "The calculator on the cable"
      }
      addon="handheld-extended"
      onClose={() => setSurface("off")}
      actions={
        link ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Project the handheld's screen"
            className="[&_svg]:size-4"
            onClick={() => {
              cue("open");
              setSurface("page");
            }}
          >
            <Expand />
          </Button>
        ) : undefined
      }
    >
      {!link ? (
        <div className="grid gap-3 p-3">
          {state.status === "unsupported" ? (
            <PanelNotice icon={Usb} title="This browser can't use a cable" body="Connecting a handheld needs Chrome or Edge, on a computer or on Android." />
          ) : (
            <>
              <PanelNotice
                icon={Usb}
                title={state.status === "error" ? "It wouldn't connect" : "No handheld connected"}
                body={
                  state.status === "error"
                    ? state.error
                    : "Plug a TI-Nspire in with its USB cable, turn it on and unlock it, then connect. Nothing goes anywhere but the cable."
                }
              />
              <div className="grid gap-2 px-3 pb-3">
                <Button onClick={() => void connect()} disabled={state.status === "connecting"}>
                  <Usb size={15} aria-hidden />
                  {state.status === "connecting" ? "Connecting… (up to half a minute)" : "Connect handheld"}
                </Button>
                <p className="text-[12px] leading-relaxed text-muted-foreground">
                  Each time it&apos;s plugged in, connect it here again: the browser forgets it when it&apos;s unplugged. If it won&apos;t connect, close TI&apos;s own software, which holds the cable while it&apos;s open.
                </p>
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          <DeviceLine link={link} />
          <Tabs
            value={tab}
            onValueChange={(v) => {
              cue("select");
              setTab(v as Tab);
            }}
            variant="pill"
            className="px-3 pt-2.5"
          >
            <TabsList className="grid w-full grid-cols-4">
              <TabsTrigger value="files" className="w-full" icon={<Files size={14} />}>
                Files
              </TabsTrigger>
              <TabsTrigger value="screen" className="w-full" icon={<MonitorSmartphone size={14} />}>
                Screen
              </TabsTrigger>
              <TabsTrigger value="sync" className="w-full" icon={<GitCompareArrows size={14} />}>
                Sync
              </TabsTrigger>
              <TabsTrigger value="tools" className="w-full" icon={<Wrench size={14} />}>
                Tools
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: [0.23, 1, 0.32, 1] } }}
              exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
            >
              {tab === "files" && <FilesTab api={api} link={link} setBusy={setBusy} />}
              {tab === "screen" && <MirrorTab link={link} busy={busy} onProject={() => setSurface("page")} />}
              {tab === "sync" && <SyncTab link={link} api={handheld!} setBusy={setBusy} />}
              {tab === "tools" && <ToolsTab link={link} />}
            </motion.div>
          </AnimatePresence>
        </>
      )}
    </AddonPanel>
  );
}
