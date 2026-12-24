// Upscale's thread: reads a picture, makes it larger, and hands back a PNG. A large picture takes seconds,
// which would hold up every extension if it ran beside them.
import * as fs from "node:fs";
import { parentPort, workerData } from "node:worker_threads";
import * as jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { pictureOf } from "./pictures";
import { Pixels, enlarge } from "./resize";

/** The longest side a result may have. */
const LONGEST = 8192;

const { file, factor } = workerData as { file: string; factor: number };
const bytes = fs.readFileSync(file);
const is = pictureOf(bytes);
if (!is) throw new Error("The picture is not a PNG or a JPEG");
const [w, h] = [is.width * factor, is.height * factor];
if (Math.max(w, h) > LONGEST) throw new Error(`It would be ${w} x ${h}; the longest side can be ${LONGEST}`);
const pixels: Pixels = is.type === "png" ? PNG.sync.read(bytes) : jpeg.decode(bytes, { useTArray: true });
const large = enlarge(pixels, factor);
const png = new PNG({ width: large.width, height: large.height });
png.data = Buffer.from(large.data.buffer);
parentPort!.postMessage(new Uint8Array(PNG.sync.write(png)));
