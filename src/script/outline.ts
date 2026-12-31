// The contents of the script, from its headings: a list on the free space left of the page, with the chapter in view
// in bright. Without room for the titles only a short line per heading stays, and the pointer brings the titles back.
import { $, esc } from "../util";
import { active, editor } from "./session";

const ROOM = 130; // the titles need this much space beside the page
const BESIDE = 34; // of which this much stays empty
const WIDEST = 200;
const MARKS = 24; // so far from the edge of the window the short lines still fit
const HEADING_AT = 100; // a click puts the heading this far below the top
const READING_AT = 160; // the chapter in view is the last one whose heading is above this line

let clicked = -1; // near the end a heading can't reach the top, so a click counts until the next scroll by hand
let frame = 0;

export function initOutline() {
  const scroller = $("#scroller");
  $("#outline").addEventListener("click", onClick);
  scroller.addEventListener("scroll", schedule, { passive: true });
  for (const type of ["wheel", "pointerdown", "touchmove"]) scroller.addEventListener(type, forgetClick, { passive: true });
  // The row gets another height with every zoom, and another width with every panel.
  const moved = new ResizeObserver(schedule);
  for (const id of [".pageRow", "#page", "#comments"]) moved.observe($(id));
}

export function renderOutline() {
  const items: string[] = [];
  editor.state.doc.descendants((n, pos) => {
    const text = n.textContent.trim();
    if (n.type.name === "heading" && text) {
      items.push(`<li data-pos="${pos}" class="lvl${n.attrs.level}"><button class="t" title="${esc(text)}">${esc(text)}</button></li>`);
    }
    return n.type.name === "doc";
  });
  $("#outline").innerHTML = active() ? items.join("") : "";
  clicked = -1;
  schedule();
}

const entries = () => [...$("#outline").children] as HTMLElement[];

/** Where a heading ends. Its top may include the empty space that pushes it to the next page. */
const bottomOf = (li: HTMLElement) =>
  (editor.view.nodeDOM(Number(li.dataset.pos)) as HTMLElement).getBoundingClientRect().bottom - $("#scroller").getBoundingClientRect().top;

function schedule() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    place();
    markCurrent();
  });
}

function place() {
  const contents = $("#contents");
  const room = $("#page").getBoundingClientRect().left - $("#scroller").getBoundingClientRect().left;
  // Zoomed in and moved sideways, the text itself is at the edge.
  contents.hidden = !entries().length || room < 0;
  contents.classList.toggle("narrow", room < ROOM);
  contents.style.setProperty("--x", `${Math.max(room, MARKS)}px`);
  contents.style.setProperty("--w", `${Math.min(WIDEST, room - BESIDE)}px`);
}

function markCurrent() {
  if ($("#contents").hidden) return;
  const { scrollTop, scrollHeight, clientHeight } = $("#scroller");
  const atEnd = scrollTop > 0 && scrollTop + clientHeight > scrollHeight - 2;
  const all = entries();
  const above = atEnd ? all.length : all.filter((li) => bottomOf(li) <= READING_AT).length;
  const current = all[clicked] ?? all[Math.max(0, above - 1)];
  if (current.hasAttribute("aria-current")) return;
  for (const li of all) li.toggleAttribute("aria-current", li === current);
  const list = $("#outline");
  if (list.scrollHeight > list.clientHeight) list.scrollTop = current.offsetTop - list.clientHeight / 2;
}

function forgetClick(e: Event) {
  if (!(e.target as HTMLElement).closest("#contents")) clicked = -1;
}

function onClick(e: MouseEvent) {
  const li = (e.target as HTMLElement).closest<HTMLElement>("[data-pos]");
  if (!li) return;
  clicked = entries().indexOf(li);
  markCurrent();
  $("#scroller").scrollBy({ top: bottomOf(li) - HEADING_AT, behavior: "smooth" });
  editor
    .chain()
    .focus(null, { scrollIntoView: false })
    .setTextSelection(Number(li.dataset.pos) + 1)
    .run();
}
