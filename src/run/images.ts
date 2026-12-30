// The blocks that ask an image service for pictures: Text to image, Edit image, Image to views, and
// EDGEfx's Effect design, Animate effect and Effect picture. Each says what it asks for; whichever service the block's Provider setting names draws it.
import * as fs from "node:fs";
import { SIDES, animatePrompt, designPrompt, editDesignPrompt, editSheetPrompt, gridEnding, isForEffects, sheetPrompt } from "../core/sheet";
import { Value } from "../core/state";
import { editPrompt, viewsPrompt } from "../core/views";
import { gemini } from "./gemini";
import { openai } from "./openai";
import { onThread } from "./picture-thread";
import { pictureOf } from "./pictures";
import { Coming, Work, Worker } from "./runner";
import { texturePrompt } from "../core/texture";
import { Asked, ImageService, LARGE, Size, eachPicture, readPictures, sizeLike } from "./service";

type Drawable = "image" | "views" | "design" | "sheet";

interface Job {
  /** The input whose pictures are sent with the words, and what to call them. */
  sends: string;
  called: string;
  name?: (n: number) => string;
  /** How large to ask for; `upTo`: it may be less, once what comes in is there. */
  size(settings: Work["settings"], coming: Coming): Size & { upTo?: boolean };
  prompt(inputs: Work["inputs"], settings: Work["settings"]): string;
  /** What the settings lack. */
  lacks?(settings: Work["settings"]): string | undefined;
  /** Where the picture goes out, and as what. */
  gives(inputs: Work["inputs"]): { port: string; type: Drawable };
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
  prompt: ({ image: [{ type }], edit }) => (type === "sheet" ? editSheetPrompt(words(edit)) : type === "design" ? editDesignPrompt(words(edit)) : editPrompt(words(edit), type === "views")),
  gives: (inputs) => ({ port: "image", type: inputs.image[0].type as Drawable }),
};

const IMAGE_TO_VIEWS: Job = {
  sends: "image", called: "the picture sent", name: () => "The picture",
  size: () => LARGE,
  prompt: (inputs) => viewsPrompt(words(inputs.notes)),
  gives: () => ({ port: "views", type: "views" }),
};

const MATERIAL_PICTURE: Job = {
  sends: "", called: "",
  size: () => ({ width: 1024, height: 1024 }),
  prompt: (inputs, s) => texturePrompt(words(inputs.words), String(s.detail)),
  gives: () => ({ port: "image", type: "image" }),
};

const EFFECT_DESIGN: Job = {
  sends: "", called: "",
  size: () => ({ width: 1024, height: 1024 }),
  prompt: (inputs) => designPrompt(words(inputs.words)),
  gives: () => ({ port: "design", type: "design" }),
};

const ANIMATE_EFFECT: Job = {
  sends: "design", called: "the design", name: () => "The design",
  size: () => LARGE,
  lacks: (s) => (String(s.motion ?? "").trim() ? undefined : "It does not say how to move. Write that in the block"),
  prompt: (_, s) => animatePrompt(String(s.motion)),
  gives: () => ({ port: "sheet", type: "sheet" }),
};

const EFFECT_PICTURE: Job = {
  sends: "like", called: "the picture sent", name: () => "The picture",
  size: () => LARGE,
  prompt: (inputs) => sheetPrompt(words(inputs.words), !!inputs.like?.length),
  gives: () => ({ port: "sheet", type: "sheet" }),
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
    refuses: (s) => (by[String(s.provider)] ? job.lacks?.(s) : `This EDGEfactory does not know the provider "${s.provider}"`),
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
      const ask = { ...asked(settings, job.size(settings, inputs)), prompt: job.prompt(inputs, settings), pictures: await readPictures(inputs[job.sends], job.name) };
      const { port, type } = job.gives(inputs);
      await eachPicture(Number(settings.count), async () => {
        const { bytes, ending, model, usd } = await service.draw(ask, key!, signal);
        const about = { service: service.id, model, usd };
        if (!isForEffects(type)) return keep({ outputs: { [port]: { type, bytes, ending } }, ...about });
        // Not stopped by Stop: the picture is paid for. As it came when nothing can be made of it, for the same reason.
        const sheet = await onThread({ does: "sheet", bytes, side: SIDES[type] }).catch(() => undefined);
        await keep({ outputs: { [port]: { type, bytes: sheet ?? bytes, ending: sheet ? gridEnding(type) : ending } }, ...about });
        if (!sheet) throw new Error("The picture that came back is empty, or cannot be read. Try other words");
      });
    },
  };
}

/** `base` is a stand-in's address for every service, for the tests; none: each service's own. */
export const textToImage = (base?: string): Worker => drawing(TEXT_TO_IMAGE, base);
export const editImage = (base?: string): Worker => drawing(EDIT_IMAGE, base);
export const materialPicture = (base?: string): Worker => drawing(MATERIAL_PICTURE, base);
export const effectDesign = (base?: string): Worker => drawing(EFFECT_DESIGN, base);
export const animateEffect = (base?: string): Worker => drawing(ANIMATE_EFFECT, base);
export const effectPicture = (base?: string): Worker => drawing(EFFECT_PICTURE, base);
export const imageToViews = (base?: string): Worker => drawing(IMAGE_TO_VIEWS, base);
