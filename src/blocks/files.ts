// The blocks folder, %LOCALAPPDATA%\EDGEfactory\blocks: the person's own blocks, what they changed about
// EDGEfactory's (name, description, page), and their groups. The extension and the MCP server both use it, so
// a file is written beside its place and moved in, and is read as it is, never taken on trust.
//
//   groups.json           the groups (core/groups.ts)
//   <kind>/block.json     an own block's definition (core/own.ts); for one of EDGEfactory's, { title, description }
//   <kind>/run.mjs        an own block's script, when it has no prompt
//   <kind>/page.md        the block's page
//   <kind>/earlier/<n>/   what an assistant's change took the place of, the newest 20
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { BLOCK_KINDS, BlockKind, setKinds } from "../core/blocks";
import { Layout, readLayout } from "../core/groups";
import { OWN_KIND, OwnBlock, codeProblem, kindOf, newKind, readOwn } from "../core/own";

/** EDGEFACTORY_BLOCKS for the tests. */
export const blocksFolder = (): string =>
  process.env.EDGEFACTORY_BLOCKS || path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "EDGEfactory", "blocks");

/** What an own block does. */
export type Behaviour = { prompt: string } | { code: string };

export interface OwnFiles {
  block: OwnBlock;
  code?: string;
  page: string;
}

const EARLIER = 20;
const hash = (text: string) => crypto.createHash("sha256").update(text).digest("hex");
/** What a script's Allow is for: these exact words. */
export const codeHash = (code: string): string => hash(code);

function write(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, file);
}
const read = (file: string): string | undefined => {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
};
const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

export class BlockFiles {
  /** What each own block does, by kind. */
  readonly behaviours = new Map<string, Behaviour>();
  /** The own blocks that could not be read, and why. */
  problems: string[] = [];
  layout: Layout = readLayout(undefined);
  kinds: BlockKind[] = BLOCK_KINDS;

  constructor(readonly folder = blocksFolder()) {}

  private at(kind: string, file: string): string {
    if (!OWN_KIND.test(kind) && !BLOCK_KINDS.some((k) => k.kind === kind)) throw new Error(`There is no block "${kind}"`);
    return path.join(this.folder, kind, file);
  }

  /** Reads all of it again, and puts it in place for the rest of EDGEfactory. */
  load(): void {
    this.behaviours.clear();
    this.problems = [];
    try {
      this.layout = readLayout(JSON.parse(read(path.join(this.folder, "groups.json")) ?? "{}"));
    } catch {
      this.problems.push("The groups (groups.json) are not valid JSON");
    }
    const shipped = BLOCK_KINDS.map((k): BlockKind => {
      const text = read(this.at(k.kind, "block.json"));
      let about: any = {};
      try {
        about = JSON.parse(text ?? "{}") ?? {};
      } catch {
        this.problems.push(`${k.title}: its block.json is not valid JSON`);
      }
      const words = (v: unknown, or: string) => (typeof v === "string" && v.trim() ? v.trim() : or);
      return { ...k, title: words(about.title, k.title), description: words(about.description, k.description), ...(k.inline ? { inline: about.inline !== false } : {}), ...(read(this.at(k.kind, "page.md"))?.trim() ? { guide: true } : {}) };
    });
    let names: string[] = [];
    try {
      names = fs.readdirSync(this.folder).filter((n) => OWN_KIND.test(n)).sort();
    } catch {
      // no folder yet
    }
    const own = names.flatMap((kind): BlockKind[] => {
      try {
        const f = this.own(kind);
        const does: Behaviour = f.block.prompt !== undefined ? { prompt: f.block.prompt } : { code: f.code! };
        this.behaviours.set(kind, does);
        return [kindOf(kind, f.block, hash(JSON.stringify([does, f.block.inputs, f.block.outputs])).slice(0, 16), !!f.page.trim())];
      } catch (err) {
        if (fs.existsSync(this.at(kind, "block.json"))) this.problems.push(`${kind}: ${(err as Error).message}`);
        return [];
      }
    });
    this.kinds = [...shipped, ...own];
    setKinds(this.kinds);
  }

  /** An own block's files, whole and right, or why not. */
  own(kind: string): OwnFiles {
    if (!OWN_KIND.test(kind)) throw new Error(`"${kind}" is not a block of your own`);
    const text = read(this.at(kind, "block.json"));
    if (text === undefined) throw new Error(`There is no block "${kind}"`);
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error("its block.json is not valid JSON");
    }
    const { block, problems } = readOwn(raw);
    if (!block) throw new Error(problems.join("; "));
    const code = read(this.at(kind, "run.mjs"));
    if (block.prompt === undefined) {
      const wrong = codeProblem(code ?? "");
      if (wrong) throw new Error(wrong);
    }
    return { block, code, page: this.page(kind) };
  }

  page(kind: string): string {
    return read(this.at(kind, "page.md")) ?? "";
  }

  setPage(kind: string, text: string): void {
    if (text !== this.page(kind)) write(this.at(kind, "page.md"), text);
  }

  /** A block's name, description, and whether its words can be typed on the canvas. One of EDGEfactory's with its own words again keeps nothing here. */
  setAbout(kind: string, about: { title: string; description: string; inline?: boolean }): void {
    const [title, description] = [about.title.trim(), about.description.trim()];
    if (!title || title.length > 60) throw new Error("The name needs 1 to 60 letters");
    if (description.length > 400) throw new Error("The description can have 400 letters; the page can say more");
    const shipped = BLOCK_KINDS.find((k) => k.kind === kind);
    const file = this.at(kind, "block.json");
    const next = shipped
      ? { ...(title !== shipped.title ? { title } : {}), ...(description && description !== shipped.description ? { description } : {}), ...(shipped.inline && about.inline === false ? { inline: false } : {}) }
      : { ...this.own(kind).block, title, description };
    if (shipped && !Object.keys(next).length) fs.rmSync(file, { force: true });
    else if (json(next) !== read(file)) write(file, json(next));
  }

  setLayout(layout: Layout): void {
    this.layout = layout;
    write(path.join(this.folder, "groups.json"), json(layout));
  }

  /** Makes a block and gives its kind. */
  create(raw: unknown, code: string | undefined, page: string): string {
    const block = whole(raw, code);
    const kind = newKind(block.title, (k) => fs.existsSync(path.join(this.folder, k)));
    this.put(kind, block, code, page);
    return kind;
  }

  /** Puts another version in a block's place; the one before is kept in `earlier`. */
  update(kind: string, raw: unknown, code: string | undefined, page: string): void {
    const block = whole(raw, code);
    const dir = path.dirname(this.at(kind, "block.json"));
    const earlier = path.join(dir, "earlier");
    const numbers = fs.existsSync(earlier) ? fs.readdirSync(earlier).map(Number).filter(Number.isInteger).sort((a, b) => a - b) : [];
    const to = path.join(earlier, String((numbers.at(-1) ?? 0) + 1));
    fs.mkdirSync(to, { recursive: true });
    for (const f of ["block.json", "run.mjs", "page.md"]) if (fs.existsSync(path.join(dir, f))) fs.copyFileSync(path.join(dir, f), path.join(to, f));
    for (const n of numbers.slice(0, Math.max(0, numbers.length + 1 - EARLIER))) fs.rmSync(path.join(earlier, String(n)), { recursive: true, force: true });
    this.put(kind, block, code, page);
  }

  /** The script first: a definition that is there is whole. */
  private put(kind: string, block: OwnBlock, code: string | undefined, page: string): void {
    if (block.prompt === undefined) write(this.at(kind, "run.mjs"), code!);
    if (page.trim() || this.page(kind)) write(this.at(kind, "page.md"), page);
    write(this.at(kind, "block.json"), json(block));
  }
}

function whole(raw: unknown, code: string | undefined): OwnBlock {
  const { block, problems } = readOwn(raw);
  if (!block) throw new Error(problems.join("\n"));
  if ((block.prompt === undefined) === (code === undefined)) throw new Error("Give the block a prompt or a script, one of the two");
  const wrong = code !== undefined ? codeProblem(code) : undefined;
  if (wrong) throw new Error(wrong);
  return block;
}
