// Every rule for the path at the top of the panel, as pure functions.
import { baseName } from "../util";

export interface Step {
  name: string;
  path: string;
  project: boolean;
}

export const isInside = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

/** The folders from the allowed folder `root` down to `path`. Pinned ones are marked as projects. */
export function trail(path: string, root: string, projects: string[]): Step[] {
  const step = (name: string, at: string): Step => ({ name, path: at, project: projects.includes(at) });
  const list = [step(baseName(root), root)];
  for (const name of path.slice(root.length).split("/").filter(Boolean)) list.push(step(name, `${list.at(-1)!.path}/${name}`));
  return list;
}

/**
 * How many folders go into the "…" menu when the path is too long. They go from the top, so what is
 * closest to the open folder stays, and always the last name.
 * `widths`: every name, `room`: what they can take up together, `dots`: the menu's button.
 */
export function folded(widths: number[], room: number, dots: number): number {
  let total = widths.reduce((sum, w) => sum + w, 0);
  if (total <= room) return 0;
  total += dots;
  let count = 0;
  while (total > room && count < widths.length - 1) total -= widths[count++];
  return count;
}
