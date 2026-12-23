// What the canvas's page and the extension say to each other. The page shows a change at once and sends
// it; the extension writes it into the document and answers with the whole pipeline. `ack` is the last
// change of the page's the answer holds, so the page can leave out an answer older than what it shows.
import { Op } from "./core/ops";
import { Pipeline, View } from "./core/pipeline";

export type ToExtension =
  | { type: "ready" }
  | { type: "ops"; seq: number; ops: Op[] }
  | { type: "undo" | "redo" | "save" | "openText" }
  | { type: "view"; view: View }
  | { type: "browse"; id: string; key: string };

export type ToPage =
  | { type: "load"; ack: number; pipeline?: Pipeline; error?: string; view?: View }
  | { type: "refused"; text: string }
  | { type: "add"; kind: string };
