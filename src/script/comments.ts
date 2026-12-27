// Comments beside the page. Each is anchored in the text by a mark that carries its id.
import type { Node as PMNode } from "@tiptap/pm/model";
import { type Comment, save } from "../store";
import { $, esc, uid } from "../util";
import { active, editor, state } from "./session";

let editing: string | null = null; // the comment whose text field is open

export function initComments() {
  const box = $("#comments");
  $("#commentBtn").addEventListener("click", addComment);
  box.addEventListener("click", onClick);
  box.addEventListener("keydown", onKey);
  document.addEventListener("keydown", (e) => {
    if (!(e.metaKey || e.ctrlKey) || !e.altKey || e.code !== "KeyM") return;
    e.preventDefault();
    addComment();
  });
}

const find = (id: string | undefined) => active()?.comments.find((c) => c.id === id);
const commentIds = (node: PMNode): string[] => node.marks.filter((m) => m.type.name === "comment").map((m) => m.attrs.id);

function addComment() {
  const s = active();
  if (!s || editor.state.selection.empty) return;
  const { from, to } = editor.state.selection;
  const quote = editor.state.doc.textBetween(from, to, " ").slice(0, 280);
  editing = uid();
  s.comments.push({ id: editing, body: "", quote, created: Date.now() });
  editor.chain().focus().setComment(editing).run();
  renderComments();
  focusField(editing);
}

const focusField = (id: string) => $<HTMLTextAreaElement>(`.commentCard[data-id="${id}"] textarea`)?.focus();

/** Comments whose anchor text was deleted disappear with it; undo brings them back. */
export function renderComments() {
  const anchored = new Set<string>();
  editor.state.doc.descendants((n) => commentIds(n).forEach((id) => anchored.add(id)));
  const list = (active()?.comments || []).filter((c) => anchored.has(c.id));
  const box = $("#comments");
  box.classList.toggle("has", list.length > 0);
  box.innerHTML = list.length
    ? `<div class="label commentsHead">${list.length} ${list.length === 1 ? "comment" : "comments"}</div>${list.map(card).join("")}`
    : "";
}

function card(c: Comment) {
  const reading = c.body && c.id !== editing;
  const date = new Date(c.created).toLocaleDateString(undefined, { day: "2-digit", month: "short" });
  const body = reading ? `<p class="commentBody">${esc(c.body)}</p>` : `<textarea rows="2" placeholder="Add a comment…">${esc(c.body)}</textarea>`;
  const actions = reading
    ? `<button data-act="edit">Edit</button><button data-act="resolve">${c.resolved ? "Reopen" : "Resolve"}</button>`
    : `<button data-act="save" class="strong">Save</button>`;
  return `<div class="commentCard${c.resolved ? " resolved" : ""}" data-id="${c.id}">
    <blockquote>${esc(c.quote)}</blockquote>
    ${body}
    <div class="commentActions">
      <span class="label">${date}</span>
      <span>${actions}<button data-act="delete">Delete</button></span>
    </div></div>`;
}

function onClick(e: MouseEvent) {
  const target = e.target as HTMLElement;
  const el = target.closest<HTMLElement>(".commentCard");
  const c = find(el?.dataset.id);
  if (!el || !c) return;
  switch (target.closest<HTMLElement>("[data-act]")?.dataset.act) {
    case "save":
      c.body = el.querySelector("textarea")!.value.trim();
      if (!c.body) return deleteComment(c.id);
      editing = null;
      break;
    case "edit":
      editing = c.id;
      break;
    case "resolve":
      c.resolved = !c.resolved;
      break;
    case "delete":
      return deleteComment(c.id);
    default:
      if (!target.closest("textarea")) scrollToComment(c.id);
      return;
  }
  save(state);
  renderComments();
  if (editing === c.id) focusField(c.id);
}

function onKey(e: KeyboardEvent) {
  const field = e.target as HTMLElement;
  if (field.tagName !== "TEXTAREA") return;
  const el = field.closest<HTMLElement>(".commentCard")!;
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    el.querySelector<HTMLElement>('[data-act="save"]')!.click();
  }
  if (e.key === "Escape") {
    const c = find(el.dataset.id);
    if (c && !c.body) deleteComment(c.id);
    editing = null;
    renderComments();
    editor.commands.focus();
  }
}

function deleteComment(id: string) {
  const s = active();
  if (!s) return;
  s.comments = s.comments.filter((c) => c.id !== id);
  if (editing === id) editing = null;
  editor.commands.unsetCommentById(id);
  save(state);
  renderComments();
}

function scrollToComment(id: string) {
  $(`#editor [data-comment="${id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  let pos: number | null = null;
  editor.state.doc.descendants((n, p) => {
    if (pos === null && commentIds(n).includes(id)) pos = p;
  });
  if (pos !== null) editor.chain().focus().setTextSelection(pos).run();
}

/** Highlights the card of the comment under the cursor. */
export function highlightComment() {
  const { from, to } = editor.state.selection;
  const ids = new Set<string>();
  editor.state.doc.nodesBetween(from, Math.max(to, from + 1), (n) => commentIds(n).forEach((id) => ids.add(id)));
  document.querySelectorAll<HTMLElement>(".commentCard").forEach((c) => c.classList.toggle("focus", ids.has(c.dataset.id!)));
}
