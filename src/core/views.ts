// A views picture: one object from four sides, 2 by 2. The layout, and most of the words, are EDGEfab's (its
// core/picture.ts), so what comes out goes to Tripo as EDGEfab's own does. EDGEfab starts from words; this
// starts from a picture.

/** What each quarter shows, along the top and then the bottom. The sides are the object's own. */
export const VIEW_NAMES = ["Front", "Left", "Back", "Right"];

const GRID = "a 2 by 2 grid of orthographic views: top left from the front, top right from its left side, bottom left from the back, bottom right from its right side";
const LOOK = "Crisp edges, sharp fine details, soft even studio light, plain white background, no ground shadow, no text, labels, borders or other objects.";

const said = (words: string): string => words.trim().replace(/\.$/, "");

/** What an image model is asked with a picture of the object; `notes` may be empty. */
export function viewsPrompt(notes: string): string {
  return [
    `The picture shows one object. Draw that same object from four sides, as ${GRID}.`,
    ...(said(notes) ? [`About it: ${said(notes)}.`] : []),
    "It keeps the shape, proportions, colors, materials and details it has in the picture. What the picture does not show, draw to fit the rest of it. Leave out whatever is around it.",
    "The same object at the same scale, height and place in every view, with a straight-on camera, so the four views show one object; what shows only from the front stays only in the front view.",
    LOOK,
  ].join(" ");
}

/** What an image model is asked with a picture to change; a views picture stays one, changed alike on every side. */
export function editPrompt(words: string, views: boolean): string {
  if (!views) return `Change the picture: ${said(words)}. What these words do not name stays exactly as it is.`;
  return [
    `The picture shows one object from four sides, as ${GRID}.`,
    `Change the object: ${said(words)}.`,
    "A changed part replaces the old one: the old part is gone, not kept inside, under or beside the new one.",
    "Show the changed object in the same four views and the same grid, with the same straight-on camera at the same distance and scale. What the words do not name keeps its shape, size, place, colors and materials.",
    "Change it the same way in every view, so the four views show one object; what shows only from the front stays only in the front view.",
    LOOK,
  ].join(" ");
}
