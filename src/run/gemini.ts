// Text to image through Google Gemini, with the person's own key, sent only to Google. Each picture is a call of
// its own. The Interactions API, the model and the prices are from Google's docs, read on 2026-12-24
// (aistudio.google.com/docs: image-generation, pricing, api-errors, and the API reference).
import { Worker } from "./runner";
import { pictureOf } from "./pictures";
import { call, eachPicture, readReferences } from "./service";

export const GEMINI_MODEL = "gemini-nano-banana-3";
const NAME = "Google Gemini";
/** US dollars for a million tokens. */
const INPUT = 1.5;
const TEXT_OUT = 7.5;
const IMAGE_OUT = 30;
/** US dollars for one picture, whatever its shape; what the model thinks first is counted beside it. */
const PRICES: Record<string, number> = { "1K": 0.0336, "2K": 0.0504, "4K": 0.113 };
const SHAPES: Record<string, string> = { "1024x1024": "1:1", "1536x1024": "3:2", "1024x1536": "2:3" };
const MOST_REFERENCES = 14;

interface Interaction {
  status?: string;
  steps?: { type?: string; content?: { type?: string; data?: string; text?: string }[] }[];
  errors?: { code?: string; message?: string }[];
  usage?: { total_input_tokens?: number; total_thought_tokens?: number; output_tokens_by_modality?: { modality?: string; tokens?: number }[] };
}

const price = (s: Record<string, unknown>): number => PRICES[String(s.resolution)] ?? PRICES["4K"];

/** What a picture cost by the tokens Google counted; the price list's figure when it did not say. */
function costOf(u: Interaction["usage"], settings: Record<string, unknown>): number {
  const out = (image: boolean) => (u?.output_tokens_by_modality ?? []).filter((m) => (m.modality?.toLowerCase() === "image") === image).reduce((n, m) => n + (m.tokens ?? 0), 0);
  const images = out(true) * IMAGE_OUT || price(settings) * 1e6;
  return Math.round(images + (out(false) + (u?.total_thought_tokens ?? 0)) * TEXT_OUT + (u?.total_input_tokens ?? 0) * INPUT) / 1e6;
}

/** `base` is Google's address; the tests give a stand-in's on this PC. */
export function gemini(base = "https://generativelanguage.googleapis.com"): Worker {
  return {
    estimate: (s, wires) => ({
      service: "gemini",
      calls: Number(s.count),
      usd: Number(s.count) * price(s),
      besides: `${wires > 1 ? "the reference pictures and " : ""}what the model thinks before it draws, usually a cent or less`,
    }),
    async run({ settings, inputs, signal, key, keep }) {
      const references = await readReferences(inputs.references);
      if (references.length > MOST_REFERENCES) throw new Error(`${NAME} takes ${MOST_REFERENCES} reference pictures at most, and ${references.length} are wired in`);
      const body = JSON.stringify({
        model: GEMINI_MODEL,
        input: [{ type: "text", text: inputs.prompt[0].text! }, ...references.map((r) => ({ type: "image", mime_type: `image/${r.type}`, data: Buffer.from(r.bytes).toString("base64") }))],
        response_format: { type: "image", mime_type: "image/png", aspect_ratio: SHAPES[String(settings.size)], image_size: String(settings.resolution) },
        store: false, // Google keeps the words and the pictures for weeks otherwise
      });
      await eachPicture(Number(settings.count), async () => {
        const { ok, status, said } = await call(NAME, `${base}/v1beta/interactions`, {
          method: "POST", headers: { "x-goog-api-key": key!, "Content-Type": "application/json", "Api-Revision": "2026-05-20" }, body, signal,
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
        await keep({
          outputs: { image: { type: "image", bytes, ending: is.type === "png" ? "png" : "jpg" } },
          service: "gemini", model: GEMINI_MODEL, usd: costOf(answer.usage, settings),
        });
      });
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
