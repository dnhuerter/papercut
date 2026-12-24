// The speakers of the open recording: their names, recognising them, and correcting one.
import { api, health, type Recording } from "../api";
import { setRecordingWords } from "../audio/recordings";
import { setClipSpeakers } from "../script/clipSpeakers";
import { isNamed, speakerColor, speakerLabel } from "../speakers";
import { toast } from "../ui";
import { $, esc, message } from "../util";
import { renderChapters } from "./chapters";
import { open } from "./context";
import { drawOverview } from "./overview";
import { readTranscript } from "./paragraphs";
import { renderTranscript } from "./transcript";

const POLL = 1500;

/** For every opened recording that has a transcript. */
export function initSpeakers() {
  showSpeakers();
  $("#transcript").addEventListener("click", (e) => {
    const name = (e.target as HTMLElement).closest<HTMLElement>("button.spk");
    if (name) editName(name);
  });
  const { file } = open!;
  if (file.job) watch(file, file.job.id); // still recognising after the transcription
}

/** Number of speakers, the button to recognise them, and the legend on the waveform. */
function showSpeakers() {
  const { speakers } = open!;
  const count = speakers.length ? ` &nbsp;·&nbsp; ${speakers.length} speaker${speakers.length > 1 ? "s" : ""}` : "";
  const possible = speakers.length ? !speakers.every(isNamed) : health?.whisper;
  const button = `<button class="pill small" id="speakersBtn">Recognise ${speakers.length ? "names" : "speakers"}</button>`;
  $("#speakerFacts").innerHTML = `${count}${possible ? button : ""}`;
  document.getElementById("speakersBtn")?.addEventListener("click", recognise);
  const legend = speakers.length > 1 ? speakers : [];
  $("#ovLegend").innerHTML = legend.map((s) => `<span class="spk" style="color:${speakerColor(s)}">${esc(speakerLabel(s))}</span>`).join("");
}

// ---------- recognising ----------
async function recognise() {
  const { file } = open!;
  try {
    const { job } = await api.recogniseSpeakers(file.path);
    watch(file, job);
  } catch (e) {
    toast(message(e));
  }
}

async function watch(file: Recording, job: string) {
  if (open?.file !== file) return; // the service goes on without us
  const button = document.getElementById("speakersBtn") as HTMLButtonElement | null;
  if (button) Object.assign(button, { disabled: true, textContent: "Recognising speakers…" });
  try {
    const { state, error } = await api.job(job);
    if (state === "running") return void setTimeout(watch, POLL, file, job);
    if (state !== "done") throw new Error(error || "Recognising speakers was interrupted");
    await refresh(file);
    if (open?.file === file && !open.speakers.every(isNamed)) toast("Not every name was found. Click a speaker in the transcript to name them.");
  } catch (e) {
    if (open?.file === file) showSpeakers();
    toast(message(e));
  }
}

/** Reads the speakers again, for the panel and for every clip of this recording. */
async function refresh(file: Recording) {
  const { transcript } = await api.recording(file.path);
  if (!transcript) return;
  setRecordingWords(file.path, transcript.words);
  setClipSpeakers(file.path, transcript.words);
  if (open?.file !== file) return;
  file.transcript = transcript;
  Object.assign(open, readTranscript(transcript.words));
  const box = $("#transcript");
  const { scrollTop } = box;
  renderTranscript();
  box.scrollTop = scrollTop;
  renderChapters();
  showSpeakers();
  drawOverview();
}

// ---------- correcting ----------
/** Turns a name in the transcript into a text field. Enter saves, Escape leaves it as it was. */
function editName(name: HTMLElement) {
  const { file, speakers } = open!;
  const speaker = name.dataset.speaker!;
  const before = isNamed(speaker) ? speaker : "";
  const field = document.createElement("input");
  Object.assign(field, { className: "spkInput", value: before, placeholder: speakerLabel(speaker) });
  field.setAttribute("aria-label", `Name of ${speakerLabel(speaker)}`);
  field.setAttribute("list", "spkNames");
  const others = document.createElement("datalist"); // the same name for two voices makes them one speaker
  others.id = "spkNames";
  others.innerHTML = speakers
    .filter((s) => s !== speaker && isNamed(s))
    .map((s) => `<option value="${esc(s)}">`)
    .join("");
  const close = () => {
    others.remove();
    field.replaceWith(name);
  };
  field.onkeydown = (e) => {
    if (e.key === "Escape") field.value = before;
    if (e.key === "Enter" || e.key === "Escape") field.blur();
  };
  field.onblur = () => {
    const typed = field.value.trim();
    close();
    if (typed !== before) rename(file, speaker, typed);
  };
  name.replaceWith(field);
  field.after(others);
  field.select();
}

async function rename(file: Recording, from: string, to: string) {
  try {
    await api.renameSpeaker(file.path, from, to);
    await refresh(file);
  } catch (e) {
    toast(message(e));
  }
}
