// The thread that works on props with EDGEfab's core: a model of 20 MB takes it about 25 s to prepare, which would hold
// up every extension if it ran beside them. Asked through prop.ts, which also makes its calls to REDbridge.
import * as fs from "node:fs";
import * as path from "node:path";
import { parentPort, workerData } from "node:worker_threads";
import type { AddRequest, AddResult } from "@edgemodders/edgefab-core";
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

/** What the thread says: its result, how far it is, or a call to REDbridge for the other side to make. */
export type Said = { made: PropMade | AddResult } | { log: string } | { call: number; method: string; params?: Record<string, unknown> };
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

async function add({ request }: AddWork): Promise<AddResult> {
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
    return await edgefabCore().addToProject({
      ...request, log: (log) => say({ log }),
      call: (method, params) => new Promise((done, fail) => {
        waiting.set(++n, { done, fail });
        say({ call: n, method, params });
      }),
    });
  } finally {
    parentPort!.off("message", hear); // it would keep the thread
  }
}

const work = workerData as MakeWork | AddWork;
void (async () => say({ made: work.does === "make" ? await make(work) : await add(work) }))();
