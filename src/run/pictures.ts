// Pictures by their bytes: what they are and how large, before anything trusts or decodes them.

export interface Picture {
  type: "png" | "jpeg";
  width: number;
  height: number;
}

/** What a file's bytes are; undefined when neither a PNG nor a JPEG. */
export function pictureOf(b: Uint8Array): Picture | undefined {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length > 24 && v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a) return { type: "png", width: v.getUint32(16), height: v.getUint32(20) };
  if (b.length < 4 || v.getUint16(0) !== 0xffd8) return undefined;
  // A JPEG's size is in its frame header, some segments in.
  for (let at = 2; at + 9 < b.length && b[at] === 0xff; ) {
    const mark = b[at + 1];
    if (mark === 0xff) at++;
    else if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return { type: "jpeg", width: v.getUint16(at + 7), height: v.getUint16(at + 5) };
    else at += 2 + v.getUint16(at + 2);
  }
  return undefined;
}
