// Where pages end. Pure rules, no browser: text comes in as blocks and lines with their heights, page starts go out.
// All positions are in px from the top of the first page, as if the text ran on without any page breaks.

/** A4 at 96 px per inch, with the margins around the text. */
export const PAPER = { width: 794, height: 1122, top: 88, bottom: 96, gap: 24 };

/** A single line lower than this never stands alone. Anything higher is a clip, which may. */
const SINGLE_LINE = 48;
const ROUNDING = 0.5;

/** A place where a page can start: a document position and the height it is at. */
export interface Line {
  pos: number;
  top: number;
  inside?: number; // for a line in the middle of a clip, which is the position: the number of its first word
}
/** A paragraph, heading or list entry. `lines` is only asked for when the block does not fit. */
export interface Block extends Line {
  bottom: number;
  heading: boolean;
  pageBreak: boolean;
  lines: () => Line[];
}
export interface Sheet {
  top: number;
  height: number;
}
/** The line that opens a page, and the empty space that has to go above it. */
export interface PageStart {
  pos: number;
  space: number;
  inside?: number;
}

export function paginate(blocks: Block[], paper = PAPER) {
  const pages = new Pages(paper, blocks[0]?.top);
  blocks.forEach((block, i) => {
    if (block.pageBreak) pages.start(block);
    while (block.bottom > pages.limit + ROUNDING) {
      const next = nextStart(blocks, i, pages);
      if (next) pages.start(next);
      else pages.stretch(block.lines().find((line) => line.top > pages.from)?.top ?? block.bottom);
    }
  });
  return { sheets: pages.sheets, starts: pages.starts };
}

/** Which line opens the next page, or null if the block already is at the top and its first line is too high for any page. */
function nextStart(blocks: Block[], i: number, { from, limit }: Pages): Line | null {
  const block = blocks[i];
  const lines = block.lines().filter((line) => line.top >= from);
  const bottom = (n: number) => lines[n + 1]?.top ?? block.bottom;
  const single = (n: number) => bottom(n) - lines[n].top < SINGLE_LINE;
  const canMove = block.top > from;
  let fitting = lines.filter((_, n) => bottom(n) <= limit + ROUNDING).length;
  if (fitting > 1 && fitting === lines.length - 1 && single(fitting)) fitting--; // no last line alone on the next page
  if (fitting === 1 && canMove && single(0)) fitting = 0; // no first line alone at the end of a page
  if (fitting) return lines[fitting];
  return canMove ? withHeadings(blocks, i, from) : null;
}

/** Headings stay with the text below them, unless they fill the page from its top. */
function withHeadings(blocks: Block[], i: number, from: number): Block {
  let first = i;
  while (first > 0 && blocks[first - 1].heading && blocks[first - 1].top > from) first--;
  return blocks[first];
}

/** The pages so far. The last one is still being filled. */
class Pages {
  sheets: Sheet[];
  starts: PageStart[] = [];
  from: number; // where the text of the last page starts
  limit: number; // and where it has to end
  private shift = 0; // space added above so far
  private paper: typeof PAPER;

  constructor(paper: typeof PAPER, from = 0) {
    this.from = from;
    this.paper = paper;
    this.sheets = [{ top: 0, height: paper.height }];
    this.limit = paper.height - paper.bottom;
  }

  start({ pos, top, inside }: Line) {
    const last = this.sheets[this.sheets.length - 1];
    const sheet = { top: last.top + last.height + this.paper.gap, height: this.paper.height };
    const space = sheet.top + this.paper.top - (top + this.shift);
    this.sheets.push(sheet);
    this.starts.push(inside === undefined ? { pos, space } : { pos, space, inside });
    this.shift += space;
    this.from = top;
    this.limit = sheet.top + sheet.height - this.paper.bottom - this.shift;
  }

  /** Makes the last page longer for something that is higher than a page. */
  stretch(bottom: number) {
    this.sheets[this.sheets.length - 1].height += bottom - this.limit;
    this.limit = bottom;
  }
}
