// What a model is shown of the results it is asked about: each after its number, a picture made small enough or its
// words. Judge and Yes or No both ask this way.
import * as fs from "node:fs";
import { SIDES, isForEffects } from "../core/sheet";
import { Value } from "../core/state";
import { isPicture } from "../core/types";
import { VIEW_NAMES } from "../core/views";
import { LONGEST, Part, Reader } from "./ask";
import { onPicture } from "./picture-work";
import { pictureOf } from "./pictures";
import { Estimate } from "./runner";

const LARGEST = { width: LONGEST, height: LONGEST };

/** The file to look at for a result; nothing for words. */
export const lookAt = (v: Value): string | undefined => v.look?.file ?? (isPicture(v.type) ? v.file : undefined);

/** What a picture is, where that does not show by itself. */
export function about(v: Value): string {
  const grid = v.look ? [v.look.columns, v.look.rows] : isForEffects(v.type) ? [SIDES[v.type], SIDES[v.type]] : [1, 1];
  if (grid[0] * grid[1] > 1) return ` (one animation of a particle effect: ${grid[0] * grid[1]} frames, ${grid[0]} by ${grid[1]}, read left to right, then top to bottom. Judge the motion, not the grid)`;
  if (v.look || v.type === "design") return " (a texture for a particle effect, on black. Its colour is added later)";
  return v.type === "views" ? ` (one thing from four sides: ${VIEW_NAMES.join(", ")})` : "";
}

/** A file made small enough to look at, as a JPEG. */
export const small = (file: string, v: Value, longest: number, signal?: AbortSignal): Promise<Uint8Array> => onPicture({ does: "look", file, longest, on: v.look || isForEffects(v.type) ? "black" : "white" }, signal);

/** The results as they are sent, numbered in order. */
export async function shown(all: readonly Value[], signal: AbortSignal): Promise<Part[]> {
  const parts = await Promise.all(all.map(async (v, i): Promise<Part[]> => {
    const file = lookAt(v);
    if (file) return [{ text: `Image ${i + 1}${about(v)}:` }, { jpeg: await small(file, v, LONGEST, signal) }];
    if (v.text === undefined) throw new Error(`Number ${i + 1} has no picture to look at: it is an effect copied from one of the game's`);
    return [{ text: `Text ${i + 1}:\n${v.text}` }];
  }));
  return parts.flat();
}

/** What a question about these costs; `letters`: its own words. */
export function askingCosts(reader: Reader, all: readonly (Value | undefined)[], letters: number, calls: number): Estimate {
  const pictures = all.flatMap((v) => (!v || lookAt(v) ? [v ? sizeOf(lookAt(v)!) : LARGEST] : []));
  const words = letters + all.reduce((n, v) => n + (v?.text?.length ?? 60), 0);
  return {
    service: reader.id, calls, judges: all.length, usd: calls ? reader.price(pictures, words) : 0,
    besides: "long thinking by the model, which can add a few cents", ...(all.includes(undefined) ? { upTo: true } : {}),
  };
}

/** A picture's size as it is sent. */
function sizeOf(file: string): { width: number; height: number } {
  try {
    const is = pictureOf(fs.readFileSync(file));
    if (is) {
      const by = Math.min(1, LONGEST / Math.max(is.width, is.height));
      return { width: Math.round(is.width * by), height: Math.round(is.height * by) };
    }
  } catch {
    // Gone or locked: the run says so.
  }
  return LARGEST;
}

/** The model a block's settings name. */
export const readerOf = (by: Record<string, Reader>, s: Record<string, unknown>): Reader | undefined => (Object.prototype.hasOwnProperty.call(by, String(s.provider)) ? by[String(s.provider)] : undefined);
export const wordsOf = (s: Record<string, unknown>): string => String(s.prompt ?? "").trim();
