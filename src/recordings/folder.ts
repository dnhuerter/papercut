// The folder browser: what is on top of a folder, and what a click does. The list itself is in list.ts.
import { api, detect, type Listing } from "../api";
import { icon } from "../icons";
import { renameInline } from "../rename";
import { dragIntoScript } from "../script/clip/drag";
import type { ClipAttrs } from "../script/clip/model";
import { followMovedClips } from "../script/movedClips";
import { lookInRecordings } from "../script/roles/look";
import { active, editor } from "../script/session";
import { toast } from "../ui";
import { $, baseName, esc, hms, message, uid, withoutExtension } from "../util";
import { audio, go, saveView, setOpen, view } from "./context";
import { showCrumbs } from "./crumbs";
import { linkForm, wireLinks } from "./links";
import { listHtml, markOrigin, wireFilter } from "./list";
import { leaveQueue, watchQueue } from "./queue";
import { wireSearch } from "./search";
import { speedSwitch, wireSpeed } from "./speed";

type FileEntry = Listing["files"][number];

export async function openFolder(path: string | null) {
  const from = view().recording ?? view().folder;
  Object.assign(view(), { folder: path, recording: null });
  setOpen(null);
  leaveQueue();
  audio.pause();
  saveView();
  const body = $("#srcBody");
  showCrumbs(null);
  body.innerHTML = `<div class="srcLoading label">Loading…</div>`;
  try {
    const listing = await api.list(path || undefined);
    if (view().folder !== path || view().recording) return; // the user went on meanwhile
    body.innerHTML = `${head(listing)}${listHtml(listing, view().projects || [], view().projectNames)}<div class="tHits" id="tHits"><div id="exactHits"></div><div id="similarHits"></div></div>`;
    showCrumbs(listing.path);
    wire(body, listing);
    if (from !== path) markOrigin(body, from);
    if (path) void followMovedClips(path);
    lookInRecordings(true); // other recordings, or a new transcript
  } catch (e) {
    body.innerHTML = `<div class="srcEmpty"><p>${esc(message(e))}</p><button class="pill small" id="backBtn">Back to start</button></div>`;
    $("#backBtn").onclick = () => openFolder(null);
  }
}

// ---------- html ----------
const isProject = (path: string) => !!view().projects?.includes(path);

const FILTER = `<label class="search listSearch">${icon("search", 16)}<input id="srcFilter" type="search" placeholder="Search files and transcripts…" aria-label="Search files and transcripts"></label>`;

const head = (listing: Listing) => (listing.path ? folderHead(listing.path, listing.files) : startHead());

function startHead() {
  return `<div class="listHead">
    <div class="titleRow"><button class="pill small dark" id="openBtn">Open folder or files…</button></div>
    ${FILTER}
  </div>`;
}

function folderHead(path: string, files: FileEntry[]) {
  const total = files.reduce((sum, f) => sum + (f.duration || 0), 0);
  const pinned = isProject(path);
  return `<div class="listHead">
    <div class="titleRow">
      <h2 title="${esc(path)}">${esc(view().projectNames?.[path] || baseName(path))}</h2>
      <button class="pill small${pinned ? " on" : ""}" id="pinBtn" title="Keep this folder at the top of Recordings">${pinned ? "★ Project" : "☆ Make project"}</button>
    </div>
    <div class="label folderFacts">${total ? `<span>${hms(total)}</span>` : ""}<span id="queueInfo"></span></div>
    <div class="listTools">
      <button class="pill small dark" id="queueBtn" title="Transcribe every recording in this folder and its subfolders, one after another">Transcribe folder</button>
      ${speedSwitch()}
      <button class="pill small" id="linkBtn" title="Download a public recording into this folder">Import from link</button>
    </div>
    ${linkForm()}
    ${FILTER}<div id="folderPath"></div>
  </div>`;
}

// ---------- behaviour ----------
function wire(body: HTMLElement, { path, files, import: running }: Listing) {
  const rows = $(".list", body);
  const rowAt = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>("tr")?.dataset ?? {};
  let opening = 0;
  rows.addEventListener("click", (e) => {
    clearTimeout(opening);
    const label = (e.target as HTMLElement).closest<HTMLElement>(".projectName");
    if (label) {
      if (label.isContentEditable) return;
      const path = rowAt(e).dir!;
      if (e.detail === 2)
        renameInline(label, (name) => {
          view().projectNames = { ...view().projectNames, [path]: name };
          label.closest<HTMLElement>("tr")!.dataset.name = name.toLowerCase();
          saveView();
        });
      else opening = window.setTimeout(() => label.isConnected && openFolder(path), 360);
      return;
    }
    const { dir, file } = rowAt(e);
    if (file && (e.target as HTMLElement).closest(".unlist")) unlist(file);
    else if (dir !== undefined) openFolder(dir);
    else if (file) go.recording(file);
  });
  rows.addEventListener("dragstart", (e) => e.preventDefault());
  rows.addEventListener("pointerdown", (e) => {
    const file = files.find((f) => f.path === rowAt(e).file);
    if (file && e.button === 0 && !e.shiftKey && !e.metaKey && !e.ctrlKey) dragFile(e, file);
  });
  wireFilter(body);
  wireSearch(path || "*");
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
    dragIntoScript(editor.view, [clip], e, () => toast(`Inserted ${title} · drag the pill edges to trim`));
  };
  document.addEventListener("pointermove", onMove, { signal });
  document.addEventListener("pointerup", () => gesture.abort(), { signal });
}
