// What follows the mouse while a clip is dragged.
import { scaleOf } from "../../util";

const MAX_HEIGHT = 400;
const WORDS_WIDTH = 360;

export interface Ghost {
  element: HTMLElement;
  moveTo(x: number, y: number): void;
}

/** A passage from the recordings panel: a small card that stays inside the window. */
export function cardGhost(text: string): Ghost {
  const element = createGhost("audioDragGhost external", text);
  const moveTo = (x: number, y: number) => {
    element.style.visibility = "visible";
    const { width, height } = element.getBoundingClientRect();
    place(element, clamp(x + 16, innerWidth - width - 8), clamp(y + 22, innerHeight - height - 8));
  };
  return { element, moveTo };
}

/** A clip from the script, or only some of its words. It looks like the clip itself. */
export function clipGhost(pill: HTMLElement, text: string | null): Ghost {
  const element = createGhost("audioDragGhost", text ?? "");
  if (text === null) element.append(pill.querySelector(".pillLabel")!.cloneNode(true));
  const { offsetWidth: width, offsetHeight: height } = pill;
  const { backgroundColor, color, border, borderRadius, padding, font } = getComputedStyle(pill);
  Object.assign(element.style, { backgroundColor, color, border, borderRadius, padding, font });
  element.style.width = text === null ? `${width}px` : "max-content";
  element.style.maxWidth = text === null ? "none" : `${WORDS_WIDTH}px`;
  element.style.maxHeight = `${Math.min(height, MAX_HEIGHT)}px`;
  element.style.transform = `scale(${scaleOf(pill)})`; // as small as on the page
  const moveTo = (x: number, y: number) => {
    element.style.visibility = "visible";
    place(element, x + 12, y + 12);
  };
  return { element, moveTo };
}

function createGhost(className: string, text: string) {
  const element = document.createElement("div");
  element.className = className;
  element.setAttribute("aria-hidden", "true");
  element.textContent = text;
  return element;
}

const clamp = (value: number, max: number) => Math.max(8, Math.min(value, max));

function place(element: HTMLElement, left: number, top: number) {
  element.style.left = `${left}px`;
  element.style.top = `${top}px`;
}
