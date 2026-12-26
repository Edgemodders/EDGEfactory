// The Desk: EDGEfactory's own place for pipelines being worked on outside any project, %LOCALAPPDATA%\\EDGEfactory\\desk,
// as the other EDGE tools' Desks. Each is a pipeline file like any other, with its results beside it. No VS Code.
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { End, FILE_ENDING, serializePipeline, newPipeline } from "./core/pipeline";
import { Clip, applyOps, pasteOps, readClip } from "./core/ops";
import { Shared } from "./core/embedded";
import { pipesOut } from "./core/pipes";
import { pathsOf } from "./paths";

/** Its name as a group in the Pipelines view and the drawer. */
export const DESK = "Desk";

export const deskFolder = (): string => path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "EDGEfactory", "desk");
export const deskFile = (name: string): string => path.join(deskFolder(), `${name.trim()}${FILE_ENDING}`);
export const onDesk = (file: string): boolean => path.dirname(file).toLowerCase() === deskFolder().toLowerCase();

/** The pipelines on the Desk, by their files. */
export const deskFiles = (): string[] => pipelinesIn(deskFolder());

function pipelinesIn(folder: string): string[] {
  try {
    return fs.readdirSync(folder).filter((f) => f.toLowerCase().endsWith(FILE_ENDING)).map((f) => path.join(folder, f));
  } catch {
    return []; // it is not there yet
  }
}

/** Why a pipeline on the Desk cannot have this name. */
export const deskNameProblem = (name: string): string | undefined => fileNameProblem(name, deskFolder());

/** Why a pipeline in a folder cannot have this name: it names its file. */
export function fileNameProblem(name: string, folder: string): string | undefined {
  const n = name.trim();
  if (!n) return "Give the pipeline a name";
  if (n.length > 80) return "Use 80 letters or fewer";
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(n)) return 'A name cannot have < > : " / \\ | ? or *';
  if (/^\.|\.$/.test(n) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) return `Windows does not take "${n}" as a file's name`;
  if (pipelinesIn(folder).some((f) => path.basename(f).toLowerCase() === `${n}${FILE_ENDING}`.toLowerCase())) return `There is a pipeline "${n}" ${onDesk(path.join(folder, n)) ? "on the Desk" : "in that folder"} already`;
  return undefined;
}

/**
 * Puts blocks on the Desk as a pipeline of their own, from the clipboard's text for them (core/ops.ts). Gives its
 * file, and a port of theirs as it is in it; one of a kind not known here has none. `shared` are ports to show on its block
 * although they are wired inside.
 */
export function putOnDesk(name: string, text: string, shared: readonly Shared[] = []): { file: string; renamed: (e: End) => End | undefined } {
  const no = deskNameProblem(name);
  if (no) throw new Error(no);
  const file = deskFile(name);
  const clip: Clip | undefined = readClip(text, path.dirname(file).split(path.sep).join("/"));
  if (!clip) throw new Error("There are no blocks to make a pipeline of");
  const by = { x: -Math.min(...clip.blocks.map((b) => b.x)), y: -Math.min(...clip.blocks.map((b) => b.y)) };
  const empty = newPipeline(name.trim());
  const { ops, renamed } = pasteOps(empty, clip, by);
  const exposed = shared.flatMap((e) => (renamed(e) ? [{ ...e, ...renamed(e)! }] : []));
  const p = { ...applyOps(empty, ops), ...(exposed.length ? { exposed } : {}) };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, serializePipeline(pipesOut(p, pathsOf(file))), { flag: "wx" });
  return { file, renamed };
}
