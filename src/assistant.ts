// What an assistant asks of the open EDGEfactory (door.ts): its pipelines, one of them, a block's results to look at,
// changes to one, which are made on its canvas as if by hand, and its runs. Every question a run brings is the person's
// to answer, here in VS Code; the assistant is told only what came of it.
import * as vscode from "vscode";
import * as fs from "node:fs";
import * as path from "node:path";
import { PIPELINE_PREFIX, blockKind } from "./core/blocks";
import { Request, described } from "./core/assist";
import { FILE_ENDING, findBlock, parsePipeline, titleOf } from "./core/pipeline";
import { fileOfKind, pipelineKindOf } from "./core/pipes";
import { runOn } from "./core/runOn";
import { isJudge, isYesNo, makesTakes } from "./core/state";
import { deskFolder, fileNameProblem, onDesk } from "./desk";
import { Answers, Hello, isNamed } from "./door";
import { CanvasProvider, CanvasSession, stood } from "./editor";
import { canon } from "./paths";
import { Pipes } from "./pipes";
import { about, lookAt, small } from "./run/look";
import { Asker } from "./run/runner";
import { PipelinesView } from "./views";

/** How long an answer waits for the person's answer to a question, and for a run: below what an assistant's own client gives a tool. */
const [PATIENCE_MS, LONGEST_MS] = [15_000, 45_000];
/** How many pictures one answer has, unless more are named, and the most; how large each is, and one asked for by itself. */
const [PICTURES, MOST, SIDE, LARGE] = [6, 12, 768, 1536];

const pause = (ms: number) => new Promise<undefined>((r) => setTimeout(() => r(undefined), ms));

interface RunRequest {
  pipeline: string;
  do?: "run" | "from-here" | "run-on" | "wait" | "stop";
  blocks?: string[];
  inside?: string[];
}
interface PickRequest {
  pipeline: string;
  block: string;
  result: string;
  inside?: string[];
}
interface LookRequest {
  pipeline: string;
  block: string;
  results?: string[];
  inside?: string[];
}

/** What was asked for, with the person's answers: why nothing came of it, if so. */
interface Asked {
  over: boolean;
  answer: Promise<string | undefined>;
}

interface Named {
  name: string;
  file: string;
}
const named = (file: string): Named => ({ name: path.basename(file).replace(FILE_ENDING, ""), file });

export class Assistant implements vscode.Disposable {
  private used = Date.now();
  private readonly subs = vscode.window.onDidChangeWindowState((e) => e.focused && (this.used = Date.now()));

  constructor(private readonly canvases: CanvasProvider, private readonly pipelines: PipelinesView, private readonly pipes: Pipes) {}

  dispose(): void {
    this.subs.dispose();
  }

  readonly answers: Answers = {
    hello: (): Hello => ({ used: vscode.window.state.focused ? Date.now() : this.used, open: this.canvases.open().map(named) }),
    read: (args: Partial<LookRequest>) => (args.pipeline === undefined ? this.list() : args.block === undefined ? this.read(args.pipeline) : this.look(args as LookRequest)),
    run: (args: RunRequest) => this.run(args),
    pick: (args: PickRequest) => this.pick(args),
    edit: (args: Request & { pipeline?: string; new?: { name: string; folder?: string } }) => this.edit(args),
  };

  private async list() {
    const open = this.canvases.open();
    const [front] = open;
    const all = [...new Set([...open, ...(await this.pipelines.list()).map((u) => u.fsPath)].map(canon))];
    return {
      pipelines: all.map((file) => ({ ...named(file), kind: pipelineKindOf(file), ...(open.some((f) => canon(f) === file) ? { open: true } : {}), ...(front && canon(front) === file ? { inFront: true } : {}), ...(onDesk(file) ? { onDesk: true } : {}) })),
      desk: deskFolder(),
    };
  }

  /** The file of the pipeline meant: an open one first, then one of the list, or any by its full path. */
  private async find(said: string): Promise<string> {
    const pick = (files: string[]) => [...new Set(files.map(canon))].filter((f) => isNamed(named(f), said));
    const open = pick(this.canvases.open());
    const all = open.length ? open : pick((await this.pipelines.list()).map((u) => u.fsPath));
    if (all.length === 1) return all[0];
    if (all.length) throw new Error(`There are ${all.length} pipelines called "${said}". Say which by its file: ${all.join(", ")}`);
    if (path.isAbsolute(said) && said.toLowerCase().endsWith(FILE_ENDING) && fs.existsSync(said)) return canon(said);
    throw new Error(`There is no pipeline "${said}". factory_read with nothing named lists them`);
  }

  private async read(said: string) {
    const file = await this.find(said);
    const canvas = this.canvases.canvas(file);
    if (canvas) return { ...named(file), open: true, ...canvas.told() };
    const { pipeline, error } = parsePipeline(await fs.promises.readFile(file, "utf8"), named(file).name);
    if (!pipeline) throw new Error(`${named(file).name} cannot be read: ${error}`);
    return { ...named(file), open: false, note: "It is not open in EDGEfactory, so how its blocks stand is not told", ...described(this.pipes.inDocument(pipeline, file)) };
  }

  private async edit({ pipeline, new: made, ...request }: Request & { pipeline?: string; new?: { name: string; folder?: string } }) {
    if ((pipeline === undefined) === (made === undefined)) throw new Error("Name the pipeline to change, or give `new` to make one");
    for (const a of request.add ?? []) {
      if (!a.kind.startsWith(PIPELINE_PREFIX)) continue;
      const inside = fileOfKind(a.kind);
      if (!path.isAbsolute(inside) || !fs.existsSync(inside)) throw new Error(`"${a.kind}" is not a pipeline that can be a block: factory_read lists each with its kind. Nothing was changed`);
      a.kind = this.pipes.know(inside);
    }
    let file: string;
    if (made) {
      const folder = made.folder ?? deskFolder();
      if (!path.isAbsolute(folder)) throw new Error(`"${folder}" is not a whole path to a folder`);
      if (made.folder !== undefined && !fs.existsSync(folder)) throw new Error(`There is no folder ${folder}`);
      const no = fileNameProblem(made.name, folder);
      if (no) throw new Error(no);
      file = path.join(folder, `${made.name.trim()}${FILE_ENDING}`);
      await this.pipelines.make(vscode.Uri.file(file));
    } else file = await this.find(pipeline!);
    const canvas = await this.canvases.show(file);
    try {
      const { added } = await canvas.changeFor(request);
      return { ...named(file), ...(added.length ? { added } : {}), ...canvas.told(), undo: "The person can take all of this back with one Ctrl+Z" };
    } catch (err) {
      if (!made) throw err;
      throw new Error(`The pipeline "${made.name.trim()}" was made and is empty: ${(err as Error).message}. Go on with it by its name`);
    }
  }

  // ---- looking

  /** A block's results, each with a picture where it has one. */
  private async look({ pipeline, block, results, inside = [] }: LookRequest) {
    const file = await this.find(pipeline);
    const canvas = this.canvases.canvas(file) ?? (await this.canvases.show(file));
    const { pipeline: p, place } = canvas.placeOf(inside);
    const all = canvas.run.looks(block, place);
    if (!all) throw new Error(`There is no block "${block}" in ${named(file).name}. factory_read with the pipeline alone lists them`);
    const unknown = results?.find((r) => !all.some((x) => x.id === r));
    if (unknown !== undefined) throw new Error(`${block} has no result "${unknown}". It has ${all.flatMap((x) => x.id ?? []).join(", ") || "none yet"}`);
    const shown = results?.length ? all.filter((x) => results.includes(x.id!)).slice(0, MOST) : all.slice(-PICTURES);
    const longest = shown.length === 1 ? LARGE : SIDE;
    const seen = await Promise.all(shown.map(async ({ value, model, ...x }) => {
      const name = x.id ?? x.port ?? block;
      const words = { ...x, ...(value.text ? { text: value.text.slice(0, 4000) } : {}) };
      try {
        const from = value.picture ?? lookAt(value);
        if (from) return { words, picture: { label: `${name}${about(value)}`, mime: "image/jpeg", data: Buffer.from(await small(from, value, longest)).toString("base64") } };
        if (model) return { words, picture: { label: `${name} (the 3D model, as its block shows it)`, mime: "image/png", data: await canvas.still(model) } };
        return { words };
      } catch (err) {
        return { words: { ...words, noPicture: (err as Error).message } };
      }
    }));
    const { status, verdict, waits } = canvas.run.views((f) => f, place, p).blocks[block] ?? {};
    return {
      ...named(file), block, ...(status ? { state: status } : {}), ...(verdict ? { verdict } : {}), ...(waits ? { waits } : {}),
      results: seen.map((s) => s.words), ...(all.length > seen.length ? { resultsInAll: all.length } : {}),
      pictures: seen.flatMap((s) => s.picture ?? []),
    };
  }

  // ---- running

  /** By the pipeline's file: what was asked for and may still wait for the person. */
  private readonly asked = new Map<string, Asked>();

  private async run({ pipeline, do: what = "run", blocks, inside = [] }: RunRequest) {
    const until = Date.now() + LONGEST_MS;
    const file = await this.find(pipeline);
    const open = this.canvases.canvas(file);
    if (!open && (what === "wait" || what === "stop")) return { ...named(file), state: "ended", note: "It is not open in EDGEfactory, so nothing of it runs" };
    const canvas = open ?? (await this.canvases.show(file));
    const { pipeline: p, place } = canvas.placeOf(inside);
    for (const id of blocks ?? []) if (!findBlock(p, id)) throw new Error(`There is no block "${id}" ${inside.length ? "there" : `in ${named(file).name}`}. Nothing was run`);
    const { run } = canvas;
    if (what === "wait") return this.follow(file, canvas, inside, until);
    if (what === "stop") {
      run.runner.stop(blocks?.length ? blocks.flatMap((id) => run.within(id, place) ?? []) : run.within(undefined, place));
      return this.follow(file, canvas, inside, until);
    }
    if (what !== "run" && !blocks?.length) throw new Error(`Name the blocks to ${what === "run-on" ? "go on" : "run"} from. Nothing was run`);
    let ids = blocks?.length ? blocks : undefined;
    if (what === "run-on") {
      const seen = run.views((f) => f, place, p).blocks;
      const runs = (id: string) => { const kind = findBlock(p, id)!.kind; return !!blockKind(kind)?.works && makesTakes(kind); };
      ids = [...new Set(ids!.flatMap((id) => runOn(p, id, seen, runs)))];
      if (!ids.length) return { ...named(file), state: "not run", why: "Nothing after it is left to run: it is not done itself, what comes after it is, or a run is at work there" };
    }
    return this.follow(file, canvas, inside, until, async (by) => {
      if (!(await run.start(ids, place, what === "from-here", by))) by.no("Every block is done. Name blocks to run them again");
    });
  }

  private async pick({ pipeline, block, result, inside = [] }: PickRequest) {
    const until = Date.now() + LONGEST_MS;
    const file = await this.find(pipeline);
    const canvas = this.canvases.canvas(file) ?? (await this.canvases.show(file));
    const { place } = canvas.placeOf(inside);
    const from = canvas.run.choices(block, place);
    if (!from) throw new Error(`There is no block "${block}" with results of its own in ${named(file).name}. Nothing was picked`);
    if (isYesNo(from.kind)) throw new Error("A Yes or No is the model's to answer, or the person's when it is not sure. Nothing was picked");
    if (isJudge(from.kind)) throw new Error("What a Judge chose is changed by the person. To choose yourself, have a Pick there. Nothing was picked");
    if (!from.results.includes(result)) throw new Error(`${block} has no result "${result}". It has ${from.results.join(", ") || "none yet"}. Nothing was picked`);
    return this.follow(file, canvas, inside, until, async (by) => {
      if (await canvas.run.runner.letOn(from.id, by)) await canvas.run.choose(block, result, from.id, place);
    }, { picked: result });
  }

  /** Does what was asked, and answers once the run is over, waits for somebody, or has taken its time. With nothing to do, it goes on waiting. */
  private async follow(file: string, canvas: CanvasSession, inside: string[], until: number, act?: (by: Asker) => Promise<void>, more: Record<string, unknown> = {}) {
    const had = this.asked.get(file);
    if (act) {
      if (had && !had.over) throw new Error("EDGEfactory still waits for the person's answer to the question before this one. Tell them to look in VS Code, then factory_run with do: \"wait\"");
      let no: string | undefined;
      const asked: Asked = { over: false, answer: act({ no: (why) => (no = why) }).then(() => no).finally(() => (asked.over = true)) };
      asked.answer.catch(() => undefined); // told when it is waited for
      this.asked.set(file, asked);
    }
    const asked = this.asked.get(file);
    if (asked) {
      const answered = await Promise.race([asked.answer.then((no) => ({ no })), pause(act ? PATIENCE_MS : until - Date.now())]).catch((err) => {
        this.asked.delete(file);
        throw err;
      });
      if (!answered) return { ...named(file), state: "asking", note: "EDGEfactory asks the person something in VS Code, such as what this costs or where it writes. Only they can answer. Tell them, then call factory_run with do: \"wait\"" };
      this.asked.delete(file);
      if (answered.no) return { ...named(file), state: "not run", why: answered.no };
    }
    do await pause(400);
    while (canvas.run.progress?.going && Date.now() < until);
    return { ...named(file), ...more, ...this.standing(canvas, inside) };
  }

  /** How far the run is, and how each block it is over stands. */
  private standing(canvas: CanvasSession, inside: string[]): Record<string, unknown> {
    const { pipeline, place } = canvas.placeOf(inside);
    const ran = canvas.run.ran(place);
    const { blocks, progress } = canvas.run.views((f) => f, place, pipeline);
    const its = pipeline.blocks.filter((b) => ran.has(b.id));
    const at = (status: string) => its.filter((b) => blocks[b.id]?.status === status);
    const picks = progress?.picking ? at("pick") : [];
    const [theirs, yours] = [picks.filter((b) => isYesNo(b.kind)), picks.filter((b) => !isYesNo(b.kind))];
    const names = (all: typeof its) => all.map((b) => `${b.id} (${titleOf(b)})`).join(", ");
    return {
      state: progress?.going ? "running" : progress?.picking ? "waits for a choice" : at("failed").length ? "ended with errors" : "ended",
      ...(progress ? { done: `${progress.done} of ${progress.total}` } : {}),
      ...(progress?.going ? { note: "Call factory_run with do: \"wait\" to go on waiting" }
        : picks.length ? { note: [...(yours.length ? [`Look at the results with factory_read and block, then choose with factory_pick: ${names(yours)}`] : []), ...(theirs.length ? [`The person is to answer Yes or No on the canvas: ${names(theirs)}`] : [])].join(". ") } : {}),
      blocks: its.map((b) => ({ id: b.id, title: titleOf(b), ...stood(blocks[b.id]) })),
    };
  }
}
