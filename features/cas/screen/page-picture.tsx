// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A picture behind a Graphs or a Geometry page (from a .tns, or doc ▸ Insert ▸
 * Image), in its box on the page with the screen's colour round it. While
 * Select ▸ Image has it, it's framed and a drag moves it, as on the handheld
 * (checked on a real CX II CAS); a click off it lets it go. data/image.ts has the keys.
 */
import { useRef } from "react";
import { cn } from "@/shared/lib/utils";
import type { PagePicture as Picture } from "../state/document";

const place = (p: Picture) => ({ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.w * 100}%`, height: `${p.h * 100}%` });

export function PagePicture({ image }: { image: Picture }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden bg-casScreen">
      <img alt="" src={image.src} draggable={false} className="absolute max-w-none" style={place(image)} />
    </div>
  );
}

/** Over the page while the picture is selected: its frame, and what a drag does. top: the class for where the page's own area starts. onMove: undefined lets it go. */
export function PictureFrame({ image, top, onMove }: { image: Picture; top: string; onMove: (to: { x: number; y: number } | undefined) => void }) {
  const from = useRef<{ x: number; y: number; w: number; h: number; image: Picture } | null>(null);
  return (
    <div
      className={cn("absolute inset-x-0 bottom-0 z-10 touch-none overflow-hidden", top)}
      onPointerDown={(e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        const [x, y] = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
        if (x < image.x || y < image.y || x > image.x + image.w || y > image.y + image.h) return onMove(undefined);
        from.current = { x: e.clientX, y: e.clientY, w: r.width, h: r.height, image };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const f = from.current;
        if (f) onMove({ x: f.image.x + (e.clientX - f.x) / f.w, y: f.image.y + (e.clientY - f.y) / f.h });
      }}
      onPointerUp={() => (from.current = null)}
      onPointerCancel={() => (from.current = null)}
    >
      <div aria-hidden className="absolute cursor-move border-[0.6cqw] border-casSelect" style={place(image)} />
    </div>
  );
}
