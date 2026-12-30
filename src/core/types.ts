// What travels along a wire (docs/design.md, "What travels along a wire"). A port's type decides which
// wires fit. No VS Code and no page in here: the core is shared with the MCP server (F5).

export type PortType = "text" | "image" | "views" | "design" | "sheet" | "model" | "prop" | "material" | "effect" | "project" | "gameobject" | "mod";

/** Each type's name in words, as the canvas says it. */
export const TYPE_NAMES: Record<PortType, string> = {
  text: "text",
  image: "an image",
  views: "a views picture",
  design: "an effect design",
  sheet: "an effect picture",
  model: "a 3D model",
  prop: "a prop",
  material: "a material",
  effect: "an effect",
  project: "a project",
  gameobject: "a game object",
  mod: "a packed mod",
};

export const PORT_TYPES = Object.keys(TYPE_NAMES) as PortType[];

/** A type, or "any" for a port that takes whatever comes (Pick). */
export type WireType = PortType | "any";

export function typeName(t: WireType): string {
  return t === "any" ? "anything" : TYPE_NAMES[t];
}

export function typeNames(ts: readonly WireType[]): string {
  return ts.map(typeName).join(" or ");
}

/**
 * Whether what comes out as `from` may go into a port that takes `accepts`. A views picture, an effect design
 * and an effect picture are still pictures, so they go where an image is wanted; an image is none until a block has made it one.
 */
export function fits(from: WireType, accepts: readonly WireType[]): boolean {
  if (from === "any" || accepts.includes("any") || accepts.includes(from)) return true;
  return isPicture(from) && accepts.includes("image");
}

/** Whether it is a picture, of whatever kind: a PNG or a JPEG that can be shown. */
export const isPicture = (type: WireType): type is "image" | "views" | "design" | "sheet" => ["image", "views", "design", "sheet"].includes(type);
