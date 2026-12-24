// What the canvas's page and the extension say to each other. The page shows a change at once and sends
// it; the extension writes it into the document and answers with the whole pipeline. `ack` is the last
// change of the page's the answer holds, so the page can leave out an answer older than what it shows.
import { Op } from "./core/ops";
import { Pipeline, View } from "./core/pipeline";
import { Status } from "./core/state";

export interface TakeView {
  id: string;
  /** Its picture. */
  url?: string;
  /** How it was made, a line each. */
  about: string[];
}

/** What a block shows of its runs. */
export interface BlockView {
  status: Status;
  takes: TakeView[];
  /** The one that goes on. */
  take?: string;
  failure?: string;
  /** Why it has nothing and cannot run. */
  missing?: string;
  /** When it started, for one that runs. */
  since?: number;
  /** The picture of a block that was given one. */
  url?: string;
}

export type ToExtension =
  | { type: "ready" }
  | { type: "ops"; seq: number; ops: Op[] }
  | { type: "undo" | "redo" | "save" | "openText" }
  | { type: "view"; view: View }
  | { type: "browse"; id: string; key: string }
  /** Runs blocks again, or with none named, every block that is not done. */
  | { type: "run"; ids?: string[] }
  | { type: "stop"; id?: string }
  /** The take that goes on from a block. */
  | { type: "choose"; id: string; take: string }
  /** Opens a block's picture in a tab. */
  | { type: "picture"; id: string; take?: string };

export type ToPage =
  | { type: "load"; ack: number; pipeline?: Pipeline; error?: string; view?: View; highest?: number }
  | { type: "state"; busy: boolean; blocks: Record<string, BlockView> }
  | { type: "refused"; text: string }
  | { type: "add"; kind: string };
