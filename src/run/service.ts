// What the image services have in common: what each is asked and gives, the pictures sent along, the call, and
// several pictures at a time.
import * as fs from "node:fs";
import { isForEffects } from "../core/sheet";
import { Value } from "../core/state";
import { onPicture } from "./picture-work";
import { Picture, pictureOf } from "./pictures";

export interface Size {
  width: number;
  height: number;
}

/** What decides a picture's price. */
export interface Asked extends Size {
  /** OpenAI's own setting. */
  quality?: string;
  /** Google Gemini's own, where a block has it; else it goes by the size. */
  resolution?: string;
}

export interface Drawing extends Asked {
  prompt: string;
  /** Sent with the words, in this order. */
  pictures: { bytes: Uint8Array; type: Picture["type"] }[];
}

export interface Drawn {
  bytes: Uint8Array;
  ending: "png" | "jpg";
  model: string;
  usd: number;
}

export interface ImageService {
  id: string;
  /** About what one picture costs, in US dollars. */
  price(asked: Asked): number;
  /** What that leaves out; `sent` names the pictures sent along. */
  besides(sent?: string): string | undefined;
  /** One picture, by one call. */
  draw(drawing: Drawing, key: string, signal: AbortSignal): Promise<Drawn>;
}

/** The largest a block asks for by itself, which is what four views need. */
export const LARGE: Size = { width: 2048, height: 2048 };
/** The most pixels of the services' small pictures, whose prices they list. */
export const isLarge = ({ width, height }: Size): boolean => width * height > 1536 * 1024;

/**
 * The size to ask for so a changed picture is like the one given: its shape, and as large, between 1024 and 2048
 * on a side. Edges in 16s and no longer than 3 to 1, as OpenAI takes them.
 */
export function sizeLike({ width, height }: Size): Size {
  const shape = Math.min(2.9, Math.max(1 / 2.9, width / height));
  const pixels = Math.min(LARGE.width * LARGE.height, Math.max(1024 * 1024, width * height));
  const edge = (n: number) => Math.round(n / 16) * 16;
  return { width: edge(Math.sqrt(pixels * shape)), height: edge(Math.sqrt(pixels / shape)) };
}

/** The pictures wired in, in their order; `name` says which one is no picture. */
export async function readPictures(values: readonly Value[] = [], name = (n: number) => `Reference ${n}`): Promise<Drawing["pictures"]> {
  return Promise.all(values.map(async (v, i) => {
    // One drawn for an effect is clear where it is dark, which a service might take for white.
    const bytes = isForEffects(v.type) ? await onPicture({ does: "on-black", file: v.file! }) : await fs.promises.readFile(v.file!);
    const is = pictureOf(bytes);
    if (!is) throw new Error(`${name(i + 1)} is not a PNG or a JPEG`);
    return { bytes: new Uint8Array(bytes), type: is.type };
  }));
}

/** Calls a service; `service` is its name, for when it cannot be reached. */
export async function call(service: string, url: string, init: RequestInit & { signal: AbortSignal }): Promise<{ ok: boolean; status: number; said: any }> {
  const res = await fetch(url, init).catch((err: Error & { cause?: Error }) => {
    throw init.signal.aborted ? err : new Error(`${service} could not be reached: ${err.cause?.message ?? err.message}`);
  });
  return { ok: res.ok, status: res.status, said: await res.json().catch(() => ({})) };
}

/** Makes so many pictures at a time, a call each; those that come are kept whatever happens to the others. */
export async function eachPicture(count: number, one: () => Promise<void>): Promise<void> {
  const ends = await Promise.allSettled(Array.from({ length: count }, one));
  const bad = ends.filter((e) => e.status === "rejected");
  if (!bad.length) return;
  const why = (bad[0].reason as Error).message;
  throw new Error(count > 1 && bad.length < count ? `${bad.length} of ${count} pictures failed. ${why}` : why);
}
