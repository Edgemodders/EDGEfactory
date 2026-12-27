// What is done with the picture of 64 frames an image service draws, before and after. `readySheet` is EDGEfx's `ready`
// (its src/work/words.ts at 5a8b4ff, MIT): keep it the same, so a sheet made here looks as one made there.
import { SHEET_SIDE } from "../core/sheet";
import { Pixels } from "./resize";

/**
 * The picture made ready as a sheet: brightness is its colour and its shape, the near-black becomes clear, and every
 * frame fades out towards the edge of its cell, so nothing is cut off there. Nothing when the picture is all but black.
 */
export function readySheet({ width: w, height: h, data: from }: Pixels, side = SHEET_SIDE): Pixels | undefined {
  const [tw, th] = [w / side, h / side];
  const FLOOR = 0.02;
  const v = new Float32Array(w * h);
  let top = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const light = ((0.2126 * from[o] + 0.7152 * from[o + 1] + 0.0722 * from[o + 2]) / 255) * (from[o + 3] / 255);
      const [a, b] = [(((x % tw) + 0.5) / tw) * 2 - 1, (((y % th) + 0.5) / th) * 2 - 1];
      const r = (a ** 4 + b ** 4) ** 0.25 / 2 + Math.hypot(a, b) / 2; // between a square and a circle
      const t = Math.min(1, Math.max(0, (0.98 - r) / 0.33));
      const left = (Math.max(0, light - FLOOR) / (1 - FLOOR)) * t * t * (3 - 2 * t);
      v[y * w + x] = left;
      if (left > top) top = left;
    }
  }
  if (top < 0.05) return undefined;
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < v.length; i++) {
    const a = v[i] / top;
    const c = a > 0 ? Math.round(255 * Math.min(1, 0.35 + a)) : 0;
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = c;
    data[i * 4 + 3] = Math.round(255 * a);
  }
  return { width: w, height: h, data };
}

/** On black, nothing clear: how an image service is sent one, as it drew it. `ground`: on another grey, 255 for white. */
export function onBlack({ width, height, data: from }: Pixels, ground = 0): Pixels {
  const data = new Uint8Array(from.length);
  for (let i = 0; i < from.length; i += 4) {
    for (let c = 0; c < 3; c++) data[i + c] = Math.round((from[i + c] * from[i + 3] + ground * (255 - from[i + 3])) / 255);
    data[i + 3] = 255;
  }
  return { width, height, data };
}
