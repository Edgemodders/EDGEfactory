// Run On (core/runOn.ts): what a done block offers to go on to.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Pipeline } from "../src/core/pipeline";
import { runOn } from "../src/core/runOn";
import { Status } from "../src/core/state";

const kinds: Record<string, string> = { a: "text-to-image", b: "upscale", c: "pick", d: "upscale", e: "upscale", n: "image-to-3d", t: "text" };
const wires = (...all: string[]) => all.map((w) => ({ from: { block: w[0], port: "image" }, to: { block: w[1], port: "image" } }));
const line = (w: string[]): Pipeline => ({ format: 1, name: "x", blocks: Object.entries(kinds).map(([id, kind]) => ({ id, kind, x: 0, y: 0, settings: {} })), wires: wires(...w) });
const runs = (id: string) => !["c", "n", "t"].includes(id);
const on = (p: Pipeline, id: string, seen: Record<string, Status>, halted = "") => runOn(p, id, Object.fromEntries(Object.entries(seen).map(([k, status]) => [k, { status, ...(halted === k ? { halted: true } : {}) }])), runs).join("");

test("a done block goes on to those after it that are not done, and not past another that is", () => {
  const p = line(["ab", "bd", "ae"]);
  assert.equal(on(p, "a", { a: "done", b: "idle", d: "idle", e: "stale" }), "bed");
  assert.equal(on(p, "a", { a: "done", b: "done", d: "stale", e: "idle" }), "e", "b offers d itself");
  assert.equal(on(p, "b", { a: "done", b: "done", d: "stale", e: "idle" }), "d");
  assert.equal(on(p, "a", { a: "done", b: "done", d: "done", e: "done" }), "");
  for (const s of ["idle", "stale", "failed", "running", "waiting"] as Status[]) assert.equal(on(p, "a", { a: s, b: "idle" }), "", `a is ${s}`);
});

test("nothing while a run is at them, or has left them for Resume", () => {
  const p = line(["ab", "bd"]);
  assert.equal(on(p, "a", { a: "done", b: "running", d: "waiting" }), "");
  assert.equal(on(p, "a", { a: "done", b: "stale", d: "waiting" }), "");
  assert.equal(on(p, "a", { a: "done", b: "failed", d: "idle" }, "b"), "");
});

test("a Pick is in the way until it is chosen in, then goes on itself; what does not run yet is left out", () => {
  const p = line(["ac", "cd", "an", "ta"]);
  assert.equal(on(p, "a", { a: "done", c: "pick", d: "idle", n: "idle" }), "");
  assert.equal(on(p, "c", { a: "done", c: "done", d: "idle" }), "d");
  assert.equal(on(p, "c", { a: "done", c: "pick", d: "idle" }), "");
  assert.equal(on(p, "t", { t: "done", a: "idle" }), "", "words have no result to go on from");
});
