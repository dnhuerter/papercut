// Comments beside the page. Each is anchored in the text by a mark that carries its id.
import type { Node as PMNode } from "@tiptap/pm/model";
import { type Comment, save } from "../store";
import { $, esc, uid } from "../util";
import { positionComments } from "./pages/cards";
import { active, editor, state } from "./session";

let editing: string | null = null; // the comment whose text field is open

let hidden = false;
let replying: string | null = null;
const sizes = new ResizeObserver(positionComments);

export function initComments() {
  const box = $("#comments");
  $("#commentBtn").addEventListener("mousedown", (e) => e.preventDefault());
  $("#commentBtn").addEventListener("click", () => {
    if (!editor.state.selection.empty && !editor.getAttributes("comment").id) return addComment();
    hidden = !hidden;
    showComments();
  });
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
  replying = null;
  hidden = false;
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
  const order = [...anchored];
  const list = (active()?.comments || []).filter((c) => anchored.has(c.id));
  const box = $("#comments");
  box.classList.toggle("has", list.length > 0);
  const drafts = new Map(
    [...box.querySelectorAll<HTMLTextAreaElement>("textarea")].map((el) => [el.closest<HTMLElement>(".commentCard")!.dataset.id, el.value]),
  );
  sizes.disconnect();
  list.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  box.innerHTML = list.length
    ? `<div class="label commentsHead">${list.length} ${list.length === 1 ? "comment" : "comments"}</div>${list.map(card).join("")}`
    : "";
  for (const el of box.querySelectorAll<HTMLElement>(".commentCard")) {
    const field = el.querySelector("textarea");
    if (field && drafts.has(el.dataset.id)) field.value = drafts.get(el.dataset.id)!;
    sizes.observe(el);
  }
  showComments();
}

function showComments() {
  $("#comments").hidden = hidden;
  $("#commentBtn").setAttribute("aria-pressed", String(!hidden && $("#comments").classList.contains("has")));
  requestAnimationFrame(positionComments);
}

function card(c: Comment) {
  const reading = c.body && c.id !== editing;
  const date = new Date(c.created).toLocaleDateString(undefined, { day: "2-digit", month: "short" });
  const body = reading ? `<p class="commentBody">${esc(c.body)}</p>` : `<textarea rows="2" placeholder="Add a comment…">${esc(c.body)}</textarea>`;
  const reply = replying === c.id;
  const thread = (c.replies ?? []).map((r) => `<p class="commentBody reply">${esc(r)}</p>`).join("");
  const actions =
    reading && !reply
      ? `<button data-act="reply">Reply</button><button data-act="edit">Edit</button><button data-act="resolve">${c.resolved ? "Reopen" : "Resolve"}</button>`
      : `<button data-act="save" class="strong">Save</button>`;
  return `<div class="commentCard${c.resolved ? " resolved" : ""}" data-id="${c.id}">
    <blockquote>${esc(c.quote)}</blockquote>
    ${body}${thread}${reply ? `<textarea rows="2" placeholder="Reply…"></textarea>` : ""}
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
      if (replying === c.id) {
        const text = el.querySelector("textarea")!.value.trim();
        if (text) c.replies = [...(c.replies ?? []), text];
        replying = null;
        break;
      }
      c.body = el.querySelector("textarea")!.value.trim();
      if (!c.body) return deleteComment(c.id);
      editing = null;
      break;
    case "reply":
      editing = null;
      replying = c.id;
      break;
    case "edit":
      replying = null;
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
  if (editing === c.id || replying === c.id) focusField(c.id);
}

function onKey(e: KeyboardEvent) {
  const field = e.target as HTMLElement;
  if (field.tagName !== "TEXTAREA") return;
  const el = field.closest<HTMLElement>(".commentCard")!;
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    el.querySelector<HTMLElement>('[data-act="save"]')!.click();
  }
  if (e.key === "Escape") {
    const c = find(el.dataset.id);
    if (c && !c.body) deleteComment(c.id);
    editing = replying = null;
    renderComments();
    editor.commands.focus();
  }
}

function deleteComment(id: string) {
  const s = active();
  if (!s) return;
  s.comments = s.comments.filter((c) => c.id !== id);
  if (editing === id) editing = null;
  if (replying === id) replying = null;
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
