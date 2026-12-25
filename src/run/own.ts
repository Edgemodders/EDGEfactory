// What runs a block of the person's own: its prompt through the image service's worker, or its script.
import { Behaviour, codeHash } from "../blocks/files";
import { BlockKind } from "../core/blocks";
import { fillPrompt } from "../core/own";
import { Worker } from "./runner";
import { runScript } from "./script";

/** `allowed` says whether a script with this hash may run. */
export function ownWorker(kind: BlockKind, does: Behaviour, pictures: Worker, allowed: (hash: string) => boolean): Worker {
  if ("code" in does) {
    return {
      async run(work) {
        if (!allowed(codeHash(does.code))) throw new Error("Its script changed after you allowed it. Run it again");
        await runScript(kind, does.code, work);
      },
    };
  }
  const asked = (settings: Record<string, unknown>) => ({ ...settings, provider: "openai" });
  const pictureInputs = kind.inputs.filter((i) => !i.accepts.includes("text"));
  return {
    estimate: (settings, coming) => pictures.estimate!(asked(settings), { references: pictureInputs.flatMap((i) => coming[i.id] ?? []) }),
    async run(work) {
      const words = Object.fromEntries(kind.inputs.filter((i) => i.accepts.includes("text")).map((i) => [i.id, (work.inputs[i.id] ?? []).map((v) => v.text ?? "")]));
      const text = fillPrompt(does.prompt, words, work.settings);
      if (!text) throw new Error("Its prompt came out empty");
      const references = pictureInputs.flatMap((i) => work.inputs[i.id] ?? []);
      const [port] = kind.outputs;
      await pictures.run({
        ...work, settings: asked(work.settings), inputs: { prompt: [{ type: "text", text }], references },
        keep: ({ outputs, ...about }) => {
          const { image } = outputs;
          if (!("bytes" in image)) throw new Error("The image service gave no picture");
          return work.keep({ ...about, outputs: { [port.id]: { ...image, type: port.type as "image" | "views" } } });
        },
      });
    },
  };
}
