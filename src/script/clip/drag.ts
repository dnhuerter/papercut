// Dragging clips into and inside the script. The script changes once, when the mouse is released.
import { closeHistory } from "@tiptap/pm/history";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { stopSound } from "../../audio/output";
import { cardGhost, clipGhost, type Ghost } from "./ghost";
import { putParagraphs } from "./insert";
import type { ClipAttrs } from "./model";

/** Where a dragged clip comes from inside the script. */
export interface Origin {
  pos: number;
  clip: ClipAttrs; // what is dragged
  rest: ClipAttrs | null; // what stays, when only some words are dragged
  whole: boolean;
}
interface Point {
  clientX: number;
  clientY: number;
}

const THRESHOLD = 5; // pixels before a press becomes a drag
const SCROLL_ZONE = 40;
const SCROLL_STEP = 12;
const MARGIN = { x: 40, y: 20 }; // how far beside the text a drop still counts

/** Drags a passage, as one clip per paragraph, or a file from the recordings panel into the script. */
export function dragIntoScript(editor: EditorView, clips: ClipAttrs[], start: Point, onDrop: () => void) {
  new ClipDrag(editor, clips, null, start, onDrop);
}

/** Moves a clip, or some of its words, to another place in the script. */
export function dragClip(editor: EditorView, origin: Origin, start: Point) {
  new ClipDrag(editor, [origin.clip], origin, start);
}

class ClipDrag {
  private readonly overlay = document.createElement("div");
  private readonly caret = document.createElement("div");
  private readonly gesture = new AbortController();
  private readonly doc: PMNode;
  private readonly pill: HTMLElement | null;
  private readonly ghost: Ghost;
  private readonly scroller: HTMLElement | null;
  private scrollBy = 0;
  private moved = false;
  private target: number | null = null;

  constructor(
    private readonly editor: EditorView,
    private readonly clips: ClipAttrs[],
    private readonly origin: Origin | null,
    private readonly start: Point,
    private readonly onDrop?: () => void,
  ) {
    this.doc = editor.state.doc;
    this.scroller = editor.dom.closest<HTMLElement>(".scroller");
    this.pill = origin && (editor.nodeDOM(origin.pos) as HTMLElement);
    const { text } = clips[0];
    this.ghost = this.pill ? clipGhost(this.pill, origin!.whole ? null : text) : cardGhost(text);
    this.overlay.className = "audioDragOverlay";
    this.caret.className = "audioDropCaret";
    this.overlay.append(this.caret, this.ghost.element);
    document.body.append(this.overlay);
    this.listen();
  }

  private listen() {
    const { signal } = this.gesture;
    const scrolling = setInterval(() => this.scrollBy && this.scroller?.scrollBy(0, this.scrollBy), 16);
    signal.addEventListener("abort", () => clearInterval(scrolling));
    this.overlay.addEventListener("pointermove", (e) => this.move(e), { signal });
    this.overlay.addEventListener("pointerup", (e) => this.release(e), { signal });
    this.overlay.addEventListener("pointercancel", () => this.end(), { signal });
    window.addEventListener("keydown", (e) => e.key === "Escape" && this.end(), { signal });
  }

  /** Removes every trace of the drag. The script is as before unless `drop` follows. */
  private end() {
    this.gesture.abort();
    this.pill?.classList.remove("dragged");
    this.overlay.remove();
  }

  private move(e: Point) {
    if (!this.moved && Math.hypot(e.clientX - this.start.clientX, e.clientY - this.start.clientY) < THRESHOLD) return;
    this.moved = true;
    this.pill?.classList.add("dragged");
    this.ghost.moveTo(e.clientX, e.clientY);
    this.scrollNearEdges(e.clientY);
    this.target = this.dropPosition(e);
    this.showCaret();
  }

  private scrollNearEdges(y: number) {
    if (!this.scroller) return;
    const { top, bottom } = this.scroller.getBoundingClientRect();
    this.scrollBy = y < top + SCROLL_ZONE ? -SCROLL_STEP : y > bottom - SCROLL_ZONE ? SCROLL_STEP : 0;
  }

  private dropPosition({ clientX: x, clientY: y }: Point) {
    const { left, right, top, bottom } = this.editor.dom.getBoundingClientRect();
    if (x < left - MARGIN.x || x > right + MARGIN.x || y < top - MARGIN.y || y > bottom + MARGIN.y) return null;
    const inside = { left: Math.max(left + 1, Math.min(right - 1, x)), top: Math.max(top + 1, Math.min(bottom - 1, y)) };
    const pos = this.editor.posAtCoords(inside)?.pos;
    if (pos === undefined || !this.doc.resolve(pos).parent.inlineContent) return null;
    const samePlace = this.origin && (pos === this.origin.pos || pos === this.origin.pos + 1);
    return samePlace ? null : pos;
  }

  private showCaret() {
    this.caret.style.display = this.target === null ? "none" : "block";
    if (this.target === null) return;
    const { left, top, bottom } = this.editor.coordsAtPos(this.target);
    Object.assign(this.caret.style, { left: `${left}px`, top: `${top}px`, height: `${Math.max(18, bottom - top)}px` });
  }

  private release(e: PointerEvent) {
    this.move(e);
    this.end();
    if (this.editor.state.doc !== this.doc) return;
    if (this.moved && this.target !== null) this.drop(this.target);
    else if (!this.moved && this.origin?.whole) this.select(this.origin.pos);
  }

  /** A click on the clip's border selects it. */
  private select(pos: number) {
    this.editor.dispatch(this.editor.state.tr.setSelection(NodeSelection.create(this.doc, pos)));
    this.editor.focus();
  }

  /** One undo step: takes the clip or words out of the old place and puts them into the new one. */
  private drop(target: number) {
    const { editor, origin } = this;
    const tr = closeHistory(editor.state.tr);
    if (!origin) stopSound();
    else if (origin.rest) tr.setNodeMarkup(origin.pos, undefined, origin.rest);
    else tr.delete(origin.pos, origin.pos + 1);
    let at = tr.mapping.map(target);
    if (this.clips.length > 1) at = putParagraphs(tr, at, this.clips).first;
    else tr.insert(at, editor.state.schema.nodes.clip.create(this.clips[0]));
    tr.setSelection(NodeSelection.create(tr.doc, at)); // so that Space plays it right away
    editor.dispatch(tr);
    editor.dispatch(closeHistory(editor.state.tr));
    window.getSelection()?.removeAllRanges();
    editor.focus();
    this.onDrop?.();
  }
}
