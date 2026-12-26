// Where the table read starts: a click beside a line plays from there, the next one stops, and so does Space.
// A click into the text is for writing, and Space is a space again. A click in the recordings gives Space to them.
import { isPlaying } from "../../audio/playback";
import { $ } from "../../util";
import { isSpace, take } from "../clip/playback";
import { active, editor } from "../session";
import { isInMargin, lineAt, putBeside, setStart, startOf } from "./place";

const DRAG = 4; // pixels: further than this is not a click but a selection

/** `toggle` starts at the mark, or stops. */
export function initStart(toggle: () => void) {
  const page = $("#page");
  const hint = $("#readHint");
  let down = { x: 0, y: 0 };
  let inRecordings = false; // where the last click was
  document.addEventListener(
    "pointerdown",
    (e) => {
      down = { x: e.clientX, y: e.clientY };
      inRecordings = !!(e.target as HTMLElement).closest("#sources");
    },
    true,
  );
  page.addEventListener("pointermove", (e) => {
    const line = e.buttons ? null : lineBeside(e);
    putBeside(hint, editor.view, !isPlaying() && line === startOf(editor.view) ? null : line);
  });
  page.addEventListener("pointerleave", () => (hint.hidden = true));
  page.addEventListener("click", (e) => {
    const line = Math.hypot(e.clientX - down.x, e.clientY - down.y) > DRAG ? null : lineBeside(e);
    if (line === null) return;
    hint.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur(); // from now on Space is not for writing
    if (!isPlaying()) setStart(editor.view, line);
    toggle();
  });
  document.addEventListener("keydown", (e) => {
    if (!isSpace(e) || e.target !== document.body || inRecordings || !active()) return;
    take(e); // the recordings listen, too
    toggle();
  });
}

/** The line at the height of the pointer when it is in the margin; null anywhere else and above buttons. */
function lineBeside({ target, clientX, clientY }: MouseEvent) {
  if ((target as HTMLElement).closest("button") || !isInMargin(editor.view, clientX)) return null;
  const { view, state } = editor;
  const { left, top, bottom } = view.dom.getBoundingClientRect();
  if (clientY < top) return lineAt(state.doc, 0);
  const found = view.posAtCoords({ left: left + 1, top: Math.min(clientY, bottom - 1) });
  return found && lineAt(state.doc, found.pos);
}
