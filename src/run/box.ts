// Shadow Box: a game object in the running game's black room, drawn by the game (EDGEfab's docs/shadow-box.md). The
// object's own files are packed into one archive, always of one name, which the box puts in the game's archive\pc\mod
// and loads: this is the only thing of EDGEfactory's that goes into the game, and only when this block is run. How the
// packer is reached is the host's (src/redcode.ts), so there is no VS Code in here.
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { AddRequest } from "@edgemodders/edgefab-core";
import type { GameObject } from "./prop";
import { Worker } from "./runner";
import { BoxAnswer, BoxState, NoGame, gameIsThere, shadowBoxState, showInShadowBox } from "./shadowBox";

export const PREVIEW = "edgefactory_preview";
const TOOL = "EDGEfactory";
/** A box that opened may close by itself a moment later: the game's menu came up, or a save was loaded. */
const STAYS_MS = 4000;

const onDisk = (project: string, gamePath: string) => path.join(project, "source", "archive", ...gamePath.split("\\"));

/** The object's own folder in its project and its new materials, for a pack of nothing but it: hard links where the drive allows. */
function gather(o: GameObject, to: string): void {
  const folder = path.win32.dirname(o.entity);
  const from = onDisk(o.project, folder);
  if (!fs.existsSync(onDisk(o.project, o.entity)) || !fs.existsSync(onDisk(o.project, o.mesh))) throw new Error(`${o.name} is no longer in ${path.basename(o.project)}. Run Add to project again`);
  const its = (fs.readdirSync(from, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(from, f)).isFile()).map((f) => [path.join(from, f), path.join(onDisk(to, folder), f)]);
  // A new material's files are in a folder of their own in the project.
  const also = (o.also ?? []).filter((f) => fs.existsSync(onDisk(o.project, f))).map((f) => [onDisk(o.project, f), onDisk(to, f)]);
  for (const [file, at] of [...its, ...also]) {
    fs.mkdirSync(path.dirname(at), { recursive: true });
    try {
      fs.linkSync(file, at);
    } catch {
      fs.copyFileSync(file, at);
    }
  }
}

/** What the player does there. Esc is the box's only when it took the mouse itself: else it opens the game's menu, which closes the box with a word about that. */
function howToTurn({ takes, mouse, note }: BoxState): string {
  if (takes) return "Drag to turn it; Esc leaves.";
  const turn = mouse ? "Drag to turn it; F10 leaves." : "Press F10 for the mouse, then drag to turn it; F10 again leaves.";
  return `${turn}${/\bSolo\b/.test(note ?? "") ? " To do without F10, allow Solo for the Shadow Box in REDnode's Mod Manager, in the game." : ""}`;
}

export const shadowBox = (bridge: () => Promise<AddRequest["call"]>, stays = STAYS_MS): Worker => ({
  writes: () => ({ says: `puts ${PREVIEW}.archive in the game's archive\\pc\\mod folder, over the one before, and shows the object in the running game` }),
  async run({ settings, inputs, signal, say, keep }) {
    // A stop is answered at once, though the game may take minutes to answer.
    const stopped = new Promise<never>((_, no) => signal.addEventListener("abort", () => no(signal.reason), { once: true }));
    stopped.catch(() => undefined);
    const ask = async (question: Promise<BoxAnswer>): Promise<BoxState> => {
      const answer = await Promise.race([question, stopped]);
      if (!answer.ok) throw new Error(answer.say);
      return answer.result;
    };
    // Asked first: there is no use in packing for no game.
    if (!gameIsThere()) throw new Error(NoGame);
    say("Asking the game. The first time, allow EDGEfactory there (F10)");
    await ask(shadowBoxState(TOOL));

    const o = JSON.parse(fs.readFileSync(inputs.gameobject[0].file!, "utf8")) as GameObject;
    say("Packing it for a look");
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "edgefactory-box-"));
    try {
      gather(o, dir);
      const call = await Promise.race([bridge(), stopped]);
      const outDir = path.join(dir, "packed");
      await call("project.pack", { dir: path.join(dir, "source", "archive"), outDir, modName: PREVIEW });
      signal.throwIfAborted();
      const archive = path.join(outDir, `${PREVIEW}.archive`);
      if (!fs.existsSync(archive)) throw new Error("REDbridge did not pack it");
      say("Showing it in the game");
      const title = String(settings.title ?? "").trim();
      const box = await ask(showInShadowBox(TOOL, {
        entity: o.entity, title: o.name, key: `edgefactory:${o.prop}`, ...(o.appearance ? { appearance: o.appearance } : {}),
        ...(o.size ? { size: { height: o.size.height, width: Math.max(o.size.width, o.size.depth) } } : {}),
      }, { files: [archive], time: settings.time === "running" ? "running" : "stopped", ...(title ? { title } : {}) }));
      await Promise.race([new Promise((r) => setTimeout(r, stays)), stopped]);
      const now = await Promise.race([shadowBoxState(TOOL), stopped]);
      if (!now.ok || (!now.result.open && now.result.note)) throw new Error(`The Shadow Box closed again. ${now.ok ? now.result.note : now.say}`);
      await keep({ outputs: {}, note: `${o.name} is in the Shadow Box, in the game. ${howToTurn({ ...box, ...now.result })}` });
    } finally {
      await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
    }
  },
});
