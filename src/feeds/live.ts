import type { Bar, FeedRequest, FeedStatus } from "../types";

/**
 * Reliable live stream for feed adapters: the layer that keeps a chart updating without a page reload.
 *  - push first: a WebSocket per subscription, parsed by the adapter;
 *  - stale detection: no message (bar or heartbeat) for `staleMs` -> the socket is dropped and reopened;
 *  - exponential backoff with jitter (1 s, 2 s, 4 s … capped at 30 s) so many tabs never reconnect in lockstep;
 *  - REST polling as a safety net while the socket is down, or always when `connect` is null;
 *  - resync on tab show, window focus, back online, back/forward cache restore and wake from sleep (timer drift):
 *    one REST read that backfills every bar missed meanwhile (from the last bar seen, oldest first);
 *  - status callback: "live" | "reconnecting" | "polling" | "offline".
 * The returned function stops everything (sockets, timers, listeners).
 */
export interface LiveStreamOptions {
  req: Omit<FeedRequest, "limit" | "before">;
  /** Bar length in seconds (sizes the backfill). */
  intervalSec: number;
  /** Open the socket, or null for REST-only feeds. */
  connect: (() => WebSocket) | null;
  /** Called on open (subscribe messages, heartbeats). Return a cleanup. */
  onOpen?: (ws: WebSocket) => (() => void) | void;
  /** Frame -> bars (may be empty for heartbeats / acks). Throwing is treated as a bad frame and ignored. */
  parse: (data: unknown) => Bar[];
  /** REST read of the newest `limit` bars, oldest first. */
  load: (limit: number) => Promise<Bar[]>;
  onBar: (bar: Bar) => void;
  onError?: (e: unknown) => void;
  onStatus?: (s: FeedStatus) => void;
  staleMs?: number;
  pollMs?: number;
}

export const backoffMs = (n: number, cap = 30_000, rnd: () => number = Math.random) => Math.round(Math.min(cap, 1000 * 2 ** n) * (0.8 + 0.4 * rnd()));

export function liveStream(o: LiveStreamOptions): () => void {
  const staleMs = o.staleMs ?? 30_000, pollMs = o.pollMs ?? 5000, sec = Math.max(1, o.intervalSec);
  const hasDoc = typeof document !== "undefined", hasWin = typeof window !== "undefined";
  let dead = false, ws: WebSocket | null = null, wsAt = 0, lastMsg = 0, tries = 0, heard = false, lastT = 0, status: FeedStatus | null = null;
  let wsTimer: ReturnType<typeof setTimeout> | null = null, pollTimer: ReturnType<typeof setTimeout> | null = null, offOpen: (() => void) | void;
  let tick = Date.now(), lastSync = 0;
  const set = (s: FeedStatus) => { if (s !== status && !dead) { status = s; o.onStatus?.(s); } };
  const emit = (b: Bar) => { if (b.t >= lastT) { lastT = b.t; o.onBar(b); } };
  const visible = () => !hasDoc || document.visibilityState !== "hidden";
  const online = () => typeof navigator === "undefined" || navigator.onLine !== false;
  const wsLive = () => !!ws && ws.readyState === 1 && Date.now() - wsAt < staleMs;

  /** REST read sized to cover everything since the last bar seen, emitted oldest first. */
  const sync = async () => {
    lastSync = Date.now();
    const need = lastT ? Math.ceil((Date.now() / 1000 - lastT) / sec) + 2 : 2;
    try { const bars = await o.load(Math.min(1000, Math.max(2, need))); if (!dead) bars.filter((b) => b.t >= lastT).forEach(emit); }
    catch (e) { if (!dead) o.onError?.(e); }
  };
  const poll = () => {
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = setTimeout(async () => { pollTimer = null; if (dead) return; if (!wsLive() && visible()) { if (!o.connect) set(online() ? "polling" : "offline"); await sync(); } poll(); }, wsLive() ? Math.max(pollMs, 30_000) : pollMs);
  };
  const drop = () => { const s = ws; ws = null; if (offOpen) { offOpen(); offOpen = undefined; } if (s) { s.onopen = s.onmessage = s.onerror = s.onclose = null; try { s.close(); } catch { /* closed */ } } };
  const fail = () => {
    if (dead) return; set(online() ? (tries >= 4 && !heard ? "polling" : "reconnecting") : "offline");
    if (wsTimer) clearTimeout(wsTimer); wsTimer = setTimeout(() => { wsTimer = null; connect(); }, backoffMs(tries++, heard ? 30_000 : 60_000));
  };
  function connect() {
    if (dead || ws || wsTimer || !o.connect) return;
    let s: WebSocket; try { s = o.connect(); } catch (e) { o.onError?.(e); fail(); return; }
    ws = s; wsAt = Date.now();
    s.onopen = () => { offOpen = o.onOpen?.(s); };
    s.onmessage = (e) => {
      const now = Date.now(); wsAt = now; const quiet = lastMsg ? now - lastMsg : 0; lastMsg = now; tries = 0; heard = true; set("live");
      try { o.parse(e.data).forEach(emit); } catch (err) { o.onError?.(err); }
      if (quiet > 3000) void sync(); // back after a drop or a frozen tab: backfill what was missed
    };
    s.onclose = () => { if (ws === s) { ws = null; if (offOpen) { offOpen(); offOpen = undefined; } fail(); } };
    s.onerror = () => { try { s.close(); } catch { /* closing */ } };
  }
  const resync = () => {
    if (dead || !visible()) return;
    if (Date.now() - lastSync > 2000) void sync();
    if (ws && !wsLive()) drop();
    if (!ws && o.connect) { if (wsTimer) { clearTimeout(wsTimer); wsTimer = null; } tries = Math.min(tries, 1); connect(); }
    poll();
  };
  const watchdog = setInterval(() => {
    const now = Date.now(); const slept = now - tick > 6000; tick = now;
    if (ws && now - wsAt > staleMs) { drop(); fail(); }
    if (!online()) set("offline");
    if (slept) resync();
  }, 2000);
  const onVis = () => { if (visible()) resync(); };
  const onOnline = () => { tries = 0; resync(); };
  const onOffline = () => set("offline");
  const onShow = (e: Event) => { if ((e as PageTransitionEvent).persisted) resync(); };
  if (hasDoc) document.addEventListener("visibilitychange", onVis);
  if (hasWin) { window.addEventListener("focus", onVis); window.addEventListener("online", onOnline); window.addEventListener("offline", onOffline); window.addEventListener("pageshow", onShow); }
  if (o.connect && typeof WebSocket !== "undefined") connect(); else { o.connect = null; set("polling"); }
  poll();
  return () => {
    dead = true; drop(); if (wsTimer) clearTimeout(wsTimer); if (pollTimer) clearTimeout(pollTimer); clearInterval(watchdog);
    if (hasDoc) document.removeEventListener("visibilitychange", onVis);
    if (hasWin) { window.removeEventListener("focus", onVis); window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline); window.removeEventListener("pageshow", onShow); }
  };
}

/** Seconds per interval string ("1m", "4h", "1d", "1w"); 60 when unknown. */
export const intervalSec = (iv: string) => { const m = /^(\d+)([mhdw])$/.exec(iv); return m ? +m[1] * { m: 60, h: 3600, d: 86400, w: 604800 }[m[2] as "m"] : 60; };
