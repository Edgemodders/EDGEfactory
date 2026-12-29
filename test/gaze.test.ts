import * as assert from "node:assert/strict";
import { test } from "node:test";
import { FIRST_LOOK, distance, nearer, turned } from "../src/webview/gaze";

test("a drag turns a model round, and never over its top or its foot", () => {
  const g = turned(FIRST_LOOK, 1, 0);
  assert.equal(g.round, FIRST_LOOK.round - Math.PI);
  assert.equal(g.up, FIRST_LOOK.up);
  assert.ok(turned(FIRST_LOOK, 0, 9).up < Math.PI / 2);
  assert.ok(turned(FIRST_LOOK, 0, -9).up > -Math.PI / 2);
});

test("the wheel brings it nearer, within bounds, and the same turn back undoes it", () => {
  assert.ok(nearer(FIRST_LOOK, -100).near > 1);
  assert.ok(Math.abs(nearer(nearer(FIRST_LOOK, -100), 100).near - 1) < 1e-9);
  assert.equal(nearer(FIRST_LOOK, -1e6).near, 8);
  assert.equal(nearer(FIRST_LOOK, 1e6).near, 0.5);
});

test("all of it fits, also in a picture that is taller than wide", () => {
  const seen = (shape: number) => {
    const far = distance(2, shape);
    const half = (15 * Math.PI) / 180;
    // The angle its outline takes, against the narrower half of what is seen.
    return Math.asin(2 / far) <= Math.min(half, Math.atan(Math.tan(half) * shape));
  };
  assert.ok(seen(1.6) && seen(1) && seen(0.5));
  assert.ok(distance(2, 0.5) > distance(2, 1.6));
});
