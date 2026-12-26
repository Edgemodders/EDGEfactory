// An effect picture: 64 frames of one motion, 8 by 8, which the game plays from the top left along each row. The words
// that ask for one are EDGEfx's (its src/work/words.ts at 5a8b4ff, MIT), which won its trial in the game: `sheetPrompt`
// is its `promptFor('sheet', ...)`, with a picture to go by added. EDGEfx's API gives the same (its docs/api.md); the copy
// stays so that an effect picture can be made without EDGEfx installed.

/** Frames along each side. */
export const SHEET_SIDE = 8;
/** EDGEfx's Create view reads the grid from a picture's name. */
export const SHEET_ENDING = `${SHEET_SIDE}x${SHEET_SIDE}.png`;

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

/** What it is asked with an effect picture to change. */
export function editSheetPrompt(words: string): string {
  return [
    `The picture is a sprite sheet for a game particle effect: ${GRID}.`,
    `Change what the animation shows: ${said(words)}.`,
    "Change it the same way in every cell, so the 64 frames stay one motion. What the words do not name keeps its shape, size and place in each cell, from the same camera, centred and never touching the cell's edge. Give the whole sheet again, with the same grid.",
    BLACK,
  ].join(" ");
}
