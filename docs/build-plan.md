---
title: Build plan
---

# EDGE<span class="y">factory</span> build plan

**Agreed with the owner on 2026-12-23:** the [design](design.html)'s draft 1 and its phases F1 to F6, F1 first. This page turns F1 into work a session can start on, and says what each later phase builds on. The design says *what*; this page says *how*, and is changed as the build learns.

## Before you start

Read, in order: this repo's `CLAUDE.md`, the [design](design.html), this page. Then, for patterns to copy (not to depend on):

| What you need | Where it already exists |
|---|---|
| A canvas editor on a JSON file | EDGEspace's level editor: `../EDGEspace/src/editor.ts` (a `CustomTextEditorProvider`), `src/model.ts` (the file's format and its checks), `src/webview/level.ts` (the page). Built and unit-tested; its hand test in VS Code has **not** run yet (EDGEspace's docs/testing.md), so read it as a pattern, not as proven code |
| Building webview pages with esbuild | `../EDGEspace/esbuild.mjs` (a second, browser build into `dist/webview`) |
| EDGEfx's buttons in a page | `../EDGEspace/tools/take-buttons.mjs` (writes the CSS into a TypeScript module), or link `media/buttons.css` from the webview as REDsave does |
| The side bar's Search and Filter rule | `../REDsave/src/viewfilter.ts`, `../EDGEspace/src/viewFilter.ts`; the rule's wording in EDGEweb's `CLAUDE.md` |
| A custom editor on a binary or rich document | `../REDcode/extensions/redcode/src/cr2wEditor.ts`, `../EDGEmat/extensions/edgemat/src/setupEditor.ts` (`CustomEditorProvider`, for when text editing does not fit) |
| Connect an Assistant (F5) | `src/connect.ts` is EDGEfx's at e7bebd5 with the names changed (0.20.0, the owner's yes of 2026-12-26 for every EDGE tool; 0.23.0 has the five apps with a settings file, the owner's yes of 2026-12-27): change it there first. An F5 window puts the server in its place only when a row is picked, so that it does not change what an installed EDGEfactory's assistants run. The EDGE plugin does not carry EDGEfactory's server yet; both cases for it are in |
| Calling another tool's code (F4) | EDGEfab's docs/tools-together.md; `@edgemodders/edgefab-core`, `@edgemodders/edgemat-core` (`../EDGEfab/packages`, `../EDGEmat/packages`) |
| The Shadow Box from an extension (F4) | `../EDGEfab/packages/shadow-box/client/shadowBox.ts` (one file, copied unchanged) and EDGEfab's docs/shadow-box.md |
| The shared key store (F2) | EDGEmat's `src/keys.ts`: REDcode's API, which asks the person first (agreed with the owner for F2, in place of a copy of REDnode's `tools/keys/keys.mjs`) |

## F1 Canvas

**Goal:** a pipeline file opens as a canvas; blocks are dropped from a palette, wired, set up in their panel, moved, removed, saved and opened again, with undo. **No block runs** in F1; each block kind exists with its ports and settings so the owner can lay out the example pipeline.

### The parts

| Part | Where | What |
|---|---|---|
| The core | `src/core/` | **No `vscode` import** (it is shared with the MCP server in F5). The pipeline model, the port types, the block kinds' catalogue, the checks, reading and writing the file |
| The editor | `src/editor.ts` | A `CustomTextEditorProvider` for `*.factory.json` (view type `edgefactory.canvas`, `"priority": "default"`). The text document is the source of truth: every change from the page becomes a `WorkspaceEdit` of the whole file, so VS Code gives undo, redo, dirty state and Ctrl+S for free, as EDGEspace's editor does |
| The page | `src/webview/canvas.ts` and friends | The canvas, drawn with DOM elements for blocks and one SVG layer for wires (simple to hit-test and style; enough for pipelines of tens of blocks). Built by esbuild into `dist/webview/canvas.js` |
| The side bar | `src/views.ts` | **Pipelines**: the `*.factory.json` files in the workspace, opened on click; **New Pipeline...** in the view's title. **Blocks**: the catalogue by group, dragged onto an open canvas or double-clicked to add at the centre. Search and Filter by the EDGE rule once there is enough in them to need it |
| Styles | `media/` | `buttons.css` (EDGEfx's, unchanged), `canvas.css`. The REDnode HUD colours through VS Code's theme variables (`--vscode-*`), so the canvas follows the editor's theme, with the HUD yellow and cyan for accents |

### The pipeline file, format 1

```json
{
  "format": 1,
  "name": "Crate from words",
  "blocks": [
    { "id": "b1", "kind": "text", "x": 160, "y": 240, "settings": { "text": "a worn military crate" } },
    { "id": "b2", "kind": "text-to-image", "x": 480, "y": 240, "settings": { "provider": "openai", "size": "1024x1024" } }
  ],
  "wires": [
    { "from": { "block": "b1", "port": "text" }, "to": { "block": "b2", "port": "prompt" } }
  ],
  "view": { "x": 0, "y": 0, "zoom": 1 }
}
```

| Rule | Detail |
|---|---|
| Ids | `b` and a number, unique in the file, never reused within a session of edits |
| Places | Grid units of 16 px, so a file written by an assistant lands on the grid |
| Settings | Only the block kind's own settings; unknown ones are kept, not dropped, and flagged |
| Wires | Checked on read: both blocks and ports exist, the types fit, an input port takes one wire unless its kind says it takes a list, no loops. A file that breaks a rule still opens, with the problem shown on the block |
| Takes | In the results folder `<name>.factory/` beside it. A block picked by hand has a `take` and a `takeKey` (F2, as built) |
| Written | Two-space JSON, keys in a fixed order, LF, a newline at the end, so a diff of a pipeline is readable in git |

### The block catalogue

Every block kind in the design's "First blocks" table exists in F1, with:

| Field | Example (Text to image) |
|---|---|
| `kind` | `text-to-image` |
| `title`, `group` | "Text to image", `Images` |
| `inputs` | `prompt` (`text`), `references` (`image`, a list, optional) |
| `outputs` | `image` (`image`) |
| `settings` | A JSON Schema: `provider` (enum), `size`, `count`; the panel is drawn from it |
| `runner` | `remote` (F1 shows it; F2 uses it) |

Keep the catalogue as data in `src/core/blocks.ts`, one entry per kind, so F6 can add generated kinds beside the hand-written ones without changing the editor.

### The page

| Behaviour | Detail |
|---|---|
| Paper | A faint grid (16 px minor, 80 px major lines), drawn as a CSS background on a large transformed layer; pan by dragging the background or with the middle button, zoom with the wheel around the pointer (25% to 200%) |
| Blocks | A title bar (drag to move, snapping to the grid), ports as dots on the edges with their names, the result area (empty in F1: "Not run yet"), a gear that opens the settings panel |
| Wires | Drag from an output dot to an input dot; a curve follows the pointer; ports of a fitting type light up, others dim; a refused drop says why in a small note. Click a wire and Delete removes it |
| Selection | Click, Shift+click, a box drag on the paper; Delete removes the selection with its wires; Ctrl+D duplicates; arrow keys nudge by one grid unit |
| The settings panel | Slides out from the right edge of the canvas for the selected block, fields from the kind's schema; changes apply as typed (one undo step per field change) |
| Messages | Page to extension: `edit` (the whole new pipeline, or a small patch the extension applies to the document), `ready`. Extension to page: `load` (the pipeline from the document, on open and after every external change or undo) |

### As built (2026-12-23)

What F1 does otherwise than planned above, and why:

| Part | As built |
|---|---|
| Dragging a block on | From the list on the canvas itself, a drawer since 0.5.0. VS Code gives a drag from a side bar view to a page only while Shift is held, so the side bar's Blocks view adds in the middle instead: double-click a row, or its **+** |
| The view (pan and zoom) | Kept by VS Code for each file on this PC, not written to the file: panning would mark the file changed and fill the undo list. A `view` in a file is kept, and used the first time that file opens |
| Changes | Data in `src/core/ops.ts` (add, remove, move, connect, disconnect, set), a batch whole or not at all. The page sends them, and F5's `factory_edit` can take the same ones |
| Files that do not open | Not JSON, another format, a block with no id or kind, two blocks with one id: the canvas says why and offers the text editor. Anything else opens with the problem shown |
| A box drag | With Shift, since a plain drag moves the paper |
| Typing in a setting | One undo step when the field is left, or at a pause of about a second, so nothing typed is lost when a tab closes |
| A wire onto an input that has one | Takes its place. Pulling a wire off its input and letting go over the paper removes it |
| An added block | **Project** (Inputs): the design's Add to project takes a `project`, and nothing gave one |
| Types that follow | Upscale, Edit image and Pick give out what goes in, so a cleaned-up views picture is still `views`. A `views` picture goes where an `image` is wanted, not the other way |

### Tests

| Kind | What |
|---|---|
| Unit (`npm test`) | The core: reading and writing format 1 (a round trip keeps everything, unknown settings kept), every check (missing block, wrong type, two wires into one input, a loop), the catalogue (every kind's ports have known types, every settings schema is valid), new ids |
| Script | Open a sample pipeline in a scratch VS Code with the extension (as EDGEfx's `tools/smoke/smoke.mjs` does, with the REDnode HUD theme installed in the scratch profile for any picture) and check it loads without errors in the webview's console |
| Hand test, the owner's | Below, written into docs/testing.md with what each step should show |

The F1 hand test, to write fully when F1 is built:

1. **New Pipeline...** in the side bar: a canvas opens on graph paper.
2. Drag **Text**, **Text to image**, **Image to views**, **Image to 3D**, **EDGEfab: Make a prop**, **EDGEfab: Game materials**, **Add to project** and **Shadow Box** onto the paper.
3. Wire them in the example's order; try one wire that does not fit (Text straight into Image to 3D) and read why it is refused.
4. Open a block's settings panel and change a setting.
5. Move, select several, delete, undo, redo.
6. Save, close, open again: everything as it was.
7. **Look:** does the canvas read as the EDGE look (graph paper, the HUD colours, EDGEfx's buttons)?

### Done when

The hand test passes, `npm test` and the Check workflow pass, docs/testing.md has the test and its result, docs/index.md's roadmap and the dashboard say F1 is done, and the CHANGELOG's Unreleased has the canvas.

## F2, as built (EDGEfactory 0.2.0)

| Part | As built |
|---|---|
| Where | `src/core/state.ts` works out each block's state, with no disk in it. `src/run/` runs: `runner.ts` (the plan, side by side, Stop, the spend check), `store.ts` (the results folder), `openai.ts`, `local.ts`. None of them imports VS Code, so F5's server can use them. `src/running.ts` joins them to VS Code, one runner per file |
| Out of date | Never stored. A block's key is a hash of its settings and of what comes in; a take holds the key it was made with. The same key again (such as after Ctrl+Z) makes it up to date again. **Pictures per run** is not in the key |
| A take | `<name>.factory/<block>/t<n>.json` and its files. Each picture is a take of its own, kept as soon as it arrives. Nothing deletes or overwrites one. A new block never gets the number of a block that had results |
| The take that goes on | The newest, and nothing is written to the pipeline file. One picked by hand is written as `take`, with the block's key at that time as `takeKey`, so it can be undone; running the block again takes it out. For a Pick, `take` is the block before it and its take: `b2/t3` |
| Pick | Waits, and asks again when the block before it changes. Among several blocks since 0.22.0. **Allow several** is taken out of its settings until several can go on side by side |
| Spending | Asked once for a whole run, before its first call. A block that would cost more by the time it starts does not start. `edgefactory.spendWithoutAsking` (US dollars, 0 by default) lets small runs go on; it and `edgefactory.atOnce` (2) are the person's settings, never a folder's |
| Closing the canvas | What runs ends and is kept. What waits does not start |
| Google Gemini (0.12.0) | `src/run/gemini.ts`, the Interactions API; `src/run/images.ts` asks the service the block names; `src/run/service.ts` has what the two share. A setting may belong to one provider (`when` in `src/core/settings.ts`): for another it is not shown, sent or part of the result's key, so OpenAI's results from before stay up to date. From Google's docs: a PNG when asked for one, the token counts, the refusals' codes. The first real calls passed on 2026-12-26; a refusal has not been seen in one |
| Not yet | Upscale through a service, a budget for a pipeline, licence records (F3) |
| Tests | `EDGEFACTORY_IMAGES=http://127.0.0.1:<port>` puts a stand-in in OpenAI's place. Only that address is taken, and no real key is sent to it |

Not checked against OpenAI's docs, taken from EDGEfab's working code: the multipart name `image[]` and the names of the token counts. The hand test's reference step, the first real call with a picture, passed on 2026-12-24.

## Blocks and groups, as built (EDGEfactory 0.3.0)

Asked for by the owner on 2026-12-24, during F2's hand test: a group for each EDGE tool, groups of one's own filled by dragging, groups turned on and off, blocks made and changed over MCP, and a properties tab with a page for each block. How it is used: [Blocks and groups](blocks.html).

| Part | As built |
|---|---|
| Where | `src/core/groups.ts` (the groups), `src/core/own.ts` (a block's definition and its checks), `src/blocks/files.ts` (the folder, used by the extension and the server), `src/catalogue.ts` (watches it in VS Code), `src/properties.ts`, `src/mcp-server.ts` (one file in the extension, not an npm package), `src/mcp.ts` (Connect an Assistant, from EDGEfx's) |
| Turning groups on and off | A checklist opened from the **...** menu. VS Code cannot put a checkmark, or a name made while it runs, in an extension's own menu item (checked in the source of 1.151) |
| An own block | A definition as data, and a prompt or a script. Its behaviour's hash is part of a take's key, so a change puts results out of date; a new name does not |
| A script | A process of its own (`src/run/script.ts`), with no key or token in its environment. **It is not a sandbox**: it has the person's rights, so each exact text is allowed once, in a modal question, and the text that was allowed is what runs. The server only parses it |
| EDGEfactory's own blocks | Name, description, page and group can be changed on this PC, never what they do |

## Errors, progress and references, as built (EDGEfactory 0.4.0)

Asked for by the owner on 2026-12-24, from step 2 of F2's hand test.

| Part | As built |
|---|---|
| Where an error lands | On the block that caused it: an empty Text, not the blocks after it (`cause` in `src/core/state.ts`). One message for each block, or one for all past three |
| When it goes | By its ✕, by **Clear Errors**, when it runs again, or by itself once what the block is given or lacks changes. Errors are not kept in the file, and go when the canvas is closed |
| The message about it | Stays until the person closes it: VS Code keeps an error with a button, and an extension cannot close it. Left so, with its **Show Block** (the owner, 2026-12-31) |
| Resume | The runner keeps what a run left undone. **Resume** runs that, or only the part from one block on; a done block does not run again. **Stop** for the whole run forgets it |
| A done block run again that fails | Its older result stays and goes on to the blocks after it; clearing the error makes it done again |
| The working lines | They move with Windows' animation effects off too, as VS Code's own loading line does (0.8.1, from the owner's test) |
| Progress | Done blocks of those the run is over; a Text or an Image file is not counted |
| Reference order | The order of the wires in the pipeline file (`order` in `src/core/ops.ts`), which is the order of the pictures in the request. OpenAI's prompting guide says to call them Image 1, Image 2; that the service counts them in the order sent is not stated there, and step 7 of the hand test looks |

## The drawer of blocks, as built (EDGEfactory 0.5.0)

Asked for by the owner on 2026-12-24, to try, in place of dropping the canvas's list or drawing the Blocks view as a page.

| Part | As built |
|---|---|
| The toolbar | `#rail` at the canvas's left edge, always there: a button for each drawer. A later drawer is a button more, one out at a time |
| A block's page | Since 0.7.0 a click on a block in the drawer slides its page out beside it (`#page`), drawn by VS Code's markdown renderer and cleaned by `cleanHtml` in `src/webview/dom.ts`, the properties tab's own cleaner. A link in it opens through `openPage` |
| What is kept | Whether it is out and the groups closed, on this PC for every canvas (`Drawer` in `src/messages.ts`). A canvas already open keeps its own until it is opened again |

## Properties view and books, as built (EDGEfactory 0.6.0)

Asked for by the owner on 2026-12-24, while testing 0.5.0.

| Part | As built |
|---|---|
| The Properties view | A webview view (`PropertiesView` in `src/properties.ts`) sharing the tab's page and its saving (`Sheet`), without the page. It follows the Blocks view's selection; each change it sends names its block |
| The books | `src/docsPages.ts` (no VS Code): a page for each view (`edgefactory.docs.<view>`), the canvas and properties tabs (`edgefactory.docs.editor`, `editor/title`), and Open the Docs on the side bar's own header (`viewContainer/title`, which only EDGEkit offers; VS Code reports it as an error, so `tools/package-edgekit.mjs` puts it only into the copy for Open VSX, and it does not show from F5), as REDcode's. `test/docs.test.ts` checks each view has its book. The Blocks view's book is last: its Collapse All is EDGEfactory's own (the groups drawn again as closed rows, `collapseAll` in `src/views.ts`), since VS Code's always comes last (0.6.1, the owner's word) |
| Before the wiki | `WIKI_LIVE` is false: each book opens the docs site's page. At the first release, the wiki pages named in `docsPages.ts` are written and it is set |
| Opening (0.11.1) | The page is sent its blocks' kinds, results and pipeline at once; the drawer's pipelines come after, from one search of the open folders. `#opening` is in the page's HTML, so it shows before the script runs. Since 0.14.1 its line is yellow and it and the words need nothing of the page's script: a line moved by `left` stands still while the script is busy, one moved by `transform` goes on |
| The view on opening | The page keeps its view only while its tab is open. Since 0.10.2 it is kept whole behind another tab (`retainContextWhenHidden`), and a new page gets its blocks' kinds and results before its pipeline, and shows the blocks once their pictures are there. A tab opened again fits every block. The view kept per pipeline in VS Code's workspace state since F1 is gone |

## Pipelines as blocks, as built (EDGEfactory 0.8.0)

Asked for by the owner on 2026-12-24; the plan, agreed the same day: the block, the drawer and the groups first, then running.

| Part | As built |
|---|---|
| In the file and in memory | `src/core/pipes.ts`: `"kind": "pipeline"` with `settings.file`, relative; in memory the kind is `pipeline:` and the full path, read in and written out by `pipesIn` and `pipesOut` at the editor's read and write. So every canvas and, later, the runner find a pipeline block's ports in one list (`setPipelineKinds` in `blocks.ts`) |
| The ports | `pipelineKind`: each inner input with no wire in, each output with no wire out, `<block id>.<port id>`. They are drawn one row each, the outputs below the inputs |
| Knowing the pipelines | `src/pipes.ts`: every pipeline the Pipelines view lists and every one a pipeline names, read from disk, worked out with those it holds first, again when one is saved, made or taken away. One spelling per file (`canon`) |
| Holding itself | A pipeline that holds itself at any depth is a broken kind; a block in a pipeline that holds that pipeline gets a kind of its own with the problem. The editor refuses adding one, and the drawer leaves them out |
| Groups of pipelines | The Pipelines view's (`PipelinesView` in `src/views.ts`), kept in VS Code's global state by file; the drawer shows them, then the pipelines in no group |
| Running (0.9.0) | `flatten` in `pipes.ts` lays the blocks of each pipeline block out in the outer pipeline, at any depth, with ids after its own (`b5-b2`), and the runner runs that: one order, one cost question, one progress. Files named in the inner pipeline are read from its own folder (`withFullPaths`) |
| Results and choices | A folder `b5-b2` in the outer pipeline's results. A take chosen inside is kept on the pipeline block in the outer file, `"inside": { "b3": { "take", "key" } }`, never in the inner file |
| Opened from its block (0.11.0) | The inner canvas looks at a place in the outer run (`Look` in `src/editor.ts`, `Place` in `src/running.ts`): it shows, runs and picks for the blocks inside that pipeline block, until **Show Its Own** or the outer pipeline's last canvas closes. A run from there saves the inner file first, since the outer run reads files |
| What the block shows | `pipeView` in `src/running.ts`: one status for the blocks in it, what comes out of its ports, and its Picks |
| Cut, copy and paste (0.10.0) | VS Code's own menu and keys reach the page as `cut`, `copy` and `paste` events. The blocks go as text, a small pipeline with a mark and its folder (`clipText`, `readClip` in `src/core/ops.ts`); from another folder their files are named in full |
| Make Pipeline and the Desk (0.10.0) | `src/desk.ts`: `%LOCALAPPDATA%\EDGEfactory\desk`, as the other EDGE tools' Desks. The page sends the blocks as the clipboard has them, and they are pasted into a new pipeline there. The menu entry is a `webview/context` item, shown while a block is selected |
| In the blocks' place (0.10.1) | `replaceOps` in `src/core/ops.ts`, one change to undo. A port that both the blocks and the rest use is not a loose end: the new file marks it under `"exposed"`, and `pipelineKind` shows it. An input outside that takes several keeps its order; one inside gets the inner wires first |
| Not in it | Older results of a block inside cannot be gone through on the pipeline block; open it from there to do that (0.11.0) |

## Embedded pipelines, as built (EDGEfactory 0.13.0)

Asked for by the owner on 2026-12-25: a third choice in Make Pipeline, a pipeline that is only in the one it was made in, with no file and only that pipeline's state.

| Part | As built |
|---|---|
| In the file | `"kind": "pipeline"` with `settings.name` and `pipeline: { blocks, wires, exposed }`. An id is used once in the whole file, at any depth: `parsePipeline` refuses a file with one twice, and `nextId` counts them all |
| In memory | `src/core/embedded.ts`: the kind is `pipeline:#` and a hash of what the block shows (name and ports), worked out by `embedded` after every change inside, and known to `blockKind` from then on, in the editor and on the page |
| Running | `flatten` puts its blocks in with their own ids and choices, so moving blocks into one changes no key and no results folder. `spots` says where each block that runs is on the canvas, and where in the file its choice goes |
| Making one | The change `embed` (`src/core/ops.ts`), one to undo. An input that takes several keeps the order of its wires from inside and outside, under `exposed` with `at`; a pipeline put on the Desk in the blocks' place keeps it now too |
| Changing one | Every change comes with its `scope`, the blocks on the way to it. `changeAt` applies it there and mends each block on the way out: a wire outside follows its port, keeps it when it is wired inside too, and goes with it when it is gone |
| The canvas | The same tab shows one pipeline of the file at a time (`scope` in `src/editor.ts` and `canvas.ts`), each with a view of its own. An undo that takes away the one shown goes to the one around it. **Show Block** on an error opens the right one |
| Blocks that cannot be one | `heldBetween`: a block outside the selection between two in it. For a pipeline of its own in their place too, before its file is made |
| Not in it | Turning an embedded pipeline into one of its own, or back into its blocks. For the first: open it, select all, and **Make Pipeline...** onto the Desk |

## Filter, as built (EDGEfactory 0.15.0)

| Part | How |
|---|---|
| The rule | The owner's for every EDGE tool (EDGEweb's `CLAUDE.md`, "Search and Filter"). No view has a Search: nothing in them is beyond a name, a group or a folder |
| Where | `src/core/filter.ts`: what a filter keeps, the line above the rows, and the rows folded by hand (`Folds`). `src/viewFilter.ts` puts it on a side bar view. The drawers use the same `Filter` |
| Kept | For each window's folder (`workspaceState`), so across a restart. Rows folded by hand are not kept across one |
| The drawer | It no longer lists blocks of hidden groups, since a filter adds no rows, and no longer looks in descriptions. The search on the paper does both |
| Expand All and Collapse All | One way for both now, `foldAll`: the groups come again as new rows |

## Quick access and icons, as built (EDGEfactory 0.16.0)

Asked for by the owner on 2026-12-26: a place under the drawers' buttons for blocks and pipelines dragged there, and icons for the blocks.

| Part | How |
|---|---|
| Icons | `src/core/icons.ts`: paths on a 24 grid in one colour, one entry for each shipped block (a unit test asks for it with each new block), one for any pipeline, one for any own block. `blockIcon` in `src/webview/dom.ts` draws them |
| Kept | The kinds, in order, in VS Code's global state (`edgefactory.quick`), so on every canvas and in every folder. The editor sends every open canvas the change |
| A pipeline from another folder | Known when a canvas opens (`Pipes.know`). One that is gone, or that would hold itself, is dim with the reason |
| The drag | `dragKind` in `src/webview/canvas.ts`, the same for the drawers and the tools |
| A click | Shows the block's page, as in a drawer; a double-click opens a pipeline in its tab; only a drag adds (0.16.1, the owner's word the same day: in 0.16.0 a click added the block in the middle). A double-click shows the page for a moment first: to know it from a click, every click would have to wait for the second one. So the page has **Open** at its top (0.16.2, the owner's choice) |

## New pipeline in a group, as built (EDGEfactory 0.17.0)

| Part | How |
|---|---|
| Where the file goes | A group is only a list, so its folder is the one most of its pipelines are in (`usualFolder` in `src/core/groupFolder.ts`). Empty: the first open folder, or the Desk. The box that asks for the name says which |
| In sight at once (0.25.1) | A new pipeline's row is scrolled to and selected (`made` in `src/views.ts`): in a long list it was below those that fit. The open folders are searched again only when a pipeline file in them comes or goes, or the window is come back to |
| Listed at once | `PipelinesView.made` tells the view itself. Before, one saved on the Desk was not listed until the window was left and come back to: nothing watched the Desk, which has a watcher of its own now |
| A search under way | What it finds may be from before a change, so a change makes the next `list()` look again |

## EDGEfx's blocks, their first part, as built (EDGEfactory 0.18.0)

The plan is below, "EDGEfx's blocks: the plan". EDGEfx gives other extensions nothing to call yet, so what needs nothing from it came first, at the owner's request on 2026-12-26.

| Part | How |
|---|---|
| Effect picture | A job of `src/run/images.ts`, so both services, the cost question and the keys are as for the other pictures. Its words (`sheetPrompt` in `src/core/sheet.ts`) and what is done with the picture (`readySheet` in `src/run/sheet.ts`) are EDGEfx's own, copied from its `src/work/words.ts` at 5a8b4ff. Compared on 2026-12-26: the same words, and the same bytes from the same picture. EDGEfx's API gives them too; the copies stay, so an effect picture needs no EDGEfx installed |
| Off the main thread | `src/run/picture-worker.ts`, which was Upscale's thread: 0.2 seconds of sums for a sheet, and more for the PNG |
| One that cannot be made a sheet | Kept as it came, since it is paid for, and the block says so |
| Its name | It ends in `8x8.png`: EDGEfx reads the grid from the name |
| Changed or sent along | Put on black first: it is clear where it is dark. Edit image asks for the whole sheet again and makes it ready again |
| Playing | Two CSS animations of eight steps, one along the row and one down the rows (`framed` in `src/webview/canvas.ts`). Two seconds for all 64. EDGEfx's session confirmed the order and the time: a sheet from words plays once over each particle's life, 2 seconds by default |
| Effect, Change effect, Play in the game | In the catalogue with their ports and settings, taken from EDGEfx's `fx_create`, `fx_change` and `fx_play`. They run since 0.21.0, below |
| Names | `nameIn` in `src/core/groups.ts`: a tool's own group lists its blocks without the tool's name, in the drawer and the Blocks view. In any other group, in the search on the paper and in a block's title it stays |
| The first real calls | 2026-12-27, the owner's hand test: passed. Which service drew is not on record, so how well Google draws one is still not known |

## EDGEfx's blocks, the rest, as built (EDGEfactory 0.21.0)

On EDGEfx's API (EDGEfx #1, built on 2026-12-26 at 09f87c4; its docs/api.md).

| Part | How |
|---|---|
| Reaching EDGEfx | `src/edgefx.ts`: the extension by its id, `apiVersion` 1. Not installed, too old, newer than known, or not starting: each in words on the block |
| The three blocks | `src/run/effects.ts`. EDGEfx is asked for one thing at a time, since it makes its files in one folder of its own. A stop is answered at once; EDGEfx has no way to be stopped, so it goes on to its end, and an effect that starts to play after a stop is stopped |
| Where an effect is kept | It is a file with others beside it, in folders its game path comes from. So the store gives a result a folder of its own, `<block>/t<n>-files` (`Store.room`), which EDGEfx writes into. A result without one in the end leaves no folder. A result's JSON may name a file in there, and still nothing outside its block's folder |
| What the block shows | The picture it was made from, copied beside the effect, with its grid, time and colour (`Look` in `src/core/effects.ts`). Change effect carries it on. The colour is laid over it by multiplying, since the picture is white and grey |
| Play in the game | It gives nothing on, so nothing is kept on the disk: it is done until the pipeline is closed or its effect is stopped. `playing` in `src/running.ts` is the block with **Stop the Effect** on it |
| Live | `Run.live` in `src/running.ts`: when what comes in is up to date and is another than before. What is there on opening is not new. Live is a `runOnly` setting, so turning it on plays nothing |
| A name with no letter or digit | Refused here, before EDGEfx is asked: the effect's file is named by them. EDGEfx refuses it too since f767980 |
| An error about a block's own settings | It stays until they change. Before, it went when the block before it had a new result |

## Run On, as built (EDGEfactory 0.26.0)

**Agreed with the owner, 2026-12-27**, after ▶ on a block was twice taken to run what comes after it too: ▶ stays as it is, and a finished block offers to go on.

| Part | How |
|---|---|
| What it runs | `runOn` in `src/core/runOn.ts`: the blocks after a done one that are not done. They are named to an ordinary run, with what else they need, so the cost question and the errors are the same |
| Where it shows | Under the result, on the last done block of a line: past another done block it does not look, since that one has its own. On a Pick once something is chosen, and on a Judge |
| Where it does not | While a run is at the blocks after it or waits for them; where a run stopped, which **Resume** is for; before a Pick that waits for a choice; for blocks that do not run in this version. In an embedded pipeline, blocks outside it are not counted: the button is on its block, in the pipeline around it |

## Auto-save, as built (EDGEfactory 0.25.0)

**The owner's request, 2026-12-27:** a pipeline being edited should save itself every so often.

| Part | How |
|---|---|
| When | `src/autoSave.ts`, one for each canvas: a second after the last change, and at least every ten while changes keep coming. Also for changes a run makes, and for a pipeline VS Code brings back with changes not saved |
| What it is | The document's own save, in the canvas's line of changes, so undo goes on past it. Without a canvas, a pipeline open as text is left to VS Code |
| When it does not | The text is not a pipeline (half typed, in the text editor). VS Code could not save it: VS Code says why, and it is not tried again until the person has saved it |
| The page stays still | A save makes every pipeline be read again. The drawer, quick access and the blocks are drawn again only when something other than this pipeline itself changed, so a click under way is not lost |
| Off | `edgefactory.autoSave`, on by default. VS Code's own Auto Save works beside it |

## Yes or No, as built (EDGEfactory 0.27.0)

**The owner's idea, 2026-12-27:** one port in for any number of things, a prompt that asks something, such as "is there a car in this image?", and two ports out. What came in goes on through **Yes** or through **No**.

| Part | How |
|---|---|
| The block | `yes-or-no` in `src/core/blocks.ts`. Both ports out give what comes in (`follows`) |
| What goes through | Keeps its own identity, as if wired straight to the next block: `brings()` in `src/core/state.ts` follows a wire through an answered Yes or No to the wires into it. So the next block's results hold when only the reason changes, and several come through in order |
| The answer | A take of its own: yes, no or not sure (`outputs.answer`) and why (`note`). It holds while the question and all that comes in are the same. The person's is kept beside it (`take`: `yes` or `no`) |
| Skipped | A state of its own: every wire of one of its ports comes from the way not taken. It costs nothing, counts as done, and has no ▶. Its older results are kept for when the way changes |
| Ways that meet | A Pick with only one thing left coming in passes it on |
| Not sure | The question stays in the plan (`open` in `src/run/runner.ts`) with all that waits behind it, as a Pick does. **Run All** and Resume wait for the person; its own ▶ asks the model again |
| The question changed while it waits | The run ends there, and Resume goes on: asking again is paid for, so the person starts it |
| Before a run | What comes after an unasked one is counted in full and marked (`maybe`) |
| Asking | `src/run/yesno.ts`; what it and Judge share, the numbered pictures and the price, is `src/run/look.ts` |
| Not built | **Each**: every thing in its own way, which sorts them. It needs several results on one wire |
| The first real calls | 2026-12-28, by EDGEweb's run: one picture and two questions, about $0.05. It said yes, and not sure where a picture cannot tell |

Later: **Try again until yes**. A No that sends the picture back to be drawn again would be a loop, which the canvas refuses. A block that does it by itself, with a highest number of tries, can say what it may cost.

## Judge, as built (EDGEfactory 0.24.0)

**The owner's idea, 2026-12-27:** two or more pictures come in, in order, as Text to image's references do. A prompt says what to go by, such as "the more detailed one", and only the one chosen goes on.

| Part | How |
|---|---|
| The block | `judge` in `src/core/blocks.ts`: Pick's wires and view with another chooser. Its prompt is typed in the block (`writes`), as Animate effect's motion is |
| What it looks at | `judge()` in `src/core/state.ts`: of each block wired in, every result its current settings make and the one chosen there, 12 at most (`JUDGED`), numbered in the order of the wires |
| The verdict | A take of its own: the number (`outputs.choice`), what it chose among (`inputs.in`) and why (`note`). It holds while what it was asked is the same. A click on another is kept beside it and overrules it |
| The same one again | What comes after is not made again: `must` in `src/run/runner.ts` leaves out a block that is up to date when its turn comes |
| A file wired in | Known by what it is, not only as "the file". Before, a Pick with a file in it did not notice that the file had changed |
| Asking | `src/run/ask.ts`: one question with pictures, answered in a fixed form, at OpenAI, Google Gemini or Claude, over plain HTTPS as the other calls. Yes or No uses it too |
| A picture as it is sent | A JPEG, 1536 at most on its longest side, clear parts white (black for an effect). Made in the picture worker |
| Not measured yet | What the model thinks, which is most of the cost: 1000 tokens are taken. How many tokens OpenAI counts for a picture with this model, which its docs do not name: its sibling models' sum is used. The first real calls, 2026-12-28: three pictures and two questions to OpenAI came to about $0.14, and one question to Claude to about $0.02, where $0.04 was said |

## Variations of an effect, as built (EDGEfactory 0.22.0)

**The owner's idea, 2026-12-26:** keep what an effect looks like apart from how it moves; describe the motion in two or three blocks side by side, see each play, pick the best or change one. It was given as guidance, to be fitted to EDGEfx in the simplest way.

**What EDGEfx does:** it has words of its own round a description, one set for a single still and one for 64 frames. The second also says how the thing moves (small at first, growing, fading out), so words for a motion of one's own work against it. How the particles fly is apart from the picture: that is **Start from** in Effect.

| Part | How |
|---|---|
| Effect design | EDGEfx's words for a still, `designPrompt` in `src/core/sheet.ts`; made ready with one frame a side. A wire type of its own, `design`: a picture, clear where it is dark. Edit image and Upscale keep it one, and it goes into Effect as it is |
| Animate effect | The design sent along on black, with words of our own, `animatePrompt`: keep the design, move so, and build up and fade out unless the motion says otherwise. The first real calls, 2026-12-27: the same design in both, moving as written |
| The motion in the block | `writes` in `src/core/blocks.ts`: a setting typed in the block above its result, with the editor of a Text block |
| Pick among several | Its input takes any number of wires (`evaluate` in `src/core/state.ts`). A choice is `block/take`, as it was in the file already. It asks again when anything it chooses among changes. One that cannot run says why and does not hold up the rest. A file wired in stands beside the results |
| Words straight into an effect | Not a second way into Effect: **Effect picture** is that step, and it stays. So every picture that costs money is a block one can see |

## Run from Here, as built (EDGEfactory 0.19.0)

| Part | How |
|---|---|
| What runs | `onward` in `src/run/runner.ts`: the block and all that its wires lead to, on the flattened pipeline, so also into and out of pipeline blocks. They are named to `start`, which runs them again even when they are done, with what they need before them |
| A pipeline block | Runs what in it is not done, or all of it when all is, as its ▶ does; then what is after it |
| A Pick on the way | What was picked before is taken away once the cost is agreed, so nothing after it is made from the old picture. The same now for a Pick among blocks selected and run with Ctrl+Enter |
| The button | Only on a block with one that runs after it (`leadsOn` in `src/webview/canvas.ts`) |
| An error that lasts | "This block does not run in this version yet" stays on its block until it is cleared. Before, it went when the result before it changed |

## F3 Images to a model: the plan (agreed with the owner 2026-12-25)

**Goal:** from a picture to a textured 3D model, on the canvas, the model seen turning in its block. Asked for by the owner with the EDGEfx blocks below.

| Step | What is built | Hand test, and what it costs |
|---|---|---|
| F3a Pictures | **Edit image**: a picture and words in, the changed picture out, through OpenAI or Google Gemini. **Image to views**: a picture, and words if wanted, become one picture with the front, left, back and right of the same thing, which the block shows cut into four with their names. Edit image takes views too, and changes all four alike | A prop from Text to image, its four views, one change by words. About $0.20 |
| F3b The model | **Image to 3D** through Tripo, from the four views. Settings: **In parts** (on), **Detail** (standard, high) | One prop. 60 Tripo credits in parts, 80 in high detail, 40 in one piece |
| F3c Seeing it | A model shows in its block as a picture at first, and turns under the mouse once clicked, one block at a time. **Model file** gets the same | No cost |

| Question | Proposed |
|---|---|
| Whose code calls Tripo | EDGEfab's, from npm (`@edgemodders/edgefab-core` 0.2.1: `generateModel`, `tripoCredits`, `tripoBalance`), and its prompt for the four views (`viewsPrompt`). So both tools make the same model, and a fix in one place serves both |
| One picture without views | Not at first: EDGEfab found that four views give a truer model, and its core takes words or four views. Wire **Image to views** between |
| What it costs | The question before a run gets credits beside dollars: how many, and the balance left. The credits are what Tripo charged EDGEfab on 2026-11-09 |
| A model that takes minutes | About 2 to 3. Its task number is kept as soon as Tripo gives it, so closing the editor does not lose a model that was paid for: the next run fetches it |
| Licences | Asked once: is the Tripo plan paid or free. Each result records the service, the model, the plan, the words and the date. On the free plan Tripo keeps all rights to a model (EDGEfab's docs/plan.md, from Tripo's terms), and the block says so |
| Upscale through a service | Left out until a pipeline needs it: the one on this PC works |

### F3b The model, as built (EDGEfactory 0.28.0)

| Part | How |
|---|---|
| Whose code | EDGEfab's core 0.2.1 from npm, in a file of its own (`dist/edgefab.js`, `src/run/edgefab.ts`), read when a block first needs it. It adds about 270 KB to the .vsix |
| The block | `src/run/tripo.ts`. It takes `views` only, cut into Tripo's four sides on the picture thread (`quarter` in `src/run/resize.ts`) |
| Never paid for twice | The task's number is on disk as soon as Tripo gives it: `begun.json` in the block's results, by what the block was given (`hold` and `left` in `src/run/store.ts`). A call that pays is not cut off by Stop, so its number is not lost. A task that Tripo gave up on is forgotten; any other error keeps it |
| Two steps in parts | The shape, then its texture, each paid for. Each is held, so a run that goes on pays only for what is not begun |
| Credits | `credits` beside `usd` in a block's estimate and its results. The question asks Tripo for the balance first. **Spend Without Asking** counts dollars, so credits are always asked about |
| The plan | EDGEfab's own setting (`tripoPlan`), asked for once and kept with each result as it was when the model was begun |
| The picture | Tripo's own of the model, kept beside it (`picture` of a value). F3c shows the model itself |
| How far it is | `say` in a block's work: words on its line while it runs |
| The first real calls | 2026-12-30, by EDGEweb's run: passed, 60 credits. A session's own tests use a stand-in for Tripo |

### F3c Seeing it, as built (EDGEfactory 0.29.0)

| Part | How |
|---|---|
| What draws | three.js 0.170 (MIT), as EDGEspace and REDcode. A script of its own, `dist/webview/model.js` (`src/webview/model.ts`), which the canvas loads when it first has a model to draw. It has one drawing surface, for the model that turns and for the pictures of the others |
| The blocks' side | `src/webview/models.ts`: a frame for each model, which stays the same element while its block is filled again; its picture; the one that turns. The sums are in `src/webview/gaze.ts` |
| The file | The page asks for it (`model` in `src/messages.ts`) by its block, never by a path, and gets its bytes. A page may load files only from the results folder, and letting it into another folder makes VS Code load the page again. `key` is the file as it is now, so one that changes on the disk is drawn again |
| What the page may load | `connect-src blob:` is new in its rules: three.js reads a model's own textures out of the file that way. Nothing from outside the file |
| Pictures | Tripo's own where there is one. Else drawn from the file, one after another, with nothing kept on the disk |
| Not shown | Draco, Meshopt and KTX2 need decoders of their own. Tripo and Blender's plain GLB use none |

### F3a Pictures, as built (EDGEfactory 0.14.0)

| Part | How |
|---|---|
| One way to ask | `src/run/images.ts`: Text to image, Edit image and Image to views each say what is sent, how large and in which words, and OpenAI or Google Gemini (`ImageService` in `src/run/service.ts`) draws it |
| The four views | `src/core/views.ts`: EDGEfab's layout (front and left above, back and right below) and most of its words, which start from a description where these start from a picture. EDGEfab's package comes in with F3b, for Tripo; its `viewsPrompt` takes words only |
| No choice of views | Every views picture has the same four: Tripo takes these, and the block can name them. The other layouts F1 listed are gone |
| How large a change is | As the picture given (`sizeLike`), between 1024 and 2048 on a side. Google takes a shape by name, so it gets the nearest of its 14 |
| Its price before the picture is there | The runner tells a block what comes in, as far as it is known. While it is still to be made, the price is that of the largest, said as "up to", so what is agreed is never less than what is paid for the picture |
| OpenAI's price at 2048 by 2048 | Not in its docs. EDGEfab's 5 pictures of that size took 3,568 tokens each at high quality, so $0.107. The other qualities are taken to grow alike: unverified |
| The first real calls | 2026-12-27, the owner's hand test: the views $0.116, and the change $0.120 with OpenAI and $0.067 with Google |

## EDGEfx's blocks: the plan (agreed with the owner 2026-12-25)

**Goal** (the owner, 2026-12-24): blocks that make effects with EDGEfx and show them live in the game, from a picture made or one of one's own, with the effect's animation to be seen.

| Block | In | Out | What it does |
|---|---|---|---|
| **Effect picture** | Words, and a picture to go by if wanted | `sheet` | Draws 64 pictures of one motion, 8 by 8, as EDGEfx's From Words does, through OpenAI or Google Gemini. **The block plays it.** About $0.11 with OpenAI, by EDGEfx's own trial |
| **Effect** | A `sheet`, or any `image` (from Text to image, or Image file); none: a puff of the game's smoke | `effect` | Makes the effect with EDGEfx. Settings: **Start from** (one burst, one spot again and again, scattered, rising, or one of the ten of the game's), **Colour**, **Metres across**, **Seconds**, and for a sheet of one's own its **Columns** and **Rows** |
| **Change effect** | `effect` | `effect` | Size, how many, life, speed and colour, as EDGEfx's Change |
| **Play in the game** | `effect` | | Plays it in the running game, in front of V or where V looks, until **Stop**. With **Live** on, each new result plays by itself: draw another picture and see it in the game |

`sheet` and `effect` are new wire types. A `sheet` goes wherever a picture does. **Add to project** (F4) takes an `effect` too.

**Seeing the animation**, in three steps:

| Step | What is seen | Needs |
|---|---|---|
| 1 | The sheet plays in **Effect picture** and in **Effect**, in the effect's colour and at its speed. It is the picture's animation, not how the particles move | Nothing new: the order the game plays a sheet in is known (EDGEfx's docs/testing.md) |
| 2 | The whole effect, live in the game, with **Play in the game** | The game running with REDnode and EDGEfx's app. A change plays without a restart |
| 3 | A short film of it in the block, taken from the game as it plays | Unverified: REDnode gives an assistant one picture of the game at a time, and whether an editor can have several a second is to be found out. A request to REDnode if not |

**What is needed from EDGEfx first**, asked for on 2026-12-25 as [EDGEfx #1](https://github.com/Edgemodders/EDGEfx/issues/1). Its functions are inside the extension: it has an MCP server for assistants, but gives other tools nothing to call, and tools do not call each other's servers (EDGEfab's docs/tools-together.md). So an extension API (`apiVersion` 1):

| Call | For |
|---|---|
| `sheetPrompt(words, kind)`, `readySheet(file, kind, into)` | What to ask the image service, and the picture that comes back made into a sheet. EDGEfactory makes the paid call, so there is one cost question for a run |
| `create({ name, start, colour, metres, seconds, picture, into })` | An effect in a folder of the caller's, not on EDGEfx's Desk, so each result keeps its own. Answers the file, and the sheet it plays with its grid and speed |
| `change(file, changes, into)` | A changed copy |
| `play(file, { where, ahead })`, `stop()` | Live in the game, with the reason in words when it cannot |

**Order agreed:** the request to EDGEfx first, since its session needs time to build it. F3a meanwhile, then EDGEfx's blocks as soon as the API is there, else F3b and F3c.

## On the list: the owner's block ideas of 2026-12-27

Asked for by the owner for the build list. The order was agreed with the owner the same day. Judge and Yes or No are built (above), and so are Project's actions with Pack ("F4 step 2", below, with what differs from the proposal here); Game is not started. What the owner said is marked; the rest is this session's proposal, to settle before each is built.

### Actions: one block, several jobs

**The owner's idea:** a setting in a block chooses what it does, and its ports follow. For Project first; perhaps for every block.

| Part | Proposal |
|---|---|
| In the catalogue | A port gets `when`, as a setting has already: it is there only for the actions named |
| Wires on a port that goes away | Taken off in the same change, with a message; one Undo brings back the action and the wires |
| Pipelines saved before | A block with no action keeps the ports it has today |
| Finding one | The search and the drawer list each action by name, such as **Project: Pack**, and lay the block down set to it |
| Where it fits | Blocks that do several things to one thing, such as a project. Not a way to join blocks that differ: Effect design and Animate effect stay two |

### Project: Pack

**The owner's idea:** Project gets the action **Pack**, with a project folder in its settings or the project open in REDcode. What it packs goes out of one port into another Project block, a master, also set to Pack, which adds what comes in to its own and packs all of it into one mod. A build workflow for mods made of several projects.

| Part | Proposal, and what was found |
|---|---|
| On the wire | A new type, `mod`: what was packed. **Not only the archive:** a mod's ArchiveXL files (`.xl`), tweaks and scripts lie beside it, and a master with only the archives would lose them |
| Pack's ports | In: **Mods**, any number, in order, may be empty. Out: **Mod** |
| One archive from several | The game files of every project are gathered in one folder and packed once. Gathered in the results folder: no project's `source` is written to |
| The same file in two projects | Said on the block, with both names. The later one in the list wins, and the order can be dragged as reference pictures are; the master's own files win over all. A setting stops the run instead |
| Packed again only when needed | A block's result is out of date when a file in its project changes. So a change in A packs A and the master, not B |
| What REDcode has | Its extension API's `pack()` packs only the open project. Its rules for everything beside the archive are in its own `src/pack.ts`. Needed: `pack` for a named project folder, with the folders to add and where to put the result. Asked for on 2026-12-27, with the owner's yes: Edgemodders/REDcode#67 |

More for it, later: **Pack and Play** (into the running game through REDnode), **Install** (through EDGEdeck, with its question), **Release zip**, **Check** (files with the same path, missing files) before a pack; and **Add to project** (F4) in front of it, so that a made prop or effect goes on into the packed mod in one run.

### Game: the running game in a block

**The owner's idea (2026-12-27):** a block for the game itself, with a button in its settings that docks the game into the block on the canvas, so an effect's result is seen there. The picture shrinks and grows with the block; the game's own resolution stays as it is. The owner thought of REDcode's way of running the game in a tab.

**What was found**, by reading REDcode's docs/design/game-view.md and `gameDock.ts`:

| Way | In a block |
|---|---|
| REDcode's: the game's real window is kept over the tab, and cut to it | Not for this. It is a window over VS Code, not a part of the page. REDcode's tests found that the game does not follow another size: the picture squashes, and its pointer maps wrongly. It would also lie over the drawer, the settings and other blocks |
| **A live picture of the game's window, drawn in the page** | **Proposed.** It is a part of the canvas, so it moves, zooms and shrinks with the block, and menus and settings show over it. The game keeps its window and its resolution |
| Single pictures from REDnode (`game_image`) | Exists today, a picture at a time. How many a second it gives, and what they cost the game, is not measured |

| Part | Proposal |
|---|---|
| The block | **Game**, in the group Game. Its corner is dragged to size it, and the picture keeps its shape. Its button is **Show the Game**, then **Stop** |
| Playing in it | The picture is for looking. A click on **Go to the Game** brings the real window to the front, or opens REDcode's game tab, for moving V. Keys and mouse sent through the picture are left out |
| With effects | **Play in the game** stays the block that plays an effect. It gets a port out that Game takes, so that a run plays the effect and Game shows it. Later: Game keeps a short clip or a picture as its result, which a Judge can look at |
| What it costs | Pictures are asked for only while the block is in sight and the tab is shown, no larger than the block is drawn |
| Kept | Nothing: a picture of the game is not written to a file, unless the person asks for one |

**Needed from another repo:** a program outside the page has to take the pictures. REDbridge is the place that fits, as its `window.*` already finds the game's window for REDcode: a `window.*` call that gives pictures at a size and a rate. REDcode's own design has a streamed picture under Later, so its tab could use it too. Asked for on 2026-12-27, with the owner's yes: Edgemodders/REDbridge#35.

**The trial, 2026-12-27**, on the owner's PC (RTX 4090, the game at 1920x1080 in a loaded save, in REDcode's game tab). A small program outside the repo read the game's window through Windows' own capture (`Windows.Graphics.Capture`), made each picture smaller on the graphics card and packed it as JPEG. It sent nothing to the game.

| Asked for | Pictures a second | Each | The program's work |
|---|---|---|---|
| 960x540, 30 a second | 29.9 | 54 KB | 30% of one core |
| 960x540, 60 a second | 50.7, as many as the game drew | 48 KB | 48% of one core |
| 1920x1080, 30 a second | 29.8 | 195 KB | 61% of one core |
| 960x540, 30 a second, the game behind another window | 29.8 | 28 KB | 26% of one core |

| Checked | Result |
|---|---|
| What it costs the game | The graphics card's load was 66 to 67% without it and 68 to 72% with it, in runs of some seconds. The game's own frame rate without it was not measured |
| On the page | In a VS Code of its own, drawn pictures of 100 KB at 960x540 came through an extension onto a canvas that moved and zoomed: 30 and 60 a second, 2 ms on the way and 3 ms to draw. At 1920x1080, 30 a second and 11 ms to draw |
| A yellow frame round the window | None: Windows allowed it to be left off |
| The game in REDcode's tab | What the tab cuts off is black in the picture. A hidden tab cuts all of it, so the picture is most likely black then (not tried). The block should say so, or show the game in its own window |
| Not tried | A minimised game, Borderless and Fullscreen, HDR, and a game at 3840x2160 |

### What Judge and Yes or No share

A model that reads words and looks at pictures, with the person's own key: `src/run/ask.ts`, built with Judge, and `src/run/look.ts`.

### The order, agreed 2026-12-27

| # | What | Why there |
|---|---|---|
| 1 | Judge | Built in 0.24.0. The least new, and it can choose among effect variations and views at once |
| 2 | Yes or No | Built in 0.27.0, on Judge's service; adds *skipped* |
| 3 | Image to 3D (F3b, F3c), then EDGEfab's and EDGEmat's blocks (F4) | As agreed |
| 4 | Actions and Project: Pack | With F4's Add to project, which fills the projects it packs. REDcode's part can be built meanwhile |

**Game** came after this was agreed. Agreed with the owner the same day: its trial and its request to REDbridge now, and the block itself after Yes or No, before Image to 3D, as it helps every effect test.

## F4 Into the game: the plan (agreed with the owner 2026-12-30)

Built in this order, each step with its hand test. Project: Pack comes in here, as an object must be packed before the Shadow Box can show it.

| Step | What | Rules agreed |
|---|---|---|
| 1 | Make a prop and Add to project, with EDGEfab's published core | A prop stays in the pipeline's results, not on EDGEfab's Desk. Add to project writes only in the prop's own folders; again, it replaces that prop |
| 2 | Project: Pack (above) | On REDcode's main until it is released (Edgemodders/REDcode#67) |
| 3 | The Shadow Box | One archive with one name, `edgefactory_preview.archive`, in the game's `archive\pc\mod`, written only when the person runs that block, never by a script of ours |
| 4 | EDGEmat: New material, then EDGEfab: Game materials | Game materials waits for releases of EDGEfab and EDGEmat: the published edgefab-core 0.2.1 has no `matchMaterials`, which needs edgemat-core 0.6 |

### F4 step 1: Make a prop and Add to project, as built (EDGEfactory 0.30.0)

| Part | How |
|---|---|
| Where | `src/run/prop.ts` (the blocks), `src/run/prop-worker.ts` (a process), `src/redcode.ts` (REDcode's API and its REDbridge) |
| A process | EDGEfab's core works on a Tripo model of 24 MB for 24 s in one go, and on adding it for 18 s in all. Beside other extensions that would hold them all up. Each piece of work has a process of its own (`src/run/beside.ts`, since 0.34.1), and its calls to REDbridge are made outside it, by messages. It was a worker thread until EDGEweb's run of 2027-01-01 found a model of 79 parts and 240 pictures taking more than six minutes: in VS Code's engine (1.151) a thread makes small typed arrays some 70 times slower, and reading a JPEG makes one for every 8 x 8 pixels. The same model takes 19 s now. Work on pictures runs the same way |
| Whose it is | A take's `plan` goes with its values, from Image to 3D through the prop to the game object. EDGEfab's core notes a model from a file as one's own, so for one from Tripo the prop's `asset.json` gets EDGEfab's own words for it |
| Replacing | The prop in the project has EDGEfab's id in its `.edgefab.json`. When one of this block's own results made it, it is replaced without a question |
| Only the last | `latest` in the catalogue: what the block did is outside the pipeline, so older results are not offered |
| A game object | `gameobject.json` in the results: its name, the project's folder, the game paths of the entity and the mesh, its size. What Pack and the Shadow Box go by |
| To look at | `view` on a value: a GLB of what was made of a model. The block draws it, with the first sentence of its note under it |

### F4 step 2: Project: Pack, as built (EDGEfactory 0.31.0)

| Part | How |
|---|---|
| Where | `src/run/pack.ts` (the block), `src/run/trees.ts` (whether a project changed), `src/redcode.ts` (REDcode's `pack`) |
| Actions | Each action is a block kind of its own, and kinds of one `family` show the **Action** choice in their settings. The proposal had one kind whose ports have `when`; this way the catalogue, the checks, the drawers and the runner needed nothing new. The change is the operation `become` in `src/core/ops.ts` |
| Saved before | A Project block is what it was: the action **Give the folder** |
| Several projects | A `mod` on a wire names its projects, and they are all packed again into one archive, by REDcode. Archives are not joined |
| Out of date | A result keeps a stamp of each project (`from`): names, sizes and times of all under `source` but `raw`. Looked at again when the editor gets the focus and before a run |
| A setting that stops the run | Not built: the block says which files were in two projects. To build when it is missed |
| A free plan's model | Goes on with the mod, as with a prop, and the block says so |

### F4 step 3: The Shadow Box, as built (EDGEfactory 0.32.0)

| Part | How |
|---|---|
| Where | `src/run/box.ts` (the block), `src/run/shadowBox.ts` (EDGEfab's client file, copied unchanged: change it in EDGEfab) |
| What is packed | The object's own folder in its project, which holds all of a prop. Not the whole project: the archive stays in the game, and other files of the project should not |
| With what | `project.pack` of REDcode's REDbridge, so any REDcode does; Project: Pack is not needed before it |
| Who writes in the game | The Shadow Box, from the archive's path it is given. The archive's own folder is a temporary one and is removed |
| The order | The game is asked first, then it packs: a no, or no game, costs nothing |
| A box that closes by itself | Looked at 4 s after it opened, and said on the block with the box's own reason |
| By script | Never the real game: `EDGE_REDNODE_EDITOR` names a stand-in's address in the tests, and in every smoke part |

### F4 step 4: New material, as built (EDGEfactory 0.33.0)

| Part | How |
|---|---|
| Two blocks | Material picture (words to a picture, `src/run/images.ts`, EDGEmat's words copied into `src/core/texture.ts`) and New material (a picture onto a game object, `src/run/material.ts`). Until then the design had one block that gave a `material`, which no block took |
| A game object in, a game object out (the owner, 2026-12-30) | So the Shadow Box shows it at once, and it needs nothing newer than EDGEmat's core 0.3.4, which EDGEfab's published core has inside |
| Where it runs | In the process of `src/run/prop-worker.ts`, one at a time with Add to project |
| The model's own bumps | EDGEmat keeps them only under a part that wears the model's own material, so each part is put back on that first, every time. EDGEmat's core asks the game's archives for them, and a prop's are in the project: the thread asks `texture.fileToPng` then. Both are put right on EDGEmat's main since 2026-12-31 (Edgemodders/EDGEmat#37), and come with edgemat-core 0.6.0: with that core both can go from here, once tried |
| Whose a material is | Its record in `source\raw` says when it was made; the result keeps the same time. Another time there: somebody made it anew, and it asks |
| A part it no longer covers | Gets back what the block before it put there, or the model's own, but only when it still wears this block's |
| What stays of the one before | Nothing in the same folder. After another name, the old material stays in the project, as something else may wear it |
| For the Shadow Box | `gameobject.json` lists the files outside the object's own folder (`also`), and they are packed too |
| The object in the block | `src/run/glb.ts`: the model to look at, with the picture on those parts. An impression: the game's own light and shine are in the Shadow Box |
| Tried with the real REDbridge | A prop of six parts from a Tripo model: all six in 64 to 75 s, one in 34 s, each with its own bumps |

## F5 Agents: the plan (agreed with the owner on 2026-12-31)

The owner asked for this plan and agreed it the same day, with the three answers proposed at its end. Both steps are built: "F5 step 1, as built" and "F5 step 2, as built" below.

**Goal:** the creator tells an assistant (Claude Code, Codex and the others of Connect an Assistant) what they want, and it lays out the pipeline on the canvas, runs it, looks at the results and picks. The creator watches it happen and can change or undo any of it.

**What is there already:** `factory_blocks`, `factory_block_create`, `factory_block_update`, and Connect an Assistant.

### How an assistant reaches a pipeline

The assistant starts EDGEfactory's MCP server as a program of its own, outside VS Code. The keys, the questions before a paid call, REDcode and the undo list are all inside VS Code. So the server passes each request to the open EDGEfactory, which does it as if the creator had.

| Part | How |
|---|---|
| The way in | A Windows named pipe that the extension opens in each window. No network port. Its name and a token made new for each window are in a file under `%LOCALAPPDATA%\EDGEfactory`, in the creator's own user folder; a request without the token is refused. The pattern is REDnode's `editor.json` |
| Several windows | The window that has the pipeline open answers, else the one used last |
| EDGEfactory is not open | The tool says so, and to open VS Code. The three tools of today go on working without it |
| Undo | A change by an assistant is one change of the document, as one by hand: one Ctrl+Z takes back a whole batch |

### The tools

| Tool | What it does |
|---|---|
| `factory_read` | With nothing named: the pipelines, the open ones first. With a pipeline: its blocks, settings, wires, what is wrong with each, each block's state and results. With a block: its result to look at, the picture itself in a smaller size, or a model's picture |
| `factory_edit` | Adds, removes, moves and wires blocks and changes settings, in one batch that is made whole or not at all, with the same `Op`s the page sends. With `new` and a name it makes a pipeline first, on the Desk unless a folder is given. A block with no place is laid out by itself, left to right in the order of the wires. It answers with what is still missing |
| `factory_run` | Runs blocks, with **Run On** and **Run from Here** as choices, or all that is not done; or stops. It answers when the run ends or after a minute, with how far it is |
| `factory_pick` | Chooses a result in a Pick, or which of a block's results goes on |

### What stays the creator's

| What | How |
|---|---|
| Spending | The question EDGEfactory asks now, in VS Code, with the price. The assistant cannot answer it, and is told whether it was a yes. An assistant's own "allow" for the tool is not a yes to spend |
| A script in a block | Allowed in the editor before it first runs, as today, whoever starts the run |
| Replacing something in a project | The question of today |
| Changes outside the pipeline's folder: Add to project, New material, Project: Pack, Shadow Box, EDGEfx: Play in the game | A question in the editor when an assistant starts the run, naming what would be written and where. When the creator presses ▶ nothing changes. See question 1 |
| A Yes or No that is not sure | The creator answers it, as now: the block was made for that |
| Keys | Never in an answer to an assistant |

### In this order

| # | Step | The hand test |
|---|---|---|
| 1 | The way in, `factory_read` and `factory_edit` | "Make me a pipeline that turns a description into a prop in my project": the blocks come up on the canvas wired and in order, one Ctrl+Z takes them away. This is what the design says F5 ends with |
| 2 | `factory_run` and `factory_pick`, with pictures an assistant can look at | "Run it, and pick the one that looks most worn": the price is asked in VS Code, the assistant says which it picked and why, and the rest runs on |

Not in it: an assistant of EDGEfactory's own inside VS Code. The creator uses the one they have.

### The owner's answers

| # | Question | Agreed |
|---|---|---|
| 1 | May an assistant's run write into a project or the game at all? | Yes, after a question in the editor each time. This goes for the Shadow Box too, which until now writes its one file only when the creator runs it: the yes to that question is then the creator running it |
| 2 | Is it right that editing and running need EDGEfactory open in VS Code? | Yes: one way to do things, and the creator sees it happen |
| 3 | May an assistant change a pipeline with no question, as the design says? | Yes: it shows on the canvas and Ctrl+Z takes it back. Auto-save keeps it, as it does a change by hand |

### F5 step 1: reading and editing, as built (EDGEfactory 0.34.0)

| Part | Where | What |
|---|---|---|
| The way in | `src/door.ts` | Both ends of the named pipe, with no VS Code imports. One request a connection, a line of JSON each way. Each window's file is `%LOCALAPPDATA%\EDGEfactory\windows\<process>-<random>.json`; one left by a process that is gone is removed when the next window opens |
| Which window | `askWindow` in it | Every window says which pipelines it has open and when it was last in front |
| A request as changes | `src/core/assist.ts` | `plan` makes the page's own `Op`s of it, tried on a copy, so it is made whole or not at all. `described` is a pipeline as an assistant reads it. A wire is `"b1.text -> b2.prompt"` |
| Places | `layOut` in it | A column for each step of the wires, a row as straight as it can be. For blocks put between two, those from the second on move to the right |
| In the window | `src/assistant.ts`, `changeFor` and `told` in `src/editor.ts` | The change goes through the same way as one from the page, so undo, auto-save and an open tab's drawing are the same. The canvas fits its view when a new block would be out of sight |
| The tools | `src/mcp-server.ts` | `factory_read`, `factory_edit`; `factory_blocks` takes a list of kinds, to look up a pipeline's worth in one call |

What differs from the plan: `factory_read` tells a block's results in words. The pictures come with step 2, where picking needs them. **Live** in Play in the game cannot be turned on by an assistant: it plays each new effect with no question, so it would go round the owner's first answer.

### F5 step 2: running and picking, as built (EDGEfactory 0.35.0)

| Part | Where | What |
|---|---|---|
| Whose run it is | `Asker` in `src/run/runner.ts` | `start` with one is an assistant's run: it is asked before it writes, always asked what it costs, and told why nothing was run |
| What a block writes | `writes` of a `Worker` | Add to project, New material, Project: Pack, Shadow Box and Play in the game say it in words, with the folder where that is known. **A new block that writes into a project or the game must have it** |
| The question | `askToWrite` in `src/running.ts` | One for the whole run, before the price. A runner whose host has no such question refuses |
| What the yes was for | `Mark` in the runner | The block's settings, its wires and the folder. Changed by the time it starts, the block stops with an error. Until then `factory_edit` cannot change it (`wouldWrite`), in a run of the person's too |
| A pick in the person's own run | `letOn` in the runner | What waits after it to write is asked about first: the person pressed ▶, but the assistant chooses what goes in |
| Following a run | `follow` in `src/assistant.ts` | It answers after 45 s at most, since Codex gives a tool 60, and after 15 s when a question is still open, so that the assistant can tell the person |
| Looking | `looks` in `src/running.ts`, `look` in `src/assistant.ts` | JPEGs of 768 pixels at most, six at a time; one by itself 1536. A model is drawn by the canvas's page (`still` in `src/webview/models.ts`), only the one its block shows |
| The tools | `src/mcp-server.ts` | `factory_run` with `do`: run, from-here, run-on, wait or stop. `factory_pick`. `factory_read` with `block` |

What differs from the plan: a minute is 45 s. `edgefactory.spendWithoutAsking` is for the person's own runs, since an assistant may start one after another. A Judge's choice is the person's to overrule: its block would say "You chose". Project: Pack writes only into the pipeline's results, and is asked about all the same, as agreed.

## Later phases: what each builds on

| Phase | Builds on | First steps |
|---|---|---|
| F2 Running | F1's core and catalogue | Built: "F2, as built" above |
| F3 Images to a model | F2's runner and takes | Edit, Upscale, Image to views (try an image model asked for a sheet first), Image to 3D with Tripo (EDGEfab already calls it: read how, don't duplicate its terms handling), each take's licence record |
| F4 Into the game | F3's model | Its plan is above; steps 1 to 4 are built, but for Game materials |
| F5 Agents | The core with no VS Code imports, and the server of 0.3.0 | Its plan is above, agreed 2026-12-31. Both steps are built |
| F6 Tool blocks | The catalogue as data; what EDGEfx's, EDGEfab's and EDGEmat's blocks needed | The design's "Blocks from the other tools" (agreed 2026-12-26): the form of a tool's own block descriptions, EDGEfx's blocks moved to it, then `request` issues |

## Notes from the design talk (2026-12-23)

- The owner's wording to keep: blocks are "chosen and dropped on the canvas"; a text-to-image block is iterated on its own "until it produces an image I like", the result shown "within the text-to-image block"; each block has "a slide out panel for the settings for that block's function or API call".
- The owner said other tools' blocks "need to be studied more": F6 is that study, and nothing before F6 assumes its outcome.
- The end of a pipeline is "a game object with game materials" viewed in the Shadow Box "to confirm that is the logical behavior there".
