// From where a model is looked at, with no page in it: how the mouse turns it, how near it is.

export interface Gaze {
  /** Round it and above it, in radians. */
  round: number;
  up: number;
  /** 1: all of it fits; 2: twice as near. */
  near: number;
}

/** From the front, a little to the side and from above. */
export const FIRST_LOOK: Gaze = { round: 0.6, up: 0.3, near: 1 };
/** How much is seen from top to bottom, in degrees. */
export const FIELD = 30;

const STEEPEST = Math.PI / 2 - 0.01;
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** Turned by a drag, in parts of the picture's width: once across is half a turn. */
export const turned = (g: Gaze, across: number, down: number): Gaze => ({ ...g, round: g.round - across * Math.PI, up: clamp(g.up + down * Math.PI, -STEEPEST, STEEPEST) });

/** Nearer or farther by a turn of the wheel, in its pixels. */
export const nearer = (g: Gaze, wheel: number): Gaze => ({ ...g, near: clamp(g.near * Math.exp(-wheel * 0.0015), 0.5, 8) });

/** How far off a thing is seen whole, however it is turned; `shape`: the picture's width by its height. */
export const distance = (radius: number, shape: number): number => {
  const half = (FIELD / 2) * (Math.PI / 180);
  return (radius / Math.sin(Math.min(half, Math.atan(Math.tan(half) * shape)))) * 1.02;
};
