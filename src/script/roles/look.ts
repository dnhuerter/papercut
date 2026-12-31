// Looks for the lines of the open script in the recordings of the open folder, after a pause in writing.
import { api, health } from "../../api";
import { isNamed } from "../../speakers";
import { placeQuotes } from "../nearby/place";
import { editor, state } from "../session";
import { addFound, forgetMissing, isUnknown } from "./found";
import { readLines } from "./lines";

const PAUSE = 1000;
let timer = 0;
let asking = false;

export function lookInRecordings(newRecordings = false) {
  if (newRecordings) forgetMissing();
  placeQuotes(newRecordings);
  clearTimeout(timer);
  timer = window.setTimeout(ask, PAUSE);
}

async function ask() {
  const folder = state.sources?.folder;
  if (!health || !folder) return;
  if (asking) return lookInRecordings(); // one after another
  const lines = readLines(editor.state.doc)
    .map((line) => line.text)
    .filter((text) => text && isUnknown(text));
  if (!lines.length) return;
  asking = true;
  try {
    const { found } = await api.findQuotes(folder, lines);
    addFound(lines.map((line, i) => [line, found[i] && { ...found[i], speaker: speakerName(found[i].speaker) }]));
    placeQuotes(); // a line that was found may be a quote
  } catch (e) {
    console.warn("Could not look for the script in the recordings", e); // the other clues still count
  } finally {
    asking = false;
  }
}

const speakerName = (id: string | null) => (id && isNamed(id) ? id : null);
