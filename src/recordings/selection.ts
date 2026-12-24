// Selected transcript words become a clip in the script: by dragging or with the button.

import type { ClipAttrs } from "../script/clip";
import { beginClipDrag } from "../script/pill";
import { active, editor } from "../script/session";
import { toast } from "../ui";
import { $, hms, uid } from "../util";
import { audio, open } from "./context";
import { drawOverview } from "./overview";

/** Once, when the panel is created. */
export const initSelection = () => document.addEventListener("selectionchange", onSelection);

function onSelection() {
  const box = document.getElementById("transcript");
  if (!open || !box) return;
  open.selection = selectedWords(box);
  const { selection, words } = open;
  $("#selInfo").textContent = selection
    ? `${selection.last - selection.first + 1} words · ${hms(words[selection.first][1])} – ${hms(words[selection.last][2])}`
    : "";
  $<HTMLButtonElement>("#insertBtn").disabled = !selection || !active();
  drawOverview();
}

/** First and last word the browser's selection touches, wherever in the panel it starts or ends. */
function selectedWords(box: HTMLElement) {
  const s = document.getSelection();
  if (!s?.rangeCount || s.isCollapsed) return null;
  const range = s.getRangeAt(0);
  if (!range.intersectsNode(box)) return null;
  const touched = [...box.querySelectorAll<HTMLElement>(".chunk[data-on] [data-i]")].filter((word) => coversText(range, word));
  if (!touched.length) return null;
  return { first: Number(touched[0].dataset.i), last: Number(touched.at(-1)!.dataset.i) };
}

/** Whether a range covers at least one character of a word; touching its edge does not count. */
function coversText(range: Range, word: HTMLElement) {
  const text = document.createRange();
  text.selectNodeContents(word.firstChild || word);
  return range.compareBoundaryPoints(Range.END_TO_START, text) < 0 && range.compareBoundaryPoints(Range.START_TO_END, text) > 0;
}

function selectionClip(): ClipAttrs | null {
  if (!open?.selection) return null;
  const words = open.words.slice(open.selection.first, open.selection.last + 1);
  const speaker = words[0][3];
  const text = words.map((w) => w[0]).join(" ");
  return {
    source: open.file.path,
    name: open.file.name,
    start: Math.max(0, words[0][1]),
    end: words.at(-1)![2],
    text: text.replace(/\s+([,.;:?!])/g, "$1"),
    speaker: words.every((w) => w[3] === speaker) ? speaker : null,
    segments: null,
    meta: { id: uid() },
  };
}

export function insertSelection() {
  const clip = selectionClip();
  if (!clip) return;
  if (!active()) return toast("Open a script first");
  editor
    .chain()
    .focus()
    .insertContent([
      { type: "clip", attrs: clip },
      { type: "text", text: " " },
    ])
    .run();
  document.getSelection()?.removeAllRanges();
  toast(`Inserted ${hms(clip.start)} – ${hms(clip.end)}`);
}

/** Pressing inside the selection pulls it out of the transcript and into the script. */
export function dragSelection(e: PointerEvent) {
  if (e.button !== 0 || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
  const clip = selectionClip();
  const pressed = document.caretRangeFromPoint?.(e.clientX, e.clientY);
  if (!clip || !pressed || !document.getSelection()!.getRangeAt(0).isPointInRange(pressed.startContainer, pressed.startOffset)) return;
  e.preventDefault();
  if (!active()) return toast("Open a script first");
  audio.pause();
  beginClipDrag(editor.view, clip, e.clientX, e.clientY, () => toast(`Inserted ${hms(clip.start)} – ${hms(clip.end)} · Space plays it`));
}
