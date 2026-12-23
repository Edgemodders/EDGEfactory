---
title: Design
---

# EDGE<span class="y">factory</span> design

**Draft 0, 2026-12-23.** The repo was set up on the owner's word. This draft holds only the owner's one-line idea, what the platform already has around it, and the questions to settle with the owner before a first phase is planned. Nothing here is decided.

## The idea

The owner's description of the repo (2026-12-23): **"an AI automation and pipeline builder for producing game ready assets from concepts".**

Read plainly, that is three things, each still to be confirmed:

| Part | What it may mean (unverified) |
|---|---|
| A pipeline builder | The modder puts steps in order, from a concept to an asset, and can save the order and run it again |
| AI automation | Some steps are AI services or assistants; a pipeline runs by itself, step after step, and stops where a person should look |
| Game-ready assets | The pipeline ends with files the game loads (a mesh, its materials, an entity, a record), not a picture or a model alone |

## What the platform already has around it

EDGEfactory would stand among tools that each own one kind of work. The closest are:

| Tool | What it does today that a pipeline step might call |
|---|---|
| EDGEfab | Props (and its plan: clothing, bodies, NPC looks). It already **orchestrates** other tools for one asset: words to a model through Tripo, Blender steps, materials through EDGEmat, and the game's files through REDbridge (EDGEfab's docs/plan.md, "The vision") |
| EDGEmat | Materials: from a picture, from a model, generated, applied to parts |
| EDGEwave | Sounds and voices |
| EDGEfx | Effects |
| REDbridge | Reads and writes the game's files: imports a GLB, packs an archive |
| REDnode | The running game: swaps an archive in, spawns an object, takes a picture, so a pipeline can show its result in the game |
| EDGEdeck | Installs and deploys mods |

The tools already share a way of working together, written in EDGEfab's docs/tools-together.md (proposal, 2026-11-04): code packages for steps that must work the same every time, extension APIs and commands inside VS Code, MCP servers for assistants, and REDbridge passed in rather than started. A pipeline builder would likely call the others through those same three ways.

## Questions for the owner

These decide the first phase. Each has a first guess, to confirm or replace.

| # | Question | First guess |
|---|---|---|
| 1 | **EDGEfactory and EDGEfab.** EDGEfab already chains tools to make an asset. Is EDGEfactory the general engine those chains move into (EDGEfab keeps the asset, EDGEfactory runs the steps), or a separate place where the modder builds pipelines that call EDGEfab, EDGEmat and the rest as steps? | The second: EDGEfab stays as it is, and EDGEfactory calls it |
| 2 | **Who builds a pipeline?** The modder by hand (a list or a graph of steps), an assistant from a description, or both | Both: the modder can see and change every step an assistant made |
| 3 | **What does a pipeline look like?** A list of steps, or a graph with branches (one concept, several variants) | A list first, branches later |
| 4 | **The first pipeline.** Which concept to which asset proves the idea, end to end | A prop from words or a picture, into the game through REDnode |
| 5 | **AI services.** Which services, and how the player's keys are kept | The platform's shared key store (REDnode's docs/keys.md), each service named; nothing paid named on Nexus |
| 6 | **Where it runs.** Only in VS Code, or also as an MCP server an assistant drives | Both, as the other EDGE tools: the core with no VS Code imports, an extension, and an MCP server |
| 7 | **Where results go.** A project, EDGEfab's library, a mod in EDGEdeck | Into a project the modder can open in REDcode, with each step's output kept |

## Next

Talk these through with the owner, write the answers here as draft 1, then plan the phases (S1 onward), each ending with a hand test.
