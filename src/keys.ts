// The services' keys: from REDcode's Keys, the store every EDGE tool shares, through REDcode's API, which
// asks the person once whether EDGEfactory may use a key and, when none is set, for the key. The pattern is
// EDGEmat's (its src/keys.ts). Without a REDcode that has Keys: VS Code's secret storage. An environment
// variable wins either way. A key goes only to its own service and is never written or logged here.
import * as vscode from "vscode";

const REDCODE = "edgemodders.redcode-cyberpunk";
const CALLER = "EDGEfactory";
export const SERVICES: Record<string, { name: string; env: string; from: string }> = {
  openai: { name: "OpenAI", env: "OPENAI_API_KEY", from: "platform.openai.com" },
  gemini: { name: "Google Gemini", env: "GEMINI_API_KEY", from: "aistudio.google.com" },
  tripo: { name: "Tripo", env: "TRIPO_API_KEY", from: "platform.tripo3d.ai" },
  anthropic: { name: "Claude", env: "ANTHROPIC_API_KEY", from: "platform.claude.com" },
};

interface KeysApi {
  get(service: string, caller: string): Promise<string | undefined>;
  ask(service: string, caller: string): Promise<string | undefined>;
  status?(service: string, caller: string): Promise<{ set: boolean; access: "allowed" | "denied" | "unasked" }>;
}

async function redcodeKeys(): Promise<KeysApi | undefined> {
  const ext = vscode.extensions.getExtension<{ apiVersion?: number; keys?: KeysApi } | undefined>(REDCODE);
  if (!ext) return undefined;
  try {
    const api = ext.isActive ? ext.exports : await ext.activate();
    return api?.apiVersion === 1 ? api.keys : undefined;
  } catch {
    return undefined;
  }
}

/** A service's key, asked for when there is none; undefined when the person gives none. Throws with why it cannot be had. */
export async function serviceKey(context: vscode.ExtensionContext, service: string): Promise<string | undefined> {
  const { name, env, from } = SERVICES[service];
  const set = process.env[env]?.trim();
  if (set) return set;
  const store = await redcodeKeys();
  if (store) {
    try {
      const key = (await store.get(service, CALLER))?.trim();
      if (key) return key;
    } catch (err) {
      throw new Error(`The ${name} key is in REDcode's Keys, which cannot be reached: ${(err as Error).message}`);
    }
    // After a no, asking for the key would only replace the one every tool shares.
    if ((await store.status?.(service, CALLER).catch(() => undefined))?.access === "denied") {
      throw new Error(`REDcode was told that EDGEfactory may not use your ${name} key. To allow it: REDcode's Keys view, Forget Tool Permissions for Keys, then run again and press Allow`);
    }
    return (await store.ask(service, CALLER))?.trim() || undefined;
  }
  const own = `edgefactory.${service}.apiKey`;
  const kept = (await context.secrets.get(own))?.trim();
  if (kept) return kept;
  const typed = (await vscode.window.showInputBox({
    title: `EDGEfactory: ${name} API key`,
    prompt: `Kept encrypted in VS Code's secret storage, never in settings, and sent only to ${name}. Make one at ${from}.`,
    password: true,
    ignoreFocusOut: true,
  }))?.trim();
  if (typed) await context.secrets.store(own, typed);
  return typed || undefined;
}

/** Takes out the key kept without REDcode; one in REDcode's Keys is every tool's, and is removed there. */
export async function clearKey(context: vscode.ExtensionContext): Promise<void> {
  for (const service of Object.keys(SERVICES)) await context.secrets.delete(`edgefactory.${service}.apiKey`);
  if (await redcodeKeys()) {
    const open = "Open REDcode's Keys";
    if ((await vscode.window.showInformationMessage("EDGEfactory keeps no key of its own. Your keys are in REDcode's Keys, shared by every EDGE tool.", open)) === open) await vscode.commands.executeCommand("redcode.keys.focus");
  } else void vscode.window.showInformationMessage("EDGEfactory's own copy of your key is removed.");
}
