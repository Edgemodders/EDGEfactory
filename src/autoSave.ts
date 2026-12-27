// A pipeline saves itself a moment after each change, as long as a canvas shows it. It is the document's own save:
// undo goes on past it, and an error, such as a file changed on disk meanwhile, is VS Code's own to show.
import * as vscode from "vscode";
import { parsePipeline } from "./core/pipeline";

/** After the last change, in ms; and the longest one waits while more keep coming. */
const PAUSE = 1000;
const LONGEST = 10_000;

export class AutoSave implements vscode.Disposable {
  private readonly subs: vscode.Disposable[];
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** When the oldest change not saved yet was made. */
  private since: number | undefined;
  /** VS Code could not save it, and said why: not tried again until the person has saved it. */
  private failed = false;

  /** `queue` runs work after the changes under way. */
  constructor(private readonly document: vscode.TextDocument, private readonly queue: (work: () => Promise<void>) => void) {
    this.subs = [
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document === document && (e.contentChanges.length || document.isDirty)) this.soon();
      }),
      vscode.workspace.onDidSaveTextDocument((d) => {
        if (d !== document) return;
        this.failed = false;
        this.rest();
      }),
    ];
    if (document.isDirty) this.soon(); // brought back by VS Code with changes not saved
  }

  dispose(): void {
    this.rest();
    for (const s of this.subs) s.dispose();
  }

  private rest(): void {
    clearTimeout(this.timer);
    this.timer = this.since = undefined;
  }

  private soon(): void {
    clearTimeout(this.timer);
    const now = Date.now();
    this.since ??= now;
    this.timer = setTimeout(() => {
      this.rest();
      this.queue(() => this.save());
    }, Math.max(0, Math.min(PAUSE, this.since + LONGEST - now)));
  }

  private async save(): Promise<void> {
    const { document } = this;
    if (this.failed || !document.isDirty || document.isUntitled || document.isClosed) return;
    if (!vscode.workspace.getConfiguration("edgefactory").get("autoSave", true)) return;
    if (parsePipeline(document.getText(), "").error) return; // half typed, in the text editor
    if (!(await document.save()) && document.isDirty) this.failed = true;
  }
}
