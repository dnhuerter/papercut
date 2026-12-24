// Transcribing a whole folder: the button, the progress line and the state of every row.
import { api, type QueueStatus } from "../api";
import { toast } from "../ui";
import { $, esc, message } from "../util";
import { go, view } from "./context";

const POLL = 5000;
const RETRY = 8000; // while the service restarts

let timer = 0;
let done = 0; // transcribed files when the list was drawn
let watching = new AbortController();

/** Ends the request that is still counting. A browser keeps few open at a time, and the next view needs one. */
export function leaveQueue() {
  clearTimeout(timer);
  watching.abort();
}

export function watchQueue(folder: string) {
  const button = $("#queueBtn");
  leaveQueue();
  watching = new AbortController();
  button.onclick = async () => {
    try {
      const status = await api.queueAdd(folder, isBusy(button) ? "cancel" : "add");
      if (status.added === 0 && !status.queued && !status.current) toast("Every recording here already has a transcript");
      show(folder, status);
    } catch (e) {
      toast(message(e));
    }
  };
  done = -1;
  poll(folder);
}

const isBusy = (button: HTMLElement) => button.dataset.busy === "true";
const onScreen = (folder: string) => view().folder === folder && !view().recording && !!document.getElementById("queueInfo");

async function poll(folder: string) {
  if (!onScreen(folder)) return;
  const { signal } = watching;
  try {
    const status = await api.queue(folder, signal);
    if (!onScreen(folder)) return;
    // a file finished: draw the list again so it shows Ready
    if (done >= 0 && status.done !== done) return go.folder(folder);
    done = status.done;
    show(folder, status);
  } catch {
    if (signal.aborted) return;
    timer = window.setTimeout(poll, RETRY, folder);
  }
}

function show(folder: string, status: QueueStatus) {
  if (!onScreen(folder)) return;
  const busy = status.queued > 0 || !!status.current;
  const button = $("#queueBtn");
  button.dataset.busy = String(busy);
  button.textContent = busy ? "Stop" : "Transcribe folder";
  button.classList.toggle("dark", !busy);
  $("#queueInfo").textContent = summary(status);
  document.querySelectorAll<HTMLElement>("#srcBody tr[data-file]").forEach((row) => showRow(row, status));
  clearTimeout(timer);
  if (busy) timer = window.setTimeout(poll, POLL, folder);
}

function summary({ done, total, current, queued, busyElsewhere, errors }: QueueStatus) {
  const failed = Object.keys(errors).length;
  const minutes = current && Math.max(1, Math.round((Date.now() / 1000 - current.started) / 60));
  return [
    `${done} of ${total} transcribed`,
    current && `now: ${current.name} (${minutes} min)`,
    queued && `${queued} waiting`,
    busyElsewhere && "another folder is transcribing first",
    failed && `${failed} failed`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function showRow(row: HTMLElement, { current, queuedPaths, errors }: QueueStatus) {
  const path = row.dataset.file!;
  const cell = $(".state", row);
  if (cell.textContent === "Ready") return;
  if (current?.path === path) cell.innerHTML = `<span class="tag q run">Transcribing…</span>`;
  else if (queuedPaths.includes(path)) cell.innerHTML = `<span class="tag q">Waiting</span>`;
  else if (errors[path]) cell.innerHTML = `<span class="tag q err" title="${esc(errors[path])}">Failed</span>`;
  else cell.innerHTML = `<span class="tag muted">None</span>`;
}
