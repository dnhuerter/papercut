// Headers and footers from Word. Page numbers and the tabs that lead to the middle or the right side are
// replaced by marks before mammoth reads the text, because it would drop what they mean.
import { PAGE, PAGES, type Row, type Running, type Side } from "../pages/running";
import { all, child, children, create, first, readXml, relationship, relationshipsOf, value, type WordFile } from "./file";

type Kind = "header" | "footer";
type Convert = (part: Document, relationships: string) => Promise<HTMLElement>;

const MARKS = { center: "\uE010", right: "\uE011" };
const SPLIT = /[\uE010\uE011]/;
const MARGIN_HEIGHT = 56; // px, see .running in page.css
const FIELD = /^\s*(PAGE|NUMPAGES)\b/;

/** Null if the document has neither. A document with several sections shows the first header and footer everywhere. */
export async function readRunning(word: WordFile, convert: Convert): Promise<Running | null> {
  const links = await readXml(word.zip, "word/_rels/document.xml.rels");
  const read = async (kind: Kind, type: string) => {
    const reference = all(word.text, `${kind}Reference`).find((r) => (value(r, "type") || "default") === type);
    const link = reference && [...links.getElementsByTagName("Relationship")].find((l) => l.getAttribute("Id") === relationship(reference));
    if (!link) return [];
    const path = new URL(link.getAttribute("Target")!, "file:///word/").pathname.slice(1);
    const part = await readXml(word.zip, path);
    markFields(part);
    for (const paragraph of all(part, "p")) markTabs(paragraph, word);
    return readRows(await convert(part, relationshipsOf(path)));
  };
  const running: Running = { header: await read("header", "default"), footer: await read("footer", "default") };
  const own = child(all(word.text, "sectPr")[0], "titlePg"); // the first page has its own
  if (own && !/^(0|false|off)$/.test(value(own))) running.first = { header: await read("header", "first"), footer: await read("footer", "first") };
  const parts = [running, running.first].flatMap((r) => (r ? [r.header, r.footer] : []));
  return parts.some((rows) => rows.length) ? running : null;
}

// ---------- before mammoth ----------
function markFields(part: Document) {
  for (const field of all(part, "fldSimple")) {
    const mark = markOf(value(field, "instr"));
    if (!mark) continue;
    const texts = all(field, "t");
    if (texts[0]) texts[0].textContent = mark;
    for (const rest of texts.slice(1)) rest.remove();
  }
  for (const code of all(part, "instrText")) {
    const mark = markOf(code.textContent ?? "");
    if (!mark) continue;
    removeResult(code);
    code.replaceWith(textElement(code, mark));
  }
}

const markOf = (instruction: string) => ({ PAGE, NUMPAGES: PAGES })[FIELD.exec(instruction)?.[1] ?? ""];

/** The number that Word showed last stands between the field's code and its end. */
function removeResult(code: Element) {
  const paragraph = code.closest("p")!;
  const pieces = [...paragraph.querySelectorAll("*")];
  for (const piece of pieces.slice(pieces.indexOf(code) + 1)) {
    if (piece.localName === "fldChar" && value(piece, "fldCharType") === "end") return;
    if (piece.localName === "t") piece.remove();
  }
}

function textElement(near: Element, text: string) {
  const el = create(near, "t");
  el.textContent = text;
  return el;
}

/** Word's own header has a stop in the middle and one on the right. */
function markTabs(paragraph: Element, { styles }: WordFile) {
  const settings = child(paragraph, "pPr");
  const places = [settings, ...styles.ofParagraph(settings).map((s) => child(s, "pPr"))];
  const stops = children(first(places, "tabs"), "tab")
    .filter((stop) => value(stop) !== "clear")
    .sort((a, b) => Number(value(a, "pos")) - Number(value(b, "pos")))
    .map((stop) => value(stop));
  const tabs = children(paragraph, "r").flatMap((run) => [...run.children].filter((el) => /^p?tab$/.test(el.localName)));
  for (const [i, tab] of tabs.entries()) {
    const side = value(tab, "alignment") || (stops.length ? stops[i] : ["center", "right"][i]);
    if (side === "center" || side === "right") tab.replaceWith(textElement(tab, MARKS[side]));
    else if (tab.localName === "ptab") tab.replaceWith(create(tab, "tab"));
  }
}

// ---------- after mammoth ----------
function readRows(body: HTMLElement): Row[] {
  for (const img of body.querySelectorAll("img")) fitPicture(img);
  for (const link of body.querySelectorAll("a")) link.replaceWith(...link.childNodes);
  const rows = [...body.children].flatMap((el) => (el instanceof HTMLTableElement ? [...el.rows].map(fromTable) : [fromParagraph(el)]));
  return rows.filter((row) => Object.values(row).some(Boolean));
}

/** Makes a logo fit into the margin. Print needs to know how many pixels there are per px. */
function fitPicture(img: HTMLImageElement) {
  const [width, height] = [Number(img.getAttribute("width")), Number(img.getAttribute("height"))];
  const scale = Math.min(1, MARGIN_HEIGHT / height);
  img.style.width = `${Math.round(width * scale)}px`;
  img.style.height = `${Math.round(height * scale)}px`;
  img.dataset.sharpness = (Number(img.dataset.pixels) / (width * scale)).toFixed(3);
}

/** The first cell stands on the left, the last one on the right. */
function fromTable({ cells }: HTMLTableRowElement): Row {
  const row: Row = {};
  for (const [i, cell] of [...cells].entries()) {
    const side: Side = i === 0 ? "left" : i === cells.length - 1 ? "right" : "center";
    const html = [...cell.children].map((el) => el.innerHTML).join("<br>");
    if (html) row[side] = row[side] ? `${row[side]} ${html}` : html;
  }
  return row;
}

function fromParagraph(el: Element): Row {
  const row: Row = {};
  const align = (el as HTMLElement).style?.textAlign;
  let side: Side = align === "center" || align === "right" ? align : "left";
  let range = document.createRange();
  range.setStart(el, 0);
  const add = () => {
    const piece = document.createElement("p");
    piece.append(withLook(range, el));
    if (piece.textContent?.trim() || piece.querySelector("img")) row[side] = (row[side] ?? "") + piece.innerHTML;
  };
  const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode as Text;
    for (let at = text.data.search(SPLIT); at >= 0; at = nextMark(text.data, at)) {
      range.setEnd(text, at);
      add();
      side = text.data[at] === MARKS.center ? "center" : "right";
      range = document.createRange();
      range.setStart(text, at + 1);
    }
  }
  range.setEnd(el, el.childNodes.length);
  add();
  return row;
}

/** A copy of the range. Inside a single span it would come without that span. */
function withLook(range: Range, within: Element) {
  let copy: Node = range.cloneContents();
  for (let around = range.commonAncestorContainer; around !== within; around = around.parentNode!) {
    if (!(around instanceof Element)) continue;
    const wrap = around.cloneNode();
    wrap.appendChild(copy);
    copy = wrap;
  }
  return copy;
}

function nextMark(text: string, after: number) {
  const next = text.slice(after + 1).search(SPLIT);
  return next < 0 ? -1 : after + 1 + next;
}
