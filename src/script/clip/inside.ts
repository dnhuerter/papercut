// Keys while the cursor is inside a clip. The words are recorded speech, so they can be cut but not rewritten:
// the arrows walk through them and out into the script, and writing goes on after the clip.
import { isWriting, writeAt } from "./around";
import type { ClipView } from "./view";

const STEPS: Record<string, (clip: ClipView) => boolean> = {
  ArrowLeft: (clip) => clip.cursor.step(-1),
  ArrowRight: (clip) => clip.cursor.step(1),
  ArrowUp: (clip) => clip.cursor.stepLine(-1),
  ArrowDown: (clip) => clip.cursor.stepLine(1),
};

export function insideKeys(clip: ClipView, e: KeyboardEvent) {
  if (e.key === "Escape" && clip.panel.isOpen) {
    e.stopPropagation();
    return clip.panel.close();
  }
  if (e.target !== clip.label || e.isComposing) return;
  if (e.key === "Backspace" || e.key === "Delete") {
    e.preventDefault();
    return clip.cutSelection();
  }
  if (e.key in STEPS && !(e.shiftKey || e.altKey || e.metaKey || e.ctrlKey)) return walk(clip, e);
  if (isCommand(e, "a")) {
    e.preventDefault();
    e.stopPropagation();
    return clip.select(); // pressed again, it is the script's and selects all of it
  }
  if (isWriting(e) || isCommand(e, "v")) writeAfter(clip, e);
}

const isCommand = (e: KeyboardEvent, key: string) => (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === key;

function walk(clip: ClipView, e: KeyboardEvent) {
  e.preventDefault();
  if (STEPS[e.key](clip)) return;
  const back = e.key === "ArrowLeft" || e.key === "ArrowUp";
  leave(clip, back ? clip.pos : clip.pos + 1);
}

/** Letters still arrive: the browser types them where the cursor is now. Enter and Tab are passed on to the editor. */
function writeAfter(clip: ClipView, e: KeyboardEvent) {
  leave(clip, clip.pos + 1);
  if (e.key !== "Enter" && e.key !== "Tab") return;
  e.preventDefault();
  clip.editor.someProp("handleKeyDown", (handle) => handle(clip.editor, e));
}

function leave(clip: ClipView, pos: number) {
  window.getSelection()?.removeAllRanges();
  clip.cursor.clear();
  writeAt(clip.editor, pos);
}
