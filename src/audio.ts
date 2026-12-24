// Audio host for pills: words per recording, windowed WAV loading, segment playback and
// scrubbing.
import { api, type Word } from "./api";
import { speakerLabel } from "./speakers";

export type Part = { start: number; end: number };
export interface PillWord {
  word: string;
  start: number;
  end: number;
  speaker?: string | null;
  speakerName?: string;
}
interface Source {
  words: PillWord[];
  duration: number;
}

export const parts = (a: any): Part[] => a.segments || [{ start: a.start, end: a.end }];

// ---------- recordings (words, duration) ----------
const sources = new Map<string, Source>();
const pending = new Map<string, Promise<Source | null>>();
const listeners = new Set<(path: string) => void>();
export const onSourceLoaded = (fn: (path: string) => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

function ensureSource(path: string) {
  if (sources.has(path) || pending.has(path) || location.protocol !== "http:") return;
  const p = api
    .recording(path)
    .then((r) => {
      const raw = r.transcript?.words || [];
      const s: Source = {
        duration: r.duration || raw.at(-1)?.[2] || 0,
        words: raw.map(pillWord),
      };
      sources.set(path, s);
      listeners.forEach((fn) => fn(path));
      return s;
    })
    .catch(() => null)
    .finally(() => pending.delete(path));
  pending.set(path, p);
}

const pillWord = ([word, start, end, speaker]: Word): PillWord => ({ word, start, end, speaker });

/** After the speakers of a recording changed: every clip of it shows the new names. */
export function setSourceWords(path: string, words: Word[]) {
  const source = sources.get(path);
  if (!source) return;
  source.words = words.map(pillWord);
  listeners.forEach((fn) => fn(path));
}

/** Words of the recording near the clip (±3 s). Empty until loaded. */
export function pillWords(a: any): PillWord[] {
  const s = sources.get(a.source);
  if (!s) {
    ensureSource(a.source);
    return [];
  }
  return s.words
    .filter((w) => w.end > a.start - 3 && w.start < a.end + 3)
    .map((w) => (w.speaker ? { ...w, speakerName: speakerLabel(w.speaker) } : w));
}
export const sourceDuration = (path: string) => sources.get(path)?.duration || 0;

// ---------- audio context ----------
let ctx: AudioContext | null = null;
const audioContext = () => (ctx ||= new AudioContext());

// ---------- windowed WAV loading ----------
const windowCache = new Map<string, Promise<{ buffer: AudioBuffer; offset: number }>>();
const headers = new Map<string, Promise<any>>();

async function range(url: string, start: number, end: number) {
  const r = await fetch(url, { headers: { Range: `bytes=${start}-${end}` } });
  if (!r.ok) throw Error("Audio source unavailable");
  if (r.status !== 206) {
    if (Number(r.headers.get("Content-Length")) > 64 * 1024 * 1024 || !r.headers.get("Content-Length")) {
      await r.body?.cancel();
      throw Error("Audio server must support partial downloads");
    }
    return { bytes: await r.arrayBuffer(), partial: false };
  }
  return { bytes: await r.arrayBuffer(), partial: true };
}
function wavHeader(bytes: ArrayBuffer) {
  const v = new DataView(bytes),
    tag = (i: number) => String.fromCharCode(...new Uint8Array(bytes, i, 4));
  if (bytes.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let format: ArrayBuffer | undefined;
  for (let i = 12; i + 8 <= bytes.byteLength; ) {
    const size = v.getUint32(i + 4, true),
      name = tag(i);
    if (name === "data" && format) {
      const f = new DataView(format),
        kind = f.getUint16(0, true),
        rate = f.getUint32(4, true),
        align = f.getUint16(12, true);
      if (![1, 3, 65534].includes(kind) || !rate || !align) throw Error("Unsupported WAV format");
      return { format, rate, align, offset: i + 8, frames: Math.floor(size / align) };
    }
    if (i + 8 + size > bytes.byteLength) break;
    if (name === "fmt ") format = bytes.slice(i + 8, i + 8 + size);
    i += 8 + size + (size % 2);
  }
  throw Error("WAV header exceeds supported size or is incomplete");
}
function wrapWav(format: ArrayBuffer, pcm: ArrayBuffer) {
  const pad = format.byteLength % 2,
    offset = 28 + format.byteLength + pad,
    bytes = new ArrayBuffer(offset + pcm.byteLength),
    v = new DataView(bytes),
    u = new Uint8Array(bytes);
  const tag = (i: number, s: string) => [...s].forEach((c, n) => (u[i + n] = c.charCodeAt(0)));
  tag(0, "RIFF");
  v.setUint32(4, bytes.byteLength - 8, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  v.setUint32(16, format.byteLength, true);
  u.set(new Uint8Array(format), 20);
  tag(offset - 8, "data");
  v.setUint32(offset - 4, pcm.byteLength, true);
  u.set(new Uint8Array(pcm), offset);
  return bytes;
}

/** Decode only the requested region. Non-WAV files are decoded whole (fine for short files). */
export async function loadWindow(path: string, start: number, end: number) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) throw Error("Invalid audio bounds");
  const url = api.audioUrl(path);
  let h = headers.get(url);
  if (!h) {
    h = range(url, 0, 65535).then(async (r) => {
      if (!r.partial) return { whole: r.bytes };
      const head = wavHeader(r.bytes);
      if (head) return head;
      const all = await fetch(url);
      if (Number(all.headers.get("Content-Length")) > 200 * 1024 * 1024) throw Error("Waveform editing needs WAV for very long files");
      return { whole: await all.arrayBuffer() };
    });
    headers.set(url, h);
    h.catch(() => headers.delete(url));
  }
  const header = await h;
  const dur = sourceDuration(path) || (header.frames ? header.frames / header.rate : end);
  const from = header.whole ? 0 : Math.floor(start / 30) * 30,
    to = header.whole ? dur : Math.min(dur, Math.ceil(end / 30) * 30);
  const key = `${url}:${from}:${to}`;
  if (!windowCache.has(key)) {
    const p = (async () => {
      if (header.whole) return { buffer: await audioContext().decodeAudioData(header.whole.slice(0)), offset: 0 };
      const first = Math.floor(from * header.rate),
        last = Math.min(header.frames, Math.ceil(to * header.rate));
      if (last <= first) throw Error("Audio bounds outside source");
      const r = await range(url, header.offset + first * header.align, header.offset + last * header.align - 1);
      if (!r.partial) throw Error("Audio range support disappeared");
      return { buffer: await audioContext().decodeAudioData(wrapWav(header.format, r.bytes)), offset: first / header.rate };
    })();
    windowCache.set(key, p);
    p.catch(() => windowCache.delete(key));
    while (windowCache.size > 16) windowCache.delete(windowCache.keys().next().value!);
  }
  return windowCache.get(key)!;
}

// ---------- playback ----------
export interface PlayItem {
  id: string;
  source: string;
  parts: Part[];
}
export interface Progress {
  time: number;
  playing: { id: string; sourceTime: number } | null;
}
let generation = 0;
const nodes = new Set<AudioScheduledSourceNode>();
let frame = 0;
let onStopCb: (() => void) | null = null;
export let active = false;

export function stopPlayback() {
  generation++;
  active = false;
  for (const n of nodes) {
    try {
      n.stop();
    } catch {}
  }
  nodes.clear();
  cancelAnimationFrame(frame);
  const cb = onStopCb;
  onStopCb = null;
  cb?.();
}

/** Plays clips in order, 1 s apart. Windows load ahead while playing. */
export async function playItems(items: PlayItem[], onProgress: (p: Progress) => void, onStop: () => void, onError: (e: unknown) => void) {
  stopPlayback();
  const token = generation;
  active = true;
  onStopCb = onStop;
  const c = audioContext();
  try {
    await c.resume();
    const queue: { id: string; source: string; start: number; end: number; gapBefore: number }[] = [];
    items.forEach((it, k) =>
      it.parts
        .filter((p) => p.end > p.start)
        .forEach((p, j) => {
          for (let s = p.start; s < p.end; ) {
            const e = Math.min(p.end, s + 30);
            queue.push({ id: it.id, source: it.source, start: s, end: e, gapBefore: k > 0 && j === 0 && s === p.start ? 1 : 0 });
            s = e;
          }
        }),
    );
    if (!queue.length) return stopPlayback();
    const spans: { id: string; start: number; end: number; sourceStart: number }[] = [];
    let t0 = 0,
      scheduled = 0,
      next = 0;
    const schedule = async () => {
      while (next < queue.length && token === generation) {
        // keep ~20 s scheduled ahead
        if (t0 && scheduled - (c.currentTime - t0) > 20) {
          await new Promise((r) => setTimeout(r, 500));
          continue;
        }
        const q = queue[next++];
        const w = await loadWindow(q.source, q.start, q.end);
        if (token !== generation) return;
        if (!t0) t0 = c.currentTime + 0.08;
        scheduled += q.gapBefore;
        const length = q.end - q.start;
        const n = c.createBufferSource();
        n.buffer = w.buffer;
        n.connect(c.destination);
        nodes.add(n);
        const at = Math.max(t0 + scheduled, c.currentTime + 0.02);
        n.start(at, q.start - w.offset, length);
        n.onended = () => nodes.delete(n);
        spans.push({ id: q.id, start: at - t0, end: at - t0 + length, sourceStart: q.start });
        scheduled = at - t0 + length;
        if (spans.length === 1) tick();
      }
    };
    const tick = () => {
      if (token !== generation) return;
      const time = Math.max(0, c.currentTime - t0);
      const span = spans.find((s) => time >= s.start && time < s.end);
      onProgress({ time, playing: span ? { id: span.id, sourceTime: span.sourceStart + time - span.start } : null });
      if (next >= queue.length && time >= scheduled) return stopPlayback();
      frame = requestAnimationFrame(tick);
    };
    await schedule();
  } catch (e) {
    if (token !== generation) return;
    stopPlayback();
    onError(e);
  }
}

// ---------- scrubbing ----------
export function createScrubber(path: string, onError: (e: unknown) => void = () => {}) {
  stopPlayback();
  const c = audioContext();
  const gen = generation;
  let live = true,
    ready = false,
    latest: Part | null = null,
    audio: { buffer: AudioBuffer; offset: number } | null = null,
    loading = false,
    player: AudioBufferSourceNode | null = null,
    gain: GainNode | null = null,
    last = -Infinity;
  const valid = () => live && gen === generation;
  function stop() {
    live = false;
    clearInterval(timer);
    if (player)
      try {
        player.stop();
      } catch {}
  }
  function tick() {
    if (!valid()) return stop();
    if (!ready || !latest) return;
    const { start, end } = latest;
    if (!audio || start < audio.offset || end > audio.offset + audio.buffer.duration + 0.0001) {
      if (!loading) {
        loading = true;
        loadWindow(path, Math.max(0, start - 3), Math.min(sourceDuration(path) || end + 3, end + 3))
          .then((v) => {
            if (valid()) {
              audio = v;
              tick();
            }
          })
          .catch((e) => {
            if (valid()) {
              onError(e);
              stop();
            }
          })
          .finally(() => (loading = false));
      }
      return;
    }
    const now = performance.now();
    if (now - last < 65) return;
    last = now;
    const t = c.currentTime,
      length = Math.min(end - start, audio.buffer.duration - (start - audio.offset));
    if (length <= 0) return;
    if (player && gain)
      try {
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(gain.gain.value, t);
        gain.gain.linearRampToValueAtTime(0, t + 0.008);
        player.stop(t + 0.009);
      } catch {}
    const n = c.createBufferSource(),
      g = c.createGain();
    n.buffer = audio.buffer;
    n.connect(g);
    g.connect(c.destination);
    const fade = Math.min(0.006, length / 4);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + fade);
    g.gain.setValueAtTime(1, t + length - fade);
    g.gain.linearRampToValueAtTime(0, t + length);
    player = n;
    gain = g;
    nodes.add(n);
    n.onended = () => {
      nodes.delete(n);
      n.disconnect();
      g.disconnect();
      if (player === n) player = null;
    };
    n.start(t, start - audio.offset, length);
  }
  const timer = setInterval(tick, 180);
  c.resume()
    .then(() => {
      if (valid()) {
        ready = true;
        tick();
      }
    })
    .catch((e) => {
      if (valid()) {
        onError(e);
        stop();
      }
    });
  return {
    update(start: number, end: number) {
      latest = { start, end };
      tick();
    },
    stop,
  };
}
