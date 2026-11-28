import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

let close = () => {};
after(() => close());
before(() => {
  const dom = new JSDOM("<!doctype html><html><head></head><body><div id=c></div></body></html>", { pretendToBeVisual: true });
  close = () => dom.window.close();
  const w = dom.window as unknown as Window & typeof globalThis;
  // A no-op 2D context: we test state and wiring here; pixels are covered by the browser smoke test.
  const ctx = new Proxy({}, { get: (_, k) => (k === "measureText" ? () => ({ width: 10 }) : k === "canvas" ? undefined : () => {}), set: () => true });
  w.HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  w.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,";
  w.HTMLElement.prototype.getBoundingClientRect = function () { return { width: 800, height: 500, left: 0, top: 0, right: 800, bottom: 500, x: 0, y: 0, toJSON() {} } as DOMRect; };
  Object.assign(globalThis, { window: w, document: w.document, HTMLElement: w.HTMLElement, Node: w.Node, requestAnimationFrame: (f: FrameRequestCallback) => setTimeout(() => f(0), 0), cancelAnimationFrame: (id: number) => clearTimeout(id) });
});

test("terminal mounts, loads from a feed, and cleans up", async () => {
  const { createTerminal, staticFeed, demoBars } = await import("../src/index");
  const bars = demoBars(800);
  const t = createTerminal("#c", { feed: staticFeed(bars), symbol: "DEMO", interval: "1h", indicators: ["ema", "rsi"] });
  await new Promise<void>((r) => t.on("load", () => r()));
  assert.equal(t.bars.length, 500); assert.equal(t.indicators.length, 2);
  assert.ok(document.querySelector(".dt-root canvas")); assert.ok(document.querySelector(".dt-tb"));
  const a = document.querySelector<HTMLAnchorElement>(".dt-attr")!; assert.match(a.href, /terminal\.deskr\.trade/);
  t.destroy(); assert.equal(document.querySelector(".dt-root"), null);
});
test("attribution can be turned off", async () => {
  const { createTerminal, demoBars } = await import("../src/index");
  const t = createTerminal("#c", { bars: demoBars(50), attribution: false, toolbar: false });
  assert.equal(document.querySelector(".dt-attr"), null); assert.equal(document.querySelector(".dt-tb"), null); t.destroy();
});
test("update() replaces the forming bar and appends new ones", async () => {
  const { createTerminal, demoBars } = await import("../src/index");
  const b = demoBars(10); const t = createTerminal("#c", { bars: b });
  const last = b[9]; t.update({ ...last, c: last.c + 1 }); assert.equal(t.bars.length, 10); assert.equal(t.bars[9].c, last.c + 1);
  t.update({ ...last, t: last.t + 3600 }); assert.equal(t.bars.length, 11);
  t.update({ ...last, t: last.t - 3600 * 5 }); assert.equal(t.bars.length, 11, "older bars are ignored");
  t.destroy();
});
test("drawings round-trip as plain JSON and emit events", async () => {
  const { createTerminal, demoBars } = await import("../src/index");
  const t = createTerminal("#c", { bars: demoBars(50) }); let n = -1; t.on("drawings", (d) => (n = d.length));
  t.setDrawings([{ id: "a", kind: "hline", points: [{ t: 0, p: 100 }] }, { id: "b", kind: "trend", points: [{ t: 0, p: 1 }, { t: 1, p: 2 }] }]);
  const out = JSON.parse(JSON.stringify(t.getDrawings())); assert.equal(out.length, 2); assert.equal(out[1].kind, "trend");
  t.removeDrawing("a"); assert.equal(n, 1); t.clearDrawings(); assert.equal(n, 0); t.destroy();
});
test("indicators add / remove, unknown ids are ignored", async () => {
  const { createTerminal, demoBars } = await import("../src/index");
  const t = createTerminal("#c", { bars: demoBars(100) });
  t.addIndicator("macd"); t.addIndicator({ id: "ema", params: { length: 50 } }); assert.equal(t.addIndicator("does-not-exist"), null);
  assert.equal(t.indicators.length, 2); t.removeIndicator("macd"); assert.equal(t.indicators.length, 1); t.destroy();
});
test("readOnly blocks drawing tools", async () => {
  const { createTerminal, demoBars } = await import("../src/index");
  const t = createTerminal("#c", { bars: demoBars(30), readOnly: true }); t.setTool("trend"); assert.equal(t.tool, "cursor"); t.destroy();
});
