import type { Bar, DataFeed, FeedRequest } from "../types";
import { intervalSec, liveStream } from "./live";

const BAR: Record<string, string> = { "1m": "1m", "3m": "3m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1H", "2h": "2H", "4h": "4H", "6h": "6Hutc", "12h": "12Hutc", "1d": "1Dutc", "1w": "1Wutc" };

/**
 * Sample adapter: OKX public candles from the browser (no key). Symbols look like `BTC-USDT` (spot) or `BTC-USDT-SWAP` (perp).
 * Live updates are pushed over OKX's public candle WebSocket, with REST polling (default every 5 s) while it is down.
 */
export function okxFeed(opts: { rest?: string; ws?: string | false; pollMs?: number; staleMs?: number } = {}): DataFeed {
  const rest = (opts.rest ?? "https://www.okx.com").replace(/\/$/, "");
  const get = async (req: FeedRequest, signal?: AbortSignal): Promise<Bar[]> => {
    const bar = BAR[req.interval]; if (!bar) throw new Error(`okxFeed: unsupported interval ${req.interval}`);
    const path = req.before ? "history-candles" : "candles";
    const q = new URLSearchParams({ instId: req.symbol.toUpperCase(), bar, limit: String(Math.min(req.before ? 100 : 300, Math.max(1, req.limit))) });
    if (req.before) q.set("after", String(req.before * 1000));
    const r = await fetch(`${rest}/api/v5/market/${path}?${q}`, { signal });
    if (!r.ok) throw new Error(`okxFeed: HTTP ${r.status}`);
    const j = (await r.json()) as { code: string; msg?: string; data: string[][] };
    if (j.code !== "0") throw new Error(`okxFeed: ${j.msg || j.code}`);
    return j.data.map((k) => ({ t: Math.floor(+k[0] / 1000), o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })).reverse();
  };
  const ws = opts.ws === false ? false : (opts.ws ?? "wss://ws.okx.com:8443/ws/v5/business").replace(/\/$/, "");
  return {
    load: get,
    /** OKX candle channel (business socket, app-level ping every 20 s) with stale detection, backoff reconnect, REST backfill and polling fallback. */
    subscribe(req, onBar, onError, onStatus) {
      const bar = BAR[req.interval]; const instId = req.symbol.toUpperCase();
      return liveStream({
        req, intervalSec: intervalSec(req.interval), pollMs: opts.pollMs ?? 5000, staleMs: opts.staleMs ?? 30_000, onBar, onError, onStatus,
        connect: ws && bar ? () => new WebSocket(ws) : null,
        onOpen: (s) => { s.send(JSON.stringify({ op: "subscribe", args: [{ channel: `candle${bar}`, instId }] })); const id = setInterval(() => { try { s.send("ping"); } catch { /* closing */ } }, 20_000); return () => clearInterval(id); },
        parse: (d) => { const txt = String(d); if (txt === "pong") return []; const j = JSON.parse(txt) as { data?: string[][] }; return (j.data ?? []).map((k) => ({ t: Math.floor(+k[0] / 1000), o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })).sort((a, b) => a.t - b.t); },
        load: (limit) => get({ ...req, limit }),
      });
    },
  };
}
