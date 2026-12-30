// The list of scripts and folders in the sidebar.

import { icon } from "../icons";
import { renameInline } from "../rename";
import { type Script, save } from "../store";
import { closeMenus, toast } from "../ui";
import { $, esc, uid } from "../util";
import { newScript, openScript, state } from "./session";

let query = "";

export function initTree() {
  const tree = $("#tree");
  $("#search").addEventListener("input", (e) => {
    query = (e.target as HTMLInputElement).value.toLowerCase();
    renderTree();
  });
  $("#newScript").addEventListener("click", () => newScript());
  $("#newFolder").addEventListener("click", newFolder);
  tree.addEventListener("click", onClick);
  tree.addEventListener("dblclick", (e) => {
    const name = (e.target as HTMLElement).closest<HTMLElement>("[data-rename-folder]");
    if (name) startRename(name.dataset.renameFolder!);
  });
  initDrag(tree);
  initScriptMenu();
}

// ---------- list ----------
export function renderTree() {
  const matching = state.scripts.filter((s) => s.title.toLowerCase().includes(query));
  const folders = state.folders.map((f) => {
    const items = matching.filter((s) => s.folderId === f.id);
    if (query && !items.length) return "";
    return `<div class="folder${f.open || query ? " open" : ""}" data-folder="${f.id}">
      <div class="folderRow" data-toggle="${f.id}">${icon("chevron", 12)}${icon("folder", 16)}<span class="name" data-rename-folder="${f.id}">${esc(f.name)}</span><span class="count label">${items.length}</span></div>
      <div class="folderItems">${items.map(row).join("") || `<div class="hint">Drag scripts here</div>`}</div></div>`;
  });
  const loose = matching.filter((s) => !s.folderId).map(row);
  $("#tree").innerHTML = `${folders.join("")}<div class="loose" data-folder="">${loose.join("")}</div>`;
}

const row = (s: Script) => `
  <div class="treeItem${s.id === state.activeId ? " active" : ""}" data-script="${s.id}" draggable="true" title="${esc(s.title)}">
    ${icon("doc", 16)}<span class="name">${esc(s.title)}</span>
    <button class="iconBtn more" data-menu="${s.id}" aria-label="Script options">${icon("more", 16)}</button></div>`;

function onClick(e: MouseEvent) {
  const target = e.target as HTMLElement;
  const more = target.closest<HTMLElement>("[data-menu]");
  if (more) return openScriptMenu(more.dataset.menu!, more);
  const folder = state.folders.find((f) => f.id === target.closest<HTMLElement>("[data-toggle]")?.dataset.toggle);
  if (folder) {
    folder.open = !folder.open;
    save(state);
    return renderTree();
  }
  if (target.isContentEditable) return;
  const item = target.closest<HTMLElement>("[data-script]");
  const id = item?.dataset.script;
  if (item && id && e.detail === 2) {
    const script = state.scripts.find((s) => s.id === id)!;
    renameInline($(".name", item), (name) => {
      script.title = name;
      script.updated = Date.now();
      if (state.activeId === id) $("#docTitle").textContent = name;
      save(state);
      renderTree();
    });
    return;
  }
  if (id && id !== state.activeId) openScript(id);
}

// ---------- folders ----------
function newFolder() {
  const f = { id: uid(), name: "New folder", open: true };
  state.folders.push(f);
  save(state);
  renderTree();
  startRename(f.id);
}

function startRename(id: string) {
  const el = $(`[data-rename-folder="${id}"]`);
  const folder = state.folders.find((f) => f.id === id);
  if (!el || !folder) return;
  el.contentEditable = "true";
  el.focus();
  document.getSelection()?.selectAllChildren(el);
  const done = () => {
    folder.name = el.textContent?.trim() || "Untitled folder";
    save(state);
    renderTree();
  };
  el.addEventListener("blur", done, { once: true });
  el.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    el.blur();
  });
}

/** Scripts are dragged into folders. */
function initDrag(tree: HTMLElement) {
  let dragged: Script | undefined;
  const folderAt = (e: DragEvent) => (e.target as HTMLElement).closest<HTMLElement>("[data-folder]");
  const clearTarget = () => document.querySelectorAll(".dropTarget").forEach((x) => x.classList.remove("dropTarget"));
  tree.addEventListener("dragstart", (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-script]")?.dataset.script;
    dragged = state.scripts.find((s) => s.id === id);
    e.dataTransfer?.setData("text/x-script", id || ""); // Firefox starts a drag only with data
  });
  tree.addEventListener("dragover", (e) => {
    const folder = folderAt(e);
    if (!dragged || !folder) return;
    e.preventDefault();
    clearTarget();
    folder.classList.add("dropTarget");
  });
  tree.addEventListener("drop", (e) => {
    const target = folderAt(e);
    if (!dragged || !target) return;
    e.preventDefault();
    dragged.folderId = target.dataset.folder || null;
    const folder = state.folders.find((f) => f.id === dragged!.folderId);
    if (folder) folder.open = true;
    save(state);
    renderTree();
  });
  tree.addEventListener("dragend", () => {
    dragged = undefined;
    clearTarget();
  });
}

// ---------- menu of one script ----------
let menu: HTMLElement;

function initScriptMenu() {
  menu = document.createElement("div");
  menu.className = "menu ctx";
  menu.hidden = true;
  document.body.append(menu);
  menu.addEventListener("click", (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>("[data-ctx]");
    const script = state.scripts.find((s) => s.id === menu.dataset.id);
    if (!button || !script) return;
    menu.hidden = true;
    if (button.dataset.ctx === "move") script.folderId = button.dataset.to || null;
    else if (button.dataset.ctx === "duplicate") duplicate(script);
    else remove(script);
    save(state, true);
    renderTree();
  });
}

function openScriptMenu(id: string, anchor: HTMLElement) {
  closeMenus();
  const targets = [{ id: "", name: "No folder" }, ...state.folders];
  const move = targets.map((f) => `<button data-ctx="move" data-to="${f.id}">${esc(f.name)}</button>`).join("");
  menu.innerHTML = `<button data-ctx="duplicate">Duplicate</button>
    ${state.folders.length ? `<div class="menuLabel label">Move to</div>${move}` : ""}
    <hr><button data-ctx="delete" class="danger">Delete</button>`;
  const r = anchor.getBoundingClientRect();
  menu.style.left = `${r.left}px`;
  menu.style.top = `${r.bottom + 4}px`;
  menu.dataset.id = id;
  menu.hidden = false;
}

function duplicate(s: Script) {
  const copy = { ...structuredClone(s), id: uid(), title: `${s.title} (copy)`, updated: Date.now() };
  state.scripts.splice(state.scripts.indexOf(s), 0, copy);
}

function remove(s: Script) {
  const index = state.scripts.indexOf(s);
  state.scripts.splice(index, 1);
  if (state.activeId === s.id) openScript(state.scripts[0]?.id || null);
  toast(`Deleted “${s.title}”`, "Undo", () => {
    state.scripts.splice(index, 0, s);
    openScript(s.id);
  });
}
