/** What an image service is asked for when it draws a material: EDGEmat's words (its imageServices.ts), copied from there. */
const DETAIL: Record<string, string> = {
  fine: "Fine detail at real-world scale, as seen from about 30 cm away, many small repeats of the grain or weave.",
  medium: "Medium detail at real-world scale, as seen from about one metre away.",
  coarse: "Large features at real-world scale, as seen from a few metres away.",
};

export const texturePrompt = (words: string, detail: string): string => [
  `A seamless, tileable texture of ${words.trim()}, seen straight on and filling the whole square frame edge to edge.`,
  "Flat, even, diffuse light: no shadows, highlights, reflections or vignette, since the game lights it.",
  "Only the material: no objects, no text, letters, numbers or logos, no borders or frame.",
  DETAIL[detail] ?? DETAIL.medium,
].join(" ");
