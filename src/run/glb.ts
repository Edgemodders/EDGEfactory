// A model file (GLB) with another material on some of its parts, for a look at it before the game shows it.
/* eslint-disable @typescript-eslint/no-explicit-any */
const padded = (b: Buffer, by: number) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, by)]);
const words = (...n: number[]) => { const b = Buffer.alloc(n.length * 4); n.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };

/** The model with a colour picture (PNG) on the materials named; its own bumps stay. None when the file is no such GLB or has none of them. */
export function withMaterial(glb: Buffer, names: readonly string[], png: Buffer, { repeat, rough, metal }: { repeat: number; rough: number; metal: boolean }): Buffer | undefined {
  if (glb.length < 28 || glb.readUInt32LE(0) !== 0x46546c67) return undefined;
  const long = glb.readUInt32LE(12);
  const json: any = JSON.parse(glb.toString("utf8", 20, 20 + long));
  const at = 20 + long;
  if (at + 8 > glb.length || !json.buffers?.length) return undefined;
  const bin = padded(glb.subarray(at + 8, at + 8 + glb.readUInt32LE(at)), 0);
  const its = (json.materials ?? []).filter((m: any) => names.some((n) => n.toLowerCase() === String(m.name).toLowerCase()));
  if (!its.length) return undefined;
  const push = (list: string, x: unknown): number => (json[list] ??= []).push(x) - 1;
  const image = push("images", { mimeType: "image/png", bufferView: push("bufferViews", { buffer: 0, byteOffset: bin.length, byteLength: png.length }) });
  const index = push("textures", { source: image, sampler: push("samplers", { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }) });
  for (const m of its) {
    m.pbrMetallicRoughness = { baseColorTexture: { index, extensions: { KHR_texture_transform: { scale: [repeat, repeat] } } }, roughnessFactor: rough, metallicFactor: metal ? 1 : 0 };
    delete m.emissiveTexture;
    delete m.emissiveFactor;
  }
  json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), "KHR_texture_transform"])];
  const all = Buffer.concat([bin, padded(png, 0)]);
  json.buffers[0].byteLength = all.length;
  const text = padded(Buffer.from(JSON.stringify(json)), 0x20);
  return Buffer.concat([words(0x46546c67, 2, 28 + text.length + all.length, text.length, 0x4e4f534a), text, words(all.length, 0x004e4942), all]);
}
