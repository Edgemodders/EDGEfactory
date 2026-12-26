// The groups the block list is shown in: EDGEfactory's, and the person's own, which any block can be put in.
// A layout holds only what the person changed. Every change gives a new layout, or says why it cannot be.
import { BlockKind, GROUPS, MY_BLOCKS } from "./blocks";

export interface Layout {
  /** The person's own groups, in order. */
  groups: string[];
  /** The groups not shown. */
  hidden: string[];
  /** The blocks put in another group than their own, in the order they were put there. */
  placed: Record<string, string>;
}

export interface Group {
  name: string;
  /** The person's: it can be renamed and removed. */
  own: boolean;
  hidden: boolean;
  kinds: BlockKind[];
}

export const NO_LAYOUT: Layout = { groups: [], hidden: [], placed: {} };
const LONGEST = 40;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A layout from its file; what is not right in it is left out. */
export function readLayout(raw: any): Layout {
  const names = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && !!x.trim()))];
  const placed = raw?.placed && typeof raw.placed === "object" ? Object.entries(raw.placed).filter((e): e is [string, string] => typeof e[1] === "string") : [];
  return { groups: names(raw?.groups).filter((g) => !isShipped(g)), hidden: names(raw?.hidden), placed: Object.fromEntries(placed) };
}

/** A block's name in the list of a group: an EDGE tool's own group says the tool's name already. */
export const nameIn = (group: string, title: string): string => (title.startsWith(`${group}: `) ? title.slice(group.length + 2) : title);

const isShipped = (name: string) => [...GROUPS, MY_BLOCKS].some((g) => same(g, name));

/** The group a block is in. */
export function groupOf(l: Layout, kind: BlockKind): string {
  const put = Object.prototype.hasOwnProperty.call(l.placed, kind.kind) ? l.placed[kind.kind] : undefined;
  return put && (l.groups.includes(put) || GROUPS.includes(put) || put === MY_BLOCKS) ? put : kind.group;
}

/** Every group with its blocks: the person's own first, then EDGEfactory's. A group of the person's shows when empty, to drop into. */
export function groupsOf(l: Layout, kinds: readonly BlockKind[]): Group[] {
  const order = Object.keys(l.placed);
  const inside = (name: string) => {
    const all = kinds.filter((k) => groupOf(l, k) === name);
    const home = all.filter((k) => k.group === name);
    return [...home, ...all.filter((k) => k.group !== name).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))];
  };
  return [...l.groups, MY_BLOCKS, ...GROUPS]
    .map((name) => ({ name, own: l.groups.includes(name), hidden: l.hidden.includes(name), kinds: inside(name) }))
    .filter((g) => g.name !== MY_BLOCKS || g.kinds.length);
}

/** Why a group cannot have this name; `but` is the one being renamed. */
export function nameProblem(l: Layout, name: string, but?: string): string | undefined {
  const n = name.trim();
  if (!n) return "Give the group a name";
  if (n.length > LONGEST) return `Use ${LONGEST} letters or fewer`;
  if (isShipped(n) || l.groups.some((g) => same(g, n) && g !== but)) return `There is a group "${n}" already`;
  return undefined;
}

const named = (l: Layout, name: string, but?: string): string => {
  const wrong = nameProblem(l, name, but);
  if (wrong) throw new Error(wrong);
  return name.trim();
};

export const addGroup = (l: Layout, name: string): Layout => ({ ...l, groups: [...l.groups, named(l, name)] });

export function renameGroup(l: Layout, from: string, to: string): Layout {
  const name = named(l, to, from);
  const swap = (g: string) => (g === from ? name : g);
  return { groups: l.groups.map(swap), hidden: l.hidden.map(swap), placed: Object.fromEntries(Object.entries(l.placed).map(([k, g]) => [k, swap(g)])) };
}

/** Its blocks go back to the groups they came from. */
export function removeGroup(l: Layout, name: string): Layout {
  return { groups: l.groups.filter((g) => g !== name), hidden: l.hidden.filter((g) => g !== name), placed: Object.fromEntries(Object.entries(l.placed).filter(([, g]) => g !== name)) };
}

/** Puts blocks in a group, after the ones there. */
export function place(l: Layout, kinds: readonly BlockKind[], group: string): Layout {
  const ids = kinds.map((k) => k.kind);
  const rest = Object.entries(l.placed).filter(([k]) => !ids.includes(k));
  return { ...l, placed: Object.fromEntries([...rest, ...kinds.filter((k) => k.group !== group).map((k) => [k.kind, group] as const)]) };
}

/** Shows only these groups. */
export const showOnly = (l: Layout, all: readonly string[], shown: readonly string[]): Layout => ({ ...l, hidden: all.filter((g) => !shown.includes(g)) });
