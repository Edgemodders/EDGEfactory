// Work on a picture, in a process of its own (picture-worker.ts, bundled beside this).
import { beside } from "./beside";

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
export function onPicture(work: PictureWork & { does: "sheet" }, signal?: AbortSignal): Promise<Uint8Array | undefined>;
export function onPicture(work: PictureWork, signal?: AbortSignal): Promise<Uint8Array>;
export function onPicture(work: PictureWork, signal?: AbortSignal): Promise<Uint8Array | undefined> {
  return beside("picture-worker.js", work, { signal });
}
