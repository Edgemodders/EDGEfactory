// The canvas's sums, with no page in them: where ports sit, how a wire curves, zooming round a point.
import { View } from "../core/pipeline";

export const BLOCK_WIDTH = 240;
/** The title bar's height, and one row of ports; canvas.css draws the same. */
export const TITLE_HEIGHT = 32;
export const PORT_ROW = 24;

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 2;

export interface Point {
  x: number;
  y: number;
}
export interface Box extends Point {
  w: number;
  h: number;
}

/** A port's middle, on the paper: inputs down the left edge, outputs down the right. */
export function portPoint(block: Point, side: "in" | "out", index: number): Point {
  return { x: block.x + (side === "out" ? BLOCK_WIDTH : 0), y: block.y + TITLE_HEIGHT + PORT_ROW * index + PORT_ROW / 2 };
}

/** A wire: it leaves to the right and arrives from the left. */
export function wirePath(a: Point, b: Point): string {
  const along = b.x - a.x;
  // One that goes back swings wider, so it is seen to leave and to arrive.
  const pull = along < 0 ? Math.min(280, 90 - along / 4) : Math.max(40, Math.min(160, along / 2 + Math.abs(b.y - a.y) / 8));
  return `M${a.x},${a.y} C${a.x + pull},${a.y} ${b.x - pull},${b.y} ${b.x},${b.y}`;
}

/** A place on the paper, for one in the window. */
export function toPaper(v: View, at: Point): Point {
  return { x: (at.x - v.x) / v.zoom, y: (at.y - v.y) / v.zoom };
}

export const clampZoom = (z: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** The view zoomed, with what is under the point staying under it. */
export function zoomAt(v: View, at: Point, zoom: number): View {
  const z = clampZoom(zoom);
  const p = toPaper(v, at);
  return { x: at.x - p.x * z, y: at.y - p.y * z, zoom: z };
}

/** The view that shows every box, no larger than life size. */
export function fitView(boxes: readonly Box[], area: Box, margin = 48): View {
  if (!boxes.length) return { x: area.x, y: area.y, zoom: 1 };
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const w = Math.max(...boxes.map((b) => b.x + b.w)) - left;
  const h = Math.max(...boxes.map((b) => b.y + b.h)) - top;
  const zoom = Math.min(1, clampZoom(Math.min((area.w - margin * 2) / w, (area.h - margin * 2) / h)));
  return { x: area.x + (area.w - w * zoom) / 2 - left * zoom, y: area.y + (area.h - h * zoom) / 2 - top * zoom, zoom };
}

/** The view moved to the left until a box is clear of what lies over the right of the window; its right edge first, where a block's buttons are. */
export function clearOf(v: View, box: Box, area: Box, margin = 16): View {
  const right = v.x + (box.x + box.w) * v.zoom;
  const over = right + margin - (area.x + area.w);
  return over > 0 ? { ...v, x: v.x - over } : v;
}

export function between(a: Point, b: Point): Box {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

export function touches(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
