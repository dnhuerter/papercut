// One recording: overview, chapters, transcript and player.
import { api, type Recording } from "../api";
import { icon } from "../icons";
import { speakerColor, speakerLabel } from "../speakers";
import { $, esc, hms, message, withoutExtension } from "../util";
import { initChapters } from "./chapters";
import { audio, type OpenRecording, open, saveView, setOpen, view } from "./context";
import { showCrumbs } from "./crumbs";
import { initFind } from "./find";
import { drawOverview } from "./overview";
import { buildChapters, buildParagraphs } from "./paragraphs";
import { initPlayer, seek } from "./player";
import { dragSelection, insertSelection } from "./selection";
import { showTranscription } from "./transcribe";
import { renderTranscript } from "./transcript";
import { usedRanges } from "./used";

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

/** `at`: a time to jump to, for example a search hit. */
export async function openRecording(path: string, at?: number) {
  view().recording = path;
  saveView();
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
  view().folder = path.slice(0, path.lastIndexOf("/"));
  showCrumbs(view().folder, file.name);
  audio.src = api.audioUrl(path);
  body.innerHTML = html(recording);
  initPlayer();
  initChapters();
  initFind();
  $("#insertBtn").onclick = insertSelection;
  requestAnimationFrame(drawOverview);
  if (!recording.words.length) return showTranscription(file, () => openRecording(path));
  renderTranscript();
  initWords();
  if (at !== undefined) setTimeout(seek, 60, at, true);
}

function prepare(file: Recording): OpenRecording {
  const words = file.transcript?.words || [];
  const paragraphs = buildParagraphs(words);
  return {
    file,
    words,
    paragraphs,
    chapters: buildChapters(words, paragraphs),
    speakers: [...new Set(words.flatMap((w) => w[3] || []))],
    duration: file.duration || words.at(-1)?.[2] || 0,
    peaks: [],
    markers: file.markers || [],
    used: usedRanges(file.path),
    now: -1,
    follow: true,
    selection: null,
    hits: { at: [], length: 0, current: 0 },
  };
}

function html({ file, words, speakers, duration }: OpenRecording) {
  const facts = [
    hms(duration),
    `${words.length.toLocaleString()} words`,
    speakers.length && `${speakers.length} speakers`,
    esc(file.transcript?.language || ""),
  ];
  const legend = speakers.length > 1 ? speakers.map((s) => `<span class="spk" style="color:${speakerColor(s)}">${esc(speakerLabel(s))}</span>`) : [];
  return `
    <div class="recHead">
      <div>
        <h2 title="${esc(file.name)}">${esc(withoutExtension(file.name))}</h2>
        <div class="label">${facts.filter(Boolean).join(" &nbsp;·&nbsp; ")}</div>
      </div>
      <label class="search recSearch">${icon("search", 16)}<input id="recSearch" type="search" placeholder="Search transcript…" aria-label="Search transcript"><span class="hitCount label" id="hitCount"></span></label>
    </div>
    <div class="overview" id="overview" title="Click to jump">
      <canvas id="ovCanvas"></canvas>
      <div class="ovLegend">${legend.join("")}</div>
    </div>
    <div class="recMain">
      <nav class="chapters" id="chapters" aria-label="Chapters and markers"></nav>
      <div class="transcriptWrap">
        <div class="transcript" id="transcript" tabindex="0"></div>
        <button class="pill small followBtn" id="followBtn" hidden>↓ Back to playhead</button>
      </div>
    </div>
    <div class="player">
      <button class="playBtn" id="playBtn" aria-label="Play (Space)"></button>
      <span class="mono time"><span id="tNow">00:00:00</span> <span class="muted">/ ${hms(duration)}</span></span>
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
