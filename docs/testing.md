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
| `npm test` | Unit tests in `test/` (20 at F1): the pipeline file read and written, every check, the block catalogue, the changes, new ids, the canvas's sums, and S0's three |
| `npm run package`, then `npm run smoke` | About 40 seconds, on this PC only: the packaged extension in a VS Code of its own with the REDnode HUD theme, laying out the owner's example with the mouse and the keyboard, then saving, closing and opening it again (`tools/smoke/smoke.mjs`). Pictures in `.vscode-test/smoke/` |

## Hand tests

### F1 Canvas (EDGEfactory 0.1.1)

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
| 2026-12-23 | Claude, by script (`npm run smoke`) | Steps 1 to 8 done by mouse and keyboard, except choosing the size (set by script) and dragging two blocks at once (moved by the arrow key): passed. In one of the runs while the script was being written a dropped block did not appear; it was not seen again in five runs after it, and its cause is not known. If a drop ever does nothing, say so |
| | The owner | Not run |

The owner's observations while testing and using it:

| # | Date | Observation | Answer |
|---|---|---|---|
| 1 | 2026-12-23 | The Blocks view needs Expand All and Collapse All as hover buttons on its header | Built in 0.1.1; both pressed by script, as expected. The owner has not seen it yet |
