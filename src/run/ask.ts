// A question to a model that reads words and looks at pictures, answered in a fixed form: OpenAI, Google Gemini or
// Claude, with the person's own key, sent only to that service. Judge asks through this. The calls, the models and the
// prices are from each service's docs, read on 2026-12-27:
//   OpenAI  developers.openai.com/api/docs: models/gpt-6.1-terra, guides/images-vision, the Responses API's reference
//   Google  aistudio.google.com/docs: models/gemini-helium, pricing, media-resolution, structured-output
//   Claude  platform.claude.com/docs: build-with-claude/vision, structured-outputs
import { call } from "./service";

/** What is sent, in order: words, or a JPEG. */
export type Part = { text: string } | { jpeg: Uint8Array };

export interface Question {
  /** What the model is to do. */
  system: string;
  parts: Part[];
  /** The form of the answer: a JSON schema of one object, every field required. */
  form: { type: "object"; properties: Record<string, object>; required: string[]; additionalProperties: false };
}

export interface Answer {
  said: Record<string, unknown>;
  model: string;
  usd: number;
}

export interface Reader {
  id: string;
  /** About what a question costs, in US dollars, with pictures of these sizes and so many letters. */
  price(pictures: { width: number; height: number }[], letters: number): number;
  ask(q: Question, key: string, signal: AbortSignal): Promise<Answer>;
}

/** The longest side of a picture sent: its details show, and it costs a cent or so. */
export const LONGEST = 1536;
/** Room for what the model thinks and its answer. It is a limit, not what one costs. */
const MOST_OUT = 8000;
/** About what it thinks and answers, in tokens. Not measured yet. */
const USUAL_OUT = 1000;

interface Service {
  id: string;
  name: string;
  model: string;
  /** US dollars for a million tokens. */
  input: number;
  output: number;
  /** The tokens of one picture. */
  picture(size: { width: number; height: number }): number;
  base: string;
  path: string;
  headers(key: string): Record<string, string>;
  body(q: Question): object;
  read(said: any): { text?: string; no?: string; cut?: boolean; model?: string; tokensIn?: number; tokensOut?: number };
}

const base64 = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString("base64");
const patches = (side: number) => ({ width, height }: { width: number; height: number }): number => Math.ceil(width / side) * Math.ceil(height / side);
const texts = (content: any, type: string): string => (Array.isArray(content) ? content : []).filter((c) => c?.type === type && typeof c.text === "string").map((c) => c.text).join("");

const OPENAI: Service = {
  id: "openai", name: "OpenAI", model: "gpt-6.1-terra", input: 1, output: 5,
  // The docs list this for the models before it, not for this one by name.
  picture: (size) => Math.ceil(patches(32)(size) * 1.2),
  base: "https://api.openai.com", path: "/v1/responses",
  headers: (key) => ({ Authorization: `Bearer ${key}` }),
  body: (q) => ({
    model: OPENAI.model, instructions: q.system,
    input: [{ role: "user", content: q.parts.map((p) => ("text" in p ? { type: "input_text", text: p.text } : { type: "input_image", image_url: `data:image/jpeg;base64,${base64(p.jpeg)}`, detail: "high" })) }],
    text: { format: { type: "json_schema", name: "answer", schema: q.form, strict: true } },
    reasoning: { effort: "medium" }, max_output_tokens: MOST_OUT,
    store: false, // OpenAI keeps the words and the pictures for a month otherwise
  }),
  read: (said) => {
    const content = (Array.isArray(said.output) ? said.output : []).filter((o: any) => o?.type === "message").flatMap((o: any) => o.content ?? []);
    return {
      text: texts(content, "output_text"), no: content.find((c: any) => c?.type === "refusal")?.refusal ?? (said.incomplete_details?.reason === "content_filter" ? "its filter stopped the answer" : said.error?.message),
      cut: said.status === "incomplete", model: said.model, tokensIn: said.usage?.input_tokens, tokensOut: said.usage?.output_tokens,
    };
  },
};

const GEMINI: Service = {
  id: "gemini", name: "Google Gemini", model: "gemini-helium", input: 1.5, output: 7.5,
  picture: () => 1120, // whatever its size, at this resolution
  base: "https://generativelanguage.googleapis.com", path: "/v1beta/interactions",
  headers: (key) => ({ "x-goog-api-key": key, "Api-Revision": "2026-05-20" }),
  body: (q) => ({
    model: GEMINI.model, system_instruction: q.system,
    input: q.parts.map((p) => ("text" in p ? { type: "text", text: p.text } : { type: "image", mime_type: "image/jpeg", data: base64(p.jpeg), resolution: "high" })),
    response_format: { type: "text", mime_type: "application/json", schema: q.form },
    generation_config: { thinking_level: "medium", max_output_tokens: MOST_OUT },
    store: false, // Google keeps them for weeks otherwise
  }),
  read: (said) => {
    const content = (Array.isArray(said.steps) ? said.steps : []).filter((s: any) => s?.type === "model_output").flatMap((s: any) => s.content ?? []);
    const u = said.usage;
    return {
      text: texts(content, "text"), no: said.errors?.[0]?.message, cut: said.status === "incomplete", model: said.model,
      tokensIn: u?.total_input_tokens, tokensOut: u && (u.total_output_tokens ?? 0) + (u.total_thought_tokens ?? 0),
    };
  },
};

const CLAUDE: Service = {
  id: "anthropic", name: "Claude", model: "claude-opus-5-6", input: 4, output: 20,
  picture: (size) => Math.min(4784, patches(28)(size)),
  base: "https://api.anthropic.com", path: "/v1/messages",
  // One it declines is answered by another of its models instead, where that one may.
  headers: (key) => ({ "x-api-key": key, "anthropic-version": "2026-10-21", "anthropic-beta": "server-side-fallback-2026-07-01" }),
  body: (q) => ({
    model: CLAUDE.model, max_tokens: MOST_OUT, system: q.system, fallbacks: "default",
    messages: [{ role: "user", content: q.parts.map((p) => ("text" in p ? { type: "text", text: p.text } : { type: "image", source: { type: "base64", media_type: "image/jpeg", data: base64(p.jpeg) } })) }],
    output_config: { effort: "medium", format: { type: "json_schema", schema: q.form } },
  }),
  read: (said) => ({
    text: (Array.isArray(said.content) ? said.content : []).filter((c: any) => c?.type === "text").at(-1)?.text,
    no: said.stop_reason === "refusal" ? said.stop_details?.explanation ?? "it gave no reason" : undefined,
    cut: said.stop_reason === "max_tokens" || said.stop_reason === "schema_enforcement_failed", model: said.model,
    tokensIn: said.usage?.input_tokens, tokensOut: said.usage?.output_tokens,
  }),
};

/** The models to ask, by the service; `base` is a stand-in's address for each, for the tests. */
export function readers(base?: string): Record<string, Reader> {
  return Object.fromEntries([OPENAI, GEMINI, CLAUDE].map((s) => [s.id, reader(s, base ?? s.base)]));
}

function reader(s: Service, base: string): Reader {
  const cost = (tokensIn: number, tokensOut: number) => Math.round(tokensIn * s.input + tokensOut * s.output) / 1e6;
  const price: Reader["price"] = (pictures, letters) => cost(pictures.reduce((n, p) => n + s.picture(p), 0) + letters / 3, USUAL_OUT);
  return {
    id: s.id, price,
    async ask(q, key, signal) {
      const { ok, status, said } = await call(s.name, `${base}${s.path}`, { method: "POST", headers: { "Content-Type": "application/json", ...s.headers(key) }, body: JSON.stringify(s.body(q)), signal });
      if (!ok) throw new Error(refusal(s.name, status, said?.error?.message ?? `it answered ${status}`));
      const a = s.read(said ?? {});
      if (a.no) throw new Error(`${s.name} will not answer that: ${a.no}`);
      let answer: unknown;
      try {
        answer = a.cut ? undefined : JSON.parse(a.text ?? "");
      } catch {
        // Said below.
      }
      if (!answer || typeof answer !== "object") throw new Error(`${s.name} gave no whole answer. Run it again`);
      return { said: answer as Record<string, unknown>, model: a.model ?? s.model, usd: cost(a.tokensIn ?? 0, a.tokensOut ?? 0) };
    },
  };
}

function refusal(name: string, status: number, why: string): string {
  if (status === 401) return `${name} refused the key. Set another in REDcode's Keys; without REDcode, run Clear My API Key, and the next run asks for one`;
  if (status === 402 || /credit balance|insufficient.?quota|exceeded your current quota/i.test(why)) return `${name} says no credit is left: ${why}`;
  if (status === 403) return `${name} does not let this key ask its model: ${why}`;
  if (status === 429) return `${name} says too many requests, or its limit is reached: ${why}`;
  if (status === 529 || status === 503) return `${name} is overloaded. Run it again in a while`;
  return `${name}: ${why}`;
}
