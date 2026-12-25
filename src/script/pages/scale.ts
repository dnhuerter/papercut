// Makes the pages smaller when the column is narrower than a page, for example beside the recordings.
// Only the picture shrinks, like zooming out: lines and page breaks stay where they are.
import { $, scaleOf } from "../../util";
import { PAPER } from "./model";

const SMALLEST = 0.45; // below that the text can't be read, so the column scrolls sideways

/** Fits the pages into the column and keeps the text at the top of the window in place. */
export function fitPage(page: HTMLElement) {
  const before = scaleOf(page);
  const scale = Math.max(SMALLEST, Math.min(1, freeWidth() / PAPER.width));
  // a scaled element still takes up its full size, the margins give the rest back
  page.style.transform = scale < 1 ? `scale(${scale})` : "";
  page.style.marginRight = `${PAPER.width * (scale - 1)}px`;
  page.style.marginBottom = `${page.offsetHeight * (scale - 1)}px`;
  if (Math.abs(scale - before) < 0.001) return;
  const scroller = $("#scroller");
  const above = scroller.scrollTop - page.offsetTop;
  if (above > 0) scroller.scrollTop = page.offsetTop + (above * scale) / before;
}

/** The width of the column without its padding and the comments. */
function freeWidth() {
  const row = $(".pageRow");
  const [inside, comments] = [getComputedStyle(row), getComputedStyle($("#comments"))];
  const taken = [inside.paddingLeft, inside.paddingRight, comments.width, comments.marginLeft];
  return taken.reduce((width, length) => width - Number.parseFloat(length), row.clientWidth);
}
