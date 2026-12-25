// The folder browser: folders, recordings and pinned projects as a list.
import { api, detect, type Listing } from "../api";
import { icon } from "../icons";
import { dragIntoScript } from "../script/clip/drag";
import type { ClipAttrs } from "../script/clip/model";
import { lookInRecordings } from "../script/roles/look";
import { active, editor } from "../script/session";
import { toast } from "../ui";
import { $, baseName, esc, hms, message, pad, uid, withoutExtension } from "../util";
import { audio, go, saveView, setOpen, view } from "./context";
import { showCrumbs } from "./crumbs";
import { linkForm, wireLinks } from "./links";
import { leaveQueue, watchQueue } from "./queue";
import { speedSwitch, wireSpeed } from "./speed";

type FileEntry = Listing["files"][number];

export async function openFolder(path: string | null) {
  Object.assign(view(), { folder: path, recording: null });
  setOpen(null);
  leaveQueue();
  audio.pause();
  saveView();
  const body = $("#srcBody");
  body.innerHTML = `<div class="srcLoading label">Loading…</div>`;
  try {
    const listing = await api.list(path || undefined);
    if (view().folder !== path || view().recording) return; // the user went on meanwhile
    showCrumbs(listing.path);
    body.innerHTML = `${head(listing)}${projects(listing)}${table(listing)}`;
    wire(body, listing);
    lookInRecordings(true); // other recordings, or a new transcript
  } catch (e) {
    body.innerHTML = `<div class="srcEmpty"><p>${esc(message(e))}</p><button class="pill small" id="backBtn">Back to start</button></div>`;
    $("#backBtn").onclick = () => openFolder(null);
  }
}

// ---------- html ----------
const isProject = (path: string) => !!view().projects?.includes(path);
const homeShort = (path: string) => path.replace(/^\/(Users|home)\/[^/]+/, "~");

function head({ path, files, dirs }: Listing) {
  const total = files.reduce((sum, f) => sum + (f.duration || 0), 0);
  const facts = [`${pad(files.length)}&nbsp; Recordings`, total && hms(total), dirs.length && `${pad(dirs.length)} Folders`];
  return `<div class="listHead">
    <h2>${esc(path ? baseName(path) : "Recordings")}</h2>
    <div class="label">${facts.filter(Boolean).join(" &nbsp;·&nbsp; ")}</div>
    ${path ? actions(isProject(path)) : ""}
  </div>`;
}

const actions = (pinned: boolean) => `<div class="folderActions">
    <button class="pill small${pinned ? " on" : ""}" id="pinBtn" title="Keep this folder at the top of Recordings">${pinned ? "★ Project" : "☆ Make project"}</button>
    <button class="pill small dark" id="queueBtn" title="Transcribe every recording in this folder and its subfolders, one after another">Transcribe folder</button>
    ${speedSwitch()}
    <button class="pill small" id="linkBtn" title="Download a public recording into this folder">Import from link</button>
    <span class="label queueInfo" id="queueInfo"></span>
  </div>${linkForm()}`;

/** Only at the start: pinned projects and the button for more recordings. */
function projects({ path }: Listing) {
  if (path) return "";
  const pinned = view().projects || [];
  const rows = pinned.map(
    (p) =>
      `<button class="projRow" data-proj="${esc(p)}">${icon("folder", 16)}<span>${esc(baseName(p))}</span><span class="label">${esc(homeShort(p))}</span></button>`,
  );
  return `${pinned.length ? `<div class="projList"><div class="label">Projects</div>${rows.join("")}</div>` : ""}
    <div class="folderActions rootActions"><button class="pill small" id="openBtn">Open folder or files…</button></div>`;
}

function table({ path, parent, dirs, files }: Listing) {
  const up = path && parent !== null ? `<tr data-dir="${esc(parent)}" class="up"><td colspan="4">↑ &nbsp;Up one level</td></tr>` : "";
  const folderRows = dirs.map(
    (d) =>
      `<tr data-dir="${esc(d.path)}" data-name="${esc(d.name.toLowerCase())}"><td class="nm">${icon("folder", 14)}${esc(path ? d.name : homeShort(d.name))}</td><td></td><td></td><td></td></tr>`,
  );
  return `<label class="search listSearch">${icon("search", 16)}<input id="srcFilter" type="search" placeholder="Filter…" aria-label="Filter recordings"></label>
    <table class="list">
      <thead><tr><th>Name</th><th class="num">Duration</th><th>Transcript</th><th class="num">Modified</th></tr></thead>
      <tbody>${up}${folderRows.join("")}${files.map((f) => fileRow(f, !path)).join("")}</tbody>
    </table>
    ${dirs.length || files.length ? "" : `<p class="hint">No folders or recordings here.</p>`}`;
}

/** `picked`: a single file on the list at the start, which can be taken off it again. */
function fileRow(f: FileEntry, picked: boolean) {
  const unlist = `<button class="iconBtn unlist" title="Take off this list. The file stays." aria-label="Take ${esc(f.name)} off this list">${icon("close", 14)}</button>`;
  const modified = new Date(f.modified * 1000).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
  return `<tr data-file="${esc(f.path)}" data-name="${esc(f.name.toLowerCase())}">
    <td class="nm">${icon("wave", 14)}${esc(f.name)}${picked ? unlist : ""}</td>
    <td class="num mono">${f.duration ? hms(f.duration) : "–"}</td>
    <td class="state">${f.transcript ? `<span class="tag">Ready</span>` : `<span class="tag muted">None</span>`}</td>
    <td class="num mono">${modified}</td></tr>`;
}

// ---------- behaviour ----------
function wire(body: HTMLElement, { path, files, import: running }: Listing) {
  body.querySelectorAll<HTMLElement>(".projRow").forEach((b) => (b.onclick = () => openFolder(b.dataset.proj!)));
  const rows = $("tbody", body);
  const rowAt = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>("tr")?.dataset ?? {};
  rows.addEventListener("click", (e) => {
    const { dir, file } = rowAt(e);
    if (file && (e.target as HTMLElement).closest(".unlist")) unlist(file);
    else if (dir !== undefined) openFolder(dir || null);
    else if (file) go.recording(file);
  });
  rows.addEventListener("dragstart", (e) => e.preventDefault());
  rows.addEventListener("pointerdown", (e) => {
    const file = files.find((f) => f.path === rowAt(e).file);
    if (file && e.button === 0 && !e.shiftKey && !e.metaKey && !e.ctrlKey) dragFile(e, file);
  });
  $("#srcFilter").addEventListener("input", (e) => {
    const query = (e.target as HTMLInputElement).value.toLowerCase();
    body.querySelectorAll<HTMLElement>("tr[data-name]").forEach((tr) => (tr.hidden = !tr.dataset.name!.includes(query)));
  });
  if (path) {
    $("#pinBtn").onclick = () => togglePin(path);
    watchQueue(path);
    wireSpeed();
    wireLinks(path, running);
  } else $("#openBtn").onclick = pickRecordings;
}

function togglePin(path: string) {
  const others = (view().projects || []).filter((p) => p !== path);
  view().projects = isProject(path) ? others : [path, ...others];
  saveView();
  openFolder(path);
}

async function unlist(file: string) {
  try {
    await api.unlist(file);
    openFolder(null);
  } catch (e) {
    toast(message(e));
  }
}

/** Choose folders or audio files in the Mac's own dialog. Folders become projects, files stay on the list at the start. */
export async function pickRecordings() {
  try {
    const { folders, files } = await api.pickRecordings();
    const chosen = [...folders, ...files];
    if (!chosen.length) return;
    await detect(); // the service allows these folders from now on
    view().projects = [...folders.filter((f) => !isProject(f)), ...(view().projects || [])];
    if (chosen.length > 1) openFolder(null);
    else if (files.length) go.recording(files[0]);
    else openFolder(folders[0]);
  } catch (e) {
    // No Mac dialog (old service, missing permission): choose the folder in the panel instead
    openFolder(view().folder);
    toast(`The Mac dialog did not open (${message(e)}). Browse to the folder here and click “☆ Make project”.`);
  }
}

/** Pull a whole file (a sound, a music bed, a short clip) into the script as a pill. */
function dragFile(start: PointerEvent, file: FileEntry) {
  start.preventDefault(); // no text selection while pulling a row
  const gesture = new AbortController();
  const { signal } = gesture;
  const length = file.duration
    ? Promise.resolve(file.duration)
    : api.recording(file.path).then(
        (r) => r.duration,
        () => null,
      );
  let pulling = false;
  const onMove = async (e: PointerEvent) => {
    if (pulling || Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < 6) return;
    pulling = true;
    const end = await length;
    if (signal.aborted) return; // released before the length was known
    gesture.abort();
    if (!active()) return toast("Open a script first");
    if (!end) return toast("Could not read the length of this file");
    const title = withoutExtension(file.name);
    const clip: ClipAttrs = {
      source: file.path,
      name: file.name,
      start: 0,
      end,
      text: `♪ ${title}`,
      speaker: null,
      segments: null,
      meta: { id: uid() },
    };
    audio.pause();
    dragIntoScript(editor.view, clip, e, () => toast(`Inserted ${title} · drag the pill edges to trim`));
  };
  document.addEventListener("pointermove", onMove, { signal });
  document.addEventListener("pointerup", () => gesture.abort(), { signal });
}
