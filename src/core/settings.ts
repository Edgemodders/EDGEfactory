// A block kind's settings: a small part of JSON Schema, enough to draw the settings panel from and to
// check a value. The words are JSON Schema's own, so F6 can make kinds from an MCP tool's input schema.

export interface SettingSchema {
  type: "string" | "number" | "integer" | "boolean";
  title: string;
  description?: string;
  default?: string | number | boolean;
  enum?: string[];
  /** Each choice's name in the panel, in the order of `enum`. */
  enumTitles?: string[];
  minimum?: number;
  maximum?: number;
  /** multiline: a larger box. file and folder: a path, with Browse. */
  format?: "multiline" | "file" | "folder";
  /** For format file: the endings Browse offers. */
  extensions?: string[];
  /** How much to run, not what comes out: changing it leaves the results made before up to date. */
  runOnly?: boolean;
  /** Only while another setting has one of these values: a service's own setting. Else it is not shown, sent, or counted. */
  when?: { setting: string; is: string[] };
}

export interface SettingsSchema {
  type: "object";
  properties: Record<string, SettingSchema>;
}

export type Settings = Record<string, unknown>;

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export function settingOf(schema: SettingsSchema, key: string): SettingSchema | undefined {
  return has(schema.properties, key) ? schema.properties[key] : undefined;
}

/** What a setting is: the block's own value, else the kind's default. */
export function settingValue(schema: SettingsSchema, settings: Settings, key: string): unknown {
  return has(settings, key) ? settings[key] : settingOf(schema, key)?.default;
}

/** The settings that count for a block set so, in order: all but another choice's own. */
export function settingKeys(schema: SettingsSchema, settings: Settings): string[] {
  return Object.entries(schema.properties).filter(([, s]) => !s.when || s.when.is.includes(String(settingValue(schema, settings, s.when.setting)))).map(([k]) => k);
}

/** What is wrong with a value, in words that follow the setting's name; undefined when it is right. */
export function valueProblem(s: SettingSchema, value: unknown): string | undefined {
  switch (s.type) {
    case "boolean":
      return typeof value === "boolean" ? undefined : "must be true or false";
    case "string":
      if (typeof value !== "string") return "must be text";
      if (s.enum && !s.enum.includes(value)) return `must be one of ${s.enum.join(", ")}, not "${value}"`;
      return undefined;
    default: {
      if (typeof value !== "number" || !Number.isFinite(value)) return "must be a number";
      if (s.type === "integer" && !Number.isInteger(value)) return "must be a whole number";
      if (s.minimum !== undefined && value < s.minimum) return `must be ${s.minimum} or more`;
      if (s.maximum !== undefined && value > s.maximum) return `must be ${s.maximum} or less`;
      return undefined;
    }
  }
}

/** What is wrong with a schema itself; used by the tests, and by F6 on a schema it did not write. */
export function schemaProblems(schema: SettingsSchema): string[] {
  const out: string[] = [];
  if (schema.type !== "object") out.push("the settings are not an object");
  for (const [key, s] of Object.entries(schema.properties)) {
    if (!["string", "number", "integer", "boolean"].includes(s.type)) out.push(`${key}: unknown type ${s.type}`);
    if (!s.title) out.push(`${key}: no title`);
    if (s.enum && (s.type !== "string" || !s.enum.length)) out.push(`${key}: choices need text and at least one`);
    if (s.enumTitles && s.enumTitles.length !== s.enum?.length) out.push(`${key}: a name for each choice, no more and no less`);
    if (s.format && s.type !== "string") out.push(`${key}: ${s.format} needs text`);
    if (s.when && !s.when.is.every((v) => settingOf(schema, s.when!.setting)?.enum?.includes(v))) out.push(`${key}: it waits for a choice that is not there`);
    if (s.default !== undefined) {
      const p = valueProblem(s, s.default);
      if (p) out.push(`${key}: its default ${p}`);
    }
  }
  return out;
}
