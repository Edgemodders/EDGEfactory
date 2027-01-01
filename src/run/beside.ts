// Heavy work beside the editor: a program of ours in a process of its own, so that it holds up no extension and can be
// stopped at any moment. Not a worker thread: in VS Code's engine a thread makes small typed arrays some 70 times
// slower than a process does, and reading JPEGs is made of them (a model with 240 pictures took minutes in place of 15
// seconds; measured 2027-01-01, VS Code 1.151). Both ends are here. No VS Code in here.
import { fork } from "node:child_process";
import * as path from "node:path";

const SECRET = /key|token|secret|password|credential/i;
/** What a process beside the editor is given of its environment: nothing that may be a key, and nothing of VS Code's own. */
export const plainEnv = (): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !SECRET.test(k) && !/^(VSCODE_|ELECTRON_|NODE_OPTIONS)/.test(k))),
  ELECTRON_RUN_AS_NODE: "1",
});

type End = { made: unknown } | { error: string };

/** Runs `program`, a file beside this one, on `work`. `hear` gets what it says on the way, with how to answer; `signal` ends it. */
export function beside<T>(program: string, work: object, { signal, hear }: { signal?: AbortSignal; hear?(said: any, answer: (x: object) => void): void } = {}): Promise<T> {
  return new Promise((done, fail) => {
    signal?.throwIfAborted();
    const child = fork(path.join(__dirname, program), [], { env: plainEnv(), execArgv: [], serialization: "advanced", windowsHide: true, stdio: ["ignore", "ignore", "pipe", "ipc"] } as Parameters<typeof fork>[2]);
    let wrong = "";
    child.stderr!.on("data", (d: Buffer) => (wrong = (wrong + d.toString()).slice(-2000)));
    const send = (x: object) => void (child.connected && child.send(x, () => undefined)); // one that has ended needs no answer
    const stop = () => void child.kill();
    signal?.addEventListener("abort", stop);
    child.on("message", (m: End | { said: unknown }) => {
      if ("said" in m) hear?.(m.said, send);
      else if ("error" in m) fail(new Error(m.error));
      else done(m.made as T);
    });
    child.once("error", fail);
    child.once("close", () => {
      signal?.removeEventListener("abort", stop);
      fail(new Error(signal?.aborted ? "Stopped" : `The work ended without an answer${wrong.trim() ? `: ${wrong.trim().split("\n").slice(-3).join(" ")}` : ""}`)); // after an answer it changes nothing
    });
    send(work);
  });
}

/** The program's end: does the one piece of work it is sent, answers, and ends. */
export function serve<W>(act: (work: W, say: (x: object) => void, hear: (f: (x: any) => void) => void) => unknown): void {
  if (!process.send) return; // not started by `beside`
  const tell = (x: object) => void process.send!(x);
  process.once("disconnect", () => process.exit(0)); // the editor is gone
  process.once("message", (work: W) => {
    void (async () => act(work, (said) => tell({ said }), (f) => void process.on("message", f)))().then(
      (made): End => ({ made }),
      (err: Error): End => ({ error: err?.message || String(err) }),
    ).then((end) => process.send!(end, () => process.exit(0)));
  });
}
