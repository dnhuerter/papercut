// The speakers of the open recording: their names, recognising them without being asked, and correcting one.
import { api, health, type Recording, type Word } from "../api";
import { setRecordingWords } from "../audio/recordings";
import { setClipSpeakers } from "../script/clipSpeakers";
import { isNamed, speakerLabel } from "../speakers";
import { toast } from "../ui";
import { $, esc, message } from "../util";
import { open } from "./context";
import { drawOverview } from "./overview";
import { readTranscript } from "./paragraphs";
import { renderTranscript } from "./transcript";

const POLL = 1500;
const failed = new Map<string, string>(); // recordings that could not be recognised, and why; tried again after a reload

/** For every opened recording that has a transcript. */
export function initSpeakers() {
  showSpeakers();
  $("#transcript").addEventListener("click", (e) => {
    const name = (e.target as HTMLElement).closest<HTMLElement>("button.spk");
    if (name) editName(name);
  });
  const { file } = open!;
  if (file.job)
    watch(file, file.job.id); // still recognising after the transcription
  else if (open!.words.length && unfinished() && !failed.has(file.path)) recognise(file);
}

/** Whether there is anything left to recognise: voices to tell apart, which needs Whisper, or names. */
function unfinished() {
  const { speakers } = open!;
  return speakers.length ? !speakers.every(isNamed) : !!health?.whisper;
}

/** Number of speakers or how far recognising them is. */
export function showSpeakers(recognising = false) {
  const { speakers, file } = open!;
  const error = failed.get(file.path);
  let fact = "";
  if (speakers.length) fact = `${speakers.length} speaker${speakers.length > 1 ? "s" : ""}`;
  else if (recognising) fact = "Recognising speakers…";
  else if (error) fact = `<span title="${esc(error)}">Speakers not recognised</span>`;
  $("#speakerFacts").innerHTML = fact && ` &nbsp;·&nbsp; ${fact}`;
}

// ---------- recognising ----------
async function recognise(file: Recording) {
  try {
    const { job } = await api.recogniseSpeakers(file.path);
    await watch(file, job);
  } catch (e) {
    giveUp(file, message(e));
  }
}

/** Goes on when another recording is opened, because clips in the scripts get the names, too. */
async function watch(file: Recording, job: string) {
  const here = () => open?.file === file;
  if (here()) showSpeakers(true);
  try {
    const { state, error } = await api.job(job);
    if (state === "running" || (here() && inUse())) return void setTimeout(watch, POLL, file, job);
    if (state !== "done") throw new Error(error || "Recognising speakers was interrupted");
    await refresh(file);
  } catch (e) {
    giveUp(file, message(e));
  }
}

/** New names redraw the transcript, which would end a selection or the typing of a name. */
const inUse = () => !!open?.selection || !!document.querySelector(".spkInput");

/** Nobody asked for it, so a failure is a quiet note at the top instead of a message. */
function giveUp(file: Recording, error: string) {
  failed.set(file.path, error);
  if (open?.file === file) showSpeakers();
}

/** Reads the speakers again, for the panel and for every clip of this recording. */
async function refresh(file: Recording) {
  const { transcript, minimumDb } = await api.recording(file.path);
  if (!transcript || minimumDb !== file.minimumDb) return;
  // A level change must never remove words or speakers from existing clips.
  const source = transcript.hidden ? (await api.clipRecording(file.path)).transcript : transcript;
  if (source) {
    setRecordingWords(file.path, source.words);
    setClipSpeakers(file.path, source.words);
  }
  if (open?.file !== file || minimumDb !== file.minimumDb) return;
  const changed = transcript.words.some((w, i) => w[3] !== open!.words[i]?.[3]);
  file.transcript = transcript;
  if (changed) redraw(transcript.words);
  showSpeakers();
}

function redraw(words: Word[]) {
  Object.assign(open!, readTranscript(words));
  const box = $("#transcript");
  const { scrollTop } = box;
  renderTranscript();
  box.scrollTop = scrollTop;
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
