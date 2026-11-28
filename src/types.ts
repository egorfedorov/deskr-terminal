/** A single OHLCV bar. `t` is the bar's open time in **seconds** since the Unix epoch (UTC). */
export interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/** Bar intervals understood by the built-in feeds. Custom feeds may use any string plus `intervalSeconds`. */
export type Interval = "1m" | "3m" | "5m" | "15m" | "30m" | "1h" | "2h" | "4h" | "6h" | "12h" | "1d" | "1w";

export const INTERVAL_SEC: Record<Interval, number> = {
  "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "2h": 7200, "4h": 14400, "6h": 21600, "12h": 43200, "1d": 86400, "1w": 604800,
};

/** Live-stream health reported by the built-in feeds: pushed in real time, reconnecting, REST polling, or no network. */
export type FeedStatus = "live" | "reconnecting" | "polling" | "offline";

export interface FeedRequest {
  symbol: string;
  interval: string;
  /** How many bars to return (the feed may return fewer). */
  limit: number;
  /** Only bars that open before this time (seconds). Used to load history to the left. */
  before?: number;
}

/**
 * A data-feed adapter. Implement `load` (history) and optionally `subscribe` (live updates).
 * The terminal never talks to the network on its own; everything goes through the adapter you pass in.
 */
export interface DataFeed {
  /** Bars sorted by time, oldest first. */
  load(req: FeedRequest, signal?: AbortSignal): Promise<Bar[]>;
  /** Push the forming bar (same `t` = replace, newer `t` = append). Return an unsubscribe function. */
  subscribe?(req: Omit<FeedRequest, "limit" | "before">, onBar: (bar: Bar) => void, onError?: (e: unknown) => void, onStatus?: (s: FeedStatus) => void): () => void;
  /** Seconds per bar for an interval string (defaults to INTERVAL_SEC). */
  intervalSeconds?(interval: string): number;
}

export type ChartType = "candles" | "hollow" | "heikin" | "bars" | "line" | "area" | "baseline";
export const CHART_TYPES: ChartType[] = ["candles", "hollow", "heikin", "bars", "line", "area", "baseline"];
export type Scale = "linear" | "log" | "percent";

export interface Point { t: number; p: number }
export type DrawingKind = "trend" | "ray" | "extended" | "hline" | "hray" | "vline" | "rect" | "fib" | "arrow" | "text" | "range";
export type Tool = "cursor" | "measure" | DrawingKind;
export const DRAWING_POINTS: Record<DrawingKind, number> = { trend: 2, ray: 2, extended: 2, hline: 1, hray: 1, vline: 1, rect: 2, fib: 2, arrow: 2, text: 1, range: 2 };

/** Drawings live in time/price space, so they survive zoom, resize and interval changes. Plain JSON: safe to store. */
export interface Drawing {
  id: string;
  kind: DrawingKind;
  points: Point[];
  color?: string;
  width?: 1 | 2 | 3;
  dash?: 0 | 1 | 2;
  text?: string;
  locked?: boolean;
  hidden?: boolean;
}

export interface Level { price: number; label?: string; color?: string; dash?: number[]; axisTag?: boolean }
export interface Band { lo: number; hi: number; color: string }
export interface Marker { t: number; position: "below" | "above"; color?: string; text?: string }

export interface Theme {
  bg: string; grid: string; line: string; fg: string; mute: string; faint: string;
  up: string; down: string; info: string; warn: string; violet: string;
  upFill: string; downFill: string; font: string;
}

/** Coordinates handed to custom layers. */
export interface LayerApi {
  xOfTime(t: number): number;
  yOfPrice(p: number): number;
  priceOfY(y: number): number;
  barWidth: number;
  plotWidth: number;
  plotHeight: number;
  /** Visible time / price range */
  from: number; to: number; low: number; high: number;
  bars: readonly Bar[];
  theme: Theme;
  /** Pointer position in the price pane, or −1 when outside. */
  mouseX: number; mouseY: number;
}

/** A custom canvas layer (footprint, heatmap, your own signals …). `above` draws over candles and drawings. */
export interface Layer { id: string; above?: boolean; draw(ctx: CanvasRenderingContext2D, api: LayerApi): void }

export interface CrosshairInfo { t: number; price: number; bar: Bar | null; x: number; y: number }
