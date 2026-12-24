// The files a pipeline names, on this PC. No VS Code.
import * as fs from "node:fs";
import * as path from "node:path";
import { Paths } from "./core/pipes";

/** One spelling for each file, as the disk has it, so that a pipeline named twice is one block kind. */
export function canon(file: string): string {
  try {
    return fs.realpathSync.native(file);
  } catch {
    return path.resolve(file);
  }
}

export function pathsOf(file: string): Paths {
  const dir = path.dirname(file);
  return {
    full: (rel) => canon(path.resolve(dir, rel.replace(/[\\/]/g, path.sep))),
    relative: (full) => path.relative(dir, full).split(path.sep).join("/"),
  };
}
