// EDGEfx, the extension beside this one, for the blocks it runs: what it gives other extensions (its docs/api.md).
import * as vscode from "vscode";
import { EffectsApi } from "./run/effects";

const EDGEFX = "edgemodders.edgefx";

/** EDGEfx's API. Throws with why it cannot be had, for the block that asked. */
export async function edgefx(): Promise<EffectsApi> {
  const ext = vscode.extensions.getExtension<(EffectsApi & { apiVersion?: number }) | undefined>(EDGEFX);
  if (!ext) throw new Error("It is made by EDGEfx, which is not in this editor. Install EDGEfx in the Extensions view, or turn it on there");
  let api: (EffectsApi & { apiVersion?: number }) | undefined;
  try {
    api = ext.isActive ? ext.exports : await ext.activate();
  } catch (err) {
    throw new Error(`EDGEfx did not start: ${(err as Error).message}`);
  }
  const version = api?.apiVersion ?? 0;
  if (api && version === 1) return api;
  throw new Error(version > 1 ? `EDGEfx ${ext.packageJSON.version} is newer than this EDGEfactory knows. Update EDGEfactory in the Extensions view` : `EDGEfx ${ext.packageJSON.version} is too old for this. It needs EDGEfx 0.1.1 or later: update EDGEfx in the Extensions view, then reload the window`);
}
