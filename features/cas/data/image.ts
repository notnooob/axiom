// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A Data & Statistics page's background image (doc ▸ Insert ▸ Image, then
 * Actions ▸ Select Image to move or size it), as the handheld shows a photo
 * behind a plot: data measured off a picture, say.
 *
 * Positions are fractions of the page, so the image keeps its place at any
 * screen size. The picture is shrunk before it's kept, since it lives in the
 * document (and the Scratchpad's few megabytes).
 *
 * A Graphs or a Geometry page takes one the same way (Actions ▸ Select ▸
 * Image); screen/page-picture.tsx draws it.
 */
import type { CasDocument, DataStatsPage, GeometryPage, GraphsPage } from "../state/document";

export type PageImage = NonNullable<DataStatsPage["image"]>;

/** The longest side an inserted picture is kept at, in pixels. */
const MAX_SIDE = 640;
/** And on a Graphs or a Geometry page: half as sharp again as the handheld's 318-pixel page, where its .tns holds every pixel uncompressed. */
export const PAGE_SIDE = 480;

/**
 * A picture file as a data URL no bigger than maxSide on its long side, and its height over its width.
 * pngOnly: for a Graphs or a Geometry page, whose picture goes in a .tns (tns/picture.ts reads only a PNG there).
 */
export async function shrinkImage(file: File, maxSide = MAX_SIDE, pngOnly = false): Promise<{ src: string; aspect: number }> {
  const url = URL.createObjectURL(file);
  try {
    const c = await drawn(url, maxSide);
    const aspect = c.height / c.width;
    // PNG keeps transparency and sharp diagrams; a photo is far smaller as JPEG.
    const png = c.toDataURL("image/png");
    if (pngOnly) return { src: png, aspect };
    const jpeg = c.toDataURL("image/jpeg", 0.85);
    return { src: png.length <= jpeg.length * 1.5 ? png : jpeg, aspect };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The picture at a URL on a canvas, no bigger than maxSide on its long side. */
async function drawn(url: string, maxSide: number): Promise<HTMLCanvasElement> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("that file isn't a picture the browser can read"));
    el.src = url;
  });
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const g = c.getContext("2d");
  if (!g) throw new Error("the browser couldn't draw it");
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** A document whose pages' pictures are all PNGs, for a .tns: a JPEG or a GIF is drawn again as one. A picture the browser can't draw stays as it is. */
export async function pngPictures(doc: CasDocument): Promise<CasDocument> {
  const pages = await Promise.all(
    doc.pages.map(async (p) => {
      if (!("image" in p) || !p.image || p.xml || p.image.src.startsWith("data:image/png")) return p;
      const src = await drawn(p.image.src, PAGE_SIDE).then((c) => c.toDataURL("image/png"), () => null);
      return src ? { ...p, image: { ...p.image, src } } as typeof p : p;
    }),
  );
  return pages.every((p, i) => p === doc.pages[i]) ? doc : { ...doc, pages };
}

/** A Data & Statistics page's picture as fractions of the whole page. One from before was measured on the plot, whose axes take about this much of the handheld's 318 by 212. */
export function onPage(p: DataStatsPage): PageImage | undefined {
  const im = p.image;
  if (!im || im.page) return im;
  const [left, foot] = [(p.y ? 53 : 20) / 318, (p.x ? 42 : 20) / 212];
  return { ...im, x: left + im.x * (1 - left), y: im.y * (1 - foot), w: im.w * (1 - left), page: true };
}

/** A new picture's place: centred, half the page across (less when it's tall). */
export function placeImage(aspect: number, pageAspect: number): Omit<PageImage, "src"> {
  // pageAspect: the page's height over its width; keep the picture within 80% of the height.
  const w = Math.min(0.5, (0.8 * pageAspect) / aspect);
  const h = (w * aspect) / pageAspect;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, aspect };
}

const STEP = 0.02;
const GROW = 1.1;

/** Select Image's keys: the arrows move it, + and − size it, Del takes it off the page, Esc or Enter let it go. */
export function imageKey<P extends DataStatsPage | GraphsPage | GeometryPage>(p: P, key: { k: string; c?: string }): P | null {
  const im = p.image;
  if (!im) return { ...p, imageSel: undefined };
  const move = (dx: number, dy: number) => ({ ...p, image: { ...im, x: clamp(im.x + dx, -im.w + 0.05, 0.95), y: clamp(im.y + dy, -0.9, 0.95) } });
  // Sized from its top left corner, which stays put.
  const size = (k: number) => {
    const w = clamp(im.w * k, 0.05, 3);
    return { ...p, image: { ...im, w, ...("h" in im ? { h: (im.h * w) / im.w } : {}) } };
  };
  switch (key.k) {
    case "left":
      return move(-STEP, 0);
    case "right":
      return move(STEP, 0);
    case "up":
      return move(0, -STEP);
    case "down":
      return move(0, STEP);
    case "char":
      if (key.c === "+" || key.c === "=") return size(GROW);
      if (key.c === "-" || key.c === "−") return size(1 / GROW);
      return null;
    case "delete":
    case "backspace":
      return { ...p, image: undefined, imageSel: undefined };
    case "esc":
    case "enter":
      return { ...p, imageSel: undefined };
    default:
      return null;
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
