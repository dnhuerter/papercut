// The empty space above the first line of a page. It is drawn by CSS (`.pageSpace::before`), not by an element:
// an element in the text would stop the arrow keys and Backspace there.
import type { Node as PMNode } from "@tiptap/pm/model";
import { Decoration } from "@tiptap/pm/view";
import type { PageStart } from "./model";

export const SPACE = "pageSpace";
const HEIGHT = "--space";

/** Marks the paragraph, or the text from the middle of one, that starts a page. */
export function spaceAbove(doc: PMNode, { pos, space }: PageStart) {
  const attrs = { class: SPACE, style: `${HEIGHT}: ${space.toFixed(1)}px` };
  const $pos = doc.resolve(pos);
  if ($pos.parentOffset === 0) return Decoration.node($pos.before(), $pos.after(), attrs, attrs);
  return Decoration.inline(pos, pos + $pos.nodeAfter!.nodeSize, { ...attrs, nodeName: "span" }, attrs);
}

/** The space above an element, 0 for all that do not start a page. */
export const spaceOf = (el: Element) => (el.classList.contains(SPACE) ? Number.parseFloat((el as HTMLElement).style.getPropertyValue(HEIGHT)) : 0);
