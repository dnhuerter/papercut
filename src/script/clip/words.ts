// Finding words inside a clip: the selected ones, the nearest one, and the cursor between them.
import { coversText, scaleOf } from "../../util";

const allWords = (label: HTMLElement) => [...label.querySelectorAll<HTMLElement>(".inlineWord")];

/** The words the browser's selection covers. */
export function selectedWords(label: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return [];
  const range = selection.getRangeAt(0);
  if (!range.intersectsNode(label)) return [];
  return allWords(label).filter((word) => coversText(range, word));
}

/** Whether a point is on one of these elements' text, with a little room around it. */
export function isOnText(target: Element | Range, x: number, y: number, scale = 1) {
  const [beside, above] = [5 * scale, 4 * scale];
  return [...target.getClientRects()].some((r) => x >= r.left - beside && x <= r.right + beside && y >= r.top - above && y <= r.bottom + above);
}

/** Whether a point is on the words. The line with speaker and time does not count. */
export function isOnWords(label: HTMLElement, x: number, y: number) {
  const scale = scaleOf(label);
  const text = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  while (text.nextNode()) {
    const range = document.createRange();
    range.selectNodeContents(text.currentNode);
    if (isOnText(range, x, y, scale)) return true;
  }
  return false;
}

const outside = (low: number, value: number, high: number) => Math.max(low - value, value - high, 0);

function nearest(words: HTMLElement[], x: number, y: number) {
  let best: HTMLElement | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const word of words) {
    const r = word.getBoundingClientRect();
    const distance = outside(r.top, y, r.bottom) * 1000 + outside(r.left, x, r.right); // the line counts first
    if (distance < bestDistance) [best, bestDistance] = [word, distance];
  }
  return best;
}

/** The cursor inside a clip. It stands before a word, and Space plays from there. */
export class WordCursor {
  private word: HTMLElement | null = null;
  private readonly line = document.createElement("span");

  constructor(
    private readonly dom: HTMLElement,
    private readonly label: HTMLElement,
  ) {
    this.line.className = "audioSeekCaret";
    this.line.setAttribute("aria-hidden", "true");
  }

  clear() {
    this.word = null;
    this.line.remove();
    delete this.dom.dataset.seekStart;
  }

  put(word: HTMLElement) {
    this.word = word;
    this.dom.dataset.seekStart = word.dataset.start;
    const r = word.getBoundingClientRect();
    const box = this.dom.getBoundingClientRect();
    const scale = scaleOf(this.dom);
    const [left, top, height] = [r.left - box.left, r.top - box.top, r.height].map((length) => length / scale);
    Object.assign(this.line.style, { left: `${left - 3}px`, top: `${top}px`, height: `${height}px` });
    this.dom.append(this.line);
    this.label.focus({ preventScroll: true });
  }

  putNear(x: number, y: number) {
    const word = nearest(allWords(this.label), x, y);
    if (word) this.put(word);
  }

  /** One word back or on. False when the clip ends there. */
  step(direction: -1 | 1) {
    const words = allWords(this.label);
    const next = this.word && words[words.indexOf(this.word) + direction];
    if (next) this.put(next);
    return !!next;
  }

  /** One line up or down. False when the clip ends there. */
  stepLine(direction: -1 | 1) {
    if (!this.word) return false;
    const from = this.word.getBoundingClientRect();
    const beyond = allWords(this.label).filter((word) => {
      const r = word.getBoundingClientRect();
      return direction < 0 ? r.bottom <= from.top + 1 : r.top >= from.bottom - 1;
    });
    const next = nearest(beyond, from.left, direction < 0 ? from.top : from.bottom);
    if (next) this.put(next);
    return !!next;
  }
}
