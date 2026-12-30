// The block kinds, as data: one entry per kind (docs/design.md, "First blocks"). `works` marks the kinds
// that run or give something today; the rest can be laid out and wired. The EDGE blocks' settings are the inputs of the functions
// they will call (EDGEfab's fab_make, fab_material and fab_add, EDGEmat's mat_generate and mat_from_image, EDGEfx's fx_create,
// fx_change and fx_play).
import { EFFECT_COLOURS, PLAIN_STARTS } from "./effects";
import { SettingsSchema, SettingSchema } from "./settings";
import { WireType } from "./types";

export type Runner = "local" | "edge" | "remote" | "extension" | "pipeline" | "none";

export const RUNNER_NAMES: Record<Runner, string> = {
  local: "Runs on this PC",
  edge: "Runs an EDGE tool's code",
  remote: "Calls an online service",
  extension: "Runs through an EDGE extension",
  pipeline: "Runs another pipeline",
  none: "Does not run",
};

export interface InputPort {
  id: string;
  title: string;
  /** The types it takes. */
  accepts: WireType[];
  /** Takes any number of wires. */
  list?: boolean;
  optional?: boolean;
}

export interface OutputPort {
  id: string;
  title: string;
  type: WireType;
  /** Gives several of its type. */
  list?: boolean;
  /** What comes out has the type of what goes into this input: an upscaled views picture is still one. */
  follows?: string;
}

export interface BlockKind {
  kind: string;
  title: string;
  group: string;
  description: string;
  inputs: InputPort[];
  outputs: OutputPort[];
  settings: SettingsSchema;
  runner: Runner;
  /** It does its part in this version. */
  works?: boolean;
  /** The setting shown inside the block, for a kind whose result is what the creator typed or chose. */
  shows?: string;
  /** The setting typed in the block itself, above its result, for a kind that runs. */
  writes?: string;
  /** What it shows can be typed in the block itself, on the canvas, or its file or folder chosen with a click there. */
  inline?: boolean;
  /** What it does lies outside the pipeline, such as in a project: only its last result holds, and there is none to go back to. */
  latest?: boolean;
  /** Made by the person or their assistant (own.ts), not EDGEfactory's. */
  own?: boolean;
  /** Changes when what an own block does changes, so results made before are out of date. */
  version?: string;
  /** One block with several jobs: the kinds of a family are its actions, and one can be made another (ops.ts, "become"). Each has its own ports. */
  family?: string;
  action?: string;
  /** It has a page, its author's guide. */
  guide?: boolean;
  /** A pipeline block: every pipeline it uses, at any depth, by full path (pipes.ts). */
  holds?: string[];
  /** Why a block of this kind cannot be used, such as a pipeline file that is not there. */
  problem?: string;
}

/** The start of a pipeline block's kind in memory (pipes.ts). */
export const PIPELINE_PREFIX = "pipeline:";

/** The palette's groups, in order. */
export const GROUPS = ["Inputs", "Images", "3D", "EDGEfab", "EDGEmat", "EDGEfx", "Game", "Flow"];
/** Where a block of the person's own is until it is put in another group. */
export const MY_BLOCKS = "My Blocks";

const settings = (properties: Record<string, SettingSchema> = {}): SettingsSchema => ({ type: "object", properties });

const imageProvider: SettingSchema = {
  type: "string", title: "Provider", description: "Whose image model to ask, with your own key.",
  enum: ["openai", "gemini"], enumTitles: ["OpenAI", "Google Gemini"], default: "openai",
};
const imageSize: SettingSchema = {
  type: "string", title: "Shape", enum: ["1024x1024", "1536x1024", "1024x1536"],
  enumTitles: ["Square", "Wide (3 to 2)", "Tall (2 to 3)"], default: "1024x1024",
};

/** What every block that asks the image service for pictures can be set to. */
export const PICTURE_SETTINGS: Record<string, SettingSchema> = {
  size: imageSize,
  quality: {
    type: "string", title: "Quality", description: "Higher costs more and takes longer.", enum: ["low", "medium", "high", "xhigh", "max"],
    enumTitles: ["Low", "Medium", "High", "Extra high", "Maximum"], default: "medium",
  },
  count: { type: "integer", title: "Pictures per run", minimum: 1, maximum: 4, default: 1, runOnly: true },
};

/** For a block that draws from a picture: its size and shape go by the picture. */
const CHANGE_SETTINGS: Record<string, SettingSchema> = {
  provider: imageProvider,
  quality: { ...PICTURE_SETTINGS.quality, default: "high", when: { setting: "provider", is: ["openai"] } },
  count: PICTURE_SETTINGS.count,
};

/** For a block that asks a model that reads words and looks at pictures. */
const readingProvider: SettingSchema = {
  type: "string", title: "Provider", description: "Whose model looks at them, with your own key.",
  enum: ["openai", "gemini", "anthropic"], enumTitles: ["OpenAI", "Google Gemini", "Claude"], default: "openai",
};

const COLOURS = Object.keys(EFFECT_COLOURS);
const effectColour: SettingSchema = {
  type: "string", title: "Colour", enum: ["", ...COLOURS], enumTitles: ["As it is", ...COLOURS.map((c) => c[0].toUpperCase() + c.slice(1))], default: "",
};
const times = (title: string, description: string): SettingSchema => ({ type: "number", title, description: `${description} 1 leaves it as it is.`, minimum: 0.1, maximum: 10, default: 1 });

/** The jobs of a block that has several, itself among them; none for any other. */
export const actionsOf = ({ family }: BlockKind): BlockKind[] => (family ? BLOCK_KINDS.filter((k) => k.family === family) : []);

/** EDGEfactory's own kinds, as they ship. */
export const BLOCK_KINDS: BlockKind[] = [
  {
    kind: "text", title: "Text", group: "Inputs", runner: "local", works: true, shows: "text", inline: true,
    description: "Words for the blocks after it: a prompt, a description.",
    inputs: [],
    outputs: [{ id: "text", title: "Text", type: "text" }],
    settings: settings({ text: { type: "string", title: "Text", format: "multiline", default: "" } }),
  },
  {
    kind: "image-file", title: "Image file", group: "Inputs", runner: "local", works: true, shows: "file", inline: true,
    description: "A picture from this PC.",
    inputs: [],
    outputs: [{ id: "image", title: "Image", type: "image" }],
    settings: settings({ file: { type: "string", title: "File", format: "file", extensions: ["png", "jpg", "jpeg"], default: "" } }),
  },
  {
    kind: "model-file", title: "Model file", group: "Inputs", runner: "local", works: true, shows: "file", inline: true,
    description: "A 3D model from this PC, as a GLB.",
    inputs: [],
    outputs: [{ id: "model", title: "Model", type: "model" }],
    settings: settings({ file: { type: "string", title: "File", format: "file", extensions: ["glb"], default: "" } }),
  },
  {
    kind: "project", title: "Project", group: "Inputs", runner: "local", works: true, shows: "folder", inline: true, family: "project", action: "Give the folder",
    description: "The WolvenKit project a game object is built into, or that is packed.",
    inputs: [],
    outputs: [{ id: "project", title: "Project", type: "project" }],
    settings: settings({ folder: { type: "string", title: "Project folder", format: "folder", default: "" } }),
  },
  {
    kind: "text-to-image", title: "Text to image", group: "Images", runner: "remote", works: true,
    description: "Makes a picture from words. Run it again until it makes one you like.",
    inputs: [
      { id: "prompt", title: "Prompt", accepts: ["text"] },
      { id: "references", title: "References", accepts: ["image"], list: true, optional: true },
    ],
    outputs: [{ id: "image", title: "Image", type: "image" }],
    settings: settings({
      provider: imageProvider, size: PICTURE_SETTINGS.size, quality: { ...PICTURE_SETTINGS.quality, when: { setting: "provider", is: ["openai"] } },
      resolution: {
        type: "string", title: "Resolution", description: "Pixels on a side, about. Larger costs more and takes longer.", enum: ["1K", "2K", "4K"],
        enumTitles: ["1K (1024)", "2K (2048)", "4K (4096)"], default: "1K", when: { setting: "provider", is: ["gemini"] },
      },
      count: PICTURE_SETTINGS.count,
    }),
  },
  {
    kind: "edit-image", title: "Edit image", group: "Images", runner: "remote", works: true,
    description: "Changes a picture as your words say. A views picture is changed on every side, an effect picture in every frame.",
    inputs: [
      { id: "image", title: "Image", accepts: ["image"] },
      { id: "edit", title: "Edit", accepts: ["text"] },
    ],
    outputs: [{ id: "image", title: "Image", type: "image", follows: "image" }],
    settings: settings(CHANGE_SETTINGS),
  },
  {
    kind: "upscale", title: "Upscale", group: "Images", runner: "remote", works: true,
    description: "Makes a picture larger.",
    inputs: [{ id: "image", title: "Image", accepts: ["image"] }],
    outputs: [{ id: "image", title: "Image", type: "image", follows: "image" }],
    settings: settings({
      method: {
        type: "string", title: "How", enum: ["resize", "service"], enumTitles: ["Plain resize, on this PC", "An image service (not yet)"], default: "resize",
      },
      factor: { type: "integer", title: "Times larger", minimum: 2, maximum: 4, default: 2 },
    }),
  },
  {
    kind: "image-to-views", title: "Image to views", group: "Images", runner: "remote", works: true,
    description: "Draws the thing in a picture from the front, left, back and right, in one picture, as image to 3D needs.",
    inputs: [
      { id: "image", title: "Image", accepts: ["image"] },
      { id: "notes", title: "Notes", accepts: ["text"], optional: true },
    ],
    outputs: [{ id: "views", title: "Views", type: "views" }],
    settings: settings(CHANGE_SETTINGS),
  },
  {
    kind: "image-to-3d", title: "Image to 3D", group: "3D", runner: "remote", works: true,
    description: "Makes a 3D model with textures from the four sides of a thing. Put Image to views before it. It takes a few minutes.",
    inputs: [{ id: "image", title: "Views", accepts: ["views"] }],
    outputs: [{ id: "model", title: "Model", type: "model" }],
    settings: settings({
      provider: { type: "string", title: "Provider", description: "Whose 3D service to ask, with your own key.", enum: ["tripo"], enumTitles: ["Tripo"], default: "tripo" },
      parts: { type: "boolean", title: "In parts", description: "Each part gets a material of its own, so each can take a game material. It costs 20 credits more.", default: true },
      detail: { type: "string", title: "Detail", description: "Both have a sharp texture. High has finer shapes, with about three times the triangles, and costs 20 credits more; flat panels may ripple.", enum: ["standard", "high"], enumTitles: ["Standard", "High"], default: "standard" },
    }),
  },
  {
    kind: "edgefab-make-prop", title: "EDGEfab: Make a prop", group: "EDGEfab", runner: "edge", works: true,
    description: "Prepares a model for the game: real size, standing on its base, with levels of detail. A model from Tripo takes about half a minute.",
    inputs: [{ id: "model", title: "Model", accepts: ["model"] }],
    outputs: [{ id: "prop", title: "Prop", type: "prop" }],
    settings: settings({
      name: { type: "string", title: "Name", description: "Its files are named by it. Empty: the model file's name, or for a model made here, the pipeline's.", default: "" },
      size: { type: "string", title: "Size", description: "A model from Image to 3D has no real size of its own.", enum: ["height", "own"], enumTitles: ["By its height", "As the model has it"], default: "height" },
      height: { type: "number", title: "Height in metres", minimum: 0.01, maximum: 100, default: 1, when: { setting: "size", is: ["height"] } },
    }),
  },
  {
    kind: "edgefab-game-materials", title: "EDGEfab: Game materials", group: "EDGEfab", runner: "edge",
    description: "Finds the game's own materials for the prop's parts, through EDGEmat.",
    inputs: [{ id: "prop", title: "Prop", accepts: ["prop"] }],
    outputs: [
      { id: "prop", title: "Prop", type: "prop" },
      { id: "materials", title: "Materials", type: "material", list: true },
    ],
    settings: settings(),
  },
  {
    kind: "edgemat-material-picture", title: "EDGEmat: Material picture", group: "EDGEmat", runner: "remote", works: true,
    description: "Draws a material from words: a flat picture that repeats without a seam, for New material.",
    inputs: [{ id: "words", title: "Words", accepts: ["text"] }],
    outputs: [{ id: "image", title: "Image", type: "image" }],
    settings: settings({
      ...CHANGE_SETTINGS,
      detail: { type: "string", title: "Detail", description: "How near it is seen from.", enum: ["fine", "medium", "coarse"], enumTitles: ["Fine", "Medium", "Coarse"], default: "medium" },
    }),
  },
  {
    kind: "edgemat-new-material", title: "EDGEmat: New material", group: "EDGEmat", runner: "edge", works: true, latest: true,
    description: "Makes a picture into a material and puts it on a game object in its project, on all of it or on some of its parts. The object's own bumps stay. It needs REDcode.",
    inputs: [
      { id: "source", title: "Image", accepts: ["image"] },
      { id: "gameobject", title: "Game object", accepts: ["gameobject"] },
    ],
    outputs: [{ id: "gameobject", title: "Game object", type: "gameobject" }],
    settings: settings({
      name: { type: "string", title: "Name", description: "Empty: the object's name and the part's.", default: "" },
      part: { type: "string", title: "Part", description: "Which part it goes on, or several with commas. Empty: all of them. The block's result names them.", default: "" },
      shine: { type: "string", title: "Shine", enum: ["matte", "satin", "glossy"], enumTitles: ["Matte", "Satin", "Glossy"], default: "satin" },
      metal: { type: "boolean", title: "Metal", default: false },
      bumps: { type: "number", title: "Bumps", description: "0 is flat, 1 moderate, 2 strong.", minimum: 0, maximum: 2, default: 1 },
      repeat: { type: "integer", title: "Repeats", description: "How many times it repeats across the object.", minimum: 1, maximum: 32, default: 4 },
    }),
  },
  {
    kind: "edgefx-design", title: "EDGEfx: Effect design", group: "EDGEfx", runner: "remote", works: true,
    description: "Draws what an effect looks like from words, standing still. White and grey: the effect gives it its colour.",
    inputs: [{ id: "words", title: "Words", accepts: ["text"] }],
    outputs: [{ id: "design", title: "Effect design", type: "design" }],
    settings: settings(CHANGE_SETTINGS),
  },
  {
    kind: "edgefx-animate", title: "EDGEfx: Animate effect", group: "EDGEfx", runner: "remote", works: true, writes: "motion",
    description: "Has a design move as you write in it, as 64 frames of one motion, and plays it here. Several side by side give a choice.",
    inputs: [{ id: "design", title: "Effect design or image", accepts: ["design", "image"] }],
    outputs: [{ id: "sheet", title: "Effect picture", type: "sheet" }],
    settings: settings({ motion: { type: "string", title: "How it moves", format: "multiline", default: "" }, ...CHANGE_SETTINGS }),
  },
  {
    kind: "edgefx-effect-picture", title: "EDGEfx: Effect picture", group: "EDGEfx", runner: "remote", works: true,
    description: "Draws an effect from words as 64 frames of one motion, and plays it here. White and grey: the effect gives it its colour.",
    inputs: [
      { id: "words", title: "Words", accepts: ["text"] },
      { id: "like", title: "Looks like", accepts: ["image"], optional: true },
    ],
    outputs: [{ id: "sheet", title: "Effect picture", type: "sheet" }],
    settings: settings(CHANGE_SETTINGS),
  },
  {
    kind: "edgefx-effect", title: "EDGEfx: Effect", group: "EDGEfx", runner: "extension", works: true,
    description: "Makes an effect for the game with EDGEfx, from an effect picture or a picture of your own. With neither, a puff of the game's smoke.",
    inputs: [{ id: "picture", title: "Effect picture or image", accepts: ["sheet", "design", "image"], optional: true }],
    outputs: [{ id: "effect", title: "Effect", type: "effect" }],
    settings: settings({
      name: { type: "string", title: "Name", default: "" },
      start: {
        type: "string", title: "Start from", description: "How it plays, or an effect of the game's to copy, which keeps its own pictures.",
        enum: [...PLAIN_STARTS, "fire_small", "fire", "fire_large", "smoke", "steam", "dust", "sparks", "impact", "electric", "explosion"],
        enumTitles: ["One burst", "One spot, again and again", "Many at once, scattered", "Rising, again and again", "Fire, small", "Fire, medium", "Fire, large", "Smoke, rising slowly", "Steam, pouring", "Dust, kicked up", "Sparks, welding", "Sparks, from a hit", "Electricity", "Explosion, small"],
        default: "once",
      },
      colour: effectColour,
      metres: { type: "number", title: "Metres across", minimum: 0.01, maximum: 50, default: 1.5, when: { setting: "start", is: PLAIN_STARTS } },
      seconds: { type: "number", title: "Seconds", description: "How long each particle lives. Its picture plays once in that time.", minimum: 0.1, maximum: 60, default: 2, when: { setting: "start", is: PLAIN_STARTS } },
      columns: { type: "integer", title: "Columns", description: "For a picture of your own with several frames in it. An effect picture's are known.", minimum: 1, maximum: 64, default: 1, when: { setting: "start", is: PLAIN_STARTS } },
      rows: { type: "integer", title: "Rows", minimum: 1, maximum: 64, default: 1, when: { setting: "start", is: PLAIN_STARTS } },
    }),
  },
  {
    kind: "edgefx-change-effect", title: "EDGEfx: Change effect", group: "EDGEfx", runner: "extension", works: true,
    description: "Makes a changed copy of an effect: larger or smaller, more or fewer, longer, faster, or in another colour.",
    inputs: [{ id: "effect", title: "Effect", accepts: ["effect"] }],
    outputs: [{ id: "effect", title: "Effect", type: "effect" }],
    settings: settings({
      size: times("Size", "So many times as large."),
      count: times("How many", "So many times as many particles."),
      life: times("Life", "Each lives so many times as long."),
      speed: times("Speed", "They start so many times as fast."),
      colour: effectColour,
    }),
  },
  {
    kind: "edgefx-play", title: "EDGEfx: Play in the game", group: "EDGEfx", runner: "extension", works: true,
    description: "Plays the effect in the running game, in front of V or where V looks, until Stop.",
    inputs: [{ id: "effect", title: "Effect", accepts: ["effect"] }],
    outputs: [],
    settings: settings({
      where: { type: "string", title: "Where", enum: ["ahead", "look"], enumTitles: ["In front of V", "Where V looks"], default: "ahead" },
      live: { type: "boolean", title: "Live", description: "Each new effect that comes in plays by itself.", default: false, runOnly: true },
    }),
  },
  {
    kind: "add-to-project", title: "Add to project", group: "Game", runner: "edge", works: true, latest: true,
    description: "Builds the prop into a WolvenKit project: its mesh, its materials and the entity to place. Again, it replaces the one it built. It needs REDcode.",
    inputs: [
      { id: "prop", title: "Prop", accepts: ["prop"] },
      { id: "project", title: "Project", accepts: ["project"] },
    ],
    outputs: [{ id: "gameobject", title: "Game object", type: "gameobject" }],
    settings: settings({
      name: { type: "string", title: "File name", description: "Empty: the prop's own name.", default: "" },
      collision: {
        type: "string", title: "Collision", description: "Physical and Box both stop V.", enum: ["physical", "box", "none"], enumTitles: ["Physical", "Box", "None"], default: "physical",
      },
    }),
  },
  {
    kind: "project-pack", title: "Project: Pack", group: "Game", runner: "extension", works: true, latest: true, writes: "folder", family: "project", action: "Pack",
    description: "Packs a WolvenKit project into a mod. Others wired in go into the same mod. The projects are only read. It needs REDcode.",
    inputs: [{ id: "in", title: "Add", accepts: ["mod", "project", "gameobject"], list: true, optional: true }],
    outputs: [{ id: "mod", title: "Mod", type: "mod" }],
    settings: settings({
      folder: { type: "string", title: "Project folder", description: "The mod has its name, and its files win over the same files of the others. Empty: the last one wired in, or with none, the project open in REDcode.", format: "folder", default: "" },
    }),
  },
  {
    kind: "shadow-box", title: "Shadow Box", group: "Game", runner: "extension", works: true,
    description: "Shows the game object in the running game, in EDGEfab's Shadow Box. For that it puts one small archive in the game, edgefactory_preview.archive, over the one before. It needs REDcode, REDnode and the Shadow Box.",
    inputs: [{ id: "gameobject", title: "Game object", accepts: ["gameobject"] }],
    outputs: [],
    settings: settings({
      title: { type: "string", title: "Title", description: "A line for the box's panel.", default: "" },
      time: { type: "string", title: "Time", enum: ["stopped", "running"], enumTitles: ["Standing still", "Running"], default: "stopped" },
    }),
  },
  {
    kind: "pick", title: "Pick", group: "Flow", runner: "local", works: true,
    description: "Stops here until you pick which result goes on, among those of one block or of several.",
    inputs: [{ id: "in", title: "In", accepts: ["any"], list: true }],
    outputs: [{ id: "out", title: "Picked", type: "any", follows: "in" }],
    settings: settings(),
  },
  {
    kind: "judge", title: "Judge", group: "Flow", runner: "remote", works: true, writes: "prompt",
    description: "Has an AI model choose the best of what comes in, by what you write in the block. Only that one goes on. Click another to overrule it.",
    inputs: [{ id: "in", title: "In", accepts: ["image", "views", "design", "sheet", "effect", "text"], list: true }],
    outputs: [{ id: "out", title: "Best", type: "any", follows: "in" }],
    settings: settings({ prompt: { type: "string", title: "What to go by", format: "multiline", default: "" }, provider: readingProvider }),
  },
  {
    kind: "yes-or-no", title: "Yes or No", group: "Flow", runner: "remote", works: true, writes: "prompt",
    description: "Asks an AI model a question about what comes in, such as: is there a car in this picture? What came in goes on through Yes or through No, and the blocks on the other way are skipped. Click Yes or No in it to answer yourself.",
    inputs: [{ id: "in", title: "In", accepts: ["image", "views", "design", "sheet", "effect", "text"], list: true }],
    outputs: [{ id: "yes", title: "Yes", type: "any", follows: "in" }, { id: "no", title: "No", type: "any", follows: "in" }],
    settings: settings({ prompt: { type: "string", title: "Question", format: "multiline", default: "" }, provider: readingProvider }),
  },
  {
    kind: "note", title: "Note", group: "Flow", runner: "none", shows: "text", inline: true,
    description: "A comment on the paper.",
    inputs: [],
    outputs: [],
    settings: settings({ text: { type: "string", title: "Note", format: "multiline", default: "" } }),
  },
];

let now: readonly BlockKind[] = BLOCK_KINDS;
let byKind = new Map(now.map((k) => [k.kind, k]));

/** Every kind there is now: EDGEfactory's and the person's own. */
export const allKinds = (): readonly BlockKind[] => now;

/** Puts another list in place: the shipped kinds as the person renamed them, and their own (own.ts). */
export function setKinds(kinds: readonly BlockKind[]): void {
  now = kinds;
  byKind = new Map(kinds.map((k) => [k.kind, k]));
}

export function blockKind(kind: string): BlockKind | undefined {
  return byKind.get(kind) ?? pipeKinds.get(kind) ?? embeddedKinds.get(kind);
}

/** The kinds of the embedded pipelines' blocks seen (embedded.ts). One is never another thing later, so none is taken away. */
const embeddedKinds = new Map<string, BlockKind>();
export const addEmbeddedKind = (kind: BlockKind): void => void embeddedKinds.set(kind.kind, kind);

let pipeKinds = new Map<string, BlockKind>();
/** Puts the pipelines that can be blocks in place (pipes.ts): every one known, by its kind. */
export function setPipelineKinds(kinds: readonly BlockKind[]): void {
  pipeKinds = new Map(kinds.map((k) => [k.kind, k]));
}
export const pipelineKinds = (): BlockKind[] => [...pipeKinds.values()];

/** The kinds whose title, group or description hold every word of the search; titles that match come first. */
export function findKinds(search: string, kinds: readonly BlockKind[] = now): BlockKind[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const inTitle = (k: BlockKind) => words.every((w) => k.title.toLowerCase().includes(w));
  const hits = kinds.filter((k) => {
    const all = `${k.title} ${k.group} ${k.description}`.toLowerCase();
    return words.every((w) => all.includes(w));
  });
  return words.length ? [...hits.filter(inTitle), ...hits.filter((k) => !inTitle(k))] : hits;
}
