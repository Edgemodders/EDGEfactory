// An own block's script: one module, run in a process of its own so that it can be stopped and cannot hold up
// or bring down the editor. It is no sandbox: a script can do what the person can, which is why the host asks
// before a script it has not seen runs. What runs is the text that was allowed, copied to a fresh folder,
// never the file as it may be by then. No service's key is in its environment.
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { BlockKind } from "../core/blocks";
import { Value } from "../core/state";
import { pictureOf } from "./pictures";
import { Work } from "./runner";
import { Made } from "./store";

const SECRET = /key|token|secret|password|credential/i;

export async function runScript(kind: BlockKind, code: string, { settings, inputs, signal, keep }: Work): Promise<void> {
  const folder = await fs.promises.mkdtemp(path.join(os.tmpdir(), "edgefactory-"));
  try {
    await fs.promises.mkdir(path.join(folder, "files"));
    await fs.promises.writeFile(path.join(folder, "run.mjs"), code);
    // A list input is a list even when nothing is wired into it; another is one value or nothing.
    const given = Object.fromEntries(kind.inputs.map((i) => [i.id, i.list ? inputs[i.id] ?? [] : inputs[i.id]?.[0]]));
    await fs.promises.writeFile(path.join(folder, "job.json"), JSON.stringify({ settings, inputs: given }));
    const said = await start(folder, signal);
    const answer = await fs.promises.readFile(path.join(folder, "result.json"), "utf8").then(JSON.parse, () => undefined);
    if (!answer) throw new Error(`The block's script ended without an answer${said ? `: ${said}` : ""}`);
    if (answer.error) throw new Error(answer.error);
    const results: unknown[] = Array.isArray(answer.results) ? answer.results : [answer.results];
    if (!results.length) throw new Error("The block's script gave no result");
    // All of them are looked at before any is kept.
    const made = await Promise.all(results.map((r) => madeFrom(kind, r, path.join(folder, "files"))));
    for (const m of made) await keep(m);
  } finally {
    await fs.promises.rm(folder, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}

/** Runs the host, and gives the end of what the script printed. */
function start(folder: string, signal: AbortSignal): Promise<string> {
  return new Promise((done, fail) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !SECRET.test(k) && !/^(VSCODE_|ELECTRON_|NODE_OPTIONS)/.test(k)));
    const child = spawn(process.execPath, [path.join(__dirname, "script-host.js"), folder], {
      cwd: path.join(folder, "files"), env: { ...env, ELECTRON_RUN_AS_NODE: "1" }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    });
    let said = "";
    const hear = (d: Buffer) => (said = (said + d.toString()).slice(-2000));
    child.stdout.on("data", hear);
    child.stderr.on("data", hear);
    const stop = () => void child.kill();
    signal.addEventListener("abort", stop);
    if (signal.aborted) stop();
    child.once("error", fail);
    child.once("close", () => {
      signal.removeEventListener("abort", stop);
      if (signal.aborted) fail(new Error("Stopped"));
      else done(said.trim().split("\n").slice(-6).join("\n"));
    });
  });
}

/** One result, checked against the block's outputs: every output has to be there and be what it says. */
async function madeFrom(kind: BlockKind, result: any, files: string): Promise<Made> {
  const outputs: Made["outputs"] = {};
  for (const o of kind.outputs) {
    const v = result && typeof result === "object" ? result[o.id] : undefined;
    const type = o.type as Value["type"];
    if (type === "text") {
      const text = typeof v === "string" ? v : v?.text;
      if (typeof text !== "string") throw new Error(`The block's script gave no text for "${o.title}" ("${o.id}")`);
      outputs[o.id] = { type, text };
      continue;
    }
    const file = typeof v === "string" ? v : v?.file;
    if (typeof file !== "string") throw new Error(`The block's script gave no file for "${o.title}" ("${o.id}")`);
    const bytes = await fs.promises.readFile(path.resolve(files, file)).catch(() => {
      throw new Error(`"${file}", which the block's script gave for "${o.title}", is not there`);
    });
    const is = pictureOf(bytes);
    if (type !== "model" && !is) throw new Error(`What the block's script gave for "${o.title}" is not a PNG or a JPEG`);
    if (type === "model" && bytes.subarray(0, 4).toString("latin1") !== "glTF") throw new Error(`What the block's script gave for "${o.title}" is not a GLB`);
    outputs[o.id] = { type, bytes, ending: type === "model" ? "glb" : is!.type === "png" ? "png" : "jpg" };
  }
  return { outputs };
}
