// App state. With the local service running, scripts are saved to data/state.json
// (hourly backups in data/backups). Without it, the browser keeps them.

import type { JSONContent } from "@tiptap/core";
import { draft, pending, remember } from "./drafts";
import type { Original } from "./script/original";
import type { Running } from "./script/pages/running";

export interface Comment {
  id: string;
  body: string;
  quote: string;
  created: number;
  resolved?: boolean;
  replies?: string[];
}

export interface Script {
  id: string;
  title: string;
  folderId: string | null;
  doc: JSONContent | null;
  comments: Comment[];
  running?: Running; // header and footer of the pages
  original?: Original; // the Word file it was imported from
  linked?: string[]; // quotes with a link that are done, see script/links/model.ts; a deleted clip stays deleted
  placed?: string[]; // the same for quotes from the open folder, see script/nearby/place.ts
  updated: number;
}

export interface Folder {
  id: string;
  name: string;
  open: boolean;
}

export interface SourcesView {
  open: boolean;
  full: boolean;
  width: number;
  folder: string | null;
  recording: string | null;
  projects?: string[];
  projectNames?: Record<string, string>;
}

export interface State {
  scripts: Script[];
  folders: Folder[];
  activeId: string | null;
  sidebar: boolean;
  formatbar?: boolean;
  theme?: "light" | "dark"; // the look; dark unless "light"
  roles?: boolean; // who speaks, in the margin; shown unless false
  voice?: { name: string; say: string }; // the AI voice, and how it says some words, one "word = spoken" per line
  sources?: SourcesView;
}

// Papercut was called ScriptToPod before. The key keeps the old name, so that saved scripts are still found.
const KEY = "scripttopod.state.v1";

export function normalize(saved: unknown): State | null {
  const s = saved as Partial<State> | null;
  if (!Array.isArray(s?.scripts)) return null;
  return { sidebar: true, folders: [], activeId: null, ...s, scripts: s.scripts };
}

let status = (_message: string) => {};
let damaged = false;
let disconnected = false;
let atRisk = false;
let remote: ((state: State, revision: string, draft: string) => Promise<{ revision: string }>) | null = null;
let revision = "";
let confirmed = "";
let timer: number | undefined;
let sending: Promise<boolean> | null = null;
let latest: string | null = null;

export function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw !== null) {
      const s = normalize(JSON.parse(raw));
      if (s) return s;
      damaged = true;
    }
  } catch {
    damaged = true;
  }
  return { scripts: [], folders: [], activeId: null, sidebar: true };
}

export function setStatus(fn: (message: string) => void) {
  status = fn;
}

export function disconnect() {
  disconnected = true;
  status("Not saved on disk");
}

export function connect(fn: NonNullable<typeof remote>, version: string, saved: State | null) {
  disconnected = false;
  remote = fn;
  revision = version;
  confirmed = saved ? JSON.stringify(saved) : "";
  if (saved && !damaged) remember(KEY, confirmed);
  status("Saved");
}

export function save(state: State, now = false) {
  clearTimeout(timer);
  if (now) return void saveNow(state);
  timer = window.setTimeout(() => void saveNow(state), 350);
}

/** Snapshot before awaiting. Coalesce queued edits and always wait for the newest acknowledgement on quit. */
export function saveNow(state: State): Promise<boolean> {
  clearTimeout(timer);
  const text = JSON.stringify(state);
  if (disconnected) {
    atRisk = !pending(text);
    status(atRisk ? "Not saved · storage unavailable" : "Not saved on disk · browser draft only");
    return Promise.resolve(false);
  }
  if (!remote) {
    const ok = !damaged && remember(KEY, text);
    atRisk = !ok;
    status(ok ? "Saved in this browser" : "Not saved · browser storage unavailable");
    return Promise.resolve(ok);
  }
  if (!sending && text === confirmed) {
    pending(null);
    atRisk = false;
    status("Saved");
    return Promise.resolve(true);
  }
  latest = text;
  atRisk = !pending(text);
  sending ??= flush(remote).finally(() => {
    sending = null;
  });
  return sending;
}

async function flush(write: NonNullable<typeof remote>) {
  while (latest !== null) {
    const text: string = latest;
    latest = null;
    try {
      const result = await write(JSON.parse(text), revision, draft);
      if (!result.revision) throw new Error("Missing acknowledgement");
      revision = result.revision;
      confirmed = text;
      if (!damaged) remember(KEY, text);
    } catch (error) {
      if (latest !== null) continue;
      confirmed = ""; // a lost reply leaves the disk state uncertain
      const message = error instanceof Error ? error.message : "Service unavailable";
      status(`Not saved · ${message}`);
      return false;
    }
  }
  pending(null);
  atRisk = false;
  status("Saved");
  return true;
}

/** A browser closing can cancel even a started request. Warn only when it has no local copy either. */
export function beforeClose(state: State, event: BeforeUnloadEvent) {
  void saveNow(state);
  if (atRisk) event.preventDefault();
}
