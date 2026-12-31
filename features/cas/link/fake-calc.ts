// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A simulated CX II for tests (link.test.ts, and driving the app in a
 * browser without a calculator): the device's side of NNSE and NavNet,
 * written from the same reading of libnspire, with an in-memory file system.
 * It shows the two sides agree; only a real handheld can confirm the
 * calculator's. Not part of the app's bundle.
 */
import type { Pipe } from "./transport";
import { Addr, Build, decodeNavNet, decodeNnse, encodeNavNet, encodeNnse, NNSE_MAX, Scan, splitNnse, Svc, type NavNet } from "./wire";

const HOST = 0x6400;
const DEV = 0x6401;

/** A screen of one colour, run-length encoded as the handheld sends it (screenshot.ts reads it). A run's unit is always two pixels. */
export function solidScreen(width: number, height: number, bpp: number, pixel: number): Uint8Array {
  const unit: number[] = [];
  for (let i = 0; i < 2; i++) {
    if (bpp === 16) unit.push(pixel & 0xff, (pixel >> 8) & 0xff);
    else if (bpp === 8) unit.push(pixel & 0xff);
    else unit.push((pixel & 0xf) * 0x11);
  }
  const units = (width * height) / 2;
  const out: number[] = [];
  // A run is at most 128 units, and its length byte counts one fewer.
  for (let left = units; left > 0; left -= 128) out.push(Math.min(128, left) - 1, ...unit);
  return Uint8Array.from(out);
}

/** A CX II on the other end of a pipe. */
export class FakeCalc {
  files = new Map<string, Uint8Array>([["/Examples/Welcome.tns", Uint8Array.from({ length: 3000 }, (_, i) => i % 251)]]);
  dirs = new Set(["/", "/Examples"]);
  /** Its clock, in seconds: the date a file gets when it's written (one never written has the first). */
  now = 1_700_000_000;
  dates = new Map<string, number>();
  private out: Uint8Array[] = [];
  private readers: ((b: Uint8Array) => void)[] = [];
  private seq = 0;
  /** What the conversation with the current service is doing. */
  private conv: { kind: "write"; path: string; size: number; got: number[] } | { kind: "read"; data: Uint8Array } | { kind: "list"; items: [string, number, boolean, number?][] } | null = null;
  /** Lose the host's next stream messages, to see it try again. */
  dropAck = 0;
  /** The number of the host message it will take next (null until the first): it ignores any other, as the real one does. */
  expected: number | null = null;
  sawRetry = false;
  /** Its screen, as the encoded bytes the screenshot service sends. */
  screen: { width: number; height: number; bpp: number; encoded: Uint8Array } = {
    width: 320,
    height: 240,
    bpp: 16,
    encoded: solidScreen(320, 240, 16, 0),
  };
  /** Just plugged in, its handshake not offered yet: it acknowledges everything and answers nothing. */
  private early = false;

  pipe: Pipe = {
    read: () => (this.out.length ? Promise.resolve(this.out.shift()!) : new Promise((r) => this.readers.push(r))),
    write: async (b) => this.receive(b),
  };

  /**
   * resume: a calculator still in an earlier host's session, waiting for that message number; it offers no handshake.
   * late: one just plugged in that offers its handshake only after this many ms, as a real CX II does (every 15 s).
   */
  constructor(opts: { resume?: number; late?: number } = {}) {
    if (opts.resume !== undefined) {
      this.expected = opts.resume;
      return;
    }
    if (opts.late) {
      this.early = true;
      setTimeout(() => this.handshake(), opts.late);
      return;
    }
    this.handshake();
  }

  /** An address request, then the time; after it, the first number the host sends is the one it counts from. */
  private handshake() {
    this.early = false;
    this.expected = null;
    this.sendNnse(Svc.AddrReq, Uint8Array.from([0, ...new Array(64).fill(0x41)]));
    this.sendNnse(Svc.Time, Uint8Array.of(0));
  }

  private push(b: Uint8Array) {
    // Big messages arrive in two transfers, to check they're put back together.
    // A real CX II sends a full-size message (1472 bytes) with one byte more in its transfer.
    if (b.length === NNSE_MAX - 12) b = Uint8Array.of(...b, 0);
    const parts = b.length > 100 ? [b.subarray(0, 37), b.subarray(37)] : [b];
    for (const p of parts) {
      const r = this.readers.shift();
      if (r) r(p);
      else this.out.push(p);
    }
  }

  private sendNnse(service: number, data: Uint8Array) {
    this.push(encodeNnse({ service, src: Addr.Calc, dest: Addr.Me, reqAck: 1, seqno: this.seq++, data }));
  }

  private reply(to: NavNet, data: Uint8Array) {
    this.sendNnse(Svc.Stream, encodeNavNet({ srcAddr: DEV, dstAddr: HOST, srcSid: to.dstSid, dstSid: to.srcSid, ack: 0, seq: 0, data }));
  }

  private receive(b: Uint8Array) {
    for (const raw of splitNnse(b).messages) {
      const m = decodeNnse(raw);
      if (!m) throw new Error("The host sent a damaged NNSE message");
      if (m.service & Svc.Ack) continue;
      if (m.reqAck === 0x09) this.sawRetry = true;
      if (m.service === Svc.Stream && this.dropAck) {
        this.dropAck--;
        continue;
      }
      if (this.early) {
        if (m.service === Svc.Stream) this.push(encodeNnse({ service: Svc.Stream | Svc.Ack, src: Addr.Calc, dest: Addr.Me, reqAck: 0, seqno: m.seqno, data: new Uint8Array(0) }));
        continue;
      }
      // Only the next number counts; anything else is ignored without a word.
      if (this.expected !== null && m.seqno !== this.expected) continue;
      this.expected = (m.seqno + 1) & 0xffff;
      if (m.service !== Svc.Stream) continue;
      this.push(encodeNnse({ service: Svc.Stream | Svc.Ack, src: Addr.Calc, dest: Addr.Me, reqAck: 0, seqno: m.seqno, data: new Uint8Array(0) }));
      const p = decodeNavNet(m.data);
      if (!p) throw new Error("The host sent a damaged NavNet packet");
      this.navnet(p);
    }
  }

  private navnet(p: NavNet) {
    const d = p.data;
    if (p.srcSid === 0x40de || (p.dstSid === 0x4003 && d[0] === 0x64)) {
      this.conv = null;
      return;
    }
    const s = new Scan(d);
    if (p.dstSid === 0x4024) {
      if (d[0] !== 0x00) return;
      const { width, height, bpp, encoded } = this.screen;
      const head = new Build().u8(0x01).u32(encoded.length).u16(0).u16(0).u16(width).u16(height).u8(bpp).u8(0).bytes();
      this.reply(p, head);
      for (let at = 0; at < encoded.length; at += 1439) this.reply(p, Uint8Array.from([0x02, ...encoded.subarray(at, at + 1439)]));
      return;
    }
    if (p.dstSid === 0x4020) {
      if (d[0] === 1) {
        const info = new Uint8Array(1 + 108);
        info[0] = 1;
        const v = new DataView(info.buffer);
        v.setBigUint64(1, 50_000_000n);
        v.setBigUint64(9, 100_000_000n);
        v.setBigUint64(17, 20_000_000n);
        v.setBigUint64(25, 64_000_000n);
        info[33] = 0x7f;
        info.set([6, 20, 0x01, 0x2c], 37);
        v.setUint16(1 + 58, 320);
        v.setUint16(1 + 60, 240);
        // libnspire's nspire_type: 8 is a CX II CAS.
        info[1 + 64] = 8;
        return this.reply(p, info);
      }
      if (d[0] === 2) return this.reply(p, new Build().u8(2).str("TI-Nspire CX II CAS").bytes());
      return this.reply(p, new Build().u8(3).str("tns").str("tco2").bytes());
    }
    const ok = () => this.reply(p, Uint8Array.of(0xff, 0x00));
    const no = () => this.reply(p, Uint8Array.of(0x0a, 0x00));
    const conv = this.conv;
    if (conv?.kind === "write" && d[0] === 0x05) {
      conv.got.push(...d.subarray(1));
      if (conv.got.length >= conv.size) {
        this.files.set(conv.path, Uint8Array.from(conv.got));
        this.dates.set(conv.path, this.now);
        ok();
      }
      return;
    }
    if (conv?.kind === "read") {
      if (d[0] === 0x04) for (let at = 0; at < conv.data.length; at += 1439) this.reply(p, Uint8Array.from([0x05, ...conv.data.subarray(at, at + 1439)]));
      return;
    }
    if (d[0] === 0x0d) {
      const path = s.skip(1).name();
      if (!this.dirs.has(path)) return this.reply(p, Uint8Array.of(0x0d, 0x0a));
      const under = (q: string) => q.startsWith(`${path === "/" ? "" : path}/`) && !q.slice(path === "/" ? 1 : path.length + 1).includes("/");
      this.conv = {
        kind: "list",
        items: [
          [".", 0, true],
          ...[...this.dirs].filter((q) => q !== "/" && under(q)).map((q) => [q.slice(q.lastIndexOf("/") + 1), 0, true] as [string, number, boolean]),
          ...[...this.files].filter(([q]) => under(q)).map(([q, b]) => [q.slice(q.lastIndexOf("/") + 1), b.length, false, this.dates.get(q)] as [string, number, boolean, number?]),
        ],
      };
      return this.reply(p, Uint8Array.of(0x0d, 0x00));
    }
    if (d[0] === 0x0e && conv?.kind === "list") {
      const next = conv.items.shift();
      if (!next) return this.reply(p, Uint8Array.of(0xff, 0x00));
      return this.reply(p, new Build().u16(0x0e10).u8(0).name(next[0]).u32(next[1]).u32(next[3] ?? 1_700_000_000).u8(next[2] ? 1 : 0).zero().bytes());
    }
    if (d[0] === 0x0f) return ok();
    const op = s.u16();
    if (op === 0x0301) {
      const path = s.name();
      this.conv = { kind: "write", path, size: s.u32(), got: [] };
      return this.reply(p, Uint8Array.of(0x04));
    }
    if (op === 0x0701) {
      const data = this.files.get(s.name());
      if (!data) return no();
      this.conv = { kind: "read", data };
      return this.reply(p, new Build().u16(0x0301).zero().zero().zero().zero().zero().zero().zero().zero().zero().u32(data.length).bytes());
    }
    if (op === 0xff00) return;
    const path = s.name();
    if (op === 0x0901) return this.files.delete(path) ? ok() : no();
    if (op === 0x2101) {
      const to = s.name();
      const f = this.files.get(path);
      if (this.files.has(to) || this.dirs.has(to)) return no();
      if (this.dirs.has(path)) {
        // A folder goes with everything in it.
        const inside = <V>(m: Map<string, V>) => [...m].forEach(([k, v]) => k.startsWith(`${path}/`) && (m.delete(k), m.set(to + k.slice(path.length), v)));
        inside(this.files);
        inside(this.dates);
        [...this.dirs].forEach((d) => (d === path || d.startsWith(`${path}/`)) && (this.dirs.delete(d), this.dirs.add(to + d.slice(path.length))));
        return ok();
      }
      if (!f) return no();
      this.files.delete(path);
      this.files.set(to, f);
      this.dates.set(to, this.dates.get(path) ?? this.now);
      return ok();
    }
    if (op === 0x0c01) {
      const to = s.name();
      const f = this.files.get(path);
      if (!f || this.files.has(to)) return no();
      this.files.set(to, f);
      this.dates.set(to, this.now);
      return ok();
    }
    if (op === 0x0a03) return this.dirs.has(path) ? no() : (this.dirs.add(path), ok());
    if (op === 0x0b03) {
      if ([...this.files.keys(), ...this.dirs].some((k) => k.startsWith(`${path}/`))) return no(); // Only an empty one.
      return this.dirs.delete(path) ? ok() : no();
    }
    no();
  }
}
