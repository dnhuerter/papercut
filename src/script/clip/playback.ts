// Space in or on a clip plays exactly that clip, with the spoken word highlighted.
import type { EditorView } from "@tiptap/pm/view";
import { health } from "../../api";
import { playParts } from "../../audio/playback";
import { pauseRecording } from "../../recordings/panel";
import { toast } from "../../ui";
import { message } from "../../util";
import { editor } from "../session";
import { selectedClip } from "./around";
import { type ClipAttrs, parts } from "./model";

export function initPlayback() {
  // captured, because a clip keeps its own key events
  document.addEventListener("keydown", onUndo, true);
}

export function take(e: KeyboardEvent) {
  e.preventDefault();
  e.stopImmediatePropagation();
}

/** Undo and redo also work from inside a clip. */
function onUndo(e: KeyboardEvent) {
  if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
  if (!(e.target as HTMLElement).closest?.(".audioPill")) return;
  take(e);
  if (e.shiftKey) editor.commands.redo();
  else editor.commands.undo();
}

/** Position of the clip the cursor is in, or of the selected one (for example right after dropping it). */
export function clipInFocus(view: EditorView, target: HTMLElement) {
  const pill = target.closest?.(".pillLabel") && target.closest(".audioPill");
  if (pill && window.getSelection()?.isCollapsed) return view.posAtDOM(pill, 0, -1);
  return view.hasFocus() ? selectedClip(view.state) : null;
}

export function playClip(pos: number) {
  if (!health) return toast("Start the Papercut service to play recordings");
  const pill = editor.view.nodeDOM(pos) as HTMLElement;
  const clip = editor.state.doc.nodeAt(pos)!.attrs as ClipAttrs;
  const from = Number(pill.dataset.seekStart ?? 0); // the word the cursor is at
  const rest = parts(clip)
    .filter((p) => p.end > from)
    .map((p) => ({ ...p, start: Math.max(p.start, from) }));
  pauseRecording();
  playParts(
    { source: clip.source, parts: rest },
    { onProgress: (time) => highlight(pill, time), onStop: clearHighlight, onError: (e) => toast(message(e)) },
  );
}

/** Also for the table read. */
export function highlight(pill: HTMLElement, time: number) {
  clearHighlight();
  pill.classList.add("playing");
  for (const word of pill.querySelectorAll<HTMLElement>(".inlineWord")) {
    word.classList.toggle("wordPlaying", time >= Number(word.dataset.start) && time < Number(word.dataset.end));
  }
}

export function clearHighlight() {
  for (const el of document.querySelectorAll(".wordPlaying")) el.classList.remove("wordPlaying");
  for (const el of document.querySelectorAll(".audioPill.playing")) el.classList.remove("playing");
}
