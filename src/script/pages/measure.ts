// Reads the heights of the text from the window, as input for the rules in model.ts.
import type { Node as PMNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { scaleOf } from "../../util";
import { piecesOf, spaceBefore } from "../clip/pages";
import { type Block, type Line, PAPER } from "./model";
import { SPACE, spaceAboveRow, spaceOf } from "./space";

/** A piece of text or a whole line: `y` is its top in the window, the others are heights on the page. */
interface Box {
  y: number;
  top: number;
  bottom: number;
  start?: Omit<Line, "top">; // for a line in the middle of a clip
}

/** Turns a height in the window into one on the page. */
type OnPage = (y: number) => number;

/** Every block of text, with the spaces that page starts added so far taken out again. */
export function measure(view: EditorView, page: HTMLElement): Block[] {
  const [origin, scale] = [page.getBoundingClientRect().top, scaleOf(page)];
  const onPage: OnPage = (y) => (y - origin) / scale;
  let spaces = 0; // the sum of all so far
  const blocks: Block[] = [];
  let joined = 0; // up to this row of the table, cells reach down from the rows above
  view.state.doc.descendants((node, pos, _parent, index) => {
    if (node.type.name === "tableRow") {
      const row = view.nodeDOM(pos) as HTMLElement;
      const top = onPage((spaceAboveRow(row) ?? row).getBoundingClientRect().top) - spaces;
      spaces += spaceOf(spaceAboveRow(row));
      const bottom = onPage(row.getBoundingClientRect().bottom) - spaces;
      if (index > 0 && index < joined) blocks[blocks.length - 1].bottom = bottom;
      else blocks.push(rowBlock(pos, top, bottom));
      joined = Math.max(index ? joined : 0, index + Math.max(...node.children.map((cell) => cell.attrs.rowspan)));
      return false;
    }
    if (!node.isTextblock) return true;
    const el = view.nodeDOM(pos) as HTMLElement;
    const above = spaces;
    spaces += spaceOf(el);
    for (const start of el.querySelectorAll(`.${SPACE}`)) spaces += spaceOf(start);
    for (const label of el.querySelectorAll<HTMLElement>(".audioPill.split .pillLabel")) spaces += spaceInside(label);
    const box = el.getBoundingClientRect();
    const block = { pos: pos + 1, top: onPage(box.top) - above, bottom: onPage(box.bottom) - spaces };
    const heading = node.type.name === "heading"; // is never split
    const lines = () => (heading ? [block] : linesOf(view, node, el, block, (y) => onPage(y) - above));
    blocks.push({ ...block, heading, pageBreak: node.attrs.pageBreak, lines });
    return false;
  });
  return blocks;
}

/** Rows of a table are never split: the text of all cells would have to end at the same height. */
function rowBlock(pos: number, top: number, bottom: number): Block {
  const block: Block = { pos, top, bottom, heading: false, pageBreak: false, lines: () => [{ pos, top }] };
  return block;
}

/** The lines of a paragraph. Each one starts halfway between its text and the line above. */
function linesOf(view: EditorView, node: PMNode, el: HTMLElement, first: Line, onPage: OnPage): Line[] {
  const rows = rowsOf(view, el, onPage);
  const end = first.pos + node.content.size;
  return rows.map((row, i) => {
    if (!i) return first;
    return { ...(row.start ?? { pos: lineStart(view, first.pos, end, row.y) }), top: (rows[i - 1].bottom + row.top) / 2 };
  });
}

/** Groups everything in a paragraph into rows. What has its middle beside a row belongs to it. */
function rowsOf(view: EditorView, el: HTMLElement, onPage: OnPage) {
  const rows: Box[] = [];
  for (const box of inlineBoxes(view, el, onPage).sort((a, b) => a.top - b.top)) {
    const row = rows[rows.length - 1];
    if (row && (box.top + box.bottom) / 2 < row.bottom) row.bottom = Math.max(row.bottom, box.bottom);
    else rows.push(box);
  }
  return rows;
}

/** One box per piece of text in a line. A clip is one box, whatever is inside, unless it is higher than a page. */
function inlineBoxes(view: EditorView, el: HTMLElement, onPage: OnPage): Box[] {
  let spaces = 0; // inside this paragraph
  const boxes: Box[] = [];
  const add = ({ top, bottom }: DOMRect) => boxes.push({ y: top, top: onPage(top) - spaces, bottom: onPage(bottom) - spaces });
  const range = document.createRange();
  const walk = (node: Node) => {
    if (!(node instanceof HTMLElement)) {
      range.selectNodeContents(node);
      return [...range.getClientRects()].forEach(add);
    }
    spaces += spaceOf(node); // pushes down all that follows
    if (node.classList.contains("audioPill")) {
      const lines = clipLines(view, node, (y) => onPage(y) - spaces);
      boxes.push(...lines);
      spaces += spaceInside(labelOf(node));
      return;
    }
    if (node.contentEditable === "false" || node.tagName === "BR" || node.tagName === "IMG") add(node.getBoundingClientRect());
    else node.childNodes.forEach(walk);
  };
  walk(el);
  return boxes;
}

/** Also the space between two words. A heading has no text either, but its place counts. */
const isBlank = (piece: Node) => !piece.textContent!.trim() && !(piece as HTMLElement).dataset?.label;
const labelOf = (clip: HTMLElement) => clip.querySelector<HTMLElement>(".pillLabel")!;
const spaceInside = (label: HTMLElement) => piecesOf(label).reduce((sum, piece) => sum + spaceBefore(piece), 0);

/** The lines of a clip that is higher than a page, or all of it as one. Only a word or heading that starts a line counts. */
function clipLines(view: EditorView, clip: HTMLElement, onPage: OnPage): Box[] {
  const box = clip.getBoundingClientRect();
  const label = labelOf(clip);
  const [top, bottom] = [onPage(box.top), onPage(box.bottom) - spaceInside(label)];
  const lines: Box[] = [{ y: box.top, top, bottom }];
  if (bottom - top <= PAPER.height - PAPER.top - PAPER.bottom) return lines;
  const pos = view.posAtDOM(clip, 0, -1);
  const range = document.createRange();
  let spaces = 0;
  let end = Number.POSITIVE_INFINITY; // of the line so far; the first piece is in the first line
  piecesOf(label).forEach((piece, inside) => {
    spaces += spaceBefore(piece);
    if (piece.nodeName === "BR" || isBlank(piece)) return;
    range.selectNode(piece);
    const rects = range.getClientRects();
    if (!rects.length) return;
    const start = onPage(rects[0].top) - spaces;
    if (start >= end - 1) {
      lines[lines.length - 1].bottom = start;
      lines.push({ y: rects[0].top, top: start, bottom, start: { pos, inside } });
    }
    end = onPage(rects[rects.length - 1].bottom) - spaces;
  });
  return lines;
}

/** The first position in the line that starts at the height `y` in the window, found by halving. */
function lineStart(view: EditorView, from: number, to: number, y: number) {
  const isReached = (pos: number, side: 1 | -1) => {
    // A caret near a hard break can belong to either line. Measure the break itself.
    const node = view.nodeDOM(side === 1 ? pos : pos - 1);
    const { top, bottom } = node instanceof HTMLBRElement ? node.getBoundingClientRect() : view.coordsAtPos(pos, side);
    return (top + bottom) / 2 > y;
  };
  let [before, after] = [from, to];
  while (after - before > 1) {
    const middle = (before + after) >> 1;
    if (isReached(middle, 1)) after = middle;
    else before = middle;
  }
  // Where the formatting changes, a position reports the letter before it, so look at that letter, too.
  return isReached(after, -1) ? after - 1 : after;
}
