// The thread that works on props with EDGEfab's core: a model of 20 MB takes it about 25 s to prepare, which would hold
// up every extension if it ran beside them. Asked through prop.ts, which also makes its calls to REDbridge.
import * as fs from "node:fs";
import * as path from "node:path";
import { parentPort, workerData } from "node:worker_threads";
import type { AddRequest, AddResult } from "@edgemodders/edgefab-core";
import { listed, partName } from "../core/parts";
import { edgefabCore } from "./edgefab";

export interface MakeWork {
  does: "make";
  model: string;
  name: string;
  /** The folder it is made in. */
  into: string;
  /** In metres; none: as the model has it. */
  height?: number;
  version: string;
  /** The Tripo plan the model was made on, when it was made there. */
  plan?: "paid" | "free";
}
export interface PropMade {
  /** EDGEfab's folder of it, as on its Desk. */
  folder: string;
  view?: string;
  size: { height: number; width: number; depth: number };
  parts: number;
  notes: string[];
}
export interface AddWork {
  does: "add";
  request: Omit<AddRequest, "call" | "log">;
}

/** What New material did, kept with its result. */
export interface Worn {
  /** The material's folder, a game path. */
  folder: string;
  /** The parts it was put on, each with the .mi it wears. */
  put: Record<string, string>;
  /** The material's own files, game paths. */
  files: string[];
}
export interface MaterialWork {
  does: "material";
  archive: string;
  raw: string;
  mesh: string;
  /** The prop's name, which its parts' names begin with. */
  object: string;
  /** Which parts, as a person names them; none: all. */
  parts: string[];
  picture: string;
  name: string;
  settings: { repeat: number; bumps: number; shine: "matte" | "satin" | "glossy"; metal: boolean };
  /** What the blocks before it put on: a part this one no longer covers gets it back. */
  under: Record<string, string>;
  /** What the block did the last time; `mine`: into the same folder, which is still its own. */
  before?: Worn & { mine: boolean };
}
export interface MaterialMade extends Worn {
  /** When it was made, as its record in the project says: another time there, and somebody made it anew. */
  made: string;
  /** Its colour picture, a PNG on disk. */
  colour: string;
  /** What the prop's parts are called. */
  names: string[];
}

/** What the thread says: its result, how far it is, or a call to REDbridge for the other side to make. */
export type Said = { made: PropMade | AddResult | MaterialMade } | { log: string } | { call: number; method: string; params?: Record<string, unknown> };
/** What it hears: a call's answer. */
export type Heard = { call: number; answer?: unknown; error?: string };

/** Whose a model from Tripo is, in EDGEfab's own words for one it had made itself (its core/make.ts). */
const LICENCES = {
  paid: { source: "tripo", plan: "paid", terms: "https://www.tripo3d.ai/terms", note: "Made on a paid Tripo plan: the model is yours to use, change and release (Tripo's terms, 5.2.2)." },
  free: { source: "tripo", plan: "free", terms: "https://www.tripo3d.ai/terms", note: "Made on a free Tripo plan: Tripo keeps all rights to the model (Tripo's terms, 5.2.1). Don't release it in a mod." },
} as const;

const say = (what: Said) => parentPort!.postMessage(what);

async function make({ model, name, into, height, version, plan }: MakeWork): Promise<PropMade> {
  const { folder, asset, prepared } = await edgefabCore().makeModel({ from: "file", file: model, name }, { version, base: into, ...(height ? { prepare: { height } } : {}) });
  // To EDGEfab it is a file from anywhere; here it is known whose it is, and that goes with it into a project.
  if (plan) await fs.promises.writeFile(path.join(folder, "asset.json"), JSON.stringify({ ...asset, license: LICENCES[plan] }, null, 2));
  return { folder, view: prepared.view, size: prepared.size, parts: prepared.materials.length, notes: prepared.notes };
}

/** `work` with a way to call REDbridge, by the other side. */
async function withBridge<T>(work: (call: AddRequest["call"]) => Promise<T>): Promise<T> {
  const waiting = new Map<number, { done(x: unknown): void; fail(e: Error): void }>();
  let n = 0;
  const hear = ({ call, answer, error }: Heard) => {
    const w = waiting.get(call);
    waiting.delete(call);
    if (error === undefined) w?.done(answer);
    else w?.fail(new Error(error));
  };
  parentPort!.on("message", hear);
  try {
    return await work((method, params) => new Promise((done, fail) => {
      waiting.set(++n, { done, fail });
      say({ call: n, method, params });
    }));
  } finally {
    parentPort!.off("message", hear); // it would keep the thread
  }
}

const add = ({ request }: AddWork): Promise<AddResult> => withBridge((call) => edgefabCore().addToProject({ ...request, call, log: (log) => say({ log }) }));

const material = (w: MaterialWork): Promise<MaterialMade> => withBridge(async (call) => {
  const { applyMaterial, backToModel, bridgeOver, imageAsPng, makeMaterial, partsOf } = edgefabCore();
  // EDGEmat's core asks the game's archives for the bumps to keep, and a prop's own are in the project.
  let [on, puts] = [0, 0];
  const bridge = bridgeOver((method, params) => {
    const { path: at, outFile } = (params ?? {}) as { path?: string; outFile?: string };
    const file = method === "texture.toPng" && at ? path.join(w.archive, ...at.split("\\")) : "";
    if (!file || !fs.existsSync(file)) return call(method, params as Record<string, unknown>);
    if (puts > 1) say({ log: `Putting it on part ${Math.min(++on, puts)} of ${puts}` });
    return call("texture.fileToPng", { file, outFile });
  });
  const { parts } = await partsOf(bridge, undefined, w.archive, w.mesh);
  const names = parts.map((p) => partName(p.name, w.object));
  const same = (a: string, b: string | undefined) => a.toLowerCase() === b?.toLowerCase();
  const picked = w.parts.length ? w.parts.map((want) => {
    const part = parts.find((p, i) => same(p.name, want) || same(names[i], want));
    if (!part) throw new Error(`${w.object} has no part named ${want}. Its parts: ${listed(names)}`);
    return part;
  }) : parts;
  const put = [...new Set(picked)];
  puts = put.length;
  const image = await imageAsPng(bridge, await fs.promises.readFile(w.picture), path.extname(w.picture));

  // Off the parts it was on and is not now, when they still wear it.
  for (const p of parts) {
    const old = w.before?.put[p.name];
    if (!old || put.includes(p) || !same(old, p.wears.mi)) continue;
    if (w.under[p.name]) await applyMaterial(bridge, w.archive, w.mesh, p.name, w.under[p.name]);
    else if (p.model) await backToModel(bridge, w.archive, w.mesh, p.name);
  }
  for (const p of put) if (p.model && p.wears.kind !== "model") await backToModel(bridge, w.archive, w.mesh, p.name);
  say({ log: "Putting it on" });
  const r = await makeMaterial(bridge, w.archive, { name: w.name, image, ...w.settings, made: { file: path.basename(w.picture) } }, put.map((p) => ({ mesh: w.mesh, material: p.name })));
  const files = r.written.filter((f) => !same(f, w.mesh));
  // The files it made there before and has no use for now: another repeat.
  const gone = w.before?.mine ? w.before.files.filter((f) => !files.some((x) => same(x, f)) && /^edgemat\\materials\\/i.test(f)) : [];
  for (const f of gone) {
    await fs.promises.rm(path.join(w.archive, ...f.split("\\")), { force: true });
    if (/\.xbm$/i.test(f)) await fs.promises.rm(path.join(w.raw, ...f.replace(/\.xbm$/i, ".png").split("\\")), { force: true });
  }
  const [slug, rawIts] = [r.folder.split("\\").at(-1)!, path.join(w.raw, ...r.folder.split("\\"))];
  const { made } = JSON.parse(await fs.promises.readFile(path.join(rawIts, `${slug}.edgemat.json`), "utf8")) as { made: string };
  return { folder: r.folder, made, files, put: Object.fromEntries(r.applied.map((a) => [a.material, a.mi])), colour: path.join(rawIts, `${slug}_d01.png`), names };
});

if (parentPort) {
  const work = workerData as MakeWork | AddWork | MaterialWork;
  void (async () => say({ made: work.does === "make" ? await make(work) : work.does === "add" ? await add(work) : await material(work) }))();
}
