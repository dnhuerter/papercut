// Quotes that were said in a recording of the open folder get their clip by themselves. Nobody is asked:
// the best place goes in, and the ones to check are marked and listed in the speaker menu.
import { api, health } from "../../api";
import { go } from "../../recordings/context";
import { save } from "../../store";
import { toast } from "../../ui";
import { message } from "../../util";
import { type ClipBelow, insertBelow, isWriting } from "../clip/below";
import { readQuoteLines } from "../links/lines";
import { active, state } from "../session";
import { type OpenQuote, openQuotes, report } from "./model";

const PAUSE = 1000; // without a change before the script is read

let timer = 0;
let asking = false;
let missing = new Set<string>(); // quotes that are in none of the recordings
let untranscribed = 0;
let offered: string | null = null; // the folder whose recordings the user was asked about

/** After every change, and when the cursor leaves a line. With other recordings, a quote that was not there may be. */
export function placeQuotes(newRecordings = false) {
  if (newRecordings) {
    missing = new Set();
    untranscribed = 0;
  }
  clearTimeout(timer);
  timer = window.setTimeout(place, PAUSE);
}

/** Recordings of the open folder without a transcript: a missing quote may be in there. */
export const untranscribedRecordings = () => untranscribed;

/** Also for clips that were deleted or undone. */
export function placeAgain() {
  delete active()!.placed;
  placeQuotes(true);
}

async function place() {
  const folder = state.sources?.folder;
  const script = active();
  if (!health || !folder || !script) return;
  if (asking) return placeQuotes(); // one after another
  const lookedFor = missing;
  const quotes = waiting().filter(({ text, pos }) => !lookedFor.has(text) && !isWriting(pos));
  if (!quotes.length) return;
  asking = true;
  try {
    const answer = await api.findNearby(
      folder,
      quotes.map(({ text, speaker }) => ({ text, speaker })),
    );
    if (active() !== script || state.sources?.folder !== folder) return placeQuotes();
    if (lookedFor === missing) untranscribed = answer.untranscribed;
    const found = new Map(quotes.map(({ text, speaker }, i) => [keyOf(text, speaker), answer.clips[i]]));
    for (const { text, speaker } of quotes) if (!found.get(keyOf(text, speaker))) lookedFor.add(text);
    insert(found);
  } catch (e) {
    console.warn("Could not look for the quotes in the recordings", e); // asked again after the next change
  } finally {
    asking = false;
  }
}

const keyOf = (text: string, speaker: string | null) => `${speaker ?? ""}: ${text}`;

/** Quotes without a clip that never had one. */
function waiting(): (OpenQuote & { pos: number })[] {
  const lines = readQuoteLines();
  const placed = active()!.placed ?? [];
  return openQuotes(lines)
    .filter(({ text }) => !placed.includes(text))
    .map((quote) => ({ ...quote, pos: lines[quote.at].pos }));
}

/** Reads the script again, because it may have changed during the search. */
function insert(found: Map<string, Awaited<ReturnType<typeof api.findNearby>>["clips"][number]>) {
  const script = active()!;
  const texts = new Set<string>();
  const clips = waiting().flatMap(({ text, speaker, pos }): ClipBelow[] => {
    const answer = found.get(keyOf(text, speaker));
    if (!answer) return [];
    texts.add(text);
    return [{ line: pos, ...answer }];
  });
  if (clips.length) {
    insertBelow(clips);
    script.placed = [...(script.placed ?? []), ...texts];
    save(state);
  }
  tell(clips);
}

/** Once per folder it also offers to transcribe the rest, when a quote is still missing. */
function tell(clips: ClipBelow[]) {
  const folder = state.sources!.folder!;
  const rest = health?.whisper && missing.size && folder !== offered ? untranscribed : 0;
  const text = report(clips.length, clips.filter(({ check }) => check).length, rest);
  if (!text) return;
  if (!rest) return toast(text);
  offered = folder;
  toast(text, "Transcribe", transcribeRest);
}

/** The folder shows how far it is, and every finished transcript is searched. */
export async function transcribeRest() {
  const folder = state.sources!.folder!;
  try {
    await api.queueAdd(folder, "add");
    go.folder(folder);
  } catch (e) {
    toast(message(e));
  }
}
