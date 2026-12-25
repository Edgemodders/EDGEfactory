// What the image services have in common: the pictures sent along, the call, and several pictures at a time.
import * as fs from "node:fs";
import { Value } from "../core/state";
import { Picture, pictureOf } from "./pictures";

/** The pictures wired in, in their order. */
export async function readReferences(values: readonly Value[] = []): Promise<{ bytes: Uint8Array; type: Picture["type"] }[]> {
  return Promise.all(values.map(async (v, i) => {
    const bytes = await fs.promises.readFile(v.file!);
    const is = pictureOf(bytes);
    if (!is) throw new Error(`Reference ${i + 1} is not a PNG or a JPEG`);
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
