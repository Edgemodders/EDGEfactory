---
title: Design
---

# EDGE<span class="y">factory</span> design

**Draft 1, 2026-12-23, agreed with the owner the same day, with its phases F1 to F6.** From the owner's description, with the parts a build needs filled in. What the owner said is marked as such; the rest was this draft's proposal, which the owner agreed. How F1 is built is in the [build plan](build-plan.html). The "Still open" questions are settled in the phase that needs them. Draft 0's questions and the owner's answers are at the end.

## The idea

The owner, 2026-12-23: EDGEfactory is **a canvas where a visual pipeline graph is made, by hand or by an agent over MCP, that defines an artistic process for a creator, from concept to concept art to a finished game asset.**

- The creator describes a process or a goal, and the AI can assemble the graph of steps. Some steps can run in parallel; others wait for the ones before them.
- A step is one of three things: a **local task** (a script, EDGE code, an MCP function called directly), a **remote API** (text to image, image to 3D), or **one of the EDGE extensions in the VS Code window**, used through its API.
- The end of a pipeline is **a game object with game materials**, shown in the game in EDGEfab's **Shadow Box** to confirm it.

**EDGEfactory calls the other tools; it does not replace them** (the owner's answer to draft 0's first question). EDGEfab keeps the asset, EDGEmat the materials, and so on. EDGEfactory holds the process: which steps, in what order, with which settings, and what each one made.

### The owner's example

| # | Block | What happens |
|---|---|---|
| 1 | Text to image | I describe a part and iterate on that block alone until it makes an image I like. The image shows in the block |
| 2 | Image to views | The image becomes four views in one image (front, left, back, right), what an image-to-3D service needs |
| 3 | Upscale, or Edit | The views image is cleaned up: made larger, or changed by a described edit |
| 4 | Image to 3D | One of a few 3D providers (Tripo among them) makes a model with parts and textures |
| 5 | EDGEfab | The model becomes a prop, and EDGEfab analyses its materials, calling EDGEmat |
| 6 | EDGEmat | A surface that no game material matches is made new, through an image service |
| 7 | Shadow Box | The game object, with game materials, shown in the running game |

## The canvas

| Part | Behaviour |
|---|---|
| The paper | Graph paper with a faint grid (the owner). Pan by dragging the background, zoom with the wheel, blocks snap to the grid |
| The palette | A drawer at the left edge, with a toolbar for it and later ones. Block kinds, grouped (Inputs, Images, 3D, one for each EDGE tool, Game, Flow, and the creator's own groups), searchable. Drag one onto the paper, or double-click the paper to search |
| A block | A title, input ports on the left, output ports on the right, and its **result inside the block** (the owner's choice): an image, a model's picture, a material swatch, a line of text |
| The settings panel | Slides out from the block (the owner): every setting of its function or API call, the provider, the prompt, the model, the size |
| Iterating | A block runs again on its own as often as wanted. Each run is kept as a **take**; the block shows the chosen take, arrows go through the others, and the one picked flows on. Later blocks wait for a pick |
| Wires | From an output port to an input port of a type that fits. A wire that does not fit refuses to connect and says why |
| State on each block | Idle, waiting, running (with progress from the service), done, failed (the reason, until it is cleared or put right; then Resume), **stale** (an input changed since it ran) |

The canvas is a VS Code custom editor for a pipeline file (below): open the file and the canvas opens, saved by itself a moment after each change (0.25.0), and with Ctrl+S like any file. It wears the EDGE look (the REDnode HUD colours, EDGEfx's buttons). EDGEfactory's side bar lists the pipelines in the open folder and the block kinds.

## What travels along a wire

Each port has a type. The type decides which wires fit and what a block may show.

| Type | What it carries | Shown as |
|---|---|---|
| `text` | Words: a prompt, a description, a note | The text |
| `image` | One picture (PNG or JPG file) | The picture |
| `views` | A picture holding several views of one thing, with which views and their layout | The picture, views labelled |
| `design` | What an effect looks like, standing still: one picture in white and grey on clear | The picture, on black |
| `sheet` | An effect picture: 64 frames of one motion, 8 by 8 | The frames, playing |
| `model` | A 3D model file (GLB) with its parts and textures | A turnable preview of the model |
| `prop` | An EDGEfab prop: its id on EDGEfab's Desk and its files | The prop's picture, its parts |
| `material` | A game material in a project (`.mi`), or a match to one of the game's | A swatch and the surface's name |
| `effect` | An effect for the game, made by EDGEfx | Its picture, playing in its colour and time; else its name |
| `project` | A WolvenKit project folder | Its name and path |
| `gameobject` | Something the game can spawn: a mesh or an entity path in a project, with its appearance | Its picture; the Shadow Box button |
| `mod` | A packed mod: its folder as in the game's, its archive, and the projects in it | What is in it; a button to its folder |

A block may take several inputs of one type (a list), and an `image` fits where `views` is wanted only through an Image to views block, so the mismatch is visible on the canvas.

## The blocks

### How a block runs

The owner's three kinds of step, as four runners. A block kind names its runner; the canvas looks the same for all of them.

| Runner | What it calls | Example blocks |
|---|---|---|
| **Local** | Code in EDGEfactory itself, or a script the creator writes | Crop, Resize, Combine images, Script |
| **EDGE code** | Another tool's core package or MCP function, called directly in the same process (EDGEfab's tools-together rule 1: `@edgemodders/<tool>-core`) | EDGEfab Make a prop, EDGEmat Match a picture |
| **Remote** | A web API with the creator's own key from the shared key store | Text to image, Edit image, Image to views, Image to 3D |
| **Extension** | Another EDGE extension in the same VS Code window, through what its `activate()` returns or its commands (rule 2) | Open in EDGEfab's Desk, Shadow Box from EDGEfab |

Where a tool has both, a block uses its core package (works the same in VS Code and from the MCP server, rule 1) and the extension runner only for what needs the window (opening a tab, a picker).

### First blocks

| Group | Block | In | Out | Runner, and what it calls |
|---|---|---|---|---|
| Inputs | Text | | `text` | Local |
| Inputs | Image file | | `image` | Local: a file picked or dropped on the canvas |
| Inputs | Model file | | `model` | Local: a GLB from disk |
| Inputs | Project | | `project` | Local: a WolvenKit project's folder (added in F1: Add to project needs one) |
| Images | Text to image | `text`, `image` (optional references) | `image` | Remote: providers whose keys the store knows today (OpenAI, Google Gemini), more later |
| Images | Edit image | `image`, `text` (the edit) | `image` | Remote: an image model's edit call |
| Images | Upscale | `image` | `image` | Remote, or local for a plain resize |
| Images | Image to views | `image`, `text` (optional) | `views` | Remote: an image model asked for the views on one sheet, at first; a dedicated service later if one does it better (to try in F3) |
| 3D | Image to 3D | `views` | `model` | Remote: Tripo first (its key is in the store; EDGEfab already uses it), others as providers |
| EDGEfab | EDGEfab: Make a prop | `model` | `prop` | EDGE code: `fab_make` (real size, standing on its base, LODs, tangents) |
| EDGEfab | EDGEfab: Game materials | `prop` | `prop`, `material` (list) | EDGE code: `fab_material` (the game's materials on the prop's parts, through EDGEmat's `mat_match`) |
| EDGEmat | EDGEmat: Material picture | `text` | `image` | Remote: an image model asked for a surface that repeats, in EDGEmat's words |
| EDGEmat | EDGEmat: New material | `image`, `gameobject` | `gameobject` | EDGE code: EDGEmat's `makeMaterial`, on all of the object or some of its parts |
| EDGEfx | EDGEfx: Effect design | `text` | `design` | Remote: an image model asked for one still, in EDGEfx's words |
| EDGEfx | EDGEfx: Animate effect | `design` or `image`; how it moves is written in the block | `sheet` | Remote: an image model asked for 64 frames of that design, moving so |
| EDGEfx | EDGEfx: Effect picture | `text`, `image` (optional) | `sheet` | Remote: an image model asked for 64 frames, in EDGEfx's words |
| EDGEfx | EDGEfx: Effect | `sheet` or `image` (optional) | `effect` | Extension: EDGEfx's `create` |
| EDGEfx | EDGEfx: Change effect | `effect` | `effect` | Extension: EDGEfx's `change` |
| EDGEfx | EDGEfx: Play in the game | `effect` | | Extension: EDGEfx's `play` |
| Game | Add to project | `prop`, `project` | `gameobject` | EDGE code: `fab_add` |
| Game | Project: Pack | `mod`, `project`, `gameobject` (any number, optional) | `mod` | Extension: REDcode's `pack`. Project's other action (the owner, 2026-12-27) |
| Game | Shadow Box | `gameobject` | | Extension or local: EDGEfab's one-file client `shadowBox.ts`, the box in the running game through REDnode |
| Game | Game | an effect that plays (optional) | | On the list (the owner, 2026-12-27): a live picture of the running game in the block, at any size; docs/build-plan.md |
| Flow | Pick | anything | the same | Local: stops the run until the creator picks a take, of one block or of several wired in. Several going on in parallel is not built yet |
| Flow | Judge | pictures, effects and words | the same | Remote: a model that looks at pictures chooses one by the creator's words, and says why. A click overrules it |
| Flow | Yes or No | pictures, effects and words | the same, through **Yes** or **No** | Remote: a model answers the creator's question about what comes in; the other way is skipped. A click overrules it, and one it is not sure of waits for the creator |
| Flow | Note | | | A comment on the paper |

### Blocks from the other EDGE tools

The owner: many EDGE tools would have blocks of their own, likely exposing their MCP functions for a person to call with parameters from the block's inputs; to study more. This draft's proposal for that study:

1. **F4: by hand.** EDGEfactory wraps the handful of functions the example needs (above), one adapter each, so the shape is learned on real calls.
2. **Then generated.** Every EDGE MCP tool already has a JSON Schema for its inputs. A block kind can be made from it: the schema becomes the settings panel, and a small description per tool (which inputs are ports, of which type, and what the answer's output is) makes the rest. Each tool would keep its block descriptions beside its MCP server, released with it, the way REDnode reads a package's `service.json`.
3. **Asked of each tool** as a `request` issue once the shape works, starting with EDGEfab and EDGEmat.

## Running a pipeline

| Part | Behaviour |
|---|---|
| Order | The graph is run as a directed graph with no loops: a block starts when every input it needs has a value. Blocks with nothing between them run in parallel (the owner) |
| Run one, run all | **Run** on a block runs it (and any stale block before it). **Run all** runs every block that is not done, in order |
| Takes and picks | A block's runs are takes. A **Pick** block, or a block set to wait, stops the run there until the creator picks |
| Stale | Changing a setting or an input marks the block and everything after it stale; nothing reruns by itself |
| Kept | Each take's output is a file in the pipeline's results folder, so a pipeline reopened later shows what it made, and a rerun of a later block does not repeat the paid calls before it |
| Failures | A failed block stops its branch only; the others go on. Resume goes on from there, and what is done does not run again |
| Cancel | Stop cancels the running calls where the service allows it, and marks those blocks idle |
| Limits | Calls to one service at a time are capped (a setting), so a wide graph does not flood a provider |

### Money and licences

Remote blocks cost money and make things with terms of their own.

- **Before spending:** a run that calls paid services says how many calls, to which services, and, where the provider publishes a price, roughly what they cost, and waits for a yes. A setting can raise that to a per-pipeline budget.
- **The key's account:** blocks use the creator's own keys from the shared key store (`%APPDATA%\Edgemodders\keys`, REDnode's docs/keys.md), the same keys EDGEfab and EDGEmat read; a missing key is asked for once, for every tool.
- **Licences travel with the asset** (EDGEfab's rule): each take records its provider, model, plan (EDGEfab's `fab_tripo` records whether a Tripo plan is paid or free, and with it whether the model is the creator's to release), prompt and date, and the final game object carries the list of everything that went into it.

## Agents

The owner: an agent assembles the graph from the creator's description, over MCP.

| Tool | What it does | Asks first |
|---|---|---|
| `factory_blocks` | The block kinds: ports, types, settings (their schemas) | No |
| `factory_block_create`, `factory_block_update` | Make a block from a description, and change one made so ([Blocks and groups](blocks.html)). Built in 0.3.0 | No: its script is asked about in EDGEfactory before it first runs |
| `factory_read` | A pipeline: blocks, wires, settings, each block's state and takes. Built in 0.34.0 | No |
| `factory_edit` | Adds, moves, removes and connects blocks, and changes settings, in one batch. Built in 0.34.0 | No: the canvas shows the change, and Ctrl+Z undoes it |
| `factory_run` | Runs blocks, with what comes after them, or all that is not done; waits, or stops. Built in 0.35.0 | Yes, in VS Code, when it calls a paid service, or would write into a project or the game |
| `factory_pick` | Picks a take. Built in 0.35.0 | No, unless something after it in the person's own run writes into a project or the game |

The agent's graph is an ordinary one: the creator sees every block it made and changes any of it. The MCP server follows the EDGE pattern: the core with no VS Code imports, so the server and the extension share it, and **Connect an Assistant (MCP)...** in the side bar's menu.

## The pipeline file

A pipeline is a file, `<name>.factory.json`, beside a results folder `<name>.factory/`. Both live in the creator's own folder (a WolvenKit project, or any folder), so a pipeline can be shared, copied and kept in git.

| Part | Holds |
|---|---|
| `format` | The file's version, `1` |
| `blocks` | Each block's id, kind, place on the paper, settings, and the take picked |
| `wires` | From block and port to block and port |
| `takes` (in the results folder) | Each take's files and a small JSON of how it was made: provider, model, prompt, settings, plan and licence, cost if known, time |

Keys are never in the file. A pipeline shared with someone else runs with their keys.

## Blocks from the other tools

Agreed with the owner on 2026-12-26. Until then the design said that F6 would make blocks from the tools' MCP schemas; MCP servers stay for assistants (EDGEfab's docs/tools-together.md).

**Now:** a tool gives functions, and EDGEfactory's session builds the blocks on them. EDGEfx is the first: its blocks' needs were a `request` issue, and its session built an extension API for them. EDGEfab and EDGEmat are next, through their code packages.

**Later:** each tool describes its own blocks, so a new one comes with the tool's own release.

| Who | Has |
|---|---|
| EDGEfactory | The form of a description, the kinds of wires, the canvas, running, the cost question, results, Pick, and how a result is shown |
| Each tool | The list of its blocks (name, inputs, outputs, settings, icon, page), and one function that runs a block and gives its result |

**In this order,** so that the form comes from three tools and not from one: Image to 3D, then EDGEfab's and EDGEmat's blocks, the way it is done now; then the form is written; EDGEfx's blocks move to it as its trial; then the other tools are asked for theirs.

## Phases

Each phase ends with the owner's hand test.

| Phase | What it builds | Ends with |
|---|---|---|
| F1 Canvas | The custom editor: the paper, the palette, blocks, wires and type checks, the settings panel, save and open, undo. Blocks do nothing yet | A pipeline of the example's blocks laid out, wired and saved by hand |
| F2 Running | The runner (order, parallel branches, takes, stale, kept results, cancel), the local blocks, **Text to image** with iteration and the spend check | A part described and iterated until a picked image |
| F3 Images to a model | Edit image, Upscale, Image to views, Image to 3D (Tripo), licences on each take | The example's steps 1 to 4: a model from a described part |
| F4 Into the game | EDGEfab Make a prop and Game materials, EDGEmat New material, Add to project, Shadow Box | The whole example: the object in the Shadow Box |
| F5 Agents | The MCP server and Connect an Assistant | An assistant builds the example's pipeline from a description |
| F6 Tool blocks | Each tool describes its own blocks and EDGEfactory runs them: "Blocks from the other tools", below | A block of another tool's that EDGEfactory did not write by hand |

## Still open

| Question | First guess |
|---|---|
| Which text-to-image providers first | Those the key store already knows: OpenAI, then Google Gemini |
| Image to views: an image model asked for a sheet, or a dedicated service | Try both in F3 against Tripo's results |
| Which 3D providers after Tripo | Decided in F3, by quality and terms |
| A remote block's progress: how often to ask the service | Each provider's own advice, else every few seconds |
| Where EDGEmat: New material's `material` goes (found in F1) | Settled 2026-12-30: the block takes a game object and gives it back with the material on |
| What a tool's description of its blocks holds, for F6 | Written once EDGEfab's and EDGEmat's blocks are built by hand and what they need is known |

## Draft 0's questions, answered

| # | Question | The owner's answer (2026-12-23) |
|---|---|---|
| 1 | EDGEfactory and EDGEfab | The second: a separate place where pipelines call EDGEfab, EDGEmat and the rest as steps |
| 2 | Who builds a pipeline | By hand or by an agent over MCP |
| 3 | What a pipeline looks like | A graph on a canvas, with steps in parallel and steps that wait |
| 4 | The first pipeline | Words, to concept art, to views, to a model, to a prop with game materials, in the Shadow Box |
| 5 | AI services | Text-to-image and image-to-3D services such as Tripo; EDGEmat's own image service for new surfaces |
| 6 | Where it runs | In VS Code, with the other EDGE extensions; an agent drives it over MCP |
| 7 | Where results go | To a game object shown in the Shadow Box; this draft adds the results folder beside the pipeline |
