// Playing the open recording: the player bar, seeking and dragging on the waveform.
import { api } from "../api";
import { $, hms } from "../util";
import { audio, open, wordAt } from "./context";
import { drawOverview } from "./overview";
import { followNow, scrollToWord, setFollow, setNow } from "./transcript";
import { glide, initWave, showPlayhead } from "./wave";
import { shown } from "./zoom";

/** Once, when the panel is created. */
export function initAudio() {
  audio.addEventListener("play", showPlayhead);
  audio.addEventListener("play", onFrame);
  for (const event of ["pause", "ended"]) audio.addEventListener(event, updatePlayer);
  audio.addEventListener("loadedmetadata", () => {
    if (open && !open.duration && Number.isFinite(audio.duration)) open.duration = audio.duration;
    updatePlayer();
  });
}

/** For every opened recording. */
export function initPlayer() {
  $("#playBtn").onclick = togglePlay;
  audio.playbackRate = 1;
  $("#rate").onchange = (e) => (audio.playbackRate = Number((e.target as HTMLSelectElement).value));
  $("#followBtn").onclick = () => {
    setFollow(true);
    if (open!.now >= 0) scrollToWord(open!.now);
    showPlayhead();
    drawOverview();
  };
  initScrubbing($("#overview"));
  initWave($("#overview"), seek);
  loadPeaks();
  updatePlayer();
}

/** Pausing before the sound has loaded ends the start with an AbortError. That is no error here. */
export function play() {
  audio.play().catch((e) => {
    if (e.name !== "AbortError") throw e;
  });
}

export function togglePlay() {
  if (audio.paused) play();
  else audio.pause();
}

export function seek(time: number, scroll: boolean) {
  if (!open) return;
  audio.currentTime = Math.max(0, Math.min(open.duration || time, time));
  setNow(wordAt(open.words, audio.currentTime + 0.001));
  if (scroll && open.now >= 0) {
    setFollow(true);
    scrollToWord(open.now);
  }
  showPlayhead();
  updatePlayer();
  drawOverview();
}

let frame = 0;

/** Runs on every frame while it plays. */
function onFrame() {
  cancelAnimationFrame(frame); // after a quick pause and play the one before still waits
  if (!open) return;
  const before = open.now;
  setNow(wordAt(open.words, audio.currentTime + 0.001));
  if (open.now !== before) followNow();
  updatePlayer();
  if (!scrubbing) glide(); // the waveform stays still below the pointer
  drawOverview();
  if (!audio.paused) frame = requestAnimationFrame(onFrame);
}

function updatePlayer() {
  const button = document.getElementById("playBtn");
  if (!button) return;
  button.classList.toggle("playing", !audio.paused);
  $("#tNow").textContent = hms(audio.currentTime);
}

let scrubbing = false;

function initScrubbing(overview: HTMLElement) {
  const timeAt = (e: MouseEvent) => {
    const r = overview.getBoundingClientRect();
    const [from, to] = shown(open!.zoom, open!.duration);
    return from + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (to - from);
  };
  overview.onpointerdown = (e) => {
    overview.setPointerCapture(e.pointerId);
    scrubbing = true;
    seek(timeAt(e), true);
  };
  overview.onpointermove = (e) => {
    overview.title = hms(timeAt(e));
    if (overview.hasPointerCapture(e.pointerId)) seek(timeAt(e), true);
  };
  overview.onlostpointercapture = () => (scrubbing = false);
  new ResizeObserver(drawOverview).observe(overview);
}

async function loadPeaks() {
  const recording = open!;
  try {
    const { peaks, duration } = await api.peaks(recording.file.path);
    recording.peaks = peaks;
    recording.duration ||= duration;
    drawOverview();
  } catch (e) {
    console.warn("No waveform for this recording", e); // the overview then shows a flat line
  }
}
