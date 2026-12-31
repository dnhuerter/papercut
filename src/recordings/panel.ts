// The recordings panel itself: open, close, resize, full view and shortcuts.
// What it shows lives in folder.ts, recording.ts and search.ts.
import { health } from "../api";
import { icon } from "../icons";
import { toast } from "../ui";
import { $ } from "../util";
import { audio, go, open, saveView, view } from "./context";
import { crumbsHtml, initCrumbs } from "./crumbs";
import { openFolder, pickRecordings } from "./folder";
import { addMarker } from "./markers";
import { drawOverview } from "./overview";
import { initAudio, play, seek, togglePlay } from "./player";
import { openRecording } from "./recording";

import { initSelection, insertSelection, selectTranscript } from "./selection";
import { showAll, zoomBy } from "./wave";

const SPLIT = 50; // percent of the window: half
const NARROWEST = 30;
const WIDEST = 70;

export function initSources() {
  go.folder = openFolder;
  go.recording = openRecording;
  $("#sources").innerHTML = `
    <div class="resizer" id="srcResize" role="separator" aria-label="Resize recordings panel" aria-orientation="vertical"></div>
    <div class="srcInner">
      <header class="srcHead">
        ${crumbsHtml()}
        <div class="srcHeadActions">
          <button class="iconBtn" id="srcFull" title="Full view (⇧⌘J)" aria-label="Toggle full view">${icon("expand")}</button>
          <button class="iconBtn" id="srcClose" title="Close (⌘J)" aria-label="Close recordings">${icon("close")}</button>
        </div>
      </header>
      <div class="srcBody" id="srcBody"></div>
    </div>`;
  $("#srcClose").onclick = () => toggleSources(false);
  $("#srcFull").onclick = toggleFull;
  $("#recordingsBtn").onclick = () => toggleSources();

  $("#addRecBtn").onclick = importRecordings;
  initCrumbs();
  initResizer($("#srcResize"));
  initAudio();
  initSelection();
  document.addEventListener("keydown", onKey);
  applySize();
  if (view().open) showContent();
}

// ---------- open and close ----------
export function toggleSources(show = !view().open) {
  const v = view();
  if (show === v.open) return;
  v.open = show;
  if (show)
    v.width = SPLIT; // always opens as a true split screen
  else {
    v.full = false;
    audio.pause();
  }
  applySize();
  if (show) showContent();
  saveView();
}

/** Opens the panel with this folder. macOS may spell umlauts in a path differently than the saved projects. */
export function showFolder(path: string) {
  const v = view();
  if (!v.open) Object.assign(v, { open: true, width: SPLIT });
  applySize();
  void openFolder(v.projects?.find((p) => p.normalize() === path.normalize()) ?? path);
}

function toggleFull() {
  const v = view();
  v.full = !v.full;
  if (v.full && !v.open) {
    v.open = true;
    showContent();
  }
  applySize();
  saveView();
}

export const pauseRecording = () => audio.pause();

function applySize() {
  const v = view();
  document.body.classList.toggle("srcOpen", v.open);
  document.body.classList.toggle("srcFull", v.open && v.full);
  document.documentElement.style.setProperty("--srcW", `${v.width}%`); // in vw the closed panel would slide on every change of the window
  $("#recordingsBtn").classList.toggle("on", v.open);
  requestAnimationFrame(drawOverview);
}

/** Continues where the panel was closed. */
function showContent() {
  const { recording, folder } = view();
  if (!health) showServiceHelp();
  else if (open || document.getElementById("srcFilter")) return;
  else if (recording) openRecording(recording);
  else openFolder(folder);
}

function showServiceHelp() {
  $("#srcCrumbs").innerHTML = `<span class="label">Recordings</span>`;
  $("#srcBody").innerHTML = `<div class="srcEmpty"><h3>Start the Papercut service</h3>
    <p>Recordings are read straight from your folders. Double-click <b>Start Papercut.command</b> in the app's folder. The app then opens at 127.0.0.1:8790 with recordings available.</p></div>`;
}

async function importRecordings() {
  if (!health) return toast("Start the Papercut service to add recordings");
  await pickRecordings();
  toggleSources(true);
}

// ---------- size ----------
function initResizer(handle: HTMLElement) {
  handle.addEventListener("dblclick", () => {
    view().width = SPLIT;
    applySize();
    saveView();
  });
  handle.addEventListener("pointerdown", (e) => {
    if (view().full) return;
    handle.setPointerCapture(e.pointerId);
    document.body.classList.add("resizing");
  });
  handle.addEventListener("pointermove", (e) => {
    if (!handle.hasPointerCapture(e.pointerId)) return;
    const percent = Math.round(((innerWidth - e.clientX) / innerWidth) * 100);
    view().width = Math.max(NARROWEST, Math.min(WIDEST, percent));
    applySize();
  });
  handle.addEventListener("lostpointercapture", () => {
    document.body.classList.remove("resizing");
    saveView();
  });
}

// ---------- shortcuts ----------
const ZOOM_STEP = 1.5;

/** Keys for the open recording, while no text field has the focus. */
const KEYS: Record<string, () => void> = {
  " ": togglePlay,
  k: () => audio.pause(),
  l: () => (audio.paused ? play() : seek(audio.currentTime + 5, false)),
  j: () => seek(audio.currentTime - 5, false),
  m: addMarker,
  "+": () => zoomBy(ZOOM_STEP),
  "=": () => zoomBy(ZOOM_STEP),
  "-": () => zoomBy(1 / ZOOM_STEP),
  0: showAll,
  "alt+arrowright": () => seek(audio.currentTime + 30, true),
  "alt+arrowleft": () => seek(audio.currentTime - 30, true),
};

const isTextField = (target: HTMLElement) => !!target.matches?.("input, textarea, [contenteditable='true'], .ProseMirror");
/** In the panel or nowhere in particular, and not in a text field. */
const isForPanel = (target: HTMLElement) => !isTextField(target) && (!!target.closest?.("#sources") || target === document.body);

function onKey(e: KeyboardEvent) {
  const key = e.key.toLowerCase();
  if (e.metaKey || e.ctrlKey) return onCommandKey(e, key);
  if (!view().open || !open || isTextField(e.target as HTMLElement)) return;
  if (key === "escape" && view().full) return toggleFull();
  const action = KEYS[key.startsWith("arrow") && e.altKey ? `alt+${key}` : key];
  if (!action || !isForPanel(e.target as HTMLElement)) return;
  e.preventDefault();
  action();
}

/** ⌘J, ⇧⌘J and ⌘↵ also work while writing. ⌘A in the panel takes the transcript. */
function onCommandKey(e: KeyboardEvent, key: string) {
  if (key === "j") {
    e.preventDefault();
    if (e.shiftKey) toggleFull();
    else toggleSources();
  } else if (key === "enter" && view().open && open?.selection) {
    e.preventDefault();
    insertSelection();
  } else if (key === "a" && !e.shiftKey && !e.altKey && view().open && open?.words.length && isForPanel(e.target as HTMLElement)) {
    e.preventDefault();
    selectTranscript();
  }
}
