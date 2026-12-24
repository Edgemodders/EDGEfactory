// Which page of the docs covers which part of EDGEfactory (no VS Code imports): a book on each view's title bar, one
// on the canvas's tab and the properties tab, and Open the Docs, which EDGEkit also shows on the side bar's own
// header. The pages belong on the EDGE wiki, https://edgemodders.ai/wiki/, which has nothing on EDGEfactory before its
// first release (the wiki describes what modders can install). Until then each opens the docs site's page that
// covers it. At the first release: write the wiki pages named here, set WIKI_LIVE, and check each answers.
import { DOCS_URL } from "./links";

export const WIKI_URL = "https://edgemodders.ai/wiki/";
export const WIKI_LIVE = false;

export interface DocsPage {
  /** On the wiki, from its root. */
  wiki: string;
  /** On the docs site, until then. */
  site: string;
}

/** The front page: Open the Docs. */
export const HOME: DocsPage = { wiki: "edgefactory/index.html", site: "" };

/** Each view's page, by the end of its view id (`edgefactory.<view>`), with a command `edgefactory.docs.<view>`. */
export const VIEW_PAGES: Record<string, DocsPage> = {
  pipelines: { wiki: "edgefactory/pipelines.html", site: "pipelines.html" },
  blocks: { wiki: "edgefactory/blocks.html", site: "blocks.html" },
  properties: { wiki: "edgefactory/blocks.html#a-blocks-properties", site: "blocks.html#a-blocks-properties" },
};

/** The page for an editor tab, by its view type (VS Code may put `mainThreadWebview-` before a panel's). */
export function pageForTab(viewType: string | undefined): DocsPage {
  if (viewType === "edgefactory.canvas") return { wiki: "edgefactory/canvas.html", site: "canvas.html" };
  if (viewType?.endsWith("edgefactory.properties")) return VIEW_PAGES.properties;
  return HOME;
}

export const urlOf = (page: DocsPage): string => (WIKI_LIVE ? WIKI_URL + page.wiki : DOCS_URL + page.site);
