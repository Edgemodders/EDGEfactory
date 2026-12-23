# EDGEfactory on Nexus Mods

The source of EDGEfactory's Nexus Mods page lives here, so updates are edits in the repo, not in Nexus's text box. It follows the other EDGE repos' `nexus/` folders.

| File | What it is |
|---|---|
| `description.bbcode` | The page's description, in Nexus's BBCode. A draft: placeholders in parentheses (STATUS, SCREENSHOT) are filled in before the first release |
| `nexus.json` | The main file's upload settings (`upload`); after the page exists, its number as `"page"`, and after a pull the ids found and the hash of the description last pulled |
| `README.md` | This page: the other fields of the Nexus form, the download file, and how to update |

## The page

**There is no page yet.** The owner makes it on Nexus when a first release is near; then put its number in `nexus.json` as `"page"` and run `npm run nexus:pull`. Until then the Release workflow's **Update Nexus Mods** box stops with a message saying so.

From the first release on, that box uploads each release: the zip as the main file (the first one on a new page, then a new version with the old one archived), the version's changelog, and `description.bbcode`. It stops first if the description was edited on Nexus since the last pull: then `npm run nexus:pull`, merge with `git diff nexus/`, commit, and run it again.

## The Nexus form

| Field | Value |
|---|---|
| Mod name | EDGEfactory |
| Version | EDGEfactory's version, from `package.json`; the release sets it |
| Category | Modders Resources and Tutorials, or Utilities, as the other EDGE tools (check the list for Cyberpunk 2077 when creating the page) |
| Brief overview | To write with the first release (255 characters at most) |
| Author | Edgemodders |
| Language | English |
| Primary image | `docs/assets/brand/nexus.png` (the social layout with room for the EDGEmodders header the owner adds by hand), or `social.png` |
| Requirements | Off-site: VS Code 1.90 or later (or VSCodium, or EDGEkit). REDnode, once the extension needs it |
| Permissions | MIT: open source, free to modify and redistribute with the license notice |
| Tags | To choose with the first release |

Tags cannot be set through Nexus's v3 API (only read): set them by hand on the page. Never list the owner's own account in the credits.

## The download

One main file: `EDGEfactory-<version>-nexus.zip` (`tools/nexus-zip.mjs`), with:

| File | What it is |
|---|---|
| `edgefactory-<version>.vsix` | The extension, the same file the Marketplace and Open VSX have |
| `README.txt` | How to install it: Install from VSIX in VS Code, or `code --install-extension` |
| `LICENSE.txt` | EDGEfactory's license |

**Mod Manager Download is off** for this file (`"modManager": false`): it is a VS Code extension, and Vortex would deploy it into the game folder, where it does nothing.

## Commands

| Command | Does |
|---|---|
| `npm run nexus:status` | The page's version, its files and whether the description matches |
| `npm run nexus:pull` | The live description into `description.bbcode`, the ids into `nexus.json`. Then `git diff nexus/` and merge |
| `node ../EDGErepo/tools/nexus/nexus.mjs check --version <v>` | What a release would do, and whether it may |
| `node tools/check-bbcode.mjs nexus/description.bbcode` | Checks the BBCode's tags before a push |

The Nexus tool is shared, in [EDGErepo](https://github.com/Edgemodders/EDGErepo). These commands need it checked out beside this repo (`../EDGErepo`). The release workflow clones it at the tag `v1`. Change it there.

## BBCode used

Nexus's BBCode has no tables or Markdown, so the page uses only: `[b]`, `[i]`, `[size=2..5]`, `[color=#hex]`, `[center]`, `[quote]`, `[line]`, `[list]` with `[*]`, `[url=...]` and `[img]`. Square brackets that are not tags confuse the checker, so placeholders use parentheses. The banner is linked from this repo's `main` branch on GitHub, so it must stay at its path. The colours are the house palette: yellow `#fcee0a` for headings, cyan `#19f3ff` for highlights.
