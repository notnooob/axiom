// SPDX-License-Identifier: GPL-3.0-or-later
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Embed, Pictures } from "./changelog-embeds";

describe(":::board", () => {
  it("links to the post it names", () => {
    const html = renderToStaticMarkup(<Embed type="board" arg="6" />);
    expect(html).toContain('href="https://feedback.useaxiom.app/posts/6"');
    expect(html).toContain("Asked for on the board");
  });

  it("draws nothing for a line that names no post", () => {
    expect(renderToStaticMarkup(<Embed type="board" arg="soon" />)).toBe("");
  });
});

describe("pictures", () => {
  const pics = (n: number) => Array.from({ length: n }, (_, i) => ({ src: `p${i}.png`, alt: `Picture ${i}`, caption: `Caption ${i}` }));

  it("draws a figure with its caption under it", () => {
    const html = renderToStaticMarkup(<Pictures id="f" items={pics(1)} variant="figure" />);
    expect(html).toContain('alt="Picture 0"');
    expect(html).toContain("<figcaption");
    expect(html).toContain("Caption 0");
  });

  it("draws every picture of a gallery", () => {
    const html = renderToStaticMarkup(<Pictures id="g" items={pics(3)} variant="gallery" />);
    expect(html.match(/<img /g)).toHaveLength(3);
  });

  it("draws a card's first picture and at most five more under it", () => {
    const html = renderToStaticMarkup(<Pictures id="m" items={pics(8)} variant="media" />);
    expect(html.match(/<img /g)).toHaveLength(6);
    expect(renderToStaticMarkup(<Pictures id="e" items={[]} variant="media" />)).toBe("");
  });
});
