<p align="center">
  <img src="docs/assets/brand/banner.png" alt="EDGEfactory: the EDGE platform's AI pipeline builder for Cyberpunk 2077. From a concept to a game-ready asset, step by step." width="100%">
</p>

<p align="center">
  <a href="https://edgemodders.github.io/EDGEfactory/"><img src="docs/assets/brand/badges/docs.svg" alt="docs: read the docs"></a>
  <img src="docs/assets/brand/badges/status.svg" alt="status: S0 repo set up">
  <img src="docs/assets/brand/badges/game.svg" alt="game: Cyberpunk 2077">
  <img src="docs/assets/brand/badges/vscode.svg" alt="runs in: VS Code">
  <a href="LICENSE"><img src="docs/assets/brand/badges/license.svg" alt="license: MIT"></a>
</p>

An AI automation and pipeline builder for Cyberpunk 2077: a concept goes in, a game-ready asset comes out.

- **A canvas of blocks**: text to image, image to views, image to 3D, EDGEfab and EDGEmat steps, the Shadow Box, wired into a graph you build by hand or an assistant builds from your description.
- **One of the EDGE tools**: it works beside them, such as EDGEfab for props and EDGEmat for materials, rather than in place of them.

**[Docs](https://edgemodders.github.io/EDGEfactory/)** &middot; [Design](docs/design.md) &middot; [Build plan](docs/build-plan.md) &middot; [Changelog](CHANGELOG.md) &middot; [Tests](docs/testing.md)

> [!NOTE]
> **Status: S0, the repo set up on 2026-12-23. Nothing is released and there is nothing to install yet.** The design is in [docs/design.md](docs/design.md) (draft 1, agreed with the owner): a canvas of blocks and the phases F1 to F6. F1, the canvas, is next ([build plan](docs/build-plan.md)).

## Repo layout

| Folder | What |
|---|---|
| `src/` | The VS Code extension (`edgemodders.edgefactory`). At S0: the side bar view and a link to the docs |
| `media/` | What the extension's pages share: `buttons.css`, EDGEfx's buttons, taken as they are |
| `test/` | Unit tests, `npm test` |
| `docs/` | The docs site, published at https://edgemodders.github.io/EDGEfactory/ |
| `nexus/` | The Nexus Mods page source and upload settings (no page yet) |
| `tools/` | `brand/` renders the banner, icon and badges; `release-notes.mjs`, `nexus-zip.mjs` and `nexus-words.mjs` serve the Release workflow; `release/readme-check.mjs` is shared with the other EDGE repos |

## Build

```powershell
npm install
npm run typecheck
npm run build
npm test
```

Press F5 in VS Code to run it. More in [Dev setup](docs/dev-setup.md).

Not affiliated with CD Projekt RED.
