// The path at the top of the panel. Every folder in it is a way back.
import { health } from "../api";
import { $, baseName, esc } from "../util";
import { go } from "./context";

/** `below`: the name of a recording or search that sits inside the folder. */
export function showCrumbs(path: string | null, below?: string) {
  const crumbs = [{ name: "Recordings", path: "" }, ...folders(path)];
  const here = below ?? crumbs.pop()!.name;
  const links = crumbs.map((c) => `<button class="crumb" data-path="${esc(c.path)}">${esc(c.name)}</button><span class="crumbSep">/</span>`);
  $("#srcCrumbs").innerHTML = `${links.join("")}<span class="crumb cur">${esc(here)}</span>`;
}

export function initCrumbs() {
  $("#srcCrumbs").addEventListener("click", (e) => {
    const path = (e.target as HTMLElement).closest<HTMLElement>("[data-path]")?.dataset.path;
    if (path !== undefined) go.folder(path || null);
  });
}

/** The allowed folder a path is in, none for a single file picked from elsewhere. */
export const rootOf = (path: string | null) => health?.roots.find((r) => path === r || path?.startsWith(`${r}/`));

/** The folders from the allowed root down to the path. */
function folders(path: string | null) {
  const root = rootOf(path);
  if (!path || !root) return [];
  const list = [{ name: baseName(root), path: root }];
  for (const name of path.slice(root.length).split("/").filter(Boolean)) list.push({ name, path: `${list.at(-1)!.path}/${name}` });
  return list;
}
