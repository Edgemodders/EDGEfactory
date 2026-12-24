# EDGEfactory: notes for Claude sessions

EDGEfactory is an AI automation and pipeline builder for Cyberpunk 2077 (PC): pipelines of steps that turn a concept into a game-ready asset. The repo holds a VS Code extension (`edgemodders.edgefactory`, `src/`). Read [docs/design.md](docs/design.md) before any feature work: draft 1 has the owner's description (a canvas of blocks from concept to game asset), the blocks, the runner, the agent's tools, the pipeline file and the phases.

## Start here (a new session)

This repo has **its own session** (the owner's word, 2026-12-23). REDnode's session set it up and wrote the design with the owner, then handed it over so it can stay on REDnode and REDagent. Nothing here needs that session's memory: the repo holds it all.

1. Read this file, then [docs/design.md](docs/design.md) (what EDGEfactory is: agreed), then [docs/build-plan.md](docs/build-plan.md) (how F1 is built, and which files in the sibling repos to copy patterns from).
2. Read open `request` issues on GitHub (`gh issue list --label request`), and EDGEfactory's entry in EDGEweb's `docs/assets/dashboard/status.js` (code FT).
3. Go on from "Current status and next step" below. Each phase is built as the build plan says, in small commits to `main`, and stops at its end for the owner's hand test: write it in docs/testing.md, put it on your Current Tests page (below), set it on the dashboard, and tell the owner.
4. Ask the owner before anything outside this repo: a deploy, a release, a `request` issue in another repo, a change to a sibling repo's files. Other repos' sessions own their repos; a need from one goes to it as a `request` issue.

Your **Current Tests page** (EDGEweb's `CLAUDE.md`, "Current Tests pages"): a private claude.ai artifact titled "Current Tests: EDGEfactory" that holds only the hand tests ready for the owner now, each with its steps (Do / Should see; a look step says "Look:" with one yes or no question). It is https://claude.ai/artifact/Vrjz44hwKdtsrQC4EuqWLJ (made 2026-12-23, also the dashboard entry's `currentTests`): keep it current in the same turn a test is added, passes or fails.

## About the repo

It is one of the Edgemodders repos, checked out side by side in `E:\Modding\Cyberpunk 2077\`. REDnode's `CLAUDE.md` and `docs/dev-setup.md` (`../REDnode`) set the shared conventions. The closest siblings: EDGEfab (`../EDGEfab`: props and the asset; it already chains other tools for one asset, and how EDGEfactory relates to it is the design's first question), EDGEmat (`../EDGEmat`: materials), EDGEfx (`../EDGEfx`: effects, and the single-extension layout this repo follows), REDcode (`../REDcode`: projects and the game's files in VS Code), REDbridge (`../REDbridge`: reads and writes game files), REDnode (`../REDnode`: the running game).

## Current status and next step

- **Asked for by the owner on 2026-12-23:** the repo cloned and set up with the scaffolding every EDGE extension gets, brand images included. The repo's description, the owner's: "an AI automation and pipeline builder for producing game ready assets from concepts".
- **S0 done (2026-12-23), EDGEfactory 0.0.1, not released:** the extension skeleton (the side bar's empty Pipelines view and **Open the Docs**), 3 unit tests, the Check, Release, Docs site and Verify publish tokens workflows, the brand (`tools/brand/`: a pipeline, concept to model to material to the asset), the Nexus page source (`nexus/`, no page yet), the docs site and the design (draft 0). Taken from EDGEspace's S0 (itself from EDGEmap's), checked file by file against EDGEfx, REDcode and EDGEmat on the owner's word, with the newer shared parts: REDsave's release workflow (the paid-service step, as REDcode's and EDGEmat's), `tools/nexus-words.mjs`, EDGEfx's `tools/release-notes.mjs` (the Nexus summary block, which EDGErepo's `v1` tool requires) and `media/buttons.css`.
- **The owner's description, 2026-12-23** (written up as the design's draft 1): a canvas like graph paper where a pipeline graph is built by hand or by an agent over MCP, an artistic process from concept to concept art to a finished game asset. Blocks are local tasks, remote AI APIs (text to image, image to views, image to 3D such as Tripo) or EDGE tools (EDGEfab's material analysis calling EDGEmat); a block's result shows inside it, its settings slide out, steps run in parallel or wait; the end is a game object in EDGEfab's Shadow Box. EDGEfactory calls the other tools and does not replace them (the owner's answer to draft 0's first question).
- **Agreed with the owner on 2026-12-23:** draft 1 and its phases F1 to F6, F1 first; EDGEfactory handed to a session of its own (Start here, above).
- **F1 Canvas done (2026-12-23), EDGEfactory 0.1.2, not released, the owner's hand test passed** (docs/testing.md, with the owner's observations as they come): the core in `src/core/` (`types.ts`, `settings.ts`, `blocks.ts` the catalogue, `pipeline.ts` the file and its checks, `ops.ts` every change as data), the editor (`src/editor.ts`), the page (`src/webview/`), the side bar (`src/views.ts`), 20 unit tests and `npm run smoke`. What differs from the plan: docs/build-plan.md, "As built".
- **F2 Running built (2026-12-23), EDGEfactory 0.2.0, not released, the owner's hand test not run** (docs/testing.md, "F2 Running"; docs/build-plan.md, "F2, as built"): `src/core/state.ts`, `src/run/`, `src/running.ts`, `src/keys.ts`. Text, Image file, Model file, Project, Text to image (OpenAI), Pick and Upscale (on this PC) work. The EDGE look on the blocks (cut corners, a yellow title bar when selected) is the owner's idea of the same day, to try. No real call to OpenAI has been made from this repo yet: the hand test makes the first. A session's own tests use the stand-in.
- **Next:** the owner's hand test of F2, then Google Gemini for Text to image, then F3's plan, agreed with the owner in chat first.
- **Open on GitHub, for the owner:** the repo's social preview (upload `docs/assets/brand/social.png` in Settings > General); whether the organisation secrets `VSCE_PAT`, `OVSX_PAT` and `NEXUS_KEY` reach this repo (a session cannot list them: run **Verify publish tokens**); the docs site's source (Settings > Pages > Source: GitHub Actions); the Nexus page when a first release is near.

## Safety

- **Never commit game files** or data taken from them: archives, meshes, textures, entity files, JSON exported from the game, names read through REDbridge. `.gitignore` covers the common cases. A tool may read the game's files on the player's own PC; the repo holds only our own code and data.
- **Never commit keys or what a paid service made with a key's account** unless its terms allow it. Keys live in the platform's shared key store (REDnode's docs/keys.md), never in the repo or in settings files.
- A deploy into the game folder needs the owner's OK; never copy over files EDGEdeck deployed (they are hardlinks into its library).

## Conventions

The same as REDnode's:

- **Writing files on this PC:** follow the section of that name in REDnode's `CLAUDE.md` (Windows, Git Bash, PowerShell 5.1): Write and Edit for file content, never a heredoc, `node -e`, `python -c` or `sed`; read the diff after a scripted change; files are LF (`.gitattributes`).
- **Commits:** commit straight to `main` and push, in small logical commits. Agree the plan in chat first. Use a PR only for large or risky changes, and ask before opening one. End commit messages with the attribution line the session's instructions give.
- **Git identity:** set per repo to `CyberbuildsAI` with the GitHub no-reply email (docs/dev-setup.md). The global identity on the dev PC is another one: never change it.
- **Versions:** the extension has one version, in `package.json`. Raise it with each hand test build, and refer to it as "EDGEfactory <version>".
- **Release gate (the owner's rule):** no release (the Release workflow with Make a release, a Marketplace, Open VSX or Nexus upload) until every hand test of the changes since the last release has passed (docs/testing.md). Check this and say what is still open before a release run, even when asked to release.
- **Releases:** start a release run (`gh workflow run release.yml -f release=true`, with `-f nexus=true` for Nexus) only when the owner asks in chat. The workflow is described at the top of `.github/workflows/release.yml`; it stops before building on a missing CHANGELOG section or Nexus summary, anything on Nexus naming a paid service (`tools/nexus-words.mjs`), a README that does not name the version, or a Nexus page that is missing or was edited since the last pull.
- **README at each release (the owner's rule, the same in every Edgemodders repo):** before a release run, update README.md's status line (`**Status: <version> released on <date>** ...`) and draw the status badge again (the `status` entry in `tools/brand/badges.py`, then `python -I tools/brand/badges.py docs/assets/brand/badges`; the README's `<img alt>` too). `tools/release/readme-check.mjs` checks it. Between releases, keep the status line and the badge current with the phase.
- **Changelog (the owner's rule, the same in every Edgemodders repo):** `CHANGELOG.md` at the root, a section per release, newest first, with **Unreleased** on top. With each change a player would notice, add a line under **Unreleased** in the same commit, grouped **New**, **Changed**, **Fixed**, **Other**; leave out test-only changes. Before a release, rename **Unreleased** to `## <version> (<date>)`, with the short Nexus summary under the heading (the changelog's own header and EDGErepo's README, "Nexus changelogs"), and start a new empty one.
- **The wiki at each release:** right after a release, bring the EDGEweb pages about EDGEfactory up to that version (`../EDGEweb`, its `CLAUDE.md` under Wiki). The wiki describes what modders can install, so nothing goes there before a first release.
- **Shared files:** the Nexus tool is in EDGErepo (`../EDGErepo/tools/nexus/`; the release workflow clones it at the tag `v1`). Change it in EDGErepo. `tools/release/readme-check.mjs` is REDnode's, copied as it is: change it in REDnode, then copy it again. `media/buttons.css` is EDGEfx's, copied as it is: change it in EDGEfx.
- **The EDGE tools' shared UI (the owner's rules):**
  - Buttons on the extension's pages use EDGEfx's `media/buttons.css` (2026-12-19): yellow when pointed at, a short flash on each click, flat, no working state in a button.
  - Side bar views follow the rule for Search and Filter (2026-12-20, one Clear button since 2026-12-23; EDGEweb's `CLAUDE.md` has the full wording): Search decides what is in the view, Filter narrows whatever it shows; one Clear button at a time (`$(clear-all)`): with both on it clears the filter first, then stays and clears the search, and both commands stay in the command palette (the model: EDGEhack's `package.json`, 9bab916); both kept across a restart, a line above the rows saying what each holds.
  - Docs and wiki pages open in a tab of the editor's own browser (2026-12-22): every button and command that opens one calls `openPage` (`src/browser.ts`, from EDGEmap's: the integrated browser, else the Simple Browser, else the system browser), never `vscode.env.openExternal`.
  - When EDGEfactory gets an MCP server: **Connect an Assistant (MCP)...** at the bottom of a view's **...** menu, as EDGEfx's and REDsave's (`src/mcpconnect.ts` there): Connect Claude Code, Copy the Claude Code command, Copy a JSON entry, Reveal the server file, with the server copied to a fixed place under `%LOCALAPPDATA%`.
  - How tools call each other: EDGEfab's docs/tools-together.md (code packages for steps, extension APIs and commands in VS Code, MCP servers for assistants, REDbridge passed in rather than started).
- **Editor pictures wear the REDnode HUD theme (the owner's rule, 2026-12-20, the same in every Edgemodders repo):** every picture of the editor (VS Code or EDGEkit, the whole window or a part of it) is taken in the REDnode HUD colour theme. A test copy of VS Code needs `edgemodders.rednode-hud-theme` installed into its scratch extensions folder and `"workbench.colorTheme": "REDnode HUD"` in its settings first. Check with `python "../EDGEweb/tools/dashboard/shots_theme.py" --repo .`. EDGEweb's `CLAUDE.md` (Wiki) has the full wording.
- **Nexus:** the page source is `nexus/` (`nexus/README.md`). Tags cannot be set through Nexus's v3 API: the owner sets them by hand. Never list the owner's own account (Cyberbuilds) in Nexus credits, and nothing on Nexus names a paid service (the owner, 2026-12-17).
- **Writing style:** plain, short sentences. Tables for comparisons and lists of facts. Mark anything unverified as unverified. Never "exposes" for a port or endpoint; always say how access is locked in the same place.
- **Requests to other repos** (REDnode for runtime calls, REDbridge for file reading and writing, EDGEfab, EDGEmat and the rest for a step a pipeline needs) go to that repo as a `request` issue with the shape that would work. Requests from other repos come here the same way: read open `request` issues at the start of a session.

## Tests

- Automated: `npm run typecheck`, `npm run build`, `npm test` (also the Check workflow on every push). After a change to the canvas or the side bar, `npm run package` and `npm run smoke` too: the packaged extension in a VS Code of its own, about 40 seconds.
- Hand tests: numbered steps the owner runs in VS Code (F5, **Run EDGEfactory**) or in the game, written in docs/testing.md with what each step should show. Record every test's first run and later runs' results there, and keep the roadmap table in docs/index.md current. A step where the owner judges by eye says "Look:" with one yes or no question.

## Docs site

- `docs/` is published by GitHub Pages at https://edgemodders.github.io/EDGEfactory/ through `.github/workflows/pages.yml` (Settings > Pages > Source: GitHub Actions). Jekyll renders it with the HUD layout (`docs/_layouts/default.html`, `docs/assets/css/hud.css`, the same as EDGEfx's).
- Add every new page to `nav` in `docs/_config.yml`. `docs/changelog.md` is made from `CHANGELOG.md` by the workflow: never commit it.
- The banner, social image, Nexus picture, icon and badges come from `tools/brand/` (`render.ps1`, Chrome or Edge headless). Update the status badge in `badges.py` when the phase changes, then render again.

## Dashboard (EDGEweb)

The platform dashboard at https://edgemodders.ai/dashboard.html draws one file in the EDGEweb repo, `docs/assets/dashboard/status.js` (JSON after an equals sign, one object per tool under `tools`). This session keeps **EDGEfactory's object** (code `FT`) current, in the same piece of work as any change to its status: a phase built or done, a hand test added, run, passed or failed, something only the owner can do. EDGEweb's `CLAUDE.md` (Dashboard) describes every field and the fixed words.

How, as the other tools' sessions do it:

- Work in a git worktree of EDGEweb off `origin/main` in your scratchpad (`git -C ../EDGEweb worktree add --detach <scratch>/edgeweb-wt origin/main`), never in `../EDGEweb` itself, which other sessions use. Before each edit, `git fetch` and `git reset --hard origin/main` in the worktree.
- Edit with a short Python script from a file: slice the JSON from the first `{` to the last `}`, change only EDGEfactory's object, write it back with `json.dumps(d, indent=1, ensure_ascii=False)` and the text around it unchanged. Read `git diff --stat` after: only `status.js`, only your object.
- Commit as `CyberbuildsAI`, push `HEAD:main` (fetch and rebase, then push again, if another session pushed first), then `git pull --ff-only` in `../EDGEweb`. No `?v=` bump: the page loads the file fresh.
- **Words:** phases `done`, `built, tests pending`, `in progress`, `planned`; tests `passed`, `not run`, `partly run`, `failed`. Never mark a test passed or a phase done that this repo's own docs do not; a test with a step still to run is `partly run`.
- **Owner items (`ownerActions`):** only what the owner must do or decide, never reminders or policies. A new item takes the ref `FT<ownerSeq + 1>` and raises `ownerSeq`; a ref is never reused. A finished item stays, with `done` (the date) and `outcome`, and is never deleted. Never add refs to `ownerSummary` (EDGEweb's own).
- **A hand test** goes in `handTests` with `waits` (`owner`, `script`, `other` or `nothing`); one that waits on the owner names its owner item's ref in `ref`.
- `nextRelease.state` is one of `ready`, `gated`, `building`, `nothing gathered`, `no release planned`. `checkedBy` starts with this session's name and the date.
