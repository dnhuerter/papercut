// Quotes with a link get their clip by themselves: the service downloads the recording behind the link,
// transcribes it and finds the quote, and the clip goes below it. One quote after the other, in the background.
import { closeHistory } from "@tiptap/pm/history";
import type { Node as PMNode } from "@tiptap/pm/model";
import { type LinkedQuote as Answer, api, health } from "../../api";
import { save } from "../../store";
import { toast } from "../../ui";
import { message, uid } from "../../util";
import type { ClipAttrs } from "../clip/model";
import { setWork } from "../page";
import { guessedLines } from "../roles/guessed";
import { active, editor, state } from "../session";
import { addresses, type LinkedLine, type LinkedQuote, linkedQuotes } from "./model";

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

async function bring({ key, link, lines }: LinkedQuote) {
  const script = active()!;
  try {
    const answer = await ask(link, lines);
    if (active() !== script) return; // it is asked for again when the script is open, and then the recording is there
    if ("clip" in answer && !insert(key, answer.clip)) return; // the quote was changed or deleted meanwhile
    script.linked = [...(script.linked ?? []), key];
    save(state);
    toast("clip" in answer ? `Inserted a quote from ${answer.clip.name}` : `No clip for “${excerpt(lines[0])}”: ${answer.why}`);
  } catch (e) {
    failed.add(key);
    toast(`No clip for “${excerpt(lines[0])}”: ${message(e)}`);
  }
}

const excerpt = (text: string) => (text.length > 40 ? `${text.slice(0, 40).trim()}…` : text);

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
  const lines = guessedLines(editor.state.doc);
  const cursor = editor.isFocused ? editor.state.selection.head : -1;
  const isWriting = (n: number) => cursor > lines[n].pos && cursor < endOf(lines[n].pos);
  return quotes().find(({ key, at }) => !script.linked?.includes(key) && !failed.has(key) && !at.some(isWriting));
}

const quotes = () => linkedQuotes(guessedLines(editor.state.doc).map(readLine));
const endOf = (pos: number) => pos + editor.state.doc.nodeAt(pos)!.nodeSize;

function readLine({ pos, text, guess }: ReturnType<typeof guessedLines>[number]): LinkedLine {
  const node = editor.state.doc.nodeAt(pos)!;
  return { text, links: linksIn(node), role: guess?.role ?? null, hasClip: node.children.some((child) => child.type.name === "clip") };
}

function linksIn(node: PMNode) {
  const links: LinkedLine["links"] = [];
  for (const { text, marks } of node.children) {
    const address = marks.find((mark) => mark.type.name === "link")?.attrs.href;
    const written = addresses(text ?? "");
    if (/^https?:/i.test(address ?? "") && !written.length) links.push({ address, text: text! });
    else links.push(...written.map((found) => ({ address: found, text: "" })));
  }
  return links;
}

/** Below every place where the quote stands, as one step to undo. False if there is none any more. */
function insert(key: string, { path, name, parts, text, speaker }: Extract<Answer, { clip: unknown }>["clip"]) {
  const lines = guessedLines(editor.state.doc);
  const places = quotes().filter((quote) => quote.key === key);
  const { clip, paragraph } = editor.schema.nodes;
  const tr = closeHistory(editor.state.tr);
  for (const { at } of places.reverse()) {
    const segments = parts.length > 1 ? parts : null;
    const attrs: ClipAttrs = { source: path, name, start: parts[0].start, end: parts.at(-1)!.end, text, speaker, segments, meta: { id: uid() } };
    tr.insert(endOf(lines[at[1]].pos), paragraph.create(null, clip.create(attrs)));
  }
  if (!places.length) return false;
  editor.view.dispatch(tr);
  editor.view.dispatch(closeHistory(editor.state.tr));
  return true;
}
