// Talks to the local Papercut service when the app runs from it (http://127.0.0.1:8790).
// Opened as a plain file, the app still works for writing; recordings need the service.

export interface Health {
  ok: boolean;
  whisper: boolean;
  speed?: Speed; // missing while an older service is running
  ffmpeg: boolean;
  busy?: boolean; // a transcription, import or export is running
  roots: string[];
  home?: string; // the app's folder
}

/** Fast or accurate, and the Whisper model each one means on this computer. */
export interface Speed {
  chosen: "fast" | "accurate";
  models: Partial<Record<Speed["chosen"], { model: string; gpu: boolean }>>;
}

export let health: Health | null = null;

export async function detect(): Promise<Health | null> {
  if (location.protocol !== "http:") return null;
  try {
    const r = await fetch("/api/health");
    health = r.ok ? await r.json() : null;
  } catch {
    health = null;
  }
  return health;
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const v = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(v.error || `Request failed (${r.status})`);
  return v as T;
}

const get = <T>(url: string, params: Record<string, string> = {}, signal?: AbortSignal) =>
  call<T>(Object.keys(params).length ? `${url}?${new URLSearchParams(params)}` : url, { signal });

const send = <T>(method: "POST" | "PUT", url: string, body: unknown) =>
  call<T>(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function saveLibrary(state: unknown, revision: string, draft: string) {
  const body = JSON.stringify({ state, revision, draft });
  return call<{ revision: string }>("/api/state", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: new Blob([body]).size < 60000,
  });
}

export interface Listing {
  path: string | null;
  parent: string | null;
  dirs: { name: string; path: string }[];
  files: { name: string; path: string; size: number; modified: number; duration: number | null; transcript: boolean }[];
  import?: { id: string; step?: string } | null; // the import from a link that is running into this folder
}
export type Word = [text: string, start: number, end: number, speaker: string | null];
export interface Marker {
  id: string;
  t: number;
  note: string;
}
export interface Recording {
  path: string;
  name: string;
  size: number;
  duration: number | null;
  transcript: { hidden?: number; language: string | null; words: Word[]; file: string; why: Record<string, string> } | null;
  markers: Marker[];
  job: { id: string; started: number } | null;
}

export interface QueueStatus {
  total: number;
  done: number;
  queued: number;
  queuedPaths: string[];
  errors: Record<string, string>;
  current: { path: string; name: string; started: number } | null;
  busyElsewhere: boolean;
}

export interface Job {
  state: "running" | "done" | "error" | "unknown";
  error?: string;
  step?: string;
  result?: unknown;
}

export interface SearchResult {
  hits: { path: string; name: string; t: number; text: string }[];
  scanned: number;
  more?: boolean;
}

export interface FoundQuote {
  path: string;
  name: string;
  start: number;
  end: number;
  speaker: string | null;
}

/** What a quote was found as in a recording. */
export interface QuoteClip {
  path: string;
  name: string;
  parts: { start: number; end: number }[];
  text: string;
  speaker: string | null;
}

/** From the recording behind a link. `why`: there is none, and asking again would not help. */
export type LinkedQuote = { clip: QuoteClip } | { why: string };

/** From the recordings of a folder, null where nothing comes close. `check`: why the user should listen to it. */
export interface NearbyQuotes {
  clips: ({ clip: QuoteClip; check: string | null } | null)[];
  untranscribed: number; // recordings that could not be searched
}

export const api = {
  health: () => get<Health>("/api/health"),
  list: (path = "") => get<Listing>("/api/list", { path }),
  recording: (path: string) => get<Recording>("/api/recording", { path }),
  clipRecording: (path: string) => get<Recording>("/api/recording", { path, allWords: "1" }),
  /** Where recordings that are gone from their place are now. `folder`: one to look in, too. */
  findMoved: (paths: string[], folder?: string) => send<{ moved: Record<string, string> }>("POST", "/api/moved", { paths, folder }),
  peaks: (path: string) => get<{ peaks: number[]; duration: number }>("/api/peaks", { path }),
  /** Every hundredth of a second as a byte, in base64; 255 stands for `top`. */
  finePeaks: (path: string, part?: { from: number; length: number }) =>
    get<{ levels: string; top: number; seconds: number }>("/api/peaks/fine", {
      path,
      ...(part && { from: String(part.from), length: String(part.length) }),
    }),
  audioUrl: (path: string) => `/api/audio?${new URLSearchParams({ path })}`,
  saveMarkers: (path: string, markers: Marker[]) => send("PUT", "/api/markers", { path, markers }),
  transcribe: (path: string) => send<{ job: string }>("POST", "/api/transcribe", { path }),
  chooseSpeed: (speed: Speed["chosen"]) => send<Speed>("PUT", "/api/speed", { speed }),
  recogniseSpeakers: (path: string) => send<{ job: string }>("POST", "/api/speakers", { path }),
  /** An empty name brings the recognised one back. */
  renameSpeaker: (path: string, from: string, to: string) => send("PUT", "/api/speakers", { path, from, to }),
  job: (id: string) => get<Job>(`/api/jobs/${id}`),
  importLink: (path: string, link: string) => send<{ job: string }>("POST", "/api/import", { path, link }),
  /** The AI voice speaks a line; the key leads to its sound. */
  speak: (text: string, voice: string, language: "de" | "en") => send<{ key: string }>("POST", "/api/voice", { text, voice, language }),
  spokenUrl: (key: string) => `/api/voice?${new URLSearchParams({ key })}`,
  exportRoughCut: (title: string, items: unknown[]) => send<{ job: string }>("POST", "/api/export", { title, items }),
  reveal: (path: string) => send("POST", "/api/reveal", { path }),
  search: (path: string, q: string) => get<SearchResult>("/api/search", { path, q }),
  /** Reads the transcripts that are new to the search by meaning; no job if there are none. */
  prepareMeaning: (path: string) => send<{ job: string | null }>("POST", "/api/meaning", { path }),
  searchMeaning: (path: string, q: string) => get<SearchResult>("/api/meaning", { path, q }),
  /** For every line the place in the recordings of a folder where it is said, or null. */
  findQuotes: (path: string, lines: string[]) => send<{ found: (FoundQuote | null)[] }>("POST", "/api/quotes", { path, lines }),
  /** The quotes as clips from the recordings of a folder. */
  findNearby: (path: string, quotes: { text: string; speaker: string | null }[]) => send<NearbyQuotes>("POST", "/api/nearby", { path, quotes }),
  /** Gets a quote from the recording behind its link. `lines`: ways to read the same quote; none for all of the recording. */
  linkedQuote: (link: string, lines: string[]) => send<{ job: string }>("POST", "/api/linked", { link, lines }),
  queue: (path: string, signal: AbortSignal) => get<QueueStatus>("/api/queue", { path }, signal),
  queueAdd: (path: string, action: "add" | "cancel") => send<QueueStatus & { added?: number }>("POST", "/api/queue", { path, action }),
  transcripts: (path: string) => get<{ items: { path: string; name: string; folder: string }[] }>("/api/transcripts", { path }),
  pickRecordings: () => send<{ folders: string[]; files: string[] }>("POST", "/api/pick-recordings", {}),
  unlist: (path: string) => send("POST", "/api/unlist", { path }),
  /** The Word file of a script, in base64. The key leads back to it. */
  keepOriginal: (data: string) => send<{ key: string }>("POST", "/api/original", { data }),
  originalUrl: (key: string) => `/api/original?${new URLSearchParams({ key })}`,
  loadState: () => get<{ revision: string; state: unknown }>("/api/state", { versioned: "1" }),
  saveState: (state: unknown, revision: string, draft: string) => saveLibrary(state, revision, draft),
};
