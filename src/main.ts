// Starts the app: builds the window, connects the parts and loads the saved scripts.
import "./fonts.css";
import "./style/index.css";
import { api, detect } from "./api";
import { applyLayout, initLayout } from "./layout";
import { initMacApp } from "./macApp";
import { initSources } from "./recordings/panel";
import { refreshUsed } from "./recordings/transcript";
import { initPlayback } from "./script/clip/playback";
import { highlightComment, initComments, renderComments } from "./script/comments";
import { initFiles } from "./script/files";
import { initPage, renderOutline, renderStats, setSaveStatus } from "./script/page";
import { initReading, refreshReading, resetReading } from "./script/read/bar";
import { lookInRecordings } from "./script/roles/look";
import { initSession, openScript, state } from "./script/session";
import { initStart, refreshStart } from "./script/start";
import { initToolbar, syncToolbar } from "./script/toolbar";
import { initTree, renderTree } from "./script/tree";
import { shell } from "./shell";
import { normalize, save, useRemote } from "./store";
import { applyTheme, initTheme } from "./theme";
import { initMenus, toast } from "./ui";
import { $ } from "./util";

const USED_DELAY = 400; // marking used passages walks through every script, so wait for a pause
let usedTimer = 0;

function onEdited() {
  lookInRecordings();
  renderOutline();
  renderStats();
  renderComments();
  refreshReading();
  clearTimeout(usedTimer);
  usedTimer = window.setTimeout(refreshUsed, USED_DELAY);
}

function onSelected() {
  syncToolbar();
  highlightComment();
}

function onOpened() {
  lookInRecordings();
  renderTree();
  renderOutline();
  renderStats();
  renderComments();
  resetReading();
  refreshStart();
  onSelected();
}

/** With the local service running, scripts live on disk; without it, in this browser. */
async function loadScripts() {
  if (!(await detect())) return;
  try {
    const saved = normalize(await api.loadState());
    if (saved) Object.assign(state, saved);
    else if (state.scripts.length) await api.saveState(state); // first run: move browser scripts to disk
  } catch {
    // Do not connect saving either: it would replace the scripts on disk with this browser's copy.
    setSaveStatus("Not saved on disk");
    return toast("Could not load the scripts from the service. Changes stay in this browser; look at the Papercut window for the reason.");
  }
  setSaveStatus("Saved");
  useRemote(api.saveState, setSaveStatus);
}

async function boot() {
  $("#app").innerHTML = shell();
  initSession({ opened: onOpened, edited: onEdited, selected: onSelected });
  initTheme();
  initMenus();
  initPage();
  initToolbar();
  initComments();
  initTree();
  initFiles();
  initStart();
  initPlayback();
  initReading();
  initLayout();
  await loadScripts();
  applyTheme();
  applyLayout();
  initSources();
  openScript(state.scripts.find((s) => s.id === state.activeId)?.id || state.scripts[0]?.id || null);
  window.addEventListener("beforeunload", () => save(state, true));
  initMacApp();
}
boot();
