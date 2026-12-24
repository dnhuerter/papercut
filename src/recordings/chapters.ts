// The list beside the transcript: chapters to jump to, and your own markers with notes.
import { api, type Marker } from "../api";
import { icon } from "../icons";
import { toast } from "../ui";
import { $, esc, hms, pad, uid } from "../util";
import { audio, open } from "./context";
import { drawOverview } from "./overview";
import { seek } from "./player";

const SAVE_DELAY = 400;

export function initChapters() {
  const nav = $("#chapters");
  nav.onclick = onClick;
  nav.oninput = (e) => {
    const field = e.target as HTMLInputElement;
    const marker = open!.markers.find((m) => m.id === field.closest<HTMLElement>("li")?.dataset.marker);
    if (!marker) return;
    marker.note = field.value;
    saveMarkers();
  };
  $("#markBtn").onclick = addMarker;
  renderChapters();
}

export function renderChapters() {
  const { chapters, markers } = open!;
  const chapterItems = chapters.map(
    (c, n) =>
      `<li data-t="${c.time}"><span class="num">${pad(n + 1)}</span><span><span class="mono ts">${hms(c.time)}</span><span class="t">${esc(c.title)}…</span></span></li>`,
  );
  const markerItems = [...markers].sort((a, b) => a.t - b.t).map(markerItem);
  $("#chapters").innerHTML = `
    <div class="label navHead">Chapters</div><ol>${chapterItems.join("")}</ol>
    <div class="label navHead">Markers <span class="muted">${markers.length ? pad(markers.length) : ""}</span></div>
    ${markers.length ? `<ol class="markers">${markerItems.join("")}</ol>` : `<p class="hint">Press M while listening to mark a moment.</p>`}`;
}

const markerItem = (m: Marker) => `
  <li data-t="${m.t}" data-marker="${m.id}"><span class="mDot"></span>
    <span><span class="mono ts">${hms(m.t)}</span><input class="mNote" value="${esc(m.note)}" placeholder="Note…" aria-label="Marker note"></span>
    <button class="iconBtn mDel" aria-label="Delete marker">${icon("close", 14)}</button></li>`;

function onClick(e: MouseEvent) {
  const target = e.target as HTMLElement;
  const item = target.closest<HTMLElement>("li[data-t]");
  if (!item || target.closest(".mNote")) return;
  if (!target.closest(".mDel")) return seek(Number(item.dataset.t), true);
  open!.markers = open!.markers.filter((m) => m.id !== item.dataset.marker);
  markersChanged();
}

export function addMarker() {
  if (!open) return;
  const id = uid();
  open.markers.push({ id, t: Math.round(audio.currentTime * 10) / 10, note: "" });
  markersChanged();
  $(`#chapters [data-marker="${id}"] input`)?.focus();
}

function markersChanged() {
  saveMarkers();
  renderChapters();
  drawOverview();
}

let saveTimer = 0;
function saveMarkers() {
  const { file, markers } = open!;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => api.saveMarkers(file.path, markers).catch(() => toast("Markers not saved")), SAVE_DELAY);
}
