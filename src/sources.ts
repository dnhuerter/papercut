// Recordings panel ("Sichten"): browse folders, review hours-long recordings,
// take passages into the script. Wide side panel or full view.
import type { Editor } from "@tiptap/core";
import { api, detect, health, hms, type QueueStatus, type Listing, type Marker, type Recording, type Word } from "./api";
import { speakerLabel, type ClipAttrs } from "./clip";
import { folderMark, recordingMark, photo, glyph, speakerColor } from "./tiles";
import { beginClipDrag } from "./pill";
import { uid, type SourcesView, type State } from "./store";

interface Opts {
  state: State;
  save: () => void;
  editor: () => Editor;
  hasScript: () => boolean;
  used: (path: string) => [number, number][];
  toast: (msg: string) => void;
}

interface Para {
  i0: number; // first word index
  i1: number; // last word index (inclusive)
  speaker: string | null;
}
interface Chapter {
  i: number;
  t: number;
  title: string;
}

const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const pad = (n: number) => String(n).padStart(2, "0");
const CHUNK = 24; // paragraphs per virtual chunk


let o: Opts;
let view: SourcesView;
let rec: Recording | null = null;
let words: Word[] = [];
let starts: Float64Array = new Float64Array();
let paras: Para[] = [];
let chapters: Chapter[] = [];
let peaks: number[] = [];
let duration = 0;
let markers: Marker[] = [];
let hits: number[] = []; // word indices of search hits (first word)
let hitLen = 0;
let hitAt = -1;
let usedRanges: [number, number][] = [];
let current = -1;
let follow = true;
let speakers: string[] = [];
const audio = new Audio();
audio.preload = "metadata";

export function initSources(opts: Opts) {
  o = opts;
  view = o.state.sources ||= { open: false, full: false, width: 50, folder: null, recording: null };
  const panel = $("#sources");
  panel.innerHTML = `
    <div class="resizer" id="srcResize" role="separator" aria-label="Resize recordings panel" aria-orientation="vertical"></div>
    <div class="srcInner">
      <header class="srcHead">
        <div class="crumbs" id="srcCrumbs"></div>
        <div class="srcHeadActions">
          <button class="iconBtn" id="srcFull" title="Full view (⇧⌘J)" aria-label="Toggle full view">${glyph("expand")}</button>
          <button class="iconBtn" id="srcClose" title="Close (⌘J)" aria-label="Close recordings">${glyph("close")}</button>
        </div>
      </header>
      <div class="srcBody" id="srcBody"></div>
    </div>`;
  $("#srcClose").onclick = () => toggleSources(false);
  $("#srcFull").onclick = () => toggleFull();
  resizer();
  audio.addEventListener("play", tick);
  audio.addEventListener("pause", () => updatePlayer());
  audio.addEventListener("ended", () => updatePlayer());
  audio.addEventListener("loadedmetadata", () => {
    if (!duration && isFinite(audio.duration)) duration = audio.duration;
    updatePlayer();
  });
  document.addEventListener("keydown", keys);
  apply();
}

export function toggleSources(force?: boolean) {
  const opening = !view.open && (force ?? true);
  view.open = force ?? !view.open;
  if (opening) view.width = 50; // always opens as a true split screen: half the window
  if (!view.open) {
    view.full = false;
    audio.pause();
  }
  apply();
  o.save();
}
export function toggleFull(force?: boolean) {
  view.full = force ?? !view.full;
  if (view.full) view.open = true;
  apply();
  o.save();
}
// ---------- projects and folder transcription ----------
let queueTimer = 0;
function wireFolderQueue(folder: string, files: string[]) {
  const pin = $("#pinBtn");
  pin.onclick = () => {
    const ps = (view.projects ||= []);
    const i = ps.indexOf(folder);
    if (i >= 0) ps.splice(i, 1);
    else ps.unshift(folder);
    o.save();
    browse(folder);
  };
  const btn = $<HTMLButtonElement>("#queueBtn");
  let running = false;
  btn.onclick = async () => {
    try {
      const s = running ? await api.queueAdd(folder, "cancel") : await api.queueAdd(folder);
      if (!running && s.added === 0 && !s.queued && !s.current) o.toast("Every recording here already has a transcript");
      show(s);
    } catch (e) {
      o.toast((e as Error).message);
    }
  };
  const show = (s: QueueStatus) => {
    if (view.folder !== folder || view.recording || !document.getElementById("queueInfo")) return;
    running = !!(s.queued || s.current);
    btn.textContent = running ? "Stop" : "Transcribe folder";
    btn.classList.toggle("dark", !running);
    const errs = Object.keys(s.errors).length;
    let t = `${s.done} of ${s.total} transcribed`;
    if (s.current) t += ` · now: ${s.current.name} (${Math.max(1, Math.round((Date.now() / 1000 - s.current.started) / 60))} min)`;
    if (s.queued) t += ` · ${s.queued} waiting`;
    if (s.busyElsewhere && !s.current) t += " · another folder is transcribing first";
    if (errs) t += ` · ${errs} failed`;
    $("#queueInfo").textContent = t;
    // per-row state
    for (const p of files) {
      const cell = document.querySelector<HTMLElement>(`tr[data-file="${CSS.escape(p)}"] td:nth-child(3)`);
      if (!cell || cell.querySelector(".tag:not(.muted):not(.q)")) continue;
      const html = s.current?.path === p ? `<span class="tag q run">Transcribing…</span>` : s.queuedPaths.includes(p) ? `<span class="tag q">Waiting</span>` : s.errors[p] ? `<span class="tag q err" title="${esc(s.errors[p])}">Failed</span>` : null;
      if (html) cell.innerHTML = html;
      else if (cell.querySelector(".q")) cell.innerHTML = `<span class="tag muted">None</span>`;
    }
    clearTimeout(queueTimer);
    if (running) queueTimer = window.setTimeout(poll, 5000);
  };
  const poll = async () => {
    if (view.folder !== folder || view.recording) return;
    try {
      const before = running;
      const s = await api.queue(folder);
      // a file finished: refresh the list so it shows Ready
      if (before && s.done !== Number($("#queueInfo")?.dataset.done ?? s.done)) return browse(folder);
      $("#queueInfo").dataset.done = String(s.done);
      show(s);
    } catch {
      /* service restarting */
      queueTimer = window.setTimeout(poll, 8000);
    }
  };
  api
    .queue(folder)
    .then((s) => {
      $("#queueInfo").dataset.done = String(s.done);
      show(s);
    })
    .catch(() => {});
}

/** Search the spoken words of every transcribed recording in the current folder (and below). */
let searching = false;
export function searchTranscripts() {
  if (!health) return toggleSources(true);
  const folder = view.folder || health.roots[0];
  view.recording = null;
  rec = null;
  audio.pause();
  searching = true;
  toggleSources(true);
  crumbs(folder, true);
  $("#srcCrumbs").insertAdjacentHTML("beforeend", `<span class="crumb cur">Search</span>`);
  const body = $("#srcBody");
  body.innerHTML = `
    <div class="listHead withScan">
      ${photo("inHead", "search:" + folder)}
      <h2>Search transcripts</h2>
      <div class="label">Spoken words in ${esc(folder.split("/").pop() || folder)} and its subfolders</div>
    </div>
    <label class="search listSearch">${glyph("search", 16)}<input id="tSearch" type="search" placeholder="What was said…" aria-label="Search transcripts"></label>
    <div class="tHits" id="tHits"></div>`;
  const input = $<HTMLInputElement>("#tSearch");
  let timer = 0,
    seq = 0;
  // With no query: every transcript in this folder, to jump straight in
  const listAll = async () => {
    const my = ++seq,
      box = $("#tHits");
    try {
      const r = await api.transcripts(folder);
      if (my !== seq || input.value.trim().length >= 2) return;
      box.innerHTML =
        `<p class="label tCount">${r.items.length} transcribed recordings</p>` +
        r.items
          .map((t, i) => `<button class="tHit tFile" data-i="${i}"><span class="tName">${esc(t.folder ? t.folder + " / " : "")}</span><span class="tText">${esc(t.name)}</span></button>`)
          .join("");
      box.querySelectorAll<HTMLElement>(".tFile").forEach((b) => (b.onclick = () => openRecording(r.items[+b.dataset.i!].path)));
    } catch (e) {
      box.innerHTML = `<p class="hint">${esc((e as Error).message)}</p>`;
    }
  };
  listAll();
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      const q = input.value.trim(),
        my = ++seq,
        box = $("#tHits");
      if (q.length < 2) return void listAll();
      box.innerHTML = `<p class="hint">Searching…</p>`;
      try {
        const r = await api.search(folder, q);
        if (my !== seq) return;
        const files = r.hits.length ? new Set(r.hits.map((h) => h.path)).size : 0;
        box.innerHTML =
          `<p class="label tCount">${r.hits.length}${r.more ? "+" : ""} hits in ${files} of ${r.scanned} transcribed recordings</p>` +
          r.hits
            .map(
              (h, i) =>
                `<button class="tHit" data-i="${i}"><span class="mono tTime">${hms(h.t)}</span><span class="tName">${esc(h.name)}</span><span class="tText">${esc(h.text)}</span></button>`,
            )
            .join("");
        box.querySelectorAll<HTMLElement>(".tHit").forEach((b) => (b.onclick = () => openRecording(r.hits[+b.dataset.i!].path, r.hits[+b.dataset.i!].t)));
      } catch (e) {
        box.innerHTML = `<p class="hint">${esc((e as Error).message)}</p>`;
      }
    }, 250);
  });
  setTimeout(() => input.focus(), 280);
}
/** Choose a folder with recordings in the Mac's own dialog, then show it. */
export async function importRecordings() {
  if (!health) return o.toast("Start the ScriptToPod service to add recordings");
  try {
    const r = await api.pickFolder();
    if (!r.path) return;
    await detect();
    const ps = (view.projects ||= []);
    if (!ps.includes(r.path)) ps.unshift(r.path);
    o.save();
    toggleSources(true);
    browse(r.path);
  } catch (e) {
    // No Mac dialog (old service, missing permission): choose the folder right here instead
    toggleSources(true);
    browse(view.folder);
    o.toast(`The Mac folder dialog did not open (${(e as Error).message}). Browse to the folder here and click “☆ Make project”.`);
  }
}
export function refreshUsed() {
  if (!rec) return;
  usedRanges = o.used(rec.path);
  markUsed();
  drawOverview();
}
export function pauseSources() {
  audio.pause();
}

function apply() {
  document.body.classList.toggle("srcOpen", view.open);
  document.body.classList.toggle("srcFull", view.open && view.full);
  document.documentElement.style.setProperty("--srcW", `${view.width}vw`);
  $("#recordingsBtn")?.classList.toggle("on", view.open);
  if (!view.open) return;
  if (!health) {
    $("#srcCrumbs").innerHTML = `<span class="label">Recordings</span>`;
    $("#srcBody").innerHTML = `<div class="srcEmpty"><h3>Start the ScriptToPod service</h3>
      <p>Recordings are read straight from your folders. Double-click <b>Start ScriptToPod.command</b> in the ScriptToPod folder. The app then opens at 127.0.0.1:8790 with recordings available.</p></div>`;
    return;
  }
  if (searching) return;
  if (view.recording && (!rec || rec.path !== view.recording)) openRecording(view.recording);
  else if (!view.recording) browse(view.folder);
  else requestAnimationFrame(() => drawOverview());
}

function resizer() {
  const h = $("#srcResize");
  h.addEventListener("dblclick", () => {
    view.width = 50; // back to the exact split
    document.documentElement.style.setProperty("--srcW", "50vw");
    drawOverview();
    o.save();
  });
  h.addEventListener("pointerdown", (e) => {
    if (view.full) return;
    h.setPointerCapture(e.pointerId);
    document.body.classList.add("resizing");
    const move = (ev: PointerEvent) => {
      const w = ((innerWidth - ev.clientX) / innerWidth) * 100;
      view.width = Math.max(30, Math.min(70, Math.round(w)));
      document.documentElement.style.setProperty("--srcW", `${view.width}vw`);
      drawOverview();
    };
    const up = () => {
      h.removeEventListener("pointermove", move);
      document.body.classList.remove("resizing");
      o.save();
    };
    h.addEventListener("pointermove", move);
    h.addEventListener("pointerup", up, { once: true });
  });
}

// ---------- folder browser (list view, like the reference) ----------
async function browse(path: string | null) {
  searching = false;
  view.folder = path;
  view.recording = null;
  rec = null;
  audio.pause();
  o.save();
  const body = $("#srcBody");
  body.innerHTML = `<div class="srcLoading label">Loading…</div>`;
  let l: Listing;
  try {
    l = await api.list(path || undefined);
  } catch (e) {
    body.innerHTML = `<div class="srcEmpty"><p>${esc((e as Error).message)}</p><button class="pill small" data-go="">Back to start</button></div>`;
    body.querySelector<HTMLElement>("[data-go]")!.onclick = () => browse(null);
    return;
  }
  crumbs(l.path);
  const totalDur = l.files.reduce((a, f) => a + (f.duration || 0), 0);
  const projects = (view.projects ||= []);
  const isProject = !!l.path && projects.includes(l.path);
  body.innerHTML = `
    <div class="listHead withScan">
      ${photo("inHead", l.path ?? "")}
      <h2>${esc(l.path ? l.path.split("/").pop() || l.path : "Recordings")}</h2>
      <div class="label">${pad(l.files.length)}&nbsp; Recordings${totalDur ? ` &nbsp;·&nbsp; ${hms(totalDur)}` : ""}${l.dirs.length ? ` &nbsp;·&nbsp; ${pad(l.dirs.length)} Folders` : ""}</div>
      ${
        l.path
          ? `<div class="folderActions">
        <button class="pill small${isProject ? " on" : ""}" id="pinBtn" title="Keep this folder at the top of Recordings">${isProject ? "★ Project" : "☆ Make project"}</button>
        <button class="pill small dark" id="queueBtn" title="Transcribe every recording in this folder and its subfolders, one after another">Transcribe folder</button>
        <span class="label queueInfo" id="queueInfo"></span>
      </div>`
          : ""
      }
    </div>
    ${
      !l.path && projects.length
        ? `<div class="projList"><div class="label">Projects</div>${projects
            .map((p) => `<button class="projRow" data-proj="${esc(p)}">${folderMark(p, 16)}<span>${esc(p.split("/").pop() || p)}</span><span class="label">${esc(p.replace(/^\/Users\/[^/]+/, "~"))}</span></button>`)
            .join("")}</div>`
        : ""
    }
    ${!l.path ? `<div class="folderActions rootActions"><button class="pill small" id="openFolderBtn">Open a folder…</button></div>` : ""}
    <label class="search listSearch">${glyph("search", 16)}<input id="srcFilter" type="search" placeholder="Filter…" aria-label="Filter recordings"></label>
    <table class="list">
      <thead><tr><th>Name</th><th class="num">Duration</th><th>Transcript</th><th class="num">Modified</th></tr></thead>
      <tbody>
        ${l.parent !== null && l.path ? `<tr data-dir="${esc(l.parent)}" class="up"><td colspan="4">↑ &nbsp;Up one level</td></tr>` : ""}
        ${l.dirs.map((d) => `<tr data-dir="${esc(d.path)}" data-name="${esc(d.name.toLowerCase())}"><td class="nm">${folderMark(d.path, 14)}${esc(l.path ? d.name : d.name.replace(/^\/(Users|home)\/[^/]+/, "~") || d.name)}</td><td></td><td></td><td></td></tr>`).join("")}
        ${l.files
          .map(
            (f) => `<tr data-file="${esc(f.path)}" data-name="${esc(f.name.toLowerCase())}"><td class="nm">${recordingMark(f.path, 14)}${esc(f.name)}</td>
            <td class="num mono">${f.duration ? hms(f.duration) : "–"}</td>
            <td>${f.transcript ? `<span class="tag">Ready</span>` : `<span class="tag muted">None</span>`}</td>
            <td class="num mono">${new Date(f.modified * 1000).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" })}</td></tr>`,
          )
          .join("")}
      </tbody>
    </table>
    ${!l.dirs.length && !l.files.length ? `<p class="hint">No folders or recordings here.</p>` : ""}`;
  body.querySelectorAll<HTMLElement>(".projRow").forEach((b) => (b.onclick = () => browse(b.dataset.proj!)));
  const openBtn = body.querySelector<HTMLElement>("#openFolderBtn");
  if (openBtn) openBtn.onclick = () => importRecordings();
  if (l.path) wireFolderQueue(l.path, l.files.map((f) => f.path));
  body.querySelector("tbody")!.addEventListener("click", (e) => {
    const tr = (e.target as HTMLElement).closest<HTMLElement>("tr");
    if (tr?.dataset.dir !== undefined) browse(tr.dataset.dir || null);
    else if (tr?.dataset.file) openRecording(tr.dataset.file);
  });
  // Library drag: pull a whole file (a sound, a music bed, a short clip) into the script as a pill
  const tbody = body.querySelector<HTMLElement>("tbody")!;
  tbody.addEventListener("dragstart", (e) => e.preventDefault());
  tbody.addEventListener("pointerdown", (e) => {
    const tr = (e.target as HTMLElement).closest<HTMLElement>("tr[data-file]");
    if (!tr || e.button !== 0 || e.shiftKey || e.metaKey || e.ctrlKey) return;
    const f = l.files.find((x) => x.path === tr.dataset.file);
    if (!f) return;
    e.preventDefault(); // no text selection while pulling a row
    const x0 = e.clientX,
      y0 = e.clientY;
    const dur: Promise<number> = f.duration ? Promise.resolve(f.duration) : api.recording(f.path).then((r) => r.duration || 0).catch(() => 0);
    let released = false;
    const move = async (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      document.removeEventListener("pointermove", move);
      if (!o.hasScript()) return o.toast("Open a script first");
      const d = await dur;
      document.removeEventListener("pointerup", up);
      if (released) return;
      if (!d) return o.toast("Could not read the length of this file");
      const title = f.name.replace(/\.[^.]+$/, "");
      const c: ClipAttrs = { source: f.path, name: f.name, start: 0, end: d, text: "♪ " + title, speaker: null, segments: null, meta: { id: uid() } };
      audio.pause();
      beginClipDrag(o.editor().view, c, ev.clientX, ev.clientY, () => o.toast(`Inserted ${title} · drag the pill edges to trim`));
    };
    const up = () => {
      released = true;
      done();
    };
    const done = () => {
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", done);
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  });
  $<HTMLInputElement>("#srcFilter").addEventListener("input", (e) => {
    const v = (e.target as HTMLInputElement).value.toLowerCase();
    body.querySelectorAll<HTMLElement>("tr[data-name]").forEach((tr) => (tr.hidden = !!v && !tr.dataset.name!.includes(v)));
  });
}

/** Breadcrumbs. linkLast: the last folder stays clickable (a recording or search sits below it). */
function crumbs(path: string | null, linkLast = false) {
  const c = $("#srcCrumbs");
  const root = health?.roots.find((r) => path && (path === r || path.startsWith(r + "/")));
  const parts: { name: string; path: string | null }[] = [{ name: "Recordings", path: null }];
  if (path && root) {
    parts.push({ name: root.split("/").pop() || root, path: root });
    let acc = root;
    for (const seg of path.slice(root.length).split("/").filter(Boolean)) {
      acc += "/" + seg;
      parts.push({ name: seg, path: acc });
    }
  }
  c.innerHTML = parts
    .map((p, i) => (i === parts.length - 1 && !linkLast ? `<span class="crumb cur">${esc(p.name)}</span>` : `<button class="crumb" data-path="${esc(p.path ?? "")}">${esc(p.name)}</button><span class="crumbSep">/</span>`))
    .join("");
  c.querySelectorAll<HTMLElement>("[data-path]").forEach((b) => (b.onclick = () => browse(b.dataset.path || null)));
}

// ---------- recording view ----------
async function openRecording(path: string, at?: number) {
  searching = false;
  view.recording = path;
  o.save();
  const body = $("#srcBody");
  body.innerHTML = `<div class="srcLoading label">Opening recording…</div>`;
  try {
    rec = await api.recording(path);
  } catch (e) {
    view.recording = null;
    body.innerHTML = `<div class="srcEmpty"><p>${esc((e as Error).message)}</p></div>`;
    return;
  }
  const folder = path.slice(0, path.lastIndexOf("/"));
  view.folder = folder;
  crumbs(folder, true);
  $("#srcCrumbs").insertAdjacentHTML("beforeend", `<span class="crumb cur">${esc(rec.name)}</span>`);
  $("#srcCrumbs .crumb.cur")?.classList.remove("cur");
  words = rec.transcript?.words || [];
  starts = Float64Array.from(words.map((w) => w[1]));
  duration = rec.duration || words.at(-1)?.[2] || 0;
  markers = rec.markers || [];
  speakers = [...new Set(words.map((w) => w[3]).filter(Boolean) as string[])];
  usedRanges = o.used(path);
  hits = [];
  hitAt = -1;
  current = -1;
  buildParas();
  buildChapters();
  audio.src = api.audioUrl(path);
  body.innerHTML = `
    <div class="recHead">
      <div class="recTitle">
        <div>
        <h2 title="${esc(rec.name)}">${esc(rec.name.replace(/\.[^.]+$/, ""))}</h2>
        <div class="label">${hms(duration)} &nbsp;·&nbsp; ${words.length.toLocaleString()} words${speakers.length ? ` &nbsp;·&nbsp; ${speakers.length} speakers` : ""}${rec.transcript?.language ? ` &nbsp;·&nbsp; ${esc(rec.transcript.language)}` : ""}</div>
        </div>
      </div>
      <label class="search recSearch">${glyph("search", 16)}<input id="recSearch" type="search" placeholder="Search transcript…" aria-label="Search transcript"><span class="hitCount label" id="hitCount"></span></label>
    </div>
    <div class="overview" id="overview" title="Click to jump">
      <canvas id="ovCanvas"></canvas>
      <div class="ovLegend" id="ovLegend"></div>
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
      <label class="selectPill"><select id="rate" aria-label="Playback speed">${[0.75, 1, 1.25, 1.5, 2].map((r) => `<option value="${r}"${r === 1 ? " selected" : ""}>${r}×</option>`).join("")}</select>${glyph("chevron", 12)}</label>
      <button class="pill small ghost" id="markBtn" title="Add marker at playhead (M)">+ Marker</button>
      <span class="selInfo label" id="selInfo"></span>
      <button class="pill small dark" id="insertBtn" title="Insert selection into script at the cursor (⌘↵)" disabled>Insert into script</button>
    </div>`;
  renderLegend();
  renderChapters();
  renderTranscript();
  wirePlayer();
  requestAnimationFrame(() => drawOverview());
  if (!words.length) noTranscript();
  else if (at !== undefined) setTimeout(() => seek(at, true), 60); // jump to a search hit
}

function noTranscript() {
  const t = $("#transcript");
  const path = rec!.path;
  const show = (html: string) => {
    if (view.recording === path && document.getElementById("transcript")) $("#transcript").innerHTML = `<div class="srcEmpty">${html}</div>`;
  };
  const idle = (error?: string) => {
    show(`<h3>No transcript yet</h3>
      ${error ? `<p class="errorText">Transcription stopped: ${esc(error)}</p>` : ""}
      <p>${health?.whisper ? "Transcribe this recording on this Mac. It runs in the background; you can keep working." : "No local Whisper found. Put a Whisper JSON next to the recording (same name), or set \"whisperPython\" in data/config.json."}</p>
      ${health?.whisper ? `<button class="pill dark" id="transcribeBtn">${error ? "Try again" : "Transcribe"}</button>` : ""}`);
    $("#transcribeBtn")?.addEventListener("click", start);
  };
  const running = (job: string, started: number) => {
    const dur = duration ? ` of ${hms(duration)} audio` : "";
    const tick = async () => {
      let j: { state: string; error?: string };
      try {
        j = await api.job(job);
      } catch {
        return show(`<h3>Service not reachable</h3><p>Is the ScriptToPod window still open?</p>`);
      }
      if (j.state === "running") {
        const min = Math.floor((Date.now() / 1000 - started) / 60);
        show(`<h3>Transcribing…</h3><p>Running for ${min < 1 ? "less than a minute" : `${min} min`}${dur}. Long recordings can take a while on the CPU; this window can stay closed meanwhile.</p><div class="spinner"></div>`);
        return setTimeout(tick, 4000);
      }
      if (j.state === "done") {
        o.toast("Transcript ready");
        if (view.recording === path) openRecording(path);
      } else idle(j.error || "unknown error");
    };
    tick();
  };
  const start = async () => {
    try {
      const { job } = await api.transcribe(path);
      running(job, Date.now() / 1000);
    } catch (err) {
      idle((err as Error).message);
    }
  };
  void t;
  if (rec!.job) running(rec!.job.id, rec!.job.started);
  else idle();
}

// paragraphs: speaker turns, split at long pauses or ~90 words
function buildParas() {
  paras = [];
  let s = 0;
  for (let i = 1; i <= words.length; i++) {
    const end =
      i === words.length ||
      words[i][3] !== words[i - 1][3] ||
      words[i][1] - words[i - 1][2] > 2.5 ||
      (i - s >= 90 && /[.?!…]$/.test(words[i - 1][0])) ||
      i - s >= 160;
    if (end) {
      paras.push({ i0: s, i1: i - 1, speaker: words[s]?.[3] ?? null });
      s = i;
    }
  }
}

// chapters: at long pauses or speaker changes, every ~4–8 minutes
function buildChapters() {
  chapters = [];
  if (!words.length) return;
  let last = 0;
  chapters.push({ i: 0, t: words[0][1], title: snippet(0) });
  for (const p of paras) {
    const t = words[p.i0][1];
    const gap = p.i0 > 0 ? t - words[p.i0 - 1][2] : 0;
    const since = t - chapters[chapters.length - 1].t;
    if ((since > 240 && (gap > 2 || p.speaker !== words[Math.max(0, p.i0 - 1)][3])) || since > 480) {
      chapters.push({ i: p.i0, t, title: snippet(p.i0) });
      last = p.i0;
    }
  }
  void last;
}
function snippet(i: number) {
  return words
    .slice(i, i + 9)
    .map((w) => w[0])
    .join(" ")
    .replace(/^[a-zäöü]/, (c) => c.toUpperCase());
}

function renderLegend() {
  $("#ovLegend").innerHTML = speakers.length > 1
    ? speakers.map((s, i) => `<span class="spk" style="color:${speakerColor(s)}">${esc(speakerLabel(s))}</span>`).join("")
    : "";
}

function renderChapters() {
  const nav = $("#chapters");
  nav.innerHTML =
    `<div class="label navHead">Chapters</div><ol>${chapters
      .map((c, n) => `<li data-t="${c.t}"><span class="num">${pad(n + 1)}</span><span><span class="mono ts">${hms(c.t)}</span><span class="t">${esc(c.title)}…</span></span></li>`)
      .join("")}</ol>` +
    `<div class="label navHead">Markers <span class="muted">${markers.length ? pad(markers.length) : ""}</span></div>` +
    (markers.length
      ? `<ol class="markers">${[...markers]
          .sort((a, b) => a.t - b.t)
          .map(
            (m) => `<li data-t="${m.t}" data-marker="${m.id}"><span class="mDot"></span><span><span class="mono ts">${hms(m.t)}</span><input class="mNote" value="${esc(m.note)}" placeholder="Note…" aria-label="Marker note"></span><button class="iconBtn mDel" aria-label="Delete marker">${glyph("close", 14)}</button></li>`,
          )
          .join("")}</ol>`
      : `<p class="hint">Press M while listening to mark a moment.</p>`);
  nav.onclick = (e) => {
    const t = e.target as HTMLElement;
    const li = t.closest<HTMLElement>("li[data-t]");
    if (!li) return;
    if (t.closest(".mDel")) {
      markers = markers.filter((m) => m.id !== li.dataset.marker);
      persistMarkers();
      renderChapters();
      drawOverview();
      return;
    }
    if (t.classList.contains("mNote")) return;
    seek(Number(li.dataset.t), true);
  };
  nav.oninput = (e) => {
    const inp = e.target as HTMLInputElement;
    const m = markers.find((x) => x.id === inp.closest<HTMLElement>("li")?.dataset.marker);
    if (m) {
      m.note = inp.value;
      persistMarkers();
    }
  };
}
let markerTimer: number | undefined;
function persistMarkers() {
  clearTimeout(markerTimer);
  const path = rec!.path,
    list = markers;
  markerTimer = window.setTimeout(() => api.saveMarkers(path, list).catch(() => o.toast("Markers not saved")), 400);
}

// ---------- virtualized transcript ----------
let chunkObs: IntersectionObserver | null = null;
function renderTranscript() {
  const box = $("#transcript");
  chunkObs?.disconnect();
  if (!words.length) return;
  const n = Math.ceil(paras.length / CHUNK);
  const html: string[] = [];
  for (let c = 0; c < n; c++) {
    const ps = paras.slice(c * CHUNK, (c + 1) * CHUNK);
    const wc = ps.reduce((a, p) => a + p.i1 - p.i0 + 1, 0);
    const est = ps.length * 46 + wc * 5.6; // estimated height until rendered
    html.push(`<div class="chunk" data-c="${c}" style="min-height:${Math.round(est)}px"></div>`);
  }
  box.innerHTML = html.join("");
  chunkObs = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const el = e.target as HTMLElement;
        if (e.isIntersecting && !el.dataset.on) fillChunk(el);
        else if (!e.isIntersecting && el.dataset.on && !el.contains(document.getSelection()?.anchorNode || null)) {
          el.style.minHeight = `${el.offsetHeight}px`;
          el.innerHTML = "";
          delete el.dataset.on;
        }
      }
    },
    { root: box, rootMargin: "1200px 0px" },
  );
  box.querySelectorAll(".chunk").forEach((c) => chunkObs!.observe(c));
  box.addEventListener("scroll", onScroll, { passive: true });
  box.addEventListener("click", onWordClick);
  box.addEventListener("dblclick", (e) => {
    const w = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
    if (w) {
      e.preventDefault();
      seek(words[+w.dataset.i!][1], true);
      audio.play();
    }
  });
  document.addEventListener("selectionchange", onSelection);
  // Source drag: select words, then grab inside the selection and pull it into the script
  box.addEventListener("pointerdown", onGrabSelection);
  box.addEventListener("dragstart", (e) => e.preventDefault());
}

function fillChunk(el: HTMLElement) {
  const c = Number(el.dataset.c);
  const ps = paras.slice(c * CHUNK, (c + 1) * CHUNK);
  const out: string[] = [];
  for (const p of ps) {
    const si = p.speaker ? speakers.indexOf(p.speaker) : -1;
    out.push(
      `<div class="para" data-p="${p.i0}"><div class="paraHead label">${p.speaker ? `<b class="spk" style="color:${speakerColor(p.speaker)}">${esc(speakerLabel(p.speaker))}</b> · ` : ""}${hms(words[p.i0][1])}</div><p>`,
    );
    for (let i = p.i0; i <= p.i1; i++) out.push(`<span data-i="${i}">${esc(words[i][0])}</span> `);
    out.push(`</p></div>`);
  }
  el.innerHTML = out.join("");
  el.dataset.on = "1";
  el.style.minHeight = "";
  decorate(el);
}

/** Apply current, hits, markers and used classes inside a rendered chunk. */
function decorate(root: ParentNode) {
  if (current >= 0) root.querySelector(`[data-i="${current}"]`)?.classList.add("now");
  for (const h of hits) for (let k = 0; k < hitLen; k++) root.querySelector(`[data-i="${h + k}"]`)?.classList.add("hit");
  if (hitAt >= 0) for (let k = 0; k < hitLen; k++) root.querySelector(`[data-i="${hits[hitAt] + k}"]`)?.classList.add("hitCur");
  for (const [s, e] of usedRanges) {
    const a = wordAt(s + 0.01),
      b = wordAt(e - 0.01);
    for (let i = Math.max(0, a); i <= b; i++) root.querySelector(`[data-i="${i}"]`)?.classList.add("used");
  }
}
function markUsed() {
  document.querySelectorAll("#transcript .used").forEach((x) => x.classList.remove("used"));
  document.querySelectorAll<HTMLElement>("#transcript .chunk[data-on]").forEach(decorate);
}

function wordAt(t: number) {
  let lo = 0,
    hi = starts.length - 1,
    r = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (starts[m] <= t) (r = m), (lo = m + 1);
    else hi = m - 1;
  }
  return r;
}

function chunkOfWord(i: number) {
  let lo = 0,
    hi = paras.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (paras[m].i0 <= i) lo = m;
    else hi = m - 1;
  }
  return Math.floor(lo / CHUNK);
}

function scrollToWord(i: number, smooth = true) {
  const box = $("#transcript");
  const place = () => {
    const chunk = box.querySelector<HTMLElement>(`.chunk[data-c="${chunkOfWord(i)}"]`);
    if (!chunk) return 0;
    if (!chunk.dataset.on) fillChunk(chunk);
    const target = chunk.querySelector<HTMLElement>(`[data-i="${i}"]`) || chunk;
    return target.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight * 0.3;
  };
  autoScrolling = true;
  const d = place();
  // far jumps are instant; chunks rendering on the way change heights, so re-aim a few times
  if (smooth && Math.abs(d) < box.clientHeight * 1.5) box.scrollBy({ top: d, behavior: "smooth" });
  else {
    box.scrollTop += d;
    let n = 0;
    const fix = () => {
      const off = place();
      if (Math.abs(off) > 4 && n++ < 6) {
        box.scrollTop += off;
        requestAnimationFrame(fix);
      }
    };
    requestAnimationFrame(fix);
  }
  clearTimeout(scrollTimer);
  scrollTimer = window.setTimeout(() => (autoScrolling = false), 700);
}
let scrollTimer: number | undefined;

let autoScrolling = false;
function onScroll() {
  if (!autoScrolling && !audio.paused) {
    follow = false;
    $("#followBtn").hidden = false;
  }
  drawOverview();
}

// ---------- selection → clip ----------
let sel: { i0: number; i1: number } | null = null;
function onSelection() {
  const s = document.getSelection();
  const box = document.getElementById("transcript");
  sel = null;
  if (box && s && !s.isCollapsed && s.rangeCount && s.getRangeAt(0).intersectsNode(box)) {
    const r = s.getRangeAt(0);
    let a = -1,
      b = -1;
    if (box.contains(r.startContainer) && box.contains(r.endContainer)) {
      a = wordFromNode(r.startContainer, r.startOffset, true);
      b = wordFromNode(r.endContainer, r.endOffset, false);
    }
    // drags that start or end outside the words (margin, paragraph head, past the panel):
    // take the first and last word the range touches
    if (a < 0 || b < a) {
      a = b = -1;
      for (const w of box.querySelectorAll<HTMLElement>(".chunk[data-on] [data-i]")) {
        if (!r.intersectsNode(w)) continue;
        const i = Number(w.dataset.i);
        if (a < 0) a = i;
        b = i;
      }
    }
    if (a >= 0 && b >= a) sel = { i0: a, i1: b };
  }
  const info = document.getElementById("selInfo");
  const btn = document.getElementById("insertBtn") as HTMLButtonElement | null;
  if (info) info.textContent = sel ? `${sel.i1 - sel.i0 + 1} words · ${hms(words[sel.i0][1])} – ${hms(words[sel.i1][2])}` : "";
  if (btn) btn.disabled = !sel || !o.hasScript();
  drawOverview();
}
function wordFromNode(node: Node, offset: number, start: boolean): number {
  let el: HTMLElement | null = node.nodeType === 1 ? (node as HTMLElement) : node.parentElement;
  if (el && node.nodeType === 1 && (node as HTMLElement).childNodes[offset]) {
    const child = (node as HTMLElement).childNodes[start ? offset : Math.max(0, offset - 1)];
    el = child.nodeType === 1 ? (child as HTMLElement) : child.parentElement;
  }
  const span = el?.closest<HTMLElement>("[data-i]");
  if (span) {
    // a range ending at offset 0 of a word does not include it
    if (!start && node.nodeType === 3 && offset === 0) return Number(span.dataset.i) - 1;
    return Number(span.dataset.i);
  }
  // in whitespace between spans: nearest word in the right direction
  const p = el?.closest(".para");
  if (!p) return -1;
  const spans = [...p.querySelectorAll<HTMLElement>("[data-i]")];
  const tgt = node.nodeType === 3 ? (node as Text) : null;
  for (const sp of start ? spans : spans.reverse()) {
    if (!tgt) break;
    const pos = sp.compareDocumentPosition(tgt);
    if (start && pos & Node.DOCUMENT_POSITION_PRECEDING) return Number(sp.dataset.i);
    if (!start && pos & Node.DOCUMENT_POSITION_FOLLOWING) return Number(sp.dataset.i);
  }
  return -1;
}

export function selectionClip(): ClipAttrs | null {
  if (!sel || !rec) return null;
  const ws = words.slice(sel.i0, sel.i1 + 1);
  const spk = ws[0][3];
  return {
    source: rec.path,
    name: rec.name,
    start: Math.max(0, ws[0][1]),
    end: ws[ws.length - 1][2],
    text: ws
      .map((w) => w[0])
      .join(" ")
      .replace(/\s+([,.;:?!])/g, "$1"),
    speaker: spk && ws.every((w) => w[3] === spk) ? spk : null,
    segments: null,
    meta: { id: uid() },
  };
}

function insertSelection() {
  const c = selectionClip();
  if (!c) return;
  if (!o.hasScript()) return o.toast("Open a script first");
  const ed = o.editor();
  ed.chain().focus().insertContent([{ type: "clip", attrs: c }, { type: "text", text: " " }]).run();
  document.getSelection()?.removeAllRanges();
  o.toast(`Inserted ${hms(c.start)} – ${hms(c.end)}`);
}

function onGrabSelection(e: PointerEvent) {
  if (e.button !== 0 || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
  const s = document.getSelection();
  if (!sel || !s || s.isCollapsed || !s.rangeCount) return;
  const range = s.getRangeAt(0);
  const hit = document.caretRangeFromPoint?.(e.clientX, e.clientY);
  if (!hit || !range.isPointInRange(hit.startContainer, hit.startOffset)) return;
  const c = selectionClip();
  if (!c) return;
  e.preventDefault();
  if (!o.hasScript()) return o.toast("Open a script first");
  audio.pause();
  beginClipDrag(o.editor().view, c, e.clientX, e.clientY, () => {
    o.toast(`Inserted ${hms(c.start)} – ${hms(c.end)} · Space plays it`);
  });
}

// ---------- playback ----------
function wirePlayer() {
  $("#playBtn").onclick = () => (audio.paused ? audio.play() : audio.pause());
  $<HTMLSelectElement>("#rate").onchange = (e) => (audio.playbackRate = Number((e.target as HTMLSelectElement).value));
  audio.playbackRate = 1;
  $("#markBtn").onclick = addMarker;
  $("#insertBtn").onclick = insertSelection;
  $("#followBtn").onclick = () => {
    follow = true;
    $("#followBtn").hidden = true;
    if (current >= 0) scrollToWord(current);
  };
  const inp = $<HTMLInputElement>("#recSearch");
  inp.addEventListener("input", () => search(inp.value));
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && hits.length) {
      e.preventDefault();
      hitAt = (hitAt + (e.shiftKey ? -1 : 1) + hits.length) % hits.length;
      showHit();
    }
  });
  const ov = $("#overview");
  ov.addEventListener("pointerdown", (e) => {
    const go = (ev: PointerEvent) => {
      const r = ov.getBoundingClientRect();
      seek(((ev.clientX - r.left) / r.width) * duration, true);
    };
    go(e);
    ov.setPointerCapture(e.pointerId);
    ov.onpointermove = go;
    ov.onpointerup = () => (ov.onpointermove = null);
  });
  ov.addEventListener("mousemove", (e) => {
    const r = ov.getBoundingClientRect();
    ov.title = hms(((e.clientX - r.left) / r.width) * duration);
  });
  new ResizeObserver(() => drawOverview()).observe(ov);
  api
    .peaks(rec!.path)
    .then((p) => {
      peaks = p.peaks;
      if (!duration) duration = p.duration;
      drawOverview();
    })
    .catch(() => {});
  updatePlayer();
}

function onWordClick(e: MouseEvent) {
  const w = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
  if (!w || !document.getSelection()?.isCollapsed) return;
  seek(words[+w.dataset.i!][1], false);
}

function seek(t: number, scroll: boolean) {
  t = Math.max(0, Math.min(duration || t, t));
  audio.currentTime = t;
  setCurrent(wordAt(t + 0.001));
  if (scroll && current >= 0) {
    follow = true;
    $("#followBtn").hidden = true;
    scrollToWord(current);
  }
  updatePlayer();
  drawOverview();
}

function setCurrent(i: number) {
  if (i === current) return;
  document.querySelector("#transcript .now")?.classList.remove("now");
  current = i;
  if (i >= 0) document.querySelector(`#transcript [data-i="${i}"]`)?.classList.add("now");
}

let raf = 0;
function tick() {
  cancelAnimationFrame(raf);
  const step = () => {
    const i = wordAt(audio.currentTime + 0.001);
    if (i !== current) {
      setCurrent(i);
      if (follow && i >= 0) {
        const el = document.querySelector<HTMLElement>(`#transcript [data-i="${i}"]`);
        const box = document.getElementById("transcript")!;
        const r = el?.getBoundingClientRect(),
          b = box.getBoundingClientRect();
        if (!el || r!.top < b.top + 40 || r!.bottom > b.bottom - 60) scrollToWord(i);
      }
    }
    updatePlayer();
    drawOverview();
    if (!audio.paused) raf = requestAnimationFrame(step);
  };
  step();
}

let lastNow = "";
function updatePlayer() {
  const b = document.getElementById("playBtn");
  if (!b) return;
  b.classList.toggle("playing", !audio.paused);
  const now = hms(audio.currentTime);
  if (now !== lastNow) (document.getElementById("tNow")!.textContent = now), (lastNow = now);
}

function addMarker() {
  if (!rec) return;
  markers.push({ id: uid(), t: Math.round(audio.currentTime * 10) / 10, note: "" });
  persistMarkers();
  renderChapters();
  drawOverview();
  const li = document.querySelector<HTMLElement>(`#chapters [data-marker="${markers.at(-1)!.id}"] input`);
  li?.focus({ preventScroll: false });
}

// ---------- search ----------
function search(q: string) {
  const toks = q
    .toLowerCase()
    .split(/\s+/)
    .map(norm)
    .filter(Boolean);
  document.querySelectorAll("#transcript .hit, #transcript .hitCur").forEach((x) => x.classList.remove("hit", "hitCur"));
  hits = [];
  hitAt = -1;
  hitLen = toks.length;
  if (toks.length && (toks.length > 1 || toks[0].length > 1)) {
    const n = words.map((w) => norm(w[0]));
    for (let i = 0; i + toks.length <= n.length; i++) {
      let ok = true;
      for (let k = 0; k < toks.length; k++) {
        const last = k === toks.length - 1;
        if (!(last ? n[i + k].startsWith(toks[k]) : n[i + k] === toks[k])) {
          ok = false;
          break;
        }
      }
      if (ok) hits.push(i);
    }
  }
  $("#hitCount").textContent = toks.length ? `${hits.length ? "" : "0"}${hits.length ? `${hits.length}` : ""}` : "";
  document.querySelectorAll<HTMLElement>("#transcript .chunk[data-on]").forEach(decorate);
  if (hits.length) {
    hitAt = hits.findIndex((h) => words[h][1] >= audio.currentTime);
    if (hitAt < 0) hitAt = 0;
    showHit();
  }
  drawOverview();
}
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
function showHit() {
  document.querySelectorAll("#transcript .hitCur").forEach((x) => x.classList.remove("hitCur"));
  $("#hitCount").textContent = `${hitAt + 1}/${hits.length}`;
  scrollToWord(hits[hitAt]);
  setTimeout(() => {
    for (let k = 0; k < hitLen; k++) document.querySelector(`#transcript [data-i="${hits[hitAt] + k}"]`)?.classList.add("hitCur");
  }, 30);
  audio.currentTime = words[hits[hitAt]][1];
  setCurrent(hits[hitAt]);
  drawOverview();
}

// ---------- overview canvas ----------
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name);

/** The waveform as one calm filled shape: the loudest peak per 2 px, joined by soft curves. */
function envelope(values: number[], width: number, mid: number, height: number): Path2D {
  const n = Math.max(2, Math.min(values.length, Math.round(width / 2)));
  const step = width / (n - 1);
  const half = Array.from({ length: n }, (_, i) => {
    const from = Math.floor((i * values.length) / n);
    const to = Math.max(from + 1, Math.floor(((i + 1) * values.length) / n));
    return Math.max(0.5, (Math.max(...values.slice(from, to)) * height) / 2);
  });
  const p = new Path2D();
  p.moveTo(0, mid - half[0]);
  for (let i = 1; i < n; i++) p.quadraticCurveTo((i - 1) * step, mid - half[i - 1], (i - 0.5) * step, mid - (half[i - 1] + half[i]) / 2);
  p.lineTo(width, mid - half[n - 1]);
  p.lineTo(width, mid + half[n - 1]);
  for (let i = n - 1; i > 0; i--) p.quadraticCurveTo(i * step, mid + half[i], (i - 0.5) * step, mid + (half[i - 1] + half[i]) / 2);
  p.lineTo(0, mid + half[0]);
  p.closePath();
  return p;
}
function drawOverview() {
  const cv = document.getElementById("ovCanvas") as HTMLCanvasElement | null;
  if (!cv || !duration) return;
  const dpr = devicePixelRatio || 1;
  const W = cv.clientWidth,
    H = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
  }
  const g = cv.getContext("2d")!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const x = (t: number) => (t / duration) * W;
  const band = 5,
    top = 6,
    wh = H - top - band - 8;
  // speaker band
  if (speakers.length > 1)
    for (const p of paras) {
      g.fillStyle = speakerColor(p.speaker)!;
      g.globalAlpha = 0.7;
      g.fillRect(x(words[p.i0][1]), H - band, Math.max(1, x(words[p.i1][2]) - x(words[p.i0][1])), band);
    }
  g.globalAlpha = 1;
  // used passages
  g.fillStyle = css("--accent-soft");
  for (const [s, e] of usedRanges) g.fillRect(x(s), 0, Math.max(2, x(e) - x(s)), H - band - 2);
  // visible transcript window
  const box = document.getElementById("transcript");
  if (box && words.length) {
    const vis = visibleRange(box);
    if (vis) {
      g.fillStyle = "rgba(20,20,19,0.06)";
      g.fillRect(x(vis[0]), 0, Math.max(3, x(vis[1]) - x(vis[0])), H - band - 2);
    }
  }
  // live text selection: a band in the accent colour, the waveform inside it too
  let s0 = -1,
    s1 = -1;
  if (sel && words[sel.i0] && words[sel.i1]) {
    s0 = x(words[sel.i0][1]);
    s1 = Math.max(s0 + 3, x(words[sel.i1][2]));
    g.fillStyle = css("--accent-mid");
    g.fillRect(s0, 0, s1 - s0, H - band - 2);
    g.fillStyle = css("--accent");
    g.fillRect(s0, 0, 1.5, H - band - 2);
    g.fillRect(s1 - 1.5, 0, 1.5, H - band - 2);
  }
  // waveform
  const mid = top + wh / 2;
  g.fillStyle = css("--wave");
  if (peaks.length) {
    const shape = envelope(peaks, W, mid, wh);
    g.fill(shape);
    if (s0 >= 0) {
      g.save();
      g.beginPath();
      g.rect(s0, 0, s1 - s0, H);
      g.clip();
      g.fillStyle = css("--accent");
      g.fill(shape);
      g.restore();
    }
  } else {
    g.fillRect(0, mid, W, 1);
  }
  // search hits
  g.fillStyle = "#c99118";
  for (const h of hits) g.fillRect(x(words[h][1]) - 0.75, 0, 1.5, 8);
  // markers
  g.fillStyle = css("--accent");
  for (const m of markers) {
    const mx = x(m.t);
    g.beginPath();
    g.moveTo(mx - 4, 0);
    g.lineTo(mx + 4, 0);
    g.lineTo(mx, 6);
    g.fill();
    g.fillRect(mx - 0.5, 0, 1, H - band - 2);
  }
  // playhead
  g.fillStyle = css("--accent");
  g.fillRect(x(audio.currentTime) - 0.75, 0, 1.5, H);
}

function visibleRange(box: HTMLElement): [number, number] | null {
  const b = box.getBoundingClientRect();
  const spans = box.querySelectorAll<HTMLElement>(".chunk[data-on] [data-i]");
  if (!spans.length) return null;
  let first = -1,
    last = -1;
  // sample: find first/last span inside viewport by walking rendered chunks
  for (const c of box.querySelectorAll<HTMLElement>(".chunk[data-on]")) {
    const r = c.getBoundingClientRect();
    if (r.bottom < b.top || r.top > b.bottom) continue;
    for (const p of c.querySelectorAll<HTMLElement>(".para")) {
      const pr = p.getBoundingClientRect();
      if (pr.bottom < b.top || pr.top > b.bottom) continue;
      const i0 = Number(p.dataset.p);
      if (first < 0) first = i0;
      const ws = p.querySelectorAll<HTMLElement>("[data-i]");
      last = Number(ws[ws.length - 1]?.dataset.i ?? i0);
    }
  }
  return first >= 0 ? [words[first][1], words[last][2]] : null;
}

// ---------- keys ----------
function keys(e: KeyboardEvent) {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && (e.key === "j" || e.key === "J")) {
    e.preventDefault();
    return e.shiftKey ? toggleFull() : toggleSources();
  }
  if (!view.open || !rec) return;
  const t = e.target as HTMLElement;
  const inSources = !!t.closest?.("#sources") || t === document.body;
  const typing = t.matches?.("input, textarea, [contenteditable='true'], .ProseMirror");
  if (e.key === "Escape" && view.full && !typing) return toggleFull(false);
  if (mod && e.key === "Enter" && sel) {
    e.preventDefault();
    return insertSelection();
  }
  if (typing || !inSources || mod) return;
  if (e.key === " ") {
    e.preventDefault();
    audio.paused ? audio.play() : audio.pause();
  } else if (e.key === "k" || e.key === "K") audio.pause();
  else if (e.key === "l" || e.key === "L") audio.paused ? audio.play() : seek(audio.currentTime + 5, false);
  else if (e.key === "j" || e.key === "J") seek(audio.currentTime - 5, false);
  else if (e.key === "m" || e.key === "M") {
    e.preventDefault();
    addMarker();
  }
  else if (e.key === "ArrowRight" && e.altKey) seek(audio.currentTime + 30, true);
  else if (e.key === "ArrowLeft" && e.altKey) seek(audio.currentTime - 30, true);
}
