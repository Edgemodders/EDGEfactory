// The process that works on pictures: reads one, changes it, and hands back a PNG, or a JPEG to look at. A large picture takes a second or
// more, which would hold up every extension if it ran beside them. Asked through picture-work.ts.
import * as fs from "node:fs";
import * as jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { serve } from "./beside";
import { PictureWork } from "./picture-work";
import { pictureOf } from "./pictures";
import { Pixels, enlarge, quarter, shrink } from "./resize";
import { onBlack, readySheet } from "./sheet";

/** Of 100: what a JPEG loses at this is not to be seen. */
const JPEG_QUALITY = 92;

/** The longest side a result may have. */
const LONGEST = 8192;

/** The picture that comes of it; nothing for a sheet that is all but black. */
function picture(work: PictureWork): Uint8Array | undefined {
  const bytes = "file" in work ? fs.readFileSync(work.file) : work.bytes;
  const is = pictureOf(bytes);
  if (!is) throw new Error("The picture is not a PNG or a JPEG");
  const read = (): Pixels => (is.type === "png" ? PNG.sync.read(Buffer.from(bytes)) : jpeg.decode(bytes, { useTArray: true }));

  const made = (): Pixels | undefined => {
    if (work.does === "sheet") return readySheet(read(), work.side);
    if (work.does === "on-black") return onBlack(read());
    if (work.does === "quarter") return quarter(read(), work.at);
    if (work.does === "look") return shrink(onBlack(read(), work.on === "white" ? 255 : 0), work.longest);
    const [w, h] = [is.width * work.factor, is.height * work.factor];
    if (Math.max(w, h) > LONGEST) throw new Error(`It would be ${w} x ${h}; the longest side can be ${LONGEST}`);
    return enlarge(read(), work.factor);
  };
  const out = made();
  if (!out) return undefined;
  if (work.does === "look") return new Uint8Array(jpeg.encode({ ...out, data: Buffer.from(out.data.buffer) }, JPEG_QUALITY).data);
  const png = new PNG({ width: out.width, height: out.height });
  png.data = Buffer.from(out.data.buffer);
  return new Uint8Array(PNG.sync.write(png));
}

serve(picture);
