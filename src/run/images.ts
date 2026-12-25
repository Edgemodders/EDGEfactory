// The blocks that ask an image service for pictures: Text to image, Edit image and Image to views. Each says
// what it asks for; whichever service the block's Provider setting names draws it.
import * as fs from "node:fs";
import { Value } from "../core/state";
import { editPrompt, viewsPrompt } from "../core/views";
import { gemini } from "./gemini";
import { openai } from "./openai";
import { pictureOf } from "./pictures";
import { Coming, Work, Worker } from "./runner";
import { Asked, ImageService, LARGE, Size, eachPicture, readPictures, sizeLike } from "./service";

interface Job {
  /** The input whose pictures are sent with the words, and what to call them. */
  sends: string;
  called: string;
  name?: (n: number) => string;
  /** How large to ask for; `upTo`: it may be less, once what comes in is there. */
  size(settings: Work["settings"], coming: Coming): Size & { upTo?: boolean };
  prompt(inputs: Work["inputs"]): string;
  /** Where the picture goes out, and as what. */
  gives(inputs: Work["inputs"]): { port: string; type: "image" | "views" };
}

const words = (values: readonly Value[] | undefined): string => values?.[0]?.text ?? "";

const TEXT_TO_IMAGE: Job = {
  sends: "references", called: "the reference pictures",
  size: (s) => {
    const [width, height] = String(s.size).split("x").map(Number);
    return { width, height };
  },
  prompt: (inputs) => words(inputs.prompt),
  gives: () => ({ port: "image", type: "image" }),
};

const EDIT_IMAGE: Job = {
  sends: "image", called: "the picture sent", name: () => "The picture",
  size: (_, coming) => sizeOf(coming.image?.[0]),
  prompt: (inputs) => editPrompt(words(inputs.edit), inputs.image[0].type === "views"),
  gives: (inputs) => ({ port: "image", type: inputs.image[0].type === "views" ? "views" : "image" }),
};

const IMAGE_TO_VIEWS: Job = {
  sends: "image", called: "the picture sent", name: () => "The picture",
  size: () => LARGE,
  prompt: (inputs) => viewsPrompt(words(inputs.notes)),
  gives: () => ({ port: "views", type: "views" }),
};

/** The size of a change to a picture; the most it can be while the picture is still to be made. */
function sizeOf(image: Value | undefined): Size & { upTo?: boolean } {
  try {
    const is = image?.file && pictureOf(fs.readFileSync(image.file));
    if (is) return sizeLike(is);
  } catch {
    // Gone or locked: the run says so.
  }
  return { ...LARGE, upTo: true };
}

function drawing(job: Job, base?: string): Worker {
  const by: Record<string, ImageService> = { openai: openai(base), gemini: gemini(base) };
  const asked = (s: Work["settings"], { width, height }: Size): Asked => ({
    width, height, ...(s.quality ? { quality: String(s.quality) } : {}), ...(s.resolution ? { resolution: String(s.resolution) } : {}),
  });
  return {
    refuses: (s) => (by[String(s.provider)] ? undefined : `This EDGEfactory does not know the provider "${s.provider}"`),
    estimate: (s, coming) => {
      const service = by[String(s.provider)];
      const size = job.size(s, coming);
      return {
        service: service.id, calls: Number(s.count), usd: Number(s.count) * service.price(asked(s, size)),
        besides: service.besides(coming[job.sends]?.length ? job.called : undefined), ...(size.upTo ? { upTo: true } : {}),
      };
    },
    async run({ settings, inputs, signal, key, keep }) {
      const service = by[String(settings.provider)];
      const ask = { ...asked(settings, job.size(settings, inputs)), prompt: job.prompt(inputs), pictures: await readPictures(inputs[job.sends], job.name) };
      const { port, type } = job.gives(inputs);
      await eachPicture(Number(settings.count), async () => {
        const { bytes, ending, model, usd } = await service.draw(ask, key!, signal);
        await keep({ outputs: { [port]: { type, bytes, ending } }, service: service.id, model, usd });
      });
    },
  };
}

/** `base` is a stand-in's address for every service, for the tests; none: each service's own. */
export const textToImage = (base?: string): Worker => drawing(TEXT_TO_IMAGE, base);
export const editImage = (base?: string): Worker => drawing(EDIT_IMAGE, base);
export const imageToViews = (base?: string): Worker => drawing(IMAGE_TO_VIEWS, base);
