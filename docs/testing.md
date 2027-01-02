---
title: Tests
---

# Tests

Every test of EDGEfactory, with its steps for running again and each run's result. Hand tests are numbered steps the owner runs; automated checks run with `npm test` and in the **Check** workflow.

## Automated

| Check | What |
|---|---|
| `npm run typecheck` | The extension's types |
| `npm run build` | The bundle |
| `npm test` | Unit tests in `test/` (154 at 0.35.0): the pipeline file, every check, the block catalogue, the changes, the canvas's sums; the runner (order, side by side, failures, Pick, Stop, the spend check, out of date), the results folder, Upscale, OpenAI's and Tripo's calls against a stand-in on this PC; the groups, a person's own blocks and their scripts, and the MCP server as an assistant's client talks to it; an assistant's request as changes, its layout, what its runs ask before they write, and the way in to a window |
| `npm run package`, then `npm run smoke` | Ten parts of about a minute or less each (canvas, blocks, pipes, quick, embedded, judge, models, props, assist, runs), on this PC only: the packaged extension in a VS Code of its own with the REDnode HUD theme, laying out the owner's example with the mouse and the keyboard, then saving, closing and opening it again, and running a second pipeline against a stand-in for the image service; then groups, a block's properties, and a block made and changed over MCP (`tools/smoke/smoke.mjs`). Its blocks folder is its own, never this user's. Pictures in `.vscode-test/smoke/` |

## Hand tests

### F1 Canvas (EDGEfactory 0.1.2)

**Before:** open the EDGEfactory repo in VS Code and press F5 (**Run EDGEfactory**). In the window that opens, open any folder you do not mind a test file in, and press the EDGEfactory icon in the activity bar.

| # | Do | Should see |
|---|---|---|
| 1 | In **Pipelines**, press **New Pipeline...**, name it `crate` and press Create | A canvas opens on graph paper, with the list of blocks on its left. **crate** is in the Pipelines view |
| 2 | Drag these from the canvas's list onto the paper: **Text**, **Text to image**, **Image to views**, **Image to 3D**, **EDGEfab: Make a prop**, **EDGEfab: Game materials**, **Project**, **Add to project**, **Shadow Box** | Each lands where you let go, on the grid. The wheel zooms round the pointer, dragging the paper moves it, **Fit** shows every block |
| 3 | Drag from Text's output dot to Image to 3D's input dot | While you drag, the inputs that fit light up and the rest dim. The wire is refused, and a note says why |
| 4 | Wire them in order: Text, Text to image (Prompt), Image to views, Image to 3D, Make a prop, Game materials (from its **Prop**), Add to project, Shadow Box; and Project into Add to project | Eight wires, coloured by what they carry. No block is marked red |
| 5 | Double-click **Text** and type a description. Press the small settings icon on **Text to image** and choose another size | The panel slides out from the right each time. The words show inside the Text block |
| 6 | Drag a block; Shift+click a second one and drag both; Shift+drag a box round several; press Delete; then Ctrl+Z and Ctrl+Y | Blocks move on the grid with their wires. Delete takes the blocks and their wires; one Ctrl+Z brings all of them back, Ctrl+Y takes them again (Ctrl+Z once more to keep them) |
| 7 | Double-click the bare paper, type `note`, press Enter | A Note block where you double-clicked |
| 8 | Ctrl+S, close the tab, press **crate** in the Pipelines view | Everything as it was: the places, the wires, the settings, the zoom |
| 9 | **Look:** does the canvas read as the EDGE look (graph paper, the HUD colours, EDGEfx's buttons)? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-23 | Claude, by script (`npm run smoke`) | Steps 1 to 8 done by mouse and keyboard, except choosing the size (set by script) and dragging two blocks at once (moved by the arrow key): passed. A dropped block did not appear in 2 of the script's runs that day. 160 drops repeated with the pointer recorded lost none, and the owner's run saw none. The cause is not known; the test window was seen losing the focus to other work on the PC, which may be it. The script now records the pointer and tells it when it happens |
| 2026-12-23 | The owner | **Passed**, all 9 steps |

### F2 Running (EDGEfactory 0.2.0)

**Cost:** about $0.20 of your OpenAI credit in all, by the published prices (steps 3, 5 and 7, up to 4 pictures).

**Before:** press F5 in the EDGEfactory repo (**Run EDGEfactory**), and open a folder you do not mind test files in. Have a PNG or JPEG of your own at hand.

| # | Do | Should see |
|---|---|---|
| 1 | Make a pipeline `run`. Add **Text**, **Text to image**, **Pick** and **Upscale**, wired in that order. Type a description into Text | Text to image and Upscale say they have not run yet, and Pick has nothing to choose from yet |
| 2 | Open **Text to image**'s settings, set **Pictures per run** to 2, then press **Run All** | A question: 2 calls to OpenAI, about $0.09. Press **Cancel**: nothing runs |
| 3 | Press **Run All** again and agree. If REDcode asks whether EDGEfactory may use your OpenAI key, allow it | Text to image counts the seconds, then shows a picture. Pick shows both and waits; Upscale waits for it |
| 4 | Click one of the two in **Pick** | It gets a yellow frame, and Upscale runs by itself and shows it. A double-click on a picture opens it in a tab |
| 5 | Set **Pictures per run** to 1, press the small ▶ on **Text to image** and agree | A third picture. The arrows under it go through all three. Pick has three to choose from |
| 6 | Change the words in **Text**, look at the blocks, then press Ctrl+Z | The three blocks after it say they are out of date or ask for a choice again; Ctrl+Z puts them right again |
| 7 | Add **Image file** with your picture, wire it into **References**, press ▶ on Text to image and agree | Your picture shows in its block. The new picture takes after it |
| 8 | Add an **Upscale** after **Image file**, set 4 times, press its ▶ | It runs with no question and shows the picture. Its settings panel says how it was made |
| 9 | Save, close the tab, open `run` again | Every picture is there |
| 10 | Press the book on the **Pipelines** view | The docs open in a tab of the editor |
| 11 | **Look:** click a block. Do the cut corners and the yellow title bar look right to you? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-23 | Claude, by script (`npm run smoke`), with a stand-in for OpenAI | Steps 2 to 4, 6, 9 and 10 passed, and 8 at 3 times; also Stop and a refused prompt. Not run: a real call to OpenAI, REDcode's key question, references in the editor (step 7) |
| 2026-12-24 | The owner, from 0.2.0 to 0.5.1 as builds came during the run | **Passed**, all 11 steps, with real calls to OpenAI. Step 2's "nothing run yet" note was found cryptic: observation 6 |

### Blocks and groups (EDGEfactory 0.3.0)

**Cost:** nothing at EDGEfactory's services. Steps 6 and 8 use your Claude Code session.

**Before:** press F5 in the EDGEfactory repo (**Run EDGEfactory**) and open a folder you do not mind test files in.

| # | Do | Should see |
|---|---|---|
| 1 | On the **Blocks** view, press the folder icon (**New Group...**), type `Crates`, press Enter | **Crates** on top of the list, with "drag blocks here". EDGEfab and EDGEmat each have a group of their own |
| 2 | Drag **Upscale** onto Crates, then a block from another group | Both are in Crates, and gone from where they were |
| 3 | In the view's **...** menu press **Show Groups...**, take the checkmark off **Game**, then put it back | Game goes from the list at once, and comes back |
| 4 | Point at **Upscale** and press its gear. Change the description. Type a few lines in the **Page** box, the large one at the bottom left, then select one word in it with the mouse and press **B** on the row of buttons above it | A tab with the name, category, description and page. The preview follows as you type, and it says Saved |
| 5 | Open a pipeline with an Upscale in it, open that block's settings and press **Guide** | The same tab, with what you wrote. **Guide** shows only once the block's page has words in it (step 4) |
| 6 | In the **...** menu press **Connect an Assistant (MCP)...**, then **Connect Claude Code**. Start a new Claude Code session and ask: "Make me an EDGEfactory block that takes a few words about a prop and gives three names for it, with a script, no online service" | It says EDGEfactory is connected. After the session made the block, it is in the Blocks view by itself |
| 7 | In a pipeline, wire a **Text** into the new block and press **Run All** | A question whether its script may run. **Read the Script** shows it. After **Allow and Run**, three names show in the block |
| 8 | Go back to the Claude Code session from step 6 and ask: "Change that EDGEfactory block so it gives five names". Then press **Run All** on the pipeline from step 7 | The block says it is out of date. The question comes again, then five names |
| 9 | **Look:** is the properties tab what you had in mind? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-24 | Claude, by script (`node tools/smoke/smoke.mjs blocks`) | Steps 1 to 5, 7 and 8 passed (Guide on the block made over MCP), with the server called by the script in place of an assistant. Not run: Connect Claude Code and a real assistant (6). In one run, beside the unit tests, VS Code's Collapse All did not answer two presses; three runs alone after it had no failure. Found later the same day: the test pointed at the header before the side bar had settled |
| 2026-12-24 | The owner, in 0.3.0 to 0.7.0 | **Passed**, all 9 steps, with Claude Code making and changing the block. Steps 4, 5 and 8 were unclear as written: they say more now. **Guide** shows only once a block's page has words |

### Errors, progress and references (EDGEfactory 0.4.0)

**Cost:** about $0.05 of your OpenAI credit, by the published prices (step 7, one picture).

**Before:** press F5 in the EDGEfactory repo (**Run EDGEfactory**) and open a folder you do not mind test files in. Have two pictures of your own at hand.

| # | Do | Should see |
|---|---|---|
| 1 | Make a pipeline `errors`: **Text** (left empty), **Text to image** and **Upscale**, wired in that order. Press **Run All** | An error message at the bottom right that names Text and why. Text is red, with the reason in red below it. The bar at the bottom says 1 error |
| 2 | Move the paper until Text is out of sight, then press **Show Block** on the message (or **1 error** in the bar) | The canvas goes to Text |
| 3 | Press the ✕ in Text's title bar. Press **Run All** again, then **Clear Errors** at the bottom | Each takes the red away |
| 4 | Click in the text field in the Text block and type `a crate` | You type in the block itself, with no settings panel |
| 5 | Add two **Image file** blocks with your pictures and wire both into **References**. Open **Text to image**'s settings | The two pictures as Image 1 and Image 2, in the order they were wired |
| 6 | Drag Image 2 above Image 1 | They change places. Ctrl+Z puts them back |
| 7 | Change the text to `put the second image on the first`, set the order you want, press **Resume** and agree | A moving line on the block that works and along the top of the canvas; the bar counts the blocks done, in percent. After it, a picture that used the two in your order |
| 8 | Run **Upscale** a second time, then point at the arrows under its picture | **Previous Result** and **Next Result** |
| 9 | Point at **Text** in the Blocks view, press its gear, and take the checkmark off **Type in the block on the canvas** | A click on the text in the block now opens its settings. Put the checkmark back |
| 10 | **Look:** is it plain what went wrong, and where, when a pipeline stops? | Yes or no |
| 11 | From 0.8.1: click in an **Image file** block with no file, and choose a picture. Then click the picture in the block | The file dialog each time, with no settings panel |
| 12 | From 0.8.1: double-click the picture in the block | It opens in a tab, and no dialog comes |

| Run | By | Result |
|---|---|---|
| 2026-12-24 | Claude, by script (`node tools/smoke/smoke.mjs blocks`), with a stand-in for OpenAI | Steps 1, 4, 5 and 6 passed, 2 with **Show Block**, 3 with the ✕, 7 with **Resume** on the block. Not run: a real call with two pictures |
| 2026-12-24 | The owner, in 0.4.0 to 0.8.0 | Steps 1 to 6 and 8 to 10 passed. **7 is open:** the lines on the canvas and the block stood still. Cause: Windows' animation effects are off on that PC, and the page then drew a still line. Since 0.8.1 they move there too, as VS Code's own loading line does |
| 2026-12-24 | Claude, by script (0.8.1), on the same PC with the animations off | Both lines have their moving animation (7); 11 and 12 passed |
| 2026-12-24 | The owner, in 0.11.0 | **Passed**: 7 again, with the lines moving, and 11 and 12. All 12 steps have passed |

### The drawer of blocks (EDGEfactory 0.7.0)

**Cost:** nothing.

**Before:** press F5 in the EDGEfactory repo (**Run EDGEfactory**) and open any pipeline.

| # | Do | Should see |
|---|---|---|
| 1 | Press **Blocks** at the canvas's left edge, twice | The drawer slides away, then out again |
| 2 | Click a group's name in the drawer, then click it again | Its blocks fold away and come back |
| 3 | Press **Collapse All** at the top of the drawer, then **Expand All** | Every group closes, then opens |
| 4 | Collapse All, then type `up` in the box at the top (**Find a block** then, **Filter the blocks** since 0.15.0) | Upscale shows, though its group was closed |
| 5 | Empty the box, open **Images** and drag **Upscale** onto the paper | The block is where you let go |
| 6 | Slide the drawer away, close the pipeline's tab and open it again | The drawer is still away, and Images still the only group open |
| 7 | Click **Upscale** in the drawer, then click it again | Its page slides out to the right of the drawer, over the paper, with **Edit the Page...** (**Write the Page...** when it has none). The second click takes it away |
| 8 | Click it once more, then press Esc | It slides away |
| 9 | **Look:** is the drawer, with the pages, good enough to keep as the way to add blocks? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-24 | Claude, by script (`npm run smoke`) | Steps 1, 2, 3, 5 and 6 passed (5 with every group open), and 7 and 8 in 0.7.0, with a page in markdown drawn safely. Not run: the search with groups closed (4). In one of three runs of 0.10.1 a click on the **Blocks** button was lost, and the drawer stayed; the cause is not known, and the script now records what the page heard |
| 2026-12-24 | The owner, in 0.7.0 to 0.8.1 | **Passed**, all 9 steps. The drawer stays: "Yes" |

### Properties view, books and the fit view (EDGEfactory 0.6.0)

**Cost:** nothing.

**Before:** press F5 in the EDGEfactory repo (**Run EDGEfactory**) and open a folder with a pipeline in it.

| # | Do | Should see |
|---|---|---|
| 1 | Click **Upscale** in the **Blocks** view | The **Properties** view below it shows Upscale's name, category and description, and no page |
| 2 | Change its description there, click **Text**, then click **Upscale** again | Text's own properties, then Upscale's with your words. Pointing at Upscale in the Blocks view shows them too |
| 3 | Press **Edit the Page...** in the Properties view | Upscale's properties tab, with its page |
| 4 | Press the book on the **Pipelines**, **Blocks** and **Properties** views, and the book at the top right of the canvas tab | Each opens a docs page in a tab of the editor. Until the wiki has EDGEfactory's pages, these are the docs site's pages |
| 5 | In a pipeline, zoom in and move the paper, close the tab and open the pipeline again | Every block shows, as **Fit** does |
| 6 | Empty a **Text** block, press **Run All**, then click the red block | Its title bar is red, not yellow |

| Run | By | Result |
|---|---|---|
| 2026-12-24 | Claude, by script (`npm run smoke`) | Steps 1 to 5 passed: the books on the Pipelines view and the canvas tab, and the Properties view's typed words kept. Not run: the Blocks and Properties views' books, and the red title bar (6) |
| 2026-12-24 | The owner, in 0.6.0 to 0.8.1 | **Passed**, all 6 steps |

### Pipelines as blocks (EDGEfactory 0.8.0)

**Cost:** nothing.

**Before:** press F5 in the EDGEfactory repo (**Run EDGEfactory**) and open a folder with two pipelines in it. One of them, the inner one, has **Text**, **Text to image** and **Upscale** wired in that order.

| # | Do | Should see |
|---|---|---|
| 1 | Open the other pipeline. Press **Pipelines** on the toolbar at the canvas's left edge | The Pipelines drawer slides out. It lists the inner pipeline, and not the one open |
| 2 | Drag the inner pipeline onto the paper | One block named after it, with "Text to image: References" as an input and "Upscale: Image" as an output |
| 3 | Wire an **Image file** into its References input, then save | The wire ends on that port. The file has the block as `"kind": "pipeline"` with the inner file's name |
| 4 | Open the inner pipeline, add an **Upscale** with no wires, and save | Back in the other pipeline, the block has the new Upscale's ports too, told apart by their ids |
| 5 | Double-click the pipeline block | The inner pipeline opens in its own tab |
| 6 | Open the inner pipeline, press **Pipelines**, look for the other one | It is not there: it holds this one, and a pipeline cannot hold itself |
| 7 | On the **Pipelines** view, press **New Group...**, name it `Kits`, and drag the inner pipeline onto it | The pipeline is in Kits. The drawer shows the Kits group too |
| 8 | **Look:** are the pipeline block and its ports what you had in mind? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-24 | Claude, by script (`node tools/smoke/smoke.mjs pipes`) | Steps 1 to 5 and 7 passed, the wire's end checked on its port. Not run: 6 (a unit test checks that a block holding the pipeline it is in is marked as a problem) |
| 2026-12-24 | The owner, in 0.8.0 to 0.11.0 | **Passed**, all 8 steps |

### Running a pipeline block (EDGEfactory 0.9.0)

**Cost:** about $0.20 of your OpenAI credit, by the published prices (steps 2 and 5, up to 4 pictures).

**Before:** press F5 in the EDGEfactory repo (**Run EDGEfactory**). Make a pipeline `inner`: **Text** with a few words, **Text to image** set to 2 pictures per run, **Pick** and **Upscale**, wired in that order. Save it. Make another, `outer`, and drag `inner` onto it from the **Pipelines** drawer.

| # | Do | Should see |
|---|---|---|
| 1 | In `outer`, press ▶ on the inner block | The cost question, naming "inner: Text to image", for 2 pictures. Press **Cancel**: nothing runs |
| 2 | Press ▶ again and agree | A moving line on the block. Then both pictures show on it with **Pick: choose one**, and the bar says it waits for your pick |
| 3 | Click one of the two | It gets a yellow frame, and the larger picture shows below it on the block |
| 4 | Wire the block's **Upscale: Image** output into a new **Upscale** in `outer`, and press **Run All** | No question: only the new Upscale runs |
| 5 | Open `inner`, change its words and save. Go back to `outer` | The block says it is out of date. **Run All** asks about the cost, then for a new choice, and goes on to the end |
| 6 | Double-click the inner block. Then press **Show Its Own** in the strip at the top | From 0.11.0: `inner` opens with the results the block made, and the strip says they are from `outer`. Its own blocks have not run: the results are kept with `outer` |
| 7 | In `inner`, empty the **Text** and save. In `outer`, press **Run All** | The block is red and says which block inside is empty. The message names it too |
| 8 | **Look:** is what the pipeline block shows enough to work with? | Yes or no |
| 9 | From 0.10.0: right-click a block and press **Copy**, then right-click an empty place on the paper and press **Paste** | A copy of the block where you clicked |
| 10 | From 0.10.0: select two wired blocks (Shift+click), press Ctrl+X, open another pipeline, point at its paper and press Ctrl+V | They go from the first, and are in the second with their wire |
| 11 | From 0.10.0: select two wired blocks, one of them a pipeline block. Right-click one, press **Make Pipeline...**, name it `Kit`, and choose **Keep the blocks here** | **Desk** at the top of the Pipelines view, with Kit in it. The blocks you selected are still on the canvas |
| 12 | Open Kit | The two blocks with their wire. The pipeline block is still one block |
| 13 | From 0.10.1: select two wired blocks with wires to others, press **Make Pipeline...**, and choose **Replace them with the new pipeline**. Then press Ctrl+Z | One block in their place, with the wires to the others. Ctrl+Z brings the two back |
| 14 | From 0.10.2: with two canvases open, one with a pipeline block and pictures, switch between their tabs a few times | **Look:** do the blocks stay as they are, with no flicker and no red? |

| Run | By | Result |
|---|---|---|
| 2026-12-24 | Claude, by script (`node tools/smoke/smoke.mjs pipes`), with a stand-in for OpenAI | Steps 2, 3 and 6 passed, 5 with the ▶ and Resume; also a refused prompt inside, and a picture wired into its References. Not run: a wire out of the block into another that runs (4; a unit test does it), an empty Text inside (7), a real call |
| 2026-12-24 | Claude, by script (0.10.0) | Steps 9 and 11 passed, 10 within one pipeline, and 12 by the file. 13 in 0.10.1, with one block. Not run: into another pipeline in the editor (a unit test does it) |
| 2026-12-24 | The owner, in 0.11.0 | **Passed**, all 14 steps, with real calls to OpenAI from inside a pipeline block |

### Opening a pipeline (EDGEfactory 0.11.1, the tab's line 0.14.1)

**Cost:** nothing.

**Before:** close the EDGEfactory test window, then press F5 again. Have a pipeline with a few blocks in the folder it opens.

| # | Do | Should see |
|---|---|---|
| 1 | As soon as the Pipelines view lists it, click the pipeline | A line moves at the top of the **Pipelines** view until the blocks show. If it takes over a second, a message says what is opening |
| 2 | **Look:** in the pipeline's tab, is the yellow line that moves along the top, with the words, plain to see while it opens? It shows only when opening takes longer than about a fifth of a second | Yes or no |
| 3 | **Look:** does it come up fast enough now? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-24 | Claude, by script (`node tools/smoke/smoke.mjs pipes`) | 1 passed for the line, in a small folder: blocks after 0.4 to 0.9 s from the click. Not seen: the message, which no opening there took long enough for |
| 2026-12-24 | EDGEweb's nightly run, by script, on 0.12.0 (e1c237e) in EDGEkit | 1 passed. Blocks 0.19 to 0.35 s after the click, in a small folder and in one of 30,000 files, 9 s after the start and at once; the line moved each time. With the page's processor slowed 20 times on purpose, 7.4 s, and the message came 1.5 s after the line and went as the blocks showed. Not tried: a cold disk after a restart. Step 2 is the owner's |
| 2026-12-25 | The owner, step 2, then one question ("is it plain that it is opening, and does it come up faster than before?"), by a picture of an earlier build on EDGEweb's results page | "We should add the usual yellow moving line indicator while it is opening in addition to the text." Changed in 0.14.1. Nothing said on the speed: now step 3, still open |
| 2026-12-25 | Claude, by script, on 0.14.1's style | A page kept busy for 2 s, filmed: the old line, which was cyan, stopped, and with the page busy from the start neither it nor the words showed. The new one is yellow and moves all the time, with the words. Not run: steps 2 and 3, the owner's |
| 2026-12-25 | The owner, steps 2 and 3, asked as one question in EDGEweb's chat ("is the yellow line easy to see, and does it come up fast enough?") and passed on by its session | "Yes". **Passed** |

### Google Gemini (EDGEfactory 0.12.0)

**Cost:** about $0.15 of your Google credit, by the published prices (steps 3, 4 and 5, 3 pictures).

**Before:** close the test window and press F5 again. You need a Google Gemini key whose project has billing turned on (aistudio.google.com): Google makes no pictures on its free tier. Have a pipeline with **Text** wired into **Text to image**, already run with OpenAI.

| # | Do | Should see |
|---|---|---|
| 1 | Open that pipeline | Text to image's result from OpenAI is still there, and not out of date |
| 2 | Open **Text to image**'s settings and set **Provider** to **Google Gemini** | **Resolution** takes **Quality**'s place, and the block is out of date. Setting it back to OpenAI makes the result good again |
| 3 | Set Google Gemini again, 1K, and press **Run All** | A question naming Google Gemini, about $0.03. After a yes, and the key if it has none yet, a picture |
| 4 | Wire two **Image file** blocks into **References**, change the words to `put Image 2 on Image 1`, and run it | A picture that uses the two in that order |
| 5 | Set **Shape** to Wide and **Resolution** to 2K, and run it | A wide picture. The settings panel says how it was made, with Google Gemini and what it cost |

| Run | By | Result |
|---|---|---|
| 2026-12-24 | Claude, by script and unit tests, with a stand-in for Google | 2 and 3 passed; the order of references, the shape and the size sent, the cost, and Google's refusals in words by unit tests. Not run: any real call to Google |
| 2026-12-26 | The owner | Passed, all 5 steps, no notes: the first real calls to Google from EDGEfactory. The Current Tests page's answers |

### Embedded pipelines (EDGEfactory 0.13.0)

**Cost:** nothing, if you use a pipeline that has run. A new picture in step 6 costs what it always does.

**Before:** close the test window and press F5 again. Have a pipeline with results, such as **Text**, **Text to image**, **Pick** and **Upscale**, with a wire to another block after them.

| # | Do | Should see |
|---|---|---|
| 1 | Select two or three wired blocks that have results. Right-click one, press **Make Pipeline...**, choose **Embed it in this pipeline**, and name it `Kit` | One block, Kit, in their place, with the wires to the rest. It shows their results, and is not out of date. Nothing new in the Pipelines view |
| 2 | Double-click Kit | It opens in the same tab: the blocks with their results, and at the top the pipeline's name, then **Kit** |
| 3 | In there, move a block and add another. Click the paper, then press Esc | You are back, with Kit selected |
| 4 | Press Ctrl+Z until the blocks are out again, then Ctrl+Y until Kit is back | Each comes back with its results |
| 5 | Open Kit's settings and change **Name** | The block has the new name, and so has the way at the top when you open it |
| 6 | Change a setting of a block inside, go back, and press ▶ on Kit | Kit runs what is out of date in it, and shows the new result |
| 7 | Save, close the tab and open the pipeline again | Kit is there with its results |
| 8 | **Look:** is making and opening one as easy as you had in mind? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-25 | Claude, by script (`node tools/smoke/smoke.mjs pipes` and `embedded`) and unit tests, with a stand-in for OpenAI | 1 to 4 and 7 passed, 7 by the file saved and one opened from a file written by hand; also an error inside, **Show Block** and **Resume** in there, one embedded in another, and a pipeline from a file in one. 5 by a unit test. Not run: a real call |
| 2026-12-26 | The owner | Passed, all 8 steps, 8 with yes, no notes. The Current Tests page's answers |

### Pictures for a model (EDGEfactory 0.14.0)

**Cost:** about $0.26 of your OpenAI credit by the estimates (steps 1, 2 and 4), and the pictures sent, which the estimates leave out. Step 6 is about $0.05 more, of your Google credit.

**Before:** close the test window and press F5 again. Make a new pipeline.

| # | Do | Should see |
|---|---|---|
| 1 | Wire a **Text** into **Text to image**, write a prop, such as `a rusty blue oil drum with a dented lid`, and run it | A picture of it |
| 2 | Wire its picture into **Image to views** and press ▶ on that block | A question about 1 picture, about $0.11. Then, in a minute or two, one picture cut into four: **Front**, **Left**, **Back** and **Right** |
| 3 | **Look:** double-click it. Is it the same thing from four sides, each side where its name says? | Yes or no |
| 4 | Wire the views into **Edit image**, and a **Text** into **Edit** with a change, such as `the lid is bright red`. Press ▶ on Edit image | The four views again, named, with that change on every side where it shows |
| 5 | **Look:** is the rest of it as it was? | Yes or no |
| 6 | Set Edit image's **Provider** to **Google Gemini** and run it again (leave it out if you have no Google key) | The same change by Google, as its second result; the arrows go between the two |
| 7 | Change the words in the first **Text**, and press **Run All**. Read the question, then press **Cancel** | Three pictures. For Edit image it says "up to": the picture it changes is still to be made. Nothing runs |

| Run | By | Result |
|---|---|---|
| 2026-12-25 | Claude, by script (`node tools/smoke/smoke.mjs embedded`) and unit tests, with a stand-in for both services | 2, 4 and 7 passed with the stand-in's pictures: the names on their quarters, in a Pick too, the words and sizes sent, the prices, a views picture that stays one. Google's change by a unit test. Not run: any real call, so 1, 3, 5 and 6 |
| 2026-12-27 | The owner, on the Current Tests page, EDGEfactory 0.24.0 | All 7 steps passed, with the first real calls for both blocks: the views cost $0.116, and the change $0.120 with OpenAI and $0.067 with Google. **Passed** |

### Filter (EDGEfactory 0.15.0)

**Cost:** nothing.

**Before:** close the test window and press F5 again. Have two or more pipelines in the Pipelines view.

| # | Do | Should see |
|---|---|---|
| 1 | Point at the **Blocks** view's title, press the funnel, **Filter...**, type `image`, and press Enter | Only blocks with that in their name or group. The funnel is filled, and a line above the rows says `Filter "image"` and how many blocks it keeps |
| 2 | Close the group **Images**, press the funnel again and type `up` | Images opens and shows Upscale: a filter opens what its matches are in |
| 3 | Press **Clear the Filter**, beside the funnel | Every group is back, Images still closed. The line and the button are gone |
| 4 | In the **Pipelines** view, filter by a part of one pipeline's name | Only the pipelines with it, with their groups |
| 5 | Filter the Pipelines view by `zzz` | No rows, and the line says that the filter did it. **Clear the Filter** brings them back |
| 6 | On a canvas, type in the box at the top of the **Blocks** drawer, then go to the **Pipelines** drawer and back | It narrows as you type, and each drawer keeps its own words |
| 7 | **Look:** is what a filter does to a list plain at a glance? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-26 | Claude, by script (`node tools/smoke/smoke.mjs embedded`) and unit tests | 1 to 6 passed. Not run: a filter kept across a restart, and 7, the owner's |
| 2026-12-27 | The owner, on the Current Tests page, EDGEfactory 0.24.0 | All 7 steps passed. In 2 the group Images opened and showed Upscale, which the owner finds right, and in 3 it was closed again. That is the rule for a group closed before a filter comes on, and what 2 should have said. **Passed** |

### Quick access and icons (EDGEfactory 0.16.3)

**Cost:** nothing.

**Before:** close the test window and press F5 again. Open a pipeline, with one or more others in the Pipelines view.

| # | Do | Should see |
|---|---|---|
| 1 | **Look:** open the **Blocks** drawer. Does each icon fit its block? | Yes or no; name any that do not |
| 2 | Drag **Text to image** from the drawer onto the toolbar at the left edge, under the line. Then **Text**, and a pipeline from the **Pipelines** drawer | The place lights up while you drag. Each stays there as its icon, and its name shows when you point at it |
| 3 | Drag one of the icons onto the paper | Its block is added where you drop it |
| 4 | Click a block's icon, then click it again | Its page slides out, as from the drawer, then goes. Nothing is added to the paper |
| 5 | Click a pipeline's icon, then the yellow **Open** at the top of its page | It opens in a tab. A double-click on the icon does too, with the page showing for a moment first |
| 6 | Drag an icon above another | A yellow line shows where it goes, and they change places |
| 7 | Right-click an icon, **Remove from Quick Access** | It is gone from the toolbar, and still in its drawer |
| 8 | Close the test window, press F5 again and open a pipeline | The same icons |

| Run | By | Result |
|---|---|---|
| 2026-12-26 | Claude, by script (`node tools/smoke/smoke.mjs pipes`) and unit tests | 2 to 7 passed. Not run: the restart in 8, and 1, the owner's |
| 2026-12-27 | The owner, on the Current Tests page, EDGEfactory 0.24.0 | All 8 steps passed. **Passed** |

### New pipeline in a group (EDGEfactory 0.17.0)

**Cost:** nothing.

**Before:** close the test window and press F5 again. Have a group of your own with a pipeline in it.

| # | Do | Should see |
|---|---|---|
| 1 | In the **Pipelines** view, point at your group and press its **+** | A box asks for the name only, and says which folder the file goes in: the one the group's pipelines are in |
| 2 | Type a name and press Enter | It is in the group at once, and its canvas opens |
| 3 | Do the same on the **Desk** group | It is on the Desk at once |
| 4 | Press **New Pipeline...**, the **+** on the view's title, and make one where you made the one that was slow to show, in Documents | The list goes to it at once, and its row is selected |

| Run | By | Result |
|---|---|---|
| 2026-12-26 | Claude, by script (`node tools/smoke/smoke.mjs pipes`) | 1 to 4 passed: each was listed in under a tenth of a second. On 0.16.3, one made on the Desk with **New Pipeline...** was not listed |
| 2026-12-27 | The owner, on the Current Tests page, EDGEfactory 0.24.0 | 1 to 3 passed. **4 failed:** one made in Documents did not show at once. The list had about 16 rows by then and the view room for about 10, so its row was most likely below those in sight. Since 0.25.1 the view goes to a new pipeline and selects it. 4 is to be run again |
| 2026-12-27 | Claude, by script (`node tools/smoke/smoke.mjs pipes`) on 0.25.1, with 20 pipelines more than fit and one made outside the open folder | 4 passed: scrolled to and selected |
| 2026-12-27 | The owner, on the Current Tests page, EDGEfactory 0.25.1, step 4 | **Passed**, so all 4 steps have |

### Effect pictures (EDGEfactory 0.18.0)

**Cost:** about $0.11 of your OpenAI credit for step 2, and $0.11 more for step 5, which can be left out.

**Before:** close the test window and press F5 again. Make a new pipeline.

| # | Do | Should see |
|---|---|---|
| 1 | Open the **Blocks** drawer and look at the groups **EDGEfab**, **EDGEmat** and **EDGEfx**. Drag **Make a prop** onto the paper, then delete it | The names in the groups do not say the tool's name again. On the paper, the block's title is **EDGEfab: Make a prop** |
| 2 | Wire a **Text** into **Effect picture**, write `a burst of magic with curling sparks`, and press ▶ on Effect picture | A question about 1 picture, about $0.11. In a minute or two the burst plays in the block, again and again, white on black |
| 3 | **Look:** does it play as one smooth motion, from small to faded out? | Yes or no |
| 4 | Wire it into **Upscale** and press ▶ on Upscale | The same burst plays there, free |
| 5 | Wire it into **Edit image**, with a **Text** such as `it swirls like a whirlpool`, and press ▶ on Edit image | A question about 1 picture, about $0.11. The changed burst plays |

| Run | By | Result |
|---|---|---|
| 2026-12-26 | Claude, by script (`node tools/smoke/smoke.mjs canvas` and `embedded`) and unit tests, with a stand-in for OpenAI | 1, 2 and 4 passed with the stand-in's picture: it plays a frame at a time in the block, in Upscale and in a Pick. 5 by a unit test: the words, the picture sent on black, and an effect picture back. Not run: a real call, so 3. Steps 6 and 7, by hand in EDGEfx, are left out since 0.21.0: "Effects in the game" does it |
| 2026-12-27 | The owner, on the Current Tests page, EDGEfactory 0.24.0 | All 5 steps passed, with the first real calls. **Passed** |

### Run from Here (EDGEfactory 0.19.0)

**Cost:** about $0.11 of your OpenAI credit for step 4. The rest is free.

**Before:** close the test window and press F5 again. Make a new pipeline.

| # | Do | Should see |
|---|---|---|
| 1 | Wire an **Image file** with a small picture into **Upscale**, and that into a second **Upscale** | The first Upscale has a new button beside its ▶: a triangle that leads to a box. The second has only ▶ |
| 2 | Press the new button, **Run from Here** | Both run, one after the other |
| 3 | Put a **Pick** between the two. Press **Run from Here** on the first, and choose a picture in the Pick. Then press **Run from Here** once more | The run waits at the Pick and goes on when you choose. The second time it waits again, and does not go on with the picture you chose before |
| 4 | Wire an **Image file** into **Image to views**, and that into **Upscale**. Press **Run from Here** on Image to views | One question, 1 picture, about $0.11. The four views come, and then the larger ones by themselves |
| 5 | **Look:** is it clear which of the two buttons does what? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-26 | Claude, by script (`node tools/smoke/smoke.mjs embedded`) and unit tests, with a stand-in for OpenAI | 1 to 4 passed, 4 with an effect picture in place of the views; also from a pipeline block. Not run: a real call |
| 2026-12-27 | The owner, on the Current Tests page | **Passed**, all 5 steps |

### Connect an Assistant (EDGEfactory 0.23.0)

**Cost:** nothing.

**Before:** close the test window and press F5 again. Step 2 writes to your own Claude Code settings, through its `claude` command; it takes the place of the entry you made in Blocks and groups, step 6. Step 4 writes to the settings file of each app you pick, and keeps a copy of the file as it was beside it.

| # | Do | Should see |
|---|---|---|
| 1 | In the Blocks view's **...** menu press **Connect an Assistant (MCP)...** | A **Connect** row for each assistant on this PC, of Claude Code, Codex, Claude Desktop, Gemini CLI, Cursor, Windsurf and OpenCode. Each says **connected** when it is. Below them a row to copy each one's command or entry, then **Copy a JSON entry** and **Reveal the server file** |
| 2 | Press **Connect Claude Code** | A message says EDGEfactory is connected. Opened again, the row says **connected** |
| 3 | Start a new Claude Code session and ask "Which EDGEfactory blocks are there?" | It lists them, EDGEfx's among them |
| 4 | Press the **Connect** row of each of the other apps you use | A message says EDGEfactory is connected, in which file its entry is, and the name of the copy. Opened again, the row says **connected** |
| 5 | Quit one of those apps, start it again and ask the same | It lists the blocks. What you had connected in that app before still works |

| Run | By | Result |
|---|---|---|
| 2026-12-27 | Claude, by script (`node tools/smoke/smoke.mjs blocks`) and unit tests on 0.23.0, with a settings folder and commands of their own | 1 passed, and 4 for Cursor in the editor and for all five by unit tests; also a file with comments, a read-only one and a folder in its place, which stay as they are. Not run: your own settings files, and 5 |
| 2026-12-26 | Claude, by script (`node tools/smoke/smoke.mjs blocks`) and unit tests on 0.20.0, with a settings folder and commands of their own | 1 passed. 2 by unit tests with stand-in commands: what is run, in which order, and every refusal. Not run: a Connect row in the editor, as that writes your settings, and 3 |
| 2026-12-27 | The owner, on the Current Tests page | **Passed**, all 5 steps, with their own settings |

### Effects in the game (EDGEfactory 0.21.0)

**Cost:** nothing, when you have an effect picture from "Effect pictures". Else about $0.11 of your OpenAI credit for one.

**Before:** close the test window, choose **Run EDGEfactory with EDGEfx** in Run and Debug (Ctrl+Shift+D) and press F5: it runs the EDGEfx from its folder beside this one, which other extensions can ask. Start the game with REDnode and load a save. Open the pipeline with your effect picture.

| # | Do | Should see |
|---|---|---|
| 1 | Wire **Effect picture** into **EDGEfx: Effect**. In its settings choose **Colour** Green, then press ▶ on it | In some seconds your burst plays in the block, green |
| 2 | Wire **Effect** into **EDGEfx: Play in the game** and press ▶ on that | The effect plays in front of V. The block says where, and has a button **Stop the Effect** |
| 3 | **Look:** is what plays in the game the burst from the block, in green? | Yes or no |
| 4 | Press **Stop the Effect** | It stops in the game, and the button goes |
| 5 | Put **EDGEfx: Change effect** between the two: wire Effect into it, and it into Play in the game. Set **Size** 2 and **Colour** Blue, and press ▶ on Play in the game | It plays twice as large, in blue. The picture in Change effect is blue too |
| 6 | In Play in the game's settings turn **Live** on. In Change effect choose **Colour** Red, and press ▶ on **Change effect** only | The red one plays in the game by itself |
| 7 | Lay down another **Effect** with nothing wired into it, choose **Start from** Fire, medium and **Colour** Purple, wire it into a second **Play in the game** and press ▶ on that | The game's fire plays, in purple. The effect of step 6 is gone: one plays at a time |
| 8 | Close the game, then press ▶ on Play in the game | The block turns red and says the game is not running |

| Run | By | Result |
|---|---|---|
| 2026-12-26 | Claude, by script (`node tools/smoke/smoke.mjs embedded` and `blocks`) and unit tests, with a stand-in for EDGEfx; and once with EDGEfx's own code at 207e14b, the real REDbridge and the game's files, with a stand-in for the running game | 1, 2, 4 and 6 passed with the stand-in: the picture plays in its colour and time, the effect is played once, Stop, and Live. With the real EDGEfx: an effect from an effect picture, a copy twice as large in red, the game's fire in blue, and one with no picture were made, one was packed to be played, and all read back. Not run: anything in the running game, so 2 to 8 there |
| 2026-12-27 | The owner, on the Current Tests page | 1 to 5 passed, in the running game. Left: 6 and 7 |
| 2026-12-28 | Claude (EDGEweb's session), by script, EDGEfactory 0.27.0 with EDGEfx 0.1.1 from its folder, the game closed; an Effect from Fire, medium | **8 passed**, twice: the block turned red and said "The game is not running with REDnode.", also with a file left behind by a closed game |
| 2026-12-29 | EDGEweb's session, by script in the running game, EDGEfactory 0.28.0 with EDGEfx 589e164. The pipeline was written to a file and opened, not wired by hand | **7 passed by EDGEweb's run**, and 5 again. 6 in part: with Live on, the new effect played by itself about 2.5 s after ▶ on Change effect, but its flames were pink, with a red light round them. EDGEfactory gives EDGEfx only the colour's name, so this is EDGEfx's to look at. **Left: the colour in 6** |
| 2026-12-29 | EDGEweb's session, by script in the running game, EDGEfactory 0.28.0 with EDGEfx f911039, which put its red right. The pipeline was written to a file and opened, not wired by hand | **6 passed by EDGEweb's run**: with Live on, ▶ on Change effect alone played the new effect about 3 s later, with red flames and red light. So the test has **passed**, all 8 steps |
| 2027-01-02 | EDGEweb's session, by script, EDGEfactory 0.35.0 (e5c7f01) with the released EDGEfx 0.1.1 (packed from its tag v0.1.1) and REDbridge 0.26.0, the game closed. The pipeline was written to a file and opened, not wired by hand | 1, and 5 without Play in the game, passed again, from an **Image file** of 8 by 8 frames: the burst plays in Effect in green, and in Change effect in blue, twice as large in its effect file (3 m from 1.5 m) |

### Variations of an effect (EDGEfactory 0.22.0)

**Cost:** about $0.38 of your OpenAI credit: $0.05 for the design, and $0.11 for each of three motions.

**Before:** close the test window and press F5 again. Make a new pipeline. Steps 1 to 6 need neither the game nor EDGEfx; step 7 needs both, as in "Effects in the game". For step 7, choose **Run EDGEfactory with EDGEfx** in Run and Debug (Ctrl+Shift+D) and press F5: it runs the EDGEfx from its folder beside this one: the installed 0.1.0 is too old.

| # | Do | Should see |
|---|---|---|
| 1 | Wire a **Text** into **EDGEfx: Effect design**, write `a ring of lightning`, and press ▶ on Effect design | A question about 1 picture, about $0.05. The ring stands still in the block, white on black |
| 2 | Lay down two **EDGEfx: Animate effect** blocks and wire the design into both. Write `it spins once around its centre` in one and `it closes on itself to a bright point` in the other, in the blocks themselves | The words stay in the blocks |
| 3 | Wire both into one **Pick**, and press **Run All** | Both wires fit. A question about 2 pictures, about $0.21. Each block plays its own motion, and the Pick shows both and waits |
| 4 | **Look:** is it the same ring in both, moving as you wrote? | Yes or no |
| 5 | Point at each picture in the Pick, then click the better one | The block it came from gets a yellow edge while you point at it. The one you click is framed |
| 6 | Write another motion in the other block and press ▶ on that block | About $0.11. Only that one is made again, and the Pick asks you to choose again |
| 7 | Wire the Pick into **EDGEfx: Effect** and that into **EDGEfx: Play in the game**, choose one in the Pick, and press ▶ on Play in the game | The one you chose plays in the game |

| Run | By | Result |
|---|---|---|
| 2026-12-26 | Claude, by script (`node tools/smoke/smoke.mjs embedded`) and unit tests, with stand-ins for OpenAI and EDGEfx | 1 to 3, 5 and 6 passed, and 7 as far as the effect; also with no motion written in one of the two: it says so, and the other can be picked. Not run: a real call, so 4, and the game |
| 2026-12-27 | The owner, on the Current Tests page, EDGEfactory 0.25.1 | 1 to 6 passed, with the first real calls: the same ring in both, moving as written. Not run yet: 7, which needs the game |
| 2026-12-27 | The owner, in chat, step 7 | Not through yet. Play in the game said "Waiting for its turn" while the Pick before it waited for a choice, which it did not say: put right in 0.26.1. Then the installed EDGEfx, 0.1.0, was too old, as step 7 needs 0.1.1 |
| 2026-12-27 | The owner, on the Current Tests page, step 7, with the game in REDcode's tab | **Passed**, so all 7 steps have. The effect came from the Pick through EDGEfx into the running game |

### Judge (EDGEfactory 0.24.0)

**Cost:** about $0.15 of your OpenAI credit: $0.04 for each of three pictures, and about a cent for each question. Step 7 is a choice of yours, and about $0.05 more with Claude.

**Before:** close the test window and press F5 again. Make a new pipeline. The game is not needed.

| # | Do | Should see |
|---|---|---|
| 1 | Wire a **Text** into **Text to image** and that into a **Judge** (group **Flow**). Write `a rusty vending machine in an alley` in the Text, and set **Pictures per run** of Text to image to 3 | The wires fit. The Judge has a box to write in |
| 2 | Write `the most rust and detail` in the Judge and press its ▶ | One question for both: 3 pictures, about $0.12, and that the Judge looks at up to 3 |
| 3 | Choose **Run Them** and wait | The Judge shows the three, numbered. One is framed, and a sentence below says why |
| 4 | **Look:** is the one it chose the one your words ask for? | Yes or no |
| 5 | Click another of the three in the Judge | That one is framed, and it says "You chose Image ...", with the model's own choice after it. No question comes |
| 6 | Write `the cleanest, simplest one` in the Judge instead and press its ▶ | A question about 1 call, about a cent. The pictures are not made again. A new choice, with its reason |
| 7 | If you have a key for Claude or Google Gemini: choose it as **Provider** in the Judge's settings and press its ▶. Otherwise choose **Skip** | It asks for the key if it has none yet, then chooses, with its reason |

| Run | By | Result |
|---|---|---|
| 2026-12-27 | Claude, by script (`node tools/smoke/smoke.mjs judge`) and unit tests, with stand-ins for all three services | 1 to 3, 5 and 6 passed, and 7 by unit tests; also a file among the pictures, another order, one wired in alone, and refusals. Not run: a real call, so 4 |
| 2026-12-28 | EDGEweb's session, by script in EDGEkit, EDGEfactory 0.28.0, with the first real calls (the owner approved the cost). The pipeline was written to a file and opened, not wired by hand | **Passed by EDGEweb's run**, all 7 steps, the look by its picture: of three vending machines it chose the one with holes rusted through. 7 with Claude. About $0.16 |

### Auto-save (EDGEfactory 0.25.0)

**Before:** save the pipelines you have open with Ctrl+S, close the test window and press F5 again. Nothing here costs anything.

| # | Do | Should see |
|---|---|---|
| 1 | Open a pipeline and move a block. Do not press Ctrl+S | The dot on the tab, where its × is, comes and goes away again after about a second |
| 2 | Write a few words in a **Text** block, pause for two seconds, then go on writing | The words go on where you were, and the dot goes away by itself |
| 3 | Wait two seconds and close the tab | It closes without asking to save |
| 4 | Open the pipeline again | The block is where you moved it, with all your words |
| 5 | Remove a block, wait two seconds, then press Ctrl+Z | It is back, with its wires |

| Run | By | Result |
|---|---|---|
| 2026-12-27 | Claude, by script (`node tools/smoke/smoke.mjs canvas`) | A choice, words and a move are saved by themselves; typing and a drag go on through a save; undo goes back past three of them. Not run: the owner's |
| 2026-12-27 | The owner, on the Current Tests page | **Passed**, all 5 steps |

### Run On (EDGEfactory 0.26.0)

**Cost:** about $0.08 of your OpenAI credit: $0.04 in step 1 and again in step 4.

**Before:** close the test window and press F5 again. Make a new pipeline.

| # | Do | Should see |
|---|---|---|
| 1 | Wire a **Text** into **Text to image**, and that into **Upscale**. Write a few words, and press ▶ on Text to image | The picture comes. Upscale does not run, and under the picture is a button, **Run On: Upscale** |
| 2 | Press **Run On: Upscale** | Only Upscale runs, with no question, and the button goes |
| 3 | Wire Upscale's picture into a second **Upscale** | The button is now on the first Upscale. Text to image has none |
| 4 | Press ▶ on Text to image again | A new picture, and its button says **Run On: 2 blocks**. Pointing at it names them |
| 5 | **Look:** is it plain now what ▶ does and what Run On does? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-27 | Claude, by script (`node tools/smoke/smoke.mjs judge`) and unit tests, with a stand-in for OpenAI | 2 passed, from a Judge to Upscale, and where the button is and is not, by unit tests. Not run: 1, 3 and 4 as written, and 5, the owner's |
| 2026-12-27 | The owner, on the Current Tests page | **Passed**, all 5 steps |

### Yes or No (EDGEfactory 0.27.0)

**Cost:** about $0.07 of your OpenAI credit: a picture for $0.04, and two or three questions of about a cent each.

**Before:** close the test window and press F5 again. Make a new pipeline.

| # | Do | Should see |
|---|---|---|
| 1 | Wire a **Text** into **Text to image**, and that into a **Yes or No** (group **Flow**). Wire its **Yes** into an **Upscale** and its **No** into a second one | The wires fit |
| 2 | Write `a red sports car on a street` in the Text and `Is there a car in this picture?` in the Yes or No. Press **Run All** | One question for both: 2 calls, up to about $0.05 |
| 3 | Choose **Run Them** and wait | The Yes or No shows the picture, a sentence that begins with "Yes:", and **Yes** framed. The Upscale on Yes has its picture. The other is dim and says "Skipped: Yes or No said Yes" |
| 4 | Click **No** in it | It says "You said No", with the model's own answer after it. Now the first Upscale is skipped, and under the Yes or No is **Run On: Upscale** |
| 5 | Press **Run On: Upscale** | The second Upscale runs, with no question |
| 6 | Write `Was this picture taken on a Tuesday?` in it instead, press **Run All** and choose **Ask It** | Most likely "Not sure:", with why, and "Choose Yes or No to go on". The Upscales say they wait for you. If the model says No instead, choose **Skip** |
| 7 | Click **Yes** | The run goes on: the first Upscale has its picture, and the second is skipped |
| 8 | **Look:** is it plain at a glance which way it went, and why? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-27 | Claude, by script (`node tools/smoke/smoke.mjs judge`) and unit tests, with a stand-in for OpenAI | 1 to 7 passed, with a picture from a file instead of a made one; also one inside a pipeline block, answered there, several things at once, one question after another, and ways that meet again in a Pick. Not run: a real call, and 8, the owner's |
| 2026-12-28 | EDGEweb's session, by script in EDGEkit, EDGEfactory 0.28.0, with the first real calls (the owner approved the cost). The pipeline was written to a file and opened, not wired by hand | **Passed by EDGEweb's run**, all 8 steps, the look by its picture. It was not sure whether a picture was taken on a Tuesday, and waited. About $0.05. The words "Skipped: ..." were faint on the dimmed block: at full strength since 0.28.1 |

### Image to 3D (EDGEfactory 0.28.0)

**Cost:** 60 Tripo credits, and about $0.15 of your OpenAI credit for the picture and its four views.

**Before:** close the test window and press F5 again. Make a new pipeline. The game is not needed. Your Tripo key is the one EDGEfab uses, if REDcode's Keys has it; otherwise the block asks for it.

| # | Do | Should see |
|---|---|---|
| 1 | Wire a **Text** into **Text to image**, that into **Image to views**, and that into **Image to 3D** (group **3D**). Try a wire from Text to image straight to Image to 3D too | The first three fit. The last is refused, and says to put an Image to views between |
| 2 | Write `a small wooden supply crate with metal corners, on a plain background` in the Text. Press **Run All** | If EDGEfab has not asked already: which Tripo plan your key is on. Then one question for 3 calls: about $0.15 and 60 Tripo credits, with how many credits you have left |
| 3 | Choose **Run Them** and wait for Image to 3D | The picture, then its four views. Then Image to 3D says how far it is, such as "Making the shape: 40%" |
| 4 | While it says "Making the shape", press **Stop** | It stops, and the block says "Begun before and not fetched yet" |
| 5 | Press ▶ on Image to 3D | A question for 20 credits, for the texture only. Choose **Make It**. It goes on with the same shape, and in a few minutes shows a picture of the model |
| 6 | Open its settings and look below them | "By Tripo", 60 credits, and that it was made on a paid plan |
| 7 | **Look:** is it the crate from the four views? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-28 | Claude, by script (`node tools/smoke/smoke.mjs judge`, since 0.29.0 `models`) and unit tests, with a stand-in for Tripo | 1 to 6 passed, with a picture from a file and on the free plan, which the block says; also too few credits, a model that could not be fetched, a task Tripo gave up on, and going on after the editor was closed. Not run: a real call, and 7, the owner's |
| 2026-12-30 | EDGEweb's session, by script in a test editor, EDGEfactory 0.29.2 (2417cec), with the owner's stored keys: the first real calls to Tripo from here, 60 credits, and about $0.15 of OpenAI. Two of the wires came from the pipeline's file | **Passed by EDGEweb's run**, all 7 steps, 7 from pictures: the same planks, metal corners and battens, and the word on the front only. Stop was pressed twice by a slip of the script, and going on cost nothing more. Not seen: the question about the Tripo plan, which was set already |

### Models in their blocks (EDGEfactory 0.29.0)

**Cost:** nothing.

**Before:** close the test window and press F5 again. Make a new pipeline. The game is not needed. For a model, take any GLB: EDGEfab keeps those it made in `%LOCALAPPDATA%\EDGEfab\desk`, under each prop's `source\raw`. Choose `original.glb`: the file with the prop's own name has no colours in it.

| # | Do | Should see |
|---|---|---|
| 1 | Lay down two **Model file** blocks (group **Inputs**). Click in each and choose a GLB | Each shows a picture of its model, with its colours |
| 2 | Click the picture in one | A yellow frame round it |
| 3 | Drag in it, then scroll over it | It turns with the mouse and comes nearer. The block and the paper stay where they are |
| 4 | Click the picture in the other | That one turns now. The first is a picture again, as you left it |
| 5 | Double-click the one that turns, then press Esc | It is seen as at first, then it is a picture again |
| 6 | Click the file's name under a picture | The dialog to choose another file. Press Cancel |
| 7 | **Look:** does turning it feel right, in speed and direction? | Yes or no |

A model from **Image to 3D** does the same: try it at the end of that test.

| Run | By | Result |
|---|---|---|
| 2026-12-29 | Claude, by script (`node tools/smoke/smoke.mjs models`) and unit tests, with a box with a texture; and once with a model Tripo made for EDGEfab (20 MB, its picture in half a second) | 1 to 6 passed; also a file that is no model, the arrow keys, and Image to 3D's model with a stand-in for Tripo. Not run: 7, the owner's |
| 2026-12-29 | EDGEweb's session, by script in EDGEkit, EDGEfactory 0.29.0 (cf844e6), with the owner's drum and crate from EDGEfab's Desk | **Passed by EDGEweb's run**, all 7 steps, 7 from pictures: the side held follows the mouse, down brings the top forward, and a drag across the whole picture is half a turn. Found: the file with the prop's own name shows white, since it has no colours in it; since 0.29.1 the block says so, and "Before" above names `original.glb`. And New Pipeline in a folder that cannot be written said nothing; since 0.29.1 it does |

### Make a prop and Add to project (EDGEfactory 0.30.0)

**Cost:** nothing.

**Before:** close the test window and press F5 again. REDcode must be on in it, with the game's folder set. The game is not needed. For a model, take any GLB: EDGEfab keeps those it made in `%LOCALAPPDATA%\EDGEfab\desk`, under each prop's `source\raw`; choose an `original.glb`. For a project, take one that may change, or make a new one: a prop goes into it.

| # | Do | Should see |
|---|---|---|
| 1 | Wire a **Model file** into **EDGEfab: Make a prop**, that into **Add to project**, and a **Project** into it too. Choose the GLB and the project's folder | The wires fit, and no block says "Comes in a later version" |
| 2 | Open Make a prop's settings. Write a **Name**, and the thing's real height in **Height in metres**. Press its ▶ | "Preparing it for the game", for up to half a minute. Then the model in the block, and its size under it |
| 3 | Press ▶ on **Add to project** | It says what it does, step by step. Then "Added in", with the project's name and the entity's path. A model from Tripo takes two to three minutes |
| 4 | Look in the project's folder, under `source\archive`, the project's name, `props` | A folder with the prop's name, with a `.mesh`, an `.ent` and its materials |
| 5 | Change the height in Make a prop, then press ▶ on **Add to project** | Both run, with no question. It says "Replaced in", and much sooner, as the materials are kept |
| 6 | Copy the Add to project block (Ctrl+D), wire the same prop and project into the copy, and press its ▶ | It asks before it replaces the prop, since this block did not put it there. Press **Cancel**: the block is red and says that the prop was left as it is |
| 7 | **Look:** in Make a prop, click the model and turn it. Does it stand upright, as it should in the game? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-30 | Claude, by script (`node tools/smoke/smoke.mjs props`) and unit tests, with a box with a texture and a stand-in for REDcode; and once outside the editor with the real REDbridge, into a scratch project: a small crate in 5 s, and a 24 MB model from Tripo in 27 s for the prop and 191 s for the project, and 4 s for the second time | 1 to 6 passed, with the question from a prop of somebody else's; also without REDcode, a folder that is no project, and a stop half way. Not run: in the editor with the real REDcode, and 7, the owner's |
| 2026-12-30 | EDGEweb's session, by script, EDGEfactory 0.33.0 with the real REDcode (main 385fd3f) and REDbridge 0.25.0, made-up projects and a made-up lamp | **All 7 passed by EDGEweb's run.** 7 from pictures: upright, the shade on top |

### Project: Pack (EDGEfactory 0.31.0)

**Cost:** nothing.

**Before:** REDcode's part is not released, so take REDcode from its folder: close the test window, choose **Run EDGEfactory with REDcode** at the top of the editor's **Run and Debug** view, and press F5. When the game has REDnode, this REDcode also updates its own small REDnode package in the game (0.5.0 to 0.5.1), as an update of REDcode does. Have two WolvenKit projects at hand, one of them small and yours to change. They are only read by the blocks.

| # | Do | Should see |
|---|---|---|
| 1 | Add a **Project** and choose the small project's folder. Open its settings and set **Action** to **Pack** | It is called **Project: Pack**, has **Add** and **Mod**, and keeps the folder |
| 2 | Press its ▶ | "Packing", then the mod's name and how many files are in it. No question about cost |
| 3 | Press **Open Folder** in the block | The mod's folder opens, with `archive\pc\mod` and the project's archive in it |
| 4 | Drag **Project: Pack** from the drawer's **Game** group and choose the other project. Wire the first one's **Mod** into its **Add**, and press **Run All** | Only the second one runs. It says one mod, from both projects by name |
| 5 | Put a copy of any file in the small project's `source\archive`, come back to the window, and press **Run All** | Both blocks were out of date, and both pack again, with one file more. Take the copy out again after |
| 6 | Set the first block's **Action** to **Give the folder**, then press Ctrl+Z | It is a Project again, and a note says that a wire was taken off. Ctrl+Z brings back the action and the wire |
| 7 | **Look:** does the second block tell you all you want to know about the mod? | Yes or no |

| Run | By | Result |
|---|---|---|
| 2026-12-30 | Claude, by script (`node tools/smoke/smoke.mjs props`) and unit tests, with a stand-in for REDcode; and once outside the editor with REDcode's own packing code from its main and the real REDbridge: two scratch projects, 33 files and 37 MB in 2.7 s, with a tweak beside the archive and a file that both had | 1, 2, 4, 5 and 6 passed. Not run: in the editor with the real REDcode, 3's press (the button is there), and 7, the owner's |
| 2026-12-30 | EDGEweb's session, by script, EDGEfactory 0.33.0 with the real REDcode (main 385fd3f) and REDbridge 0.25.0, made-up projects and a made-up lamp | **All 7 passed by EDGEweb's run.** "Packing" was too quick to be seen with 6 files. The mark on coming back to the window in 5 was not caught; seen the same day by this repo's smoke test: the block whose project changed is out of date, and no other |

### Shadow Box (EDGEfactory 0.32.0)

**Cost:** nothing.

**Who:** steps 1 to 5 the owner, or EDGEweb's run in a test session from the owner, as the block writes into the game; step 6 EDGEweb's run, with no game.

**Before:** close the test window and press F5 again (**Run EDGEfactory** is enough). Start the game with REDnode and load a save, somewhere quiet. The Shadow Box (0.1.11) is in your game already. Lay out a pipeline: **Model file** into **EDGEfab: Make a prop**, that into **Add to project**, and a **Project** into it too. Choose any model (EDGEfab keeps those it made in `%LOCALAPPDATA%\EDGEfab\desk`, each an `original.glb` under its prop's `source\raw`) and a WolvenKit project that may change. REDcode must be on. Each run of the block writes one file into the game, `edgefactory_preview.archive` in `archive\pc\mod`.

| # | Do | Should see |
|---|---|---|
| 1 | Drag **Shadow Box** from the drawer's **Game** group and wire **Add to project** into it. Press its ▶ | "Asking the game". In the game, a request from EDGEfactory: press F10 and allow it |
| 2 | Look at the game | The prop stands in the black room. The block says that it is in the Shadow Box |
| 3 | **Look:** drag to turn it. Is it the thing from the block, upright, with its colours? | Yes or no. If it is nearly white, move **Lamp** on the panel in the game well to the left first |
| 4 | Press Esc in the game. In **Make a prop** change the height to twice as much, and press ▶ on **Shadow Box** | It is made, added and shown again, twice as high, with no request in the game |
| 5 | Write a **Title** in the block's settings and press ▶ | Only the Shadow Box runs. The title is on the panel in the game |
| 6 | Close the game and press ▶ on **Shadow Box** | The block is red and says to start the game with REDnode and load a save |

| Run | By | Result |
|---|---|---|
| 2026-12-30 | Claude, by script (`node tools/smoke/smoke.mjs props`) and unit tests, with a stand-in for the game; and once outside the editor with the real REDbridge and that stand-in: a prop from a Tripo model, 32 files and 37 MB, in 1.7 s | 1, 5 and 6 passed, as far as they are in the editor; also a no from the player, a box that closes again, an object that is gone and a stop. Not run: anything in the game, which is the owner's |
| 2026-12-30 | EDGEweb's session, by script, EDGEfactory 0.33.0 with the real REDcode (main 385fd3f) and REDbridge 0.25.0, made-up projects and a made-up lamp | **6 passed by EDGEweb's run**, with no game to be found. 1 to 5 are left for the owner |
| 2026-12-31 | EDGEweb's session in the running game (2.51, REDnode 0.107.2, Shadow Box 0.1.12), on the owner's yes: the made-up lamp's archive as the block packs it, put in through EDGEdeck and shown by EDGEweb, not from the block | The look asked in 3 passed for this lamp: upright, the foot brown and the shade yellow, as in its model. The file loads and the object is right in the game. Not run: the block itself in the game, so 1 to 5 stay the owner's. Seen: at the box's own lamp (4000) both parts were nearly white, and their colours could be judged at 60 |
| 2027-01-01 | EDGEweb's session, EDGEfactory 0.34.0 (7d139d5) with REDcode 9081db6 and the real game (REDnode 0.107.4, Shadow Box 0.1.17), in a test session from the owner | **1 to 5 passed by EDGEweb's run**, all from the block: made, added and shown in 11 s; upright with its colours at the box's own lamp; twice as high in 8.5 s; a new title in 4.5 s. Not seen: the game's question to allow EDGEfactory, which did not come (it may have been allowed already). Found: the block's sentence on the mouse was joined badly, and said that Esc leaves when the box may not take the mouse, where Esc opens the game's menu; and Make a prop took more than six minutes for a model of 79 parts and 240 pictures. Both put right in 0.34.1, where that model takes 19 s in VS Code's engine, by script |

### New material (EDGEfactory 0.33.0)

**Cost:** about 5 cents for one picture from OpenAI, in step 1. The rest is free.

**Who:** step 1 the owner (the spending, and the yes to the key); 3 and 6 the owner or EDGEweb's run in a test session from the owner; 2, 4 and 5 EDGEweb's run too, with a picture from a file and no game.

**Before:** close the test window and press F5 again (**Run EDGEfactory** is enough). Take the pipeline from **Shadow Box**, with its prop in a project. For steps 3 and 6 the game runs with REDnode and a save loaded.

| # | Do | Should see |
|---|---|---|
| 1 | Drag **Text** and, from the **EDGEmat** group, **Material picture** onto the canvas. Write "rusty steel plate" in Text, wire it into **Words** and press ▶ on Material picture. Agree to the cost | A flat square picture of rusty steel, with no objects and no shadows |
| 2 | Drag **New material** between **Add to project** and **Shadow Box**. Wire the picture and Add to project into it, and its **Game object** into Shadow Box. Press its ▶ | It says what it does, for a minute or so with a prop of several parts. The block then shows the prop in rusty steel, and says which parts it is on |
| 3 | **Look:** press ▶ on **Shadow Box**. In the game, is the prop in rusty steel, with its own shape and bumps still there? | Yes or no |
| 4 | Look at the text under **Add to project**. If it names parts, write one of them in New material's **Part** and press ▶ on New material. With a prop of one part, change **Repeats** to 8 instead | Only that part is rusty and the others are as they were; or the rust is finer. No picture is paid for again |
| 5 | Write "nose" in **Part** and press ▶ | The block is red and says which parts there are. Empty **Part** again |
| 6 | Change **Shine** to Glossy and turn **Metal** on. Press ▶ on **Shadow Box** and agree | New material runs, then the Shadow Box. The prop shines like metal in the game |

| Run | By | Result |
|---|---|---|
| 2026-12-30 | Claude, by script (`node tools/smoke/smoke.mjs props`) and unit tests, with stand-ins for the service, REDcode and the game; and outside the editor with the real REDbridge: a prop of six parts from a Tripo model, all six in 64 to 75 s and one in 34 s | 1, 2, 4 and 5 passed, as far as they are in the editor; also two materials one after the other, a part given back, a material from elsewhere and its files in the Shadow Box's archive. Not run: a real picture from a service, and anything in the game |
| 2026-12-30 | EDGEweb's session, by script, EDGEfactory 0.33.0 with the real REDcode (main 385fd3f) and REDbridge 0.25.0, made-up projects and a made-up lamp | **2, 4 and 5 passed by EDGEweb's run**, with a stone picture from a file: both parts in 8 s, one in 4 s. 1, 3 and 6 are left for the owner |
| 2027-01-01 | EDGEweb's session, as for the Shadow Box above | **3 and 6 passed by EDGEweb's run**, and 2 again, with a rust picture from a file: on both parts of a lamp and of a crate, which keep their edges and bumps; with Glossy and Metal a bright highlight on the steel. 1 not run: the cost was agreed to, then REDcode asked whether EDGEfactory may read the OpenAI key for good, which is the owner's to answer. Nothing was spent |

### An assistant lays out a pipeline (EDGEfactory 0.34.0)

**Cost:** nothing. Do not press ▶: nothing in this test needs a run.

**Before:** close the test window and press F5 again (**Run EDGEfactory**). Leave that window open through step 6. Use a new Claude Code session, outside that window or in it.

| # | Do | Should see |
|---|---|---|
| 1 | In the Blocks view's **...** menu press **Connect an Assistant (MCP)...**, then **Connect Claude Code**, though it says **connected** already. Then start a new Claude Code session | A message says EDGEfactory is connected. This gives Claude Code the new tools |
| 2 | Ask it: "Make me an EDGEfactory pipeline called drum that turns a description of a rusty oil drum into a prop in my project." Allow the EDGEfactory tools if it asks | A canvas **drum** opens in the test window with every block in view, wired from the words to **Add to project**. None is red. Nothing runs, and no price is asked. Claude Code says what is left for you, such as your project's folder |
| 3 | **Look:** is it laid out so that you can follow it from left to right? | Yes or no |
| 4 | Click the canvas and press Ctrl+Z once, then Ctrl+Y once | All the blocks go at once, and all come back |
| 5 | Change the words in **Text** yourself. Ask: "What does drum say in its Text now, and what is still missing in it?" | It says your new words, and what is still missing |
| 6 | Ask: "Put an Upscale between the picture and the views in drum." | An **Upscale** comes between the two, the blocks after it move to the right, and the wires go through it |
| 7 | Close the test window, and any other with EDGEfactory in it. Ask: "What is in drum?" | It says EDGEfactory is not open, and to open VS Code |

| Run | By | Result |
|---|---|---|
| 2026-12-31 | Claude, by script (`node tools/smoke/smoke.mjs assist`) and unit tests, with the script in the assistant's place | 2, 4, 5 and 6 passed; also a request that cannot be done whole, which changes nothing, a pipeline put in another as a block, and by unit tests 7 and a wrong token. Not run: a real assistant, which writes its own requests, and 1, as that changes your settings |

### An assistant runs a pipeline and picks (EDGEfactory 0.35.0)

**Cost:** about $0.13 of your OpenAI credit, for three pictures in step 3.

**Before:** close the test window and press F5 again (**Run EDGEfactory**). The game is not needed.

| # | Do | Should see |
|---|---|---|
| 1 | In the Blocks view's **...** menu press **Connect an Assistant (MCP)...**, then **Connect Claude Code**, though it says **connected** already. Then start a new Claude Code session | A message says EDGEfactory is connected. This gives Claude Code the new tools |
| 2 | Ask it: "Make me an EDGEfactory pipeline called worn: a description of an old crate, three pictures of it, a Pick, and an Upscale of the one picked. Then run it, and pick the one that looks most worn." Allow the EDGEfactory tools if it asks | The canvas **worn** opens. Then VS Code asks about 3 calls to OpenAI, with the price and "An assistant started this run". Do not answer yet: within half a minute Claude Code says that VS Code waits for you |
| 3 | Press **Make 3 Pictures**. If Claude Code stopped, tell it "I said yes" | The pictures come in the block and in the Pick. Claude Code picks one, says which and why, and Upscale runs on with it, with no more questions |
| 4 | **Look:** is the one it picked the most worn of the three? | Yes or no |
| 5 | Ask: "Make three more." When VS Code asks the price, press **Cancel** | Nothing runs. Claude Code says that you said no, and does not ask again by itself |
| 6 | Ask: "Add an EDGEfx effect made from the picture in worn, and play it in the game." | VS Code asks "Let an assistant's run write into your project or the game?", and names **EDGEfx: Play in the game**. Press **Cancel**: nothing runs, and Claude Code says so |

| Run | By | Result |
|---|---|---|
| 2027-01-01 | Claude, by script (`node tools/smoke/smoke.mjs runs`) and unit tests, with the script in the assistant's place and stand-ins for OpenAI and EDGEfx | 2, 3, 5 and 6 passed with the stand-in's pictures; also the yes to writing, a pick in a run started by hand, which asks first, and a picture of a 3D model. Not run: a real assistant, which looks and chooses for itself, and any real call |

The owner's observations while testing and using it:

| # | Date | Observation | Answer |
|---|---|---|---|
| 1 | 2026-12-23 | The Blocks view needs Expand All and Collapse All as hover buttons on its header | Built in 0.1.1; both pressed by script, as expected. The owner has not seen it yet |
| 2 | 2026-12-23 | After making the crate pipeline, the Pipelines view never showed it | Found: the test window had no folder open, the file went to Documents, and the view listed only an open folder's files. Since 0.1.2 it also lists every pipeline made or opened on this PC, with its folder, and **Remove from the List** in its menu. By script with a file outside the open folder: listed. The owner has not seen it yet |
| 3 | 2026-12-23 | The docs button on the Pipelines view must open as the other tools' do: the integrated browser first, then the Simple Browser, then the system browser | Built the same day with EDGEmap's `openPage` (`src/browser.ts`), and written into CLAUDE.md as a rule. In the next build (F2's) |
| 4 | 2026-12-23 | Give the blocks the docs theme's angular edges, as its buttons have, and perhaps a bright yellow title bar on the block selected, as REDnode's windows | Built in 0.2.0, to try: F2's step 11 asks |
| 5 | 2026-12-24 | A group for each EDGE tool, groups of one's own, groups on and off in the **...** menu; MCP tools that make and change blocks; a gear on a block's row for its properties and page | Built in 0.3.0: "Blocks and groups" above. The request spoke of two kinds of hover icon and described one, the gear; the other is asked about |
| 6 | 2026-12-24 | F2's step 2, with no words in Text: "nothing run yet" at the bottom of the window was cryptic. Asked for: a message that goes to the block, a red block with its reason, a way to clear it, Resume, a working line, progress for the whole run, "Previous Result", typing in the Text block, and the references in a numbered order that can be changed | Built in 0.4.0: "Errors, progress and references" above |
| 7 | 2026-12-24 | New groups and dragging between groups were not found in 0.3.0: looked for in the canvas's own block list, they were in the Blocks view | The owner found them. With a Blocks view that can be searched, filtered and dragged from onto the canvas, the canvas needs no list of its own: Dragging onto the canvas must stay, and VS Code gives a plain drag from a side bar tree to a page only with Shift held. The owner's choice, to try: keep the canvas's list as a drawer. Built in 0.5.0 |
| 8 | 2026-12-24 | While testing 0.5.0: a red title bar on a selected block with an error; a pipeline opened again at the fit zoom; a book on the Blocks view for its wiki page (a reminder: the page does not exist yet); a Properties view for the block chosen in the Blocks view, without the page; the Pipelines view's book to that view's own page, the main docs from a book on the side bar's own header in EDGEkit, and a book on the canvas tab for the canvas's page | Built in 0.6.0: "Properties view, books and the fit view" above. The wiki has no EDGEfactory pages before a first release, so the books open the docs site until then (`src/docsPages.ts`) |
| 9 | 2026-12-24 | Pipelines as blocks: drag a pipeline onto the canvas as one block with its loose inputs and outputs as ports, a double-click opens it, a Pipelines button and drawer on the canvas's toolbar, and New Group... on the Pipelines view, reflected in the drawer | Planned with the owner the same day: the block, the drawer and the groups first (0.8.0, "Pipelines as blocks" above), then running, with an inner Pick's choices shown on the block |
| 10 | 2026-12-24 | A click in the Image file block should bring the file dialog at once, as a setting, in place of opening its settings first | Built in 0.8.1 for Image file, Model file and Project, on unless the block's properties turn it off: "Errors, progress and references", steps 11 and 12 |
| 11 | 2026-12-24 | The Pipelines view's book needs a page of its own: it opened EDGEfactory's front page | Built in 0.9.0: a **Pipelines** page and one for the canvas, on the docs site until the wiki has them at the first release |
| 12 | 2026-12-24 | The canvas has a right-click menu with Cut, Copy and Paste that does nothing | VS Code gives every page that menu, and the canvas did not answer it. Since 0.10.0 the three work on the blocks selected, from the menu and with their keys: "Running a pipeline block", steps 9 and 10. The menu no longer comes where there is nothing to cut or paste (the toolbar, the drawers' lists) |
| 13 | 2026-12-24 | A **Make Pipeline** entry in that menu: a new pipeline of the blocks selected, its name asked for, stored on the Desk; a pipeline block among them is not affected | Built in 0.10.0: "Running a pipeline block", steps 11 and 12. EDGEfactory had no Desk: it has one now, as the other EDGE tools |
| 14 | 2026-12-24 | Make Pipeline should also offer to replace the blocks with the new pipeline block, keeping the wires to the rest | Built in 0.10.1, as a second question after the name: "Running a pipeline block", step 13 |
| 15 | 2026-12-24 | On switching tabs, pipeline blocks flicker with red lines for a moment, and other blocks change their look too | Seen by filming the window by script: one picture with red in each switch and each opening. The page was made again on every switch, and since 0.8.0 the pipelines' ports came after the blocks. Since 0.10.2 a canvas keeps its page behind another tab, and a new page draws its blocks once everything is there: no red in any picture. "Running a pipeline block", step 14 |
| 16 | 2026-12-24 | After a run, a pipeline block shows its result, but the pipeline opened from it by a double-click shows none on its blocks | The results are the outer pipeline's, and the inner canvas looked only at its own. Since 0.11.0 a pipeline opened from its block shows that block's results, runs and picks there, with a strip to go back to its own: "Running a pipeline block", step 6 |
| 17 | 2026-12-24 | The first pipeline clicked in a new window was empty for a second or two: show that it is busy | Filmed by script: the tab is empty while VS Code makes the page. Since 0.11.1 the Pipelines view's line moves meanwhile, a message comes after a second, and the page itself has a line and words until its blocks are drawn. The canvas also no longer waits for the search of the open folder for pipelines, which only the drawer needs: "Opening a pipeline" above |
| 18 | 2026-12-25 | Make Pipeline should also make an embedded pipeline: no file of its own, only in the pipeline it was made in and with only that one's state, for parts not meant to be used again | Built in 0.13.0: "Embedded pipelines" above. Its blocks keep their results, so it needs no switch between two sets |
| 19 | 2026-12-25 | The usual yellow moving line while a pipeline opens, in addition to the text | The tab had a line since 0.11.1, but cyan, and it stood still or did not show while the page was busy. Yellow and always moving since 0.14.1: "Opening a pipeline", step 2 |
| 20 | 2026-12-26 | ▶ on Image to views did not run the Upscale after it: does ▶ run only its own block, or what comes after too? | Its own block, and what that one needs before it. What comes after runs with its own ▶, or with **Run All**. Said on the canvas's docs page since 0.18.0; for a block and all after it, the owner said yes the same day to **Run from Here**, built in 0.19.0 |
| 21 | 2026-12-26 | In the drawer's groups for EDGEfab and EDGEmat the blocks need not say the tool's name again; the laid block keeps it. And blocks for EDGEfx, to test pipelines with | Built in 0.18.0: "Effect pictures" above. Effect picture works; the three others since 0.21.0, when EDGEfx had its API: "Effects in the game" |
| 22 | 2026-12-26 | Keep an effect's design apart from its motion: describe the motion in two or three blocks side by side, see each play, and pick the best or change one | Built in 0.22.0, in the simplest way that fits EDGEfx: "Variations of an effect" above |
| 23 | 2026-12-27 | Three blocks for the build list: Project's action Pack, for mods made of several REDcode projects; one that has an agent choose the best of its inputs by a prompt; one that sends the flow through yes or no by a prompt | The order agreed the same day. Judge built in 0.24.0: above. The other two are in the build plan, "On the list" |
| 24 | 2026-12-27 | An Upscale wired after Text to image did not run once the picture was made | Its results show it ran 15 seconds after the picture, so most likely by its own ▶: the ▶ of a block does not run what comes after it (as in 20). **Run from Here** and **Run All** do. The second time this was not clear, so a **Run On** button under a result was proposed; the owner said yes, and it is built in 0.26.0: "Run On" above |
| 25 | 2026-12-27 | A pipeline being edited should save itself every so often | Built in 0.25.0: "Auto-save" above |
| 26 | 2026-12-27 | A new pipeline made in Documents still does not show at once | Most likely its row was below those in sight. Since 0.25.1 the view goes to it and selects it: "New pipeline in a group", step 4 |
| 27 | 2026-12-27 | A block for the game itself, with the game shown in it on the canvas, to see an effect's result there, and its picture to shrink and grow without changing the game's resolution | On the list in the build plan, as **Game**. REDcode's way keeps the real window over a tab and does not scale, so a live picture drawn in the block is proposed |
| 28 | 2026-12-27 | Play in the game says "Waiting for its turn" and nothing happens | It waited for the choice in the Pick before it, which was asked again after a new motion. Since 0.26.1 a waiting block says what for: "Waiting for you to choose in Pick", or "Waiting for" the block that runs |
| 29 | 2026-12-29 | Asked: may the canvas move aside when a block's settings would cover it? "Go with your recommendations" | Built in 0.29.2: it moves just enough, and goes back when they are closed, unless the canvas was moved meanwhile. By script (`models`): as expected. Passed by EDGEweb's run too, 2026-12-30, on 0.29.2 (2417cec) |
