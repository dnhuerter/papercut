// Search every transcribed recording in a folder and below: the words that were said, or what was meant.
import { api, health, type SearchResult } from "../api";
import { icon, photo } from "../icons";
import { $, baseName, esc, hms, message } from "../util";
import { audio, go, setOpen, view } from "./context";
import { showCrumbs } from "./crumbs";
import { findByMeaning } from "./meaning";
import { leaveQueue } from "./queue";

const TYPING_PAUSE = 250;

type Mode = "words" | "meaning";
const PLACEHOLDER: Record<Mode, string> = { words: "What was said…", meaning: "Describe the moment…" };
let mode: Mode = "words"; // stays while the app is open

export function openSearch() {
  const folder = view().folder || health!.roots[0];
  view().recording = null;
  setOpen(null);
  leaveQueue();
  audio.pause();
  showCrumbs(folder, "Search");
  $("#srcBody").innerHTML = page(folder);
  const field = $<HTMLInputElement>("#tSearch");
  const results = $("#tHits");
  let timer = 0;
  let latest = 0; // answers can arrive out of order; only the newest counts
  const update = async () => {
    clearTimeout(timer);
    const mine = ++latest;
    const show = (html: string) => {
      if (mine === latest) results.innerHTML = html;
    };
    show(await answer(folder, field.value.trim(), show).catch((e) => `<p class="hint">${esc(message(e))}</p>`));
  };
  const choose = (chosen: Mode) => {
    mode = chosen;
    showMode();
    field.focus();
    update();
  };
  $("#searchModes").onclick = (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>("[data-mode]");
    if (button) choose(button.dataset.mode as Mode);
  };
  results.onclick = (e) => {
    const target = e.target as HTMLElement;
    const hit = target.closest<HTMLElement>(".tHit");
    if (hit) go.recording(hit.dataset.path!, hit.dataset.time ? Number(hit.dataset.time) : undefined);
    else if (target.closest("#tryMeaning")) choose("meaning");
  };
  field.addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(update, TYPING_PAUSE);
  });
  showMode();
  update();
  setTimeout(() => field.focus(), 280); // after the panel has slid in
}

const page = (folder: string) => `
    <div class="listHead withScan">
      ${photo(`search:${folder}`)}
      <h2>Search transcripts</h2>
      <div class="label">Spoken words in ${esc(baseName(folder))} and its subfolders</div>
    </div>
    <div class="searchRow">
      <label class="search listSearch">${icon("search", 16)}<input id="tSearch" type="search" aria-label="Search transcripts"></label>
      <div class="searchModes" id="searchModes" role="group" aria-label="Search for">
        <button class="pill small" data-mode="words">Exact words</button>
        <button class="pill small" data-mode="meaning">Meaning</button>
      </div>
    </div>
    <div class="tHits" id="tHits"></div>`;

function showMode() {
  $<HTMLInputElement>("#tSearch").placeholder = PLACEHOLDER[mode];
  document.querySelectorAll<HTMLElement>("#searchModes [data-mode]").forEach((button) => {
    button.classList.toggle("on", button.dataset.mode === mode);
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  });
}

// ---------- results ----------
/** The results as HTML. `show` takes what to display until they are there. */
async function answer(folder: string, query: string, show: (html: string) => void) {
  // without a query: every transcript in this folder, to jump straight in
  if (query.length < 2) return allTranscripts(folder);
  if (mode === "words") return wordHits(await api.search(folder, query));
  return meaningHits(await findByMeaning(folder, query, (step) => show(`<p class="label tCount" role="status">${esc(step)}…</p>`)));
}

async function allTranscripts(folder: string) {
  const { items } = await api.transcripts(folder);
  const rows = items.map(
    (t) =>
      `<button class="tHit tFile" data-path="${esc(t.path)}"><span class="tName">${esc(t.folder && `${t.folder} / `)}</span><span class="tText">${esc(t.name)}</span></button>`,
  );
  return `<p class="label tCount">${items.length} transcribed recordings</p>${rows.join("")}`;
}

function wordHits({ hits, more, scanned }: SearchResult) {
  const files = new Set(hits.map((h) => h.path)).size;
  const other = hits.length ? "" : `<button class="pill small" id="tryMeaning">Search by meaning instead</button>`;
  return `<p class="label tCount">${hits.length}${more ? "+" : ""} hits in ${files} of ${scanned} transcribed recordings</p>${rowsOf(hits)}${other}`;
}

const meaningHits = ({ hits, scanned }: SearchResult) =>
  `<p class="label tCount">${hits.length ? "Closest in meaning" : "Nothing comes close"}, from ${scanned} transcribed recordings</p>${rowsOf(hits)}`;

const rowsOf = (hits: SearchResult["hits"]) =>
  hits
    .map(
      (h) =>
        `<button class="tHit" data-path="${esc(h.path)}" data-time="${h.t}"><span class="mono tTime">${hms(h.t)}</span><span class="tName">${esc(h.name)}</span><span class="tText">${esc(h.text)}</span></button>`,
    )
    .join("");
