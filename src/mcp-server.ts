// EDGEfactory's MCP server: an assistant looks at the blocks, and makes and changes the person's own. It works
// on the blocks folder (src/blocks/files.ts); an open EDGEfactory sees the change at once. It runs no block: a
// script it writes runs only from a pipeline, after the person has allowed that exact script in EDGEfactory.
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

declare const __VERSION__: string;

const files = new BlockFiles();
const server = new McpServer({ name: "edgefactory", version: __VERSION__ }, {
  instructions: "EDGEfactory is a canvas of blocks in VS Code that turns a concept into a game asset for Cyberpunk 2077 (PC). These tools look at its blocks and make new ones. Look with factory_blocks first: a block that does the job may be there.",
});

const answer = (act: () => unknown): CallToolResult => {
  try {
    files.load();
    return { content: [{ type: "text", text: JSON.stringify(act(), null, 1) }] };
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
  description: "Lists the blocks in EDGEfactory's block list, by words or all of them, with the groups. With `kind`, gives one block whole: its settings, its page, and for one of the person's own blocks its prompt or script, as factory_block_update takes them.",
  inputSchema: {
    words: z.string().optional().describe("Words to find in a block's name, group or description"),
    kind: z.string().optional().describe("One block's kind, such as text-to-image or own-name-ideas"),
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
}, ({ words, kind }) => answer(() => {
  if (!kind) return { groups: groupsOf(files.layout, files.kinds).map((g) => ({ name: g.name, blocks: g.kinds.length, ...(g.hidden ? { hidden: true } : {}) })), blocks: findKinds(words ?? "").map(brief), ...(files.problems.length ? { notRead: files.problems } : {}) };
  const k = files.kinds.find((x) => x.kind === kind);
  if (!k?.own) {
    if (!k && !kind.startsWith("own-")) throw new Error(`There is no block "${kind}". factory_blocks with no kind lists them.`);
    if (k) return { ...brief(k), how: RUNNER_NAMES[k.runner], settings: k.settings.properties, page: files.page(kind) };
  }
  const { block, code, page } = files.own(kind);
  return { kind, group: k ? groupOf(files.layout, k) : undefined, ...block, ...(block.prompt === undefined ? { code } : {}), page };
}));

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

void server.connect(new StdioServerTransport()).then(() => process.stderr.write(`[edgefactory-mcp] ${__VERSION__}, blocks in ${files.folder}\n`));
