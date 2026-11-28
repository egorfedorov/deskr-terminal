<p align="center">
  <a href="https://terminal.deskr.trade"><img src="docs/demo.gif" alt="deskr-terminal: candles, indicators and drawing tools on live BTCUSDT data" width="840"></a>
</p>

<h1 align="center">deskr-terminal</h1>

<p align="center">
  A free, open-source trading chart terminal for your own site or app.<br>
  Candles, 21 indicators, drawing tools and a volume profile on one <code>&lt;canvas&gt;</code>. Zero dependencies, any framework, MIT licensed.
</p>

<p align="center">
  <a href="https://terminal.deskr.trade">Live demo</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/API.md">API</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

---

## Why

- **Free and open source, no watermark lock-in.** MIT license. The small "Powered by Deskr" link is on by default and you can turn it off with one option.
- **Zero runtime dependencies.** Plain TypeScript and Canvas 2D, about 22 KB gzipped for the minified script-tag build.
- **Bring your own data.** A tiny `DataFeed` interface. Sample adapters for Binance and OKX public market data are included (no API keys, straight from the browser).
- **A real terminal, not just a chart:** toolbar, drawing tools, indicators in lower panes, log and percent scales, Heikin Ashi, a volume profile, keyboard and touch support.
- **Your data stays yours.** The library makes no network calls on its own, has no telemetry and stores nothing.

It is the chart engine behind [Deskr](https://deskr.trade), extracted as a standalone package.

## Features

| | |
|---|---|
| **Chart types** | Candles, hollow candles, Heikin Ashi, OHLC bars, line, area, baseline |
| **Scales** | Linear, logarithmic, percent; drag the price axis to scale, double-click it to auto-fit |
| **Navigation** | Drag to pan, wheel / pinch / `+` `−` to zoom, drag the time axis, arrow keys, auto-load older history |
| **Indicators (21)** | EMA, SMA, WMA, EMA ribbon, Bollinger Bands, Keltner, Donchian, VWAP, Supertrend, Ichimoku · RSI, MACD, Stochastic, Stoch RSI, ATR, DMI/ADX, OBV, MFI, CCI, Williams %R, volume pane · add your own with `registerIndicator` |
| **Drawing tools** | Trend line, ray, extended line, horizontal line, horizontal ray, vertical line, rectangle, Fib retracement, price range, arrow, text, measure (or Shift + drag). Magnet snapping to OHLC. Move, edit anchors, delete |
| **Overlays** | Visible-range volume profile with POC, price levels, bands, buy/sell markers, custom canvas layers (heatmaps, footprints, your signals) |
| **Live data** | Feed `subscribe()` pushes the forming bar; built-in feeds reconnect by themselves, backfill missed bars after sleep or a network drop, and report a `status` event; a countdown shows time to bar close |
| **UI** | Built-in toolbar (optional), OHLCV legend, dark and light themes, PNG snapshot |
| **Builds** | ESM, CommonJS, UMD (script tag), TypeScript types, React wrapper |

## Quick start

### npm

```bash
npm install deskr-terminal
```

```ts
import { createTerminal, binanceFeed } from "deskr-terminal";

const terminal = createTerminal(document.getElementById("chart")!, {
  feed: binanceFeed(),           // public Binance klines, no key
  symbol: "BTCUSDT",
  interval: "1h",
  indicators: ["ema", "bb", "rsi", "macd"],
});
```

Give the container a height (for example `#chart { height: 520px }`).

### Script tag (CDN)

```html
<div id="chart" style="height:520px"></div>
<script src="https://terminal.deskr.trade/dist/deskr-terminal.umd.js"></script>
<script>
  DeskrTerminal.createTerminal("#chart", {
    feed: DeskrTerminal.binanceFeed(),
    symbol: "ETHUSDT",
    interval: "15m",
  });
</script>
```

Once the npm package is published, the same file is also on jsDelivr and unpkg:
`https://cdn.jsdelivr.net/npm/deskr-terminal/dist/deskr-terminal.umd.js`. For production, pin a version or self-host the file.

### React

```tsx
import { DeskrTerminal } from "deskr-terminal/react";
import { binanceFeed } from "deskr-terminal";

const feed = binanceFeed();

export function Chart() {
  return <DeskrTerminal feed={feed} symbol="BTCUSDT" interval="4h" indicators={["ema", "rsi"]} style={{ height: 520 }} />;
}
```

Works with Next.js: render it in a client component (`"use client"`).

### Your own data

```ts
import { createTerminal, type DataFeed } from "deskr-terminal";

const myFeed: DataFeed = {
  async load({ symbol, interval, limit, before }) {
    const r = await fetch(`/api/candles?symbol=${symbol}&tf=${interval}&limit=${limit}&before=${before ?? ""}`);
    return r.json(); // [{ t: 1735689600, o, h, l, c, v }, …] oldest first, t in seconds
  },
  subscribe({ symbol, interval }, onBar) {
    const ws = new WebSocket(`wss://example.com/${symbol}/${interval}`);
    ws.onmessage = (e) => onBar(JSON.parse(e.data));
    return () => ws.close();
  },
};

createTerminal("#chart", { feed: myFeed, symbol: "AAPL", interval: "1d" });
```

Or skip feeds entirely: `createTerminal(el, { bars })` and call `terminal.update(bar)` yourself.

## API at a glance

```ts
const t = createTerminal(el, options);

t.setSymbol("ETHUSDT"); t.setInterval("4h");
t.setChartType("heikin"); t.setScale("log"); t.setTheme("light");
t.addIndicator({ id: "ema", params: { length: 200 } }); t.removeIndicator("ema");
t.setTool("fib");                        // or "cursor", "trend", "hline", …
t.getDrawings(); t.setDrawings(saved);   // plain JSON, store it anywhere
t.setLevels([{ price: 64000, label: "Resistance", color: "#f0566a" }]);
t.setMarkers([{ t: 1735689600, position: "below", text: "Buy" }]);
t.addLayer({ id: "heat", draw(ctx, api) { /* api.xOfTime / api.yOfPrice */ } });
t.on("crosshair", (c) => …); t.on("drawings", (d) => save(d));
t.fit(); t.snapshot(); t.destroy();
```

Full reference: [docs/API.md](docs/API.md).

## Data sources and terms

The sample feeds read **public market data** (Binance `data-api.binance.vision`, OKX `www.okx.com/api/v5/market`) directly from the user's browser. No keys, no proxy. Check each exchange's terms for your use case and whether it is available in your users' regions. For production apps you will usually plug in your own feed.

## Browser support

Any browser with Canvas 2D and ES2020: current Chrome, Edge, Firefox and Safari, on desktop and mobile.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © 2026 Egor Fedorov. Made in Yakutia by the team behind [Deskr](https://deskr.trade). Not investment advice: this is charting software.
