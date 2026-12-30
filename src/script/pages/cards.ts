import { $ } from "../../util";
export function positionComments() {
  const box = $("#comments");
  if (box.hidden || !box.childElementCount) return;
  const top = box.getBoundingClientRect().top;
  let next = box.firstElementChild!.getBoundingClientRect().bottom - top + 12;
  for (const card of box.querySelectorAll<HTMLElement>(".commentCard")) {
    const anchor = document.querySelector(`[data-comment="${CSS.escape(card.dataset.id!)}"]`);
    const y = Math.max(next, (anchor?.getBoundingClientRect().top ?? top) - top);
    card.style.top = `${y}px`;
    next = y + card.offsetHeight + 10;
  }
}
