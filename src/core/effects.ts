// What EDGEfx makes (its docs/api.md): the starts that take a picture, the colours its effects can be given, and how
// an effect's picture plays in a block. No VS Code and no disk in here.

/** EDGEfx's starts of its own making, which take a picture; the others are copies of effects of the game. */
export const PLAIN_STARTS = ["once", "steady", "many", "rising"];

/** The colours by name, as EDGEfx gives them to an effect (its src/effects/colours.ts at 09f87c4, MIT). */
export const EFFECT_COLOURS: Record<string, string> = {
  red: "#ff281e", orange: "#ff7814", yellow: "#ffdc28", green: "#28e650", cyan: "#14dcff", blue: "#286eff", purple: "#963cff", pink: "#ff3cbe",
};

/** The picture an effect plays: its frames, left to right along each row, once in so many seconds, in its colour. */
export interface Look {
  columns: number;
  rows: number;
  seconds: number;
  /** One of EFFECT_COLOURS; none: as the picture is. */
  colour?: string;
}

/** A look as a file holds it, or nothing when it is not one. */
export function readLook(raw: any): Look | undefined {
  const frames = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 64;
  if (!raw || !frames(raw.columns) || !frames(raw.rows) || typeof raw.seconds !== "number" || !(raw.seconds > 0) || !Number.isFinite(raw.seconds)) return undefined;
  const colour = Object.keys(EFFECT_COLOURS).find((c) => c === raw.colour);
  return { columns: raw.columns, rows: raw.rows, seconds: raw.seconds, ...(colour ? { colour } : {}) };
}
