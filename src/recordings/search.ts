// Search every transcribed recording in a folder and below, while typing: first where the words were said,
// below that the passages that are similar in meaning.
import { api, type SearchResult } from "../api";
import { $, esc, hms, message } from "../util";
import { go } from "./context";
import { exactLabel, shown, similarLabel, unsaid } from "./hits";
import { meaningSearch } from "./meaning";

const TYPING_PAUSE = 120; // the exact hits are there at once
const THINKING_PAUSE = 250; // the language model takes longer, so it is not asked for every letter
const SHORTEST = 2; // letters
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function wireSearch(folder: string) {
  const field = $<HTMLInputElement>("#srcFilter");
  const answer = answers(folder);
  $("#tHits").onclick = (e) => {
    const hit = (e.target as HTMLElement).closest<HTMLElement>(".tHit");
    if (hit) go.recording(hit.dataset.path!, hit.dataset.time ? Number(hit.dataset.time) : undefined);
  };
  field.addEventListener("input", () => answer(field.value.trim()));
}

// ---------- answers ----------
/** Answers what is in the field. Answers can arrive out of order; only the newest question counts. */
function answers(folder: string) {
  const exact = $("#exactHits");
  const similar = $("#similarHits");
  let latest = 0;
  let thinking = false; // the newest question waits for the similar passages
  const byMeaning = meaningSearch(folder, (step) => {
    if (thinking) similar.innerHTML = status(`${step}…`);
  });

  const showSimilar = (html: string, busy = false) => {
    thinking = busy;
    similar.toggleAttribute("aria-busy", busy);
    similar.innerHTML = html;
  };
  /** Until the answer is there, the passages of the question before stay, dimmed, so that nothing jumps. */
  const think = () => showSimilar(similar.querySelector(".tHit") ? similar.innerHTML : status("Looking for similar passages…"), true);

  const find = async (query: string, current: () => boolean) => {
    const found = await api.search(folder, query);
    if (!current()) return;
    showExact(exact, found);
    think();
    await wait(THINKING_PAUSE);
    if (!current()) return;
    const passages = unsaid((await byMeaning(query)).hits, query);
    if (current()) showSimilar(status(similarLabel(passages.length, found.hits.length > 0)) + rowsOf(passages));
  };

  return async (query: string) => {
    const mine = ++latest;
    const current = () => mine === latest && exact.isConnected;
    if (query.length < SHORTEST) {
      exact.innerHTML = "";
      showSimilar("");
      return;
    }
    await wait(TYPING_PAUSE);
    if (!current()) return;
    try {
      await find(query, current);
    } catch (e) {
      if (current()) showSimilar(`<p class="hint">${esc(message(e))}</p>`);
    }
  };
}

function showExact(place: HTMLElement, found: SearchResult, all = false) {
  const hits = shown(found.hits, all);
  const button = hits.length < found.hits.length ? `<button class="pill small" id="allExact">Show all ${found.hits.length}</button>` : "";
  place.innerHTML = found.hits.length ? `${status(exactLabel(found))}${rowsOf(hits)}${button}` : "";
  if (button) $("#allExact").onclick = () => showExact(place, found, true);
}

const status = (text: string) => `<p class="label tCount" role="status">${esc(text)}</p>`;

const rowsOf = (hits: SearchResult["hits"]) =>
  hits
    .map(
      (h) =>
        `<button class="tHit" data-path="${esc(h.path)}" data-time="${h.t}"><span class="digits tTime">${hms(h.t)}</span><span class="tName">${esc(h.name)}</span><span class="tText">${esc(h.text)}</span></button>`,
    )
    .join("");
