// Decodes only the part of a recording that is needed, so hours-long files open at once.
import { api } from "../api";
import { audioContext } from "./output";
import { recordingDuration } from "./recordings";
import { readWavHeader, type WavInfo, wrapWav } from "./wav";

export interface AudioWindow {
  buffer: AudioBuffer;
  offset: number; // seconds into the recording where the buffer starts
}
type Source = { wav: WavInfo } | { whole: ArrayBuffer };

const MB = 1024 * 1024;
const HEADER_BYTES = 65536;
const WINDOW = 30; // seconds; windows start at multiples, so neighbouring requests share them
const KEPT_WINDOWS = 16;

const sources = new Map<string, Promise<Source>>();
const windows = new Map<string, Promise<AudioWindow>>();

/** The decoded audio around start and end. Files other than WAV are decoded whole, which is fine for short ones. */
export async function loadWindow(path: string, start: number, end: number): Promise<AudioWindow> {
  if (!(start >= 0 && end > start && Number.isFinite(end))) throw Error("Invalid audio bounds");
  const url = api.audioUrl(path);
  const source = await remember(sources, url, () => openSource(url));
  if ("whole" in source) return remember(windows, url, () => decodeWhole(source.whole));
  const length = recordingDuration(path) || source.wav.frames / source.wav.rate;
  const from = Math.floor(start / WINDOW) * WINDOW;
  const to = Math.min(length, Math.ceil(end / WINDOW) * WINDOW);
  return remember(windows, `${url}:${from}:${to}`, () => decodePart(url, source.wav, from, to));
}

/** Keeps the newest results; a failed one is forgotten, so the next try starts fresh. */
function remember<T>(cache: Map<string, Promise<T>>, key: string, create: () => Promise<T>) {
  const known = cache.get(key);
  if (known) return known;
  const created = create();
  cache.set(key, created);
  created.catch(() => cache.delete(key));
  while (cache.size > KEPT_WINDOWS) cache.delete(cache.keys().next().value!);
  return created;
}

async function openSource(url: string): Promise<Source> {
  const head = await fetchRange(url, 0, HEADER_BYTES - 1);
  if (!head.partial) return { whole: head.bytes };
  const wav = readWavHeader(head.bytes);
  if (wav) return { wav };
  const all = await fetch(url);
  if (Number(all.headers.get("Content-Length")) > 200 * MB) {
    await all.body?.cancel();
    throw Error("Waveform editing needs WAV for very long files");
  }
  return { whole: await all.arrayBuffer() };
}

async function decodeWhole(bytes: ArrayBuffer) {
  // a copy, because decoding empties the buffer it gets
  return { buffer: await audioContext().decodeAudioData(bytes.slice(0)), offset: 0 };
}

async function decodePart(url: string, wav: WavInfo, from: number, to: number) {
  const first = Math.floor(from * wav.rate);
  const last = Math.min(wav.frames, Math.ceil(to * wav.rate));
  if (last <= first) throw Error("Audio bounds outside source");
  const { bytes, partial } = await fetchRange(url, wav.offset + first * wav.align, wav.offset + last * wav.align - 1);
  if (!partial) throw Error("Audio range support disappeared");
  return { buffer: await audioContext().decodeAudioData(wrapWav(wav.format, bytes)), offset: first / wav.rate };
}

/** `partial` is false when the server sent the whole file instead. */
async function fetchRange(url: string, first: number, last: number) {
  const response = await fetch(url, { headers: { Range: `bytes=${first}-${last}` } });
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({}));
    throw Error(error || "Audio source unavailable");
  }
  const partial = response.status === 206;
  const size = Number(response.headers.get("Content-Length"));
  if (!partial && (!size || size > 64 * MB)) {
    await response.body?.cancel();
    throw Error("Audio server must support partial downloads");
  }
  return { bytes: await response.arrayBuffer(), partial };
}
