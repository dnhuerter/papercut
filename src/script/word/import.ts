// Word files: mammoth turns them into HTML. What gets lost on the way is marked before and put back after:
// page breaks, tabs, the look of the text, tables, pictures, headers and footers.
import mammoth from "mammoth";
import type { Running } from "../pages/running";
import { all, child, create, first, openWord, readXml, relationshipsOf, setValue, value, type WordFile } from "./file";
import { applyLooks, lookStyles, markLooks } from "./looks";
import { applyOrigins, markOrigins } from "./origins";
import { applyPictures, markPictures } from "./pictures";
import { readRunning } from "./running";
import { applyTables, markTables, tableStyles } from "./tables";

const DOCUMENT = "word/document.xml";
const PAGE_BREAK = '<hr class="pageBreak" />';
const PAGE_MARK = '<i class="pageBreak"></i>'; // unlike a line, it can stand inside a paragraph
const STYLES = [
  "p[style-name='Title'] => h1:fresh",
  "p[style-name='Titel'] => h1:fresh",
  "p[style-name='Subtitle'] => h2:fresh",
  "p[style-name='Untertitel'] => h2:fresh",
  "u => u",
  "strike => s",
  "br[type='page'] => hr.pageBreak",
];

export async function wordToHtml(file: File, withOrigins = false): Promise<{ html: string; running: Running | null }> {
  const word = await openWord(await file.arrayBuffer());
  const links = await readXml(word.zip, relationshipsOf(DOCUMENT));
  const running = await readRunning(word, async (part, path) => convert(asDocument(part, word), await readXml(word.zip, path), word));
  if (withOrigins) markOrigins(word.text);
  const body = await convert(word.text, links, word);
  if (withOrigins) applyOrigins(body);
  for (const mark of body.querySelectorAll<HTMLElement>("i.pageBreak")) openPage(mark);
  for (const el of body.querySelectorAll<HTMLElement>("p, li, h1, h2, h3, h4")) {
    if (el.textContent?.includes("\t")) el.style.whiteSpace = "pre-wrap"; // otherwise a tab counts as a space
  }
  return { html: body.innerHTML, running };
}

/** One part of the file as HTML. mammoth only reads the document itself, so the part takes its place. */
async function convert(part: Document, links: Document, word: WordFile) {
  for (const paragraph of all(part, "p")) markPageBreak(paragraph, word);
  const [looks, tables, pictures] = [markLooks(part, word), markTables(part), markPictures(part)];
  const write = (path: string, xml: Document) => word.zip.file(path, new XMLSerializer().serializeToString(xml));
  write(DOCUMENT, part);
  write(relationshipsOf(DOCUMENT), links);
  const arrayBuffer = await word.zip.generateAsync({ type: "arraybuffer" });
  const styleMap = [...STYLES, ...lookStyles(looks), ...tableStyles(tables)];
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer }, { styleMap });
  const { body } = new DOMParser().parseFromString(html.replaceAll(PAGE_BREAK, PAGE_MARK), "text/html");
  applyLooks(body, looks);
  applyTables(body, tables);
  await applyPictures(body, pictures);
  return body;
}

/** "Page break before" becomes a break at the start of the paragraph, which mammoth knows. */
function markPageBreak(paragraph: Element, { styles }: WordFile) {
  const settings = child(paragraph, "pPr");
  const setting = first([settings, ...styles.ofParagraph(settings).map((s) => child(s, "pPr"))], "pageBreakBefore");
  if (!setting || /^(0|false|off)$/.test(value(setting))) return;
  const [run, mark] = [create(paragraph, "r"), create(paragraph, "br")];
  setValue(mark, "page", "type");
  run.append(mark);
  if (settings) settings.after(run);
  else paragraph.prepend(run);
}

/** A header or footer with the frame of a document around it. */
function asDocument(part: Document, { text }: WordFile) {
  const page = text.cloneNode(true) as Document;
  child(page.documentElement, "body")!.replaceChildren(...[...part.documentElement.children].map((el) => page.importNode(el, true)));
  return page;
}

/** Word puts a page break inside a paragraph, here what follows is a new one. It opens the page, see pages/break.ts. */
function openPage(mark: HTMLElement) {
  if (mark.closest("table")) return mark.remove(); // pages end between rows, not inside of cells
  const first = mark.closest<HTMLElement>("p, h1, h2, h3, h4, li") ?? mark;
  const rest = document.createRange();
  rest.setStartAfter(mark);
  rest.setEnd(first, first === mark ? 0 : first.childNodes.length);
  let opening = (first.matches("p, h1, h2, h3, h4") ? first.cloneNode() : document.createElement("p")) as HTMLElement;
  opening.append(rest.extractContents());
  if (first.dataset.origin) opening.dataset.origin = first.dataset.origin;
  if (first.matches("li")) first.append(opening);
  else first.after(opening);
  mark.remove();
  const next = opening.nextElementSibling as HTMLElement | null;
  if (isEmpty(opening) && next?.matches("p, h1, h2, h3, h4")) {
    opening.remove();
    opening = next;
  }
  if (isEmpty(first)) first.remove();
  opening.style.breakBefore = "page";
}

const isEmpty = (el: HTMLElement) => !el.textContent && !el.querySelector("img");
