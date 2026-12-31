// The cursor beside a clip of several lines. The browser draws it as high as the clip, where it looks like the clip's border.
// Instead, a cursor as high as a line stands before the first or behind the last line.
import { Extension } from "@tiptap/core";
import { type EditorState, Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { $, scaleOf } from "../../util";

const SEVERAL_LINES = 60; // pixels of the page
const HEIGHT = 20;
const FROM_EDGE = 7; // up to the first or last line
const BESIDE = 3;

export const CaretBesideClips = Extension.create({
  name: "caretBesideClips",
  addProseMirrorPlugins() {
    return [new Plugin({ view: (view) => new ClipCaret(view) })];
  },
});

/** The clip that the cursor stands before or behind. The space that follows an inserted clip counts as part of it. */
function clipBeside({ doc, selection: { empty, $from } }: EditorState) {
  if (!empty) return null;
  const { nodeBefore: before, nodeAfter: after, pos } = $from;
  if (!before) return after?.type.name === "clip" ? { pos, behind: false } : null;
  const end = before.text === " " ? pos - 1 : pos;
  return doc.resolve(end).nodeBefore?.type.name === "clip" ? { pos: end - 1, behind: true } : null;
}

class ClipCaret {
  private readonly line = document.createElement("span");
  private readonly page = $("#page");
  private readonly resized = new ResizeObserver(() => this.schedule());
  private frame = 0;

  constructor(private readonly view: EditorView) {
    this.line.className = "clipCaret";
    this.line.setAttribute("aria-hidden", "true");
    this.page.append(this.line);
    this.resized.observe(view.dom);
  }

  update() {
    this.schedule();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.resized.disconnect();
    this.line.remove();
  }

  private schedule() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.draw());
  }

  private draw() {
    const place = clipBeside(this.view.state);
    const clip = place && this.view.nodeDOM(place.pos);
    const isShown = clip instanceof HTMLElement && clip.offsetHeight > SEVERAL_LINES;
    this.page.classList.toggle("atClip", isShown);
    if (!isShown) return;
    const [page, box, scale] = [this.page.getBoundingClientRect(), clip.getBoundingClientRect(), scaleOf(this.page)];
    const x = place!.behind ? (box.right - page.left) / scale + BESIDE : (box.left - page.left) / scale - BESIDE;
    const y = place!.behind ? (box.bottom - page.top) / scale - FROM_EDGE - HEIGHT : (box.top - page.top) / scale + FROM_EDGE;
    Object.assign(this.line.style, { left: `${x}px`, top: `${y}px`, height: `${HEIGHT}px` });
    for (const blinking of this.line.getAnimations()) blinking.currentTime = 0; // visible right after every move
  }
}
