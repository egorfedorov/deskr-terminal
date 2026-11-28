/** Price with sensible decimals for its size. */
export function formatPrice(p: number, step?: number): string {
  if (!Number.isFinite(p)) return "—";
  let d: number;
  if (step && step > 0) d = Math.max(0, Math.min(8, Math.ceil(-Math.log10(step)) + (step / 10 ** Math.floor(Math.log10(step)) === 2.5 ? 1 : 0)));
  else { const a = Math.abs(p); d = a >= 1000 ? 2 : a >= 10 ? 3 : a >= 1 ? 4 : Math.min(8, Math.max(4, Math.ceil(-Math.log10(a || 1e-8)) + 3)); }
  return p.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
/** 1234 → 1.23K, 5.6M, 7.8B. */
export function formatCompact(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v); const s = v < 0 ? "-" : "";
  if (a >= 1e9) return `${s}${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${s}${(a / 1e3).toFixed(2)}K`;
  return `${s}${a >= 100 ? a.toFixed(0) : a >= 1 ? a.toFixed(2) : a.toPrecision(3)}`;
}
export function formatNum(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v); return a >= 1e5 ? formatCompact(v) : Number.isInteger(v) ? String(v) : v.toFixed(a >= 100 ? 1 : 2);
}
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const p2 = (n: number) => String(n).padStart(2, "0");
/** Full timestamp for the crosshair, in UTC. */
export function formatTime(t: number, sec: number): string {
  const d = new Date(t * 1000);
  const day = `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
  return sec >= 86400 ? day : `${day} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
}
/** Short axis label. */
export function formatTick(t: number, unit: number): string {
  const d = new Date(t * 1000);
  if (unit >= 86400 * 28) return d.getUTCMonth() === 0 ? String(d.getUTCFullYear()) : MON[d.getUTCMonth()];
  if (unit >= 86400) return d.getUTCDate() === 1 ? MON[d.getUTCMonth()] : `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;
  return d.getUTCHours() === 0 && d.getUTCMinutes() === 0 ? `${d.getUTCDate()} ${MON[d.getUTCMonth()]}` : `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
}
export function formatDuration(s: number): string {
  s = Math.abs(s);
  return s >= 86400 ? `${+(s / 86400).toFixed(1)}d` : s >= 3600 ? `${+(s / 3600).toFixed(1)}h` : `${Math.round(s / 60)}m`;
}
/** Readable ticks for a price range. */
export function niceTicks(lo: number, hi: number, n: number): { ticks: number[]; step: number } {
  const span = hi - lo; if (!(span > 0) || !Number.isFinite(span)) return { ticks: [], step: 0 };
  const raw = span / n; const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks: number[] = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-12; v += step) ticks.push(+v.toPrecision(12));
  return { ticks, step };
}
export function logTicks(lo: number, hi: number, n: number): number[] {
  if (!(lo > 0 && hi > lo)) return niceTicks(lo, hi, n).ticks;
  const r = Math.log(hi / lo) / n; const out: number[] = [];
  for (let i = 0; i <= n; i++) { const v = lo * Math.exp(r * (i + 0.5)); const mag = 10 ** Math.floor(Math.log10(v) - 1); out.push(Math.round(v / mag) * mag); }
  return [...new Set(out)].filter((v) => v > lo && v < hi);
}
