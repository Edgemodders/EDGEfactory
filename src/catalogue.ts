// The block list in VS Code: reads the blocks folder (src/blocks/files.ts), and reads it again when the person,
// another window or an assistant over MCP changes it. Everything that shows blocks listens here.
import * as vscode from "vscode";
import * as fs from "node:fs";
import { BlockKind, blockKind } from "./core/blocks";
import { Group, Layout, addGroup, groupOf, groupsOf, nameProblem, place, removeGroup, renameGroup, showOnly } from "./core/groups";
import { Behaviour, BlockFiles } from "./blocks/files";

export class Catalogue implements vscode.Disposable {
  readonly files = new BlockFiles();
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changed.event;
  private readonly subs: vscode.Disposable[] = [this.changed];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private was = "";

  constructor() {
    fs.mkdirSync(this.files.folder, { recursive: true });
    this.files.load();
    this.was = this.print();
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(this.files.folder), "**/*.{json,mjs,md}"));
    const soon = () => {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.refresh(), 150);
    };
    this.subs.push(watcher, watcher.onDidChange(soon), watcher.onDidCreate(soon), watcher.onDidDelete(soon));
  }

  dispose(): void {
    clearTimeout(this.timer);
    for (const s of this.subs) s.dispose();
  }

  /** Reads the folder; tells the rest when something in it is new. */
  refresh(): void {
    this.files.load();
    const now = this.print();
    if (now === this.was) return;
    this.was = now;
    this.changed.fire();
  }

  private print(): string {
    return JSON.stringify([this.files.layout, this.files.kinds, this.files.problems, this.files.kinds.map((k) => (k.guide ? this.files.page(k.kind) : ""))]);
  }

  get groups(): Group[] {
    return groupsOf(this.files.layout, this.files.kinds);
  }

  groupOf(kind: BlockKind): string {
    return groupOf(this.files.layout, kind);
  }

  behaviour(kind: string): Behaviour | undefined {
    return this.files.behaviours.get(kind);
  }

  private arrange(change: (l: Layout) => Layout): void {
    this.files.load(); // another window may have changed it
    this.files.setLayout(change(this.files.layout));
    this.refresh();
  }

  put(kinds: readonly string[], group: string): void {
    this.arrange((l) => place(l, kinds.flatMap((k) => blockKind(k) ?? []), group));
  }

  /** New Group...: gives its name, or nothing when the person gives up. */
  async newGroup(): Promise<string | undefined> {
    const name = await this.askName("New Group", "Create a group in the block list, then drag blocks into it");
    if (name) this.arrange((l) => addGroup(l, name));
    return name;
  }

  async rename(group: string): Promise<void> {
    const name = await this.askName("Rename Group", `The new name of "${group}"`, group);
    if (name && name !== group) this.arrange((l) => renameGroup(l, group, name));
  }

  private async askName(title: string, prompt: string, from?: string): Promise<string | undefined> {
    const name = await vscode.window.showInputBox({ title, prompt, value: from, validateInput: (v) => (v.trim() ? nameProblem(this.files.layout, v, from) : undefined) });
    return name?.trim() || undefined;
  }

  /** The group goes, its blocks go back to where they came from: nothing is lost, so nothing is asked. */
  remove(group: string): void {
    this.arrange((l) => removeGroup(l, group));
  }

  hide(group: string): void {
    this.arrange((l) => ({ ...l, hidden: [...l.hidden, group] }));
  }

  /** The groups with a checkmark each; a tick shows or hides one at once. VS Code's own menus cannot hold names made while it runs. */
  showGroups(): void {
    const pick = vscode.window.createQuickPick();
    pick.title = "Groups in the Block List";
    pick.placeholder = "Check the groups to show";
    pick.canSelectMany = true;
    const groups = this.groups;
    pick.items = groups.map((g) => ({ label: g.name, description: g.kinds.length === 1 ? "1 block" : `${g.kinds.length} blocks` }));
    pick.selectedItems = pick.items.filter((_, i) => !groups[i].hidden);
    let shown = pick.selectedItems.map((i) => i.label).join("\n");
    pick.onDidChangeSelection((items) => {
      const next = pick.items.filter((i) => items.includes(i)).map((i) => i.label);
      if (next.join("\n") === shown) return;
      shown = next.join("\n");
      this.arrange((l) => showOnly(l, groups.map((g) => g.name), next));
    });
    pick.onDidAccept(() => pick.hide());
    pick.onDidHide(() => pick.dispose());
    pick.show();
  }

  /** Takes one of the person's own blocks out, into the Recycle Bin. */
  async delete(kind: BlockKind): Promise<void> {
    if (!kind.own) return;
    const yes = "Delete Block";
    const answer = await vscode.window.showWarningMessage(`Delete "${kind.title}"?`, { modal: true, detail: "It goes to the Recycle Bin with its page. Pipelines that use it keep their results, and show it as an unknown block." }, yes);
    if (answer !== yes) return;
    await vscode.workspace.fs.delete(vscode.Uri.joinPath(vscode.Uri.file(this.files.folder), kind.kind), { recursive: true, useTrash: true });
    this.refresh();
  }
}
