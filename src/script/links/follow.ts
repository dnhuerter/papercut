// Quotes with a link get their clip by themselves: the service downloads the recording behind the link,
// transcribes it and finds the quote, and the clip takes the place of its words. One quote after the other, in the background.
import { type LinkedQuote as Answer, api, health, type QuoteClip } from "../../api";
import { save } from "../../store";
import { toast } from "../../ui";
import { message } from "../../util";
import { insertBelow, isWriting } from "../clip/below";
import { setWork } from "../page";
import { active, editor, state } from "../session";
import { readQuoteLines } from "./lines";
import { type LinkedQuote, linkedQuotes, wholeKey } from "./model";
import { quoteIn } from "./replace";

const PAUSE = 1000; // without a change before the script is read
const POLL = 1000;
const STAYED = ". Your text stays, because it differs or has a link or comment";

let timer = 0;
let working = false;
const failed = new Set<string>(); // until the next start: the internet may be back then

/** After every change, and when the cursor leaves a line. */
export function followLinks() {
  clearTimeout(timer);
  timer = window.setTimeout(work, PAUSE);
}

async function work() {
  if (working || !health) return;
  working = true;
  try {
    for (let quote = nextQuote(); quote; quote = nextQuote()) await bring(quote);
  } finally {
    working = false;
    setWork("");
  }
}

async function bring(quote: LinkedQuote) {
  const { key, link, lines } = quote;
  const script = active()!;
  try {
    const answer = await ask(link, lines);
    if (active() !== script) return; // it is asked for again when the script is open, and then the recording is there
    const inserted = "clip" in answer ? insert(quote, answer.clip) : null;
    if ("clip" in answer && !inserted) return; // the quote was changed or deleted meanwhile
    // without the words, a label stays behind: when the user deletes the clip, all of the recording must not come instead
    script.linked = [...(script.linked ?? []), key, ...(inserted?.stayed === false ? [wholeKey(link)] : [])];
    save(state);
    if ("clip" in answer) toast(`Inserted ${lines.length ? "a quote from" : "all of"} ${answer.clip.name}${inserted?.stayed ? STAYED : ""}`);
    else if (quote.instead === null) toast(`No clip for “${excerpt(quote)}”: ${answer.why}`); // else all of it is there
  } catch (e) {
    failed.add(key);
    toast(`No clip for “${excerpt(quote)}”: ${message(e)}`);
  }
}

function excerpt({ lines, link }: LinkedQuote) {
  const text = lines[0] ?? link;
  return text.length > 40 ? `${text.slice(0, 40).trim()}…` : text;
}

async function ask(link: string, lines: string[]) {
  setWork("Quote from link: Connecting");
  const { job } = await api.linkedQuote(link, lines);
  for (;;) {
    const { state, step, error, result } = await api.job(job);
    if (state === "done") return result as Answer;
    if (state !== "running") throw new Error(error || "It was interrupted");
    setWork(`Quote from link: ${step}`);
    await new Promise((resolve) => setTimeout(resolve, POLL));
  }
}

// ---------- the script ----------
/** The first quote that has no clip yet. The line that is being written waits. */
function nextQuote() {
  const script = active();
  if (!script) return undefined;
  const lines = readQuoteLines();
  return linkedQuotes(lines).find(({ key, at }) => !script.linked?.includes(key) && !failed.has(key) && !at.some((n) => isWriting(lines[n].pos)));
}

/** In place of the words, everywhere the quote stands. Null if there is none any more, else whether the words stayed somewhere. */
function insert({ key, link, lines: readings }: LinkedQuote, clip: QuoteClip): { stayed: boolean } | null {
  const lines = readQuoteLines();
  const places = linkedQuotes(lines).filter((quote) => quote.key === key);
  if (!places.length) return null;
  const from = readings.length ? { passageOf: link } : { link };
  const clips = places.map(({ at, quote, instead }) => ({
    line: lines[at[1]].pos,
    clip,
    ...from,
    words: quote === null ? null : wordsAt(lines[quote], readings, clip),
    instead: instead === null ? null : lines[instead].pos,
  }));
  insertBelow(clips);
  return { stayed: readings.length > 0 && clips.some(({ words }) => !words) };
}

/** Null if the words stay: they differ from the recording, or a link or comment is on them. */
function wordsAt({ pos, text }: { pos: number; text: string }, readings: string[], clip: QuoteClip) {
  const found = quoteIn(text, readings, clip.text);
  if (!found) return null;
  const [from, to] = [pos + 1 + found.from, pos + 1 + found.to];
  const { doc, schema } = editor.state;
  const isMarked = [schema.marks.link, schema.marks.comment].some((mark) => doc.rangeHasMark(from, to, mark));
  return isMarked ? null : { from, to };
}
