---
title: Pipelines
---

# Pipelines

A pipeline is a file, `<name>.factory.json`: blocks, and the wires between them. The **Pipelines** view in EDGEfactory's side bar lists yours, and a click opens one on [the canvas](canvas.html).

## The Pipelines view

| To | Do |
|---|---|
| Make a pipeline | **New Pipeline...**, the **+** on the view. Choose a folder and a name |
| Make one in a group | The **+** that shows when you point at the group. Give it a name: the file goes in the folder most of the group's pipelines are in. For an empty group that is the open folder, or the Desk with none open |
| Open one | Click it. **Open as Text**, in its right-click menu, opens the file itself |
| Find one in a long list | **Filter...**, the funnel on the view: it keeps the pipelines with every word you type in their name, group or folder, until **Clear the Filter** beside it |
| Take one off the list | Right-click it, **Remove from the List**. Its file stays. Only for a pipeline outside the open folder |

The view lists every pipeline in the folders open in the editor, and each one made or opened elsewhere on this PC, with its folder.

## Groups

| To | Do |
|---|---|
| Make a group | **New Group...**, the folder icon on the view |
| Fill it | Drag pipelines onto it. Ctrl+click chooses several |
| Take a pipeline out | Drag it onto a pipeline in no group |
| Rename or remove a group | Right-click it. Removing a group leaves its pipelines, in no group |

The groups are yours, on this PC. They change nothing in the files, and the Pipelines drawer on the canvas shows the same ones.

## The Desk

The Desk is your own place for pipelines outside any project, on this PC: `%LOCALAPPDATA%\EDGEfactory\desk`. **Make Pipeline...**, in the canvas's right-click menu, can put a pipeline of the blocks selected there. A pipeline block among them stays one block, naming the same file. The new pipeline takes the wires between the blocks, not their results, and the files it names in the folder it came from are named in full.

The Desk is the first group in the Pipelines view while something is on it. Right-click a pipeline there and choose **Delete Pipeline...** to move it, with its results, to the Recycle Bin.

## Results

What a pipeline makes is kept beside it, in the folder `<name>.factory`, with a folder for each block and a note of how each result was made. Nothing there is deleted or written over. Move the two together.

## Embedded pipelines

An embedded pipeline is one block that holds others, only in the pipeline it was made in. Use it to tidy a large pipeline, when you do not mean to use the part again elsewhere. Select the blocks, right-click one, press **Make Pipeline...** and choose **Embed it in this pipeline**.

| What | How |
|---|---|
| Its blocks' results | Stay as they are: nothing runs again. There is one set of results, this pipeline's |
| Open it | Double-click its block. It opens in the same tab, and the way to it is at the top, such as "Crate › Kit". Click a name there to go back, or press Esc with nothing selected |
| Change it | As any pipeline: its changes are this file's, with one undo for all of it. A port with a wire outside shows as wired in there |
| Rename it | **Name**, in its block's settings |
| Its ports | As those of a pipeline from a file, below. An output with a wire outside stays a port when you wire it on inside too |
| Copy it | Copy and paste its block, in this pipeline or into another. Each copy is its own, with no results yet |
| One in another | Works, to any depth. So does a pipeline from a file inside an embedded one |
| Blocks that cannot be one | When a block you did not select takes from one of them and gives to another. The message names it: select it too |
| In the file | `"kind": "pipeline"`, with the name in `settings.name` and its blocks and wires under `pipeline`. Its blocks' ids are used nowhere else in the file |

## Pipelines as blocks

A pipeline can be one block in another. **Pipelines**, on the toolbar at the canvas's left edge, slides out the drawer of pipelines, in the Pipelines view's groups; drag one onto the paper. The pipeline open on the canvas is not in it, and neither is any pipeline that holds it: a pipeline cannot hold itself.

| What | How |
|---|---|
| Its ports | Every input in it with no wire into it, and every output with no wire out of it, named after its block, such as "Text to image: References". Two blocks of one name are told apart by their ids |
| A change to it | Once it is saved, which it is by itself, it gives the block its new ports in every pipeline that holds it |
| Open it | Double-click the block: its canvas shows what the block made, and what you run or pick there is the block's. A strip at the top says so, and **Show Its Own** goes back to the results the pipeline made by itself. Or click the pipeline in the drawer and press **Open**, at the top of its page |
| In the file | `"kind": "pipeline"`, with the file it uses in `settings.file`, relative to the pipeline that holds it |
| Running | The blocks in it run as part of the pipeline that holds it. ▶ on the block runs what in it is not done, and when all of it is, all of it again |
| A Pick in it | Its pictures show on the block, and the run waits there for your choice |
| Its results | What comes out of its ports shows on the block. They are kept with the outer pipeline's results, apart from the pipeline's own, so one used twice has two sets. Open a block to see its set |
| An error in it | Shows on the block with the name of the block inside, and the message names the way to it |
