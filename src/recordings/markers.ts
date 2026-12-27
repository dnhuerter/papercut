// Your own markers with notes, in rows above the transcript. Without markers they take no room.
import { api, type Marker } from "../api";
import { icon } from "../icons";
import { toast } from "../ui";
import { $, esc, hms, uid } from "../util";
import { audio, open } from "./context";
import { drawOverview } from "./overview";
import { seek } from "./player";

const SAVE_DELAY = 400;

export function initMarkers() {
  const list = $("#markers");
  list.onclick = onClick;
  list.oninput = (e) => {
    const field = e.target as HTMLInputElement;
    const marker = open!.markers.find((m) => m.id === field.closest<HTMLElement>("li")?.dataset.marker);
    if (!marker) return;
    marker.note = field.value;
    saveMarkers();
  };
  $("#markBtn").onclick = addMarker;
  renderMarkers();
}

function renderMarkers() {
  const { markers } = open!;
  $("#markers").hidden = !markers.length;
  $("#markers").innerHTML = [...markers]
    .sort((a, b) => a.t - b.t)
    .map(markerItem)
    .join("");
}

const markerItem = (m: Marker) => `
  <li data-t="${m.t}" data-marker="${m.id}"><span class="mDot"></span>
    <span class="digits">${hms(m.t)}</span><input class="mNote" value="${esc(m.note)}" placeholder="Note…" aria-label="Marker note">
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
  $(`#markers [data-marker="${id}"] input`)?.focus();
}

function markersChanged() {
  saveMarkers();
  renderMarkers();
  drawOverview();
}

let saveTimer = 0;
function saveMarkers() {
  const { file, markers } = open!;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => api.saveMarkers(file.path, markers).catch(() => toast("Markers not saved")), SAVE_DELAY);
}
