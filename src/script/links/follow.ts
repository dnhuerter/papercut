// Quotes with a link get their clip by themselves: the service downloads the recording behind the link,
// transcribes it and finds the quote, and the clip goes below it. One quote after the other, in the background.
import { type LinkedQuote as Answer, api, health, type QuoteClip } from "../../api";
import { save } from "../../store";
import { toast } from "../../ui";
import { message } from "../../util";
import { insertBelow, isWriting } from "../clip/below";
import { setWork } from "../page";
import { active, state } from "../session";
import { readQuoteLines } from "./lines";
import { type LinkedQuote, linkedQuotes } from "./model";

const PAUSE = 1000; // without a change before the script is read
const POLL = 1000;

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
    if ("clip" in answer && !insert(quote, answer.clip)) return; // the quote was changed or deleted meanwhile
    script.linked = [...(script.linked ?? []), key];
    save(state);
    if ("clip" in answer) toast(`Inserted ${lines.length ? "a quote from" : "all of"} ${answer.clip.name}`);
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
/** The first quote that has no clip yet. The line with the cursor waits, because it may not be finished. */
function nextQuote() {
  const script = active();
  if (!script) return undefined;
  const lines = readQuoteLines();
  return linkedQuotes(lines).find(({ key, at }) => !script.linked?.includes(key) && !failed.has(key) && !at.some((n) => isWriting(lines[n].pos)));
}

/** Below every place where the quote stands. False if there is none any more. */
function insert({ key, link, lines: words }: LinkedQuote, clip: QuoteClip) {
  const lines = readQuoteLines();
  const places = linkedQuotes(lines).filter((quote) => quote.key === key);
  if (places.length) {
    const all = words.length ? {} : { link };
    insertBelow(places.map(({ at, instead }) => ({ line: lines[at[1]].pos, clip, ...all, instead: instead === null ? null : lines[instead].pos })));
  }
  return places.length > 0;
}
