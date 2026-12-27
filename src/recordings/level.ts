// Minimum speech level for this recording. Keep the playhead, zoom and audio untouched.
import { api, type Recording } from "../api";
import { toast } from "../ui";
import { $, message } from "../util";
import { audio, open, wordAt } from "./context";
import { drawOverview } from "./overview";
import { readTranscript } from "./paragraphs";
import { showSpeakers } from "./speakers";
import { renderTranscript, scrollToWord } from "./transcript";

export function levelControl(file: Recording) {
  if (file.minimumDb === undefined) return "";
  const options = [-54, -48, -44, -40, -38, -36, -34, -32, -30, -28, -24, -20, -16, -12];
  return `<label class="minLevel" title="Exclude quieter speech from the transcript and search. Off restores all words.">
    Min. level <select id="minLevel" aria-label="Minimum speech level">
    <option value="">Off</option>
    ${options.map((db) => `<option value="${db}"${file.minimumDb === db ? " selected" : ""}>${db} dBFS</option>`).join("")}
    </select></label>`;
}

export function wordCount(file: Recording) {
  const count = file.transcript?.words.length ?? 0;
  const hidden = file.transcript?.hidden ?? 0;
  return `${count.toLocaleString()} words${hidden ? ` · ${hidden.toLocaleString()} hidden` : ""}`;
}

export function initLevel(file: Recording) {
  const field = document.querySelector<HTMLSelectElement>("#minLevel");
  if (!field) return;
  field.onchange = async () => {
    field.disabled = true;
    try {
      const updated = await api.chooseLevel(file.path, field.value ? Number(field.value) : null);
      if (open?.file !== file) return;
      file.minimumDb = updated.minimumDb;
      if (!file.transcript || !updated.transcript) return;
      file.transcript = updated.transcript;
      const { words } = file.transcript;
      Object.assign(open, readTranscript(words));
      open.now = wordAt(words, audio.currentTime);
      open.selection = null;
      open.hits = { at: [], length: 0, current: 0 };
      $<HTMLInputElement>("#recSearch").value = "";
      $("#hitCount").textContent = $("#selInfo").textContent = "";
      $<HTMLButtonElement>("#insertBtn").disabled = true;
      $("#wordCount").textContent = wordCount(file);
      renderTranscript();
      showSpeakers();
      if (open.now >= 0) scrollToWord(open.now, false);
      drawOverview();
    } catch (e) {
      field.value = String(file.minimumDb ?? "");
      toast(message(e));
    } finally {
      field.disabled = false;
    }
  };
}
