import type { Bar, DataFeed, FeedRequest } from "../types";

export interface BinanceFeedOptions {
  /** REST base. Default: Binance's public market-data host (no key, CORS enabled). */
  rest?: string;
  /** WebSocket base. Default: Binance's public market-data stream. Set to `false` to poll instead. */
  ws?: string | false;
  /** Poll interval (ms) when WebSockets are off or fail. Default 5000. */
  pollMs?: number;
}

const IV = new Set(["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "6h", "8h", "12h", "1d", "3d", "1w"]);
const row = (k: unknown[]): Bar => ({ t: Math.floor(Number(k[0]) / 1000), o: +(k[1] as string), h: +(k[2] as string), l: +(k[3] as string), c: +(k[4] as string), v: +(k[5] as string) });

/**
 * Sample adapter: Binance spot klines, straight from the browser. Public market data only; no API key, nothing proxied.
 * Symbols look like `BTCUSDT`. Check Binance's terms for your use, and whether Binance is available where your users are.
 */
export function binanceFeed(opts: BinanceFeedOptions = {}): DataFeed {
  const rest = (opts.rest ?? "https://data-api.binance.vision").replace(/\/$/, "");
  const ws = opts.ws === false ? false : (opts.ws ?? "wss://data-stream.binance.vision").replace(/\/$/, "");
  const pollMs = opts.pollMs ?? 5000;
  const get = async (req: FeedRequest, signal?: AbortSignal): Promise<Bar[]> => {
    if (!IV.has(req.interval)) throw new Error(`binanceFeed: unsupported interval ${req.interval}`);
    const q = new URLSearchParams({ symbol: req.symbol.toUpperCase(), interval: req.interval, limit: String(Math.min(1000, Math.max(1, req.limit))) });
    if (req.before) q.set("endTime", String(req.before * 1000 - 1));
    const r = await fetch(`${rest}/api/v3/klines?${q}`, { signal });
    if (!r.ok) throw new Error(`binanceFeed: HTTP ${r.status}`);
    const j = (await r.json()) as unknown[][];
    return j.map(row);
  };
  return {
    load: get,
    subscribe(req, onBar, onError) {
      let dead = false, sock: WebSocket | null = null, timer: ReturnType<typeof setInterval> | null = null;
      const poll = () => { if (timer || dead) return; timer = setInterval(() => { get({ ...req, limit: 2 }).then((b) => { if (!dead) b.forEach(onBar); }).catch(onError); }, pollMs); };
      if (ws && typeof WebSocket !== "undefined") {
        try {
          sock = new WebSocket(`${ws}/ws/${req.symbol.toLowerCase()}@kline_${req.interval}`);
          sock.onmessage = (e) => { try { const k = JSON.parse(String(e.data)).k; if (k) onBar({ t: Math.floor(k.t / 1000), o: +k.o, h: +k.h, l: +k.l, c: +k.c, v: +k.v }); } catch (err) { onError?.(err); } };
          sock.onerror = () => { poll(); };
          sock.onclose = () => { if (!dead) poll(); };
        } catch { poll(); }
      } else poll();
      return () => { dead = true; if (timer) clearInterval(timer); if (sock) { sock.onclose = null; sock.close(); } };
    },
  };
}
