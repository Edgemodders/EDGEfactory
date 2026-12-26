import { iconOf } from "../core/icons";

/** An element with a class, text and children, in one line. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", ...inside: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...inside);
  return e;
}

export function button(text: string, title: string, press: () => void, cls = ""): HTMLButtonElement {
  const b = el("button", cls, text);
  b.type = "button";
  b.title = title;
  b.addEventListener("click", press);
  return b;
}

export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string> = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v);
  return e;
}

/** A block's icon (core/icons.ts). */
export function blockIcon(kind: string, size: number): SVGSVGElement {
  const i = iconOf({ kind });
  const s = svg("svg", { viewBox: "0 0 24 24", width: `${size}`, height: `${size}`, class: "tool-icon", "aria-hidden": "true" });
  s.append(svg("path", { d: i.lines, stroke: "currentColor", "stroke-width": "1.6", fill: "none" }), ...(i.filled ? [svg("path", { d: i.filled, fill: "currentColor" })] : []));
  return s;
}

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

/** A block's page, drawn by VS Code's markdown renderer, as elements markdown can make and nothing else. */
export function cleanHtml(html: string): DocumentFragment {
  const into = document.createDocumentFragment();
  clean(new DOMParser().parseFromString(html, "text/html").body, into);
  return into;
}
