// A clip that is longer than a page goes on over the next ones: an empty space between two of its lines, and a hole in its background.
import type { Decoration } from "@tiptap/pm/view";

/** A line of the clip that opens a page: the number of the word it starts with, and the space above it. */
export interface InsideStart {
  inside: number;
  space: number;
}

const SPACE = "clipSpace";
const isSpace = (node: Node) => node instanceof HTMLElement && node.classList.contains(SPACE);

export const startsIn = (decorations: readonly Decoration[]): InsideStart[] =>
  decorations
    .filter(({ spec }) => spec.inside !== undefined)
    .map(({ spec }) => ({ inside: spec.inside, space: spec.space }))
    .sort((a, b) => a.inside - b.inside);

/** The words, headings and line breaks of a clip, without the spaces. */
export const piecesOf = (label: HTMLElement) => [...label.childNodes].filter((node) => !isSpace(node));

/** The space above a piece. */
export const spaceBefore = ({ previousSibling: before }: Node) =>
  before && isSpace(before) ? Number.parseFloat((before as HTMLElement).style.getPropertyValue("--space")) : 0;

/** Puts the spaces between the lines of a clip, in place of the ones before. */
export function splitClip(clip: HTMLElement, label: HTMLElement, starts: InsideStart[]) {
  for (const old of label.querySelectorAll(`.${SPACE}`)) old.remove();
  const pieces = piecesOf(label);
  const spaces = starts.flatMap(({ inside, space }) => {
    if (!pieces[inside]) return []; // the clip became shorter, the pages follow in the next frame
    const element = document.createElement("span");
    element.className = SPACE;
    element.style.setProperty("--space", `${space.toFixed(1)}px`);
    pieces[inside].before(element);
    return [element];
  });
  clip.classList.toggle("split", spaces.length > 0);
  clip.style.clipPath = spaces.length ? withHoles(spaces) : "";
}

const EDGE = 5; // pixels of background above and below the text at a page end

/** The outline of a clip that leaves its spaces out. */
function withHoles(spaces: HTMLElement[]) {
  const points = ["0 0", "100% 0"];
  for (const { offsetTop, offsetHeight } of spaces) {
    const [above, below] = [offsetTop + EDGE, offsetTop + offsetHeight - EDGE];
    points.push(`100% ${above}px`, `0 ${above}px`, `0 ${below}px`, `100% ${below}px`);
  }
  return `polygon(${[...points, "100% 100%", "0 100%"].join(", ")})`;
}
