// The properties tab's page: a block's name, group and description, and its guide in markdown with the
// preview beside it. Each letter goes to the extension, which keeps it (src/properties.ts). In the side bar's
// Properties view (body.side) the same but the page, which opens in its tab.

import { FromProperties, ToProperties } from "../messages";
import { button, el } from "./dom";

declare function acquireVsCodeApi(): { postMessage(m: FromProperties): void };
const vscode = acquireVsCodeApi();
const side = document.body.classList.contains("side");
/** The block shown: what is typed goes to it. */
let kind = "";

const field = <T extends HTMLElement>(name: string, input: T, hint: string): HTMLElement => {
  input.id = name.toLowerCase();
  const label = el("label", "", name);
  label.htmlFor = input.id;
  return el("div", "field", label, input, el("div", "hint", hint));
};

const title = el("input");
title.maxLength = 60;
const group = el("select");
const description = el("textarea");
description.rows = 3;
description.maxLength = 400;
const inline = el("input");
inline.type = "checkbox";
inline.id = "inline";
const inlineLabel = el("label", "", "Type in the block on the canvas");
inlineLabel.htmlFor = inline.id;
const inlineRow = el("div", "check", inline, inlineLabel);
inlineRow.hidden = true;
const text = el("textarea");
text.id = "text";
text.setAttribute("aria-label", "The page, in markdown");
text.placeholder = "## What it is for\n\nWrite a short guide for whoever uses this block.";
const preview = el("article");
preview.id = "preview";
const state = el("span", "state");
state.setAttribute("role", "status");
const reset = button("Use EDGEfactory's Words", "Put back the name and description this block came with", () => vscode.postMessage({ type: "reset", kind }));
const pageButton = button("Edit the Page...", "Its page, a short guide in markdown, in a tab", () => vscode.postMessage({ type: "tab" }));
const none = el("p", "hint", "Choose a block in the Blocks view to see its properties here.");
none.hidden = true;

const about = () => {
  state.textContent = "";
  vscode.postMessage({ type: "about", kind, title: title.value, description: description.value, ...(inlineRow.hidden ? {} : { inline: inline.checked }) });
};
title.addEventListener("input", about);
inline.addEventListener("change", about);
description.addEventListener("input", about);
group.addEventListener("change", () => vscode.postMessage({ type: "group", kind, group: group.value }));
text.addEventListener("input", () => {
  state.textContent = "";
  vscode.postMessage({ type: "page", kind, text: text.value });
});

/** Types over the selection, as the keyboard would, so Ctrl+Z takes it back. */
function type(words: string, select?: [number, number]): void {
  text.focus();
  const at = text.selectionStart;
  document.execCommand("insertText", false, words);
  if (select) text.setSelectionRange(at + select[0], at + select[1]);
}
function wrap(mark: string, or: string): void {
  const chosen = text.value.slice(text.selectionStart, text.selectionEnd) || or;
  type(`${mark}${chosen}${mark}`, [mark.length, mark.length + chosen.length]);
}
/** Puts a mark before each line chosen. */
function lines(mark: string): void {
  const from = text.value.lastIndexOf("\n", text.selectionStart - 1) + 1;
  const next = text.value.indexOf("\n", text.selectionEnd);
  text.setSelectionRange(from, next < 0 ? text.value.length : next);
  type(text.value.slice(from, text.selectionEnd).split("\n").map((l) => mark + l).join("\n"));
}
const tools = el("div", "tools",
  button("B", "Bold (Ctrl+B)", () => wrap("**", "bold")), button("I", "Italic (Ctrl+I)", () => wrap("*", "italic")),
  button("Heading", "Make the line a heading", () => lines("## ")), button("List", "Make the lines a list", () => lines("- ")),
  button("Code", "Code, or a value as it is typed", () => wrap("`", "code")),
  button("Link", "A link to a page", () => {
    const words = text.value.slice(text.selectionStart, text.selectionEnd) || "words";
    type(`[${words}](https://)`, [words.length + 3, words.length + 11]);
  }), state);
text.addEventListener("keydown", (e) => {
  const mark = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey ? ({ b: "**", i: "*" } as Record<string, string>)[e.key.toLowerCase()] : undefined;
  if (!mark) return;
  e.preventDefault();
  e.stopPropagation();
  wrap(mark, mark === "*" ? "italic" : "bold");
});

/** What markdown can make; the rest of a page's HTML is left out, its words kept. Pages come from assistants too. */
const TAGS = new Set("H1 H2 H3 H4 H5 H6 P BR HR UL OL LI STRONG B EM I S DEL CODE PRE BLOCKQUOTE TABLE THEAD TBODY TR TH TD A SPAN DIV".split(" "));
const DROPPED = new Set("SCRIPT STYLE TEMPLATE IFRAME OBJECT EMBED SVG MATH NOSCRIPT TITLE".split(" "));
function clean(from: Node, to: Node): void {
  for (const n of from.childNodes) {
    if (n.nodeType === Node.TEXT_NODE) to.appendChild(document.createTextNode(n.textContent ?? ""));
    if (!(n instanceof Element) || DROPPED.has(n.tagName.toUpperCase())) continue;
    let made: Node = to;
    if (TAGS.has(n.tagName)) {
      const e = document.createElement(n.tagName);
      const href = n.getAttribute("href") ?? "";
      if (e instanceof HTMLAnchorElement && /^https?:\/\//i.test(href)) {
        e.href = href;
        e.title = href;
      }
      made = to.appendChild(e);
    }
    clean(n, made);
  }
}

window.addEventListener("message", (e: MessageEvent<ToProperties>) => {
  const m = e.data;
  if (m.type === "none") {
    kind = "";
    aboutPart.hidden = true;
    none.hidden = false;
  } else if (m.type === "block") {
    // What is being typed stays as it is, unless it is another block now.
    const other = m.kind !== kind;
    kind = m.kind;
    aboutPart.hidden = false;
    none.hidden = true;
    if (other) state.textContent = "";
    const fill = (input: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      if (input.value !== value && (other || document.activeElement !== input)) input.value = value;
    };
    fill(title, m.title);
    fill(description, m.description);
    fill(text, m.page);
    group.replaceChildren(...m.groups.map((g) => new Option(g, g, false, g === m.group)));
    reset.hidden = !m.changed;
    inlineRow.hidden = m.inline === undefined;
    inline.checked = !!m.inline;
  } else if (m.type === "preview") {
    if (m.of !== text.value && document.activeElement === text) return; // a later one follows
    const into = document.createDocumentFragment();
    if (m.html === undefined) into.append(el("pre", "", m.of));
    else clean(new DOMParser().parseFromString(m.html, "text/html").body, into);
    preview.replaceChildren(into);
    if (!m.of.trim()) preview.replaceChildren(el("p", "hint", "Nothing is written yet. What you write shows here."));
  } else {
    state.textContent = m.error ? `Not saved: ${m.error}` : "Saved";
    state.classList.toggle("wrong", !!m.error);
  }
});
document.addEventListener("click", (e) => {
  const b = (e.target as Element).closest?.("button");
  if (!b) return;
  b.classList.add("hit");
  setTimeout(() => b.classList.remove("hit"), 100);
});

const aboutPart = el("section", "about", field("Name", title, "What the block list and the canvas call it"), field("Category", group, "Its group in the block list"), field("Description", description, "One or two sentences, shown when the block is pointed at"), inlineRow, reset);
if (side) {
  aboutPart.hidden = true;
  aboutPart.append(el("div", "row", pageButton, state));
  document.body.append(none, aboutPart);
} else {
  document.body.append(
    aboutPart,
    el("h2", "", "Page"),
    el("p", "hint", "A short guide to this block, in markdown. Guide, in the block's settings on the canvas, opens it."),
    tools, el("section", "page", text, preview),
  );
}
vscode.postMessage({ type: "ready" });
