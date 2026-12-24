// Space in or on a pill plays exactly that pill, with the spoken word highlighted.
import { NodeSelection } from "@tiptap/pm/state";
import { health } from "../api";
import { type Progress, parts, playItems, active as playing, stopPlayback } from "../audio";
import { pauseRecording } from "../recordings/panel";
import { toast } from "../ui";
import { message } from "../util";
import { editor } from "./session";

export function initPlayback() {
  // captured, because a pill keeps its own key events
  document.addEventListener("keydown", onUndo, true);
  document.addEventListener("keydown", onSpace, true);
}

function take(e: KeyboardEvent) {
  e.preventDefault();
  e.stopImmediatePropagation();
}

/** Undo and redo also work from inside a pill. */
function onUndo(e: KeyboardEvent) {
  if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
  if (!(e.target as HTMLElement).closest?.(".audioPill")) return;
  take(e);
  if (e.shiftKey) editor.commands.redo();
  else editor.commands.undo();
}

function onSpace(e: KeyboardEvent) {
  if (e.code !== "Space" || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
  if (playing) {
    take(e);
    return stopPlayback();
  }
  const pill = pillInFocus(e.target as HTMLElement);
  if (!pill) return;
  take(e);
  play(pill);
}

/** The pill the cursor is in, or the one selected in the script (for example right after dropping it). */
function pillInFocus(target: HTMLElement): HTMLElement | null {
  const label = target.closest?.(".pillLabel");
  if (label && window.getSelection()?.isCollapsed) return label.closest<HTMLElement>(".audioPill");
  const { selection } = editor.state;
  const selected = editor.isFocused && selection instanceof NodeSelection && selection.node.type.name === "clip";
  return selected ? (editor.view.nodeDOM(selection.from) as HTMLElement | null) : null;
}

function play(pill: HTMLElement) {
  if (!health) return toast("Start the ScriptToPod service to play recordings");
  const { doc } = editor.state;
  let pos = editor.view.posAtDOM(pill, 0);
  if (doc.nodeAt(pos)?.type.name !== "clip") pos -= 1;
  const clip = doc.nodeAt(pos);
  if (clip?.type.name !== "clip") return;
  // a clicked word sets the start
  const from = Number(pill.dataset.seekStart ?? 0);
  const rest = parts(clip.attrs)
    .filter((p) => p.end > from)
    .map((p) => ({ ...p, start: Math.max(p.start, from) }));
  pauseRecording();
  playItems([{ id: String(pos), source: clip.attrs.source, parts: rest }], follow, clearHighlight, (e) => toast(message(e)));
}

function follow({ playing }: Progress) {
  if (!playing) return;
  clearHighlight();
  const pill = editor.view.nodeDOM(Number(playing.id)) as HTMLElement | null;
  pill?.classList.add("playing");
  pill?.querySelectorAll<HTMLElement>(".inlineWord").forEach((word) => {
    const { start, end } = word.dataset;
    word.classList.toggle("wordPlaying", playing.sourceTime >= Number(start) && playing.sourceTime < Number(end));
  });
}

function clearHighlight() {
  document.querySelectorAll(".wordPlaying").forEach((el) => el.classList.remove("wordPlaying"));
  document.querySelectorAll(".audioPill.playing").forEach((el) => el.classList.remove("playing"));
}
