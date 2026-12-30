// Whether a project changed since it was packed: a stamp of all in it that a pack takes. Read when it is asked for and
// kept until it is looked at again (refresh), as a state is worked out far more often than a project changes.
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";

export class Trees {
  private readonly known = new Map<string, string | undefined>();

  /** `changed`: a stamp that was given is another one now, or one that was asked for is there. */
  constructor(private readonly changed: () => void) {}

  /** As it was last looked at; none while it was not looked at yet. */
  stamp(folder: string): string | undefined {
    if (!this.known.has(folder)) {
      this.known.set(folder, undefined);
      void this.look(folder).then(this.changed);
    }
    return this.known.get(folder);
  }

  async look(folder: string): Promise<string> {
    const hash = crypto.createHash("sha256");
    // source\raw is what the game's files are made from: it is not packed.
    const walk = async (dir: string, top: boolean): Promise<void> => {
      const all = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const e of all.sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const at = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (!top || e.name.toLowerCase() !== "raw") await walk(at, false);
          continue;
        }
        const s = await fs.promises.stat(at).catch(() => undefined);
        hash.update(`${path.relative(folder, at)}|${s?.size}|${s?.mtimeMs}\n`);
      }
    };
    await walk(path.join(folder, "source"), true);
    const stamp = hash.digest("hex").slice(0, 16);
    this.known.set(folder, stamp);
    return stamp;
  }

  /** Looks again at every one that was asked for. */
  async refresh(): Promise<void> {
    const before = [...this.known];
    await Promise.all(before.map(([folder]) => this.look(folder)));
    if (before.some(([folder, stamp]) => this.known.get(folder) !== stamp)) this.changed();
  }
}
