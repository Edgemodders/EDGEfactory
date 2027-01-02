# EDGE<span class="y">factory</span> docs

EDGEfactory is an AI automation and pipeline builder for Cyberpunk 2077: on a canvas, a creator or an assistant lays out the steps from a concept to concept art to a finished game asset, and runs them. It is in early development. There is nothing to install yet.

| Document | What it covers |
|---|---|
| [Pipelines](pipelines.html) | The Pipelines view, groups of pipelines, and a pipeline used as a block in another |
| [The canvas](canvas.html) | Laying a pipeline out, running it, and what to do when something goes wrong |
| [Blocks and groups](blocks.html) | Groups in the block list, a block's properties and page, and blocks an assistant makes for you |
| [Working with an assistant](assistants.html) | Connecting Claude Code, Codex and others, having one lay out a pipeline, run it and choose, and who can reach your pipelines |
| [Design](design.html) | The canvas, the blocks, how a pipeline runs, agents, the pipeline file, and the phases |
| [Build plan](build-plan.html) | How F1 is built, the patterns to copy from the other EDGE tools, and what each later phase builds on |
| [Tests](testing.html) | Every test, with its steps for running again |
| [Dev setup](dev-setup.html) | Building, packaging and releasing EDGEfactory |
| [Changelog](changelog.html) | What changed in each release |

## Roadmap status

As of 2027-01-01. Each phase ends with a hand test, by the owner or by EDGEweb's run.

| Phase | Status |
|---|---|
| S0 Repo | Done 2026-12-23: the scaffold, the workflows, the brand and the design's draft 0 |
| The design | Done: draft 1 written and agreed with the owner on 2026-12-23, with phases F1 to F6 |
| F1 Canvas | Done 2026-12-23 (EDGEfactory 0.1.2), the owner's hand test passed ([Tests](testing.html)): the paper, the palette, blocks, wires, the settings panel, save and open |
| F2 Running | Done 2026-12-24 (EDGEfactory 0.2.0), the owner's hand test passed ([Tests](testing.html)): the runner, takes, the local blocks and Text to image |
| Blocks and groups | Done 2026-12-24 (EDGEfactory 0.3.0), asked for by the owner during F2's test; the owner's hand test passed ([Tests](testing.html)): groups, properties and pages, and blocks made by an assistant over MCP, which is a part of F5 done early |
| Errors and progress | Done 2026-12-24 (EDGEfactory 0.4.0), asked for by the owner during F2's test; the owner's hand test passed ([Tests](testing.html)): errors on their blocks, Resume, progress, typing in the block, and the order of references |
| The drawer of blocks | Done 2026-12-24 (EDGEfactory 0.5.0, a block's page beside it in 0.7.0), asked for by the owner; the hand test passed ([Tests](testing.html)) |
| Properties view and books | Done 2026-12-24 (EDGEfactory 0.6.0), asked for by the owner while testing; the hand test passed ([Tests](testing.html)) |
| Pipelines as blocks | Done 2026-12-24 (EDGEfactory 0.8.0 the block, its drawer and pipeline groups; 0.9.0 running; 0.10.0 Make Pipeline and the Desk; 0.11.0 opened from its block), asked for by the owner; the hand tests passed ([Tests](testing.html)) |
| Embedded pipelines | Done 2026-12-26 (EDGEfactory 0.13.0), asked for by the owner; the hand test passed ([Tests](testing.html)) |
| Google Gemini | Done 2026-12-26 (EDGEfactory 0.12.0), Text to image's second service; the hand test passed ([Tests](testing.html)) |
| Filter | Built 2026-12-26 (EDGEfactory 0.15.0), the owner's rule for every EDGE tool: a Filter on both side bar lists and in the drawers; the hand test passed 2026-12-27 ([Tests](testing.html)) |
| Quick access and icons | Built 2026-12-26 (EDGEfactory 0.16.0): the owner's idea, blocks and pipelines kept on the canvas's toolbar, and an icon for every block; the hand test passed 2026-12-27 ([Tests](testing.html)) |
| New pipeline in a group | Built 2026-12-26 (EDGEfactory 0.17.0): the owner's request, with a new pipeline on the Desk listed at once; the hand test passed 2026-12-27, its last step on 0.25.1 ([Tests](testing.html)) |
| Run from Here | Built 2026-12-26 (EDGEfactory 0.19.0), agreed with the owner: a block and every one after it, in one run; the hand test passed 2026-12-27 ([Tests](testing.html)) |
| Connect an Assistant | Built 2026-12-26 (EDGEfactory 0.20.0), the owner's pattern for every EDGE tool: Claude Code and Codex; Claude Desktop, Gemini CLI, Cursor, Windsurf and OpenCode since 2026-12-27 (EDGEfactory 0.23.0); the hand test passed 2026-12-27 ([Tests](testing.html)) |
| F3 Images to a model | Done 2026-12-30, not released; its plan agreed 2026-12-25. Edit image and Image to views built (EDGEfactory 0.14.0), the hand test passed 2026-12-27. Image to 3D built 2026-12-28 (EDGEfactory 0.28.0), passed by EDGEweb's run 2026-12-30. A model turns in its block since 2026-12-29 (EDGEfactory 0.29.0), passed by EDGEweb's run 2026-12-29 ([Tests](testing.html)) |
| EDGEfx's blocks | Done 2026-12-29, not released. They need EDGEfx 0.1.1, released 2027-01-01. Effect picture built 2026-12-26 (EDGEfactory 0.18.0), the hand test passed 2026-12-27 ([Tests](testing.html)). Effect, Change effect and Play in the game built 2026-12-26 (EDGEfactory 0.21.0) on EDGEfx's API, the hand test passed 2026-12-29. Effect design, Animate effect and a Pick among several blocks built 2026-12-26 (EDGEfactory 0.22.0), the hand test passed 2026-12-27 |
| Judge | Built 2026-12-27 (EDGEfactory 0.24.0), the owner's idea: a model chooses the best of several results by what you write; passed by EDGEweb's run 2026-12-28 ([Tests](testing.html)) |
| Auto-save | Built 2026-12-27 (EDGEfactory 0.25.0), the owner's request: a pipeline saves itself a second after each change; the hand test passed 2026-12-27 ([Tests](testing.html)) |
| Run On | Built 2026-12-27 (EDGEfactory 0.26.0), agreed with the owner: a finished block offers to run what comes after it; the hand test passed 2026-12-27 ([Tests](testing.html)) |
| Yes or No | Built 2026-12-27 (EDGEfactory 0.27.0), the owner's idea: a model answers your question about what comes in, and the flow goes one way or the other; passed by EDGEweb's run 2026-12-28 ([Tests](testing.html)) |
| F4 Into the game | In progress; its plan agreed 2026-12-30. Make a prop and Add to project built 2026-12-30 (EDGEfactory 0.30.0), and Project: Pack the same day (EDGEfactory 0.31.0; it needs REDcode 0.10.21, which is not released), the Shadow Box (EDGEfactory 0.32.0) and New material (EDGEfactory 0.33.0); the hand tests passed, but for one step of the last ([Tests](testing.html)). Next: Game materials |
| Game | Planned, the owner's idea of 2026-12-27: a live picture of the running game in a block |
| F5 Agents | Built 2027-01-01, not released; its plan agreed 2026-12-31. An assistant reads, makes and changes pipelines on the canvas since 2026-12-31 (EDGEfactory 0.34.0), and runs them, looks at the results and picks since 2027-01-01 (EDGEfactory 0.35.0); both hand tests to run ([Tests](testing.html)) |
| F6 Tool blocks | Planned: other tools' blocks |

EDGEfactory is not affiliated with CD Projekt RED. Source code and issues: [github.com/Edgemodders/EDGEfactory](https://github.com/Edgemodders/EDGEfactory)
