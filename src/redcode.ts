// REDcode, the extension beside this one: its REDbridge reads the game's files and writes a project's (its docs/api.md).
import * as vscode from "vscode";
import type { AddRequest } from "@edgemodders/edgefab-core";
import { edgefabCore } from "./run/edgefab";
import type { Packed } from "./run/pack";

const REDCODE = "edgemodders.redcode-cyberpunk";
/** REDcode's API is there before its REDbridge is: how long that may take. */
const STARTS_IN = 20_000;

export interface REDcodeApi {
  apiVersion?: number;
  bridge?(): unknown;
  /** The project open in it. */
  project?(): { dir: string } | undefined;
  /** `pack` takes any project, not only the one open: from 0.10.21. An older one packs the open one whatever it is asked. */
  packsAnyProject?: boolean;
  pack?(o: { project: string; add: string[]; into: string }): Promise<Packed>;
}

/** REDcode's API. Throws with why it cannot be had, for the block that asked. */
export async function redcode(): Promise<REDcodeApi> {
  const ext = vscode.extensions.getExtension<REDcodeApi | undefined>(REDCODE);
  if (!ext) throw new Error("It needs REDcode, which is not in this editor. Install REDcode in the Extensions view, or turn it on there");
  let api: REDcodeApi | undefined;
  try {
    api = ext.isActive ? ext.exports : await ext.activate();
  } catch (err) {
    throw new Error(`REDcode did not start: ${(err as Error).message}`);
  }
  if (api?.apiVersion === 1) return api;
  throw new Error(`REDcode ${ext.packageJSON.version} does not fit this EDGEfactory. Update both in the Extensions view`);
}

export const packs = {
  async pack(o: { project: string; add: string[]; into: string }): Promise<Packed> {
    const api = await redcode();
    if (!api.packsAnyProject || !api.pack) throw new Error(`REDcode ${vscode.extensions.getExtension(REDCODE)?.packageJSON.version} packs only the project open in it. This needs REDcode 0.10.21 or newer`);
    return api.pack(o);
  },
  open: async (): Promise<string | undefined> => (await redcode()).project?.()?.dir,
};

/** A way to call REDcode's REDbridge. */
export async function redbridge(): Promise<AddRequest["call"]> {
  const api = await redcode();
  for (const end = Date.now() + STARTS_IN; Date.now() < end; await new Promise((r) => setTimeout(r, 250))) {
    const client = api.bridge?.();
    if (client) return edgefabCore().callOf(client);
  }
  throw new Error("REDcode's REDbridge is not running. Open REDcode's side bar: it says what is missing, such as the game's folder");
}
