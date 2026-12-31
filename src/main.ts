// Starts the app: builds the window, connects the parts and loads the saved scripts.
import "./fonts.css";
import "./style/index.css";
import { api, detect } from "./api";
import { offerDrafts } from "./drafts";
import { applyLayout, initLayout } from "./layout";
import { initMacApp } from "./macApp";
import { initSources } from "./recordings/panel";
import { refreshUsed } from "./recordings/transcript";
import { whenFinished } from "./script/clip/below";
import { initPlayback } from "./script/clip/playback";
import { highlightComment, initComments, renderComments } from "./script/comments";
import { initFiles } from "./script/files";
import { followLinks } from "./script/links/follow";
import { followMovedClips } from "./script/movedClips";
import { placeQuotes } from "./script/nearby/place";
import { initOutline, renderOutline } from "./script/outline";
import { initPage, renderStats, setSaveStatus } from "./script/page";
import { initReading, resetReading } from "./script/read/bar";
import { lookInRecordings } from "./script/roles/look";
import { initSession, openScript, state } from "./script/session";
import { initStart } from "./script/start";
import { initToolbar, syncToolbar } from "./script/toolbar";
import { initTree, renderTree } from "./script/tree";
import { shell } from "./shell";
import { beforeClose, connect, disconnect, normalize, setStatus } from "./store";
import { applyTheme, initTheme } from "./theme";
import { initMenus, toast } from "./ui";
import { $ } from "./util";

const USED_DELAY = 400; // marking used passages walks through every script, so wait for a pause
let usedTimer = 0;

function onEdited() {
  whenFinished(getClips);
  lookInRecordings();
  renderOutline();
  renderStats();
  renderComments();
  clearTimeout(usedTimer);
  usedTimer = window.setTimeout(refreshUsed, USED_DELAY);
}

function onSelected() {
  syncToolbar();
  highlightComment();
  getClips();
}

/** For quotes that have none yet. */
function getClips() {
  followLinks();
  placeQuotes();
}

function onOpened() {
  lookInRecordings();
  renderTree();
  renderOutline();
  renderStats();
  renderComments();
  resetReading();
  onSelected();
}

/** With the local service running, scripts live on disk; without it, in this browser. */
async function loadScripts() {
  setStatus(setSaveStatus);
  if (!(await detect())) {
    if (location.protocol === "http:") disconnect();
    return;
  }
  try {
    const { state: data, revision } = await api.loadState();
    const saved = normalize(data);
    if (!revision || (data !== null && !saved)) throw new Error("Invalid library");
    if (saved) {
      // A missing optional field on disk must not inherit stale browser settings.
      for (const key of Object.keys(state)) Reflect.deleteProperty(state, key);
      Object.assign(state, saved);
    }
    connect(api.saveState, revision, saved);
    offerDrafts(saved);
  } catch {
    disconnect();
    toast("Could not load scripts. Check the service and backups before continuing.");
  }
}

async function boot() {
  $("#app").innerHTML = shell();
  initSession({ opened: onOpened, edited: onEdited, selected: onSelected });
  await loadScripts();
  initTheme();
  initMenus();
  initPage();
  initOutline();
  initToolbar();
  initComments();
  initTree();
  initFiles();
  initStart();
  initPlayback();
  initReading();
  initLayout();
  applyTheme();
  applyLayout();
  initSources();
  openScript(state.scripts.find((s) => s.id === state.activeId)?.id || state.scripts[0]?.id || null);
  void followMovedClips().then(refreshUsed);
  window.addEventListener("beforeunload", (event) => beforeClose(state, event));
  initMacApp();
}
boot();
