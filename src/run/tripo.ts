// Image to 3D: Tripo makes a model with textures from the four sides of a thing. The calls are EDGEfab's own (its core,
// from npm), so both tools ask for the same and get the same. A model takes minutes and is paid for when it is begun:
// its task's number is kept at once, so one that was stopped, or cut off, is fetched by the next run at no new cost.
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { TripoCall, TripoPlan, TripoTask, ViewName } from "@edgemodders/edgefab-core";
import { VIEW_NAMES } from "../core/views";
import { edgefabCore } from "./edgefab";
import { onPicture } from "./picture-work";
import { Worker } from "./runner";

/** Of a model in parts, what its texture costs: a step of its own (EDGEfab's docs/testing.md, 2026-11-09). */
const TEXTURE_CREDITS = 20;

/** What was begun at Tripo and is not fetched yet: the shape's task, and of a model in parts, its texture's. */
interface Begun {
  shape: string;
  texture?: string;
  /** The plan it was begun on, which decides whose it is. */
  plan?: TripoPlan;
}
const begunOf = (left: Record<string, unknown> | undefined): Begun | undefined =>
  typeof left?.shape === "string"
    ? { shape: left.shape, ...(typeof left.texture === "string" ? { texture: left.texture } : {}), ...(left.plan === "paid" || left.plan === "free" ? { plan: left.plan } : {}) }
    : undefined;

const asks = (s: Record<string, unknown>) => ({ parts: s.parts !== false, ...edgefabCore().DetailLevels[s.detail === "high" ? "high" : "standard"].settings });

/** The way to Tripo; `base`: a stand-in's address, for the tests. What is paid for is not cut off once it is sent. */
function calls(base: string | undefined, key: string, signal?: AbortSignal): TripoCall {
  return {
    key, signal,
    fetch: (url, init) => {
      const to = base ? String(url).replace(/^https?:\/\/[^/]+/, base) : url;
      signal?.throwIfAborted();
      const pays = init?.method === "POST" && !/\/files\//.test(String(url));
      return fetch(to, pays ? { ...init, signal: AbortSignal.timeout(5 * 60_000) } : init);
    },
  };
}

/** The credits left on the account. */
export const tripoCreditsLeft = async (key: string, base?: string): Promise<number> => (await edgefabCore().tripoBalance(calls(base, key)).catch((err) => { throw new Error(reason(err)); })).balance;

export function imageTo3D(plan: () => TripoPlan | undefined, base?: string): Worker {
  return {
    refuses: (s) => (s.provider === "tripo" ? undefined : `This EDGEfactory does not know the provider "${s.provider}"`),
    estimate(s, _coming, left) {
      const begun = begunOf(left);
      const about = { service: "tripo", usd: 0, makes: "1 model" };
      if (!begun) return { ...about, calls: 1, credits: edgefabCore().tripoCredits({ ...asks(s), views: {} as Record<ViewName, string> }) };
      if (asks(s).parts && !begun.texture) return { ...about, calls: 1, credits: TEXTURE_CREDITS, makes: "the texture of the model already begun" };
      return { ...about, calls: 0, credits: 0, needsKey: true };
    },
    async run({ settings, inputs, signal, key, left, hold, say, room, keep }) {
      const tripo = edgefabCore();
      const call = calls(base, key!, signal);
      const ask = asks(settings);
      let begun = begunOf(left);
      let credits = 0;
      /** Follows a task to its end. One that Tripo gave up on is forgotten; anything else can be gone on with. */
      const follow = async (id: string, doing: string, lost: Begun | undefined): Promise<TripoTask> => {
        let last: TripoTask["status"] = "running";
        try {
          const task = await tripo.waitForTask(id, call, (t) => {
            last = t.status;
            say(t.status === "queued" ? `${doing}: in Tripo's queue` : `${doing}: ${Math.round(t.progress ?? 0)}%`);
          }, 30 * 60_000);
          credits += task.credits_consumed ?? 0;
          return task;
        } catch (err) {
          if (signal.aborted) throw err;
          const gone = !["queued", "running", "success"].includes(last) || (err instanceof tripo.TripoError && [400, 404].includes(err.status ?? 0));
          if (gone) await hold(lost && { ...lost });
          throw new Error(gone ? `Tripo could not finish it: ${(err as Error).message}` : `${reason(err)}. Tripo goes on with it: run this block again, and it is fetched at no new cost`);
        }
      };

      if (!begun) {
        say("Sending the four sides");
        const own = await fs.promises.mkdtemp(path.join(os.tmpdir(), "edgefactory-views-"));
        try {
          const cut = await Promise.all(VIEW_NAMES.map(async (name, i): Promise<[string, string]> => {
            const file = path.join(own, `${name.toLowerCase()}.png`);
            await fs.promises.writeFile(file, await onPicture({ does: "quarter", file: inputs.image[0].file!, at: i }, signal));
            return [name.toLowerCase(), file];
          }));
          const terms = plan();
          begun = { ...(terms ? { plan: terms } : {}), shape: await tripo.startTextToModel({ prompt: "", views: Object.fromEntries(cut) as Record<ViewName, string>, ...ask }, call).catch((err) => { throw signal.aborted ? err : new Error(reason(err)); }) };
          await hold({ ...begun });
        } finally {
          await fs.promises.rm(own, { recursive: true, force: true }).catch(() => undefined); // made here, a moment ago
        }
      }
      let task = await follow(begun.shape, "Making the shape", undefined);
      if (ask.parts) {
        if (!begun.texture) {
          begun = { ...begun, texture: await tripo.startTexture(begun.shape, ask, call).catch((err) => { throw signal.aborted ? err : new Error(`${reason(err)}. The shape is made and kept: run this block again for its texture`); }) };
          await hold({ ...begun });
        }
        task = await follow(begun.texture!, "Painting it", { ...begun, texture: undefined });
      }

      say("Fetching it");
      const url = task.output?.model_url ?? task.output?.pbr_model ?? task.output?.model;
      if (!url) throw new Error("Tripo's answer has no model in it. Run this block again, and it is asked for once more at no new cost");
      const fetched = async (from: string): Promise<Buffer> => {
        const res = await call.fetch!(from, { signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return Buffer.from(await res.arrayBuffer());
      };
      const glb = await fetched(url).catch((err) => { throw signal.aborted ? err : new Error(`The model could not be fetched: ${reason(err)}. Run this block again: it costs nothing new`); });
      if (glb.toString("latin1", 0, 4) !== "glTF") throw new Error("What Tripo sent is not a model (GLB). Run this block again: it is fetched at no new cost");
      const folder = await room();
      const file = path.join(folder, "model.glb");
      await fs.promises.writeFile(file, glb);
      // Its picture is only to look at: without one the model is as good.
      let picture: string | undefined;
      const render = task.output?.rendered_image_url;
      const image = render && await fetched(render).catch(() => undefined);
      const ending = image && endingOf(image);
      if (ending) await fs.promises.writeFile((picture = path.join(folder, `picture.${ending}`)), image);
      const terms = begun.plan ?? plan();
      await keep({ outputs: { model: { type: "model", file, ...(picture ? { picture } : {}) } }, service: "tripo", model: tripo.TripoModel, ...(credits ? { credits } : {}), ...(terms ? { plan: terms } : {}) });
      await hold(undefined);
    },
  };
}

/** What went wrong, in Tripo's words, without EDGEfab's own hints on where its key is set. */
function reason(err: unknown): string {
  const e = err as Error & { status?: number; cause?: Error };
  if (e.status === 401) return "Tripo refused the key. Set another in REDcode's Keys; without REDcode, run Clear My API Key, and the next run asks for one";
  if (e.message === "fetch failed") return `Tripo could not be reached: ${e.cause?.message || (e.cause as { code?: string } | undefined)?.code || "no answer"}`;
  return e.message.replace(/\.$/, "");
}

/** The kind of a picture to look at, by its first bytes. */
function endingOf(b: Buffer): "webp" | "png" | "jpg" | undefined {
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  if (b.toString("latin1", 1, 4) === "PNG") return "png";
  return b[0] === 0xff && b[1] === 0xd8 ? "jpg" : undefined;
}
