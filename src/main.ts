import "./fonts.css";
import "./style.css";
import type { Editor } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { createEditor } from "./editor";
import { importFile } from "./import";
import { load, normalize, save, uid, useRemote, type Script, type State } from "./store";
import { api, detect, health } from "./api";
import { parts, playItems, stopPlayback, active as playbackActive, type PlayItem } from "./audio";
import { searchTranscripts, importRecordings, initSources, pauseSources, refreshUsed, toggleSources } from "./sources";
import { logo, glyph } from "./tiles";
import { exportRoughCut } from "./roughcut";

// ---------- helpers ----------
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector(sel) as T;
const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const pad = (n: number) => String(n).padStart(2, "0");

declare const __BUILD__: string;
const icon = {
  align: { left: glyph("alignleft"), center: glyph("aligncenter"), right: glyph("alignright"), justify: glyph("alignjustify") } as Record<string, string>,
  bullets: glyph("bullets"),
  numbers: glyph("numbers"),
  comment: glyph("comment"),
  undo: glyph("undo"),
  redo: glyph("redo"),
  search: glyph("search", 16),
  chevron: glyph("chevron", 12),
  folder: glyph("folder", 16),
  doc: glyph("doc", 16),
  more: glyph("more", 16),
  download: glyph("download", 16),
};

// Text colors, plus a neutral default.
const swatches: [string, string][] = [
  ["Default", ""],
  ["Graphite", "#5e5d59"],
  ["Clay", "#c96442"],
  ["Rust", "#9a4a2f"],
  ["Ochre", "#b0812b"],
  ["Deep teal", "#22645e"],
  ["Teal", "#398d80"],
  ["Sage", "#80b6a2"],
  ["Burgundy", "#8b3e60"],
  ["Rose", "#bd6387"],
  ["Violet", "#6c56a8"],
  ["Ink blue", "#2f4f7f"],
];
const sizes = [9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48];
const styles: [string, string][] = [
  ["p", "Normal text"],
  ["1", "Title"],
  ["2", "Heading 1"],
  ["3", "Heading 2"],
  ["4", "Heading 3"],
];
const alignOrder = ["left", "center", "right", "justify"];

// ---------- state ----------
const state: State = load();
let editor: Editor;
let query = "";
let pendingComment: string | null = null;
let undoDelete: { script: Script; index: number } | null = null;

const active = () => state.scripts.find((s) => s.id === state.activeId) || null;

// ---------- shell ----------
$("#app").innerHTML = `
<header class="top">
  <div class="topLeft">
    <span class="wordmark" title="Build ${__BUILD__}">script<i>to</i>pod</span>
  </div>
</header>
<div class="body">
  <aside class="sidebar" id="sidebar">
    <div class="sideHead">
      <span class="label"><span id="scriptCount">0</span>&nbsp; Scripts</span>
    </div>
    <label class="search">${icon.search}<input id="search" type="search" placeholder="Search scripts…" aria-label="Search scripts"></label>
    <div class="sideActions">
      <button class="pill small" id="newScript">+ Script</button>
      <button class="pill small" id="newFolder">+ Folder</button>
    </div>
    <nav class="tree" id="tree" aria-label="Scripts"></nav>
    <div class="sideHead contentsHead"><span class="label">Contents</span></div>
    <ol class="outline" id="outline"></ol>
  </aside>
  <main class="workspace" id="workspace">
    <!-- Corner controls: small round buttons on the background. Left = script and text, right = audio.
         New tools are added as another .corner button in the matching column. -->
    <div class="cornerCol left" role="group" aria-label="Script actions">
      <button class="corner logoCorner" id="sidebarBtn" data-label="Scripts (⌘\\)" aria-label="Show or hide scripts">${logo(32)}</button>
      <label class="corner" data-label="Import script (.docx, .md, .txt)" aria-label="Import script">${glyph("download", 18)}<input id="importInput" type="file" accept=".docx,.md,.markdown,.txt,.html,.htm" multiple hidden></label>
      <button class="corner" id="formatToggle" data-label="Formatting (⌥⌘F)" aria-label="Show or hide formatting" aria-pressed="true">${glyph("type", 18)}</button>
      <div class="menuWrap">
        <button class="corner" id="exportBtn" data-label="Export" aria-label="Export" aria-haspopup="menu" aria-expanded="false">${glyph("upload", 18)}</button>
        <div class="menu up" id="exportMenu" role="menu" hidden>
          <button role="menuitem" data-export="html">${icon.download}Script for Word (.html)</button>
          <button role="menuitem" data-export="txt">${icon.download}Plain text (.txt)</button>
          <button role="menuitem" data-export="aaf">${icon.download}Rough cut for the audio editor (AAF + WAV)</button>
        </div>
      </div>
    </div>
    <div class="cornerCol right" role="group" aria-label="Audio actions">
      <button class="corner" id="recordingsBtn" data-label="Browse recordings (⌘J)" aria-label="Browse recordings">${glyph("wave", 18)}</button>
      <button class="corner" id="searchRecBtn" data-label="Search what was said (all transcripts)" aria-label="Search transcripts">${glyph("search", 18)}</button>
      <button class="corner" id="addRecBtn" data-label="Open a folder with recordings…" aria-label="Open a folder with recordings">${glyph("folderPlus", 18)}</button>
    </div>
    <div class="formatbar" id="formatbar" role="toolbar" aria-label="Formatting">
      <div class="group">
        <button class="iconBtn" data-cmd="undo" title="Undo (⌘Z)" aria-label="Undo">${icon.undo}</button>
        <button class="iconBtn" data-cmd="redo" title="Redo (⇧⌘Z)" aria-label="Redo">${icon.redo}</button>
      </div>
      <span class="sep"></span>
      <div class="group">
        <label class="selectPill wide"><select id="styleSelect" aria-label="Paragraph style">${styles.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select>${icon.chevron}</label>
        <label class="selectPill"><select id="sizeSelect" aria-label="Font size">${sizes.map((s) => `<option value="${s}">${s}</option>`).join("")}</select>${icon.chevron}</label>
      </div>
      <span class="sep"></span>
      <div class="group">
        <button class="iconBtn txt" data-cmd="bold" title="Bold (⌘B)" aria-label="Bold"><b>B</b></button>
        <button class="iconBtn txt" data-cmd="italic" title="Italic (⌘I)" aria-label="Italic"><i>I</i></button>
        <button class="iconBtn txt" data-cmd="underline" title="Underline (⌘U)" aria-label="Underline"><u>U</u></button>
        <button class="iconBtn txt" data-cmd="strike" title="Strikethrough (⇧⌘X)" aria-label="Strikethrough"><s>S</s></button>
        <div class="menuWrap">
          <button class="iconBtn txt" id="colorBtn" title="Text color" aria-label="Text color" aria-expanded="false"><span class="colorA">A<span class="colorBar" id="colorBar"></span></span></button>
          <div class="menu palette" id="palette" hidden>${swatches.map(([n, c]) => `<button class="swatch" data-color="${c}" title="${n}" aria-label="${n}" style="--c:${c || "var(--ink)"}"></button>`).join("")}</div>
        </div>
      </div>
      <span class="sep"></span>
      <div class="group">
        <button class="iconBtn" id="alignBtn" title="Align left · click to cycle" aria-label="Alignment">${icon.align.left}</button>
        <button class="iconBtn" data-cmd="bulletList" title="Bullet list (⇧⌘8)" aria-label="Bullet list">${icon.bullets}</button>
        <button class="iconBtn" data-cmd="orderedList" title="Numbered list (⇧⌘7)" aria-label="Numbered list">${icon.numbers}</button>
      </div>
      <span class="sep"></span>
      <button class="pill small ghost" id="commentBtn" title="Comment on selection (⌥⌘M)">${icon.comment}Comment</button>
      <span class="stats label" id="stats"></span>
    </div>
    <div class="scroller" id="scroller">
      <div class="pageRow">
        <article class="page" id="page">
          <div class="pageMeta label" id="pageMeta"></div>
          <h1 class="docTitle" id="docTitle" contenteditable="true" spellcheck="true" data-placeholder="Untitled script" aria-label="Script title"></h1>
          <div id="editor"></div>
        </article>
        <aside class="comments" id="comments" aria-label="Comments"></aside>
      </div>
      <div class="empty" id="empty" hidden>
        <h2>Space for your <i>next story.</i></h2>
        <p>Write a new script or drop a .docx, .md or .txt file anywhere.</p>
        <button class="choose" id="emptyNew"><span class="mono">01</span><span>Write a new script</span><span aria-hidden="true">→</span></button>
        <label class="choose"><span class="mono">02</span><span>Import a file<input id="emptyImport" type="file" accept=".docx,.md,.markdown,.txt,.html,.htm" multiple hidden></span><span aria-hidden="true">→</span></label>
      </div>
    </div>
  </main>
  <aside class="sources" id="sources" aria-label="Recordings"></aside>
</div>
<div class="dropOverlay" id="dropOverlay" hidden><div>Drop to import script</div></div>
<div class="toast" id="toast" hidden></div>
`;

// ---------- editor ----------
editor = createEditor(
  $("#editor"),
  () => {
    const s = active();
    if (!s) return;
    s.doc = editor.getJSON();
    s.updated = Date.now();
    pruneComments(s);
    save(state);
    renderOutline();
    renderStats();
    renderComments();
    clearTimeout(usedTimer);
    usedTimer = window.setTimeout(refreshUsed, 400);
  },
  () => syncToolbar(),
);
let usedTimer: number | undefined;
(window as any).__stp = { editor };

function pruneComments(s: Script) {
  // Comments whose anchor text was deleted entirely disappear with it (undo brings them back).
  const live = new Set<string>();
  editor.state.doc.descendants((n) =>
    n.marks.forEach((m) => m.type.name === "comment" && live.add(m.attrs.id)),
  );
  s.comments.forEach((c) => ((c as any).orphan = !live.has(c.id)));
}

function openScript(id: string | null) {
  state.activeId = id;
  const s = active();
  $("#page").hidden = !s;
  $("#formatbar").classList.toggle("off", !s);
  $("#empty").hidden = !!s;
  if (s) {
    $("#docTitle").textContent = s.title === "Untitled script" ? "" : s.title;
    editor.commands.setContent((s.doc as any) || "", { emitUpdate: false });
    // fresh undo history per script, so ⌘Z never jumps into another script
    const st = editor.state;
    editor.view.updateState(EditorState.create({ doc: st.doc, plugins: st.plugins, schema: st.schema }));
    pruneComments(s);
    $("#scroller").scrollTop = 0;
  }
  save(state);
  renderAll();
}

function newScript(title = "Untitled script", html = "", folderId: string | null = null) {
  const s: Script = {
    id: uid(),
    title,
    folderId,
    doc: null,
    comments: [],
    updated: Date.now(),
  };
  state.scripts.unshift(s);
  openScript(s.id);
  if (html) {
    editor.commands.setContent(html);
    s.doc = editor.getJSON();
  }
  save(state, true);
  renderAll();
  if (!html) $("#docTitle").focus();
  return s;
}

// ---------- title ----------
const title = $("#docTitle");
title.addEventListener("input", () => {
  const s = active();
  if (!s) return;
  s.title = title.textContent?.trim() || "Untitled script";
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

// ---------- toolbar ----------
const chain = () => editor.chain().focus();
$("#formatbar").addEventListener("mousedown", (e) => {
  // keep editor selection when clicking buttons (selects still need focus)
  if ((e.target as HTMLElement).closest("button")) e.preventDefault();
});
$("#formatbar").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-cmd]");
  if (!b) return;
  const c = b.dataset.cmd!;
  const ch = chain() as any;
  const run: Record<string, () => any> = {
    undo: () => ch.undo(),
    redo: () => ch.redo(),
    bold: () => ch.toggleBold(),
    italic: () => ch.toggleItalic(),
    underline: () => ch.toggleUnderline(),
    strike: () => ch.toggleStrike(),
    bulletList: () => ch.toggleBulletList(),
    orderedList: () => ch.toggleOrderedList(),
  };
  run[c]?.().run();
});
$<HTMLSelectElement>("#styleSelect").addEventListener("change", (e) => {
  const v = (e.target as HTMLSelectElement).value;
  if (v === "p") chain().setParagraph().run();
  else chain().setHeading({ level: Number(v) as 1 | 2 | 3 | 4 }).run();
});
$<HTMLSelectElement>("#sizeSelect").addEventListener("change", (e) => {
  const v = (e.target as HTMLSelectElement).value;
  // 12 pt is the body default, so choosing it removes any explicit size
  if (v === "12") chain().unsetFontSize().run();
  else chain().setFontSize(`${v}pt`).run();
});
$("#alignBtn").addEventListener("click", () => {
  const cur = alignOrder.find((a) => editor.isActive({ textAlign: a })) || "left";
  const next = alignOrder[(alignOrder.indexOf(cur) + 1) % alignOrder.length];
  chain().setTextAlign(next).run();
});
const palette = $("#palette");
$("#colorBtn").addEventListener("click", () => toggleMenu(palette, $("#colorBtn")));
palette.addEventListener("click", (e) => {
  const sw = (e.target as HTMLElement).closest<HTMLElement>("[data-color]");
  if (!sw) return;
  const c = sw.dataset.color!;
  if (c) chain().setColor(c).run();
  else chain().unsetColor().run();
  closeMenus();
});

function syncToolbar() {
  if (!editor || !active()) return;
  const bar = $("#formatbar");
  bar.querySelectorAll<HTMLElement>("[data-cmd]").forEach((b) => {
    const c = b.dataset.cmd!;
    if (c === "undo") (b as HTMLButtonElement).disabled = !editor.can().undo();
    else if (c === "redo") (b as HTMLButtonElement).disabled = !editor.can().redo();
    else b.classList.toggle("on", editor.isActive(c));
  });
  const level = [1, 2, 3, 4].find((l) => editor.isActive("heading", { level: l }));
  $<HTMLSelectElement>("#styleSelect").value = level ? String(level) : "p";
  const fs = editor.getAttributes("textStyle").fontSize as string | undefined;
  const lvlSize: Record<number, string> = { 1: "24", 2: "18", 3: "14", 4: "10" };
  $<HTMLSelectElement>("#sizeSelect").value = fs ? String(parseFloat(fs)) : level ? lvlSize[level] : "12";
  const color = (editor.getAttributes("textStyle").color as string) || "";
  $("#colorBar").style.background = color || "var(--ink)";
  const al = alignOrder.find((a) => editor.isActive({ textAlign: a })) || "left";
  const ab = $("#alignBtn");
  ab.innerHTML = icon.align[al];
  ab.title = `Align ${al} · click to cycle`;
  const sel = editor.state.selection;
  $<HTMLButtonElement>("#commentBtn").disabled = sel.empty;
  // highlight comment card for the anchor under the cursor
  const ids = new Set<string>();
  editor.state.doc.nodesBetween(sel.from, Math.max(sel.to, sel.from + 1), (n) =>
    n.marks.forEach((m) => m.type.name === "comment" && ids.add(m.attrs.id)),
  );
  document.querySelectorAll<HTMLElement>(".commentCard").forEach((c) =>
    c.classList.toggle("focus", ids.has(c.dataset.id!)),
  );
}

// ---------- comments ----------
function addComment() {
  const s = active();
  if (!s || editor.state.selection.empty) return;
  const { from, to } = editor.state.selection;
  const id = uid();
  s.comments.push({
    id,
    body: "",
    quote: editor.state.doc.textBetween(from, to, " ").slice(0, 280),
    created: Date.now(),
  });
  pendingComment = id;
  chain().setComment(id).run();
  renderComments();
  $<HTMLTextAreaElement>(`.commentCard[data-id="${id}"] textarea`)?.focus();
}
$("#commentBtn").addEventListener("click", addComment);

function renderComments() {
  const s = active();
  const box = $("#comments");
  const list = (s?.comments || []).filter((c) => !(c as any).orphan);
  box.classList.toggle("has", list.length > 0);
  box.innerHTML = list.length
    ? `<div class="label commentsHead">${pad(list.length)}&nbsp; Comments</div>` +
      list
        .map(
          (c) => `<div class="commentCard${c.resolved ? " resolved" : ""}" data-id="${c.id}">
      <blockquote>${esc(c.quote)}</blockquote>
      ${
        c.body && c.id !== pendingComment
          ? `<p class="commentBody">${esc(c.body)}</p>`
          : `<textarea rows="2" placeholder="Add a comment…">${esc(c.body)}</textarea>`
      }
      <div class="commentActions">
        <span class="label">${new Date(c.created).toLocaleDateString(undefined, { day: "2-digit", month: "short" })}</span>
        <span>
          ${c.body && c.id !== pendingComment ? `<button data-act="edit">Edit</button><button data-act="resolve">${c.resolved ? "Reopen" : "Resolve"}</button>` : `<button data-act="save" class="strong">Save</button>`}
          <button data-act="delete">Delete</button>
        </span>
      </div></div>`,
        )
        .join("")
    : "";
}
$("#comments").addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  const card = t.closest<HTMLElement>(".commentCard");
  const s = active();
  if (!card || !s) return;
  const c = s.comments.find((x) => x.id === card.dataset.id);
  if (!c) return;
  const act = t.closest<HTMLElement>("[data-act]")?.dataset.act;
  if (act === "save") {
    c.body = card.querySelector("textarea")!.value.trim();
    if (!c.body) return deleteComment(c.id);
    pendingComment = null;
  } else if (act === "edit") pendingComment = c.id;
  else if (act === "resolve") c.resolved = !c.resolved;
  else if (act === "delete") return deleteComment(c.id);
  else if (!act) return scrollToComment(c.id);
  save(state);
  renderComments();
  if (act === "edit") card.parentElement?.querySelector<HTMLTextAreaElement>(`[data-id="${c.id}"] textarea`)?.focus();
});
$("#comments").addEventListener("keydown", (e) => {
  const ta = e.target as HTMLElement;
  if (ta.tagName !== "TEXTAREA") return;
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    ta.closest(".commentCard")?.querySelector<HTMLElement>('[data-act="save"]')?.click();
  }
  if (e.key === "Escape") {
    const id = ta.closest<HTMLElement>(".commentCard")!.dataset.id!;
    const c = active()?.comments.find((x) => x.id === id);
    if (c && !c.body) deleteComment(id);
    else {
      pendingComment = null;
      renderComments();
    }
    editor.commands.focus();
  }
});
function deleteComment(id: string) {
  const s = active();
  if (!s) return;
  s.comments = s.comments.filter((c) => c.id !== id);
  if (pendingComment === id) pendingComment = null;
  editor.commands.unsetCommentById(id);
  save(state);
  renderComments();
}
function scrollToComment(id: string) {
  const el = $(`#editor [data-comment="${id}"]`);
  el?.scrollIntoView({ block: "center", behavior: "smooth" });
  let pos = -1;
  editor.state.doc.descendants((n, p) => {
    if (pos < 0 && n.marks.some((m) => m.type.name === "comment" && m.attrs.id === id)) pos = p;
  });
  if (pos >= 0) editor.chain().focus().setTextSelection(pos).run();
}

// ---------- sidebar ----------
function renderTree() {
  const tree = $("#tree");
  const q = query.toLowerCase();
  const match = (s: Script) => !q || s.title.toLowerCase().includes(q);
  const item = (s: Script) =>
    `<div class="treeItem${s.id === state.activeId ? " active" : ""}" data-script="${s.id}" draggable="true" title="${esc(s.title)}">
      ${icon.doc}<span class="name">${esc(s.title)}</span>
      <button class="iconBtn more" data-menu="${s.id}" aria-label="Script options">${icon.more}</button></div>`;
  const loose = state.scripts.filter((s) => !s.folderId && match(s));
  tree.innerHTML =
    state.folders
      .map((f) => {
        const items = state.scripts.filter((s) => s.folderId === f.id && match(s));
        if (q && !items.length) return "";
        return `<div class="folder${f.open || q ? " open" : ""}" data-folder="${f.id}">
          <div class="folderRow" data-toggle="${f.id}">${icon.chevron}${icon.folder}<span class="name" data-rename-folder="${f.id}">${esc(f.name)}</span><span class="count label">${pad(items.length)}</span></div>
          <div class="folderItems">${items.map(item).join("") || `<div class="hint">Drag scripts here</div>`}</div></div>`;
      })
      .join("") + `<div class="loose" data-folder="">${loose.map(item).join("")}</div>`;
  $("#scriptCount").textContent = pad(state.scripts.length);
}

$("#search").addEventListener("input", (e) => {
  query = (e.target as HTMLInputElement).value;
  renderTree();
});
$("#newScript").addEventListener("click", () => newScript());
$("#emptyNew").addEventListener("click", () => newScript());
$("#newFolder").addEventListener("click", () => {
  const f = { id: uid(), name: "New folder", open: true };
  state.folders.push(f);
  save(state);
  renderTree();
  startRenameFolder(f.id);
});

$("#tree").addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  const menuBtn = t.closest<HTMLElement>("[data-menu]");
  if (menuBtn) return openScriptMenu(menuBtn.dataset.menu!, menuBtn);
  const row = t.closest<HTMLElement>("[data-toggle]");
  if (row) {
    const f = state.folders.find((x) => x.id === row.dataset.toggle);
    if (f) f.open = !f.open;
    save(state);
    return renderTree();
  }
  const it = t.closest<HTMLElement>("[data-script]");
  if (it && it.dataset.script !== state.activeId) openScript(it.dataset.script!);
});
$("#tree").addEventListener("dblclick", (e) => {
  const n = (e.target as HTMLElement).closest<HTMLElement>("[data-rename-folder]");
  if (n) startRenameFolder(n.dataset.renameFolder!);
});
function startRenameFolder(id: string) {
  const el = $(`[data-rename-folder="${id}"]`);
  if (!el) return;
  el.contentEditable = "true";
  el.focus();
  document.getSelection()?.selectAllChildren(el);
  const done = () => {
    el.contentEditable = "false";
    const f = state.folders.find((x) => x.id === id);
    if (f) f.name = el.textContent?.trim() || "Untitled folder";
    save(state);
    renderTree();
  };
  el.addEventListener("blur", done, { once: true });
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "Escape") {
      e.preventDefault();
      el.blur();
    }
  });
}

// drag scripts into folders
let dragId: string | null = null;
$("#tree").addEventListener("dragstart", (e) => {
  dragId = (e.target as HTMLElement).closest<HTMLElement>("[data-script]")?.dataset.script || null;
  e.dataTransfer?.setData("text/x-script", dragId || "");
});
$("#tree").addEventListener("dragover", (e) => {
  if (!dragId) return;
  const f = (e.target as HTMLElement).closest<HTMLElement>("[data-folder]");
  if (!f) return;
  e.preventDefault();
  document.querySelectorAll(".dropTarget").forEach((x) => x.classList.remove("dropTarget"));
  f.classList.add("dropTarget");
});
$("#tree").addEventListener("drop", (e) => {
  const f = (e.target as HTMLElement).closest<HTMLElement>("[data-folder]");
  const s = state.scripts.find((x) => x.id === dragId);
  if (f && s) {
    e.preventDefault();
    s.folderId = f.dataset.folder || null;
    const folder = state.folders.find((x) => x.id === s.folderId);
    if (folder) folder.open = true;
    save(state);
  }
  dragId = null;
  renderTree();
});
$("#tree").addEventListener("dragend", () => {
  dragId = null;
  document.querySelectorAll(".dropTarget").forEach((x) => x.classList.remove("dropTarget"));
});

// script context menu
const ctx = document.createElement("div");
ctx.className = "menu ctx";
ctx.hidden = true;
document.body.append(ctx);
function openScriptMenu(id: string, anchor: HTMLElement) {
  const r = anchor.getBoundingClientRect();
  ctx.innerHTML =
    `<button data-ctx="duplicate">Duplicate</button>` +
    (state.folders.length
      ? `<div class="menuLabel label">Move to</div>` +
        [`<button data-ctx="move" data-to="">No folder</button>`]
          .concat(state.folders.map((f) => `<button data-ctx="move" data-to="${f.id}">${esc(f.name)}</button>`))
          .join("")
      : "") +
    `<hr><button data-ctx="delete" class="danger">Delete</button>`;
  ctx.style.left = `${r.left}px`;
  ctx.style.top = `${r.bottom + 4}px`;
  ctx.dataset.id = id;
  closeMenus();
  ctx.hidden = false;
}
ctx.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-ctx]");
  if (!b) return;
  const id = ctx.dataset.id!;
  const idx = state.scripts.findIndex((s) => s.id === id);
  const s = state.scripts[idx];
  ctx.hidden = true;
  if (!s) return;
  if (b.dataset.ctx === "move") {
    s.folderId = b.dataset.to || null;
  } else if (b.dataset.ctx === "duplicate") {
    const copy: Script = JSON.parse(JSON.stringify(s));
    copy.id = uid();
    copy.title = s.title + " (copy)";
    copy.updated = Date.now();
    state.scripts.splice(idx, 0, copy);
  } else if (b.dataset.ctx === "delete") {
    state.scripts.splice(idx, 1);
    undoDelete = { script: s, index: idx };
    if (state.activeId === id) openScript(state.scripts[0]?.id || null);
    toast(`Deleted “${s.title}”`, "Undo", () => {
      if (!undoDelete) return;
      state.scripts.splice(undoDelete.index, 0, undoDelete.script);
      openScript(undoDelete.script.id);
      undoDelete = null;
    });
  }
  save(state, true);
  renderTree();
});

// ---------- outline (numbered contents from headings) ----------
function renderOutline() {
  const out = $("#outline");
  const items: { text: string; level: number; pos: number }[] = [];
  editor.state.doc.descendants((n, pos) => {
    if (n.type.name === "heading" && n.textContent.trim())
      items.push({ text: n.textContent.trim(), level: n.attrs.level, pos });
    return n.type.name === "doc";
  });
  out.innerHTML = active()
    ? items
        .map(
          (h, i) =>
            `<li data-pos="${h.pos}" class="lvl${h.level}"><span class="num">${pad(i + 1)}</span><span class="t">${esc(h.text)}</span></li>`,
        )
        .join("")
    : "";
  // No headings, no Contents block at all.
  out.hidden = !out.innerHTML;
  $(".contentsHead").hidden = out.hidden;
}
$("#outline").addEventListener("click", (e) => {
  const li = (e.target as HTMLElement).closest<HTMLElement>("[data-pos]");
  if (!li) return;
  const pos = Number(li.dataset.pos);
  const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
  dom?.scrollIntoView({ block: "start", behavior: "smooth" });
  editor.chain().focus().setTextSelection(pos + 1).run();
});

// ---------- stats (150 words per minute) ----------
function renderStats() {
  const s = active();
  if (!s) return ($("#stats").textContent = "");
  const words = editor.storage.characterCount.words() + (s.title === "Untitled script" ? 0 : s.title.split(/\s+/).length);
  const min = words / 150;
  $("#stats").textContent = `${words} words · ≈ ${min === 0 ? "0" : min < 1 ? "<1" : Math.round(min)} min`;
  $("#pageMeta").textContent = `${saveStatus} · ${new Date(s.updated).toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}`;
}

// ---------- import ----------
async function importFiles(files: FileList | File[]) {
  let last: Script | null = null;
  for (const f of Array.from(files)) {
    try {
      const r = await importFile(f);
      last = newScript(r.title, r.html, active()?.folderId ?? null);
    } catch (err) {
      toast((err as Error).message);
    }
  }
  if (last) toast(`Imported “${last.title}”`);
}
for (const id of ["#importInput", "#emptyImport"])
  $<HTMLInputElement>(id).addEventListener("change", async (e) => {
    const inp = e.target as HTMLInputElement;
    if (inp.files?.length) await importFiles(inp.files);
    inp.value = "";
  });
let dragDepth = 0;
const isFileDrag = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
window.addEventListener("dragenter", (e) => {
  if (!isFileDrag(e)) return;
  dragDepth++;
  $("#dropOverlay").hidden = false;
});
window.addEventListener("dragleave", (e) => {
  if (!isFileDrag(e)) return;
  if (--dragDepth <= 0) ($("#dropOverlay").hidden = true), (dragDepth = 0);
});
window.addEventListener("dragover", (e) => isFileDrag(e) && e.preventDefault());
window.addEventListener("drop", (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $("#dropOverlay").hidden = true;
  if (e.dataTransfer?.files.length) importFiles(e.dataTransfer.files);
});

// ---------- export ----------
const exportMenu = $("#exportMenu");
$("#exportBtn").addEventListener("click", () => toggleMenu(exportMenu, $("#exportBtn")));
exportMenu.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-export]");
  const s = active();
  if (!b || !s) return;
  const name = s.title.replace(/[\\/:*?"<>|]+/g, "-");
  if (b.dataset.export === "aaf") {
    closeMenus();
    if (!health) return toast("Start the ScriptToPod service to export audio");
    return exportRoughCut(s.title, editor, toast);
  }
  if (b.dataset.export === "html") {
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(s.title)}</title></head><body><h1>${esc(s.title)}</h1>${editor.getHTML()}</body></html>`;
    download(`${name}.html`, html, "text/html");
  } else {
    download(`${name}.txt`, `${s.title}\n\n${editor.getText({ blockSeparator: "\n\n" })}\n`, "text/plain");
  }
  closeMenus();
});
function download(name: string, data: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: type + ";charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- menus, toast, keys ----------
function toggleMenu(menu: HTMLElement, btn: HTMLElement) {
  const open = menu.hidden;
  closeMenus();
  menu.hidden = !open;
  btn.setAttribute("aria-expanded", String(open));
}
function closeMenus() {
  document.querySelectorAll<HTMLElement>(".menu").forEach((m) => (m.hidden = true));
  document.querySelectorAll("[aria-expanded]").forEach((b) => b.setAttribute("aria-expanded", "false"));
}
document.addEventListener("mousedown", (e) => {
  if (!(e.target as HTMLElement).closest(".menu,.menuWrap,[data-menu]")) closeMenus();
});

let toastTimer: number | undefined;
function toast(msg: string, action?: string, fn?: () => void) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action)}</button>` : ""}`;
  t.hidden = false;
  t.querySelector("button")?.addEventListener("click", () => {
    fn?.();
    t.hidden = true;
  });
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.hidden = true), action ? 6000 : Math.max(3000, msg.length * 55));
}

$("#sidebarBtn").addEventListener("click", toggleSidebar);
// The formatting bar folds away like the sidebar and remembers it.
function applyFormatbar() {
  const on = state.formatbar !== false;
  document.body.classList.toggle("noFormat", !on);
  $("#formatToggle").setAttribute("aria-pressed", String(on));
  $("#formatToggle").classList.toggle("on", on);
}
function toggleFormatbar() {
  state.formatbar = state.formatbar === false;
  applyFormatbar();
  save(state);
}
$("#formatToggle").addEventListener("click", toggleFormatbar);
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.altKey && e.code === "KeyF") {
    e.preventDefault();
    toggleFormatbar();
  }
});
function toggleSidebar() {
  state.sidebar = !state.sidebar;
  document.body.classList.toggle("noSidebar", !state.sidebar);
  save(state);
}

// ---------- hover zones at the window edges ----------
// Resting at the right edge peeks the closed recordings panel (the left edge may follow later).
// A soft shade shows the zone only while the pointer is in it. A peeked panel slides back when the
// pointer leaves it, unless you clicked inside (then it stays open).
function edgeZone(side: "left" | "right", isHidden: () => boolean, open: () => void, close: () => void, panel: () => HTMLElement) {
  const zone = document.createElement("div");
  zone.className = `edgeZone ${side}`;
  zone.setAttribute("aria-hidden", "true");
  document.body.append(zone);
  let timer = 0,
    peeking = false;
  zone.addEventListener("pointerenter", (e) => {
    if (e.buttons || !isHidden()) return;
    zone.classList.add("hot");
    timer = window.setTimeout(() => {
      zone.classList.remove("hot");
      if (!isHidden()) return;
      peeking = true;
      open();
    }, 350);
  });
  zone.addEventListener("pointerleave", () => {
    clearTimeout(timer);
    zone.classList.remove("hot");
  });
  const p = panel();
  p.addEventListener("pointerdown", () => (peeking = false));
  p.addEventListener("pointerleave", (e) => {
    if (!peeking || e.buttons) return;
    timer = window.setTimeout(() => {
      if (peeking && !p.matches(":hover")) {
        peeking = false;
        close();
      }
    }, 450);
  });
  p.addEventListener("pointerenter", () => clearTimeout(timer));
}
edgeZone(
  "right",
  () => !document.body.classList.contains("srcOpen"),
  () => toggleSources(true),
  () => toggleSources(false),
  () => $("#sources"),
);
document.addEventListener("keydown", (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key === "\\") {
    e.preventDefault();
    toggleSidebar();
  } else if (mod && e.altKey && (e.key === "m" || e.code === "KeyM")) {
    e.preventDefault();
    addComment();
  } else if (e.key === "Escape") closeMenus();
});

// ---------- script playback: Space in or on a pill plays exactly that pill ----------
function clearWordCursor() {
  document.querySelectorAll(".wordPlaying").forEach((el) => el.classList.remove("wordPlaying"));
  document.querySelectorAll(".audioPill.playing").forEach((el) => el.classList.remove("playing"));
}
function playFrom(pillDom: HTMLElement) {
  if (!health) return toast("Start the ScriptToPod service to play recordings");
  const view = editor.view;
  let startPos = view.posAtDOM(pillDom, 0);
  if (view.state.doc.nodeAt(startPos)?.type.name !== "clip") startPos -= 1;
  const seek = pillDom.dataset.seekStart === undefined ? undefined : Number(pillDom.dataset.seekStart);
  const items: PlayItem[] = [];
  const n = view.state.doc.nodeAt(startPos);
  if (!n || n.type.name !== "clip") return;
  let ps = parts(n.attrs);
  if (seek !== undefined && Number.isFinite(seek))
    ps = ps.filter((p) => p.end > seek).map((p) => ({ ...p, start: Math.max(p.start, seek) }));
  if (ps.length) items.push({ id: String(startPos), source: n.attrs.source, parts: ps });
  pauseSources();
  playItems(
    items,
    ({ playing }) => {
      if (!playing) return;
      const dom = editor.view.nodeDOM(Number(playing.id)) as HTMLElement | null;
      document.querySelectorAll(".audioPill.playing").forEach((el) => el !== dom && el.classList.remove("playing"));
      dom?.classList.add("playing");
      const t = playing.sourceTime;
      document.querySelectorAll<HTMLElement>(".wordPlaying").forEach((el) => {
        if (!dom?.contains(el) || t < Number(el.dataset.start) || t >= Number(el.dataset.end)) el.classList.remove("wordPlaying");
      });
      dom?.querySelectorAll<HTMLElement>(".inlineWord").forEach((el) => {
        if (t >= Number(el.dataset.start) && t < Number(el.dataset.end)) el.classList.add("wordPlaying");
      });
    },
    clearWordCursor,
    (e) => toast((e as Error).message || "Playback failed"),
  );
}
// Undo/redo also from inside a pill (the pill keeps its own key events)
document.addEventListener(
  "keydown",
  (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
    if (!(e.target as HTMLElement).closest?.(".audioPill")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.shiftKey) editor.commands.redo();
    else editor.commands.undo();
  },
  true,
);
document.addEventListener(
  "keydown",
  (e) => {
    if (e.code !== "Space" || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (playbackActive) {
      e.preventDefault();
      e.stopImmediatePropagation();
      stopPlayback();
      return;
    }
    const label = (e.target as HTMLElement).closest?.(".pillLabel");
    if (label && window.getSelection()?.isCollapsed) {
      e.preventDefault();
      e.stopImmediatePropagation();
      playFrom(label.closest(".audioPill") as HTMLElement);
      return;
    }
    // a selected pill in the script (for example right after dropping it)
    const s = editor.state.selection as any;
    if (editor.isFocused && s.node?.type.name === "clip") {
      const dom = editor.view.nodeDOM(s.from) as HTMLElement | null;
      if (!dom) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      playFrom(dom);
    }
  },
  true,
);

/** Time ranges of a recording already used in any script. */
function usedRanges(path: string): [number, number][] {
  const out: [number, number][] = [];
  const walk = (n: any) => {
    if (!n) return;
    if (n.type === "clip" && n.attrs?.source === path) out.push([n.attrs.start, n.attrs.end]);
    n.content?.forEach(walk);
  };
  state.scripts.forEach((s) => walk(s.id === state.activeId ? editor.getJSON() : s.doc));
  return out;
}

$("#recordingsBtn").addEventListener("click", () => toggleSources());
$("#searchRecBtn").addEventListener("click", () => searchTranscripts());
$("#addRecBtn").addEventListener("click", () => importRecordings());

// ---------- boot ----------
// ---------- boot ----------
function renderAll() {
  renderTree();
  renderOutline();
  renderStats();
  renderComments();
  syncToolbar();
}
let saveStatus = "Saved in this browser";
async function boot() {
  if (await detect()) {
    try {
      const remote = normalize(await api.loadState());
      if (remote) Object.assign(state, remote);
      else if (state.scripts.length) await api.saveState(state); // first run: move browser scripts to disk
      saveStatus = "Saved";
    } catch {
      toast("Could not load saved scripts from the service");
    }
    useRemote(api.saveState, (msg) => {
      saveStatus = msg;
      renderStats();
    });
  }
  document.body.classList.toggle("noSidebar", !state.sidebar);
  applyFormatbar();
  initSources({
    state,
    save: () => save(state),
    editor: () => editor,
    hasScript: () => !!active(),
    used: usedRanges,
    toast,
  });
  openScript(state.scripts.find((s) => s.id === state.activeId)?.id || state.scripts[0]?.id || null);
}
boot();
window.addEventListener("beforeunload", () => save(state, true));

// A click on the empty space around the page closes the recordings panel
// (only a real click there: not the end of a drag or text selection that started elsewhere).
let downOnBackground = false;
$("#scroller").addEventListener("pointerdown", (e) => {
  downOnBackground = !(e.target as HTMLElement).closest(".page, .comments, .corner, .cornerCol, .menu, .formatbar");
});
$("#scroller").addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  if (!downOnBackground || !window.getSelection()?.isCollapsed) return;
  if (t.closest(".page, .comments, .corner, .cornerCol, .menu, .formatbar")) return;
  if (document.body.classList.contains("srcOpen")) toggleSources(false);
});

// The formatting bar folds up by its own height, which depends on how it wraps.
{
  const fb = $("#formatbar");
  const setFb = () => document.documentElement.style.setProperty("--fbH", `${fb.offsetHeight}px`);
  new ResizeObserver(setFb).observe(fb);
  setFb();
}
