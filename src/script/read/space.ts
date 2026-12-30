// One space types normally. A quick pair plays the script, including the lines after a focused clip.
import { isPlaying } from "../../audio/playback";
import { clipInFocus, playClip, take } from "../clip/playback";
import { active, editor } from "../session";

const DOUBLE = 280;

export function initSpace(toggle: () => void, inRecordings: () => boolean) {
  let second: (() => boolean) | undefined;
  let single: (() => void) | undefined;
  let timer = 0;
  function reset() {
    clearTimeout(timer);
    second = single = undefined;
  }
  function finish() {
    const run = single;
    reset();
    run?.();
  }
  window.addEventListener("blur", reset);
  document.addEventListener("pointerdown", reset, true);
  document.addEventListener("focusin", reset, true);
  document.addEventListener("keydown", onKey, true);

  function onKey(e: KeyboardEvent) {
    if (!plainSpace(e) || !active()) return finish();
    const target = e.target as HTMLElement;
    const body = target === document.body && !inRecordings();
    const clip = clipInFocus(editor.view, target);
    if (!body && clip === null && target !== editor.view.dom) return reset();
    if (e.repeat) {
      if (body || clip !== null || isPlaying()) take(e);
      return reset();
    }
    const pair = second;
    reset();
    if (pair?.()) return take(e);
    first(e, body, clip);
    timer = window.setTimeout(finish, DOUBLE);
  }

  function first(e: KeyboardEvent, body: boolean, clip: number | null) {
    const { doc, selection } = editor.state;
    if (isPlaying() || body) {
      take(e);
      toggle();
      second = () => editor.state.doc === doc; // the first tap already toggled playback
    } else if (clip !== null || !selection.empty) {
      // Wait before starting a clip alone or replacing a selection.
      take(e);
      const unchanged = () => editor.state.doc === doc && editor.state.selection.eq(selection);
      single = () => {
        if (!unchanged() || isPlaying()) return;
        if (clip !== null) playClip(clip);
        else editor.view.dispatch(editor.state.tr.insertText(" ").scrollIntoView());
      };
      second = () => {
        if (!unchanged()) return false;
        toggle();
        return true;
      };
    } else second = afterTypingSpace(toggle);
  }
}

const plainSpace = (e: KeyboardEvent) => e.code === "Space" && !(e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.isComposing);

function afterTypingSpace(toggle: () => void) {
  const { doc, selection, storedMarks } = editor.state;
  const pos = selection.from;
  return () => {
    // Remove only the typed space, never a correction, pasted text or an input rule.
    const { state, dispatch } = editor.view;
    if (!state.selection.empty || state.selection.from !== pos + 1 || !/^[ \u00a0]$/.test(state.doc.textBetween(pos, pos + 1))) return false;
    const tr = state.tr.delete(pos, pos + 1);
    if (!tr.doc.eq(doc)) return false;
    dispatch(tr.setStoredMarks(storedMarks));
    toggle();
    return true;
  };
}
