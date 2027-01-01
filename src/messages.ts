// What the canvas's page and the extension say to each other. The page shows a change at once and sends
// it; the extension writes it into the document and answers with the whole pipeline. `ack` is the last
// change of the page's the answer holds, so the page can leave out an answer older than what it shows.
import { BlockKind } from "./core/blocks";
import { Shared } from "./core/embedded";
import { Look } from "./core/effects";
import { Op } from "./core/ops";
import { Pipeline, View } from "./core/pipeline";
import { Progress, Status, Way } from "./core/state";
import { PortType } from "./core/types";

/** A 3D model a block has. Its file is asked for when it is to be drawn. */
export interface ModelView {
  /** The file as it is now: another when it changes. */
  key: string;
  /** Too large to be read before it is asked for. */
  large?: true;
}

export interface TakeView {
  /** For a Pick or a Judge among several blocks, with the block's: `b2/t1`. */
  id: string;
  /** For the same: the block it is from, when that is on this canvas. */
  from?: string;
  /** Its picture. */
  url?: string;
  /** What the picture is: four views (core/views.ts) or an effect's frames (core/sheet.ts) are shown as that. */
  type?: PortType;
  /** How an effect's picture plays. */
  look?: Look;
  /** The model it is; `url` is a picture of it then. */
  model?: ModelView;
  /** Its words, or its file's name, when it is no picture. */
  text?: string;
  /** For what is made of a model, under it: its size, or where it went. */
  brief?: string;
  /** It is a packed mod, whose folder can be opened. */
  mod?: boolean;
  /** How it was made, a line each. */
  about: string[];
}

/** What a block shows of its runs. */
export interface BlockView {
  status: Status;
  takes: TakeView[];
  /** The one that goes on. */
  take?: string;
  /** A Judge's: its takes are numbered, and what was chosen, and why, in words. */
  verdict?: string;
  /** A Yes or No's: the person may answer it, and the answer it has. Its takes are what it is asked about. */
  asks?: { answer?: Way };
  failure?: string;
  /** What the person may not do with the result, by its service's terms. */
  terms?: string;
  /** A run stopped before it or on it: Resume goes on from here. */
  halted?: boolean;
  /** Why it has nothing and cannot run. */
  missing?: string;
  /** What a waiting one waits for, what skipped one, or how far one is that runs, in words. */
  waits?: string;
  /** When it started, for one that runs. */
  since?: number;
  /** What it played plays in the game now. */
  playing?: boolean;
  /** The picture of a block that was given one, or its model. */
  url?: string;
  model?: ModelView;
  /** A pipeline block's: what comes out of it, by its ports, and the Picks, Judges and Yes or Nos in it that have something to choose from; `inner` is the one as it runs. */
  results?: { port: string; title: string; url?: string; type?: PortType; look?: Look; model?: ModelView; text?: string }[];
  picks?: { inner: string; title: string; takes: TakeView[]; take?: string; verdict?: string; asks?: { answer?: Way }; waits: boolean }[];
}

/** The canvas's drawer of blocks: whether it is out, and the groups closed in it. Kept on this PC, for every canvas. */
export interface Drawer {
  open: boolean;
  closed: string[];
  /** Which drawer is out: the blocks, or the pipelines that can be blocks. */
  shows?: "blocks" | "pipelines";
  /** The pipelines drawer's groups closed. */
  closedPipelines?: string[];
}

/** A list of the drawer: its groups, each with the kinds in it, in order. */
export type Groups = { name: string; kinds: string[] }[];

export type ToExtension =
  | { type: "ready" }
  /** `scope`: the embedded pipeline they are for, by the blocks on the way to it; none for the pipeline itself. */
  | { type: "ops"; seq: number; ops: Op[]; scope: string[] }
  | { type: "undo" | "redo" | "save" | "openText" }
  | { type: "browse"; id: string; key: string }
  /** Runs blocks again, or with none named, every block that is not done. `onward`: with every block after them. */
  | { type: "run"; ids?: string[]; onward?: boolean }
  | { type: "stop"; id?: string }
  /** Stops what plays in the game. */
  | { type: "stopEffect" }
  /** Goes on with what a run left undone, from a block on or all of it. */
  | { type: "resume"; id?: string }
  /** Takes a block's error away, or every one. */
  | { type: "clear"; id?: string }
  /** The take that goes on from a block; for a Yes or No, `yes` or `no`. */
  | { type: "choose"; id: string; take: string; inside?: string }
  /** Opens a block kind's page. */
  | { type: "guide"; kind: string }
  /** A block kind's page, drawn, to read beside the drawer; and a link in it. */
  | { type: "page"; kind: string }
  | { type: "link"; url: string }
  /** A pipeline block's pipeline: an embedded one in this tab, another in its own; with the block, showing what it made there. */
  | { type: "openPipeline"; kind: string; id?: string }
  /** Goes to an embedded pipeline, or back to one around it. */
  | { type: "enter"; scope: string[] }
  /** The pipeline's own results again. */
  | { type: "ownResults" }
  /** The blocks selected, as the clipboard has them, to make a pipeline of. */
  | { type: "makePipeline"; clip: string; scope: string[] }
  | { type: "drawer"; drawer: Drawer }
  /** The quick access tools, in order. */
  | { type: "quick"; kinds: string[] }
  /** Opens a block's picture in a tab. */
  | { type: "picture"; id: string; take?: string; port?: string; inside?: string }
  /** Shows the mod a block packed in the file manager. */
  | { type: "openMod"; id: string }
  /** The file of the model a block shows, or that comes out of a pipeline block's port. */
  | { type: "model"; key: string; id: string; port?: string }
  /** A model as its block shows it, or why there is no picture of it. */
  | { type: "still"; key: string; url?: string; error?: string };

export type ToPage =
  /** `way`: the pipeline shown is an embedded one; each pipeline from the file's own to it, with the block it is in, and its ports wired `outside`. `state`: with another one shown than before, what its blocks show. */
  | { type: "load"; ack: number; pipeline?: Pipeline; error?: string; highest?: number; folder?: string; way?: { id?: string; name: string }[]; outside?: Shared[]; state?: Extract<ToPage, { type: "state" }> }
  /** `from`: the pipeline whose run is shown, when it is not this one's own. */
  | { type: "state"; progress?: Progress; blocks: Record<string, BlockView>; from?: string }
  /** Goes to a block, such as one with an error. */
  | { type: "reveal"; id: string }
  /** An assistant changed the pipeline: blocks it added are brought into view. */
  | { type: "changed"; ids: string[] }
  /** Every block kind there is, and the groups to list them in. With no groups of pipelines, they are still being looked for. */
  | { type: "catalogue"; kinds: readonly BlockKind[]; groups: Groups; pipes: { kinds: readonly BlockKind[]; groups?: Groups; /** Those that cannot be on this canvas: itself, and any that holds it. */ barred?: string[] } }
  | { type: "drawer"; drawer: Drawer }
  /** The quick access tools, for every canvas on this PC; and why one cannot be used on this canvas. */
  | { type: "quick"; kinds: string[]; wrong: Record<string, string> }
  /** Remove from Quick Access was chosen on one. */
  | { type: "unquick"; kind: string }
  /** The page asked for; with no html, the editor cannot draw markdown. */
  | { type: "page"; kind: string; text: string; html?: string }
  | { type: "refused"; text: string }
  /** The file asked for, or why it cannot be had. */
  | { type: "model"; key: string; bytes?: ArrayBuffer; error?: string }
  /** Asks for a picture of a model shown in a block, for an assistant. */
  | { type: "still"; key: string }
  | { type: "add"; kind: string }
  /** Make Pipeline was chosen: the page answers with the blocks selected. */
  | { type: "makePipeline" };

/** A block's properties, in a tab or in the side bar's view (src/properties.ts). Each change names the block it is for. */
export type FromProperties =
  | { type: "ready" }
  /** The side bar's view: the block's page, in its tab. */
  | { type: "tab" }
  | { type: "about"; kind: string; title: string; description: string; inline?: boolean }
  | { type: "group"; kind: string; group: string }
  | { type: "page"; kind: string; text: string }
  /** One of EDGEfactory's blocks: its own name and description again. */
  | { type: "reset"; kind: string };

export type ToProperties =
  /** No block is chosen. */
  | { type: "none" }
  | { type: "block"; kind: string; title: string; description: string; group: string; groups: string[]; page: string; own: boolean; changed: boolean; inline?: boolean; inlineWords?: string }
  /** The page drawn; with no html, the editor cannot draw markdown. */
  | { type: "preview"; of: string; html?: string }
  | { type: "saved"; error?: string };
