// Filter, as in every EDGE tool (the owner's rule; EDGEweb's CLAUDE.md, "Search and Filter"): it narrows the rows
// a list shows to those with every word typed, in any order, in their name or path. It never adds a row, and it
// stays until it is cleared. No VS Code in here: the side bar's views and the canvas's drawer use the same.

export class Filter {
  private typed = "";
  private words: string[] = [];

  constructor(text = "") {
    this.set(text);
  }

  get text(): string {
    return this.typed;
  }

  get on(): boolean {
    return this.words.length > 0;
  }

  set(text: string): void {
    this.typed = text.trim();
    this.words = this.typed.toLowerCase().split(/\s+/).filter(Boolean);
  }

  /** Whether a row stays: every word is somewhere in its name or path. */
  keeps(...names: (string | undefined)[]): boolean {
    const all = names.filter(Boolean).join("\n").toLowerCase();
    return this.words.every((w) => all.includes(w));
  }

  /** The line above the rows; `what` names the rows, more than one. */
  line(shown: number, of: number, what: string): string | undefined {
    if (!this.on) return undefined;
    return shown || !of ? `Filter "${this.typed}": ${shown} of ${of} ${what}` : `Filter "${this.typed}": none of the ${of} ${what} has that in its name or group. Clear the Filter to see them again.`;
  }
}

/**
 * Which rows the person folded and opened. A filter opens the rows its matches are in. One folded by hand
 * meanwhile stays folded, whatever is typed next and after the filter is cleared, until a new filter finds
 * something in it; one nobody touched goes back to how it was.
 */
export class Folds {
  private readonly plain = new Map<string, boolean>();
  /** What was folded and opened since the filter came on; none: it is off. */
  private meanwhile: Map<string, boolean> | undefined;

  /** Says whether a filter is on, before the rows are drawn again. */
  narrow(on: boolean): void {
    this.meanwhile = on ? this.meanwhile ?? new Map() : undefined;
  }

  note(row: string, open: boolean): void {
    this.plain.set(row, open);
    this.meanwhile?.set(row, open);
  }

  /** Rows are open at first. */
  isOpen(row: string): boolean {
    return (this.meanwhile ?? this.plain).get(row) ?? true;
  }
}
