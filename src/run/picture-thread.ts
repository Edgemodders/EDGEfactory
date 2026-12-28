// Work on a picture, on a thread of its own (picture-worker.ts, bundled beside this).
import * as path from "node:path";
import { Worker as Thread } from "node:worker_threads";

export type PictureWork =
  | { does: "enlarge"; file: string; factor: number }
  /** The picture an image service drew, made ready for an effect, with so many frames along each side: nothing when it is all but black. */
  | { does: "sheet"; bytes: Uint8Array; side: number }
  | { does: "on-black"; file: string }
  /** One of the four sides of a views picture: 0 to 3, along the top and then the bottom. */
  | { does: "quarter"; file: string; at: number }
  /** A JPEG for a model to look at, its longest side at most so long; clear parts become black or white. */
  | { does: "look"; file: string; longest: number; on: "black" | "white" };

/** The picture that comes of it, a PNG unless it says otherwise; `signal` ends it. */
export function onThread(work: PictureWork & { does: "sheet" }, signal?: AbortSignal): Promise<Uint8Array | undefined>;
export function onThread(work: PictureWork, signal?: AbortSignal): Promise<Uint8Array>;
export function onThread(work: PictureWork, signal?: AbortSignal): Promise<Uint8Array | undefined> {
  return new Promise((done, fail) => {
    const thread = new Thread(path.join(__dirname, "picture-worker.js"), { workerData: work });
    const stop = () => void thread.terminate();
    signal?.addEventListener("abort", stop);
    thread.once("message", done);
    thread.once("error", fail);
    thread.once("exit", () => {
      signal?.removeEventListener("abort", stop);
      fail(new Error("Stopped")); // after a result it changes nothing
    });
  });
}
