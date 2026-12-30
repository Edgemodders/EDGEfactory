// The blocks' icons, as SVG paths on a 24 by 24 grid, drawn in one colour: beside a block's name in the drawers and
// the search, and alone in the quick access tools. Lines, with the few filled parts apart.
import { BlockKind, PIPELINE_PREFIX } from "./blocks";

export interface Icon {
  lines: string;
  filled?: string;
}

const PAGE = "M5 2.5h9.5l5 5v14h-14.5zM14.5 2.5v5h5";
const FOLDER = "M2.5 4.5h6.5l2.5 3h10v12.5h-19z";

export const ICONS: Record<string, Icon> = {
  "text": { lines: "M4 7v-3.5h16v3.5M12 3.5v17M8.5 20.5h7" },
  "image-file": { lines: `${PAGE}M7.5 18.5l3.5-5 2.5 3 1.5-1.5 2.5 3.5z`, filled: "M8 8h2.5v2.5h-2.5z" },
  "model-file": { lines: `${PAGE}M12.2 10l4 2.2v4.4l-4 2.2-4-2.2v-4.4zM8.2 12.2l4 2.2 4-2.2M12.2 14.4v4.4` },
  "project": { lines: `${FOLDER}M6 12h8M6 15.5h5` },
  "project-pack": { lines: `${FOLDER}M8 10.8h8v6.4h-8zM8 13h8M12 10.8v2.2` },
  "text-to-image": { lines: "M2.5 5v-2.5h8v2.5M6.5 2.5v8.5M4.8 11h3.4M13.5 6.5h8v15h-15v-7M9 19l4-5.5 3 3.5 1.7-2 2.3 4" },
  "edit-image": { lines: "M12 4h-9.5v17h17v-9M5 18.5l4-5.5 3 3.5 1.7-2 2.8 4M12.5 11.5l.8-3.3 6.2-6.2 2.5 2.5-6.2 6.2z" },
  "upscale": { lines: "M2.5 10.5v-8h19v19h-8M2.5 14.5h7v7h-7zM12 12l6-6M13 6h5v5" },
  "image-to-views": { lines: "M2.5 2.5h19v19h-19zM12 2.5v19M2.5 12h19", filled: "M5.2 5.2h4v4h-4zM15.9 5.2h1.8v4h-1.8zM5.2 14.7h4v4h-4zM15.9 14.7h1.8v4h-1.8z" },
  "image-to-3d": { lines: "M8.5 16.5h-6v-14h16v5M5 14l4-5.5 2 2.5M16 10l5.5 3v6l-5.5 3-5.5-3v-6zM10.5 13l5.5 3 5.5-3M16 16v6" },
  "edgefab-make-prop": { lines: "M2.5 4.5h13v13h-13zM2.5 4.5l13 13M5.8 4.5l9.7 9.7M2.5 7.8l9.7 9.7M20 4.5v13M18 4.5h4M18 17.5h4M2 21h20" },
  "edgefab-game-materials": { lines: "M8.5 4.5l6 3.4v7.6l-6 3.4-6-3.4v-7.6zM2.5 7.9l6 3.4 6-3.4M8.5 11.3v7.6M17.5 3.5h4v4h-4zM17.5 9.8h4v4h-4z", filled: "M16.7 15.5h5.6v5.6h-5.6z" },
  "edgemat-material-picture": { lines: "M2.5 5v-2.5h8v2.5M6.5 2.5v8.5M4.8 11h3.4M13.5 6.5h8v15h-15v-7M12 14h9.5M17 6.5v7.5M10 14v7.5M17.5 14v7.5" },
  "edgemat-new-material": { lines: "M18.3 11.2a8.3 8.3 0 1 1-6-6M5.8 13.5a5 5 0 0 1 4.7-5M18.5 2v7M15 5.5h7" },
  "edgefx-design": { lines: "M2.5 2.5h19v19h-19zM12 5.5v3.5M12 15v3.5M5.5 12h3.5M15 12h3.5", filled: "M12 9l3 3-3 3-3-3z" },
  "edgefx-animate": { lines: "M2.5 6h12v12h-12zM17.5 6h1.5v12h-1.5M21.5 6v12", filled: "M8.5 8.5l3.5 3.5-3.5 3.5-3.5-3.5z" },
  "edgefx-effect-picture": { lines: "M2.5 2.5h19v19h-19zM8.8 2.5v19M15.2 2.5v19M2.5 8.8h19M2.5 15.2h19", filled: "M5.6 10.9l1.1 1.1-1.1 1.1-1.1-1.1zM12 10l2 2-2 2-2-2zM18.4 9.2l2.8 2.8-2.8 2.8-2.8-2.8z" },
  "edgefx-effect": { lines: "M12 2v5M12 17v5M2 12h5M17 12h5M5 5l3.3 3.3M15.7 15.7l3.3 3.3M19 5l-3.3 3.3M8.3 15.7l-3.3 3.3", filled: "M12 9l3 3-3 3-3-3z" },
  "edgefx-change-effect": { lines: "M8.5 2v3.3M8.5 11.7v3.3M2 8.5h3.3M11.7 8.5h3.3M3.9 3.9l2.3 2.3M13.1 3.9l-2.3 2.3M3.9 13.1l2.3-2.3M11 17h11M11 21h11", filled: "M8.5 6.6l1.9 1.9-1.9 1.9-1.9-1.9zM17.5 15.4h2.2v3.2h-2.2zM13 19.4h2.2v3.2h-2.2z" },
  "edgefx-play": { lines: "M2.5 3.5h19v13h-19zM12 16.5v5M7.5 21.5h9", filled: "M9.8 6.5l6 3.5-6 3.5z" },
  "add-to-project": { lines: `${FOLDER}M12 10.3v7M8.5 13.8h7` },
  "shadow-box": { lines: "M2.5 2.5h19v19h-19zM7.5 7.5h9v9h-9zM2.5 2.5l5 5M21.5 2.5l-5 5M2.5 21.5l5-5M21.5 21.5l-5-5", filled: "M12 9.3l2.7 2.7-2.7 2.7-2.7-2.7z" },
  "pick": { lines: "M2.5 2.5h8v8h-8zM13.5 2.5h8v8h-8zM2.5 13.5h8v8h-8zM13.5 17.5l3 3 5.5-6.5" },
  "judge": { lines: "M12 2.5v19M7.5 21.5h9M4 6.5h16M4 6.5l-2.5 7h5zM20 6.5l-2.5 7h5z", filled: "M12 4.3l2.2 2.2-2.2 2.2-2.2-2.2z" },
  "yes-or-no": { lines: "M2 12h5.5M7.5 12l6-6h6M7.5 12l6 6h6M17 3l3 3-3 3M16.5 15.5l5 5M21.5 15.5l-5 5", filled: "M7.5 9.4l2.6 2.6-2.6 2.6-2.6-2.6z" },
  "note": { lines: "M3.5 3.5h17v11l-6 6h-11zM14.5 20.5v-6h6M7 8h10M7 11.5h6" },
};

/** Any pipeline: blocks wired together. */
export const PIPELINE_ICON: Icon = { lines: "M2 4h5v5h-5zM2 15h5v5h-5zM17 9.5h5v5h-5zM7 6.5h5v11h-5M12 12h5", filled: "M10.3 10.3h3.4v3.4h-3.4z" };
/** A block of the person's own: a block with its ports, and a mark on it. */
export const OWN_ICON: Icon = { lines: "M5.5 4h13v16h-13zM5.5 8.5h13M2 14h3.5M18.5 14h3.5", filled: "M12 10.8l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1z" };

/** A kind's icon, also for one that is not there any more. */
export const iconOf = (kind: Pick<BlockKind, "kind">): Icon =>
  (Object.prototype.hasOwnProperty.call(ICONS, kind.kind) ? ICONS[kind.kind] : kind.kind.startsWith(PIPELINE_PREFIX) ? PIPELINE_ICON : OWN_ICON);
