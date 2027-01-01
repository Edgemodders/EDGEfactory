// EDGEfactory's MCP server: an assistant looks at the blocks, makes and changes the person's own, and reads, changes
// and runs pipelines. Blocks it works on in their folder (src/blocks/files.ts); an open EDGEfactory sees the change at
// once. Pipelines it asks the open EDGEfactory for (src/door.ts), which changes and runs them on the canvas, and asks
// the person there before money is spent, before a script first runs, and before anything goes into a project or the
// game. No tool here can answer such a question.
// It needs no key and opens no port: stdin and stdout are the MCP channel, and logs go to stderr.
// Built by esbuild.mjs into dist/mcp/edgefactory-mcp.cjs, one file. The shape follows EDGEfx's server.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { z } from "zod";
import { BlockFiles } from "./blocks/files";
import { BLOCK_KINDS, BlockKind, RUNNER_NAMES, findKinds } from "./core/blocks";
import { addGroup, groupOf, groupsOf, place } from "./core/groups";
import { OWN_OUTPUTS } from "./core/own";
import { PORT_TYPES, PortType } from "./core/types";
import { askWindow } from "./door";

declare const __VERSION__: string;

const files = new BlockFiles();
const server = new McpServer({ name: "edgefactory", version: __VERSION__ }, {
  instructions: "EDGEfactory is a canvas of blocks in VS Code that turns a concept into a game asset for Cyberpunk 2077 (PC). These tools look at its blocks, make new ones, and lay out pipelines of blocks on the person's canvas. To build a pipeline: factory_blocks for the kinds and their ports, then one factory_edit with every block and wire. Look with factory_blocks before making a block: one that does the job may be there. The person sees each change at once and can undo it. To run one: factory_run, factory_read with a block to look at its results, factory_pick to choose. What a run costs and what it writes into a project or the game EDGEfactory asks the person, in VS Code: you cannot answer for them, so tell them when it waits. Run what the person asked for, and no more of what costs money.",
});

const answer = (act: () => unknown): CallToolResult => {
  try {
    files.load();
    return { content: [{ type: "text", text: JSON.stringify(act(), null, 1) }] };
  } catch (err) {
    return { isError: true, content: [{ type: "text", text: (err as Error).message }] };
  }
};

/** The answer of the open EDGEfactory. */
const window = async (call: string, args: { pipeline?: string }): Promise<CallToolResult> => {
  try {
    const { pictures = [], ...told } = (await askWindow(call, args)) as { pictures?: { label: string; mime: string; data: string }[] };
    return { content: [{ type: "text", text: JSON.stringify(told) }, ...pictures.flatMap((p) => [{ type: "text" as const, text: `${p.label}:` }, { type: "image" as const, data: p.data, mimeType: p.mime }])] };
  } catch (err) {
    return { isError: true, content: [{ type: "text", text: (err as Error).message }] };
  }
};

/** Reads a script without running it. */
function parses(code: string): void {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-check-"));
  try {
    const file = path.join(folder, "run.mjs");
    fs.writeFileSync(file, code);
    execFileSync(process.execPath, ["--check", file], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"], timeout: 20_000 });
  } catch (err) {
    const said = String((err as { stderr?: Buffer }).stderr ?? "").replaceAll(folder + path.sep, "").split(/\r?\n/).filter((l) => l.trim() && !/^\s+at |^Node\.js/.test(l)).join("\n");
    throw new Error(`The script does not parse:\n${said || (err as Error).message}`);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

/** Puts a block in a group, made when there is none of that name. */
function put(kind: string, group: string): void {
  files.load();
  const there = groupsOf(files.layout, files.kinds).find((g) => g.name.toLowerCase() === group.trim().toLowerCase());
  const layout = there ? files.layout : addGroup(files.layout, group);
  files.setLayout(place(layout, files.kinds.filter((k) => k.kind === kind), there?.name ?? group.trim()));
}

const told = (kind: string) => {
  files.load();
  const k = files.kinds.find((x) => x.kind === kind)!;
  const script = "code" in (files.behaviours.get(kind) ?? {});
  return {
    kind, title: k.title, group: groupOf(files.layout, k),
    note: `It is in EDGEfactory's block list now.${script ? " The first time a pipeline runs this script, EDGEfactory shows it to the person and asks them to allow it; a changed script is asked about again." : " It calls the person's image service, which costs money: EDGEfactory says about how much and asks before a run."}`,
  };
};

const brief = (k: BlockKind) => ({
  kind: k.kind, title: k.title, group: groupOf(files.layout, k), description: k.description, ...(k.own ? { own: true } : {}), ...(k.works ? {} : { runs: "not in this version" }),
  inputs: k.inputs.map((i) => `${i.id}: ${i.accepts.join(" or ")}${i.list ? ", any number" : ""}${i.optional ? ", optional" : ""}`), outputs: k.outputs.map((o) => `${o.id}: ${o.type}`),
});

server.registerTool("factory_blocks", {
  title: "Look at EDGEfactory's blocks",
  description: "Lists the blocks in EDGEfactory's block list, by words or all of them, with the groups. With `kind`, gives one block whole: its settings, its page, and for one of the person's own blocks its prompt or script, as factory_block_update takes them. A list of kinds gives several.",
  inputSchema: {
    words: z.string().optional().describe("Words to find in a block's name, group or description"),
    kind: z.union([z.string(), z.array(z.string()).max(30)]).optional().describe("One block's kind, such as text-to-image or own-name-ideas, or a list of them"),
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
}, ({ words, kind }) => answer(() => {
  if (!kind) return { groups: groupsOf(files.layout, files.kinds).map((g) => ({ name: g.name, blocks: g.kinds.length, ...(g.hidden ? { hidden: true } : {}) })), blocks: findKinds(words ?? "").map(brief), ...(files.problems.length ? { notRead: files.problems } : {}) };
  return typeof kind === "string" ? whole(kind) : kind.map(whole);
}));

/** One block whole. */
function whole(kind: string): object {
  const k = files.kinds.find((x) => x.kind === kind);
  if (!k?.own) {
    if (!k && !kind.startsWith("own-")) throw new Error(`There is no block "${kind}". factory_blocks with no kind lists them.`);
    if (k) return { ...brief(k), how: RUNNER_NAMES[k.runner], settings: k.settings.properties, page: files.page(kind) };
  }
  const { block, code, page } = files.own(kind);
  return { kind, group: k ? groupOf(files.layout, k) : undefined, ...block, ...(block.prompt === undefined ? { code } : {}), page };
}

const id = z.string().describe("Small letters, digits and dashes");
const parts = {
  description: z.string().describe("One or two sentences on what it does, for the block list. At most 400 letters"),
  group: z.string().describe("The group in the block list. A name that is not there makes a new group. Default: My Blocks"),
  inputs: z.array(z.object({ id, title: z.string(), accepts: z.array(z.enum(PORT_TYPES as [PortType, ...PortType[]])), list: z.boolean().optional().describe("Takes any number of wires"), optional: z.boolean().optional() })).describe("What can be wired into it"),
  outputs: z.array(z.object({ id, title: z.string(), type: z.enum(OWN_OUTPUTS as [PortType, ...PortType[]]) })).describe("What it gives, at least one"),
  settings: z.record(z.string(), z.looseObject({ type: z.enum(["string", "number", "integer", "boolean"]), title: z.string().optional(), description: z.string().optional(), default: z.unknown().optional() }))
    .describe('The settings the person sees, by name, as JSON Schema properties: { "tone": { "type": "string", "title": "Tone", "enum": ["plain", "grand"], "default": "plain" } }. Also: enumTitles, minimum, maximum, and format "multiline", "file" or "folder"'),
  prompt: z.string().describe("For a block that asks the image service for a picture: the prompt, with {{name}} where a text input or a setting goes. Its one output is image or views; inputs that accept image or views go along as references. Size, quality and count are added to its settings"),
  code: z.string().describe([
    "For a block that does its own work: one JavaScript module (ES module, Node 20, no npm packages), run on the person's PC in a process of its own.",
    "export default async function ({ settings, inputs, folder }) { return { names: \"...\" }; }",
    "inputs.<id> is { type: \"text\", text } or { type, file } with a full path, undefined when nothing is wired, and a list for a list input. folder is an empty folder to write files in.",
    "It returns an object with every output by its id: a text's words, or a file's path (image and views: PNG or JPEG; model: GLB). A list of such objects gives several results to pick from. An error it throws is shown on the block.",
    "It is given no keys. Never write a key into it, and never have it touch files the person did not choose.",
  ].join("\n")),
  page: z.string().describe("The block's page: a short user guide in markdown. What it is for, what goes in, what each setting does, an example"),
};
const optional = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v.optional()])) as { [K in keyof typeof parts]: z.ZodOptional<(typeof parts)[K]> };

server.registerTool("factory_block_create", {
  title: "Make a block",
  description: "Makes a new block from what the person described and adds it to EDGEfactory's block list, ready to put on a canvas. Give it a `prompt` (it asks the image service for a picture) or `code` (a script of its own), one of the two. Write its page too.",
  inputSchema: { title: z.string().describe("Its name, at most 60 letters"), ...optional, description: parts.description, outputs: parts.outputs },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
}, ({ group, code, page, ...block }) => answer(() => {
  if (code !== undefined) parses(code);
  const kind = files.create(block, code, page ?? "");
  if (group?.trim()) {
    try {
      put(kind, group);
    } catch (err) {
      return { ...told(kind), group: `My Blocks. Not put in "${group}": ${(err as Error).message}` };
    }
  }
  return told(kind);
}));

server.registerTool("factory_block_update", {
  title: "Change a block",
  description: "Changes one of the person's own blocks: only what is given changes, and a list or the settings given replace the ones there. Read the block first with factory_blocks and its kind. The version before is kept in the block's `earlier` folder. Results made before a change of behaviour show as out of date in the pipelines that use it. Keep the ids of inputs, outputs and settings where they still fit: pipelines are wired by them. EDGEfactory's own blocks cannot be changed; make one instead.",
  inputSchema: { kind: z.string().describe("The block's kind, own-..."), title: z.string().optional(), ...optional },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
}, ({ kind, group, code, page, ...given }) => answer(() => {
  if (BLOCK_KINDS.some((k) => k.kind === kind)) throw new Error(`"${kind}" is one of EDGEfactory's own blocks and cannot be changed. Make one with factory_block_create.`);
  if (code !== undefined && given.prompt !== undefined) throw new Error("Give the block a prompt or a script, one of the two");
  const was = files.own(kind);
  if (code !== undefined) parses(code);
  const changes = Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined));
  if (code !== undefined || page !== undefined || Object.keys(changes).length) {
    const block = { ...was.block, ...changes, ...(code !== undefined ? { prompt: undefined } : {}) };
    files.update(kind, block, block.prompt === undefined ? code ?? was.code : undefined, page ?? was.page);
  }
  if (group?.trim()) put(kind, group);
  return told(kind);
}));

const pipelineName = z.string().describe("A pipeline's name, or its file's full path when two have the same name");
const inside = z.array(z.string()).describe("For a pipeline inside a block (`holds` in factory_read): the ids of the blocks on the way to it");
const wire = z.string().describe('From an output to an input: "b1.text -> b2.prompt"');

server.registerTool("factory_read", {
  title: "Look at pipelines",
  description: [
    "With nothing named, lists the person's pipelines, the open ones first. With `pipeline`, gives it whole: each block with its id, kind, place, the settings that are not the kind's own, the needed inputs that have no wire (notWired), what is wrong with it (problems), and the wires.",
    "For an open pipeline each block also has its state (idle: not run yet; waiting; running; pick: waits for the person's choice; done; stale: out of date; failed; skipped), what it lacks (missing), and its newest results in words, with the one that goes on (goesOn). `holds` is a pipeline inside a block, and `chooses` its Picks.",
    "With `block` too, gives that block's results to look at: the pictures themselves, made smaller, and a 3D model as its block shows it. The newest six, or those in `results`; one alone comes larger. It opens the pipeline when it is not open.",
    "Needs EDGEfactory open in VS Code.",
  ].join("\n"),
  inputSchema: {
    pipeline: pipelineName.optional(),
    block: z.string().optional().describe("A block's id, to look at its results. For a Pick, what it chooses among"),
    results: z.array(z.string()).max(12).optional().describe("Only these results of it, by their ids, such as t3"),
    inside: inside.optional(),
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
}, (args) => window("read", args));

server.registerTool("factory_edit", {
  title: "Build or change a pipeline",
  description: [
    "Changes a pipeline on the person's canvas, or makes a new one: all of it in one batch, made whole or not at all. The canvas opens and shows it, and the person takes the whole batch back with one Ctrl+Z. It runs nothing and costs nothing. What waits in a run to write into a project or the game cannot be changed.",
    "The parts are done in this order, whichever are given: remove, disconnect, add, set, connect, order, move. Give every block and wire of a job in one call. Leave out x and y: new blocks are laid out by their wires.",
    "Look up kinds, ports and settings with factory_blocks first, and read a pipeline before changing it: the person may have changed it. The answer is the pipeline as it is now; notWired, missing and problems say what is still to do. What only the person has, such as a file or a project folder they did not name, leave for them and say so.",
    "Needs EDGEfactory open in VS Code.",
  ].join("\n"),
  inputSchema: {
    pipeline: pipelineName.optional().describe("The pipeline to change: its name, or its file's full path when two have the same name. Leave out with `new`"),
    new: z.object({ name: z.string(), folder: z.string().optional().describe("A folder that is there, by its full path. Default: the Desk, EDGEfactory's own place for work outside a project") }).optional().describe("Makes a pipeline first, and puts the blocks in it"),
    inside: inside.optional(),
    remove: z.array(z.string()).optional().describe("Ids of blocks to take out, with their wires. Their results stay on disk"),
    disconnect: z.array(wire).optional().describe("Wires to take off"),
    add: z.array(z.object({
      as: z.string().optional().describe("A name for it in the rest of this call, such as `words`; the answer says its id"),
      kind: z.string().describe("From factory_blocks, or a pipeline's kind from factory_read, to use that pipeline as a block"),
      settings: z.record(z.string(), z.unknown()).optional().describe("Only those that differ from the kind's own. A file or folder is a full path"),
      x: z.number().optional(), y: z.number().optional(),
    })).max(200).optional().describe("Blocks to add"),
    set: z.array(z.object({ block: z.string(), settings: z.record(z.string(), z.unknown()).describe("Only these change; null puts one back to the kind's own") })).optional().describe("Settings to change"),
    connect: z.array(wire).optional().describe("Wires to add. An input that takes one wire lets go of the one it has"),
    order: z.array(z.object({ into: z.string().describe("The input, such as b3.references"), from: z.array(z.string()).describe("Every output wired into it, in the new order") })).optional().describe("The order of the wires into an input that takes several, such as Image 1 and Image 2"),
    move: z.array(z.object({ block: z.string(), x: z.number(), y: z.number() })).optional().describe("New places on the paper, in pixels; a block is 240 wide"),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
}, (args) => window("edit", args));

server.registerTool("factory_run", {
  title: "Run a pipeline",
  description: [
    "Runs a pipeline's blocks, goes on waiting for a run, or stops one. It answers when the run ends, waits for a choice, or after about 45 seconds, with its state and how each block of the run stands.",
    "`do`: run (the default: the blocks named, again when they are done, with what they need before them; with none named, every block that is not done); from-here (the blocks named and every one after them); run-on (only what comes after the blocks named and is not done: their results stay); wait (starts nothing); stop.",
    "States: running (call again with wait); asking (EDGEfactory asks the person something in VS Code: tell them, then wait); waits for a choice (a Pick is yours, with factory_read and factory_pick; a Yes or No that is not sure is the person's); not run (with why: the person said no, or there is nothing to do); ended; ended with errors.",
    "Some blocks cost the person money, and some write into their mod project or the running game. EDGEfactory asks them about each such run, and only they can answer. Running a block that is done costs its price again: use run-on or no blocks to go on from what is there. Stop only what you started, unless the person asks.",
    "Needs EDGEfactory open in VS Code.",
  ].join("\n"),
  inputSchema: {
    pipeline: pipelineName,
    do: z.enum(["run", "from-here", "run-on", "wait", "stop"]).optional(),
    blocks: z.array(z.string()).max(200).optional().describe("Ids of blocks. For stop: only these"),
    inside: inside.optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
}, (args) => window("run", args));

server.registerTool("factory_pick", {
  title: "Choose a result",
  description: [
    "Chooses which result goes on: in a Pick, among those of the blocks wired into it, or for any other block, one of its own. Look at them first with factory_read and `block`, and tell the person which you chose and why. A run that waits for the choice goes on, and the answer is as factory_run's.",
    "A Judge's choice and a Yes or No are not chosen here. When nothing waits for it, go on with factory_run and do: run-on.",
    "Needs EDGEfactory open in VS Code.",
  ].join("\n"),
  inputSchema: {
    pipeline: pipelineName,
    block: z.string().describe("The Pick's id, or the block's; for a Pick in a pipeline block, its `block` in `chooses`"),
    result: z.string().describe("The result's id as factory_read tells it, such as t3 or b2/t3"),
    inside: inside.optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
}, (args) => window("pick", args));

void server.connect(new StdioServerTransport()).then(() => process.stderr.write(`[edgefactory-mcp] ${__VERSION__}, blocks in ${files.folder}\n`));
