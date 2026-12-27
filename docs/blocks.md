---
title: Blocks and groups
---

# Blocks and groups

The **Blocks** view in the side bar, and the drawer on the canvas, show the same groups: one for each EDGE tool, those for words, pictures, models and the game, and any you make. In a tool's own group a block is listed without the tool's name; on the canvas its title says it, such as **EDGEfx: Effect**.

## The drawer on the canvas

**Blocks**, on the toolbar at the canvas's left edge, slides the drawer out and in. Drag a block from it onto the paper, or double-click it. A click on a block slides its page out beside the drawer, over the paper, with **Edit the Page...**; a second click or Esc takes it away. Click a group to close or open it; the two buttons at the top, **Expand All** and **Collapse All**, do them all. The box at the top is a filter: it keeps the blocks with every word you type in their name or group, in closed groups too. A block in a hidden group is found by a double-click on the paper. The drawer stays as you left it, in every canvas.

## Filter in the Blocks view

**Filter...**, the funnel on the view, keeps the blocks with every word you type in their name or group. While it is on, the funnel is filled, and a line above the rows says what you typed and how many blocks it keeps. It stays, also after a restart, until **Clear the Filter**, the button beside it. A group you close meanwhile stays closed.

## Groups

| To | Do |
|---|---|
| Make a group | **New Group...**, the folder icon on the Blocks view |
| Fill it | Drag blocks from any group and drop them on it. Ctrl+click chooses several |
| Show or hide groups | **Show Groups...** in the view's **...** menu, a checkmark for each. Or right-click a group: **Hide Group** |
| Rename or remove one of yours | Right-click it. Removing a group puts its blocks back where they came from |

A block is in one group at a time. The groups are yours, on this PC, the same in every folder. Pipelines do not depend on them.

## A block's properties

Choose a block in the Blocks view and the **Properties** view below it shows its name, category and description, kept as you type. **Edit the Page...** there opens its page in a tab.

Point at a block's row and press the gear: its name, its category (the group it is in), a description, and its page. The page is a short guide in markdown, with the preview beside it, and is kept as you type. **Guide**, in the block's settings on the canvas, opens it.

EDGEfactory's own blocks can have another name, description and page too, on this PC. For **Text** and **Note**, a checkbox says whether the text is typed in the block on the canvas or only in its settings; for **Image file**, **Model file** and **Project**, whether a click in the block chooses the file or folder. **Use EDGEfactory's Words** puts the name and description back.

## Blocks of your own

An assistant makes a block from your description, over MCP. **Connect an Assistant (MCP)...** in the Blocks view's **...** menu has a **Connect** row for each assistant found on this PC, with whether it is connected already; a row to copy each one's command or entry; and a JSON entry for any other client. The server runs on this PC when the assistant starts it, and talks to that assistant only: it opens no port and has no keys.

| Assistant | How **Connect** adds EDGEfactory |
|---|---|
| Claude Code, Codex | With the assistant's own command. It is also found in the folder its installer puts it in |
| Claude Desktop, Gemini CLI, Cursor, Windsurf, OpenCode | With an entry in the app's own settings file. The row says which file. Everything else in it stays, and a copy of the file as it was is kept beside it. A file with comments in it, or one that cannot be written, is left as it is, and you can copy the entry instead |

Nothing is changed before you pick a row. Start the assistant again afterwards.

| Tool | What it does |
|---|---|
| `factory_blocks` | Lists the blocks and groups, or gives one block whole |
| `factory_block_create` | Makes a block, in a group you name or in **My Blocks** |
| `factory_block_update` | Changes one of your own blocks. The version before is kept, the newest 20. EDGEfactory's own blocks cannot be changed |

A block of your own does one of two things:

| Kind | What it does | Asked before it runs |
|---|---|---|
| A prompt | Asks the image service for a picture, with the words that come in and the settings filled in | What it costs, as for Text to image |
| A script | Runs a piece of JavaScript on this PC, in a process of its own | Whether you allow this script, with **Read the Script** |

**A script can do what you can:** read and change your files, and use the internet. Allow one only if you trust who wrote it. The yes is for that exact script: when an assistant changes it, you are asked again. It is given no keys.

A change to what a block does puts its results out of date in the pipelines that use it. A pipeline holds a block's name, not the block: on another PC it needs the same block there.

Your blocks are in `%LOCALAPPDATA%\EDGEfactory\blocks`, a folder each. **Delete Block...** in a block's menu moves it to the Recycle Bin.

## Pipelines as blocks

A pipeline can be one block in another: see [Pipelines](pipelines.html#pipelines-as-blocks).
