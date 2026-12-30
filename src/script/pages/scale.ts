// Makes the pages smaller when the column is narrower than a page, for example beside the recordings.
// Only the picture shrinks, like zooming out: lines and page breaks stay where they are.
import { $, scaleOf } from "../../util";
import { positionComments } from "./cards";
import { PAPER } from "./model";

let zoom = 1;
const SMALLEST = 0.45; // below that the text can't be read, so the column scrolls sideways

/** Fits the pages into the column and keeps the text at the top of the window in place. */
export function fitPage(page: HTMLElement) {
  const before = scaleOf(page);
  const scale = Math.max(SMALLEST, zoom * Math.min(1, freeWidth() / PAPER.width));
  // a scaled element still takes up its full size, the margins give the rest back
  page.style.transform = scale !== 1 ? `scale(${scale})` : "";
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
  const taken = [inside.paddingLeft, inside.paddingRight, ...($("#comments").hidden ? [] : [comments.width, comments.marginLeft])];
  return taken.reduce((width, length) => width - Number.parseFloat(length), row.clientWidth);
}

/** Change only the view, with the point under the fingers staying put. */
export function initZoom() {
  const area = $("#scroller"),
    page = $("#page");
  let start = 1,
    pending = 0;
  function change(e: MouseEvent, value: number) {
    if (page.hidden) return;
    e.preventDefault();
    zoom = Math.max(0.5, Math.min(3, value));
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => {
      const rect = page.getBoundingClientRect();
      const before = scaleOf(page);
      fitPage(page);
      positionComments();
      const ratio = scaleOf(page) / before;
      const box = page.getBoundingClientRect();
      area.scrollBy(box.left + (e.clientX - rect.left) * ratio - e.clientX, box.top + (e.clientY - rect.top) * ratio - e.clientY);
    });
  }
  area.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey) change(e, zoom * Math.exp(-e.deltaY / 180));
    },
    { passive: false },
  );
  area.addEventListener(
    "gesturestart",
    (e) => {
      start = zoom;
      e.preventDefault();
    },
    { passive: false },
  );
  area.addEventListener(
    "gesturechange",
    (e) => {
      const g = e as MouseEvent & { scale: number };
      change(g, start * g.scale);
    },
    { passive: false },
  );
}
