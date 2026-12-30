// Where a block of the script stood in its Word file. Every paragraph gets a numbered bookmark, which mammoth keeps,
// and the number ends up at the block as `data-origin`. Tables have theirs as a class, see tables.ts.
import { all, child, create, setValue } from "./file";

const NAME = "_papercut";

export function markOrigins(part: Document) {
  for (const [i, paragraph] of all(part, "p").entries()) {
    const [start, end] = [create(paragraph, "bookmarkStart"), create(paragraph, "bookmarkEnd")];
    for (const mark of [start, end]) setValue(mark, `${NAME}${i}`, "id");
    setValue(start, `${NAME}${i}`, "name");
    const settings = child(paragraph, "pPr");
    if (settings) settings.after(start, end);
    else paragraph.prepend(start, end);
  }
}

/** A block has several numbers if Word shows paragraphs as one, for example after a tracked change. */
export function applyOrigins(body: HTMLElement) {
  for (const mark of body.querySelectorAll<HTMLElement>(`a[id^="${NAME}"]`)) {
    const block = mark.closest<HTMLElement>("p, h1, h2, h3, h4, h5, h6, li");
    if (block) block.dataset.origin = [block.dataset.origin, mark.id.slice(NAME.length)].filter(Boolean).join(" ");
    const parent = mark.parentElement!;
    mark.remove();
    removeEmpty(parent);
  }
}

/** Only the bookmark kept this one alive. Cells stay, as they do without it. */
function removeEmpty(el: HTMLElement) {
  if (el.childNodes.length || el.matches("td, th, tr, body")) return;
  const parent = el.parentElement!;
  el.remove();
  removeEmpty(parent);
}
