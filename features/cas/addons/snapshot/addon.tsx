// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Snapshot: the calculator screen as a card for a slide, a chat or a printed
 * handout. It takes the screen at its own 960 px, lays it on a padded
 * background with the document's title and page number under it, and copies
 * or downloads it as one PNG. Three looks, and the caption can be left off.
 *
 * The card is taken when the panel opens and again when a look or the caption
 * changes, never on every keystroke: the screen is new after each key, so
 * Refresh takes it as it is now.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Camera, Copy, Moon, RefreshCw, ScrollText, Sun } from "lucide-react";
import { StatefulButton, type ButtonState } from "@/components/motion/button/stateful";
import { DownloadButton } from "@/components/motion/download-button";
import { Loader } from "@/components/motion/loader";
import { Switch } from "@/components/motion/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { TiltCard } from "@/components/motion/tilt-card";
import { useWebHaptics } from "@/src/hooks/use-web-haptics";
import { pageLabel } from "../../state/document";
import { cue } from "../../sound";
import { toast } from "../../toast";
import type { AddonProps } from "../api";
import { fileName } from "../kit/files";
import { AddonPanel, PanelAction, PanelNotice } from "../kit/panel";
import { compose, type CardStyle } from "./card";


const LOOKS: { id: CardStyle; name: string; icon: typeof Moon }[] = [
  { id: "dark", name: "Dark", icon: Moon },
  { id: "light", name: "Light", icon: Sun },
  { id: "paper", name: "Paper", icon: ScrollText },
];

export default function Snapshot({ surface, setSurface, host }: AddonProps) {
  const [look, setLook] = useState<CardStyle>("dark");
  const [caption, setCaption] = useState(true);
  const [shot, setShot] = useState<{ url: string; blob: Blob } | null>(null);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<ButtonState>("idle");
  const [again, setAgain] = useState(0);
  const url = useRef<string | null>(null);
  const { trigger } = useWebHaptics();
  const open = surface === "panel";
  const onDoc = host!().snapshot().view === "doc";

  const take = useCallback(async () => {
    const h = host!();
    const s = h.snapshot();
    if (s.view !== "doc") return;
    setWorking(true);
    setFailed(false);
    try {
      const b64 = await h.screenshot();
      if (!b64) throw new Error("The screen isn't showing.");
      const blob = await compose(b64, look, caption ? { title: s.scratch ? "Scratchpad" : s.doc.title, page: `Page ${pageLabel(s.doc, s.doc.active)}` } : null);
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = URL.createObjectURL(blob);
      setShot({ url: url.current, blob });
    } catch (e) {
      setFailed(true);
      console.warn("Snapshot couldn't make the card:", e);
    } finally {
      setWorking(false);
    }
  }, [host, look, caption]);

  useEffect(() => {
    if (open) void take();
  }, [open, again, take]);

  useEffect(
    () => () => {
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );

  const name = () => {
    const s = host!().snapshot();
    return fileName(`${s.scratch ? "Scratchpad" : s.doc.title} ${pageLabel(s.doc, s.doc.active)}`, "png");
  };

  const copy = async () => {
    if (!shot) return;
    setCopied("loading");
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": shot.blob })]);
      cue("success");
      trigger("success");
      setCopied("success");
      toast.success("The card is on the clipboard.", { duration: 2200 });
    } catch {
      cue("error");
      trigger("error");
      setCopied("error");
      toast("This browser wouldn't let the picture onto the clipboard. Download it instead.");
    }
    setTimeout(() => setCopied((s) => (s === "success" || s === "error" ? "idle" : s)), 1800);
  };

  return (
    <AddonPanel
      open={open}
      title="Snapshot"
      subtitle="The screen as a card, ready to share"
      addon="snapshot"
      onClose={() => setSurface("off")}
      actions={
        <PanelAction label="Take the screen again" onClick={() => (cue("tap"), setAgain((n) => n + 1))}>
          <RefreshCw />
        </PanelAction>
      }
    >
      <div className="grid gap-3 p-3">
        {!onDoc ? (
          <PanelNotice icon={Camera} title="Open a document" body="A card is a picture of the screen, so there has to be one on it." />
        ) : (
          <TiltCard max={8} className="border border-white/[0.08] bg-muted/40 p-2">
            <div className="relative aspect-[4/3.55] w-full">
              <AnimatePresence mode="wait" initial={false}>
                {failed || !shot ? (
                  <motion.div
                    key="working"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16 }}
                    className="absolute inset-0 grid place-items-center rounded-xl bg-muted/60"
                  >
                    {failed ? (
                      <PanelNotice icon={Camera} title="Couldn't take the screen" body="Try Take the screen again; the screen may be hidden behind another view." />
                    ) : (
                      <div className="grid justify-items-center gap-2">
                        <Loader variant="dots" size={22} label="Making the card" />
                        <span className="text-xs text-muted-foreground">Making the card</span>
                      </div>
                    )}
                  </motion.div>
                ) : (
                  <motion.img
                    key={shot.url}
                    src={shot.url}
                    alt={`The calculator screen on a ${look} card`}
                    initial={{ opacity: 0, scale: 0.985 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 h-full w-full rounded-xl object-contain"
                  />
                )}
              </AnimatePresence>
              {working && shot && (
                <span className="absolute top-2 right-2 rounded-full bg-black/50 p-1.5 text-white" aria-hidden>
                  <Loader variant="spinner" size={14} label="Making the card" />
                </span>
              )}
            </div>
          </TiltCard>
        )}

        <Tabs
          value={look}
          onValueChange={(v) => {
            cue("select");
            setLook(v as CardStyle);
          }}
          variant="pill"
        >
          <TabsList>
            {LOOKS.map((l) => (
              <TabsTrigger key={l.id} value={l.id} icon={<l.icon size={14} aria-hidden />}>
                {l.name}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-3 rounded-xl bg-muted/40 px-3 py-2.5">
          <Switch
            label="Title and page"
            checked={caption}
            onCheckedChange={(v) => {
              cue("toggle", { direction: v ? "forward" : "back" });
              setCaption(v);
            }}
          />
          <span className="ml-auto text-xs text-muted-foreground">{caption ? "Under the screen" : "The screen alone"}</span>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <StatefulButton
            variant="secondary"
            size="md"
            state={copied}
            icon={<Copy size={15} aria-hidden />}
            loadingText="Copying"
            successText="Copied"
            errorText="No copy"
            disabled={!shot || working}
            onClick={copy}
            className="rounded-full"
            data-cuelume-tap
          >
            Copy
          </StatefulButton>
          <DownloadButton
            width={168}
            disabled={!shot || working}
            onDownload={async (report) => {
              if (!shot) return;
              report(0.3);
              Object.assign(document.createElement("a"), { href: shot.url, download: name() }).click();
              report(1);
              cue("success", { emphasis: "subtle" });
              trigger("success");
            }}
            labels={{ download: "Download", downloading: "Saving", downloaded: "Saved" }}
          />
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          {onDoc ? "Taken at the screen's own size, so it stays sharp in a slide or in print. Take it again after you change the screen." : "Copy and Download work once a document is on screen."}
        </p>
      </div>
    </AddonPanel>
  );
}
