// Pictures through OpenAI, with the person's own key, sent only to OpenAI. Each picture is a call of its own, so
// each is kept as soon as it is there. The calls' shape is EDGEfab's (its core/picture.ts); models and prices are
// from OpenAI's docs, read on 2026-12-23, and the sizes on 2026-12-25.
import { pictureOf } from "./pictures";
import { Asked, ImageService, call, isLarge } from "./service";

export const OPENAI_MODEL = "gpt-image-2.6-sunburst";
/** US dollars for a million tokens. */
const TEXT_IN = 5;
const IMAGE_IN = 8;
const IMAGE_OUT = 30;
/** US dollars for one picture: square, and wide or tall. */
const PRICES: Record<string, [number, number]> = {
  low: [0.02472, 0.01992], medium: [0.04347, 0.03396], high: [0.05268, 0.04116], xhigh: [0.09366, 0.07377], max: [0.21072, 0.16464],
};

/**
 * 2048 by 2048 against 1024 by 1024. OpenAI lists no price for it: EDGEfab's pictures of that size took 3,568
 * tokens each at high quality, where the list has 1,756. For the other qualities it is taken to be the same.
 */
const LARGER = 3568 / 1756;

function price(a: Asked): number {
  const [square, wide] = PRICES[a.quality ?? ""] ?? PRICES.max;
  if (isLarge(a)) return square * LARGER;
  return ["1536x1024", "1024x1536"].includes(`${a.width}x${a.height}`) ? wide : square;
}

interface Usage {
  output_tokens?: number;
  input_tokens?: number;
  input_tokens_details?: { text_tokens?: number; image_tokens?: number };
}

/** What a picture cost by the tokens OpenAI counted; the price list's figure when it did not say. */
function costOf(u: Usage | undefined, asked: Asked, pictures: number): number {
  if (typeof u?.output_tokens !== "number") return price(asked);
  const d = u.input_tokens_details;
  const input = d ? (d.text_tokens ?? 0) * TEXT_IN + (d.image_tokens ?? 0) * IMAGE_IN : (u.input_tokens ?? 0) * (pictures ? IMAGE_IN : TEXT_IN);
  return Math.round(u.output_tokens * IMAGE_OUT + input) / 1e6;
}

/** `base` is OpenAI's address; the tests give a stand-in's on this PC. */
export function openai(base = "https://api.openai.com"): ImageService {
  return {
    id: "openai",
    price,
    besides: (sent) => sent && `${sent} with the words`,
    async draw(drawing, key, signal) {
      const { prompt, pictures, width, height, quality } = drawing;
      const asked = { model: OPENAI_MODEL, prompt, size: `${width}x${height}`, quality: quality ?? "high", output_format: "png" };
      let body: FormData | string;
      if (pictures.length) {
        body = new FormData();
        for (const [k, v] of Object.entries({ ...asked, n: "1" })) body.append(k, v);
        for (const [n, r] of pictures.entries()) body.append("image[]", new Blob([r.bytes], { type: `image/${r.type}` }), `reference-${n + 1}.${r.type === "png" ? "png" : "jpg"}`);
      } else body = JSON.stringify({ ...asked, n: 1 });
      const { ok, status, said } = await call("OpenAI", `${base}/v1/images/${pictures.length ? "edits" : "generations"}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, ...(typeof body === "string" ? { "Content-Type": "application/json" } : {}) },
        body,
        signal,
      });
      if (!ok) throw new Error(refusal(status, said.error?.message ?? `it answered ${status}`));
      const bytes = Buffer.from(said.data?.[0]?.b64_json ?? "", "base64");
      const is = pictureOf(bytes);
      if (!is) throw new Error("OpenAI sent no picture");
      return { bytes, ending: is.type === "png" ? "png" : "jpg", model: OPENAI_MODEL, usd: costOf(said.usage, drawing, pictures.length) };
    },
  };
}

function refusal(status: number, why: string): string {
  if (status === 401) return "OpenAI refused the key. Set another in REDcode's Keys; without REDcode, run Clear My API Key, and the next run asks for one";
  if (/safety|moderation|policy/i.test(why)) return `OpenAI will not draw that: ${why}`;
  if (status === 429) return `OpenAI says too many requests, or no credit left: ${why}`;
  return `OpenAI: ${why}`;
}
