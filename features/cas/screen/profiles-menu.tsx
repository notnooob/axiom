// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The header's Profiles menu: the saved profiles under the current one's name,
 * a click to apply a profile to this document, and the name field that saves
 * what is on screen now. Its section in Settings keeps the same settings, so a
 * profile is only a way to set them all at once, per subject.
 */
import { useState } from "react";
import { Check, Layers, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { Input } from "@/components/motion/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/motion/popover";
import { cn } from "@/lib/utils";
import { profileSummary, type Profile } from "../state/profiles";
import { cue } from "../sound";

export function ProfilesMenu({
  className,
  profiles,
  current,
  onApply,
  onCreate,
  onUpdate,
  onRemove,
  label = "auto",
  side = "bottom",
  align = "end",
}: {
  className?: string;
  /** The profile's name beside the icon: below lg only the icon ("auto"), never ("icon"), or always ("full"). */
  label?: "auto" | "icon" | "full";
  side?: "top" | "bottom";
  align?: "start" | "center" | "end";
  profiles: Profile[];
  /** The profile whose settings and look match this document's now. */
  current: Profile | null;
  onApply: (id: string) => void;
  onCreate: (name: string) => void;
  onUpdate: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);

  const close = (o: boolean) => {
    setOpen(o);
    if (!o) {
      setName("");
      setRemoving(null);
    }
  };

  return (
    <Popover open={open} onOpenChange={close} side={side} align={align} sideOffset={6}>
      <PopoverTrigger>
        <Button variant="outline" size="sm" aria-label="Profiles" className={cn("min-w-0", className)}>
          <Layers size={14} aria-hidden />
          <span aria-hidden className={cn("min-w-0 max-w-36 truncate", label === "auto" && "max-lg:hidden", label === "icon" && "hidden")}>
            {current?.name ?? "Profiles"}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="dark w-80 p-2 font-sans text-foreground">
        <div className="px-2 pt-1 pb-2">
          <p className="text-sm font-medium">Profiles</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            A profile sets the document settings, theme and maths font. Picking one applies it, and new documents start with it.
          </p>
        </div>

        {profiles.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">No profiles yet. Name the current settings below.</p>
        ) : (
          <ul className="grid gap-0.5">
            {profiles.map((p) =>
              p.id === removing ? (
                <li key={p.id} className="flex items-center gap-1.5 rounded-lg bg-white/[0.05] px-2 py-1.5">
                  <span className="min-w-0 flex-1 truncate text-sm">Delete “{p.name}”?</span>
                  <Button variant="ghost" size="sm" className="text-red-400 hover:text-red-300" onClick={() => { onRemove(p.id); setRemoving(null); cue("close"); }}>
                    Delete
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => { setRemoving(null); cue("close", { emphasis: "subtle" }); }}>
                    Keep
                  </Button>
                </li>
              ) : (
                <li key={p.id} className="group flex cursor-pointer items-center gap-0.5 rounded-lg hover:bg-white/[0.04]">
                  <button
                    type="button"
                    onClick={() => {
                      onApply(p.id);
                      close(false);
                    }}
                    aria-label={`Apply ${p.name}`}
                    aria-current={p.id === current?.id ? "true" : undefined}
                    className="flex min-w-0 flex-1 flex-col items-start rounded-lg px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-focus/60 active:opacity-80 disabled:opacity-50 disabled:pointer-events-none"
                  >
                    <span className="flex w-full items-center gap-1.5 text-sm">
                      <span className="truncate">{p.name}</span>
                      {p.id === current?.id && <Check size={13} aria-hidden className="shrink-0 text-emerald-400" />}
                    </span>
                    <span className="w-full truncate text-xs text-muted-foreground">{profileSummary(p)}</span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Save the current settings into ${p.name}`}
                    title="Save the current settings into this profile"
                    className="shrink-0 opacity-60 [&_svg]:size-3.5 group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => {
                      onUpdate(p.id);
                      cue("success", { emphasis: "subtle" });
                    }}
                  >
                    <Save />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${p.name}`}
                    title="Delete this profile"
                    className="shrink-0 opacity-60 [&_svg]:size-3.5 group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => {
                      setRemoving(p.id);
                      cue("tap", { emphasis: "subtle" });
                    }}
                  >
                    <Trash2 />
                  </Button>
                </li>
              ),
            )}
          </ul>
        )}

        <form
          className="mt-1 grid gap-1.5 border-t border-white/[0.08] p-2 pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            onCreate(name);
            cue("success");
            setName("");
            close(false);
          }}
        >
          <Input aria-label="New profile name" placeholder="New profile" value={name} onChange={setName} />
          <Button type="submit" variant="secondary" size="sm" disabled={!name.trim()} className="justify-self-start">
            Save current settings
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
