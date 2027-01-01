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
| Keep a block or a pipeline at hand | Drag it from its drawer onto the toolbar at the left edge, under the line: [quick access](#quick-access) |
| Wire two blocks | Drag from an output on the right of a block to an input on the left of another. The ports it fits light up. A wire that does not fit is refused, with the reason |
| Take a wire out | Drag it off its input, or click it and press Delete |
| Change a block's settings | The settings button in its title bar, or double-click the block. When they would lie over the block, the canvas moves aside, and goes back when you close them |
| Write in a **Text** block, or choose an **Image file**'s picture | Click in the block |
| Choose several blocks | Shift+click, or Shift and drag a box |
| Copy, cut and paste them | Ctrl+C, Ctrl+X and Ctrl+V, or the right-click menu. The wires between them come too, and they go into another pipeline as well; their results do not. They land where the pointer is |
| Make a pipeline of them | Right-click one of them, **Make Pipeline...**, and choose what they become: one [embedded](pipelines.html#embedded-pipelines) in this pipeline, a pipeline of its own on [the Desk](pipelines.html#the-desk) with its block here in their place, or one on the Desk with the blocks left as they are. Then give it a name. Ctrl+Z brings the blocks back |
| Open an embedded pipeline, and go back | Double-click its block. The way to it is at the top: click a name there, or press Esc with nothing selected |
| Copy them beside themselves, or remove them | Ctrl+D, Delete |
| Move and zoom | Drag the paper; the wheel; **Fit** shows every block |
| Undo, redo | Ctrl+Z, Ctrl+Y |
| Save | By itself, a second after each change. Undo goes back past it. Ctrl+S saves at once. The setting **EDGEfactory: Auto Save** turns it off |

## Quick access

The toolbar at the left edge has the two drawers' buttons, and under the line your own tools: any block or pipeline you drag there. Each is its icon; point at it for its name. They are the same on every canvas on this PC.

| To | Do |
|---|---|
| Add its block | Drag it onto the paper |
| Read its page | Click it; a second click takes the page away |
| Open a pipeline in a tab | Click it, then **Open** at the top of its page. A double-click opens it too |
| Change the order | Drag it up or down: a yellow line shows where it goes |
| Take it off | Right-click it, **Remove from Quick Access**. The block or pipeline itself stays |

A dim one cannot be used on this canvas, such as the pipeline you are in. Its tooltip says why.

## Running

| To | Do |
|---|---|
| Run what is not done | **Run All**. Branches run side by side |
| Run one block, or run it again for another result | The ▶ in its title bar. What it needs before it runs first, if that is not done. The blocks after it do not run |
| Run a block and every one after it | **Run from Here**, beside the ▶, on a block with one that runs after it. One question for what the whole run costs. The block makes another result, also when it has one. A **Pick** on the way asks you again. Blocks beside the way do not run. Ctrl+Shift+Enter does it for the blocks selected |
| Go on from a result, without making it again | **Run On**, under a result while a block after it is not done. It says what it runs, such as **Run On: Upscale**. A paid block among them asks first |
| Go through a block's results | The arrows under its picture. The one shown goes on to the blocks after it |
| Choose among results before going on | A **Pick** block: the run waits there for your click. The blocks after it say so: "Waiting for you to choose in Pick" |
| Have a model choose | A **Judge** block: write in it what to go by. See [Judge](#judge) |
| Send the flow one way or the other | A **Yes or No** block: write a question in it. See [Yes or No](#yes-or-no) |
| Stop | **Stop**, or the ■ on a block. What is already made is kept |

A call to a paid service asks first, with how many calls and about what they cost, in dollars or in the service's own credits. A change to a block's words or settings marks the blocks after it out of date; undoing the change makes them good again.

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

## Edit image and Image to views

Both send a picture to the service in **Provider**, with the same keys as Text to image.

| | Edit image | Image to views |
|---|---|---|
| In | A picture, and words that say what to change | A picture, and **Notes** if you want: what the thing is, or what the picture does not show |
| Out | The changed picture. What the words do not name should stay as it is | One picture of the same thing from the **Front**, **Left**, **Back** and **Right**, each named in the block. Left and right are the thing's own |
| How large | As the picture given, between 1024 and 2048 on a side | 2048 by 2048, so 1024 for each view |
| One costs about, with OpenAI at high quality | $0.05, or $0.11 for a large one such as a views picture | $0.11 |
| One costs about, with Google Gemini | $0.03, or $0.05 for a large one, and what the model thinks first | $0.05, and the same |

A views picture wired into **Edit image** is changed on all four sides alike, and is a views picture still. Before a run, the cost of a change to a picture that is still to be made is said as the most it can be: "up to".

OpenAI lists no price for a picture of 2048 by 2048. The figure is what EDGEfab's own pictures of that size took at high quality; for the other qualities it is worked out from that.

## Image to 3D

**Image to 3D** has Tripo make a 3D model with textures from the four sides of a thing. Wire an **Image to views** into it. One picture alone does not fit: four sides give a truer model.

| | |
|---|---|
| The key | Your own Tripo key. It is asked for once, and one that REDcode's Keys has already is used |
| What it costs | Tripo's own credits. The question before a run says how many, and how many you have left. With fewer than it needs, nothing is begun |
| **In parts** | On at first. Each part gets a material of its own, so each can take a game material later |
| **Detail** | Standard has about 20,000 triangles. High has about 60,000 and finer shapes; flat panels may ripple. Both have a sharp texture |
| How long | A few minutes. The block says how far it is |
| When it is stopped or cut off | Tripo goes on with what was begun, and the block says so. Run it again, also after a restart: what was paid for is fetched and not paid for twice |
| What it shows | Tripo's own picture of the model. Click it, and the model itself [turns under the mouse](#models-in-their-blocks). It is a GLB file in the block's results |

| Credits | In parts | In one piece |
|---|---|---|
| Standard | 60 | 40 |
| High | 80 | 60 |

**Whose is the model?** On a paid Tripo plan it is yours. On the free plan Tripo keeps all rights to it, so it cannot go in a released mod ([Tripo's terms](https://www.tripo3d.ai/terms), 5.2). The first run asks which plan your key is on, and each model keeps the answer. One made on the free plan says so on its block. EDGEfab uses the same answer. To change it: **EDGEfactory: Set My Tripo Plan...** in the command palette.

## Make a prop and Add to project

**EDGEfab: Make a prop** prepares a model for the game, with EDGEfab's own code: at its real size, standing on its base, with levels of detail. **Add to project** builds the prop into a WolvenKit project.

| | Make a prop | Add to project |
|---|---|---|
| In | A model, from **Image to 3D** or a **Model file** | The prop, and a **Project**: a folder with a `.cpmodproj` file |
| **Name**, **File name** | Its files are named by it. Empty: the model file's name, or the pipeline's for a model made in it | Empty: the prop's own name |
| Other settings | **Size**: by a height you give in metres, or as the model has it. A model from Image to 3D has no real size of its own | **Collision**: physical, a box, or none |
| What it makes | A prop in the pipeline's results. It does not go on EDGEfab's Desk | The mesh, its materials and textures, and an entity to place, in `source\archive\<project>\props\<name>` |
| How long | About half a minute for a model from Tripo, a second for a small one | Two to three minutes for a model from Tripo, a few seconds for a small one |
| What it needs | Nothing | REDcode in the same editor, with the game's folder set. The game's files are only read |

Add to project writes in the prop's own folders and nowhere else in the project. Run it again and it replaces the prop it put there. A prop of that name from elsewhere is replaced only after your yes. It has no older results to go back to: the project holds the last one. Once it writes, **Stop** lets it finish, so that no half prop is left.

A prop from a Tripo model takes about 110 MB in the results. When the model was made on Tripo's free plan, both blocks and the prop's own record say that it cannot go in a released mod.

## Project: Pack

**Project: Pack** packs a WolvenKit project into a mod, and other projects into the same mod when you wire them in. The projects are only read: the mod is in the pipeline's results.

It is the block **Project** with another **Action** in its settings. Take it from the drawer's **Game** group, or change the action of a Project block: it keeps its folder, and its inputs and outputs follow the action. A wire that no longer fits is taken off, and one Undo brings back the action and the wire.

| | |
|---|---|
| **Project folder** | A folder with a `.cpmodproj` file. The mod has this project's name. Empty: the last one wired in, or with none, the project open in REDcode |
| **Add** | Other projects, in any number: a **Project**, the game object of **Add to project**, or another block's **Mod**, which brings all the projects in it |
| What goes in | What REDcode packs: the game's files in one archive, and beside it the ArchiveXL files, tweaks and scripts |
| The same file in two projects | The later one's is used, and the block says which. The order is the wires'; drag them in the block's settings to change it. The block's own folder comes last, so its files win over all |
| **Open Folder** | Opens the mod's folder, laid out as in the game's: `archive\pc\mod` and so on. Nothing is installed |
| When it packs again | When a file in one of its projects changed. A project that did not change is not packed again |
| What it keeps | The last mod only, as a mod can be large |
| What it needs | REDcode 0.10.21 or newer in the same editor, with the game's folder set. That version is not released yet |

## New material

**EDGEmat: New material** makes a picture into a material of the game and puts it on a game object in its project. Wire a picture and **Add to project** into it, and wire its **Game object** on to the **Shadow Box** to see it in the game. The block shows the object with the material on.

| | |
|---|---|
| The picture | Any picture of a surface: a photo, or one from **Material picture**. The middle square of it is used, and edges that do not meet are blended |
| **Name** | The material's name in the project. Empty: the object's name and the part's |
| **Part** | Which part it goes on, or several with commas. Empty: all of them. **Add to project** names the parts under its result |
| **Shine**, **Metal**, **Bumps** | How it takes the light. The bumps come from the picture, on top of the object's own |
| **Repeats** | How many times it repeats across the object |
| How long | About half a minute, and some ten seconds more for each part after the first. A stop waits until it is whole |
| In the project | `source\archive\edgemat\materials`, a folder for each material |
| Again | After a change it makes its own material anew, and takes it off a part it no longer covers. A material with that name from elsewhere is replaced only after a yes |
| What it needs | REDcode in the same editor |

**Two materials on one object:** wire them one after the other, the second's **Game object** from the first's, each with its own **Part**. Not side by side from the same **Add to project**: the project holds one object, so the last to run would be the one you see. To take a material off again, change its **Part**, or give the part another one: taking the block away leaves the project as it is.

**Material picture** draws the picture from words, through OpenAI or Google Gemini, for about 5 cents with OpenAI: "rusty steel plate", "worn blue leather". It asks for a flat picture that repeats without a seam. **Detail** is how near the surface is seen from. It is a block of its own so that a change to the shine or the part never pays for a picture again.

## Shadow Box

**Shadow Box** shows a game object in the running game: EDGEfab's black room with one lamp, where the object stands by itself and the game itself draws it. Wire **Add to project** into it and press its ▶.

| | |
|---|---|
| In the game | Drag to turn the object, scroll to come nearer, Esc to leave. V stays where V is |
| Without the mouse there | The Shadow Box takes the mouse only when it is allowed **Solo**, in REDnode's Mod Manager. Until then press F10 for the mouse, and F10 again to leave: Esc opens the game's menu |
| The first time | The game asks whether EDGEfactory may use the Shadow Box. Press F10 there and allow it. It holds until the game is closed |
| **Title** | A line for the panel in the game. Empty: none |
| **Time** | Standing still, or running for something that moves |
| Shown again | After a change to the object, press ▶ again: it takes the place of the one before, seen from where you left the view |
| When the game is not running | The block says so, and nothing is packed |
| What it needs | REDcode in the same editor; in the game REDnode, the Shadow Box and a save loaded |

**What it puts in the game:** one archive, `edgefactory_preview.archive` in `archive\pc\mod`, with this object's own files and nothing else of the project. It is written only when you run the block, over the one before, and it stays there. Delete it when the game is closed if you do not want it.

## Models in their blocks

**Model file**, **Image to 3D**, **Make a prop** and **Add to project** show their model as a picture: Tripo's own, or one drawn from the file. Click the picture, and the model itself is there.

| Do | What happens |
|---|---|
| Drag in it | It turns. Its block stays where it is |
| Scroll over it | It comes nearer or goes farther. Beside it, or with Ctrl held, the paper zooms as always |
| The arrow keys | They turn it too |
| Double-click it | It is seen as at first |
| Esc, or a click elsewhere | It is a picture again, as you left it |
| Click another model | That one turns instead: one at a time |

A model whose file has no colours and no pictures in it is white, and the block says so. In a prop's folder from EDGEfab, the file with the prop's own name is such a one; choose `original.glb`.

In **Model file**, a click on the file's name under the picture chooses another file. A file over 64 MB is drawn when you click it, and one over 512 MB is not shown. A GLB with compressed shapes or textures (Draco, Meshopt, KTX2) is not shown either, and the block says so.

## Judge

**Judge** has an AI model look at everything wired into it and choose the best one by what you write in the block, such as `the more detailed one`. Only that one goes on.

| | |
|---|---|
| What goes in | Pictures, views, effect pictures, effects and words, from any number of blocks. Of each block it looks at every result made with its present settings, and the one you chose there. 12 at most in all: of a block with more than its share, the newest |
| The numbers | Each has a number, in the order of the wires: `Image 1`, `Image 2`. What you write can name them. Drag the inputs in the block's settings to change the order |
| What it shows | The one it chose is framed, and the block says why in a sentence |
| When you do not agree | Click another one: that goes on instead. A click on the model's own takes that back. Neither asks the model again |
| When it asks again | When one of the results, their order, your words or the provider changes, or when you press its ▶ |
| Only one wired in | It goes on by itself. Nothing is asked, and no key is needed |

## Yes or No

**Yes or No** asks an AI model a question about what is wired into it, such as `is there a car in this picture?`. What came in goes on through **Yes** or through **No**. The blocks on the other way are skipped: they turn dim, do not run, and cost nothing.

| | |
|---|---|
| What goes in | Pictures, views, effect pictures, effects and words, from any number of blocks. One answer is given for all of them together, and all of them go on. From each block comes the result that goes on from it |
| What comes out | What came in, as if it were wired straight to the next block. When several go through, wire them into a port that takes several, such as a Pick, a Judge or Text to image's **References** |
| When you do not agree | Click **Yes** or **No** in the block: it goes your way. A click on the model's own answer takes that back. Neither asks the model again |
| When it is not sure | It says so, and the run waits. Click **Yes** or **No** to go on |
| When the ways meet again | Wire both into a **Pick**: what came through goes on by itself |
| When it asks again | When what comes in, your question or the provider changes, or when you press its ▶ |
| What a run may cost | The way is not known before the run. The question before it counts both ways, and says "if a Yes or No sends it there" |

## The model that looks

**Provider**, in the settings of a Judge and of a Yes or No, says whose model looks. What you write and the pictures, made smaller, go to that service with your own key.

| | OpenAI | Google Gemini | Claude |
|---|---|---|---|
| Model | `gpt-6.1-terra` | `gemini-helium` | `claude-opus-5-6` |
| Looking at three pictures costs about | $0.01 | $0.01 | $0.04 to $0.06 |
| What it keeps | EDGEfactory asks it not to store what is sent | The same | Anthropic keeps what is sent to this model for 30 days |

The prices were worked out in December 2026 from the services' own. A long think by the model can add a few cents. When Claude's model declines a question, another Claude model may answer it instead.

## An effect, step by step

What an effect looks like and how it moves are two blocks, so you can try several motions of one design side by side:

**Text** → **Effect design** → two or three of **Animate effect** → **Pick** → **Effect** → **Play in the game**

| Block | What it does | One costs about, with OpenAI |
|---|---|---|
| **EDGEfx: Effect design** | Draws what the effect looks like from words, standing still, in white and grey. Say one thing, such as `a ring of lightning`. Set **Pictures per run** for several to choose from | $0.05 |
| **EDGEfx: Animate effect** | Write in the block how the design moves, such as `it spins once and closes on itself`. The result plays in the block. A picture of your own works as a design too | $0.11 |
| **Pick** | Wire all of them into it. It shows every result playing; point at one to see which block it came from, and click the one that goes on | |

To change one motion, write in its block and press its ▶; the others stay. The Pick then asks again, since there is a new one to look at. If one of them has an error, the rest can still be picked.

**Edit image** between the design and the motions changes the design. A design can also go straight into **Effect**, as one still picture.

**In one step instead:** **Effect picture**, below, goes from words to a moving picture. It decides itself how the thing moves: small at first, growing, then fading out.

## Effect picture

**EDGEfx: Effect picture** draws an effect for the game from words: 64 frames of one motion in one picture, 8 by 8. The block plays them, about two seconds from start to end, as EDGEfx does by default.

| | |
|---|---|
| **Words** | One thing and how it moves, such as `a burst of magic with curling sparks`. Leave colours out: it is drawn in white and grey, and the effect gives it its colour |
| **Looks like** | A picture to go by, if you want: its shape and character, not its colours |
| Out | An effect picture. It is a picture too, so it goes wherever one does. **Edit image** changes it in every frame, **Upscale** makes it larger, and both give an effect picture again |
| One costs about | $0.11 with OpenAI at high quality; $0.05 with Google Gemini, and what the model thinks first. The same as a views picture |

What the service draws is made ready as EDGEfx does it: the black becomes clear, and each frame fades out towards its edge.

Its file is in the block's folder in the pipeline's results (`<name>.factory`, beside the pipeline). The name ends in `8x8.png`, so EDGEfx knows its grid when you use it there yourself.

## Effects in the game

Three more blocks have EDGEfx make an effect, change it and play it in the running game. They cost nothing.

| Block | In | What it does |
|---|---|---|
| **EDGEfx: Effect** | An effect picture, or a picture of your own; or nothing | Makes the effect. The first four starts take the picture. The ten others copy an effect of the game's, such as its fire, which has pictures of its own |
| **EDGEfx: Change effect** | An effect | A changed copy: larger or smaller, more or fewer, longer, faster, or in another colour. The effect before it stays as it is |
| **EDGEfx: Play in the game** | An effect | Plays it in front of V, or where V looks, until **Stop the Effect** on the block. One effect plays at a time |

**What they need:** EDGEfx with its API for other extensions (0.1.1 or newer), and REDcode, which EDGEfx reads the game's files with. **Play in the game** also needs the game running with REDnode, and a save loaded. A block says what is missing.

**In the block:** an effect made from a picture shows that picture playing, in the effect's colour and at its speed. That is one particle's picture, not how the particles move: the game shows that. A copy of the game's effect shows only its name.

**A picture of your own** with several frames in it: say how many **Columns** and **Rows** in Effect's settings. An effect picture's are known. The picture is used as it is, so what is not part of the effect should be clear (transparent).

**Live**, in Play in the game's settings: each new effect that comes in plays by itself. Make another picture or change the colour, run the block before, and see it in the game. It does nothing when the pipeline is opened.

Each effect is kept in its block's folder in the results, with its texture, laid out as a project's files are.

## The order of reference pictures

**Text to image** takes any number of pictures at **References**. Its settings list them as Image 1, Image 2 and so on, in the order they are sent, so the words can name them. Drag them to change the order.
