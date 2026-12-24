// Import from a link: the field below the folder's buttons, its progress, and the new recording.
import { api, type Listing } from "../api";
import { icon } from "../icons";
import { toast } from "../ui";
import { $, message } from "../util";
import { go, view } from "./context";

const POLL = 700;

const watched = new Set<string>(); // running imports, so that coming back to a folder doesn't watch twice

export const linkForm = () => `<form class="linkForm" id="linkForm" hidden>
    <label class="search">${icon("download", 16)}<input id="linkInput" inputmode="url" autocomplete="off" spellcheck="false" placeholder="Paste a public link…" aria-label="Link to a recording"></label>
    <button class="pill small" id="linkStart">Import</button>
    <span class="label linkStatus" id="linkStatus" role="status"></span>
  </form>`;

export function wireLinks(folder: string, running: Listing["import"]) {
  const form = $<HTMLFormElement>("#linkForm");
  const input = $<HTMLInputElement>("#linkInput");
  $("#linkBtn").onclick = () => {
    form.hidden = !form.hidden;
    if (!form.hidden) input.focus();
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    start(folder, input.value);
  };
  if (!running) return;
  showProgress(folder, running.step);
  watch(folder, running.id);
}

async function start(folder: string, link: string) {
  showProgress(folder, "Connecting");
  try {
    const { job } = await api.importLink(folder, link);
    watch(folder, job);
  } catch (e) {
    showError(folder, message(e));
  }
}

async function watch(folder: string, job: string) {
  if (watched.has(job)) return;
  watched.add(job);
  try {
    finish(folder, await result(folder, job));
  } catch (e) {
    showError(folder, message(e));
  } finally {
    watched.delete(job);
  }
}

/** Asks until the import is done, also while another folder is on screen. */
async function result(folder: string, job: string) {
  for (;;) {
    const { state, step, error, result } = await api.job(job);
    if (state === "done") return result as { name: string; transcribing: boolean };
    if (state !== "running") throw new Error(error || "The import was interrupted");
    showProgress(folder, step);
    await new Promise((resolve) => setTimeout(resolve, POLL));
  }
}

function finish(folder: string, { name, transcribing }: { name: string; transcribing: boolean }) {
  if (onScreen(folder)) go.folder(folder);
  toast(`Imported ${name}${transcribing ? " · its transcript comes next" : ""}`);
}

// ---------- the form ----------
const onScreen = (folder: string) => view().folder === folder && !view().recording && !!document.getElementById("linkForm");

function showProgress(folder: string, step = "") {
  if (onScreen(folder)) setForm(step, true);
}

function showError(folder: string, error: string) {
  if (onScreen(folder)) setForm(error, false);
  else toast(`Import failed: ${error}`);
}

function setForm(status: string, busy: boolean) {
  $("#linkForm").hidden = false;
  $<HTMLInputElement>("#linkInput").disabled = busy;
  $<HTMLButtonElement>("#linkStart").disabled = busy;
  $("#linkStatus").textContent = status;
  $("#linkStatus").classList.toggle("errorText", !busy);
}
