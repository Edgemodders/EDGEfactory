---
title: The canvas
---

# The canvas

A [pipeline](pipelines.html) opens as graph paper. Blocks stand on it, and wires carry what one makes into the next, from left to right.

## Laying it out

| To | Do |
|---|---|
| Add a block | Drag it from the **Blocks** drawer at the left edge, or double-click the paper and search |
| Add a pipeline as one block | Drag it from the **Pipelines** drawer |
| Wire two blocks | Drag from an output on the right of a block to an input on the left of another. The ports it fits light up. A wire that does not fit is refused, with the reason |
| Take a wire out | Drag it off its input, or click it and press Delete |
| Change a block's settings | The settings button in its title bar, or double-click the block |
| Write in a **Text** block, or choose an **Image file**'s picture | Click in the block |
| Choose several blocks | Shift+click, or Shift and drag a box |
| Copy, cut and paste them | Ctrl+C, Ctrl+X and Ctrl+V, or the right-click menu. The wires between them come too, and they go into another pipeline as well; their results do not. They land where the pointer is |
| Make a pipeline of them | Right-click one of them, **Make Pipeline...**, and choose what they become: one [embedded](pipelines.html#embedded-pipelines) in this pipeline, a pipeline of its own on [the Desk](pipelines.html#the-desk) with its block here in their place, or one on the Desk with the blocks left as they are. Then give it a name. Ctrl+Z brings the blocks back |
| Open an embedded pipeline, and go back | Double-click its block. The way to it is at the top: click a name there, or press Esc with nothing selected |
| Copy them beside themselves, or remove them | Ctrl+D, Delete |
| Move and zoom | Drag the paper; the wheel; **Fit** shows every block |
| Undo, redo, save | Ctrl+Z, Ctrl+Y, Ctrl+S |

## Running

| To | Do |
|---|---|
| Run what is not done | **Run All**. Branches run side by side |
| Run one block again, for another result | The ▶ in its title bar |
| Go through a block's results | The arrows under its picture. The one shown goes on to the blocks after it |
| Choose among results before going on | A **Pick** block: the run waits there for your click |
| Stop | **Stop**, or the ■ on a block. What is already made is kept |

A call to a paid service asks first, with how many calls and about what they cost. A change to a block's words or settings marks the blocks after it out of date; undoing the change makes them good again.

## When something goes wrong

The block with the error turns red, with the reason below it, and a message has **Show Block**. Put it right and press **Resume**, on the block or in the bar at the bottom: what is done does not run again. The ✕ on the block, or **Clear Errors**, takes the red away.

## Text to image's services

**Provider**, in the block's settings, says whose image model is asked. Each needs a key of your own, kept in REDcode's Keys when REDcode is installed.

| | OpenAI | Google Gemini |
|---|---|---|
| Model | `gpt-image-2.6-sunburst` | `gemini-nano-banana-3` |
| Shape | Square, wide or tall | The same |
| Its own setting | **Quality**, from low to maximum | **Resolution**: 1K, 2K or 4K |
| One picture costs about | $0.04 at medium quality | $0.03 at 1K, $0.05 at 2K, $0.11 at 4K, and usually a cent or less for what the model thinks first |
| Free tier | None | None for pictures: the key's project needs billing turned on |
| Reference pictures | Any number the service takes | 14 at most |

The prices are the services' own, read in December 2026, and may change. The question before a run gives the estimate, and a result's settings panel says what it cost by what the service counted. EDGEfactory asks Google not to store what is sent. Google puts an invisible mark (SynthID) in each picture it makes.

## The order of reference pictures

**Text to image** takes any number of pictures at **References**. Its settings list them as Image 1, Image 2 and so on, in the order they are sent, so the words can name them. Drag them to change the order.
