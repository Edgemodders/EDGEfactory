// EDGEmat: New material. A picture becomes a game material in a project, and goes on the parts of a prop there, with
// EDGEmat's own core in a process of its own (prop-worker.ts). The model's own bumps stay under it: for that a part is
// put back on the model's texture first, each time. What the block put on before and does not now, it takes off.
import * as fs from "node:fs";
import * as path from "node:path";
import { listed, partName } from "../core/parts";
import { edgefabCore } from "./edgefab";
import { withMaterial } from "./glb";
import { GameObject, ProjectHost, inProject, inTurn, named, onProp, readJson } from "./prop";
import type { Worn } from "./prop-worker";
import { Worker } from "./runner";

/** About how rough each looks: in the preview only, as the game's own is worked out from the picture. */
const ROUGH: Record<string, number> = { matte: 0.8, satin: 0.55, glossy: 0.2 };
const recordOf = (raw: string, folder: string) => readJson<{ made?: string }>(path.join(raw, ...folder.split("\\"), `${folder.split("\\").at(-1)}.edgemat.json`));

export const newMaterial = (host: ProjectHost): Worker => ({
  refuses: named,
  writes: (_, coming) => {
    const o = readJson<GameObject>(coming.gameobject?.[0]?.file);
    return { says: `makes a material and puts it on ${o ? `${o.name}, in ${inProject(o.project)}` : "the object that comes in, in that one's project"}`, ...(o ? { where: o.project } : {}) };
  },
  run: ({ settings, inputs, earlier, signal, say, room, keep }) => inTurn(async () => {
    signal.throwIfAborted();
    const { materialSlug } = edgefabCore();
    const [picture, value] = [inputs.source[0].file!, inputs.gameobject[0]];
    const o = JSON.parse(await fs.promises.readFile(value.file!, "utf8")) as GameObject;
    const source = path.join(o.project, "source");
    const [archive, raw] = [path.join(source, "archive"), path.join(source, "raw")];
    if (!fs.existsSync(path.join(archive, ...o.mesh.split("\\")))) throw new Error(`${o.name} is no longer in ${path.basename(o.project)}. Run Add to project again`);
    const wanted = String(settings.part ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    const name = String(settings.name ?? "").trim() || [o.name, ...(wanted.length ? wanted : ["material"])].join(" ");
    const folder = `edgemat\\materials\\${materialSlug(name)}`;

    // What this block made before. A material is its own as long as nothing made it anew since: its record says when.
    const last = readJson<GameObject>(earlier.at(-1)?.outputs.gameobject?.file);
    const its = last?.project === o.project ? last.made ?? {} : {};
    const before = last?.project === o.project && last.mesh === o.mesh ? last.worn : undefined;
    const there = recordOf(raw, folder);
    const mine = !!there?.made && its[folder] === there.made;
    if (there && !mine && !(await host.replace(name, path.basename(o.project), "material"))) {
      throw new Error(`${path.basename(o.project)} already has a material named ${name}, and it was left as it is. Give this one another Name in its settings`);
    }
    signal.throwIfAborted();
    const call = await host.bridge();
    const into = await room();
    say("Making the material");
    // From here it goes on to its end, also when it is stopped: a half-made material would stay in the project.
    const r = await onProp({
      does: "material", archive, raw, mesh: o.mesh, object: o.name, parts: wanted, picture, name,
      settings: { repeat: Number(settings.repeat), bumps: Number(settings.bumps), shine: String(settings.shine) as "matte", metal: settings.metal === true },
      under: o.wears ?? {}, ...(before ? { before: { ...before, mine: mine && before.folder === folder } } : {}),
    }, { call, log: (line) => say(signal.aborted ? "Finishing: it cannot stop half way" : line) });

    const worn: Worn = { folder: r.folder, put: r.put, files: r.files };
    const wears = { ...o.wears, ...worn.put };
    const also = [...new Set([...(o.also ?? []), ...worn.files])].filter((f) => fs.existsSync(path.join(archive, ...f.split("\\"))));
    const file = path.join(into, "gameobject.json");
    await fs.promises.writeFile(file, `${JSON.stringify({ ...o, wears, also, worn, made: { ...its, [r.folder]: r.made } } satisfies GameObject, null, 2)}\n`);
    let view: string | undefined;
    if (value.view) {
      const made = withMaterial(await fs.promises.readFile(value.view), Object.keys(worn.put), await fs.promises.readFile(r.colour), { repeat: Number(settings.repeat), rough: ROUGH[String(settings.shine)] ?? 0.55, metal: settings.metal === true });
      if (made) await fs.promises.writeFile(view = path.join(into, "view.glb"), made);
    }
    const on = Object.keys(worn.put).map((p) => partName(p, o.name));
    await keep({
      outputs: { gameobject: { type: "gameobject", file, ...(view ? { view } : {}) } }, only: true, ...(value.plan ? { plan: value.plan } : {}),
      note: `${name} is on ${on.length < r.names.length ? `${listed(on)} of ${o.name}` : on.length > 1 ? `all of ${o.name}: ${listed(on)}` : o.name}. In ${path.basename(o.project)}: ${worn.folder}.`,
    });
  }),
});
