// The empty space above the first line of a page. It is drawn by CSS (`.pageSpace::before`), not by an element:
// an element in the text would stop the arrow keys and Backspace there.
import type { Node as PMNode } from "@tiptap/pm/model";
import { Decoration } from "@tiptap/pm/view";
import type { PageStart } from "./model";

export const SPACE = "pageSpace";
const HEIGHT = "--space";

/** Marks the paragraph, or the text from the middle of one, that starts a page. */
export function spaceAbove(doc: PMNode, { pos, space, inside }: PageStart) {
  if (inside !== undefined) return Decoration.node(pos, pos + 1, {}, { space, inside }); // the clip makes the space itself
  const attrs = { class: SPACE, style: `${HEIGHT}: ${space.toFixed(1)}px` };
  const $pos = doc.resolve(pos);
  if ($pos.parent.type.name === "table") return Decoration.widget(pos, () => emptyRow(space), { space, side: -1, ignoreSelection: true });
  if ($pos.parentOffset === 0) return Decoration.node($pos.before(), $pos.after(), attrs, { space });
  return Decoration.inline(pos, pos + $pos.nodeAfter!.nodeSize, { ...attrs, nodeName: "span" }, { space });
}

/** In a table the space is a row without cells: rows have no place for `::before`. */
function emptyRow(space: number) {
  const row = document.createElement("tr");
  row.className = SPACE;
  row.style.setProperty(HEIGHT, `${space.toFixed(1)}px`);
  return row;
}

export function spaceAboveRow(row: Element) {
  const before = row.previousElementSibling;
  return before?.classList.contains(SPACE) ? before : null;
}

/** The space above an element, 0 for all that do not start a page. */
export const spaceOf = (el: Element | null) =>
  el?.classList.contains(SPACE) ? Number.parseFloat((el as HTMLElement).style.getPropertyValue(HEIGHT)) : 0;
