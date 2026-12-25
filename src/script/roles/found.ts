// Lines of the script that were found in a recording. Kept by their words, so they survive edits elsewhere.
import type { Found } from "./guess";

const found = new Map<string, Found | null>(); // null: looked for, not there
let changed = () => {};

export const foundIn = (line: string) => found.get(line) ?? null;
export const isUnknown = (line: string) => !found.has(line);

/** Tells the margin to draw again. */
export function onFound(draw: () => void) {
  changed = draw;
}

export function addFound(places: [string, Found | null][]) {
  for (const [line, place] of places) found.set(line, place);
  if (places.some(([, place]) => place)) changed();
}

/** With other recordings, a line that was not there may be. */
export function forgetMissing() {
  for (const [line, place] of found) if (!place) found.delete(line);
}
