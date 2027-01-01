// The canvas's page: graph paper with blocks and wires, the drawer of blocks on the left, the settings panel on
// the right. Blocks are elements, wires one SVG layer. A change shows here at once and goes to the
// extension as data (core/ops.ts), which writes it into the file and sends the file's pipeline back.
import { BlockKind, InputPort, OutputPort, PIPELINE_PREFIX, allKinds, blockKind, findKinds, pipelineKinds, setKinds, setPipelineKinds } from "../core/blocks";
import { EFFECT_COLOURS, Look } from "../core/effects";
import { knowEmbedded } from "../core/embedded";
import { Filter } from "../core/filter";
import { nameIn } from "../core/groups";
import { Op, applyOps, clipOf, clipText, connectOps, duplicateOps, pasteOps, readClip } from "../core/ops";
import { Block, End, GRID, Pipeline, Problem, View, Wire, checkPipeline, findBlock, highestId, nextId, outputType, sameWire, snap, titleOf } from "../core/pipeline";
import { settingValue } from "../core/settings";
import { putQuick } from "../core/quick";
import { SIDES, isForEffects } from "../core/sheet";
import { runOn } from "../core/runOn";
import { Progress, isJudge, isPick, isYesNo, makesTakes } from "../core/state";
import { PortType, typeName, typeNames } from "../core/types";
import { VIEW_NAMES } from "../core/views";
import { BlockView, Drawer, Groups, TakeView, ToExtension, ToPage } from "../messages";
import { blockIcon, button, cleanHtml, el, svg } from "./dom";
import { BLOCK_WIDTH, Box, Point, between, clearOf, fitView, portPoint, toPaper, touches, wirePath, zoomAt } from "./geometry";
import type { Models } from "./model";
import { ModelFrames } from "./models";
import { Panel } from "./panel";

interface Kept {
  view?: View;
  /** Those of the embedded pipelines looked at, by the way to each. */
  views?: Record<string, View>;
}
declare function acquireVsCodeApi(): { postMessage(m: ToExtension): void; getState(): Kept | undefined; setState(s: Kept): void };
const vscode = acquireVsCodeApi();

const ownScript = document.currentScript as HTMLScriptElement;
/** The script that draws models, once one is to be drawn. */
const modelScript = (): Promise<Models> => new Promise((done, no) => {
  const s = el("script");
  s.nonce = ownScript.nonce;
  s.src = ownScript.dataset.models!;
  s.onload = () => done((globalThis as unknown as { edgeModels: Models }).edgeModels);
  s.onerror = () => no(new Error("What draws models could not be loaded"));
  document.head.append(s);
});
const models = new ModelFrames(modelScript, (at, key) => vscode.postMessage({ type: "model", key, ...at }), () => view.zoom * devicePixelRatio);

let pipeline: Pipeline | undefined;
/** The embedded pipeline shown, by the blocks on the way to it; none: the file's own pipeline. */
let scope: string[] = [];
/** Its ports with a wire outside it: the side, the block and the port. */
let outside = new Set<string>();
let problems: Problem[] = [];
let view: View = { x: 0, y: 0, zoom: 1 };
let viewSet = false;
let seq = 0;
/** The highest block number seen, so an id is not used again after its block is gone. */
let highest = 0;
/** The folder the pipeline is in, which the files it names are beside. */
let folder = "";
/** What each block has and does, as the extension last said. */
let runs: Record<string, BlockView> = {};
let progress: Progress | undefined;
/** The block list, as the side bar has it; `edition` counts its changes. */
let groups: Groups = [];
/** The pipelines that can be blocks here, by group. */
let pipeGroups: Groups | undefined;
let edition = 0;
let lastCatalogue = "";
let lastKinds = "";
let lastGroups = "";
let lastQuick = "";
const selected = new Set<string>();
let selectedWire: Wire | undefined;
/** A pointer drag in progress: how it moves and ends. What the extension sends meanwhile waits. */
let drag: { move(e: PointerEvent): void; end(e: PointerEvent | undefined): void } | undefined;
let waiting: Extract<ToPage, { type: "load" }> | undefined;
/** The drawer and the tools are to be drawn again after the drag: what is dragged is a row of theirs, and a new one would end it. */
let listsWait = false;

// ---- the page's parts

const paper = el("div");
paper.id = "paper";
paper.tabIndex = 0;
paper.setAttribute("aria-label", "The canvas");
const world = el("div");
world.id = "world";
const wires = svg("svg", { id: "wires" });
const blocks = el("div");
blocks.id = "blocks";
const live = svg("svg", { id: "live" });
const loose = svg("path", { class: "wire loose" });
live.append(loose);
world.append(wires, blocks, live);
const band = el("div");
band.id = "band";
band.hidden = true;
const empty = el("div", "", "Drag a block from Blocks, on the left, onto the paper, or double-click the paper to search.");
empty.id = "empty";
empty.hidden = true;
paper.append(world, band, empty);

const note = el("div");
note.id = "note";
note.setAttribute("role", "status");
note.hidden = true;
const broken = el("div");
broken.id = "broken";
broken.hidden = true;

const browse = (id: string, key: string) => {
  flush();
  vscode.postMessage({ type: "browse", id, key });
};
const panel = new Panel({
  set: (id, key, value) => change([{ op: "set", id, key, value }]),
  browse,
  become: (id, kind) => {
    const had = pipeline!.wires.length;
    if (!change([{ op: "become", id, kind }])) return;
    const off = had - pipeline!.wires.length;
    if (off) say(`${off === 1 ? "A wire was" : `${off} wires were`} taken off: this action has other ports. Undo brings ${off === 1 ? "it" : "them"} back`);
  },
  closed: () => {
    paper.focus();
    moveBack();
  },
  guide: (kind) => vscode.postMessage({ type: "guide", kind }),
  sources: (id, port) => (pipeline?.wires ?? []).filter((w) => w.to.block === id && w.to.port === port).map((w) => {
    const b = findBlock(pipeline!, w.from.block);
    const r = runs[w.from.block];
    const kind = b && blockKind(b.kind);
    const said = kind?.shows ?? kind?.writes;
    const given = said ? String(settingValue(kind!.settings, b!.settings, said) ?? "").split(/[\\/]/).pop() : "";
    return { from: w.from, title: b ? titleOf(b) : w.from.block, about: given || b?.id || "", url: r?.results?.find((x) => x.port === w.from.port)?.url ?? r?.takes.find((t) => t.id === r.take)?.url ?? r?.url };
  }),
  order: (to, from) => change([{ op: "order", to, from }]),
});

/** Applies what is typed and not in the file yet, in the panel or in a block. */
function flush(): void {
  panel.flush();
  for (const d of drawn.values()) d.editor?.apply();
}

// ---- changes

/** Makes changes here and in the file. What is refused is said, and nothing changes. */
function change(ops: Op[]): boolean {
  if (!pipeline || !ops.length) return false;
  try {
    pipeline = applyOps(pipeline, ops);
  } catch (err) {
    say((err as Error).message);
    return false;
  }
  vscode.postMessage({ type: "ops", seq: ++seq, ops, scope });
  render();
  return true;
}

window.addEventListener("message", (e: MessageEvent<ToPage>) => {
  const m = e.data;
  if (m.type === "load") {
    if (drag) waiting = m;
    else load(m);
  } else if (m.type === "catalogue") {
    // Coming back to the window looks at every pipeline again, mostly to find nothing new.
    const same = JSON.stringify(m);
    if (same === lastCatalogue) return;
    lastCatalogue = same;
    setKinds(m.kinds);
    setPipelineKinds(m.pipes.kinds);
    groups = m.groups;
    pipeGroups = m.pipes.groups;
    // The blocks are drawn again only for other kinds, not for another order in the drawers. This pipeline itself, new
    // at each save, is on neither: what is drawn stays, for a click on it under way.
    const barred = new Set(m.pipes.barred);
    const kinds = JSON.stringify([m.kinds, m.pipes.kinds.filter((k) => !barred.has(k.kind))]);
    if (kinds !== lastKinds) edition++;
    else if (JSON.stringify([m.groups, m.pipes.groups]) === lastGroups && !(pageKind && barred.has(pageKind))) return;
    lastKinds = kinds;
    lastGroups = JSON.stringify([m.groups, m.pipes.groups]);
    if (drag) listsWait = true;
    else drawPalette();
    if (pageKind && !blockKind(pageKind)) showPage(undefined);
    else if (pageKind) showPage(pageKind);
    if (!drag) render();
  } else if (m.type === "state") {
    runs = m.blocks;
    progress = m.progress;
    drawLook(m.from);
    if (!drag) render(); // a drag's end draws it
  } else if (m.type === "drawer") {
    drawer = m.drawer;
    document.body.classList.add("still"); // as it was left, with no slide
    drawPalette();
    showDrawer();
    void palette.offsetWidth;
    document.body.classList.remove("still");
  } else if (m.type === "quick") {
    const same = JSON.stringify([m, edition]);
    if (same === lastQuick && m.kinds.join("\n") === quick.join("\n")) return;
    lastQuick = same;
    quick = m.kinds;
    quickWrong = m.wrong;
    if (drag) listsWait = true;
    else drawQuick();
  } else if (m.type === "unquick") setQuick(quick.filter((k) => k !== m.kind));
  else if (m.type === "makePipeline") makePipeline();
  else if (m.type === "page") drawPage(m);
  else if (m.type === "refused") say(m.text);
  else if (m.type === "model") models.got(m.key, m.bytes, m.error);
  else if (m.type === "still") void models.still(m.key).then((picture) => vscode.postMessage({ type: "still", key: m.key, ...picture }));
  else if (m.type === "reveal") reveal(m.id);
  else if (m.type === "changed") bringIn(m.ids);
  else if (m.type === "add") {
    flush();
    addBlock(m.kind);
  }
});

/** The page came with a line that moves and words (editor.ts, pageHtml): the pipeline is there now. */
const opened = () => document.getElementById("opening")?.remove();

/** The first time, the blocks show once their pictures are there, and not after half a second without: the view fits them as they will be. */
function showFirst(): void {
  const pictures = [...blocks.querySelectorAll("img")].map((i) => i.decode().catch(() => undefined));
  if (!pictures.length) return opened();
  world.classList.add("filling");
  void Promise.race([Promise.all(pictures), new Promise((r) => setTimeout(r, 500))]).then(() => {
    world.classList.remove("filling");
    opened();
    drawWires();
    if (!touched) fit();
  });
}
/** The person moved the view themselves, or it is the one they left. */
let touched = false;
for (const type of ["pointerdown", "wheel", "keydown"]) window.addEventListener(type, () => (touched = true), true);

function load(m: Extract<ToPage, { type: "load" }>): void {
  const to = (m.way ?? []).flatMap((w) => w.id ?? []);
  const other = to.join() !== scope.join();
  if (other) {
    // What is typed belongs to the pipeline that goes.
    flush();
    panel.show(undefined);
    closeSearch();
  }
  if (m.ack < seq) return; // it does not hold the newest change yet: the answer to that one follows
  const from = scope;
  if (other) {
    scope = to;
    select([]);
    if (m.state) runs = m.state.blocks;
  }
  drawWay(m.way ?? []);
  broken.hidden = !m.error;
  if (m.error) opened();
  if (m.error) {
    broken.replaceChildren(el("h2", "", "This pipeline cannot be shown"), el("p", "", m.error), button("Open as Text", "Put it right in the text editor", () => vscode.postMessage({ type: "openText" })));
  }
  pipeline = m.pipeline && knowEmbedded(m.pipeline);
  folder = m.folder ?? "";
  outside = new Set((m.outside ?? []).map((e) => `${e.side} ${e.block}.${e.port}`));
  // A block that had results keeps its number, so a new one never shows them.
  if (pipeline) highest = Math.max(highest, highestId(pipeline), m.highest ?? 0);
  render();
  if (pipeline && !viewSet) {
    viewSet = true;
    showFirst();
    // A tab opened again shows every block; one only hidden meanwhile shows what it did.
    const kept = vscode.getState()?.view;
    if (kept) touched = true, setView(kept);
    else fit();
  } else if (pipeline && other) {
    const kept = scope.length ? vscode.getState()?.views?.[scope.join()] : vscode.getState()?.view;
    touched = !!kept;
    if (kept) setView(kept);
    else fit();
    showFirst();
    // Back out of one: its block is the one selected.
    if (from.length > scope.length && findBlock(pipeline, from[scope.length])) select([from[scope.length]]);
  }
}

// ---- drawing

/** The words of a block, typed in the block itself. */
interface Editor {
  input: HTMLTextAreaElement;
  typed: boolean;
  apply(): void;
}
const drawn = new Map<string, { element: HTMLElement; as: string; pictures: Map<string, HTMLImageElement>; editor?: Editor }>();

function render(): void {
  const p = pipeline;
  problems = p ? checkPipeline(p) : [];
  for (const id of selected) if (!p || !findBlock(p, id)) selected.delete(id);
  if (selectedWire && !p?.wires.some((w) => sameWire(w, selectedWire!))) selectedWire = undefined;
  empty.hidden = !p || p.blocks.length > 0;

  // A block's element stays while the block does, and is filled again only when it shows something else:
  // a click that began on it must end on it.
  const here = new Set(p?.blocks.map((b) => b.id));
  for (const [id, d] of drawn) {
    if (here.has(id)) continue;
    d.element.remove();
    drawn.delete(id);
  }
  models.only(here);
  for (const b of p?.blocks ?? []) {
    const mine = problems.filter((x) => x.block === b.id).map((x) => x.text);
    const wired = p!.wires.filter((w) => w.from.block === b.id || w.to.block === b.id);
    const as = JSON.stringify([edition, b.kind, b.settings, mine, wired, leadsOn(b.id), nextOf(b.id), blockKind(b.kind)?.outputs.map((o) => outputType(p!, { block: b.id, port: o.id })), runs[b.id], [...outside].filter((x) => x.split(/[ .]/)[1] === b.id)]);
    let d = drawn.get(b.id);
    if (!d) {
      d = { element: el("section", "block"), as: "", pictures: new Map() };
      d.element.dataset.id = b.id;
      drawn.set(b.id, d);
      blocks.append(d.element);
    }
    if (d.as !== as) {
      d.as = as;
      fillBlock(d.element, b, mine, wired);
    }
    d.element.style.left = `${b.x}px`;
    d.element.style.top = `${b.y}px`;
  }
  drawWires();
  drawSelection();
  drawProblems();
  drawRunning();
}

/** The ports a block shows: its kind's, or for a kind this EDGEfactory does not know, the ones its wires name. */
function portsOf(b: Block): { inputs: InputPort[]; outputs: OutputPort[] } {
  const kind = blockKind(b.kind);
  if (kind) return kind;
  const names = (ends: End[]) => [...new Set(ends.filter((e) => e.block === b.id).map((e) => e.port))];
  return {
    inputs: names(pipeline!.wires.map((w) => w.to)).map((id) => ({ id, title: id, accepts: ["any"] })),
    outputs: names(pipeline!.wires.map((w) => w.from)).map((id) => ({ id, title: id, type: "any" })),
  };
}

function fillBlock(element: HTMLElement, b: Block, wrong: string[], wired: Wire[]): void {
  const kind = blockKind(b.kind);
  element.classList.toggle("wrong", wrong.length > 0);
  element.classList.toggle("note", b.kind === "note");
  const bar = el("header", "", el("span", "title", titleOf(b)));
  bar.title = kind?.description ?? "";
  if (wrong.length) {
    const mark = el("span", "mark", "!");
    mark.title = wrong.join("\n");
    bar.append(mark);
  }
  const gear = button("", "Settings", () => openPanel(b.id), "gear icon");
  gear.setAttribute("aria-label", `${titleOf(b)}: settings`);
  gear.append(gearIcon());
  const run: BlockView | undefined = runs[b.id];
  const failure = run?.status === "failed" ? run.failure : undefined;
  element.classList.toggle("failed", !!failure);
  element.classList.toggle("skipped", run?.status === "skipped");
  if (failure) bar.append(button("✕", "Clear this error", () => vscode.postMessage({ type: "clear", id: b.id }), "icon clear"));
  const going = run?.status === "running" || run?.status === "waiting";
  if (run?.halted && !going) {
    bar.append(button("▶", "Resume from here: this block and what the run left undone after it", () => {
      endNudge();
      flush();
      vscode.postMessage({ type: "resume", id: b.id });
    }, "icon go resume"));
  } else if (canRun(b) && run?.status !== "skipped") {
    bar.append(going ? button("■", "Stop. A picture being made may still be charged", () => vscode.postMessage({ type: "stop", id: b.id }), "icon go")
      : button("▶", run?.take ? (blockKind(b.kind)!.outputs.length ? "Run again, for another result" : "Run again") : "Run this block, with what it needs before it", () => runBlocks([b.id]), "icon go"));
    if (!going && leadsOn(b.id)) {
      const on = button("", "Run from Here: this block, then every block after it", () => runBlocks([b.id], true), "icon onward");
      on.setAttribute("aria-label", `${titleOf(b)}: run from here`);
      on.append(onwardIcon());
      bar.append(on);
    }
  }
  bar.append(gear);

  const { inputs, outputs } = portsOf(b);
  const ports = el("div", "ports");
  const column = (side: "in" | "out") => {
    const c = el("div", side);
    for (const port of side === "in" ? inputs : outputs) {
      const input = side === "in" ? (port as InputPort) : undefined;
      const type = input ? (input.accepts.length === 1 ? input.accepts[0] : "any") : outputType(pipeline!, { block: b.id, port: port.id });
      const has = wired.some((w) => (input ? w.to.block === b.id && w.to.port === port.id : w.from.block === b.id && w.from.port === port.id));
      const out = outside.has(`${side} ${b.id}.${port.id}`);
      const row = el("div", `port${has || out ? " wired" : ""}${port.list ? " many" : ""}${input?.optional ? " optional" : ""}`, el("i"), el("span", "", port.title));
      row.dataset.port = port.id;
      row.dataset.side = side;
      row.dataset.type = input ? input.accepts[0] : type;
      row.title = input
        ? `${port.title}: takes ${typeNames(input.accepts)}${input.list ? ", any number" : ""}${input.optional ? " (optional)" : has || out ? "" : ". It needs a wire"}`
        : `${port.title}: gives ${typeName(type)}${port.list ? ", several" : ""}`;
      if (out) row.title += `. It has a wire outside ${wayBar.lastChild?.textContent ?? "this pipeline"}`;
      c.append(row);
    }
    return c;
  };
  if (inputs.length || outputs.length) ports.append(column("in"), column("out"));
  // A pipeline's ports have long names: each has a row of its own, the outputs below the inputs.
  ports.classList.toggle("stacked", stacked(b));
  const made = resultOf(b, kind);
  const next = nextOf(b.id);
  if (next.length) {
    const names = next.map((id) => titleOf(findBlock(pipeline!, id)!));
    const on = button(`Run On: ${names.length === 1 ? names[0] : `${names.length} blocks`}`, `Goes on from this result: runs ${names.join(", ")}. This block does not run again`, () => runBlocks(next), "run-on");
    made.append(on);
  }
  const parts: HTMLElement[] = [bar, ports, ...(kind?.writes ? [kind.settings.properties[kind.writes].format === "folder" ? folderOf(b, kind) : editorOf(b, kind)] : []), made];
  if (run?.status === "running") parts.push(el("div", "working"));
  if (failure) {
    const why = el("div", "why", failure);
    why.title = failure;
    parts.push(why);
  }
  // Words being typed keep their place: the element with the caret is not taken out, the rest changes round it.
  const typing = drawn.get(b.id)?.editor?.input;
  if (typing && typing === document.activeElement && parts.includes(typing) && typing.parentElement === element) {
    for (const c of [...element.children]) if (c !== typing) c.remove();
    typing.before(...parts.slice(0, parts.indexOf(typing)));
    typing.after(...parts.slice(parts.indexOf(typing) + 1));
  } else element.replaceChildren(...parts);
}

/** The folder a block that runs is set to; a click in it chooses another (choose). */
function folderOf(b: Block, kind: BlockKind): HTMLElement {
  const value = String(settingValue(kind.settings, b.settings, kind.writes!) ?? "").trim();
  const e = value ? el("div", "result words choose", value.split(/[\\/]/).filter(Boolean).pop() ?? value) : el("div", "result dim choose", "Click to choose a folder");
  e.title = `${value || kind.settings.properties[kind.writes!].description}\nClick to choose ${value ? "another" : "a"} folder`;
  return e;
}

/** The field in a block for its words. Typing goes into the file when it pauses or the field is left, as in the panel. */
function editorOf(b: Block, kind: BlockKind): HTMLTextAreaElement {
  const d = drawn.get(b.id)!;
  const key = (kind.shows ?? kind.writes)!;
  if (!d.editor) {
    const input = el("textarea", "result words edit");
    input.placeholder = kind.writes ? `${kind.settings.properties[key].title}: click to write` : "Click to write";
    input.spellcheck = false;
    input.setAttribute("aria-label", `${titleOf(b)}: ${kind.writes ? kind.settings.properties[key].title : "its words"}`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const editor: Editor = {
      input, typed: false,
      apply() {
        clearTimeout(timer);
        const now = editor.typed && pipeline ? findBlock(pipeline, b.id) : undefined;
        editor.typed = false;
        if (now && input.value !== settingValue(kind.settings, now.settings, key)) change([{ op: "set", id: b.id, key: key, value: input.value }]);
      },
    };
    input.addEventListener("input", () => {
      editor.typed = true;
      clearTimeout(timer);
      timer = setTimeout(editor.apply, 900);
    });
    input.addEventListener("focus", () => {
      if (selected.size !== 1 || !selected.has(b.id)) select([b.id]);
    });
    input.addEventListener("blur", () => editor.apply());
    d.editor = editor;
  }
  const value = String(settingValue(kind.settings, b.settings, key) ?? "");
  // The same words again would move the caret.
  if (!d.editor.typed && d.editor.input.value !== value) d.editor.input.value = value;
  return d.editor.input;
}

const WORDS: Record<BlockView["status"], string> = {
  idle: "Not run yet", waiting: "Waiting for its turn", running: "Working", pick: "Choose one to go on", done: "", stale: "Out of date: run it again", failed: "Stopped by an error", skipped: "Skipped",
};

/** A picture, whose element is kept so it does not blink when its block is filled again. */
function picture(id: string, url: string, alt: string): HTMLImageElement {
  const kept = drawn.get(id)!.pictures;
  let img = kept.get(url);
  if (!img) {
    img = el("img");
    img.src = url;
    img.draggable = false;
    kept.set(url, img);
  }
  img.alt = alt;
  return img;
}

/** A picture: one of four views with each of them named, an effect picture or an effect's own playing. */
function framed(id: string, { url, type, look }: { url?: string; type?: PortType; look?: Look }, alt: string): HTMLElement[] {
  const img = picture(id, url!, alt);
  const plays = look ?? (type && isForEffects(type) ? { columns: SIDES[type], rows: SIDES[type], seconds: SHEET_SECONDS } : undefined);
  if (plays) {
    const play = el("div", "sheet", el("div", "", img));
    const { columns, rows, seconds, colour } = plays;
    // Filled again, it goes on from where it was.
    const values = { columns, rows, plays: `${seconds}s`, since: `${-(performance.now() % (seconds * 1000))}ms`, ...(colour ? { tint: EFFECT_COLOURS[colour] } : {}) };
    for (const [k, v] of Object.entries(values)) play.style.setProperty(`--${k}`, String(v));
    play.classList.toggle("tinted", !!colour);
    // A frame of a picture of one's own may be wide or tall.
    const shape = () => void (img.naturalWidth && (play.style.aspectRatio = String((img.naturalWidth / columns) / (img.naturalHeight / rows))));
    if (img.complete) shape();
    else img.addEventListener("load", shape, { once: true });
    return [play];
  }
  return type === "views" ? [el("div", "views", img, ...VIEW_NAMES.map((n) => el("span", "", el("i", "", n))))] : [img];
}

/** How long an effect picture plays before it is in an effect: EDGEfx's own default. */
const SHEET_SECONDS = 2;

/** Inside a block that runs or picks: its picture, the takes, and what it is doing. */
function runResult(b: Block, kind: BlockKind): HTMLElement {
  const r = runs[b.id];
  if (!kind.works) return el("div", "result dim", "Comes in a later version");
  if (!r) return el("div", "result dim", WORDS.idle);
  const box = el("div", "made");
  box.dataset.status = r.status;
  if (r.results) {
    pipeResult(box, b, r);
    box.append(...termsOf(r), lineOf(r, r.status === "idle" ? r.missing : undefined));
    if (r.playing) box.append(stopEffect());
    return box;
  }
  const at = r.takes.findIndex((t) => t.id === r.take);
  const choose = (take: string) => vscode.postMessage({ type: "choose", id: b.id, take });
  const chooses = isPick(b.kind) || isJudge(b.kind);
  if (r.asks && r.takes.length > 1) box.append(takesOf(b, r));
  else if (chooses && r.takes.length) {
    box.append(takesOf(b, r, choose), ...saidOf(r));
  } else {
    const has = r.asks ? r.takes[0] ?? r : at >= 0 ? r.takes[at] : r;
    if (has.model) box.append(models.frame({ id: b.id }, has.model, has.url), ...("brief" in has && has.brief ? [el("div", "brief", has.brief)] : []));
    else if (has.url) {
      const frame = el("div", "picture", ...framed(b.id, has, "The result"));
      frame.title = "Double-click to open it";
      box.append(frame);
    } else if ("text" in has && has.text) {
      const words = el("div", "result words", has.text);
      words.title = has.text;
      box.append(words, ...("mod" in has && has.mod ? [button("Open Folder", "The mod's files, as they go into the game's folder", () => vscode.postMessage({ type: "openMod", id: b.id }), "open-mod")] : []));
    }
  }
  if (r.asks && r.takes.length) box.append(...saidOf(r), waysOf(r.asks, choose));
  const line = lineOf(r, r.asks && r.status === "pick" ? "Choose Yes or No to go on" : r.asks && r.status === "idle" && r.takes.length ? "Not asked yet: run it, or click Yes or No" : r.status === "idle" && chooses ? r.missing ?? (!r.takes.length ? "Nothing to choose from yet" : isJudge(b.kind) ? "Not judged yet: run it, or click one" : undefined) : undefined);
  if (!chooses && !r.asks && r.takes.length > 1) {
    const go = (by: number, text: string, title: string) => {
      const x = button(text, title, () => choose(r.takes[at + by].id), "icon");
      x.disabled = !r.takes[at + by];
      return x;
    };
    line.prepend(go(-1, "‹", "Previous Result"), el("span", "count", `${at + 1} of ${r.takes.length}`), go(1, "›", "Next Result"));
  }
  box.append(...termsOf(r));
  if (line.childNodes.length) box.append(line);
  if (r.playing) box.append(stopEffect());
  return box;
}

const stopEffect = (): HTMLElement => button("Stop the Effect", "It plays in the game until this is pressed", () => vscode.postMessage({ type: "stopEffect" }));

const termsOf = ({ terms }: BlockView): HTMLElement[] => (terms ? [el("div", "terms", terms)] : []);

/** What a block is doing, in words, and for how long. */
function lineOf(r: BlockView, instead?: string): HTMLElement {
  const line = el("div", "line");
  const words = instead ?? r.waits ?? WORDS[r.status];
  if (words) line.append(el("span", "words", words));
  if (r.since) {
    const s = el("span", "since");
    s.dataset.since = String(r.since);
    line.append(s);
  }
  return line;
}

/** The person's own answer to a Yes or No, with the one it has pressed. */
function waysOf({ answer }: { answer?: "yes" | "no" }, choose: (way: string) => void): HTMLElement {
  const row = el("div", "ways");
  for (const [way, name] of [["yes", "Yes"], ["no", "No"]] as const) {
    const x = button(name, `Send it on through ${name}`, () => choose(way), answer === way ? "on" : "");
    x.dataset.way = way;
    x.setAttribute("aria-pressed", String(answer === way));
    row.append(x);
  }
  return row;
}

/** What a Judge chose or a Yes or No was answered, and why. */
function saidOf({ verdict }: { verdict?: string }): HTMLElement[] {
  if (!verdict) return [];
  const said = el("div", "verdict", verdict);
  said.title = verdict;
  return [said];
}

/**
 * What a Pick chooses among, the newest first; older ones than these are chosen with the arrows on the block before.
 * Among several blocks, each block's together in the order of their wires, as many of each as there is room for.
 * A Judge's are all it looks at, with the numbers it knows them by; so are a Yes or No's, where none is chosen.
 */
function takesOf(b: Block, r: { takes: TakeView[]; take?: string; verdict?: string; asks?: object }, choose?: (take: string) => void): HTMLElement {
  const grid = el("div", "takes");
  for (const x of blocks.querySelectorAll(".source")) x.classList.remove("source"); // the picture pointed at goes
  const each = new Map<string, TakeView[]>();
  for (const t of r.takes) each.set(t.id.split("/").slice(0, -1).join(), [...(each.get(t.id.split("/").slice(0, -1).join()) ?? []), t]);
  const numbered = r.verdict !== undefined;
  for (const t of numbered ? r.takes : [...each.values()].flatMap((takes) => takes.reverse().filter((x, i) => i < Math.max(2, Math.floor(12 / each.size)) || x.id === r.take))) {
    const b2 = button("", `${t.about.join("\n")}\n\n${choose ? "Click to send this one on, double-click" : "Double-click"} to open it`, () => choose?.(t.id), t.id === r.take ? "take on" : "take");
    b2.dataset.take = t.id;
    if (choose) b2.setAttribute("aria-pressed", String(t.id === r.take));
    b2.append(...(t.url ? framed(b.id, t, `Result ${t.id.split("/").pop()!.slice(1)}`) : [el("span", "said", t.text ?? t.id)]));
    if (numbered && !(r.asks && r.takes.length === 1)) b2.append(el("span", "number", String(r.takes.indexOf(t) + 1)));
    // Which block it came from, to change that one.
    const from = t.from && drawn.get(t.from)?.element;
    if (from) for (const [on, type] of [[true, "pointerenter"], [false, "pointerleave"]] as const) b2.addEventListener(type, () => from.classList.toggle("source", on));
    grid.append(b2);
  }
  return grid;
}

/** Inside a pipeline block: the Picks in it, to choose here, and what comes out of each of its ports. */
function pipeResult(box: HTMLElement, b: Block, r: BlockView): void {
  for (const p of r.picks ?? []) {
    const choose = (take: string) => vscode.postMessage({ type: "choose", id: b.id, inside: p.inner, take });
    const grid = takesOf(b, p, p.asks ? undefined : choose);
    for (const t of grid.children) (t as HTMLElement).dataset.inside = p.inner;
    box.append(el("div", `inner${p.waits ? " waits" : ""}`, p.waits ? `${p.title}: choose ${p.asks ? "Yes or No" : "one"}` : p.title), grid, ...saidOf(p), ...(p.asks ? [waysOf(p.asks, choose)] : []));
  }
  for (const x of r.results ?? []) {
    if (r.results!.length > 1 || r.picks?.length) box.append(el("div", "inner", x.title));
    if (x.model) box.append(models.frame({ id: b.id, port: x.port }, x.model, x.url));
    else if (x.url) {
      const frame = el("div", "picture", ...framed(b.id, x, x.title));
      frame.title = "Double-click to open it";
      frame.dataset.out = x.port;
      box.append(frame);
    } else if (x.text) {
      const words = el("div", "result words", x.text);
      words.title = x.text;
      box.append(words);
    }
  }
}

/** The seconds a running block has taken so far. */
function drawTimes(): void {
  for (const s of blocks.querySelectorAll<HTMLElement>("[data-since]")) s.textContent = `${Math.max(0, Math.round((Date.now() - Number(s.dataset.since)) / 1000))} s`;
}
setInterval(drawTimes, 1000);

function runBlocks(ids?: string[], onward = false): void {
  endNudge();
  flush();
  vscode.postMessage({ type: "run", ...(ids ? { ids, onward } : {}) });
}

const canRun = (b: Block): boolean => !!blockKind(b.kind)?.works && makesTakes(b.kind);

/** The blocks a done block would go on to. */
const nextOf = (id: string): string[] => runOn(pipeline!, id, runs, (x) => {
  const b = findBlock(pipeline!, x);
  return !!b && canRun(b);
});

/** Whether a block that runs comes somewhere after this one, here or outside the embedded pipeline shown. */
function leadsOn(id: string): boolean {
  const reached = new Set([id]);
  for (const x of reached) {
    if (x !== id && pipeline!.blocks.some((b) => b.id === x && canRun(b))) return true;
    if ([...outside].some((o) => o.startsWith(`out ${x}.`))) return true;
    for (const w of pipeline!.wires) if (w.from.block === x) reached.add(w.to.block);
  }
  return false;
}

function drawRunning(): void {
  const errors = failedBlocks().length;
  stopButton.hidden = !progress?.going && !progress?.picking;
  resumeButton.hidden = !Object.values(runs).some((r) => r.halted && r.status !== "running" && r.status !== "waiting");
  errorButton.hidden = clearButton.hidden = !errors;
  errorButton.textContent = errors === 1 ? "1 error" : `${errors} errors`;
  bar.classList.toggle("wrong", errors > 0);
  const at = progress && Math.round((progress.done / progress.total) * 100);
  const how = progress && (progress.going ? "Running" : progress.picking ? "Waiting for your pick" : "Stopped");
  progressText.hidden = topLine.hidden = !progress;
  if (progress) {
    progressText.textContent = `${how}: ${progress.done} of ${progress.total} done, ${at}%`;
    topLine.className = `${progress.going ? "going" : ""}${errors ? " wrong" : ""}`;
    topFill.style.width = `${at}%`;
    topLine.setAttribute("aria-valuenow", String(at));
  }
  runButton.disabled = !pipeline?.blocks.some(canRun);
  drawTimes();
}

/** Inside the block: what the creator typed or chose, or what it made. */
function resultOf(b: Block, kind: BlockKind | undefined): HTMLElement {
  if (!kind) return el("div", "result dim", "Unknown block");
  if (!kind.shows) return runResult(b, kind);
  const format = kind.settings.properties[kind.shows].format;
  const path = format === "file" || format === "folder";
  if (kind.inline && !path) return editorOf(b, kind);
  const value = String(settingValue(kind.settings, b.settings, kind.shows) ?? "");
  // A click in it chooses the file or folder (dragBlocks), unless the block's properties say not to.
  const choosing = (e: HTMLElement, words: string) => {
    if (!kind.inline || !path) return e;
    e.classList.add("choose");
    e.title = words;
    return e;
  };
  if (!value.trim()) return choosing(el("div", "result dim", !path ? "Nothing written yet" : kind.inline ? `Click to choose a ${format}` : `No ${format} chosen`), `Click to choose a ${format}`);
  const r = el("div", "result words", format === "multiline" ? value : value.split(/[\\/]/).filter(Boolean).pop() ?? value);
  if (path) r.title = value;
  choosing(r, `${value}\nClick to choose another ${format}`);
  const missing = format !== "multiline" && runs[b.id]?.missing;
  if (missing) r.append(el("div", "gone", missing));
  const { url, model } = runs[b.id] ?? {};
  // A click in the model turns it; one on its name chooses another file.
  if (model) return el("div", "made", models.frame({ id: b.id }, model, undefined), choosing(el("div", "line", r.textContent ?? ""), `${value}\nClick to choose another ${format}`));
  if (!url) return r;
  const frame = el("div", "picture", picture(b.id, url, value));
  frame.title = "Double-click to open it";
  return choosing(el("div", "made", choosing(frame, `Click to choose another ${format}, double-click to open it`), el("div", "line", r.textContent ?? "")), `${value}\nClick to choose another ${format}`);
}

const line = (d: string) => svg("path", { d, stroke: "currentColor", "stroke-width": "1.2", fill: "none" });

/** Four blocks. */
function blocksIcon(): SVGSVGElement {
  const s = svg("svg", { viewBox: "0 0 16 16", width: "18", height: "18" });
  s.append(line("M2 2h5v5h-5zM9 2h5v5h-5zM2 9h5v5h-5zM9 9h5v5h-5z"));
  return s;
}

/** Expand All and Collapse All, as VS Code draws them: two sheets, the front one with a plus or a minus. */
function foldIcon(plus: boolean): SVGSVGElement {
  const s = svg("svg", { viewBox: "0 0 16 16", width: "15", height: "15" });
  s.append(line(`M5 4.5v-2h8.5v8.5h-2M2.5 5h8.5v8.5h-8.5zM4.5 9.25h4.5${plus ? "M6.75 7v4.5" : ""}`));
  return s;
}

/** Three blocks wired one after another: a pipeline. */
function pipesIcon(): SVGSVGElement {
  const s = svg("svg", { viewBox: "0 0 16 16", width: "18", height: "18" });
  s.append(line("M1.5 2.5h4v4h-4zM10.5 2.5h4v4h-4zM6 9.5h4v4h-4zM5.5 4.5h5M12.5 6.5v5h-2.5M3.5 6.5v5h2.5"));
  return s;
}

function chevron(): SVGSVGElement {
  const s = svg("svg", { viewBox: "0 0 16 16", width: "12", height: "12" });
  s.append(line("M5.5 3l5 5-5 5"));
  return s;
}

/** Run, and on to the next block. */
function onwardIcon(): SVGSVGElement {
  const s = svg("svg", { viewBox: "0 0 16 16", width: "14", height: "14" });
  s.append(svg("path", { d: "M1 3.5l6 4.5-6 4.5z", fill: "currentColor" }), svg("path", { d: "M7 8h3.5M10.5 5.5h4v5h-4z", stroke: "currentColor", "stroke-width": "1.4", fill: "none" }));
  return s;
}

function gearIcon(): SVGSVGElement {
  const s = svg("svg", { viewBox: "0 0 16 16", width: "14", height: "14" });
  s.append(svg("path", { d: "M2 4h7M13 4h1M2 12h1M7 12h7", stroke: "currentColor", "stroke-width": "1.4", fill: "none" }), svg("circle", { cx: "11", cy: "4", r: "1.8", stroke: "currentColor", "stroke-width": "1.4", fill: "none" }), svg("circle", { cx: "5", cy: "12", r: "1.8", stroke: "currentColor", "stroke-width": "1.4", fill: "none" }));
  return s;
}

/** A port's place on the paper; `at` gives blocks' places while they are dragged. */
function endPoint(e: End, side: "in" | "out", at?: ReadonlyMap<string, Point>): Point | undefined {
  const b = pipeline && findBlock(pipeline, e.block);
  if (!b) return undefined;
  const { inputs, outputs } = portsOf(b);
  const index = (side === "in" ? inputs : outputs).findIndex((x) => x.id === e.port);
  return index < 0 ? undefined : portPoint(at?.get(b.id) ?? b, side, index + (side === "out" && stacked(b) ? inputs.length : 0));
}

const stacked = (b: Block) => blockKind(b.kind)?.runner === "pipeline";

function drawWires(at?: ReadonlyMap<string, Point>): void {
  const out: SVGElement[] = [];
  for (const [i, w] of (pipeline?.wires ?? []).entries()) {
    const [a, b] = [endPoint(w.from, "out", at), endPoint(w.to, "in", at)];
    if (!a || !b) continue; // one of its ends is not there: the problems list has it
    const g = svg("g", { "data-wire": String(i) });
    if (selectedWire && sameWire(w, selectedWire)) g.classList.add("selected");
    if (problems.some((x) => x.wire === i)) g.classList.add("wrong");
    const type = outputType(pipeline!, w.from);
    g.append(svg("path", { class: "hit", d: wirePath(a, b) }), svg("path", { class: "wire", "data-type": type, d: wirePath(a, b) }));
    out.push(g);
  }
  wires.replaceChildren(...out);
}

function drawSelection(): void {
  for (const [id, d] of drawn) d.element.classList.toggle("selected", selected.has(id));
  for (const g of wires.children) {
    const w = pipeline!.wires[Number((g as SVGElement).dataset.wire)];
    g.classList.toggle("selected", !!selectedWire && sameWire(w, selectedWire));
  }
  if (panel.open) {
    const only = selected.size === 1 && pipeline ? findBlock(pipeline, [...selected][0]) : undefined;
    panel.show(only, problems.filter((x) => x.block === only?.id), only && aboutOf(only.id));
  }
}

function select(ids: Iterable<string>, wire?: Wire): void {
  const next = [...ids]; // it may be the selection itself
  selected.clear();
  for (const id of next) selected.add(id);
  selectedWire = wire;
  if (models.block !== undefined && !selected.has(models.block)) models.end();
  drawSelection();
}

/** How the result a block shows was made. */
function aboutOf(id: string): string[] {
  const r: BlockView | undefined = runs[id];
  return r?.takes.find((t) => t.id === r.take)?.about ?? [];
}

function openPanel(id: string): void {
  const b = pipeline && findBlock(pipeline, id);
  if (!b) return;
  select([id]);
  panel.show(b, problems.filter((x) => x.block === id), aboutOf(id));
  panel.focusFirst();
  makeRoom(b);
}

/** Where the canvas was before it made room for the settings, and where that left it. */
let aside: { from: View; to: View } | undefined;

/** The settings lie over the right of the canvas: it moves aside when they would cover the block they are of. */
function makeRoom(b: Block): void {
  const to = clearOf(view, boxOf(b), clearArea());
  if (to === view) return;
  aside = { from: aside?.to === view ? aside.from : view, to };
  glide(to);
}

/** The settings are closed: back to where it was, unless the person moved it meanwhile. */
function moveBack(): void {
  const { from, to } = aside ?? {};
  aside = undefined;
  if (from && view === to) glide(from);
}

let gliding = 0;
/** Moves the view in as long as the settings take to slide. What is shown on the way is not kept. */
function glide(to: View): void {
  const [from, began] = [shownView, performance.now()];
  setView(to);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const step = (now: number) => {
    const part = Math.min(1, Math.max(0, (now - began) / 140));
    const eased = 1 - (1 - part) ** 2;
    drawView({ zoom: to.zoom, x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased });
    gliding = part < 1 ? requestAnimationFrame(step) : 0;
  };
  drawView(from);
  gliding = requestAnimationFrame(step);
}

// ---- the view

/** What is drawn now: the view, or on the way to it. */
let shownView = view;
function drawView(at = view): void {
  shownView = at;
  world.style.transform = `translate(${at.x}px, ${at.y}px) scale(${at.zoom})`;
  paper.style.setProperty("--x", `${at.x}px`);
  paper.style.setProperty("--y", `${at.y}px`);
  paper.style.setProperty("--grid", `${GRID * view.zoom}px`);
  paper.classList.toggle("far", view.zoom < 0.5);
  zoomText.textContent = `${Math.round(view.zoom * 100)}%`;
}

function setView(v: View): void {
  cancelAnimationFrame(gliding);
  view = v;
  drawView();
  models.resized();
  const kept = vscode.getState();
  vscode.setState(scope.length ? { ...kept, views: { ...kept?.views, [scope.join()]: view } } : { ...kept, view });
}

/** The part of the window with nothing over it. */
function clearArea(): Box {
  const left = rail.offsetWidth + (drawer.open ? palette.offsetWidth : 0);
  return { x: left, y: 0, w: Math.max(200, paper.clientWidth - left - (panel.open ? panel.element.offsetWidth : 0)), h: Math.max(200, paper.clientHeight) };
}

function boxOf(b: Block): Box {
  return { x: b.x, y: b.y, w: BLOCK_WIDTH, h: drawn.get(b.id)?.element.offsetHeight ?? 100 };
}

function fit(): void {
  setView(fitView((pipeline?.blocks ?? []).map(boxOf), clearArea()));
}

function zoomBy(factor: number): void {
  const a = clearArea();
  setView(zoomAt(view, { x: a.x + a.w / 2, y: a.y + a.h / 2 }, view.zoom * factor));
}

function reveal(id: string): void {
  const b = pipeline && findBlock(pipeline, id);
  if (!b) return;
  touched = true;
  select([id]);
  const a = clearArea();
  const box = boxOf(b);
  setView({ zoom: view.zoom, x: a.x + a.w / 2 - (b.x + box.w / 2) * view.zoom, y: a.y + a.h / 2 - (b.y + box.h / 2) * view.zoom });
}

/** Shows the whole pipeline when a block that an assistant added is out of sight. */
function bringIn(ids: string[]): void {
  if (drag) return;
  const a = clearArea();
  const out = (b: Box) => view.x + b.x * view.zoom < a.x || view.y + b.y * view.zoom < a.y || view.x + (b.x + b.w) * view.zoom > a.x + a.w || view.y + (b.y + b.h) * view.zoom > a.y + a.h;
  if (pipeline?.blocks.some((b) => ids.includes(b.id) && out(boxOf(b)))) fit();
}

const inPaper = (e: { clientX: number; clientY: number }): Point => {
  const r = paper.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

paper.addEventListener("wheel", (e) => {
  const on = e.target as Element;
  if (on.closest("#search")) return; // its list scrolls
  if (on === document.activeElement && on.matches(".edit") && on.scrollHeight > on.clientHeight + 1) return; // so do long words being typed
  e.preventDefault();
  closeSearch();
  const step = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
  const frame = on.closest<HTMLElement>(".model");
  if (frame && models.turns(frame) && !e.ctrlKey) return models.nearer(step);
  setView(zoomAt(view, inPaper(e), view.zoom * Math.exp(-step * 0.0015)));
}, { passive: false });

// ---- adding blocks

/** Adds a block with the middle of its title at a place on the paper, or in the middle of the window. */
function addBlock(kind: string, at?: Point): void {
  if (!pipeline) return;
  let to: Point;
  if (at) to = { x: snap(at.x - BLOCK_WIDTH / 2), y: snap(at.y - GRID) };
  else {
    const a = clearArea();
    const middle = toPaper(view, { x: a.x + a.w / 2, y: a.y + a.h / 2 });
    to = { x: snap(middle.x - BLOCK_WIDTH / 2), y: snap(middle.y - 48) };
    while (pipeline.blocks.some((b) => b.x === to.x && b.y === to.y)) to = { x: to.x + GRID * 2, y: to.y + GRID * 2 };
  }
  const id = nextId(pipeline, highest);
  if (!change([{ op: "add", id, kind, ...to }])) return;
  highest = Number(id.slice(1));
  select([id]);
}

function kindButton(k: BlockKind, cls: string, name = k.title): HTMLButtonElement {
  const b = el("button", cls, blockIcon(k.kind, 16), el("span", "", name));
  b.type = "button";
  b.dataset.kind = k.kind;
  b.title = k.description;
  return b;
}

// The toolbar at the left edge has a button for each drawer: the blocks, and the pipelines that can be blocks. One is out
// at a time. Under them, past a line, are the quick access tools: what the person dragged there from a drawer.
let drawer: Drawer = { open: false, closed: [] };
const pipesShown = () => drawer.shows === "pipelines";
const rail = el("div");
rail.id = "rail";
rail.setAttribute("role", "toolbar");
rail.setAttribute("aria-label", "Tools");
const drawerButton = (shows: "blocks" | "pipelines", words: string, icon: SVGSVGElement) => {
  const b = button("", `Show or hide the drawer of ${words.toLowerCase()}`, () => {
    const now = (drawer.shows ?? "blocks") === shows;
    setDrawer(drawer.open && now ? { open: false } : { open: true, shows });
  });
  b.append(icon, el("span", "", words));
  b.setAttribute("aria-controls", "palette");
  return b;
};
const blocksButton = drawerButton("blocks", "Blocks", blocksIcon());
const pipesButton = drawerButton("pipelines", "Pipelines", pipesIcon());
const quickList = el("div");
quickList.id = "quick";
quickList.setAttribute("role", "group");
quickList.setAttribute("aria-label", "Quick access");
rail.append(blocksButton, pipesButton, el("hr"), quickList);

/** The kinds in quick access, in order, and why one cannot be used here. */
let quick: string[] = [];
let quickWrong: Record<string, string> = {};

function drawQuick(): void {
  if (!quick.length) {
    const hint = el("p", "", "Drag here");
    hint.title = "Quick access: drag a block or a pipeline here from its drawer, to have it at hand on every canvas";
    return quickList.replaceChildren(hint);
  }
  quickList.replaceChildren(...quick.map((kind) => {
    const k = blockKind(kind);
    const name = k?.title ?? (kind.startsWith(PIPELINE_PREFIX) ? kind.split(/[\\/]/).pop()!.replace(/\.factory\.json$/i, "") : kind);
    const b = el("button", quickWrong[kind] ? "off" : "", blockIcon(kind, 22));
    b.classList.toggle("on", kind === pageKind);
    b.type = "button";
    b.dataset.kind = kind;
    b.title = [name, quickWrong[kind] ?? k?.description].filter(Boolean).join("\n");
    b.setAttribute("aria-label", name);
    if (quickWrong[kind]) b.setAttribute("aria-disabled", "true");
    b.dataset.vscodeContext = JSON.stringify({ edgefactoryQuick: kind, preventDefaultContextMenuItems: true });
    return b;
  }));
}

/** Changes the tools here, and on every other canvas. */
function setQuick(kinds: string[]): void {
  if (kinds.join("\n") === quick.join("\n")) return;
  quick = kinds;
  drawQuick();
  vscode.postMessage({ type: "quick", kinds });
}


const palette = el("nav");
palette.id = "palette";
palette.setAttribute("aria-label", "Blocks");
const foldButton = (name: string, open: boolean) => {
  const b = button("", name, () => setDrawer(pipesShown() ? { closedPipelines: open ? [] : (pipeGroups ?? []).map((g) => g.name) } : { closed: open ? [] : groups.map((g) => g.name) }), "icon");
  b.setAttribute("aria-label", name);
  b.append(foldIcon(open));
  return b;
};
const expandButton = foldButton("Expand All", true);
const collapseButton = foldButton("Collapse All", false);
const paletteTitle = el("h2", "", "Blocks");
const paletteHead = el("header", "", paletteTitle, expandButton, collapseButton);
const paletteFilter = el("input");
paletteFilter.type = "search";
/** What each drawer is filtered by, until it is cleared. */
const typed = { blocks: "", pipelines: "" };
const paletteList = el("div", "list");
palette.append(paletteHead, paletteFilter, paletteList);

function drawPalette(): void {
  if (!edition) return; // the block list is on its way
  const pipes = pipesShown();
  const lists = pipes ? pipeGroups ?? [] : groups;
  const closed = (pipes ? drawer.closedPipelines : drawer.closed) ?? [];
  const what = pipes ? "pipeline" : "block";
  paletteTitle.textContent = pipes ? "Pipelines" : "Blocks";
  palette.setAttribute("aria-label", paletteTitle.textContent);
  const which = pipes ? "pipelines" : "blocks";
  if (paletteFilter.dataset.of !== which) {
    paletteFilter.dataset.of = which;
    paletteFilter.value = typed[which];
    paletteFilter.placeholder = `Filter the ${which}`;
    paletteFilter.setAttribute("aria-label", paletteFilter.placeholder);
  }
  typed[which] = paletteFilter.value;
  const filter = new Filter(paletteFilter.value);
  const all = new Map((pipes ? pipelineKinds() : allKinds()).map((k) => [k.kind, k]));
  // What it keeps shows, in a closed group too.
  expandButton.disabled = collapseButton.disabled = filter.on;
  const rows: Node[] = [];
  const row = (k: BlockKind, group: string) => {
    const r = kindButton(k, "kind", nameIn(group, k.title));
    r.classList.toggle("on", k.kind === pageKind);
    return r;
  };
  for (const g of lists) {
    const kinds = g.kinds.flatMap((id) => all.get(id) ?? []).filter((k) => filter.keeps(k.title, g.name));
    if (!kinds.length) continue;
    const inside = el("div", "", ...kinds.map((k) => row(k, g.name)));
    const fold = (open: boolean) => {
      inside.hidden = !open;
      head.setAttribute("aria-expanded", String(open));
    };
    // Folded where it is: a list drawn again would lose the keyboard's place.
    const head = button("", "", () => {
      const open = inside.hidden;
      fold(open);
      const now = open ? closed.filter((n) => n !== g.name) : [...closed, g.name];
      setDrawer(pipes ? { closedPipelines: now } : { closed: now }, false);
    }, "group");
    head.append(chevron(), el("span", "", g.name));
    head.disabled = filter.on;
    fold(filter.on || !closed.includes(g.name));
    rows.push(el("h3", "", head), inside);
  }
  const none = pipes && !pipeGroups ? "Looking for pipelines..." : filter.on ? `No ${what} here has "${filter.text}" in its name or group.` : pipes ? "No pipeline to add here yet. Make one with New Pipeline... in the Pipelines view, then drag it from here onto the paper. One that holds this pipeline is not listed." : "Every group is hidden. Show Groups..., in the Blocks view's menu, brings them back.";
  paletteList.replaceChildren(...(rows.length ? rows : [el("p", "dim", none)]));
}
paletteFilter.addEventListener("input", drawPalette);

function showDrawer(): void {
  palette.classList.toggle("open", drawer.open);
  pageView.classList.toggle("alone", !drawer.open);
  for (const [b, on] of [[blocksButton, drawer.open && !pipesShown()], [pipesButton, drawer.open && pipesShown()]] as const) {
    b.classList.toggle("on", on);
    b.setAttribute("aria-expanded", String(on));
  }
  if (!drawer.open && pageKind) showPage(undefined);
}

function setDrawer(change: Partial<Drawer>, draw = true): void {
  const other = change.shows !== undefined && change.shows !== (drawer.shows ?? "blocks");
  drawer = { ...drawer, ...change };
  if (other && pageKind) showPage(undefined);
  vscode.postMessage({ type: "drawer", drawer });
  showDrawer();
  if (draw) drawPalette();
}

// A block's page, beside the drawer or the toolbar, over the paper: a click on a block in one of them opens it.
const pageView = el("aside");
pageView.id = "page";
pageView.setAttribute("aria-label", "The block's page");
let pageKind: string | undefined;
/** A click that ended a drag is not one to open a page. */
let paletteDragged = false;

function showPage(kind: string | undefined): void {
  pageKind = kind;
  pageView.classList.toggle("open", !!kind);
  for (const r of rail.parentElement!.querySelectorAll<HTMLElement>("#palette [data-kind], #quick [data-kind]")) r.classList.toggle("on", r.dataset.kind === kind);
  if (kind?.startsWith(PIPELINE_PREFIX)) drawPipePage(kind);
  else if (kind) vscode.postMessage({ type: "page", kind });
}

/** A pipeline's page: where it is, and the ports its block has. */
function drawPipePage(kind: string): void {
  const k = blockKind(kind);
  if (!k) return showPage(undefined);
  const close = button("×", "Close the page (Esc)", () => showPage(undefined), "icon");
  const ports = (title: string, list: readonly { title: string }[]) =>
    [el("h3", "", title), list.length ? el("ul", "", ...list.map((p) => el("li", "", p.title))) : el("p", "dim", "None: every one is wired inside.")];
  const open = button("Open", "Open this pipeline in its own tab", () => vscode.postMessage({ type: "openPipeline", kind }), "main");
  pageView.replaceChildren(el("header", "", el("h2", "", k.title), open, close), el("p", "about", k.description),
    el("article", "", el("p", "", quickWrong[kind] ?? "Drag it onto the paper: it is one block there, with the loose ends of its blocks as ports."), ...ports("Inputs", k.inputs), ...ports("Outputs", k.outputs)));
}

function drawPage(m: Extract<ToPage, { type: "page" }>): void {
  if (m.kind !== pageKind) return;
  const k = blockKind(m.kind);
  const close = button("×", "Close the page (Esc)", () => showPage(undefined), "icon");
  const body = el("article");
  if (!m.text.trim()) body.append(el("p", "dim", "This block has no page yet."));
  else if (m.html === undefined) body.append(el("pre", "", m.text));
  else body.append(cleanHtml(m.html));
  const edit = button(m.text.trim() ? "Edit the Page..." : "Write the Page...", "Its page, a short guide in markdown, in a tab", () => vscode.postMessage({ type: "guide", kind: m.kind }));
  pageView.replaceChildren(el("header", "", el("h2", "", k?.title ?? m.kind), close), el("p", "about", k?.description ?? ""), body, el("footer", "", edit));
}

pageView.addEventListener("click", (e) => {
  const a = (e.target as Element).closest("a");
  if (!a) return;
  e.preventDefault();
  vscode.postMessage({ type: "link", url: a.href });
});

/** Where the tool dragged would go, among those there. */
const quickMark = el("i");
quickMark.className = "mark";
function markQuick(m: PointerEvent | undefined): number | undefined {
  const over = m && document.elementFromPoint(m.clientX, m.clientY)?.closest("#rail");
  rail.classList.toggle("over", !!over);
  quickMark.remove();
  if (!m || !over) return undefined;
  const tools = [...quickList.querySelectorAll<HTMLElement>("[data-kind]")];
  const at = tools.filter((t) => { const r = t.getBoundingClientRect(); return m.clientY > r.top + r.height / 2; }).length;
  if (tools.length) quickList.insertBefore(quickMark, tools[at] ?? null);
  return at;
}

/** A drag of a block from a drawer or from quick access: onto the paper it is added there, onto the toolbar it is kept in quick access. */
function dragKind(e: PointerEvent): void {
  const from = (e.target as Element).closest<HTMLElement>("[data-kind]");
  if (!from || e.button !== 0) return;
  const kind = from.dataset.kind!;
  const start = { x: e.clientX, y: e.clientY };
  let ghost: HTMLElement | undefined;
  paletteDragged = false;
  begin(from, e, {
    move(m) {
      if (!ghost && Math.hypot(m.clientX - start.x, m.clientY - start.y) < 5) return;
      if (!ghost) {
        document.body.append((ghost = el("div", "ghost", blockIcon(kind, 16), el("span", "", blockKind(kind)?.title ?? from.getAttribute("aria-label") ?? ""))));
        rail.classList.add("takes");
      }
      // Over the toolbar it stands beside it: the place it would go to shows, and its name.
      ghost.style.transform = markQuick(m) === undefined ? `translate(${m.clientX}px, ${m.clientY}px) translate(-50%, -50%)` : `translate(${rail.offsetWidth + 8}px, ${m.clientY}px) translateY(-50%)`;
    },
    end(m) {
      ghost?.remove();
      const at = ghost && markQuick(m);
      markQuick(undefined);
      rail.classList.remove("takes");
      paletteDragged = !!ghost;
      if (!ghost || !m) return;
      if (document.elementFromPoint(m.clientX, m.clientY)?.closest("#paper")) {
        if (from.closest("#quick") && quickWrong[kind]) say(quickWrong[kind], m);
        else addBlock(kind, toPaper(view, inPaper(m)));
        paper.focus();
      } else if (at !== undefined) setQuick(putQuick(quick, kind, at));
    },
  });
}
paletteList.addEventListener("pointerdown", dragKind);
quickList.addEventListener("pointerdown", dragKind);
// A click on a tool shows its page, as in a drawer, and a double-click on a pipeline opens it. Only a drag adds one.
const gone = (kind: string) => (blockKind(kind) && !blockKind(kind)!.problem ? undefined : quickWrong[kind]);
quickList.addEventListener("click", (e) => {
  const kind = (e.target as Element).closest<HTMLElement>("[data-kind]")?.dataset.kind;
  if (kind && e.detail < 2 && !paletteDragged) {
    const why = gone(kind);
    if (why) say(why);
    else showPage(kind === pageKind ? undefined : kind);
  }
  paletteDragged = false;
});
quickList.addEventListener("dblclick", (e) => {
  const kind = (e.target as Element).closest<HTMLElement>("[data-kind]")?.dataset.kind;
  if (!kind?.startsWith(PIPELINE_PREFIX) || gone(kind)) return;
  showPage(undefined);
  vscode.postMessage({ type: "openPipeline", kind });
});
paletteList.addEventListener("dblclick", (e) => {
  const k = (e.target as Element).closest<HTMLElement>("[data-kind]");
  if (k) addBlock(k.dataset.kind!);
});
// Enter on a row (a click no pointer made) adds it; a click shows its page, a second one takes it away.
paletteList.addEventListener("click", (e) => {
  const k = (e.target as Element).closest<HTMLElement>("[data-kind]");
  if (!k) return;
  if (e.detail === 0) addBlock(k.dataset.kind!);
  else if (e.detail === 1 && !paletteDragged) showPage(k.dataset.kind === pageKind ? undefined : k.dataset.kind);
  paletteDragged = false;
});

let search: HTMLElement | undefined;
function closeSearch(): void {
  const s = search;
  search = undefined;
  s?.remove();
}

/** A double-click on the paper: a small search there, whose choice lands there. */
function openSearch(at: Point): void {
  closeSearch();
  const box = el("div");
  box.id = "search";
  const input = el("input");
  input.type = "text";
  input.placeholder = "Add a block";
  input.setAttribute("aria-label", "Add a block");
  const list = el("div", "list");
  let current = 0;
  const choose = (kind: string | undefined) => {
    if (!kind) return;
    closeSearch();
    addBlock(kind, toPaper(view, at));
    paper.focus();
  };
  const draw = () => {
    const found = findKinds(input.value);
    current = Math.max(0, Math.min(current, found.length - 1));
    list.replaceChildren(...(found.length ? found.map((k, i) => {
      const b = kindButton(k, i === current ? "kind on" : "kind");
      b.append(el("small", "", groups.find((g) => g.kinds.includes(k.kind))?.name ?? k.group));
      b.addEventListener("click", () => choose(k.kind));
      return b;
    }) : [el("p", "dim", "No block has those words.")]));
    list.children[current]?.scrollIntoView({ block: "nearest" });
  };
  input.addEventListener("input", () => {
    current = 0;
    draw();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      current += e.key === "ArrowDown" ? 1 : -1;
      draw();
    } else if (e.key === "Enter") choose((list.children[current] as HTMLElement | undefined)?.dataset.kind);
    else if (e.key === "Escape") {
      closeSearch();
      paper.focus();
    } else return;
    e.stopPropagation();
  });
  box.append(input, list);
  search = box;
  paper.append(box);
  draw();
  box.style.left = `${Math.max(0, Math.min(at.x, paper.clientWidth - box.offsetWidth - 8))}px`;
  box.style.top = `${Math.max(0, Math.min(at.y, paper.clientHeight - box.offsetHeight - 8))}px`;
  input.focus();
}

// ---- the pointer

/** Starts a drag that keeps the pointer; a load that comes meanwhile waits for its end. */
function begin(on: Element, e: PointerEvent, d: NonNullable<typeof drag>): void {
  finish(undefined);
  drag = d;
  on.setPointerCapture(e.pointerId);
  const stop = new AbortController();
  const done = (last: PointerEvent | undefined) => {
    stop.abort();
    if (drag === d) finish(last);
  };
  on.addEventListener("pointermove", (m) => d.move(m as PointerEvent), { signal: stop.signal });
  on.addEventListener("pointerup", (m) => done(m as PointerEvent), { signal: stop.signal });
  on.addEventListener("pointercancel", () => done(undefined), { signal: stop.signal });
  on.addEventListener("lostpointercapture", () => done(undefined), { signal: stop.signal });
}

/** Ends the drag; with no event it is given up. */
function finish(e: PointerEvent | undefined): void {
  const d = drag;
  if (!d) return;
  drag = undefined;
  d.end(e);
  if (listsWait) {
    listsWait = false;
    drawPalette();
    drawQuick();
  }
  const m = waiting;
  waiting = undefined;
  if (m) load(m);
  else render();
}

paper.addEventListener("pointerdown", (e) => {
  const target = e.target as Element;
  if (target.closest("#search")) return;
  closeSearch();
  if (e.button === 1) {
    e.preventDefault();
    return pan(e);
  }
  if (e.button !== 0 || !pipeline || target.closest("button, .edit")) return;
  e.preventDefault(); // no text selection; the focus is moved here instead, which applies a field left
  paper.focus({ preventScroll: true });
  const port = target.closest<HTMLElement>(".port");
  const block = target.closest<HTMLElement>(".block");
  const wire = target.closest<SVGElement>("[data-wire]");
  const frame = target.closest<HTMLElement>(".model");
  if (port && block) dragWire(e, block.dataset.id!, port);
  else if (frame && models.turns(frame) && !e.shiftKey) turnModel(e, frame);
  else if (block) dragBlocks(e, block.dataset.id!);
  else if (wire) select([], pipeline.wires[Number(wire.dataset.wire)]);
  else if (e.shiftKey) dragBand(e);
  else pan(e, () => select([]));
});

paper.addEventListener("dblclick", (e) => {
  // The presses were kept by the paper (begin), and so is this event: what is under the pointer is asked for.
  const target = document.elementFromPoint(e.clientX, e.clientY);
  if (!pipeline || !target) return;
  const block = target.closest<HTMLElement>(".block") ?? undefined;
  const shown = target.closest<HTMLElement>(".picture, .take");
  clearTimeout(chooseTimer);
  if (shown?.classList.contains("model")) return models.reset();
  if (block && shown) {
    const { take, inside, out } = shown.dataset;
    return vscode.postMessage({ type: "picture", id: block.dataset.id!, ...(take ? { take } : {}), ...(inside ? { inside } : {}), ...(out ? { port: out } : {}) });
  }
  if (target.closest("#search, button, .port, [data-wire], .edit, .choose")) return;
  const kind = block && findBlock(pipeline, block.dataset.id!)?.kind;
  if (kind?.startsWith(PIPELINE_PREFIX)) vscode.postMessage({ type: "openPipeline", kind, id: block!.dataset.id! });
  else if (block) openPanel(block.dataset.id!);
  else openSearch(inPaper(e));
});

/** Turns the model that turns now. */
function turnModel(e: PointerEvent, frame: HTMLElement): void {
  let last = e;
  frame.focus({ preventScroll: true });
  frame.classList.add("held");
  begin(paper, e, {
    move(m) {
      models.turn(m.clientX - last.clientX, m.clientY - last.clientY);
      last = m;
    },
    end: () => frame.classList.remove("held"),
  });
}

/** Drags the paper; a press that goes nowhere is a click. */
function pan(e: PointerEvent, click?: () => void): void {
  const from = view;
  let moved = false;
  paper.classList.add("panning");
  begin(paper, e, {
    move(m) {
      const [dx, dy] = [m.clientX - e.clientX, m.clientY - e.clientY];
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      setView({ ...from, x: from.x + dx, y: from.y + dy });
    },
    end() {
      paper.classList.remove("panning");
      if (!moved) click?.();
    },
  });
}

function dragBand(e: PointerEvent): void {
  const start = inPaper(e);
  const before = [...selected];
  begin(paper, e, {
    move(m) {
      const b = between(start, inPaper(m));
      band.hidden = false;
      Object.assign(band.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
      const [p, q] = [toPaper(view, b), toPaper(view, { x: b.x + b.w, y: b.y + b.h })];
      const area = between(p, q);
      select([...before, ...pipeline!.blocks.filter((x) => touches(boxOf(x), area)).map((x) => x.id)]);
    },
    end() {
      band.hidden = true;
    },
  });
}

/** A click that may be the first of a double-click, which opens the picture: the file is asked for a moment later. */
let chooseTimer: ReturnType<typeof setTimeout> | undefined;
function choose(id: string, target: Element): void {
  const kind = blockKind(findBlock(pipeline!, id)?.kind ?? "");
  const key = kind?.shows ?? kind?.writes;
  if (!key) return;
  clearTimeout(chooseTimer);
  chooseTimer = setTimeout(() => browse(id, key), target.closest(".picture") ? 350 : 0);
}

function dragBlocks(e: PointerEvent, id: string): void {
  const was = selected.has(id);
  const chooser = !e.shiftKey && (e.target as Element).closest(".choose");
  const model = !e.shiftKey && (e.target as Element).closest<HTMLElement>(".model");
  if (e.shiftKey) {
    select(was ? [...selected].filter((x) => x !== id) : [...selected, id]);
    if (was) return;
  } else if (!was) select([id]);
  const moving = pipeline!.blocks.filter((b) => selected.has(b.id));
  const lead = moving.find((b) => b.id === id)!;
  let at: Map<string, Point> | undefined;
  begin(paper, e, {
    move(m) {
      const [dx, dy] = [(m.clientX - e.clientX) / view.zoom, (m.clientY - e.clientY) / view.zoom];
      if (!at && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 4) return;
      // The block held snaps, and the others keep their places beside it.
      const [sx, sy] = [snap(lead.x + dx) - lead.x, snap(lead.y + dy) - lead.y];
      at = new Map(moving.map((b) => [b.id, { x: b.x + sx, y: b.y + sy }]));
      for (const [k, p] of at) Object.assign(drawn.get(k)!.element.style, { left: `${p.x}px`, top: `${p.y}px` });
      drawWires(at);
    },
    end(m) {
      const moves = m && at ? moving.filter((b) => at!.get(b.id)!.x !== b.x || at!.get(b.id)!.y !== b.y).map((b) => ({ id: b.id, ...at!.get(b.id)! })) : [];
      if (moves.length) change([{ op: "move", moves }]);
      else if (at) render();
      else if (was && !e.shiftKey) select([id]); // a click on one of several leaves that one
      if (m && !at && panel.open && !e.shiftKey) {
        // Not at once: a second click of a double-click is still to land where the first did.
        setTimeout(() => {
          const now = pipeline && findBlock(pipeline, id);
          if (now && !drag && panel.open && selected.size === 1 && selected.has(id)) makeRoom(now);
        }, 400);
      }
      if (m && !at && model) models.start(model);
      else if (m && !at && chooser) choose(id, chooser);
    },
  });
}

/** Why a wire between two ends is refused, with the wire it would replace out of the way. */
function refusal(from: End, to: End): string | undefined {
  try {
    applyOps(pipeline!, connectOps(pipeline!, from, to).ops);
    return undefined;
  } catch (err) {
    return (err as Error).message;
  }
}

/** Drags a wire out of a port; from an input that has its one wire, that wire's end is picked up. */
function dragWire(e: PointerEvent, block: string, port: HTMLElement): void {
  let fixed: End = { block, port: port.dataset.port! };
  let side = port.dataset.side as "in" | "out";
  let old: Wire | undefined;
  if (side === "in" && !port.classList.contains("many")) {
    old = pipeline!.wires.find((w) => w.to.block === block && w.to.port === fixed.port && endPoint(w.from, "out"));
    if (old) [fixed, side] = [old.from, "out"];
  }
  const start = endPoint(fixed, side);
  if (!start) return;
  const ends = (other: End): [End, End] => (side === "out" ? [fixed, other] : [other, fixed]);
  let moved = false;
  const why = new Map<HTMLElement, string | undefined>();
  const light = () => {
    for (const row of blocks.querySelectorAll<HTMLElement>(".port")) {
      const other = { block: row.closest<HTMLElement>(".block")!.dataset.id!, port: row.dataset.port! };
      const no = row.dataset.side === side ? (side === "out" ? "A wire goes from an output to an input" : "A wire comes from an output") : refusal(...ends(other));
      why.set(row, no);
      row.classList.add(no ? "unfit" : "fit");
    }
    if (old) wires.querySelector(`[data-wire="${pipeline!.wires.indexOf(old)}"]`)?.classList.add("lifted");
    loose.dataset.type = side === "out" ? outputType(pipeline!, fixed) : port.dataset.type;
  };
  begin(paper, e, {
    move(m) {
      if (!moved && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 4) return;
      if (!moved) light();
      moved = true;
      const p = toPaper(view, inPaper(m));
      loose.setAttribute("d", side === "out" ? wirePath(start, p) : wirePath(p, start));
    },
    end(m) {
      loose.setAttribute("d", "");
      for (const row of why.keys()) row.classList.remove("fit", "unfit");
      wires.querySelector(".lifted")?.classList.remove("lifted");
      if (!m || !moved) return;
      const under = document.elementFromPoint(m.clientX, m.clientY);
      const on = under?.closest<HTMLElement>(".block");
      if (!on) {
        // Let go over the bare paper: a new wire is dropped, one picked up is taken out.
        if (old && under?.closest("#paper")) change([{ op: "disconnect", from: old.from, to: old.to }]);
        return;
      }
      // On a block but beside its ports, the first port it fits takes it.
      const rows = [...on.querySelectorAll<HTMLElement>(".port")];
      const others = rows.filter((r) => r.dataset.side !== side);
      const row = under!.closest<HTMLElement>(".port") ?? others.find((r) => !why.get(r)) ?? others[0];
      if (!row) return say(`${on.querySelector(".title")?.textContent} has no ${side === "out" ? "input" : "output"}`, m);
      const no = why.get(row);
      if (no) return say(no, m);
      const [from, to] = ends({ block: on.dataset.id!, port: row.dataset.port! });
      const { ops, replaces } = connectOps(pipeline!, from, to);
      if (!ops.length) return; // back where it was
      const lift: Op[] = old && !(replaces && sameWire(replaces, old)) ? [{ op: "disconnect", from: old.from, to: old.to }] : [];
      if (change([...lift, ...ops]) && replaces && !old) say("The wire that was there is replaced", m);
    },
  });
}

// ---- the keyboard

const inField = (e: Event) => (e.target as Element).matches?.("input, textarea, select");

/** Arrow keys: the blocks move at once, and the file takes the move when the key is let go. */
let nudge: { x: number; y: number } | undefined;
function endNudge(): void {
  const n = nudge;
  nudge = undefined;
  if (!n || !pipeline) return;
  const moves = pipeline.blocks.filter((b) => selected.has(b.id)).map((b) => ({ id: b.id, x: b.x + n.x, y: b.y + n.y }));
  if ((n.x || n.y) && moves.length) change([{ op: "move", moves }]);
  else render();
}

function removeSelected(): void {
  if (selected.size) change([{ op: "remove", ids: [...selected] }]);
  else if (selectedWire) change([{ op: "disconnect", from: selectedWire.from, to: selectedWire.to }]);
}

function duplicateSelected(): void {
  if (!pipeline || !selected.size) return;
  const { ops, ids } = duplicateOps(pipeline, [...selected], highest);
  if (!change(ops)) return;
  highest = Math.max(highest, highestId(pipeline));
  select(ids);
}

// ---- cut, copy and paste, from VS Code's menu on a right-click or its keys: both reach the page as these events

/** Where a right-click was, and where the pointer is over the paper: what is pasted goes there. */
let menuAt: Point | undefined;
let pointerAt: Point | undefined;
paper.addEventListener("pointermove", (e) => (pointerAt = inPaper(e)));
paper.addEventListener("pointerleave", () => (pointerAt = undefined));
window.addEventListener("pointerdown", () => (menuAt = undefined), true);
window.addEventListener("keydown", () => (menuAt = undefined), true);
window.addEventListener("contextmenu", (e) => {
  const on = e.target as Element;
  if (on.closest("input, textarea, #page")) return; // words, where the menu does its own part
  if (on.closest("#quick [data-kind]")) return; // Remove from Quick Access
  if (!on.closest("#paper")) return e.preventDefault(); // nothing there to cut or paste
  menuAt = inPaper(e);
  const id = on.closest<HTMLElement>(".block")?.dataset.id;
  if (id && !selected.has(id)) select([id]);
  // Read by VS Code after this: Make Pipeline is in the menu while a block is selected.
  paper.dataset.vscodeContext = JSON.stringify({ edgefactoryBlocks: selected.size > 0 });
}, true);

/** Make Pipeline: the blocks selected go to the extension, which asks for a name. */
function makePipeline(): void {
  if (!pipeline || !selected.size) return say("Select the blocks to make a pipeline of first.");
  endNudge();
  flush();
  vscode.postMessage({ type: "makePipeline", clip: clipText(clipOf(pipeline, [...selected]), folder), scope });
}

/** Words are being typed or are selected: the browser's own cut, copy and paste. */
const wordsHere = () => !!document.activeElement?.matches("input, textarea, select") || !!getSelection()?.toString();
// Without these the browser finds nothing to copy, and the menu does nothing.
for (const type of ["beforecut", "beforecopy", "beforepaste"]) document.addEventListener(type, (e) => {
  if (!wordsHere()) e.preventDefault();
});
for (const type of ["cut", "copy"] as const) document.addEventListener(type, (e) => {
  if (wordsHere() || !pipeline) return;
  e.preventDefault();
  if (!selected.size) return say(`Select a block to ${type} first.`);
  endNudge();
  flush();
  e.clipboardData?.setData("text/plain", clipText(clipOf(pipeline, [...selected]), folder));
  if (type === "cut") removeSelected();
});
document.addEventListener("paste", (e) => {
  if (wordsHere() || !pipeline) return;
  e.preventDefault();
  const clip = readClip(e.clipboardData?.getData("text/plain") ?? "", folder);
  if (!clip) return say("There are no blocks in the clipboard.");
  const a = clearArea();
  const at = toPaper(view, menuAt ?? pointerAt ?? { x: a.x + a.w / 2 - (BLOCK_WIDTH / 2) * view.zoom, y: a.y + a.h / 3 });
  const [left, top] = [Math.min(...clip.blocks.map((b) => b.x)), Math.min(...clip.blocks.map((b) => b.y))];
  let by = { x: snap(at.x) - left, y: snap(at.y) - top };
  // A second paste in the same place does not hide the first.
  while (clip.blocks.some((c) => pipeline!.blocks.some((b) => b.x === snap(c.x + by.x) && b.y === snap(c.y + by.y)))) by = { x: by.x + GRID * 2, y: by.y + GRID * 2 };
  const { ops, ids } = pasteOps(pipeline, clip, by, highest);
  if (!ops.length) return say("This EDGEfactory does not know the blocks in the clipboard.");
  if (!change(ops)) return;
  highest = Math.max(highest, highestId(pipeline));
  select(ids);
});

// Before VS Code's own listener, which passes keys on to the editor: what is handled here stops here.
window.addEventListener("keydown", (e) => {
  const key = e.key.toLowerCase();
  const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
  const handled = () => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  // Save, undo and redo go after what is typed or moved and not yet in the file, in order.
  if (ctrl && (key === "z" || key === "y" || (key === "s" && !e.shiftKey))) {
    handled();
    finish(undefined);
    endNudge();
    flush();
    vscode.postMessage({ type: key === "s" ? "save" : key === "y" || e.shiftKey ? "redo" : "undo" });
    return;
  }
  if (e.key === "Escape" && !search) {
    if (drag) finish(undefined);
    else if (models.block !== undefined) {
      models.end();
      paper.focus();
    } else if (document.activeElement?.matches(".edit")) paper.focus();
    else if (!problemList.hidden) problemList.hidden = true;
    else if (pageKind) showPage(undefined);
    else if (panel.open) {
      flush();
      panel.show(undefined);
    } else if (selected.size || selectedWire || !scope.length) select([]);
    else enter(scope.slice(0, -1));
    return handled();
  }
  if (inField(e) || drag || !pipeline) return;
  const frame = document.activeElement?.closest<HTMLElement>(".model");
  if (frame && !ctrl && !e.altKey) {
    const way = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, [number, number]>)[key];
    if (way && models.turns(frame)) {
      models.turn(way[0] * 20 * view.zoom, way[1] * 20 * view.zoom);
      return handled();
    }
    if (key === "enter" || key === " ") {
      select([frame.closest<HTMLElement>(".block")!.dataset.id!]);
      models.start(frame);
      return handled();
    }
  }
  if (e.key === "Delete" || e.key === "Backspace") {
    const tool = document.activeElement?.closest<HTMLElement>("#quick [data-kind]");
    if (tool) {
      setQuick(quick.filter((k) => k !== tool.dataset.kind));
      paper.focus();
      return handled();
    }
    endNudge();
    removeSelected();
    return handled();
  }
  if (ctrl && key === "enter") {
    runBlocks(selected.size ? [...selected] : undefined, e.shiftKey);
    return handled();
  }
  if (ctrl && !e.shiftKey && key === "d") {
    endNudge();
    duplicateSelected();
    return handled();
  }
  if (ctrl && !e.shiftKey && key === "a") {
    select(pipeline.blocks.map((b) => b.id));
    return handled();
  }
  const by = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, [number, number]>)[key];
  if (by && !ctrl && !e.altKey && selected.size && document.activeElement === paper) {
    const step = GRID * (e.shiftKey ? 5 : 1);
    nudge = { x: (nudge?.x ?? 0) + by[0] * step, y: (nudge?.y ?? 0) + by[1] * step };
    const at = new Map(pipeline.blocks.filter((b) => selected.has(b.id)).map((b) => [b.id, { x: b.x + nudge!.x, y: b.y + nudge!.y }]));
    for (const [k, p] of at) Object.assign(drawn.get(k)!.element.style, { left: `${p.x}px`, top: `${p.y}px` });
    drawWires(at);
    return handled();
  }
}, true);
window.addEventListener("keyup", (e) => {
  if (e.key.startsWith("Arrow")) endNudge();
}, true);
window.addEventListener("blur", () => {
  endNudge();
  flush();
});

// ---- the bar, the problems and the note

const zoomText = el("span", "zoom");
const problemButton = button("", "What is wrong in this pipeline", () => (problemList.hidden = !problemList.hidden), "problem-count");
const problemList = el("div");
problemList.id = "problems";
problemList.hidden = true;
const runButton = button("Run All", "Run every block that is not done (Ctrl+Enter runs the blocks selected, Ctrl+Shift+Enter also every block after them)", () => runBlocks());
const stopButton = button("Stop", "Stop every block. A picture being made may still be charged", () => vscode.postMessage({ type: "stop" }));
const resumeButton = button("Resume", "Go on with what the run left undone. What is done stays", () => {
  endNudge();
  flush();
  vscode.postMessage({ type: "resume" });
});
const progressText = el("span", "progress");
/** Each press goes to the next block with an error. */
let errorAt = 0;
const failedBlocks = () => (pipeline?.blocks ?? []).filter((b) => runs[b.id]?.status === "failed");
const errorButton = button("", "Go to the block with the error, and with more, to the next one", () => {
  const all = failedBlocks();
  if (all.length) reveal(all[errorAt++ % all.length].id);
}, "error-count");
const clearButton = button("Clear Errors", "Take the errors off every block. Resume still goes on with the run", () => vscode.postMessage({ type: "clear" }));
/** Says whose results are shown when they are another pipeline's, which has this one as a block. */
const lookFrom = el("b");
const lookBar = el("div", "", el("span", "", "Results from ", lookFrom), button("Show Its Own", "The results this pipeline made itself, when it was run by itself", () => vscode.postMessage({ type: "ownResults" })));
lookBar.id = "look";
lookBar.hidden = true;
function drawLook(from: string | undefined): void {
  lookBar.hidden = !from;
  lookFrom.textContent = from ?? "";
  lookBar.title = from ? `This pipeline is a block in ${from}. What you see and run here is that block's: run there, pick there, kept there.` : "";
}
/** Shows another pipeline of this file: an embedded one, or one around it. */
function enter(to: string[]): void {
  endNudge();
  flush();
  vscode.postMessage({ type: "enter", scope: to });
}
/** The way to the embedded pipeline shown, each pipeline on it a button back to it. */
const wayBar = el("nav");
wayBar.id = "way";
wayBar.hidden = true;
wayBar.setAttribute("aria-label", "Where this pipeline is");
function drawWay(way: { id?: string; name: string }[]): void {
  wayBar.hidden = way.length < 2;
  wayBar.replaceChildren(...way.flatMap((w, i) => {
    if (i === way.length - 1) return [el("b", "", w.name)];
    const back = button(w.name, i === way.length - 2 ? `Back to ${w.name} (Esc)` : `Back to ${w.name}`, () => enter(scope.slice(0, i)));
    return [back, el("span", "", "›")];
  }));
}
const topBars = el("div", "", wayBar, lookBar);
topBars.id = "top";
const topFill = el("i");
const topLine = el("div", "", topFill);
topLine.id = "progress";
topLine.setAttribute("role", "progressbar");
topLine.setAttribute("aria-label", "The pipeline");
const bar = el("div", "", runButton, resumeButton, stopButton, progressText, errorButton, clearButton, button("−", "Zoom out", () => zoomBy(1 / 1.25)), zoomText, button("+", "Zoom in", () => zoomBy(1.25)), button("Fit", "Show every block", fit), problemButton);
bar.id = "bar";

function drawProblems(): void {
  problemButton.hidden = !problems.length;
  problemButton.textContent = problems.length === 1 ? "1 problem" : `${problems.length} problems`;
  if (!problems.length) problemList.hidden = true;
  problemList.replaceChildren(...problems.map((x) => {
    const b = x.block ? findBlock(pipeline!, x.block) : undefined;
    const row = el("div", "problem", el("span", "", b && !x.text.startsWith(titleOf(b)) ? `${titleOf(b)}: ${x.text}` : x.text));
    if (b) row.append(button("Show", "Go to the block", () => reveal(b.id)));
    if (x.wire !== undefined) {
      const w = pipeline!.wires[x.wire];
      row.append(button("Remove the wire", "Take the wire out", () => change([{ op: "disconnect", from: w.from, to: w.to }])));
    }
    return row;
  }));
}

let noteTimer: ReturnType<typeof setTimeout> | undefined;
/** A small note, beside the pointer when there is one. */
function say(text: string, at?: PointerEvent): void {
  note.textContent = text;
  note.hidden = false;
  const x = at?.clientX ?? innerWidth / 2;
  const y = at?.clientY ?? innerHeight - 80;
  note.style.left = `${Math.max(8, Math.min(x + 12, innerWidth - note.offsetWidth - 8))}px`;
  note.style.top = `${Math.max(8, Math.min(y + 12, innerHeight - note.offsetHeight - 8))}px`;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => (note.hidden = true), Math.max(3000, text.length * 50));
}
// The next press takes it away: it may cover what is pressed next.
window.addEventListener("pointerdown", () => (note.hidden = true), true);

// EDGEfx's buttons (media/buttons.css): the short flash on each click.
document.addEventListener("click", (e) => {
  const b = (e.target as Element).closest?.("button");
  if (!b || b.disabled) return;
  b.classList.add("hit");
  setTimeout(() => b.classList.remove("hit"), 100);
});

document.body.append(paper, pageView, palette, rail, panel.element, bar, problemList, topBars, topLine, note, broken);
drawView();
paper.focus();
vscode.postMessage({ type: "ready" });
