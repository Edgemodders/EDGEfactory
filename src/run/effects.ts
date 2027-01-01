// EDGEfx's blocks: an effect made, changed and played in the running game, each by EDGEfx itself, through what its
// extension gives other extensions (EDGEfx's docs/api.md). How it is reached is the host's (src/edgefx.ts), so there
// is no VS Code in here. An effect is a file with others beside it, in folders the game's paths come from: EDGEfx
// writes them into the result's own folder (Store.room), where they stay.
import * as fs from "node:fs";
import * as path from "node:path";
import { Look, PLAIN_STARTS } from "../core/effects";
import { SHEET_SIDE } from "../core/sheet";
import { Worker } from "./runner";

/** The part of EDGEfx's API used here. Its errors are sentences for a person. */
export interface EffectsApi {
  create(a: { name: string; start: string; colour?: string; metres?: number; seconds?: number; picture?: { file: string; columns: number; rows: number }; into: string }): Promise<{ file: string; note?: string }>;
  change(file: string, changes: { what: string; times?: number; colour?: string }[], into: string): Promise<{ file: string; said: string; note?: string }>;
  play(file: string, where: { where: "ahead" | "look" }): Promise<string>;
  stop(): Promise<boolean>;
}

const TIMES = ["size", "count", "life", "speed"];

export function effectWorkers(reach: () => Promise<EffectsApi>): Record<"edgefx-effect" | "edgefx-change-effect" | "edgefx-play", Worker> {
  let last: Promise<unknown> = Promise.resolve();
  /** One at a time: EDGEfx makes its files in one folder of its own. A stop is answered at once, though EDGEfx goes on to its end. */
  const ask = <T>(signal: AbortSignal, work: (fx: EffectsApi) => Promise<T>): Promise<T> => {
    const next = last.then(async () => {
      signal.throwIfAborted();
      return work(await reach());
    });
    last = next.catch(() => undefined);
    return Promise.race([next, new Promise<never>((_, no) => signal.addEventListener("abort", () => no(signal.reason), { once: true }))]);
  };
  /** The picture an effect plays, kept with it: the one it was made from may be anywhere on this PC. */
  const lookIn = async (folder: string, from: string, look: Look) => {
    const file = path.join(folder, `picture${path.extname(from).toLowerCase()}`);
    await fs.promises.copyFile(from, file);
    return { ...look, file };
  };

  return {
    "edgefx-effect": {
      // EDGEfx names the effect's file by these.
      refuses: ({ name }) => (String(name).trim() && !/[a-z0-9]/i.test(String(name)) ? "Its name needs a letter from A to Z or a digit" : undefined),
      async run({ settings, inputs, signal, room, keep }) {
        const start = String(settings.start);
        const picture = inputs.picture?.[0];
        if (picture && !PLAIN_STARTS.includes(start)) throw new Error("It starts from an effect of the game's, which has pictures of its own. Take the wire to its picture away, or start from one of the first four, such as One burst");
        const colour = String(settings.colour ?? "");
        const seconds = Number(settings.seconds);
        const grid = picture?.type === "sheet" ? { columns: SHEET_SIDE, rows: SHEET_SIDE } : { columns: Number(settings.columns), rows: Number(settings.rows) };
        const into = await room();
        const made = await ask(signal, (fx) => fx.create({
          name: String(settings.name ?? "").trim(), start, into,
          ...(colour ? { colour } : {}),
          ...(PLAIN_STARTS.includes(start) ? { metres: Number(settings.metres), seconds } : {}),
          ...(picture ? { picture: { file: picture.file!, ...grid } } : {}),
        }));
        const look = picture && (await lookIn(into, picture.file!, { ...grid, seconds, ...(colour ? { colour } : {}) }));
        await keep({ outputs: { effect: { type: "effect", file: made.file, ...(look ? { look } : {}) } }, ...(made.note ? { note: made.note } : {}) });
      },
    },
    "edgefx-change-effect": {
      refuses: (s) => (s.colour || TIMES.some((k) => s[k] !== 1) ? undefined : "Nothing is set to change. Give it another size, number, life, speed or colour in its settings"),
      async run({ settings, inputs, signal, room, keep }) {
        const from = inputs.effect[0];
        const colour = String(settings.colour ?? "");
        const changes = [...TIMES.filter((k) => settings[k] !== 1).map((what) => ({ what, times: Number(settings[what]) })), ...(colour ? [{ what: "colour", colour }] : [])];
        const into = await room();
        const made = await ask(signal, (fx) => fx.change(from.file!, changes, into));
        // Nothing in it could take the change: what came out is the effect as it was.
        if (made.note) throw new Error(made.note);
        const look = from.look && (await lookIn(into, from.look.file, { columns: from.look.columns, rows: from.look.rows, seconds: from.look.seconds * Number(settings.life), ...(colour || from.look.colour ? { colour: colour || from.look.colour } : {}) }));
        await keep({ outputs: { effect: { type: "effect", file: made.file, ...(look ? { look } : {}) } }, note: made.said });
      },
    },
    "edgefx-play": {
      writes: () => ({ says: "plays the effect in the running game" }),
      async run({ settings, inputs, signal, keep }) {
        const said = await ask(signal, async (fx) => {
          const where = await fx.play(inputs.effect[0].file!, { where: settings.where === "look" ? "look" : "ahead" });
          // Stopped while it was on its way into the game.
          if (signal.aborted) await fx.stop();
          return where;
        });
        await keep({ outputs: {}, note: said });
      },
    },
  };
}
