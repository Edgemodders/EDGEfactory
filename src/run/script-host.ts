// Runs one script of an own block, in a process of its own (script.ts starts it): reads what it is given from
// job.json in its folder, calls the script's default function, and writes result.json there.
import * as fs from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

const folder = process.argv[2];
void (async () => {
  const job = JSON.parse(fs.readFileSync(path.join(folder, "job.json"), "utf8"));
  let said: object;
  try {
    const script = await import(pathToFileURL(path.join(folder, "run.mjs")).href);
    if (typeof script.default !== "function") throw new Error("The script's default export is not a function");
    said = { results: await script.default({ ...job, folder: path.join(folder, "files") }) };
  } catch (err) {
    const e = err as Error;
    said = { error: e?.message || String(err), stack: e?.stack };
  }
  fs.writeFileSync(path.join(folder, "result.json"), JSON.stringify(said) ?? "{}");
  process.exit(0);
})();
