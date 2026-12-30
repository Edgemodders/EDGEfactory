// The Shadow Box for a tool on the PC: shows an object in the running game's Shadow Box (EDGEfab docs/shadow-box.md).
//
// Copy this file unchanged into your tool, from EDGEfab's packages/shadow-box/client/shadowBox.ts; change it there
// first. It needs Node and nothing else: no VS Code, no packages.
//
//   const r = await showInShadowBox("EDGEmat", { mesh: "base\\...\\crate.mesh", title: "Crate, blue" });
//   if (!r.ok) vscode.window.showWarningMessage(r.say);
//
// It goes through REDnode's editor channel: while REDnode runs it writes %LOCALAPPDATA%\REDnode\editor.json with its port
// and a token made new each run. The first call from a tool waits for the player's Allow in the game, which lasts until
// REDnode restarts. REDnode packages don't need this file: they use service.connect('shadow-box').

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

/** One object: exactly one of record, entity and mesh. */
export interface BoxObject {
  /** A TweakDB record, such as Vehicle.v_sport2_quadra_type66_player. */
  record?: string;
  /** An .ent's game path. */
  entity?: string;
  /** A .mesh's game path. */
  mesh?: string;
  appearance?: string;
  /** Its name on the box's panel. */
  title?: string;
  /** Its name for taking it out and for showing it again, changed, from the same view. */
  key?: string;
  /** Metres from the middle of the floor. */
  at?: { x?: number; y?: number; z?: number };
  /** Degrees. */
  yaw?: number;
  /** In metres, when known: the view then stands at the right distance. */
  size?: { height?: number; width?: number };
}

export interface BoxOptions {
  /** A line for the panel, such as "Crate, before and after". */
  title?: string;
  /** Full paths of .archive files (and their .xl or .yaml) to swap into the game first; they stay installed. */
  files?: string[];
  /** "running" for something that moves, such as an animation or an effect. */
  time?: "stopped" | "running";
}

export interface BoxState {
  open: boolean;
  /** Whether the player has the mouse in the game (F10). Without it the game still has it: say F10 turns the object. */
  mouse?: boolean;
  /** Whether the box took the mouse itself, or will once the game is in front (Shadow Box 0.1.6 on REDnode 0.102.0): no F10 to press. */
  takes?: boolean;
  by: string;
  title: string;
  objects: { key: string; title: string; by: string; entityId: string }[];
  time: string;
  note: string;
}

/**
 * Why nothing was shown: noGame, the game isn't running with REDnode, or no save is loaded; noBox, the Shadow Box isn't
 * installed or is off; denied, the player said no in the game; failed, the box said why.
 */
export type BoxRefusal = "noGame" | "noBox" | "denied" | "failed";
export type BoxAnswer<T = BoxState> = { ok: true; result: T } | { ok: false; why: BoxRefusal; /** In plain words, for the modder. */ say: string };

export const ShadowBoxPackage = "shadow-box";

function channel(): { port: number; token: string } | undefined {
  const file = process.env.EDGE_REDNODE_EDITOR || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "REDnode", "editor.json");
  try {
    const { port, token, pid } = JSON.parse(fs.readFileSync(file, "utf8")) as { port?: unknown; token?: unknown; pid?: unknown };
    if (typeof port !== "number" || typeof token !== "string") return undefined;
    if (typeof pid === "number") {
      // When the game ends the file stays behind.
      try {
        process.kill(pid, 0);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EPERM") return undefined;
      }
    }
    return { port, token };
  } catch {
    return undefined;
  }
}

/** Whether a game with REDnode is there to ask at all: quick, and it asks the player nothing. */
export const gameIsThere = (): boolean => channel() !== undefined;

export const NoGame ="Start the game with REDnode and load a save to use the Shadow Box.";

/** Calls one of the box's functions (its service.mjs lists them). `tool` is your tool's name, as the player sees it. */
export async function callShadowBox<T = BoxState>(tool: string, fn: string, ...args: unknown[]): Promise<BoxAnswer<T>> {
  const to = channel();
  if (!to) return { ok: false, why: "noGame", say: NoGame };
  let status = 0;
  let answer: { ok?: boolean; result?: T; reason?: string } = {};
  try {
    const res = await fetch(`http://127.0.0.1:${to.port}/editor/service.call`, {
      method: "POST",
      headers: { authorization: `Bearer ${to.token}`, "content-type": "application/json" },
      body: JSON.stringify({ editor: tool, package: ShadowBoxPackage, call: fn, args }),
      // The player's Allow may take minutes, the first time.
      signal: AbortSignal.timeout(6 * 60 * 1000),
    });
    status = res.status;
    answer = (await res.json()) as typeof answer;
  } catch (e) {
    if ((e as Error).name === "TimeoutError") return { ok: false, why: "failed", say: "The game did not answer. Look for REDnode's request window in the game (F10)." };
    return { ok: false, why: "noGame", say: NoGame };
  }
  if (status === 200 && answer.ok) return { ok: true, result: answer.result as T };
  const reason = (answer.reason ?? "").trim();
  if (status === 401 || status === 409) return { ok: false, why: "noGame", say: NoGame };
  if (status === 403) return { ok: false, why: "denied", say: `${tool} wasn't allowed to use the Shadow Box. Restart the game to be asked again.` };
  if (status === 404) return { ok: false, why: "noBox", say: "The Shadow Box isn't in the game yet: install it, then try again." };
  if (/switch it on/.test(reason)) return { ok: false, why: "noBox", say: `${reason}.` };
  return { ok: false, why: "failed", say: reason || `The Shadow Box answered ${status}.` };
}

/** Shows an object, or several, in place of what was in the box. */
export const showInShadowBox = (tool: string, objects: BoxObject | BoxObject[], options: BoxOptions = {}) =>
  callShadowBox(tool, "show", Array.isArray(objects) ? objects : [objects], options);
/** Puts objects beside what is there, for comparing. */
export const addToShadowBox = (tool: string, objects: BoxObject | BoxObject[], options: BoxOptions = {}) =>
  callShadowBox(tool, "add", Array.isArray(objects) ? objects : [objects], options);
export const closeShadowBox = (tool: string) => callShadowBox(tool, "close");
export const shadowBoxState = (tool: string) => callShadowBox(tool, "state");
