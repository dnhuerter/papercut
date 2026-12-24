// Search the spoken words of every transcribed recording in a folder and below.
import { api, health } from "../api";
import { icon, photo } from "../icons";
import { $, baseName, esc, hms, message } from "../util";
import { audio, go, setOpen, view } from "./context";
import { showCrumbs } from "./crumbs";
import { leaveQueue } from "./queue";

const TYPING_PAUSE = 250;

export function openSearch() {
  const folder = view().folder || health!.roots[0];
  view().recording = null;
  setOpen(null);
  leaveQueue();
  audio.pause();
  showCrumbs(folder, "Search");
  $("#srcBody").innerHTML = `
    <div class="listHead withScan">
      ${photo(`search:${folder}`)}
      <h2>Search transcripts</h2>
      <div class="label">Spoken words in ${esc(baseName(folder))} and its subfolders</div>
    </div>
    <label class="search listSearch">${icon("search", 16)}<input id="tSearch" type="search" placeholder="What was said…" aria-label="Search transcripts"></label>
    <div class="tHits" id="tHits"></div>`;
  const field = $<HTMLInputElement>("#tSearch");
  const results = $("#tHits");
  results.onclick = (e) => {
    const hit = (e.target as HTMLElement).closest<HTMLElement>(".tHit");
    if (hit) go.recording(hit.dataset.path!, hit.dataset.time ? Number(hit.dataset.time) : undefined);
  };
  let timer = 0;
  let latest = 0; // answers can arrive out of order; only the newest counts
  const update = async () => {
    const mine = ++latest;
    const query = field.value.trim();
    // without a query: every transcript in this folder, to jump straight in
    const html = await (query.length < 2 ? allTranscripts(folder) : findHits(folder, query)).catch((e) => `<p class="hint">${esc(message(e))}</p>`);
    if (mine === latest) results.innerHTML = html;
  };
  field.addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(update, TYPING_PAUSE);
  });
  update();
  setTimeout(() => field.focus(), 280); // after the panel has slid in
}

async function allTranscripts(folder: string) {
  const { items } = await api.transcripts(folder);
  const rows = items.map(
    (t) =>
      `<button class="tHit tFile" data-path="${esc(t.path)}"><span class="tName">${esc(t.folder && `${t.folder} / `)}</span><span class="tText">${esc(t.name)}</span></button>`,
  );
  return `<p class="label tCount">${items.length} transcribed recordings</p>${rows.join("")}`;
}

async function findHits(folder: string, query: string) {
  const { hits, more, scanned } = await api.search(folder, query);
  const files = new Set(hits.map((h) => h.path)).size;
  const rows = hits.map(
    (h) =>
      `<button class="tHit" data-path="${esc(h.path)}" data-time="${h.t}"><span class="mono tTime">${hms(h.t)}</span><span class="tName">${esc(h.name)}</span><span class="tText">${esc(h.text)}</span></button>`,
  );
  return `<p class="label tCount">${hits.length}${more ? "+" : ""} hits in ${files} of ${scanned} transcribed recordings</p>${rows.join("")}`;
}
