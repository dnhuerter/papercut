// Word files: mammoth turns them into HTML, this adds what gets lost on the way: page breaks, tabs and the look.
import mammoth from "mammoth";
import { applyLooks, lookStyles, markLooks } from "./wordLooks";

const PAGE_BREAK = '<hr class="pageBreak" />';
const STYLES = [
  "p[style-name='Title'] => h1:fresh",
  "p[style-name='Titel'] => h1:fresh",
  "p[style-name='Subtitle'] => h2:fresh",
  "p[style-name='Untertitel'] => h2:fresh",
  "u => u",
  "strike => s",
  "br[type='page'] => hr.pageBreak",
];

export async function wordToHtml(original: File) {
  const { file, looks } = await markLooks(await original.arrayBuffer());
  const { value } = await mammoth.convertToHtml({ arrayBuffer: file }, { styleMap: [...STYLES, ...lookStyles(looks)] });
  // Word puts a page break inside a paragraph, here it stands between two
  const { body } = new DOMParser().parseFromString(value.replaceAll(PAGE_BREAK, `</p>${PAGE_BREAK}<p>`), "text/html");
  for (const mark of body.querySelectorAll<HTMLElement>("hr.pageBreak")) openPage(mark);
  for (const el of body.querySelectorAll<HTMLElement>("p, li, h1, h2, h3, h4")) {
    if (el.textContent?.includes("\t")) el.style.whiteSpace = "pre-wrap"; // otherwise a tab counts as a space
  }
  applyLooks(body, looks);
  return body.innerHTML;
}

/** The paragraph after the mark opens the new page, see pages/break.ts. */
function openPage(mark: HTMLElement) {
  const isEmpty = (el: Element | null) => el?.tagName === "P" && !el.childNodes.length;
  if (isEmpty(mark.previousElementSibling)) mark.previousElementSibling!.remove();
  if (isEmpty(mark.nextElementSibling)) mark.nextElementSibling!.remove();
  let opening = mark.nextElementSibling as HTMLElement | null;
  if (!opening?.matches("p, h1, h2, h3, h4")) {
    opening = document.createElement("p"); // a list or the end of the script follows
    mark.after(opening);
  }
  opening.style.breakBefore = "page";
  mark.remove();
}
