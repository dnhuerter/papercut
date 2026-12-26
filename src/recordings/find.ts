// Search inside the open transcript.
import { $ } from "../util";
import { audio, open } from "./context";
import { drawOverview } from "./overview";
import { refreshHighlights, scrollToWord, setNow } from "./transcript";
import { showPlayhead } from "./wave";

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export function initFind() {
  const field = $<HTMLInputElement>("#recSearch");
  field.addEventListener("input", () => find(field.value));
  field.addEventListener("keydown", (e) => {
    const { hits } = open!;
    if (e.key !== "Enter" || !hits.at.length) return;
    e.preventDefault();
    const step = e.shiftKey ? hits.at.length - 1 : 1;
    showHit((hits.current + step) % hits.at.length);
  });
}

function find(query: string) {
  const { words, hits } = open!;
  const phrase = query.split(/\s+/).map(plain).filter(Boolean);
  hits.length = phrase.length;
  hits.current = 0;
  hits.at =
    phrase.join("").length > 1
      ? findPhrase(
          words.map((w) => plain(w[0])),
          phrase,
        )
      : [];
  $("#hitCount").textContent = phrase.length ? "0" : "";
  if (!hits.at.length) {
    refreshHighlights();
    return drawOverview();
  }
  const next = hits.at.findIndex((i) => words[i][1] >= audio.currentTime);
  showHit(Math.max(0, next));
}

/** Start of every place where the words follow each other; the last one may be unfinished. */
export function findPhrase(words: string[], phrase: string[]): number[] {
  const last = phrase.length - 1;
  const matches = (at: number) => phrase.every((p, k) => (k === last ? words[at + k]?.startsWith(p) : words[at + k] === p));
  return [...words.keys()].filter(matches);
}

function showHit(n: number) {
  const { hits, words } = open!;
  const word = hits.at[n];
  hits.current = n;
  $("#hitCount").textContent = `${n + 1}/${hits.at.length}`;
  audio.currentTime = words[word][1];
  showPlayhead();
  setNow(word);
  scrollToWord(word);
  refreshHighlights();
  drawOverview();
}
