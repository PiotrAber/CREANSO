import test from "node:test";
import assert from "node:assert/strict";
import { adjacentPeriod, monthRange } from "../lib/format.ts";
test("move by calendar months, quarters, years and across leap days", () => {
  for (const [a, b] of [
    [monthRange(2026, 12), monthRange(2027, 1)],
    [monthRange(2028, 1), monthRange(2028, 2)],
    [monthRange(2027, 10, 3), monthRange(2028, 1, 3)],
    [monthRange(2027, 1, 12), monthRange(2028, 1, 12)],
    [monthRange(2027, 10, 5), monthRange(2028, 3, 5)],
  ]) {
    assert.deepEqual(adjacentPeriod(a, 1), b);
    assert.deepEqual(adjacentPeriod(b, -1), a);
  }
  assert.equal(adjacentPeriod(monthRange(1900, 1), -1), null);
  assert.equal(adjacentPeriod(monthRange(9999, 12), 1), null);
});
test("custom windows stay contiguous, equal and reversible across DST and February", () => {
  const a = { from: "2027-03-26", to: "2027-03-29" };
  const b = adjacentPeriod(a, 1);
  assert.equal(b.from, "2027-03-30");
  assert.equal(b.to, "2027-04-02");
  const c = adjacentPeriod({ from: "2027-01-04", to: "2027-01-31" }, 1);
  assert.equal(c.to, "2027-02-28");
  assert.equal(adjacentPeriod(c, -1).from, "2027-01-04");
  assert.equal(adjacentPeriod(c, 1).to, "2027-03-28");
});
