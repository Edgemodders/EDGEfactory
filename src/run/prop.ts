// EDGEfab's steps, by its own code (its core, from npm): a model becomes a prop in the pipeline's results, never on
// EDGEfab's Desk, and a prop is built into a WolvenKit project. The project's files are written through REDbridge,
// which the host brings (src/redcode.ts), so there is no VS Code in here.
import * as fs from "node:fs";
import * as path from "node:path";
import { Worker as Thread } from "node:worker_threads";
import type { AddRequest, AddResult } from "@edgemodders/edgefab-core";
import { listed, partName } from "../core/parts";
import { edgefabCore } from "./edgefab";
import type { AddWork, Heard, MakeWork, MaterialMade, MaterialWork, PropMade, Said, Worn } from "./prop-worker";
import { Worker } from "./runner";

/** What Add to project keeps of what it built: all that a block after it needs to find it. */
export interface GameObject {
  format: 1;
  name: string;
  /** The project's folder. */
  project: string;
  /** Game paths. */
  entity: string;
  mesh: string;
  appearance: string;
  size?: { height: number; width: number; depth: number };
  /** EDGEfab's id of the prop in it. */
  prop: string;
  /** The parts with a new material on, each with its .mi; and the files it needs besides those in its own folder, game paths. */
  wears?: Record<string, string>;
  also?: string[];
  /** What the New material block that gave this did. */
  worn?: Worn;
  /** The materials that block made in the project, each with when. */
  made?: Record<string, string>;
}

export const named = ({ name }: Record<string, unknown>) => (String(name).trim() && !/[a-z0-9]/i.test(String(name)) ? "Its name needs a letter from A to Z or a digit" : undefined);
const metres = (n: number) => `${+n.toFixed(2)} m`;

/** Work on a thread of its own (prop-worker.ts). `call` makes its calls to REDbridge; `signal` ends it. */
export function onThread(work: MakeWork, ways: { signal: AbortSignal }): Promise<PropMade>;
export function onThread(work: AddWork, ways: { call: AddRequest["call"]; log(line: string): void }): Promise<AddResult>;
export function onThread(work: MaterialWork, ways: { call: AddRequest["call"]; log(line: string): void }): Promise<MaterialMade>;
export function onThread(work: MakeWork | AddWork | MaterialWork, { signal, call, log }: { signal?: AbortSignal; call?: AddRequest["call"]; log?(line: string): void }): Promise<unknown> {
  return new Promise((done, fail) => {
    signal?.throwIfAborted();
    const thread = new Thread(path.join(__dirname, "prop-worker.js"), { workerData: work });
    const stop = () => void thread.terminate();
    const answer = (x: Heard) => thread.postMessage(x);
    signal?.addEventListener("abort", stop);
    thread.on("message", (m: Said) => {
      if ("made" in m) done(m.made);
      else if ("log" in m) log?.(m.log);
      else call!(m.method, m.params ?? {}).then((a) => answer({ call: m.call, answer: a }), (e: Error) => answer({ call: m.call, error: e.message || String(e) }));
    });
    thread.once("error", fail);
    thread.once("exit", () => {
      signal?.removeEventListener("abort", stop);
      fail(new Error("Stopped")); // after a result it changes nothing
    });
  });
}

export const makeProp = (version: string): Worker => ({
  refuses: named,
  async run({ settings, inputs, pipeline, signal, say, room, keep }) {
    const model = inputs.model[0];
    // One made by a block is called model, whatever it is, and one in EDGEfab's folder of a prop original.
    const its = /\.factory[\\/][^\\/]+[\\/]t\d+-/.test(model.file!) ? pipeline : /\.prop\.asset[\\/]source[\\/]raw[\\/]([^\\/]+)[\\/]original\.glb$/i.exec(model.file!)?.[1] ?? path.parse(model.file!).name;
    const into = await room();
    say("Preparing it for the game");
    try {
      const made = await onThread({
        does: "make",
        model: model.file!, into, name: String(settings.name ?? "").trim() || its || "Prop", version: `in EDGEfactory ${version}`,
        ...(settings.size !== "own" ? { height: Number(settings.height) } : {}), ...(model.plan ? { plan: model.plan } : {}),
      }, { signal });
      const { height, width, depth } = made.size;
      await keep({
        outputs: { prop: { type: "prop", file: made.folder, ...(made.view ? { view: made.view } : {}) } },
        ...(model.plan ? { plan: model.plan } : {}),
        note: [`${metres(height)} high, ${metres(width)} wide, ${metres(depth)} deep, in ${made.parts === 1 ? "1 part" : `${made.parts} parts`}.`, ...made.notes].join(" "),
      });
    } catch (err) {
      // The thread has ended, so nothing writes there any more; the folder was made for this result alone.
      if (signal.aborted) for (const f of await fs.promises.readdir(into)) await fs.promises.rm(path.join(into, f), { recursive: true, force: true }).catch(() => undefined);
      throw err;
    }
  },
});

export interface ProjectHost {
  /** REDbridge, for one piece of work. Throws with why there is none. */
  bridge(): Promise<AddRequest["call"]>;
  /** Asks whether a prop, or a material, the block did not put there may be replaced. */
  replace(name: string, project: string, what: "prop" | "material"): Promise<boolean>;
}

let last: Promise<unknown> = Promise.resolve();
/** One at a time, as two may write in the same project. */
export function inTurn(work: () => Promise<void>): Promise<void> {
  const next = last.then(work);
  last = next.catch(() => undefined);
  return next;
}

export function addToProject(host: ProjectHost): Worker {
  return {
    refuses: named,
    async run({ settings, inputs, earlier, signal, say, room, keep }) {
      const { projectFolders, readItem, slug } = edgefabCore();
      const [prop, folder] = [inputs.prop[0], inputs.project[0].file!];
      const project = projectFolders(folder);
      if (!project) throw new Error(`${folder} is not a WolvenKit project: it has no .cpmodproj file and no source\\archive folder. Choose another folder in the Project block`);
      const item = readItem(prop.file!);
      const name = slug(String(settings.name ?? "").trim() || item.name, "prop");
      const at = path.join("props", name, name);
      const mod = slug(project.name, "mod");

      await inTurn(async () => {
        signal.throwIfAborted();
        if (fs.existsSync(path.join(project.archive, mod, `${at}.mesh`))) {
          const there = readJson<{ asset?: { id?: string } }>(path.join(project.raw, mod, `${at}.edgefab.json`))?.asset?.id;
          const mine = there !== undefined && earlier.some((t) => readJson<GameObject>(t.outputs.gameobject?.file)?.prop === there);
          if (!mine && !(await host.replace(name, project.name, "prop"))) throw new Error(`${project.name} already has a prop named ${name}, and it was left as it is. Give this one another File name in its settings`);
          signal.throwIfAborted();
        }
        const call = await host.bridge();
        const into = await room();
        // From here it goes on to its end, also when it is stopped: half a prop in the project is worse than a whole one.
        const r = await onThread({ does: "add", request: { item: prop.file!, project, name, collision: settings.collision as AddRequest["collision"] } }, {
          call, log: (line) => say(signal.aborted ? "Finishing: it cannot stop half way" : line.trim().replace(/:$/, "")),
        });
        const object: GameObject = { format: 1, name, project: project.dir, entity: r.entity, mesh: r.mesh, appearance: "default", size: item.prepared.size, prop: item.asset.id };
        const file = path.join(into, "gameobject.json");
        await fs.promises.writeFile(file, `${JSON.stringify(object, null, 2)}\n`);
        let view: string | undefined;
        if (prop.view) {
          view = path.join(into, "view.glb");
          // The same bytes once, where the disk can: a model may be 20 MB and more.
          await fs.promises.link(prop.view, view).catch(() => fs.promises.copyFile(prop.view!, view!));
        }
        await keep({
          outputs: { gameobject: { type: "gameobject", file, ...(view ? { view } : {}) } }, ...(prop.plan ? { plan: prop.plan } : {}),
          note: [`${r.replaced ? "Replaced" : "Added"} in ${project.name}: ${r.entity}${r.materials.length > 1 ? `, with the parts ${listed(r.materials.map((m) => partName(m.name, name)))}` : ""}.`, ...r.notes].join(" "),
        });
      });
    },
  };
}

export function readJson<T>(file: string | undefined): T | undefined {
  try {
    return JSON.parse(fs.readFileSync(file!, "utf8")) as T;
  } catch {
    return undefined;
  }
}
