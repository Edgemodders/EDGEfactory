# Changelog

What changed in each EDGEfactory release, for players and modders. Each release takes its notes from its section here: the GitHub release, the Marketplace's changelog tab and the version's changelog on the Nexus Mods page.

How to keep it (the Edgemodders convention):

- With each change a player would notice, add a line under **Unreleased**, in its group: **New**, **Changed**, **Fixed** or **Other**. One change per line. Leave out test-only changes.
- Before a release, rename **Unreleased** to `## <version> (<date>)` and start a new empty **Unreleased** above it.
- Links are full URLs.
- Each released section has a short **Nexus summary** under its heading, written by hand in an HTML comment (GitHub, the Marketplace and the docs site hide it), because Nexus shows each line as one plain entry in a small field and cannot edit a posted changelog. Each line starts with `New:`, `Changed:`, `Fixed:`, `Removed:`, `Other:` or `Needs:`, has no markdown, at most 120 characters; at most 12 lines. Nothing on Nexus names a paid service (`tools/nexus-words.mjs` stops the release). `node tools/release-notes.mjs <version> --nexus` prints it with a Full changelog link, and stops when it is missing or breaks a rule; the release workflow uses it:

  ```
  <!-- nexus
  New: one short line per change
  -->
  ```

## Unreleased

**New**

- The canvas: a pipeline file (`<name>.factory.json`) opens as graph paper. Drag blocks from the list, or double-click the paper to search for one, and wire them from output to input. A wire that does not fit is refused, with the reason.
- 26 blocks to lay a pipeline out with, from words and pictures to a 3D model, a prop with game materials, an effect and the Shadow Box. Those that run today: Text, Image file, Model file, Project, Text to image, Edit image, Image to views, Image to 3D, Make a prop, Add to project, Project: Pack, Shadow Box, Material picture, New material, Effect design, Animate effect, Effect picture, Effect, Change effect, Play in the game, Pick, Judge, Yes or No and Upscale. The rest say that they come later.
- **EDGEfx: Effect design** draws what an effect looks like from words, and **EDGEfx: Animate effect** has it move as you write in the block. Lay down several side by side, see each play, and choose with one **Pick**, which now takes wires from any number of blocks.
- A block that waits says what for, such as "Waiting for you to choose in Pick".
- **Judge** has an AI model choose the best of what is wired into it, by what you write in the block, such as `the more detailed one`. It says why, and only that one goes on; click another to overrule it. With your own key for OpenAI, Google Gemini or Claude.
- **Image to 3D** makes a model with textures from the four sides of a thing, with your own Tripo key. The question before it says how many credits it takes and how many you have. It says how far it is, and one that was stopped or cut off is fetched later and not paid for twice. A model made on Tripo's free plan says that it cannot go in a released mod.
- **EDGEfab: Make a prop** prepares a model for the game: at the height you give, standing on its base, with levels of detail. **Add to project** builds it into a WolvenKit project, with its materials and an entity to place. It asks before it replaces a prop it did not put there. It needs REDcode.
- **Project: Pack** packs a WolvenKit project into a mod, and several projects into one mod when you wire them together. It packs again only when a file in one of them changed. **Project** has an **Action** in its settings to switch to it. It needs REDcode 0.10.21.
- **New material** makes a picture into a material of the game and puts it on a prop in your project, on all of it or on the parts you name. The prop's own bumps stay, and its block shows the prop with the material on. **Material picture** draws such a picture from words. New material needs REDcode.
- **Shadow Box** shows a prop in the running game, by itself in a black room, where you turn it with the mouse. It puts one small archive in the game for that, `edgefactory_preview.archive`, only when you run the block. It needs REDcode, REDnode and EDGEfab's Shadow Box.
- A 3D model shows in its block, in **Model file**, **Image to 3D**, **Make a prop** and **Add to project**. Click it, then drag to turn it and scroll to come nearer; Esc leaves it as a picture.
- A block's settings no longer lie over the block: the canvas moves aside, and goes back when you close them.
- **Yes or No** asks an AI model your question about what is wired into it, such as `is there a car in this picture?`. What came in goes on through **Yes** or **No**, and the blocks on the other way are skipped at no cost. Click Yes or No to answer yourself; when the model is not sure, the run waits for you.
- **EDGEfx: Effect picture** draws an effect from words, as 64 frames of one motion, and plays it in the block. It is made with OpenAI or Google Gemini, with your own key.
- **EDGEfx: Effect**, **Change effect** and **Play in the game**: EDGEfx makes an effect from an effect picture, a picture of yours or one of the game's effects, changes it, and plays it in the running game until **Stop the Effect**. With **Live** on, each new effect plays by itself. The block shows the effect's picture playing, in its colour. They need EDGEfx 0.1.1 or newer.
- The blocks are in a drawer that slides out from the canvas's left edge, with the **Blocks** button there. A click on a group closes or opens it; **Expand All** and **Collapse All** do them all. Every canvas keeps it as you left it. A click on a block in it slides its page out beside it, over the paper.
- A pipeline can be a block in another: drag it from the **Pipelines** drawer, on the canvas's left toolbar, onto the paper. Its loose ends, each input with no wire into it and each output with no wire out of it, are the block's ports, and they follow changes to it. A double-click on the block opens it, with the results it made there. It runs as part of the pipeline it is in: its blocks count in the cost question and the progress, a Pick in it is chosen on the block, and its results are kept with the outer pipeline's.
- **New Group...** on the Pipelines view: drag pipelines into groups of your own. The Pipelines drawer shows the same groups. The **+** on a group makes a new pipeline in it: it asks only for the name.
- Cut, Copy and Paste on the canvas, from the right-click menu or with Ctrl+X, Ctrl+C and Ctrl+V: the blocks selected, with the wires between them, into the same pipeline or another.
- **Make Pipeline...** in the canvas's right-click menu makes a pipeline of the blocks selected, under a name you give it. It goes on the **Desk**, your own place for pipelines outside any project, at the top of the Pipelines view. The blocks on the canvas stay as they are, or the new pipeline takes their place as one block, with the wires to the rest.
- **Embedded pipelines**: **Make Pipeline...** can also put the blocks selected inside one block that is only in this pipeline, with no file of its own. They keep their results. A double-click opens it in the same tab, with the way back above it.
- Each block's settings slide out from the right. Undo and redo are the editor's own.
- A pipeline saves itself a second after each change. Undo goes back past it, and the setting **EDGEfactory: Auto Save** turns it off.
- The side bar lists the pipelines in the open folder and those you made or opened elsewhere, with **New Pipeline...**, which goes to the new one in the list, and every block, with **Expand All** and **Collapse All**.
- **Quick access**: drag a block or a pipeline from its drawer onto the canvas's left toolbar, under the line, and it stays there as an icon, on every canvas. Drag it from there onto the paper. A click shows its page; a pipeline's has **Open**, for its own tab. Drag the icons to change their order; **Remove from Quick Access** is in the right-click menu.
- Every block has an icon of its own, beside its name in the drawers and in the search on the paper. Pipelines share one, and so do blocks of your own.
- **Filter...** on the Pipelines and Blocks views, the funnel, keeps the rows with every word you type in their name or group; for a pipeline, its folder too. A line above the rows says what it is and how many it keeps, also after a restart, until **Clear the Filter**. The canvas's drawers have the same filter in a box at the top.
- **Connect an Assistant (MCP)...** connects Claude Code, Codex, Claude Desktop, Gemini CLI, Cursor, Windsurf and OpenCode, whichever are on your PC, and says which are connected already. For the last five it adds its entry to the app's settings file, and keeps a copy of the file as it was.
- **Run** on a block, **Run from Here** for it and every block after it, **Run On** under a result for what comes after it alone, **Run All** and **Stop**. Branches run side by side, an error stops only its own branch, and a change marks what comes after it out of date.
- An error turns its block red with the reason below it, and a message names it with **Show Block**. The ✕ on the block, or **Clear Errors**, takes it away. Put it right and **Resume**, on the block or for the whole pipeline: what is done does not run again.
- A line moves on a block that works, and along the top of the canvas, with how much of the run is done.
- The text of a **Text** or **Note** block can be typed in the block itself, or only in its settings: a checkbox in the block's properties.
- A click in an **Image file**, **Model file** or **Project** block chooses its file or folder; with a model shown, the click is on its name. A double-click on a picture still opens it. A checkbox in the block's properties turns the click off.
- **Text to image** lists its reference pictures as Image 1, Image 2 and so on, in the order they are sent. Drag them into another order.
- Every result is kept beside the pipeline and shown in its block. Arrows go through them, and the one shown goes on. **Pick** shows them side by side and waits for your choice.
- **Text to image** through OpenAI or Google Gemini, with your own key: REDcode's Keys when REDcode is installed. Before a paid call it says how many calls and about what they cost, and waits for a yes.
- **Edit image** changes a picture as your words say, through OpenAI or Google Gemini. The change is as large as the picture it is made from, up to 2048 by 2048.
- **Image to views** draws the thing in a picture from the front, left, back and right, in one picture whose block names each view. Edit image changes all four alike.
- **Upscale** makes a picture 2 to 4 times larger on this PC.
- Blocks and buttons have the EDGE look: cut corners, and a yellow title bar on the block selected.
- Groups in the block list: one for each EDGE tool, and your own with **New Group...**. Drag blocks into them from any group, and show or hide groups with **Show Groups...**.
- The gear on a block's row opens its properties: name, category, description, and a page in markdown with a preview, a guide to the block.
- **Connect an Assistant (MCP)...**: an assistant can lay out a pipeline on your canvas from your description, change it, and tell you what is still missing in it. One Ctrl+Z takes back all it did in one go. It can run the pipeline too, look at the pictures and models that come out, and choose in a **Pick**. What a run of its costs, and what it would put in your project or the game, VS Code asks you each time. It needs EDGEfactory open. It can also make new blocks and change them later. A block's script asks for your yes before it first runs, and again when it changes.
- EDGEfactory's icon in the activity bar is a factory with a tall stack, in the EDGE tools' corner braces.
- **Open the Docs** opens in a tab of the editor's own browser. Each view has a book of its own, the last on its title bar, that opens its own page, and so do the canvas tab and a block's properties tab.
- A **Properties** view in the side bar shows the block chosen in the Blocks view: its name, category and description, with **Edit the Page...** for its page.
- A pipeline opened again shows every block, as **Fit** does.
- While a pipeline opens, a yellow line moves along the top of its tab, with words below it.
- A block with an error has a red title bar when it is selected, not a yellow one.
