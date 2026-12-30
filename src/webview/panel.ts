// The settings panel: slides out from the right for one block, its fields drawn from the kind's schema.
// A choice applies at once; typing applies when it pauses or the field is left, one undo step each.
import { BlockKind, InputPort, RUNNER_NAMES, actionsOf, blockKind } from "../core/blocks";
import { Block, End, Problem, sameEnd } from "../core/pipeline";
import { SettingSchema, settingKeys, settingValue, valueProblem } from "../core/settings";
import { button, el } from "./dom";

const PAUSE = 900;

/** What is wired into an input that takes several, in its order. */
export interface Source {
  from: End;
  title: string;
  about: string;
  url?: string;
}

export interface PanelHost {
  sources(id: string, port: string): Source[];
  /** Puts an input's wires in this order. */
  order(to: End, from: End[]): void;
  set(id: string, key: string, value: unknown): void;
  browse(id: string, key: string): void;
  /** Gives the block another of its actions. */
  become(id: string, kind: string): void;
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
  /** Its whole row. */
  element: HTMLElement;
}

export class Panel {
  readonly element = el("aside", "");
  private block: Block | undefined;
  /** The kind the fields were drawn from; another one, or a changed one, draws them again. */
  private kind: BlockKind | undefined;
  private fields: Field[] = [];
  private lists: { element: HTMLElement; port: InputPort; as: string }[] = [];
  private dragging = false;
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
    // Another choice's own settings are out of sight, and keep what they were set to.
    const schema = blockKind(block.kind)?.settings;
    const shown = schema ? settingKeys(schema, block.settings) : [];
    for (const f of this.fields) f.element.hidden = !shown.includes(f.key);
    this.showProblems(block, problems);
    if (!this.dragging) for (const l of this.lists) this.fillList(l, block);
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
    this.lists = [];
    this.kind = kind;
    const close = button("×", "Close the settings (Esc)", () => this.show(undefined), "icon");
    const head = el("header", "", el("h2", "", kind?.title ?? block.kind), close);
    this.problems = el("div", "problems");
    const parts: Node[] = [head, this.problems];
    if (kind) {
      parts.push(el("p", "about", kind.description), el("p", "runner", `${RUNNER_NAMES[kind.runner]}.`));
      if (kind.guide) parts.push(button("Guide", "Read this block's page", () => this.host.guide(kind.kind)));
      const entries = Object.entries(kind.settings.properties);
      const actions = actionsOf(kind);
      if (actions.length) {
        const choice = el("select");
        choice.id = "set-action";
        choice.append(...actions.map((k) => new Option(k.action, k.kind, false, k.kind === kind.kind)));
        choice.addEventListener("change", () => this.host.become(block.id, choice.value));
        const label = el("label", "", "Action");
        label.htmlFor = choice.id;
        parts.push(el("div", "field", label, el("div", "row", choice)));
      }
      for (const port of kind.inputs.filter((i) => i.list)) {
        const l = { element: el("div", "field sources"), port, as: "" };
        this.lists.push(l);
        parts.push(l.element);
      }
      if (!entries.length && !this.lists.length) parts.push(el("p", "about", "This block has no settings."));
      for (const [key, schema] of entries) parts.push(this.field(block, key, schema));
    }
    this.element.replaceChildren(...parts, this.about);
    this.element.scrollTop = 0;
  }

  /** What is wired into an input that takes several: numbered in the order it is sent in, and dragged into another. */
  private fillList(l: { element: HTMLElement; port: InputPort; as: string }, block: Block): void {
    const { port } = l;
    const all = this.host.sources(block.id, port.id);
    const as = JSON.stringify(all);
    if (l.as === as) return;
    const held = document.activeElement instanceof HTMLElement && l.element.contains(document.activeElement) ? document.activeElement.dataset.from : undefined;
    l.as = as;
    // A Judge and a Yes or No number every result it is given, of which a block may have several: the numbers are on them in the block.
    const judges = ["judge", "yes-or-no"].includes(this.kind!.kind);
    const pictures = port.accepts.includes("image") && !judges;
    // Pictures at the inputs before this one are sent first.
    const kinds = this.kind!.inputs;
    // A pipeline block's inputs belong to the blocks in it, and each of those sends its own.
    const owner = (i: InputPort) => i.id.slice(0, Math.max(0, i.id.lastIndexOf(".")));
    const before = pictures ? kinds.slice(0, kinds.indexOf(port)).filter((i) => i.accepts.includes("image") && owner(i) === owner(port)).reduce((n, i) => n + this.host.sources(block.id, i.id).length, 0) : 0;
    const list = el("ol");
    const number = () => [...list.children].forEach((row, i) => (row.querySelector(".number")!.textContent = pictures ? `Image ${before + i + 1}` : String(i + 1)));
    const put = () => {
      const from = [...list.children].map((r) => all[Number((r as HTMLElement).dataset.index)].from);
      if (from.some((f, i) => !sameEnd(f, all[i].from))) this.host.order({ block: block.id, port: port.id }, from);
    };
    for (const [i, s] of all.entries()) {
      const row = el("li", "", el("span", "grip", "⠿"), el("span", "number"));
      if (s.url) {
        const img = el("img");
        img.src = s.url;
        img.alt = "";
        img.draggable = false;
        row.append(img);
      }
      row.append(el("span", "name", s.title, el("small", "", s.about)));
      row.dataset.index = String(i);
      row.dataset.from = `${s.from.block}/${s.from.port}`;
      row.tabIndex = 0;
      row.title = "Drag it to another place, or press Alt+Up or Alt+Down";
      list.append(row);
    }
    list.addEventListener("keydown", (e) => {
      const row = (e.target as Element).closest("li");
      if (!row || !e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      e.preventDefault();
      const other = e.key === "ArrowUp" ? row.previousElementSibling : row.nextElementSibling;
      if (!other) return;
      if (e.key === "ArrowUp") other.before(row);
      else other.after(row);
      row.focus();
      number();
      put();
    });
    // The list keeps the pointer: a row that moves would lose it.
    list.addEventListener("pointerdown", (e) => {
      const row = (e.target as Element).closest("li");
      if (!row || e.button !== 0) return;
      this.dragging = true;
      list.setPointerCapture(e.pointerId);
      row.classList.add("held");
      const move = (m: PointerEvent) => {
        const middle = (x: Element) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; };
        for (let x; (x = row.previousElementSibling) && m.clientY < middle(x);) x.before(row);
        for (let x; (x = row.nextElementSibling) && m.clientY > middle(x);) x.after(row);
        number();
      };
      list.addEventListener("pointermove", move);
      list.addEventListener("lostpointercapture", () => {
        list.removeEventListener("pointermove", move);
        row.classList.remove("held");
        this.dragging = false;
        put();
      }, { once: true });
    });
    number();
    l.element.hidden = !all.length;
    l.element.replaceChildren(el("label", "", `${port.title}, in order`), list,
      el("div", "hint", pictures ? `Sent in this order. In the words, call them ${all.length > 1 ? `Image ${before + 1} and Image ${before + 2}` : `Image ${before + 1}`}. Drag to change the order.` : judges ? "Numbered in this order. The numbers are on the results in the block: call them Image 1 and Image 2 in the words. Drag to change the order." : "Used in this order. Drag to change it."));
    if (held) [...list.children].find((r): r is HTMLElement => (r as HTMLElement).dataset.from === held)?.focus();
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
    const f: Field = { key, schema, input, error: el("div", "error"), element: el("div"), typed: false };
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
    f.element = out;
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
