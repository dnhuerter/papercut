// What clips need to know about their recordings: the words with their times, and the duration.
import { api, type Word as TranscriptWord } from "../api";
import { speakerLabel } from "../speakers";

export interface Word {
  word: string;
  start: number;
  end: number;
  speaker?: string | null;
  speakerName?: string;
}
interface Recording {
  words: Word[];
  duration: number;
}

const NEARBY = 3; // seconds of words around a clip, so its edges can be pulled open

const recordings = new Map<string, Recording>();
const loading = new Set<string>();
const listeners = new Set<(path: string) => void>();

/** Calls back when a recording's words arrive. Returns the function that ends it. */
export function onRecordingLoaded(listener: (path: string) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function load(path: string) {
  if (loading.has(path) || location.protocol !== "http:") return;
  loading.add(path);
  try {
    const { transcript, duration } = await api.clipRecording(path);
    const words = (transcript?.words || []).map(toWord);
    recordings.set(path, { words, duration: duration || words.at(-1)?.end || 0 });
  } catch {
    return; // file moved or service stopped: the clip keeps showing its saved text
  } finally {
    loading.delete(path);
  }
  announce(path);
}

const toWord = ([word, start, end, speaker]: TranscriptWord): Word => ({ word, start, end, speaker });

function announce(path: string) {
  for (const listener of listeners) listener(path);
}

/** After the speakers of a recording changed: every clip of it shows the new names. */
export function setRecordingWords(path: string, words: TranscriptWord[]) {
  const recording = recordings.get(path);
  if (!recording) return;
  recording.words = words.map(toWord);
  announce(path);
}

/** Words in and right around a clip. Empty until the recording is loaded. */
export function wordsNear(clip: { source: string; start: number; end: number }): Word[] {
  const recording = recordings.get(clip.source);
  if (!recording) {
    void load(clip.source);
    return [];
  }
  return recording.words
    .filter((w) => w.end > clip.start - NEARBY && w.start < clip.end + NEARBY)
    .map((w) => (w.speaker ? { ...w, speakerName: speakerLabel(w.speaker) } : w));
}

/** 0 until the recording is loaded. */
export const recordingDuration = (path: string) => recordings.get(path)?.duration || 0;
