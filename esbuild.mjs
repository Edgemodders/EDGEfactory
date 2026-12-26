// Bundles the extension (CommonJS, VS Code's module loader), what it runs outside its own thread (the picture
// worker, the host of a block's script), its pages (dist/webview) and the MCP server, one file with the MCP SDK
// and zod inside, their notices beside it (dist/mcp). `node esbuild.mjs --watch` rebuilds on change; `--tests` bundles test/*.test.ts for `node --test "dist-test/*.test.cjs"`; `--production`
// (vsce's prepublish) minifies, with no source maps.
import * as esbuild from "esbuild";
import * as fs from "node:fs";
import * as path from "node:path";

const watch = process.argv.includes("--watch");
const tests = process.argv.includes("--tests");
const production = process.argv.includes("--production");

const common = { bundle: true, sourcemap: !production, minify: production, logLevel: "info" };

const extension = {
  ...common,
  platform: "node",
  format: "cjs",
  target: "node20",
  entryPoints: ["src/extension.ts"],
  outfile: "dist/extension.js",
  external: ["vscode"],
};

const testBuild = {
  ...common,
  platform: "node",
  format: "cjs",
  target: "node20",
  entryPoints: fs.readdirSync("test").filter((f) => f.endsWith(".test.ts")).map((f) => `test/${f}`),
  outdir: "dist-test",
  outExtension: { ".js": ".cjs" },
  logLevel: "warning",
};

/** Work on pictures, on a thread of its own (src/run/picture-thread.ts), and what runs a block's script (src/run/script.ts). */
const beside = (outdir) => ({ ...extension, entryPoints: ["src/run/picture-worker.ts", "src/run/script-host.ts"], outfile: undefined, outdir, external: [] });

const server = {
  ...common,
  minify: false,
  platform: "node",
  format: "cjs",
  target: "node20",
  entryPoints: ["src/mcp-server.ts"],
  outfile: "dist/mcp/edgefactory-mcp.cjs",
  define: { __VERSION__: JSON.stringify(JSON.parse(fs.readFileSync("package.json", "utf8")).version) },
  metafile: true,
};

/** The npm packages the server holds, each with its version, license and license text. As EDGEfx's esbuild.mjs (MIT). */
function notices(metafile) {
  const dirs = new Set(Object.keys(metafile.inputs).flatMap((i) => /^(.*?node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)/.exec(i)?.[1] ?? []));
  const parts = [...dirs].sort().map((dir) => {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    const file = fs.readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
    return `${pkg.name} ${pkg.version} (${pkg.license ?? "unknown"})\n\n${file ? fs.readFileSync(path.join(dir, file), "utf8").trim() : `License: ${pkg.license ?? "see the package"}`}`;
  });
  return `Third-party software in EDGEfactory's MCP server, bundled into one file:\n\n${parts.join(`\n\n${"-".repeat(72)}\n\n`)}\n`;
}
async function buildServer() {
  const { metafile } = await esbuild.build(server);
  fs.writeFileSync("dist/mcp/THIRD-PARTY-NOTICES.txt", notices(metafile));
}

/** The pages, the canvas and a block's properties: a script each, run in the browser. */
const page = {
  ...common,
  platform: "browser",
  format: "iife",
  target: "es2022",
  entryPoints: { canvas: "src/webview/canvas.ts", properties: "src/webview/properties.ts" },
  outdir: "dist/webview",
};

if (tests) await Promise.all([testBuild, { ...beside("dist-test"), logLevel: "warning" }, { ...server, outfile: "dist-test/edgefactory-mcp.cjs", logLevel: "warning" }].map((b) => esbuild.build(b)));
else if (watch) await Promise.all([extension, beside("dist"), page].map(async (b) => (await esbuild.context(b)).watch()));
else await Promise.all([...[extension, beside("dist"), page].map((b) => esbuild.build(b)), buildServer()]);
