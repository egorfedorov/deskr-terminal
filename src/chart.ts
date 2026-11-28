/**
 * The terminal: one <canvas>, redrawn on requestAnimationFrame only when something changed.
 * Panes: price (with volume) on top, indicator panes below. Layers, bottom to top:
 * grid → bands → custom layers → volume → volume profile → price series → indicator lines → markers → levels → drawings → crosshair.
 * Drawings are stored in time/price space, so they survive zoom, resize and interval changes.
 */
import { formatCompact, formatDuration, formatNum, formatPrice, formatTick, formatTime, logTicks, niceTicks } from "./format";
import { getIndicator, normSpec, toSeries, PALETTE, type IndicatorOutput, type IndicatorSpec } from "./indicators";
import { heikinAshi, volumeProfile } from "./ta";
import { resolveTheme } from "./theme";
import { INTERVAL_SEC, DRAWING_POINTS, type Band, type Bar, type ChartType, type CrosshairInfo, type DataFeed, type Drawing, type FeedStatus, type DrawingKind, type Layer, type LayerApi, type Level, type Marker, type Point, type Scale, type Theme, type Tool } from "./types";

export interface TerminalOptions {
  /** Where bars come from. Omit and call `setData()` yourself for static charts. */
  feed?: DataFeed;
  symbol?: string;
  interval?: string;
  /** Bars to start with (skips the first feed load). */
  bars?: Bar[];
  /** Bars per history request. Default 500. */
  history?: number;
  chartType?: ChartType;
  scale?: Scale;
  theme?: "dark" | "light" | Partial<Theme>;
  indicators?: IndicatorSpec[];
  drawings?: Drawing[];
  tool?: Tool;
  /** Snap drawing points to the bar's open/high/low/close. Default true. */
  magnet?: boolean;
  levels?: Level[];
  bands?: Band[];
  markers?: Marker[];
  layers?: Layer[];
  /** Volume histogram under the price. Default true. */
  volume?: boolean;
  /** Visible-range volume profile on the right edge. Default false. */
  volumeProfile?: boolean;
  /** Built-in toolbar (needs `import "deskr-terminal/toolbar"` or the UMD build). Default true when available. */
  toolbar?: boolean;
  /** Intervals offered in the toolbar. */
  intervals?: string[];
  /** Symbols offered in the toolbar (a picker); omit to show the symbol as text. */
  symbols?: string[];
  /** OHLC + indicator legend. Default true. */
  legend?: boolean;
  /** Faint text in the middle of the chart. */
  watermark?: string;
  /** "Powered by Deskr" link in the corner. Default true; set false to hide it. */
  attribution?: boolean;
  /** "zoom": a plain wheel zooms. "modifier": a plain wheel scrolls the page, Ctrl/⌘ + wheel (or pinch) zooms. Default "zoom". */
  wheel?: "zoom" | "modifier";
  /** Show drawings but never edit them. */
  readOnly?: boolean;
  /** Keep the drawing tool selected after placing a drawing. Default false. */
  stickyTool?: boolean;
  /** Custom price formatter. */
  priceFormat?: (p: number) => string;
  /** Load older bars when you scroll to the left edge. Default true. */
  autoHistory?: boolean;
  /** Accessible label for the canvas. */
  ariaLabel?: string;
  /** "none" (default): the chart owns every touch. "pan-y": a vertical swipe on the chart scrolls the page (for charts inside long pages); horizontal drags and pinches still pan and zoom. */
  touchAction?: "none" | "pan-y";
}

export interface TerminalEvents {
  crosshair: CrosshairInfo | null;
  drawings: Drawing[];
  select: Drawing | null;
  load: { symbol: string; interval: string; bars: number };
  error: unknown;
  bar: Bar;
  /** Live-stream health from the feed (built-in feeds: live / reconnecting / polling / offline). */
  status: FeedStatus;
  change: { what: "symbol" | "interval" | "chartType" | "scale" | "indicators" | "tool" | "magnet" | "theme" | "volumeProfile" };
}
type Handler<K extends keyof TerminalEvents> = (e: TerminalEvents[K]) => void;

const AX = 66, TAX = 24;
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const DASH: Record<number, number[]> = { 0: [], 1: [6, 4], 2: [1.5, 3] };
type XY = { x: number; y: number };
interface PaneGeo { key: string; top: number; h: number; lo: number; hi: number; out: IndicatorOutput; label: string }
interface Act { k: "pan" | "yscale" | "xscale" | "place" | "move" | "anchor" | "measure" | "pinch"; x0: number; y0: number; right0: number; bw0: number; lo0: number; hi0: number; d?: Drawing; ai?: number; orig?: Drawing; moved?: boolean; pts?: Point[]; dist0?: number; click?: boolean }

let styleDone = false;
const CSS = `.dt-root{position:relative;display:flex;flex-direction:column;width:100%;height:100%;min-height:200px;overflow:hidden;background:var(--dt-bg);color:var(--dt-fg);font:12px/1.3 var(--dt-font);-webkit-tap-highlight-color:transparent;outline:none}
.dt-root:focus-visible{box-shadow:inset 0 0 0 1px var(--dt-mute)}
.dt-stage{position:relative;flex:1;min-height:0}
.dt-stage canvas{position:absolute;inset:0;display:block;width:100%;height:100%}
.dt-legend{position:absolute;left:8px;top:6px;right:${AX + 8}px;pointer-events:none;display:flex;flex-direction:column;gap:2px;font-size:11px;white-space:nowrap;overflow:hidden}
.dt-legend b{font-weight:600;color:var(--dt-fg)}
.dt-legend .dt-m{color:var(--dt-mute)}
.dt-legend .dt-ind{display:flex;gap:6px;align-items:center;pointer-events:auto;width:max-content;max-width:100%}
.dt-legend .dt-x{all:unset;cursor:pointer;color:var(--dt-faint);padding:0 3px}
.dt-legend .dt-x:hover,.dt-legend .dt-x:focus-visible{color:var(--dt-fg)}
.dt-attr{position:absolute;left:8px;bottom:${TAX + 6}px;font-size:10px;letter-spacing:.02em;color:var(--dt-faint);text-decoration:none;padding:2px 5px;border:1px solid var(--dt-line);border-radius:4px;background:var(--dt-bg);opacity:.85}
.dt-attr:hover{color:var(--dt-fg);opacity:1}
.dt-text{position:absolute;z-index:3;font:12px var(--dt-font);background:var(--dt-bg);color:var(--dt-fg);border:1px solid var(--dt-mute);border-radius:4px;padding:3px 6px;outline:none;min-width:120px}
.dt-empty{position:absolute;inset:0;display:grid;place-items:center;color:var(--dt-faint);font-size:11px;pointer-events:none}`;

const uid = () => Math.random().toString(36).slice(2, 10);
function distSeg(x: number, y: number, a: XY, b: XY) { const dx = b.x - a.x, dy = b.y - a.y; const L = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L)); return Math.hypot(x - a.x - t * dx, y - a.y - t * dy); }
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Toolbar factory, set by the optional toolbar module so the core stays small. */
export const toolbarHook: { make?: (t: Terminal, host: HTMLElement) => { update(): void; destroy(): void } } = {};

export class Terminal {
  readonly el: HTMLElement;
  private o: TerminalOptions;
  private th: Theme;
  private root: HTMLDivElement; private stage: HTMLDivElement; private cv: HTMLCanvasElement; private g: CanvasRenderingContext2D;
  private legendEl: HTMLDivElement; private attrEl: HTMLAnchorElement | null = null; private emptyEl: HTMLDivElement;
  private tb: { update(): void; destroy(): void } | null = null;
  private raw: Bar[] = []; private disp: Bar[] = [];
  private w = 0; private h = 0; private dpr = 1; private right = 0; private bw = 8; private yAuto = true; private yLo = 0; private yHi = 1;
  private mx = -1; private my = -1; private inside = false; private dirty = true; private raf = 0;
  private ind: { key: string; spec: ReturnType<typeof normSpec>; out: IndicatorOutput; place: "price" | "pane"; label: string }[] = [];
  private panes: PaneGeo[] = [];
  private draws: Drawing[] = []; private sel: string | null = null; private draft: Drawing | null = null; private measure: Point[] | null = null;
  private act: Act | null = null; private ptrs = new Map<number, XY>();
  private handlers: { [K in keyof TerminalEvents]?: Set<Handler<K>> } = {};
  /** Last live-stream status reported by the feed (null before the first report or for feeds without one). */
  feedStatus: FeedStatus | null = null;
  private unsub: (() => void) | null = null; private ctl: AbortController | null = null; private loadingMore = false; private exhausted = false; private loadSeq = 0;
  private ro: ResizeObserver | null = null; private clock = 0; private dead = false;
  private textEditor: HTMLInputElement | null = null;

  constructor(el: HTMLElement, opts: TerminalOptions = {}) {
    this.el = el; this.o = { history: 500, chartType: "candles", scale: "linear", magnet: true, volume: true, legend: true, attribution: true, wheel: "zoom", autoHistory: true, tool: "cursor", interval: "1h", ...opts };
    this.th = resolveTheme(opts.theme);
    if (!styleDone && typeof document !== "undefined") { const s = document.createElement("style"); s.setAttribute("data-deskr-terminal", ""); s.textContent = CSS; document.head.appendChild(s); styleDone = true; }
    this.root = document.createElement("div"); this.root.className = "dt-root"; this.root.tabIndex = 0;
    this.stage = document.createElement("div"); this.stage.className = "dt-stage";
    this.cv = document.createElement("canvas"); this.cv.setAttribute("role", "img"); this.cv.setAttribute("aria-label", opts.ariaLabel ?? "Price chart");
    this.g = this.cv.getContext("2d")!;
    this.legendEl = document.createElement("div"); this.legendEl.className = "dt-legend";
    this.emptyEl = document.createElement("div"); this.emptyEl.className = "dt-empty"; this.emptyEl.textContent = "Loading…";
    this.stage.append(this.cv, this.legendEl, this.emptyEl);
    if (this.o.attribution !== false) {
      const a = document.createElement("a"); a.className = "dt-attr"; a.href = "https://terminal.deskr.trade/?ref=embed"; a.target = "_blank"; a.rel = "noopener"; a.textContent = "Powered by Deskr"; this.attrEl = a; this.stage.appendChild(a);
    }
    if (this.o.toolbar !== false && toolbarHook.make) { const host = document.createElement("div"); this.root.appendChild(host); this.tb = toolbarHook.make(this, host); }
    this.root.appendChild(this.stage); el.appendChild(this.root);
    this.applyTheme();
    this.draws = (opts.drawings ?? []).map((d) => ({ ...d, points: d.points.map((p) => ({ ...p })) }));
    this.ind = []; for (const s of opts.indicators ?? []) this.addIndicatorQuiet(s);
    this.bind();
    if (typeof ResizeObserver !== "undefined") { this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.stage); }
    this.resize();
    if (opts.bars?.length) this.setData(opts.bars); else if (opts.feed) void this.reload();
    this.clock = window.setInterval(() => { if (this.o.feed && this.raw.length) this.mark(); }, 1000);
  }

  /* ------------------------------------------------------------------ public API ------------------------------------------------------------------ */
  get symbol(): string { return this.o.symbol ?? ""; }
  get interval(): string { return this.o.interval ?? "1h"; }
  get chartType(): ChartType { return this.o.chartType ?? "candles"; }
  get scale(): Scale { return this.o.scale ?? "linear"; }
  get tool(): Tool { return this.o.tool ?? "cursor"; }
  get magnet(): boolean { return this.o.magnet !== false; }
  get options(): Readonly<TerminalOptions> { return this.o; }
  get theme(): Theme { return this.th; }
  get bars(): readonly Bar[] { return this.raw; }
  get indicators(): { key: string; id: string; label: string }[] { return this.ind.map((i) => ({ key: i.key, id: i.spec.id, label: i.label })); }
  get volumeProfileOn(): boolean { return !!this.o.volumeProfile; }
  get readOnly(): boolean { return !!this.o.readOnly; }

  on<K extends keyof TerminalEvents>(ev: K, fn: Handler<K>): () => void { const set = (this.handlers[ev] ??= new Set() as never) as Set<Handler<K>>; set.add(fn); return () => set.delete(fn); }
  private emit<K extends keyof TerminalEvents>(ev: K, e: TerminalEvents[K]) { (this.handlers[ev] as Set<Handler<K>> | undefined)?.forEach((f) => { try { f(e); } catch (err) { console.error(err); } }); }

  /** Replace all bars (sorted oldest first). */
  setData(bars: readonly Bar[]): void {
    const first = !this.raw.length;
    this.raw = clean(bars); this.recalc(); this.exhausted = false;
    if (first || this.right > this.raw.length + 50) this.fit();
    this.emptyEl.style.display = this.raw.length ? "none" : ""; if (!this.raw.length) this.emptyEl.textContent = "No data";
    this.mark(); this.tb?.update();
  }
  /** Add or replace the newest bar (same time = replace). */
  update(bar: Bar): void {
    const b = this.raw, last = b[b.length - 1];
    if (!last || bar.t > last.t) { const follow = this.right >= b.length - 1.5; b.push({ ...bar }); if (follow) this.right += 1; }
    else if (bar.t === last.t) b[b.length - 1] = { ...bar };
    else return;
    this.recalc(); this.emit("bar", bar); this.mark();
  }
  async setSymbol(symbol: string): Promise<void> { if (symbol === this.o.symbol) return; this.o.symbol = symbol; this.emit("change", { what: "symbol" }); this.tb?.update(); if (this.o.feed) await this.reload(); }
  async setInterval(interval: string): Promise<void> { if (interval === this.o.interval) return; this.o.interval = interval; this.emit("change", { what: "interval" }); this.tb?.update(); if (this.o.feed) await this.reload(); }
  setFeed(feed: DataFeed): Promise<void> { this.o.feed = feed; return this.reload(); }
  setChartType(t: ChartType): void { this.o.chartType = t; this.recalc(); this.mark(); this.emit("change", { what: "chartType" }); this.tb?.update(); }
  setScale(s: Scale): void { this.o.scale = s; this.yAuto = true; this.mark(); this.emit("change", { what: "scale" }); this.tb?.update(); }
  setTheme(t: "dark" | "light" | Partial<Theme>): void { this.o.theme = t; this.th = resolveTheme(t); this.applyTheme(); this.mark(); this.emit("change", { what: "theme" }); this.tb?.update(); }
  setVolumeProfile(on: boolean): void { this.o.volumeProfile = on; this.mark(); this.emit("change", { what: "volumeProfile" }); this.tb?.update(); }
  /** Show or hide the "Powered by Deskr" link. */
  setAttribution(on: boolean): void { this.o.attribution = on; if (this.attrEl) this.attrEl.style.display = on ? "" : "none"; else if (on) { const a = document.createElement("a"); a.className = "dt-attr"; a.href = "https://terminal.deskr.trade/?ref=embed"; a.target = "_blank"; a.rel = "noopener"; a.textContent = "Powered by Deskr"; this.attrEl = a; this.stage.appendChild(a); } }
  setMagnet(on: boolean): void { this.o.magnet = on; this.emit("change", { what: "magnet" }); this.tb?.update(); }
  setTool(t: Tool): void { if (this.o.readOnly && t !== "cursor") return; this.o.tool = t; this.draft = null; this.act = null; this.cv.style.cursor = t === "cursor" ? "default" : "crosshair"; this.mark(); this.emit("change", { what: "tool" }); this.tb?.update(); }
  addIndicator(spec: IndicatorSpec): string | null { const k = this.addIndicatorQuiet(spec); if (k) { this.mark(); this.emit("change", { what: "indicators" }); this.tb?.update(); } return k; }
  removeIndicator(keyOrId: string): void { const n = this.ind.length; this.ind = this.ind.filter((i) => i.key !== keyOrId && i.spec.id !== keyOrId); if (this.ind.length !== n) { this.mark(); this.emit("change", { what: "indicators" }); this.tb?.update(); } }
  hasIndicator(id: string): boolean { return this.ind.some((i) => i.spec.id === id || i.key === id); }
  setLevels(l: Level[]): void { this.o.levels = l; this.mark(); }
  setBands(b: Band[]): void { this.o.bands = b; this.mark(); }
  setMarkers(m: Marker[]): void { this.o.markers = m; this.mark(); }
  addLayer(l: Layer): void { this.o.layers = [...(this.o.layers ?? []).filter((x) => x.id !== l.id), l]; this.mark(); }
  removeLayer(id: string): void { this.o.layers = (this.o.layers ?? []).filter((x) => x.id !== id); this.mark(); }
  getDrawings(): Drawing[] { return this.draws.map((d) => ({ ...d, points: d.points.map((p) => ({ ...p })) })); }
  setDrawings(d: Drawing[]): void { this.draws = d.map((x) => ({ ...x, points: x.points.map((p) => ({ ...p })) })); this.sel = null; this.mark(); }
  clearDrawings(): void { this.draws = []; this.sel = null; this.mark(); this.emit("drawings", []); }
  removeDrawing(id: string): void { this.draws = this.draws.filter((d) => d.id !== id); if (this.sel === id) this.sel = null; this.mark(); this.emit("drawings", this.getDrawings()); }
  /** Show the newest bars at a comfortable density and auto-fit the price scale. */
  fit(): void { const { plotW } = this.geo(); const n = this.raw.length; if (!n || plotW <= 0) return; this.bw = Math.max(2, Math.min(24, plotW / Math.min(n + 4, 140))); this.right = n - 1 + 3; this.yAuto = true; this.mark(); }
  zoom(f: number, x?: number): void { const { plotW } = this.geo(); const ax = x ?? plotW * 0.8; const i = this.iOfX(ax); this.bw = Math.max(1.2, Math.min(80, this.bw * f)); this.right = i + (plotW - ax) / this.bw - 0.5; this.clamp(); this.mark(); }
  pan(bars: number): void { this.right += bars; this.clamp(); this.mark(); }
  /** PNG data URL of the chart. */
  snapshot(): string { this.draw(); return this.cv.toDataURL("image/png"); }
  resize(): void {
    const r = this.stage.getBoundingClientRect(); const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (r.width === this.w && r.height === this.h && dpr === this.dpr) return;
    const firstSize = this.w === 0; this.w = r.width; this.h = r.height; this.dpr = dpr;
    this.cv.width = Math.round(r.width * dpr); this.cv.height = Math.round(r.height * dpr);
    if (firstSize && this.raw.length) this.fit();
    this.dirty = true; this.draw();
  }
  destroy(): void {
    this.dead = true; this.unsub?.(); this.ctl?.abort(); this.ro?.disconnect(); cancelAnimationFrame(this.raf); clearInterval(this.clock);
    this.tb?.destroy(); this.root.remove(); this.handlers = {};
  }

  /* ------------------------------------------------------------------ data ------------------------------------------------------------------ */
  private sec(): number { const f = this.o.feed?.intervalSeconds; const iv = this.interval; return (f ? f(iv) : undefined) ?? (INTERVAL_SEC as Record<string, number>)[iv] ?? (this.raw.length > 1 ? this.raw[this.raw.length - 1].t - this.raw[this.raw.length - 2].t : 3600); }
  private async reload(): Promise<void> {
    const feed = this.o.feed; if (!feed || !this.o.symbol) return;
    const seq = ++this.loadSeq; this.unsub?.(); this.unsub = null; this.ctl?.abort(); this.ctl = new AbortController();
    this.emptyEl.textContent = "Loading…"; this.emptyEl.style.display = ""; this.raw = []; this.disp = []; this.mark();
    try {
      const bars = await feed.load({ symbol: this.o.symbol, interval: this.interval, limit: this.o.history ?? 500 }, this.ctl.signal);
      if (seq !== this.loadSeq || this.dead) return;
      this.raw = []; this.setData(bars); this.fit();
      this.emit("load", { symbol: this.o.symbol, interval: this.interval, bars: bars.length });
      if (feed.subscribe) this.unsub = feed.subscribe({ symbol: this.o.symbol, interval: this.interval }, (b) => { if (seq === this.loadSeq) this.update(b); }, (e) => this.emit("error", e), (st) => { if (seq === this.loadSeq) { this.feedStatus = st; this.emit("status", st); } });
    } catch (e) {
      if (seq !== this.loadSeq || (e as { name?: string })?.name === "AbortError") return;
      this.emptyEl.textContent = "Could not load data"; this.emptyEl.style.display = ""; this.emit("error", e);
    }
  }
  private async loadMore(): Promise<void> {
    const feed = this.o.feed; if (!feed || this.loadingMore || this.exhausted || !this.raw.length || this.o.autoHistory === false || !this.o.symbol) return;
    this.loadingMore = true; const seq = this.loadSeq;
    try {
      const older = clean(await feed.load({ symbol: this.o.symbol, interval: this.interval, limit: this.o.history ?? 500, before: this.raw[0].t }));
      if (seq !== this.loadSeq) return;
      const add = older.filter((b) => b.t < this.raw[0].t);
      if (!add.length) { this.exhausted = true; return; }
      this.raw = [...add, ...this.raw]; this.right += add.length; this.recalc(); this.mark();
    } catch (e) { this.emit("error", e); this.exhausted = true; } finally { this.loadingMore = false; }
  }
  private addIndicatorQuiet(spec: IndicatorSpec): string | null {
    const s = normSpec(spec); const def = getIndicator(s.id); if (!def) { console.warn(`deskr-terminal: unknown indicator "${s.id}"`); return null; }
    if (this.ind.some((i) => i.key === s.key)) return s.key;
    const color = s.color ?? (this.ind.length ? PALETTE[this.ind.length % PALETTE.length] : undefined);
    this.ind.push({ key: s.key, spec: { ...s, color }, out: {}, place: def.place, label: def.name });
    this.recalcOne(this.ind[this.ind.length - 1]); return s.key;
  }
  private recalc() { this.disp = this.chartType === "heikin" ? heikinAshi(this.raw) : this.raw; for (const i of this.ind) this.recalcOne(i); }
  private recalcOne(i: Terminal["ind"][number]) {
    const def = getIndicator(i.spec.id); if (!def) return; const p = { ...def.params, ...(i.spec.params ?? {}) };
    try { i.out = this.raw.length ? def.calc(toSeries(this.raw), p) : {}; } catch (e) { i.out = {}; this.emit("error", e); }
    if (i.spec.color && i.out.lines?.length === 1) i.out.lines[0].color = i.spec.color;
    const ps = Object.values(p); i.label = `${def.name}${ps.length ? " " + ps.join(" ") : ""}`;
  }

  /* ------------------------------------------------------------------ geometry ------------------------------------------------------------------ */
  private geo() {
    const pn = this.ind.filter((i) => i.place === "pane" && i.out.pane); const n = pn.length;
    const each = n ? Math.min(0.2, 0.45 / n) : 0; const ph = Math.round(this.h * each);
    const mainH = Math.max(40, this.h - TAX - ph * n); const plotW = Math.max(10, this.w - AX);
    return { plotW, mainH, ph, n, pn };
  }
  private xOf(i: number) { const { plotW } = this.geo(); return plotW - (this.right - i + 0.5) * this.bw; }
  private iOfX(x: number) { const { plotW } = this.geo(); return this.right - (plotW - x) / this.bw + 0.5; }
  private tOfI(i: number) { const b = this.disp, sec = this.sec(); if (!b.length) return 0; const k = Math.floor(i); if (k >= 0 && k < b.length) return b[k].t + (i - k) * sec; return k < 0 ? b[0].t + i * sec : b[b.length - 1].t + (i - (b.length - 1)) * sec; }
  private iOfT(t: number) { const b = this.disp, sec = this.sec(); if (!b.length) return 0; if (t <= b[0].t) return (t - b[0].t) / sec; if (t >= b[b.length - 1].t) return b.length - 1 + (t - b[b.length - 1].t) / sec; let lo = 0, hi = b.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m].t <= t) lo = m; else hi = m; } return lo + (t - b[lo].t) / Math.max(1, b[hi].t - b[lo].t); }
  private isLog() { return this.scale === "log" && this.yLo > 0; }
  private tr(v: number) { return this.isLog() ? Math.log(Math.max(v, 1e-12)) : v; }
  private itr(u: number) { return this.isLog() ? Math.exp(u) : u; }
  private yOf(v: number) { const { mainH } = this.geo(); const a = this.tr(this.yLo), b = this.tr(this.yHi); return 8 + (1 - (this.tr(v) - a) / (b - a)) * (mainH - 16); }
  private vOfY(y: number) { const { mainH } = this.geo(); const a = this.tr(this.yLo), b = this.tr(this.yHi); return this.itr(a + (1 - (y - 8) / (mainH - 16)) * (b - a)); }
  private toPt(x: number, y: number): Point { return { t: Math.round(this.tOfI(Math.round(this.iOfX(x)))), p: +this.vOfY(y).toPrecision(10) }; }
  private sp(pt: Point): XY { return { x: this.xOf(this.iOfT(pt.t)), y: this.yOf(pt.p) }; }
  private snap(x: number, y: number): Point {
    const pt = this.toPt(x, y); if (!this.magnet) return pt;
    const i = Math.round(this.iOfX(x)); const b = this.raw[i]; if (!b) return pt;
    let best = pt.p, bd = 14; for (const c of [b.o, b.h, b.l, b.c]) { const d = Math.abs(this.yOf(c) - y); if (d < bd) { bd = d; best = c; } }
    return { t: b.t, p: best };
  }
  private visRange(): [number, number] { const b = this.disp; const { plotW } = this.geo(); const n = b.length; if (!n) return [0, -1]; return [Math.min(n - 1, Math.max(0, Math.floor(this.right - plotW / this.bw) - 1)), Math.max(0, Math.min(n - 1, Math.ceil(this.right) + 1))]; }
  private clamp() { const n = this.disp.length; const { plotW } = this.geo(); const vis = plotW / this.bw; this.right = Math.max(Math.min(n - 1, 5), Math.min(n - 1 + vis * 0.75, this.right)); }
  private fitY() {
    const b = this.disp; if (!b.length) return; const [i0, i1] = this.visRange(); let lo = Infinity, hi = -Infinity;
    for (let i = i0; i <= i1; i++) { lo = Math.min(lo, b[i].l); hi = Math.max(hi, b[i].h); }
    if (!Number.isFinite(lo)) return;
    const span0 = hi - lo || hi * 0.01 || 1;
    for (const it of this.ind) if (it.place === "price") for (const l of it.out.lines ?? []) for (let i = i0; i <= i1; i++) { const v = l.values[i]; if (Number.isFinite(v) && v > lo - span0 * 0.5 && v < hi + span0 * 0.5) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    const pad = (hi - lo || hi * 0.01 || 1) * 0.08; this.yLo = lo - pad; this.yHi = hi + pad; if (this.scale === "log" && this.yLo <= 0) this.yLo = lo * 0.98;
  }
  private priceFmt = (p: number) => (this.o.priceFormat ? this.o.priceFormat(p) : formatPrice(p));

  /* ------------------------------------------------------------------ render ------------------------------------------------------------------ */
  private mark() { this.dirty = true; if (!this.raf && !this.dead) this.raf = requestAnimationFrame(() => { this.raf = 0; if (this.dirty) this.draw(); }); }
  private applyTheme() { const s = this.root.style, t = this.th; s.setProperty("--dt-bg", t.bg); s.setProperty("--dt-fg", t.fg); s.setProperty("--dt-mute", t.mute); s.setProperty("--dt-faint", t.faint); s.setProperty("--dt-line", t.line); s.setProperty("--dt-font", t.font); s.setProperty("--dt-up", t.up); s.setProperty("--dt-down", t.down); }

  private draw() {
    this.dirty = false; const g = this.g, T = this.th, b = this.disp;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.fillStyle = T.bg; g.fillRect(0, 0, this.w, this.h);
    if (!b.length || this.w < 60 || this.h < 60) { this.renderLegend(); return; }
    if (this.yAuto) this.fitY();
    const { plotW, mainH, ph, pn } = this.geo(); const F = T.font; const [i0, i1] = this.visRange(); const sec = this.sec();
    const base = b[i0].c; const type = this.chartType;
    g.save(); g.beginPath(); g.rect(0, 0, plotW, mainH); g.clip();
    // grid
    const nt = Math.max(3, Math.floor(mainH / 64)); const nice = niceTicks(this.yLo, this.yHi, nt); const ticks = this.isLog() ? logTicks(this.yLo, this.yHi, nt) : nice.ticks;
    g.strokeStyle = T.grid; g.lineWidth = 1;
    for (const t of ticks) { const y = Math.round(this.yOf(t)) + 0.5; g.beginPath(); g.moveTo(0, y); g.lineTo(plotW, y); g.stroke(); }
    const tt = this.timeTicks(sec); for (const [i] of tt) { const x = Math.round(this.xOf(i)) + 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, mainH); g.stroke(); }
    if (this.o.watermark) { g.fillStyle = T.fg; g.globalAlpha = 0.04; g.font = `600 ${Math.min(64, plotW / 9)}px ${F}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(this.o.watermark, plotW / 2, mainH / 2); g.globalAlpha = 1; }
    for (const z of this.o.bands ?? []) { const y1 = this.yOf(z.hi), y2 = this.yOf(z.lo); g.fillStyle = z.color; g.fillRect(0, y1, plotW, y2 - y1); }
    const inM = this.inside && this.mx >= 0 && this.mx < plotW && this.my >= 0 && this.my < mainH;
    const api: LayerApi = { xOfTime: (t) => this.xOf(this.iOfT(t)), yOfPrice: (p) => this.yOf(p), priceOfY: (y) => this.vOfY(y), barWidth: this.bw, plotWidth: plotW, plotHeight: mainH, from: this.tOfI(i0), to: this.tOfI(i1), low: this.yLo, high: this.yHi, bars: this.raw, theme: T, mouseX: inM ? this.mx : -1, mouseY: inM ? this.my : -1 };
    for (const l of this.o.layers ?? []) if (!l.above) { g.save(); try { l.draw(g, api); } catch (e) { this.emit("error", e); } g.restore(); }
    // indicator fills
    for (const it of this.ind) if (it.place === "price" && it.out.fill) { const f = it.out.fill; g.fillStyle = f.color; g.beginPath(); let started = false; const back: XY[] = [];
      for (let i = i0; i <= i1; i++) { const a = f.a[i], c = f.b[i]; if (!Number.isFinite(a) || !Number.isFinite(c)) continue; const x = this.xOf(i); if (!started) { g.moveTo(x, this.yOf(a)); started = true; } else g.lineTo(x, this.yOf(a)); back.push({ x, y: this.yOf(c) }); }
      for (let k = back.length - 1; k >= 0; k--) g.lineTo(back[k].x, back[k].y); if (started) { g.closePath(); g.fill(); } }
    const cw = Math.max(1, this.bw * 0.72);
    // volume
    if (this.o.volume !== false) { let vmax = 0; for (let i = i0; i <= i1; i++) vmax = Math.max(vmax, this.raw[i]?.v ?? 0); const vh = mainH * 0.16;
      for (let i = i0; i <= i1; i++) { const k = this.raw[i]; if (!k) continue; const hh = vmax ? (k.v / vmax) * vh : 0; g.fillStyle = k.c >= k.o ? T.upFill : T.downFill; g.globalAlpha = 0.9; g.fillRect(this.xOf(i) - cw / 2, mainH - hh, cw, hh); } g.globalAlpha = 1; }
    // volume profile
    if (this.o.volumeProfile) { const vp = volumeProfile(this.raw, i0, Math.min(i1, this.raw.length - 1), 36); if (vp) { const lane = Math.min(110, plotW * 0.22); let mx = 0; for (let r = 0; r < vp.up.length; r++) mx = Math.max(mx, vp.up[r] + vp.down[r]);
      for (let r = 0; r < vp.up.length; r++) { const yT = this.yOf(vp.lo + (r + 1) * vp.step), yB = this.yOf(vp.lo + r * vp.step); const hgt = Math.max(1, yB - yT - 1); const wu = (vp.up[r] / mx) * lane, wd = (vp.down[r] / mx) * lane; g.globalAlpha = 0.32; g.fillStyle = T.up; g.fillRect(plotW - wu, yT, wu, hgt); g.fillStyle = T.down; g.fillRect(plotW - wu - wd, yT, wd, hgt); }
      g.globalAlpha = 1; const yp = Math.round(this.yOf(vp.poc)) + 0.5; g.strokeStyle = T.warn; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(plotW - lane, yp); g.lineTo(plotW, yp); g.stroke(); g.setLineDash([]); g.fillStyle = T.warn; g.font = `9.5px ${F}`; g.textAlign = "right"; g.textBaseline = "bottom"; g.fillText("POC", plotW - 3, yp - 2); } }
    // price series
    if (type === "line" || type === "area" || type === "baseline") {
      const path = () => { g.beginPath(); for (let i = i0; i <= i1; i++) { const x = this.xOf(i), y = this.yOf(b[i].c); if (i === i0) g.moveTo(x, y); else g.lineTo(x, y); } };
      g.lineWidth = 1.6; g.lineJoin = "round";
      if (type === "area") { path(); g.lineTo(this.xOf(i1), mainH); g.lineTo(this.xOf(i0), mainH); g.closePath(); g.fillStyle = T.info + "1a"; g.fill(); path(); g.strokeStyle = T.info; g.stroke(); }
      else if (type === "baseline") { const yb = this.yOf(base);
        for (const [col, top, hh] of [[T.up, 0, yb], [T.down, yb, mainH - yb]] as const) { g.save(); g.beginPath(); g.rect(0, top, plotW, hh); g.clip(); path(); g.lineTo(this.xOf(i1), yb); g.lineTo(this.xOf(i0), yb); g.closePath(); g.fillStyle = col + "1a"; g.fill(); path(); g.strokeStyle = col; g.stroke(); g.restore(); }
        g.strokeStyle = T.faint; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(0, yb); g.lineTo(plotW, yb); g.stroke(); g.setLineDash([]); }
      else { path(); g.strokeStyle = T.fg; g.stroke(); }
      g.lineWidth = 1;
    } else {
      for (let i = i0; i <= i1; i++) {
        const k = b[i], x = this.xOf(i), up = k.c >= k.o; const col = up ? T.up : T.down; g.strokeStyle = col; g.fillStyle = col;
        const yh = this.yOf(k.h), yl = this.yOf(k.l), yo = this.yOf(k.o), yc = this.yOf(k.c); const xm = Math.round(x) + 0.5;
        if (type === "bars") { g.beginPath(); g.moveTo(xm, yh); g.lineTo(xm, yl); g.moveTo(xm - cw / 2, yo); g.lineTo(xm, yo); g.moveTo(xm, yc); g.lineTo(xm + cw / 2, yc); g.stroke(); continue; }
        const top = Math.min(yo, yc), hgt = Math.max(1, Math.abs(yc - yo));
        g.beginPath(); g.moveTo(xm, yh); g.lineTo(xm, top); g.moveTo(xm, top + hgt); g.lineTo(xm, yl); g.stroke();
        if (cw >= 2) { const bx = Math.round(x - cw / 2), bwd = Math.max(1, Math.round(cw)); if (type === "hollow" && up) g.strokeRect(bx + 0.5, Math.round(top) + 0.5, bwd - 1, Math.max(1, Math.round(hgt) - 1)); else g.fillRect(bx, Math.round(top), bwd, Math.max(1, Math.round(hgt))); }
      }
    }
    // indicator lines
    for (const it of this.ind) if (it.place === "price") for (const l of it.out.lines ?? []) this.series(l.values, i0, i1, l.color, l.width ?? 1.4, l.dash, (v) => this.yOf(v));
    // markers
    const ms = this.o.markers ?? []; if (ms.length) { const sz = Math.max(3.5, Math.min(6, this.bw * 0.45 + 1.5)); g.font = `600 9.5px ${F}`; g.textAlign = "center";
      for (const m of ms) { const i = Math.round(this.iOfT(m.t)); if (i < i0 || i > i1 || !b[i]) continue; const x = this.xOf(i); const below = m.position === "below"; const col = m.color ?? (below ? T.up : T.down);
        const y = below ? this.yOf(b[i].l) + 6 : this.yOf(b[i].h) - 6; g.fillStyle = col; g.beginPath();
        if (below) { g.moveTo(x, y); g.lineTo(x - sz, y + sz * 1.6); g.lineTo(x + sz, y + sz * 1.6); } else { g.moveTo(x, y); g.lineTo(x - sz, y - sz * 1.6); g.lineTo(x + sz, y - sz * 1.6); } g.closePath(); g.fill();
        if (m.text) { g.textBaseline = below ? "top" : "bottom"; g.fillText(m.text, x, below ? y + sz * 1.6 + 2 : y - sz * 1.6 - 2); } } }
    // levels
    g.font = `600 10px ${F}`; let lastY = -99;
    for (const l of [...(this.o.levels ?? [])].sort((a, c) => c.price - a.price)) { if (l.price < this.yLo || l.price > this.yHi) continue; const y = Math.round(this.yOf(l.price)) + 0.5; const col = l.color ?? T.mute;
      g.strokeStyle = col; g.globalAlpha = 0.8; g.setLineDash(l.dash ?? []); g.beginPath(); g.moveTo(0, y); g.lineTo(plotW, y); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
      if (l.label && Math.abs(y - lastY) >= 15 && y > 8 && y < mainH - 8) { lastY = y; const tw = g.measureText(l.label).width + 10; g.fillStyle = T.bg; g.fillRect(6, y - 7, tw, 14); g.strokeStyle = col; g.strokeRect(6.5, y - 6.5, tw - 1, 13); g.fillStyle = col; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(l.label, 11, y + 0.5); } }
    // last price line
    const last = this.raw[this.raw.length - 1]; const lastCol = last.c >= last.o ? T.up : T.down; { const y = Math.round(this.yOf(last.c)) + 0.5; g.strokeStyle = lastCol; g.globalAlpha = 0.6; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(0, y); g.lineTo(plotW, y); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
    // drawings
    for (const d of [...this.draws, ...(this.draft ? [this.draft] : [])]) if (!d.hidden) this.drawShape(d, d.id === this.sel, plotW, mainH);
    if (this.measure?.length === 2) this.rangeBox(this.measure[0], this.measure[1], plotW, true);
    for (const l of this.o.layers ?? []) if (l.above) { g.save(); try { l.draw(g, api); } catch (e) { this.emit("error", e); } g.restore(); }
    g.restore();
    // price axis
    g.fillStyle = T.bg; g.fillRect(plotW, 0, AX, this.h); g.strokeStyle = T.line; g.beginPath(); g.moveTo(plotW + 0.5, 0); g.lineTo(plotW + 0.5, this.h); g.stroke();
    const lab = (v: number) => (this.scale === "percent" ? `${v >= base ? "+" : ""}${((v / base - 1) * 100).toFixed(2)}%` : this.o.priceFormat ? this.o.priceFormat(v) : formatPrice(v, this.isLog() ? undefined : nice.step));
    g.font = `10.5px ${F}`; g.fillStyle = T.mute; g.textAlign = "left"; g.textBaseline = "middle"; for (const t of ticks) { const y = this.yOf(t); if (y > 10 && y < mainH - 8) g.fillText(lab(t), plotW + 7, y); }
    const tag = (v: number, col: string, txt: string, sub?: string) => { const y = Math.max(9, Math.min(mainH - 9, this.yOf(v))); const hh = sub ? 28 : 17; g.fillStyle = col; g.fillRect(plotW + 1, y - 8.5, AX - 1, hh); g.fillStyle = T.bg; g.font = `600 10.5px ${F}`; g.textBaseline = "middle"; g.fillText(txt, plotW + 6, y); if (sub) { g.font = `10px ${F}`; g.fillText(sub, plotW + 6, y + 12); } };
    for (const l of this.o.levels ?? []) if (l.axisTag && l.price > this.yLo && l.price < this.yHi) tag(l.price, l.color ?? T.mute, lab(l.price));
    let cd: string | undefined; if (this.o.feed) { const left = last.t + sec - Date.now() / 1000; if (left > 0 && left <= sec) { const s = Math.floor(left); const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60; cd = hh ? `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`; } }
    tag(last.c, lastCol, this.scale === "percent" ? lab(last.c) : this.priceFmt(last.c), cd);
    if (this.scale !== "linear") { g.fillStyle = T.faint; g.font = `9px ${F}`; g.textBaseline = "alphabetic"; g.fillText(this.scale === "log" ? "LOG" : "%", plotW + 7, mainH - 4); }
    // time axis
    g.fillStyle = T.bg; g.fillRect(0, this.h - TAX, plotW, TAX); g.strokeStyle = T.line; g.beginPath(); g.moveTo(0, this.h - TAX + 0.5); g.lineTo(this.w, this.h - TAX + 0.5); g.stroke();
    g.fillStyle = T.mute; g.font = `10.5px ${F}`; g.textAlign = "center"; g.textBaseline = "middle"; for (const [i, l] of tt) { const x = this.xOf(i); if (x > 24 && x < plotW - 24) g.fillText(l, x, this.h - TAX / 2); }
    // lower panes
    this.panes = [];
    pn.forEach((it, k) => {
      const top = mainH + k * ph; const p = it.out.pane!; let lo = p.min ?? Infinity, hi = p.max ?? -Infinity;
      const scan = (arr?: number[]) => { if (!arr) return; for (let i = i0; i <= i1; i++) { const v = arr[i]; if (Number.isFinite(v)) { if (p.min == null) lo = Math.min(lo, v); if (p.max == null) hi = Math.max(hi, v); } } };
      for (const l of p.lines) scan(l.values); scan(p.hist); if (p.hist && p.min == null) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi === lo) { lo = Number.isFinite(lo) ? lo - 1 : 0; hi = Number.isFinite(hi) ? hi + 1 : 1; }
      const pad = p.min == null || p.max == null ? (hi - lo) * 0.08 : 0; if (p.max == null) hi += pad; if (p.min == null) lo -= pad;
      const y = (v: number) => top + 16 + (1 - (v - lo) / (hi - lo)) * (ph - 22);
      this.panes.push({ key: it.key, top, h: ph, lo, hi, out: it.out, label: it.label });
      g.strokeStyle = T.line; g.beginPath(); g.moveTo(0, top + 0.5); g.lineTo(this.w, top + 0.5); g.stroke();
      g.save(); g.beginPath(); g.rect(0, top + 1, plotW, ph - 1); g.clip();
      for (const gd of p.guides ?? []) { if (gd < lo || gd > hi) continue; const yy = Math.round(y(gd)) + 0.5; g.strokeStyle = T.grid; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(0, yy); g.lineTo(plotW, yy); g.stroke(); g.setLineDash([]); }
      if (p.hist) { const y0 = y(Math.max(lo, 0)); for (let i = i0; i <= i1; i++) { const v = p.hist[i]; if (!Number.isFinite(v)) continue; const up = p.histUp ? p.histUp[i] : v >= 0; g.fillStyle = up ? T.upFill : T.downFill; const yy = y(v); g.fillRect(this.xOf(i) - cw / 2, Math.min(yy, y0), cw, Math.max(1, Math.abs(y0 - yy))); } }
      for (const l of p.lines) this.series(l.values, i0, i1, l.color, l.width ?? 1.3, l.dash, y);
      g.restore();
      const fmt = p.format === "compact" ? formatCompact : p.format === "int" ? (v: number) => v.toFixed(0) : formatNum;
      g.fillStyle = T.bg; g.fillRect(plotW + 1, top + 1, AX - 1, ph - 1); g.font = `10px ${F}`; g.textAlign = "left"; g.textBaseline = "middle"; g.fillStyle = T.faint;
      g.fillText(fmt(hi), plotW + 7, top + 12); g.fillText(fmt(lo), plotW + 7, top + ph - 8);
      const ci = this.inside && this.mx >= 0 && this.mx < plotW ? Math.round(this.iOfX(this.mx)) : this.raw.length - 1; const ii = Math.max(0, Math.min(this.raw.length - 1, ci));
      let lx = 8; g.textBaseline = "top"; g.font = `11px ${F}`; g.fillStyle = T.mute; g.fillText(it.label, lx, top + 4); lx += g.measureText(it.label).width + 8;
      for (const l of p.lines) { const v = l.values[ii]; const s = fmt(v); g.fillStyle = l.color; g.fillText(s, lx, top + 4); lx += g.measureText(s).width + 8; }
    });
    // crosshair
    if (this.inside && this.mx >= 0 && this.mx < plotW && this.my >= 0 && this.my < this.h - TAX && !this.act?.k.match(/^(pinch)$/)) {
      const i = Math.round(this.iOfX(this.mx)); const x = Math.round(this.xOf(i)) + 0.5; const y = Math.round(this.my) + 0.5;
      g.strokeStyle = T.mute; g.globalAlpha = 0.7; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, this.h - TAX); g.moveTo(0, y); g.lineTo(plotW, y); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
      g.font = `600 10.5px ${F}`; g.textBaseline = "middle";
      if (this.my < mainH) { const v = this.vOfY(this.my); g.fillStyle = T.fg; g.fillRect(plotW + 1, y - 8.5, AX - 1, 17); g.fillStyle = T.bg; g.textAlign = "left"; g.fillText(lab(v), plotW + 6, y); }
      else { const pg = this.panes.find((q) => this.my > q.top && this.my < q.top + q.h); if (pg) { const v = pg.lo + (1 - (this.my - pg.top - 16) / (pg.h - 22)) * (pg.hi - pg.lo); g.fillStyle = T.fg; g.fillRect(plotW + 1, y - 8.5, AX - 1, 17); g.fillStyle = T.bg; g.textAlign = "left"; g.fillText(formatNum(v), plotW + 6, y); } }
      const ts = formatTime(this.tOfI(i), sec); g.font = `600 10.5px ${F}`; const tw = g.measureText(ts).width + 12; const tx = Math.max(tw / 2, Math.min(plotW - tw / 2, x));
      g.fillStyle = T.fg; g.fillRect(tx - tw / 2, this.h - TAX + 1, tw, TAX - 1); g.fillStyle = T.bg; g.textAlign = "center"; g.fillText(ts, tx, this.h - TAX / 2 + 0.5);
    }
    this.renderLegend();
  }

  private series(v: number[], i0: number, i1: number, color: string, width: number, dash: number[] | undefined, y: (v: number) => number) {
    const g = this.g; g.strokeStyle = color; g.lineWidth = width; g.lineJoin = "round"; g.setLineDash(dash ?? []); g.beginPath(); let on = false;
    for (let i = i0; i <= i1; i++) { const val = v[i]; if (!Number.isFinite(val)) { on = false; continue; } const yy = y(val), x = this.xOf(i); if (on) g.lineTo(x, yy); else { g.moveTo(x, yy); on = true; } }
    g.stroke(); g.setLineDash([]); g.lineWidth = 1;
  }

  private timeTicks(sec: number): [number, string][] {
    const { plotW } = this.geo(); const minPx = 84; const spanSec = (minPx / this.bw) * sec;
    const units = [60, 300, 900, 1800, 3600, 7200, 14400, 21600, 43200, 86400, 172800, 432000, 604800, 86400 * 14, 86400 * 30, 86400 * 91, 86400 * 182, 86400 * 365];
    const unit = units.find((u) => u >= spanSec && u >= sec) ?? units[units.length - 1];
    const out: [number, string][] = []; const i0 = Math.floor(this.right - plotW / this.bw) - 1, i1 = Math.ceil(this.right) + 1; let prev = -Infinity;
    for (let i = Math.max(0, i0); i <= Math.min(this.disp.length - 1, i1); i++) {
      const t = this.disp[i].t; let k: number;
      if (unit >= 86400 * 28) { const d = new Date(t * 1000); const months = Math.round(unit / (86400 * 30.4)); k = Math.floor((d.getUTCFullYear() * 12 + d.getUTCMonth()) / months); }
      else k = Math.floor(t / unit);
      if (k !== prev && prev !== -Infinity) out.push([i, formatTick(t, unit)]); prev = k;
    }
    return out;
  }

  private renderLegend() {
    if (this.o.legend === false) { this.legendEl.innerHTML = ""; return; }
    const r = this.raw; if (!r.length) { this.legendEl.innerHTML = this.o.symbol ? `<div><b>${esc(this.o.symbol)}</b> <span class="dt-m">${esc(this.interval)}</span></div>` : ""; return; }
    const { plotW } = this.geo(); const ci = this.inside && this.mx >= 0 && this.mx < plotW ? Math.round(this.iOfX(this.mx)) : r.length - 1; const i = Math.max(0, Math.min(r.length - 1, ci)); const k = r[i]; const prev = r[i - 1]?.c ?? k.o;
    const ch = ((k.c - prev) / prev) * 100; const col = k.c >= k.o ? "var(--dt-up)" : "var(--dt-down)"; const f = this.priceFmt;
    const narrow = this.w < 520;
    let html = `<div>${this.o.symbol ? `<b>${esc(this.o.symbol)}</b> <span class="dt-m">${esc(this.interval)}</span> ` : ""}<span style="color:${col}">${narrow ? "" : `<span class="dt-m">O</span> ${f(k.o)} <span class="dt-m">H</span> ${f(k.h)} <span class="dt-m">L</span> ${f(k.l)} `}<span class="dt-m">C</span> ${f(k.c)} ${ch >= 0 ? "+" : ""}${ch.toFixed(2)}%</span>${narrow ? "" : ` <span class="dt-m">V</span> ${formatCompact(k.v)}`}</div>`;
    for (const it of this.ind) if (it.place === "price") {
      const vals = (it.out.lines ?? []).filter((l) => !/ (up|low)$/.test(l.label)).map((l) => `<span style="color:${l.color}">${f(l.values[i])}</span>`).join(" ");
      html += `<div class="dt-ind"><span class="dt-m">${esc(it.label)}</span> ${vals}${this.tb ? `<button class="dt-x" data-k="${esc(it.key)}" aria-label="Remove ${esc(it.label)}">×</button>` : ""}</div>`;
    }
    if (this.legendEl.innerHTML !== html) this.legendEl.innerHTML = html;
  }

  private drawShape(d: Drawing, selected: boolean, plotW: number, mainH: number) {
    const g = this.g, T = this.th; const col = d.color ?? T.fg; const pts = d.points.map((p) => this.sp(p));
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = d.width ?? 1.5; g.setLineDash(DASH[d.dash ?? 0]);
    const ext = (a: XY, b: XY, both: boolean) => { const dx = b.x - a.x, dy = b.y - a.y; if (Math.abs(dx) < 1e-6) return [a, { x: b.x, y: dy > 0 ? mainH : 0 }]; const k = dy / dx; const xr = dx >= 0 ? plotW : 0; const end = { x: xr, y: a.y + k * (xr - a.x) }; if (!both) return [a, end]; const xl = dx >= 0 ? 0 : plotW; return [{ x: xl, y: a.y + k * (xl - a.x) }, end]; };
    const line = (a: XY, b: XY) => { g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); };
    switch (d.kind) {
      case "trend": if (pts[1]) line(pts[0], pts[1]); break;
      case "ray": if (pts[1]) { const [a, b] = ext(pts[0], pts[1], false); line(a, b); } break;
      case "extended": if (pts[1]) { const [a, b] = ext(pts[0], pts[1], true); line(a, b); } break;
      case "arrow": if (pts[1]) { const [a, b] = pts; line(a, b); const ang = Math.atan2(b.y - a.y, b.x - a.x), s = 9; g.setLineDash([]); g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - s * Math.cos(ang - 0.45), b.y - s * Math.sin(ang - 0.45)); g.lineTo(b.x - s * Math.cos(ang + 0.45), b.y - s * Math.sin(ang + 0.45)); g.closePath(); g.fill(); } break;
      case "hline": case "hray": { const y = Math.round(pts[0].y) + 0.5; line({ x: d.kind === "hray" ? pts[0].x : 0, y }, { x: plotW, y }); g.setLineDash([]); g.font = `600 10px ${T.font}`; const txt = d.text ? `${d.text} · ${this.priceFmt(d.points[0].p)}` : this.priceFmt(d.points[0].p); const tw = g.measureText(txt).width + 8; g.fillStyle = col; g.fillRect(plotW - tw - 4, y - 8, tw, 16); g.fillStyle = T.bg; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(txt, plotW - tw, y + 0.5); break; }
      case "vline": { const x = Math.round(pts[0].x) + 0.5; line({ x, y: 0 }, { x, y: mainH }); break; }
      case "rect": if (pts[1]) { const x = Math.min(pts[0].x, pts[1].x), y = Math.min(pts[0].y, pts[1].y), w = Math.abs(pts[1].x - pts[0].x), h = Math.abs(pts[1].y - pts[0].y); g.globalAlpha = 0.12; g.fillRect(x, y, w, h); g.globalAlpha = 1; g.strokeRect(x, y, w, h); } break;
      case "fib": if (pts[1]) { const [a, b] = d.points; const x0 = Math.min(pts[0].x, pts[1].x), x1 = Math.max(pts[0].x, pts[1].x, plotW); g.font = `10px ${T.font}`; g.textBaseline = "bottom"; g.textAlign = "left";
        FIB.forEach((f) => { const p = b.p + (a.p - b.p) * f; const y = Math.round(this.yOf(p)) + 0.5; g.globalAlpha = f === 0 || f === 1 ? 1 : 0.7; line({ x: x0, y }, { x: x1, y }); g.globalAlpha = 1; g.fillText(`${f} · ${this.priceFmt(p)}`, x0 + 4, y - 2); });
        g.setLineDash([2, 3]); g.globalAlpha = 0.5; line(pts[0], pts[1]); g.globalAlpha = 1; } break;
      case "range": if (pts[1]) this.rangeBox(d.points[0], d.points[1], plotW, false); break;
      case "text": { g.setLineDash([]); g.font = `12px ${T.font}`; g.textAlign = "left"; g.textBaseline = "middle"; const txt = d.text || "Text"; const tw = g.measureText(txt).width; g.fillStyle = T.bg; g.globalAlpha = 0.85; g.fillRect(pts[0].x - 4, pts[0].y - 10, tw + 8, 20); g.globalAlpha = 1; g.fillStyle = col; g.fillText(txt, pts[0].x, pts[0].y); break; }
    }
    g.setLineDash([]); g.lineWidth = 1;
    if (selected && !this.o.readOnly) for (const p of pts) { g.fillStyle = T.bg; g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); g.arc(p.x, p.y, 4.5, 0, Math.PI * 2); g.fill(); g.stroke(); g.lineWidth = 1; }
  }

  private rangeBox(a: Point, b: Point, plotW: number, live: boolean) {
    const g = this.g, T = this.th; const A = this.sp(a), B = this.sp(b); const up = b.p >= a.p; const col = up ? T.up : T.down;
    const x = Math.min(A.x, B.x), y = Math.min(A.y, B.y), w = Math.max(1, Math.abs(B.x - A.x)), h = Math.max(1, Math.abs(B.y - A.y));
    g.fillStyle = col; g.globalAlpha = 0.12; g.fillRect(x, y, w, h); g.globalAlpha = 1; g.strokeStyle = col; g.setLineDash(live ? [4, 3] : []); g.strokeRect(x + 0.5, y + 0.5, w, h); g.setLineDash([]);
    const dp = b.p - a.p, pct = (dp / a.p) * 100; const nb = Math.round(this.iOfT(b.t) - this.iOfT(a.t));
    const txt = `${dp >= 0 ? "+" : ""}${this.priceFmt(dp)} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%) · ${nb} bars · ${formatDuration(b.t - a.t)}`;
    g.font = `600 10.5px ${T.font}`; const tw = g.measureText(txt).width + 12; const lx = Math.max(2, Math.min(plotW - tw - 2, x + w / 2 - tw / 2)); const ly = up ? y - 22 : y + h + 4;
    g.fillStyle = col; g.fillRect(lx, ly, tw, 18); g.fillStyle = T.bg; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(txt, lx + 6, ly + 9.5);
  }

  /* ------------------------------------------------------------------ interaction ------------------------------------------------------------------ */
  private hit(x: number, y: number): { d: Drawing; anchor: number } | null {
    const { plotW, mainH } = this.geo(); if (x > plotW || y > mainH) return null;
    for (let k = this.draws.length - 1; k >= 0; k--) {
      const d = this.draws[k]; if (d.hidden) continue; const pts = d.points.map((p) => this.sp(p));
      if (d.id === this.sel) { const a = pts.findIndex((p) => Math.hypot(p.x - x, p.y - y) < 8); if (a >= 0) return { d, anchor: a }; }
      let near = false;
      switch (d.kind) {
        case "trend": case "arrow": near = !!pts[1] && distSeg(x, y, pts[0], pts[1]) < 6; break;
        case "ray": case "extended": { if (!pts[1]) break; const dx = pts[1].x - pts[0].x, dy = pts[1].y - pts[0].y; const L = Math.hypot(dx, dy) || 1; const far = { x: pts[0].x + (dx / L) * 1e4, y: pts[0].y + (dy / L) * 1e4 }; const back = d.kind === "extended" ? { x: pts[0].x - (dx / L) * 1e4, y: pts[0].y - (dy / L) * 1e4 } : pts[0]; near = distSeg(x, y, back, far) < 6; break; }
        case "hline": near = Math.abs(y - pts[0].y) < 6; break;
        case "hray": near = Math.abs(y - pts[0].y) < 6 && x >= pts[0].x - 6; break;
        case "vline": near = Math.abs(x - pts[0].x) < 6; break;
        case "rect": case "range": case "fib": { if (!pts[1]) break; const x0 = Math.min(pts[0].x, pts[1].x), x1 = d.kind === "fib" ? Math.max(pts[0].x, pts[1].x, plotW) : Math.max(pts[0].x, pts[1].x), y0 = Math.min(pts[0].y, pts[1].y), y1 = Math.max(pts[0].y, pts[1].y); near = x >= x0 - 5 && x <= x1 + 5 && y >= y0 - 5 && y <= y1 + 5; break; }
        case "text": { this.g.font = `12px ${this.th.font}`; const tw = this.g.measureText(d.text || "Text").width; near = x >= pts[0].x - 6 && x <= pts[0].x + tw + 6 && Math.abs(y - pts[0].y) < 12; break; }
      }
      if (near) return { d, anchor: -1 };
    }
    return null;
  }
  private local(e: PointerEvent | WheelEvent | MouseEvent): XY { const r = this.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  private select(id: string | null) { if (this.sel === id) return; this.sel = id; this.mark(); this.emit("select", id ? this.draws.find((d) => d.id === id) ?? null : null); }
  private commit(d: Drawing) {
    this.draws = [...this.draws.filter((x) => x.id !== d.id), d]; this.draft = null; this.select(d.id); this.emit("drawings", this.getDrawings());
    if (d.kind === "text" && !d.text) this.editText(d);
    if (!this.o.stickyTool) this.setTool("cursor");
  }
  private editText(d: Drawing) {
    this.textEditor?.remove(); const p = this.sp(d.points[0]); const inp = document.createElement("input"); inp.className = "dt-text"; inp.value = d.text ?? ""; inp.placeholder = "Text"; inp.maxLength = 140;
    inp.style.left = `${Math.max(0, p.x - 6)}px`; inp.style.top = `${Math.max(0, p.y - 13)}px`; this.stage.appendChild(inp); this.textEditor = inp; inp.focus();
    const done = (save: boolean) => { if (this.textEditor !== inp) return; this.textEditor = null; inp.remove(); if (save) { d.text = inp.value.trim() || "Text"; this.mark(); this.emit("drawings", this.getDrawings()); } this.root.focus(); };
    inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") done(true); if (e.key === "Escape") done(false); });
    inp.addEventListener("blur", () => done(true));
  }

  private bind() {
    const cv = this.cv;
    cv.style.touchAction = this.o.touchAction ?? "none";
    cv.addEventListener("pointerdown", (e) => this.onDown(e));
    cv.addEventListener("pointermove", (e) => this.onMove(e));
    cv.addEventListener("pointerup", (e) => this.onUp(e));
    cv.addEventListener("pointercancel", (e) => { this.ptrs.delete(e.pointerId); this.act = null; this.mark(); });
    cv.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && !this.act) { this.inside = false; this.mark(); this.emit("crosshair", null); } });
    cv.addEventListener("wheel", (e) => this.onWheel(e), { passive: false });
    cv.addEventListener("dblclick", (e) => { const { x, y } = this.local(e); const { plotW } = this.geo(); if (x > plotW) { this.yAuto = true; this.mark(); return; } const h = this.hit(x, y); if (h && h.d.kind === "text" && !this.o.readOnly) this.editText(h.d); else if (y > this.h - TAX) this.fit(); });
    cv.addEventListener("contextmenu", (e) => { if (this.o.tool !== "cursor" || this.draft) { e.preventDefault(); this.draft = null; this.act = null; this.setTool("cursor"); } });
    this.root.addEventListener("keydown", (e) => this.onKey(e));
    this.legendEl.addEventListener("click", (e) => { const k = (e.target as HTMLElement).closest<HTMLElement>(".dt-x")?.dataset.k; if (k) this.removeIndicator(k); });
  }
  private onDown(e: PointerEvent) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    this.root.focus({ preventScroll: true }); const p = this.local(e); this.ptrs.set(e.pointerId, p); this.cv.setPointerCapture(e.pointerId);
    this.mx = p.x; this.my = p.y; this.inside = true;
    const { plotW, mainH } = this.geo(); const base: Act = { k: "pan", x0: p.x, y0: p.y, right0: this.right, bw0: this.bw, lo0: this.yLo, hi0: this.yHi };
    if (this.ptrs.size === 2) { const [a, b] = [...this.ptrs.values()]; this.draft = null; this.act = { ...base, k: "pinch", dist0: Math.hypot(a.x - b.x, a.y - b.y), x0: (a.x + b.x) / 2 }; return; }
    if (p.x > plotW) { this.act = { ...base, k: "yscale" }; this.yAuto = false; return; }
    if (p.y > this.h - TAX) { this.act = { ...base, k: "xscale" }; return; }
    const tool = this.tool;
    if (this.act?.k === "place" && this.draft) { // second click of click-click placement
      const pt = this.snap(p.x, p.y); this.draft.points[this.draft.points.length - 1] = pt; const d = this.draft; this.act = null; this.commit(d); this.mark(); return; }
    if (p.y < mainH && (tool === "measure" || (tool === "cursor" && e.shiftKey))) { const pt = this.toPt(p.x, p.y); this.measure = [pt, { ...pt }]; this.act = { ...base, k: "measure" }; this.mark(); return; }
    if (p.y < mainH && tool !== "cursor" && tool !== "measure" && !this.o.readOnly) {
      const pt = this.snap(p.x, p.y); const kind = tool as DrawingKind; const n = DRAWING_POINTS[kind];
      const d: Drawing = { id: uid(), kind, points: n === 1 ? [pt] : [pt, { ...pt }] };
      if (n === 1) { this.commit(d); this.mark(); return; }
      this.draft = d; this.act = { ...base, k: "place", d }; this.mark(); return;
    }
    if (this.measure) { this.measure = null; this.mark(); }
    const h = !this.o.readOnly ? this.hit(p.x, p.y) : null;
    if (h) { this.select(h.d.id); if (!h.d.locked) this.act = { ...base, k: h.anchor >= 0 ? "anchor" : "move", d: h.d, ai: h.anchor, orig: { ...h.d, points: h.d.points.map((q) => ({ ...q })) } }; return; }
    this.select(null); this.act = base; this.cv.style.cursor = "grabbing";
  }
  private onMove(e: PointerEvent) {
    const p = this.local(e); if (this.ptrs.has(e.pointerId)) this.ptrs.set(e.pointerId, p);
    this.mx = p.x; this.my = p.y; this.inside = true; const a = this.act; const { plotW, mainH } = this.geo();
    if (a) {
      const dx = p.x - a.x0, dy = p.y - a.y0; if (Math.abs(dx) + Math.abs(dy) > 3) a.moved = true;
      switch (a.k) {
        case "pinch": { const [q1, q2] = [...this.ptrs.values()]; if (q1 && q2 && a.dist0) { const f = Math.hypot(q1.x - q2.x, q1.y - q2.y) / a.dist0; const mid = (q1.x + q2.x) / 2; const i = a.right0 - (plotW - a.x0) / a.bw0 + 0.5; this.bw = Math.max(1.2, Math.min(80, a.bw0 * f)); this.right = i + (plotW - mid) / this.bw - 0.5; this.clamp(); } break; }
        case "pan": this.right = a.right0 - dx / this.bw; this.clamp(); if (!this.yAuto) { const k = (a.hi0 - a.lo0) / (mainH - 16); this.yLo = a.lo0 + dy * k; this.yHi = a.hi0 + dy * k; } break;
        case "yscale": { const f = Math.exp(dy / 200); const mid = (a.lo0 + a.hi0) / 2, half = ((a.hi0 - a.lo0) / 2) * f; this.yLo = mid - half; this.yHi = mid + half; break; }
        case "xscale": { const f = Math.exp(-dx / 200); this.bw = Math.max(1.2, Math.min(80, a.bw0 * f)); this.right = a.right0; this.clamp(); break; }
        case "measure": if (this.measure) this.measure[1] = this.toPt(p.x, p.y); break;
        case "place": if (this.draft) { const pt = this.snap(p.x, p.y); this.draft.points[this.draft.points.length - 1] = e.shiftKey && this.draft.kind !== "rect" ? { t: pt.t, p: this.draft.points[0].p } : pt; } break;
        case "anchor": if (a.d && a.ai != null) { a.d.points[a.ai] = this.snap(p.x, p.y); } break;
        case "move": if (a.d && a.orig) { const di = dx / this.bw; const sec = this.sec(); a.d.points = a.orig.points.map((q) => { const y = this.yOf(q.p) + dy; return { t: Math.round(q.t + di * sec), p: +this.vOfY(y).toPrecision(10) }; }); } break;
      }
      if (a.k === "pan" && (dx || dy) && this.right < this.visRange()[0] + 0) { /* noop */ }
    } else {
      const h = this.tool === "cursor" && !this.o.readOnly ? this.hit(p.x, p.y) : null;
      this.cv.style.cursor = p.x > plotW ? "ns-resize" : p.y > this.h - TAX ? "ew-resize" : this.tool !== "cursor" ? "crosshair" : h ? (h.anchor >= 0 ? "move" : "pointer") : "crosshair";
    }
    if (this.o.autoHistory !== false && this.visRange()[0] < 10 && this.raw.length) void this.loadMore();
    this.mark();
    if (p.x < plotW && p.y < this.h - TAX) { const i = Math.round(this.iOfX(p.x)); this.emit("crosshair", { t: this.tOfI(i), price: this.vOfY(p.y), bar: this.raw[i] ?? null, x: p.x, y: p.y }); }
  }
  private onUp(e: PointerEvent) {
    this.ptrs.delete(e.pointerId); const a = this.act; if (!a) return; this.cv.style.cursor = "";
    if (a.k === "pinch") { this.act = null; return; }
    if (a.k === "place") { if (a.moved && this.draft) { const d = this.draft; this.act = null; this.commit(d); } /* else: wait for the second click */ this.mark(); return; }
    if ((a.k === "move" || a.k === "anchor") && a.moved) this.emit("drawings", this.getDrawings());
    if (a.k === "measure" && !a.moved) this.measure = null;
    if (e.pointerType !== "mouse") this.inside = false;
    this.act = null; this.mark();
  }
  private onWheel(e: WheelEvent) {
    const zoomKey = e.ctrlKey || e.metaKey; if (this.o.wheel === "modifier" && !zoomKey) return;
    e.preventDefault(); const p = this.local(e); const { plotW } = this.geo();
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) { this.right += (e.shiftKey ? e.deltaY : e.deltaX) / this.bw; this.clamp(); this.mark(); return; }
    if (p.x > plotW) { this.yAuto = false; const f = Math.exp(e.deltaY / 400); const mid = (this.yLo + this.yHi) / 2, half = ((this.yHi - this.yLo) / 2) * f; this.yLo = mid - half; this.yHi = mid + half; this.mark(); return; }
    this.zoom(Math.exp(-e.deltaY / (zoomKey ? 120 : 300)), Math.min(p.x, plotW));
    if (this.visRange()[0] < 10) void this.loadMore();
  }
  private onKey(e: KeyboardEvent) {
    if (e.target !== this.root) return;
    const k = e.key; let used = true;
    if (k === "ArrowLeft") this.pan(-Math.max(1, 40 / this.bw)); else if (k === "ArrowRight") this.pan(Math.max(1, 40 / this.bw));
    else if (k === "+" || k === "=" || k === "ArrowUp") this.zoom(1.2); else if (k === "-" || k === "ArrowDown") this.zoom(1 / 1.2);
    else if (k === "Home" || k === "0") this.fit();
    else if ((k === "Delete" || k === "Backspace") && this.sel && !this.o.readOnly) this.removeDrawing(this.sel);
    else if (k === "Escape") { this.draft = null; this.act = null; this.measure = null; this.select(null); if (this.tool !== "cursor") this.setTool("cursor"); this.mark(); }
    else used = false;
    if (used) { e.preventDefault(); if (this.visRange()[0] < 10) void this.loadMore(); }
  }
}

function clean(bars: readonly Bar[]): Bar[] {
  const out: Bar[] = []; let lastT = -Infinity;
  for (const b of [...bars].sort((a, c) => a.t - c.t)) { if (![b.t, b.o, b.h, b.l, b.c].every(Number.isFinite)) continue; const v = Number.isFinite(b.v) ? b.v : 0; const bar = { t: b.t, o: b.o, h: Math.max(b.h, b.o, b.c), l: Math.min(b.l, b.o, b.c), c: b.c, v }; if (b.t === lastT) out[out.length - 1] = bar; else out.push(bar); lastT = b.t; }
  return out;
}

/** Create a terminal inside `el`. Shorthand for `new Terminal(el, options)`. */
export function createTerminal(el: HTMLElement | string, options?: TerminalOptions): Terminal {
  const node = typeof el === "string" ? document.querySelector<HTMLElement>(el) : el; if (!node) throw new Error(`deskr-terminal: element ${String(el)} not found`);
  return new Terminal(node, options);
}
