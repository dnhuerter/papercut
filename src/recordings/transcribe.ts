// Shown instead of the transcript while a recording has none: start Whisper and wait for it.
import { api, health, type Recording } from "../api";
import { toast } from "../ui";
import { $, esc, hms, message } from "../util";
import { open } from "./context";
import { speedSwitch, wireSpeed } from "./speed";

const POLL = 4000;

export function showTranscription(file: Recording, onDone: () => void) {
  if (file.job) watch(file, file.job, onDone);
  else offer(file, onDone);
}

/** Only while this recording is still on screen. */
function show(file: Recording, html: string) {
  if (open?.file !== file) return;
  $("#transcript").innerHTML = `<div class="srcEmpty">${html}</div>`;
}

function offer(file: Recording, onDone: () => void, error?: string) {
  const failed = error ? `<p class="errorText">Transcription stopped: ${esc(error)}</p>` : "";
  if (!health?.whisper) {
    const help = `No local Whisper found. Put a Whisper JSON next to the recording (same name), or set "whisperPython" in data/config.json.`;
    return show(file, `<h3>No transcript yet</h3>${failed}<p>${help}</p>`);
  }
  show(
    file,
    `<h3>No transcript yet</h3>${failed}
      <p>Transcribe this recording on this Mac. It runs in the background; you can keep working.</p>
      <div class="folderActions"><button class="pill small dark" id="transcribeBtn">${error ? "Try again" : "Transcribe"}</button>${speedSwitch()}</div>`,
  );
  wireSpeed();
  document.getElementById("transcribeBtn")?.addEventListener("click", async () => {
    try {
      const { job } = await api.transcribe(file.path);
      watch(file, { id: job, started: Date.now() / 1000 }, onDone);
    } catch (e) {
      offer(file, onDone, message(e));
    }
  });
}

async function watch(file: Recording, job: { id: string; started: number }, onDone: () => void) {
  try {
    const { state, error } = await api.job(job.id);
    if (open?.file !== file) return; // the service goes on without us
    if (state === "running") {
      const minutes = Math.floor((Date.now() / 1000 - job.started) / 60);
      const audioLength = open.duration ? ` of ${hms(open.duration)} audio` : "";
      show(
        file,
        `<h3>Transcribing…</h3><p>Running for ${minutes < 1 ? "less than a minute" : `${minutes} min`}${audioLength}. Long recordings can take a while; this window can stay closed meanwhile.</p><div class="spinner"></div>`,
      );
      setTimeout(watch, POLL, file, job, onDone);
    } else if (state === "done") {
      toast("Transcript ready");
      onDone();
    } else offer(file, onDone, error || "unknown error");
  } catch {
    show(file, `<h3>Service not reachable</h3><p>Is the ScriptToPod window still open?</p>`);
  }
}
