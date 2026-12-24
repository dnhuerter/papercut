// "MOD: …" and "OT: …" are often lines of one paragraph. Each gets its own on import, so that it can have its own speaker.
import { readLabel } from "./label";

export function splitAtLabels(body: HTMLElement) {
  for (const br of body.querySelectorAll<HTMLElement>("p > br")) if (startsWithLabel(br)) splitAt(br);
}

function startsWithLabel(br: HTMLElement) {
  let line = "";
  for (let next = br.nextSibling; next && next.nodeName !== "BR"; next = next.nextSibling) line += next.textContent;
  return !!readLabel(line)?.role;
}

/** What follows the line break goes to a paragraph of the same look. */
function splitAt(br: HTMLElement) {
  const first = br.parentElement!;
  const second = first.cloneNode() as HTMLElement;
  second.style.breakBefore = "";
  while (br.nextSibling) second.append(br.nextSibling);
  first.after(second);
  br.remove();
}
