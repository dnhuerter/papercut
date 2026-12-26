// Every rule for what the transcript search shows of the exact and the similar hits, as pure functions.
import type { SearchResult } from "../api";

type Hit = SearchResult["hits"][number];

const FIRST = 4; // exact hits that show at once; more would push the similar ones out of sight

/** The words as the service compares them (server/transcripts.py): lower case, without punctuation. */
const spoken = (text: string) => text.split(/\s+/).map((word) => word.toLowerCase().replace(/[^\p{L}\p{N}_']/gu, ""));
const asked = (query: string) => query.toLowerCase().match(/[\p{L}\p{N}_']+/gu) ?? [];

/** Whether the words follow each other in a text; the last one may be unfinished. */
export function says(text: string, query: string): boolean {
  const words = spoken(text);
  const phrase = asked(query);
  const last = phrase.length - 1;
  if (last < 0) return false;
  return words.some((_, at) => phrase.every((word, i) => (i < last ? words[at + i] === word : !!words[at + i]?.startsWith(word))));
}

/** The similar passages without those that are already listed as exact hits. */
export const unsaid = (passages: Hit[], query: string) => passages.filter((passage) => !says(passage.text, query));

/** The exact hits to show. A single one more is shown right away, because a button takes the same room. */
export const shown = (hits: Hit[], all: boolean) => (all || hits.length <= FIRST + 1 ? hits : hits.slice(0, FIRST));

export function exactLabel({ hits, scanned, more }: SearchResult): string {
  const files = new Set(hits.map((hit) => hit.path)).size;
  const count = `${hits.length}${more ? "+" : ""} exact ${hits.length === 1 ? "hit" : "hits"}`;
  return `${count} in ${files} of ${scanned} transcribed recordings`;
}

export function similarLabel(count: number, anyExact: boolean): string {
  if (anyExact) return count ? "Similar in meaning" : "Nothing else is similar in meaning";
  return count ? "Not said word for word. Similar in meaning" : "Nothing found, neither word for word nor in meaning";
}
