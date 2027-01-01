// The models in the canvas's blocks. Each shows as a picture: its service's own, else one drawn here from its file. A
// click makes one turn under the mouse, one at a time; where it was left is its picture from then on.
import { ModelView } from "../messages";
import { el } from "./dom";
import { Gaze, nearer, turned } from "./gaze";
import type { Model, Models } from "./model";

/** Where a model is: what the extension finds its file by. */
export interface ModelAt {
  id: string;
  port?: string;
}
interface Turning {
  frame: string;
  model?: Model;
  gaze: Gaze;
  canvas?: HTMLCanvasElement;
  height: number;
}

/** What a picture drawn from a file is large: as wide as a block, twice over. */
const WHITE = "This model has no colours of its own";
const STILL = { width: 440, height: 330 };

export class ModelFrames {
  /** The pictures drawn here, by the file's key, or why there is none. */
  private readonly stills = new Map<string, { url: string } | { error: string }>();
  /** Those with no colours of their own, by the file's key. */
  private readonly white = new Set<string>();
  private readonly asked = new Map<string, { done(bytes: ArrayBuffer): void; no(err: Error): void; bytes: Promise<ArrayBuffer> }>();
  private readonly frames = new Map<string, { element: HTMLElement; at: ModelAt; view: ModelView; url?: string }>();
  private turning: Turning | undefined;
  private script: Promise<Models> | undefined;
  /** Files are read one after another. */
  private tail: Promise<unknown> = Promise.resolve();
  private readonly wanted = new Set<string>();
  private drawing = 0;

  /** `scale`: how many of the screen's pixels one of a block's takes. */
  constructor(private readonly load: () => Promise<Models>, private readonly ask: (at: ModelAt, key: string) => void, private readonly scale: () => number) {}

  /** The frame of a block's model. Asked for again, it is the same element. `url`: its service's picture. */
  frame(at: ModelAt, view: ModelView, url: string | undefined): HTMLElement {
    const id = `${at.id} ${at.port ?? ""}`;
    const had = this.frames.get(id);
    if (had && had.view.key !== view.key && this.turning?.frame === id) this.end(false);
    const element = had?.element ?? el("div", "picture model");
    element.dataset.model = id;
    element.tabIndex = 0;
    element.setAttribute("role", "button");
    this.frames.set(id, { element, at, view, ...(url ? { url } : {}) });
    this.fill(id);
    this.resized(); // moved to another place in the page, what was drawn may be gone
    return element;
  }

  /** The block of the model that turns now. */
  get block(): string | undefined {
    return this.turning && this.frames.get(this.turning.frame)?.at.id;
  }

  /** The model that turns now is the one in this frame, and is there to be turned. */
  turns(frame: HTMLElement): boolean {
    return !!this.turning?.canvas && this.turning.frame === frame.dataset.model;
  }

  start(frame: HTMLElement): void {
    const id = frame.dataset.model!;
    const f = this.frames.get(id);
    if (!f || this.turning?.frame === id) return;
    this.end();
    frame.focus({ preventScroll: true }); // the arrow keys are for it now
    const mine: Turning = (this.turning = { frame: id, gaze: { round: 0, up: 0, near: 1 }, height: Math.max(160, f.element.clientHeight) });
    this.fill(id);
    void this.read(f.at, f.view.key).then(({ model, models }) => {
      if (this.turning !== mine) return model.close();
      Object.assign(mine, { model, gaze: models.FIRST_LOOK });
      this.draw();
    }).catch((err: Error) => {
      if (this.turning === mine) this.turning = undefined;
      this.stills.set(f.view.key, { error: err.message });
      this.fill(id);
    });
  }

  /** Stops turning it. Its picture is it as it was left. */
  end(keep = true): void {
    const t = this.turning;
    if (!t) return;
    this.turning = undefined;
    cancelAnimationFrame(this.drawing);
    this.drawing = 0;
    const f = this.frames.get(t.frame);
    if (t.model) {
      if (f && keep) this.keep(f.view.key, t.model, t.gaze, STILL.width, (STILL.width * t.height) / Math.max(1, f.element.clientWidth));
      t.model.close();
    }
    t.canvas?.remove();
    if (f) this.fill(t.frame);
  }

  /** By a drag, in the window's pixels. */
  turn(across: number, down: number): void {
    const wide = this.turning?.canvas?.getBoundingClientRect().width;
    if (wide) this.look(turned(this.turning!.gaze, across / wide, down / wide));
  }

  nearer(wheel: number): void {
    if (this.turning?.canvas) this.look(nearer(this.turning.gaze, wheel));
  }

  /** As it was at first. */
  reset(): void {
    if (this.turning?.canvas) void this.load().then((m) => this.look(m.FIRST_LOOK));
  }

  /** Drawn again at the size it has now. */
  resized(): void {
    if (this.turning?.canvas) this.later();
  }

  /** Forgets the frames of blocks that are gone. */
  only(here: ReadonlySet<string>): void {
    for (const [id, f] of this.frames) if (!here.has(f.at.id)) {
      if (this.turning?.frame === id) this.end(false);
      this.frames.delete(id);
    }
  }

  /** The picture of a model shown in a block, drawn when there is none yet. */
  async still(key: string): Promise<{ url?: string; error?: string }> {
    const id = [...this.frames].find(([, f]) => f.view.key === key)?.[0];
    if (id === undefined) return { error: "It is not the one its block shows" };
    if (!this.stills.has(key)) {
      this.want(id, key);
      await this.tail;
    }
    return this.stills.get(key) ?? { error: "It was not drawn" };
  }

  /** The extension's answer. */
  got(key: string, bytes: ArrayBuffer | undefined, error: string | undefined): void {
    const a = this.asked.get(key);
    this.asked.delete(key);
    if (bytes) a?.done(bytes);
    else a?.no(new Error(error ?? "The model cannot be read"));
  }

  private look(gaze: Gaze): void {
    if (!this.turning) return;
    this.turning.gaze = gaze;
    this.later();
  }

  private later(): void {
    this.drawing ||= requestAnimationFrame(() => {
      this.drawing = 0;
      this.draw();
    });
  }

  private draw(): void {
    const t = this.turning;
    const f = t && this.frames.get(t.frame);
    if (!t?.model || !f) return;
    try {
      const wide = f.element.clientWidth;
      const scale = Math.min(this.scale(), 2048 / Math.max(wide, t.height, 1));
      const canvas = t.model.draw(t.gaze, wide * scale, t.height * scale);
      if (t.canvas === canvas) return;
      t.canvas = canvas;
      this.fill(t.frame);
    } catch (err) {
      this.stills.set(f.view.key, { error: (err as Error).message });
      this.end(false);
    }
  }

  private keep(key: string, model: Model, gaze: Gaze, width: number, height: number): void {
    try {
      this.stills.set(key, { url: model.picture(gaze, width, height) });
    } catch (err) {
      this.stills.set(key, { error: (err as Error).message });
    }
  }

  private fill(id: string): void {
    const { element, view, url } = this.frames.get(id)!;
    const t = this.turning?.frame === id ? this.turning : undefined;
    element.classList.toggle("turning", !!t?.canvas);
    element.title = t?.canvas ? "Drag to turn it, scroll to come nearer. Double-click: as it was at first. Esc: done" : "Click to turn it";
    element.setAttribute("aria-label", t?.canvas ? "The model. The arrow keys turn it" : "The model. Enter: turn it");
    if (t?.canvas) {
      t.canvas.style.height = `${t.height}px`;
      if (element.firstChild !== t.canvas) element.replaceChildren(t.canvas, ...(this.white.has(view.key) ? [el("span", "says over", WHITE)] : []));
      return;
    }
    const still = this.stills.get(view.key);
    const shown = still && "url" in still ? still.url : url;
    const words = t ? "Opening the model..." : still && "error" in still ? still.error : shown ? (this.white.has(view.key) ? WHITE : "") : view.large ? "A large model: click to see it" : "Drawing the model...";
    const parts: HTMLElement[] = [];
    if (shown) {
      const had = element.querySelector("img");
      const img = had?.src === shown ? had : el("img");
      if (img !== had) {
        img.src = shown;
        img.draggable = false;
      }
      img.alt = "The model";
      parts.push(img);
    }
    if (words) parts.push(el("span", shown ? "says over" : "says", words));
    element.replaceChildren(...parts);
    if (!shown && !still && !view.large && !t) this.want(id, view.key);
  }

  /** A picture of it from its file, when its turn comes. */
  private want(id: string, key: string): void {
    if (this.wanted.has(key)) return;
    this.wanted.add(key);
    this.tail = this.tail.then(async () => {
      const f = this.frames.get(id);
      if (f?.view.key !== key || this.stills.has(key)) return;
      try {
        const { model, models } = await this.read(f.at, key);
        // The one that turns has the drawing surface: it is drawn again at once, before the page is.
        this.keep(key, model, models.FIRST_LOOK, STILL.width, STILL.height);
        model.close();
        this.draw();
      } catch (err) {
        this.stills.set(key, { error: (err as Error).message });
      }
      for (const [other, x] of this.frames) if (x.view.key === key) this.fill(other);
    }).finally(() => this.wanted.delete(key));
  }

  private async read(at: ModelAt, key: string): Promise<{ model: Model; models: Models }> {
    let a = this.asked.get(key);
    if (!a) {
      let [done, no]: [(b: ArrayBuffer) => void, (e: Error) => void] = [() => undefined, () => undefined];
      const bytes = new Promise<ArrayBuffer>((y, n) => ([done, no] = [y, n]));
      this.asked.set(key, (a = { done, no, bytes }));
      this.ask(at, key);
    }
    const [models, bytes] = await Promise.all([(this.script ??= this.load()), a.bytes]);
    const model = await models.read(bytes);
    if (model.white) this.white.add(key);
    return { model, models };
  }
}
