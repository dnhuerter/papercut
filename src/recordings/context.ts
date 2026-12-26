// What the parts of the recordings panel share: the saved view, the player and the open recording.
import type { Marker, Recording, Word } from "../api";
import { state } from "../script/session";
import { type SourcesView, save } from "../store";
import type { Detail } from "./detail";
import type { Chapter, Paragraph } from "./paragraphs";
import type { Range } from "./zoom";

const DEFAULT_VIEW: SourcesView = { open: false, full: false, width: 50, folder: null, recording: null };

/** Panel size and place, saved with the app state. */
export const view = () => (state.sources ||= { ...DEFAULT_VIEW });
export const saveView = () => save(state);

export const audio = new Audio();
audio.preload = "metadata";

/** Everything about the recording on screen. */
export interface OpenRecording {
  file: Recording;
  words: Word[];
  paragraphs: Paragraph[];
  chapters: Chapter[];
  speakers: string[];
  duration: number;
  peaks: number[];
  zoom: Range | null; // the part the waveform shows, null for all of it
  detail: Detail; // the waveform to zoom into
  markers: Marker[];
  used: [number, number][]; // time ranges that are already in a script
  now: number; // index of the word at the playhead, -1 before the first
  follow: boolean; // the transcript scrolls along with the playhead
  selection: { first: number; last: number } | null; // selected words
  hits: { at: number[]; length: number; current: number }; // search: first word of every hit, words per hit
}

export let open: OpenRecording | null = null;
export function setOpen(recording: OpenRecording | null) {
  open = recording;
}

/** Index of the last word that starts at or before a time, -1 if there is none. */
export function wordAt(words: Word[], time: number) {
  let lo = 0;
  let hi = words.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid][1] <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** Folders and recordings lead to each other, so the panel connects them here instead of a circular import. */
export const go = {
  folder: (_path: string | null): void => {},
  recording: (_path: string, _at?: number): void => {},
};
