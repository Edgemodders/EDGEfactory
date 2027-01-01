---
title: Assistants
---

# Working with an assistant

An AI assistant you already use, such as Claude Code or Codex, can lay out and change pipelines on your canvas, run them, look at what comes out and choose, and make new blocks for you. You tell it what you want in your own words. What a run costs, and what it puts in your project or your game, is asked of you.

## Connect one

**Connect an Assistant (MCP)...** is in the Blocks view's **...** menu. It has a **Connect** row for each assistant found on this PC, with whether it is connected already; a row to copy each one's command or entry; and a JSON entry for any other client.

| Assistant | How **Connect** adds EDGEfactory |
|---|---|
| Claude Code, Codex | With the assistant's own command. It is also found in the folder its installer puts it in |
| Claude Desktop, Gemini CLI, Cursor, Windsurf, OpenCode | With an entry in the app's own settings file. The row says which file. Everything else in it stays, and a copy of the file as it was is kept beside it. A file with comments in it, or one that cannot be written, is left as it is, and you can copy the entry instead |

Nothing is changed before you pick a row. Start the assistant again afterwards.

## Ask for a pipeline

Keep EDGEfactory open in VS Code, and ask, such as:

- "Make me an EDGEfactory pipeline that turns a description into a prop in my project."
- "Put an Upscale between the picture and the views in crate."
- "What is still missing in crate?"

| What | How |
|---|---|
| Where it works | On the canvas, which opens and shows it. A new pipeline goes on [the Desk](pipelines.html#the-desk), unless you name a folder |
| Undo | One Ctrl+Z takes back everything it did in one go. It is saved by itself, as your own changes are |
| Where blocks go | In a row, in the order of their wires, on nothing that is there. A block put between two moves those after it to the right |
| When something in a request cannot be done | None of it is done, and the assistant is told why |
| What it leaves to you | What only you have, such as a file or your project's folder, unless you name it. It cannot turn on **Live** in Play in the game |
| EDGEfactory is not open | The assistant says so. It can still look at blocks and make new ones |

## Have it run a pipeline

Ask, such as:

- "Run crate, and pick the one that looks most worn."
- "Make three more of the concept pictures in crate. Keep the views as they are."
- "Go on from the picture I picked in crate."
- "Stop crate."

It runs on your canvas, where you watch it, as if you had pressed ▶. The assistant looks at the results, as small pictures, and at a 3D model as its block shows it. At a **Pick** it chooses, and the run goes on. You can choose another afterwards, as always.

These questions come up in VS Code, and only you can answer them. The assistant is told whether it was a yes:

| Question | When |
|---|---|
| What the run costs | Before every run of an assistant's that calls a paid service, also when **Spend Without Asking** lets small runs of yours go on |
| What it writes into your project or the game | Before every run of an assistant's with **Add to project**, **New material**, **Project: Pack**, **Shadow Box** or **Play in the game** in it. It says what goes where. Runs you start yourself are not asked about |
| Whether a script may run | The first time a block's script runs, and again when it has changed, as for a run of yours |
| Whether to replace something in your project that the block did not put there | As for a run of yours |

Allowing the tool in the assistant is not a yes to any of these. A question left open waits for you, and the assistant says that it does.

| What | How |
|---|---|
| A **Yes or No** that is not sure | You answer it, on the canvas |
| What a **Judge** chose | Only you can overrule it |
| **Live** in Play in the game | When you have turned it on, each new effect plays by itself, also one an assistant's run made |
| A run you started | The assistant may choose in a **Pick** it stops at. When something after the Pick goes into your project or the game, you are asked first |
| A block that waits to write into your project or the game | The assistant cannot change what it writes until the run has ended or is stopped |

## What it can use

| Tool | What it does |
|---|---|
| `factory_read` | Lists your pipelines, or tells one whole: its blocks, wires and settings, what is missing or wrong, and for an open one how each block stands and what it made, in words. Named a block, it looks at that one's results: the pictures, made smaller, or the 3D model as the block shows it |
| `factory_edit` | Makes a pipeline, or changes one, in one go |
| `factory_run` | Runs blocks, with what comes after them if you like, or all that is not done; waits for a run, or stops it |
| `factory_pick` | Chooses a result in a **Pick**, or which of a block's results goes on |
| `factory_blocks` | Lists the blocks and groups, or gives one or more blocks whole |
| `factory_block_create` | Makes a block, in a group you name or in **My Blocks** |
| `factory_block_update` | Changes one of your own blocks. The version before is kept, the newest 20. EDGEfactory's own blocks cannot be changed |

Blocks it makes are in [Blocks of your own](blocks.html#blocks-of-your-own).

## Who can reach your pipelines

The assistant starts EDGEfactory's MCP server on this PC and is the only one that talks to it. The server has no keys and opens no network port. It reaches your open pipelines through a named pipe of Windows, which each VS Code window with EDGEfactory makes for itself. Every request must carry a long random token, made new for each window and kept in your own user folder (`%LOCALAPPDATA%\EDGEfactory\windows`) until the window closes. A program that runs as you can read that file, as it can read your other files. Other users of the PC cannot, unless your user folder has been opened to them.

An assistant reads the words in your pipelines and the names of the files in them, and looks at the pictures of the blocks it asks for, also one from your PC that an **Image file** block names. It sends what it reads and sees to the service behind it, as with anything else you show it. Your keys are never in an answer to it.
