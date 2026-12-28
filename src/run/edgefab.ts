// EDGEfab's core, from npm, bundled into a file of its own (dist/edgefab.js): it is large, and most sessions never
// need it. Everything of it goes through here.
import { createRequire } from "node:module";
import * as path from "node:path";

type Core = typeof import("@edgemodders/edgefab-core");
let core: Core | undefined;
export const edgefabCore = (): Core => (core ??= createRequire(__filename)(path.join(__dirname, "edgefab.js")) as Core);
