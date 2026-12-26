// The Filter of a side bar view (core/filter.ts): its box, the line above the rows, and the rows folded by hand.
import * as vscode from "vscode";
import { Filter, Folds } from "./core/filter";

export class ViewFilter<T> {
  readonly filter: Filter;
  private readonly folds = new Folds();
  /** VS Code keeps a row open or folded by its id, so rows to be drawn another way come with new ones. */
  private turn = 0;
  private view: vscode.TreeView<T> | undefined;
  private readonly kept: string;

  constructor(private readonly context: vscode.ExtensionContext, private readonly id: string, private readonly title: string, private readonly draw: () => void) {
    this.kept = `edgefactory.filter.${id}`;
    this.filter = new Filter(context.workspaceState.get(this.kept, ""));
    this.apply();
  }

  /** `group` names the row that was folded or opened; none for one that is no group. */
  follow(view: vscode.TreeView<T>, group: (row: T) => string | undefined): vscode.Disposable {
    this.view = view;
    const note = (open: boolean) => (e: vscode.TreeViewExpansionEvent<T>) => {
      const name = group(e.element);
      if (name !== undefined) this.folds.note(name, open);
    };
    return vscode.Disposable.from(view.onDidExpandElement(note(true)), view.onDidCollapseElement(note(false)));
  }

  set(text: string): void {
    this.filter.set(text);
    void this.context.workspaceState.update(this.kept, this.filter.text || undefined);
    this.apply();
    this.turn++;
    this.draw();
  }

  private apply(): void {
    this.folds.narrow(this.filter.on);
    void vscode.commands.executeCommand("setContext", `edgefactory.filtering.${this.id}`, this.filter.on);
  }

  async ask(): Promise<void> {
    const text = await vscode.window.showInputBox({
      title: `Filter ${this.title}`, value: this.filter.text,
      prompt: "Keeps the rows with every word you type in their name or group. It stays until you clear it.",
    });
    if (text !== undefined) this.set(text);
  }

  /** Expand All and Collapse All. */
  foldAll(groups: readonly string[], open: boolean): void {
    for (const g of groups) this.folds.note(g, open);
    this.turn++;
    this.draw();
  }

  /** Opens a group that is folded, for something new in it. */
  open(group: string): void {
    if (!this.folds.isOpen(group)) this.foldAll([group], true);
  }

  /** A group's row, open or folded as it should be. */
  group(name: string): vscode.TreeItem {
    const item = new vscode.TreeItem(name, this.folds.isOpen(name) ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed);
    item.id = `group:${this.turn}:${name}`;
    return item;
  }

  /** Says above the rows what the filter does, and what else there is to say. */
  tell(shown: number, of: number, what: string, also?: string): void {
    if (!this.view) return;
    this.view.description = this.filter.on ? "filter" : undefined;
    this.view.message = [this.filter.line(shown, of, what), also].filter(Boolean).join(" · ") || undefined;
  }
}
