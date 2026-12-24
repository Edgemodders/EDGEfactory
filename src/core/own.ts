// Blocks of the person's own, made by hand or by an assistant over MCP: a definition as data, checked here,
// and what it does in one of two ways. A prompt asks the image service for a picture, with the blocks'
// words and settings put in it. A script is one JavaScript module, run on this PC (src/run/script.ts).
import { BlockKind, InputPort, MY_BLOCKS, OutputPort, PICTURE_SETTINGS } from "./blocks";
import { SettingSchema, schemaProblems } from "./settings";
import { PORT_TYPES, PortType, WireType } from "./types";

export interface OwnBlock {
  format: 1;
  title: string;
  description: string;
  inputs: InputPort[];
  outputs: OutputPort[];
  settings: Record<string, SettingSchema>;
  /** What the image service is asked, with {{input}} and {{setting}} filled in. With none, the block has a script. */
  prompt?: string;
}

/** What a block of one's own can give: the types whose files anything can make. */
export const OWN_OUTPUTS: PortType[] = ["text", "image", "views", "model"];
export const OWN_KIND = /^own-[a-z0-9]+(-[a-z0-9]+)*$/;

/** The name's own id, one no other block has. */
export function newKind(title: string, taken: (kind: string) => boolean): string {
  const slug = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "block";
  for (let n = 1; ; n++) {
    const kind = `own-${slug}${n > 1 ? `-${n}` : ""}`;
    if (!taken(kind)) return kind;
  }
}

const holes = (prompt: string) => [...prompt.matchAll(/\{\{\s*([\w-]+)\s*\}\}/g)].map((m) => m[1]);

/** A definition from a file or an assistant, with everything wrong with it in words. */
export function readOwn(raw: any): { block?: OwnBlock; problems: string[] } {
  const out: string[] = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { problems: ["It is not an object"] };
  if ((raw.format ?? 1) !== 1) return { problems: [`It is in format ${raw.format}, which this EDGEfactory does not know`] };
  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (!title || title.length > 60) out.push("The title needs 1 to 60 letters");
  const description = typeof raw.description === "string" ? raw.description.trim() : "";
  if (description.length > 400) out.push("The description can have 400 letters; the page can say more");

  const port = (p: any, what: string, ids: Set<string>): boolean => {
    if (!p || typeof p !== "object") return out.push(`${what} is not an object`), false;
    if (typeof p.id !== "string" || !/^[a-z][a-z0-9-]{0,31}$/.test(p.id)) return out.push(`${what}: its id "${p.id}" needs small letters, digits and dashes, starting with a letter`), false;
    if (ids.has(p.id)) return out.push(`${what}: there are two with the id "${p.id}"`), false;
    ids.add(p.id);
    if (typeof p.title !== "string" || !p.title.trim()) return out.push(`${what} "${p.id}" has no title`), false;
    return true;
  };
  const list = (v: unknown, what: string): any[] => (v === undefined ? [] : Array.isArray(v) ? v : (out.push(`"${what}" is not a list`), []));
  const inIds = new Set<string>();
  const inputs = list(raw.inputs, "inputs").flatMap((p, i): InputPort[] => {
    if (!port(p, `Input ${i + 1}`, inIds)) return [];
    const accepts = (Array.isArray(p.accepts) ? p.accepts : []) as WireType[];
    if (!accepts.length || accepts.some((t) => !PORT_TYPES.includes(t as PortType))) return out.push(`Input "${p.id}" needs "accepts", from ${PORT_TYPES.join(", ")}`), [];
    return [{ id: p.id, title: p.title.trim(), accepts: [...new Set(accepts)], ...(p.list ? { list: true } : {}), ...(p.optional ? { optional: true } : {}) }];
  });
  const outIds = new Set<string>();
  const outputs = list(raw.outputs, "outputs").flatMap((p, i): OutputPort[] => {
    if (!port(p, `Output ${i + 1}`, outIds)) return [];
    if (!OWN_OUTPUTS.includes(p.type)) return out.push(`Output "${p.id}" needs a "type", one of ${OWN_OUTPUTS.join(", ")}`), [];
    return [{ id: p.id, title: p.title.trim(), type: p.type }];
  });
  if (!outputs.length && !out.length) out.push("It needs an output");

  const settings: Record<string, SettingSchema> = {};
  if (raw.settings !== undefined && (typeof raw.settings !== "object" || !raw.settings || Array.isArray(raw.settings))) out.push('"settings" is not an object');
  else for (const [key, s] of Object.entries<any>(raw.settings ?? {})) {
    if (!/^[a-zA-Z][\w-]{0,31}$/.test(key)) out.push(`The setting "${key}" needs a name of letters, digits and dashes`);
    else if (!s || typeof s !== "object") out.push(`The setting "${key}" is not an object`);
    else if (s.enum !== undefined && (!Array.isArray(s.enum) || s.enum.some((x: unknown) => typeof x !== "string"))) out.push(`The setting "${key}": its choices are not a list of texts`);
    else {
      const { type, title: t, description: d, default: v, enum: e, enumTitles, minimum, maximum, format, extensions } = s;
      const kept = { type, title: t, description: d, default: v, enum: e, enumTitles, minimum, maximum, format, extensions };
      settings[key] = Object.fromEntries(Object.entries(kept).filter(([, x]) => x !== undefined)) as unknown as SettingSchema;
      if (format !== undefined && !["multiline", "file", "folder"].includes(format)) out.push(`The setting "${key}": there is no format "${format}"`);
    }
  }
  out.push(...schemaProblems({ type: "object", properties: settings }).map((x) => `Setting ${x}`));

  const prompt = raw.prompt === undefined ? undefined : typeof raw.prompt === "string" && raw.prompt.trim() ? raw.prompt : (out.push("The prompt is empty"), undefined);
  if (prompt !== undefined) {
    if (outputs.length > 1 || outputs.some((o) => o.type !== "image" && o.type !== "views")) out.push("A block with a prompt has one output, an image or views");
    for (const k of Object.keys(settings)) if (Object.keys(PICTURE_SETTINGS).includes(k)) out.push(`A block with a prompt already has the setting "${k}"`);
    for (const i of inputs) if (!i.accepts.every((t) => t === "text") && !i.accepts.every((t) => t === "image" || t === "views")) out.push(`Input "${i.id}": a block with a prompt takes text, or pictures, at one input`);
    for (const h of holes(prompt)) {
      const input = inputs.find((i) => i.id === h);
      if (input ? !input.accepts.includes("text") : !settings[h]) out.push(`The prompt names {{${h}}}, which is no text input and no setting`);
    }
  }
  if (out.length) return { problems: out };
  return { block: { format: 1, title, description, inputs, outputs, settings, ...(prompt !== undefined ? { prompt } : {}) }, problems: [] };
}

/** What is wrong with a script, as far as it shows without running it. */
export function codeProblem(code: string): string | undefined {
  if (!code.trim()) return "The script is empty";
  if (!/\bexport\s+default\b/.test(code)) return "The script needs an `export default` function";
  if (/\b(?:from|import)\s*\(?\s*["'`]\.{1,2}\//.test(code)) return "The script is one file: it cannot import another by a relative path";
  return undefined;
}

/** The block kind the canvas and the runner know. */
export function kindOf(kind: string, b: OwnBlock, version: string, guide: boolean): BlockKind {
  return {
    kind, title: b.title, group: MY_BLOCKS, description: b.description, inputs: b.inputs, outputs: b.outputs,
    settings: { type: "object", properties: { ...b.settings, ...(b.prompt !== undefined ? PICTURE_SETTINGS : {}) } },
    runner: b.prompt !== undefined ? "remote" : "local", works: true, own: true, version, ...(guide ? { guide } : {}),
  };
}

/** The prompt with the words that came in and the settings in their places. */
export function fillPrompt(prompt: string, words: Record<string, string[]>, settings: Record<string, unknown>): string {
  const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
  return prompt.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_, k: string) => (own(words, k) ? words[k].join("\n") : own(settings, k) ? String(settings[k] ?? "") : "")).trim();
}
