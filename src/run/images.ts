// Text to image: whichever service the block's Provider setting names.
import { gemini } from "./gemini";
import { openai } from "./openai";
import { Worker } from "./runner";

/** `base` is a stand-in's address for every service, for the tests; none: each service's own. */
export function textToImage(base?: string): Worker {
  const by: Record<string, Worker> = { openai: openai(base), gemini: gemini(base) };
  return {
    refuses: (s) => (by[String(s.provider)] ? undefined : `This EDGEfactory does not know the provider "${s.provider}"`),
    estimate: (s, inputs) => by[String(s.provider)].estimate!(s, inputs),
    run: (work) => by[String(work.settings.provider)].run(work),
  };
}
