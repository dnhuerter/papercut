// Where the table read starts: a click beside a line marks it, and Space plays from there. A click into the text
// is for writing, and Space is a space again. A click in the recordings gives Space to them.
import { $ } from "../../util";
import { isSpace, take } from "../clip/playback";
import { active, editor } from "../session";
import { isInMargin, lineAt, putBeside, setStart, startOf } from "./place";

const DRAG = 4; // pixels: further than this is not a click but a selection

/** `play` starts at the mark; `marked` is told about a new one. */
export function initStart(play: () => void, marked: () => void) {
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
    putBeside(hint, editor.view, line === startOf(editor.view) ? null : line);
  });
  page.addEventListener("pointerleave", () => (hint.hidden = true));
  page.addEventListener("click", (e) => {
    const line = Math.hypot(e.clientX - down.x, e.clientY - down.y) > DRAG ? null : lineBeside(e);
    if (line === null) return;
    hint.hidden = true;
    (document.activeElement as HTMLElement | null)?.blur(); // from now on Space is not for writing
    setStart(editor.view, line);
    marked();
  });
  document.addEventListener("keydown", (e) => {
    if (!isSpace(e) || e.target !== document.body || inRecordings || !active()) return;
    take(e); // the recordings listen, too
    play();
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
