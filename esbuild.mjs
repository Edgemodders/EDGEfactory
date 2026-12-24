// Bundles the extension (CommonJS, VS Code's module loader), its resize worker and the canvas's page (dist/webview). `node esbuild.mjs --watch` rebuilds on
// change; `--tests` bundles test/*.test.ts for `node --test "dist-test/*.test.cjs"`; `--production`
// (vsce's prepublish) minifies, with no source maps.
import * as esbuild from "esbuild";
import * as fs from "node:fs";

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

/** Upscale's work, on a thread of its own (src/run/local.ts). */
const worker = { ...extension, entryPoints: ["src/run/resize-worker.ts"], outfile: "dist/resize-worker.js", external: [] };

/** The canvas's page: one script, run in the browser. */
const page = {
  ...common,
  platform: "browser",
  format: "iife",
  target: "es2022",
  entryPoints: { canvas: "src/webview/canvas.ts" },
  outdir: "dist/webview",
};

if (tests) await Promise.all([testBuild, { ...worker, outfile: "dist-test/resize-worker.js", logLevel: "warning" }].map((b) => esbuild.build(b)));
else if (watch) await Promise.all([extension, worker, page].map(async (b) => (await esbuild.context(b)).watch()));
else await Promise.all([extension, worker, page].map((b) => esbuild.build(b)));
