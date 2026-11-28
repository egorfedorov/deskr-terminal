import type { Bar, DataFeed, FeedRequest } from "../types";

const BAR: Record<string, string> = { "1m": "1m", "3m": "3m", "5m": "5m", "15m": "15m", "30m": "30m", "1h": "1H", "2h": "2H", "4h": "4H", "6h": "6Hutc", "12h": "12Hutc", "1d": "1Dutc", "1w": "1Wutc" };

/**
 * Sample adapter: OKX public candles from the browser (no key). Symbols look like `BTC-USDT` (spot) or `BTC-USDT-SWAP` (perp).
 * Live updates are polled (default every 5 s).
 */
export function okxFeed(opts: { rest?: string; pollMs?: number } = {}): DataFeed {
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
  return {
    load: get,
    subscribe(req, onBar, onError) {
      const id = setInterval(() => { get({ ...req, limit: 2 }).then((b) => b.forEach(onBar)).catch(onError); }, opts.pollMs ?? 5000);
      return () => clearInterval(id);
    },
  };
}
