// Project: Pack. REDcode packs a project, with the files of other projects wired in, into one mod in the pipeline's
// results: no project's folder is written to. REDcode's own part is brought by the host (src/redcode.ts), so there is
// no VS Code in here.
import * as fs from "node:fs";
import * as path from "node:path";
import type { Value } from "../core/state";
import type { GameObject } from "./prop";
import { Worker } from "./runner";

/** What a pack gives the blocks after it, as `mod.json` beside the mod's files. */
export interface Mod {
  format: 1;
  name: string;
  /** The mod's files, laid out as in the game's folder; from here. */
  folder: string;
  /** Its archive, from `folder`; none when the projects have no game files. */
  archive?: string;
  /** The projects in it, by folder: the files of a later one win. */
  projects: string[];
}

export interface Packed {
  packedDir: string;
  archive?: string;
  archiveFiles: number;
  shared?: { path: string; projects: string[] }[];
  warnings?: string[];
}

export interface PackHost {
  pack(o: { project: string; add: string[]; into: string }): Promise<Packed>;
  /** The folder of the project open in REDcode. */
  open(): Promise<string | undefined>;
  /** Changes when what a pack takes from the project does (trees.ts). */
  stamp(folder: string): Promise<string>;
}

const read = <T>(file: string): T => JSON.parse(fs.readFileSync(file, "utf8")) as T;
/** The projects a wire brings. */
const projectsOf = ({ type, file }: Value): string[] => (type === "mod" ? read<Mod>(file!).projects : [type === "gameobject" ? read<GameObject>(file!).project : file!]);
const and = (names: string[]) => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const several = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** Every file in a folder, from there. */
export const filesIn = (folder: string): string[] => (fs.readdirSync(folder, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(folder, f)).isFile());

export const packProjects = (host: PackHost): Worker => ({
  // No project is written to, but what is in one goes into a mod to give away.
  writes: ({ folder }) => ({ says: `packs ${String(folder ?? "").trim() ? `the project ${path.basename(String(folder))}` : "the projects that come in"} into a mod, in this pipeline's results` }),
  async run({ settings, inputs, file, signal, say, room, keep }) {
    const wired = inputs.in ?? [];
    const named = String(settings.folder ?? "").trim();
    const own = named ? file(named) : undefined;
    if (named && !own) throw new Error(`"${named}" is not there. Choose the project's folder again`);
    const all = [...wired.flatMap(projectsOf), ...(own ? [own] : [])];
    if (!all.length) {
      const open = await host.open();
      if (!open) throw new Error("There is no project to pack. Choose its folder in this block, wire one in, or open one in REDcode");
      all.push(open);
    }
    // One that comes twice stands where it comes last, as its files win from there.
    const same = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
    const projects = all.filter((x, i) => !all.slice(i + 1).some((y) => same(x, y)));
    const [project, add] = [projects.at(-1)!, projects.slice(0, -1)];
    const names = projects.map((x) => path.basename(x));
    // Before it reads them: what changes meanwhile makes the result out of date.
    const from: Record<string, string> = {};
    for (const x of projects) from[x] = await host.stamp(x);
    say(`Packing ${and(names)}`);
    const into = path.join(await room(), "mod");
    const clear = () => fs.promises.rm(into, { recursive: true, force: true }).catch(() => undefined);
    const { archive, archiveFiles, shared = [], warnings = [] } = await host.pack({ project, add, into }).catch(async (err) => {
      await clear();
      throw err;
    });
    if (signal.aborted) await clear();
    signal.throwIfAborted();
    const beside = filesIn(into).filter((f) => !archive || path.join(into, f) !== path.resolve(archive)).length;
    if (!archive && !beside) throw new Error(`There is nothing to pack in ${and(names)}: no files under source\\archive or source\\resources`);
    const mod: Mod = { format: 1, name: archive ? path.parse(archive).name : names.at(-1)!, folder: "mod", ...(archive ? { archive: path.relative(into, archive) } : {}), projects };
    const about = path.join(path.dirname(into), "mod.json");
    await fs.promises.writeFile(about, `${JSON.stringify(mod, null, 2)}\n`);
    const twice = shared.slice(0, 3).map((x) => `${x.path} (${x.projects.at(-1)}'s is used)`);
    await keep({
      outputs: { mod: { type: "mod", file: about } }, from, only: true,
      ...(wired.some((v) => v.plan === "free") ? { plan: "free" as const } : {}),
      note: [
        `${mod.name}: ${[...(archive ? [`an archive with ${several(archiveFiles, "file")}`] : []), ...(beside ? [`${several(beside, archive ? "more file" : "file")}`] : [])].join(" and ")}, from ${and(names)}.`,
        ...(twice.length ? [`In more than one project: ${twice.join(", ")}${shared.length > 3 ? ` and ${shared.length - 3} more` : ""}.`] : []),
        ...warnings.map((w) => (/[.!?]$/.test(w) ? w : `${w}.`)),
      ].join("\n"),
    });
  },
});
