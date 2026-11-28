import { test } from "node:test";
import assert from "node:assert/strict";
import { formatPrice, formatCompact, niceTicks, formatTime } from "../src/format";

test("formatPrice scales decimals", () => {
  assert.equal(formatPrice(64231.456), "64,231.46"); assert.equal(formatPrice(1.23456), "1.2346"); assert.equal(formatPrice(0.000123456), "0.0001235");
  assert.equal(formatPrice(64250, 50), "64,250");
});
test("formatCompact", () => { assert.equal(formatCompact(1234), "1.23K"); assert.equal(formatCompact(-5.6e6), "-5.60M"); });
test("niceTicks are round and inside the range", () => { const { ticks, step } = niceTicks(101, 149, 5); assert.equal(step, 10); assert.deepEqual(ticks, [110, 120, 130, 140]); });
test("formatTime is UTC", () => { assert.equal(formatTime(1700000000, 3600), "2023-11-14 22:13"); assert.equal(formatTime(1700000000, 86400), "2023-11-14"); });
