// Around the text: the title, word count and save status.
import { save } from "../store";
import { $ } from "../util";
import { isInMargin } from "./read/place";
import { active, editor, state, UNTITLED } from "./session";
import { renderTree } from "./tree";

const WORDS_PER_MINUTE = 150;

export function initPage() {
  initTitle();
  $("#page").addEventListener("click", onMarginClick);
}

function initTitle() {
  const title = $("#docTitle");
  title.addEventListener("input", () => {
    const s = active();
    if (!s) return;
    s.title = title.textContent?.trim() || UNTITLED;
    s.updated = Date.now();
    save(state);
    renderTree();
  });
  title.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || (e.key === "ArrowDown" && !e.shiftKey)) {
      e.preventDefault();
      editor.commands.focus("start");
    }
  });
  title.addEventListener("paste", (e) => {
    e.preventDefault();
    document.execCommand("insertText", false, e.clipboardData?.getData("text/plain").replace(/\s+/g, " ") || "");
  });
}

/** A click on the paper close to the text puts the cursor into that line, for example before a clip. */
function onMarginClick(e: MouseEvent) {
  const { left, right, top } = editor.view.dom.getBoundingClientRect();
  if (e.target !== $("#page") || isInMargin(editor.view, e.clientX) || e.clientY < top || !window.getSelection()?.isCollapsed) return;
  const line = editor.view.posAtCoords({ left: Math.max(left + 1, Math.min(right - 1, e.clientX)), top: e.clientY });
  if (line) editor.chain().focus().setTextSelection(line.pos).run();
}

let saveStatus = "Saved in this browser";
export function setSaveStatus(text: string) {
  saveStatus = text;
  renderStats();
}

let work = "";
/** What runs in the background for the script; empty when it is done. */
export function setWork(text: string) {
  if (text === work) return;
  work = text;
  renderStats();
}

export function renderStats() {
  const s = active();
  if (!s) return;
  const titleWords = s.title === UNTITLED ? 0 : s.title.split(/\s+/).length;
  const words = editor.storage.characterCount.words() + titleWords;
  const minutes = words / WORDS_PER_MINUTE;
  const length = minutes === 0 ? "0" : minutes < 1 ? "<1" : Math.round(minutes);
  $("#stats").textContent = `${words} words · ≈ ${length} min`;
  const updated = new Date(s.updated).toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  $("#pageMeta").textContent = [saveStatus, updated, work].filter(Boolean).join(" · ");
}
