import { test } from "node:test";
import assert from "node:assert/strict";
import { backoffMs, intervalSec, liveStream } from "../src/feeds/live";
import type { Bar, FeedStatus } from "../src/types";

class FakeWS { static all: FakeWS[] = []; readyState = 0; onopen: (() => void) | null = null; onmessage: ((e: { data: unknown }) => void) | null = null; onclose: (() => void) | null = null; onerror: (() => void) | null = null; sent: string[] = []; closed = false;
  constructor(public url: string) { FakeWS.all.push(this); setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 5); }
  send(s: string) { this.sent.push(s); } close() { this.closed = true; this.readyState = 3; this.onclose?.(); }
  push(d: unknown) { this.onmessage?.({ data: JSON.stringify(d) }); } }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const bar = (t: number, c: number): Bar => ({ t, o: c, h: c, l: c, c, v: 1 });

test("backoff grows, caps and jitters; interval parsing", () => {
  assert.equal(backoffMs(0, 30_000, () => 0.5), 1000); assert.equal(backoffMs(4, 30_000, () => 0.5), 16_000); assert.equal(backoffMs(30, 30_000, () => 0.5), 30_000);
  assert.equal(intervalSec("5m"), 300); assert.equal(intervalSec("4h"), 14400); assert.equal(intervalSec("1w"), 604800);
});

test("pushes bars, detects a silent stall, reconnects and backfills the gap over REST", async () => {
  const g = globalThis as { WebSocket?: unknown }; const orig = g.WebSocket; g.WebSocket = FakeWS; FakeWS.all = [];
  const got: Bar[] = []; const st: FeedStatus[] = []; let loads = 0;
  const stop = liveStream({ req: { symbol: "X", interval: "1m" }, intervalSec: 60, staleMs: 120, pollMs: 50, connect: () => new (FakeWS as unknown as typeof WebSocket)("wss://x"),
    parse: (d) => { const j = JSON.parse(String(d)); return j.k ? [j.k] : []; }, load: async () => { loads++; return [bar(60, 1), bar(120, 2), bar(180, 3)]; }, onBar: (b) => got.push(b), onStatus: (s) => st.push(s) });
  try {
    await sleep(20); FakeWS.all[0].push({ k: bar(120, 2) }); assert.deepEqual(got.at(-1), bar(120, 2)); assert.equal(st.at(-1), "live");
    await sleep(2300); // watchdog (2 s) sees no message for > staleMs
    assert.ok(FakeWS.all[0].closed, "stale socket dropped"); assert.ok(st.includes("reconnecting"));
    await sleep(1500); assert.ok(FakeWS.all.length >= 2, "reopened with backoff");
    FakeWS.all.at(-1)!.push({ k: bar(180, 3.5) });
    await sleep(30); assert.ok(loads >= 1, "REST backfill after the quiet period"); assert.equal(got.at(-1)!.t, 180);
    assert.ok(got.every((b, i) => i === 0 || b.t >= got[i - 1].t), "bars never go back in time");
  } finally { stop(); g.WebSocket = orig; }
  const n = FakeWS.all.length; await sleep(100); assert.equal(FakeWS.all.length, n, "stop() ends reconnects");
});

test("REST-only feeds poll and report polling", async () => {
  const got: Bar[] = []; const st: FeedStatus[] = [];
  const stop = liveStream({ req: { symbol: "X", interval: "1m" }, intervalSec: 60, pollMs: 30, connect: null, parse: () => [], load: async () => [bar(60, 1)], onBar: (b) => got.push(b), onStatus: (s) => st.push(s) });
  await sleep(120); stop(); assert.ok(got.length >= 1); assert.equal(st[0], "polling");
});
