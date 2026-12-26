// The thread that works on pictures: reads one, changes it, and hands back a PNG. A large picture takes a second or
// more, which would hold up every extension if it ran beside them. Asked through picture-thread.ts.
import * as fs from "node:fs";
import { parentPort, workerData } from "node:worker_threads";
import * as jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { PictureWork } from "./picture-thread";
import { pictureOf } from "./pictures";
import { Pixels, enlarge } from "./resize";
import { onBlack, readySheet } from "./sheet";

/** The longest side a result may have. */
const LONGEST = 8192;

const work = workerData as PictureWork;
const bytes = "file" in work ? fs.readFileSync(work.file) : work.bytes;
const is = pictureOf(bytes);
if (!is) throw new Error("The picture is not a PNG or a JPEG");
const read = (): Pixels => (is.type === "png" ? PNG.sync.read(Buffer.from(bytes)) : jpeg.decode(bytes, { useTArray: true }));

function made(): Pixels | undefined {
  if (work.does === "sheet") return readySheet(read(), work.side);
  if (work.does === "on-black") return onBlack(read());
  const [w, h] = [is!.width * work.factor, is!.height * work.factor];
  if (Math.max(w, h) > LONGEST) throw new Error(`It would be ${w} x ${h}; the longest side can be ${LONGEST}`);
  return enlarge(read(), work.factor);
}

const out = made();
if (!out) parentPort!.postMessage(undefined);
else {
  const png = new PNG({ width: out.width, height: out.height });
  png.data = Buffer.from(out.data.buffer);
  parentPort!.postMessage(new Uint8Array(PNG.sync.write(png)));
}
