// The blocks that work on this PC and cost nothing.
import { gridEnding, isForEffects } from "../core/sheet";
import { onPicture } from "./picture-work";
import { Worker } from "./runner";

/** Upscale by a plain resize. An effect picture's frames grow with it, and stay in their grid. */
export const upscale: Worker = {
  refuses: (s) => (s.method === "resize" ? undefined : "Upscale through an image service comes in a later version: choose Plain resize"),
  async run({ settings, inputs, signal, keep }) {
    const image = inputs.image[0];
    const bytes = await onPicture({ does: "enlarge", file: image.file!, factor: Number(settings.factor) }, signal);
    await keep({ outputs: { image: { type: image.type, bytes, ending: isForEffects(image.type) ? gridEnding(image.type) : "png" } } });
  },
};
