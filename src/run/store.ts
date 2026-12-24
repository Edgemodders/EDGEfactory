// The results folder, `<name>.factory` beside `<name>.factory.json`: a folder per block, and in it each take's
// file and a small JSON of how it was made. A result may have been paid for, so nothing here deletes or
// overwrites one. A pipeline may come from someone else, so no name in it leads outside the folder.
import * as fs from "node:fs";
import * as path from "node:path";
import { Take, Value } from "../core/state";
import { PORT_TYPES } from "../core/types";

/** What a block's runner made, before it has a place. */
export interface Made {
  outputs: Record<string, { type: Value["type"]; bytes: Uint8Array; ending: string } | { type: "text"; text: string }>;
  service?: string;
  model?: string;
  usd?: number;
}

export const resultsFolder = (pipelineFile: string): string => pipelineFile.replace(/\.json$/i, "");

/** A block's folder name: its id, when that can be one. */
function folderName(block: string): string | undefined {
  return /^[a-z0-9_-]{1,64}$/i.test(block) && !/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(block) ? block : undefined;
}

const numberOf = (take: string): number => Number(/^t(\d{1,9})$/.exec(take)?.[1] ?? 0);

export class Store {
  private readonly blocks = new Map<string, Take[]>();
  /** The highest take number given out for a block, one being made included. */
  private readonly last = new Map<string, number>();

  /** With no folder (a pipeline that is not a file on this PC) there are no results and none can be kept. */
  constructor(readonly folder: string | undefined) {}

  /** A file of a result kept here. */
  holds(file: string): boolean {
    return !!this.folder && file.startsWith(this.folder + path.sep);
  }

  /** The highest number of a block that ever had results here: a new block must not find an old one's. */
  highestBlock(): number {
    let n = 0;
    if (!this.folder) return n;
    try {
      for (const f of fs.readdirSync(this.folder)) n = Math.max(n, Number(/^b(\d{1,9})(?:-|$)/.exec(f)?.[1] ?? 0)); // `b5-b2`: b2 inside the pipeline block b5
    } catch {
      // no results yet
    }
    return n;
  }

  takes(block: string): readonly Take[] {
    let list = this.blocks.get(block);
    if (!list) this.blocks.set(block, (list = this.read(block)));
    return list;
  }

  private read(block: string): Take[] {
    const name = folderName(block);
    if (!name || !this.folder) return [];
    const dir = path.join(this.folder, name);
    let files: string[];
    try {
      files = fs.readdirSync(dir);
    } catch {
      return [];
    }
    // The number is taken even when the take cannot be read, so its files are never written over.
    this.last.set(block, Math.max(0, ...files.map((f) => numberOf(f.split(/[.-]/)[0]))));
    const out = files.filter((f) => /^t\d{1,9}\.json$/.test(f)).flatMap((f) => {
      try {
        const take = readTake(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), dir);
        return take && take.id === f.slice(0, -5) && take.block === block ? [take] : [];
      } catch {
        return [];
      }
    });
    return out.sort((a, b) => numberOf(a.id) - numberOf(b.id));
  }

  /** Keeps a result: its files first, then its JSON, so a take that is listed is whole. */
  async save(made: Made, about: Omit<Take, "id" | "outputs" | "service" | "model" | "usd">): Promise<Take> {
    const name = folderName(about.block);
    if (!name) throw new Error(`The block's id "${about.block}" cannot name a folder for its results`);
    if (!this.folder) throw new Error("Save the pipeline as a file on this PC first: its results are kept beside it");
    this.takes(about.block);
    const n = (this.last.get(about.block) ?? 0) + 1;
    this.last.set(about.block, n);
    const id = `t${n}`;
    const dir = path.join(this.folder, name);
    await fs.promises.mkdir(dir, { recursive: true });
    const outputs: Record<string, Value> = {};
    const written: Record<string, Value> = {};
    for (const [port, v] of Object.entries(made.outputs)) {
      if ("text" in v) {
        outputs[port] = written[port] = v;
        continue;
      }
      const file = `${id}-${port}.${v.ending}`;
      await fs.promises.writeFile(path.join(dir, file), v.bytes, { flag: "wx" });
      outputs[port] = { type: v.type, file: path.join(dir, file) };
      written[port] = { type: v.type, file };
    }
    const { service, model, usd } = made;
    const more = { ...(service ? { service } : {}), ...(model ? { model } : {}), ...(usd !== undefined ? { usd } : {}) };
    await fs.promises.writeFile(path.join(dir, `${id}.json`), `${JSON.stringify({ id, ...about, outputs: written, ...more }, null, 2)}\n`, { flag: "wx" });
    const take: Take = { id, ...about, outputs, ...more };
    this.blocks.set(about.block, [...this.takes(about.block), take].sort((a, b) => numberOf(a.id) - numberOf(b.id)));
    return take;
  }
}

/** A take as its file holds it, or nothing when it is not one or its files are gone. */
function readTake(raw: any, dir: string): Take | undefined {
  if (!raw || typeof raw !== "object" || !raw.outputs || typeof raw.outputs !== "object") return undefined;
  if ([raw.id, raw.block, raw.kind, raw.key, raw.date].some((v) => typeof v !== "string")) return undefined;
  const outputs: Record<string, Value> = {};
  for (const [port, v] of Object.entries<any>(raw.outputs)) {
    if (v?.type === "text" && typeof v.text === "string") {
      outputs[port] = { type: "text", text: v.text };
      continue;
    }
    if (!PORT_TYPES.includes(v?.type) || typeof v.file !== "string" || v.file !== path.basename(v.file) || !fs.existsSync(path.join(dir, v.file))) return undefined;
    outputs[port] = { type: v.type, file: path.join(dir, v.file) };
  }
  const text = (v: unknown) => (typeof v === "string" ? v : undefined);
  return {
    id: raw.id, block: raw.block, kind: raw.kind, key: raw.key, date: raw.date, outputs,
    seconds: Number(raw.seconds) || 0,
    settings: raw.settings && typeof raw.settings === "object" ? raw.settings : {},
    inputs: raw.inputs && typeof raw.inputs === "object" ? raw.inputs : {},
    ...(text(raw.service) ? { service: raw.service } : {}), ...(text(raw.model) ? { model: raw.model } : {}), ...(Number.isFinite(raw.usd) ? { usd: raw.usd } : {}),
  };
}
