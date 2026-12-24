// Text to image through OpenAI, with the person's own key, sent only to OpenAI. Each picture is a call of its
// own, so each is kept as soon as it is there. The calls' shape is EDGEfab's (its core/picture.ts); models and
// prices are from OpenAI's docs, read on 2026-12-23.
import * as fs from "node:fs";
import { Worker } from "./runner";
import { pictureOf } from "./pictures";

export const OPENAI_MODEL = "gpt-image-2.6-sunburst";
/** US dollars for a million tokens. */
const TEXT_IN = 5;
const IMAGE_IN = 8;
const IMAGE_OUT = 30;
/** US dollars for one picture: square, and wide or tall. */
const PRICES: Record<string, [number, number]> = {
  low: [0.02472, 0.01992], medium: [0.04347, 0.03396], high: [0.05268, 0.04116], xhigh: [0.09366, 0.07377], max: [0.21072, 0.16464],
};

const price = (s: Record<string, unknown>): number => (PRICES[String(s.quality)] ?? PRICES.max)[s.size === "1024x1024" ? 0 : 1];

interface Usage {
  output_tokens?: number;
  input_tokens?: number;
  input_tokens_details?: { text_tokens?: number; image_tokens?: number };
}

/** What a picture cost by the tokens OpenAI counted; the price list's figure when it did not say. */
function costOf(u: Usage | undefined, settings: Record<string, unknown>, references: number): number {
  if (typeof u?.output_tokens !== "number") return price(settings);
  const d = u.input_tokens_details;
  const input = d ? (d.text_tokens ?? 0) * TEXT_IN + (d.image_tokens ?? 0) * IMAGE_IN : (u.input_tokens ?? 0) * (references ? IMAGE_IN : TEXT_IN);
  return Math.round(u.output_tokens * IMAGE_OUT + input) / 1e6;
}

/** `base` is OpenAI's address; the tests give a stand-in's on this PC. */
export function textToImage(base = "https://api.openai.com"): Worker {
  return {
    refuses: (s) => (s.provider === "openai" ? undefined : "Google Gemini comes in a later version: choose OpenAI"),
    estimate: (s, wires) => ({
      service: "openai",
      calls: Number(s.count),
      usd: Number(s.count) * price(s),
      besides: wires > 1 ? "the reference pictures sent with the words" : undefined,
    }),
    async run({ settings, inputs, signal, key, keep }) {
      const prompt = inputs.prompt[0].text!;
      const references = await Promise.all((inputs.references ?? []).map(async (v, i) => {
        const bytes = await fs.promises.readFile(v.file!);
        const is = pictureOf(bytes);
        if (!is) throw new Error(`Reference ${i + 1} is not a PNG or a JPEG`);
        return { blob: new Blob([new Uint8Array(bytes)], { type: `image/${is.type}` }), name: `reference-${i + 1}.${is.type === "png" ? "png" : "jpg"}` };
      }));
      const asked = { model: OPENAI_MODEL, prompt, size: String(settings.size), quality: String(settings.quality), output_format: "png" };
      const one = async () => {
        let body: FormData | string;
        if (references.length) {
          body = new FormData();
          for (const [k, v] of Object.entries({ ...asked, n: "1" })) body.append(k, v);
          for (const r of references) body.append("image[]", r.blob, r.name);
        } else body = JSON.stringify({ ...asked, n: 1 });
        const res = await fetch(`${base}/v1/images/${references.length ? "edits" : "generations"}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, ...(typeof body === "string" ? { "Content-Type": "application/json" } : {}) },
          body,
          signal,
        }).catch((err: Error & { cause?: Error }) => {
          throw signal.aborted ? err : new Error(`OpenAI could not be reached: ${err.cause?.message ?? err.message}`);
        });
        const said = (await res.json().catch(() => ({}))) as { data?: { b64_json?: string }[]; usage?: Usage; error?: { message?: string; code?: string } };
        if (!res.ok) throw new Error(refusal(res.status, said.error?.message ?? `it answered ${res.status}`));
        const bytes = Buffer.from(said.data?.[0]?.b64_json ?? "", "base64");
        const is = pictureOf(bytes);
        if (!is) throw new Error("OpenAI sent no picture");
        await keep({
          outputs: { image: { type: "image", bytes, ending: is.type === "png" ? "png" : "jpg" } },
          service: "openai", model: OPENAI_MODEL, usd: costOf(said.usage, settings, references.length),
        });
      };
      const count = Number(settings.count);
      const ends = await Promise.allSettled(Array.from({ length: count }, one));
      const bad = ends.filter((e) => e.status === "rejected");
      if (!bad.length) return;
      const why = (bad[0].reason as Error).message;
      throw new Error(count > 1 && bad.length < count ? `${bad.length} of ${count} pictures failed. ${why}` : why);
    },
  };
}

function refusal(status: number, why: string): string {
  if (status === 401) return "OpenAI refused the key. Set another in REDcode's Keys; without REDcode, run Clear My API Key, and the next run asks for one";
  if (/safety|moderation|policy/i.test(why)) return `OpenAI will not draw that: ${why}`;
  if (status === 429) return `OpenAI says too many requests, or no credit left: ${why}`;
  return `OpenAI: ${why}`;
}
