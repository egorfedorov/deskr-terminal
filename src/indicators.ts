/**
 * Built-in indicators. Each one turns bars into chart outputs: lines on the price pane, a filled channel,
 * or a lower pane. Add your own with `registerIndicator`.
 */
import * as ta from "./ta";
import type { Bar } from "./types";

export interface Series { t: number[]; o: number[]; h: number[]; l: number[]; c: number[]; v: number[] }
export interface OutLine { label: string; color: string; values: number[]; width?: number; dash?: number[] }
export interface OutPane { lines: OutLine[]; hist?: number[]; /** Colour each histogram bar as up (true) / down (false); default: by sign. */ histUp?: boolean[]; guides?: number[]; min?: number; max?: number; format?: "num" | "int" | "compact" }
export interface IndicatorOutput {
  /** Lines drawn on the price pane. */
  lines?: OutLine[];
  /** Area between two lines (e.g. Bollinger), filled with `color`. */
  fill?: { a: number[]; b: number[]; color: string };
  /** A lower pane. */
  pane?: OutPane;
}
export interface IndicatorDef {
  id: string;
  name: string;
  /** Where it draws. */
  place: "price" | "pane";
  /** Default parameters. */
  params: Record<string, number>;
  calc(s: Series, p: Record<string, number>): IndicatorOutput;
}
/** What you pass to the chart: `{ id: "ema", params: { length: 50 } }` or just `"ema"`. */
export type IndicatorSpec = string | { id: string; params?: Record<string, number>; color?: string; key?: string };

export const PALETTE = ["#6aa8ff", "#e9b44c", "#b48cff", "#3ccf91", "#f0566a", "#ecedee"];
const P = PALETTE;

export function toSeries(b: readonly Bar[]): Series {
  const n = b.length, s: Series = { t: new Array(n), o: new Array(n), h: new Array(n), l: new Array(n), c: new Array(n), v: new Array(n) };
  for (let i = 0; i < n; i++) { const k = b[i]; s.t[i] = k.t; s.o[i] = k.o; s.h[i] = k.h; s.l[i] = k.l; s.c[i] = k.c; s.v[i] = k.v; }
  return s;
}

const REG = new Map<string, IndicatorDef>();
export function registerIndicator(def: IndicatorDef): void { REG.set(def.id, def); }
export function getIndicator(id: string): IndicatorDef | undefined { return REG.get(id); }
export function listIndicators(): IndicatorDef[] { return [...REG.values()]; }

const fill = (c: string) => c + "14"; // ~8% alpha on a #rrggbb colour

const BUILTIN: IndicatorDef[] = [
  { id: "sma", name: "SMA", place: "price", params: { length: 20 }, calc: (s, p) => ({ lines: [{ label: `SMA ${p.length}`, color: P[1], values: ta.sma(s.c, p.length) }] }) },
  { id: "ema", name: "EMA", place: "price", params: { length: 21 }, calc: (s, p) => ({ lines: [{ label: `EMA ${p.length}`, color: P[0], values: ta.ema(s.c, p.length) }] }) },
  { id: "wma", name: "WMA", place: "price", params: { length: 20 }, calc: (s, p) => ({ lines: [{ label: `WMA ${p.length}`, color: P[2], values: ta.wma(s.c, p.length) }] }) },
  { id: "ribbon", name: "EMA ribbon", place: "price", params: { a: 8, b: 21, c: 55, d: 200 }, calc: (s, p) => ({ lines: [p.a, p.b, p.c, p.d].map((n, i) => ({ label: `EMA ${n}`, color: [P[3], P[0], P[1], P[4]][i], values: ta.ema(s.c, n), width: 1.2 })) }) },
  { id: "bb", name: "Bollinger Bands", place: "price", params: { length: 20, mult: 2 }, calc: (s, p) => { const b = ta.bb(s.c, p.length, p.mult); return { fill: { a: b.up, b: b.lo, color: fill(P[0]) }, lines: [{ label: "BB up", color: P[0], values: b.up, width: 1 }, { label: `BB ${p.length}`, color: P[0], values: b.mid, width: 1, dash: [4, 3] }, { label: "BB low", color: P[0], values: b.lo, width: 1 }] }; } },
  { id: "keltner", name: "Keltner Channel", place: "price", params: { length: 20, mult: 2, atr: 10 }, calc: (s, p) => { const k = ta.keltner(s.h, s.l, s.c, p.length, p.mult, p.atr); return { fill: { a: k.up, b: k.lo, color: fill(P[2]) }, lines: [{ label: "KC up", color: P[2], values: k.up, width: 1 }, { label: `KC ${p.length}`, color: P[2], values: k.mid, width: 1, dash: [4, 3] }, { label: "KC low", color: P[2], values: k.lo, width: 1 }] }; } },
  { id: "donchian", name: "Donchian Channel", place: "price", params: { length: 20 }, calc: (s, p) => { const d = ta.donchian(s.h, s.l, p.length); return { fill: { a: d.up, b: d.lo, color: fill(P[1]) }, lines: [{ label: "DC up", color: P[1], values: d.up, width: 1 }, { label: "DC low", color: P[1], values: d.lo, width: 1 }] }; } },
  { id: "vwap", name: "VWAP (daily)", place: "price", params: {}, calc: (s) => ({ lines: [{ label: "VWAP", color: P[1], values: ta.vwap(s.t, s.h, s.l, s.c, s.v), width: 1.4 }] }) },
  { id: "supertrend", name: "Supertrend", place: "price", params: { length: 10, mult: 3 }, calc: (s, p) => { const st = ta.supertrend(s.h, s.l, s.c, p.length, p.mult); return { lines: [{ label: "ST up", color: "#3ccf91", values: st.line.map((v, i) => (st.dir[i] === 1 ? v : NaN)), width: 1.6 }, { label: "ST down", color: "#f0566a", values: st.line.map((v, i) => (st.dir[i] === -1 ? v : NaN)), width: 1.6 }] }; } },
  { id: "ichimoku", name: "Ichimoku (unshifted)", place: "price", params: { conv: 9, base: 26, spanB: 52 }, calc: (s, p) => { const k = ta.ichimoku(s.h, s.l, s.c, p.conv, p.base, p.spanB); return { fill: { a: k.a, b: k.b, color: fill(P[3]) }, lines: [{ label: "Tenkan", color: P[0], values: k.conv, width: 1 }, { label: "Kijun", color: P[4], values: k.base, width: 1 }] }; } },
  { id: "rsi", name: "RSI", place: "pane", params: { length: 14 }, calc: (s, p) => ({ pane: { lines: [{ label: `RSI ${p.length}`, color: P[2], values: ta.rsi(s.c, p.length) }], guides: [30, 50, 70], min: 0, max: 100 } }) },
  { id: "macd", name: "MACD", place: "pane", params: { fast: 12, slow: 26, signal: 9 }, calc: (s, p) => { const m = ta.macd(s.c, p.fast, p.slow, p.signal); return { pane: { lines: [{ label: "MACD", color: P[0], values: m.line }, { label: "Signal", color: P[1], values: m.signal }], hist: m.hist, guides: [0] } }; } },
  { id: "stoch", name: "Stochastic", place: "pane", params: { length: 14, k: 3, d: 3 }, calc: (s, p) => { const st = ta.stoch(s.h, s.l, s.c, p.length, p.k, p.d); return { pane: { lines: [{ label: "%K", color: P[0], values: st.k }, { label: "%D", color: P[1], values: st.d }], guides: [20, 80], min: 0, max: 100 } }; } },
  { id: "stochrsi", name: "Stochastic RSI", place: "pane", params: { rsi: 14, length: 14, k: 3, d: 3 }, calc: (s, p) => { const st = ta.stochRsi(s.c, p.rsi, p.length, p.k, p.d); return { pane: { lines: [{ label: "%K", color: P[0], values: st.k }, { label: "%D", color: P[1], values: st.d }], guides: [20, 80], min: 0, max: 100 } }; } },
  { id: "atr", name: "ATR", place: "pane", params: { length: 14 }, calc: (s, p) => ({ pane: { lines: [{ label: `ATR ${p.length}`, color: P[1], values: ta.atr(s.h, s.l, s.c, p.length) }] } }) },
  { id: "adx", name: "DMI / ADX", place: "pane", params: { length: 14, smooth: 14 }, calc: (s, p) => { const d = ta.dmi(s.h, s.l, s.c, p.length, p.smooth); return { pane: { lines: [{ label: "ADX", color: P[5], values: d.adx }, { label: "+DI", color: "#3ccf91", values: d.plus, width: 1 }, { label: "−DI", color: "#f0566a", values: d.minus, width: 1 }], guides: [20] } }; } },
  { id: "obv", name: "OBV", place: "pane", params: {}, calc: (s) => ({ pane: { lines: [{ label: "OBV", color: P[0], values: ta.obv(s.c, s.v) }], format: "compact" } }) },
  { id: "mfi", name: "Money Flow Index", place: "pane", params: { length: 14 }, calc: (s, p) => ({ pane: { lines: [{ label: `MFI ${p.length}`, color: P[3], values: ta.mfi(s.h, s.l, s.c, s.v, p.length) }], guides: [20, 80], min: 0, max: 100 } }) },
  { id: "cci", name: "CCI", place: "pane", params: { length: 20 }, calc: (s, p) => ({ pane: { lines: [{ label: `CCI ${p.length}`, color: P[1], values: ta.cci(s.h, s.l, s.c, p.length) }], guides: [-100, 0, 100] } }) },
  { id: "willr", name: "Williams %R", place: "pane", params: { length: 14 }, calc: (s, p) => ({ pane: { lines: [{ label: `%R ${p.length}`, color: P[2], values: ta.willr(s.h, s.l, s.c, p.length) }], guides: [-80, -20], min: -100, max: 0 } }) },
  { id: "volume", name: "Volume (pane)", place: "pane", params: { ma: 20 }, calc: (s, p) => ({ pane: { lines: [{ label: `Vol MA ${p.ma}`, color: P[1], values: ta.sma(s.v, p.ma), width: 1 }], hist: s.v, histUp: s.c.map((c, i) => c >= s.o[i]), format: "compact", min: 0 } }) },
];
for (const d of BUILTIN) registerIndicator(d);

export function normSpec(s: IndicatorSpec): { id: string; params?: Record<string, number>; color?: string; key: string } {
  return typeof s === "string" ? { id: s, key: s } : { ...s, key: s.key ?? `${s.id}${s.params ? ":" + Object.values(s.params).join(",") : ""}` };
}
