// Packages EDGEfactory for EDGEkit: the same .vsix, with a book in the side bar's own header that opens the docs.
//   node tools/package-edgekit.mjs [more arguments for vsce package, such as --out <file>]   (npm run package:edgekit)
// That header's menu, viewContainer/title, is a proposed one that only EDGEkit offers. In the source, VS Code shows an
// error for it at every F5 and logs one for an installed copy, so the entry is not in package.json: it is written there
// for the packaging alone, and the file is put back byte for byte, also when vsce fails. If this is killed midway,
// package.json may stay changed: look at git status before a commit.
// This copy goes to Open VSX, where EDGEkit gets its extensions. The Marketplace, GitHub and Nexus get the plain one.
// From REDcode's tools/package-extension.mjs.
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

const COMMAND = "edgefactory.openDocs";
const repo = path.resolve(import.meta.dirname, "..");
const manifest = path.join(repo, "package.json");
const source = fs.readFileSync(manifest);

let args = process.argv.slice(2);
if (!args.includes("--out")) args = [...args, "--out", path.join(repo, "dist", "open-vsx") + path.sep];
fs.mkdirSync(path.dirname(path.resolve(repo, `${args[args.indexOf("--out") + 1]}x`)), { recursive: true });

let status = 1;
try {
  const pkg = JSON.parse(source.toString("utf8"));
  const c = pkg.contributes;
  if (!c.commands.some((x) => x.command === COMMAND)) throw new Error(`There is no command ${COMMAND}`);
  const container = c.viewsContainers.activitybar[0].id;
  c.menus = { "viewContainer/title": [{ command: COMMAND, when: `viewContainer == workbench.view.extension.${container}`, group: "navigation" }], ...c.menus };
  fs.writeFileSync(manifest, `${JSON.stringify(pkg, null, 2)}\n`);
  const vsce = path.join(repo, "node_modules", "@vscode", "vsce", "vsce");
  status = spawnSync(process.execPath, [vsce, "package", "--no-dependencies", "--readme-path", "README.marketplace.md", ...args], { cwd: repo, stdio: "inherit" }).status ?? 1;
} finally {
  fs.writeFileSync(manifest, source);
}
process.exit(status);
