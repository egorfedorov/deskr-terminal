import { test } from "node:test";
import assert from "node:assert/strict";
import * as ta from "../src/ta";
import { demoBars } from "../src/feeds/static";
import { listIndicators, toSeries, getIndicator } from "../src/indicators";

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test("sma / ema warm-up and values", () => {
  const x = [1, 2, 3, 4, 5];
  const s = ta.sma(x, 3); assert.ok(Number.isNaN(s[1])); close(s[2], 2); close(s[4], 4);
  const e = ta.ema(x, 3); close(e[2], 2); close(e[3], 3); close(e[4], 4);
});
test("rsi is 100 on a straight rise and within 0..100", () => {
  const up = Array.from({ length: 30 }, (_, i) => i + 1); assert.equal(ta.rsi(up, 14)[29], 100);
  const b = demoBars(300); const r = ta.rsi(b.map((k) => k.c), 14).filter(Number.isFinite); assert.ok(r.every((v) => v >= 0 && v <= 100));
});
test("bollinger bands bracket the mean", () => {
  const c = demoBars(100).map((b) => b.c); const bb = ta.bb(c, 20, 2);
  for (let i = 19; i < c.length; i++) assert.ok(bb.lo[i] <= bb.mid[i] && bb.mid[i] <= bb.up[i]);
});
test("macd hist = line − signal", () => {
  const c = demoBars(200).map((b) => b.c); const m = ta.macd(c);
  for (let i = 50; i < c.length; i++) close(m.hist[i], m.line[i] - m.signal[i]);
});
test("heikin ashi keeps highs above opens/closes", () => {
  for (const k of ta.heikinAshi(demoBars(100))) assert.ok(k.h >= Math.max(k.o, k.c) && k.l <= Math.min(k.o, k.c));
});
test("volume profile conserves volume", () => {
  const b = demoBars(50); const vp = ta.volumeProfile(b, 0, 49, 20)!; const tot = vp.up.reduce((a, x) => a + x, 0) + vp.down.reduce((a, x) => a + x, 0);
  close(tot, b.reduce((a, k) => a + k.v, 0), 1e-6);
});
test("vwap resets every UTC day", () => {
  const b = demoBars(72, { intervalSec: 3600 }); const s = toSeries(b); const v = ta.vwap(s.t, s.h, s.l, s.c, s.v);
  close(v[24], (b[24].h + b[24].l + b[24].c) / 3);
});
test("every built-in indicator runs, has no lookahead and the right length", () => {
  const b = demoBars(300); const s = toSeries(b); const sCut = toSeries(b.slice(0, 200));
  assert.ok(listIndicators().length >= 20);
  for (const d of listIndicators()) {
    const out = d.calc(s, d.params), cut = d.calc(sCut, d.params);
    const lines = [...(out.lines ?? []), ...(out.pane?.lines ?? [])]; const lc = [...(cut.lines ?? []), ...(cut.pane?.lines ?? [])];
    assert.ok(lines.length > 0, d.id);
    lines.forEach((l, k) => { assert.equal(l.values.length, 300, d.id); for (let i = 0; i < 200; i++) { const a = l.values[i], c = lc[k].values[i]; if (Number.isFinite(a) || Number.isFinite(c)) close(a, c, 1e-6); } });
  }
});
test("getIndicator returns registered defs", () => { assert.equal(getIndicator("rsi")?.place, "pane"); assert.equal(getIndicator("nope"), undefined); });
