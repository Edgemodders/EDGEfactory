// The blocks that work on this PC and cost nothing.
import * as path from "node:path";
import { Worker as Thread } from "node:worker_threads";
import { Worker } from "./runner";

/** Upscale by a plain resize, on a thread of its own (resize-worker.ts, bundled beside this). */
export const upscale: Worker = {
  refuses: (s) => (s.method === "resize" ? undefined : "Upscale through an image service comes in a later version: choose Plain resize"),
  async run({ settings, inputs, signal, keep }) {
    const image = inputs.image[0];
    const bytes = await new Promise<Uint8Array>((done, fail) => {
      const thread = new Thread(path.join(__dirname, "resize-worker.js"), { workerData: { file: image.file, factor: settings.factor } });
      const stop = () => void thread.terminate();
      signal.addEventListener("abort", stop);
      thread.once("message", done);
      thread.once("error", fail);
      thread.once("exit", () => {
        signal.removeEventListener("abort", stop);
        fail(new Error("Stopped")); // after a result it changes nothing
      });
    });
    await keep({ outputs: { image: { type: image.type, bytes, ending: "png" } } });
  },
};
