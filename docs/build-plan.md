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
| Connect an Assistant (F5) | `../REDsave/src/mcpconnect.ts`, EDGEfx's own |
| Calling another tool's code (F4) | EDGEfab's docs/tools-together.md; `@edgemodders/edgefab-core`, `@edgemodders/edgemat-core` (`../EDGEfab/packages`, `../EDGEmat/packages`) |
| The Shadow Box from an extension (F4) | `../EDGEfab/packages/shadow-box/client/shadowBox.ts` (one file, copied unchanged) and EDGEfab's docs/shadow-box.md |
| The shared key store (F2) | REDnode's `tools/keys/keys.mjs` (copied unchanged into a tool) and docs/keys.md |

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
| Takes | Not in format 1's main file. F2 adds the results folder `<name>.factory/` beside it and a `take` (the picked take's id) on a block |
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
| Dragging a block on | From the list on the canvas itself. VS Code gives a drag from a side bar view to a page only while Shift is held, so the side bar's Blocks view adds in the middle instead: double-click a row, or its **+** |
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

## Later phases: what each builds on

| Phase | Builds on | First steps |
|---|---|---|
| F2 Running | F1's core and catalogue | The runner in `src/core/run.ts` (the graph's order, a queue per service, cancel), takes in the results folder, stale marks, the spend check; **Text to image** with the first provider whose key the store knows (OpenAI); the key store copied from REDnode's `tools/keys/keys.mjs` |
| F3 Images to a model | F2's runner and takes | Edit, Upscale, Image to views (try an image model asked for a sheet first), Image to 3D with Tripo (EDGEfab already calls it: read how, don't duplicate its terms handling), each take's licence record |
| F4 Into the game | F3's model | `@edgemodders/edgefab-core` and `@edgemodders/edgemat-core` as dependencies (check they are published; if not, a `request` issue to each); EDGEfab's Make a prop and Game materials, EDGEmat's New material, Add to project, the Shadow Box client |
| F5 Agents | The core with no VS Code imports | `packages/edgefactory-mcp` (as EDGEfx's `packages/edgefx-mcp`), the five tools in the design, Connect an Assistant |
| F6 Tool blocks | The catalogue as data | Block kinds from MCP input schemas; a block description format to propose to EDGEfab and EDGEmat as `request` issues |

## Notes from the design talk (2026-12-23)

- The owner's wording to keep: blocks are "chosen and dropped on the canvas"; a text-to-image block is iterated on its own "until it produces an image I like", the result shown "within the text-to-image block"; each block has "a slide out panel for the settings for that block's function or API call".
- The owner said other tools' blocks "need to be studied more": F6 is that study, and nothing before F6 assumes its outcome.
- The end of a pipeline is "a game object with game materials" viewed in the Shadow Box "to confirm that is the logical behavior there".
