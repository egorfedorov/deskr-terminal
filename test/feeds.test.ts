import { test } from "node:test";
import assert from "node:assert/strict";
import { binanceFeed } from "../src/feeds/binance";
import { okxFeed } from "../src/feeds/okx";
import { staticFeed, demoBars } from "../src/feeds/static";

test("staticFeed pages to the left", async () => {
  const b = demoBars(100); const f = staticFeed(b);
  const last = await f.load({ symbol: "X", interval: "1h", limit: 30 }); assert.equal(last.length, 30); assert.equal(last[29].t, b[99].t);
  const older = await f.load({ symbol: "X", interval: "1h", limit: 30, before: last[0].t }); assert.equal(older[29].t, b[69].t);
});
test("binanceFeed maps klines and sends no credentials", async () => {
  const seen: string[] = []; const orig = globalThis.fetch;
  globalThis.fetch = (async (u: string, init?: RequestInit) => { seen.push(String(u)); assert.equal((init as RequestInit & { headers?: unknown })?.headers, undefined); return new Response(JSON.stringify([[1700000000000, "1", "2", "0.5", "1.5", "10", 0, "0", 0, "0", "0", "0"]])); }) as typeof fetch;
  try {
    const bars = await binanceFeed().load({ symbol: "btcusdt", interval: "1h", limit: 5, before: 1700003600 });
    assert.deepEqual(bars, [{ t: 1700000000, o: 1, h: 2, l: 0.5, c: 1.5, v: 10 }]);
    assert.match(seen[0], /^https:\/\/data-api\.binance\.vision\/api\/v3\/klines\?symbol=BTCUSDT&interval=1h&limit=5&endTime=1700003599999$/);
  } finally { globalThis.fetch = orig; }
});
test("okxFeed reverses newest-first rows and maps intervals", async () => {
  const orig = globalThis.fetch; let url = "";
  globalThis.fetch = (async (u: string) => { url = String(u); return new Response(JSON.stringify({ code: "0", data: [["1700003600000", "2", "3", "1", "2.5", "7"], ["1700000000000", "1", "2", "0.5", "2", "5"]] })); }) as typeof fetch;
  try {
    const bars = await okxFeed().load({ symbol: "BTC-USDT", interval: "4h", limit: 2 });
    assert.equal(bars[0].t, 1700000000); assert.equal(bars[1].c, 2.5); assert.match(url, /bar=4H/);
  } finally { globalThis.fetch = orig; }
});
test("feeds reject unknown intervals", async () => {
  await assert.rejects(binanceFeed().load({ symbol: "BTCUSDT", interval: "7m", limit: 1 }));
  await assert.rejects(okxFeed().load({ symbol: "BTC-USDT", interval: "7m", limit: 1 }));
});
