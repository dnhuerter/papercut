// One recording: overview, markers, transcript and player.
import { api, type Recording } from "../api";
import { icon } from "../icons";
import { $, esc, hms, message, withoutExtension } from "../util";
import { audio, type OpenRecording, open, saveView, setOpen, view } from "./context";
import { rootOf, showCrumbs } from "./crumbs";
import { Detail } from "./detail";
import { initFind } from "./find";
import { initLevel, levelControl, wordCount } from "./level";
import { initMarkers } from "./markers";
import { drawOverview } from "./overview";
import { readTranscript } from "./paragraphs";
import { initPlayer, seek } from "./player";
import { leaveQueue } from "./queue";
import { dragSelection, insertSelection } from "./selection";
import { initSpeakers } from "./speakers";
import { showTranscription } from "./transcribe";
import { renderTranscript } from "./transcript";
import { usedRanges } from "./used";

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

/** `at`: a time to jump to, for example a search hit. */
export async function openRecording(path: string, at?: number) {
  view().recording = path;
  saveView();
  leaveQueue();
  const body = $("#srcBody");
  body.innerHTML = `<div class="srcLoading label">Opening recording…</div>`;
  let file: Recording;
  try {
    file = await api.recording(path);
  } catch (e) {
    view().recording = null;
    body.innerHTML = `<div class="srcEmpty"><p>${esc(message(e))}</p></div>`;
    return;
  }
  if (view().recording !== path) return; // the user went on meanwhile
  const recording = prepare(file);
  setOpen(recording);
  const folder = path.slice(0, path.lastIndexOf("/"));
  view().folder = rootOf(folder) ? folder : null;
  showCrumbs(view().folder, file.name);
  audio.src = api.audioUrl(path);
  body.innerHTML = html(recording);
  initPlayer();
  initMarkers();
  initLevel(file);
  initFind();
  $("#insertBtn").onclick = insertSelection;
  requestAnimationFrame(drawOverview);
  if (!recording.words.length && !file.transcript?.hidden) return showTranscription(file, () => openRecording(path));
  renderTranscript();
  initWords();
  initSpeakers();
  if (at !== undefined) setTimeout(seek, 60, at, true);
}

function prepare(file: Recording): OpenRecording {
  const words = file.transcript?.words || [];
  return {
    file,
    ...readTranscript(words),
    duration: file.duration || words.at(-1)?.[2] || 0,
    peaks: [],
    zoom: null,
    detail: new Detail(file.path, drawOverview),
    markers: file.markers || [],
    used: usedRanges(file.path),
    now: -1,
    follow: true,
    selection: null,
    hits: { at: [], length: 0, current: 0 },
  };
}

function html({ file, duration }: OpenRecording) {
  const facts = [hms(duration), `<span id="wordCount">${wordCount(file)}</span>`, esc(file.transcript?.language || "")];
  return `
    <div class="recHead">
      <h2 title="${esc(file.name)}">${esc(withoutExtension(file.name))}</h2>
      <div class="label">${facts.filter(Boolean).join(" &nbsp;·&nbsp; ")}<span id="speakerFacts"></span></div>
      ${levelControl(file)}
      <label class="search recSearch">${icon("search", 16)}<input id="recSearch" type="search" placeholder="Search transcript…" aria-label="Search transcript"><span class="hitCount label" id="hitCount"></span></label>
    </div>
    <div class="overview" id="overview" title="Click to jump">
      <canvas id="ovCanvas"></canvas>
      <button class="ovAll" id="ovAll" title="Show the whole recording (0)" hidden>Show all</button>
    </div>
    <div class="recMain">
      <ol class="markers" id="markers" aria-label="Markers" hidden></ol>
      <div class="transcriptWrap">
        <div class="transcript" id="transcript" tabindex="0"></div>
        <button class="pill small followBtn" id="followBtn" hidden>↓ Back to playhead</button>
      </div>
    </div>
    <div class="player">
      <button class="playBtn" id="playBtn" aria-label="Play (Space)"></button>
      <span class="digits time"><span id="tNow">00:00:00</span> <span class="muted">/ ${hms(duration)}</span></span>
      <label class="selectPill"><select id="rate" aria-label="Playback speed">${SPEEDS.map((s) => `<option value="${s}"${s === 1 ? " selected" : ""}>${s}×</option>`).join("")}</select>${icon("chevron", 12)}</label>
      <button class="pill small ghost" id="markBtn" title="Add marker at playhead (M)">+ Marker</button>
      <span class="selInfo label" id="selInfo"></span>
      <button class="pill small dark" id="insertBtn" title="Insert selection into script at the cursor (⌘↵)" disabled>Insert into script</button>
    </div>`;
}

/** Click a word to jump there, double-click to play from it, drag a selection into the script. */
function initWords() {
  const box = $("#transcript");
  const timeAt = (e: MouseEvent) => {
    const word = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
    return word ? open!.words[Number(word.dataset.i)][1] : null;
  };
  box.addEventListener("click", (e) => {
    const time = timeAt(e);
    if (time !== null && document.getSelection()?.isCollapsed) seek(time, false);
  });
  box.addEventListener("dblclick", (e) => {
    const time = timeAt(e);
    if (time === null) return;
    seek(time, true);
    audio.play();
  });
  box.addEventListener("pointerdown", dragSelection);
  box.addEventListener("dragstart", (e) => e.preventDefault());
}
