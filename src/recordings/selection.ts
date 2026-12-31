// Transcript words become clips in the script, one per paragraph: by dragging or with the button.

import { dragIntoScript } from "../script/clip/drag";
import { insertClips } from "../script/clip/insert";
import type { ClipAttrs } from "../script/clip/model";
import { active, editor } from "../script/session";
import { toast } from "../ui";
import { $, coversText, hms, uid } from "../util";
import { audio, open } from "./context";
import { drawOverview } from "./overview";
import { type Passage, passages } from "./paragraphs";

/** Once, when the panel is created. */
export const initSelection = () => document.addEventListener("selectionchange", onSelection);

function onSelection() {
  const box = document.getElementById("transcript");
  if (!open || !box) return;
  open.selection = selectedWords(box);
  const { selection, words } = open;
  $("#selInfo").textContent = selection
    ? `${selection.last - selection.first + 1} words · ${hms(words[selection.last][2] - words[selection.first][1])}`
    : "";
  showInsertButton();
  drawOverview();
}

/** Without a selection the button takes all of the transcript. */
export function showInsertButton() {
  const button = $<HTMLButtonElement>("#insertBtn");
  const { selection, words } = open!;
  button.textContent = selection || !words.length ? "Insert into script" : "Insert whole transcript";
  button.title = `Insert ${selection ? "the selection" : "all of it"} into the script at the cursor, one clip per paragraph${selection ? " (⌘↵)" : ""}`;
  button.disabled = !words.length;
}

/** ⌘A. Far paragraphs are not on the page yet, so the browser alone would miss them. */
export function selectTranscript() {
  const box = $("#transcript");
  box.focus({ preventScroll: true });
  document.getSelection()!.selectAllChildren(box);
}

/** First and last word the browser's selection touches, wherever in the panel it starts or ends. */
function selectedWords(box: HTMLElement) {
  const s = document.getSelection();
  if (!s?.rangeCount || s.isCollapsed) return null;
  const range = s.getRangeAt(0);
  if (!range.intersectsNode(box)) return null;
  const isAll = [0, box.childNodes.length].every((end) => range.isPointInRange(box, end));
  if (isAll) return { first: 0, last: open!.words.length - 1 };
  const touched = [...box.querySelectorAll<HTMLElement>(".chunk[data-on] [data-i]")].filter((word) => coversText(range, word));
  if (!touched.length) return null;
  return { first: Number(touched[0].dataset.i), last: Number(touched.at(-1)!.dataset.i) };
}

function clipOf({ first, last }: Passage): ClipAttrs {
  const words = open!.words.slice(first, last + 1);
  const speaker = words[0][3];
  const text = words.map((w) => w[0]).join(" ");
  return {
    source: open!.file.path,
    name: open!.file.name,
    start: Math.max(0, words[0][1]),
    end: words.at(-1)![2],
    text: text.replace(/\s+([,.;:?!])/g, "$1"),
    speaker: words.every((w) => w[3] === speaker) ? speaker : null,
    segments: null,
    meta: { id: uid() },
  };
}

const clipsOf = (passage: Passage) => passages(open!.paragraphs, passage).map(clipOf);

const report = (clips: ClipAttrs[]) =>
  `Inserted ${clips.length > 1 ? `${clips.length} clips, ` : ""}${hms(clips[0].start)} – ${hms(clips.at(-1)!.end)}`;

/** The selection, or without one the whole transcript. */
export function insertSelection() {
  if (!open?.words.length) return;
  if (!active()) return toast("Open a script first");
  const clips = clipsOf(open.selection ?? { first: 0, last: open.words.length - 1 });
  insertClips(editor, clips);
  document.getSelection()?.removeAllRanges();
  toast(report(clips));
}

/** Pressing inside the selection pulls it out of the transcript and into the script. */
export function dragSelection(e: PointerEvent) {
  if (e.button !== 0 || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
  const pressed = document.caretRangeFromPoint?.(e.clientX, e.clientY);
  if (!open?.selection || !pressed || !document.getSelection()!.getRangeAt(0).isPointInRange(pressed.startContainer, pressed.startOffset)) return;
  e.preventDefault();
  if (!active()) return toast("Open a script first");
  audio.pause();
  const clips = clipsOf(open.selection);
  dragIntoScript(editor.view, clips, e, () => toast(`${report(clips)} · Space plays it`));
}
