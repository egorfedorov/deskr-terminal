/**
 * Technical-analysis series functions. Pure and allocation-light.
 * Conventions: one value per bar, NaN until the indicator is warm, no lookahead.
 */
import type { Bar } from "./types";
export type S = number[];
export function sma(x: S, n: number): S { const o = new Array(x.length).fill(NaN); let s = 0; for (let i = 0; i < x.length; i++) { s += x[i]; if (i >= n) s -= x[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }
export function ema(x: S, n: number): S { const o = new Array(x.length).fill(NaN); const a = 2 / (n + 1); let p = NaN, seed = 0; for (let i = 0; i < x.length; i++) { if (i < n) { seed += x[i]; if (i === n - 1) { p = seed / n; o[i] = p; } continue; } p = x[i] * a + p * (1 - a); o[i] = p; } return o; }
export function rma(x: S, n: number): S { const o = new Array(x.length).fill(NaN); let p = NaN, seed = 0; for (let i = 0; i < x.length; i++) { if (i < n) { seed += x[i]; if (i === n - 1) { p = seed / n; o[i] = p; } continue; } p = (p * (n - 1) + x[i]) / n; o[i] = p; } return o; }
export function stdev(x: S, n: number): S { const m = sma(x, n); return x.map((_, i) => { if (i < n - 1) return NaN; let v = 0; for (let j = i - n + 1; j <= i; j++) v += (x[j] - m[i]) ** 2; return Math.sqrt(v / n); }); }
export function bb(x: S, n = 20, k = 2) { const m = sma(x, n), sd = stdev(x, n); return { mid: m, up: m.map((v, i) => v + k * sd[i]), lo: m.map((v, i) => v - k * sd[i]) }; }
export function rsi(x: S, n = 14): S { const up = x.map((v, i) => (i ? Math.max(0, v - x[i - 1]) : 0)), dn = x.map((v, i) => (i ? Math.max(0, x[i - 1] - v) : 0)); const u = rma(up, n), d = rma(dn, n); return u.map((v, i) => (i < n ? NaN : d[i] === 0 ? 100 : 100 - 100 / (1 + v / d[i]))); }
export function atr(h: S, l: S, c: S, n = 14): S { const tr = h.map((v, i) => (i ? Math.max(v - l[i], Math.abs(v - c[i - 1]), Math.abs(l[i] - c[i - 1])) : v - l[i])); return rma(tr, n); }
/** EMA that starts after the series' leading NaNs (for chaining, e.g. MACD signal). */
export function emaN(x: S, n: number): S { const s = x.findIndex((v) => Number.isFinite(v)); if (s < 0) return x.map(() => NaN); const e = ema(x.slice(s), n); return [...new Array(s).fill(NaN), ...e]; }
/** MACD(fast, slow, signal): line = EMA(fast) − EMA(slow); signal = EMA(line); hist = line − signal. */
export function macd(x: S, fast = 12, slow = 26, sig = 9) { const f = ema(x, fast), s = ema(x, slow); const line = f.map((v, i) => v - s[i]); const signal = emaN(line, sig); return { line, signal, hist: line.map((v, i) => v - signal[i]) }; }
/** Stochastic %K (smoothed) and %D. */
export function stoch(h: S, l: S, c: S, n = 14, k = 3, d = 3) { const raw = c.map((v, i) => { if (i < n - 1) return NaN; let hi = -Infinity, lo = Infinity; for (let j = i - n + 1; j <= i; j++) { hi = Math.max(hi, h[j]); lo = Math.min(lo, l[j]); } return hi > lo ? ((v - lo) / (hi - lo)) * 100 : 50; }); const K = smaN(raw, k); return { k: K, d: smaN(K, d) }; }
export function smaN(x: S, n: number): S { const s = x.findIndex((v) => Number.isFinite(v)); if (s < 0) return x.map(() => NaN); return [...new Array(s).fill(NaN), ...sma(x.slice(s), n)]; }
/** On-balance volume. */
export function obv(c: S, v: S): S { let a = 0; return c.map((x, i) => { if (i) a += x > c[i - 1] ? v[i] : x < c[i - 1] ? -v[i] : 0; return a; }); }
/** Session VWAP that resets every `resetSec` seconds (default: each UTC day). Typical price × volume. */
export function vwap(t: S, h: S, l: S, c: S, v: S, resetSec = 86400): S { const o: S = []; let pv = 0, vv = 0, day = -1; for (let i = 0; i < t.length; i++) { const d = Math.floor(t[i] / resetSec); if (d !== day) { day = d; pv = 0; vv = 0; } pv += ((h[i] + l[i] + c[i]) / 3) * v[i]; vv += v[i]; o.push(vv > 0 ? pv / vv : NaN); } return o; }
/** Heikin Ashi bars. */
export function heikinAshi(b: readonly Bar[]): Bar[] {
  const out: Bar[] = []; let po = 0, pc = 0;
  for (let i = 0; i < b.length; i++) { const { t, o, h, l, c, v } = b[i]; const hc = (o + h + l + c) / 4; const ho = i ? (po + pc) / 2 : (o + c) / 2; out.push({ t, o: ho, h: Math.max(h, ho, hc), l: Math.min(l, ho, hc), c: hc, v }); po = ho; pc = hc; }
  return out;
}
/** Volume profile over bars i0..i1: each bar's volume spread over its high–low range, split into up / down bars. */
export function volumeProfile(b: readonly Bar[], i0: number, i1: number, rows = 32): { lo: number; step: number; up: S; down: S; poc: number } | null {
  let lo = Infinity, hi = -Infinity; for (let i = i0; i <= i1; i++) { lo = Math.min(lo, b[i].l); hi = Math.max(hi, b[i].h); }
  if (!(hi > lo)) return null; const step = (hi - lo) / rows; const up = new Array(rows).fill(0), down = new Array(rows).fill(0);
  for (let i = i0; i <= i1; i++) { const k = b[i]; const a = Math.max(0, Math.floor((k.l - lo) / step)), z = Math.min(rows - 1, Math.floor((k.h - lo) / step)); const share = k.v / (z - a + 1); const arr = k.c >= k.o ? up : down; for (let r = a; r <= z; r++) arr[r] += share; }
  let pi = 0; for (let r = 0; r < rows; r++) if (up[r] + down[r] > up[pi] + down[pi]) pi = r;
  return { lo, step, up, down, poc: lo + (pi + 0.5) * step };
}
/* ---------------- wider set (same rules: one value per bar, NaN until warm, no lookahead) ---------------- */
const NA = NaN;
const fin = (v: number) => Number.isFinite(v);
/** Linearly weighted moving average. */
export function wma(x: S, n: number): S { const o = new Array(x.length).fill(NA); const den = (n * (n + 1)) / 2; for (let i = n - 1; i < x.length; i++) { let s = 0; for (let j = 0; j < n; j++) s += x[i - j] * (n - j); o[i] = s / den; } return o; }
/** Rolling max / min over the last n bars (including this one). */
export function highest(x: S, n: number): S { return x.map((_, i) => { if (i < n - 1) return NA; let m = -Infinity; for (let j = i - n + 1; j <= i; j++) m = Math.max(m, x[j]); return m; }); }
export function lowest(x: S, n: number): S { return x.map((_, i) => { if (i < n - 1) return NA; let m = Infinity; for (let j = i - n + 1; j <= i; j++) m = Math.min(m, x[j]); return m; }); }
/** True range (first bar: high − low). */
export function trueRange(h: S, l: S, c: S): S { return h.map((v, i) => (i ? Math.max(v - l[i], Math.abs(v - c[i - 1]), Math.abs(l[i] - c[i - 1])) : v - l[i])); }
/** Supertrend(ATR length, multiplier): the trailing band and its direction (1 up, −1 down). */
export function supertrend(h: S, l: S, c: S, n = 10, mult = 3): { line: S; dir: S } {
  const a = atr(h, l, c, n); const line = new Array(c.length).fill(NA), dir = new Array(c.length).fill(NA); let up = NA, dn = NA, d = 1;
  for (let i = 0; i < c.length; i++) {
    if (!fin(a[i])) continue; const m = (h[i] + l[i]) / 2; const bu = m - mult * a[i], bd = m + mult * a[i];
    if (!fin(up)) { up = bu; dn = bd; d = c[i] >= m ? 1 : -1; }
    else { up = c[i - 1] > up ? Math.max(bu, up) : bu; dn = c[i - 1] < dn ? Math.min(bd, dn) : bd; if (d === -1 && c[i] > dn) d = 1; else if (d === 1 && c[i] < up) d = -1; }
    dir[i] = d; line[i] = d === 1 ? up : dn;
  }
  return { line, dir };
}
/** Ichimoku: conversion, base, leading spans A/B (unshifted: plot them `disp − 1` bars ahead) and the lagging close. */
export function ichimoku(h: S, l: S, c: S, conv = 9, base = 26, spanB = 52, disp = 26) {
  const mid = (n: number) => { const hi = highest(h, n), lo = lowest(l, n); return hi.map((v, i) => (v + lo[i]) / 2); };
  const cv = mid(conv), bs = mid(base), b = mid(spanB); const a = cv.map((v, i) => (v + bs[i]) / 2);
  const lag = c.map((_, i) => (i + disp - 1 < c.length ? c[i + disp - 1] : NA)); // drawn disp−1 bars back: known only up to now − (disp−1)
  return { conv: cv, base: bs, a, b, lag, shift: disp - 1 };
}
/** Keltner channel: EMA(n) ± mult × ATR(atrN). */
export function keltner(h: S, l: S, c: S, n = 20, mult = 2, atrN = 10) { const m = ema(c, n), a = atr(h, l, c, atrN); return { mid: m, up: m.map((v, i) => v + mult * a[i]), lo: m.map((v, i) => v - mult * a[i]) }; }
/** Donchian channel: highest high / lowest low of n bars and their middle. */
export function donchian(h: S, l: S, n = 20) { const up = highest(h, n), lo = lowest(l, n); return { up, lo, mid: up.map((v, i) => (v + lo[i]) / 2) }; }
/** Wilder DMI: +DI, −DI and ADX. */
export function dmi(h: S, l: S, c: S, n = 14, adxN = 14) {
  const pdm = h.map((v, i) => { if (!i) return 0; const u = v - h[i - 1], d = l[i - 1] - l[i]; return u > d && u > 0 ? u : 0; });
  const mdm = h.map((v, i) => { if (!i) return 0; const u = v - h[i - 1], d = l[i - 1] - l[i]; return d > u && d > 0 ? d : 0; });
  const tr = rma(trueRange(h, l, c), n), p = rma(pdm, n), m = rma(mdm, n);
  const plus = p.map((v, i) => (tr[i] ? (100 * v) / tr[i] : NA)), minus = m.map((v, i) => (tr[i] ? (100 * v) / tr[i] : NA));
  const dx = plus.map((v, i) => (fin(v) && fin(minus[i]) && v + minus[i] > 0 ? (100 * Math.abs(v - minus[i])) / (v + minus[i]) : fin(v) ? 0 : NA));
  return { plus, minus, adx: rmaN(dx, adxN) };
}
/** RMA that starts after leading NaNs. */
export function rmaN(x: S, n: number): S { const s = x.findIndex(fin); if (s < 0) return x.map(() => NA); return [...new Array(s).fill(NA), ...rma(x.slice(s), n)]; }
/** Stochastic RSI: stochastic of RSI, %K and %D. */
export function stochRsi(c: S, rsiN = 14, stN = 14, k = 3, d = 3) {
  const r = rsi(c, rsiN); const raw = r.map((v, i) => { if (!fin(v) || i < rsiN + stN - 1) return NA; let hi = -Infinity, lo = Infinity; for (let j = i - stN + 1; j <= i; j++) { hi = Math.max(hi, r[j]); lo = Math.min(lo, r[j]); } return hi > lo ? ((v - lo) / (hi - lo)) * 100 : 50; });
  const K = smaN(raw, k); return { k: K, d: smaN(K, d) };
}
/** Money flow index (typical price × volume). */
export function mfi(h: S, l: S, c: S, v: S, n = 14): S {
  const tp = h.map((x, i) => (x + l[i] + c[i]) / 3); const o = new Array(c.length).fill(NA);
  for (let i = n; i < c.length; i++) { let pos = 0, neg = 0; for (let j = i - n + 1; j <= i; j++) { const f = tp[j] * v[j]; if (tp[j] > tp[j - 1]) pos += f; else if (tp[j] < tp[j - 1]) neg += f; } o[i] = neg === 0 ? 100 : 100 - 100 / (1 + pos / neg); }
  return o;
}
/** Williams %R (−100…0). */
export function willr(h: S, l: S, c: S, n = 14): S { const hi = highest(h, n), lo = lowest(l, n); return c.map((v, i) => (fin(hi[i]) ? (hi[i] > lo[i] ? ((hi[i] - v) / (hi[i] - lo[i])) * -100 : -50) : NA)); }
/** Commodity channel index. */
export function cci(h: S, l: S, c: S, n = 20): S { const tp = h.map((x, i) => (x + l[i] + c[i]) / 3); const m = sma(tp, n); return tp.map((x, i) => { if (!fin(m[i])) return NA; let md = 0; for (let j = i - n + 1; j <= i; j++) md += Math.abs(tp[j] - m[i]); md /= n; return md ? (x - m[i]) / (0.015 * md) : 0; }); }
/** VWAP from the first bar at or after t0, with ±k standard-deviation bands (volume weighted). */
