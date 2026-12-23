// What travels along a wire (docs/design.md, "What travels along a wire"). A port's type decides which
// wires fit. No VS Code and no page in here: the core is shared with the MCP server (F5).

export type PortType = "text" | "image" | "views" | "model" | "prop" | "material" | "project" | "gameobject";

/** Each type's name in words, as the canvas says it. */
export const TYPE_NAMES: Record<PortType, string> = {
  text: "text",
  image: "an image",
  views: "a views picture",
  model: "a 3D model",
  prop: "a prop",
  material: "a material",
  project: "a project",
  gameobject: "a game object",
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
 * Whether what comes out as `from` may go into a port that takes `accepts`. A views picture is still a
 * picture, so it goes where an image is wanted; an image is not a views picture until an Image to views
 * block has made it one.
 */
export function fits(from: WireType, accepts: readonly WireType[]): boolean {
  if (from === "any" || accepts.includes("any") || accepts.includes(from)) return true;
  return from === "views" && accepts.includes("image");
}
