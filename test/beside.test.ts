// Work in a process of its own (run/beside.ts): its answer, what goes wrong in it, and a stop in the middle.
import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { beside } from "../src/run/beside";
import { onPicture } from "../src/run/picture-work";

test("a process that ends without an answer says why, one that is stopped ends at once, and no key is in its environment", async (c) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-beside-"));
  process.env.A_STAND_IN_API_KEY = "not for it";
  c.after(() => {
    delete process.env.A_STAND_IN_API_KEY;
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  const program = (name: string, text: string) => {
    fs.writeFileSync(path.join(dir, name), text);
    return path.relative(__dirname, path.join(dir, name));
  };
  await assert.rejects(onPicture({ does: "enlarge", file: path.join(dir, "none.png"), factor: 2 }), /ENOENT/);
  await assert.rejects(beside(program("falls.cjs", "process.once('message', () => { throw new Error('it fell over'); })"), {}), /ended without an answer.*|it fell over/);
  const talks = program("talks.cjs", "process.on('message', (m) => m.more ? process.send({ made: [m.more, 'A_STAND_IN_API_KEY' in process.env] }, () => process.exit()) : process.send({ said: 1 }))");
  assert.deepEqual(await beside(talks, {}, { hear: (said, answer) => answer({ more: new Uint8Array([said, 2]) }) }), [new Uint8Array([1, 2]), false]);

  const stop = new AbortController();
  const busy = beside(program("busy.cjs", "process.once('message', () => { process.send({ said: 1 }, () => { for (;;); }); })"), {}, { signal: stop.signal, hear: () => stop.abort() });
  const since = Date.now();
  await assert.rejects(busy, /Stopped/);
  assert.ok(Date.now() - since < 5000);
  await assert.rejects(beside(talks, {}, { signal: stop.signal }));
});
