// Pictures through Google Gemini, with the person's own key, sent only to Google. Each picture is a call of
// its own. The Interactions API, the model and the prices are from Google's docs, read on 2026-12-24
// (aistudio.google.com/docs: image-generation, pricing, api-errors, and the API reference).
import { pictureOf } from "./pictures";
import { Asked, ImageService, Size, call, isLarge } from "./service";

export const GEMINI_MODEL = "gemini-nano-banana-3";
const NAME = "Google Gemini";
/** US dollars for a million tokens. */
const INPUT = 1.5;
const TEXT_OUT = 7.5;
const IMAGE_OUT = 30;
/** US dollars for one picture, whatever its shape; what the model thinks first is counted beside it. */
const PRICES: Record<string, number> = { "1K": 0.0336, "2K": 0.0504, "4K": 0.113 };
const SHAPES = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9", "1:4", "4:1", "1:8", "8:1"];
const MOST_REFERENCES = 14;

interface Interaction {
  status?: string;
  steps?: { type?: string; content?: { type?: string; data?: string; text?: string }[] }[];
  errors?: { code?: string; message?: string }[];
  usage?: { total_input_tokens?: number; total_thought_tokens?: number; output_tokens_by_modality?: { modality?: string; tokens?: number }[] };
}

const resolutionOf = (a: Asked): string => a.resolution ?? (isLarge(a) ? "2K" : "1K");
const price = (a: Asked): number => PRICES[resolutionOf(a)] ?? PRICES["4K"];

/** Google takes a shape by name: the nearest of its own. */
function shapeOf({ width, height }: Size): string {
  const off = (shape: string) => {
    const [w, h] = shape.split(":").map(Number);
    return Math.abs(Math.log((width / height) * (h / w)));
  };
  return SHAPES.reduce((best, s) => (off(s) < off(best) ? s : best));
}

/** What a picture cost by the tokens Google counted; the price list's figure when it did not say. */
function costOf(u: Interaction["usage"], asked: Asked): number {
  const out = (image: boolean) => (u?.output_tokens_by_modality ?? []).filter((m) => (m.modality?.toLowerCase() === "image") === image).reduce((n, m) => n + (m.tokens ?? 0), 0);
  const images = out(true) * IMAGE_OUT || price(asked) * 1e6;
  return Math.round(images + (out(false) + (u?.total_thought_tokens ?? 0)) * TEXT_OUT + (u?.total_input_tokens ?? 0) * INPUT) / 1e6;
}

/** `base` is Google's address; the tests give a stand-in's on this PC. */
export function gemini(base = "https://generativelanguage.googleapis.com"): ImageService {
  return {
    id: "gemini",
    price,
    besides: (sent) => `${sent ? `${sent} and ` : ""}what the model thinks before it draws, usually a cent or less`,
    async draw(drawing, key, signal) {
      const { prompt, pictures } = drawing;
      if (pictures.length > MOST_REFERENCES) throw new Error(`${NAME} takes ${MOST_REFERENCES} reference pictures at most, and ${pictures.length} are wired in`);
      const body = JSON.stringify({
        model: GEMINI_MODEL,
        input: [{ type: "text", text: prompt }, ...pictures.map((r) => ({ type: "image", mime_type: `image/${r.type}`, data: Buffer.from(r.bytes).toString("base64") }))],
        response_format: { type: "image", mime_type: "image/png", aspect_ratio: shapeOf(drawing), image_size: resolutionOf(drawing) },
        store: false, // Google keeps the words and the pictures for weeks otherwise
      });
      const { ok, status, said } = await call(NAME, `${base}/v1beta/interactions`, {
        method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json", "Api-Revision": "2026-05-20" }, body, signal,
      });
      if (!ok) throw new Error(refusal(status, said.error?.code ?? said.error?.status, said.error?.message ?? `it answered ${status}`));
      const answer = said as Interaction;
      const content = (answer.steps ?? []).filter((s) => s.type === "model_output").flatMap((s) => s.content ?? []);
      // Drafts are in steps of their own ("thought"); of several pictures the last is the finished one.
      const bytes = Buffer.from(content.filter((c) => c.type === "image" && c.data).at(-1)?.data ?? "", "base64");
      const is = pictureOf(bytes);
      if (!is) {
        const e = answer.errors?.[0];
        const words = content.map((c) => c.text).filter(Boolean).join(" ").trim();
        throw new Error(e ? refusal(200, e.code, e.message ?? "it gave no reason") : words ? `${NAME} answered in words, not with a picture: ${words.slice(0, 200)}` : `${NAME} sent no picture`);
      }
      return { bytes, ending: is.type === "png" ? "png" : "jpg", model: GEMINI_MODEL, usd: costOf(answer.usage, drawing) };
    },
  };
}

function refusal(status: number, code: string | undefined, why: string): string {
  const c = (code ?? "").toLowerCase();
  if (/safety|prohibited|blocklist|jailbreak|content_blocked|recitation/.test(c)) return `${NAME} will not draw that: ${why}`;
  if (status === 402) return `${NAME} says no credit is left: ${why}`;
  // A limit reached names billing too, on a paid plan as well.
  if (/free.?tier/i.test(why) || (status !== 429 && /billing/i.test(why))) return `${NAME} makes no pictures on its free tier: turn on billing for the key's project at aistudio.google.com. It says: ${why}`;
  if (status === 401 || /authentication|unauthenticated/.test(c) || /api key/i.test(why)) return `${NAME} refused the key. Set another in REDcode's Keys; without REDcode, run Clear My API Key, and the next run asks for one`;
  if (status === 403) return `${NAME} does not let this key make pictures: ${why}`;
  if (status === 429) return `${NAME} says too many requests, or its limit is reached: ${why}`;
  return `${NAME}: ${why}`;
}
