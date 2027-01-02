<p align="center">
  <img src="docs/assets/brand/banner.png" alt="EDGEfactory: the EDGE platform's AI pipeline builder for Cyberpunk 2077. From a concept to a game-ready asset, step by step." width="100%">
</p>

<p align="center">
  <a href="https://edgemodders.github.io/EDGEfactory/"><img src="docs/assets/brand/badges/docs.svg" alt="docs: read the docs"></a>
  <img src="docs/assets/brand/badges/status.svg" alt="status: F4 in progress, F5 built">
  <img src="docs/assets/brand/badges/game.svg" alt="game: Cyberpunk 2077">
  <img src="docs/assets/brand/badges/vscode.svg" alt="runs in: VS Code">
  <a href="LICENSE"><img src="docs/assets/brand/badges/license.svg" alt="license: MIT"></a>
</p>

An AI automation and pipeline builder for Cyberpunk 2077: a concept goes in, a game-ready asset comes out.

- **A canvas of blocks**: text to image, image to views, image to 3D, EDGEfab and EDGEmat steps, the Shadow Box, wired into a graph you build by hand or an assistant builds from your description.
- **One of the EDGE tools**: it works beside them, such as EDGEfab for props and EDGEmat for materials, rather than in place of them.

**[Docs](https://edgemodders.github.io/EDGEfactory/)** &middot; [The canvas](docs/canvas.md) &middot; [Pipelines](docs/pipelines.md) &middot; [Blocks and groups](docs/blocks.md) &middot; [Design](docs/design.md) &middot; [Build plan](docs/build-plan.md) &middot; [Changelog](CHANGELOG.md) &middot; [Tests](docs/testing.md)

> [!NOTE]
> **Status: F4, into the game, is in progress, and F5, agents, is built with its hand tests left (2027-01-01). Nothing is released and there is nothing to install yet.** On the canvas, pipelines are laid out and run: words, pictures from this PC, Text to image, changes to a picture, four views of it and moving pictures for effects through OpenAI or Google Gemini, Pick, a Judge that has a model choose the best, a Yes or No that has one decide which way it goes on, and Upscale. Tripo makes a 3D model from the four views, and a model turns in its block under the mouse. EDGEfab's code makes a prop of it and builds it into a WolvenKit project, REDcode packs projects into one mod, EDGEmat puts a new material on a prop, and the Shadow Box shows it in the running game. EDGEfx makes the effects, changes them and plays them in the running game. An error shows on its block, and the run goes on from there once it is put right. A pipeline can be a block in another, with a file of its own or only in that one. An assistant can lay out and change pipelines on the canvas over MCP, run them, look at the results and pick, and make new blocks; what a run costs and what it writes into a project or the game is asked in VS Code. Three hand tests have steps left to run ([Tests](docs/testing.md)). Next: Game materials once EDGEfab and EDGEmat have their next releases ([Build plan](docs/build-plan.md)). The design, with the phases F1 to F6, is in [docs/design.md](docs/design.md).

## Repo layout

| Folder | What |
|---|---|
| `src/` | The VS Code extension (`edgemodders.edgefactory`): the canvas editor and the side bar; `core/` is the pipeline itself, with no VS Code in it; `run/` runs it and keeps the results; `blocks/` keeps a person's own blocks; `webview/` is the pages; `mcp-server.ts` is the server for assistants |
| `media/` | What the extension's pages share: `buttons.css`, EDGEfx's buttons, taken as they are; `canvas.css`, `properties.css` |
| `test/` | Unit tests, `npm test` |
| `docs/` | The docs site, published at https://edgemodders.github.io/EDGEfactory/ |
| `nexus/` | The Nexus Mods page source and upload settings (no page yet) |
| `tools/` | `smoke/` tries the packaged extension in a VS Code of its own; `brand/` renders the banner, icon and badges; `package-edgekit.mjs` packages the copy for EDGEkit; `release-notes.mjs`, `nexus-zip.mjs` and `nexus-words.mjs` serve the Release workflow; `release/readme-check.mjs` is shared with the other EDGE repos |

## Build

```powershell
npm install
npm run typecheck
npm run build
npm test
```

Press F5 in VS Code to run it. More in [Dev setup](docs/dev-setup.md).

Not affiliated with CD Projekt RED.
