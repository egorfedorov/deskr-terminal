# API reference

```ts
import { createTerminal, Terminal, binanceFeed, okxFeed, staticFeed, demoBars, registerIndicator, ta } from "deskr-terminal";
import { DeskrTerminal } from "deskr-terminal/react";
```

## `createTerminal(el, options) → Terminal`

`el` is an element or a CSS selector. The terminal fills the element, so give it a height.

### Options

| Option | Type | Default | |
|---|---|---|---|
| `feed` | `DataFeed` | — | Where bars come from. Omit and pass `bars` / call `setData()` for static charts. |
| `symbol` | `string` | — | Symbol passed to the feed. |
| `interval` | `string` | `"1h"` | `1m 3m 5m 15m 30m 1h 2h 4h 6h 12h 1d 1w` for the built-in feeds. |
| `bars` | `Bar[]` | — | Initial bars (skips the first feed load). |
| `history` | `number` | `500` | Bars per history request. |
| `chartType` | `"candles" \| "hollow" \| "heikin" \| "bars" \| "line" \| "area" \| "baseline"` | `"candles"` | |
| `scale` | `"linear" \| "log" \| "percent"` | `"linear"` | |
| `theme` | `"dark" \| "light" \| Partial<Theme>` | `"dark"` | Colours and font. |
| `indicators` | `IndicatorSpec[]` | `[]` | `"rsi"` or `{ id: "ema", params: { length: 200 }, color: "#e9b44c" }`. |
| `drawings` | `Drawing[]` | `[]` | Saved drawings to restore. |
| `tool` | `Tool` | `"cursor"` | Active tool. |
| `magnet` | `boolean` | `true` | Snap drawing points to open / high / low / close. |
| `levels` | `Level[]` | — | Horizontal price levels with labels. |
| `bands` | `Band[]` | — | Shaded price ranges. |
| `markers` | `Marker[]` | — | Arrows above / below bars. |
| `layers` | `Layer[]` | — | Custom canvas layers. |
| `volume` | `boolean` | `true` | Volume histogram under the price. |
| `volumeProfile` | `boolean` | `false` | Visible-range volume profile with POC. |
| `toolbar` | `boolean` | `true` | Built-in toolbar. |
| `intervals` | `string[]` | `1m 5m 15m 1h 4h 1d` | Intervals in the toolbar. |
| `symbols` | `string[]` | — | Adds a symbol picker to the toolbar. |
| `legend` | `boolean` | `true` | OHLCV and indicator legend. |
| `watermark` | `string` | — | Faint text in the middle of the chart. |
| `attribution` | `boolean` | `true` | "Powered by Deskr" link. Set `false` to hide it. |
| `wheel` | `"zoom" \| "modifier"` | `"zoom"` | `"modifier"`: a plain wheel scrolls the page and Ctrl/⌘ + wheel zooms (good for charts inside long pages). |
| `readOnly` | `boolean` | `false` | Show drawings, disable editing. |
| `stickyTool` | `boolean` | `false` | Keep the drawing tool after placing a drawing. |
| `priceFormat` | `(p: number) => string` | auto | Custom price labels. |
| `autoHistory` | `boolean` | `true` | Load older bars when you scroll to the left edge. |
| `ariaLabel` | `string` | `"Price chart"` | Accessible name of the canvas. |
| `touchAction` | `"none" \| "pan-y"` | `"none"` | `"pan-y"` lets a vertical swipe on the chart scroll the page; horizontal drags and pinches still pan and zoom. |

### Methods

| Method | |
|---|---|
| `setData(bars)` | Replace all bars. |
| `update(bar)` | Same `t` as the last bar replaces it, a newer `t` appends. |
| `setSymbol(s)`, `setInterval(i)`, `setFeed(feed)` | Reload from the feed. Return promises. |
| `setChartType(t)`, `setScale(s)`, `setTheme(t)` | |
| `addIndicator(spec) → key`, `removeIndicator(keyOrId)`, `hasIndicator(id)` | |
| `setTool(tool)`, `setMagnet(on)`, `setVolumeProfile(on)`, `setAttribution(on)` | |
| `getDrawings()`, `setDrawings(d)`, `removeDrawing(id)`, `clearDrawings()` | Drawings are plain JSON. |
| `setLevels(l)`, `setBands(b)`, `setMarkers(m)` | |
| `addLayer(layer)`, `removeLayer(id)` | |
| `fit()`, `zoom(factor, x?)`, `pan(bars)` | |
| `snapshot() → string` | PNG data URL. |
| `resize()` | Called automatically through `ResizeObserver`. |
| `on(event, fn) → off` | See events. |
| `destroy()` | Removes the DOM, listeners, timers and the feed subscription. |

Getters: `symbol`, `interval`, `chartType`, `scale`, `tool`, `magnet`, `bars`, `indicators`, `theme`, `options`.

### Events

| Event | Payload |
|---|---|
| `crosshair` | `{ t, price, bar, x, y }` or `null` when the pointer leaves |
| `drawings` | `Drawing[]` after any add / move / edit / delete |
| `select` | the selected `Drawing` or `null` |
| `load` | `{ symbol, interval, bars }` after a feed load |
| `bar` | each live `Bar` |
| `status` | live-stream health from the feed: `"live"`, `"reconnecting"`, `"polling"` or `"offline"` (also on `t.feedStatus`) |
| `error` | feed or layer errors |
| `change` | `{ what }` when symbol, interval, chart type, scale, indicators, tool, magnet, theme or volume profile change |

## Types

```ts
interface Bar { t: number; o: number; h: number; l: number; c: number; v: number }   // t = open time, seconds, UTC

interface DataFeed {
  load(req: { symbol: string; interval: string; limit: number; before?: number }, signal?: AbortSignal): Promise<Bar[]>;
  subscribe?(req: { symbol: string; interval: string }, onBar: (b: Bar) => void, onError?: (e: unknown) => void, onStatus?: (s: FeedStatus) => void): () => void;
  intervalSeconds?(interval: string): number;
}
type FeedStatus = "live" | "reconnecting" | "polling" | "offline";


interface Drawing { id: string; kind: DrawingKind; points: { t: number; p: number }[]; color?: string; width?: 1 | 2 | 3; dash?: 0 | 1 | 2; text?: string; locked?: boolean; hidden?: boolean }
type DrawingKind = "trend" | "ray" | "extended" | "hline" | "hray" | "vline" | "rect" | "fib" | "arrow" | "text" | "range";
type Tool = "cursor" | "measure" | DrawingKind;

interface Level { price: number; label?: string; color?: string; dash?: number[]; axisTag?: boolean }
interface Band { lo: number; hi: number; color: string }
interface Marker { t: number; position: "below" | "above"; color?: string; text?: string }
interface Layer { id: string; above?: boolean; draw(ctx: CanvasRenderingContext2D, api: LayerApi): void }
interface LayerApi { xOfTime(t): number; yOfPrice(p): number; priceOfY(y): number; barWidth; plotWidth; plotHeight; from; to; low; high; bars; theme; mouseX; mouseY }
```

## Feeds

- `binanceFeed({ rest?, ws?, pollMs?, staleMs? })`: Binance spot klines (`BTCUSDT`), live over WebSocket.
- `okxFeed({ rest?, ws?, pollMs?, staleMs? })`: OKX candles (`BTC-USDT`, `BTC-USDT-SWAP`), live over OKX's public candle WebSocket.
- `liveStream(options)`: the reliable live layer both feeds use, for your own WebSocket feeds. It drops a socket that goes
  quiet for `staleMs` (default 30 s) and reopens it with exponential backoff and jitter (1 s → 30 s), polls REST every
  `pollMs` (default 5 s) while the socket is down, and on tab show, window focus, back online, back/forward restore or wake
  from sleep reads REST once to backfill every bar missed meanwhile. Bars never go back in time. Reports `onStatus`.
- `staticFeed(bars)`: bars you already have, with left paging.
- `demoBars(n, { seed, start, intervalSec, price })`: deterministic random-walk bars for demos and tests.

## Custom indicators

```ts
import { registerIndicator, ta } from "deskr-terminal";

registerIndicator({
  id: "hma", name: "Hull MA", place: "price", params: { length: 21 },
  calc: (s, p) => {
    const half = ta.wma(s.c, Math.round(p.length / 2)), full = ta.wma(s.c, p.length);
    const raw = half.map((v, i) => 2 * v - full[i]);
    return { lines: [{ label: `HMA ${p.length}`, color: "#b48cff", values: ta.wma(raw.map((v) => (Number.isFinite(v) ? v : 0)), Math.round(Math.sqrt(p.length))) }] };
  },
});
terminal.addIndicator("hma");
```

Rules: one value per bar, `NaN` until warm, no lookahead. `place: "pane"` returns `{ pane: { lines, hist?, guides?, min?, max? } }`.

`ta` exports: `sma ema rma wma stdev bb rsi atr vwap macd stoch stochRsi obv supertrend ichimoku keltner donchian dmi mfi willr cci highest lowest trueRange heikinAshi volumeProfile`.

## Custom layers

```ts
terminal.addLayer({
  id: "big-trades",
  above: true,
  draw(ctx, api) {
    for (const tr of myTrades) {
      ctx.fillStyle = tr.side === "buy" ? api.theme.up : api.theme.down;
      ctx.beginPath(); ctx.arc(api.xOfTime(tr.t), api.yOfPrice(tr.price), Math.sqrt(tr.size), 0, Math.PI * 2); ctx.fill();
    }
  },
});
```

## Keyboard

`←` `→` pan · `+` `−` (or `↑` `↓`) zoom · `0` / `Home` reset · `Delete` remove the selected drawing · `Esc` cancel / back to cursor · `Shift` + drag measure.
