# Changelog

## 0.1.1

- Reliable live data: the Binance and OKX feeds now share `liveStream`, which detects a silent socket, reconnects with
  exponential backoff and jitter, polls REST while the socket is down, and backfills every missed bar over REST when the
  tab is shown again, the window gets focus, the network comes back or the device wakes from sleep. Before, a dropped
  Binance socket fell back to polling for good and a sleeping tab could miss bars until a page reload.
- `okxFeed` streams candles over OKX's public WebSocket instead of polling.
- New `status` event and `terminal.feedStatus` (`live` / `reconnecting` / `polling` / `offline`); `subscribe` takes an
  optional fourth `onStatus` callback (backwards compatible). `liveStream`, `backoffMs` and `intervalSec` are exported.

## 0.1.0

First public release.

- Canvas chart engine: candles, hollow, Heikin Ashi, bars, line, area, baseline; linear, log and percent scales.
- Pan, zoom (wheel, pinch, keyboard, axis drag), auto-fit, crosshair with OHLCV legend, bar-close countdown.
- 21 built-in indicators (EMA, SMA, WMA, ribbon, Bollinger, Keltner, Donchian, VWAP, Supertrend, Ichimoku, RSI, MACD, Stochastic, Stoch RSI, ATR, DMI/ADX, OBV, MFI, CCI, Williams %R, volume pane) and `registerIndicator` for your own.
- Drawing tools: trend line, ray, extended line, horizontal line and ray, vertical line, rectangle, Fib retracement, price range, arrow, text, measure. Drawings are plain JSON in time/price space.
- Visible-range volume profile with POC, levels, bands, markers and custom canvas layers.
- Data-feed adapter interface, with sample Binance and OKX public feeds (no keys) and a static feed.
- Built-in toolbar, dark and light themes, React wrapper, ESM / CJS / UMD builds and TypeScript types.
