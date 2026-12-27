// What a waiting block says it waits for (core/waits.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Pipeline } from "../src/core/pipeline";
import { Status } from "../src/core/state";
import { waitsFor } from "../src/core/waits";

const kinds: Record<string, string> = { a: "text-to-image", b: "text-to-image", c: "pick", d: "upscale", e: "upscale" };
const p: Pipeline = { format: 1, name: "x", blocks: Object.entries(kinds).map(([id, kind]) => ({ id, kind, x: 0, y: 0, settings: {} })), wires: ["ac", "bc", "cd", "de"].map((w) => ({ from: { block: w[0], port: "image" }, to: { block: w[1], port: "image" } })) };
const on = (id: string, all: Record<string, Status>) => {
  const w = waitsFor(p, id, new Map(Object.entries(all).map(([k, status]) => [k, { status, ...(k === "c" ? { picksFrom: ["a", "b"] } : {}) }])));
  return w && `${w.block}${w.choice ? "?" : ""}`;
};

test("a waiting block names the Pick that waits for the person, however far before it", () => {
  assert.equal(on("d", { a: "done", b: "done", c: "pick", d: "waiting", e: "waiting" }), "c?");
  assert.equal(on("e", { a: "done", b: "done", c: "pick", d: "waiting", e: "waiting" }), "c?");
  assert.equal(on("d", { a: "done", b: "running", c: "pick", d: "waiting", e: "waiting" }), "c?", "one of the two is there to choose already");
});

test("or what runs before it, while there is nothing to choose; and nothing when all before it is done", () => {
  assert.equal(on("e", { a: "running", b: "waiting", c: "pick", d: "waiting", e: "waiting" }), "a");
  assert.equal(on("e", { a: "done", b: "done", c: "done", d: "running", e: "waiting" }), "d");
  assert.equal(on("d", { a: "done", b: "done", c: "done", d: "waiting", e: "waiting" }), undefined);
});
