// Around the text: the title, the outline in the sidebar, word count and save status.
import { save } from "../store";
import { $, esc } from "../util";
import { isInMargin } from "./read/place";
import { active, editor, state, UNTITLED } from "./session";
import { renderTree } from "./tree";

const WORDS_PER_MINUTE = 150;

export function initPage() {
  initTitle();
  $("#outline").addEventListener("click", onOutlineClick);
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

/** The contents from the headings. */
export function renderOutline() {
  const out = $("#outline");
  const items: { text: string; level: number; pos: number }[] = [];
  editor.state.doc.descendants((n, pos) => {
    if (n.type.name === "heading" && n.textContent.trim()) items.push({ text: n.textContent.trim(), level: n.attrs.level, pos });
    return n.type.name === "doc";
  });
  out.innerHTML = active()
    ? items.map((h) => `<li data-pos="${h.pos}" class="lvl${h.level}"><span class="t">${esc(h.text)}</span></li>`).join("")
    : "";
  // No headings, no Contents block at all.
  out.hidden = !out.innerHTML;
  $(".contentsHead").hidden = out.hidden;
}
function onOutlineClick(e: MouseEvent) {
  const li = (e.target as HTMLElement).closest<HTMLElement>("[data-pos]");
  if (!li) return;
  const pos = Number(li.dataset.pos);
  const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
  dom?.scrollIntoView({ block: "start", behavior: "smooth" });
  editor
    .chain()
    .focus()
    .setTextSelection(pos + 1)
    .run();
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
