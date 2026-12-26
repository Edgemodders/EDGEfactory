// An effect picture: 64 frames of one motion, 8 by 8, which the game plays from the top left along each row. The words
// that ask for one are EDGEfx's (its src/work/words.ts at 5a8b4ff, MIT), which won its trial in the game: `sheetPrompt`
// is its `promptFor('sheet', ...)`, with a picture to go by added. EDGEfx's API gives the same (its docs/api.md); the copy
// stays so that an effect picture can be made without EDGEfx installed.

/** Frames along each side. */
export const SHEET_SIDE = 8;
/** Frames along each side of the pictures drawn for effects: a design is one, standing still. */
export const SIDES: Record<"design" | "sheet", number> = { design: 1, sheet: SHEET_SIDE };
export const isForEffects = (type: string): type is "design" | "sheet" => type === "design" || type === "sheet";
/** EDGEfx's Create view reads the grid from a picture's name. */
export const gridEnding = (type: "design" | "sheet"): string => `${SIDES[type]}x${SIDES[type]}.png`;

const BLACK = "Pure black background (#000000) everywhere else. Drawn in white and grey only, whatever colours are named: its colour is added later. No text, no numbers, no borders, no grid lines, no frame.";
const GRID = "exactly 64 frames of one animation in an 8 by 8 grid of equal square cells, read left to right, then top to bottom";

const said = (words: string): string => words.trim().replace(/\s+/g, " ").replace(/[.,;]+$/, "");

/** What an image model is asked for an effect picture; `like`: a picture to go by is sent along. */
export function sheetPrompt(words: string, like: boolean): string {
  return [
    `A sprite sheet for a game particle effect: ${GRID}. Each cell shows ${said(words)}, always the same one, seen from the same camera, centred in its cell and well inside it, never touching the cell's edge. It starts small in the first cell, grows and moves over the middle cells the way the real thing would, and fades out until almost nothing is left in the last cell. With 64 frames, each changes only very slightly from the one before, like consecutive frames of slow-motion footage.`,
    ...(like ? ["The picture sent shows what it looks like at its height: take its shape and character from there, not its colours, its background or anything around it."] : []),
    BLACK,
  ].join(" ");
}

/** What it is asked for an effect's design: one picture, standing still. EDGEfx's `promptFor('one', ...)`. */
export function designPrompt(words: string): string {
  return `Game particle texture: ${said(words)}. It is centred and fills about two thirds of the square picture, with room all round it. ${BLACK}`;
}

/** What it is asked with a design to change. */
export function editDesignPrompt(words: string): string {
  return `The picture is a game particle texture. Change it: ${said(words)}. What the words do not name stays as it is. It is centred and fills about two thirds of the square picture, with room all round it. ${BLACK}`;
}

/**
 * What it is asked with a design to have it move as the words say. `sheetPrompt` says itself how the thing moves, as it
 * has only words for what the thing is; here the picture says what it is, and the words are the motion.
 */
export function animatePrompt(motion: string): string {
  return [
    `A sprite sheet for a game particle effect: ${GRID}. The picture sent is its design, as it looks at its height. Each cell shows that same design at one moment of its motion: keep its shape, its detail and its character, and take nothing from its colours, its background or anything around it. It is seen from the same camera in every cell, centred in its cell and well inside it, never touching the cell's edge.`,
    `This is how it moves, from the first cell to the last: ${said(motion)}.`,
    "Unless that says otherwise, it builds up over the first cells and fades out until almost nothing is left in the last cell. With 64 frames, each changes only very slightly from the one before, like consecutive frames of slow-motion footage.",
    BLACK,
  ].join(" ");
}

/** What it is asked with an effect picture to change. */
export function editSheetPrompt(words: string): string {
  return [
    `The picture is a sprite sheet for a game particle effect: ${GRID}.`,
    `Change what the animation shows: ${said(words)}.`,
    "Change it the same way in every cell, so the 64 frames stay one motion. What the words do not name keeps its shape, size and place in each cell, from the same camera, centred and never touching the cell's edge. Give the whole sheet again, with the same grid.",
    BLACK,
  ].join(" ");
}
