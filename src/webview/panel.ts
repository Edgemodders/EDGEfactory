// The settings panel: slides out from the right for one block, its fields drawn from the kind's schema.
// A choice applies at once; typing applies when it pauses or the field is left, one undo step each.
import { BlockKind, RUNNER_NAMES, blockKind } from "../core/blocks";
import { Block, Problem } from "../core/pipeline";
import { SettingSchema, settingValue, valueProblem } from "../core/settings";
import { button, el } from "./dom";

const PAUSE = 900;

export interface PanelHost {
  set(id: string, key: string, value: unknown): void;
  browse(id: string, key: string): void;
  closed(): void;
  /** Opens the block kind's page. */
  guide(kind: string): void;
}

interface Field {
  key: string;
  schema: SettingSchema;
  input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  error: HTMLElement;
  /** Typed and not applied yet. */
  typed: boolean;
}

export class Panel {
  readonly element = el("aside", "");
  private block: Block | undefined;
  /** The kind the fields were drawn from; another one, or a changed one, draws them again. */
  private kind: BlockKind | undefined;
  private fields: Field[] = [];
  private problems = el("div", "problems");
  private about = el("div", "made-how");
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly host: PanelHost) {
    this.element.id = "panel";
    this.element.inert = true;
  }

  get open(): boolean {
    return !!this.block;
  }

  /** Shows a block's settings, or what changed in the block shown; none closes the panel. */
  show(block: Block | undefined, problems: readonly Problem[] = [], about: readonly string[] = []): void {
    const same = !!block && this.block?.id === block.id && this.kind === blockKind(block.kind);
    if (!same && blockKind(this.block?.kind ?? "")) this.flush();
    const before = this.block;
    this.block = block;
    this.element.classList.toggle("open", !!block);
    this.element.inert = !block;
    if (!block) {
      if (before) this.host.closed();
      return;
    }
    if (!same) this.build(block, blockKind(block.kind));
    for (const f of this.fields) if (!f.typed) this.fill(f, block);
    this.showProblems(block, problems);
    this.about.replaceChildren(...(about.length ? [el("h3", "", "This result"), ...about.map((x) => el("p", "", x))] : []));
  }

  /** Applies what is typed and not applied yet. */
  flush(): void {
    clearTimeout(this.timer);
    for (const f of this.fields) if (f.typed) this.apply(f);
  }

  focusFirst(): void {
    this.fields[0]?.input.focus();
  }

  private build(block: Block, kind: BlockKind | undefined): void {
    this.fields = [];
    this.kind = kind;
    const close = button("×", "Close the settings (Esc)", () => this.show(undefined), "icon");
    const head = el("header", "", el("h2", "", kind?.title ?? block.kind), close);
    this.problems = el("div", "problems");
    const parts: Node[] = [head, this.problems];
    if (kind) {
      parts.push(el("p", "about", kind.description), el("p", "runner", `${RUNNER_NAMES[kind.runner]}.`));
      if (kind.guide) parts.push(button("Guide", "Read this block's page", () => this.host.guide(kind.kind)));
      const entries = Object.entries(kind.settings.properties);
      if (!entries.length) parts.push(el("p", "about", "This block has no settings."));
      for (const [key, schema] of entries) parts.push(this.field(block, key, schema));
    }
    this.element.replaceChildren(...parts, this.about);
    this.element.scrollTop = 0;
  }

  private field(block: Block, key: string, schema: SettingSchema): HTMLElement {
    let input: Field["input"];
    if (schema.enum) {
      input = el("select");
      input.append(...schema.enum.map((v, i) => new Option(schema.enumTitles?.[i] ?? v, v)));
    } else if (schema.format === "multiline") {
      input = el("textarea");
      input.rows = 6;
    } else {
      input = el("input");
      input.type = schema.type === "boolean" ? "checkbox" : schema.type === "string" ? "text" : "number";
      if (schema.minimum !== undefined) input.min = String(schema.minimum);
      if (schema.maximum !== undefined) input.max = String(schema.maximum);
      if (schema.type === "number") input.step = "any";
    }
    input.id = `set-${key}`;
    input.spellcheck = false;
    const f: Field = { key, schema, input, error: el("div", "error"), typed: false };
    this.fields.push(f);
    input.addEventListener("input", () => {
      f.typed = true;
      f.error.textContent = "";
      clearTimeout(this.timer);
      if (schema.enum || schema.type === "boolean") this.apply(f);
      else this.timer = setTimeout(() => this.apply(f), PAUSE);
    });
    input.addEventListener("change", () => f.typed && this.apply(f));

    const label = el("label", "", schema.title);
    label.htmlFor = input.id;
    const row = schema.type === "boolean" ? el("div", "row check", input, label) : el("div", "row", input);
    if (schema.format === "file" || schema.format === "folder") {
      row.append(button("Browse...", `Choose the ${schema.format}`, () => this.host.browse(block.id, key)));
    }
    const out = el("div", "field", ...(schema.type === "boolean" ? [row] : [label, row]));
    if (schema.description) out.append(el("div", "hint", schema.description));
    out.append(f.error);
    return out;
  }

  private fill(f: Field, block: Block): void {
    const value = settingValue(blockKind(block.kind)!.settings, block.settings, f.key);
    f.error.textContent = "";
    if (f.input instanceof HTMLInputElement && f.input.type === "checkbox") {
      f.input.checked = value === true;
      return;
    }
    const text = value === undefined ? "" : String(value);
    // Setting the same words again would move the caret to the end.
    if (f.input.value !== text) f.input.value = text;
  }

  private apply(f: Field): void {
    clearTimeout(this.timer);
    const block = this.block;
    if (!block) return;
    const { input, schema } = f;
    const value = input instanceof HTMLInputElement && input.type === "checkbox" ? input.checked
      : schema.type === "string" ? input.value
        : input.value.trim() === "" ? NaN : Number(input.value);
    const wrong = valueProblem(schema, value);
    if (wrong) {
      f.error.textContent = `${schema.title} ${wrong}`;
      return; // still typed: what is there is left for the person to put right
    }
    f.typed = false;
    if (value !== settingValue(blockKind(block.kind)!.settings, block.settings, f.key)) this.host.set(block.id, f.key, value);
  }

  private showProblems(block: Block, problems: readonly Problem[]): void {
    this.problems.replaceChildren(...problems.map((p) => {
      const row = el("div", "problem", p.text);
      // A setting the kind does not have has no field: this is the way to take it out.
      if (p.setting && !this.fields.some((f) => f.key === p.setting)) row.append(button("Remove", "Take this setting out of the file", () => this.host.set(block.id, p.setting!, undefined)));
      return row;
    }));
  }
}
