// The open script: app state, the one editor, and switching between scripts.
// Views never call each other after a change; they are redrawn through the hooks set in main.ts.
import type { Editor } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { load, type Script, type State, save } from "../store";
import { $, uid } from "../util";
import { createEditor } from "./editor";
import { setRunning } from "./pages/running";
import { withoutGrownLinks } from "./web/model";

export const UNTITLED = "Untitled script";
export const state: State = load();
export let editor: Editor;
export const active = () => state.scripts.find((s) => s.id === state.activeId) || null;

interface Hooks {
  opened: () => void; // another script is open, or the list of scripts changed
  edited: () => void; // the text changed
  selected: () => void; // the cursor or selection moved
}
let hooks: Hooks;

export function initSession(h: Hooks) {
  hooks = h;
  editor = createEditor($("#editor"), onEdit, () => editor && active() && hooks.selected());
  // for the browser tests and for debugging in the console
  Object.assign(window, { __stp: { editor } });
}

function onEdit() {
  const s = active();
  if (!s) return;
  s.doc = editor.getJSON();
  s.updated = Date.now();
  save(state);
  hooks.edited();
}

export function openScript(id: string | null) {
  state.activeId = id;
  const s = active();
  $("#page").hidden = !s;
  $("#formatbar").classList.toggle("off", !s);
  $("#empty").hidden = !!s;
  document.body.classList.toggle("atStart", !s);
  if (s) {
    $("#docTitle").textContent = s.title === UNTITLED ? "" : s.title;
    editor.commands.setContent(s.doc ? withoutGrownLinks(s.doc) : "", { emitUpdate: false });
    // fresh undo history per script, so ⌘Z never jumps into another script
    const { doc, plugins, schema } = editor.state;
    editor.view.updateState(EditorState.create({ doc, plugins, schema }));
    setRunning(s.running ?? null);
    $("#scroller").scrollTop = 0;
  }
  save(state);
  hooks.opened();
}

/** What a script keeps from the file it was imported from, next to its text. */
type FromFile = Pick<Script, "running" | "original">;

export function newScript(title = UNTITLED, html = "", folderId: string | null = null, fromFile: FromFile = {}) {
  const s: Script = { id: uid(), title, folderId, doc: null, comments: [], updated: Date.now(), ...fromFile };
  state.scripts.unshift(s);
  openScript(s.id);
  if (html) {
    editor.commands.setContent(html);
    s.doc = editor.getJSON();
  }
  save(state, true);
  hooks.opened();
  if (!html) $("#docTitle").focus();
  return s;
}
