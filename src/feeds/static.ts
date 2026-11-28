import type { Bar, DataFeed } from "../types";

/** A feed over bars you already have (from your own API, a file, a test). Supports paging to the left. */
export function staticFeed(bars: readonly Bar[]): DataFeed {
  const all = [...bars].sort((a, b) => a.t - b.t);
  return {
    async load(req) {
      const end = req.before ? all.findIndex((b) => b.t >= req.before!) : all.length;
      const e = end < 0 ? all.length : end;
      return all.slice(Math.max(0, e - req.limit), e);
    },
  };
}

/** Deterministic random-walk bars for demos and tests (seeded, no network). */
export function demoBars(n = 300, opts: { seed?: number; start?: number; intervalSec?: number; price?: number } = {}): Bar[] {
  let s = opts.seed ?? 42; const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const sec = opts.intervalSec ?? 3600; const t0 = opts.start ?? Math.floor(Date.UTC(2026, 0, 1) / 1000);
  let p = opts.price ?? 100; const out: Bar[] = [];
  for (let i = 0; i < n; i++) {
    const o = p; const drift = Math.sin(i / 37) * 0.002; const c = o * (1 + drift + (rnd() - 0.5) * 0.02);
    const h = Math.max(o, c) * (1 + rnd() * 0.008), l = Math.min(o, c) * (1 - rnd() * 0.008);
    out.push({ t: t0 + i * sec, o: +o.toFixed(4), h: +h.toFixed(4), l: +l.toFixed(4), c: +c.toFixed(4), v: Math.round(500 + rnd() * 1500) }); p = c;
  }
  return out;
}
